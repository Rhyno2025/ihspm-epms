import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canManageComms, channelsForCategory, TRIGGERS } from "@/lib/comm";
import { formatDate, badgeClass } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import { toggleRuleAction, deleteRuleAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Automated Message Builder — IHSPM" };

type SP = Record<string, string | string[] | undefined>;
const val = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

type RuleRow = {
  id: number; name: string; description: string | null; category: string; trigger_event: string; target_audience: string; channel: string;
  offset_days: number; repeat_interval_days: number; escalate_after_days: number; priority: string; active: number; last_run_at: string | null;
  template_name: string | null; country_name: string | null; building_name: string | null;
};

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!can(user, "communications", "view")) redirect("/dashboard?denied=1");
  const db = getDb();
  const rules = db.prepare(`SELECT r.*, t.name AS template_name, c.name AS country_name, b.name AS building_name
    FROM comm_rules r LEFT JOIN comm_templates t ON t.id = r.template_id LEFT JOIN countries c ON c.id = r.country_id
    LEFT JOIN buildings b ON b.id = r.building_id ORDER BY r.id`).all() as RuleRow[];
  const manage = canManageComms(user);
  const error = val(sp.error);
  const flash = val(sp.saved) ? "Automation rule saved." : val(sp.toggled) ? "Automation rule status updated." : val(sp.deleted) ? "Automation rule deleted." : "";

  return (
    <div>
      <PageHeader
        title="Automated Message Builder"
        subtitle="Build, test and activate automated messages without code. The background engine checks these rules every minute, even when no browser is open."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Communications", href: "/communications" }, { label: "Automations" }]}
        actions={<>
          <Link href="/communications/templates" className="btn btn-ghost btn-sm">Templates</Link>
          {manage && <Link href="/communications/automations/new" className="btn btn-primary btn-sm"><Icon.plus width={14} height={14} /> New automation rule</Link>}
        </>}
      />
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-700">{error}</div>}
      {flash && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-800">{flash}</div>}

      <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-[12.5px] text-blue-900">
        Rules are evaluated against real database records: active leases, unpaid rent, verified payments, inspections, maintenance visits and lease dates. Duplicate messages are prevented with a unique delivery key per rule, recipient, period and event. Email and SMS items stay queued when their gateway is not configured.
      </div>

      {rules.length === 0 ? (
        <section className="panel px-6 py-12 text-center text-[13px] text-slate-500">No automation rules exist yet.</section>
      ) : (
        <div className="space-y-3">
          {rules.map(r => {
            const trig = TRIGGERS.find(t => t.key === r.trigger_event);
            const ch = r.channel === "default" ? `Category default (${(channelsForCategory(r.category).join(", ") || "none")})` : r.channel;
            return (
              <section key={r.id} className="panel">
                <div className="flex flex-wrap items-start gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[14.5px] font-bold text-[#0b2a5b]">{r.name}</h3>
                      <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${r.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{r.active ? "Active" : "Inactive"}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">{r.category}</span>
                      {r.priority !== "Normal" && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${r.priority === "Urgent" ? "bg-[#d62027] text-white" : "bg-amber-100 text-amber-800"}`}>{r.priority}</span>}
                    </div>
                    {r.description && <p className="mt-1 text-[12.5px] text-slate-600">{r.description}</p>}
                    <div className="mt-2 grid grid-cols-1 gap-x-5 gap-y-1 text-[12px] text-slate-500 sm:grid-cols-2 lg:grid-cols-3">
                      <div><b className="text-slate-600">Trigger:</b> {trig?.label || r.trigger_event}</div>
                      <div><b className="text-slate-600">Audience:</b> {r.target_audience}</div>
                      <div><b className="text-slate-600">Channel:</b> {ch}</div>
                      <div><b className="text-slate-600">Offset:</b> {r.offset_days} day(s){r.trigger_event === "rent_overdue" ? ` · repeat every ${r.repeat_interval_days || "—"} day(s) · escalate after ${r.escalate_after_days || "—"} day(s)` : ""}</div>
                      <div><b className="text-slate-600">Template:</b> {r.template_name || "Custom content"}</div>
                      <div><b className="text-slate-600">Scope:</b> {[r.country_name, r.building_name].filter(Boolean).join(" · ") || "All"}</div>
                      <div><b className="text-slate-600">Last run:</b> {r.last_run_at ? formatDate(r.last_run_at, "datetime") : "not run yet"}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/communications/automations/${r.id}`} className="btn btn-ghost btn-sm"><Icon.edit width={14} height={14} /> Edit / test</Link>
                    {manage && (
                      <>
                        <form action={toggleRuleAction}>
                          <input type="hidden" name="id" value={r.id} />
                          <button className="btn btn-ghost btn-sm">{r.active ? "Deactivate" : "Activate"}</button>
                        </form>
                        <form action={deleteRuleAction}>
                          <input type="hidden" name="id" value={r.id} />
                          <button className="btn btn-ghost btn-sm !text-[#d62027]">Delete</button>
                        </form>
                      </>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2 text-[12px]">
        <Link href="/communications" className="btn btn-ghost btn-sm">← Communication dashboard</Link>
        <span className={`inline-flex items-center rounded-full px-2.5 py-1 font-semibold ring-1 ring-inset ${badgeClass("Active")}`}>Engine runs in the background every 60 seconds</span>
      </div>
    </div>
  );
}
