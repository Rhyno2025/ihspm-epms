"use server";

import { requireUser, clientIp } from "@/lib/auth";
import { getDb, audit, notify } from "@/lib/db";

export type EnquiryState = { error?: string; success?: string } | undefined;

export async function sendEnquiryAction(_prev: EnquiryState, form: FormData): Promise<EnquiryState> {
  const user = await requireUser();
  if (user.role !== "landlord") return { error: "Not permitted." };
  const subject = String(form.get("subject") || "").trim().slice(0, 180);
  const body = String(form.get("body") || "").trim().slice(0, 3000);
  if (!subject || !body) return { error: "Enter a subject and a message." };
  const db = getDb();
  const managers = db.prepare("SELECT id FROM users WHERE active = 1 AND role IN ('super_admin','property_manager','country_director') ORDER BY CASE role WHEN 'property_manager' THEN 0 WHEN 'country_director' THEN 1 ELSE 2 END LIMIT 6").all() as { id: number }[];
  if (managers.length === 0) return { error: "No IHSPM manager account is available to receive your message." };
  const ins = db.prepare("INSERT INTO messages (from_user, to_user, subject, body) VALUES (?,?,?,?)");
  for (const m of managers) {
    ins.run(user.id, m.id, `Landlord enquiry: ${subject}`, body);
    notify(m.id, `Landlord message from ${user.name}`, subject, "/communications", "message");
  }
  audit(user, "message", "landlords", user.landlord_id, `Landlord enquiry sent: ${subject}`, await clientIp());
  return { success: "Your message has been sent to IHSPM management." };
}
