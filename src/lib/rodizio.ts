export const GROUPS = 3;

/** Mês atual (AAAA-MM) no fuso de São Paulo. */
export function currentMonth(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).format(d);
}

function monthIndex(m: string): number {
  const [y, mo] = m.split("-").map(Number);
  return y * 12 + (mo - 1);
}

/** Grupo (1..3) que paga no mês informado. O grupo 1 paga no mês-base. */
export function groupForMonth(month: string, base: string): number {
  const diff = monthIndex(month) - monthIndex(base);
  return (((diff % GROUPS) + GROUPS) % GROUPS) + 1;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const nome = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("pt-BR", {
    month: "long",
    timeZone: "UTC",
  });
  return `${nome} de ${y}`;
}

export function addMonth(month: string, n = 1): string {
  const idx = monthIndex(month) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** Lista de meses de `a` até `b`, inclusive. */
export function monthsBetween(a: string, b: string): string[] {
  const out: string[] = [];
  for (let m = a; m <= b; m = addMonth(m)) out.push(m);
  return out;
}

export const validMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
