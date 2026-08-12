const BPS_DIVISOR = 10_000;

export function lineTotalPaise(line) {
  const modifierDelta = line.modifiers.reduce(
    (sum, modifier) => sum + modifier.priceDeltaPaise,
    0,
  );

  return line.quantity * (line.unitPricePaise + modifierDelta);
}

export function priceOrder(lines, taxRateBps) {
  const subtotalPaise = lines.reduce((sum, line) => sum + lineTotalPaise(line), 0);
  const taxPaise = Math.round((subtotalPaise * taxRateBps) / BPS_DIVISOR);

  return { subtotalPaise, taxPaise, totalPaise: subtotalPaise + taxPaise };
}

export function splitTax(taxPaise) {
  const cgstPaise = Math.floor(taxPaise / 2);
  return { cgstPaise, sgstPaise: taxPaise - cgstPaise };
}
