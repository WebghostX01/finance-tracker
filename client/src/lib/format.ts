import { CURRENCY } from "../config";

const money = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: CURRENCY,
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export const formatMoney = (n: number) => money.format(n);

// null when there's no previous value to compare against
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}