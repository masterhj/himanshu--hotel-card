import * as service from './service.js';
import { AppError } from '../../lib/AppError.js';
import { isAssistantConfigured } from '../../lib/openai.js';
import { logger } from '../../lib/logger.js';

function sendEvent(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

export async function getHistory(req, res) {
  res.json(await service.getHistory(req.validated.params.sessionId));
}

export async function ask(req, res) {
  if (!isAssistantConfigured()) {
    throw new AppError(503, 'ASSISTANT_UNAVAILABLE', 'The menu assistant is not configured');
  }

  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  const closed = { value: false };
  req.on('close', () => {
    closed.value = true;
  });

  try {
    await service.streamReply({
      sessionId: req.validated.params.sessionId,
      message: req.validated.body.message,
      emit: (payload) => {
        if (!closed.value) sendEvent(res, payload);
      },
    });
  } catch (err) {
    logger.error({ err, requestId: req.id }, 'assistant turn failed');

    sendEvent(res, {
      type: 'error',
      code: err instanceof AppError ? err.code : 'ASSISTANT_FAILED',
      message:
        err instanceof AppError ? err.message : 'The assistant could not answer. Please try again.',
    });
  }

  res.end();
}
