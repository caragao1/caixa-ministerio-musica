import https from "node:https";
import { cfg } from "./config";
import { getJSON, setJSON } from "./store";

/**
 * Cliente mínimo da API Pix da EFÍ (mTLS + OAuth client_credentials).
 * Escopos necessários na aplicação EFÍ:
 *   gn.balance.read, pix.read, gn.pix.send.read, cob.read, cob.write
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

// ---------------------------------------------------------------- MOCK
function mockLancamentos(): Lancamento[] {
  const d = (dias: number) => new Date(Date.now() - dias * 86400000).toISOString();
  return [
    { tipo: "entrada", valor: 30, horario: d(1), descricao: "Mensalidade — Membro Exemplo A" },
    { tipo: "entrada", valor: 30, horario: d(2), descricao: "Mensalidade — Membro Exemplo B" },
    { tipo: "saida", valor: 120, horario: d(4), descricao: "Compra de cabos e palhetas" },
    { tipo: "entrada", valor: 30, horario: d(9), descricao: "Mensalidade — Membro Exemplo C" },
    { tipo: "saida", valor: 45.9, horario: d(12), descricao: "Impressão de partituras" },
  ];
}

// ---------------------------------------------------------------- API
export async function saldo(): Promise<number> {
  if (cfg.mock) return 1234.56;
  const r = await api("GET", "/v2/gn/saldo?bloqueios=false");
  if (r.status !== 200) throw new Error(`Saldo EFÍ falhou (${r.status})`);
  return Number(r.data.saldo);
}

export async function extrato(dias = 60): Promise<Lancamento[]> {
  if (cfg.mock) return mockLancamentos();
  const fim = new Date();
  const inicio = new Date(Date.now() - dias * 86400000);
  const qs = `inicio=${encodeURIComponent(inicio.toISOString())}&fim=${encodeURIComponent(fim.toISOString())}`;
  const out: Lancamento[] = [];

  // Recebidos (paginado)
  for (let pagina = 0; pagina < 20; pagina++) {
    const r = await api("GET", `/v2/pix?${qs}&paginacao.paginaAtual=${pagina}`);
    if (r.status !== 200) throw new Error(`Pix recebidos EFÍ falhou (${r.status})`);
    for (const p of r.data.pix ?? []) {
      const quem = p.txid ? await getJSON<{ nome?: string } | null>(`tx:${p.txid}`, null) : null;
      out.push({
        tipo: "entrada",
        valor: Number(p.valor),
        horario: p.horario,
        descricao: quem?.nome ? `Mensalidade — ${quem.nome}` : p.infoPagador || "Pix recebido",
      });
    }
    const total = r.data.parametros?.paginacao?.quantidadeDePaginas ?? 1;
    if (pagina + 1 >= total) break;
  }

  // Enviados
  const e = await api("GET", `/v2/gn/pix/enviados?${qs}`);
  if (e.status === 200) {
    for (const p of firstArray(e.data)) {
      if (p.status && p.status !== "REALIZADO") continue;
      out.push({
        tipo: "saida",
        valor: Number(p.valor),
        horario: p.horario?.liquidacao ?? p.horario?.solicitacao ?? p.horario,
        descricao: p.favorecido?.identificacao?.nome || p.infoPagador || "Pix enviado",
      });
    }
  }

  return out.sort((a, b) => +new Date(b.horario) - +new Date(a.horario));
}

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
