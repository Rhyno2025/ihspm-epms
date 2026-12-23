import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { timeAgo, formatDate, badgeClass } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui";
import { Icon } from "@/components/icons";
import { markAllReadAction } from "@/app/actions";
import { ackNotificationAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notifications — IHSPM" };

export default async function NotificationsPage() {
  const user = await requireUser();
  const db = getDb();
  const rows = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 150").all(user.id) as {
    id: number; title: string; message: string | null; type: string | null; link: string | null; read_at: string | null; created_at: string;
    priority: string | null; category: string | null; sender_name: string | null; acknowledged_at: string | null;
  }[];
  const unread = rows.filter(r => !r.read_at).length;
  const iconFor = (t: string | null) => t === "task" ? Icon.tasks : t === "lease" ? Icon.leasing : t === "complaint" ? Icon.alert : t === "message" ? Icon.comms : t === "announcement" ? Icon.comms : Icon.bell;

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Real-time in-app notifications for messages, instructions, announcements, tasks, lease reminders and escalations. History is kept for audit purposes."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Notifications" }]}
        actions={<>
          <Link href="/notifications/preferences" className="btn btn-ghost btn-sm"><Icon.settings width={14} height={14} /> Preferences &amp; mobile push</Link>
          <Link href="/messages" className="btn btn-ghost btn-sm"><Icon.comms width={14} height={14} /> Messages</Link>
          {unread > 0 && (
            <form action={markAllReadAction}><button className="btn btn-primary btn-sm"><Icon.check width={14} height={14} /> Mark all as read ({unread})</button></form>
          )}
        </>}
      />
      <section className="panel">
        <div className="panel-head"><h2 className="panel-title"><Icon.bell width={16} height={16} /> Notification history</h2><span className="text-[11.5px] text-slate-400">{rows.length} shown · {unread} unread</span></div>
        {rows.length === 0 ? (
          <EmptyState title="No notifications yet" message="You will be notified about messages, instructions, announcements, assigned tasks, lease expiry reminders and escalated complaints." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map(n => {
              const I = iconFor(n.type);
              const priority = n.priority || "Normal";
              const body = (
                <div className={`flex items-start gap-3 px-4 py-3 transition hover:bg-slate-50 ${!n.read_at ? "bg-blue-50/40" : ""}`}>
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${priority === "Urgent" ? "bg-[#d62027] text-white" : priority === "Important" ? "bg-amber-500 text-white" : !n.read_at ? "bg-[#0b2a5b] text-white" : "bg-slate-100 text-slate-500"}`}><I width={16} height={16} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-[#0b2a5b]">{n.title}</span>
                      {!n.read_at && <span className="rounded-full bg-[#d62027] px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-white">New</span>}
                      {priority !== "Normal" && <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase ${priority === "Urgent" ? "bg-[#d62027] text-white" : "bg-amber-100 text-amber-800"}`}>{priority}</span>}
                      {n.category && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{n.category}</span>}
                      {n.acknowledged_at && <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">Acknowledged</span>}
                    </div>
                    {n.message && <p className="mt-0.5 whitespace-pre-line text-[12.5px] text-slate-600">{n.message}</p>}
                    <div className="mt-0.5 text-[11px] text-slate-400">{n.sender_name ? `${n.sender_name} · ` : ""}{formatDate(n.created_at, "datetime")}</div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[11px] text-slate-400" title={formatDate(n.created_at, "datetime")}>{timeAgo(n.created_at)}</span>
                    {!n.acknowledged_at && (
                      <form action={ackNotificationAction}>
                        <input type="hidden" name="id" value={n.id} />
                        <button className="btn btn-ghost btn-sm !px-2 !py-1 !text-[10.5px]">Acknowledge</button>
                      </form>
                    )}
                  </div>
                </div>
              );
              return (
                <li key={n.id} className="flex items-stretch">
                  <div className="min-w-0 flex-1">{n.link ? <Link href={n.link}>{body}</Link> : body}</div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
