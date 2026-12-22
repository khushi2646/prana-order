// Excel export for the stock check: ONE sheet, diamonds first, then coloured stones and coloured diamonds.
import { SECTIONS, SECTION_TITLE, refText, type CheckLine } from './logic';

export const EXPORT_HEADER = ['Shape', 'Size', 'Colour', 'Required', 'In Stock', 'Shortfall', 'References'];

export function buildExportRows(title: string, note: string, lines: CheckLine[]): { rows: (string | number)[][]; headings: number[]; headers: number[] } {
  const rows: (string | number)[][] = [[title], [note], []];
  const headings: number[] = [], headers: number[] = [];
  for (const s of SECTIONS) {
    const list = lines.filter(l => l.section === s);
    headings.push(rows.length); rows.push([SECTION_TITLE[s]]);
    headers.push(rows.length); rows.push(EXPORT_HEADER);
    if (!list.length) rows.push(['Nothing in this section']);
    for (const l of list) rows.push([l.shape, l.size, l.colour, l.required, l.available, l.shortfall, l.refs.map(refText).join(', ')]);
    rows.push([]);
  }
  return { rows, headings, headers };
}

/** `xlsx` is loaded only when the button is pressed, so it stays out of the page bundle. */
export async function exportStockCheck(opts: { title: string; note: string; lines: CheckLine[]; fileName: string }) {
  const XLSX = await import('xlsx');
  const { rows, headings, headers } = buildExportRows(opts.title, opts.note, opts.lines);
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const bold = { font: { bold: true } }, big = { font: { bold: true, sz: 14 } };
  const style = (r: number, c: number, s: object) => { const cell = sheet[XLSX.utils.encode_cell({ r, c })]; if (cell) cell.s = s; };
  style(0, 0, big);
  headings.forEach(r => style(r, 0, bold));
  headers.forEach(r => EXPORT_HEADER.forEach((_, c) => style(r, c, bold)));
  sheet['!cols'] = [{ wch: 14 }, { wch: 13 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 64 }];
  sheet['!merges'] = [0, 1, ...headings].map(r => ({ s: { r, c: 0 }, e: { r, c: 6 } }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Stock check');
  XLSX.writeFile(book, opts.fileName, { cellStyles: true });
}
