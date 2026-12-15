import Link from "next/link";
import type { Metadata } from "next";
import { can, requireMenu } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadForms } from "@/lib/forms";
import { fmtDate, fmtTime, initials } from "@/lib/format";
import { SPECIALTY_LABEL, type Menu, type OpeningHours, type Role, type Specialty, type TemplateField } from "@/lib/types";
import { addRoom, toggleRoom } from "./actions";
import { ClinicForm } from "./clinic-form";
import { FormsEditor } from "./forms-editor";
import { UsersPanel, type PanelUser } from "./users-panel";

export const metadata: Metadata = { title: "Configurações" };

type Tab = "clinica" | "profissionais" | "salas" | "formularios" | "acessos";

export default async function SettingsPage({ searchParams }: PageProps<"/configuracoes">) {
  const ctx = await requireMenu("config");
  const sp = await searchParams;
  const isAdmin = ctx.role === "admin";
  const tabs: [Tab, string][] = [
    ["clinica", "Dados da clínica"],
    ["profissionais", "Profissionais"],
    ["salas", "Salas"],
    ["formularios", "Formulários de prontuário"],
    ...(isAdmin ? ([["acessos", "Equipe e acessos"]] as [Tab, string][]) : []),
  ];
  const tab: Tab = tabs.some(([t]) => t === sp.aba) ? (sp.aba as Tab) : "clinica";
  const supabase = await createClient();

  return (
    <>
      <header className="flex flex-col gap-1">
        <span className="text-[13px] text-muted">{ctx.clinicName}</span>
        <h1 className="text-3xl font-light tracking-tight">Configurações</h1>
      </header>
      <nav aria-label="Seções" className="flex flex-wrap gap-1 self-start rounded-full border border-line bg-white p-1">
        {tabs.map(([t, l]) => (
          <Link key={t} href={`/configuracoes?aba=${t}`} aria-current={tab === t ? "page" : undefined} className={`flex min-h-11 items-center rounded-full px-4 text-[13px] font-semibold ${tab === t ? "bg-ink text-white" : "text-body hover:bg-surface"}`}>
            {l}
          </Link>
        ))}
      </nav>
      {tab === "clinica" && <ClinicTab clinicId={ctx.clinicId} />}
      {tab === "profissionais" && <ProsTab clinicId={ctx.clinicId} canEquipe={can(ctx, "equipe")} />}
      {tab === "salas" && <RoomsTab clinicId={ctx.clinicId} />}
      {tab === "formularios" && <FormsTab clinicId={ctx.clinicId} />}
      {tab === "acessos" && isAdmin && <AccessTab clinicId={ctx.clinicId} me={ctx.userId} />}
    </>
  );

  async function ClinicTab({ clinicId }: { clinicId: string }) {
    const { data: c } = await supabase.from("clinics").select("name, tagline, unit_name, cnpj, phone, email, address, session_minutes, business_hours, logo_url").eq("id", clinicId).maybeSingle();
    return (
      <ClinicForm
        initial={{
          name: c?.name ?? "",
          tagline: c?.tagline ?? "",
          unit_name: c?.unit_name ?? "",
          cnpj: c?.cnpj ?? "",
          phone: c?.phone ?? "",
          email: c?.email ?? "",
          address: c?.address ?? "",
          session_minutes: c?.session_minutes ?? 50,
          business_hours: (c?.business_hours ?? {}) as OpeningHours,
          logo_url: c?.logo_url ?? null,
        }}
      />
    );
  }

  async function ProsTab({ clinicId, canEquipe }: { clinicId: string; canEquipe: boolean }) {
    const { data: pros } = await supabase.from("professionals").select("id, full_name, specialty, council_number, repasse_percent, color, user_id").eq("clinic_id", clinicId).eq("active", true).order("full_name");
    return (
      <section className="card flex flex-col gap-3" aria-label="Profissionais">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-light">Profissionais</h2>
          {canEquipe && <Link href="/equipe" className="text-[13px] font-semibold text-royal-text">Cadastro completo dos profissionais e carteira de pacientes ficam em Equipe ›</Link>}
        </div>
        {(pros ?? []).length === 0 && <p className="text-sm text-muted">Nenhum profissional cadastrado.</p>}
        {(pros ?? []).map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-subtle px-4 py-3 text-[13px]">
            <span className="flex size-9 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: p.color }} aria-hidden="true">{initials(p.full_name)}</span>
            <span className="flex min-w-48 flex-1 flex-col">
              <b className="font-semibold">{p.full_name}</b>
              <span className="text-muted">{SPECIALTY_LABEL[p.specialty as Specialty]}{p.council_number ? ` · ${p.council_number}` : ""}</span>
            </span>
            <span className="rounded-full bg-white px-3 py-1 text-xs">Repasse {Number(p.repasse_percent)}%</span>
            <span className={`rounded-full px-3 py-1 text-xs ${p.user_id ? "bg-royal-soft text-royal-text" : "bg-white text-muted"}`}>{p.user_id ? "Com login" : "Sem login"}</span>
            {canEquipe && <Link href={`/equipe?pro=${p.id}&editar=${p.id}`} className="min-h-10 rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold">Editar</Link>}
          </div>
        ))}
      </section>
    );
  }

  async function RoomsTab({ clinicId }: { clinicId: string }) {
    const { data: rooms } = await supabase.from("rooms").select("id, name, description, active").eq("clinic_id", clinicId).order("name");
    return (
      <div className="flex flex-wrap items-start gap-4">
        <section className="card flex min-w-0 flex-[2_1_420px] flex-col gap-3" aria-label="Salas">
          <h2 className="text-lg font-light">Salas</h2>
          {(rooms ?? []).length === 0 && <p className="text-sm text-muted">Nenhuma sala cadastrada.</p>}
          {(rooms ?? []).map((r) => (
            <form key={r.id} action={toggleRoom} className={`flex items-center justify-between gap-3 rounded-2xl bg-subtle px-4 py-3 text-[13px] ${r.active ? "" : "opacity-60"}`}>
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="active" value={r.active ? "0" : "1"} />
              <span className="flex flex-col"><b className="font-semibold">{r.name}</b><span className="text-muted">{r.description ?? ""}</span></span>
              <button className="min-h-10 rounded-full border border-line bg-white px-4 text-xs font-semibold">{r.active ? "Desativar" : "Reativar"}</button>
            </form>
          ))}
        </section>
        <form action={addRoom} className="card flex min-w-[260px] flex-[1_1_280px] flex-col gap-3" aria-label="Nova sala">
          <h2 className="text-base font-semibold">Nova sala</h2>
          <label className="field">Nome<input name="name" required placeholder="Sala 5" className="input" /></label>
          <label className="field">Descrição<input name="description" placeholder="Sala sensorial, espelho…" className="input" /></label>
          <button className="btn-primary self-start">+ Adicionar sala</button>
        </form>
      </div>
    );
  }

  async function FormsTab({ clinicId }: { clinicId: string }) {
    const forms = await loadForms(supabase, clinicId);
    const globalIds = forms.map((f) => f.based_on).filter(Boolean) as string[];
    const { data: originals } = globalIds.length ? await supabase.from("clinical_templates").select("id, fields").in("id", globalIds) : { data: [] };
    const orig = new Map((originals ?? []).map((o) => [o.id, o.fields as TemplateField[]]));
    return (
      <FormsEditor
        forms={forms.map((f) => ({
          id: f.id,
          builtin: f.clinic_id === null || !!f.based_on,
          original: f.clinic_id === null ? f.fields : f.based_on ? orig.get(f.based_on)?.map((x) => ({ ...x, type: x.type ?? "longo" })) : undefined,
          name: f.name,
          specialty: f.specialty,
          kind: f.kind,
          fields: f.fields,
          is_default: f.is_default,
        }))}
      />
    );
  }

  async function AccessTab({ clinicId, me }: { clinicId: string; me: string }) {
    const [{ data: members }, { data: pros }] = await Promise.all([
      supabase.from("memberships").select("user_id, role, menus").eq("clinic_id", clinicId).order("created_at"),
      supabase.from("professionals").select("id, full_name, specialty, user_id").eq("clinic_id", clinicId).eq("active", true).order("full_name"),
    ]);
    const ids = (members ?? []).map((m) => m.user_id);
    const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
    const admin = createAdminClient();
    const authInfo = new Map<string, { email: string; last: string | null }>();
    if (admin) {
      await Promise.all(
        ids.map(async (id) => {
          const { data } = await admin.auth.admin.getUserById(id);
          if (data.user) authInfo.set(id, { email: data.user.email ?? "", last: data.user.last_sign_in_at ?? null });
        }),
      );
    }
    const users: PanelUser[] = (members ?? []).map((m) => {
      const info = authInfo.get(m.user_id);
      return {
        userId: m.user_id,
        name: (profiles ?? []).find((p) => p.id === m.user_id)?.full_name ?? info?.email ?? "Usuário",
        email: info?.email ?? "",
        role: m.role as Role,
        menus: (m.menus ?? []) as Menu[],
        professionalId: (pros ?? []).find((p) => p.user_id === m.user_id)?.id ?? null,
        lastSeen: info?.last ? `${fmtDate(info.last, { day: "2-digit", month: "2-digit" })} ${fmtTime(info.last)}` : null,
        you: m.user_id === me,
      };
    });
    return (
      <UsersPanel
        users={users}
        adminReady={!!admin}
        pros={(pros ?? []).map((p) => ({ id: p.id, label: `${p.full_name} · ${SPECIALTY_LABEL[p.specialty as Specialty]}`, taken: !!p.user_id }))}
      />
    );
  }
}
