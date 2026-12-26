import fs from "node:fs";
import path from "node:path";

/**
 * Armazenamento chave -> JSON.
 * Produção: Upstash Redis (REST). Desenvolvimento: arquivo local em .data/ (ignorado pelo git).
 */
// A integração da Vercel cria KV_REST_API_*; o painel da Upstash usa UPSTASH_REDIS_REST_*.
const url = () => process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const token = () => process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;

const FILE = path.join(process.cwd(), ".data", "store.json");

function readFile(): Record<string, unknown> {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
}

async function redis(cmd: unknown[]): Promise<unknown> {
  const res = await fetch(url()!, {
    method: "POST",
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  const j = (await res.json()) as { result?: unknown; error?: string };
  if (j.error) throw new Error(`Redis: ${j.error}`);
  return j.result;
}

export async function getJSON<T>(key: string, fallback: T): Promise<T> {
  if (url() && token()) {
    const r = (await redis(["GET", key])) as string | null;
    return r ? (JSON.parse(r) as T) : fallback;
  }
  const all = readFile();
  return (all[key] as T) ?? fallback;
}

export async function setJSON(key: string, value: unknown): Promise<void> {
  if (url() && token()) {
    await redis(["SET", key, JSON.stringify(value)]);
    return;
  }
  if (process.env.VERCEL) {
    throw new Error("Configure UPSTASH_REDIS_REST_URL/TOKEN (ou KV_REST_API_URL/TOKEN).");
  }
  const all = readFile();
  all[key] = value;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(all, null, 2));
}
