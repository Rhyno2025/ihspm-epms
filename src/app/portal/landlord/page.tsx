import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { formatDate, formatMoney, formatNumber, badgeClass, timeAgo } from "@/lib/format";
import { PageHeader, StatCard, SectionCard, EmptyState } from "@/components/ui";
import { Icon } from "@/components/icons";
import { Donut } from "@/components/charts";
import EnquiryForm from "./EnquiryForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Landlord Portal — IHSPM" };

export default async function LandlordPortalPage() {
  const user = await requireUser();
  if (user.role !== "landlord") redirect("/dashboard");
  const db = getDb();
  const lid = user.landlord_id ?? -1;
  const landlord = db.prepare("SELECT l.*, c.name AS country, c.currency FROM landlords l LEFT JOIN countries c ON c.id = l.country_id WHERE l.id = ?").get(lid) as Record<string, unknown> | undefined;
  const buildings = db.prepare("SELECT b.*, c.name AS country, c.currency, c.currency_symbol FROM buildings b LEFT JOIN countries c ON c.id = b.country_id WHERE b.landlord_id = ? ORDER BY b.name").all(lid) as Record<string, unknown>[];
  const bIds = buildings.map(b => Number(b.id));
  const inB = (col: string) => (bIds.length ? `${col} IN (${bIds.join(",")})` : "1=0");

  const currency = String(landlord?.currency || "ZAR");
  const money = (n: number) => formatMoney(n, currency);
  const stats = buildings.map(b => {
    const id = Number(b.id);
    const u = db.prepare("SELECT COUNT(*) c, SUM(CASE WHEN status='Occupied' THEN 1 ELSE 0 END) o, SUM(CASE WHEN status='Available' THEN 1 ELSE 0 END) v FROM units WHERE building_id = ?").get(id) as { c: number; o: number | null; v: number | null };
    const inc = Number((db.prepare("SELECT COALESCE(SUM(amount),0) v FROM payments WHERE building_id = ? AND status IN ('Recorded','Verified') AND type != 'Deposit'").get(id) as { v: number }).v);
    const exp = Number((db.prepare("SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE building_id = ? AND status != 'Reversed'").get(id) as { v: number }).v);
    const maintCost = Number((db.prepare("SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE building_id = ? AND status != 'Reversed' AND category IN ('Maintenance','Repairs')").get(id) as { v: number }).v);
    return { b, units: Number(u.c), occupied: Number(u.o || 0), vacant: Number(u.v || 0), occupancy: Number(u.c) > 0 ? Math.round((Number(u.o || 0) / Number(u.c)) * 100) : 0, income: inc, expenses: exp, maintCost };
  });
  const totals = stats.reduce((a, s) => ({ units: a.units + s.units, occupied: a.occupied + s.occupied, vacant: a.vacant + s.vacant, income: a.income + s.income, expenses: a.expenses + s.expenses }), { units: 0, occupied: 0, vacant: 0, income: 0, expenses: 0 });

  const leases = bIds.length ? db.prepare(`SELECT l.*, (t.first_name || ' ' || t.last_name) AS tenant, u.unit_number, b.name AS building FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN units u ON u.id = l.unit_id JOIN buildings b ON b.id = l.building_id WHERE ${inB("l.building_id")} ORDER BY CASE l.status WHEN 'Active' THEN 0 ELSE 1 END, l.end_date LIMIT 60`).all() as Record<string, unknown>[] : [];
  const activeLeases = leases.filter(l => l.status === "Active").length;

  const maintSpend = bIds.length ? db.prepare(`SELECT e.expense_date, e.category, e.description, e.amount, b.name AS building FROM expenses e JOIN buildings b ON b.id = e.building_id WHERE ${inB("e.building_id")} AND e.category IN ('Maintenance','Repairs') AND e.status != 'Reversed' ORDER BY e.expense_date DESC LIMIT 20`).all() as Record<string, unknown>[] : [];
  const inspections = bIds.length ? db.prepare(`SELECT i.*, b.name AS building FROM inspections i JOIN buildings b ON b.id = i.building_id WHERE ${inB("i.building_id")} ORDER BY i.inspection_date DESC LIMIT 12`).all() as Record<string, unknown>[] : [];
  const documents = db.prepare(`SELECT d.id, d.title, d.category, d.file_name, d.stored_name, d.created_at FROM documents d WHERE (d.landlord_id = ?${bIds.length ? ` OR d.building_id IN (${bIds.join(",")})` : ""}) ORDER BY d.id DESC LIMIT 12`).all(lid) as Record<string, unknown>[];

  // Monthly statement (last 12 months)
  const months: { key: string; label: string; income: number; expenses: number }[] = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }), income: 0, expenses: 0 });
  }
  if (bIds.length) {
    const inc = db.prepare(`SELECT substr(paid_at,1,7) m, SUM(amount) v FROM payments WHERE ${inB("building_id")} AND status IN ('Recorded','Verified') AND type != 'Deposit' AND substr(paid_at,1,7) >= ? GROUP BY m`).all(months[0].key) as { m: string; v: number }[];
    const exp = db.prepare(`SELECT substr(expense_date,1,7) m, SUM(amount) v FROM expenses WHERE ${inB("building_id")} AND status != 'Reversed' AND substr(expense_date,1,7) >= ? GROUP BY m`).all(months[0].key) as { m: string; v: number }[];
    inc.forEach(r => { const m = months.find(x => x.key === r.m); if (m) m.income = Number(r.v); });
    exp.forEach(r => { const m = months.find(x => x.key === r.m); if (m) m.expenses = Number(r.v); });
  }
  const messages = db.prepare("SELECT m.*, u.name AS other FROM messages m JOIN users u ON u.id = CASE WHEN m.from_user = ? THEN m.to_user ELSE m.from_user END WHERE m.from_user = ? OR m.to_user = ? ORDER BY m.id DESC LIMIT 8").all(user.id, user.id, user.id) as Record<string, unknown>[];
  const reset = totals.occupied + totals.vacant;

  return (
    <div>
      <PageHeader
        title={`Welcome, ${String(landlord?.name || user.name)}`}
        subtitle={`Landlord portal · ${String(landlord?.type || "Owner")} · ${String(landlord?.country || "")} · You only see your own buildings, leases and financial records.`}
        actions={<span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-semibold text-emerald-700"><Icon.shield width={14} height={14} /> Authorised owner view</span>}
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="My Buildings" value={formatNumber(buildings.length)} tone="navy" icon={<Icon.building width={20} height={20} />} />
        <StatCard label="Total Units" value={formatNumber(totals.units)} sub={`${formatNumber(totals.occupied)} occupied · ${formatNumber(totals.vacant)} vacant`} tone="blue" icon={<Icon.units width={20} height={20} />} />
        <StatCard label="Occupancy" value={`${reset > 0 ? Math.round((totals.occupied / reset) * 100) : 0}%`} tone="green" icon={<Icon.home width={20} height={20} />} />
        <StatCard label="Rental Income" value={money(totals.income)} sub="All recorded income" tone="green" icon={<Icon.finance width={20} height={20} />} />
        <StatCard label="Net Position" value={money(totals.income - totals.expenses)} sub={`Expenses ${money(totals.expenses)}`} tone="amber" icon={<Icon.reports width={20} height={20} />} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <SectionCard title="My Property Portfolio" icon={<Icon.building width={16} height={16} />}>
            {buildings.length === 0 ? (
              <EmptyState title="No buildings linked to your ownership record" message="Your IHSPM property manager will link your buildings to your profile. Contact management below if you believe this is incorrect." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px]">
                  <thead><tr><th className="th">Building</th><th className="th">Location</th><th className="th text-right">Units</th><th className="th text-right">Occupied</th><th className="th text-right">Vacant</th><th className="th">Occupancy</th><th className="th text-right">Income</th><th className="th text-right">Maintenance</th></tr></thead>
                  <tbody>
                    {stats.map(s => (
                      <tr key={String(s.b.id)} className="tr-body">
                        <td className="td"><span className="font-semibold text-[#0b2a5b]">{String(s.b.name)}</span><div className="text-[11px] text-slate-400">{String(s.b.code || "")}</div></td>
                        <td className="td">{String(s.b.city || "")}, {String(s.b.country || "")}</td>
                        <td className="td text-right">{formatNumber(s.units)}</td>
                        <td className="td text-right">{formatNumber(s.occupied)}</td>
                        <td className="td text-right">{formatNumber(s.vacant)}</td>
                        <td className="td"><span className="flex min-w-[110px] items-center gap-2"><span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-[#1668b3]" style={{ width: `${s.occupancy}%` }} /></span><span className="text-[12px] font-semibold">{s.occupancy}%</span></span></td>
                        <td className="td text-right tabular-nums">{money(s.income)}</td>
                        <td className="td text-right tabular-nums">{money(s.maintCost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {stats.length > 0 && (
              <div className="flex flex-wrap items-center gap-6 border-t border-slate-100 px-5 py-4">
                <Donut size={110} thickness={14} segments={[{ value: totals.occupied, color: "#1668b3", label: "Occupied" }, { value: totals.vacant, color: "#e58a8e", label: "Vacant" }]} center={`${reset > 0 ? Math.round((totals.occupied / reset) * 100) : 0}%`} sub="Occupancy" />
                <div className="text-[12.5px] text-slate-600">
                  <div className="font-bold text-[#0b2a5b]">Portfolio summary</div>
                  <div className="mt-1">Units: <b>{formatNumber(totals.units)}</b> · Occupied: <b>{formatNumber(totals.occupied)}</b> · Vacant: <b>{formatNumber(totals.vacant)}</b></div>
                  <div>Recorded income: <b>{money(totals.income)}</b> · Operating expenses: <b>{money(totals.expenses)}</b></div>
                  <div>Net position: <b className="text-[#0b2a5b]">{money(totals.income - totals.expenses)}</b></div>
                </div>
              </div>
            )}
          </SectionCard>

          <SectionCard title="Monthly Statement (last 12 months)" icon={<Icon.finance width={16} height={16} />}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead><tr><th className="th">Month</th><th className="th text-right">Rental Income</th><th className="th text-right">Expenses</th><th className="th text-right">Net</th></tr></thead>
                <tbody>
                  {months.map(m => (
                    <tr key={m.key} className="tr-body"><td className="td font-medium">{m.label}</td><td className="td text-right tabular-nums text-emerald-700">{money(m.income)}</td><td className="td text-right tabular-nums text-red-700">{money(m.expenses)}</td><td className={`td text-right font-semibold tabular-nums ${m.income - m.expenses >= 0 ? "text-[#0b2a5b]" : "text-red-700"}`}>{money(m.income - m.expenses)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-slate-100 px-4 py-2.5 text-[11.5px] text-slate-400">Figures are actual recorded transactions for your buildings in {currency}. Landlord payouts are listed under Expenses (category: Landlord Payment).</p>
          </SectionCard>

          <SectionCard title={`Lease Information (${activeLeases} active of ${leases.length} shown)`} icon={<Icon.leasing width={16} height={16} />}>
            {leases.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No leases recorded for your buildings yet.</p> : (
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full min-w-[780px]">
                  <thead className="sticky top-0"><tr><th className="th">Lease</th><th className="th">Tenant</th><th className="th">Unit</th><th className="th">Start</th><th className="th">Expiry</th><th className="th text-right">Rent</th><th className="th">Status</th><th className="th">Document</th></tr></thead>
                  <tbody>
                    {leases.map(l => (
                      <tr key={String(l.id)} className="tr-body">
                        <td className="td font-semibold text-[#0b2a5b]">{String(l.lease_number)}</td><td className="td">{String(l.tenant)}</td><td className="td">{String(l.unit_number)}</td>
                        <td className="td">{formatDate(String(l.start_date))}</td><td className="td">{formatDate(String(l.end_date))}</td><td className="td text-right tabular-nums">{money(Number(l.rent))}</td>
                        <td className="td"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(String(l.status))}`}>{String(l.status)}</span></td>
                        <td className="td"><a className="font-semibold text-[#1668b3] hover:underline" href={`/api/lease-pdf/${l.id}`} target="_blank" rel="noreferrer">Lease PDF</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4 xl:col-span-4">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.comms width={16} height={16} /> Contact IHSPM Management</h2></div>
            <div className="p-4"><EnquiryForm /></div>
          </section>

          <SectionCard title="Maintenance Expenditure" icon={<Icon.wrench width={16} height={16} />}>
            {maintSpend.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No maintenance expenditure recorded for your buildings.</p> : (
              <ul className="divide-y divide-slate-100">
                {maintSpend.map((e, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 px-4 py-2.5 text-[12.5px]"><div><div className="font-medium text-slate-700">{String(e.description)}</div><div className="text-[11px] text-slate-400">{String(e.building)} · {formatDate(String(e.expense_date))}</div></div><span className="shrink-0 font-semibold tabular-nums text-[#d62027]">{money(Number(e.amount))}</span></li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Inspection Reports" icon={<Icon.shield width={16} height={16} />}>
            {inspections.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No inspection reports for your buildings.</p> : (
              <ul className="divide-y divide-slate-100">
                {inspections.map(i => (
                  <li key={String(i.id)} className="px-4 py-2.5 text-[12.5px]"><div className="flex items-center justify-between gap-2"><span className="font-semibold text-[#0b2a5b]">{String(i.reference)} · {String(i.type)}</span><span className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${badgeClass(String(i.status))}`}>{String(i.status)}</span></div><div className="text-[11px] text-slate-400">{String(i.building)} · {formatDate(String(i.inspection_date))}</div></li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="My Documents" icon={<Icon.doc width={16} height={16} />}>
            {documents.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No documents have been shared with you yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {documents.map(d => (
                  <li key={String(d.id)} className="flex items-center justify-between gap-2 px-4 py-2.5 text-[12.5px]"><div><div className="font-medium text-slate-700">{String(d.title)}</div><div className="text-[11px] text-slate-400">{String(d.category)}</div></div>{d.stored_name ? <a className="font-semibold text-[#1668b3] hover:underline" href={`/api/file?doc=${d.id}`} target="_blank" rel="noreferrer">Download</a> : <span className="text-[11px] text-slate-400">Record only</span>}</li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Messages" icon={<Icon.comms width={16} height={16} />}>
            {messages.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No messages yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {messages.map(m => (
                  <li key={String(m.id)} className="px-4 py-2.5 text-[12.5px]"><div className="flex items-center justify-between gap-2"><span className="font-semibold text-[#0b2a5b]">{String(m.subject)}</span><span className="text-[11px] text-slate-400">{timeAgo(String(m.created_at))}</span></div><div className="text-[11px] text-slate-400">{m.from_user === user.id ? `To ${String(m.other)}` : `From ${String(m.other)}`}</div><p className="mt-1 text-slate-600">{String(m.body)}</p></li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
