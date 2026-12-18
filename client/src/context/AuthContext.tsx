import { useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { AuthContext, type User } from "./useAuth";

function loadUser(): User | null {
  try {
    const raw = localStorage.getItem("user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(loadUser);

  async function authenticate(path: "login" | "register", email: string, password: string) {
    const { data } = await api.post(`/auth/${path}`, { email, password });
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    setUser(data.user);
  }

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        login: (email, password) => authenticate("login", email, password),
        register: (email, password) => authenticate("register", email, password),
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
