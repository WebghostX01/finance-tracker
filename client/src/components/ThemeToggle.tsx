import { Moon, Sun } from "lucide-react";
import { useTheme } from "../context/useTheme";

// Sun/moon button for the top bar. Picks light or dark explicitly; Settings also offers "system".
export default function ThemeToggle() {
  const { resolved, setTheme } = useTheme();
  const dark = resolved === "dark";

  return (
    <button
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
