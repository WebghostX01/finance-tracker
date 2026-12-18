// Rebuilds a bank statement's table from a PDF. A PDF has no table inside it, only pieces of text
// placed at x/y positions, so we: group the pieces into lines, find the header line, assign every
// piece to the column whose header sits above it, and join wrapped descriptions onto their row.

import { isHeaderRow } from "./importMapping";

export type TextItem = {
  text: string;
  x: number; // left edge
  y: number; // baseline; PDF y grows upwards
  width: number;
  height: number; // roughly the font size
  page: number;
};

type Cell = { text: string; x0: number; x1: number };
type Line = { page: number; y: number; height: number; cells: Cell[] };

// a cell that starts a new transaction: "01-Nov-2026", "01/11/2026", "2026-11-01", "1 Nov 26"
const DATE_CELL = /^(\d{1,2}[\s\-/.]+([A-Za-z]{3,9}|\d{1,2})[\s\-/.,]+\d{2,4}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})$/;

function toLines(items: TextItem[]): Line[] {
  const sorted = items
    .filter((i) => i.text.trim() !== "")
    .sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);

  const lines: Line[] = [];
  for (const item of sorted) {
    const last = lines.at(-1);
    // same line: same page and baselines within a third of the font size
    if (last && last.page === item.page && Math.abs(last.y - item.y) <= Math.max(2, item.height / 3)) {
      last.cells.push({ text: item.text, x0: item.x, x1: item.x + item.width });
    } else {
      lines.push({ page: item.page, y: item.y, height: item.height || 10, cells: [{ text: item.text, x0: item.x, x1: item.x + item.width }] });
    }
  }

  // within a line, pieces closer than about one space apart belong to the same cell
  for (const line of lines) {
    line.cells.sort((a, b) => a.x0 - b.x0);
    const merged: Cell[] = [];
    for (const cell of line.cells) {
      const prev = merged.at(-1);
      if (prev && cell.x0 - prev.x1 < line.height * 0.6) {
        const gap = cell.x0 - prev.x1 > line.height * 0.15 ? " " : "";
        prev.text = `${prev.text}${gap}${cell.text}`.replace(/\s+/g, " ");
        prev.x1 = Math.max(prev.x1, cell.x1);
      } else {
        merged.push({ ...cell, text: cell.text.replace(/\s+/g, " ") });
      }
    }
    line.cells = merged.map((c) => ({ ...c, text: c.text.trim() }));
  }
  return lines;
}

// the column for a cell: the header it overlaps most, otherwise the nearest header
function columnFor(cell: Cell, headers: Cell[]): number {
  let best = 0;
  let bestScore = -Infinity;
  headers.forEach((h, i) => {
    const overlap = Math.min(cell.x1, h.x1) - Math.max(cell.x0, h.x0);
    const distance = Math.abs((cell.x0 + cell.x1) / 2 - (h.x0 + h.x1) / 2);
    const score = overlap > 0 ? 1000 + overlap : -distance;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

const lineText = (line: Line) => line.cells.map((c) => c.text.toLowerCase()).join("|");

// Returns the table as rows of cells, header first; an empty array if no header line was found.
export function extractTable(items: TextItem[]): string[][] {
  const lines = toLines(items);
  const headerIndex = lines.findIndex((l) => isHeaderRow(l.cells.map((c) => c.text)));
  if (headerIndex === -1) return [];

  const header = lines[headerIndex]!;
  const headerText = lineText(header);
  const dateColumn = header.cells.findIndex((c) => /date/i.test(c.text));
  const rows: string[][] = [];
  let previous: Line | null = null;

  for (const line of lines.slice(headerIndex + 1)) {
    if (lineText(line) === headerText) {
      previous = null; // the header repeated at the top of a new page
      continue;
    }

    const cells = Array<string>(header.cells.length).fill("");
    for (const cell of line.cells) {
      const col = columnFor(cell, header.cells);
      cells[col] = cells[col] ? `${cells[col]} ${cell.text}` : cell.text;
    }

    if (DATE_CELL.test(cells[dateColumn] ?? "")) {
      rows.push(cells);
      previous = line;
      continue;
    }

    // no date: a wrapped description belongs to the row just above it, if it is close enough.
    // Anything else (page footers, totals, notes far below the table) is ignored.
    const lastRow = rows.at(-1);
    const closeBelow =
      previous !== null && line.page === previous.page && previous.y - line.y <= previous.height * 2.2;
    if (lastRow && closeBelow) {
      cells.forEach((text, col) => {
        if (text && col !== dateColumn) lastRow[col] = `${lastRow[col]} ${text}`.trim();
      });
      previous = line;
    }
  }

  return [header.cells.map((c) => c.text), ...rows];
}
