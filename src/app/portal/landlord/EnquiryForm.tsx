"use client";

import { useActionState } from "react";
import { sendEnquiryAction, type EnquiryState } from "./actions";

export default function EnquiryForm() {
  const [state, action, pending] = useActionState<EnquiryState, FormData>(sendEnquiryAction, undefined);
  return (
    <form action={action} className="space-y-3">
      {state?.error && <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{state.error}</div>}
      {state?.success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-800">{state.success}</div>}
      <div><label className="label" htmlFor="e_subject">Subject</label><input id="e_subject" name="subject" required className="input" placeholder="e.g. Statement query for Sandton Heights" /></div>
      <div><label className="label" htmlFor="e_body">Message to IHSPM management</label><textarea id="e_body" name="body" required rows={3} className="textarea" placeholder="Write your message…" /></div>
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? "Sending…" : "Send Message"}</button>
    </form>
  );
}
