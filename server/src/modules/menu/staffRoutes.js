import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { authenticate, requireRole } from '../../middleware/authenticate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { idParam } from '../../lib/schemas.js';
import * as controller from './staffController.js';

const params = z.object({ id: idParam });

const categoryBody = z.object({
  name: z.string().trim().min(1).max(80),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

const itemBody = z.object({
  categoryId: z.number().int().positive(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(300).default(''),
  pricePaise: z.number().int().min(0).max(10_000_000),
  imageKey: z.string().max(255).nullable().default(null),
  isVeg: z.boolean(),
  spiceLevel: z.number().int().min(0).max(3).default(0),
  prepMinutes: z.number().int().min(1).max(120),
  isAvailable: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  allergens: z
    .array(z.string().regex(/^[a-z-]+$/, 'Must be an allergen slug').max(40))
    .max(9)
    .default([]),
});

const availabilityBody = z.object({ isAvailable: z.boolean() });

const modifierGroupBody = z
  .object({
    name: z.string().trim().min(1).max(80),
    minSelect: z.number().int().min(0).max(10).default(0),
    maxSelect: z.number().int().min(1).max(10).default(1),
    modifiers: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(80),
          priceDeltaPaise: z.number().int().min(-1_000_000).max(1_000_000),
        }),
      )
      .max(20)
      .default([]),
  })
  .refine((group) => group.maxSelect >= group.minSelect, {
    message: 'maxSelect must be at least minSelect',
    path: ['maxSelect'],
  });

export const staffMenuRoutes = Router();

staffMenuRoutes.use(authenticate);

staffMenuRoutes.get('/', asyncHandler(controller.getMenu));

staffMenuRoutes.post(
  '/categories',
  requireRole('owner'),
  validate({ body: categoryBody }),
  asyncHandler(controller.createCategory),
);

staffMenuRoutes.patch(
  '/categories/:id',
  requireRole('owner'),
  validate({ params, body: categoryBody }),
  asyncHandler(controller.updateCategory),
);

staffMenuRoutes.delete(
  '/categories/:id',
  requireRole('owner'),
  validate({ params }),
  asyncHandler(controller.deleteCategory),
);

staffMenuRoutes.post(
  '/items',
  requireRole('owner'),
  validate({ body: itemBody }),
  asyncHandler(controller.createItem),
);

staffMenuRoutes.patch(
  '/items/:id',
  requireRole('owner'),
  validate({ params, body: itemBody }),
  asyncHandler(controller.updateItem),
);

staffMenuRoutes.patch(
  '/items/:id/availability',
  requireRole('owner', 'kitchen'),
  validate({ params, body: availabilityBody }),
  asyncHandler(controller.setItemAvailability),
);

staffMenuRoutes.delete(
  '/items/:id',
  requireRole('owner'),
  validate({ params }),
  asyncHandler(controller.deleteItem),
);

staffMenuRoutes.get(
  '/modifier-groups',
  requireRole('owner'),
  asyncHandler(controller.listModifierGroups),
);

staffMenuRoutes.post(
  '/modifier-groups',
  requireRole('owner'),
  validate({ body: modifierGroupBody }),
  asyncHandler(controller.createModifierGroup),
);

staffMenuRoutes.patch(
  '/modifier-groups/:id',
  requireRole('owner'),
  validate({ params, body: modifierGroupBody }),
  asyncHandler(controller.updateModifierGroup),
);

staffMenuRoutes.delete(
  '/modifier-groups/:id',
  requireRole('owner'),
  validate({ params }),
  asyncHandler(controller.deleteModifierGroup),
);
