import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureVapid } from "@/lib/push";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { publicKey } = ensureVapid();
  return NextResponse.json({ publicKey });
}
