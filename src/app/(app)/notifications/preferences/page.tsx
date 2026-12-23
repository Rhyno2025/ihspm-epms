import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getPrefs, channelStatuses } from "@/lib/comm";
import { subscriptionStatus } from "@/lib/push";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import PushSetup from "@/components/PushSetup";
import PrefsForm from "../PrefsForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notification Preferences — IHSPM" };

export default async function NotificationPreferencesPage() {
  const user = await requireUser();
  const prefs = getPrefs(user.id);
  const status = subscriptionStatus(user.id);
  const channels = channelStatuses();
  const db = getDb();
  const recentPush = db.prepare(`SELECT d.status, d.provider, d.error, d.created_at, n.title FROM notification_deliveries d
    LEFT JOIN notifications n ON n.id = d.notification_id WHERE d.user_id = ? AND d.channel = 'push' ORDER BY d.id DESC LIMIT 12`).all(user.id) as { status: string; provider: string | null; error: string | null; created_at: string; title: string | null }[];
  const deliverySummary = db.prepare("SELECT channel, status, COUNT(*) c FROM notification_deliveries WHERE user_id = ? GROUP BY channel, status").all(user.id) as { channel: string; status: string; c: number }[];

  return (
    <div>
      <PageHeader
        title="Notification Preferences & Mobile Push"
        subtitle="Choose which notifications you receive and manage push notifications on your phone, tablet or computer."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Notifications", href: "/notifications" }, { label: "Preferences" }]}
        actions={<a href="/notifications" className="btn btn-ghost btn-sm">← Notification history</a>}
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-6">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.bell width={16} height={16} /> Notification preferences</h2></div>
            <div className="p-4"><PrefsForm prefs={prefs} /></div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.comms width={16} height={16} /> Communication channels</h2></div>
            <ul className="divide-y divide-slate-100">
              {channels.map(c => (
                <li key={c.channel} className="flex items-start gap-3 px-4 py-3 text-[12.5px]">
                  <span className={`mt-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${c.configured ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{c.configured ? "Available" : "Not configured"}</span>
                  <div><div className="font-semibold text-slate-700 capitalize">{c.channel === "in-app" ? "In-app" : c.channel.toUpperCase()}</div><div className="text-slate-500">{c.detail}</div></div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="space-y-4 xl:col-span-6">
          <section className="panel" id="push">
            <div className="panel-head"><h2 className="panel-title"><Icon.shield width={16} height={16} /> Mobile push notifications (PWA)</h2></div>
            <div className="p-4"><PushSetup initialDevices={status.active} /></div>
          </section>

          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.tasks width={16} height={16} /> Registered devices</h2><span className="text-[11.5px] text-slate-400">{status.active} active of {status.devices.length}</span></div>
            {status.devices.length === 0 ? (
              <p className="px-4 py-6 text-center text-[12.5px] text-slate-500">No devices are registered. Use “Enable mobile notifications on this device” above.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {status.devices.map(d => {
                  let host = d.endpoint;
                  try { host = new URL(d.endpoint).hostname; } catch { /* keep raw */ }
                  return (
                    <li key={d.id} className="px-4 py-2.5 text-[12px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-700">{host}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${d.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{d.active ? "Active" : "Inactive"}</span>
                        <span className="ml-auto text-[11px] text-slate-400">Registered {formatDate(d.created_at, "datetime")}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">Last success: {d.last_success_at ? formatDate(d.last_success_at, "datetime") : "none yet"}{d.last_error ? ` · Last error: ${d.last_error}` : ""}</div>
                      {d.user_agent && <div className="mt-0.5 truncate text-[10.5px] text-slate-400">{d.user_agent}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.reports width={16} height={16} /> My delivery status</h2></div>
            <div className="flex flex-wrap gap-2 p-4">
              {deliverySummary.length === 0 && <span className="text-[12.5px] text-slate-500">No deliveries recorded yet.</span>}
              {deliverySummary.map((s, i) => (
                <span key={i} className="rounded-full bg-slate-100 px-2.5 py-1 text-[11.5px] font-semibold text-slate-700 capitalize">{s.channel}: {s.status} × {s.c}</span>
              ))}
            </div>
            {recentPush.length > 0 && (
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {recentPush.map((p, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 px-4 py-2 text-[11.5px]">
                    <span className="truncate text-slate-600">{p.title || "Push notification"}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${p.status === "Delivered" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`} title={p.error || ""}>{p.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
