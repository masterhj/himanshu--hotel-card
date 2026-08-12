import { z } from 'zod';

export const slugParam = z
  .string()
  .regex(/^[a-z0-9-]+$/, 'Must be a slug')
  .max(140);
