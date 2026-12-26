"use client";
import { useEffect, useState } from "react";

interface Despesa {
  id: string;
  descricao: string;
  valor: number;
  data: string;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export default function DespesasPanel() {
  const [lista, setLista] = useState<Despesa[]>([]);
  const [err, setErr] = useState("");
  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState("");
  const [data, setData] = useState(hoje());

  async function call(body?: unknown) {
    setErr("");
    const res = await fetch("/api/admin/despesas", {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await res.json();
    if (!res.ok) {
      setErr(j.error ?? "Erro.");
      return false;
    }
    setLista(j.despesas);
    return true;
  }
  useEffect(() => {
    call();
  }, []);

  const total = lista.reduce((s, d) => s + d.valor, 0);

  return (
    <section className="card">
      <h2>Despesas (descontadas do saldo)</h2>
      <label>Descrição</label>
      <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: cabos, palhetas" />
      <div className="inline" style={{ marginTop: 8 }}>
        <input value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Valor (ex.: 45,90)" inputMode="decimal" />
        <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
        <button
          onClick={async () => {
            if (await call({ action: "add", descricao, valor, data })) {
              setDescricao("");
              setValor("");
            }
          }}
        >
          Lançar
        </button>
      </div>
      {err && <p className="err">{err}</p>}

      <p className="muted">
        {lista.length} despesa(s) — total {brl(total)}
      </p>
      {lista.map((d) => (
        <div className="row" key={d.id}>
          <div>
            <div>{d.descricao}</div>
            <div className="muted">{d.data.split("-").reverse().join("/")}</div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className="tx out">− {brl(d.valor)}</span>
            <button
              className="danger"
              onClick={() => confirm(`Remover "${d.descricao}"?`) && call({ action: "remove", id: d.id })}
            >
              Remover
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
