import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#eef2f7] px-6 text-center">
      <div className="panel max-w-md p-10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.webp" alt="IHSPM" className="mx-auto mb-5 h-14 w-auto" />
        <h1 className="text-[22px] font-bold text-[#0b2a5b]">Page not found</h1>
        <p className="mt-2 text-[13.5px] text-slate-500">The page does not exist, or the record has been removed, or you do not have access to it.</p>
        <Link href="/dashboard" className="btn btn-primary mt-5">Return to dashboard</Link>
      </div>
    </div>
  );
}
