import { redirect } from "next/navigation";
import { requireUser, can, isPortalUser, homeFor } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { unreadCounts } from "@/lib/messaging";
import { NAV, type NavItem } from "@/lib/nav";
import { ROLE_LABELS } from "@/lib/permissions";
import AppShell from "@/components/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (isPortalUser(user)) redirect(homeFor(user));
  const db = getDb();
  const items: NavItem[] = NAV.filter(it => {
    if (it.href === "/settings") return true;
    if (it.anyPerm) return it.anyPerm.some(p => can(user, p, "view"));
    if (it.perm) return can(user, it.perm, "view");
    return true;
  });
  const counts = unreadCounts(user.id);
  const unread = counts.notifications;
  let countryLabel = "All Countries";
  if (user.country_id) {
    const c = db.prepare("SELECT name FROM countries WHERE id = ?").get(user.country_id) as { name: string } | undefined;
    if (c) countryLabel = c.name;
  }
  return (
    <AppShell
      user={{ name: user.name, email: user.email, role: user.role, roleLabel: ROLE_LABELS[user.role] || user.role, mustChangePassword: !!user.must_change_password }}
      items={items}
      unread={unread}
      messagesUnread={counts.messages}
      countryLabel={countryLabel}
    >
      {children}
    </AppShell>
  );
}
