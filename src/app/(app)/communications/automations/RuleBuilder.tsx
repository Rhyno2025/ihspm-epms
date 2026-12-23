"use client";

import { useActionState, useState, useTransition } from "react";
import { saveRuleAction, testSendDraftAction, type ActionState } from "../actions";

const SAMPLE: Record<string, string> = {
  tenant_name: "Jane Doe", employee_name: "John Smith", property_name: "IHSPM Building", building_name: "IHSPM Building",
  unit_number: "A101", amount_due: "R7 500.00", outstanding_balance: "R7 500.00", payment_due_date: "01 Jan 2027",
  payment_reference: "LN-2026-0001", lease_expiry_date: "28 Feb 2027", company_name: "IHS Property Management (IHSPM)",
  recipient_name: "Jane Doe", message: "Example message content.", subject: "Example subject", response_deadline: "3 working days",
  inspection_date: "05 Jan 2027", visit_date: "03 Jan 2027", meeting_date: "02 Jan 2027", amount_paid: "R7 500.00", payment_date: "01 Jan 2027",
};
function render(text: string) { return String(text || "").replace(/\{([a-z_]+)\}/g, (m, k: string) => SAMPLE[k] ?? m); }

type Template = { id: number; name: string; category: string; subject: string; body: string };
type Rule = {
  id?: number; name?: string; description?: string | null; category?: string; trigger_event?: string; channel?: string;
  subject?: string; body?: string; offset_days?: number; repeat_interval_days?: number; escalate_after_days?: number;
  priority?: string; requires_action?: number; response_days?: number | null; active?: number; template_id?: number | null;
  country_id?: number | null; building_id?: number | null;
};

