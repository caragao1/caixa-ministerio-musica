"use client";

export default function TopBar({ admin, here }: { admin: boolean; here: "home" | "admin" }) {
  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/login";
  }
  return (
    <div className="top">
      <h1>🎵 Caixa do Ministério de Música</h1>
      <div style={{ display: "flex", gap: 8 }}>
        {admin && (
          <a className="btn ghost" href={here === "admin" ? "/" : "/admin"}>
            {here === "admin" ? "Início" : "Admin"}
          </a>
        )}
        <button className="ghost" onClick={logout}>Sair</button>
      </div>
    </div>
  );
}
