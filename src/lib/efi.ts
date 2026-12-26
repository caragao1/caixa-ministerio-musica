import https from "node:https";
import { cfg } from "./config";
import { getJSON, setJSON } from "./store";

/**
 * Cliente mínimo da API Pix da EFÍ (mTLS + OAuth client_credentials).
 * Escopos necessários na aplicação EFÍ:
 *   pix.read, cob.read, cob.write
 * (nenhum deles permite enviar dinheiro)
 */

export interface Lancamento {
  tipo: "entrada" | "saida";
  valor: number;
  horario: string; // ISO
  descricao: string;
}

export interface Cobranca {
  txid: string;
  status: string; // ATIVA | CONCLUIDA | ...
  pixCopiaECola: string;
  expiracao: number;
}

let agent: https.Agent | null = null;
let tokenCache: { value: string; exp: number } | null = null;

function base() {
  return cfg.sandbox ? "pix-h.api.efipay.com.br" : "pix.api.efipay.com.br";
}

function getAgent(): https.Agent {
  if (agent) return agent;
  const b64 = process.env.EFI_CERT_BASE64;
  if (!b64) throw new Error("EFI_CERT_BASE64 não configurado.");
  agent = new https.Agent({
    pfx: Buffer.from(b64, "base64"),
    passphrase: process.env.EFI_CERT_PASSPHRASE ?? "",
  });
  return agent;
}

function raw(
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: unknown,
): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = https.request(
      {
        host: base(),
        path,
        method,
        agent: getAgent(),
        headers: {
          ...headers,
          ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let data: any = text;
          try {
            data = text ? JSON.parse(text) : null;
          } catch {
            /* mantém texto */
          }
          resolve({ status: res.statusCode ?? 0, data });
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(20000, () => req.destroy(new Error("Timeout na API da EFÍ")));
    if (payload) req.write(payload);
    req.end();
  });
}

async function accessToken(): Promise<string> {
  if (tokenCache && tokenCache.exp > Date.now() + 30_000) return tokenCache.value;
  const id = process.env.EFI_CLIENT_ID;
  const secret = process.env.EFI_CLIENT_SECRET;
  if (!id || !secret) throw new Error("EFI_CLIENT_ID/EFI_CLIENT_SECRET não configurados.");
  const basic = Buffer.from(`${id}:${secret}`).toString("base64");
  const r = await raw("POST", "/oauth/token", { Authorization: `Basic ${basic}` }, { grant_type: "client_credentials" });
  if (r.status !== 200) throw new Error(`EFÍ OAuth falhou (${r.status})`);
  tokenCache = { value: r.data.access_token, exp: Date.now() + r.data.expires_in * 1000 };
  return tokenCache.value;
}

async function api(method: string, path: string, body?: unknown) {
  const t = await accessToken();
  const r = await raw(method, path, { Authorization: `Bearer ${t}` }, body);
  return r;
}

function firstArray(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    for (const v of Object.values(data)) if (Array.isArray(v)) return v;
  }
  return [];
}

// ---------------------------------------------------------------- Movimento do ministério
// A conta EFÍ é compartilhada com outros usos. Consideramos "do ministério" apenas os Pix RECEBIDOS que:
//  (a) foram gerados por este site (txid no formato CX + AAAAMM + 20 hex), ou
//  (b) têm a palavra-chave (padrão "ministerio") na mensagem do pagador, ignorando acento e maiúsculas.
const TXID_APP = /^CX\d{6}[0-9a-f]{20}$/;

