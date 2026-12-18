// Reads a CSV, Excel or PDF bank statement into the same shape: column headers plus one record per
// row. Everything happens in the browser; the file itself is never uploaded.
import Papa from "papaparse";
import { isHeaderRow, type CsvRecord } from "./importMapping";
import { extractTable, type TextItem } from "./pdfTable";

export type FileKind = "csv" | "excel" | "pdf";

export type Statement = {
  kind: FileKind;
  headers: string[];
  records: CsvRecord[];
  sheetNames: string[]; // Excel only: every sheet, so the user can pick another one
  sheet: string;
};

export class PasswordRequiredError extends Error {
  incorrect: boolean; // true when a password was given but was wrong
  constructor(incorrect: boolean) {
    super(incorrect ? "That password is incorrect." : "This PDF is password-protected.");
    this.incorrect = incorrect;
  }
}

export class UnreadableFileError extends Error {}

export function fileKind(name: string): FileKind | null {
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "csv") return "csv";
  if (ext === "xlsx" || ext === "xls") return "excel";
  if (ext === "pdf") return "pdf";
  return null;
}

// the header row is the first one that looks like one within the first 30 rows (default: the first row)
export function findHeaderRow(rows: string[][]): number {
  const index = rows.slice(0, 30).findIndex(isHeaderRow);
  return index === -1 ? 0 : index;
}

// rows of cells -> headers + records, skipping anything above the header row and blank rows
export function rowsToStatement(rows: string[][]): Pick<Statement, "headers" | "records"> {
  const start = findHeaderRow(rows);
  const seen = new Map<string, number>();
  const headers = (rows[start] ?? []).map((raw, i) => {
    const name = String(raw ?? "").replace(/^\uFEFF/, "").trim() || `Column ${i + 1}`;
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name} (${count})`; // keep duplicate header names apart
  });

  const records = rows
    .slice(start + 1)
    .filter((row) => row.some((cell) => String(cell ?? "").trim() !== ""))
    .map((row) => Object.fromEntries(headers.map((h, i) => [h, String(row[i] ?? "").trim()])));

  return { headers, records };
}

// --- CSV ---------------------------------------------------------------------------------------

function readCsv(file: File): Promise<string[][]> {
  return new Promise((resolve, reject) => {
    Papa.parse<string[]>(file, {
      header: false,
      skipEmptyLines: "greedy",
      complete: (result) => resolve(result.data),
      error: () => reject(new UnreadableFileError("Could not read that CSV file.")),
    });
  });
}

// --- Excel -------------------------------------------------------------------------------------

type SheetJS = typeof import("xlsx");

// a cell as text: real Excel dates become YYYY-MM-DD, numbers stay plain (12500.5)
function excelCell(value: unknown): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  return value === null || value === undefined ? "" : String(value);
}

export function excelRows(XLSX: SheetJS, data: ArrayBuffer, sheet?: string) {
  const workbook = XLSX.read(data, { type: "array", cellDates: true });
  const sheetNames = workbook.SheetNames;
  // the chosen sheet, otherwise the first one that has a header row
  const name =
    sheet && sheetNames.includes(sheet)
      ? sheet
      : sheetNames.find((n) => {
          const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[n]!, { header: 1, defval: "" });
          return rows.slice(0, 30).some((r) => isHeaderRow(r.map(excelCell)));
        }) ?? sheetNames[0]!;

  const rows = XLSX.utils
    .sheet_to_json<unknown[]>(workbook.Sheets[name]!, { header: 1, raw: true, defval: "", UTC: true })
    .map((row) => row.map(excelCell));
  return { rows, sheetNames, sheet: name };
}

// --- PDF ---------------------------------------------------------------------------------------

type PdfTextContent = { items: object[] };

// pdf.js text content -> positioned text pieces
export function textItems(page: number, content: PdfTextContent): TextItem[] {
  return content.items
    .filter((i): i is { str: string; transform: number[]; width: number; height: number } => "str" in i)
    .map((i) => ({
      text: i.str,
      x: i.transform[4]!,
      y: i.transform[5]!,
      width: i.width,
      height: i.height || Math.abs(i.transform[3]!) || 10,
      page,
    }));
}

async function readPdf(file: File, password?: string): Promise<string[][]> {
  // The legacy build: the modern one relies on very new JavaScript (e.g. Math.sumPrecise when decrypting
  // password-protected PDFs) that many phones and older browsers don't have yet.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // always point pdf.js at the worker file Vite bundled: its own default path doesn't exist in our build
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;

  const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password });
  let doc;
  try {
    doc = await loading.promise;
  } catch (err) {
    // check the name, not instanceof: errors cross from pdf.js's worker and may be a different class instance
    const reason = err as { name?: string; code?: number };
    if (reason?.name === "PasswordException") {
      throw new PasswordRequiredError(reason.code === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
    }
    throw new UnreadableFileError("Could not read that PDF. It may be damaged.");
  }

  const items: TextItem[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    items.push(...textItems(n, await page.getTextContent()));
  }
  await loading.destroy();

  if (items.every((i) => i.text.trim() === "")) {
    throw new UnreadableFileError(
      "This PDF has no text in it: it's probably a scanned image. Download your statement as CSV or Excel instead."
    );
  }
  const table = extractTable(items);
  if (table.length < 2) {
    throw new UnreadableFileError(
      "Couldn't find a transactions table in this PDF. Try downloading the statement as CSV or Excel instead."
    );
  }
  return table;
}

// --- entry point -------------------------------------------------------------------------------

export async function readStatement(file: File, options: { password?: string; sheet?: string } = {}): Promise<Statement> {
  const kind = fileKind(file.name);
  if (!kind) throw new UnreadableFileError("Choose a .csv, .xlsx, .xls or .pdf file.");

  let rows: string[][];
  let sheetNames: string[] = [];
  let sheet = "";

  if (kind === "csv") {
    rows = await readCsv(file);
  } else if (kind === "excel") {
    const XLSX = await import("xlsx"); // loaded only when needed: it's large
    try {
      ({ rows, sheetNames, sheet } = excelRows(XLSX, await file.arrayBuffer(), options.sheet));
    } catch {
      throw new UnreadableFileError("Could not read that Excel file. It may be damaged or password-protected.");
    }
  } else {
    rows = await readPdf(file, options.password);
  }

  return { kind, sheetNames, sheet, ...rowsToStatement(rows) };
}
