export type FieldType = "text" | "textarea" | "number" | "money" | "date" | "datetime" | "select" | "ref" | "email" | "tel" | "file" | "checks";

export type Field = {
  name: string;
  label: string;
  type: FieldType;
  options?: string[];
  ref?: string;
  required?: boolean;
  list?: boolean;
  filter?: boolean;
  full?: boolean;
  placeholder?: string;
  help?: string;
  default?: string | number;
  step?: string;
  readOnly?: boolean;
  min?: number;
  max?: number;
};

export type Computed = { name: string; label: string; sql: string; list?: boolean; filter?: boolean; kind?: "money" | "number" | "percent" | "text" };

export type ModuleConfig = {
  key: string;
  table: string;
  title: string;
  singular: string;
  description?: string;
  perm: string;
  fields: Field[];
  search: string[];
  computed?: Computed[];
  refPrefix?: { column: string; prefix: string };
  orderBy?: string;
  filterTypes?: string[];
  tabs?: { label: string; href: string }[];
  allowedRoles?: string[];
  dateField?: string;
  hint?: string;
  noEdit?: boolean;
};

export const REFS: Record<string, { table: string; label: string }> = {
  countries: { table: "countries", label: "name" },
  offices: { table: "offices", label: "(name || ' (' || COALESCE(city,'') || ')')" },
  departments: { table: "departments", label: "name" },
  users: { table: "users", label: "(name || ' (' || email || ')')" },
  landlords: { table: "landlords", label: "name" },
  buildings: { table: "buildings", label: "(name || ' (' || COALESCE(code,'') || ')')" },
  units: { table: "units", label: "(unit_number || ' · ' || COALESCE((SELECT name FROM buildings WHERE buildings.id = units.building_id),''))" },
  tenants: { table: "tenants", label: "(first_name || ' ' || last_name)" },
  employees: { table: "employees", label: "(first_name || ' ' || last_name || ' (' || employee_no || ')')" },
  suppliers: { table: "suppliers", label: "name" },
  leases: { table: "leases", label: "lease_number" },
  leads: { table: "leads", label: "name" },
  listings: { table: "listings", label: "title" },
  campaigns: { table: "campaigns", label: "name" },
};

const f = {
  text: (name: string, label: string, x: Partial<Field> = {}): Field => ({ name, label, type: "text", ...x }),
  area: (name: string, label: string, x: Partial<Field> = {}): Field => ({ name, label, type: "textarea", full: true, ...x }),
  num: (name: string, label: string, x: Partial<Field> = {}): Field => ({ name, label, type: "number", ...x }),
  money: (name: string, label: string, x: Partial<Field> = {}): Field => ({ name, label, type: "money", ...x }),
  date: (name: string, label: string, x: Partial<Field> = {}): Field => ({ name, label, type: "date", ...x }),
  dt: (name: string, label: string, x: Partial<Field> = {}): Field => ({ name, label, type: "datetime", ...x }),
  sel: (name: string, label: string, options: string[], x: Partial<Field> = {}): Field => ({ name, label, type: "select", options, ...x }),
  ref: (name: string, label: string, ref: string, x: Partial<Field> = {}): Field => ({ name, label, type: "ref", ref, ...x }),
  file: (name: string, label: string, x: Partial<Field> = {}): Field => ({ name, label, type: "file", ...x }),
  checks: (name: string, label: string, options: string[], x: Partial<Field> = {}): Field => ({ name, label, type: "checks", options, full: true, ...x }),
};

const OPT = {
  unitStatus: ["Available", "Occupied", "Reserved", "Under Maintenance", "Unavailable"],
  unitType: ["Single Room", "Double Sharing Room", "Studio", "1-Bedroom Apartment", "2-Bedroom Apartment", "3-Bedroom Apartment", "Multiple-Bedroom Apartment", "Penthouse", "Townhouse", "Other"],
  priority: ["Low", "Medium", "High", "Urgent"],
  condition: ["Excellent", "Good", "Fair", "Poor"],
  maintStatus: ["Submitted", "Pending Approval", "Assigned", "In Progress", "Awaiting Parts", "Completed", "Rejected", "Closed"],
  maintCat: ["Plumbing", "Electrical", "Structural", "Painting", "Cleaning", "Security", "Appliances", "Water Supply", "Electricity", "General Maintenance", "Other"],
  complaintStatus: ["New", "Under Review", "Assigned", "In Progress", "Escalated", "Resolved", "Closed"],
  complaintCat: ["Maintenance", "Billing", "Noise", "Security", "Staff Conduct", "Cleaning", "Neighbour Dispute", "Lease", "Other"],
  payMethod: ["Bank Transfer", "Cash", "Card", "Mobile Money", "Cheque", "Online"],
};

const T = {
  leasing: [
    { label: "Leases", href: "/leases" }, { label: "Applications", href: "/applications" }, { label: "Listings", href: "/listings" },
    { label: "Leads", href: "/leads" }, { label: "Viewings", href: "/viewings" }, { label: "Campaigns", href: "/campaigns" },
  ],
  finance: [{ label: "Overview", href: "/finance" }, { label: "Payments", href: "/payments" }, { label: "Expenses", href: "/expenses" }],
  property: [{ label: "Buildings", href: "/properties" }, { label: "Units", href: "/units" }],
  tenants: [{ label: "Tenants", href: "/tenants" }, { label: "Applications", href: "/applications" }, { label: "Leases", href: "/leases" }, { label: "Payments", href: "/payments" }],
  hr: [
    { label: "Employees", href: "/employees" }, { label: "Leave", href: "/leave" }, { label: "Attendance", href: "/attendance" },
    { label: "Performance", href: "/reviews" }, { label: "Training", href: "/trainings" }, { label: "Disciplinary", href: "/disciplinary" },
  ],
  procurement: [{ label: "Suppliers", href: "/suppliers" }, { label: "Purchase Orders", href: "/purchase-orders" }],
  comms: [{ label: "Communication Centre", href: "/communications" }, { label: "Announcements", href: "/announcements" }],
  sales: [{ label: "Listings", href: "/listings" }, { label: "Leads", href: "/leads" }, { label: "Viewings", href: "/viewings" }, { label: "Campaigns", href: "/campaigns" }],
  maintenance: [{ label: "Maintenance Requests", href: "/maintenance" }, { label: "Inspections", href: "/inspections" }],
};

