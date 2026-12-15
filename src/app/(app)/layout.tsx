import { cookies } from "next/headers";
import { Sidebar, SIDEBAR_COOKIE } from "@/components/sidebar";
import { getClinicContext } from "@/lib/clinic";
import { loadAlerts, weekLabel } from "@/lib/alerts";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/types";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await getClinicContext();
  const supabase = await createClient();
  const [collapsed, alerts, clinic] = await Promise.all([
    cookies().then((c) => c.get(SIDEBAR_COOKIE)?.value === "1"),
    loadAlerts(ctx),
    supabase.from("clinics").select("logo_url").eq("id", ctx.clinicId).maybeSingle(),
  ]);
  return (
    <div className="flex min-h-screen flex-col gap-4 p-4 md:flex-row md:items-start">
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <Sidebar
        initialCollapsed={collapsed}
        clinicName={ctx.clinicName}
        logoUrl={clinic.data?.logo_url ?? null}
        userName={ctx.userName}
        roleLabel={ROLE_LABEL[ctx.role]}
        menus={ctx.menus}
        alerts={alerts}
        weekLabel={weekLabel(todayISO())}
      />
      <main id="conteudo" tabIndex={-1} className="flex min-h-[calc(100vh-2rem)] min-w-0 flex-1 flex-col gap-5 rounded-[28px] bg-surface p-5 outline-none md:p-7">
        {children}
      </main>
    </div>
  );
}
