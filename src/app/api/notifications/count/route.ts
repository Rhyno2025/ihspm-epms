import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { unreadCounts } from "@/lib/messaging";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ unread: 0, messages: 0 }, { status: 401 });
  const c = unreadCounts(user.id);
  return NextResponse.json({ unread: c.notifications, messages: c.messages });
}
