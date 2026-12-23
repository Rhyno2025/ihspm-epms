import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, isPortalUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getPrefs } from "@/lib/comm";
import { subscriptionStatus } from "@/lib/push";
import { formatDate, timeAgo } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import PushSetup from "@/components/PushSetup";
import { markPortalReadAction, ackPortalNotificationAction, savePortalPrefsAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "My Notifications — IHSPM Portal" };

type SP = Record<string, string | string[] | undefined>;
const val = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

export default async function PortalNotificationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!isPortalUser(user)) redirect("/notifications");
  const db = getDb();
  const rows = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 150").all(user.id) as {
    id: number; title: string; message: string | null; type: string | null; link: string | null; read_at: string | null; created_at: string;
    priority: string | null; category: string | null; sender_name: string | null; acknowledged_at: string | null;
  }[];
  const unread = rows.filter(r => !r.read_at).length;
  const prefs = getPrefs(user.id);
  const status = subscriptionStatus(user.id);
  const flash = val(sp.saved) ? "Notification preferences saved." : val(sp.ack) ? "Notification acknowledged." : val(sp.read) ? "All notifications marked as read." : "";
  const home = user.role === "landlord" ? "/portal/landlord" : "/portal/tenant";

  return (
    <div>
      <PageHeader
        title="My Notifications"
        subtitle="Messages from IHSPM about your rent, lease, building notices, inspections and maintenance. You only see your own notifications."
        actions={<Link href={home} className="btn btn-ghost btn-sm">← Back to portal</Link>}
      />
      {flash && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-800">{flash}</div>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title"><Icon.bell width={16} height={16} /> Notification history</h2>
              <div className="flex items-center gap-2">
                <span className="text-[11.5px] text-slate-400">{unread} unread</span>
                {unread > 0 && <form action={markPortalReadAction}><button className="btn btn-primary btn-sm">Mark all read</button></form>}
              </div>
            </div>
            {rows.length === 0 ? (
              <p className="px-6 py-14 text-center text-[13px] text-slate-500">No notifications yet. Payment reminders, confirmations, lease notices and building announcements will appear here.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {rows.map(n => (
                  <li key={n.id} className={`px-4 py-3 ${!n.read_at ? "bg-blue-50/40" : ""}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-[#0b2a5b]">{n.title}</span>
                      {!n.read_at && <span className="rounded-full bg-[#d62027] px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-white">New</span>}
                      {(n.priority || "Normal") !== "Normal" && <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase ${n.priority === "Urgent" ? "bg-[#d62027] text-white" : "bg-amber-100 text-amber-800"}`}>{n.priority}</span>}
                      {n.category && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{n.category}</span>}
                      {n.acknowledged_at && <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">Acknowledged</span>}
                      <span className="ml-auto text-[11px] text-slate-400" title={formatDate(n.created_at, "datetime")}>{timeAgo(n.created_at)}</span>
                    </div>
                    {n.message && <p className="mt-1 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-600">{n.message}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-slate-400">{n.sender_name || "IHSPM"} · {formatDate(n.created_at, "datetime")}</span>
                      {!n.acknowledged_at && (
                        <form action={ackPortalNotificationAction} className="ml-auto">
                          <input type="hidden" name="id" value={n.id} />
                          <button className="btn btn-ghost btn-sm !px-2 !py-1 !text-[11px]">Acknowledge</button>
                        </form>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-4 xl:col-span-5">
          <section className="panel" id="prefs">
            <div className="panel-head"><h2 className="panel-title"><Icon.settings width={16} height={16} /> Notification preferences</h2></div>
            <form action={savePortalPrefsAction} className="space-y-3 p-4">
              <label className="flex items-start gap-3">
                <input type="checkbox" name="general_announcements" defaultChecked={prefs.general_announcements === 1} className="mt-0.5" />
                <span>
                  <span className="block text-[13px] font-semibold text-slate-700">General announcements</span>
                  <span className="block text-[12px] text-slate-500">Building news, property updates and general notices that are not essential.</span>
                </span>
              </label>
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[12px] text-blue-900">
                Essential notices about rent, payments, your lease and legally required communications are always sent and cannot be switched off.
              </div>
              <button className="btn btn-primary btn-sm">Save preferences</button>
            </form>
          </section>

          <section className="panel" id="push">
            <div className="panel-head"><h2 className="panel-title"><Icon.shield width={16} height={16} /> Mobile push notifications</h2></div>
            <div className="p-4"><PushSetup initialDevices={status.active} /></div>
          </section>
        </div>
      </div>
    </div>
  );
}
