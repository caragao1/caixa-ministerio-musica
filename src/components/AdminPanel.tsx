"use client";
import { useEffect, useState } from "react";

interface Member {
  id: string;
  name: string;
  group: number;
  desde: string;
  meses: { month: string; paid: boolean }[];
}
const short = (m: string) => m.slice(5) + "/" + m.slice(2, 4);

export default function AdminPanel() {
  const [members, setMembers] = useState<Member[]>([]);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [group, setGroup] = useState(1);
  const [bulk, setBulk] = useState("");

  async function call(body?: unknown) {
    setErr("");
    const res = await fetch("/api/admin/members", {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await res.json();
    if (!res.ok) return setErr(j.error ?? "Erro.");
    setMembers(j.members);
  }
  useEffect(() => {
    call();
  }, []);

  return (
    <>
      {err && <p className="err">{err}</p>}

      <section className="card">
        <h2>Adicionar membro</h2>
        <div className="inline">
          <input placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} />
          <select value={group} onChange={(e) => setGroup(Number(e.target.value))} style={{ maxWidth: 120 }}>
            {[1, 2, 3].map((g) => (
              <option key={g} value={g}>Grupo {g}</option>
            ))}
          </select>
          <button
            onClick={async () => {
              await call({ action: "add", name, group });
              setName("");
            }}
          >
            Adicionar
          </button>
        </div>
        <label>Ou cole vários (um por linha: Nome, grupo)</label>
        <textarea rows={4} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"Fulano, 1\nCiclana, 2"} />
        <button
          style={{ marginTop: 8 }}
          onClick={async () => {
            await call({ action: "bulk", text: bulk });
            setBulk("");
          }}
        >
          Importar lista
        </button>
      </section>

      <section className="card">
        <h2>Membros ({members.length})</h2>
        <p className="muted" style={{ marginTop: 0 }}>Cada mês devido aparece como etiqueta (• em aberto, ✓ pago); clique para marcar/desmarcar manualmente. O campo de mês define desde quando a pessoa é cobrada.</p>
        {members.length === 0 && <p className="muted">Nenhum membro cadastrado ainda.</p>}
        {members.map((m) => {
          const atraso = m.meses.filter((x) => !x.paid).length;
          return (
            <div className="row" key={m.id} style={{ flexWrap: "wrap" }}>
              <div style={{ minWidth: 140 }}>
                <div>
                  {m.name} {atraso > 0 && <span className="pill bad">{atraso} em aberto</span>}
                </div>
                <div className="muted" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                  {m.meses.length === 0 && <span>Nenhum mês devido ainda</span>}
                  {m.meses.map((x) => (
                    <button
                      key={x.month}
                      className="ghost"
                      title={x.paid ? "Pago — clique para desfazer" : "Em aberto — clique para marcar como pago"}
                      style={{ padding: "2px 8px", fontSize: ".8rem", color: x.paid ? "var(--ok)" : "var(--bad)" }}
                      onClick={() => call({ action: "markPaid", id: m.id, month: x.month, paid: !x.paid })}
                    >
                      {short(x.month)} {x.paid ? "✓" : "•"}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <select
                  value={m.group}
                  style={{ width: 110 }}
                  onChange={(e) => call({ action: "update", id: m.id, group: Number(e.target.value) })}
                >
                  {[1, 2, 3].map((g) => (
                    <option key={g} value={g}>Grupo {g}</option>
                  ))}
                </select>
                <input
                  type="month"
                  title="Cobrar a partir de"
                  value={m.desde}
                  style={{ width: 150 }}
                  onChange={(e) => e.target.value && call({ action: "update", id: m.id, group: m.group, desde: e.target.value })}
                />
                <button
                  className="danger"
                  onClick={() => confirm(`Remover ${m.name}?`) && call({ action: "remove", id: m.id })}
                >
                  Remover
                </button>
              </div>
            </div>
          );
        })}
      </section>
    </>
  );
}
