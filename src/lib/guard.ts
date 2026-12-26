import { NextResponse } from "next/server";
import { HttpError } from "./payments";
import { getRole, type Role } from "./session";

export async function requireRole(min: Role): Promise<Role | NextResponse> {
  const role = await getRole();
  if (!role || (min === "admin" && role !== "admin")) {
    return NextResponse.json({ error: "Não autorizado." }, { status: role ? 403 : 401 });
  }
  return role;
}

export function fail(e: unknown): NextResponse {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: "Erro interno. Tente novamente." }, { status: 500 });
}
