import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { formatDate, formatMoney, formatNumber, badgeClass, timeAgo } from "@/lib/format";
import { PageHeader, StatCard, SectionCard } from "@/components/ui";
import { Icon } from "@/components/icons";
import { MaintenanceRequestForm, ComplaintForm } from "./TenantForms";
import { currentMonth, monthKey } from "@/lib/portal";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tenant Portal — IHSPM" };

export default async function TenantPortalPage() {
  const user = await requireUser();
  if (user.role !== "tenant") redirect("/dashboard");
  const db = getDb();
  const tid = user.tenant_id ?? -1;
  const tenant = db.prepare("SELECT t.*, c.currency, c.currency_symbol FROM tenants t LEFT JOIN countries c ON c.id = t.country_id WHERE t.id = ?").get(tid) as Record<string, unknown> | undefined;
  const lease = db.prepare(`SELECT l.*, u.unit_number, u.unit_type, u.bedrooms, b.name AS building_name, b.address, b.city, b.caretaker_name, b.amenities, c.name AS country
    FROM leases l JOIN units u ON u.id = l.unit_id JOIN buildings b ON b.id = l.building_id LEFT JOIN countries c ON c.id = l.country_id
    WHERE l.tenant_id = ? ORDER BY CASE l.status WHEN 'Active' THEN 0 ELSE 1 END, l.id DESC LIMIT 1`).get(tid) as Record<string, unknown> | undefined;
  const currency = String(tenant?.currency || "ZAR");
  const money = (n: number) => formatMoney(n, currency);
  const mk = monthKey();
  const payments = db.prepare("SELECT * FROM payments WHERE tenant_id = ? ORDER BY paid_at DESC, id DESC LIMIT 24").all(tid) as Record<string, unknown>[];
  const paidThisMonth = Number((db.prepare("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE tenant_id = ? AND type = 'Rent' AND status IN ('Recorded','Verified') AND substr(paid_at,1,7) = ?").get(tid, mk) as { v: number }).v);
  const rentDue = lease && lease.status === "Active" ? Number(lease.rent) : 0;
  const outstanding = Math.max(0, rentDue - paidThisMonth);
  const maint = db.prepare("SELECT * FROM maintenance_requests WHERE tenant_id = ? ORDER BY id DESC LIMIT 20").all(tid) as Record<string, unknown>[];
  const complaints = db.prepare("SELECT * FROM complaints WHERE submitted_by_type = 'Tenant' AND building_id = ? AND unit_id = ? ORDER BY id DESC LIMIT 20").all(lease?.building_id ?? -1, lease?.unit_id ?? -1) as Record<string, unknown>[];
  const announcements = db.prepare(`SELECT a.*, c.name AS country FROM announcements a LEFT JOIN countries c ON c.id = a.country_id
    WHERE (a.status IS NULL OR a.status = 'Published') AND (a.target_type IS NULL OR a.target_type IN ('All Tenants','Landlords','Clients','Everyone') OR a.building_id = ? OR a.target_type = 'Selected Tenants')
    AND (a.country_id IS NULL OR a.country_id = ?) ORDER BY a.id DESC LIMIT 6`).all(lease?.building_id ?? -1, tenant?.country_id ?? -1) as Record<string, unknown>[];
  const openMaint = maint.filter(m => !["Completed", "Closed", "Rejected"].includes(String(m.status))).length;
  const openComplaints = complaints.filter(c => !["Resolved", "Closed"].includes(String(c.status))).length;
  const nextRentDate = new Date(currentMonth().getFullYear(), currentMonth().getMonth() + 1, 1);

  return (
    <div>
      <PageHeader
        title={`Hello, ${String(tenant?.first_name || user.name)}`}
        subtitle="Your home, rent, requests and building information in one place. You only see your own tenancy records."
        actions={<span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-semibold text-emerald-700"><Icon.shield width={14} height={14} /> Secure tenant view</span>}
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="My Unit" value={lease ? String(lease.unit_number) : "—"} sub={lease ? `${String(lease.unit_type)} · ${String(lease.building_name)}` : "No active tenancy"} tone="navy" icon={<Icon.home width={20} height={20} />} />
        <StatCard label="Monthly Rent" value={lease ? money(Number(lease.rent)) : "—"} sub={lease ? `Lease ${String(lease.lease_number)} · expires ${formatDate(String(lease.end_date))}` : ""} tone="blue" icon={<Icon.finance width={20} height={20} />} />
        <StatCard label="Outstanding This Month" value={money(outstanding)} sub={outstanding > 0 ? `Pay by ${formatDate(nextRentDate.toISOString().slice(0, 10))}` : "Paid up to date"} tone={outstanding > 0 ? "red" : "green"} icon={<Icon.card width={20} height={20} />} />
        <StatCard label="Open Requests" value={formatNumber(openMaint)} sub={`${formatNumber(openComplaints)} open complaint(s)`} tone="amber" icon={<Icon.wrench width={20} height={20} />} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          <SectionCard title="My Tenancy" icon={<Icon.leasing width={16} height={16} />} link={lease ? `/api/lease-pdf/${lease.id}` : undefined} linkLabel="Download lease PDF">
            {!lease ? <p className="p-6 text-center text-[13px] text-slate-500">You do not have a lease on record yet. Contact your leasing officer.</p> : (
              <div className="grid grid-cols-1 gap-x-6 gap-y-3 p-5 sm:grid-cols-2">
                {([
                  ["Building", String(lease.building_name)], ["Unit", `${String(lease.unit_number)} (${String(lease.unit_type)})`],
                  ["Address", `${String(lease.address || "")}${lease.city ? ", " + String(lease.city) : ""}`], ["Country", String(lease.country || "")],
                  ["Lease number", String(lease.lease_number)], ["Lease status", String(lease.status)],
                  ["Commencement", formatDate(String(lease.start_date), "long")], ["Expiry", formatDate(String(lease.end_date), "long")],
                  ["Monthly rent", money(Number(lease.rent))], ["Deposit", money(Number(lease.deposit || 0))],
                  ["Caretaker", String(lease.caretaker_name || "Building reception")], ["Building amenities", String(lease.amenities || "—")],
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k}><div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</div><div className="mt-0.5 text-[13.5px] text-slate-700">{v}</div></div>
                ))}
                <div><div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Status</div><div className="mt-0.5"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(String(lease.status))}`}>{String(lease.status)}</span></div></div>
              </div>
            )}
          </SectionCard>

          <SectionCard title="My Payment History" icon={<Icon.finance width={16} height={16} />}>
            {payments.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No payments recorded on your account yet.</p> : (
              <div className="max-h-[340px] overflow-auto">
                <table className="w-full min-w-[560px]">
                  <thead className="sticky top-0"><tr><th className="th">Date</th><th className="th">Reference</th><th className="th">Type</th><th className="th">Method</th><th className="th">Status</th><th className="th text-right">Amount</th></tr></thead>
                  <tbody>
                    {payments.map(p => (
                      <tr key={String(p.id)} className="tr-body"><td className="td">{formatDate(String(p.paid_at))}</td><td className="td font-medium text-[#0b2a5b]">{String(p.reference)}</td><td className="td">{String(p.type)}</td><td className="td">{String(p.method || "—")}</td><td className="td"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(String(p.status))}`}>{String(p.status)}</span></td><td className="td text-right font-semibold tabular-nums">{money(Number(p.amount))}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          <SectionCard title="My Complaints" icon={<Icon.alert width={16} height={16} />}>
            {complaints.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">You have not submitted any complaints.</p> : (
              <ul className="divide-y divide-slate-100">
                {complaints.map(c => (
                  <li key={String(c.id)} className="px-4 py-3 text-[13px]">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-[#0b2a5b]">{String(c.reference)}</span><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">{String(c.category)}</span><span className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${badgeClass(String(c.status))}`}>{String(c.status)}</span><span className="ml-auto text-[11px] text-slate-400">{timeAgo(String(c.created_at))}</span></div>
                    <p className="mt-1 text-slate-600">{String(c.description)}</p>
                    {c.resolution_notes ? <p className="mt-1 rounded bg-emerald-50 px-2.5 py-1.5 text-[12px] text-emerald-800"><b>IHSPM response:</b> {String(c.resolution_notes)}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4 xl:col-span-5">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.wrench width={16} height={16} /> Report a maintenance issue</h2></div>
            <div className="p-4"><MaintenanceRequestForm /></div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.alert width={16} height={16} /> Submit a complaint</h2></div>
            <div className="p-4"><ComplaintForm /></div>
          </section>
          <SectionCard title="My Maintenance Requests" icon={<Icon.wrench width={16} height={16} />}>
            {maint.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No maintenance requests submitted yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {maint.map(m => (
                  <li key={String(m.id)} className="px-4 py-2.5 text-[12.5px]">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-[#0b2a5b]">{String(m.reference)}</span><span className="truncate font-medium text-slate-700">{String(m.title)}</span><span className={`ml-auto inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${badgeClass(String(m.status))}`}>{String(m.status)}</span></div>
                    <div className="text-[11px] text-slate-400">{String(m.category)} · {String(m.priority)} priority · submitted {timeAgo(String(m.submitted_at))}{m.completion_notes ? ` · ${String(m.completion_notes)}` : ""}</div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
          <SectionCard title="Building Notices" icon={<Icon.comms width={16} height={16} />}>
            {announcements.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No notices at the moment.</p> : (
              <ul className="divide-y divide-slate-100">
                {announcements.map(a => (
                  <li key={String(a.id)} className="px-4 py-2.5 text-[12.5px]"><div className="flex items-center justify-between gap-2"><span className="font-semibold text-[#0b2a5b]">{String(a.title)}</span><span className="text-[11px] text-slate-400">{timeAgo(String(a.created_at))}</span></div><p className="mt-1 whitespace-pre-line text-slate-600">{String(a.body)}</p></li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
