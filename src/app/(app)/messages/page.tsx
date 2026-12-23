import Link from "next/link";
import { requireUser, can, homeFor, isPortalUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { tableScope } from "@/lib/auth";
import { canBroadcast, canRequireAction } from "@/lib/comm";
import { listThreads } from "@/lib/messaging";
import { timeAgo, formatDate, badgeClass } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import MessageComposer from "./MessageComposer";

export const dynamic = "force-dynamic";
export const metadata = { title: "Messages — IHSPM" };

type SP = Record<string, string | string[] | undefined>;
const val = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

export default async function MessagesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (isPortalUser(user)) redirect(homeFor(user));
  const db = getDb();
  const folder = ["inbox", "sent", "important", "archived"].includes(val(sp.folder)) ? val(sp.folder) : "inbox";
  const q = val(sp.q);
  const priority = val(sp.priority);
  const status = val(sp.status);
  const threads = listThreads(user.id, { folder, q, priority, status });

  const users = db.prepare("SELECT id, name, role FROM users WHERE active = 1 AND role NOT IN ('landlord','tenant') AND id != ? ORDER BY name LIMIT 1000").all(user.id) as { id: number; name: string; role: string }[];
  const departments = db.prepare("SELECT id, name FROM departments ORDER BY name").all() as { id: number; name: string }[];
  const bScope = tableScope(user, "buildings", "b");
  const buildings = db.prepare(`SELECT b.id, b.name, c.name AS country FROM buildings b LEFT JOIN countries c ON c.id = b.country_id WHERE (${bScope.sql}) ORDER BY b.name LIMIT 500`).all(...(bScope.params as never[])) as { id: number; name: string; country: string | null }[];
  const countries = canBroadcast(user)
    ? db.prepare("SELECT id, name FROM countries WHERE active = 1 ORDER BY name").all() as { id: number; name: string }[]
    : db.prepare("SELECT id, name FROM countries WHERE active = 1 AND id = ?").all(user.country_id ?? -1) as { id: number; name: string }[];

  const tabs = [
    { key: "inbox", label: "Inbox", href: "/messages?folder=inbox" },
    { key: "sent", label: "Sent", href: "/messages?folder=sent" },
    { key: "important", label: "Important", href: "/messages?folder=important" },
    { key: "archived", label: "Archived", href: "/messages?folder=archived" },
  ];

  return (
    <div>
      <PageHeader
        title="Messages"
        subtitle="Internal messaging for employees: direct messages, group conversations, department notices and instructions that need a response."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Messages" }]}
        actions={<>
          <Link href="/notifications/preferences" className="btn btn-ghost btn-sm"><Icon.bell width={14} height={14} /> Notification settings</Link>
          {can(user, "communications", "view") && <Link href="/communications" className="btn btn-ghost btn-sm"><Icon.comms width={14} height={14} /> Communication centre</Link>}
        </>}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7 2xl:col-span-8">
          <section className="panel">
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 bg-slate-50/60 px-3 py-2">
              {tabs.map(t => (
                <Link key={t.key} href={t.href} className={`rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition ${folder === t.key ? "bg-[#0b2a5b] text-white" : "text-slate-600 hover:bg-white"}`}>{t.label}</Link>
              ))}
              <form action="/messages" method="get" className="ml-auto flex flex-wrap items-center gap-1.5">
                <input type="hidden" name="folder" value={folder} />
                <input name="q" defaultValue={q} placeholder="Search messages…" className="input !w-40 !py-1.5 !text-[12px]" aria-label="Search messages" />
                <select name="priority" defaultValue={priority} className="select !w-28 !py-1.5 !text-[12px]" aria-label="Filter by priority">
                  <option value="">Priority</option>
                  <option value="Urgent">Urgent</option>
                  <option value="Important">Important</option>
                  <option value="Normal">Normal</option>
                </select>
                <select name="status" defaultValue={status} className="select !w-28 !py-1.5 !text-[12px]" aria-label="Filter by status">
                  <option value="">Status</option>
                  <option value="Overdue">Overdue</option>
                  <option value="Responded">Responded</option>
                  <option value="Read">Read</option>
                  <option value="Acknowledged">Acknowledged</option>
                  <option value="Closed">Closed</option>
                </select>
                <button className="btn btn-ghost btn-sm">Filter</button>
              </form>
            </div>
            {threads.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400"><Icon.comms width={26} height={26} /></div>
                <h3 className="text-[15px] font-semibold text-slate-700">{q || priority || status ? "No messages match these filters" : folder === "inbox" ? "Your inbox is empty" : `No ${folder} messages`}</h3>
                <p className="mt-1 text-[13px] text-slate-500">Use the compose panel to send a message to a colleague, a department, a building team or all employees.</p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {threads.map(t => (
                  <li key={t.id}>
                    <Link href={`/messages/${t.id}`} className={`block px-4 py-3.5 transition hover:bg-slate-50 ${t.unread > 0 ? "bg-blue-50/40" : ""}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        {t.unread > 0 && <span className="h-2 w-2 shrink-0 rounded-full bg-[#d62027]" aria-label="Unread" />}
                        <span className={`min-w-0 flex-1 truncate text-[13.5px] ${t.unread > 0 ? "font-bold text-[#0b2a5b]" : "font-semibold text-slate-700"}`}>{t.subject || "(No subject)"}</span>
                        {t.last_priority === "Urgent" && <span className="rounded-full bg-[#d62027] px-2 py-0.5 text-[10px] font-bold uppercase text-white">Urgent</span>}
                        {t.last_priority === "Important" && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">Important</span>}
                        {t.important === 1 && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">Important</span>}
                        {t.my_status && t.my_status !== "Delivered" && t.my_status !== "Read" && (
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${badgeClass(t.my_status)}`}>{t.my_status}</span>
                        )}
                        {t.unread > 0 && <span className="rounded-full bg-[#0b2a5b] px-1.5 py-0.5 text-[10px] font-bold text-white">{t.unread}</span>}
                        <span className="shrink-0 text-[11px] text-slate-400" title={formatDate(t.updated_at, "datetime")}>{timeAgo(t.updated_at)}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-500">
                        <span>From <b className="font-semibold text-slate-600">{t.last_sender || "—"}</b></span>
                        <span>· To {t.participants || "—"}</span>
                        {t.last_requires_action === 1 && <span className="font-semibold text-[#d62027]">· Response required{t.last_deadline ? ` · due ${formatDate(t.last_deadline, "datetime")}` : ""}</span>}
                      </div>
                      <p className="mt-1 line-clamp-1 text-[12.5px] text-slate-500">{t.last_body}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="xl:col-span-5 2xl:col-span-4">
          <section className="panel xl:sticky xl:top-20">
            <div className="panel-head"><h2 className="panel-title"><Icon.edit width={16} height={16} /> Compose message</h2></div>
            <div className="p-4">
              <MessageComposer
                users={users.map(u => ({ id: u.id, name: u.name, extra: u.role.replace(/_/g, " ") }))}
                departments={departments}
                buildings={buildings.map(b => ({ id: b.id, name: `${b.name}${b.country ? ` · ${b.country}` : ""}` }))}
                countries={countries.map(c => ({ id: c.id, name: c.name }))}
                canBroadcast={canBroadcast(user)}
                canRequireAction={canRequireAction(user)}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
