import { NextResponse } from "next/server";
import { authenticate, createSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { user, password } = (await req.json().catch(() => ({}))) as { user?: string; password?: string };
  const role = authenticate(String(user ?? ""), String(password ?? ""));
  if (!role) {
    await new Promise((r) => setTimeout(r, 800)); // freia tentativas de força bruta
    return NextResponse.json({ error: "Usuário ou senha incorretos." }, { status: 401 });
  }
  await createSession(role);
  return NextResponse.json({ ok: true, role });
}
