import type { MonthlyPoint } from "../types";
import { useApiGet } from "./useApiGet";

export function useMonthly(months = 6) {
  // errors aren't shown here: the summary hook already shows a banner if the API is down
  const { data, refetch } = useApiGet<MonthlyPoint[]>("/summary/monthly", { months });
  return { data, refetch };
}
