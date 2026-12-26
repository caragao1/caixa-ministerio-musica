"use client";
import { useEffect, useRef, useState } from "react";

type Status = "pago" | "a_pagar" | "atrasado";
interface Item {
  id: string;
  name: string;
  status: Status;
  meses: number;
  valor: string;
}
interface Charge {
  pixCopiaECola: string;
  qr: string;
}

const brl = (v: string | number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function PayList({ items }: { items: Item[] }) {
  const [active, setActive] = useState<Item | null>(null);
  const [charge, setCharge] = useState<Charge | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  function stop() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }
  useEffect(() => stop, []);

  async function pay(it: Item) {
    stop();
    setActive(it);
    setCharge(null);
    setErr("");
    setLoading(true);
    const res = await fetch("/api/cobranca", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: it.id }),
    });
    const j = await res.json();
    setLoading(false);
    if (!res.ok) return setErr(j.error ?? "Não foi possível gerar o Pix.");
    setCharge(j);
    timer.current = setInterval(async () => {
      const r = await fetch(`/api/cobranca/status?memberId=${it.id}`, { cache: "no-store" });
      if (r.ok && (await r.json()).paid) {
        stop();
        window.location.reload();
      }
    }, 4000);
  }

  async function copy() {
    if (!charge) return;
    await navigator.clipboard.writeText(charge.pixCopiaECola);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      {items.length === 0 && <p className="muted">Nenhum membro cadastrado neste grupo.</p>}
      {items.map((it) => (
        <div className="row" key={it.id}>
          <div>
            <div>{it.name}</div>
            {it.status === "atrasado" && (
              <div className="muted">
                {it.meses} {it.meses === 1 ? "mensalidade em atraso" : "mensalidades acumuladas"}
              </div>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {it.status === "pago" && <span className="pill ok">Pago ✓</span>}
            {it.status === "atrasado" && <span className="pill bad">Atrasado</span>}
            {it.status !== "pago" && (
              <button onClick={() => pay(it)} disabled={loading}>
                Pagar {brl(it.valor)}
              </button>
            )}
          </div>
        </div>
      ))}

      {active && (
        <div className="card pay" style={{ marginTop: 16, border: "1px solid var(--line)" }}>
          <h2>
            Pix — {active.name} — {brl(active.valor)}
          </h2>
          {loading && <p className="muted">Gerando cobrança…</p>}
          {err && <p className="err">{err}</p>}
          {charge && (
            <>
              <img src={charge.qr} alt="QR Code Pix" />
              <code>{charge.pixCopiaECola}</code>
              <button onClick={copy}>{copied ? "Copiado!" : "Copiar código Pix"}</button>{" "}
              <button className="ghost" onClick={() => { stop(); setActive(null); setCharge(null); }}>Fechar</button>
              <p className="muted">Aguardando o pagamento… esta tela atualiza sozinha.</p>
            </>
          )}
          {!charge && !loading && (
            <button className="ghost" onClick={() => setActive(null)}>Fechar</button>
          )}
        </div>
      )}
    </>
  );
}
