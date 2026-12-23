import { redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import AiChat from "./AiChat";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI Business Assistant — IHSPM" };

export default async function AiPage() {
  const user = await requireUser();
  if (!can(user, "ai", "view")) redirect("/dashboard?denied=1");
  return (
    <div>
      <PageHeader
        title="AI Business Assistant"
        subtitle="Ask operational questions and get answers computed from live database records, limited to your permissions. Sensitive actions are never executed from chat — make them in the relevant module with confirmation."
        crumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Assistant" }]}
      />
      <AiChat />
    </div>
  );
}
