import { redirect } from "next/navigation";
import AdminPanel from "@/components/AdminPanel";
import DespesasPanel from "@/components/DespesasPanel";
import TopBar from "@/components/TopBar";
import { getRole } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Admin() {
  const role = await getRole();
  if (!role) redirect("/login");
  if (role !== "admin") redirect("/");
  return (
    <main className="wrap">
      <TopBar admin here="admin" />
      <DespesasPanel />
      <AdminPanel />
    </main>
  );
}
