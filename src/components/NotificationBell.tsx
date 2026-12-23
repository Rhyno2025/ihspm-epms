"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./icons";

type Item = { id: number; title: string; message: string | null; link: string | null; type: string | null; priority: string | null; read_at: string | null; created_at: string };

function timeAgoShort(v: string) {
  const d = new Date(v.includes("T") ? v : v.replace(" ", "T") + "Z");
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (isNaN(s)) return "";
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export default function NotificationBell({
  initialUnread, initialMessages = 0, notificationsHref = "/notifications", messagesHref = "/messages",
  pushSettingsHref = "/notifications/preferences", showMessages = true,
}: {
  initialUnread: number; initialMessages?: number; notificationsHref?: string; messagesHref?: string; pushSettingsHref?: string; showMessages?: boolean;
}) {
  const router = useRouter();
  const [unread, setUnread] = useState(initialUnread);
  const [msgUnread, setMsgUnread] = useState(initialMessages);
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [connected, setConnected] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("EventSource" in window)) return;
    const es = new EventSource("/api/notifications/stream");
    es.onopen = () => setConnected(true);
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as { unread?: number; messages?: number; items?: Item[]; initial?: boolean };
        if (typeof data.unread === "number") setUnread(data.unread);
        if (typeof data.messages === "number") setMsgUnread(data.messages);
        if (Array.isArray(data.items)) {
          if (data.initial) setItems(data.items);
          else if (data.items.length > 0) {
            setItems(prev => {
              const ids = new Set(prev.map(p => p.id));
              const fresh = data.items!.filter(i => !ids.has(i.id));
              return [...fresh, ...prev].slice(0, 20);
            });
          }
        }
      } catch { /* ignore malformed event */ }
    };
    es.onerror = () => setConnected(false);
    return () => es.close();
  }, []);

  useEffect(() => {
    function onClick(e: MouseEvent) { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function openItem(it: Item) {
    try {
      if (!it.read_at) await fetch("/api/notifications/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: it.id }) });
    } catch { /* ignore */ }
    setItems(prev => prev.map(p => p.id === it.id ? { ...p, read_at: p.read_at || new Date().toISOString() } : p));
    setUnread(u => Math.max(0, u - (it.read_at ? 0 : 1)));
    setOpen(false);
    const target = it.link || notificationsHref;
    if (target.startsWith("/")) router.push(target);
    else window.location.href = target;
  }

  async function markAll() {
    try { await fetch("/api/notifications/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) }); } catch { /* ignore */ }
    setUnread(0);
    setItems(prev => prev.map(p => ({ ...p, read_at: p.read_at || new Date().toISOString() })));
  }

  return (
    <div className="flex items-center gap-1" ref={boxRef}>
      {showMessages && (
        <Link href={messagesHref} className="relative rounded-full p-2 transition hover:bg-white/10" aria-label="Messages" title="Messages">
          <Icon.comms width={22} height={22} />
          {msgUnread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#1668b3] px-1 text-[10px] font-bold text-white ring-2 ring-[#0b2a5b]">
              {msgUnread > 99 ? "99+" : msgUnread}
            </span>
          )}
        </Link>
      )}
      <div className="relative">
        <button onClick={() => setOpen(v => !v)} className="relative rounded-full p-2 transition hover:bg-white/10" aria-label="Notifications" title={connected ? "Live notifications connected" : "Notifications"}>
          <Icon.bell width={22} height={22} />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#d62027] px-1 text-[10px] font-bold text-white ring-2 ring-[#0b2a5b]">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
        {open && (
          <div className="absolute right-0 top-12 z-50 w-80 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5">
              <div>
                <div className="text-[13px] font-bold text-[#0b2a5b]">Notifications</div>
                <div className="text-[10.5px] text-slate-500">{connected ? "Live" : "Updates every few seconds"} · {unread} unread</div>
              </div>
              {unread > 0 && <button onClick={markAll} className="text-[11.5px] font-semibold text-[#1668b3] hover:underline">Mark all read</button>}
            </div>
            <div className="max-h-[340px] overflow-y-auto">
              {items.length === 0 ? (
                <p className="px-4 py-8 text-center text-[12.5px] text-slate-500">No notifications yet.</p>
              ) : items.map(it => (
                <button key={it.id} onClick={() => openItem(it)} className={`flex w-full items-start gap-2.5 border-b border-slate-50 px-4 py-2.5 text-left transition hover:bg-slate-50 ${!it.read_at ? "bg-blue-50/50" : ""}`}>
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${it.priority === "Urgent" ? "bg-[#d62027]" : it.priority === "Important" ? "bg-amber-500" : !it.read_at ? "bg-[#1668b3]" : "bg-slate-300"}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className={`truncate text-[12.5px] ${!it.read_at ? "font-bold text-[#0b2a5b]" : "font-medium text-slate-700"}`}>{it.title}</span>
                      {it.priority === "Urgent" && <span className="shrink-0 rounded bg-[#d62027] px-1 py-0.5 text-[8.5px] font-bold uppercase text-white">Urgent</span>}
                    </span>
                    {it.message && <span className="mt-0.5 line-clamp-2 block text-[11.5px] text-slate-500">{it.message}</span>}
                    <span className="mt-0.5 block text-[10.5px] text-slate-400">{timeAgoShort(it.created_at)}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-[11.5px] font-semibold">
              <Link href={notificationsHref} onClick={() => setOpen(false)} className="text-[#1668b3] hover:underline">View all notifications</Link>
              <Link href={pushSettingsHref} onClick={() => setOpen(false)} className="text-slate-500 hover:underline">Mobile &amp; preferences</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
