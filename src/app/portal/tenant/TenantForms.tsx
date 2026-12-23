"use client";

import { useActionState } from "react";
import { submitComplaintAction, submitMaintenanceAction, type PortalState } from "./actions";

function Msg({ state }: { state: PortalState }) {
  if (!state) return null;
  if (state.error) return <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{state.error}</div>;
  if (state.success) return <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800">{state.success}</div>;
  return null;
}

export function MaintenanceRequestForm() {
  const [state, action, pending] = useActionState<PortalState, FormData>(submitMaintenanceAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <Msg state={state} />
      <div><label className="label" htmlFor="m_title">What is the problem? *</label><input id="m_title" name="title" required maxLength={180} className="input" placeholder="e.g. Kitchen tap is leaking" /></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="m_cat">Category</label>
          <select id="m_cat" name="category" className="select" defaultValue="General Maintenance">
            {["Plumbing", "Electrical", "Structural", "Painting", "Cleaning", "Security", "Appliances", "Water Supply", "Electricity", "General Maintenance", "Other"].map(c => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="m_pri">Priority</label>
          <select id="m_pri" name="priority" className="select" defaultValue="Medium">{["Low", "Medium", "High", "Urgent"].map(p => <option key={p}>{p}</option>)}</select>
        </div>
      </div>
      <div><label className="label" htmlFor="m_desc">Describe the problem *</label><textarea id="m_desc" name="description" required rows={3} className="textarea" placeholder="Tell us what happened and when…" /></div>
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? "Submitting…" : "Submit Maintenance Request"}</button>
    </form>
  );
}

export function ComplaintForm() {
  const [state, action, pending] = useActionState<PortalState, FormData>(submitComplaintAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <Msg state={state} />
      <div>
        <label className="label" htmlFor="c_cat">Complaint category</label>
        <select id="c_cat" name="category" className="select" defaultValue="General">
          {["Maintenance", "Billing", "Noise", "Security", "Staff Conduct", "Cleaning", "Neighbour Dispute", "Lease", "Other"].map(c => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div><label className="label" htmlFor="c_desc">Describe your complaint *</label><textarea id="c_desc" name="description" required rows={3} className="textarea" placeholder="Give us the details so we can help…" /></div>
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? "Submitting…" : "Submit Complaint"}</button>
    </form>
  );
}
