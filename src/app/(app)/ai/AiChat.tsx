"use client";

import { useActionState } from "react";
import { askAiAction, type AiState } from "./actions";
import { Icon } from "@/components/icons";

const SUGGESTIONS = [
  "Show today's maintenance requests",
  "Summarise outstanding rental balances",
  "Identify buildings with high vacancy rates",
  "Generate a monthly management summary",
  "Summarise tenant complaints",
  "Find leases expiring soon",
  "Identify overdue departmental tasks",
  "Analyse occupancy trends",
];

export default function AiChat() {
  const [state, action, pending] = useActionState<AiState, FormData>(askAiAction, undefined);
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <section className="panel flex flex-col xl:col-span-8">
        <div className="panel-head">
          <h2 className="panel-title"><Icon.sparkle width={17} height={17} /> Ask the IHSPM Business Assistant</h2>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700">Read-only · permission-aware</span>
        </div>
        <div className="min-h-[300px] flex-1 space-y-4 p-5">
          {!state && (
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-[13px] leading-relaxed text-slate-600">
              <p className="font-semibold text-[#0b2a5b]">Welcome. I answer questions from the live IHSPM database.</p>
              <p className="mt-1">I only show records you are allowed to see (based on your role, country, building and department). I cannot execute payments, approvals, lease terminations or deletions — those actions must be confirmed by you inside the relevant module.</p>
            </div>
          )}
          {state?.question && (
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#0b2a5b] px-4 py-2.5 text-[13.5px] text-white">{state.question}</div>
            </div>
          )}
          {pending && <div className="text-[13px] text-slate-400">Analysing records…</div>}
          {state?.error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">{state.error}</div>}
          {state?.answer && (
            <div className="rounded-2xl rounded-bl-sm border border-slate-100 bg-slate-50/80 px-4 py-3.5">
              <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-slate-700">{state.answer.text}</p>
              {state.answer.rows && state.answer.rows.length > 0 && (
                <div className="mt-3 max-h-[340px] overflow-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full text-[12.5px]">
                    <thead className="sticky top-0"><tr>{(state.answer.headers || []).map(h => <th key={h} className="th !py-2">{h}</th>)}</tr></thead>
                    <tbody>
                      {state.answer.rows.map((r, i) => (
                        <tr key={i} className="tr-body">{r.map((c, j) => <td key={j} className={`td !py-2 ${typeof c === "number" ? "text-right tabular-nums" : ""}`}>{String(c)}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
        <form action={action} className="flex items-end gap-2 border-t border-slate-100 p-4">
          <div className="flex-1">
            <label htmlFor="question" className="label">Your question</label>
            <input id="question" name="question" required maxLength={500} className="input" placeholder="e.g. Summarise outstanding rental balances" defaultValue={state?.question || ""} autoComplete="off" />
          </div>
          <button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Thinking…" : "Ask"}</button>
        </form>
      </section>
      <aside className="panel h-fit xl:col-span-4">
        <div className="panel-head"><h2 className="panel-title"><Icon.comms width={16} height={16} /> Suggested questions</h2></div>
        <div className="flex flex-col gap-2 p-4">
          {SUGGESTIONS.map(s => (
            <form key={s} action={action}>
              <input type="hidden" name="question" value={s} />
              <button type="submit" disabled={pending} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-[12.5px] text-slate-600 transition hover:border-[#1668b3] hover:bg-blue-50 hover:text-[#0b2a5b]">{s}</button>
            </form>
          ))}
        </div>
        <div className="border-t border-slate-100 px-4 py-3 text-[11.5px] leading-relaxed text-slate-500">
          <b className="text-[#0b2a5b]">Security:</b> answers are generated with your signed-in permissions applied at query level. Confidential records outside your country, building or department are excluded. Every question is written to the audit log.
        </div>
      </aside>
    </div>
  );
}
