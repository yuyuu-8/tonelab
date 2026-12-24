const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** "10 min", "3 days", "2 months": rounded, since nobody plans by the exact figure. */
export function formatInterval(ms: number, language: string): string {
  const [value, unit] =
    ms < 60 * MINUTE
      ? [ms / MINUTE, 'minute']
      : ms < DAY
        ? [ms / (60 * MINUTE), 'hour']
        : ms < 60 * DAY
          ? [ms / DAY, 'day']
          : ms < 360 * DAY
            ? [ms / (30 * DAY), 'month']
            : [ms / (365 * DAY), 'year'];
  return new Intl.NumberFormat(language, {
    style: 'unit',
    unit,
    unitDisplay: unit === 'minute' ? 'short' : 'long',
    maximumFractionDigits: 0,
  }).format(Math.max(1, Math.round(value)));
}
