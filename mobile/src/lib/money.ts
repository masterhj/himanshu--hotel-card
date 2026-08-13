const whole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const withPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPaise(paise: number): string {
  return (paise % 100 === 0 ? whole : withPaise).format(paise / 100);
}

export function formatDeltaPaise(paise: number): string {
  if (paise === 0) return 'No change';
  return `${paise > 0 ? '+' : '−'}${formatPaise(Math.abs(paise))}`;
}
