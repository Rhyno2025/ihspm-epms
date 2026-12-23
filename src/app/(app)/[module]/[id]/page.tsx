import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getModule, type Field, type ModuleConfig } from "@/lib/modules";
import { getRecord, type Row } from "@/lib/crud";
import { formatDate, formatMoney, badgeClass, timeAgo } from "@/lib/format";
import { PageHeader, Flash } from "@/components/ui";
import { Icon } from "@/components/icons";
import DeleteButton from "@/components/DeleteButton";
import { addTaskCommentAction } from "@/app/(app)/actions";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] || "" : v || "");

export async function generateMetadata({ params }: { params: Promise<{ module: string; id: string }> }) {
  const { module, id } = await params;
  const mod = getModule(module);
  return { title: mod ? `${mod.singular} #${id} — IHSPM` : "Not found" };
}

function labelOf(mod: ModuleConfig, r: Row) {
  return String(r.name ?? r.title ?? r.reference ?? r.lease_number ?? r.unit_number ?? r.employee_no ?? r.po_number ?? r.asset_ref ?? `${mod.singular} #${r.id}`);
}

function FieldValue({ fl, row }: { fl: Field; row: Row }) {
  const v = row[fl.name];
  if (fl.type === "ref") {
    const label = row[`${fl.name}__label`];
    return <span className="text-slate-800">{label ? String(label) : <span className="text-slate-400">—</span>}</span>;
  }
  if (fl.type === "checks") {
    let passed: string[] = [];
    try { passed = JSON.parse(String(v || "[]")); } catch { passed = []; }
    if (!v) return <span className="text-slate-400">—</span>;
    return (
      <span className="flex flex-wrap gap-1.5">
        {(fl.options || []).map(o => (
          <span key={o} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${passed.includes(o) ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20" : "bg-red-50 text-red-700 ring-red-600/20"}`}>
            {passed.includes(o) ? "✓" : "✗"} {o}
          </span>
        ))}
      </span>
    );
  }
  if (fl.type === "file") {
    if (!v) return <span className="text-slate-400">No file uploaded</span>;
    const href = fl.name === "file" ? `/api/file?doc=${row.id}` : `/api/file?name=${encodeURIComponent(String(v))}`;
    return <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#1668b3] hover:underline"><Icon.download width={14} height={14} /> View / download file</a>;
  }
  if (v == null || v === "") return <span className="text-slate-400">—</span>;
  if (fl.type === "money") return <span className="font-semibold tabular-nums">{Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>;
  if (fl.type === "date") return <span>{formatDate(String(v), "long")}</span>;
  if (fl.type === "datetime") return <span>{formatDate(String(v), "datetime")}</span>;
  if (["status", "priority", "condition", "payment_status"].includes(fl.name)) {
    return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ring-1 ring-inset ${badgeClass(String(v))}`}>{String(v)}</span>;
  }
  if (fl.type === "textarea") return <span className="whitespace-pre-line text-slate-700">{String(v)}</span>;
  return <span className="text-slate-800 break-words">{String(v)}</span>;
}

export default async function ModuleDetailPage({ params, searchParams }: { params: Promise<{ module: string; id: string }>; searchParams: Promise<SP> }) {
  const { module, id: idRaw } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const mod = getModule(module);
  const id = parseInt(idRaw, 10);
  if (!mod || isNaN(id)) notFound();
  if (mod.allowedRoles && !mod.allowedRoles.includes(user.role)) redirect("/dashboard?denied=1");
  if (!can(user, mod.perm, "view")) redirect("/dashboard?denied=1");
  const row = getRecord(user, mod, id);
  if (!row) notFound();

  const db = getDb();
  const canEdit = can(user, mod.perm, "edit");
  const canDelete = can(user, mod.perm, "delete");
  const title = labelOf(mod, row);
  const crumbs = [{ label: "Dashboard", href: "/dashboard" }, { label: mod.title, href: `/${mod.key}` }, { label: title }];

  const comments = mod.key === "tasks" ? db.prepare("SELECT c.*, u.name AS user_name FROM task_comments c LEFT JOIN users u ON u.id = c.user_id WHERE c.task_id = ? ORDER BY c.id ASC").all(id) as { id: number; comment: string; user_name: string | null; created_at: string }[] : [];
  const versions = mod.key === "documents" ? db.prepare("SELECT v.*, u.name AS user_name FROM document_versions v LEFT JOIN users u ON u.id = v.uploaded_by WHERE v.document_id = ? ORDER BY v.version DESC").all(id) as { id: number; version: number; file_name: string | null; stored_name: string | null; size: number | null; user_name: string | null; created_at: string }[] : [];
  const trail = db.prepare("SELECT a.*, u.name AS uname FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id WHERE a.entity_id = ? AND a.module = ? ORDER BY a.id DESC LIMIT 12").all(String(id), mod.perm) as { id: number; action: string; details: string | null; created_at: string; uname: string | null; user_name: string | null }[];

  const lease = mod.key === "leases" ? row : null;
  const tenantId = mod.key === "tenants" ? id : null;
  const unitId = mod.key === "units" ? id : null;

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={`${mod.singular} · Record #${id}${row.created_at ? ` · created ${formatDate(String(row.created_at), "long")}` : ""}`}
        crumb={crumbs}
        actions={
          <>
            {mod.key === "properties" && <Link href={`/buildings/${id}`} className="btn btn-ghost btn-sm"><Icon.building width={15} height={15} /> Open building profile</Link>}
            {mod.key === "leases" && <a href={`/api/lease-pdf/${id}`} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm"><Icon.download width={15} height={15} /> Lease PDF</a>}
            {tenantId && <Link href={`/leases?f_tenant_id=${tenantId}`} className="btn btn-ghost btn-sm">Tenant leases</Link>}
            {tenantId && <Link href={`/payments?f_tenant_id=${tenantId}`} className="btn btn-ghost btn-sm">Payment history</Link>}
            {tenantId && <Link href={`/maintenance?q=`} className="btn btn-ghost btn-sm">Maintenance</Link>}
            {unitId && <Link href={`/leases?q=`} className="btn btn-ghost btn-sm">Leases</Link>}
            {canEdit && <Link href={`/${mod.key}/${id}/edit`} className="btn btn-primary btn-sm"><Icon.edit width={15} height={15} /> Edit</Link>}
            {canDelete && <DeleteButton moduleKey={mod.key} id={id} back={`/${mod.key}`} label="Delete" small={false} />}
          </>
        }
      />

      <Flash saved={!!one(sp.saved)} deleted={!!one(sp.deleted)} error={one(sp.error)} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title"><Icon.doc width={16} height={16} /> {mod.singular} details</h2>
              {lease && <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ring-1 ring-inset ${badgeClass(String(lease.status))}`}>{String(lease.status)}</span>}
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 p-5 sm:grid-cols-2">
              {mod.fields.filter(fl => !["reference", "lease_number", "po_number", "asset_ref", "employee_no", "code"].includes(fl.name) || row[fl.name] != null).map(fl => (
                <div key={fl.name} className={fl.full || fl.type === "textarea" || fl.type === "checks" ? "sm:col-span-2" : ""}>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{fl.label}</dt>
                  <dd className="mt-1 text-[13.5px]"><FieldValue fl={fl} row={row} /></dd>
                </div>
              ))}
              {(mod.computed || []).filter(c => !c.list).map(c => (
                <div key={c.name}>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{c.label}</dt>
                  <dd className="mt-1 text-[13.5px] text-slate-800">{row[c.name] != null && row[c.name] !== "" ? (c.kind === "money" ? formatMoney(Number(row[c.name]), String(row.currency || "ZAR")) : String(row[c.name])) : "—"}</dd>
                </div>
              ))}
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Record created</dt>
                <dd className="mt-1 text-[13.5px] text-slate-800">{formatDate(String(row.created_at), "datetime")}</dd>
              </div>
            </dl>
          </section>

          {mod.key === "tasks" && (
            <section className="panel">
              <div className="panel-head"><h2 className="panel-title"><Icon.comms width={16} height={16} /> Comments &amp; progress notes</h2><span className="text-[11.5px] text-slate-400">{comments.length} comment{comments.length === 1 ? "" : "s"}</span></div>
              <div className="space-y-3 p-5">
                {comments.length === 0 && <p className="text-[13px] text-slate-500">No comments yet. Add the first update below.</p>}
                {comments.map(c => (
                  <div key={c.id} className="rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11.5px] text-slate-500"><span className="font-semibold text-[#0b2a5b]">{c.user_name || "User"}</span><span>{timeAgo(c.created_at)}</span></div>
                    <p className="mt-1 whitespace-pre-line text-[13.5px] text-slate-700">{c.comment}</p>
                  </div>
                ))}
                <form action={addTaskCommentAction} className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-end">
                  <input type="hidden" name="taskId" value={id} />
                  <div className="flex-1">
                    <label htmlFor="comment" className="label">Add a comment</label>
                    <textarea id="comment" name="comment" required rows={2} className="textarea" placeholder="Share a progress update or note…" />
                  </div>
                  <button type="submit" className="btn btn-primary">Post comment</button>
                </form>
              </div>
            </section>
          )}

          {mod.key === "documents" && (
            <section className="panel">
              <div className="panel-head"><h2 className="panel-title"><Icon.doc width={16} height={16} /> File &amp; version history</h2></div>
              <div className="p-5">
                {row.stored_name ? (
                  <a href={`/api/file?doc=${id}`} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm mb-4"><Icon.download width={14} height={14} /> Download {String(row.file_name || "file")}</a>
                ) : <p className="mb-4 text-[13px] text-amber-700">No file is attached to this document record yet. Edit the record to upload a file.</p>}
                {versions.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead><tr><th className="th">Version</th><th className="th">File</th><th className="th">Size</th><th className="th">Uploaded by</th><th className="th">Date</th></tr></thead>
                      <tbody>
                        {versions.map(v => (
                          <tr key={v.id} className="tr-body">
                            <td className="td font-semibold">v{v.version}</td>
                            <td className="td">{v.stored_name ? <a className="font-semibold text-[#1668b3] hover:underline" href={`/api/file?name=${encodeURIComponent(v.stored_name)}`} target="_blank" rel="noreferrer">{v.file_name}</a> : "—"}</td>
                            <td className="td">{v.size ? `${Math.max(1, Math.round(v.size / 1024))} KB` : "—"}</td>
                            <td className="td">{v.user_name || "—"}</td>
                            <td className="td">{formatDate(v.created_at, "datetime")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        <div className="space-y-4">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.shield width={16} height={16} /> Audit trail</h2></div>
            <div className="max-h-[420px] overflow-y-auto p-2">
              {trail.length === 0 && <p className="px-3 py-4 text-[12.5px] text-slate-500">No audit entries for this record yet.</p>}
              <ul className="divide-y divide-slate-100">
                {trail.map(t => (
                  <li key={t.id} className="px-2 py-2 text-[12px]">
                    <div className="flex items-center justify-between gap-2"><span className="font-semibold capitalize text-[#0b2a5b]">{t.action.replace("_", " ")}</span><span className="text-slate-400">{timeAgo(t.created_at)}</span></div>
                    <div className="text-slate-500">{t.details || ""} {t.uname || t.user_name ? `· ${t.uname || t.user_name}` : ""}</div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          {mod.key === "tenants" && (
            <section className="panel p-4 text-[12.5px] text-slate-600">
              <h3 className="mb-1 text-[13px] font-bold text-[#0b2a5b]">Related records</h3>
              <p>Use the buttons above to open this tenant&apos;s leases and payment history. Complaints and maintenance linked to the tenant can be found using their name in the search.</p>
            </section>
          )}
          {mod.key === "leases" && (
            <section className="panel p-4 text-[12.5px] text-slate-600">
              <h3 className="mb-1 text-[13px] font-bold text-[#0b2a5b]">Lease administration</h3>
              <p>Download the lease agreement PDF, record payments against this lease, or edit the lease to renew, escalate rent or terminate it. Ending the lease frees the unit for re-allocation.</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
