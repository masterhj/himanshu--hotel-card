import * as repository from './repository.js';
import { getMenu } from '../menu/service.js';
import { AppError } from '../../lib/AppError.js';
import { ASSISTANT_MODEL, isAssistantConfigured, openai } from '../../lib/openai.js';
import { logger } from '../../lib/logger.js';
import { TOOL_DEFINITIONS, buildProposal, compactMenu, searchMenu } from './menuTools.js';

const HISTORY_TURNS = 10;
const MAX_TOOL_ROUNDS = 2;

function systemPrompt(restaurantName, menuText) {
  return [
    `You are the menu assistant for ${restaurantName}. A guest is sitting at a table and ordering from their phone.`,
    '',
    'Rules you must follow without exception:',
    '- Only ever recommend dishes that appear in the menu below. Never invent a dish, a price, an ingredient or an allergen claim.',
    '- If the guest asks for something the kitchen does not serve, say so plainly and offer the closest thing that is on the menu.',
    '- Prices in the menu are in paise. Convert to rupees when you speak to the guest, so 26000 is Rs 260.',
    '- Allergen data is entered by kitchen staff and is best-effort. It is never a substitute for telling staff about a severe allergy. Say this whenever a guest raises an allergy.',
    '- Use add_to_cart to propose a dish. It does not add anything; the guest taps a chip to confirm. Never claim you have added something to their cart.',
    '- Keep answers short. Two or three sentences unless the guest asks for detail.',
    '',
    'Menu, one dish per line, fields separated by |:',
    menuText,
  ].join('\n');
}

async function loadContext(sessionId) {
  const session = await repository.findSession(sessionId);
  if (!session) {
    throw new AppError(404, 'SESSION_NOT_FOUND', `No session ${sessionId}`);
  }
  if (session.closedAt) {
    throw new AppError(409, 'SESSION_CLOSED', 'This session has been closed');
  }

  const menu = await getMenu(session.slug);
  const history = await repository.findRecentMessages(sessionId, HISTORY_TURNS);

  return { session, menu, history };
}

function runTool(menu, name, args) {
  if (name === 'search_menu') {
    return { result: { matches: searchMenu(menu, args) } };
  }

  if (name === 'add_to_cart') {
    const outcome = buildProposal(menu, args);

    if (outcome.error) return { result: { accepted: false, reason: outcome.error } };

    return {
      proposal: outcome.proposal,
      result: {
        accepted: true,
        proposed: outcome.proposal,
        note: 'Shown to the guest as a chip. Not added to the cart until they tap it.',
      },
    };
  }

  return { result: { error: `Unknown tool ${name}` } };
}

async function streamRound(messages, emit, allowTools) {
  const stream = await openai().chat.completions.create({
    model: ASSISTANT_MODEL,
    messages,
    stream: true,
    ...(allowTools ? { tools: TOOL_DEFINITIONS, tool_choice: 'auto' } : {}),
  });

  let text = '';
  const calls = [];

  for await (const chunk of stream) {
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;

    if (delta.content) {
      text += delta.content;
      emit({ type: 'token', value: delta.content });
    }

    for (const call of delta.tool_calls ?? []) {
      const slot = (calls[call.index] ??= { id: '', name: '', arguments: '' });
      if (call.id) slot.id = call.id;
      if (call.function?.name) slot.name = call.function.name;
      if (call.function?.arguments) slot.arguments += call.function.arguments;
    }
  }

  return { text, calls: calls.filter(Boolean) };
}

function parseArguments(raw) {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

export async function streamReply({ sessionId, message, emit }) {
  if (!isAssistantConfigured()) {
    throw new AppError(503, 'ASSISTANT_UNAVAILABLE', 'The menu assistant is not configured');
  }

  const { session, menu, history } = await loadContext(sessionId);

  const messages = [
    { role: 'system', content: systemPrompt(session.restaurantName, compactMenu(menu)) },
    ...history,
    { role: 'user', content: message },
  ];

  await repository.insertMessage(sessionId, 'user', message);

  let answer = '';

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const { text, calls } = await streamRound(messages, emit, round < MAX_TOOL_ROUNDS);
    answer += text;

    if (calls.length === 0) break;

    messages.push({
      role: 'assistant',
      content: text || null,
      tool_calls: calls.map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: call.arguments },
      })),
    });

    for (const call of calls) {
      const { proposal, result } = runTool(menu, call.name, parseArguments(call.arguments));

      if (proposal) emit({ type: 'proposal', proposal });

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });
    }
  }

  const trimmed = answer.trim();
  if (trimmed) {
    await repository.insertMessage(sessionId, 'assistant', trimmed);
  } else {
    logger.warn({ sessionId }, 'assistant produced no text for a turn');
  }

  emit({ type: 'done' });
}

export async function getHistory(sessionId) {
  const session = await repository.findSession(sessionId);
  if (!session) {
    throw new AppError(404, 'SESSION_NOT_FOUND', `No session ${sessionId}`);
  }

  return {
    available: isAssistantConfigured(),
    data: await repository.findRecentMessages(sessionId, HISTORY_TURNS),
  };
}
