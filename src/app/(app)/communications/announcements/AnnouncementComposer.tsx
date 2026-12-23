"use client";

import { useActionState, useState } from "react";
import { saveAnnouncementAction, type ActionState } from "../actions";

type Option = { id: number; name: string };

export default function AnnouncementComposer({
  departments, buildings, countries, tenants, categories,
}: {
  departments: Option[]; buildings: Option[]; countries: Option[]; tenants: Option[]; categories: string[];
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveAnnouncementAction, undefined);
  const [targetType, setTargetType] = useState("All Employees");
  const [recurring, setRecurring] = useState(false);

  return (
    <form action={action} className="space-y-4">
      {state?.error && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{state.error}</div>}
      {state?.success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800">{state.success}</div>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label" htmlFor="a_title">Announcement title</label><input id="a_title" name="title" required className="input" maxLength={200} placeholder="e.g. Water shutdown on Saturday" /></div>
        <div>
          <label className="label" htmlFor="a_cat">Category</label>
          <select id="a_cat" name="category" className="select" defaultValue="General Announcement">
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="a_priority">Priority</label>
          <select id="a_priority" name="priority" className="select" defaultValue="Normal">
            <option value="Normal">Normal</option><option value="Important">Important</option><option value="Urgent">Urgent</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="a_target">Target audience</label>
          <select id="a_target" name="target_type" className="select" value={targetType} onChange={e => setTargetType(e.target.value)}>
            <optgroup label="Employees">
              <option value="All Employees">All employees</option>
              <option value="Department">A department</option>
              <option value="Building Team">A building team</option>
              <option value="Region Team">A regional team (country)</option>
            </optgroup>
            <optgroup label="Tenants, landlords & clients">
              <option value="All Tenants">All tenants</option>
              <option value="Building Tenants">Tenants of a specific building / property</option>
              <option value="Selected Tenants">Selected tenant</option>
              <option value="Landlords">All landlords / property owners</option>
              <option value="Clients">Landlords and tenants (clients)</option>
            </optgroup>
            <optgroup label="All">
              <option value="Everyone">Everyone (employees, tenants, landlords)</option>
            </optgroup>
          </select>
        </div>
        {targetType === "Department" && (
          <div><label className="label" htmlFor="a_target_id">Department</label><select id="a_target_id" name="target_id" required className="select" defaultValue=""><option value="">— Select department —</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
        )}
        {["Building Team", "Building Tenants"].includes(targetType) && (
          <div><label className="label" htmlFor="a_target_id">Building / property</label><select id="a_target_id" name="target_id" required className="select" defaultValue=""><option value="">— Select building —</option>{buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        )}
        {targetType === "Region Team" && (
          <div><label className="label" htmlFor="a_target_id">Region / country</label><select id="a_target_id" name="target_id" required className="select" defaultValue=""><option value="">— Select country —</option>{countries.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        )}
        {targetType === "Selected Tenants" && (
          <div><label className="label" htmlFor="a_target_id">Tenant</label><select id="a_target_id" name="target_id" required className="select" defaultValue=""><option value="">— Select tenant —</option>{tenants.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        )}
        <div className="sm:col-span-2">
          <label className="label" htmlFor="a_body">Message</label>
          <textarea id="a_body" name="body" required rows={6} className="textarea" maxLength={6000} placeholder="Write the announcement. You can use {recipient_name}, {company_name} and other placeholders." />
        </div>
        <div className="sm:col-span-2">
          <div className="label">Delivery channels</div>
          <div className="flex flex-wrap gap-4 text-[13px] text-slate-700">
            <label className="flex items-center gap-2"><input type="checkbox" name="channels" value="in-app" defaultChecked /> In-app notification</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="channels" value="email" /> Email (only sent when SMTP is configured)</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="channels" value="sms" /> SMS (only sent when SMS gateway is configured)</label>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="a_schedule">Schedule (leave empty to send now)</label>
          <input id="a_schedule" name="scheduled_for" type="datetime-local" className="input" onChange={e => setRecurring(!!e.target.value)} />
          <p className="mt-1 text-[11px] text-slate-400">Times use your browser time zone. Scheduled notices are processed by the background engine every minute.</p>
        </div>
        <div>
          <label className="label" htmlFor="a_recurrence">Recurrence</label>
          <select id="a_recurrence" name="recurrence" className="select" disabled={!recurring} defaultValue="None">
            <option value="None">Once</option><option value="Daily">Daily</option><option value="Weekly">Weekly</option><option value="Monthly">Monthly</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="a_expires">Expires on (optional)</label>
          <input id="a_expires" name="expires_at" type="date" className="input" />
        </div>
      </div>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Publishing…" : "Publish / schedule announcement"}</button>
      <p className="text-[11.5px] text-slate-500">Announcements are recorded in the communication history. Delivery per recipient and per channel is shown in the list. Tenants and landlords see announcements in their portal notifications.</p>
    </form>
  );
}
