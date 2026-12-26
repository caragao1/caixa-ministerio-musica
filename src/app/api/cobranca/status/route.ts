import { NextResponse } from "next/server";
import { fail, requireRole } from "@/lib/guard";
import { paymentStatus } from "@/lib/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireRole("member");
  if (auth instanceof NextResponse) return auth;
  try {
    const memberId = new URL(req.url).searchParams.get("memberId") ?? "";
    return NextResponse.json({ paid: await paymentStatus(memberId) });
  } catch (e) {
    return fail(e);
  }
}
