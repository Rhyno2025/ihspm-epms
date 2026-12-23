import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser, can, tableScope } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canManageComms, COMM_CATEGORIES, TRIGGERS, PLACEHOLDERS } from "@/lib/comm";
import { PageHeader } from "@/components/ui";
import RuleBuilder from "../RuleBuilder";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit Automation Rule — IHSPM" };

export default async function EditAutomationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!can(user, "communications", "view")) redirect("/dashboard?denied=1");
  if (!canManageComms(user)) redirect("/communications/automations?error=" + encodeURIComponent("You do not have permission to edit automation rules."));
  const db = getDb();
  const ruleId = parseInt(id, 10);
  const rule = db.prepare("SELECT * FROM comm_rules WHERE id = ?").get(ruleId) as Record<string, unknown> | undefined;
  if (!rule) notFound();
  const templates = db.prepare("SELECT id, name, category, subject, body FROM comm_templates WHERE active = 1 ORDER BY name").all() as { id: number; name: string; category: string; subject: string; body: string }[];
  const countries = db.prepare("SELECT id, name FROM countries WHERE active = 1 ORDER BY name").all() as { id: number; name: string }[];
  const scope = tableScope(user, "buildings", "b");
  const buildings = db.prepare(`SELECT b.id, b.name FROM buildings b WHERE (${scope.sql}) ORDER BY b.name`).all(...(scope.params as never[])) as { id: number; name: string }[];

  return (
    <div>
      <PageHeader
        title={`Edit: ${String(rule.name)}`}
        subtitle="Change the trigger, audience, schedule, channels or message content. Use test-send before you activate the rule."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Communications", href: "/communications" }, { label: "Automations", href: "/communications/automations" }, { label: "Edit rule" }]}
        actions={<Link href="/communications/automations" className="btn btn-ghost btn-sm">← Back to rules</Link>}
      />
      <RuleBuilder
        templates={templates} countries={countries} buildings={buildings}
        rule={{
          id: Number(rule.id), name: String(rule.name), description: (rule.description as string) || "", category: String(rule.category),
          trigger_event: String(rule.trigger_event), channel: String(rule.channel), subject: String(rule.subject), body: String(rule.body),
          offset_days: Number(rule.offset_days), repeat_interval_days: Number(rule.repeat_interval_days), escalate_after_days: Number(rule.escalate_after_days),
          priority: String(rule.priority), requires_action: Number(rule.requires_action), response_days: rule.response_days == null ? 3 : Number(rule.response_days),
          active: Number(rule.active), template_id: rule.template_id == null ? null : Number(rule.template_id),
          country_id: rule.country_id == null ? null : Number(rule.country_id), building_id: rule.building_id == null ? null : Number(rule.building_id),
        }}
        categories={COMM_CATEGORIES} triggers={TRIGGERS} placeholders={PLACEHOLDERS}
      />
    </div>
  );
}
