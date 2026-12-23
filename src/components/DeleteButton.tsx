"use client";

import { deleteModuleAction } from "@/app/(app)/actions";

export default function DeleteButton({ moduleKey, id, back, label = "Delete", small = true }: { moduleKey: string; id: number; back: string; label?: string; small?: boolean }) {
  return (
    <form
      action={deleteModuleAction}
      className="inline"
      onSubmit={(e) => {
        if (!window.confirm("Delete this record permanently? This action cannot be undone.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="__module" value={moduleKey} />
      <input type="hidden" name="__id" value={id} />
      <input type="hidden" name="__back" value={back} />
      <button type="submit" className={`btn btn-sm border border-red-200 bg-white text-[#d62027] hover:bg-red-50 ${small ? "" : "!px-4 !py-2 !text-[13px]"}`}>{label}</button>
    </form>
  );
}
