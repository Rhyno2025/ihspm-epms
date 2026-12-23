import { redirect } from "next/navigation";
import { requireUser, can } from "@/lib/auth";

export default async function SettingsPage() {
  const user = await requireUser();
  if (can(user, "admin", "view")) redirect("/admin");
  redirect("/profile");
}
