import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser, homeFor } from "@/lib/auth";
import LoginForm from "./LoginForm";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { title: "Sign in — IHSPM Enterprise Property Management" };

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user));
  return (
    <div className="relative flex min-h-screen flex-col lg:flex-row" style={{ background: "#eef2f7" }}>
      {/* Brand panel */}
      <div className="relative flex flex-col justify-between overflow-hidden px-8 py-10 text-white lg:w-[52%] lg:px-16 lg:py-12"
        style={{ background: "linear-gradient(135deg, #071d3f 0%, #0b2a5b 45%, #123f7f 80%, #1a4c99 100%)" }}>
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-blue-400/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-24 h-[420px] w-[420px] rounded-full bg-[#d62027]/10 blur-2xl" />
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 opacity-[0.07] lg:block"
          style={{ backgroundImage: "repeating-linear-gradient(115deg, transparent 0 28px, #fff 28px 30px)" }} />

        <div className="relative">
          <div className="inline-flex rounded-xl bg-white px-5 py-3 shadow-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.webp" alt="IHSPM — IHS Real Estate" className="h-16 w-auto object-contain sm:h-20" />
          </div>
          <h1 className="mt-8 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            IHS Property Management
          </h1>
          <p className="mt-2 text-lg font-medium text-blue-100">Enterprise Property Management System</p>
          <p className="mt-1 text-sm italic text-blue-200/90">More than a home... a lifestyle</p>

          <div className="mt-10 grid max-w-md grid-cols-3 gap-3 text-center text-[12px] font-semibold uppercase tracking-wider text-blue-50/90">
            {["Integrity", "Innovation", "Service"].map(v => (
              <div key={v} className="rounded-lg border border-white/15 bg-white/5 px-2 py-3 backdrop-blur-sm">{v}</div>
            ))}
          </div>

          <ul className="mt-8 hidden max-w-md space-y-3 text-[13.5px] text-blue-50/85 sm:block">
            <li className="flex items-start gap-2.5"><Icon.check width={17} height={17} className="mt-0.5 shrink-0 text-emerald-300" /> Residential property management, sales and rentals across 3 countries.</li>
            <li className="flex items-start gap-2.5"><Icon.check width={17} height={17} className="mt-0.5 shrink-0 text-emerald-300" /> Real-time visibility of buildings, units, tenants, landlords, finances and maintenance.</li>
            <li className="flex items-start gap-2.5"><Icon.check width={17} height={17} className="mt-0.5 shrink-0 text-emerald-300" /> Role-based, secure access for every employee, landlord and tenant.</li>
          </ul>
        </div>

        <div className="relative mt-10 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-blue-200/70">
          <span>South Africa</span><span className="opacity-40">•</span><span>Namibia</span><span className="opacity-40">•</span><span>Botswana</span>
          <span className="ml-auto hidden sm:inline">Passion | Excellence | Respect | Leadership</span>
        </div>
      </div>

      {/* Login form */}
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-[430px]">
          <div className="mb-6 lg:hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.webp" alt="IHSPM" className="h-14 w-auto" />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-[0_10px_40px_rgba(11,42,91,0.10)] sm:p-9">
            <div className="mb-6">
              <h2 className="text-[22px] font-bold text-[#0b2a5b]">Secure Sign In</h2>
              <p className="mt-1 text-[13.5px] text-slate-500">Access the IHSPM management portal with your staff, landlord or tenant account.</p>
            </div>
            <LoginForm />
          </div>
          <p className="mt-5 text-center text-[11.5px] leading-relaxed text-slate-500">
            Protected by role-based access control, session timeouts and audit logging.<br />
            POPIA &amp; UAE PDPL aligned. © {new Date().getFullYear()} IHS Property Management.
          </p>
        </div>
      </div>
    </div>
  );
}
