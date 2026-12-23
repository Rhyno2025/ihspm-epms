import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";
import { getModule } from "@/lib/modules";
import { getRecord, refOptions } from "@/lib/crud";
import { PageHeader } from "@/components/ui";
import RecordForm from "@/components/RecordForm";
import { saveModuleAction } from "@/app/(app)/actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ module: string; id: string }> }) {
  const { module, id } = await params;
  const mod = getModule(module);
  return { title: mod ? `Edit ${mod.singular} #${id} — IHSPM` : "Not found" };
}

export default async function EditModulePage({ params }: { params: Promise<{ module: string; id: string }> }) {
  const { module, id: idRaw } = await params;
  const user = await requireUser();
  const mod = getModule(module);
  const id = parseInt(idRaw, 10);
  if (!mod || isNaN(id)) notFound();
  if (mod.allowedRoles && !mod.allowedRoles.includes(user.role)) redirect("/dashboard?denied=1");
  if (!can(user, mod.perm, "edit")) redirect(`/${module}/${id}?error=${encodeURIComponent("You do not have permission to edit this record.")}`);
  const row = getRecord(user, mod, id);
  if (!row) notFound();

  const options: Record<string, { value: number; label: string }[]> = {};
  for (const fl of mod.fields) if (fl.type === "ref" && fl.ref) options[fl.name] = refOptions(user, fl.ref);

  const values: Record<string, string> = {};
  for (const fl of mod.fields) {
    const raw = row[fl.name];
    if (fl.type === "checks") {
      try { values[fl.name] = (JSON.parse(String(raw || "[]")) as string[]).join("||"); } catch { values[fl.name] = ""; }
    } else if (fl.type === "datetime") {
      values[fl.name] = raw ? String(raw).replace(" ", "T").slice(0, 16) : "";
    } else if (fl.type === "file") {
      values[fl.name] = "";
      if (raw) values[`${fl.name}__current`] = mod.key === "documents" ? `/api/file?doc=${id}` : `/api/file?name=${encodeURIComponent(String(raw))}`;
    } else if (fl.name === "lease_number" || fl.name === "reference" || fl.name === "po_number" || fl.name === "asset_ref" || fl.name === "employee_no") {
      values[fl.name] = String(raw ?? "");
    } else {
      values[fl.name] = raw == null ? "" : String(raw);
    }
  }

  return (
    <div>
      <PageHeader
        title={`Edit ${mod.singular}`}
        subtitle={`Record #${id} · changes are saved to the database and written to the audit log.`}
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: mod.title, href: `/${mod.key}` }, { label: `#${id}`, href: `/${mod.key}/${id}` }, { label: "Edit" }]}
        actions={<Link href={`/${mod.key}/${id}`} className="btn btn-ghost btn-sm">← Cancel edit</Link>}
      />
      <div className="panel">
        <div className="panel-head"><h2 className="panel-title">Record details</h2><span className="text-[11.5px] text-slate-400">Fields marked * are required</span></div>
        <div className="p-5">
          <RecordForm action={saveModuleAction} moduleKey={mod.key} id={id} fields={mod.fields} refOptions={options} values={values} back={`/${mod.key}/${id}`} />
        </div>
      </div>
    </div>
  );
}
