import { useState, type FormEvent } from "react";
import axios from "axios";
import { Pencil, Tags, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useApiGet } from "../hooks/useApiGet";
import { useToast } from "../context/useToast";
import DeleteCategoryModal from "../components/DeleteCategoryModal";
import type { Category } from "../types";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function usage(c: Category) {
  const parts = [plural(c.transactionCount ?? 0, "transaction")];
  if (c.recurringCount) parts.push(plural(c.recurringCount, "recurring rule"));
  return parts.join(" · ");
}

function CategoryRow({
  category,
  onSaved,
  onDelete,
}: {
  category: Category;
  onSaved: () => void;
  onDelete: () => void;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function cancel() {
    setEditing(false);
    setName(category.name);
    setError("");
  }

  const unchanged = name.trim() === category.name;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (unchanged) {
      cancel(); // nothing to save
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api.patch(`/categories/${category.id}`, { name });
      toast.success(`Renamed to ${name.trim()}`);
      setEditing(false);
      onSaved();
    } catch (err) {
      setError(
        axios.isAxiosError(err) ? err.response?.data?.error ?? "Could not reach the server" : "Something went wrong"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="px-4 py-3">
      {editing ? (
        <form
          onSubmit={handleSubmit}
          // clicking or tapping outside closes an unchanged row; a typed name stays until Save or Cancel
          onBlur={(e) => {
            if (unchanged && !e.currentTarget.contains(e.relatedTarget as Node | null)) cancel();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <label className="sr-only" htmlFor={`name-${category.id}`}>
            New name for {category.name}
          </label>
          <input
            id={`name-${category.id}`}
            type="text"
            required
            maxLength={40}
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && cancel()}
            className="min-w-48 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={saving || name.trim() === ""}
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-inverse hover:bg-slate-800 disabled:opacity-40"
          >
            {saving ? "Saving..." : "Save"}
          </button>
          <button type="button" onClick={cancel} className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-100">
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">{category.name}</p>
            <p className="mt-0.5 text-xs text-slate-500">{usage(category)}</p>
          </div>
          <div className="flex gap-1">
            <button
              onClick={() => setEditing(true)}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              aria-label={`Rename ${category.name}`}
            >
              <Pencil size={16} />
            </button>
            <button
              onClick={onDelete}
              className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
              aria-label={`Delete ${category.name}`}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </li>
  );
}

export default function Categories() {
  const list = useApiGet<Category[]>("/categories", {}, "Could not load your categories.");
  const categories = list.data ?? [];
  // the category stays set while the dialog closes, so its text doesn't vanish mid-animation
  const [deleting, setDeleting] = useState<{ open: boolean; category: Category | null }>({ open: false, category: null });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Categories</h1>
        <p className="mt-1 text-sm text-slate-500">
          Rename a category, or delete one by moving its transactions into another (handy for merging duplicates).
        </p>
      </div>

      {list.error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{list.error}</p>}

      <div className="rounded-xl border border-slate-200 bg-surface">
        {!list.data ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : categories.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <Tags size={24} className="mx-auto mb-2 text-slate-400" />
            No categories yet. They're created when you add a transaction.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {categories.map((c) => (
              // the key changes with the saved name, so a rename resets the row
              <CategoryRow
                key={`${c.id}-${c.name}`}
                category={c}
                onSaved={list.refetch}
                onDelete={() => setDeleting({ open: true, category: c })}
              />
            ))}
          </ul>
        )}
      </div>

      <DeleteCategoryModal
        open={deleting.open}
        category={deleting.category}
        categories={categories}
        onClose={() => setDeleting((d) => ({ ...d, open: false }))}
        onDeleted={list.refetch}
      />
    </div>
  );
}