const HR_RESTRICTED = ["super_admin", "hr_manager", "group_ceo", "managing_director", "it_admin"];

const list: ModuleConfig[] = [
  /* ------------------------------ PROPERTIES ------------------------------ */
  {
    key: "properties", table: "buildings", title: "Properties & Buildings", singular: "Building", perm: "properties", tabs: T.property,
    description: "Register and manage every building in the IHSPM portfolio.",
    search: ["name", "code", "city", "address"],
    refPrefix: { column: "code", prefix: "BD" },
    orderBy: "t.name ASC",
    fields: [
      f.text("name", "Building name", { required: true, list: true, filter: false }),
      f.text("code", "Building code", { list: true, placeholder: "Auto-generated if empty", help: "Unique building reference. Leave empty to generate automatically." }),
      f.ref("country_id", "Country", "countries", { required: true, list: true, filter: true }),
      f.ref("office_id", "Regional office", "offices"),
      f.text("city", "City", { list: true }),
      f.text("address", "Street address", { full: true }),
      f.num("gps_lat", "GPS latitude", { step: "0.000001" }),
      f.num("gps_lng", "GPS longitude", { step: "0.000001" }),
      f.num("floors_count", "Number of floors", { list: true, min: 0 }),
      f.ref("landlord_id", "Property owner / landlord", "landlords"),
      f.ref("manager_id", "Building manager (user)", "users"),
      f.text("caretaker_name", "Caretaker name"),
      f.sel("status", "Status", ["Active", "Under Development", "Inactive"], { list: true, filter: true, default: "Active" }),
      f.sel("condition", "Property condition", OPT.condition, { list: true, filter: true, default: "Good" }),
      f.text("amenities", "Amenities", { placeholder: "Parking, gym, borehole, security...", full: true }),
      f.text("insurance_provider", "Insurance provider"),
      f.text("insurance_policy", "Insurance policy number"),
      f.date("insurance_expiry", "Insurance expiry"),
      f.file("photo", "Building photograph"),
      f.area("description", "Description"),
      f.area("compliance_notes", "Insurance & compliance notes"),
    ],
    computed: [
      { name: "units_count", label: "Units", sql: "(SELECT COUNT(*) FROM units u WHERE u.building_id = t.id)", list: true, kind: "number" },
      { name: "occupied_count", label: "Occupied", sql: "(SELECT COUNT(*) FROM units u WHERE u.building_id = t.id AND u.status = 'Occupied')", list: true, kind: "number" },
      { name: "occupancy", label: "Occupancy %", sql: "CASE WHEN (SELECT COUNT(*) FROM units u WHERE u.building_id = t.id) > 0 THEN ROUND(100.0 * (SELECT COUNT(*) FROM units u WHERE u.building_id = t.id AND u.status = 'Occupied') / (SELECT COUNT(*) FROM units u WHERE u.building_id = t.id)) ELSE 0 END", list: true, kind: "percent" },
      { name: "open_maintenance", label: "Open maintenance", sql: "(SELECT COUNT(*) FROM maintenance_requests m WHERE m.building_id = t.id AND m.status NOT IN ('Completed','Closed','Rejected'))", kind: "number" },
    ],
  },
  /* ------------------------------- UNITS --------------------------------- */
  {
    key: "units", table: "units", title: "Residential Units", singular: "Unit", perm: "units", tabs: T.property,
    description: "Every residential unit, room and bed across the portfolio.",
    search: ["unit_number", "unit_type"],
    orderBy: "t.id DESC",
    fields: [
      f.ref("building_id", "Building", "buildings", { required: true, list: true, filter: true }),
      f.text("unit_number", "Unit number", { required: true, list: true }),
      f.num("floor_no", "Floor number", { min: 0, list: true }),
      f.sel("unit_type", "Unit type", OPT.unitType, { required: true, list: true, filter: true, default: "2-Bedroom Apartment" }),
      f.num("bedrooms", "Bedrooms", { min: 0, default: 0 }),
      f.num("bathrooms", "Bathrooms", { min: 0, default: 0 }),
      f.num("rooms", "Number of rooms", { min: 0, default: 0 }),
      f.num("beds", "Number of beds", { min: 0, default: 0 }),
      f.money("rent", "Monthly rental price", { required: true, list: true }),
      f.sel("status", "Occupancy status", OPT.unitStatus, { required: true, list: true, filter: true, default: "Available" }),
      f.sel("condition", "Condition", OPT.condition, { filter: true, default: "Good" }),
      f.area("notes", "Notes"),
    ],
    computed: [
      { name: "occupied_by", label: "Current tenant", sql: "(SELECT (tn.first_name || ' ' || tn.last_name) FROM leases l JOIN tenants tn ON tn.id = l.tenant_id WHERE l.unit_id = t.id AND l.status = 'Active' LIMIT 1)", list: true, kind: "text" },
      { name: "lease_end", label: "Lease expiry", sql: "(SELECT l.end_date FROM leases l WHERE l.unit_id = t.id AND l.status = 'Active' LIMIT 1)", kind: "text" },
    ],
  },
  /* ------------------------------ TENANTS -------------------------------- */
  {
    key: "tenants", table: "tenants", title: "Tenants", singular: "Tenant", perm: "tenants", tabs: T.tenants,
    description: "Tenant records across the full lifecycle: application, tenancy and move-out.",
    search: ["first_name", "last_name", "email", "phone", "id_number"],
    orderBy: "t.id DESC",
    fields: [
      f.text("first_name", "First name", { required: true, list: true }),
      f.text("last_name", "Last name", { required: true, list: true }),
      f.text("phone", "Phone", { list: true, type: "tel" }),
      f.text("email", "Email", { type: "email" }),
      f.text("id_number", "Identity / passport number"),
      f.date("dob", "Date of birth"),
      f.sel("gender", "Gender", ["Male", "Female", "Other", "Prefer not to say"]),
      f.text("nationality", "Nationality"),
      f.ref("country_id", "Country", "countries", { filter: true }),
      f.text("employer", "Employer"),
      f.text("job_title", "Job title"),
      f.money("monthly_income", "Monthly income"),
      f.text("emergency_name", "Emergency contact name"),
      f.text("emergency_phone", "Emergency contact phone"),
      f.sel("status", "Status", ["Active", "Former", "Blacklisted"], { list: true, filter: true, default: "Active" }),
      f.area("notes", "Notes"),
    ],
    computed: [
      { name: "current_unit", label: "Current unit", sql: "(SELECT (u.unit_number || ' · ' || b.name) FROM leases l JOIN units u ON u.id = l.unit_id JOIN buildings b ON b.id = u.building_id WHERE l.tenant_id = t.id AND l.status = 'Active' LIMIT 1)", list: true, kind: "text" },
      { name: "total_paid", label: "Total paid", sql: "(SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.tenant_id = t.id AND p.status IN ('Recorded','Verified'))" },
    ],
  },
  /* ---------------------------- APPLICATIONS ----------------------------- */
  {
    key: "applications", table: "applications", title: "Tenant Applications", singular: "Application", perm: "applications", tabs: T.tenants,
    description: "Review, screen and approve tenant applications.",
    search: ["status", "notes"],
    orderBy: "t.id DESC",
    fields: [
      f.ref("tenant_id", "Applicant", "tenants", { required: true, list: true }),
      f.ref("building_id", "Preferred building", "buildings", { list: true, filter: true }),
      f.ref("unit_id", "Preferred unit", "units", { list: true }),
      f.sel("status", "Status", ["Pending", "Screening", "Approved", "Declined", "Withdrawn"], { list: true, filter: true, default: "Pending" }),
      f.date("desired_move_in", "Desired move-in date", { list: true }),
      f.ref("assigned_to", "Assigned officer", "users"),
      f.area("notes", "Notes"),
    ],
    computed: [{ name: "applicant", label: "Applicant", sql: "(SELECT first_name || ' ' || last_name FROM tenants WHERE id = t.tenant_id)", kind: "text" }],
  },
  /* ------------------------------ LANDLORDS ------------------------------ */
  {
    key: "landlords", table: "landlords", title: "Landlords & Property Owners", singular: "Landlord", perm: "landlords",
    description: "Owners of the buildings managed by IHSPM.",
    search: ["name", "email", "phone", "id_number"],
    orderBy: "t.name ASC",
    fields: [
      f.text("name", "Full name / company name", { required: true, list: true }),
      f.sel("type", "Owner type", ["Individual", "Company", "Trust"], { list: true, filter: true, default: "Individual" }),
      f.text("id_number", "ID / registration number"),
      f.text("email", "Email", { type: "email", list: true }),
      f.text("phone", "Phone", { type: "tel", list: true }),
      f.ref("country_id", "Country", "countries", { filter: true }),
      f.text("bank_name", "Bank name"),
      f.text("bank_account", "Bank account"),
      f.area("address", "Address"),
      f.area("notes", "Notes"),
    ],
    computed: [
      { name: "buildings_count", label: "Buildings", sql: "(SELECT COUNT(*) FROM buildings b WHERE b.landlord_id = t.id)", list: true, kind: "number" },
      { name: "units_count", label: "Units", sql: "(SELECT COUNT(*) FROM units u JOIN buildings b ON b.id = u.building_id WHERE b.landlord_id = t.id)", kind: "number" },
    ],
  },
  /* -------------------------------- LEASES ------------------------------- */
  {
    key: "leases", table: "leases", title: "Lease Agreements", singular: "Lease", perm: "leases", tabs: T.leasing,
    description: "Generate, renew, terminate and track rental agreements.",
    search: ["lease_number", "notes"],
    refPrefix: { column: "lease_number", prefix: "LN" },
    orderBy: "t.id DESC",
    dateField: "end_date",
    fields: [
      f.text("lease_number", "Lease number", { list: true, placeholder: "Auto-generated" }),
      f.ref("tenant_id", "Tenant", "tenants", { required: true, list: true, filter: true }),
      f.ref("unit_id", "Unit", "units", { required: true, list: true }),
      f.date("start_date", "Commencement date", { required: true, list: true }),
      f.date("end_date", "Expiry date", { required: true, list: true }),
      f.money("rent", "Monthly rent", { required: true, list: true }),
      f.money("deposit", "Deposit"),
      f.num("escalation_pct", "Annual escalation %", { step: "0.1", default: 0 }),
      f.sel("status", "Status", ["Pending", "Active", "Expired", "Terminated"], { list: true, filter: true, default: "Pending" }),
      f.date("signed_at", "Date signed"),
      f.area("notes", "Notes / special conditions"),
    ],
    computed: [
      { name: "days_left", label: "Days to expiry", sql: "(CAST(julianday(t.end_date) - julianday('now') AS INTEGER))", kind: "number" },
    ],
  },
  /* ------------------------------- PAYMENTS ------------------------------ */
  {
    key: "payments", table: "payments", title: "Tenant Payments", singular: "Payment", perm: "finance", tabs: T.finance,
    description: "Record rent, deposit and other tenant payments. Recorded payments are not bank-verified unless verified by finance.",
    search: ["reference", "period", "notes"],
    refPrefix: { column: "reference", prefix: "PAY" },
    orderBy: "t.paid_at DESC, t.id DESC",
    dateField: "paid_at",
    fields: [
      f.text("reference", "Reference", { list: true, placeholder: "Auto-generated" }),
      f.ref("tenant_id", "Tenant", "tenants", { required: true, list: true, filter: true }),
      f.ref("lease_id", "Lease", "leases"),
      f.ref("unit_id", "Unit", "units"),
      f.sel("type", "Payment type", ["Rent", "Deposit", "Utilities", "Late Fee", "Other"], { list: true, filter: true, default: "Rent" }),
      f.money("amount", "Amount", { required: true, list: true }),
      f.sel("method", "Payment method", OPT.payMethod, { list: true, filter: true, default: "Bank Transfer" }),
      f.sel("status", "Status", ["Recorded", "Verified", "Pending", "Reversed"], { list: true, filter: true, default: "Recorded" }),
      f.date("paid_at", "Payment date", { required: true, list: true, default: "today" }),
      f.text("period", "Rental period", { placeholder: "e.g. 2026-12 or Dec 2026" }),
      f.area("notes", "Notes / supporting reference"),
    ],
  },
  /* ------------------------------- EXPENSES ------------------------------ */
  {
    key: "expenses", table: "expenses", title: "Expenses & Disbursements", singular: "Expense", perm: "finance", tabs: T.finance,
    description: "Property operating expenses, maintenance spend, supplier and landlord payments.",
    search: ["reference", "description", "category"],
    refPrefix: { column: "reference", prefix: "EXP" },
    orderBy: "t.expense_date DESC, t.id DESC",
    dateField: "expense_date",
    fields: [
      f.text("reference", "Reference", { list: true, placeholder: "Auto-generated" }),
      f.ref("building_id", "Building", "buildings", { list: true, filter: true }),
      f.sel("category", "Category", ["Maintenance", "Utilities", "Cleaning", "Security", "Repairs", "Staff", "Landlord Payment", "Management Fee", "Insurance", "Rates & Taxes", "Marketing", "General", "Other"], { list: true, filter: true, required: true, default: "General" }),
      f.text("description", "Description", { list: true, required: true }),
      f.money("amount", "Amount", { required: true, list: true }),
      f.ref("supplier_id", "Supplier / contractor", "suppliers"),
      f.ref("landlord_id", "Landlord (for payouts)", "landlords"),
      f.date("expense_date", "Expense date", { required: true, list: true, default: "today" }),
      f.sel("status", "Status", ["Recorded", "Approved", "Paid", "Reversed"], { list: true, filter: true, default: "Recorded" }),
      f.area("notes", "Notes"),
    ],
  },
  /* ------------------------------ MAINTENANCE ---------------------------- */
  {
    key: "maintenance", table: "maintenance_requests", title: "Maintenance & Facilities", singular: "Maintenance Request", perm: "maintenance", tabs: T.maintenance,
    description: "Log, approve, assign and track maintenance work against SLA.",
    search: ["reference", "title", "description", "technician"],
    refPrefix: { column: "reference", prefix: "MR" },
    orderBy: "t.id DESC",
    dateField: "submitted_at",
    fields: [
      f.text("reference", "Reference", { list: true, placeholder: "Auto-generated" }),
      f.text("title", "Title", { required: true, list: true }),
      f.sel("category", "Category", OPT.maintCat, { list: true, filter: true, required: true, default: "General Maintenance" }),
      f.ref("building_id", "Building", "buildings", { required: true, list: true, filter: true }),
      f.ref("unit_id", "Unit", "units"),
      f.ref("tenant_id", "Reported by tenant", "tenants"),
      f.sel("priority", "Priority", OPT.priority, { list: true, filter: true, default: "Medium" }),
      f.sel("status", "Status", OPT.maintStatus, { list: true, filter: true, required: true, default: "Submitted" }),
      f.ref("assigned_to", "Assigned contractor / supplier", "suppliers", { list: true }),
      f.text("technician", "Technician (internal)"),
      f.date("due_date", "Due date", { list: true }),
      f.money("estimated_cost", "Estimated cost"),
      f.money("actual_cost", "Actual cost"),
      f.area("description", "Description of the problem", { required: true }),
      f.area("completion_notes", "Completion notes"),
      f.file("photos", "Photograph"),
    ],
    computed: [{ name: "sla_overdue", label: "SLA", sql: "CASE WHEN t.due_date IS NOT NULL AND t.due_date < date('now') AND t.status NOT IN ('Completed','Closed','Rejected') THEN 'Overdue' ELSE 'On track' END", list: true, kind: "text" }],
  },
  /* ------------------------------- COMPLAINTS ---------------------------- */
  {
    key: "complaints", table: "complaints", title: "Complaints & Customer Service", singular: "Complaint", perm: "complaints",
    description: "Capture complaints from tenants, landlords and employees and track resolution and satisfaction.",
    search: ["reference", "description", "submitted_by"],
    refPrefix: { column: "reference", prefix: "CP" },
    orderBy: "t.id DESC",
    fields: [
      f.text("reference", "Reference", { list: true, placeholder: "Auto-generated" }),
      f.text("description", "Complaint description", { required: true, full: true }),
      f.sel("submitted_by_type", "Submitted by", ["Tenant", "Landlord", "Employee"], { list: true, filter: true, default: "Tenant" }),
      f.text("submitted_by", "Submitter name", { list: true }),
      f.ref("building_id", "Building", "buildings", { list: true, filter: true }),
      f.ref("unit_id", "Unit", "units"),
      f.sel("category", "Category", OPT.complaintCat, { list: true, filter: true, default: "General" }),
      f.ref("department_id", "Responsible department", "departments", { list: true, filter: true }),
      f.ref("assigned_to", "Assigned employee", "users"),
      f.sel("priority", "Priority", OPT.priority, { list: true, filter: true, default: "Medium" }),
      f.num("escalation_level", "Escalation level", { min: 0, max: 5, default: 0, list: true }),
      f.sel("status", "Status", OPT.complaintStatus, { list: true, filter: true, required: true, default: "New" }),
      f.num("satisfaction_rating", "Satisfaction rating (1-5)", { min: 1, max: 5 }),
      f.area("resolution_notes", "Resolution notes"),
    ],
    computed: [{ name: "age_days", label: "Age (days)", sql: "CAST(julianday('now') - julianday(t.created_at) AS INTEGER)", list: true, kind: "number" }],
  },
  /* ------------------------------- SALES --------------------------------- */
  {
    key: "listings", table: "listings", title: "Property Listings", singular: "Listing", perm: "sales", tabs: T.sales,
    description: "Rental and sale listings published by the sales and marketing team.",
    search: ["title", "description"],
    orderBy: "t.id DESC",
    fields: [
      f.text("title", "Listing title", { required: true, list: true }),
      f.sel("listing_type", "Listing type", ["Rental", "Sale"], { list: true, filter: true, required: true, default: "Rental" }),
      f.ref("building_id", "Building", "buildings", { list: true, filter: true }),
      f.ref("unit_id", "Unit", "units"),
      f.money("price", "Price", { required: true, list: true }),
      f.sel("status", "Status", ["Active", "Under Offer", "Sold", "Rented", "Withdrawn"], { list: true, filter: true, default: "Active" }),
      f.ref("agent_id", "Assigned agent", "users", { list: true }),
      f.area("description", "Description"),
      f.file("photos", "Photograph"),
    ],
  },
  {
    key: "leads", table: "leads", title: "Leads & Prospects", singular: "Lead", perm: "sales", tabs: T.sales,
    description: "Prospective tenants and buyers, with pipeline status and follow-up dates.",
    search: ["name", "email", "phone"],
    orderBy: "t.id DESC",
    fields: [
      f.text("name", "Full name", { required: true, list: true }),
      f.sel("type", "Lead type", ["Prospective Tenant", "Prospective Buyer"], { list: true, filter: true, default: "Prospective Tenant" }),
      f.text("email", "Email", { type: "email" }),
      f.text("phone", "Phone", { type: "tel", list: true }),
      f.ref("country_id", "Country", "countries", { filter: true }),
      f.ref("building_id", "Building of interest", "buildings"),
      f.ref("unit_id", "Unit of interest", "units"),
      f.sel("interest", "Interest", ["Rental", "Purchase"], { list: true, filter: true, default: "Rental" }),
      f.sel("source", "Source", ["Website", "Referral", "Walk-in", "Social Media", "Campaign", "Portal", "Other"], { filter: true }),
      f.sel("status", "Pipeline status", ["New", "Contacted", "Viewing", "Offer", "Negotiating", "Won", "Lost"], { list: true, filter: true, default: "New" }),
      f.ref("assigned_to", "Assigned agent", "users", { list: true }),
      f.date("next_follow_up", "Next follow-up", { list: true }),
      f.area("notes", "Notes"),
    ],
  },
  {
    key: "viewings", table: "viewings", title: "Viewing Appointments", singular: "Viewing", perm: "sales", tabs: T.sales,
    description: "Schedule and track property viewings for leads.",
    search: ["notes", "status"],
    orderBy: "t.scheduled_at DESC",
    dateField: "scheduled_at",
    fields: [
      f.ref("lead_id", "Lead", "leads", { required: true, list: true }),
      f.ref("listing_id", "Listing", "listings", { list: true }),
      f.dt("scheduled_at", "Scheduled date & time", { required: true, list: true }),
      f.ref("agent_id", "Agent", "users", { list: true }),
      f.sel("status", "Status", ["Scheduled", "Completed", "No Show", "Cancelled", "Rescheduled"], { list: true, filter: true, default: "Scheduled" }),
      f.area("notes", "Notes"),
    ],
  },
  {
    key: "campaigns", table: "campaigns", title: "Marketing Campaigns", singular: "Campaign", perm: "sales", tabs: T.sales,
    description: "Plan and measure marketing campaigns and the leads they generate.",
    search: ["name", "channel", "notes"],
    orderBy: "t.id DESC",
    fields: [
      f.text("name", "Campaign name", { required: true, list: true }),
      f.sel("channel", "Channel", ["Digital", "Social Media", "Email", "Print", "Outdoor", "Radio", "Event"], { list: true, filter: true, default: "Digital" }),
      f.money("budget", "Budget"),
      f.money("spent", "Spent"),
      f.date("start_date", "Start date", { list: true }),
      f.date("end_date", "End date", { list: true }),
      f.sel("status", "Status", ["Planned", "Active", "Paused", "Completed"], { list: true, filter: true, default: "Planned" }),
      f.num("leads_generated", "Leads generated", { list: true, default: 0 }),
      f.area("notes", "Notes"),
    ],
  },
  /* --------------------------------- HR ---------------------------------- */
  {
    key: "employees", table: "employees", title: "Employees", singular: "Employee", perm: "hr", tabs: T.hr,
    description: "Staff records, contracts, reporting lines and emergency contacts.",
    search: ["employee_no", "first_name", "last_name", "email", "job_title"],
    refPrefix: { column: "employee_no", prefix: "EMP" },
    orderBy: "t.first_name ASC",
    fields: [
      f.text("employee_no", "Employee number", { list: true, placeholder: "Auto-generated" }),
      f.text("first_name", "First name", { required: true, list: true }),
      f.text("last_name", "Last name", { required: true, list: true }),
      f.text("job_title", "Job title", { list: true }),
      f.ref("department_id", "Department", "departments", { list: true, filter: true }),
      f.ref("country_id", "Country", "countries", { list: true, filter: true }),
      f.text("email", "Email", { type: "email" }),
      f.text("phone", "Phone", { type: "tel" }),
      f.ref("manager_id", "Reports to", "employees"),
      f.date("hire_date", "Hire date", { list: true }),
      f.sel("contract_type", "Contract type", ["Permanent", "Fixed Term", "Part Time", "Intern", "Contractor"], { filter: true, default: "Permanent" }),
      f.money("salary", "Salary"),
      f.text("currency", "Currency", { placeholder: "e.g. ZAR" }),
      f.sel("status", "Employment status", ["Active", "On Leave", "Suspended", "Resigned", "Terminated"], { list: true, filter: true, default: "Active" }),
      f.text("emergency_name", "Emergency contact name"),
      f.text("emergency_phone", "Emergency contact phone"),
      f.area("address", "Home address"),
      f.area("notes", "Notes"),
    ],
    computed: [{ name: "department", label: "Department", sql: "(SELECT name FROM departments WHERE id = t.department_id)", kind: "text" }],
  },
  {
    key: "leave", table: "leave_requests", title: "Leave Applications", singular: "Leave Application", perm: "hr", tabs: T.hr,
    description: "Employee leave requests and approvals.",
    search: ["type", "reason", "status"],
    orderBy: "t.id DESC",
    fields: [
      f.ref("employee_id", "Employee", "employees", { required: true, list: true }),
      f.sel("type", "Leave type", ["Annual", "Sick", "Maternity", "Paternity", "Unpaid", "Study", "Compassionate"], { list: true, filter: true, required: true, default: "Annual" }),
      f.date("start_date", "From", { required: true, list: true }),
      f.date("end_date", "To", { required: true, list: true }),
      f.sel("status", "Status", ["Pending", "Approved", "Rejected", "Cancelled"], { list: true, filter: true, default: "Pending" }),
      f.area("reason", "Reason"),
    ],
  },
  {
    key: "attendance", table: "attendance", title: "Attendance Register", singular: "Attendance Record", perm: "hr", tabs: T.hr,
    description: "Daily attendance for employees.",
    search: ["status", "notes", "date"],
    orderBy: "t.date DESC, t.id DESC",
    dateField: "date",
    fields: [
      f.ref("employee_id", "Employee", "employees", { required: true, list: true }),
      f.date("date", "Date", { required: true, list: true, default: "today" }),
      f.text("check_in", "Check-in time", { placeholder: "08:00" }),
      f.text("check_out", "Check-out time", { placeholder: "17:00" }),
      f.sel("status", "Status", ["Present", "Late", "Absent", "On Leave", "Remote"], { list: true, filter: true, required: true, default: "Present" }),
      f.area("notes", "Notes"),
    ],
  },
  {
    key: "reviews", table: "performance_reviews", title: "Performance Reviews", singular: "Performance Review", perm: "hr", tabs: T.hr,
    description: "Periodic employee performance reviews.",
    search: ["period", "strengths", "improvements"],
    orderBy: "t.id DESC",
    fields: [
      f.ref("employee_id", "Employee", "employees", { required: true, list: true }),
      f.text("period", "Review period", { required: true, list: true, placeholder: "e.g. H2 2026" }),
      f.num("rating", "Rating (1-5)", { min: 1, max: 5, step: "0.1", list: true }),
      f.ref("reviewer_id", "Reviewer", "users"),
      f.area("strengths", "Strengths"),
      f.area("improvements", "Areas for improvement"),
    ],
  },
  {
    key: "disciplinary", table: "disciplinary", title: "Disciplinary Records", singular: "Disciplinary Record", perm: "hr", tabs: T.hr, allowedRoles: HR_RESTRICTED,
    description: "Confidential disciplinary records. Access is limited to HR, executive management and system administrators.",
    search: ["category", "description", "status"],
    orderBy: "t.id DESC",
    fields: [
      f.ref("employee_id", "Employee", "employees", { required: true, list: true }),
      f.date("incident_date", "Incident date", { required: true, list: true }),
      f.sel("category", "Category", ["Misconduct", "Absenteeism", "Policy Breach", "Performance", "Safety", "Other"], { list: true, filter: true }),
      f.area("description", "Description", { required: true }),
      f.sel("action_taken", "Action taken", ["None", "Verbal Warning", "Written Warning", "Final Warning", "Suspension", "Dismissal"], { list: true }),
      f.sel("status", "Status", ["Open", "Under Review", "Closed"], { list: true, filter: true, default: "Open" }),
    ],
  },
  {
    key: "trainings", table: "trainings", title: "Training Records", singular: "Training Record", perm: "hr", tabs: T.hr,
    description: "Courses and training completed by employees.",
    search: ["course", "provider", "status"],
    orderBy: "t.id DESC",
    fields: [
      f.ref("employee_id", "Employee", "employees", { required: true, list: true }),
      f.text("course", "Course / training", { required: true, list: true }),
      f.text("provider", "Provider"),
      f.date("completion_date", "Completion date", { list: true }),
      f.sel("status", "Status", ["Enrolled", "In Progress", "Completed", "Cancelled"], { list: true, filter: true, default: "Enrolled" }),
      f.area("notes", "Notes"),
    ],
  },
  /* ----------------------------- DEPARTMENTS ----------------------------- */
  {
    key: "departments", table: "departments", title: "Departments", singular: "Department", perm: "departments",
    description: "Operational departments and their workspaces.",
    search: ["name", "description"],
    orderBy: "t.name ASC",
    fields: [
      f.text("name", "Department name", { required: true, list: true }),
      f.area("description", "Description"),
    ],
    computed: [
      { name: "employees_count", label: "Employees", sql: "(SELECT COUNT(*) FROM employees e WHERE e.department_id = t.id)", list: true, kind: "number" },
      { name: "open_tasks", label: "Open tasks", sql: "(SELECT COUNT(*) FROM tasks k WHERE k.department_id = t.id AND k.status NOT IN ('Done','Cancelled'))", list: true, kind: "number" },
    ],
  },
  /* ----------------------------- PROCUREMENT ----------------------------- */
  {
    key: "suppliers", table: "suppliers", title: "Suppliers & Contractors", singular: "Supplier", perm: "procurement", tabs: T.procurement,
    description: "Registered suppliers, contractors and their contracts.",
    search: ["name", "category", "contact_person", "email"],
    orderBy: "t.name ASC",
    fields: [
      f.text("name", "Supplier / contractor name", { required: true, list: true }),
      f.sel("category", "Category", ["Contractor", "Maintenance", "Cleaning", "Security", "Utilities", "Professional Services", "IT", "Supplies", "Other"], { list: true, filter: true }),
      f.text("contact_person", "Contact person", { list: true }),
      f.text("email", "Email", { type: "email" }),
      f.text("phone", "Phone", { type: "tel", list: true }),
      f.ref("country_id", "Country", "countries", { filter: true }),
      f.date("contract_start", "Contract start"),
      f.date("contract_end", "Contract end", { list: true }),
      f.money("contract_value", "Contract value"),
      f.num("rating", "Performance rating (1-5)", { min: 1, max: 5, list: true }),
      f.sel("status", "Status", ["Active", "Suspended", "Inactive"], { list: true, filter: true, default: "Active" }),
      f.area("address", "Address"),
      f.area("notes", "Notes"),
    ],
  },
  {
    key: "purchase-orders", table: "purchase_orders", title: "Purchase Orders", singular: "Purchase Order", perm: "procurement", tabs: T.procurement,
    description: "Purchase requests, approvals, goods received and supplier invoices.",
    search: ["po_number", "description", "invoice_ref"],
    refPrefix: { column: "po_number", prefix: "PO" },
    orderBy: "t.id DESC",
    dateField: "requested_at",
    fields: [
      f.text("po_number", "PO number", { list: true, placeholder: "Auto-generated" }),
      f.ref("supplier_id", "Supplier", "suppliers", { required: true, list: true, filter: true }),
      f.ref("building_id", "Building", "buildings", { list: true, filter: true }),
      f.text("description", "Description", { required: true, list: true }),
      f.money("amount", "Amount", { required: true, list: true }),
      f.sel("status", "Status", ["Pending Approval", "Approved", "Ordered", "Partially Received", "Received", "Cancelled", "Rejected"], { list: true, filter: true, required: true, default: "Pending Approval" }),
      f.date("requested_at", "Request date", { default: "today", list: true }),
      f.date("approved_at", "Approval date"),
      f.date("received_at", "Goods received date"),
      f.text("invoice_ref", "Supplier invoice reference"),
      f.sel("payment_status", "Payment status", ["Unpaid", "Partially Paid", "Paid"], { list: true, filter: true, default: "Unpaid" }),
      f.area("notes", "Notes"),
    ],
  },
  /* -------------------------------- ASSETS ------------------------------- */
  {
    key: "assets", table: "assets", title: "Assets & Equipment", singular: "Asset", perm: "assets",
    description: "Furniture, appliances, IT equipment, vehicles and building infrastructure.",
    search: ["asset_ref", "name", "location", "assigned_to"],
    refPrefix: { column: "asset_ref", prefix: "AST" },
    orderBy: "t.id DESC",
    fields: [
      f.text("asset_ref", "Asset reference", { list: true, placeholder: "Auto-generated" }),
      f.text("name", "Asset name", { required: true, list: true }),
      f.sel("category", "Category", ["Furniture", "Appliances", "Computers", "Office Equipment", "Maintenance Equipment", "Security Equipment", "Vehicles", "Building Infrastructure", "Other"], { list: true, filter: true, required: true, default: "Furniture" }),
      f.ref("building_id", "Building", "buildings", { list: true, filter: true }),
      f.text("location", "Location", { list: true }),
      f.text("assigned_to", "Assigned to", { list: true }),
      f.date("purchase_date", "Purchase date"),
      f.money("purchase_cost", "Purchase cost"),
      f.date("warranty_expiry", "Warranty expiry", { list: true }),
      f.sel("condition", "Condition", ["Excellent", "Good", "Fair", "Poor", "Damaged"], { list: true, filter: true, default: "Good" }),
      f.sel("status", "Status", ["In Use", "In Store", "Under Repair", "Disposed", "Lost"], { list: true, filter: true, default: "In Use" }),
      f.area("notes", "Notes / maintenance history"),
    ],
  },
  /* ------------------------------ DOCUMENTS ------------------------------ */
  {
    key: "documents", table: "documents", title: "Document Management", singular: "Document", perm: "documents",
    description: "Central digital repository with folders, categories, versions and expiry reminders.",
    search: ["title", "category", "folder", "file_name"],
    orderBy: "t.id DESC",
    fields: [
      f.text("title", "Document title", { required: true, list: true }),
      f.sel("category", "Category", ["Tenant Agreement", "Landlord Contract", "Building Document", "Property Certificate", "Employee Contract", "Financial Document", "Invoice", "Receipt", "Maintenance Report", "Inspection Report", "Company Policy", "Compliance Document", "Lease Agreement", "Other"], { list: true, filter: true, required: true, default: "General" }),
      f.sel("folder", "Folder", ["Root", "Tenants", "Landlords", "Buildings", "Finance", "HR", "Maintenance", "Compliance", "Legal", "Policies"], { list: true, filter: true, default: "Root" }),
      f.ref("building_id", "Building", "buildings", { filter: true }),
      f.ref("tenant_id", "Tenant", "tenants"),
      f.ref("landlord_id", "Landlord", "landlords"),
      f.ref("employee_id", "Employee", "employees"),
      f.date("expiry_date", "Expiry / renewal date", { list: true }),
      f.file("file", "File", { full: true, help: "Maximum 15 MB. PDF, images, Office documents and text files." }),
    ],
    computed: [{ name: "size_kb", label: "Size (KB)", sql: "COALESCE(CAST(t.size / 1024 AS INTEGER), 0)", kind: "number" }],
  },
  /* --------------------------------- TASKS ------------------------------- */
  {
    key: "tasks", table: "tasks", title: "Tasks & Workflows", singular: "Task", perm: "tasks",
    description: "Company-wide tasks with priorities, deadlines, department assignment and comments.",
    search: ["title", "description", "status"],
    orderBy: "CASE WHEN t.status IN ('Done','Cancelled') THEN 1 ELSE 0 END, COALESCE(t.due_date, '9999-12-31') ASC, t.id DESC",
    dateField: "due_date",
    fields: [
      f.text("title", "Task title", { required: true, list: true }),
      f.ref("department_id", "Department", "departments", { list: true, filter: true }),
      f.ref("assigned_to", "Assigned to", "users", { list: true }),
      f.ref("building_id", "Related building", "buildings", { filter: true }),
      f.sel("priority", "Priority", OPT.priority, { list: true, filter: true, default: "Medium" }),
      f.sel("status", "Status", ["To Do", "In Progress", "Blocked", "On Hold", "Done", "Cancelled"], { list: true, filter: true, required: true, default: "To Do" }),
      f.date("due_date", "Deadline", { list: true }),
      f.area("description", "Description"),
    ],
    computed: [{ name: "overdue", label: "Overdue", sql: "CASE WHEN t.due_date IS NOT NULL AND t.due_date < date('now') AND t.status NOT IN ('Done','Cancelled') THEN 'Overdue' ELSE '' END", list: true, kind: "text" }],
  },
  /* ------------------------------ INSPECTIONS ---------------------------- */
  {
    key: "inspections", table: "inspections", title: "Inspections & Quality Control", singular: "Inspection", perm: "inspections", tabs: T.maintenance,
    description: "Building, unit, move-in, move-out, safety, cleaning and maintenance inspections with digital checklists.",
    search: ["reference", "type", "findings", "defects"],
    refPrefix: { column: "reference", prefix: "INS" },
    orderBy: "t.id DESC",
    dateField: "inspection_date",
    fields: [
      f.text("reference", "Reference", { list: true, placeholder: "Auto-generated" }),
      f.sel("type", "Inspection type", ["Building Inspection", "Unit Inspection", "Move-in Inspection", "Move-out Inspection", "Safety Inspection", "Cleaning Inspection", "Maintenance Inspection"], { list: true, filter: true, required: true, default: "Unit Inspection" }),
      f.ref("building_id", "Building", "buildings", { required: true, list: true, filter: true }),
      f.ref("unit_id", "Unit", "units"),
      f.date("inspection_date", "Inspection date", { required: true, list: true, default: "today" }),
      f.checks("checklist", "Digital checklist — tick every area that passed", ["Structure & Walls", "Roof & Ceiling", "Plumbing", "Electrical", "Doors & Windows", "Flooring & Tiling", "Cleanliness", "Safety & Fire Equipment", "Appliances", "Furniture"]),
      f.area("findings", "Findings / notes"),
      f.area("defects", "Defects reported"),
      f.text("signature_name", "Digital signature (inspector full name)", { required: true }),
      f.sel("status", "Status", ["Completed", "Follow-up Required"], { list: true, filter: true, default: "Completed" }),
      f.area("follow_up", "Follow-up actions"),
    ],
  },
  /* ------------------------------ ANNOUNCEMENTS -------------------------- */
  {
    key: "announcements", table: "announcements", title: "Announcements", singular: "Announcement", perm: "communications", tabs: T.comms,
    description: "Management and department announcements to staff.",
    search: ["title", "body"],
    orderBy: "t.id DESC",
    fields: [
      f.text("title", "Title", { required: true, list: true }),
      f.ref("department_id", "Department (empty = all staff)", "departments", { list: true, filter: true }),
      f.ref("country_id", "Country (empty = all countries)", "countries", { filter: true }),
      f.area("body", "Message", { required: true }),
    ],
  },
];

export const MODULE_LIST = list;
export const MODULES: Record<string, ModuleConfig> = Object.fromEntries(list.map(m => [m.key, m]));

export function getModule(key: string): ModuleConfig | undefined {
  return MODULES[key];
}

/** All select/ref fields are filterable unless explicitly disabled. */
export function filterableFields(mod: ModuleConfig): Field[] {
  return mod.fields.filter(fl => fl.filter && (fl.type === "select" || fl.type === "ref"));
}

export function todayDefault(v: string | number | undefined): string | number | undefined {
  if (v === "today") return new Date().toISOString().slice(0, 10);
  return v;
}
