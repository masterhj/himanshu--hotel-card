const SPICE_WORDS = ['not spicy', 'mild', 'medium', 'hot'];
const MAX_SEARCH_RESULTS = 8;

export const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'search_menu',
      description:
        'Search the menu of the restaurant the guest is sitting in. Returns matching dishes with prices in paise, diet, spice level and allergens.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Words to match against dish names and descriptions' },
          vegOnly: { type: 'boolean', description: 'Restrict to vegetarian dishes' },
          maxSpiceLevel: { type: 'integer', minimum: 0, maximum: 3 },
          excludeAllergens: {
            type: 'array',
            items: { type: 'string' },
            description: 'Allergen slugs to exclude, for example gluten or peanuts',
          },
        },
        required: ['query'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_to_cart',
      description:
        'Propose adding a dish to the guest cart. This does not change the cart. The guest sees a chip and must tap it to confirm.',
      parameters: {
        type: 'object',
        properties: {
          menuItemId: { type: 'integer' },
          quantity: { type: 'integer', minimum: 1, maximum: 20 },
          modifierIds: { type: 'array', items: { type: 'integer' } },
        },
        required: ['menuItemId', 'quantity'],
        additionalProperties: false,
      },
    },
  },
];

export function flattenMenu(menu) {
  return menu.categories.flatMap((category) =>
    category.items.map((item) => ({ ...item, categoryName: category.name })),
  );
}

export function compactMenu(menu) {
  return flattenMenu(menu)
    .filter((item) => item.isAvailable)
    .map((item) => {
      const parts = [
        `#${item.id}`,
        item.name,
        `${item.categoryName}`,
        `${item.pricePaise} paise`,
        item.isVeg ? 'veg' : 'non-veg',
        SPICE_WORDS[item.spiceLevel] ?? 'unknown spice',
      ];

      if (item.allergens.length > 0) {
        parts.push(`allergens: ${item.allergens.map((allergen) => allergen.slug).join('/')}`);
      }

      if (item.modifierGroups.length > 0) {
        const groups = item.modifierGroups.map(
          (group) =>
            `${group.name}[${group.minSelect}-${group.maxSelect}]{${group.modifiers
              .map((modifier) => `${modifier.id}:${modifier.name}${modifier.priceDeltaPaise >= 0 ? '+' : ''}${modifier.priceDeltaPaise}`)
              .join(',')}}`,
        );
        parts.push(`options: ${groups.join(' ')}`);
      }

      return parts.join(' | ');
    })
    .join('\n');
}

export function searchMenu(menu, { query, vegOnly, maxSpiceLevel, excludeAllergens }) {
  const terms = String(query ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const excluded = new Set((excludeAllergens ?? []).map((slug) => String(slug).toLowerCase()));

  const matches = flattenMenu(menu).filter((item) => {
    if (!item.isAvailable) return false;
    if (vegOnly && !item.isVeg) return false;
    if (typeof maxSpiceLevel === 'number' && item.spiceLevel > maxSpiceLevel) return false;
    if (item.allergens.some((allergen) => excluded.has(allergen.slug))) return false;

    if (terms.length === 0) return true;

    const haystack = `${item.name} ${item.description} ${item.categoryName}`.toLowerCase();
    return terms.some((term) => haystack.includes(term));
  });

  return matches.slice(0, MAX_SEARCH_RESULTS).map((item) => ({
    menuItemId: item.id,
    name: item.name,
    category: item.categoryName,
    pricePaise: item.pricePaise,
    isVeg: item.isVeg,
    spiceLevel: item.spiceLevel,
    prepMinutes: item.prepMinutes,
    allergens: item.allergens.map((allergen) => allergen.slug),
  }));
}

export function buildProposal(menu, { menuItemId, quantity, modifierIds }) {
  const item = flattenMenu(menu).find((candidate) => candidate.id === menuItemId);

  if (!item) return { error: `There is no dish with id ${menuItemId} on this menu.` };
  if (!item.isAvailable) return { error: `${item.name} is not available right now.` };

  const offered = new Map(
    item.modifierGroups.flatMap((group) => group.modifiers.map((modifier) => [modifier.id, { ...modifier, groupId: group.id }])),
  );

  const chosen = [];
  for (const id of modifierIds ?? []) {
    const modifier = offered.get(id);
    if (!modifier) return { error: `Modifier ${id} is not offered with ${item.name}.` };
    chosen.push(modifier);
  }

  for (const group of item.modifierGroups) {
    const picked = chosen.filter((modifier) => modifier.groupId === group.id).length;
    if (picked < group.minSelect || picked > group.maxSelect) {
      return {
        error: `${item.name} needs between ${group.minSelect} and ${group.maxSelect} choices from ${group.name}.`,
      };
    }
  }

  const unitPaise = item.pricePaise + chosen.reduce((sum, modifier) => sum + modifier.priceDeltaPaise, 0);

  return {
    proposal: {
      menuItemId: item.id,
      name: item.name,
      quantity,
      isVeg: item.isVeg,
      unitPricePaise: unitPaise,
      totalPaise: unitPaise * quantity,
      modifiers: chosen.map((modifier) => ({
        id: modifier.id,
        name: modifier.name,
        priceDeltaPaise: modifier.priceDeltaPaise,
      })),
    },
  };
}
