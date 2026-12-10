import { cookies } from "next/headers";
import { Sidebar, SIDEBAR_COOKIE } from "@/components/sidebar";
import { getClinicContext, canSeeFinance } from "@/lib/clinic";
import { ROLE_LABEL } from "@/lib/types";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await getClinicContext();
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === "1";
  return (
    <div className="flex min-h-screen flex-col gap-4 p-4 md:flex-row">
      <Sidebar
        initialCollapsed={collapsed}
        clinicName={ctx.clinicName}
        userName={ctx.userName}
        roleLabel={ROLE_LABEL[ctx.role]}
        showFinance={canSeeFinance(ctx.role)}
      />
      <main className="flex min-w-0 flex-1 flex-col gap-5 rounded-[28px] bg-surface p-5 md:p-7">{children}</main>
    </div>
  );
}
