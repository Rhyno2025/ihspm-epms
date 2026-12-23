import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, can, tableScope } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canManageComms, COMM_CATEGORIES, TRIGGERS, PLACEHOLDERS } from "@/lib/comm";
import { PageHeader } from "@/components/ui";
import RuleBuilder from "../RuleBuilder";

export const dynamic = "force-dynamic";
export const metadata = { title: "New Automation Rule — IHSPM" };

export default async function NewAutomationPage() {
  const user = await requireUser();
  if (!can(user, "communications", "view")) redirect("/dashboard?denied=1");
  if (!canManageComms(user)) redirect("/communications/automations?error=" + encodeURIComponent("You do not have permission to create automation rules."));
  const db = getDb();
  const templates = db.prepare("SELECT id, name, category, subject, body FROM comm_templates WHERE active = 1 ORDER BY name").all() as { id: number; name: string; category: string; subject: string; body: string }[];
  const countries = db.prepare("SELECT id, name FROM countries WHERE active = 1 ORDER BY name").all() as { id: number; name: string }[];
  const scope = tableScope(user, "buildings", "b");
  const buildings = db.prepare(`SELECT b.id, b.name FROM buildings b WHERE (${scope.sql}) ORDER BY b.name`).all(...(scope.params as never[])) as { id: number; name: string }[];

  return (
    <div>
      <PageHeader
        title="New Automation Rule"
        subtitle="Choose a trigger, audience, channel, schedule and message content. Test-send before you activate."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Communications", href: "/communications" }, { label: "Automations", href: "/communications/automations" }, { label: "New rule" }]}
        actions={<Link href="/communications/automations" className="btn btn-ghost btn-sm">← Back to rules</Link>}
      />
      <RuleBuilder templates={templates} countries={countries} buildings={buildings} categories={COMM_CATEGORIES} triggers={TRIGGERS} placeholders={PLACEHOLDERS} />
    </div>
  );
}
