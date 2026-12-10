import { redirect } from "next/navigation";
import { ComingSoon } from "@/components/coming-soon";
import { canSeeFinance, getClinicContext } from "@/lib/clinic";

export const metadata = { title: "Financeiro" };

export default async function FinancePage() {
  const ctx = await getClinicContext();
  if (!canSeeFinance(ctx.role)) redirect("/");
  return (
    <ComingSoon
      title="Financeiro"
      phase="Etapa 4"
      items={["Entradas, saídas fixas e pontuais", "Repasses por profissional com percentual", "Filtros semanal, mensal e por período", "Relatórios com gráficos e exportação"]}
    />
  );
}
