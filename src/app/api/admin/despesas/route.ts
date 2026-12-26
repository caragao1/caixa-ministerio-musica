import { NextResponse } from "next/server";
import { getDespesas, newDespesaId, parseValor, saveDespesas, validData } from "@/lib/despesas";
import { fail, requireRole } from "@/lib/guard";
import { HttpError } from "@/lib/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireRole("admin");
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ despesas: await getDespesas() });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const auth = await requireRole("admin");
  if (auth instanceof NextResponse) return auth;
  try {
    const body = (await req.json()) as any;
    let despesas = await getDespesas();

    if (body.action === "add") {
      const descricao = String(body.descricao ?? "").trim().slice(0, 80);
      const valor = parseValor(body.valor);
      if (!descricao) throw new HttpError(400, "Informe a descrição.");
      if (valor === null) throw new HttpError(400, "Valor inválido.");
      if (!validData(body.data)) throw new HttpError(400, "Data inválida.");
      despesas.push({ id: newDespesaId(), descricao, valor, data: body.data });
      despesas.sort((a, b) => b.data.localeCompare(a.data));
      await saveDespesas(despesas);
    } else if (body.action === "remove") {
      despesas = despesas.filter((d) => d.id !== body.id);
      await saveDespesas(despesas);
    } else {
      throw new HttpError(400, "Ação inválida.");
    }
    return NextResponse.json({ despesas });
  } catch (e) {
    return fail(e);
  }
}
