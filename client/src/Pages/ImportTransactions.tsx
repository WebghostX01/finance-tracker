import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, CheckCircle2, FileUp, Lock } from "lucide-react";
import { api } from "../lib/api";
import { formatMoney, getCurrency, isConverted, toNaira } from "../lib/format";
import {
  guessMapping,
  toImportRows,
  type AmountMode,
  type CsvRecord,
  type DateFormat,
  type ImportRow,
  type Mapping,
} from "../lib/importMapping";
import { PasswordRequiredError, readStatement, UnreadableFileError, type Statement } from "../lib/readStatement";

const MAX_ROWS = 1000;
const PREVIEW_LIMIT = 200;
const SAMPLE_URL = "https://github.com/WebghostX01/finance-tracker/blob/main/docs/sample-bank-statement";
const ACCEPT = ".csv,text/csv,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,.pdf,application/pdf";

type RowStatus = "new" | "duplicate" | "error";
type Report = {
  summary: Record<RowStatus, number>;
  rows: { row: number; status: RowStatus; message?: string }[];
  newCategories: string[];
  created?: number;
};
type Step = "upload" | "map" | "preview" | "done";

const selectClass =
  "w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm outline-none focus:border-blue-500";
const primaryButton =
  "rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-inverse hover:bg-slate-800 disabled:opacity-40";
const secondaryButton =
  "rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50";

const statusStyle: Record<RowStatus, string> = {
  new: "bg-green-50 text-green-700",
  duplicate: "bg-slate-100 text-slate-600",
  error: "bg-red-50 text-red-700",
};

