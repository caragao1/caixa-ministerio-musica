import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { fail, requireRole } from "@/lib/guard";
import { startPayment } from "@/lib/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireRole("member");
  if (auth instanceof NextResponse) return auth;
  try {
    const { memberId } = (await req.json()) as { memberId?: string };
    const charge = await startPayment(String(memberId ?? ""));
    const qr = await QRCode.toDataURL(charge.pixCopiaECola, { margin: 1, width: 280 });
    return NextResponse.json({ pixCopiaECola: charge.pixCopiaECola, qr, expiresAt: charge.expiresAt });
  } catch (e) {
    return fail(e);
  }
}
