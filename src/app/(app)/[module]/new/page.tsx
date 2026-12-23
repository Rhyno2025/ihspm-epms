import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";
import { getModule } from "@/lib/modules";
import { refOptions } from "@/lib/crud";
import { todayDefault } from "@/lib/modules";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import RecordForm from "@/components/RecordForm";
import { saveModuleAction } from "@/app/(app)/actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const mod = getModule(module);
  return { title: mod ? `New ${mod.singular} — IHSPM` : "Not found" };
}

export default async function NewModulePage({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  const user = await requireUser();
  const mod = getModule(module);
  if (!mod) notFound();
  if (mod.allowedRoles && !mod.allowedRoles.includes(user.role)) redirect("/dashboard?denied=1");
  if (!can(user, mod.perm, "create")) redirect(`/${module}?error=${encodeURIComponent("You do not have permission to create records in this module.")}`);

  const options: Record<string, { value: number; label: string }[]> = {};
  for (const fl of mod.fields) if (fl.type === "ref" && fl.ref) options[fl.name] = refOptions(user, fl.ref);

  const values: Record<string, string> = {};
  for (const fl of mod.fields) {
    const d = todayDefault(fl.default);
    if (d !== undefined) values[fl.name] = String(d);
  }
  if (mod.key === "applications" && user.country_id) values.country_id = String(user.country_id);

  return (
    <div>
      <PageHeader
        title={`New ${mod.singular}`}
        subtitle={mod.description}
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: mod.title, href: `/${mod.key}` }, { label: "New" }]}
        actions={<Link href={`/${mod.key}`} className="btn btn-ghost btn-sm">← Back to {mod.title}</Link>}
      />
      <div className="panel">
        <div className="panel-head">
          <h2 className="panel-title"><Icon.plus width={16} height={16} /> {mod.singular} details</h2>
          <span className="text-[11.5px] text-slate-400">Fields marked * are required</span>
        </div>
        <div className="p-5">
          <RecordForm action={saveModuleAction} moduleKey={mod.key} id={null} fields={mod.fields} refOptions={options} values={values} back={`/${mod.key}`} />
        </div>
      </div>
    </div>
  );
}
