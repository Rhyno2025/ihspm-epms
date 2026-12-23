import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";
import { REPORTS, buildReport } from "@/lib/reports";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports & Business Intelligence — IHSPM" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] || "" : v || "");

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!can(user, "reports", "view")) redirect("/dashboard?denied=1");
  const key = REPORTS.some(r => r.key === one(sp.report)) ? one(sp.report) : "executive";
  const from = one(sp.from);
  const to = one(sp.to);
  const rep = buildReport(user, key, from, to);
  const qs = new URLSearchParams({ report: key, ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();

  return (
    <div>
      <PageHeader
        title="Reports & Business Intelligence"
        subtitle="Reports generated from live database records, limited to your role and country/building scope. Export to PDF, Excel or CSV."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Reports" }]}
        actions={
          <>
            <a href={`/api/report-export?${qs}&format=pdf`} className="btn btn-primary btn-sm"><Icon.download width={14} height={14} /> PDF</a>
            <a href={`/api/report-export?${qs}&format=xlsx`} className="btn btn-ghost btn-sm"><Icon.download width={14} height={14} /> Excel</a>
            <a href={`/api/report-export?${qs}&format=csv`} className="btn btn-ghost btn-sm"><Icon.download width={14} height={14} /> CSV</a>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <aside className="panel h-fit p-2 xl:col-span-3">
          <div className="px-2 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Report library</div>
          <ul className="space-y-0.5">
            {REPORTS.map(r => (
              <li key={r.key}>
                <Link href={`/reports?report=${r.key}${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`} className={`block rounded-lg px-3 py-2 transition ${key === r.key ? "bg-[#0b2a5b] text-white shadow" : "text-slate-600 hover:bg-slate-50"}`}>
                  <div className="text-[13px] font-semibold">{r.title}</div>
                  <div className={`text-[11px] ${key === r.key ? "text-blue-100/80" : "text-slate-400"}`}>{r.description}</div>
                </Link>
              </li>
            ))}
          </ul>
        </aside>

        <section className="panel xl:col-span-9">
          <div className="panel-head">
            <h2 className="panel-title"><Icon.reports width={17} height={17} /> {rep.title}</h2>
            <form method="GET" action="/reports" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="report" value={key} />
              <div><label className="label" htmlFor="from">From</label><input id="from" type="date" name="from" defaultValue={from} className="input !w-auto !py-1.5 !text-[12.5px]" /></div>
              <div><label className="label" htmlFor="to">To</label><input id="to" type="date" name="to" defaultValue={to} className="input !w-auto !py-1.5 !text-[12.5px]" /></div>
              <button className="btn btn-primary btn-sm !py-1.5">Apply</button>
              {(from || to) && <Link href={`/reports?report=${key}`} className="btn btn-ghost btn-sm !py-1.5">Clear</Link>}
            </form>
          </div>
          <div className="border-b border-slate-100 px-4 py-3 text-[12.5px] text-slate-500">{rep.subtitle}</div>
          {rep.summary.length > 0 && (
            <div className="grid grid-cols-2 gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:grid-cols-3 lg:grid-cols-6">
              {rep.summary.map((s, i) => (
                <div key={i} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <div className="truncate text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{s.label}</div>
                  <div className="mt-0.5 truncate text-[16px] font-extrabold text-[#0b2a5b]">{s.value}</div>
                </div>
              ))}
            </div>
          )}
          {rep.rows.length === 0 ? (
            <div className="px-4 py-14 text-center text-[13px] text-slate-500">No records exist for this report yet. Reports use real database records only — nothing is simulated.</div>
          ) : (
            <div className="max-h-[65vh] overflow-auto">
              <table className="w-full">
                <thead className="sticky top-0 z-10">
                  <tr>{rep.headers.map(h => <th key={h} className="th whitespace-nowrap">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {rep.rows.map((r, i) => (
                    <tr key={i} className="tr-body">
                      {r.map((c, j) => (
                        <td key={j} className={`td whitespace-nowrap ${typeof c === "number" ? "text-right tabular-nums" : ""}`}>
                          {typeof c === "number" && !Number.isInteger(c) ? c.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : typeof c === "number" ? c.toLocaleString("en-US") : String(c || "—")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-slate-100 px-4 py-2.5 text-[11.5px] text-slate-400">{rep.rows.length} row(s) · generated from the live IHSPM database · user scope: {user.role.replace(/_/g, " ")}</div>
        </section>
      </div>
    </div>
  );
}
