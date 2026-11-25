import ExcelJS from 'exceljs';
import { type Response } from 'express';

/** Neutralizes spreadsheet formula injection (=, +, -, @ at cell start). */
function safeCell(v: unknown): string | number {
  if (typeof v === 'number') return v;
  const s = v == null ? '' : String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** Streams rows as CSV (UTF-8 BOM, `;` separator for Turkish Excel) or XLSX. */
export async function sendExport(res: Response, rows: Record<string, unknown>[], name: string, format: 'csv' | 'xlsx') {
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `${name}-${stamp}.${format}`;
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  const headers = rows[0] ? Object.keys(rows[0]) : [];

  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    const esc = (v: unknown) => {
      const s = String(safeCell(v));
      return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.map(esc).join(';'), ...rows.map((r) => headers.map((h) => esc(r[h])).join(';'))];
    // UTF-8 byte order mark so Excel opens Turkish characters correctly.
    res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
    return;
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Cozomia';
  const ws = wb.addWorksheet(name.slice(0, 31));
  ws.columns = headers.map((h) => ({ header: h, key: h, width: Math.min(40, Math.max(12, h.length + 4)) }));
  ws.getRow(1).font = { bold: true };
  for (const r of rows) ws.addRow(Object.fromEntries(headers.map((h) => [h, safeCell(r[h])])));
  res.send(Buffer.from(await wb.xlsx.writeBuffer()));
}
