const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export const formatPaise = (paise: number) => inr.format(paise / 100);

export const paiseToRupees = (paise: number) => (paise / 100).toFixed(2);

export function rupeesToPaise(value: string): number | null {
  const v = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(parseFloat(v) * 100);
}

export const formatDateTime = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

const inrCompact = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 1,
});

export const formatCompactPaise = (paise: number) => inrCompact.format(paise / 100);