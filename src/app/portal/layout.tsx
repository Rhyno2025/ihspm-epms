import Link from "next/link";
import { requireUser, homeFor } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/permissions";
import { logoutAction } from "@/app/actions";
import { Icon } from "@/components/icons";
import NotificationBell from "@/components/NotificationBell";
import { unreadCounts } from "@/lib/messaging";

export const dynamic = "force-dynamic";
export const metadata = { title: "IHSPM Portal" };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const isLandlord = user.role === "landlord";
  const isTenant = user.role === "tenant";
  const counts = unreadCounts(user.id);
  return (
    <div className="min-h-screen bg-[#eef2f7]">
      <header className="sticky top-0 z-30 h-16 text-white shadow-lg" style={{ background: "linear-gradient(90deg, #081f44 0%, #0b2a5b 35%, #123f7f 70%, #1b5aa8 100%)" }}>
        <div className="mx-auto flex h-full max-w-[1400px] items-center gap-4 px-4">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-11 w-[112px] items-center justify-center rounded-md bg-white px-2 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.webp" alt="IHSPM — IHS Real Estate" className="max-h-10 w-auto object-contain" />
            </span>
            <span className="hidden leading-tight sm:block">
              <span className="block text-[15px] font-bold">IHSPM {isLandlord ? "Landlord Portal" : isTenant ? "Tenant Portal" : "Portal"}</span>
              <span className="block text-[11px] text-blue-100/85">Integrity | Innovation | Service</span>
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <NotificationBell initialUnread={counts.notifications} notificationsHref="/portal/notifications" pushSettingsHref="/portal/notifications#push" showMessages={false} />
            <div className="hidden text-right leading-tight sm:block">
              <div className="text-[13px] font-semibold">{user.name}</div>
              <div className="text-[11px] text-blue-100/85">{ROLE_LABELS[user.role]}</div>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-[12px] font-bold ring-2 ring-white/25">{user.name.split(" ").map(p => p[0]).slice(0, 2).join("")}</span>
            {!isLandlord && !isTenant && <Link href={homeFor(user)} className="btn btn-sm bg-white/15 text-white hover:bg-white/25">Staff console</Link>}
            {isLandlord || isTenant ? (
              <>
                <Link href="/portal/security" className="rounded-lg p-2 hover:bg-white/10" title="Account security" aria-label="Account security"><Icon.shield width={18} height={18} /></Link>
                <form action={logoutAction}><button className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold hover:bg-white/10"><Icon.logout width={16} height={16} /> Sign out</button></form>
              </>
            ) : null}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1400px] p-3 sm:p-5">{children}</main>
      <footer className="pb-6 text-center text-[11.5px] text-slate-400">IHS Property Management · More than a home... a lifestyle · Passion | Excellence | Respect | Leadership</footer>
    </div>
  );
}
