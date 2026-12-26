"use client";
import { useEffect, useState } from "react";

interface Member {
  id: string;
  name: string;
  group: number;
}

export default function AdminPanel() {
  const [members, setMembers] = useState<Member[]>([]);
  const [paid, setPaid] = useState<string[]>([]);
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
    setPaid(j.paid);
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
        {members.length === 0 && <p className="muted">Nenhum membro cadastrado ainda.</p>}
        {members.map((m) => {
          const isPaid = paid.includes(m.id);
          return (
            <div className="row" key={m.id} style={{ flexWrap: "wrap" }}>
              <span style={{ minWidth: 120 }}>{m.name}</span>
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
                <button className="ghost" onClick={() => call({ action: "markPaid", id: m.id, paid: !isPaid })}>
                  {isPaid ? "Desfazer pago" : "Marcar pago (mês)"}
                </button>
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
