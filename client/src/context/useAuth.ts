import { createContext, useContext } from "react";

// name is null for accounts made before sign-up asked for one
export type User = { id: number; email: string; name?: string | null };

export type AuthContextType = {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string) => Promise<void>;
  updateUser: (user: User) => void;
  // swap in a fresh login token (after signing out other devices), staying signed in
  replaceToken: (token: string) => void;
  logout: () => void;
};

// provided by <AuthProvider> in AuthContext.tsx
export const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
