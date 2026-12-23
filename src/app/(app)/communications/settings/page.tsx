import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";
import { getDb, getSetting } from "@/lib/db";
import { canAdminChannels, canManageComms, channelMap, channelStatuses, COMM_CATEGORIES } from "@/lib/comm";
import { hasVapid } from "@/lib/push";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import { ChannelSettingsForm, ChannelMapForm } from "./SettingsForms";
import { runEngineNowAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Communication Channels & Settings — IHSPM" };

type SP = Record<string, string | string[] | undefined>;
const val = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

export default async function CommSettingsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  if (!can(user, "communications", "view")) redirect("/dashboard?denied=1");
  const db = getDb();
  const channels = channelStatuses();
  const map = channelMap();
  const admin = canAdminChannels(user);
  const manage = canManageComms(user);
  const ran = val(sp.ran);
  const error = val(sp.error);

  const activeDevices = (db.prepare("SELECT COUNT(*) c FROM push_subscriptions WHERE active = 1").get() as { c: number }).c;
  const totalDevices = (db.prepare("SELECT COUNT(*) c FROM push_subscriptions").get() as { c: number }).c;
  const pushSent = (db.prepare("SELECT COUNT(*) c FROM notification_deliveries WHERE channel = 'push' AND status = 'Delivered'").get() as { c: number }).c;
  const pushFailed = (db.prepare("SELECT COUNT(*) c FROM notification_deliveries WHERE channel = 'push' AND status = 'Failed'").get() as { c: number }).c;
  const outbox = db.prepare(`SELECT COUNT(*) total, SUM(CASE WHEN status = 'Queued' THEN 1 ELSE 0 END) queued,
      SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END) failed, SUM(CASE WHEN status = 'Delivered' THEN 1 ELSE 0 END) delivered,
      SUM(CASE WHEN status = 'Skipped' THEN 1 ELSE 0 END) skipped FROM comm_outbox`).get() as Record<string, number | null>;
  const lastRun = (db.prepare("SELECT MAX(last_run_at) AS v FROM comm_rules").get() as { v: string | null }).v;
  const lastDelivery = (db.prepare("SELECT MAX(created_at) AS v FROM comm_delivery_log").get() as { v: string | null }).v;

  const values = {
    smtp_host: getSetting("smtp_host"), smtp_port: getSetting("smtp_port", "587"), smtp_user: getSetting("smtp_user"),
    smtp_from: getSetting("smtp_from"), smtp_secure: getSetting("smtp_secure", "0") === "1", smtp_pass_set: !!getSetting("smtp_pass"),
    sms_gateway_url: getSetting("sms_gateway_url"), sms_sender: getSetting("sms_sender", "IHSPM"), sms_key_set: !!getSetting("sms_gateway_key"),
    vapid_subject: getSetting("vapid_subject", "mailto:admin@ihspm.com"),
    rent_due_day: getSetting("rent_due_day", "1"),
    payment_instructions: getSetting("payment_instructions", "Pay by bank transfer or at the IHSPM office. Always use your payment reference."),
    support_contact: getSetting("support_contact", "Contact your property manager or IHSPM reception for assistance."),
  };

  return (
    <div>
      <PageHeader
        title="Communication Channels & Settings"
        subtitle="Configure delivery gateways, category channel preferences, payment reminder rules and the delivery engine. Unconfigured channels stay queued and are never shown as delivered."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Communications", href: "/communications" }, { label: "Channels & settings" }]}
        actions={<>
          <Link href="/communications/automations" className="btn btn-ghost btn-sm">Automated rules</Link>
          <Link href="/communications" className="btn btn-ghost btn-sm">← Dashboard</Link>
        </>}
      />
      {ran && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] text-emerald-800">Background communication engine ran now. Delivery statuses below are updated.</div>}
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-700">{error}</div>}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {[
          ["Delivery queue", `${Number(outbox.queued || 0)} queued / ${Number(outbox.total || 0)} total`],
          ["Delivered", String(Number(outbox.delivered || 0))],
          ["Failed", String(Number(outbox.failed || 0))],
          ["Skipped", String(Number(outbox.skipped || 0))],
          ["Push devices", `${activeDevices} active / ${totalDevices} total`],
          ["Push results", `${pushSent} delivered / ${pushFailed} failed`],
        ].map(([label, value]) => (
          <div key={label} className="panel px-3 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
            <div className="mt-0.5 text-[13px] font-bold text-[#0b2a5b]">{value}</div>
          </div>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="panel xl:col-span-7">
          <div className="panel-head"><h2 className="panel-title"><Icon.settings width={16} height={16} /> Channel &amp; engine configuration</h2></div>
          <div className="p-4">
            <ChannelSettingsForm values={values} canEdit={admin} />
          </div>
        </section>

        <div className="space-y-4 xl:col-span-5">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.globe width={16} height={16} /> Channel status</h2></div>
            <ul className="divide-y divide-slate-100">
              {channels.map(c => (
                <li key={c.channel} className="flex items-start gap-3 px-4 py-2.5 text-[12.5px]">
                  <span className={`mt-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${c.configured ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{c.configured ? "Available" : "Not configured"}</span>
                  <div><div className="font-semibold capitalize text-slate-700">{c.channel === "in-app" ? "In-app" : c.channel}</div><div className="text-slate-500">{c.detail}</div></div>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.tasks width={16} height={16} /> Background delivery engine</h2></div>
            <div className="space-y-3 p-4 text-[12.5px] text-slate-600">
              <p>The server-side worker runs every 60 seconds and does not need any browser to be open. It publishes scheduled announcements, evaluates automation rules against real database records, sends overdue-response reminders and escalations, and processes the delivery queue with up to 3 retries for temporary failures.</p>
              <div className="grid grid-cols-2 gap-2 text-[12px]">
                <div><span className="text-slate-400">Last rule run:</span><br /><b>{lastRun ? formatDate(lastRun, "datetime") : "not yet"}</b></div>
                <div><span className="text-slate-400">Last delivery attempt:</span><br /><b>{lastDelivery ? formatDate(lastDelivery, "datetime") : "none yet"}</b></div>
                <div><span className="text-slate-400">Push (VAPID) keys:</span><br /><b>{hasVapid() ? "Generated and ready" : "Created on first device registration"}</b></div>
                <div><span className="text-slate-400">Duplicate protection:</span><br /><b>Enabled (unique delivery keys)</b></div>
              </div>
              {manage && (
                <form action={runEngineNowAction}>
                  <button className="btn btn-primary btn-sm">Run communication engine now</button>
                </form>
              )}
              {!manage && <p className="text-[11.5px] text-slate-400">Only authorised communication managers can trigger a manual run.</p>}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head"><h2 className="panel-title"><Icon.shield width={16} height={16} /> Mobile push (PWA)</h2></div>
            <div className="p-4 text-[12.5px] text-slate-600">
              Employees and tenants enable push from their notification preferences. Requires HTTPS in production (or localhost for testing). Supported on Android and on iOS 16.4+ when the app is installed to the Home Screen.
              <div className="mt-2 flex flex-wrap gap-2"><Link href="/notifications/preferences" className="btn btn-ghost btn-sm">My push settings</Link></div>
            </div>
          </section>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head"><h2 className="panel-title"><Icon.comms width={16} height={16} /> Category channel preferences</h2><span className="text-[11.5px] text-slate-400">Used by rules with “Category default”</span></div>
        <div className="p-4">
          <ChannelMapForm map={map} categories={COMM_CATEGORIES} canEdit={admin} />
        </div>
      </section>
    </div>
  );
}
