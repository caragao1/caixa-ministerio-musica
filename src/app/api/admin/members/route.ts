import { NextResponse } from "next/server";
import { fail, requireRole } from "@/lib/guard";
import {
  adminMarkPaid,
  adminOverview,
  defaultDesde,
  getMembers,
  HttpError,
  newMemberId,
  normalizeGroup,
  saveMembers,
} from "@/lib/payments";
import { validMonth } from "@/lib/rodizio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const snapshot = adminOverview;

export async function GET() {
  const auth = await requireRole("admin");
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json(await snapshot());
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const auth = await requireRole("admin");
  if (auth instanceof NextResponse) return auth;
  try {
    const body = (await req.json()) as any;
    const members = await getMembers();

    if (body.action === "add") {
      const name = String(body.name ?? "").trim().slice(0, 60);
      const group = normalizeGroup(body.group);
      if (!name || !group) throw new HttpError(400, "Informe nome e grupo (1 a 3).");
      members.push({ id: newMemberId(), name, group, desde: defaultDesde() });
      await saveMembers(members);
    } else if (body.action === "bulk") {
      // uma pessoa por linha: "Nome, grupo"
      const lines = String(body.text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        const i = line.lastIndexOf(",");
        const name = (i > 0 ? line.slice(0, i) : line).trim().slice(0, 60);
        const group = normalizeGroup(i > 0 ? line.slice(i + 1).trim() : NaN);
        if (!name || !group) throw new HttpError(400, `Linha inválida: "${line}". Use "Nome, grupo".`);
        members.push({ id: newMemberId(), name, group, desde: defaultDesde() });
      }
      await saveMembers(members);
    } else if (body.action === "update") {
      const m = members.find((x) => x.id === body.id);
      if (!m) throw new HttpError(404, "Membro não encontrado.");
      const group = normalizeGroup(body.group);
      if (!group) throw new HttpError(400, "Grupo inválido.");
      if (typeof body.name === "string" && body.name.trim()) m.name = body.name.trim().slice(0, 60);
      m.group = group;
      if (body.desde !== undefined) {
        if (!validMonth(body.desde)) throw new HttpError(400, "Mês inicial inválido.");
        m.desde = body.desde;
      }
      await saveMembers(members);
    } else if (body.action === "remove") {
      await saveMembers(members.filter((x) => x.id !== body.id));
    } else if (body.action === "markPaid") {
      if (!members.some((x) => x.id === body.id)) throw new HttpError(404, "Membro não encontrado.");
      if (!validMonth(body.month)) throw new HttpError(400, "Mês inválido.");
      await adminMarkPaid(String(body.id), body.month, Boolean(body.paid));
    } else {
      throw new HttpError(400, "Ação inválida.");
    }
    return NextResponse.json(await snapshot());
  } catch (e) {
    return fail(e);
  }
}
