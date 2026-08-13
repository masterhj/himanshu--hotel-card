import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../lib/apiClient';

export type AssistantMessage = { role: 'user' | 'assistant'; content: string };

export type CartProposal = {
  menuItemId: number;
  name: string;
  quantity: number;
  isVeg: boolean;
  unitPricePaise: number;
  totalPaise: number;
  modifiers: { id: number; name: string; priceDeltaPaise: number }[];
};

export type AssistantEvent =
  | { type: 'token'; value: string }
  | { type: 'proposal'; proposal: CartProposal }
  | { type: 'done' }
  | { type: 'error'; code: string; message: string };

export function useAssistant(sessionId: number) {
  return useQuery({
    queryKey: ['assistant', sessionId],
    queryFn: () =>
      apiFetch<{ available: boolean; data: AssistantMessage[] }>(
        `/api/sessions/${sessionId}/assistant`,
      ),
  });
}

export async function askAssistant(
  sessionId: number,
  message: string,
  onEvent: (event: AssistantEvent) => void,
) {
  const response = await fetch(`/api/sessions/${sessionId}/assistant`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  });

  if (!response.ok || !response.body) {
    const payload = await response.json().catch(() => null);
    const error = (payload as { error?: { code: string; message: string } })?.error;

    throw new ApiError(
      response.status,
      error?.code ?? 'ASSISTANT_FAILED',
      error?.message ?? 'The assistant could not answer.',
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      const line = frame.split('\n').find((candidate) => candidate.startsWith('data: '));
      if (!line) continue;

      try {
        onEvent(JSON.parse(line.slice(6)) as AssistantEvent);
      } catch {
        onEvent({ type: 'error', code: 'BAD_FRAME', message: 'Lost part of that answer.' });
      }
    }
  }
}
