import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import type { MonthlyPoint } from "../types";

export function useMonthly(months = 6) {
  const [data, setData] = useState<MonthlyPoint[] | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const refetch = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    api
      .get<MonthlyPoint[]>("/summary/monthly", { params: { months } })
      .then((res) => {
        if (!cancelled) setData(res.data);
      })
      .catch(() => {
        /* the summary hook already shows an error banner if the API is down */
      });
    return () => {
      cancelled = true;
    };
  }, [months, reloadKey]);

  return { data, refetch };
}