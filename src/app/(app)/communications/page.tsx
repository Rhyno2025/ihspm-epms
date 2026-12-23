import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";
import { getCommDashboard, type CommFilters } from "@/lib/comm-report";
import { canManageComms, channelStatuses } from "@/lib/comm";
import { formatNumber, formatDate, badgeClass } from "@/lib/format";
import { PageHeader, StatCard, SectionCard } from "@/components/ui";
import { Icon } from "@/components/icons";
import { HBars, Donut } from "@/components/charts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Communication Management Centre — IHSPM" };

type SP = Record<string, string | string[] | undefined>;
const val = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";
const num = (v: string) => { const n = parseInt(v, 10); return isNaN(n) ? null : n; };

export default async function CommunicationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!can(user, "communications", "view")) redirect("/dashboard?denied=1");
  const filters: CommFilters = {
    from: val(sp.from) || undefined, to: val(sp.to) || undefined,
    countryId: num(val(sp.country)), buildingId: num(val(sp.building)), departmentId: num(val(sp.department)),
    employeeId: num(val(sp.employee)), tenantId: num(val(sp.tenant)), category: val(sp.category) || undefined,
    status: val(sp.status) || undefined, channel: val(sp.channel) || undefined,
  };
  const data = getCommDashboard(filters);
  const s = data.stats;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries({ from: filters.from, to: filters.to, country: filters.countryId, building: filters.buildingId, department: filters.departmentId, employee: filters.employeeId, tenant: filters.tenantId, category: filters.category, status: filters.status, channel: filters.channel })) {
    if (v != null && v !== "") qs.set(k, String(v));
  }
  const exportBase = `/api/comm-export?${qs.toString() ? qs.toString() + "&" : ""}`;
  const channels = channelStatuses();
  const statusSegments = [
    { label: "Delivered", value: s.successfulDeliveries, color: "#059669" },
    { label: "Queued", value: s.queued, color: "#d97706" },
    { label: "Failed", value: s.failedDeliveries, color: "#d62027" },
    { label: "Skipped", value: s.skipped, color: "#94a3b8" },
  ];
  const maxTrend = Math.max(1, ...data.trend.map(t => Math.max(t.automated, t.internal)));

  return (
    <div>
      <PageHeader
        title="Communication Management Centre"
        subtitle="Company-wide view of internal messages, employee instructions, automated tenant and client communications, delivery results and scheduled notices."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Communications" }]}
        actions={<>
          <Link href="/messages" className="btn btn-ghost btn-sm"><Icon.comms width={14} height={14} /> My messages</Link>
          <Link href="/communications/announcements" className="btn btn-ghost btn-sm"><Icon.plus width={14} height={14} /> Publish announcement</Link>
          <a href={`${exportBase}format=xlsx`} className="btn btn-ghost btn-sm"><Icon.download width={14} height={14} /> Excel</a>
          <a href={`${exportBase}format=pdf`} className="btn btn-primary btn-sm"><Icon.download width={14} height={14} /> PDF</a>
        </>}
      />

      {/* Sub navigation */}
      <div className="mb-4 flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {[
          { href: "/communications", label: "Overview & history" },
          { href: "/communications/automations", label: "Automated message builder" },
          { href: "/communications/templates", label: "Templates" },
          { href: "/communications/announcements", label: "Announcements" },
          { href: "/communications/settings", label: "Channels & settings" },
          { href: "/announcements", label: "Announcement records" },
        ].map(l => (
          <Link key={l.href} href={l.href} className={`rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition ${l.href === "/communications" ? "bg-[#0b2a5b] text-white" : "text-slate-600 hover:bg-slate-100"}`}>{l.label}</Link>
        ))}
      </div>

      {/* KPI cards */}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        <StatCard label="Total messages sent" value={formatNumber(s.totalMessagesSent)} sub={`${formatNumber(s.internalSent)} internal · ${formatNumber(s.outboxTotal)} automated`} tone="navy" icon={<Icon.comms width={20} height={20} />} />
        <StatCard label="Messages received" value={formatNumber(s.messagesReceived)} sub="Employee message recipients" tone="blue" icon={<Icon.users width={20} height={20} />} />
        <StatCard label="Unread messages" value={formatNumber(s.unreadMessages)} sub="Not yet opened" tone={s.unreadMessages > 0 ? "amber" : "green"} icon={<Icon.bell width={20} height={20} />} />
        <StatCard label="Requiring responses" value={formatNumber(s.requiringResponse)} sub="Instructions with action" tone="navy" icon={<Icon.tasks width={20} height={20} />} />
        <StatCard label="Pending responses" value={formatNumber(s.pendingResponses)} sub="Not yet due" tone="amber" icon={<Icon.tasks width={20} height={20} />} />
        <StatCard label="Overdue responses" value={formatNumber(s.overdueResponses)} sub={`${formatNumber(s.responded)} responded`} tone={s.overdueResponses > 0 ? "red" : "green"} icon={<Icon.alert width={20} height={20} />} />
        <StatCard label="Employee announcements" value={formatNumber(s.employeeAnnouncements)} sub={`${formatNumber(s.announcements)} announcements in total`} tone="blue" icon={<Icon.comms width={20} height={20} />} />
        <StatCard label="Tenant notifications" value={formatNumber(s.tenantNotifications)} sub="Automated tenant & landlord items" tone="blue" icon={<Icon.tenants width={20} height={20} />} />
        <StatCard label="Payment reminders sent" value={formatNumber(s.paymentRemindersSent)} sub="Delivered successfully" tone="green" icon={<Icon.card width={20} height={20} />} />
        <StatCard label="Late-payment notices" value={formatNumber(s.latePaymentNotifications)} sub="Delivered successfully" tone={s.latePaymentNotifications > 0 ? "amber" : "green"} icon={<Icon.alert width={20} height={20} />} />
        <StatCard label="Successful deliveries" value={formatNumber(s.successfulDeliveries)} sub={`Push delivered: ${formatNumber(s.pushDelivered)}`} tone="green" icon={<Icon.check width={20} height={20} />} />
        <StatCard label="Failed deliveries" value={formatNumber(s.failedDeliveries)} sub={`Queued: ${formatNumber(s.queued)} · Skipped: ${formatNumber(s.skipped)}`} tone={s.failedDeliveries > 0 ? "red" : "green"} icon={<Icon.x width={20} height={20} />} />
        <StatCard label="Scheduled messages" value={formatNumber(s.scheduledMessages)} sub="Scheduled notices + queued items" tone="purple" icon={<Icon.tasks width={20} height={20} />} />
        <StatCard label="Registered devices" value={formatNumber(s.activeDevices)} sub={`${formatNumber(s.totalDevices)} total · ${formatNumber(s.pushFailed)} push failures`} tone="navy" icon={<Icon.shield width={20} height={20} />} />
      </div>

      {/* Filters */}
      <section className="panel mb-4">
        <div className="panel-head"><h2 className="panel-title"><Icon.filter width={16} height={16} /> Filters</h2>{qs.toString() && <Link href="/communications" className="panel-link">Clear filters</Link>}</div>
        <form method="get" action="/communications" className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">
          <div><label className="label" htmlFor="f_from">From date</label><input id="f_from" type="date" name="from" defaultValue={filters.from || ""} className="input" /></div>
          <div><label className="label" htmlFor="f_to">To date</label><input id="f_to" type="date" name="to" defaultValue={filters.to || ""} className="input" /></div>
          <div><label className="label" htmlFor="f_country">Country</label><select id="f_country" name="country" defaultValue={filters.countryId ? String(filters.countryId) : ""} className="select"><option value="">All</option>{data.options.countries.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label className="label" htmlFor="f_building">Building / property</label><select id="f_building" name="building" defaultValue={filters.buildingId ? String(filters.buildingId) : ""} className="select"><option value="">All</option>{data.options.buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
          <div><label className="label" htmlFor="f_dept">Department</label><select id="f_dept" name="department" defaultValue={filters.departmentId ? String(filters.departmentId) : ""} className="select"><option value="">All</option>{data.options.departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
          <div><label className="label" htmlFor="f_emp">Employee</label><select id="f_emp" name="employee" defaultValue={filters.employeeId ? String(filters.employeeId) : ""} className="select"><option value="">All</option>{data.options.employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
          <div><label className="label" htmlFor="f_tenant">Tenant</label><select id="f_tenant" name="tenant" defaultValue={filters.tenantId ? String(filters.tenantId) : ""} className="select"><option value="">All</option>{data.options.tenants.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
          <div><label className="label" htmlFor="f_cat">Category</label><select id="f_cat" name="category" defaultValue={filters.category || ""} className="select"><option value="">All</option>{["Payment Reminder", "Late Payment", "Payment Confirmation", "Welcome", "Lease & Tenancy", "Inspection", "Maintenance", "Property Update", "General Announcement", "Employee Message", "Employee Instruction", "Urgent Notice", "General"].map(c => <option key={c} value={c}>{c}</option>)}</select></div>
          <div><label className="label" htmlFor="f_status">Delivery status</label><select id="f_status" name="status" defaultValue={filters.status || ""} className="select"><option value="">All</option>{["Queued", "Delivered", "Failed", "Skipped"].map(c => <option key={c} value={c}>{c}</option>)}</select></div>
          <div><label className="label" htmlFor="f_channel">Channel</label><select id="f_channel" name="channel" defaultValue={filters.channel || ""} className="select"><option value="">All</option><option value="in-app">In-app</option><option value="email">Email</option><option value="sms">SMS</option></select></div>
          <div className="col-span-2 flex items-end gap-2 sm:col-span-3 lg:col-span-5">
            <button className="btn btn-primary btn-sm"><Icon.filter width={14} height={14} /> Apply filters</button>
            <Link href="/communications" className="btn btn-ghost btn-sm">Reset</Link>
            <a href={`${exportBase}format=xlsx`} className="btn btn-ghost btn-sm ml-auto"><Icon.download width={14} height={14} /> Export filtered Excel</a>
            <a href={`${exportBase}format=pdf`} className="btn btn-ghost btn-sm"><Icon.download width={14} height={14} /> Export filtered PDF</a>
          </div>
        </form>
      </section>

      {/* Charts */}
      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <SectionCard title="Messages by category" icon={<Icon.reports width={16} height={16} />}>
            <div className="p-4">
              {data.byCategory.length === 0 ? <p className="py-6 text-center text-[12.5px] text-slate-500">No automated communications recorded for these filters yet.</p> : <HBars items={data.byCategory.map(c => ({ label: c.label, value: c.value }))} />}
            </div>
          </SectionCard>
        </div>
        <div className="xl:col-span-3">
          <SectionCard title="Delivery status" icon={<Icon.check width={16} height={16} />}>
            <div className="flex flex-col items-center gap-3 p-4">
              <Donut segments={statusSegments} center={String(s.successfulDeliveries + s.queued + s.failedDeliveries + s.skipped)} sub="items" />
              <div className="flex flex-wrap justify-center gap-2 text-[11px]">
                {statusSegments.map(seg => <span key={seg.label} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: seg.color }} />{seg.label}: {seg.value}</span>)}
              </div>
            </div>
          </SectionCard>
        </div>
        <div className="xl:col-span-4">
          <SectionCard title="14-day activity" icon={<Icon.reports width={16} height={16} />}>
            <div className="p-4">
              <div className="flex h-36 items-end gap-1">
                {data.trend.map(t => (
                  <div key={t.day} className="flex min-w-0 flex-1 flex-col items-center gap-0.5" title={`${t.label}: ${t.internal} internal, ${t.automated} automated`}>
                    <div className="flex w-full items-end justify-center gap-0.5" style={{ height: 104 }}>
                      <span className="w-1.5 rounded-t bg-[#1668b3]" style={{ height: `${Math.max(2, (t.internal / maxTrend) * 100)}%` }} />
                      <span className="w-1.5 rounded-t bg-[#d62027]" style={{ height: `${Math.max(2, (t.automated / maxTrend) * 100)}%` }} />
                    </div>
                    <span className="w-full truncate text-center text-[8.5px] text-slate-400">{t.label.split(" ")[0]}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-4 text-[11px] text-slate-500"><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#1668b3]" /> Internal</span><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#d62027]" /> Automated</span></div>
            </div>
          </SectionCard>
        </div>
      </div>

      {/* Channel status */}
      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title="Channel configuration" icon={<Icon.globe width={16} height={16} />} link={canManageComms(user) ? "/communications/settings" : undefined} linkLabel="Configure">
          <ul className="divide-y divide-slate-100">
            {channels.map(c => (
              <li key={c.channel} className="flex items-start gap-3 px-4 py-2.5 text-[12.5px]">
                <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${c.configured ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{c.configured ? "Configured" : "Not configured"}</span>
                <div><div className="font-semibold text-slate-700 capitalize">{c.channel === "in-app" ? "In-app" : c.channel}</div><div className="text-slate-500">{c.detail}</div></div>
              </li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard title="Channel breakdown (automated & announcements)" icon={<Icon.comms width={16} height={16} />}>
          <div className="p-4">
            {data.byChannel.length === 0 ? <p className="py-6 text-center text-[12.5px] text-slate-500">No queued or sent items yet.</p> : <HBars items={data.byChannel.map(c => ({ label: c.label, value: c.value }))} color="#0b2a5b" />}
          </div>
        </SectionCard>
      </div>

      {/* History */}
      <section className="panel">
        <div className="panel-head">
          <h2 className="panel-title"><Icon.doc width={16} height={16} /> Communication history</h2>
          <span className="text-[11.5px] text-slate-400">{data.history.length} recent record(s) shown · use filters and exports for the full audit trail</span>
        </div>
        {data.history.length === 0 ? (
          <p className="px-6 py-12 text-center text-[13px] text-slate-500">No communication records match these filters. Messages, instructions, automated reminders and announcements will appear here with delivery and response status.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px]">
              <thead><tr>
                <th className="th">Date &amp; time</th><th className="th">Sender</th><th className="th">Recipient</th><th className="th">Category</th><th className="th">Content</th><th className="th">Channel</th><th className="th">Delivery</th><th className="th">Read</th><th className="th">Ack / response</th><th className="th">Related</th><th className="th">Trigger</th>
              </tr></thead>
              <tbody>
                {data.history.map(h => (
                  <tr key={h.id} className="tr-body align-top">
                    <td className="td whitespace-nowrap text-[12px] text-slate-500">{formatDate(h.date, "datetime")}</td>
                    <td className="td text-[12.5px] font-medium text-slate-700">{h.sender}</td>
                    <td className="td text-[12.5px] text-slate-700">{h.recipient}</td>
                    <td className="td"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">{h.category}</span>{h.priority !== "Normal" && <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${h.priority === "Urgent" ? "bg-[#d62027] text-white" : "bg-amber-100 text-amber-800"}`}>{h.priority}</span>}</td>
                    <td className="td max-w-[300px] text-[12px] text-slate-600"><div className="line-clamp-3 whitespace-pre-line">{h.content}</div></td>
                    <td className="td text-[12px] capitalize">{h.channel.replace("in-app", "In-app")}</td>
                    <td className="td"><span className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${badgeClass(h.status)}`}>{h.status}</span>{h.error && <div className="mt-0.5 max-w-[150px] text-[10px] text-red-600">{h.error}</div>}</td>
                    <td className="td text-[11.5px] text-slate-500">{h.readStatus}</td>
                    <td className="td max-w-[220px] text-[11.5px] text-slate-500"><div>{h.ackStatus}</div><div className="mt-0.5 line-clamp-2">{h.response}</div></td>
                    <td className="td max-w-[170px] text-[11.5px] text-slate-500">{h.related}</td>
                    <td className="td max-w-[170px] text-[11.5px] text-slate-500">{h.trigger}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-[11.5px] text-slate-500">
          <span>Every communication is recorded with sender, recipient, channel, delivery result and audit trail. Exports include the filtered history.</span>
          <span className="flex gap-2"><a className="font-semibold text-[#1668b3] hover:underline" href={`${exportBase}format=xlsx`}>Excel report</a><a className="font-semibold text-[#1668b3] hover:underline" href={`${exportBase}format=pdf`}>PDF report</a></span>
        </div>
      </section>
    </div>
  );
}
