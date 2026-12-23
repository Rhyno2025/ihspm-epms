import fs from "node:fs";
import path from "node:path";
import { getDb, UPLOAD_DIR, audit, nextRef, notify, nowIso, randomId } from "./db";
import { hashPassword } from "./crypto";
import { can, canAccessRow, tableScope, type SessionUser } from "./auth";
import { MODULES, REFS, type Computed, type Field, type ModuleConfig, todayDefault } from "./modules";
import { queueLeaseWelcome, queuePaymentConfirmation, publishAnnouncement } from "./comm-engine";

export type Row = Record<string, unknown>;

const EXTRA_INSERT_COLS = new Set([
  "building_id", "country_id", "currency", "created_by", "resolved_at", "approved_by", "approved_at", "requested_by",
  "inspector_id", "uploaded_by", "version", "stored_name", "file_name", "mime", "size", "updated_at",
]);

const ALLOWED_EXT = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".txt", ".ppt", ".pptx"];

export function refLabelSql(refKey: string, name: string): string {
  const ref = REFS[refKey];
  return `(SELECT ${ref.label} FROM ${ref.table} WHERE id = t.${name}) AS ${name}__label`;
}

function extrasFor(mod: ModuleConfig): string[] {
  const out: string[] = [];
  for (const c of mod.computed || []) out.push(`${c.sql} AS ${c.name}`);
  for (const fl of mod.fields) if (fl.type === "ref" && fl.ref) out.push(refLabelSql(fl.ref, fl.name));
  return out;
}

/** Escape LIKE wildcards in user input. */
function likeParam(q: string): string {
  return `%${q.replace(/[\\%_]/g, m => "\\" + m)}%`;
}

export type ListParams = { q?: string; sort?: string; dir?: string; page?: number; per?: number; filters?: Record<string, string>; from?: string; to?: string; all?: boolean };

