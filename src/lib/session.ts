import crypto from "node:crypto";
import { cookies } from "next/headers";

export type Role = "member" | "admin";
const COOKIE = "caixa_session";
const MAX_AGE = 60 * 60 * 24 * 7; // 7 dias

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET ausente ou curto demais.");
  return s;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Valida usuário/senha e devolve o papel, ou null. */
export function authenticate(user: string, pass: string): Role | null {
  const adminUser = process.env.ADMIN_USER ?? "admin";
  const adminPass = process.env.ADMIN_PASSWORD;
  const siteUser = process.env.SITE_USER;
  const sitePass = process.env.SITE_PASSWORD;
  if (adminPass && safeEqual(user, adminUser) && safeEqual(pass, adminPass)) return "admin";
  if (siteUser && sitePass && safeEqual(user, siteUser) && safeEqual(pass, sitePass)) return "member";
  return null;
}

export async function createSession(role: Role): Promise<void> {
  const payload = Buffer.from(JSON.stringify({ role, exp: Date.now() + MAX_AGE * 1000 })).toString("base64url");
  const jar = await cookies();
  jar.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export async function getRole(): Promise<Role | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig || !safeEqual(sig, sign(payload))) return null;
  try {
    const { role, exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof exp !== "number" || exp < Date.now()) return null;
    return role === "admin" || role === "member" ? role : null;
  } catch {
    return null;
  }
}
