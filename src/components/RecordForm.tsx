"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { Field } from "@/lib/modules";
import type { SaveState } from "@/app/(app)/actions";

type Option = { value: number; label: string };

export default function RecordForm({
  action, moduleKey, id, fields, refOptions, values, back,
}: {
  action: (prev: SaveState, form: FormData) => Promise<SaveState>;
  moduleKey: string;
  id: number | null;
  fields: Field[];
  refOptions: Record<string, Option[]>;
  values: Record<string, string>;
  back: string;
}) {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(action, undefined);

  return (
    <form action={formAction} className="space-y-5" encType="multipart/form-data">
      <input type="hidden" name="__module" value={moduleKey} />
      <input type="hidden" name="__id" value={id ?? ""} />
      <input type="hidden" name="__back" value={back} />

      {state?.error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700" role="alert">
          <span className="mt-0.5 font-bold">!</span>
          <span>{state.error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
        {fields.map(fl => {
          const v = values[fl.name] ?? "";
          const req = fl.required;
          const cls = fl.full || fl.type === "textarea" || fl.type === "checks" ? "sm:col-span-2" : "";
          return (
            <div key={fl.name} className={cls}>
              <label htmlFor={`f_${fl.name}`} className="label">{fl.label}{req && <span className="text-[#d62027]"> *</span>}</label>

              {(fl.type === "text" || fl.type === "email" || fl.type === "tel") && (
                <input id={`f_${fl.name}`} name={fl.name} type={fl.type === "text" ? "text" : fl.type} required={req} defaultValue={v} className="input" placeholder={fl.placeholder} />
              )}

              {fl.type === "textarea" && (
                <textarea id={`f_${fl.name}`} name={fl.name} required={req} defaultValue={v} rows={3} className="textarea" placeholder={fl.placeholder} />
              )}

              {(fl.type === "number" || fl.type === "money") && (
                <input id={`f_${fl.name}`} name={fl.name} type="number" step={fl.step || (fl.type === "money" ? "0.01" : "1")} min={fl.min} max={fl.max} required={req} defaultValue={v} className="input" placeholder={fl.placeholder || (fl.type === "money" ? "0.00" : "0")} />
              )}

              {fl.type === "date" && (
                <input id={`f_${fl.name}`} name={fl.name} type="date" required={req} defaultValue={v} className="input" />
              )}

              {fl.type === "datetime" && (
                <input id={`f_${fl.name}`} name={fl.name} type="datetime-local" required={req} defaultValue={v} className="input" />
              )}

              {fl.type === "select" && (
                <select id={`f_${fl.name}`} name={fl.name} required={req} defaultValue={v} className="select">
                  {!req && <option value="">— Not set —</option>}
                  {req && !v && <option value="">— Select —</option>}
                  {(fl.options || []).map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              )}

              {fl.type === "ref" && (
                <select id={`f_${fl.name}`} name={fl.name} required={req} defaultValue={v} className="select">
                  <option value="">— Select —</option>
                  {(refOptions[fl.name] || []).map(o => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
                </select>
              )}

              {fl.type === "checks" && (
                <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-2">
                  {(fl.options || []).map(o => (
                    <label key={o} className="flex items-center gap-2 text-[13px] text-slate-700">
                      <input type="checkbox" name={fl.name} value={o} defaultChecked={(values[fl.name] || "").split("||").includes(o)} className="h-4 w-4 rounded border-slate-300 accent-[#1668b3]" />
                      {o}
                    </label>
                  ))}
                </div>
              )}

              {fl.type === "file" && (
                <div>
                  <input id={`f_${fl.name}`} name={fl.name} type="file" className="block w-full rounded-lg border border-slate-300 bg-white text-[13px] text-slate-600 file:mr-3 file:border-0 file:bg-[#0b2a5b] file:px-3 file:py-2 file:text-[12px] file:font-semibold file:text-white hover:file:bg-[#123f7f]" />
                  {values[`${fl.name}__current`] && (
                    <p className="mt-1.5 text-[12px] text-slate-500">Current file: <a className="font-semibold text-[#1668b3] hover:underline" href={values[`${fl.name}__current`]} target="_blank" rel="noreferrer">view uploaded file</a>. Upload a new file to replace it{moduleKey === "documents" ? " (a new version will be stored)" : ""}.</p>
                  )}
                </div>
              )}

              {fl.help && <p className="mt-1 text-[11.5px] text-slate-400">{fl.help}</p>}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        <button type="submit" disabled={pending} className="btn btn-primary !px-5">{pending ? "Saving…" : id ? "Save Changes" : "Create Record"}</button>
        <Link href={back} className="btn btn-ghost">Cancel</Link>
      </div>
    </form>
  );
}
