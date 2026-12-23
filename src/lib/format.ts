export function formatMoney(amount: number | null | undefined, currency = "ZAR"): string {
  const n = Number(amount || 0);
  try {
    return new Intl.NumberFormat("en-ZA", { style: "currency", currency, maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
  } catch {
    return `${currency} ${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  }
}

export function compactMoney(amount: number | null | undefined, symbol = ""): string {
  const n = Number(amount || 0);
  const abs = Math.abs(n);
  const s = symbol ? `${symbol}` : "";
  if (abs >= 1_000_000_000) return `${s}${(n / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${s}${(n / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${s}${(n / 1_000).toFixed(0)}K`;
  return `${s}${n.toFixed(0)}`;
}

export function formatNumber(n: number | null | undefined): string {
  return Number(n || 0).toLocaleString("en-US");
}

export function formatDate(value: string | null | undefined, style: "short" | "long" | "datetime" = "short"): string {
  if (!value) return "—";
  const d = new Date(value.includes("T") ? value : value.replace(" ", "T") + (value.length <= 10 ? "T00:00:00" : ""));
  if (isNaN(d.getTime())) return value;
  if (style === "datetime") return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  if (style === "long") return d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z");
  const diff = Date.now() - d.getTime();
  if (isNaN(diff)) return "";
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days} day${days > 1 ? "s" : ""} ago`;
  return formatDate(value);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function daysUntil(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const d = new Date(dateStr.slice(0, 10) + "T00:00:00");
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

const BADGE: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/20",
  navy: "bg-[#0b2a5b]/10 text-[#0b2a5b] ring-[#0b2a5b]/20",
  slate: "bg-slate-100 text-slate-600 ring-slate-500/20",
  purple: "bg-violet-50 text-violet-700 ring-violet-600/20",
  teal: "bg-teal-50 text-teal-700 ring-teal-600/20",
  orange: "bg-orange-50 text-orange-700 ring-orange-600/20",
};

const STATUS_COLOR: Record<string, string> = {
  // units / generic
  Available: "green", Occupied: "blue", Reserved: "purple", "Under Maintenance": "amber", Unavailable: "slate",
  Active: "green", Inactive: "slate", "Under Development": "amber", Former: "slate", Blacklisted: "red",
  // applications
  Pending: "amber", Screening: "blue", Approved: "green", Declined: "red", Withdrawn: "slate",
  // leases
  Expired: "slate", Terminated: "red",
  // maintenance
  Submitted: "blue", "Pending Approval": "amber", Assigned: "purple", "In Progress": "blue", "Awaiting Parts": "orange",
  Completed: "green", Rejected: "red", Closed: "slate",
  // complaints
  New: "blue", "Under Review": "amber", Escalated: "red", Resolved: "green",
  // finance
  Recorded: "blue", Verified: "green", Reversed: "red", Paid: "green", Unpaid: "red", "Partially Paid": "amber",
  // work
  "To Do": "slate", Blocked: "red", "On Hold": "amber", Done: "green", Cancelled: "slate",
  // priority
  Low: "slate", Medium: "blue", High: "amber", Urgent: "red", Critical: "red",
  // sales
  "Under Offer": "amber", Sold: "green", Rented: "green",
  Contacted: "blue", Viewing: "purple", Offer: "amber", Negotiating: "orange", Won: "green", Lost: "red", Planned: "slate", Paused: "amber",
  Scheduled: "blue", "No Show": "red", Rescheduled: "amber",
  // hr
  "On Leave": "amber", Suspended: "red", Resigned: "slate", Absent: "red", Late: "amber", Present: "green", Remote: "blue",
  "Follow-up Required": "amber", "In Use": "green", "In Store": "blue", "Under Repair": "amber", Disposed: "slate",
  "Open": "amber", Ordered: "green", Received: "green", "Partially Received": "amber",
  Excellent: "green", Good: "blue", Fair: "amber", Poor: "red",
  // communication statuses
  Sent: "slate", Delivered: "blue", Read: "teal", Acknowledged: "purple", Responded: "green", Overdue: "red",
  Queued: "amber", Failed: "red", Skipped: "slate", Normal: "slate", Important: "amber", Published: "green",
};

export function badgeClass(status: string | null | undefined): string {
  const key = STATUS_COLOR[status || ""] || "slate";
  return BADGE[key];
}
