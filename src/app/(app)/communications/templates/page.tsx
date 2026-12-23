import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canManageComms, COMM_CATEGORIES, PLACEHOLDERS } from "@/lib/comm";
import { placeholderPreview } from "@/lib/comm-engine";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import TemplateForm from "./TemplateForm";
import { toggleTemplateAction, deleteTemplateAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Message Templates — IHSPM" };

type SP = Record<string, string | string[] | undefined>;
const val = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!can(user, "communications", "view")) redirect("/dashboard?denied=1");
  const db = getDb();
  const templates = db.prepare(`SELECT t.*, u.name AS author FROM comm_templates t LEFT JOIN users u ON u.id = t.created_by ORDER BY t.is_system DESC, t.category, t.name`).all() as {
    id: number; name: string; category: string; description: string | null; subject: string; body: string; channel: string; active: number;
    is_system: number; created_at: string; updated_at: string | null; author: string | null;
  }[];
  const manage = canManageComms(user);
  const error = val(sp.error);
  const flash = val(sp.toggled) ? "Template status updated." : val(sp.deleted) ? "Template deleted." : "";

  return (
    <div>
      <PageHeader
        title="Message Templates & Company Identity"
        subtitle="Reusable, professionally branded IHSPM templates for reminders, confirmations, lease notices, maintenance, inspections, announcements and employee instructions. Edit and preview before use."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Communications", href: "/communications" }, { label: "Templates" }]}
        actions={<>
          <Link href="/communications/automations" className="btn btn-ghost btn-sm">Automated rules</Link>
          <Link href="/communications" className="btn btn-ghost btn-sm">← Dashboard</Link>
        </>}
      />
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-700">{error}</div>}
      {flash && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-800">{flash}</div>}

      {manage && (
        <section className="panel mb-4">
          <div className="panel-head"><h2 className="panel-title"><Icon.plus width={16} height={16} /> Create a new template</h2></div>
          <div className="p-4">
            <details>
              <summary className="cursor-pointer text-[13px] font-semibold text-[#1668b3]">Open new template form</summary>
              <div className="mt-4"><TemplateForm categories={COMM_CATEGORIES} placeholders={PLACEHOLDERS} /></div>
            </details>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
        {templates.map(t => (
          <section key={t.id} className="panel">
            <div className="panel-head flex-wrap">
              <div className="min-w-0">
                <h2 className="panel-title flex-wrap">{t.name}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">{t.category}</span>
                  {t.is_system === 1 && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#1668b3]">System</span>}
                  <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${t.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{t.active ? "Active" : "Inactive"}</span>
                </h2>
              </div>
              {manage && (
                <div className="flex items-center gap-1.5">
                  <form action={toggleTemplateAction}><input type="hidden" name="id" value={t.id} /><button className="btn btn-ghost btn-sm">{t.active ? "Deactivate" : "Activate"}</button></form>
                  {t.is_system !== 1 && <form action={deleteTemplateAction}><input type="hidden" name="id" value={t.id} /><button className="btn btn-ghost btn-sm !text-[#d62027]">Delete</button></form>}
                </div>
              )}
            </div>
            <div className="space-y-3 p-4">
              {t.description && <p className="text-[12.5px] text-slate-600">{t.description}</p>}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">IHSPM preview · sample values</div>
                <div className="text-[13.5px] font-bold text-[#0b2a5b]">{placeholderPreview(t.subject)}</div>
                <p className="mt-2 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-600">{placeholderPreview(t.body)}</p>
                <div className="mt-3 border-t border-slate-200 pt-2 text-[10.5px] italic text-slate-400">IHS Property Management (IHSPM) · Integrity | Innovation | Service · Passion | Excellence | Respect | Leadership</div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                <span>Channel: {t.channel === "default" ? "category default" : t.channel}</span>
                <span>Updated: {formatDate(t.updated_at || t.created_at, "datetime")}</span>
                {t.author && <span>Created by {t.author}</span>}
              </div>
              {manage && (
                <details>
                  <summary className="cursor-pointer text-[13px] font-semibold text-[#1668b3]">Edit template</summary>
                  <div className="mt-3"><TemplateForm template={t} categories={COMM_CATEGORIES} placeholders={PLACEHOLDERS} /></div>
                </details>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
