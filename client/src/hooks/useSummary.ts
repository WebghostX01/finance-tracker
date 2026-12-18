import type { Summary } from "../types";
import { useApiGet } from "./useApiGet";

export function useSummary(month?: string) {
  return useApiGet<Summary>("/summary", { month }, "Could not load your summary.");
}
