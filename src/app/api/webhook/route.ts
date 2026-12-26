import { NextResponse } from "next/server";
import { confirmByTxid } from "@/lib/payments";
import { safeEqual } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Webhook da EFÍ: https://SEU-SITE/api/webhook?secret=EFI_WEBHOOK_SECRET
 * (a EFÍ acrescenta /pix à URL cadastrada; o rewrite em next.config.mjs cobre isso).
 * O corpo NÃO é confiado: cada txid é reconsultado na EFÍ antes de marcar como pago.
 */
async function handle(req: Request) {
  const secret = process.env.EFI_WEBHOOK_SECRET ?? "";
  const given = new URL(req.url).searchParams.get("secret") ?? "";
  if (!secret || !safeEqual(given, secret)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (req.method === "GET") return NextResponse.json({ ok: true });
  const body = (await req.json().catch(() => ({}))) as { pix?: { txid?: string }[] };
  for (const p of body.pix ?? []) {
    if (p.txid) await confirmByTxid(p.txid).catch(() => false);
  }
  return NextResponse.json({ ok: true });
}
export const POST = handle;
export const GET = handle;
