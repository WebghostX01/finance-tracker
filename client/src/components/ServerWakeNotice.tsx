import { useSyncExternalStore } from "react";
import { Loader2 } from "lucide-react";
import { isServerWaking, subscribeToServerWaking } from "../lib/api";

// Shown while the API is booting after being asleep (free hosting plan); hidden the moment it answers.
export default function ServerWakeNotice({ className = "" }: { className?: string }) {
  const waking = useSyncExternalStore(subscribeToServerWaking, isServerWaking);
  if (!waking) return null;

  return (
    <div
      role="status"
      className={`flex items-start gap-2.5 rounded-lg bg-blue-50 px-3 py-2.5 text-sm text-slate-700 ${className}`}
    >
      <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin text-blue-600 motion-reduce:animate-none" />
      <p>
        <strong className="font-medium text-slate-900">Waking up the server.</strong> The free hosting plan sleeps
        when nobody's using it, so the first load can take up to a minute.
      </p>
    </div>
  );
}
