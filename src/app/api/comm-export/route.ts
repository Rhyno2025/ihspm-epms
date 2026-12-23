import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { getSessionUser, can } from "@/lib/auth";
import { audit } from "@/lib/db";
import { buildPdf, pdfHeader, pdfTable, pdfKeyValues } from "@/lib/pdf";
import { commExportTable, getCommDashboard, type CommFilters } from "@/lib/comm-report";

function parseFilters(url: URL): CommFilters {
  const n = (k: string) => { const v = url.searchParams.get(k); const x = v ? parseInt(v, 10) : NaN; return isNaN(x) ? null : x; };
  return {
    from: url.searchParams.get("from") || undefined, to: url.searchParams.get("to") || undefined,
    countryId: n("country"), buildingId: n("building"), departmentId: n("department"),
    employeeId: n("employee"), tenantId: n("tenant"), category: url.searchParams.get("category") || undefined,
    status: url.searchParams.get("status") || undefined, channel: url.searchParams.get("channel") || undefined,
  };
}

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!can(user, "communications", "view")) return new Response("Forbidden", { status: 403 });
  const url = new URL(req.url);
  const format = url.searchParams.get("format") || "xlsx";
  const filters = parseFilters(url);
  const { headers, data, rows } = commExportTable(filters);
  const stats = getCommDashboard(filters).stats;
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `ihspm-communications-${stamp}`;
  audit(user, "export", "communications", null, `Communication report exported as ${format.toUpperCase()} (${rows.length} records)`);

  if (format === "xlsx") {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, ...data]);
    ws["!cols"] = headers.map((h, i) => ({ wch: i === 4 ? 60 : Math.min(38, Math.max(12, h.length + 4)) }));
    XLSX.utils.book_append_sheet(wb, ws, "Communication History");
    const summary = XLSX.utils.aoa_to_sheet([
      ["IHSPM Communication Report", `Generated ${new Date().toLocaleString("en-GB")}`],
      ["Total messages sent", stats.totalMessagesSent], ["Messages received (recipients)", stats.messagesReceived],
      ["Unread messages", stats.unreadMessages], ["Requiring response", stats.requiringResponse],
      ["Pending responses", stats.pendingResponses], ["Overdue responses", stats.overdueResponses],
      ["Payment reminders sent", stats.paymentRemindersSent], ["Late-payment notices sent", stats.latePaymentNotifications],
      ["Successful deliveries", stats.successfulDeliveries], ["Failed deliveries", stats.failedDeliveries],
      ["Scheduled messages", stats.scheduledMessages], ["Push delivered", stats.pushDelivered], ["Push failed", stats.pushFailed],
    ]);
    XLSX.utils.book_append_sheet(wb, summary, "Summary");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${base}.xlsx"` } });
  }
  if (format === "pdf") {
    const pdf = await buildPdf((doc) => {
      pdfHeader(doc, "Communication Report & History", `${rows.length} record(s) · generated ${new Date().toLocaleDateString("en-GB")}`);
      pdfKeyValues(doc, [
        ["Total messages sent", String(stats.totalMessagesSent)], ["Messages received", String(stats.messagesReceived)],
        ["Unread", String(stats.unreadMessages)], ["Requiring response", String(stats.requiringResponse)],
        ["Pending responses", String(stats.pendingResponses)], ["Overdue responses", String(stats.overdueResponses)],
        ["Payment reminders sent", String(stats.paymentRemindersSent)], ["Late-payment notices", String(stats.latePaymentNotifications)],
        ["Successful deliveries", String(stats.successfulDeliveries)], ["Failed deliveries", String(stats.failedDeliveries)],
        ["Scheduled messages", String(stats.scheduledMessages)], ["Push delivered / failed", `${stats.pushDelivered} / ${stats.pushFailed}`],
      ], 3);
      doc.moveDown(0.5);
      const compactHeaders = ["Date", "Sender", "Recipient", "Category", "Channel", "Status", "Priority", "Trigger"];
      const compact = rows.map(r => [r.date.slice(0, 16), r.sender, r.recipient, r.category, r.channel, r.status, r.priority, r.trigger]);
      pdfTable(doc, compactHeaders, compact, { fontSize: 6.5, colWidths: [62, 70, 90, 70, 50, 50, 38, 75] });
    }, { layout: "landscape" });
    return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${base}.pdf"` } });
  }
  return new Response("Unsupported format. Use xlsx or pdf.", { status: 400 });
}
