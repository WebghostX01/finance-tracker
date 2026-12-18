import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";

type Result<T> = { key: string; data: T | null; error: string };

// GET `url` with `params`, refetching whenever either changes or refetch() is called.
// Previous data stays visible while a new request is in flight.
export function useApiGet<T>(
  url: string,
  params: Record<string, unknown> = {},
  errorMessage = "Could not load data."
) {
  const [reloadKey, setReloadKey] = useState(0);
  const refetch = useCallback(() => setReloadKey((k) => k + 1), []);

  // a string identifying the request, so a new params object with the same values doesn't refetch
  const paramsKey = JSON.stringify(params);
  const key = `${url}?${paramsKey}#${reloadKey}`;
  const [result, setResult] = useState<Result<T>>({ key: "", data: null, error: "" });

  useEffect(() => {
    let cancelled = false;
    api
      .get<T>(url, { params: JSON.parse(paramsKey) })
      .then((res) => {
        if (!cancelled) setResult({ key, data: res.data, error: "" });
      })
      .catch(() => {
        if (!cancelled) setResult((prev) => ({ key, data: prev.data, error: errorMessage }));
      });
    return () => {
      cancelled = true;
    };
  }, [url, paramsKey, key, errorMessage]);

  return {
    data: result.data,
    error: result.error,
    loading: result.key !== key, // the latest request hasn't answered yet
    refetch,
  };
}
