import OpenAI from 'openai';
import { env } from '../config/env.js';

export const ASSISTANT_MODEL = 'gpt-4o-mini';

let client = null;

export function isAssistantConfigured() {
  return Boolean(env.OPENAI_API_KEY);
}

export function openai() {
  if (!client) {
    client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }

  return client;
}
