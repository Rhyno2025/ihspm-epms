import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, can, homeFor } from "@/lib/auth";
import { GLOBAL_ROLES } from "@/lib/permissions";
import { getDb } from "@/lib/db";
import { getDashboard, buildingPerformance } from "@/lib/stats";
import { runAutomations } from "@/lib/automations";
import { formatMoney, formatNumber, compactMoney, timeAgo } from "@/lib/format";
import { Icon } from "@/components/icons";
import { BarLineChart, Donut, HBars } from "@/components/charts";
import { WorldMapChart, coordsFor } from "@/components/WorldMap";

export const dynamic = "force-dynamic";

function KpiCard({ icon, tone, value, label, sub, bar, barPct, rightPct }: { icon: React.ReactNode; tone: "blue" | "red" | "navy"; value: string; label: string; sub?: string; bar?: boolean; barPct?: number; rightPct?: string }) {
  const bg = tone === "red" ? "bg-gradient-to-br from-[#e23b42] to-[#b91c22]" : tone === "navy" ? "bg-gradient-to-br from-[#1a4c99] to-[#0b2a5b]" : "bg-gradient-to-br from-[#2384d6] to-[#0f4f8f]";
  return (
    <div className="panel flex items-center gap-3 px-3.5 py-3">
      <span className={`flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full text-white shadow-md ${bg}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[24px] font-extrabold leading-tight tracking-tight text-[#0b2a5b]">{value}</div>
        <div className="text-[12.5px] font-medium text-slate-600">{label}</div>
        {sub && <div className="mt-0.5 flex items-center gap-1 text-[11.5px] font-semibold text-emerald-600"><Icon.up />{sub}</div>}
        {bar && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
              <div className={`h-full rounded-full ${tone === "red" ? "bg-gradient-to-r from-[#e23b42] to-[#b91c22]" : "bg-gradient-to-r from-[#2384d6] to-[#0f4f8f]"}`} style={{ width: `${Math.min(100, Math.max(0, barPct || 0))}%` }} />
            </div>
            {rightPct && <span className="text-[10.5px] font-semibold text-slate-600">{rightPct}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

const ACT_ICON: Record<string, { bg: string; icon: (p: React.SVGProps<SVGSVGElement>) => React.ReactNode }> = {
  emerald: { bg: "bg-emerald-100 text-emerald-600", icon: Icon.wrench },
  blue: { bg: "bg-blue-100 text-blue-600", icon: Icon.hr },
  red: { bg: "bg-red-100 text-red-600", icon: Icon.card },
  navy: { bg: "bg-slate-200 text-[#0b2a5b]", icon: Icon.doc },
  orange: { bg: "bg-amber-100 text-amber-600", icon: Icon.alert },
};

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ country?: string; building?: string; denied?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!can(user, "dashboard", "view")) redirect(homeFor(user));
  runAutomations();
  const db = getDb();
  const isGlobal = GLOBAL_ROLES.has(user.role);
  let viewUser = user;
  let filterCountry = "";
  let filterBuilding = "";
  if (isGlobal && sp.country && /^\d+$/.test(sp.country)) {
    const c = db.prepare("SELECT id FROM countries WHERE id = ?").get(Number(sp.country));
    if (c) { viewUser = { ...user, role: "country_director", country_id: Number(sp.country), building_id: null }; filterCountry = sp.country; }
  } else if (isGlobal && sp.building && /^\d+$/.test(sp.building)) {
    const b = db.prepare("SELECT id FROM buildings WHERE id = ?").get(Number(sp.building));
    if (b) { viewUser = { ...user, role: "building_manager", country_id: null, building_id: Number(sp.building) }; filterBuilding = sp.building; }
  }
  const d = getDashboard(viewUser);
  const k = d.kpis;
  const perfList = filterBuilding ? buildingPerformance(viewUser, 50) : d.perf;
  const topBuildings = filterBuilding ? perfList : d.topBuildings;
  const buildingsForPerf = (filterBuilding ? perfList : [...perfList].sort((a, b) => b.occupied - a.occupied || b.units - a.units)).slice(0, 3);
  const vacancies = [...(filterBuilding ? perfList : d.vacanciesByBuilding)].sort((a, b) => b.vacant - a.vacant).slice(0, 5);

  let currency = "ZAR";
  let symbol = "R";
  if (viewUser.country_id) {
    const c = db.prepare("SELECT currency, currency_symbol FROM countries WHERE id = ?").get(viewUser.country_id) as { currency: string; currency_symbol: string } | undefined;
    if (c) { currency = c.currency; symbol = c.currency_symbol; }
  } else if (isGlobal) {
    // Group reporting currency: first active country currency (ZAR)
    const c = db.prepare("SELECT currency, currency_symbol FROM countries WHERE code = 'ZA'").get() as { currency: string; currency_symbol: string } | undefined;
    if (c) { currency = c.currency; symbol = c.currency_symbol; }
  }
  const money = (n: number) => formatMoney(n, currency);

  const countries = isGlobal ? db.prepare("SELECT id, name FROM countries WHERE active = 1 ORDER BY name").all() as { id: number; name: string }[] : [];
  const buildings = isGlobal ? db.prepare("SELECT id, name FROM buildings ORDER BY name LIMIT 500").all() as { id: number; name: string }[] : [];

  const markers = d.countryPerf.map(c => ({ name: c.name, code: c.code, units: c.units, ...coordsFor(c.code) }));
  const today = new Date().toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "long", year: "numeric" });

  const maxVac = Math.max(1, ...vacancies.map(v => v.vacant));

  return (
    <div className="space-y-3.5">
      {sp.denied && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-700">You do not have permission to open that module. Contact your administrator if you need access.</div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-bold leading-tight text-[#0b2a5b] sm:text-[22px]">Executive Dashboard</h1>
          <p className="text-[12.5px] text-slate-500">{today} · {filterCountry ? "Country view" : filterBuilding ? "Building view" : isGlobal ? "Group consolidated view · All countries" : "Country view"} · Group reporting currency: {currency}</p>
        </div>
        {isGlobal && (
          <form method="GET" action="/dashboard" className="flex flex-wrap items-center gap-2">
            <select name="country" defaultValue={filterCountry} className="select !w-auto !py-1.5 !text-[12.5px]" aria-label="Filter by country">
              <option value="">All Countries</option>
              {countries.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select name="building" defaultValue={filterBuilding} className="select !w-auto !py-1.5 !text-[12.5px] max-w-[180px]" aria-label="Filter by building">
              <option value="">All Buildings</option>
              {buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <button type="submit" className="btn btn-primary btn-sm">Apply</button>
            {(filterCountry || filterBuilding) && <Link href="/dashboard" className="btn btn-ghost btn-sm">Reset</Link>}
          </form>
        )}
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpiCard icon={<Icon.building width={24} height={24} />} tone="blue" value={formatNumber(k.totalUnits)} label="Total Units" sub={`${formatNumber(k.activeLeases)} active leases`} />
        <KpiCard icon={<Icon.home width={24} height={24} />} tone="red" value={formatNumber(k.totalBuildings)} label="Buildings" sub={`${formatNumber(k.underMaint)} units under maintenance`} />
        <KpiCard icon={<Icon.globe width={24} height={24} />} tone="navy" value={formatNumber(k.totalCountries)} label="Countries" sub={`${formatNumber(k.landlords)} landlords & owners`} />
        <KpiCard icon={<Icon.users width={24} height={24} />} tone="red" value={formatNumber(k.employees)} label="Employees" sub={k.employees > 0 ? `${k.attendanceRate}% attendance today (${k.attendanceToday} in)` : "No employees recorded yet"} />
        <KpiCard icon={<Icon.users width={24} height={24} />} tone="blue" value={formatNumber(k.occupied)} label="Occupied Units" bar barPct={k.occupancyRate} rightPct={`${k.occupancyRate}%`} sub={k.totalUnits === 0 ? "No units recorded yet" : undefined} />
        <KpiCard icon={<Icon.units width={24} height={24} />} tone="red" value={formatNumber(k.vacant)} label="Vacant Units" bar barPct={k.vacancyRate} rightPct={`${k.vacancyRate}%`} sub={k.totalUnits === 0 ? "No units recorded yet" : undefined} />
      </div>

      {/* Portfolio overview + income trend */}
      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-12">
        <section className="panel xl:col-span-5">
          <div className="panel-head">
            <h2 className="panel-title"><Icon.reports width={17} height={17} /> Portfolio Overview</h2>
            <span className="text-[11px] font-medium text-slate-400">{formatNumber(k.totalUnits)} units · {formatNumber(k.totalBuildings)} buildings</span>
          </div>
          <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-[1.35fr_1fr] md:items-center">
            <div className="relative min-h-[170px]">
              {markers.length > 0 ? (
                <WorldMapChart markers={markers} />
              ) : (
                <div className="flex h-full min-h-[170px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 text-center text-[12px] text-slate-500">No countries with portfolio data yet.</div>
              )}
              {d.countryPerf.length === 0 && <p className="mt-2 text-center text-[12px] text-slate-400">Add buildings to see the portfolio map.</p>}
            </div>
            <div className="flex flex-col items-center border-slate-100 md:border-l md:pl-3">
              <Donut size={138} thickness={17}
                segments={[
                  { value: k.occupied, color: "#1668b3", label: "Occupied" },
                  { value: k.vacant, color: "#e58a8e", label: "Vacant" },
                  { value: k.underMaint, color: "#cbd5e1", label: "Under Maintenance" },
                  { value: k.reserved, color: "#8b5cf6", label: "Reserved" },
                ]}
                center={`${k.occupancyRate}%`} sub="Occupancy Rate" />
              <ul className="mt-3 w-full space-y-1.5 text-[12px]">
                <li className="flex items-center justify-between"><span className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-full bg-[#1668b3]" />Occupied</span><span className="font-semibold text-slate-800">{formatNumber(k.occupied)}</span></li>
                <li className="flex items-center justify-between"><span className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-full bg-[#d62027]" />Vacant</span><span className="font-semibold text-slate-800">{formatNumber(k.vacant)}</span></li>
                <li className="flex items-center justify-between"><span className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-full bg-slate-400" />Under Maintenance</span><span className="font-semibold text-slate-800">{formatNumber(k.underMaint)}</span></li>
              </ul>
            </div>
          </div>
        </section>

        <section className="panel xl:col-span-7">
          <div className="panel-head">
            <h2 className="panel-title"><Icon.reports width={17} height={17} /> Rental Income Trend</h2>
            <div className="flex items-center gap-3">
              <span className="hidden items-center gap-1 text-[11.5px] font-medium text-slate-600 sm:flex"><span className="h-2 w-2 rounded-full bg-[#1668b3]" /> Income</span>
              <span className="hidden items-center gap-1 text-[11.5px] font-medium text-slate-600 sm:flex"><span className="h-2 w-2 rounded-full bg-[#d62027]" /> Target</span>
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">Last 12 Months <Icon.chevron className="inline" /></span>
            </div>
          </div>
          <div className="p-3">
            <BarLineChart data={d.incomeTrend} symbol={symbol} />
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1 pt-2 text-[11.5px] text-slate-500">
              <span>Recorded + verified income by month</span>
              <span>Target line = current monthly rent roll ({money(k.rentRoll)})</span>
            </div>
          </div>
        </section>
      </div>

      {/* Key stats + building performance + maintenance */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2 xl:grid-cols-12">
        <section className="panel xl:col-span-4">
          <div className="panel-head">
            <h2 className="panel-title"><Icon.reports width={17} height={17} /> Key Statistics</h2>
          </div>
          <div className="grid grid-cols-2 divide-slate-100 sm:grid-cols-3 sm:divide-x [&>*]:border-b [&>*]:border-slate-100 [&>*:nth-last-child(-n+3)]:border-b-0">
            {[
              { icon: <Icon.home width={18} height={18} />, tone: "bg-blue-50 text-[#1668b3]", value: formatNumber(k.occupied), label: "Occupied Units", sub: `${k.occupancyRate}%` , href: "/units?f_status=Occupied" },
              { icon: <Icon.home width={18} height={18} />, tone: "bg-red-50 text-[#d62027]", value: formatNumber(k.vacant), label: "Vacant Units", sub: `${k.vacancyRate}%`, href: "/units?f_status=Available" },
              { icon: <Icon.wrench width={18} height={18} />, tone: "bg-slate-100 text-[#0b2a5b]", value: formatNumber(k.underMaint), label: "Maintenance", sub: `${k.maintenanceRate}% of units`, href: "/units?f_status=Under+Maintenance" },
              { icon: <Icon.doc width={18} height={18} />, tone: "bg-blue-50 text-[#1668b3]", value: formatNumber(k.expiringLeases), label: "Expiring Leases", sub: "Next 30 days", href: "/leases?f_status=Active" },
              { icon: <Icon.finance width={18} height={18} />, tone: "bg-emerald-50 text-emerald-600", value: compactMoney(k.outstanding, symbol), label: "Outstanding Payments", sub: "This month", href: "/finance" },
              { icon: <Icon.comms width={18} height={18} />, tone: "bg-blue-50 text-[#1668b3]", value: formatNumber(k.complaintsOpen), label: "Open Complaints", sub: `${formatNumber(k.complaintsResolved)} resolved`, href: "/complaints" },
            ].map((it, i) => (
              <Link key={i} href={it.href} className="flex flex-col gap-1 px-4 py-3 transition hover:bg-slate-50">
                <span className={`flex h-8 w-8 items-center justify-center rounded-full ${it.tone}`}>{it.icon}</span>
                <span className="mt-1 text-[17px] font-extrabold leading-tight text-[#0b2a5b]">{it.value}</span>
                <span className="text-[12px] font-medium text-slate-600">{it.label}</span>
                <span className="text-[11px] text-slate-400">{it.sub}</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="panel xl:col-span-4">
          <div className="panel-head">
            <h2 className="panel-title"><Icon.building width={17} height={17} /> Buildings Performance</h2>
            <Link href="/properties" className="panel-link">View Details →</Link>
          </div>
          <div className="p-4">
            {buildingsForPerf.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-center">
                <p className="text-[13px] text-slate-500">No buildings have been registered yet.</p>
                <Link href="/properties/new" className="btn btn-primary btn-sm mt-3">Register first building</Link>
              </div>
            ) : (
              <div className="space-y-3.5">
                {buildingsForPerf.map(b => (
                  <Link key={b.id} href={`/buildings/${b.id}`} className="flex items-center gap-3 group">
                    <span className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-gradient-to-br from-[#1a4c99] to-[#0b2a5b] text-white shadow-sm">
                      {b.photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/file?name=${encodeURIComponent(b.photo)}`} alt={b.name} className="h-full w-full object-cover" />
                      ) : <Icon.building width={22} height={22} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-bold text-[#0b2a5b] group-hover:underline">{b.name}</span>
                      <span className="block truncate text-[11px] text-slate-500">{b.country} · {b.units} units</span>
                    </span>
                    <span className="flex w-[42%] items-center gap-2">
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-gradient-to-r from-[#2384d6] to-[#0f4f8f]" style={{ width: `${b.occupancy}%` }} /></span>
                      <span className="w-9 text-right text-[12px] font-bold text-[#0b2a5b]">{b.occupancy}%</span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
            {vacancies.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Vacancies by building</div>
                <HBars color="#d62027" items={vacancies.map(v => ({ label: v.name, value: v.vacant, display: `${v.vacant} vacant` }))} />
              </div>
            )}
          </div>
        </section>

        <section className="panel xl:col-span-4">
          <div className="panel-head">
            <h2 className="panel-title"><Icon.wrench width={17} height={17} /> Maintenance Requests</h2>
            <Link href="/maintenance" className="panel-link">View All →</Link>
          </div>
          <div className="flex flex-col items-center gap-4 p-4 sm:flex-row sm:justify-center">
            <Donut size={150} thickness={19}
              segments={[
                { value: k.maintCompleted, color: "#1668b3", label: "Completed" },
                { value: k.maintInProgress, color: "#f59e0b", label: "In Progress" },
                { value: k.maintPending, color: "#cbd5e1", label: "Pending" },
              ]}
              center={formatNumber(k.maintenanceTotal)} sub="Total" />
            <ul className="w-full max-w-[190px] space-y-2.5 text-[12px]">
              <li className="flex items-center justify-between gap-3"><span className="flex items-center gap-1.5 text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-[#1668b3]" />Completed</span><span className="font-bold text-slate-800">{formatNumber(k.maintCompleted)}</span></li>
              <li className="flex items-center justify-between gap-3"><span className="flex items-center gap-1.5 text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" />In Progress</span><span className="font-bold text-slate-800">{formatNumber(k.maintInProgress)}</span></li>
              <li className="flex items-center justify-between gap-3"><span className="flex items-center gap-1.5 text-slate-600"><span className="h-2.5 w-2.5 rounded-full bg-slate-300" />Pending</span><span className="font-bold text-slate-800">{formatNumber(k.maintPending)}</span></li>
              {k.maintOverdue > 0 && <li className="flex items-center justify-between gap-3 rounded-md bg-red-50 px-2 py-1 text-red-700"><span className="font-medium">SLA overdue</span><span className="font-bold">{k.maintOverdue}</span></li>}
            </ul>
          </div>
        </section>
      </div>

      {/* Activities + financial + brand banner */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2 xl:grid-cols-12">
        <section className="panel xl:col-span-4">
          <div className="panel-head">
            <h2 className="panel-title"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#d62027] text-white"><Icon.alert width={12} height={12} /></span> Recent Activities</h2>
            <Link href="/notifications" className="panel-link">View All →</Link>
          </div>
          <div className="p-2">
            {d.activity.length === 0 ? (
              <p className="px-3 py-6 text-center text-[12.5px] text-slate-500">Activity will appear here as records are created — payments, leases, maintenance requests, applications and complaints.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {d.activity.map((a, i) => {
                  const cfg = ACT_ICON[a.color] || ACT_ICON.navy;
                  const I = cfg.icon;
                  return (
                    <li key={i}>
                      <Link href={a.link} className="flex items-center gap-2.5 rounded-md px-2 py-2 transition hover:bg-slate-50">
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${cfg.bg}`}><I width={13} height={13} /></span>
                        <span className="min-w-0 flex-1 truncate text-[12px] text-slate-700">{a.text}</span>
                        <span className="shrink-0 text-[10.5px] text-slate-400">{timeAgo(a.time)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section className="panel xl:col-span-4">
          <div className="panel-head">
            <h2 className="panel-title"><Icon.finance width={17} height={17} /> Financial Summary</h2>
            <Link href="/finance" className="panel-link">View Report →</Link>
          </div>
          <div className="grid grid-cols-3 divide-x divide-slate-100 px-2 py-5">
            <div className="px-2 text-center">
              <div className="text-[15px] font-extrabold text-[#0b2a5b]">{money(k.incomeTotal)}</div>
              <div className="mt-0.5 text-[11.5px] font-medium text-slate-500">Total Income</div>
              <div className="mt-1 text-[11px] font-semibold text-emerald-600">+{money(k.incomeMonth)} this month</div>
            </div>
            <div className="px-2 text-center">
              <div className="text-[15px] font-extrabold text-[#0b2a5b]">{money(k.expensesTotal)}</div>
              <div className="mt-0.5 text-[11.5px] font-medium text-slate-500">Total Expenses</div>
              <div className="mt-1 text-[11px] font-semibold text-[#d62027]">{money(k.expensesMonth)} this month</div>
            </div>
            <div className="px-2 text-center">
              <div className="text-[15px] font-extrabold text-[#0b2a5b]">{money(k.netBalance)}</div>
              <div className="mt-0.5 text-[11.5px] font-medium text-slate-500">Net Balance</div>
              <div className="mt-1 text-[11px] font-semibold text-emerald-600">Income − expenses</div>
            </div>
          </div>
          <div className="mx-4 mb-4 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
            <span>Rent roll (active leases): <b className="text-[#0b2a5b]">{money(k.rentRoll)}</b></span>
            <span>Outstanding this month: <b className="text-[#d62027]">{money(k.outstanding)}</b></span>
          </div>
        </section>

        <section className="relative overflow-hidden rounded-[10px] text-white shadow-lg xl:col-span-4" style={{ background: "linear-gradient(120deg, #071d3f 0%, #0b2a5b 45%, #1668b3 100%)" }}>
          <div className="pointer-events-none absolute -right-10 top-1/2 h-56 w-56 -translate-y-1/2 rounded-full border-[22px] border-white/10" />
          <div className="pointer-events-none absolute right-10 top-1/2 h-36 w-36 -translate-y-1/2 rounded-full border-[14px] border-[#d62027]/30" />
          <div className="relative flex h-full flex-col justify-between p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[17px] font-bold leading-tight">IHS Property Management</div>
                <div className="mt-1 text-[12px] italic text-blue-100/90">More than a home...<br />a lifestyle</div>
              </div>
              <span className="rounded-lg bg-white px-3 py-2 shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.webp" alt="IHSPM" className="h-10 w-auto" />
              </span>
            </div>
            <div className="mt-6 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-white/10 px-1 py-2"><div className="text-[15px] font-bold">{formatNumber(k.pendingApplications)}</div><div className="text-[10px] text-blue-100/80">Pending Applications</div></div>
              <div className="rounded-md bg-white/10 px-1 py-2"><div className="text-[15px] font-bold">{formatNumber(k.activeTenants)}</div><div className="text-[10px] text-blue-100/80">Active Tenants</div></div>
              <div className="rounded-md bg-white/10 px-1 py-2"><div className="text-[15px] font-bold">{formatNumber(k.newRentals)}</div><div className="text-[10px] text-blue-100/80">New Rentals (Month)</div></div>
            </div>
            <div className="mt-5 -mx-5 -mb-5 bg-gradient-to-r from-[#d62027] to-[#b91c22] px-4 py-2 text-center text-[10.5px] font-bold uppercase tracking-[0.14em]">
              Passion&nbsp; | &nbsp;Excellence&nbsp; | &nbsp;Respect&nbsp; | &nbsp;Leadership
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
