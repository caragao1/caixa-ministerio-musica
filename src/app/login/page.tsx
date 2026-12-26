"use client";
import { useState } from "react";

export default function Login() {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const f = new FormData(e.currentTarget);
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: f.get("user"), password: f.get("password") }),
    });
    const j = await res.json();
    if (res.ok) window.location.href = j.role === "admin" ? "/admin" : "/";
    else {
      setErr(j.error ?? "Erro ao entrar.");
      setBusy(false);
    }
  }

  return (
    <main className="wrap">
      <form className="card login" onSubmit={submit}>
        <h1 style={{ marginTop: 0, fontSize: "1.2rem" }}>🎵 Caixa do Ministério</h1>
        <label htmlFor="user">Usuário</label>
        <input id="user" name="user" autoComplete="username" required />
        <label htmlFor="password">Senha</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
        {err && <div className="err">{err}</div>}
        <button style={{ marginTop: 16, width: "100%" }} disabled={busy}>
          {busy ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}