export function listRecords(user: SessionUser, mod: ModuleConfig, p: ListParams) {
  const db = getDb();
  const scope = tableScope(user, mod.table, "t");
  const where: string[] = [scope.sql];
  const params: unknown[] = [...scope.params];

  if (p.q && p.q.trim()) {
    const q = likeParam(p.q.trim());
    where.push("(" + mod.search.map(c => `t.${c} LIKE ? ESCAPE '\\'`).join(" OR ") + ")");
    mod.search.forEach(() => params.push(q));
  }
  const filterable = new Set(mod.fields.filter(fl => fl.filter && (fl.type === "select" || fl.type === "ref")).map(fl => fl.name));
  for (const [k, v] of Object.entries(p.filters || {})) {
    if (!v || !filterable.has(k)) continue;
    where.push(`t.${k} = ?`);
    params.push(v);
  }
  if (mod.dateField) {
    if (p.from) { where.push(`date(t.${mod.dateField}) >= ?`); params.push(p.from); }
    if (p.to) { where.push(`date(t.${mod.dateField}) <= ?`); params.push(p.to); }
  }

  const sortable = new Set<string>(["id", ...(mod.computed || []).map(c => c.name), ...mod.fields.map(fl => fl.name)]);
  let order = mod.orderBy || "t.id DESC";
  if (p.sort && sortable.has(p.sort)) order = `t.${p.sort} ${p.dir === "asc" ? "ASC" : "DESC"}`;

  const total = (db.prepare(`SELECT COUNT(*) AS c FROM ${mod.table} t WHERE ${where.join(" AND ")}`).get(...(params as never[])) as { c: number }).c;
  const per = p.all ? Math.max(1, total) : Math.min(Math.max(p.per || 10, 5), 100);
  const pages = Math.max(1, Math.ceil(total / per));
  const page = Math.min(Math.max(p.page || 1, 1), pages);
  const cols = ["t.*", ...extrasFor(mod)].join(", ");
  const rows = db.prepare(`SELECT ${cols} FROM ${mod.table} t WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...(params as never[]), per, (page - 1) * per) as Row[];
  return { rows, total, page, pages, per };
}

export function getRecord(user: SessionUser, mod: ModuleConfig, id: number): Row | null {
  const scope = tableScope(user, mod.table, "t");
  const cols = ["t.*", ...extrasFor(mod)].join(", ");
  const row = getDb().prepare(`SELECT ${cols} FROM ${mod.table} t WHERE t.id = ? AND (${scope.sql})`).get(id, ...(scope.params as never[])) as Row | undefined;
  return row ?? null;
}

export type RefOption = { value: number; label: string };

export function refOptions(user: SessionUser, refKey: string, where?: string): RefOption[] {
  const ref = REFS[refKey];
  if (!ref) return [];
  const db = getDb();
  if (refKey === "countries") {
    const global = ["super_admin", "group_ceo", "managing_director", "operations_director", "finance_director", "hr_manager", "it_admin"].includes(user.role);
    const rows = global || !user.country_id
      ? db.prepare(`SELECT id AS value, ${ref.label} AS label FROM ${ref.table} WHERE active = 1 ORDER BY name`).all()
      : db.prepare(`SELECT id AS value, ${ref.label} AS label FROM ${ref.table} WHERE active = 1 AND id = ? ORDER BY name`).all(user.country_id);
    return rows as RefOption[];
  }
  if (refKey === "users") {
    return db.prepare(`SELECT id AS value, ${ref.label} AS label FROM users WHERE active = 1 ORDER BY name`).all() as RefOption[];
  }
  if (refKey === "employees" || refKey === "departments" || refKey === "offices") {
    return db.prepare(`SELECT id AS value, ${ref.label} AS label FROM ${ref.table} ORDER BY label`).all() as RefOption[];
  }
  const alias = ref.table;
  const scope = tableScope(user, alias, alias);
  const extra = where ? ` AND (${where})` : "";
  return db.prepare(`SELECT ${alias}.id AS value, ${ref.label} AS label FROM ${ref.table} ${alias} WHERE (${scope.sql})${extra} ORDER BY label LIMIT 2000`)
    .all(...(scope.params as never[])) as RefOption[];
}

export function refExists(refKey: string, id: number): boolean {
  const ref = REFS[refKey];
  if (!ref) return false;
  return !!getDb().prepare(`SELECT 1 FROM ${ref.table} WHERE id = ?`).get(id);
}

/* ----------------------------- file handling ----------------------------- */

export async function saveUpload(file: File): Promise<{ error?: string; stored?: string; name?: string; mime?: string; size?: number }> {
  const name = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 160);
  const ext = path.extname(name).toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) return { error: `File type ${ext || "(none)"} is not allowed.` };
  if (file.size > 15 * 1024 * 1024) return { error: "File is larger than 15 MB." };
  const stored = `${randomId(12)}${ext}`;
  const buf = Buffer.from(await file.arrayBuffer());
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_DIR, stored), buf);
  return { stored, name, mime: file.type || "application/octet-stream", size: buf.length };
}

export function uploadPath(stored: string): string {
  return path.join(UPLOAD_DIR, path.basename(stored));
}

/* ------------------------------ save / delete ---------------------------- */

export type SaveResult = { ok: boolean; id?: number; error?: string };

function getCountryCurrency(countryId: unknown): string | null {
  const row = getDb().prepare("SELECT currency FROM countries WHERE id = ?").get(countryId) as { currency: string } | undefined;
  return row?.currency ?? null;
}

export async function saveRecord(user: SessionUser, mod: ModuleConfig, id: number | null, form: FormData, ip = ""): Promise<SaveResult> {
  const db = getDb();
  const table = mod.table;
  const existing = id ? db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Row | undefined : undefined;
  if (!can(user, mod.perm, id ? "edit" : "create")) return { ok: false, error: "You do not have permission to perform this action." };
  if (id && !existing) return { ok: false, error: "Record not found." };
  if (id && !canAccessRow(user, table, id)) return { ok: false, error: "You do not have access to this record." };

  const data: Record<string, unknown> = {};
  const filesToAttach: { field: Field; stored: string; name: string; mime: string; size: number }[] = [];

  for (const fl of mod.fields) {
    if (fl.type === "file") {
      const file = form.get(fl.name);
      if (file && typeof file === "object" && "size" in file && (file as File).size > 0) {
        const up = await saveUpload(file as File);
        if (up.error) return { ok: false, error: `${fl.label}: ${up.error}` };
        filesToAttach.push({ field: fl, stored: up.stored!, name: up.name!, mime: up.mime!, size: up.size! });
        if (table !== "documents") data[fl.name] = up.stored;
      }
      continue;
    }
    if (fl.type === "checks") {
      const vals = form.getAll(fl.name).map(String).filter(Boolean);
      data[fl.name] = JSON.stringify(vals);
      continue;
    }
    if (!form.has(fl.name)) {
      if (!id) data[fl.name] = null;
      continue;
    }
    const raw = String(form.get(fl.name) ?? "").trim();
    if (raw === "") {
      if (fl.required) return { ok: false, error: `${fl.label} is required.` };
      data[fl.name] = fl.type === "number" || fl.type === "money" ? null : null;
      continue;
    }
    if (fl.type === "number" || fl.type === "money") {
      const n = Number(raw.replace(/,/g, ""));
      if (isNaN(n)) return { ok: false, error: `${fl.label} must be a number.` };
      if (fl.min != null && n < fl.min) return { ok: false, error: `${fl.label} must be at least ${fl.min}.` };
      if (fl.max != null && n > fl.max) return { ok: false, error: `${fl.label} must not be more than ${fl.max}.` };
      data[fl.name] = n;
      continue;
    }
    if (fl.type === "select" && fl.options && !fl.options.includes(raw)) return { ok: false, error: `${fl.label}: invalid option.` };
    if (fl.type === "ref" && fl.ref) {
      const refId = parseInt(raw, 10);
      if (isNaN(refId) || !refExists(fl.ref, refId)) return { ok: false, error: `${fl.label}: selected record does not exist.` };
      data[fl.name] = refId;
      continue;
    }
    if (fl.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return { ok: false, error: `${fl.label} is not a valid email address.` };
    if (fl.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { ok: false, error: `${fl.label} must be a valid date.` };
    if (fl.type === "datetime") {
      data[fl.name] = raw.replace("T", " ").slice(0, 19);
      continue;
    }
    if ((fl.name === "start_date" || fl.name === "end_date" || fl.name === "due_date" || fl.name === "inspection_date") && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      return { ok: false, error: `${fl.label} must be a valid date.` };
    }
    data[fl.name] = raw.slice(0, 5000);
  }

  try {
    /* ---- per-module business rules ---- */
    if (mod.refPrefix && !data[mod.refPrefix.column]) {
      data[mod.refPrefix.column] = existing?.[mod.refPrefix.column] ?? nextRef(table, mod.refPrefix.column, mod.refPrefix.prefix);
    }
    const userCountry = user.country_id;

    const checkBuilding = (bid: unknown): string | null => {
      if (bid == null) return null;
      if (!canAccessRow(user, "buildings", Number(bid))) return "Selected building is outside your access scope.";
      return null;
    };
    const checkUnit = (uid: unknown, buildingId: unknown): { error?: string; building_id?: number | null; country_id?: number | null } => {
      if (uid == null) return { building_id: buildingId as number | null };
      const u = db.prepare("SELECT id, building_id, (SELECT country_id FROM buildings WHERE id = units.building_id) AS country_id FROM units WHERE id = ?").get(Number(uid)) as { id: number; building_id: number; country_id: number } | undefined;
      if (!u) return { error: "Selected unit does not exist." };
      const err = checkBuilding(u.building_id);
      if (err) return { error: err };
      if (buildingId != null && Number(buildingId) !== u.building_id) return { error: "The selected unit does not belong to the selected building." };
      return { building_id: u.building_id, country_id: u.country_id };
    };

    switch (mod.key) {
      case "units": {
        const b = db.prepare("SELECT country_id, (SELECT currency FROM countries WHERE id = buildings.country_id) AS currency FROM buildings WHERE id = ?").get(Number(data.building_id)) as { country_id: number; currency: string } | undefined;
        if (!b) return { ok: false, error: "Selected building does not exist." };
        data.country_id = b.country_id;
        data.currency = b.currency;
        // A unit under an active lease cannot be removed from Occupied status manually
        const active = db.prepare("SELECT lease_number FROM leases WHERE unit_id = ? AND status = 'Active'").get(id ?? 0) as { lease_number: string } | undefined;
        if (active && data.status !== "Occupied" && data.status !== "Under Maintenance") return { ok: false, error: `Unit has active lease ${active.lease_number}. Terminate the lease before changing its status.` };
        break;
      }
      case "properties": {
        if (data.country_id == null) return { ok: false, error: "Country is required." };
        data.updated_at = nowIso();
        break;
      }
      case "applications": {
        const cu = checkUnit(data.unit_id, data.building_id);
        if (cu.error) return { ok: false, error: cu.error };
        data.building_id = cu.building_id ?? null;
        if (cu.country_id) data.country_id = cu.country_id;
        break;
      }
      case "landlords":
      case "tenants":
        if (data.country_id == null && userCountry) data.country_id = userCountry;
        break;
      case "leases": {
        const cu = checkUnit(data.unit_id, null);
        if (cu.error) return { ok: false, error: cu.error };
        data.building_id = cu.building_id;
        data.country_id = cu.country_id;
        if (String(data.end_date) <= String(data.start_date)) return { ok: false, error: "Expiry date must be after the commencement date." };
        const clash = db.prepare("SELECT lease_number, status FROM leases WHERE unit_id = ? AND status IN ('Active','Pending') AND id != ?").get(Number(data.unit_id), id ?? 0) as { lease_number: string; status: string } | undefined;
        if (clash && ["Active", "Pending"].includes(String(data.status))) {
          return { ok: false, error: `Unit already has a ${clash.status.toLowerCase()} lease (${clash.lease_number}). Prevent duplicate allocation.` };
        }
        const unit = db.prepare("SELECT status, unit_number FROM units WHERE id = ?").get(Number(data.unit_id)) as { status: string; unit_number: string };
        if (!id || data.status === "Active") {
          if (["Under Maintenance", "Unavailable"].includes(unit.status) && data.status === "Active") {
            return { ok: false, error: `Unit ${unit.unit_number} is ${unit.status} and cannot be allocated.` };
          }
          if (data.status === "Active" && !["Occupied", "Reserved", "Available"].includes(unit.status)) {
            return { ok: false, error: `Unit ${unit.unit_number} is not available for allocation (status: ${unit.status}).` };
          }
        }
        if (data.status === "Active") db.prepare("UPDATE units SET status = 'Occupied' WHERE id = ?").run(Number(data.unit_id));
        if (existing && existing.status === "Active" && data.status !== "Active") {
          const other = db.prepare("SELECT COUNT(*) c FROM leases WHERE unit_id = ? AND status = 'Active' AND id != ?").get(Number(data.unit_id), id!) as { c: number };
          if (other.c === 0) db.prepare("UPDATE units SET status = 'Available' WHERE id = ?").run(Number(data.unit_id));
        }
        if (data.status === "Terminated" && existing?.status !== "Terminated") data.terminated_at = nowIso();
        break;
      }
      case "payments": {
        if (data.lease_id != null) {
          const l = db.prepare("SELECT building_id, country_id, unit_id FROM leases WHERE id = ?").get(Number(data.lease_id)) as { building_id: number; country_id: number; unit_id: number } | undefined;
          if (!l) return { ok: false, error: "Selected lease does not exist." };
          data.building_id = l.building_id;
          data.country_id = l.country_id;
          if (data.unit_id == null) data.unit_id = l.unit_id;
        } else if (data.unit_id != null) {
          const cu = checkUnit(data.unit_id, null);
          if (cu.error) return { ok: false, error: cu.error };
          data.building_id = cu.building_id;
          data.country_id = cu.country_id;
        }
        if (data.status === "Verified" && !can(user, "finance", "approve")) return { ok: false, error: "Only finance approvers can verify payments against bank records." };
        data.currency = getCountryCurrency(data.country_id) || "ZAR";
        if (!id) data.recorded_by = user.id;
        break;
      }
      case "expenses": {
        if (data.building_id != null) {
          const err = checkBuilding(data.building_id);
          if (err) return { ok: false, error: err };
          const b = db.prepare("SELECT country_id, (SELECT currency FROM countries WHERE id = buildings.country_id) AS currency FROM buildings WHERE id = ?").get(Number(data.building_id)) as { country_id: number; currency: string };
          data.country_id = b.country_id;
          data.currency = b.currency;
        } else {
          data.country_id = userCountry;
          data.currency = getCountryCurrency(userCountry) || "ZAR";
        }
        if (["Approved", "Paid", "Reversed"].includes(String(data.status)) && !can(user, "finance", "approve")) {
          return { ok: false, error: "You do not have permission to approve or reverse expenses." };
        }
        if (!id) data.recorded_by = user.id;
        break;
      }
      case "maintenance": {
        const cu = checkUnit(data.unit_id, data.building_id);
        if (cu.error) return { ok: false, error: cu.error };
        data.building_id = cu.building_id;
        const mErr = checkBuilding(data.building_id);
        if (mErr) return { ok: false, error: mErr };
        data.country_id = cu.country_id ?? (db.prepare("SELECT country_id FROM buildings WHERE id = ?").get(Number(data.building_id)) as { country_id: number } | undefined)?.country_id ?? userCountry;
        if (!id) { data.created_by = user.id; data.submitted_at = nowIso(); }
        if (data.status === "Pending Approval" && !can(user, "maintenance", "approve") && ["Submitted"].includes(String(existing?.status || "Submitted"))) {
          // submitting user may request approval
        }
        if (["In Progress", "Awaiting Parts", "Completed", "Closed"].includes(String(data.status)) && ["Submitted", "Pending Approval"].includes(String(existing?.status || "")) && !can(user, "maintenance", "approve") && user.role !== "maintenance_technician") {
          return { ok: false, error: "The request must be approved by a maintenance manager before work is assigned." };
        }
        if (data.status === "Completed" && existing?.status !== "Completed") data.completion_notes = data.completion_notes || null;
        break;
      }
      case "complaints": {
        data.country_id = data.building_id != null ? (db.prepare("SELECT country_id FROM buildings WHERE id = ?").get(Number(data.building_id)) as { country_id: number } | undefined)?.country_id ?? userCountry : userCountry;
        if (["Resolved", "Closed"].includes(String(data.status)) && !data.resolved_at) data.resolved_at = nowIso();
        break;
      }
      case "listings": {
        data.country_id = data.building_id != null ? (db.prepare("SELECT country_id FROM buildings WHERE id = ?").get(Number(data.building_id)) as { country_id: number } | undefined)?.country_id : userCountry;
        data.currency = getCountryCurrency(data.country_id) || "ZAR";
        break;
      }
      case "leads":
        if (!data.country_id && userCountry) data.country_id = userCountry;
        break;
      case "employees": {
        if (!data.currency) data.currency = getCountryCurrency(data.country_id ?? userCountry) || "ZAR";
        break;
      }
      case "purchase-orders": {
        data.country_id = data.building_id != null ? (db.prepare("SELECT country_id FROM buildings WHERE id = ?").get(Number(data.building_id)) as { country_id: number } | undefined)?.country_id : userCountry;
        data.currency = getCountryCurrency(data.country_id) || "ZAR";
        if (!id) { data.requested_by = user.id; data.requested_at = String(data.requested_at || nowIso().slice(0, 10)); }
        const prevStatus = String(existing?.status || "");
        if (!id && data.status !== "Pending Approval" && !can(user, "procurement", "approve") && !can(user, "procurement", "create")) {
          return { ok: false, error: "Not permitted." };
        }
        if (data.status !== "Pending Approval" && data.status !== prevStatus) {
          if (!can(user, "procurement", "approve") && !["Cancelled"].includes(String(data.status))) return { ok: false, error: "You do not have approval permission for purchase orders." };
          if (data.status === "Approved") { data.approved_by = user.id; data.approved_at = nowIso().slice(0, 10); }
          if (data.status === "Rejected") { data.approved_by = user.id; data.approved_at = nowIso().slice(0, 10); }
          if (data.status === "Received" && !data.received_at) data.received_at = nowIso().slice(0, 10);
        }
        break;
      }
      case "assets": {
        data.country_id = data.building_id != null ? (db.prepare("SELECT country_id FROM buildings WHERE id = ?").get(Number(data.building_id)) as { country_id: number } | undefined)?.country_id : userCountry;
        break;
      }
      case "tasks": {
        if (!id) data.created_by = user.id;
        if (data.building_id != null) {
          const err = checkBuilding(data.building_id);
          if (err) return { ok: false, error: err };
          data.country_id = (db.prepare("SELECT country_id FROM buildings WHERE id = ?").get(Number(data.building_id)) as { country_id: number } | undefined)?.country_id;
        } else if (!id) data.country_id = userCountry;
        if (data.status === "Done" && existing?.status !== "Done") data.completed_at = nowIso();
        if (data.status && data.status !== "Done") data.completed_at = null;
        break;
      }
      case "inspections": {
        if (data.unit_id != null) {
          const cu = checkUnit(data.unit_id, data.building_id);
          if (cu.error) return { ok: false, error: cu.error };
          data.building_id = cu.building_id;
        }
        data.country_id = data.building_id != null ? (db.prepare("SELECT country_id FROM buildings WHERE id = ?").get(Number(data.building_id)) as { country_id: number } | undefined)?.country_id : userCountry;
        if (!id) data.inspector_id = user.id;
        break;
      }
      case "announcements": {
        if (!id) {
          data.created_by = user.id;
          if (!data.target_type) data.target_type = "All Employees";
          if (!data.status) data.status = "Published";
          if (!data.published_at) data.published_at = nowIso();
        }
        break;
      }
      case "documents": {
        if (data.building_id != null) {
          const err = checkBuilding(data.building_id);
          if (err) return { ok: false, error: err };
          data.country_id = (db.prepare("SELECT country_id FROM buildings WHERE id = ?").get(Number(data.building_id)) as { country_id: number } | undefined)?.country_id;
        } else if (!id) data.country_id = userCountry;
        if (!id) data.uploaded_by = user.id;
        const f = filesToAttach.find(x => x.field.name === "file");
        if (f) {
          data.file_name = f.name;
          data.stored_name = f.stored;
          data.mime = f.mime;
          data.size = f.size;
          if (id && existing) {
            data.version = Number(existing.version || 1) + 1;
            db.prepare("INSERT INTO document_versions (document_id, version, file_name, stored_name, size, uploaded_by) VALUES (?,?,?,?,?,?)")
              .run(id, Number(existing.version || 1), existing.file_name as string, existing.stored_name as string, Number(existing.size || 0), user.id);
          }
        } else if (!id) {
          data.file_name = null;
        }
        break;
      }
      default:
        break;
    }

    /* ---- build insert / update ---- */
    let recordId = id ?? 0;
    if (id) {
      const keys = Object.keys(data).filter(k => k in data && !["id"].includes(k));
      if (keys.length > 0) {
        db.prepare(`UPDATE ${table} SET ${keys.map(k => `${k} = ?`).join(", ")} WHERE id = ?`).run(...(keys.map(k => (data[k] === undefined ? null : data[k]) as never[])), id);
      }
      audit(user, "update", mod.perm, id, `${mod.singular} updated`, ip);
    } else {
      const keys = Object.keys(data);
      const info = db.prepare(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`).run(...(keys.map(k => (data[k] === undefined ? null : data[k]) as never[])));
      recordId = Number(info.lastInsertRowid);
      audit(user, "create", mod.perm, recordId, `${mod.singular} created`, ip);
      if (table === "documents" && filesToAttach.length > 0) {
        db.prepare("INSERT INTO document_versions (document_id, version, file_name, stored_name, size, uploaded_by) VALUES (?,?,?,?,?,?)")
          .run(recordId, 1, filesToAttach[0].name, filesToAttach[0].stored, filesToAttach[0].size, user.id);
      }
    }

    /* ---- notifications for assignments ---- */
    if (mod.key === "tasks" && data.assigned_to && Number(data.assigned_to) !== user.id) {
      notify(Number(data.assigned_to), "New task assigned", `${data.title}${data.due_date ? ` · due ${data.due_date}` : ""}`, `/tasks/${recordId}`, "task");
    }
    if (mod.key === "tasks" && id && existing?.assigned_to && Number(existing.assigned_to) !== Number(data.assigned_to)) {
      notify(Number(data.assigned_to), "Task reassigned to you", String(data.title), `/tasks/${recordId}`, "task");
    }
    if (mod.key === "complaints" && data.assigned_to && Number(data.assigned_to) !== user.id) {
      notify(Number(data.assigned_to), "Complaint assigned", `${data.reference ?? ""} — ${String(data.description).slice(0, 80)}`, `/complaints/${recordId}`, "complaint");
    }
    if (mod.key === "leases" && data.status === "Active" && existing?.status !== "Active") {
      makeTenantUser(recordId, String(data.lease_number || ""), ip);
      queueLeaseWelcome(recordId);
    }
    if (mod.key === "leases" && data.status === "Active" && !id) {
      makeTenantUser(recordId, String(data.lease_number || ""), ip);
    }
    if (mod.key === "payments" && data.status === "Verified") {
      queuePaymentConfirmation(recordId);
    }
    if (mod.key === "announcements" && !id) {
      publishAnnouncement(recordId, `crud:${recordId}`);
    }

    return { ok: true, id: recordId };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("UNIQUE constraint failed")) {
      if (msg.includes("units.building_id")) return { ok: false, error: "This unit number already exists in the selected building." };
      if (msg.includes("attendance.employee_id")) return { ok: false, error: "Attendance for this employee on this date is already recorded." };
      if (msg.includes("lease_number")) return { ok: false, error: "Lease number already exists." };
      if (msg.includes("reference") || msg.includes("po_number") || msg.includes("code") || msg.includes("asset_ref") || msg.includes("employee_no")) return { ok: false, error: "A record with this reference already exists." };
      return { ok: false, error: "This record already exists." };
    }
    console.error("saveRecord error", e);
    return { ok: false, error: `Could not save the record: ${msg.slice(0, 160)}` };
  }
}

