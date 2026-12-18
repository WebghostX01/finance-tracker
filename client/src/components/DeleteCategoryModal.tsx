import { useState, type FormEvent } from "react";
import axios from "axios";
import { X } from "lucide-react";
import { api } from "../lib/api";
import type { Category } from "../types";

type Props = {
  category: Category | null; // the one to delete; null = closed
  categories: Category[]; // all of the user's categories, to pick where to move things
  onClose: () => void;
  onDeleted: () => void;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// The form only exists while the modal is open, so it starts from fresh state every time it opens.
export default function DeleteCategoryModal({ category, ...props }: Props) {
  if (!category) return null;
  return <DeleteCategoryForm key={category.id} category={category} {...props} />;
}

function DeleteCategoryForm({ category, categories, onClose, onDeleted }: Omit<Props, "category"> & { category: Category }) {
  const transactions = category.transactionCount ?? 0;
  const rules = category.recurringCount ?? 0;
  const inUse = transactions > 0 || rules > 0;
  const others = categories.filter((c) => c.id !== category.id);

  const [moveTo, setMoveTo] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setDeleting(true);
    try {
      await api.delete(`/categories/${category.id}`, { params: inUse ? { moveTo } : {} });
      onDeleted();
      onClose();
    } catch (err) {
      setError(
        axios.isAxiosError(err) ? err.response?.data?.error ?? "Could not reach the server" : "Something went wrong"
      );
    } finally {
      setDeleting(false);
    }
  }

  const usage = [transactions > 0 && plural(transactions, "transaction"), rules > 0 && plural(rules, "recurring rule")]
    .filter(Boolean)
    .join(" and ");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />

      <form onSubmit={handleSubmit} className="relative w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Delete {category.name}?</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-slate-100" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {!inUse ? (
          <p className="text-sm text-slate-600">Nothing uses this category, so it will simply be removed.</p>
        ) : others.length === 0 ? (
          <p className="text-sm text-slate-600">
            {category.name} has {usage}. Create another category to move them to first.
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-600">
              {category.name} has {usage}. They'll be moved to the category you choose, so nothing is lost.
            </p>
            <label className="block text-sm text-slate-600">
              Move them to
              <select
                required
                value={moveTo}
                onChange={(e) => setMoveTo(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
              >
                <option value="" disabled>
                  Select a category
                </option>
                {others.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {category.monthlyBudget !== null && (
              <p className="text-xs text-slate-500">
                Its monthly budget is removed too. The category you move them to keeps its own budget.
              </p>
            )}
          </>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={deleting || (inUse && others.length === 0)}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {deleting ? "Deleting..." : inUse ? "Move and delete" : "Delete"}
          </button>
        </div>
      </form>
    </div>
  );
}
