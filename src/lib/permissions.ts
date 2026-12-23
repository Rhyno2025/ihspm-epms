export type Perm = "view" | "create" | "edit" | "delete" | "approve";
const LETTER: Record<Perm, string> = { view: "V", create: "C", edit: "E", delete: "D", approve: "A" };

export const MODULES: { key: string; label: string }[] = [
  { key: "dashboard", label: "Dashboard" },
  { key: "properties", label: "Properties & Buildings" },
  { key: "units", label: "Residential Units" },
  { key: "tenants", label: "Tenants" },
  { key: "applications", label: "Tenant Applications" },
  { key: "landlords", label: "Landlords & Owners" },
  { key: "leases", label: "Leases & Rentals" },
  { key: "finance", label: "Finance & Accounting" },
  { key: "maintenance", label: "Maintenance & Facilities" },
  { key: "complaints", label: "Complaints & Service" },
  { key: "sales", label: "Sales & Marketing" },
  { key: "hr", label: "HR & Employees" },
  { key: "departments", label: "Departments" },
  { key: "procurement", label: "Procurement & Suppliers" },
  { key: "assets", label: "Assets & Equipment" },
  { key: "documents", label: "Documents" },
  { key: "tasks", label: "Tasks & Workflows" },
  { key: "inspections", label: "Inspections" },
  { key: "communications", label: "Communications" },
  { key: "reports", label: "Reports & Analytics" },
  { key: "ai", label: "AI Business Assistant" },
  { key: "admin", label: "Super Administration" },
];

const ALL = "VCEDA";
const v = "V", vc = "VC", ve = "VE", vce = "VCE", vced = "VCED", vceda = "VCEDA", va = "VA", vceA = "VCEA";

export const DEFAULT_ROLE_PERMISSIONS: Record<string, { name: string; perms: Record<string, string> }> = {
  super_admin: { name: "Super Administrator", perms: Object.fromEntries(MODULES.map(m => [m.key, ALL])) },
  group_ceo: { name: "Group CEO", perms: { dashboard: v, properties: vceda, units: vceda, tenants: vceda, applications: vceda, landlords: vceda, leases: vceda, finance: vceda, maintenance: vceda, complaints: vceda, sales: vceda, hr: vceda, departments: vceda, procurement: vceda, assets: vceda, documents: vceda, tasks: vceda, inspections: vceda, communications: vceda, reports: v, ai: v, admin: v } },
  managing_director: { name: "Managing Director", perms: { dashboard: v, properties: vceda, units: vceda, tenants: vceda, applications: vceda, landlords: vceda, leases: vceda, finance: vceda, maintenance: vceda, complaints: vceda, sales: vceda, hr: vceda, departments: vceda, procurement: vceda, assets: vceda, documents: vceda, tasks: vceda, inspections: vceda, communications: vceda, reports: v, ai: v, admin: v } },
  country_director: { name: "Country Director", perms: { dashboard: v, properties: vceda, units: vceda, tenants: vceda, applications: vceda, landlords: vceda, leases: vceda, finance: vceda, maintenance: vceda, complaints: vceda, sales: vceda, hr: vceda, departments: vceda, procurement: vceda, assets: vceda, documents: vceda, tasks: vceda, inspections: vceda, communications: vceda, reports: v, ai: v } },
  operations_director: { name: "Operations Director", perms: { dashboard: v, properties: ALL, units: ALL, tenants: v, applications: v, landlords: v, leases: v, maintenance: ALL, complaints: v, sales: v, hr: v, departments: ve, procurement: ALL, assets: ALL, documents: v, tasks: ALL, inspections: ALL, communications: ALL, reports: v, ai: v, finance: v } },
  finance_director: { name: "Finance Director", perms: { dashboard: v, properties: v, units: v, tenants: v, landlords: v, leases: v, finance: ALL, maintenance: v, complaints: v, procurement: va, assets: v, documents: v, reports: v, ai: v, tasks: v, departments: v, hr: v } },
  hr_manager: { name: "HR Manager", perms: { dashboard: v, hr: ALL, departments: ALL, tasks: vce, communications: vc, documents: vc, reports: v, ai: v, tenants: v } },
  it_admin: { name: "IT Administrator", perms: { dashboard: v, admin: ALL, reports: v, tasks: v, communications: v, documents: v, ai: v, properties: v, units: v, tenants: v, applications: v, landlords: v, leases: v, finance: v, maintenance: v, complaints: v, sales: v, hr: v, departments: v, procurement: v, assets: v, inspections: v } },
  property_manager: { name: "Property Manager", perms: { dashboard: v, properties: ALL, units: ALL, tenants: ALL, applications: ALL, landlords: ve, leases: ALL, maintenance: ALL, complaints: ALL, sales: v, hr: v, departments: v, procurement: vc, assets: ALL, documents: ALL, tasks: ALL, inspections: ALL, communications: ALL, reports: v, ai: v } },
  building_manager: { name: "Building Manager", perms: { dashboard: v, properties: ve, units: ve, tenants: vce, applications: vc, leases: vce, maintenance: vce, complaints: vce, assets: ve, documents: vc, tasks: ve, inspections: vce, communications: vc, reports: v, ai: v } },
  leasing_officer: { name: "Leasing Officer", perms: { dashboard: v, properties: v, units: ve, tenants: ALL, applications: ALL, leases: ALL, landlords: v, maintenance: vc, complaints: vc, sales: ALL, documents: vc, tasks: ve, communications: vc, reports: v, ai: v } },
  sales_agent: { name: "Sales Agent", perms: { dashboard: v, properties: v, units: v, sales: ALL, documents: vc, tasks: ve, communications: vc, reports: v, ai: v } },
  accountant: { name: "Accountant", perms: { dashboard: v, finance: ALL, tenants: v, landlords: v, leases: v, properties: v, procurement: ve, assets: v, reports: v, documents: vc, tasks: ve, ai: v, complaints: v } },
  maintenance_manager: { name: "Maintenance Manager", perms: { dashboard: v, properties: v, units: v, maintenance: ALL, procurement: ALL, assets: ALL, inspections: ALL, documents: vc, tasks: ALL, communications: vc, reports: v, ai: v, complaints: v } },
  maintenance_technician: { name: "Maintenance Technician", perms: { dashboard: v, maintenance: ve, inspections: vce, assets: v, tasks: ve, communications: v, documents: vc } },
  receptionist: { name: "Receptionist", perms: { dashboard: v, complaints: vce, communications: ALL, tenants: v, tasks: vce, documents: vc, reports: v } },
  customer_service_officer: { name: "Customer Service Officer", perms: { dashboard: v, complaints: ALL, communications: ALL, tenants: v, tasks: ve, documents: vc, reports: v, ai: v } },
  landlord: { name: "Landlord", perms: {} },
  tenant: { name: "Tenant", perms: {} },
};

export const ROLE_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(DEFAULT_ROLE_PERMISSIONS).map(([k, val]) => [k, val.name]),
);

/** Roles that see every country. Others are limited to their country / building / department. */
export const GLOBAL_ROLES = new Set(["super_admin", "group_ceo", "managing_director", "operations_director", "finance_director", "hr_manager", "it_admin"]);

export function permKey(p: Perm): string { return LETTER[p]; }

export function permsFromString(s: string | null | undefined): Set<Perm> {
  const set = new Set<Perm>();
  const str = s || "";
  (Object.keys(LETTER) as Perm[]).forEach(p => { if (str.includes(LETTER[p])) set.add(p); });
  return set;
}
