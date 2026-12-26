import crypto from "node:crypto";
import { cfg } from "./config";
import { consultarCobranca, criarCobranca } from "./efi";
import { currentMonth, groupForMonth, GROUPS } from "./rodizio";
import { getJSON, setJSON } from "./store";

export interface Member {
  id: string;
  name: string;
  group: number; // 1..3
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
}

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

async function markPaid(month: string, memberId: string, info: PaidInfo) {
  const paid = await getPaid(month);
  if (paid[memberId]) return;
  paid[memberId] = info;
  await setJSON(`paid:${month}`, paid);
}

/** Confere cobranças em aberto do mês e marca como pagas as concluídas. */
export async function reconcileMonth(month: string): Promise<void> {
  const members = await getMembers();
  const paid = await getPaid(month);
  for (const m of members) {
    if (paid[m.id]) continue;
    const ch = await getJSON<Charge | null>(`charge:${month}:${m.id}`, null);
    if (!ch) continue;
    try {
      const st = await consultarCobranca(ch.txid);
      if (st.status === "CONCLUIDA") {
        await markPaid(month, m.id, { at: new Date().toISOString(), txid: ch.txid, e2eId: st.e2eId });
      }
    } catch {
      /* tenta de novo na próxima leitura */
    }
  }
}

export async function monthState() {
  const month = currentMonth();
  const group = groupForMonth(month, cfg.baseMonth);
  if (month < cfg.baseMonth) return { month, group, started: false, startsAt: cfg.baseMonth, members: [] as { id: string; name: string; paid: boolean }[] };
  await reconcileMonth(month);
  const members = (await getMembers()).filter((m) => m.group === group);
  const paid = await getPaid(month);
  return {
    month,
    group,
    started: true,
    startsAt: cfg.baseMonth,
    members: members
      .map((m) => ({ id: m.id, name: m.name, paid: Boolean(paid[m.id]) }))
      .sort((a, b) => Number(a.paid) - Number(b.paid) || a.name.localeCompare(b.name, "pt-BR")),
  };
}

/** Cria (ou reaproveita) a cobrança Pix do membro para o mês atual. */
export async function startPayment(memberId: string) {
  const month = currentMonth();
  if (month < cfg.baseMonth) throw new HttpError(400, "O rodízio ainda não começou.");
  const group = groupForMonth(month, cfg.baseMonth);
  const member = (await getMembers()).find((m) => m.id === memberId);
  if (!member) throw new HttpError(404, "Membro não encontrado.");
  if (member.group !== group) throw new HttpError(400, "Este membro não paga neste mês.");
  if ((await getPaid(month))[memberId]) throw new HttpError(409, "Pagamento deste mês já registrado.");

  const key = `charge:${month}:${memberId}`;
  const existing = await getJSON<Charge | null>(key, null);
  if (existing && existing.expiresAt > Date.now() + 60_000) return existing;

  const txid = `CX${month.replace("-", "")}${memberId}${crypto.randomBytes(6).toString("hex")}`;
  const cob = await criarCobranca(txid, Number(cfg.mensalidade).toFixed(2), member.name);
  const charge: Charge = {
    txid,
    pixCopiaECola: cob.pixCopiaECola,
    createdAt: Date.now(),
    expiresAt: Date.now() + cob.expiracao * 1000,
  };
  await setJSON(key, charge);
  await setJSON(`tx:${txid}`, { memberId, month, nome: member.name });
  return charge;
}

export async function paymentStatus(memberId: string): Promise<boolean> {
  const month = currentMonth();
  await reconcileMonth(month);
  return Boolean((await getPaid(month))[memberId]);
}

/** Usado pelo webhook: confirma uma cobrança pelo txid. */
export async function confirmByTxid(txid: string): Promise<boolean> {
  const ref = await getJSON<{ memberId: string; month: string } | null>(`tx:${txid}`, null);
  if (!ref) return false;
  const st = await consultarCobranca(txid); // confirma na EFÍ, não confia no corpo do webhook
  if (st.status !== "CONCLUIDA") return false;
  await markPaid(ref.month, ref.memberId, { at: new Date().toISOString(), txid, e2eId: st.e2eId });
  return true;
}

export async function adminMarkPaid(memberId: string, paid: boolean) {
  const month = currentMonth();
  if (paid) {
    await markPaid(month, memberId, { at: new Date().toISOString(), manual: true });
  } else {
    const all = await getPaid(month);
    delete all[memberId];
    await setJSON(`paid:${month}`, all);
  }
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