/** Create a tenant portal login automatically when a lease becomes Active. */
function makeTenantUser(leaseId: number, leaseNumber: string, ip: string) {
  try {
    const db = getDb();
    const lease = db.prepare("SELECT tenant_id FROM leases WHERE id = ?").get(leaseId) as { tenant_id: number } | undefined;
    if (!lease) return;
    const tenant = db.prepare("SELECT id, first_name, last_name, email, phone, country_id FROM tenants WHERE id = ?").get(lease.tenant_id) as { id: number; first_name: string; last_name: string; email: string | null; phone: string | null; country_id: number | null } | undefined;
    if (!tenant || !tenant.email) return;
    const existing = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(tenant.email) as { id: number } | undefined;
    if (existing) return;
    const tempPassword = `Ihs${randomId(3)}!`;
    const info = db.prepare("INSERT INTO users (email, password_hash, name, role, country_id, tenant_id, phone, must_change_password) VALUES (?,?,?,?,?,?,?,1)")
      .run(tenant.email.toLowerCase(), hashPassword(tempPassword), `${tenant.first_name} ${tenant.last_name}`, "tenant", tenant.country_id, tenant.id, tenant.phone);
    audit({ name: "system" }, "create", "admin", Number(info.lastInsertRowid), `Tenant portal account created for lease ${leaseNumber}`, ip);
  } catch { /* non-fatal */ }
}

