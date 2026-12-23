import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { getSessionUser, can } from "@/lib/auth";
import { buildReport, REPORTS } from "@/lib/reports";
import { audit } from "@/lib/db";
import { buildPdf, pdfHeader, pdfTable, pdfKeyValues } from "@/lib/pdf";

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!can(user, "reports", "view")) return new Response("Forbidden", { status: 403 });
  const url = new URL(req.url);
  const key = url.searchParams.get("report") || "executive";
  const format = url.searchParams.get("format") || "csv";
  const from = url.searchParams.get("from") || "";
  const to = url.searchParams.get("to") || "";
  if (!REPORTS.some(r => r.key === key)) return new Response("Unknown report", { status: 400 });
  const rep = buildReport(user, key, from, to);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `ihspm-report-${key}-${stamp}`;
  audit(user, "export", "reports", null, `Report "${rep.title}" exported as ${format.toUpperCase()}`);

  if (format === "csv") {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [rep.headers.map(esc).join(","), ...rep.rows.map(r => r.map(esc).join(","))];
    lines.push("", esc("Summary"), ...rep.summary.map(s => `${esc(s.label)},${esc(s.value)}`));
    return new Response("\uFEFF" + lines.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.csv"` } });
  }
  if (format === "xlsx") {
    const ws = XLSX.utils.aoa_to_sheet([rep.headers, ...rep.rows, [], ["Summary"], ...rep.summary.map(s => [s.label, s.value])]);
    ws["!cols"] = rep.headers.map(h => ({ wch: Math.min(40, Math.max(12, String(h).length + 4)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, rep.title.slice(0, 31));
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${base}.xlsx"` } });
  }
  if (format === "pdf") {
    const pdf = await buildPdf((doc) => {
      pdfHeader(doc, rep.title, rep.subtitle);
      if (rep.summary.length > 0) {
        pdfKeyValues(doc, rep.summary.map(s => [s.label, s.value] as [string, string]), Math.min(4, rep.summary.length));
        doc.moveDown(0.5);
      }
      pdfTable(doc, rep.headers, rep.rows.map(r => r.map(v => String(v ?? ""))), { fontSize: rep.headers.length > 9 ? 6 : 7.5 });
    }, { layout: rep.headers.length > 5 ? "landscape" : "portrait" });
    return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${base}.pdf"` } });
  }
  return new Response("Unsupported format", { status: 400 });
}
