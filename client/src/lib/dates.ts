const IST_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
const SHORT = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

// The last n calendar days in IST, oldest first, as YYYY-MM-DD
export function lastDays(n: number): string[] {
  const now = Date.now();
  return Array.from({ length: n }, (_, i) => IST_DAY.format(new Date(now - (n - 1 - i) * 86_400_000)));
}

export const dayStartIso = (day: string) => new Date(`${day}T00:00:00+05:30`).toISOString();

export const shortDate = (day: string) => SHORT.format(new Date(`${day}T00:00:00+05:30`));