function errorMessage(err: unknown) {
  return axios.isAxiosError(err) ? err.response?.data?.error ?? "Could not reach the server" : "Something went wrong";
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="font-medium text-slate-700">{label}</span>
      {hint && <span className="ml-1 text-slate-400">{hint}</span>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

function ColumnSelect({
  headers,
  value,
  onChange,
  emptyLabel,
}: {
  headers: string[];
  value: string;
  onChange: (v: string) => void;
  emptyLabel: string;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
      <option value="">{emptyLabel}</option>
      {headers.map((h) => (
        <option key={h} value={h}>
          {h}
        </option>
      ))}
    </select>
  );
}

// which mapping fields still need a column before the preview can run
function missingFields(m: Mapping): string[] {
  const missing = [];
  if (!m.date) missing.push("the date column");
  if (m.amountMode === "split" && (!m.moneyIn || !m.moneyOut)) missing.push("both money in and money out columns");
  if (m.amountMode !== "split" && !m.amount) missing.push("the amount column");
  if (m.amountMode === "typed" && !m.typeColumn) missing.push("the type column");
  if (!m.category && !m.defaultCategory.trim()) missing.push("a category");
  return missing;
}

export default function ImportTransactions() {
  const [step, setStep] = useState<Step>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [passwordPrompt, setPasswordPrompt] = useState<{ incorrect: boolean } | null>(null);
  const [password, setPassword] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [records, setRecords] = useState<CsvRecord[]>([]);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [filter, setFilter] = useState<RowStatus | "all">("all");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Trackr's own exports are in naira, whatever currency is on screen; other files are read in it
  const isTrackrExport = headers.map((h) => h.trim().toLowerCase()).join(",") === "date,type,category,amount,note";
  const convertAmounts = isConverted() && !isTrackrExport;

  const update = (changes: Partial<Mapping>) => setMapping((m) => (m ? { ...m, ...changes } : m));

  // read a CSV, Excel or PDF file (optionally with a PDF password or a chosen Excel sheet)
  async function loadFile(chosen: File | undefined, options: { password?: string; sheet?: string } = {}) {
    if (!chosen) return;
    setError("");
    setBusy(true);
    try {
      const result = await readStatement(chosen, options);
      if (result.headers.length < 2 || result.records.length === 0) {
        setError("Couldn't find a header row (with a date and an amount column) and at least one transaction in that file.");
        return;
      }
      if (result.records.length > MAX_ROWS) {
        setError(`That file has ${result.records.length} rows. Split it into files of at most ${MAX_ROWS} rows.`);
        return;
      }
      setFile(chosen);
      setStatement(result);
      setPasswordPrompt(null);
      setPassword("");
      setHeaders(result.headers);
      setRecords(result.records);
      setMapping(guessMapping(result.headers, result.records.slice(0, 20)));
      setStep("map");
    } catch (err) {
      if (err instanceof PasswordRequiredError) {
        setFile(chosen);
        setPasswordPrompt({ incorrect: err.incorrect });
      } else {
        setError(err instanceof UnreadableFileError ? err.message : "Could not read that file.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function preview() {
    if (!mapping) return;
    const mapped = toImportRows(records, mapping).map((r) =>
      convertAmounts && r.amount !== null ? { ...r, amount: toNaira(r.amount) } : r
    );
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<Report>("/transactions/import", { rows: mapped, dryRun: true });
      setRows(mapped);
      setReport(data);
      setFilter(data.summary.error > 0 ? "error" : "all");
      setStep("preview");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function runImport() {
    if (!report) return;
    // only the rows the preview marked as new: errors and duplicates are left out
    const toImport = rows.filter((_, i) => report.rows[i]?.status === "new");
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<Report>("/transactions/import", { rows: toImport });
      setReport(data);
      setStep("done");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    setStep("upload");
    setReport(null);
    setRows([]);
    setPasswordPrompt(null);
    setPassword("");
    setError("");
  }

  const missing = mapping ? missingFields(mapping) : [];
  const visible = rows
    .map((row, i) => ({ row, number: i + 1, result: report?.rows[i] }))
    .filter((r) => filter === "all" || r.result?.status === filter);

  return (
    <div className="space-y-6">
      <div>
        <Link to="/transactions" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
          <ArrowLeft size={14} /> Transactions
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Import transactions</h1>
        <p className="mt-1 text-sm text-slate-500">
          Upload a bank statement (CSV, Excel or PDF) or a Trackr export. It's read in your browser, and you'll
          check everything before it's saved.
        </p>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {/* 1. upload */}
      {step === "upload" && !passwordPrompt && (
        <div className="rounded-xl border border-slate-200 bg-surface p-6">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 px-6 py-12 text-center hover:border-blue-400 hover:bg-slate-50">
            <FileUp size={28} className="text-slate-400" />
            <span className="font-medium text-slate-800">{busy ? "Reading file..." : "Choose a CSV, Excel or PDF file"}</span>
            <span className="text-sm text-slate-500">
              Up to {MAX_ROWS} transactions. Account details above the table are skipped automatically.
            </span>
            <input
              type="file"
              accept={ACCEPT}
              disabled={busy}
              className="sr-only"
              onChange={(e) => {
                loadFile(e.target.files?.[0]);
                e.target.value = ""; // allow choosing the same file again
              }}
            />
          </label>
          <p className="mt-4 text-sm text-slate-500">
            No file to hand? Try a sample bank statement as{" "}
            {(["csv", "xlsx", "pdf"] as const).map((ext, i) => (
              <span key={ext}>
                {i > 0 && (i === 2 ? " or " : ", ")}
                <a href={`${SAMPLE_URL}.${ext}`} target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline">
                  {ext === "xlsx" ? "Excel" : ext.toUpperCase()}
                </a>
              </span>
            ))}
            .
          </p>
        </div>
      )}

      {/* 1b. password-protected PDF */}
      {step === "upload" && passwordPrompt && file && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadFile(file, { password });
          }}
          className="space-y-4 rounded-xl border border-slate-200 bg-surface p-6"
        >
          <div className="flex items-start gap-3">
            <Lock size={20} className="mt-0.5 shrink-0 text-slate-500" />
            <div>
              <p className="font-medium text-slate-900">{file.name} is password-protected</p>
              <p className="mt-1 text-sm text-slate-500">
                Banks usually send the password in the email with the statement. It's only used to open the file here
                in your browser.
              </p>
            </div>
          </div>
          <label className="block text-sm">
            <span className="font-medium text-slate-700">PDF password</span>
            <input
              type="password"
              autoFocus
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${selectClass} mt-1 max-w-xs`}
            />
          </label>
          {passwordPrompt.incorrect && <p className="text-sm text-red-600">That password is incorrect. Try again.</p>}
          <div className="flex gap-3">
            <button type="button" onClick={startOver} className={secondaryButton}>
              Choose another file
            </button>
            <button type="submit" disabled={busy || !password} className={primaryButton}>
              {busy ? "Opening..." : "Open PDF"}
            </button>
          </div>
        </form>
      )}

      {/* 2. map columns */}
      {step === "map" && mapping && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-surface p-6">
          <p className="text-sm text-slate-600">
            <strong>{file?.name}</strong>: {records.length} rows. We've guessed which column is which; check and adjust.
          </p>

          {convertAmounts && (
            <p className="rounded-lg bg-blue-50 px-4 py-3 text-sm text-slate-700">
              Amounts in this file are read as <strong>{getCurrency()}</strong>, the currency you've chosen in Settings,
              and converted to naira at today's rate.
            </p>
          )}

          {statement?.kind === "pdf" && (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
              PDF reading is best effort: every bank lays out its statement differently. Compare the preview with your
              statement before importing. If rows are missing or columns look wrong, download the statement as CSV or
              Excel instead.
            </p>
          )}

          {statement && statement.sheetNames.length > 1 && file && (
            <Field label="Sheet">
              <select
                value={statement.sheet}
                disabled={busy}
                onChange={(e) => loadFile(file, { sheet: e.target.value })}
                className={`${selectClass} max-w-xs`}
              >
                {statement.sheetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  {headers.map((h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.slice(0, 3).map((r, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    {headers.map((h) => (
                      <td key={h} className="max-w-48 truncate whitespace-nowrap px-3 py-2 text-slate-700">
                        {r[h]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date column">
              <ColumnSelect headers={headers} value={mapping.date} onChange={(date) => update({ date })} emptyLabel="Choose…" />
            </Field>
            <Field label="Date format">
              <select
                value={mapping.dateFormat}
                onChange={(e) => update({ dateFormat: e.target.value as DateFormat })}
                className={selectClass}
              >
                <option value="DMY">Day first (31/12/2026)</option>
                <option value="MDY">Month first (12/31/2026)</option>
                <option value="YMD">Year first (2026-12-31)</option>
              </select>
            </Field>
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-slate-700">Amounts</legend>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["split", "Money in and money out columns"],
                  ["signed", "One column, negative = expense"],
                  ["typed", "Amount column + type column"],
                ] as [AmountMode, string][]
              ).map(([mode, label]) => (
                <label
                  key={mode}
                  className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${
                    mapping.amountMode === mode ? "border-slate-900 bg-slate-900 text-inverse" : "border-slate-300 text-slate-700"
                  }`}
                >
                  <input
                    type="radio"
                    name="amountMode"
                    value={mode}
                    checked={mapping.amountMode === mode}
                    onChange={() => update({ amountMode: mode })}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {mapping.amountMode === "split" ? (
                <>
                  <Field label="Money in" hint="(credit)">
                    <ColumnSelect headers={headers} value={mapping.moneyIn} onChange={(moneyIn) => update({ moneyIn })} emptyLabel="Choose…" />
                  </Field>
                  <Field label="Money out" hint="(debit)">
                    <ColumnSelect headers={headers} value={mapping.moneyOut} onChange={(moneyOut) => update({ moneyOut })} emptyLabel="Choose…" />
                  </Field>
                </>
              ) : (
                <Field label="Amount column">
                  <ColumnSelect headers={headers} value={mapping.amount} onChange={(amount) => update({ amount })} emptyLabel="Choose…" />
                </Field>
              )}
              {mapping.amountMode === "typed" && (
                <Field label="Type column" hint="(income / expense, credit / debit, CR / DR)">
                  <ColumnSelect headers={headers} value={mapping.typeColumn} onChange={(typeColumn) => update({ typeColumn })} emptyLabel="Choose…" />
                </Field>
              )}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category column">
              <ColumnSelect
                headers={headers}
                value={mapping.category}
                onChange={(category) => update({ category })}
                emptyLabel="None: put every row in one category"
              />
            </Field>
            {mapping.category ? (
              <Field label="If a row has no category">
                <input
                  value={mapping.defaultCategory}
                  maxLength={40}
                  onChange={(e) => update({ defaultCategory: e.target.value })}
                  className={selectClass}
                />
              </Field>
            ) : (
              <Field label="Category for every row">
                <input
                  value={mapping.defaultCategory}
                  maxLength={40}
                  onChange={(e) => update({ defaultCategory: e.target.value })}
                  className={selectClass}
                />
              </Field>
            )}
            <Field label="Description column" hint="(optional, saved as the note)">
              <ColumnSelect headers={headers} value={mapping.note} onChange={(note) => update({ note })} emptyLabel="None" />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
            {missing.length > 0 && <p className="mr-auto text-sm text-amber-700">Choose {missing.join(", ")}.</p>}
            <button type="button" onClick={startOver} className={secondaryButton}>
              Choose another file
            </button>
            <button type="button" onClick={preview} disabled={busy || missing.length > 0} className={primaryButton}>
              {busy ? "Checking..." : "Preview import"}
            </button>
          </div>
        </div>
      )}

      {/* 3. preview */}
      {step === "preview" && report && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-surface p-6">
          <div className="flex flex-wrap gap-2">
            {(["all", "new", "duplicate", "error"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-full px-3 py-1 text-sm font-medium ${
                  filter === f ? "bg-slate-900 text-inverse" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {f === "all"
                  ? `All ${rows.length}`
                  : f === "new"
                    ? `${report.summary.new} new`
                    : f === "duplicate"
                      ? `${report.summary.duplicate} duplicates`
                      : `${report.summary.error} errors`}
              </button>
            ))}
          </div>

          {report.newCategories.length > 0 && (
            <p className="text-sm text-slate-600">
              New categories will be created: <strong>{report.newCategories.join(", ")}</strong>
            </p>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Row</th>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Description</th>
                  <th className="px-3 py-2 font-medium">Category</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, PREVIEW_LIMIT).map(({ row, number, result }) => (
                  <tr key={number} className="border-t border-slate-100">
                    <td className="px-3 py-2 text-slate-400">{number}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-700">{row.date || "—"}</td>
                    <td className="max-w-64 truncate px-3 py-2 text-slate-700">{row.note || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-700">{row.category}</td>
                    <td
                      className={`whitespace-nowrap px-3 py-2 text-right font-medium ${
                        row.type === "INCOME" ? "text-green-600" : "text-slate-900"
                      }`}
                    >
                      {row.amount === null ? "—" : `${row.type === "INCOME" ? "+" : "−"}${formatMoney(row.amount)}`}
                    </td>
                    <td className="px-3 py-2">
                      {result && (
                        <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${statusStyle[result.status]}`}>
                          {result.status === "new" ? "New" : result.message}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 && <p className="p-6 text-center text-sm text-slate-500">No rows here.</p>}
          </div>
          {visible.length > PREVIEW_LIMIT && (
            <p className="text-xs text-slate-500">
              Showing the first {PREVIEW_LIMIT} of {visible.length} rows.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
            {(report.summary.error > 0 || report.summary.duplicate > 0) && (
              <p className="mr-auto text-sm text-slate-500">Duplicates and rows with errors will be skipped.</p>
            )}
            <button type="button" onClick={() => setStep("map")} className={secondaryButton}>
              Back
            </button>
            <button type="button" onClick={runImport} disabled={busy || report.summary.new === 0} className={primaryButton}>
              {busy
                ? "Importing..."
                : `Import ${report.summary.new} transaction${report.summary.new === 1 ? "" : "s"}`}
            </button>
          </div>
        </div>
      )}

      {/* 4. done */}
      {step === "done" && report && (
        <div className="rounded-xl border border-slate-200 bg-surface p-8 text-center">
          <CheckCircle2 size={36} className="mx-auto text-green-600" />
          <p className="mt-3 text-lg font-semibold text-slate-900">
            Imported {report.created} transaction{report.created === 1 ? "" : "s"}
          </p>
          {report.newCategories.length > 0 && (
            <p className="mt-1 text-sm text-slate-500">New categories: {report.newCategories.join(", ")}</p>
          )}
          <div className="mt-6 flex justify-center gap-3">
            <button type="button" onClick={startOver} className={secondaryButton}>
              Import another file
            </button>
            <Link to="/transactions" className={primaryButton}>
              View transactions
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
