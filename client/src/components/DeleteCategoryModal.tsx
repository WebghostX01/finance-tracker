import { useState, type FormEvent } from "react";
import axios from "axios";
import { api } from "../lib/api";
import { useToast } from "../context/useToast";
import Modal from "./Modal";
import Select from "./Select";
import type { Category } from "../types";

type Props = {
  open: boolean;
  category: Category | null; // the one to delete
  categories: Category[]; // all of the user's categories, to pick where to move things
  onClose: () => void;
  onDeleted: () => void;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function DeleteCategoryModal({ open, category, onClose, ...props }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={category ? `Delete ${category.name}?` : "Delete category"}>
      {category && <DeleteCategoryForm category={category} onClose={onClose} {...props} />}
    </Modal>
  );
}

function DeleteCategoryForm({
  category,
  categories,
  onClose,
  onDeleted,
}: Omit<Props, "open" | "category"> & { category: Category }) {
  const toast = useToast();
  const transactions = category.transactionCount ?? 0;
  const rules = category.recurringCount ?? 0;
  const inUse = transactions > 0 || rules > 0;
  const others = categories.filter((c) => c.id !== category.id);

  const [moveTo, setMoveTo] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (inUse && !moveTo) {
      setError("Choose a category to move them to");
      return;
    }
    setError("");
    setDeleting(true);
    try {
      await api.delete(`/categories/${category.id}`, { params: inUse ? { moveTo } : {} });
      const target = others.find((c) => String(c.id) === moveTo);
      toast.success(inUse && target ? `${category.name} deleted, moved to ${target.name}` : `${category.name} deleted`);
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
    <form onSubmit={handleSubmit} className="space-y-4">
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
          <Select
            label="Move them to"
            value={moveTo}
            onChange={setMoveTo}
            placeholder="Select a category"
            options={others.map((c) => ({ value: String(c.id), label: c.name }))}
          />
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
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
        >
          {deleting ? "Deleting..." : inUse ? "Move and delete" : "Delete"}
        </button>
      </div>
    </form>
  );
}