export function deleteRecord(user: SessionUser, mod: ModuleConfig, id: number, ip = ""): SaveResult {
  const db = getDb();
  if (!can(user, mod.perm, "delete")) return { ok: false, error: "You do not have permission to delete records in this module." };
  const row = db.prepare(`SELECT * FROM ${mod.table} WHERE id = ?`).get(id) as Row | undefined;
  if (!row) return { ok: false, error: "Record not found." };
  if (!canAccessRow(user, mod.table, id)) return { ok: false, error: "You do not have access to this record." };

  const guards: Record<string, { sql: string; msg: string }[]> = {
    buildings: [
      { sql: "SELECT COUNT(*) c FROM units WHERE building_id = ?", msg: "This building has residential units. Remove the units first." },
      { sql: "SELECT COUNT(*) c FROM leases WHERE building_id = ?", msg: "This building has lease records and cannot be deleted." },
    ],
    units: [{ sql: "SELECT COUNT(*) c FROM leases WHERE unit_id = ?", msg: "This unit has lease records. Keep the history instead of deleting it." }],
    tenants: [
      { sql: "SELECT COUNT(*) c FROM leases WHERE tenant_id = ?", msg: "This tenant has lease records. Set the status to Former instead of deleting." },
      { sql: "SELECT COUNT(*) c FROM applications WHERE tenant_id = ?", msg: "This tenant has application records." },
    ],
    landlords: [{ sql: "SELECT COUNT(*) c FROM buildings WHERE landlord_id = ?", msg: "This landlord owns buildings. Reassign the buildings first." }],
    suppliers: [{ sql: "SELECT COUNT(*) c FROM purchase_orders WHERE supplier_id = ?", msg: "This supplier has purchase orders." }, { sql: "SELECT COUNT(*) c FROM maintenance_requests WHERE assigned_to = ?", msg: "This contractor has maintenance jobs." }],
    employees: [
      { sql: "SELECT COUNT(*) c FROM leave_requests WHERE employee_id = ?", msg: "This employee has leave records." },
      { sql: "SELECT COUNT(*) c FROM attendance WHERE employee_id = ?", msg: "This employee has attendance records." },
      { sql: "SELECT COUNT(*) c FROM performance_reviews WHERE employee_id = ?", msg: "This employee has performance review records." },
      { sql: "SELECT COUNT(*) c FROM disciplinary WHERE employee_id = ?", msg: "This employee has disciplinary records." },
      { sql: "SELECT COUNT(*) c FROM trainings WHERE employee_id = ?", msg: "This employee has training records." },
    ],
    departments: [{ sql: "SELECT COUNT(*) c FROM employees WHERE department_id = ?", msg: "This department still has employees." }],
    leases: [{ sql: "SELECT COUNT(*) c FROM payments WHERE lease_id = ?", msg: "This lease has payments recorded against it." }],
    maintenance_requests: [{ sql: "SELECT COUNT(*) c FROM expenses WHERE maintenance_id = ?", msg: "This request has linked expenses." }],
  };
  for (const g of guards[mod.table] || []) {
    const c = (db.prepare(g.sql).get(id) as { c: number }).c;
    if (c > 0) return { ok: false, error: g.msg };
  }

  if (mod.key === "documents") {
    for (const d of db.prepare("SELECT stored_name FROM documents WHERE id = ? UNION ALL SELECT stored_name FROM document_versions WHERE document_id = ?").all(id, id) as { stored_name: string | null }[]) {
      if (d.stored_name) { try { fs.unlinkSync(uploadPath(d.stored_name)); } catch { /* ignore */ } }
    }
  }
  if (mod.key === "tenants") {
    // Detach and deactivate any portal login linked to this tenant before removing the record.
    db.prepare("UPDATE users SET active = 0, tenant_id = NULL WHERE tenant_id = ?").run(id);
  }
  if (mod.key === "landlords") {
    db.prepare("UPDATE users SET active = 0, landlord_id = NULL WHERE landlord_id = ?").run(id);
  }
  if (mod.key === "leases") {
    const unitId = row.unit_id as number;
    db.prepare(`DELETE FROM ${mod.table} WHERE id = ?`).run(id);
    db.prepare(`UPDATE units SET status = 'Available' WHERE id = ? AND status = 'Occupied' AND NOT EXISTS (SELECT 1 FROM leases WHERE unit_id = ? AND status = 'Active')`).run(unitId, unitId);
  } else if (mod.key === "units" || mod.key === "buildings" || mod.key === "documents") {
    db.prepare(`DELETE FROM ${mod.table} WHERE id = ?`).run(id);
  } else {
    db.prepare(`DELETE FROM ${mod.table} WHERE id = ?`).run(id);
  }
  audit(user, "delete", mod.perm, id, `${mod.singular} deleted: ${String(row.name ?? row.title ?? row.reference ?? row.lease_number ?? row.unit_number ?? id)}`, ip);
  return { ok: true, id };
}

export function moduleFromKey(key: string): ModuleConfig | undefined {
  return MODULES[key];
}

/** Human readable cell value for lists / exports. */
export function displayValue(field: Field, row: Row): string {
  const v = row[field.name];
  if (field.type === "ref") return String(row[`${field.name}__label`] ?? "—");
  if (v == null || v === "") return "—";
  if (field.type === "money") return Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (field.type === "checks") {
    try { const arr = JSON.parse(String(v)); return `${arr.length}/${field.options?.length || 0} passed`; } catch { return "—"; }
  }
  return String(v);
}

export function computedDisplay(c: Computed, row: Row): string {
  const v = row[c.name];
  if (v == null || v === "") return "—";
  if (c.kind === "money") return Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (c.kind === "percent") return `${v}%`;
  return String(v);
}
