import crypto from "node:crypto";
import { cfg } from "./config";
import { consultarCobranca, criarCobranca } from "./efi";
import { currentMonth, groupForMonth, GROUPS, monthsBetween } from "./rodizio";
import { getJSON, setJSON } from "./store";

export interface Member {
  id: string;
  name: string;
  group: number; // 1..3
  /** Primeiro mês (AAAA-MM) em que o membro passa a ser cobrado. Padrão: início do rodízio. */
  desde?: string;
}
export interface PaidInfo {
  at: string;
  txid?: string;
  e2eId?: string;
  manual?: boolean;
}
export interface Charge {
  txid: string;
  pixCopiaECola: string;
  createdAt: number;
  expiresAt: number;
  /** Meses de mensalidade quitados por este Pix. */
  months: string[];
  valor: string;
  settled?: boolean;
}
export type Status = "pago" | "a_pagar" | "atrasado";

export const getMembers = () => getJSON<Member[]>("members", []);
export const saveMembers = (m: Member[]) => setJSON("members", m);
export const getPaid = (month: string) => getJSON<Record<string, PaidInfo>>(`paid:${month}`, {});

export function newMemberId(): string {
  return crypto.randomBytes(4).toString("hex");
}

export function normalizeGroup(g: unknown): number | null {
  const n = Number(g);
  return Number.isInteger(n) && n >= 1 && n <= GROUPS ? n : null;
}

/** Mês de início padrão de um membro novo: o início do rodízio, ou o mês atual se já começou. */
export function defaultDesde(): string {
  const now = currentMonth();
  return now < cfg.baseMonth ? cfg.baseMonth : now;
}

/** Meses em que o membro deve pagar, do início da cobrança dele até o mês atual (inclusive). */
export function dueMonths(m: Member, current: string): string[] {
  const start = (m.desde ?? cfg.baseMonth) > cfg.baseMonth ? (m.desde as string) : cfg.baseMonth;
  if (current < start) return [];
  return monthsBetween(start, current).filter((x) => groupForMonth(x, cfg.baseMonth) === m.group);
}

type PaidMaps = Record<string, Record<string, PaidInfo>>;

async function loadPaid(current: string): Promise<PaidMaps> {
  if (current < cfg.baseMonth) return {};
  const months = monthsBetween(cfg.baseMonth, current);
  const entries = await Promise.all(months.map(async (m) => [m, await getPaid(m)] as const));
  return Object.fromEntries(entries);
}

function pendencias(m: Member, current: string, paid: PaidMaps): string[] {
  return dueMonths(m, current).filter((x) => !paid[x]?.[m.id]);
}

async function markPaid(month: string, memberId: string, info: PaidInfo) {
  const paid = await getPaid(month);
  if (paid[memberId]) return;
  paid[memberId] = info;
  await setJSON(`paid:${month}`, paid);
}

/** Confere as cobranças em aberto e marca como pagos os meses das concluídas. */
export async function reconcile(): Promise<void> {
  for (const m of await getMembers()) {
    const key = `charge:${m.id}`;
    const ch = await getJSON<Charge | null>(key, null);
    if (!ch || ch.settled || Date.now() > ch.expiresAt + 10 * 60_000) continue;
    try {
      const st = await consultarCobranca(ch.txid);
      if (st.status === "CONCLUIDA") {
        for (const month of ch.months) {
          await markPaid(month, m.id, { at: new Date().toISOString(), txid: ch.txid, e2eId: st.e2eId });
        }
        await setJSON(key, { ...ch, settled: true });
      }
    } catch {
      /* tenta de novo na próxima leitura */
    }
  }
}

export interface Item {
  id: string;
  name: string;
  status: Status;
  meses: number; // mensalidades em aberto
  valor: string; // total em aberto (ex.: "60.00")
}

const total = (n: number) => (n * Number(cfg.mensalidade)).toFixed(2);

