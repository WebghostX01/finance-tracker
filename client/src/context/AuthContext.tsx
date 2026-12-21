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

  function updateUser(next: User) {
    localStorage.setItem("user", JSON.stringify(next));
    setUser(next);
  }

  async function authenticate(path: "login" | "register", body: Record<string, string>) {
    const { data } = await api.post(`/auth/${path}`, body);
    localStorage.setItem("token", data.token);
    updateUser(data.user);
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
        login: (email, password) => authenticate("login", { email, password }),
        register: (email, password, name) => authenticate("register", { email, password, name }),
        updateUser,
        replaceToken: (token) => localStorage.setItem("token", token),
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
