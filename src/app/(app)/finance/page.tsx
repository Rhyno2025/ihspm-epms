import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, can, tableScope } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getFinanceOverview, monthKey } from "@/lib/stats";
import { formatMoney, formatNumber } from "@/lib/format";
import { PageHeader, StatCard } from "@/components/ui";
import { Icon } from "@/components/icons";
import { BarLineChart, HBars } from "@/components/charts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Finance & Accounting — IHSPM" };

const TABS = [{ label: "Overview", href: "/finance" }, { label: "Payments", href: "/payments" }, { label: "Expenses", href: "/expenses" }];

export default async function FinancePage() {
  const user = await requireUser();
  if (!can(user, "finance", "view")) redirect("/dashboard?denied=1");
  const db = getDb();
  const f = getFinanceOverview(user);
  const mk = monthKey();
  let currency = "ZAR", symbol = "R";
  if (user.country_id) {
    const c = db.prepare("SELECT currency, currency_symbol FROM countries WHERE id = ?").get(user.country_id) as { currency: string; currency_symbol: string } | undefined;
    if (c) { currency = c.currency; symbol = c.currency_symbol; }
  }
  const money = (n: number) => formatMoney(n, currency);

  // Outstanding this month per active lease
  const ls = tableScope(user, "leases", "l");
  const outstandingRows = db.prepare(`SELECT l.id, l.lease_number, l.rent, l.end_date, (t.first_name || ' ' || t.last_name) AS tenant, b.name AS building, u.unit_number,
      COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.lease_id = l.id AND p.type = 'Rent' AND p.status IN ('Recorded','Verified') AND substr(p.paid_at,1,7) = ?), 0) AS paid
    FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN buildings b ON b.id = l.building_id JOIN units u ON u.id = l.unit_id
    WHERE (${ls.sql}) AND l.status = 'Active' AND l.start_date <= date('now') AND l.end_date >= date('now')
    ORDER BY (l.rent - paid) DESC LIMIT 25`).all(mk, ...(ls.params as never[])) as { id: number; lease_number: string; rent: number; end_date: string; tenant: string; building: string; unit_number: string; paid: number }[];

  const canExport = can(user, "finance", "view");
  return (
    <div>
      <PageHeader
        title="Finance & Accounting"
        subtitle="Actual rental income, expenditure, deposits, collections and outstanding balances from the database. Recorded payments are only treated as bank-verified when marked Verified by a finance approver."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Finance" }]}
        actions={
          <>
            {canExport && <Link href="/payments/new" className="btn btn-primary btn-sm"><Icon.plus width={14} height={14} /> Record Payment</Link>}
            {can(user, "finance", "create") && <Link href="/expenses/new" className="btn btn-ghost btn-sm"><Icon.plus width={14} height={14} /> Record Expense</Link>}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map(t => <Link key={t.href} href={t.href} className={`-mb-px rounded-t-md border-b-2 px-3.5 py-2 text-[13px] font-semibold ${t.href === "/finance" ? "border-[#d62027] text-[#0b2a5b]" : "border-transparent text-slate-500 hover:text-[#1668b3]"}`}>{t.label}</Link>)}
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Rental Income" value={money(f.incomeTotal)} sub={`${money(f.incomeMonth)} this month`} tone="green" icon={<Icon.finance width={20} height={20} />} />
        <StatCard label="Total Expenses" value={money(f.expensesTotal)} sub={`${money(f.expensesMonth)} this month`} tone="red" icon={<Icon.card width={20} height={20} />} />
        <StatCard label="Net Balance" value={money(f.net)} sub="Income minus expenses" tone="blue" icon={<Icon.reports width={20} height={20} />} />
        <StatCard label="Outstanding This Month" value={money(f.outstanding)} sub={`Rent roll ${money(f.rentRoll)} · collected ${f.collectionRate}%`} tone="amber" icon={<Icon.alert width={20} height={20} />} />
        <StatCard label="Deposits Held" value={money(f.depositsHeld)} sub="Deposit payments recorded" tone="navy" icon={<Icon.shield width={20} height={20} />} />
        <StatCard label="Recorded (Unverified)" value={money(f.pendingVerify)} sub="Awaiting finance verification" tone="purple" icon={<Icon.doc width={20} height={20} />} />
        <StatCard label="Landlord Payments" value={money(f.landlordPayouts)} sub="Paid to property owners" tone="blue" icon={<Icon.landlords width={20} height={20} />} />
        <StatCard label="Maintenance Spend" value={money(f.maintSpend)} sub="Expense category: Maintenance" tone="amber" icon={<Icon.wrench width={20} height={20} />} />
      </div>

      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-12">
        <section className="panel xl:col-span-7">
          <div className="panel-head">
            <h2 className="panel-title"><Icon.reports width={17} height={17} /> Income vs Expenses — Last 12 Months</h2>
            <div className="flex items-center gap-3 text-[11.5px] text-slate-600">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#1668b3]" /> Income</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#d62027]" /> Expenses</span>
            </div>
          </div>
          <div className="p-3">
            <BarLineChart symbol={symbol} data={f.trend.map(t => ({ label: t.label, income: t.income, target: t.expenses }))} />
          </div>
        </section>

        <section className="panel xl:col-span-5">
          <div className="panel-head"><h2 className="panel-title"><Icon.card width={17} height={17} /> Expenses by Category</h2><Link href="/expenses" className="panel-link">View All →</Link></div>
          <div className="p-4">
            {f.byCategory.length === 0 ? <p className="py-6 text-center text-[13px] text-slate-500">No expenses recorded yet. Record property expenses to see the breakdown.</p> : (
              <HBars color="#d62027" items={f.byCategory.map(c => ({ label: c.category, value: Number(c.v), display: money(Number(c.v)) }))} />
            )}
            {f.byMethod.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Payments received by method</div>
                <HBars items={f.byMethod.map(c => ({ label: c.method || "Other", value: Number(c.v), display: money(Number(c.v)) }))} />
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="panel mt-4">
        <div className="panel-head">
          <h2 className="panel-title"><Icon.alert width={17} height={17} /> Outstanding Rent — Current Month</h2>
          <Link href="/leases?f_status=Active" className="panel-link">Active leases →</Link>
        </div>
        {outstandingRows.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] text-slate-500">No active leases covering the current month. Outstanding rent is calculated as monthly rent due on active leases minus rent payments recorded this month.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead><tr><th className="th">Lease</th><th className="th">Tenant</th><th className="th">Property</th><th className="th text-right">Monthly rent</th><th className="th text-right">Paid this month</th><th className="th text-right">Outstanding</th><th className="th">Lease expiry</th></tr></thead>
              <tbody>
                {outstandingRows.map(r => {
                  const bal = Math.max(0, Number(r.rent) - Number(r.paid));
                  return (
                    <tr key={r.id} className="tr-body">
                      <td className="td"><Link href={`/leases/${r.id}`} className="font-semibold text-[#0b2a5b] hover:underline">{r.lease_number}</Link></td>
                      <td className="td">{r.tenant}</td>
                      <td className="td">{r.building} · {r.unit_number}</td>
                      <td className="td text-right tabular-nums">{money(Number(r.rent))}</td>
                      <td className="td text-right tabular-nums text-emerald-700">{money(Number(r.paid))}</td>
                      <td className={`td text-right font-bold tabular-nums ${bal > 0 ? "text-[#d62027]" : "text-emerald-600"}`}>{money(bal)}</td>
                      <td className="td">{r.end_date}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-slate-100 px-4 py-2.5 text-[11.5px] text-slate-400">Showing the 25 largest balances. Total outstanding this month: <b className="text-[#0b2a5b]">{money(f.outstanding)}</b> across {formatNumber(outstandingRows.length)} lease(s) listed.</div>
      </section>
    </div>
  );
}