export default function RuleBuilder({
  templates, countries, buildings, rule, categories, triggers, placeholders,
}: {
  templates: Template[]; countries: { id: number; name: string }[]; buildings: { id: number; name: string }[];
  rule?: Rule; categories: string[]; triggers: { key: string; label: string; description: string; audience: string }[];
  placeholders: { key: string; label: string }[];
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveRuleAction, undefined);
  const [testPending, startTest] = useTransition();
  const [testMsg, setTestMsg] = useState("");
  const [category, setCategory] = useState(rule?.category || "Payment Reminder");
  const [trigger, setTrigger] = useState(rule?.trigger_event || "rent_due_before");
  const [channel, setChannel] = useState(rule?.channel || "default");
  const [priority, setPriority] = useState(rule?.priority || "Normal");
  const [subject, setSubject] = useState(rule?.subject || "");
  const [body, setBody] = useState(rule?.body || "");
  const [requires, setRequires] = useState(!!rule?.requires_action);
  const selectedTrigger = triggers.find(t => t.key === trigger);

  const isOverdue = trigger === "rent_overdue";
  const offsetLabel = trigger === "rent_due_before" ? "Days before due date"
    : trigger === "rent_overdue" ? "First notice after due date (days)"
    : trigger === "rent_due_on" ? "Days offset (not used for on-date notices)"
    : trigger === "lease_expiry" || trigger === "lease_renewal" ? "Days before lease expiry"
    : trigger === "lease_activated" ? "Days ahead of lease start (welcome window)"
    : trigger === "inspection_upcoming" ? "Days before inspection"
    : trigger === "maintenance_visit" ? "Days before visit"
    : "Days offset";

  function applyTemplate(id: string) {
    const t = templates.find(x => x.id === Number(id));
    if (!t) return;
    setSubject(t.subject);
    setBody(t.body);
    if (categories.includes(t.category)) setCategory(t.category);
  }

  async function runTest() {
    setTestMsg("");
    startTest(async () => {
      const res = await testSendDraftAction({ subject: subject || "Test message", body, priority });
      setTestMsg(res.message);
    });
  }

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <form action={action} className="space-y-4 xl:col-span-7">
        {state?.error && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{state.error}</div>}
        {rule?.id && <input type="hidden" name="id" value={rule.id} />}
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">Rule details</h2></div>
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="label" htmlFor="r_name">Rule name</label><input id="r_name" name="name" required className="input" defaultValue={rule?.name || ""} placeholder="e.g. Rent reminder — 3 days before due date" /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="r_desc">Description</label><input id="r_desc" name="description" className="input" defaultValue={rule?.description || ""} placeholder="What this automation does" /></div>
            <div>
              <label className="label" htmlFor="r_category">Message category</label>
              <select id="r_category" name="category" className="select" value={category} onChange={e => setCategory(e.target.value)}>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="r_priority">Priority</label>
              <select id="r_priority" name="priority" className="select" value={priority} onChange={e => setPriority(e.target.value)}>
                <option value="Normal">Normal</option><option value="Important">Important</option><option value="Urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="r_template">Load from template</label>
              <select id="r_template" name="template_id" className="select" defaultValue={rule?.template_id ? String(rule.template_id) : ""} onChange={e => applyTemplate(e.target.value)}>
                <option value="">— No template / custom —</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <p className="mt-1 text-[11px] text-slate-400">Choosing a template fills the subject and body. You can edit them freely.</p>
            </div>
            <div>
              <label className="label" htmlFor="r_active">Status</label>
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[13px] font-medium text-slate-700">
                <input type="checkbox" id="r_active" name="active" defaultChecked={rule?.active !== 0} /> Active (the engine will run this rule)
              </label>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">Trigger &amp; audience</h2></div>
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="r_trigger">Trigger event</label>
              <select id="r_trigger" name="trigger_event" className="select" value={trigger} onChange={e => setTrigger(e.target.value)}>
                {triggers.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
              {selectedTrigger && <p className="mt-1 text-[12px] text-slate-500">{selectedTrigger.description} <b>Audience:</b> {selectedTrigger.audience}.</p>}
            </div>
            <div>
              <label className="label" htmlFor="r_offset">{offsetLabel}</label>
              <input id="r_offset" name="offset_days" type="number" min={0} max={365} className="input" defaultValue={rule?.offset_days ?? 0} />
            </div>
            <div>
              <label className="label" htmlFor="r_channel">Delivery channel</label>
              <select id="r_channel" name="channel" className="select" value={channel} onChange={e => setChannel(e.target.value)}>
                <option value="default">Category default (set in settings)</option>
                <option value="in-app">In-app only</option>
                <option value="email">Email only</option>
                <option value="sms">SMS only</option>
                <option value="in-app,email">In-app + Email</option>
                <option value="in-app,sms">In-app + SMS</option>
                <option value="email,sms">Email + SMS</option>
                <option value="in-app,email,sms">In-app + Email + SMS</option>
              </select>
            </div>
            {isOverdue && (
              <>
                <div>
                  <label className="label" htmlFor="r_repeat">Repeat every (days, 0 = once)</label>
                  <input id="r_repeat" name="repeat_interval_days" type="number" min={0} max={365} className="input" defaultValue={rule?.repeat_interval_days ?? 7} />
                </div>
                <div>
                  <label className="label" htmlFor="r_escalate">Escalate to manager after (days, 0 = off)</label>
                  <input id="r_escalate" name="escalate_after_days" type="number" min={0} max={365} className="input" defaultValue={rule?.escalate_after_days ?? 14} />
                </div>
              </>
            )}
            {!isOverdue && <input type="hidden" name="repeat_interval_days" value="0" />}
            {!isOverdue && <input type="hidden" name="escalate_after_days" value="0" />}
            <div>
              <label className="label" htmlFor="r_country">Limit to country (optional)</label>
              <select id="r_country" name="country_id" className="select" defaultValue={rule?.country_id ? String(rule.country_id) : ""}>
                <option value="">All countries</option>{countries.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="r_building">Limit to building (optional)</label>
              <select id="r_building" name="building_id" className="select" defaultValue={rule?.building_id ? String(rule.building_id) : ""}>
                <option value="">All buildings</option>{buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 text-[13px] font-medium text-slate-700">
                <input type="checkbox" name="requires_action" checked={requires} onChange={e => setRequires(e.target.checked)} /> Require a response / acknowledgement
              </label>
              {requires && (
                <div className="mt-2 max-w-xs">
                  <label className="label" htmlFor="r_resp_days">Response deadline (days)</label>
                  <input id="r_resp_days" name="response_days" type="number" min={1} max={90} className="input" defaultValue={rule?.response_days ?? 3} />
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">Message content</h2></div>
          <div className="space-y-3 p-4">
            <div><label className="label" htmlFor="r_subject">Message title / subject</label><input id="r_subject" name="subject" required className="input" value={subject} onChange={e => setSubject(e.target.value)} /></div>
            <div>
              <label className="label" htmlFor="r_body">Message body</label>
              <textarea id="r_body" name="body" required rows={9} className="textarea" value={body} onChange={e => setBody(e.target.value)} />
            </div>
            <div>
              <div className="label">Insert placeholder</div>
              <div className="flex flex-wrap gap-1.5">
                {placeholders.map(p => (
                  <button type="button" key={p.key} title={p.label} onClick={() => setBody(b => `${b}${b && !b.endsWith(" ") && !b.endsWith("\n") ? " " : ""}${p.key}`)} className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-blue-50 hover:text-[#1668b3]">{p.key}</button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Placeholders are replaced with verified database values for each recipient at send time.</p>
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : rule?.id ? "Save automation rule" : "Create automation rule"}</button>
          <button type="button" className="btn btn-ghost" disabled={testPending} onClick={runTest}>{testPending ? "Sending test…" : "Test-send to me"}</button>
          <span className="text-[11.5px] text-slate-500">Test-send delivers a preview notification only to your own account. Repeat business values come from real records.</span>
        </div>
        {testMsg && <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[13px] text-blue-800" role="status">{testMsg}</div>}
      </form>

      <div className="xl:col-span-5">
        <section className="panel xl:sticky xl:top-20">
          <div className="panel-head"><h2 className="panel-title">Live preview</h2><span className="text-[11px] text-slate-400">Sample values</span></div>
          <div className="p-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">IHSPM · {category}</div>
              <div className="text-[14px] font-bold text-[#0b2a5b]">{render(subject) || "(Message subject)"}</div>
              <p className="mt-2 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-600">{render(body) || "(Message body)"}</p>
            </div>
            <div className="mt-3 space-y-1.5 text-[11.5px] text-slate-500">
              <div><b>Trigger:</b> {selectedTrigger?.label || trigger}</div>
              <div><b>Audience:</b> {selectedTrigger?.audience}</div>
              <div><b>Channel:</b> {channel === "default" ? "Category default from settings" : channel}</div>
              <div><b>Requires response:</b> {requires ? "Yes" : "No"}</div>
              <div className="text-slate-400">Preview uses example values. Real names, units, amounts and dates come from verified database records when the rule runs.</div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
