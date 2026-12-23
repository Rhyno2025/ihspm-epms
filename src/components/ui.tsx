import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";

export function PageHeader({ title, subtitle, actions, crumb }: { title: string; subtitle?: string; actions?: ReactNode; crumb?: { label: string; href?: string }[] }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {crumb && (
          <div className="mb-1 flex flex-wrap items-center gap-1 text-[11.5px] text-slate-500">
            {crumb.map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 && <span className="text-slate-300">/</span>}
                {c.href ? <Link href={c.href} className="hover:text-[#1668b3] hover:underline">{c.label}</Link> : <span className="text-slate-600">{c.label}</span>}
              </span>
            ))}
          </div>
        )}
        <h1 className="text-[22px] font-bold leading-tight tracking-tight text-[#0b2a5b] sm:text-[25px]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-[13px] text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Flash({ saved, deleted, error, info }: { saved?: boolean; deleted?: boolean; error?: string; info?: string }) {
  if (!saved && !deleted && !error && !info) return null;
  const ok = saved || deleted;
  return (
    <div className={`mb-4 flex items-start gap-2 rounded-lg border px-4 py-2.5 text-[13px] ${ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : info ? "border-blue-200 bg-blue-50 text-blue-800" : "border-red-200 bg-red-50 text-red-700"}`} role="status">
      {ok ? <Icon.check width={16} height={16} className="mt-0.5 shrink-0" /> : <Icon.alert width={16} height={16} className="mt-0.5 shrink-0" />}
      <span>{error || info || (deleted ? "Record deleted." : "Changes saved successfully.")}</span>
    </div>
  );
}

export function EmptyState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Icon.documents width={26} height={26} />
      </div>
      <h3 className="text-[15px] font-semibold text-slate-700">{title}</h3>
      <p className="mt-1 max-w-md text-[13px] text-slate-500">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function StatCard({ label, value, sub, tone = "blue", icon, href }: { label: string; value: string; sub?: string; tone?: "blue" | "red" | "green" | "amber" | "navy" | "purple"; icon?: ReactNode; href?: string }) {
  const tones: Record<string, string> = {
    blue: "bg-blue-50 text-[#1668b3]", red: "bg-red-50 text-[#d62027]", green: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600", navy: "bg-[#0b2a5b]/10 text-[#0b2a5b]", purple: "bg-violet-50 text-violet-600",
  };
  const body = (
    <div className="panel flex h-full items-center gap-3.5 px-4 py-3.5 transition hover:shadow-md">
      {icon && <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${tones[tone]}`}>{icon}</span>}
      <div className="min-w-0">
        <div className="truncate text-[22px] font-extrabold leading-tight text-[#0b2a5b]">{value}</div>
        <div className="truncate text-[12.5px] font-medium text-slate-600">{label}</div>
        {sub && <div className="mt-0.5 truncate text-[11.5px] text-slate-400">{sub}</div>}
      </div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function SectionCard({ title, icon, link, linkLabel, children, className = "", bodyClass = "" }: { title: string; icon?: ReactNode; link?: string; linkLabel?: string; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={`panel flex flex-col ${className}`}>
      <div className="panel-head">
        <h2 className="panel-title">{icon}{title}</h2>
        {link && <Link href={link} className="panel-link">{linkLabel || "View All"} →</Link>}
      </div>
      <div className={`flex-1 ${bodyClass}`}>{children}</div>
    </section>
  );
}
