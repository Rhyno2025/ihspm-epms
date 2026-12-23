import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { pushTestToUser } from "@/lib/push";

export async function POST() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const res = await pushTestToUser(user.id);
  const message = res.devices === 0
    ? "No active device is registered. Enable mobile notifications on this device first."
    : res.sent > 0 ? `Test notification sent to ${res.sent} device(s).` : `Push failed on ${res.failed} device(s). Check the device subscription.`;
  return NextResponse.json({ ok: res.sent > 0, ...res, message });
}
