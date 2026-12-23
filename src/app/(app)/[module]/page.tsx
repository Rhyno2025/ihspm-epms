import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser, can, clientIp } from "@/lib/auth";
import { getDb, audit } from "@/lib/db";
import { getModule, filterableFields, type Field, type ModuleConfig } from "@/lib/modules";
import { listRecords, refOptions, type Row } from "@/lib/crud";
import { formatDate, formatNumber, badgeClass } from "@/lib/format";
import { PageHeader, Flash, EmptyState } from "@/components/ui";
import { Icon } from "@/components/icons";
import DeleteButton from "@/components/DeleteButton";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] || "") : (v || "");
}

function makeUrl(base: Record<string, string>, patch: Record<string, string>): string {
  const p = new URLSearchParams();
  const merged = { ...base, ...patch };
  for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "?";
}

const BADGE_FIELDS = new Set(["status", "priority", "condition", "payment_status", "type", "listing_type", "category"]);

function renderCell(fl: Field, row: Row) {
  const raw = row[fl.name];
  if (fl.type === "ref") return <span className="text-slate-700">{String(row[`${fl.name}__label`] ?? "—")}</span>;
  if (raw == null || raw === "") return <span className="text-slate-300">—</span>;
  if (BADGE_FIELDS.has(fl.name) && typeof raw === "string") {
    // "category" and "type" only get badges for known status-like values; otherwise plain text
    if (["category", "type", "listing_type"].includes(fl.name) && !["Rent", "Deposit", "Utilities", "Late Fee", "Other", "Individual", "Company", "Trust", "Rental", "Sale", "Tenant", "Landlord", "Employee", "Prospective Tenant", "Prospective Buyer", "Annual", "Sick", "Maternity", "Paternity", "Unpaid", "Study", "Compassionate"].includes(raw)) {
      return <span className="text-slate-700">{raw}</span>;
    }
    return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(raw)}`}>{raw}</span>;
  }
  if (fl.type === "money") return <span className="font-semibold tabular-nums text-slate-800">{Number(raw).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>;
  if (fl.type === "date") return <span className="whitespace-nowrap">{formatDate(String(raw))}</span>;
  if (fl.type === "datetime") return <span className="whitespace-nowrap">{formatDate(String(raw), "datetime")}</span>;
  if (fl.type === "file") return raw ? <span className="text-emerald-600">Uploaded</span> : <span className="text-slate-300">—</span>;
  if (fl.type === "checks") {
    try { const a = JSON.parse(String(raw)); return <span>{a.length}/{fl.options?.length || 0} passed</span>; } catch { return <span className="text-slate-300">—</span>; }
  }
  return <span className="text-slate-700">{String(raw)}</span>;
}

export async function generateMetadata({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const mod = getModule(module);
  return { title: mod ? `${mod.title} — IHSPM` : "Not found — IHSPM" };
}

export default async function ModuleListPage({ params, searchParams }: { params: Promise<{ module: string }>; searchParams: Promise<SP> }) {
  const { module } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const mod: ModuleConfig | undefined = getModule(module);
  if (!mod) notFound();
  if (mod.allowedRoles && !mod.allowedRoles.includes(user.role)) redirect("/dashboard?denied=1");
  if (!can(user, mod.perm, "view")) redirect("/dashboard?denied=1");

  const q = one(sp.q);
  const sort = one(sp.sort);
  const dir = one(sp.dir) === "asc" ? "asc" : one(sp.dir) === "desc" ? "desc" : "";
  const page = parseInt(one(sp.page) || "1", 10) || 1;
  const from = mod.dateField ? one(sp.from) : "";
  const to = mod.dateField ? one(sp.to) : "";
  const filters: Record<string, string> = {};
  const ffields = filterableFields(mod);
  for (const fl of ffields) {
    const v = one(sp[`f_${fl.name}`]);
    if (v) filters[fl.name] = v;
  }
  const base: Record<string, string> = { q, sort, dir, from, to };
  for (const [k, v] of Object.entries(filters)) base[`f_${k}`] = v;

  const { rows, total, page: curPage, pages, per } = listRecords(user, mod, { q, sort, dir: dir || undefined, page, filters, from, to });
  const canCreate = can(user, mod.perm, "create");
  const canEdit = can(user, mod.perm, "edit");
  const canDelete = can(user, mod.perm, "delete");

  const refOpts: Record<string, { value: number; label: string }[]> = {};
  for (const fl of ffields) if (fl.type === "ref" && fl.ref) refOpts[fl.name] = refOptions(user, fl.ref);

  const listFields = mod.fields.filter(fl => fl.list);
  const listComputed = (mod.computed || []).filter(c => c.list);
  const colCount = listFields.length + listComputed.length + 1;
  const leadField = listFields[0];

  const mkSort = (name: string) => makeUrl(base, { sort: name, dir: sort === name && dir === "asc" ? "desc" : "asc", page: "" });
  const exportQs = new URLSearchParams({ module, ...(q ? { q } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}), ...Object.fromEntries(Object.entries(filters).map(([k, v]) => [`f_${k}`, v])) }).toString();

  // Primary label for delete confirmation / detail title
  const labelOf = (r: Row) => String(r.name ?? r.title ?? r.reference ?? r.lease_number ?? r.unit_number ?? r.employee_no ?? r.po_number ?? r.asset_ref ?? `${mod.singular} #${r.id}`);

  return (
    <div>
      <PageHeader
        title={mod.title}
        subtitle={mod.description}
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: mod.title }]}
        actions={
          <>
            <a href={`/api/export?${exportQs}&format=csv`} className="btn btn-ghost btn-sm"><Icon.download width={14} height={14} /> CSV</a>
            <a href={`/api/export?${exportQs}&format=xlsx`} className="btn btn-ghost btn-sm"><Icon.download width={14} height={14} /> Excel</a>
            <a href={`/api/export?${exportQs}&format=pdf`} className="btn btn-ghost btn-sm"><Icon.download width={14} height={14} /> PDF</a>
            {canCreate && <Link href={`/${mod.key}/new`} className="btn btn-primary btn-sm"><Icon.plus width={15} height={15} /> New {mod.singular}</Link>}
          </>
        }
      />

      {mod.tabs && (
        <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200">
          {mod.tabs.map(t => (
            <Link key={t.href} href={t.href} className={`-mb-px rounded-t-md border-b-2 px-3.5 py-2 text-[13px] font-semibold transition ${t.href === `/${mod.key}` ? "border-[#d62027] text-[#0b2a5b]" : "border-transparent text-slate-500 hover:text-[#1668b3]"}`}>{t.label}</Link>
          ))}
        </div>
      )}

      <Flash saved={!!one(sp.saved)} deleted={!!one(sp.deleted)} error={one(sp.error)} />

      <div className="panel">
        {/* Search + filters */}
        <form method="GET" action={`/${mod.key}`} className="flex flex-wrap items-end gap-2.5 border-b border-slate-100 p-3.5">
          {sort && <input type="hidden" name="sort" value={sort} />}
          {dir && <input type="hidden" name="dir" value={dir} />}
          <div className="min-w-[200px] flex-1">
            <label className="label" htmlFor="q">Search</label>
            <div className="relative">
              <Icon.search width={15} height={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input id="q" name="q" defaultValue={q} className="input !pl-9" placeholder={`Search ${mod.title.toLowerCase()}…`} />
            </div>
          </div>
          {ffields.map(fl => (
            <div key={fl.name} className="min-w-[140px]">
              <label className="label" htmlFor={`f_${fl.name}`}>{fl.label}</label>
              <select id={`f_${fl.name}`} name={`f_${fl.name}`} defaultValue={filters[fl.name] || ""} className="select !w-auto max-w-[190px]">
                <option value="">All</option>
                {fl.type === "select" && (fl.options || []).map(o => <option key={o} value={o}>{o}</option>)}
                {fl.type === "ref" && (refOpts[fl.name] || []).map(o => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
              </select>
            </div>
          ))}
          {mod.dateField && (
            <>
              <div><label className="label" htmlFor="from">From</label><input id="from" type="date" name="from" defaultValue={from} className="input !w-auto" /></div>
              <div><label className="label" htmlFor="to">To</label><input id="to" type="date" name="to" defaultValue={to} className="input !w-auto" /></div>
            </>
          )}
          <button type="submit" className="btn btn-primary btn-sm !py-2"><Icon.filter width={14} height={14} /> Apply</button>
          {(q || from || to || Object.keys(filters).length > 0) && <Link href={`/${mod.key}`} className="btn btn-ghost btn-sm !py-2">Clear</Link>}
        </form>

        {/* Table */}
        {rows.length === 0 ? (
          <EmptyState
            title={q || Object.keys(filters).length > 0 || from || to ? "No records match your search" : `No ${mod.title.toLowerCase()} yet`}
            message={q || Object.keys(filters).length > 0 || from || to ? "Try a different search term or clear the filters." : `Records you create will appear here with search, filters, sorting and exports.`}
            action={canCreate && !(q || Object.keys(filters).length > 0) ? <Link href={`/${mod.key}/new`} className="btn btn-primary btn-sm">Add first {mod.singular.toLowerCase()}</Link> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse">
              <thead>
                <tr>
                  {listFields.map(fl => (
                    <th key={fl.name} className="th">
                      <Link href={mkSort(fl.name)} className="inline-flex items-center gap-1 hover:text-[#0b2a5b]">
                        {fl.label}
                        {sort === fl.name && (dir === "asc" ? <Icon.up /> : <Icon.down />)}
                      </Link>
                    </th>
                  ))}
                  {listComputed.map(c => (
                    <th key={c.name} className="th">
                      <Link href={mkSort(c.name)} className="inline-flex items-center gap-1 hover:text-[#0b2a5b]">
                        {c.label}
                        {sort === c.name && (dir === "asc" ? <Icon.up /> : <Icon.down />)}
                      </Link>
                    </th>
                  ))}
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const id = Number(r.id);
                  return (
                    <tr key={id} className="tr-body">
                      {listFields.map((fl, idx) => (
                        <td key={fl.name} className="td">
                          {idx === 0 ? (
                            <Link href={`/${mod.key}/${id}`} className="font-semibold text-[#0b2a5b] hover:text-[#1668b3] hover:underline">{labelOf(r)}</Link>
                          ) : renderCell(fl, r)}
                        </td>
                      ))}
                      {listComputed.map(c => {
                        const v = r[c.name];
                        if (v == null || v === "") return <td key={c.name} className="td"><span className="text-slate-300">—</span></td>;
                        if (c.kind === "percent") {
                          return (
                            <td key={c.name} className="td">
                              <span className="flex min-w-[110px] items-center gap-2">
                                <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-[#1668b3]" style={{ width: `${Math.min(100, Number(v))}%` }} /></span>
                                <span className="text-[12px] font-semibold text-slate-700">{String(v)}%</span>
                              </span>
                            </td>
                          );
                        }
                        if (c.name === "overdue" || c.name === "sla_overdue") {
                          return <td key={c.name} className="td">{v === "Overdue" ? <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass("Urgent")}`}>Overdue</span> : <span className="text-[11px] text-emerald-600">{c.name === "sla_overdue" ? "On track" : ""}</span>}</td>;
                        }
                        return <td key={c.name} className="td">{c.kind === "money" ? Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v)}</td>;
                      })}
                      <td className="td whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {mod.key === "properties" && <Link href={`/buildings/${id}`} className="btn btn-sm border border-slate-200 bg-white text-[#0b2a5b] hover:bg-slate-50">Profile</Link>}
                          <Link href={`/${mod.key}/${id}`} className="btn btn-sm border border-slate-200 bg-white text-[#1668b3] hover:bg-blue-50">View</Link>
                          {canEdit && <Link href={`/${mod.key}/${id}/edit`} className="btn btn-sm border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">Edit</Link>}
                          {canDelete && <DeleteButton moduleKey={mod.key} id={id} back={`/${mod.key}`} />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-[12.5px] text-slate-500">
            <span>Showing <b className="text-slate-700">{formatNumber((curPage - 1) * per + 1)}</b>–<b className="text-slate-700">{formatNumber(Math.min(curPage * per, total))}</b> of <b className="text-slate-700">{formatNumber(total)}</b> {mod.title.toLowerCase()}</span>
            {pages > 1 && (
              <div className="flex items-center gap-1">
                {curPage > 1 && <Link href={makeUrl(base, { page: String(curPage - 1) })} className="btn btn-ghost btn-sm">← Prev</Link>}
                {Array.from({ length: pages }, (_, i) => i + 1).filter(p => p === 1 || p === pages || Math.abs(p - curPage) <= 1).map((p, i, arr) => (
                  <span key={p} className="flex items-center">
                    {i > 0 && arr[i - 1] !== p - 1 && <span className="px-1 text-slate-400">…</span>}
                    <Link href={makeUrl(base, { page: String(p) })} className={`btn btn-sm ${p === curPage ? "btn-primary" : "btn-ghost"}`}>{p}</Link>
                  </span>
                ))}
                {curPage < pages && <Link href={makeUrl(base, { page: String(curPage + 1) })} className="btn btn-ghost btn-sm">Next →</Link>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
