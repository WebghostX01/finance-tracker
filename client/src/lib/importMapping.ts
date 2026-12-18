// Turns the rows of an arbitrary bank-statement CSV into Trackr transactions.

export type DateFormat = "YMD" | "DMY" | "MDY";
export type AmountMode = "signed" | "split" | "typed";

export type Mapping = {
  date: string;
  dateFormat: DateFormat;
  amountMode: AmountMode;
  amount: string; // "signed" and "typed" modes
  moneyIn: string; // "split" mode
  moneyOut: string; // "split" mode
  typeColumn: string; // "typed" mode
  category: string; // "" = put every row in defaultCategory
  defaultCategory: string;
  note: string;
};

// what is sent to the server: may still be invalid, the server reports why per row
export type ImportRow = {
  date: string;
  amount: number | null;
  type: string;
  category: string;
  note: string;
};

export type CsvRecord = Record<string, string>;

const DATE_HEADER = /date/i;
const AMOUNT_HEADER = /amount|debit|credit|withdrawal|deposit|money in|money out|paid in|paid out|value|lodgement/i;

// A header row names a date column and at least one money column. Bank statements often have
// account details above the table, so readers use this to find where the table really starts.
export function isHeaderRow(cells: string[]): boolean {
  const texts = cells.map((c) => String(c ?? "").trim()).filter(Boolean);
  // short labels only: a sentence that happens to contain "date" isn't a header
  const labels = texts.filter((t) => t.length <= 30);
  return labels.some((t) => DATE_HEADER.test(t)) && labels.some((t) => AMOUNT_HEADER.test(t) && !DATE_HEADER.test(t));
}

const find = (headers: string[], pattern: RegExp) => headers.find((h) => pattern.test(h.toLowerCase())) ?? "";

export function guessMapping(headers: string[], sample: CsvRecord[]): Mapping {
  const date = find(headers, /date/);
  const moneyIn = find(headers, /credit|money in|deposit|paid in|inflow|lodgement/);
  const moneyOut = find(headers, /debit|money out|withdrawal|paid out|outflow/);
  const amount = find(headers, /amount|value|sum/);
  const typeColumn = find(headers, /^type$|transaction type|dr\s*\/\s*cr|cr\s*\/\s*dr/);

  const amountMode: AmountMode = moneyIn && moneyOut ? "split" : amount && typeColumn ? "typed" : "signed";

  return {
    date,
    dateFormat: guessDateFormat(sample.map((r) => r[date] ?? "")),
    amountMode,
    amount,
    moneyIn,
    moneyOut,
    typeColumn,
    category: find(headers, /category/),
    defaultCategory: "Imported",
    note: find(headers, /note|description|narration|details|remarks|memo|particulars|reference/),
  };
}

// Year first is unambiguous. For day/month order, a first part over 12 must be the day and a
// second part over 12 must be the month's day; with no clue, default to day first (as Nigerian banks write it).
export function guessDateFormat(values: string[]): DateFormat {
  if (values.some((v) => /^\s*\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(v))) return "YMD";
  for (const v of values) {
    const m = v.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!m) continue;
    if (Number(m[1]) > 12) return "DMY";
    if (Number(m[2]) > 12) return "MDY";
  }
  return "DMY";
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const fullYear = (y: number) => (y < 100 ? 2000 + y : y);

// returns YYYY-MM-DD, or the original text if it can't be read (the server then reports the row)
export function parseDate(raw: string, format: DateFormat): string {
  const text = raw.trim();

  // "05-Dec-2026", "5 December 2026", "05 Dec, 26"
  const named = text.match(/^(\d{1,2})[\s\-/.]+([A-Za-z]{3,})[\s\-/.,]+(\d{2,4})/);
  if (named) {
    const month = MONTHS.indexOf(named[2]!.slice(0, 3).toLowerCase()) + 1;
    if (month > 0) return `${fullYear(Number(named[3]))}-${pad(month)}-${pad(Number(named[1]))}`;
  }

  const parts = text.match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})/);
  if (!parts) return text;
  const [a, b, c] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (format === "YMD") return `${a}-${pad(b)}-${pad(c)}`;
  if (format === "DMY") return `${fullYear(c)}-${pad(b)}-${pad(a)}`;
  return `${fullYear(c)}-${pad(a)}-${pad(b)}`;
}

// "₦12,500.00", "NGN 1,500", "(2,000.00)", "-450" -> number; blank or unreadable -> null
export function parseAmount(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  let text = raw.trim();
  if (text === "") return null;
  const negative = /^\(.*\)$/.test(text) || text.includes("-");
  text = text.replace(/[^\d.]/g, "");
  if (text === "" || Number.isNaN(Number(text))) return null;
  const value = Number(text);
  return negative ? -value : value;
}

function parseType(raw: string | undefined): string {
  const text = (raw ?? "").trim().toLowerCase();
  if (/^(income|credit|cr|in|deposit|c)$/.test(text)) return "INCOME";
  if (/^(expense|debit|dr|out|withdrawal|d)$/.test(text)) return "EXPENSE";
  return text.toUpperCase(); // unknown: the server rejects it with a clear message
}

export function toImportRows(records: CsvRecord[], m: Mapping): ImportRow[] {
  return records.map((r) => {
    let amount: number | null;
    let type: string;

    if (m.amountMode === "split") {
      const moneyIn = parseAmount(r[m.moneyIn]) ?? 0;
      const moneyOut = parseAmount(r[m.moneyOut]) ?? 0;
      type = moneyIn > 0 ? "INCOME" : "EXPENSE";
      amount = moneyIn > 0 ? moneyIn : moneyOut > 0 ? moneyOut : null;
    } else if (m.amountMode === "typed") {
      const value = parseAmount(r[m.amount]);
      amount = value === null ? null : Math.abs(value);
      type = parseType(r[m.typeColumn]);
    } else {
      const value = parseAmount(r[m.amount]);
      amount = value === null ? null : Math.abs(value);
      type = value !== null && value < 0 ? "EXPENSE" : "INCOME";
    }

    return {
      date: parseDate(r[m.date] ?? "", m.dateFormat),
      amount,
      type,
      category: (m.category ? r[m.category] : "")?.trim() || m.defaultCategory.trim(),
      // bank narrations are often long: keep the first 200 characters (Trackr's note limit)
      note: (m.note ? r[m.note] : "")?.trim().replace(/\s+/g, " ").slice(0, 200) ?? "",
    };
  });
}
