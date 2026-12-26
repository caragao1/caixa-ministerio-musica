import crypto from "node:crypto";
import type { Lancamento, Movimento } from "./efi";
import { getJSON, setJSON } from "./store";

export interface Despesa {
  id: string;
  descricao: string;
  valor: number; // positivo
  data: string; // AAAA-MM-DD
}

export const getDespesas = () => getJSON<Despesa[]>("despesas", []);
export const saveDespesas = (d: Despesa[]) => setJSON("despesas", d);

export function newDespesaId(): string {
  return crypto.randomBytes(4).toString("hex");
}

/** Aceita "12,50", "12.50" ou "1.234,56". */
export function parseValor(v: unknown): number | null {
  let s = String(v ?? "").trim().replace(/[R$\s]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) return null;
  return Math.round(n * 100) / 100;
}

export function validData(d: unknown): d is string {
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00-03:00`));
}

/** Desconta as despesas do saldo e as inclui como saídas no extrato dos últimos `dias` dias. */
export async function aplicarDespesas(mv: Movimento, dias = 60): Promise<Movimento> {
  const despesas = await getDespesas();
  const total = despesas.reduce((s, d) => s + d.valor, 0);
  const corte = Date.now() - dias * 86400000;
  const saidas: Lancamento[] = despesas
    .map((d) => ({
      tipo: "saida" as const,
      valor: d.valor,
      horario: new Date(`${d.data}T12:00:00-03:00`).toISOString(),
      descricao: d.descricao,
    }))
    .filter((l) => +new Date(l.horario) >= corte);
  return {
    saldo: Math.round((mv.saldo - total) * 100) / 100,
    lancamentos: [...mv.lancamentos, ...saidas].sort((a, b) => +new Date(b.horario) - +new Date(a.horario)),
  };
}
