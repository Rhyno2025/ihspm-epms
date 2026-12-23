import { NextRequest } from "next/server";
import { getSessionUser, can, canAccessRow, GLOBAL_ROLES } from "@/lib/auth";
import { getDb, audit, getSetting } from "@/lib/db";
import { buildPdf, pdfHeader, pdfKeyValues, NAVY, GREY } from "@/lib/pdf";
import { formatDate, formatMoney } from "@/lib/format";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id: idRaw } = await params;
  const id = parseInt(idRaw, 10);
  if (isNaN(id)) return new Response("Not found", { status: 404 });

  const db = getDb();
  const lease = db.prepare(`SELECT l.*, t.first_name, t.last_name, t.id_number AS tenant_id_number, t.phone AS tenant_phone, t.email AS tenant_email,
      u.unit_number, u.unit_type, u.bedrooms, u.bathrooms, b.name AS building_name, b.address, b.city, c.name AS country, c.currency,
      ld.name AS landlord_name, ld.email AS landlord_email, ld.phone AS landlord_phone
    FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN units u ON u.id = l.unit_id JOIN buildings b ON b.id = l.building_id
    LEFT JOIN countries c ON c.id = l.country_id LEFT JOIN landlords ld ON ld.id = b.landlord_id WHERE l.id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!lease) return new Response("Not found", { status: 404 });

  // Access: lease viewers, the tenant themself, or the landlord of the building
  let allowed = false;
  if (GLOBAL_ROLES.has(user.role) || user.role === "super_admin") allowed = true;
  else if (user.role === "tenant") allowed = user.tenant_id === lease.tenant_id;
  else if (user.role === "landlord") allowed = (db.prepare("SELECT 1 FROM buildings WHERE id = ? AND landlord_id = ?").get(lease.building_id, user.landlord_id ?? -1) !== undefined);
  else if (can(user, "leases", "view")) { try { allowed = canAccessRow(user, "leases", id); } catch { allowed = false; } }
  if (!allowed) return new Response("Forbidden", { status: 403 });

  const currency = String(lease.currency || "ZAR");
  const start = new Date(String(lease.start_date));
  const end = new Date(String(lease.end_date));
  const months = Math.max(1, Math.round((end.getTime() - start.getTime()) / (30.44 * 86400000)));
  const company = getSetting("company_name", "IHS Property Management (IHSPM)");

  const pdf = await buildPdf((doc) => {
    pdfHeader(doc, "Residential Lease Agreement", `Lease No. ${lease.lease_number}  ·  Status: ${lease.status}`, company);
    doc.font("Helvetica-Bold").fontSize(10.5).fillColor(NAVY).text("1. Parties");
    pdfKeyValues(doc, [
      ["Landlord / Property Owner", String(lease.landlord_name || "As per management agreement")],
      ["Managing Agent", company],
      ["Tenant", `${lease.first_name} ${lease.last_name}`],
      ["Tenant ID / Passport", String(lease.tenant_id_number || "—")],
      ["Tenant Contact", `${lease.tenant_phone || "—"}  ·  ${lease.tenant_email || "—"}`],
    ]);
    doc.moveDown(0.4);
    doc.font("Helvetica-Bold").fontSize(10.5).fillColor(NAVY).text("2. Leased Premises");
    pdfKeyValues(doc, [
      ["Building", String(lease.building_name)],
      ["Address", `${lease.address || ""}${lease.city ? ", " + lease.city : ""}`],
      ["Unit", `${lease.unit_number} (${lease.unit_type})`],
      ["Bedrooms / Bathrooms", `${lease.bedrooms ?? 0} bedroom(s) · ${lease.bathrooms ?? 0} bathroom(s)`],
      ["Country", String(lease.country || "")],
    ]);
    doc.moveDown(0.4);
    doc.font("Helvetica-Bold").fontSize(10.5).fillColor(NAVY).text("3. Term & Financial Terms");
    pdfKeyValues(doc, [
      ["Commencement date", formatDate(String(lease.start_date), "long")],
      ["Expiry date", formatDate(String(lease.end_date), "long")],
      ["Duration", `Approximately ${months} month(s)`],
      ["Monthly rent", formatMoney(Number(lease.rent), currency)],
      ["Annual escalation", `${lease.escalation_pct ?? 0}%`],
      ["Deposit", formatMoney(Number(lease.deposit || 0), currency)],
    ]);
    doc.moveDown(0.6);
    doc.font("Helvetica-Bold").fontSize(10.5).fillColor(NAVY).text("4. Terms and Conditions");
    const clauses = [
      "The Landlord lets, and the Tenant takes occupation of, the premises described above for the lease term stated in this agreement.",
      "Rent is payable monthly in advance on or before the first day of each month, without set-off or deduction, using the payment method communicated by the managing agent.",
      "The Tenant shall pay the deposit stated above before occupation. The deposit is held as security for the due performance of the Tenant's obligations and is refunded within a reasonable period after vacation, subject to lawful deductions for damage or unpaid amounts.",
      "The Tenant shall use the premises solely for residential purposes and shall keep the premises clean, secure and in good order.",
      "The Tenant shall report maintenance defects promptly through the IHSPM maintenance system. The Landlord is responsible for structural maintenance and the repair of fittings and appliances supplied with the unit, subject to fair wear and tear.",
      "The managing agent may conduct reasonable inspections on prior notice to confirm the condition of the premises and to record defects.",
      "The Tenant shall comply with the building house rules, security arrangements and all applicable laws, by-laws and health and safety requirements.",
      "Either party may terminate this lease as provided by the applicable law and the notice provisions communicated in writing. On termination the Tenant shall vacate, return all keys and leave the premises in the condition recorded at move-in, fair wear and tear excepted.",
      "Renewal or rental escalation shall be agreed in writing before the expiry date. If no renewal is agreed, the lease ends on the expiry date stated above.",
      "Personal information of the parties is processed in line with applicable data protection laws (including POPIA in South Africa and the UAE PDPL where relevant) solely for the administration of this lease.",
      "This agreement is governed by the laws of the country in which the premises are located.",
    ];
    clauses.forEach((c, i) => {
      doc.font("Helvetica").fontSize(8.8).fillColor("#1e293b").text(`${i + 1}.  ${c}`, { align: "justify", lineGap: 1.5 });
      doc.moveDown(0.35);
    });
    if (lease.notes) {
      doc.font("Helvetica-Bold").fontSize(9).fillColor(NAVY).text("Special conditions:");
      doc.font("Helvetica").fontSize(8.8).fillColor("#1e293b").text(String(lease.notes));
      doc.moveDown(0.4);
    }
    doc.moveDown(0.8);
    const y = doc.y;
    const w = (doc.page.width - doc.page.margins.left - doc.page.margins.right) / 3;
    const x0 = doc.page.margins.left;
    ["For IHSPM (Managing Agent)", "Landlord", "Tenant"].forEach((label, i) => {
      const x = x0 + i * w;
      doc.moveTo(x, y + 26).lineTo(x + w - 18, y + 26).lineWidth(0.7).strokeColor(GREY).stroke();
      doc.font("Helvetica").fontSize(7.5).fillColor(GREY).text("Signature", x, y + 30, { width: w - 18 });
      doc.moveTo(x, y + 54).lineTo(x + w - 18, y + 54).lineWidth(0.7).strokeColor(GREY).stroke();
      doc.text("Date", x, y + 58, { width: w - 18 });
      doc.font("Helvetica-Bold").fontSize(8).fillColor(NAVY).text(label, x, y + 74, { width: w - 18 });
    });
  });

  audit(user, "download", "leases", id, `Lease agreement PDF generated (${lease.lease_number})`);
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="lease-${lease.lease_number}.pdf"` },
  });
}
