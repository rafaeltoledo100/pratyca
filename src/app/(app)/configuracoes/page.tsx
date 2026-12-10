import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { getClinicContext } from "@/lib/clinic";
import { createClient } from "@/lib/supabase/server";
import { SPECIALTY_LABEL, type Specialty } from "@/lib/types";
import { addProfessional, addRoom } from "./actions";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const ctx = await getClinicContext();
  const supabase = await createClient();
  const [{ data: pros }, { data: rooms }] = await Promise.all([
    supabase.from("professionals").select("id, full_name, specialty, council_number, repasse_percent").eq("clinic_id", ctx.clinicId).order("full_name"),
    supabase.from("rooms").select("id, name, description").eq("clinic_id", ctx.clinicId).order("name"),
  ]);
  const isAdmin = ctx.role === "admin";

  return (
    <>
      <PageHeader eyebrow={ctx.clinicName} title="Configurações" />
      <div className="flex flex-wrap items-start gap-4">
        <section className="card flex min-w-0 flex-[1_1_420px] flex-col gap-4" aria-label="Profissionais">
          <h2 className="text-lg font-bold">Profissionais</h2>
          {(pros ?? []).length === 0 && <p className="text-sm text-muted">Nenhum profissional cadastrado.</p>}
          {(pros ?? []).map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 rounded-2xl bg-subtle px-4 py-3 text-[13px]">
              <span className="flex flex-col">
                <b>{p.full_name}</b>
                <span className="text-muted">{SPECIALTY_LABEL[p.specialty as Specialty]}{p.council_number ? ` · ${p.council_number}` : ""}</span>
              </span>
              <span className="text-body">Repasse {Number(p.repasse_percent)}%</span>
            </div>
          ))}
          {isAdmin && (
            <form action={addProfessional} className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
              <label className="field sm:col-span-2">Nome<input name="full_name" required className="input" /></label>
              <label className="field">Especialidade
                <select name="specialty" className="input">
                  {(Object.keys(SPECIALTY_LABEL) as Specialty[]).map((s) => <option key={s} value={s}>{SPECIALTY_LABEL[s]}</option>)}
                </select>
              </label>
              <label className="field">Registro (CRP, CRFa, CREFITO, CRM)<input name="council_number" className="input" /></label>
              <label className="field">Repasse ao profissional (%)<input name="repasse_percent" type="number" min={0} max={100} defaultValue={50} className="input" /></label>
              <label className="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" name="is_me" className="size-4 accent-royal" />Sou eu</label>
              <button className="btn-primary sm:col-span-2 sm:justify-self-start">Adicionar profissional</button>
            </form>
          )}
        </section>

        <section className="card flex min-w-0 flex-[1_1_320px] flex-col gap-4" aria-label="Salas">
          <h2 className="text-lg font-bold">Salas</h2>
          {(rooms ?? []).length === 0 && <p className="text-sm text-muted">Nenhuma sala cadastrada.</p>}
          {(rooms ?? []).map((r) => (
            <div key={r.id} className="flex flex-col rounded-2xl bg-subtle px-4 py-3 text-[13px]">
              <b>{r.name}</b>
              {r.description && <span className="text-muted">{r.description}</span>}
            </div>
          ))}
          {isAdmin && (
            <form action={addRoom} className="flex flex-col gap-3 border-t border-line pt-4">
              <label className="field">Nome<input name="name" required className="input" placeholder="Sala 1" /></label>
              <label className="field">Descrição<input name="description" className="input" placeholder="Sala sensorial" /></label>
              <button className="btn-primary self-start">Adicionar sala</button>
            </form>
          )}
        </section>
      </div>
    </>
  );
}
