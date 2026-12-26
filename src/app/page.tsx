import { redirect } from "next/navigation";
import PayList from "@/components/PayList";
import TopBar from "@/components/TopBar";
import { brl, cfg } from "@/lib/config";
import { aplicarDespesas } from "@/lib/despesas";
import { movimento, type Lancamento } from "@/lib/efi";
import { monthState } from "@/lib/payments";
import { monthLabel } from "@/lib/rodizio";
import { getRole } from "@/lib/session";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>): Promise<{ ok: true; v: T } | { ok: false }> {
  try {
    return { ok: true, v: await fn() };
  } catch (e) {
    console.error(e);
    return { ok: false };
  }
}

export default async function Home() {
  const role = await getRole();
  if (!role) redirect("/login");

  const [mv, st] = await Promise.all([safe(async () => aplicarDespesas(await movimento(60))), safe(monthState)]);
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

  return (
    <main className="wrap">
      <TopBar admin={role === "admin"} here="home" />

      <section className="card">
        <h2>Saldo do ministério</h2>
        {mv.ok ? <div className="saldo">{brl(mv.v.saldo)}</div> : <p className="err">Não foi possível consultar o saldo.</p>}
      </section>

      <section className="card">
        <h2>
          {st.ok && st.v.started ? `Pagamentos de ${monthLabel(st.v.month)} — Grupo ${st.v.group}` : "Pagamentos do mês"}
        </h2>
        {st.ok && !st.v.started ? (
          <p className="muted" style={{ margin: 0 }}>
            O rodízio começa em {monthLabel(st.v.startsAt)}, com o Grupo 1.
          </p>
        ) : st.ok ? (
          <>
            <p className="muted" style={{ marginTop: 0 }}>
              Selecione seu nome e pague via Pix. Mensalidade de {brl(cfg.mensalidade)}; quem está atrasado paga o total acumulado.
            </p>
            <PayList items={st.v.items} />
          </>
        ) : (
          <p className="err">Não foi possível carregar a lista do mês.</p>
        )}
      </section>

      <section className="card">
        <h2>Extrato (últimos 60 dias)</h2>
        {!mv.ok && <p className="err">Não foi possível carregar o extrato.</p>}
        {mv.ok && mv.v.lancamentos.length === 0 && <p className="muted">Sem movimentações no período.</p>}
        {mv.ok &&
          mv.v.lancamentos.map((l: Lancamento, i: number) => (
            <div className="row" key={i}>
              <div>
                <div>{l.descricao}</div>
                <div className="muted">{fmt(l.horario)}</div>
              </div>
              <div className={`tx ${l.tipo === "entrada" ? "in" : "out"}`}>
                {l.tipo === "entrada" ? "+" : "−"} {brl(l.valor)}
              </div>
            </div>
          ))}
      </section>
    </main>
  );
}
