import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser, isPortalUser, homeFor, can } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getThread } from "@/lib/messaging";
import { formatDate, timeAgo, badgeClass } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import {
  replyAction, respondAction, acknowledgeAction, editMessageAction, deleteMessageAction, forwardAction, flagThreadAction, closeThreadAction,
} from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Conversation — IHSPM" };

type SP = Record<string, string | string[] | undefined>;
const val = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

function priorityClass(p: string) {
  if (p === "Urgent") return "bg-[#d62027] text-white";
  if (p === "Important") return "bg-amber-100 text-amber-800";
  return "bg-slate-100 text-slate-600";
}

export default async function ThreadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  if (isPortalUser(user)) redirect(homeFor(user));
  const { id } = await params;
  const sp = await searchParams;
  const convId = parseInt(id, 10);
  if (!convId) notFound();
  const thread = getThread(user, convId);
  if (!thread) notFound();
  const db = getDb();
  const { conv, participants, messages, me } = thread;
  const staff = db.prepare("SELECT id, name, role FROM users WHERE active = 1 AND role NOT IN ('landlord','tenant') AND id != ? ORDER BY name LIMIT 1000").all(user.id) as { id: number; name: string; role: string }[];
  const error = val(sp.error);
  const flash = val(sp.sent) ? "Message sent." : val(sp.replied) ? "Reply sent." : val(sp.responded) ? "Your response was submitted." : val(sp.acknowledged) ? "Message acknowledged." : val(sp.edited) ? "Message updated." : val(sp.deleted) ? "Message deleted." : val(sp.forwarded) ? "Message forwarded." : val(sp.closed) ? "Conversation closed." : "";
  const firstSender = messages[0]?.sender_id;
  const canClose = firstSender === user.id || can(user, "communications", "edit");

  return (
    <div>
      <PageHeader
        title={conv.subject || "(No subject)"}
        subtitle={`${conv.type === "group" ? "Group conversation" : "Direct message"} · ${participants.length} participant(s) · started ${formatDate(conv.created_at, "datetime")}`}
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Messages", href: "/messages" }, { label: "Conversation" }]}
        actions={<>
          <form action={flagThreadAction}>
            <input type="hidden" name="conversation_id" value={conv.id} />
            <input type="hidden" name="field" value="important" />
            <input type="hidden" name="value" value={me?.important ? "0" : "1"} />
            <input type="hidden" name="back" value={`/messages/${conv.id}`} />
            <button className="btn btn-ghost btn-sm">{me?.important ? "★ Remove important" : "☆ Mark important"}</button>
          </form>
          <form action={flagThreadAction}>
            <input type="hidden" name="conversation_id" value={conv.id} />
            <input type="hidden" name="field" value="archived" />
            <input type="hidden" name="value" value={me?.archived ? "0" : "1"} />
            <input type="hidden" name="back" value="/messages?folder=archived" />
            <button className="btn btn-ghost btn-sm">{me?.archived ? "Unarchive" : "Archive"}</button>
          </form>
          {canClose && (
            <form action={closeThreadAction}>
              <input type="hidden" name="conversation_id" value={conv.id} />
              <button className="btn btn-ghost btn-sm">Close responses</button>
            </form>
          )}
          <Link href="/messages" className="btn btn-ghost btn-sm">← Inbox</Link>
        </>}
      />

      {error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-700">{error}</div>}
      {flash && <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-800">{flash}</div>}

      <div className="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[12.5px] text-slate-600">
        <span className="font-semibold text-[#0b2a5b]">Participants:</span>{" "}
        {participants.map((p, i) => (
          <span key={p.id}>{i > 0 && ", "}<span className={p.id === user.id ? "font-semibold text-[#1668b3]" : ""}>{p.name}{p.id === user.id ? " (you)" : ""}</span></span>
        ))}
      </div>

      <div className="space-y-4">
        {messages.map(m => {
          const mine = m.sender_id === user.id;
          const myRcpt = m.recipients.find(r => r.user_id === user.id);
          const deleted = !!m.deleted_at;
          const createdMs = new Date(m.created_at.replace(" ", "T") + "Z").getTime();
          const canEdit = mine && !deleted && Date.now() - createdMs < 15 * 60_000;
          const needsMyResponse = !mine && !!myRcpt && m.requires_action === 1 && !["Responded", "Closed"].includes(myRcpt.status) && !deleted;
          const responded = myRcpt?.status === "Responded" || !!myRcpt?.responded_at;
          const overdue = m.requires_action === 1 && m.response_deadline && !m.closed_at && new Date(m.response_deadline.replace(" ", "T") + "Z").getTime() < Date.now();

          return (
            <article key={m.id} className={`panel border-l-4 ${m.priority === "Urgent" ? "border-l-[#d62027]" : m.priority === "Important" ? "border-l-amber-500" : "border-l-[#1668b3]"}`}>
              <div className="panel-head flex-wrap">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0b2a5b] text-[11px] font-bold text-white">{m.sender_name.split(" ").map(x => x[0]).slice(0, 2).join("")}</span>
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-bold text-[#0b2a5b]">{m.sender_name}{mine ? " (you)" : ""} <span className="font-normal text-slate-400">· {m.sender_role.replace(/_/g, " ")}</span></div>
                    <div className="text-[11px] text-slate-400" title={formatDate(m.created_at, "datetime")}>{formatDate(m.created_at, "datetime")} · {timeAgo(m.created_at)}{m.edited_at ? " · edited" : ""}</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${priorityClass(m.priority)}`}>{m.priority}</span>
                  {m.requires_action === 1 && <span className="rounded-full bg-[#d62027]/10 px-2 py-0.5 text-[10px] font-bold uppercase text-[#d62027]">Response required</span>}
                  {m.requires_action === 1 && m.response_deadline && (
                    <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${overdue ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"}`}>Due {formatDate(m.response_deadline, "datetime")}</span>
                  )}
                  {m.closed_at && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">Closed</span>}
                </div>
              </div>

              <div className="px-4 py-4">
                {deleted ? (
                  <p className="italic text-slate-400">[Message deleted]</p>
                ) : (
                  <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-slate-700">{m.body}</p>
                )}
                {m.attachments.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {m.attachments.map(a => (
                      <a key={a.id} href={`/api/messages/attachments/${a.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[12px] font-medium text-[#1668b3] hover:bg-blue-50">
                        <Icon.doc width={14} height={14} /> {a.file_name} <span className="text-slate-400">({Math.max(1, Math.round(a.size / 1024))} KB)</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {mine && m.recipients.length > 0 && !deleted && (
                <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3">
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Delivery &amp; response tracking</div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px]">
                      <thead><tr><th className="th !bg-transparent">Recipient</th><th className="th !bg-transparent">Status</th><th className="th !bg-transparent">Read</th><th className="th !bg-transparent">Acknowledged</th><th className="th !bg-transparent">Responded</th></tr></thead>
                      <tbody>
                        {m.recipients.map(r => (
                          <tr key={r.id} className="border-t border-slate-100">
                            <td className="py-2 pr-2 text-[12.5px] font-medium text-slate-700">{r.name}</td>
                            <td className="py-2 pr-2"><span className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${badgeClass(r.status)}`}>{r.status}</span></td>
                            <td className="py-2 pr-2 text-[11.5px] text-slate-500">{r.read_at ? formatDate(r.read_at, "datetime") : "—"}</td>
                            <td className="py-2 pr-2 text-[11.5px] text-slate-500">{r.acknowledged_at ? formatDate(r.acknowledged_at, "datetime") : "—"}</td>
                            <td className="py-2 text-[11.5px] text-slate-500">{r.responded_at ? formatDate(r.responded_at, "datetime") : m.requires_action === 1 ? "Pending" : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {m.recipients.filter(r => r.response_text).map(r => (
                    <div key={`resp-${r.id}`} className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-900">
                      <div className="font-semibold">{r.name} responded:</div>
                      <div className="mt-0.5 whitespace-pre-line">{r.response_text}</div>
                      {r.response_attachment_id && <a className="mt-1 inline-block font-semibold text-[#1668b3] hover:underline" href={`/api/messages/attachments/${r.response_attachment_id}`} target="_blank" rel="noreferrer">Open response attachment</a>}
                    </div>
                  ))}
                </div>
              )}

              {needsMyResponse && myRcpt && (
                <div className="border-t border-slate-100 bg-amber-50/60 px-4 py-4">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-[12.5px] font-semibold text-[#0b2a5b]">
                    <Icon.alert width={15} height={15} /> Action required
                    <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${badgeClass(myRcpt.status)}`}>{myRcpt.status}</span>
                    {overdue && <span className="text-[#d62027]">This response is overdue.</span>}
                  </div>
                  {!myRcpt.acknowledged_at && (
                    <form action={acknowledgeAction} className="mb-3">
                      <input type="hidden" name="recipient_row" value={myRcpt.id} />
                      <input type="hidden" name="conversation_id" value={conv.id} />
                      <button className="btn btn-ghost btn-sm"><Icon.check width={14} height={14} /> Acknowledge receipt</button>
                    </form>
                  )}
                  <form action={respondAction} className="space-y-2">
                    <input type="hidden" name="recipient_row" value={myRcpt.id} />
                    <input type="hidden" name="conversation_id" value={conv.id} />
                    <label className="label" htmlFor={`resp_${m.id}`}>Your response</label>
                    <textarea id={`resp_${m.id}`} name="response_text" rows={3} required className="textarea" placeholder="Type your response to this instruction…" />
                    <div className="flex flex-wrap items-center gap-2">
                      <input type="file" name="response_file" className="input max-w-[260px] !py-1.5 !text-[12px]" aria-label="Response attachment" />
                      <button className="btn btn-primary btn-sm">Submit response</button>
                    </div>
                  </form>
                </div>
              )}

              {!mine && responded && myRcpt && (
                <div className="border-t border-slate-100 bg-emerald-50/60 px-4 py-3 text-[12.5px] text-emerald-900">
                  <div className="font-semibold">Your response ({myRcpt.status})</div>
                  <div className="mt-1 whitespace-pre-line">{myRcpt.response_text || "Acknowledged without a written response."}</div>
                  {myRcpt.response_attachment_id && <a className="mt-1 inline-block font-semibold text-[#1668b3] hover:underline" href={`/api/messages/attachments/${myRcpt.response_attachment_id}`} target="_blank" rel="noreferrer">Open your attachment</a>}
                </div>
              )}

              {!deleted && (
                <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-4 py-2.5 text-[11.5px]">
                  <details className="relative">
                    <summary className="cursor-pointer font-semibold text-[#1668b3]">Forward</summary>
                    <form action={forwardAction} className="mt-2 grid max-w-md gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <input type="hidden" name="message_id" value={m.id} />
                      <input type="hidden" name="conversation_id" value={conv.id} />
                      <div>
                        <label className="label" htmlFor={`fwd_${m.id}`}>To employee</label>
                        <select id={`fwd_${m.id}`} name="recipient_id" required className="select" defaultValue="">
                          <option value="">— Select colleague —</option>
                          {staff.map(u => <option key={u.id} value={u.id}>{u.name} · {u.role.replace(/_/g, " ")}</option>)}
                        </select>
                      </div>
                      <div><label className="label" htmlFor={`fwd_sub_${m.id}`}>Subject</label><input id={`fwd_sub_${m.id}`} name="subject" className="input" defaultValue={`Fwd: ${m.subject || conv.subject || "Message"}`} /></div>
                      <div><label className="label" htmlFor={`fwd_note_${m.id}`}>Add a note (optional)</label><textarea id={`fwd_note_${m.id}`} name="note" rows={2} className="textarea" /></div>
                      <button className="btn btn-primary btn-sm w-fit">Forward message</button>
                    </form>
                  </details>
                  {canEdit && (
                    <details className="relative">
                      <summary className="cursor-pointer font-semibold text-[#1668b3]">Edit</summary>
                      <form action={editMessageAction} className="mt-2 grid max-w-md gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <input type="hidden" name="message_id" value={m.id} />
                        <input type="hidden" name="conversation_id" value={conv.id} />
                        <div><label className="label" htmlFor={`edit_sub_${m.id}`}>Subject</label><input id={`edit_sub_${m.id}`} name="subject" className="input" defaultValue={m.subject || ""} /></div>
                        <div><label className="label" htmlFor={`edit_body_${m.id}`}>Message</label><textarea id={`edit_body_${m.id}`} name="body" rows={4} required className="textarea" defaultValue={m.body} /></div>
                        <button className="btn btn-primary btn-sm w-fit">Save changes</button>
                      </form>
                    </details>
                  )}
                  {(mine || user.role === "super_admin") && (
                    <form action={deleteMessageAction} className="ml-auto">
                      <input type="hidden" name="message_id" value={m.id} />
                      <input type="hidden" name="conversation_id" value={conv.id} />
                      <button className="text-[11.5px] font-semibold text-[#d62027] hover:underline">Delete</button>
                    </form>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <section className="panel mt-4">
        <div className="panel-head"><h2 className="panel-title"><Icon.comms width={16} height={16} /> Reply to conversation</h2></div>
        <form action={replyAction} className="space-y-3 p-4">
          <input type="hidden" name="conversation_id" value={conv.id} />
          <textarea name="body" required rows={4} className="textarea" placeholder="Write a reply to all participants…" aria-label="Reply text" />
          <div className="flex flex-wrap items-center gap-2">
            <select name="priority" className="select !w-36" defaultValue="Normal" aria-label="Reply priority">
              <option value="Normal">Normal</option>
              <option value="Important">Important</option>
              <option value="Urgent">Urgent</option>
            </select>
            <input type="file" name="attachments" multiple className="input max-w-[280px] !py-1.5 !text-[12px]" aria-label="Reply attachments" />
            <button className="btn btn-primary">Send reply</button>
          </div>
        </form>
      </section>
    </div>
  );
}