function norm(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function palavraChave(): string {
  return norm(process.env.EFI_PALAVRA_CHAVE ?? "ministerio");
}

/** Data a partir da qual os recebimentos entram no saldo (AAAA-MM-DD). */
function saldoDesde(): Date {
  return new Date(`${process.env.SALDO_DESDE ?? `${cfg.baseMonth}-01`}T00:00:00-03:00`);
}

export interface Movimento {
  saldo: number;
  lancamentos: Lancamento[]; // últimos `dias` dias, mais recentes primeiro
}

function mockMovimento(): Movimento {
  const d = (dias: number) => new Date(Date.now() - dias * 86400000).toISOString();
  const lancamentos: Lancamento[] = [
    { tipo: "entrada", valor: 30, horario: d(1), descricao: "Mensalidade — Membro Exemplo A" },
    { tipo: "entrada", valor: 30, horario: d(2), descricao: "Mensalidade — Membro Exemplo B" },
    { tipo: "entrada", valor: 50, horario: d(5), descricao: "Oferta (ministério)" },
  ];
  return { saldo: lancamentos.reduce((s, l) => s + l.valor, 0), lancamentos };
}

let cache: { exp: number; v: Movimento } | null = null;

export async function movimento(dias = 60): Promise<Movimento> {
  if (cfg.mock) return mockMovimento();
  if (cache && cache.exp > Date.now()) return cache.v;

  const fim = new Date();
  const desde = saldoDesde();
  const chave = palavraChave();
  const todos: Lancamento[] = [];

  // janelas de até 30 dias, para não depender de limite de intervalo da API
  for (let ini = desde.getTime(); ini < fim.getTime(); ini += 30 * 86400000) {
    const a = new Date(ini);
    const b = new Date(Math.min(ini + 30 * 86400000, fim.getTime()));
    const qs = `inicio=${encodeURIComponent(a.toISOString())}&fim=${encodeURIComponent(b.toISOString())}`;
    for (let pagina = 0; pagina < 50; pagina++) {
      const r = await api("GET", `/v2/pix?${qs}&paginacao.paginaAtual=${pagina}`);
      if (r.status !== 200) throw new Error(`Pix recebidos EFÍ falhou (${r.status})`);
      for (const p of r.data.pix ?? []) {
        const doApp = typeof p.txid === "string" && TXID_APP.test(p.txid);
        const info = String(p.infoPagador ?? "");
        const porPalavra = norm(info).includes(chave);
        if (!doApp && !porPalavra) continue;

        const devolvido = (p.devolucoes ?? [])
          .filter((x: any) => x.status === "DEVOLVIDO")
          .reduce((s: number, x: any) => s + Number(x.valor), 0);
        const valor = Number(p.valor) - devolvido;
        if (valor <= 0) continue;

        let descricao = info || "Pix recebido (ministério)";
        if (doApp) {
          const quem = await getJSON<{ nome?: string } | null>(`tx:${p.txid}`, null);
          descricao = quem?.nome ? `Mensalidade — ${quem.nome}` : "Mensalidade";
        }
        todos.push({ tipo: "entrada", valor, horario: p.horario, descricao });
      }
      const total = r.data.parametros?.paginacao?.quantidadeDePaginas ?? 1;
      if (pagina + 1 >= total) break;
    }
  }

  todos.sort((a, b) => +new Date(b.horario) - +new Date(a.horario));
  const corte = Date.now() - dias * 86400000;
  const v: Movimento = {
    saldo: Math.round(todos.reduce((s, l) => s + l.valor, 0) * 100) / 100,
    lancamentos: todos.filter((l) => +new Date(l.horario) >= corte),
  };
  cache = { exp: Date.now() + 45_000, v };
  return v;
}

// ---------------------------------------------------------------- Cobranças
export async function criarCobranca(txid: string, valor: string, nome: string, expiracao = 3600): Promise<Cobranca> {
  if (cfg.mock) {
    await setJSON(`mock:${txid}`, { criada: Date.now() });
    return { txid, status: "ATIVA", expiracao, pixCopiaECola: `00020126MOCK${txid}5204000053039865406${valor}5802BR6304ABCD` };
  }
  const chave = process.env.EFI_PIX_KEY;
  if (!chave) throw new Error("EFI_PIX_KEY não configurado.");
  const r = await api("PUT", `/v2/cob/${txid}`, {
    calendario: { expiracao },
    valor: { original: valor },
    chave,
    solicitacaoPagador: `Mensalidade ministério de música — ${nome}`.slice(0, 140),
  });
  if (r.status !== 201) throw new Error(`Criar cobrança EFÍ falhou (${r.status})`);
  return { txid, status: r.data.status, pixCopiaECola: r.data.pixCopiaECola, expiracao };
}

export async function consultarCobranca(txid: string): Promise<{ status: string; e2eId?: string }> {
  if (cfg.mock) {
    const m = await getJSON<{ criada: number } | null>(`mock:${txid}`, null);
    const paga = m && Date.now() - m.criada > 8000;
    return { status: paga ? "CONCLUIDA" : "ATIVA", e2eId: paga ? `E2E${txid}` : undefined };
  }
  const r = await api("GET", `/v2/cob/${txid}`);
  if (r.status !== 200) throw new Error(`Consultar cobrança EFÍ falhou (${r.status})`);
  return { status: r.data.status, e2eId: r.data.pix?.[0]?.endToEndId };
}
