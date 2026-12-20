import { useState } from "react";
import { Link } from "react-router-dom";
import { Download, Pencil, Plus, Repeat, Trash2, Upload } from "lucide-react";
import { api } from "../lib/api";
import { formatMoney } from "../lib/format";
import TransactionModal from "../components/TransactionsModal";
import ConfirmDialog from "../components/ConfirmDialog";
import Select from "../components/Select";
import { useToast } from "../context/useToast";
import { useApiGet } from "../hooks/useApiGet";
import type { Category, Transaction, TransactionPage, TransactionType } from "../types";

type ModalState = { open: boolean; type: TransactionType; transaction: Transaction | null };

const secondaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";

const filterClass =
  "rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm outline-none focus:border-blue-500";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function Transactions() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [categoryId, setCategoryId] = useState("");
  const toast = useToast();
  const [toDelete, setToDelete] = useState<{ open: boolean; transaction: Transaction | null }>({
    open: false,
    transaction: null,
  });
  const [exporting, setExporting] = useState(false);
  const [modal, setModal] = useState<ModalState>({ open: false, type: "EXPENSE", transaction: null });

  const { data: categories, refetch: refetchCategories } = useApiGet<Category[]>("/categories");
  const filters = { month: month || undefined, categoryId: categoryId || undefined };
  const list = useApiGet<TransactionPage>("/transactions", filters, "Could not load your transactions.");
  const first = list.data;

  // pages added with "Load more". They belong to one first page: when the filters change or the
  // list reloads, the first page is a new object and these stop counting (no effect needed to reset).
  const [more, setMore] = useState<{ base: TransactionPage | null; items: Transaction[]; nextCursor: string | null }>({
    base: null,
    items: [],
    nextCursor: null,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const moreCounts = first !== null && more.base === first;
  const transactions = [...(first?.items ?? []), ...(moreCounts ? more.items : [])];
  const nextCursor = moreCounts ? more.nextCursor : (first?.nextCursor ?? null);
  const error = list.error;

  async function loadMore() {
    if (!first || !nextCursor) return;
    setLoadingMore(true);
    try {
      const res = await api.get<TransactionPage>("/transactions", { params: { ...filters, cursor: nextCursor } });
      setMore((prev) => ({
        base: first,
        items: [...(prev.base === first ? prev.items : []), ...res.data.items],
        nextCursor: res.data.nextCursor,
      }));
    } catch {
      toast.error("Could not load more transactions.");
    } finally {
      setLoadingMore(false);
    }
  }

  // after a save or delete: the list may have changed, and a new category may have been created
  function reload() {
    list.refetch();
    refetchCategories();
  }

  const describe = (t: Transaction) =>
    `${t.type === "INCOME" ? "income" : "expense"} of ${formatMoney(Number(t.amount))}`;

  async function deleteTransaction() {
    const t = toDelete.transaction;
    if (!t) return;
    try {
      await api.delete(`/transactions/${t.id}`);
      toast.success(`Deleted the ${describe(t)}`);
      reload();
    } catch {
      toast.error("Could not delete the transaction.");
    }
  }

  // download what's currently shown (same filters) as a CSV file
  async function handleExport() {
    setExporting(true);
    try {
      const res = await api.get<Blob>("/transactions/export", {
        params: { month: month || undefined, categoryId: categoryId || undefined },
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `trackr-transactions-${month || "all"}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Export downloaded");
    } catch {
      toast.error("Could not export your transactions.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Transactions</h1>
          <p className="mt-1 text-sm text-slate-500">Everything you've earned and spent.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/import" className={secondaryButton}>
            <Upload size={16} /> Import CSV
          </Link>
          <button onClick={handleExport} disabled={exporting} className={secondaryButton}>
            <Download size={16} /> {exporting ? "Exporting..." : "Export CSV"}
          </button>
          <button
            onClick={() => setModal({ open: true, type: "EXPENSE", transaction: null })}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-inverse hover:bg-slate-800"
          >
            <Plus size={16} /> Add transaction
          </button>
        </div>
      </div>

      {/* filters */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="month"
          aria-label="Month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className={filterClass}
        />
        <Select
          ariaLabel="Category"
          className="w-full sm:w-52"
          value={categoryId}
          onChange={setCategoryId}
          options={[
            { value: "", label: "All categories" },
            ...(categories ?? []).map((c) => ({ value: String(c.id), label: c.name })),
          ]}
        />
        {month && (
          <button onClick={() => setMonth("")} className="text-sm text-slate-500 hover:underline">
            Show all months
          </button>
        )}
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {/* what the filters match, across every page */}
      {first && first.total > 0 && (
        <p className="text-sm text-slate-600" data-testid="list-summary">
          {first.total} {first.total === 1 ? "transaction" : "transactions"}
          <span className="mx-2 text-slate-300">·</span>
          Income <span className="font-medium text-green-600">{formatMoney(Number(first.totals.income))}</span>
          <span className="mx-2 text-slate-300">·</span>
          Expenses <span className="font-medium text-slate-900">{formatMoney(Number(first.totals.expense))}</span>
        </p>
      )}

      {/* list */}
      <div className="rounded-xl border border-slate-200 bg-surface">
        {list.loading && transactions.length === 0 ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">
            No transactions found. Add one, or change the filters.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {transactions.map((t) => (
              <li key={t.id} className="flex items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{t.note || t.category.name}</p>
                  <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5">{t.category.name}</span>
                    {formatDate(t.date)}
                    {t.recurringId !== null && (
                      <Link
                        to="/recurring"
                        title="Added by a recurring transaction"
                        aria-label="Recurring"
                        className="text-slate-400 hover:text-slate-600"
                      >
                        <Repeat size={12} />
                      </Link>
                    )}
                  </p>
                </div>

                <p className={`text-sm font-semibold ${t.type === "INCOME" ? "text-green-600" : "text-slate-900"}`}>
                  {t.type === "INCOME" ? "+" : "−"}
                  {formatMoney(Number(t.amount))}
                </p>

                <div className="flex gap-1">
                  <button
                    onClick={() => setModal({ open: true, type: t.type, transaction: t })}
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                    aria-label="Edit"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    onClick={() => setToDelete({ open: true, transaction: t })}
                    className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    aria-label="Delete"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {first && transactions.length > 0 && first.total > transactions.length && (
          <div className="flex flex-col items-center gap-2 border-t border-slate-100 px-4 py-3 sm:flex-row sm:justify-between">
            <p className="text-xs text-slate-500">
              Showing {transactions.length} of {first.total}
            </p>
            <button onClick={loadMore} disabled={loadingMore || !nextCursor} className={secondaryButton}>
              {loadingMore ? "Loading..." : "Load more"}
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={toDelete.open}
        title="Delete transaction?"
        message={toDelete.transaction ? `This ${describe(toDelete.transaction)} will be removed for good.` : ""}
        onConfirm={deleteTransaction}
        onClose={() => setToDelete((d) => ({ ...d, open: false }))}
      />

      <TransactionModal
        open={modal.open}
        defaultType={modal.type}
        transaction={modal.transaction}
        onClose={() => setModal((m) => ({ ...m, open: false }))}
        onSaved={reload}
      />
    </div>
  );
}