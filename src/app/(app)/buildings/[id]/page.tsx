import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";
import { getBuildingDetail } from "@/lib/stats";
import { formatMoney, formatNumber, formatDate, badgeClass } from "@/lib/format";
import { PageHeader, StatCard, SectionCard } from "@/components/ui";
import { Icon } from "@/components/icons";
import { Donut } from "@/components/charts";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const d = getBuildingDetail(user, parseInt(id, 10) || 0);
  return { title: d ? `${String(d.building.name)} — IHSPM` : "Building — IHSPM" };
}

export default async function BuildingProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idRaw } = await params;
  const user = await requireUser();
  if (!can(user, "properties", "view") && !can(user, "units", "view")) redirect("/dashboard?denied=1");
  const d = getBuildingDetail(user, parseInt(idRaw, 10) || 0);
  if (!d) notFound();
  const b = d.building;
  const s = d.stats;
  const currency = String(b.currency || "ZAR");
  const money = (n: number) => formatMoney(n, currency);
  const photo = b.photo ? `/api/file?name=${encodeURIComponent(String(b.photo))}` : null;
  const reserved = d.units.filter(u => u.status === "Reserved").length;
  const unavailable = d.units.filter(u => u.status === "Unavailable").length;

  return (
    <div>
      <PageHeader
        title={String(b.name)}
        subtitle={`${String(b.code || "")} · ${String(b.city || "")}${b.city ? ", " : ""}${String(b.country || "")}${b.address ? " · " + String(b.address) : ""}`}
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Properties & Buildings", href: "/properties" }, { label: String(b.name) }]}
        actions={
          <>
            <Link href={`/units?f_building_id=${b.id}`} className="btn btn-ghost btn-sm">All units</Link>
            {can(user, "properties", "edit") && <Link href={`/properties/${b.id}/edit`} className="btn btn-primary btn-sm"><Icon.edit width={14} height={14} /> Edit building</Link>}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="panel overflow-hidden xl:col-span-1">
          <div className="relative h-44 w-full bg-gradient-to-br from-[#1a4c99] to-[#0b2a5b]">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt={String(b.name)} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-blue-100/80">
                <Icon.building width={46} height={46} />
                <span className="mt-2 text-[12px]">No building photograph uploaded</span>
              </div>
            )}
            <span className={`absolute left-3 top-3 inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(String(b.status))} bg-white`}>{String(b.status)}</span>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 text-[12.5px]">
            <div><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Landlord / owner</dt><dd className="mt-0.5 font-medium text-slate-700">{b.landlord_name ? <Link className="text-[#1668b3] hover:underline" href={`/landlords/${b.landlord_id}`}>{String(b.landlord_name)}</Link> : "—"}</dd></div>
            <div><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Building manager</dt><dd className="mt-0.5 font-medium text-slate-700">{String(b.manager_name || "—")}</dd></div>
            <div><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Caretaker</dt><dd className="mt-0.5 font-medium text-slate-700">{String(b.caretaker_name || "—")}</dd></div>
            <div><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Floors recorded</dt><dd className="mt-0.5 font-medium text-slate-700">{String(b.floors_count ?? "—")}</dd></div>
            <div><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Regional office</dt><dd className="mt-0.5 font-medium text-slate-700">{String(b.office || "—")}</dd></div>
            <div><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Condition</dt><dd className="mt-0.5"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(String(b.condition))}`}>{String(b.condition || "—")}</span></dd></div>
            <div><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">GPS coordinates</dt><dd className="mt-0.5 font-medium text-slate-700">{b.gps_lat != null && b.gps_lng != null ? `${b.gps_lat}, ${b.gps_lng}` : "—"}</dd></div>
            <div><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Insurance expiry</dt><dd className="mt-0.5 font-medium text-slate-700">{b.insurance_expiry ? formatDate(String(b.insurance_expiry)) : "—"}</dd></div>
            <div className="col-span-2"><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Insurance</dt><dd className="mt-0.5 font-medium text-slate-700">{b.insurance_provider ? `${b.insurance_provider}${b.insurance_policy ? " · Policy " + b.insurance_policy : ""}` : "—"}</dd></div>
            {b.amenities ? <div className="col-span-2"><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Amenities</dt><dd className="mt-0.5 font-medium text-slate-700">{String(b.amenities)}</dd></div> : null}
            {b.description ? <div className="col-span-2"><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Description</dt><dd className="mt-0.5 text-slate-600">{String(b.description)}</dd></div> : null}
            {b.compliance_notes ? <div className="col-span-2"><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Compliance notes</dt><dd className="mt-0.5 whitespace-pre-line text-slate-600">{String(b.compliance_notes)}</dd></div> : null}
          </dl>
        </section>

        <div className="space-y-4 xl:col-span-2">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard label="Total Units" value={formatNumber(s.unitsCount)} tone="blue" icon={<Icon.units width={18} height={18} />} />
            <StatCard label="Occupied" value={formatNumber(s.occupied)} sub={`${s.occupancy}% occupancy`} tone="green" icon={<Icon.home width={18} height={18} />} />
            <StatCard label="Vacant" value={formatNumber(s.vacant)} tone="red" icon={<Icon.home width={18} height={18} />} />
            <StatCard label="Under Maintenance" value={formatNumber(s.maintUnits)} tone="amber" icon={<Icon.wrench width={18} height={18} />} />
            <StatCard label="Active Tenants" value={formatNumber(s.tenants)} tone="navy" icon={<Icon.tenants width={18} height={18} />} />
            <StatCard label="Open Maintenance" value={formatNumber(s.openMaint)} tone="amber" icon={<Icon.wrench width={18} height={18} />} />
            <StatCard label="Rental Income" value={money(s.income)} sub="Recorded + verified" tone="green" icon={<Icon.finance width={18} height={18} />} />
            <StatCard label="Operating Expenses" value={money(s.expenses)} tone="red" icon={<Icon.card width={18} height={18} />} />
            <StatCard label="Open Complaints" value={formatNumber(s.openComplaints)} tone="purple" icon={<Icon.alert width={18} height={18} />} />
          </div>
          <section className="panel flex flex-col items-center justify-between gap-4 p-4 sm:flex-row">
            <div className="flex items-center gap-4">
              <Donut size={118} thickness={15}
                segments={[
                  { value: s.occupied, color: "#1668b3", label: "Occupied" },
                  { value: s.vacant, color: "#e58a8e", label: "Vacant" },
                  { value: s.maintUnits, color: "#cbd5e1", label: "Under Maintenance" },
                  { value: reserved, color: "#8b5cf6", label: "Reserved" },
                  { value: unavailable, color: "#64748b", label: "Unavailable" },
                ]}
                center={`${s.occupancy}%`} sub="Occupancy" />
              <div>
                <div className="text-[13px] font-bold text-[#0b2a5b]">Unit allocation summary</div>
                <ul className="mt-1.5 space-y-1 text-[12px] text-slate-600">
                  <li>Occupied: <b>{s.occupied}</b> · Vacant: <b>{s.vacant}</b> · Reserved: <b>{reserved}</b></li>
                  <li>Under maintenance: <b>{s.maintUnits}</b> · Unavailable: <b>{unavailable}</b></li>
                  <li>Monthly rent roll (occupied units): <b className="text-[#0b2a5b]">{money(s.rentRoll)}</b></li>
                </ul>
              </div>
            </div>
          </section>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <SectionCard title={`Units (${d.units.length}${s.unitsCount > d.units.length ? " of " + s.unitsCount : ""})`} icon={<Icon.units width={16} height={16} />} link={`/units?f_building_id=${b.id}`} linkLabel="Open in Units module">
          {d.units.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No units registered for this building yet.</p> : (
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full min-w-[760px]">
                <thead className="sticky top-0"><tr><th className="th">Unit</th><th className="th">Type</th><th className="th">Floor</th><th className="th">Beds / Baths</th><th className="th text-right">Rent</th><th className="th">Status</th><th className="th">Tenant</th><th className="th">Lease expiry</th></tr></thead>
                <tbody>
                  {d.units.map(u => (
                    <tr key={String(u.id)} className="tr-body">
                      <td className="td"><Link href={`/units/${u.id}`} className="font-semibold text-[#0b2a5b] hover:underline">{String(u.unit_number)}</Link></td>
                      <td className="td">{String(u.unit_type)}</td>
                      <td className="td">{String(u.floor_no ?? "—")}</td>
                      <td className="td">{String(u.bedrooms ?? 0)} / {String(u.bathrooms ?? 0)}</td>
                      <td className="td text-right tabular-nums">{money(Number(u.rent || 0))}</td>
                      <td className="td"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(String(u.status))}`}>{String(u.status)}</span></td>
                      <td className="td">{u.tenant_name ? <Link className="text-[#1668b3] hover:underline" href={`/leases?q=${encodeURIComponent(String(u.tenant_name))}`}>{String(u.tenant_name)}</Link> : <span className="text-slate-300">—</span>}</td>
                      <td className="td">{u.lease_end ? formatDate(String(u.lease_end)) : <span className="text-slate-300">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <SectionCard title="Recent Leases" icon={<Icon.leasing width={16} height={16} />} link={`/leases?q=`} linkLabel="All leases">
            {d.leases.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No leases for this building yet.</p> : (
              <table className="w-full">
                <thead><tr><th className="th">Lease</th><th className="th">Tenant</th><th className="th">Unit</th><th className="th">Expiry</th><th className="th">Status</th></tr></thead>
                <tbody>{d.leases.slice(0, 8).map(l => (
                  <tr key={String(l.id)} className="tr-body"><td className="td"><Link href={`/leases/${l.id}`} className="font-semibold text-[#0b2a5b] hover:underline">{String(l.lease_number)}</Link></td><td className="td">{String(l.tenant_name)}</td><td className="td">{String(l.unit_number)}</td><td className="td">{formatDate(String(l.end_date))}</td><td className="td"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(String(l.status))}`}>{String(l.status)}</span></td></tr>
                ))}</tbody>
              </table>
            )}
          </SectionCard>

          <SectionCard title="Maintenance Requests" icon={<Icon.wrench width={16} height={16} />} link="/maintenance" linkLabel="All requests">
            {d.maint.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No maintenance requests for this building.</p> : (
              <table className="w-full">
                <thead><tr><th className="th">Ref</th><th className="th">Title</th><th className="th">Unit</th><th className="th">Priority</th><th className="th">Status</th></tr></thead>
                <tbody>{d.maint.slice(0, 8).map(m => (
                  <tr key={String(m.id)} className="tr-body"><td className="td"><Link href={`/maintenance/${m.id}`} className="font-semibold text-[#0b2a5b] hover:underline">{String(m.reference)}</Link></td><td className="td">{String(m.title)}</td><td className="td">{String(m.unit_number || "—")}</td><td className="td"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(String(m.priority))}`}>{String(m.priority)}</span></td><td className="td"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(String(m.status))}`}>{String(m.status)}</span></td></tr>
                ))}</tbody>
              </table>
            )}
          </SectionCard>

          <SectionCard title="Complaints" icon={<Icon.alert width={16} height={16} />} link="/complaints" linkLabel="All complaints">
            {d.complaints.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No complaints recorded for this building.</p> : (
              <table className="w-full">
                <thead><tr><th className="th">Ref</th><th className="th">Category</th><th className="th">By</th><th className="th">Status</th><th className="th">Opened</th></tr></thead>
                <tbody>{d.complaints.slice(0, 8).map(c => (
                  <tr key={String(c.id)} className="tr-body"><td className="td"><Link href={`/complaints/${c.id}`} className="font-semibold text-[#0b2a5b] hover:underline">{String(c.reference)}</Link></td><td className="td">{String(c.category)}</td><td className="td">{String(c.submitted_by || c.submitted_by_type || "—")}</td><td className="td"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeClass(String(c.status))}`}>{String(c.status)}</span></td><td className="td">{formatDate(String(c.created_at))}</td></tr>
                ))}</tbody>
              </table>
            )}
          </SectionCard>

          <SectionCard title="Inspections & Documents" icon={<Icon.shield width={16} height={16} />}>
            {d.inspections.length === 0 && d.documents.length === 0 ? <p className="p-6 text-center text-[13px] text-slate-500">No inspections or documents recorded for this building.</p> : (
              <ul className="divide-y divide-slate-100">
                {d.inspections.slice(0, 5).map(i => (
                  <li key={`i${i.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[12.5px]"><Link href={`/inspections/${i.id}`} className="font-semibold text-[#0b2a5b] hover:underline">{String(i.reference)} · {String(i.type)}</Link><span className="text-slate-500">{formatDate(String(i.inspection_date))} · {String(i.status)}</span></li>
                ))}
                {d.documents.slice(0, 5).map(doc => (
                  <li key={`d${doc.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[12.5px]"><Link href={`/documents/${doc.id}`} className="font-semibold text-[#1668b3] hover:underline">{String(doc.title)}</Link><span className="text-slate-500">{String(doc.category)}</span></li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
