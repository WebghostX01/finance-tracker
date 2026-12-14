import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { formatMoney } from "../lib/format";
import TransactionModal from "../components/TransactionsModal";
import type { Category, Transaction, TransactionType } from "../types";

type ModalState = { open: boolean; type: TransactionType; transaction: Transaction | null };

const filterClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500";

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
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [modal, setModal] = useState<ModalState>({ open: false, type: "EXPENSE", transaction: null });

  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    api.get<Category[]>("/categories").then((res) => setCategories(res.data));
  }, [reloadKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");

    api
      .get<Transaction[]>("/transactions", {
        params: { month: month || undefined, categoryId: categoryId || undefined },
      })
      .then((res) => {
        if (!cancelled) setTransactions(res.data);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load your transactions.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [month, categoryId, reloadKey]);

  async function handleDelete(t: Transaction) {
    const label = `${t.type === "INCOME" ? "income" : "expense"} of ${formatMoney(Number(t.amount))}`;
    if (!window.confirm(`Delete this ${label}?`)) return;
    try {
      await api.delete(`/transactions/${t.id}`);
      reload();
    } catch {
      setError("Could not delete the transaction.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Transactions</h1>
          <p className="mt-1 text-sm text-slate-500">Everything you've earned and spent.</p>
        </div>
        <button
          onClick={() => setModal({ open: true, type: "EXPENSE", transaction: null })}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          <Plus size={16} /> Add transaction
        </button>
      </div>

      {/* filters */}
      <div className="flex flex-wrap gap-3">
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={filterClass} />
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={filterClass}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {month && (
          <button onClick={() => setMonth("")} className="text-sm text-slate-500 hover:underline">
            Show all months
          </button>
        )}
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {/* list */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {loading && transactions.length === 0 ? (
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
                    onClick={() => handleDelete(t)}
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
      </div>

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