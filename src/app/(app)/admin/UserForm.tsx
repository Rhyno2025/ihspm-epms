"use client";

import { useActionState } from "react";
import { createUserAction, updateUserAction, type AdminState } from "./actions";

type Opt = { id: number; name: string };

const ROLES: [string, string][] = [
  ["super_admin", "Super Administrator"], ["group_ceo", "Group CEO"], ["managing_director", "Managing Director"], ["country_director", "Country Director"],
  ["operations_director", "Operations Director"], ["finance_director", "Finance Director"], ["hr_manager", "HR Manager"], ["it_admin", "IT Administrator"],
  ["property_manager", "Property Manager"], ["building_manager", "Building Manager"], ["leasing_officer", "Leasing Officer"], ["sales_agent", "Sales Agent"],
  ["accountant", "Accountant"], ["maintenance_manager", "Maintenance Manager"], ["maintenance_technician", "Maintenance Technician"], ["receptionist", "Receptionist"],
  ["customer_service_officer", "Customer Service Officer"], ["landlord", "Landlord (portal)"], ["tenant", "Tenant (portal)"],
];

export function CreateUserForm({ countries, buildings, departments, landlords, tenants }: { countries: Opt[]; buildings: Opt[]; departments: Opt[]; landlords: Opt[]; tenants: Opt[] }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(createUserAction, undefined);
  return (
    <form action={action} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {state?.error && <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-700">{state.error}</div>}
      {state?.success && <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-800">{state.success}</div>}
      <div><label className="label">Full name *</label><input name="name" required className="input" placeholder="e.g. Naledi Dlamini" /></div>
      <div><label className="label">Email (login) *</label><input name="email" type="email" required className="input" placeholder="name@ihspm.com" /></div>
      <div><label className="label">Phone</label><input name="phone" className="input" placeholder="+27 …" /></div>
      <div>
        <label className="label">Role *</label>
        <select name="role" required className="select" defaultValue="property_manager">{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <div><label className="label">Temporary password *</label><input name="password" type="text" required minLength={10} className="input" placeholder="Min 10 chars, letters & numbers" /></div>
      <div><label className="label">Country scope</label><select name="country_id" className="select" defaultValue=""><option value="">All countries / not set</option>{countries.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <div><label className="label">Building scope</label><select name="building_id" className="select" defaultValue=""><option value="">Not restricted to one building</option>{buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
      <div><label className="label">Department</label><select name="department_id" className="select" defaultValue=""><option value="">Not set</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
      <div><label className="label">Landlord record (landlord role)</label><select name="landlord_id" className="select" defaultValue=""><option value="">Not linked</option>{landlords.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
      <div><label className="label">Tenant record (tenant role)</label><select name="tenant_id" className="select" defaultValue=""><option value="">Not linked</option>{tenants.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <div className="flex items-end sm:col-span-2 lg:col-span-3">
        <button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Creating…" : "Create User"}</button>
      </div>
    </form>
  );
}

export function EditUserForm({ user, countries, buildings, departments }: { user: { id: number; name: string; email: string; role: string; country_id: number | null; building_id: number | null; department_id: number | null; phone: string | null }; countries: Opt[]; buildings: Opt[]; departments: Opt[] }) {
  return (
    <form action={updateUserAction} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <input type="hidden" name="action" value="update" />
      <input type="hidden" name="id" value={user.id} />
      <input type="hidden" name="back" value="/admin?tab=users" />
      <div><label className="label">Full name *</label><input name="name" required defaultValue={user.name} className="input" /></div>
      <div><label className="label">Email (read-only)</label><input value={user.email} readOnly className="input bg-slate-50 text-slate-500" /></div>
      <div><label className="label">Phone</label><input name="phone" defaultValue={user.phone || ""} className="input" /></div>
      <div><label className="label">Role *</label><select name="role" required className="select" defaultValue={user.role}>{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div><label className="label">Country scope</label><select name="country_id" className="select" defaultValue={user.country_id ?? ""}><option value="">All countries / not set</option>{countries.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <div><label className="label">Building scope</label><select name="building_id" className="select" defaultValue={user.building_id ?? ""}><option value="">Not restricted to one building</option>{buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
      <div><label className="label">Department</label><select name="department_id" className="select" defaultValue={user.department_id ?? ""}><option value="">Not set</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
      <div className="flex items-end sm:col-span-2 lg:col-span-3"><button type="submit" className="btn btn-primary">Save User Changes</button></div>
    </form>
  );
}
