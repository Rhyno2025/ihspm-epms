"use client";

export default function ConfirmSubmit({ label, className = "btn btn-primary", confirmText = "Are you sure?" }: { label: string; className?: string; confirmText?: string }) {
  return <button type="submit" className={className} onClick={(e) => { if (!window.confirm(confirmText)) e.preventDefault(); }}>{label}</button>;
}
