import { createContext, useContext } from "react";

export type ToastKind = "success" | "error";

type ToastContextValue = {
  success: (message: string) => void;
  error: (message: string) => void;
};

export const ToastContext = createContext<ToastContextValue | null>(null);

// toast.success("Budget saved"), toast.error("Could not reach the server")
export function useToast() {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used inside ToastProvider");
  return value;
}
