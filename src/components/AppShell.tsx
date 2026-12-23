"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { Icon, type IconName } from "./icons";
import NotificationBell from "./NotificationBell";
import { logoutAction } from "@/app/actions";
import type { NavItem } from "@/lib/nav";

type ShellUser = { name: string; email: string; role: string; roleLabel: string; mustChangePassword: boolean };

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join("") || "U";
}

export default function AppShell({ user, items, unread, messagesUnread = 0, countryLabel, children }: { user: ShellUser; items: NavItem[]; unread: number; messagesUnread?: number; countryLabel: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setOpen(false); setMenu(false); }, [pathname]);
  useEffect(() => {
    function onClick(e: MouseEvent) { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const isActive = (it: NavItem) => {
    const list = it.match || [it.href];
    return list.some(m => pathname === m || pathname.startsWith(m + "/"));
  };
  const iconOf = (name: string) => (Icon as unknown as Record<string, (p: React.SVGProps<SVGSVGElement>) => React.ReactNode>)[name] || Icon.dashboard;

  return (
    <div className="min-h-screen bg-[#eef2f7]">
      {/* ---------- Top header ---------- */}
      <header className="fixed inset-x-0 top-0 z-40 h-16 text-white shadow-lg" style={{ background: "linear-gradient(90deg, #081f44 0%, #0b2a5b 35%, #123f7f 70%, #1b5aa8 100%)" }}>
        <div className="flex h-full items-center">
          <div className="flex w-auto shrink-0 items-center gap-3 px-4 lg:w-[236px] lg:border-r lg:border-white/10">
            <button className="rounded-md p-2 hover:bg-white/10 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
              <Icon.menu width={22} height={22} />
            </button>
            <Link href="/dashboard" className="flex items-center gap-3">
              <span className="flex h-11 w-[112px] items-center justify-center rounded-md bg-white px-2 shadow-sm lg:w-[124px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.webp" alt="IHSPM — IHS Real Estate" className="max-h-10 w-auto object-contain" />
              </span>
              <span className="hidden leading-tight sm:block lg:hidden xl:block">
                <span className="block text-[13px] font-bold tracking-wide">IHS Property</span>
                <span className="block text-[10px] text-blue-200">Management</span>
              </span>
            </Link>
          </div>
          <div className="hidden min-w-0 flex-1 items-center gap-4 px-5 lg:flex">
            <div className="min-w-0">
              <div className="truncate text-[19px] font-bold tracking-tight">IHS Property Management (IHSPM)</div>
              <div className="text-[11.5px] font-medium tracking-wide text-blue-100/90">Integrity&nbsp;&nbsp;|&nbsp;&nbsp;Innovation&nbsp;&nbsp;|&nbsp;&nbsp;Service</div>
            </div>
            <div className="ml-auto hidden text-right text-[11px] leading-tight text-blue-100/80 xl:block">
              <div className="font-semibold text-white/90">More than a home... a lifestyle</div>
              <div>{countryLabel}</div>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2 pr-3 lg:pr-5">
            <NotificationBell initialUnread={unread} initialMessages={messagesUnread} />
            <div className="hidden h-8 w-px bg-white/20 sm:block" />
            <div className="relative" ref={menuRef}>
              <button onClick={() => setMenu(v => !v)} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 transition hover:bg-white/10">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#e9eef6] to-[#b9c8de] text-[12px] font-bold text-[#0b2a5b] ring-2 ring-white/50">{initials(user.name)}</span>
                <span className="hidden text-left leading-tight md:block">
                  <span className="block max-w-[150px] truncate text-[13px] font-semibold">{user.name}</span>
                  <span className="block text-[11px] text-blue-100/90">{user.roleLabel}</span>
                </span>
                <Icon.chevron className="hidden opacity-80 md:block" />
              </button>
              {menu && (
                <div className="absolute right-0 top-12 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-xl">
                  <div className="border-b border-slate-100 px-4 py-3">
                    <div className="truncate text-sm font-semibold">{user.name}</div>
                    <div className="truncate text-xs text-slate-500">{user.email}</div>
                    <div className="mt-1 inline-block rounded bg-[#0b2a5b]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#0b2a5b]">{user.roleLabel}</div>
                  </div>
                  <Link href="/profile" className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"><Icon.hr width={16} height={16} /> My Profile & Security</Link>
                  <Link href="/notifications" className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"><Icon.bell width={16} height={16} /> Notifications</Link>
                  <Link href="/messages" className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"><Icon.comms width={16} height={16} /> Messages</Link>
                  <Link href="/notifications/preferences" className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"><Icon.settings width={16} height={16} /> Notification preferences</Link>
                  <form action={logoutAction}>
                    <button className="flex w-full items-center gap-2 border-t border-slate-100 px-4 py-2.5 text-left text-sm text-[#d62027] hover:bg-red-50"><Icon.logout width={16} height={16} /> Sign out</button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ---------- Sidebar ---------- */}
      {open && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed bottom-0 left-0 top-16 z-50 flex w-[236px] flex-col overflow-y-auto text-white transition-transform duration-200 lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
        style={{ background: "linear-gradient(180deg, #0a2550 0%, #0b2a5b 55%, #081d40 100%)" }}>
        <nav className="flex-1 px-2.5 py-3">
          <ul className="space-y-0.5">
            {items.map(it => {
              const I = iconOf(it.icon);
              const active = isActive(it);
              return (
                <li key={it.href}>
                  <Link href={it.href} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition ${active ? "bg-gradient-to-r from-[#d62027] to-[#b91c22] text-white shadow-md shadow-red-900/30" : "text-blue-50/85 hover:bg-white/10 hover:text-white"}`}>
                    <I width={17} height={17} className="shrink-0" />
                    <span className="truncate">{it.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="border-t border-white/10 px-4 py-4">
          <div className="flex items-center gap-2 text-[12px] font-semibold text-blue-50">
            <Icon.globe width={16} height={16} /> Multi-Country View
          </div>
          <div className="mt-2 flex items-center justify-between rounded-md border border-white/15 bg-white/10 px-2.5 py-1.5 text-[12px] text-blue-50">
            <span className="truncate">{countryLabel}</span>
            <Icon.chevron className="opacity-70" />
          </div>
          <p className="mt-4 text-center text-[11px] font-semibold italic leading-relaxed text-blue-100/80">
            Passion | Excellence<br />Respect | Leadership
          </p>
        </div>
      </aside>

      {/* ---------- Content ---------- */}
      <main className="min-h-screen pt-16 lg:pl-[236px]">
        <div className="mx-auto w-full max-w-[1600px] p-3 sm:p-4 lg:p-5">
          {user.mustChangePassword && (
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
              <Icon.shield width={16} height={16} />
              <span className="font-medium">Your account is using a temporary password. Change it now to secure your account.</span>
              <Link href="/profile" className="btn btn-sm btn-primary ml-auto">Change password</Link>
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
