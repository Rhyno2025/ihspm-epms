import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { getSessionUser, can } from "@/lib/auth";
import { getModule } from "@/lib/modules";
import { listRecords, displayValue, computedDisplay } from "@/lib/crud";
import { audit } from "@/lib/db";
import { buildPdf, pdfHeader, pdfTable } from "@/lib/pdf";

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const url = new URL(req.url);
  const key = url.searchParams.get("module") || "";
  const format = url.searchParams.get("format") || "csv";
  const mod = getModule(key);
  if (!mod) return new Response("Unknown module", { status: 400 });
  if (mod.allowedRoles && !mod.allowedRoles.includes(user.role)) return new Response("Forbidden", { status: 403 });
  if (!can(user, mod.perm, "view")) return new Response("Forbidden", { status: 403 });

  const q = url.searchParams.get("q") || "";
  const from = url.searchParams.get("from") || "";
  const to = url.searchParams.get("to") || "";
  const sort = url.searchParams.get("sort") || "";
  const dir = url.searchParams.get("dir") || "";
  const filters: Record<string, string> = {};
  url.searchParams.forEach((v, k) => { if (k.startsWith("f_") && v) filters[k.slice(2)] = v; });

  const { rows } = listRecords(user, mod, { q, filters, from, to, sort, dir: dir || undefined, all: true });
  const cols = mod.fields.filter(fl => fl.type !== "file" || fl.name === "file");
  const comps = mod.computed || [];
  const headers = [...cols.map(f => f.label), ...comps.map(c => c.label)];
  const data = rows.map(r => [...cols.map(f => displayValue(f, r)), ...comps.map(c => computedDisplay(c, r))]);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `ihspm-${key}-${stamp}`;
  audit(user, "export", mod.perm, null, `Exported ${rows.length} ${mod.title} rows as ${format.toUpperCase()}`);

  if (format === "csv") {
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = "\uFEFF" + [headers.map(esc).join(","), ...data.map(r => r.map(esc).join(","))].join("\r\n");
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${base}.csv"` } });
  }
  if (format === "xlsx") {
    const ws = XLSX.utils.aoa_to_sheet([headers, ...data]);
    ws["!cols"] = headers.map(h => ({ wch: Math.min(40, Math.max(12, h.length + 4)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, mod.title.slice(0, 31));
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${base}.xlsx"` } });
  }
  if (format === "pdf") {
    const landscape = headers.length > 5;
    const pdf = await buildPdf((doc) => {
      pdfHeader(doc, mod.title, `${rows.length} record(s) · generated ${new Date().toLocaleDateString("en-GB")}${q ? ` · search: "${q}"` : ""}`);
      pdfTable(doc, headers, data, { fontSize: headers.length > 8 ? 6.5 : 7.5 });
    }, { layout: landscape ? "landscape" : "portrait" });
    return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${base}.pdf"` } });
  }
  return new Response("Unsupported format", { status: 400 });
}
