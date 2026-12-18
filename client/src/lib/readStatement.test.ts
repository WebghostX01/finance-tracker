import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { guessMapping, isHeaderRow, toImportRows } from "./importMapping";
import { extractTable } from "./pdfTable";
import { excelRows, fileKind, findHeaderRow, rowsToStatement, textItems } from "./readStatement";

const sample = (ext: string) => new URL(`../../../docs/sample-bank-statement.${ext}`, import.meta.url);

// what the import would send to the server, from rows of cells
function importRows(rows: string[][]) {
  const { headers, records } = rowsToStatement(rows);
  return toImportRows(records, guessMapping(headers, records.slice(0, 20)));
}

describe("isHeaderRow / findHeaderRow", () => {
  it("recognises a header with a date and a money column", () => {
    expect(isHeaderRow(["Trans. Date", "Value Date", "Narration", "Debit", "Credit", "Balance"])).toBe(true);
    expect(isHeaderRow(["Date", "Description", "Amount"])).toBe(true);
  });

  it("rejects rows that only mention a date, or are sentences", () => {
    expect(isHeaderRow(["Date", "Value Date", "Narration"])).toBe(false); // no money column
    expect(isHeaderRow(["Statement date: 08-Dec-2026 for the amount shown below in your account"])).toBe(false);
    expect(isHeaderRow(["01-Nov-2026", "SALARY", "", "450,000.00"])).toBe(false);
  });

  it("finds the header below account details, or falls back to the first row", () => {
    const rows = [["SAMPLE BANK PLC"], ["Account number", "0123456789"], [], ["Date", "Narration", "Amount"], ["2026-11-01", "x", "5"]];
    expect(findHeaderRow(rows)).toBe(3);
    expect(findHeaderRow([["a", "b"], ["c", "d"]])).toBe(0);
  });
});

describe("rowsToStatement", () => {
  it("names blank and repeated headers, and drops blank rows", () => {
    const { headers, records } = rowsToStatement([
      ["Date", "Amount", "", "Amount"],
      ["2026-11-01", "5", "x", "6"],
      ["", "", "", ""],
    ]);
    expect(headers).toEqual(["Date", "Amount", "Column 3", "Amount (2)"]);
    expect(records).toEqual([{ Date: "2026-11-01", Amount: "5", "Column 3": "x", "Amount (2)": "6" }]);
  });
});

describe("fileKind", () => {
  it.each([
    ["statement.CSV", "csv"],
    ["statement.xlsx", "excel"],
    ["old.xls", "excel"],
    ["statement.pdf", "pdf"],
    ["photo.png", null],
  ])("%s -> %s", (name, kind) => expect(fileKind(name)).toBe(kind));
});

describe("the sample statement reads the same from CSV, Excel and PDF", () => {
  const csvRows = Papa.parse<string[]>(readFileSync(sample("csv"), "utf8"), { skipEmptyLines: "greedy" }).data;
  const expected = importRows(csvRows);

  it("CSV: 15 transactions with dates converted and debit/credit turned into types", () => {
    expect(expected).toHaveLength(15);
    expect(expected[0]).toEqual({
      date: "2026-11-01",
      amount: 450000,
      type: "INCOME",
      category: "Imported",
      note: "SALARY NOV 2026 ACME TECHNOLOGIES LTD",
    });
    expect(expected[1]).toMatchObject({ amount: 120000, type: "EXPENSE" });
  });

  it("Excel: picks the Transactions sheet, skips account details, reads real date cells", () => {
    const data = readFileSync(sample("xlsx"));
    const { rows, sheetNames, sheet } = excelRows(XLSX, data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));

    expect(sheetNames).toEqual(["Summary", "Transactions"]);
    expect(sheet).toBe("Transactions");
    expect(importRows(rows)).toEqual(expected);
  });

  it("PDF: rebuilds the table across both pages, including the wrapped narration", async () => {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(sample("pdf"))) }).promise;
    const items = [];
    for (let n = 1; n <= doc.numPages; n++) {
      items.push(...textItems(n, await (await doc.getPage(n)).getTextContent()));
    }

    expect(doc.numPages).toBe(2);
    expect(importRows(extractTable(items))).toEqual(expected);
  });
});
