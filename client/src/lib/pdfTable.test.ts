import { describe, expect, it } from "vitest";
import { extractTable, type TextItem } from "./pdfTable";

// one piece of text on a page; amounts are right-aligned like real statements
const t = (text: string, x: number, y: number, page = 1, width = text.length * 4): TextItem => ({ text, x, y, width, height: 8, page });
const right = (text: string, rightEdge: number, y: number, page = 1) => t(text, rightEdge - text.length * 4, y, page);

// header columns: Date 40-60, Narration 120-156, Debit 360-380, Credit 440-464, Balance 520-548
const header = (y: number, page = 1) => [
  t("Date", 40, y, page),
  t("Narration", 120, y, page),
  right("Debit", 380, y, page),
  right("Credit", 464, y, page),
  right("Balance", 548, y, page),
];

describe("extractTable", () => {
  it("rebuilds rows and puts right-aligned amounts in the right column, leaving empty cells empty", () => {
    const table = extractTable([
      ...header(700),
      t("01-Nov-2026", 40, 684), t("SALARY NOV", 120, 684), right("450,000.00", 464, 684), right("512,340.50", 548, 684),
      t("02-Nov-2026", 40, 670), t("RENT", 120, 670), right("120,000.00", 380, 670), right("392,340.50", 548, 670),
    ]);

    expect(table).toEqual([
      ["Date", "Narration", "Debit", "Credit", "Balance"],
      ["01-Nov-2026", "SALARY NOV", "", "450,000.00", "512,340.50"],
      ["02-Nov-2026", "RENT", "120,000.00", "", "392,340.50"],
    ]);
  });

  it("skips account details above the header", () => {
    const table = extractTable([
      t("SAMPLE BANK PLC", 40, 760),
      t("Statement date: 08-Dec-2026", 40, 745),
      t("Opening balance: 62,340.50", 40, 730),
      ...header(700),
      t("01-Nov-2026", 40, 684), t("SALARY", 120, 684), right("450,000.00", 464, 684),
    ]);
    expect(table).toHaveLength(2);
    expect(table[1]![1]).toBe("SALARY");
  });

  it("joins a wrapped description onto its row", () => {
    const table = extractTable([
      ...header(700),
      t("12-Nov-2026", 40, 684), t("NIP TRF FROM CLIENT DESIGN", 120, 684), right("80,000.00", 464, 684),
      t("STUDIO LOGO PROJECT", 120, 674),
      t("14-Nov-2026", 40, 658), t("CHICKEN REPUBLIC", 120, 658), right("6,500.00", 380, 658),
    ]);

    expect(table.slice(1).map((r) => r[1])).toEqual(["NIP TRF FROM CLIENT DESIGN STUDIO LOGO PROJECT", "CHICKEN REPUBLIC"]);
  });

  it("ignores page footers and skips the header repeated on the next page", () => {
    const table = extractTable([
      ...header(700),
      t("01-Nov-2026", 40, 684), t("SALARY", 120, 684), right("450,000.00", 464, 684),
      t("Page 1 of 2", 270, 30),
      ...header(760, 2),
      t("02-Nov-2026", 40, 744, 2), t("RENT", 120, 744, 2), right("120,000.00", 380, 744, 2),
      t("Page 2 of 2", 270, 30, 2),
    ]);

    expect(table.slice(1).map((r) => r[1])).toEqual(["SALARY", "RENT"]);
  });

  it("merges words that pdf.js splits into separate pieces", () => {
    const table = extractTable([
      ...header(700),
      t("01-Nov-2026", 40, 684), t("POS", 120, 684, 1, 12), t("PURCHASE", 134, 684, 1, 34), t("SPAR", 170, 684, 1, 18),
      right("21,300.00", 380, 684),
    ]);
    expect(table[1]![1]).toBe("POS PURCHASE SPAR");
  });

  it("returns nothing when there is no header line", () => {
    expect(extractTable([t("Hello", 40, 700), t("01-Nov-2026", 40, 680)])).toEqual([]);
  });
});
