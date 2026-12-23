import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, can, tableScope } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canManageComms, COMM_CATEGORIES } from "@/lib/comm";
import { formatDate, badgeClass } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import AnnouncementComposer from "./AnnouncementComposer";
import { publishAnnouncementNowAction, cancelAnnouncementAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Announcements & Property Notices — IHSPM" };

type SP = Record<string, string | string[] | undefined>;
const val = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

type AnnRow = {
  id: number; title: string; body: string | null; created_at: string; target_type: string | null; target_id: number | null; building_id: number | null;
  priority: string | null; category: string | null; scheduled_for: string | null; recurrence: string | null; status: string | null;
  published_at: string | null; expires_at: string | null; channels: string | null; author: string | null; dept: string | null; country: string | null;
  building: string | null; tenant_name: string | null;
};

export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!can(user, "communications", "view")) redirect("/dashboard?denied=1");
  const db = getDb();
  const announcements = db.prepare(`SELECT a.*, u.name AS author, d.name AS dept, c.name AS country, b.name AS building,
      (SELECT (t.first_name || ' ' || t.last_name) FROM tenants t WHERE t.id = a.target_id) AS tenant_name
    FROM announcements a LEFT JOIN users u ON u.id = a.created_by LEFT JOIN departments d ON d.id = a.department_id
    LEFT JOIN countries c ON c.id = a.country_id LEFT JOIN buildings b ON b.id = a.building_id
    ORDER BY a.id DESC LIMIT 100`).all() as AnnRow[];
  const deliveryStmt = db.prepare(`SELECT status, COUNT(*) c FROM comm_outbox WHERE announcement_id = ? GROUP BY status`);
  const manage = canManageComms(user);

  const departments = db.prepare("SELECT id, name FROM departments ORDER BY name").all() as { id: number; name: string }[];
  const bScope = tableScope(user, "buildings", "b");
  const buildings = db.prepare(`SELECT b.id, b.name FROM buildings b WHERE (${bScope.sql}) ORDER BY b.name LIMIT 500`).all(...(bScope.params as never[])) as { id: number; name: string }[];
  const countries = db.prepare("SELECT id, name FROM countries WHERE active = 1 ORDER BY name").all() as { id: number; name: string }[];
  const tenants = db.prepare("SELECT id, first_name || ' ' || last_name AS name FROM tenants ORDER BY first_name LIMIT 1000").all() as { id: number; name: string }[];
  const error = val(sp.error);
  const flash = val(sp.published) ? "Announcement published." : val(sp.cancelled) ? "Scheduled announcement cancelled." : "";

  function targetLabel(a: AnnRow) {
    const t = a.target_type || "All Employees";
    if (t === "Department") return `Department: ${a.dept || "—"}`;
    if (t === "Building Team" || t === "Building Tenants") return `Building: ${a.building || "—"}`;
    if (t === "Region Team") return `Region: ${a.country || "—"}`;
    if (t === "Selected Tenants") return `Tenant: ${a.tenant_name || "—"}`;
    return t;
  }

  return (
    <div>
      <PageHeader
        title="Announcements & Property Notices"
        subtitle="Publish immediate, scheduled and recurring announcements to employees, departments, tenants, building residents, landlords and clients. Use this for property upgrades, facility changes, security notices and general updates."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Communications", href: "/communications" }, { label: "Announcements" }]}
        actions={<>
          <Link href="/announcements" className="btn btn-ghost btn-sm">Announcement records</Link>
          <Link href="/communications" className="btn btn-ghost btn-sm">← Dashboard</Link>
        </>}
      />
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-700">{error}</div>}
      {flash && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-800">{flash}</div>}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5">
          {can(user, "communications", "create") ? (
            <section className="panel xl:sticky xl:top-20">
              <div className="panel-head"><h2 className="panel-title"><Icon.plus width={16} height={16} /> New announcement</h2></div>
              <div className="p-4">
                <AnnouncementComposer
                  departments={departments} buildings={buildings} countries={countries} tenants={tenants}
                  categories={COMM_CATEGORIES.filter(c => !["Payment Reminder", "Late Payment", "Payment Confirmation"].includes(c))}
                />
              </div>
            </section>
          ) : (
            <section className="panel p-6 text-[13px] text-slate-500">You have view-only access to announcements.</section>
          )}
        </div>

        <div className="space-y-3 xl:col-span-7">
          {announcements.length === 0 ? (
            <section className="panel px-6 py-12 text-center text-[13px] text-slate-500">No announcements have been created yet.</section>
          ) : announcements.map(a => {
            const counts = deliveryStmt.all(a.id) as { status: string; c: number }[];
            const totalDeliveries = counts.reduce((s, c) => s + c.c, 0);
            return (
              <section key={a.id} className="panel">
                <div className="panel-head flex-wrap">
                  <h2 className="panel-title flex-wrap">{a.title}
                    <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${badgeClass(a.status || "Published")}`}>{a.status || "Published"}</span>
                    {a.priority && a.priority !== "Normal" && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${a.priority === "Urgent" ? "bg-[#d62027] text-white" : "bg-amber-100 text-amber-800"}`}>{a.priority}</span>}
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">{targetLabel(a)}</span>
                  </h2>
                  {manage && a.status === "Scheduled" && (
                    <div className="flex items-center gap-1.5">
                      <form action={publishAnnouncementNowAction}><input type="hidden" name="id" value={a.id} /><button className="btn btn-primary btn-sm">Publish now</button></form>
                      <form action={cancelAnnouncementAction}><input type="hidden" name="id" value={a.id} /><button className="btn btn-ghost btn-sm">Cancel</button></form>
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <p className="whitespace-pre-line text-[13px] leading-relaxed text-slate-600">{a.body}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-slate-500">
                    <span>By {a.author || "Management"}</span>
                    <span>Category: {a.category || "General"}</span>
                    <span>Channels: {(a.channels || "in-app").split(",").join(", ")}</span>
                    {a.scheduled_for && <span>Scheduled: {formatDate(a.scheduled_for, "datetime")}</span>}
                    {a.published_at && <span>Published: {formatDate(a.published_at, "datetime")}</span>}
                    {a.recurrence && a.recurrence !== "None" && <span>Recurring: {a.recurrence}</span>}
                    {a.expires_at && <span>Expires: {formatDate(a.expires_at)}</span>}
                  </div>
                  {totalDeliveries > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">Delivery items:</span>
                      {counts.map(c => <span key={c.status} className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${badgeClass(c.status)}`}>{c.status} {c.c}</span>)}
                    </div>
                  )}
                  {a.status === "Scheduled" && totalDeliveries === 0 && <div className="mt-2 text-[11.5px] text-amber-700">Waiting for the scheduled time. The background engine will deliver it without any browser open.</div>}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
