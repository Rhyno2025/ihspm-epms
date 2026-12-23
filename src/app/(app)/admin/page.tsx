import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getDb, getSetting } from "@/lib/db";
import { MODULES, ROLE_LABELS, permKey, permsFromString, type Perm } from "@/lib/permissions";
import { formatDate, timeAgo } from "@/lib/format";
import { PageHeader, Flash } from "@/components/ui";
import { Icon } from "@/components/icons";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import { CreateUserForm, EditUserForm } from "./UserForm";
import { updateUserAction, saveRolePermsAction, saveCountryAction, toggleCountryAction, saveOfficeAction, updateSettingsAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Super Administration — IHSPM" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] || "" : v || "");

const TABS: [string, string][] = [["users", "Users"], ["roles", "Roles & Permissions"], ["countries", "Countries"], ["offices", "Regional Offices"], ["audit", "Audit Logs"], ["settings", "Settings"], ["data", "Data & Backup"]];

export default async function AdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!["super_admin", "it_admin"].includes(user.role)) redirect("/dashboard?denied=1");
  const tab = TABS.some(t => t[0] === one(sp.tab)) ? one(sp.tab) : "users";
  const db = getDb();
  const saved = !!one(sp.saved);
  const err = one(sp.error);

  const countries = db.prepare("SELECT * FROM countries ORDER BY name").all() as Record<string, unknown>[];
  const offices = db.prepare("SELECT o.*, c.name AS country FROM offices o LEFT JOIN countries c ON c.id = o.country_id ORDER BY c.name, o.name").all() as Record<string, unknown>[];
  const departments = db.prepare("SELECT id, name FROM departments ORDER BY name").all() as { id: number; name: string }[];
  const buildingsOpt = db.prepare("SELECT id, name FROM buildings ORDER BY name LIMIT 1000").all() as { id: number; name: string }[];
  const countryOpt = countries.map(c => ({ id: Number(c.id), name: String(c.name) }));

  return (
    <div>
      <PageHeader
        title="Super Administration & Security"
        subtitle="Manage users, roles, permissions, countries, offices, audit logs, system settings, backup and data."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Administration" }]}
        actions={<Link href="/profile" className="btn btn-ghost btn-sm"><Icon.shield width={14} height={14} /> My profile & MFA</Link>}
      />
      <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map(([k, l]) => <Link key={k} href={`/admin?tab=${k}`} className={`-mb-px rounded-t-md border-b-2 px-3.5 py-2 text-[13px] font-semibold ${tab === k ? "border-[#d62027] text-[#0b2a5b]" : "border-transparent text-slate-500 hover:text-[#1668b3]"}`}>{l}</Link>)}
      </div>
      <Flash saved={saved} error={err} />

      {tab === "users" && (() => {
        const editId = parseInt(one(sp.edit) || "0", 10);
        const q = one(sp.q);
        const rows = q
          ? db.prepare(`SELECT u.*, c.name AS country, b.name AS building, d.name AS dept FROM users u LEFT JOIN countries c ON c.id = u.country_id LEFT JOIN buildings b ON b.id = u.building_id LEFT JOIN departments d ON d.id = u.department_id WHERE u.name LIKE ? OR u.email LIKE ? ORDER BY u.id DESC LIMIT 200`).all(`%${q}%`, `%${q}%`) as Record<string, unknown>[]
          : db.prepare(`SELECT u.*, c.name AS country, b.name AS building, d.name AS dept FROM users u LEFT JOIN countries c ON c.id = u.country_id LEFT JOIN buildings b ON b.id = u.building_id LEFT JOIN departments d ON d.id = u.department_id ORDER BY u.id DESC LIMIT 200`).all() as Record<string, unknown>[];
        const editUser = editId ? db.prepare("SELECT * FROM users WHERE id = ?").get(editId) as { id: number; name: string; email: string; role: string; country_id: number | null; building_id: number | null; department_id: number | null; phone: string | null } | undefined : undefined;
        const landlords = db.prepare("SELECT id, name FROM landlords ORDER BY name LIMIT 500").all() as { id: number; name: string }[];
        const tenants = db.prepare("SELECT id, (first_name || ' ' || last_name) AS name FROM tenants ORDER BY id DESC LIMIT 300").all() as { id: number; name: string }[];
        return (
          <>
            <section className="panel mb-4">
              <div className="panel-head"><h2 className="panel-title"><Icon.plus width={16} height={16} /> Create user</h2><span className="text-[11.5px] text-slate-400">New users must change their password at first sign-in</span></div>
              <div className="p-5"><CreateUserForm countries={countryOpt} buildings={buildingsOpt} departments={departments} landlords={landlords} tenants={tenants} /></div>
            </section>

            {editUser && (
              <section className="panel mb-4 border-l-4 !border-l-[#1668b3]">
                <div className="panel-head"><h2 className="panel-title"><Icon.edit width={16} height={16} /> Edit user — {editUser.email}</h2><Link href="/admin?tab=users" className="panel-link">Close</Link></div>
                <div className="p-5"><EditUserForm user={editUser} countries={countryOpt} buildings={buildingsOpt} departments={departments} /></div>
              </section>
            )}

            <section className="panel">
              <div className="panel-head">
                <h2 className="panel-title"><Icon.users width={16} height={16} /> Users ({rows.length}{(rows.length === 200) ? "+" : ""})</h2>
                <form method="GET" action="/admin" className="flex items-center gap-2">
                  <input type="hidden" name="tab" value="users" />
                  <input name="q" defaultValue={q} className="input !w-56 !py-1.5 !text-[12.5px]" placeholder="Search name or email…" />
                  <button className="btn btn-primary btn-sm">Search</button>
                </form>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px]">
                  <thead><tr><th className="th">Name</th><th className="th">Email</th><th className="th">Role</th><th className="th">Country</th><th className="th">Building</th><th className="th">Department</th><th className="th">Status</th><th className="th">Last login</th><th className="th text-right">Actions</th></tr></thead>
                  <tbody>
                    {rows.map(u => (
                      <tr key={String(u.id)} className="tr-body">
                        <td className="td font-semibold text-[#0b2a5b]">{String(u.name)}{u.mfa_enabled ? <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">MFA</span> : null}</td>
                        <td className="td">{String(u.email)}</td>
                        <td className="td">{ROLE_LABELS[String(u.role)] || String(u.role)}</td>
                        <td className="td">{String(u.country || "All")}</td>
                        <td className="td">{String(u.building || "—")}</td>
                        <td className="td">{String(u.dept || "—")}</td>
                        <td className="td"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${u.active ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20" : "bg-slate-100 text-slate-500 ring-slate-400/20"}`}>{u.active ? "Active" : "Inactive"}</span></td>
                        <td className="td text-[12px] text-slate-500">{u.last_login ? timeAgo(String(u.last_login)) : "Never"}</td>
                        <td className="td text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            <Link href={`/admin?tab=users&edit=${u.id}`} className="btn btn-sm border border-slate-200 bg-white text-[#1668b3] hover:bg-blue-50">Edit</Link>
                            <form action={updateUserAction} className="inline-flex items-center gap-1">
                              <input type="hidden" name="action" value="toggle" /><input type="hidden" name="id" value={String(u.id)} /><input type="hidden" name="back" value="/admin?tab=users" />
                              <button className="btn btn-sm border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">{u.active ? "Deactivate" : "Activate"}</button>
                            </form>
                            <form action={updateUserAction} className="inline-flex items-center gap-1">
                              <input type="hidden" name="action" value="reset" /><input type="hidden" name="id" value={String(u.id)} /><input type="hidden" name="back" value="/admin?tab=users" />
                              <input name="password" placeholder="Temp password" minLength={10} required className="input !w-32 !py-1 !text-[11.5px]" />
                              <button className="btn btn-sm border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">Reset</button>
                            </form>
                            <form action={updateUserAction} className="inline">
                              <input type="hidden" name="action" value="delete" /><input type="hidden" name="id" value={String(u.id)} /><input type="hidden" name="back" value="/admin?tab=users" />
                              <ConfirmSubmit label="Delete" className="btn btn-sm border border-red-200 bg-white text-[#d62027] hover:bg-red-50" confirmText={`Delete user ${u.email}? This cannot be undone.`} />
                            </form>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        );
      })()}

      {tab === "roles" && (() => {
        const roles = Object.keys(ROLE_LABELS);
        const selRole = roles.includes(one(sp.role)) ? one(sp.role) : "property_manager";
        const perms = db.prepare("SELECT module, perms FROM role_permissions WHERE role = ?").all(selRole) as { module: string; perms: string }[];
        const pmap = Object.fromEntries(perms.map(p => [p.module, p.perms]));
        const locked = selRole === "super_admin";
        const P: [Perm, string][] = [["view", "View"], ["create", "Create"], ["edit", "Edit"], ["delete", "Delete"], ["approve", "Approve"]];
        return (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <aside className="panel h-fit p-2 xl:col-span-3">
              <div className="px-2 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Roles ({roles.length})</div>
              <ul className="space-y-0.5">
                {roles.map(r => (
                  <li key={r}><Link href={`/admin?tab=roles&role=${r}`} className={`block rounded-lg px-3 py-2 text-[13px] font-medium ${selRole === r ? "bg-[#0b2a5b] text-white shadow" : "text-slate-600 hover:bg-slate-50"}`}>{ROLE_LABELS[r]}</Link></li>
                ))}
              </ul>
            </aside>
            <section className="panel xl:col-span-9">
              <div className="panel-head">
                <h2 className="panel-title"><Icon.shield width={16} height={16} /> Permissions — {ROLE_LABELS[selRole]}</h2>
                <span className="text-[11.5px] text-slate-400">{locked ? "Full access (locked)" : "Tick permissions and save"}</span>
              </div>
              <form action={saveRolePermsAction}>
                <input type="hidden" name="role" value={selRole} />
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px]">
                    <thead><tr><th className="th">Module</th>{P.map(([k, l]) => <th key={k} className="th text-center">{l}</th>)}</tr></thead>
                    <tbody>
                      {MODULES.map(m => {
                        const cur = permsFromString(locked ? "VCEDA" : pmap[m.key] || "");
                        return (
                          <tr key={m.key} className="tr-body">
                            <td className="td font-medium text-slate-700">{m.label}</td>
                            {P.map(([pk]) => (
                              <td key={pk} className="td text-center">
                                <input type="checkbox" name={`p_${m.key}`} value={permKey(pk)} defaultChecked={locked ? true : cur.has(pk)} disabled={locked} className="h-4 w-4 accent-[#1668b3]" aria-label={`${ROLE_LABELS[selRole]} ${m.label} ${pk}`} />
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!locked && (
                  <div className="flex items-center gap-3 border-t border-slate-100 px-4 py-3">
                    <button type="submit" className="btn btn-primary">Save Permissions</button>
                    <span className="text-[11.5px] text-slate-500">Changes apply immediately to every user with this role. Data is still restricted by country, building and department scope.</span>
                  </div>
                )}
              </form>
            </section>
          </div>
        );
      })()}

      {tab === "countries" && (
        <div className="space-y-4">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.globe width={16} height={16} /> Countries ({countries.length})</h2></div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px]">
                <thead><tr><th className="th">Name</th><th className="th">Code</th><th className="th">Currency</th><th className="th">Symbol</th><th className="th">Timezone</th><th className="th">Date format</th><th className="th">Tax %</th><th className="th">Tax label</th><th className="th">Phone code</th><th className="th">Status</th><th className="th"></th></tr></thead>
                <tbody>
                  {countries.map(c => (
                    <tr key={String(c.id)} className="tr-body">
                      <td className="td" colSpan={10}>
                        <form action={saveCountryAction} className="grid grid-cols-2 items-end gap-2 md:grid-cols-5 xl:grid-cols-10">
                          <input type="hidden" name="id" value={String(c.id)} />
                          <div className="xl:col-span-2"><label className="label">Name</label><input name="name" defaultValue={String(c.name)} required className="input !py-1.5 !text-[12.5px]" /></div>
                          <div><label className="label">Code</label><input name="code" defaultValue={String(c.code)} required className="input !py-1.5 !text-[12.5px]" /></div>
                          <div><label className="label">Currency</label><input name="currency" defaultValue={String(c.currency)} required className="input !py-1.5 !text-[12.5px]" /></div>
                          <div><label className="label">Symbol</label><input name="currency_symbol" defaultValue={String(c.currency_symbol)} className="input !py-1.5 !text-[12.5px]" /></div>
                          <div><label className="label">Timezone</label><input name="timezone" defaultValue={String(c.timezone)} className="input !py-1.5 !text-[12.5px]" /></div>
                          <div><label className="label">Date format</label><input name="date_format" defaultValue={String(c.date_format)} className="input !py-1.5 !text-[12.5px]" /></div>
                          <div><label className="label">Tax %</label><input name="tax_rate" type="number" step="0.01" defaultValue={String(c.tax_rate)} className="input !py-1.5 !text-[12.5px]" /></div>
                          <div><label className="label">Tax label</label><input name="tax_label" defaultValue={String(c.tax_label || "")} className="input !py-1.5 !text-[12.5px]" /></div>
                          <div><label className="label">Phone code</label><input name="phone_code" defaultValue={String(c.phone_code || "")} className="input !py-1.5 !text-[12.5px]" /></div>
                          <div className="col-span-2 flex items-center gap-2 md:col-span-5 xl:col-span-10"><button className="btn btn-primary btn-sm">Save {String(c.code)}</button></div>
                        </form>
                      </td>
                      <td className="td align-top">
                        <form action={toggleCountryAction}>
                          <input type="hidden" name="id" value={String(c.id)} />
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${c.active ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20" : "bg-slate-100 text-slate-500 ring-slate-400/20"}`}>{c.active ? "Active" : "Inactive"}</span>
                          <button className="btn btn-ghost btn-sm mt-1 block">{c.active ? "Deactivate" : "Activate"}</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.plus width={16} height={16} /> Add a new country</h2></div>
            <form action={saveCountryAction} className="grid grid-cols-2 gap-3 p-5 md:grid-cols-5">
              <div><label className="label">Name *</label><input name="name" required className="input" placeholder="e.g. Botswana" /></div>
              <div><label className="label">Code *</label><input name="code" required className="input" placeholder="BW" /></div>
              <div><label className="label">Currency *</label><input name="currency" required className="input" placeholder="BWP" /></div>
              <div><label className="label">Symbol</label><input name="currency_symbol" className="input" placeholder="P" /></div>
              <div><label className="label">Timezone</label><input name="timezone" className="input" defaultValue="Africa/Gaborone" /></div>
              <div><label className="label">Date format</label><input name="date_format" className="input" defaultValue="DD/MM/YYYY" /></div>
              <div><label className="label">Tax %</label><input name="tax_rate" type="number" step="0.01" className="input" defaultValue={14} /></div>
              <div><label className="label">Tax label</label><input name="tax_label" className="input" defaultValue="VAT" /></div>
              <div><label className="label">Phone code</label><input name="phone_code" className="input" placeholder="+267" /></div>
              <div className="flex items-end"><button className="btn btn-primary">Add Country</button></div>
            </form>
          </section>
        </div>
      )}

      {tab === "offices" && (
        <div className="space-y-4">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.building width={16} height={16} /> Regional offices ({offices.length})</h2></div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px]">
                <thead><tr><th className="th">Office name</th><th className="th">Country</th><th className="th">City</th><th className="th">Address</th><th className="th">Phone</th><th className="th">Email</th><th className="th"></th></tr></thead>
                <tbody>
                  {offices.map(o => (
                    <tr key={String(o.id)} className="tr-body">
                      <td className="td" colSpan={6}>
                        <form action={saveOfficeAction} className="grid grid-cols-2 gap-2 md:grid-cols-6">
                          <input type="hidden" name="id" value={String(o.id)} />
                          <input name="name" defaultValue={String(o.name)} required className="input !py-1.5 !text-[12.5px]" aria-label="Office name" />
                          <select name="country_id" defaultValue={String(o.country_id ?? "")} className="select !py-1.5 !text-[12.5px]" aria-label="Country">{countryOpt.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                          <input name="city" defaultValue={String(o.city || "")} className="input !py-1.5 !text-[12.5px]" placeholder="City" />
                          <input name="address" defaultValue={String(o.address || "")} className="input !py-1.5 !text-[12.5px]" placeholder="Address" />
                          <input name="phone" defaultValue={String(o.phone || "")} className="input !py-1.5 !text-[12.5px]" placeholder="Phone" />
                          <input name="email" defaultValue={String(o.email || "")} className="input !py-1.5 !text-[12.5px]" placeholder="Email" />
                          <div className="col-span-2 md:col-span-6"><button className="btn btn-primary btn-sm">Save office</button></div>
                        </form>
                      </td>
                      <td className="td align-top"><span className="text-[12px] text-slate-500">{String(o.country || "—")}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.plus width={16} height={16} /> Add regional office</h2></div>
            <form action={saveOfficeAction} className="grid grid-cols-2 gap-3 p-5 md:grid-cols-6">
              <div><label className="label">Office name *</label><input name="name" required className="input" placeholder="e.g. Cape Town Regional Office" /></div>
              <div><label className="label">Country *</label><select name="country_id" required className="select">{countryOpt.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div><label className="label">City</label><input name="city" className="input" /></div>
              <div><label className="label">Address</label><input name="address" className="input" /></div>
              <div><label className="label">Phone</label><input name="phone" className="input" /></div>
              <div><label className="label">Email</label><input name="email" type="email" className="input" /></div>
              <div className="col-span-2 md:col-span-6"><button className="btn btn-primary">Add Office</button></div>
            </form>
          </section>
        </div>
      )}

      {tab === "audit" && (() => {
        const q = one(sp.q);
        const mod = one(sp.mod);
        const page = Math.max(1, parseInt(one(sp.page) || "1", 10) || 1);
        const per = 30;
        const where: string[] = ["1=1"];
        const params: unknown[] = [];
        if (q) { where.push("(a.details LIKE ? OR a.user_name LIKE ? OR a.action LIKE ?)"); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
        if (mod) { where.push("a.module = ?"); params.push(mod); }
        const total = (db.prepare(`SELECT COUNT(*) c FROM audit_logs a WHERE ${where.join(" AND ")}`).get(...(params as never[])) as { c: number }).c;
        const rows = db.prepare(`SELECT a.*, u.name AS uname FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id WHERE ${where.join(" AND ")} ORDER BY a.id DESC LIMIT ? OFFSET ?`).all(...(params as never[]), per, (page - 1) * per) as Record<string, unknown>[];
        const pages = Math.max(1, Math.ceil(total / per));
        const mk = (p: number) => `/admin?tab=audit${q ? `&q=${encodeURIComponent(q)}` : ""}${mod ? `&mod=${mod}` : ""}${p > 1 ? `&page=${p}` : ""}`;
        return (
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title"><Icon.shield width={16} height={16} /> Audit logs ({total.toLocaleString()})</h2>
              <form method="GET" action="/admin" className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="tab" value="audit" />
                <input name="q" defaultValue={q} className="input !w-48 !py-1.5 !text-[12.5px]" placeholder="Search details or user…" />
                <select name="mod" defaultValue={mod} className="select !w-auto !py-1.5 !text-[12.5px]">
                  <option value="">All modules</option>
                  {[...MODULES.map(m => m.key), "auth", "export"].map(k => <option key={k} value={k}>{k}</option>)}
                </select>
                <button className="btn btn-primary btn-sm">Filter</button>
              </form>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px]">
                <thead><tr><th className="th">Time</th><th className="th">User</th><th className="th">Action</th><th className="th">Module</th><th className="th">Record</th><th className="th">Details</th><th className="th">IP</th></tr></thead>
                <tbody>
                  {rows.length === 0 && <tr><td className="td text-center text-slate-500" colSpan={7}>No audit entries match.</td></tr>}
                  {rows.map(a => (
                    <tr key={String(a.id)} className="tr-body">
                      <td className="td whitespace-nowrap text-[12px]">{formatDate(String(a.created_at), "datetime")}</td>
                      <td className="td text-[12.5px]">{String(a.uname || a.user_name || "system")}</td>
                      <td className="td"><span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">{String(a.action)}</span></td>
                      <td className="td text-[12.5px]">{String(a.module || "—")}</td>
                      <td className="td text-[12.5px]">{a.entity_id ? `#${a.entity_id}` : "—"}</td>
                      <td className="td text-[12.5px] text-slate-600">{String(a.details || "")}</td>
                      <td className="td text-[12px] text-slate-400">{String(a.ip || "")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-[12.5px] text-slate-500">
                <span>Page {page} of {pages}</span>
                <div className="flex gap-1">
                  {page > 1 && <Link href={mk(page - 1)} className="btn btn-ghost btn-sm">← Prev</Link>}
                  {page < pages && <Link href={mk(page + 1)} className="btn btn-ghost btn-sm">Next →</Link>}
                </div>
              </div>
            )}
          </section>
        );
      })()}

      {tab === "settings" && (
        <section className="panel max-w-4xl">
          <div className="panel-head"><h2 className="panel-title"><Icon.settings width={16} height={16} /> System settings</h2></div>
          <form action={updateSettingsAction} className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <div><label className="label">Company name</label><input name="company_name" defaultValue={getSetting("company_name", "IHS Property Management (IHSPM)")} className="input" /></div>
            <div><label className="label">Tagline</label><input name="tagline" defaultValue={getSetting("tagline", "Integrity | Innovation | Service")} className="input" /></div>
            <div><label className="label">Slogan</label><input name="slogan" defaultValue={getSetting("slogan", "More than a home... a lifestyle")} className="input" /></div>
            <div><label className="label">Automatic session timeout (hours idle)</label><input name="idle_timeout_hours" type="number" step="0.5" min={1} max={72} defaultValue={getSetting("idle_timeout_hours", "8")} className="input" /></div>
            <div className="sm:col-span-2"><label className="label">Group reporting currency rates (JSON)</label><input name="currency_rates" defaultValue={getSetting("currency_rates", '{"ZAR":1,"NAD":1,"BWP":0.74}')} className="input font-mono !text-[12.5px]" /><p className="mt-1 text-[11.5px] text-slate-400">Stored configuration for future multi-currency consolidation. Each country keeps its own local currency for all records.</p></div>
            <div className="sm:col-span-2"><button className="btn btn-primary">Save Settings</button></div>
          </form>
        </section>
      )}

      {tab === "data" && (() => {
        const counts = db.prepare(`SELECT (SELECT COUNT(*) FROM buildings) AS buildings, (SELECT COUNT(*) FROM units) AS units, (SELECT COUNT(*) FROM tenants) AS tenants, (SELECT COUNT(*) FROM leases) AS leases, (SELECT COUNT(*) FROM payments) AS payments, (SELECT COUNT(*) FROM employees) AS employees, (SELECT COUNT(*) FROM users) AS users`).get() as Record<string, number>;
        return (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section className="panel">
              <div className="panel-head"><h2 className="panel-title"><Icon.doc width={16} height={16} /> Database overview</h2></div>
              <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
                {Object.entries(counts).map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                    <div className="text-[19px] font-extrabold text-[#0b2a5b]">{Number(v).toLocaleString()}</div>
                    <div className="text-[11.5px] capitalize text-slate-500">{k}</div>
                  </div>
                ))}
              </div>
              <div className="mx-5 mb-5 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
                <div className="text-[13px]"><b className="text-[#0b2a5b]">Backup:</b> download a consistent copy of the SQLite database file.</div>
                <a href="/api/admin/backup" className="btn btn-primary btn-sm ml-auto"><Icon.download width={14} height={14} /> Download backup</a>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head"><h2 className="panel-title"><Icon.sparkle width={16} height={16} /> Getting started</h2><span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${counts.buildings === 0 ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>{counts.buildings === 0 ? "Empty database" : "Live data"}</span></div>
              <div className="space-y-3 p-5 text-[13px] leading-relaxed text-slate-600">
                <p>The database contains only the records you enter. There is no sample or demonstration data. Countries, offices, departments, roles and permissions are ready as base configuration.</p>
                <p><b className="text-[#0b2a5b]">Recommended order:</b></p>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>Create staff users under <Link href="/admin?tab=users" className="font-semibold text-[#1668b3]">Users</Link> and adjust access under <Link href="/admin?tab=roles" className="font-semibold text-[#1668b3]">Roles &amp; Permissions</Link>.</li>
                  <li>Add landlords under <Link href="/landlords" className="font-semibold text-[#1668b3]">Landlords</Link>.</li>
                  <li>Add properties under <Link href="/buildings" className="font-semibold text-[#1668b3]">Properties</Link>, then their units under <Link href="/units" className="font-semibold text-[#1668b3]">Units</Link>.</li>
                  <li>Register tenants under <Link href="/tenants" className="font-semibold text-[#1668b3]">Tenants</Link>, then capture leases under <Link href="/leases" className="font-semibold text-[#1668b3]">Leases</Link>.</li>
                  <li>Record payments and expenses in <Link href="/finance" className="font-semibold text-[#1668b3]">Finance</Link>.</li>
                </ol>
                <p>Dashboard figures, reports and portals update automatically from these records.</p>
              </div>
            </section>

            <section className="panel xl:col-span-2">
              <div className="panel-head"><h2 className="panel-title"><Icon.shield width={16} height={16} /> Security & compliance notes</h2></div>
              <ul className="grid grid-cols-1 gap-2 p-5 text-[12.5px] text-slate-600 sm:grid-cols-2">
                <li>• Passwords are hashed with scrypt (per-user random salt).</li>
                <li>• Sessions are stored server-side with idle timeout and can be revoked instantly.</li>
                <li>• Accounts lock for 15 minutes after 5 failed sign-in attempts.</li>
                <li>• Optional TOTP multi-factor authentication per user (Profile → Security).</li>
                <li>• Every create, update, delete, export, login and AI query is written to the audit log.</li>
                <li>• Uploaded files are validated by type and size (max 15 MB) and served only to authorised users.</li>
                <li>• Row-level scoping is applied in queries by role, country, building, department, landlord or tenant.</li>
                <li>• POPIA / UAE PDPL: process only authorised personal data and keep access least-privilege.</li>
              </ul>
            </section>
          </div>
        );
      })()}
    </div>
  );
}