export async function monthState() {
  const month = currentMonth();
  const group = groupForMonth(month, cfg.baseMonth);
  if (month < cfg.baseMonth) {
    return { month, group, started: false, startsAt: cfg.baseMonth, items: [] as Item[] };
  }
  await reconcile();
  const paid = await loadPaid(month);
  const items: Item[] = [];
  for (const m of await getMembers()) {
    const pend = pendencias(m, month, paid);
    if (pend.length === 0 && m.group !== group) continue;
    const status: Status = pend.length === 0 ? "pago" : pend.some((x) => x < month) ? "atrasado" : "a_pagar";
    items.push({ id: m.id, name: m.name, status, meses: pend.length, valor: total(pend.length) });
  }
  const ordem: Record<Status, number> = { atrasado: 0, a_pagar: 1, pago: 2 };
  items.sort((a, b) => ordem[a.status] - ordem[b.status] || a.name.localeCompare(b.name, "pt-BR"));
  return { month, group, started: true, startsAt: cfg.baseMonth, items };
}

/** Cria (ou reaproveita) a cobrança Pix com todas as mensalidades em aberto do membro. */
export async function startPayment(memberId: string) {
  const month = currentMonth();
  if (month < cfg.baseMonth) throw new HttpError(400, "O rodízio ainda não começou.");
  const member = (await getMembers()).find((m) => m.id === memberId);
  if (!member) throw new HttpError(404, "Membro não encontrado.");
  await reconcile();
  const pend = pendencias(member, month, await loadPaid(month));
  if (pend.length === 0) throw new HttpError(409, "Não há mensalidade em aberto para este membro.");

  const key = `charge:${memberId}`;
  const existing = await getJSON<Charge | null>(key, null);
  if (existing && !existing.settled && existing.expiresAt > Date.now() + 60_000 && existing.months.join() === pend.join()) {
    return existing;
  }

  const valor = total(pend.length);
  const txid = `CX${month.replace("-", "")}${memberId}${crypto.randomBytes(6).toString("hex")}`;
  const cob = await criarCobranca(txid, valor, member.name);
  const charge: Charge = {
    txid,
    pixCopiaECola: cob.pixCopiaECola,
    createdAt: Date.now(),
    expiresAt: Date.now() + cob.expiracao * 1000,
    months: pend,
    valor,
  };
  await setJSON(key, charge);
  await setJSON(`tx:${txid}`, { memberId, months: pend, nome: member.name });
  return charge;
}

/** true quando o membro não tem mais nada em aberto. */
export async function paymentStatus(memberId: string): Promise<boolean> {
  const month = currentMonth();
  await reconcile();
  const member = (await getMembers()).find((m) => m.id === memberId);
  if (!member) return false;
  return pendencias(member, month, await loadPaid(month)).length === 0;
}

/** Usado pelo webhook: confirma uma cobrança pelo txid. */
export async function confirmByTxid(txid: string): Promise<boolean> {
  const ref = await getJSON<{ memberId: string; months?: string[]; month?: string } | null>(`tx:${txid}`, null);
  if (!ref) return false;
  const st = await consultarCobranca(txid); // confirma na EFÍ, não confia no corpo do webhook
  if (st.status !== "CONCLUIDA") return false;
  for (const month of ref.months ?? (ref.month ? [ref.month] : [])) {
    await markPaid(month, ref.memberId, { at: new Date().toISOString(), txid, e2eId: st.e2eId });
  }
  const key = `charge:${ref.memberId}`;
  const ch = await getJSON<Charge | null>(key, null);
  if (ch && ch.txid === txid) await setJSON(key, { ...ch, settled: true });
  return true;
}

export async function adminMarkPaid(memberId: string, month: string, paid: boolean) {
  if (paid) {
    await markPaid(month, memberId, { at: new Date().toISOString(), manual: true });
  } else {
    const all = await getPaid(month);
    delete all[memberId];
    await setJSON(`paid:${month}`, all);
  }
}

/** Visão do admin: cada membro com seus meses devidos e se estão pagos. */
export async function adminOverview() {
  const month = currentMonth();
  const paid = await loadPaid(month);
  const members = (await getMembers()).map((m) => ({
    ...m,
    desde: m.desde ?? cfg.baseMonth,
    meses: dueMonths(m, month).map((x) => ({ month: x, paid: Boolean(paid[x]?.[m.id]) })),
  }));
  return { members, month, group: groupForMonth(month, cfg.baseMonth), started: month >= cfg.baseMonth };
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
