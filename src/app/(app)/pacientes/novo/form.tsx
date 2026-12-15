"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ageYears, isMinor } from "@/lib/format";
import { savePatient, type PatientInput } from "../actions";

const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
const KINDS = ["WhatsApp", "Celular", "Fixo", "Trabalho"];
const RELS = ["Mãe", "Pai", "Avó", "Avô", "Tia", "Tio", "Irmã(o)", "Tutor(a) legal", "Outro"];

const maskCpf = (v: string) =>
  v.replace(/\D/g, "").slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
const maskPhone = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};
const maskCep = (v: string) => v.replace(/\D/g, "").slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");

export type PatientInitial = Omit<PatientInput, "phones" | "lgpd"> & { phones: { number: string; kind: string }[]; lgpd: boolean };

export function PatientForm({ initial, cancelHref }: { initial?: PatientInitial; cancelHref: string }) {
  const router = useRouter();
  const [f, setF] = useState<PatientInitial>(
    initial ?? {
      full_name: "",
      birth_date: "",
      rg: "",
      cpf: "",
      phones: [{ number: "", kind: "WhatsApp" }],
      email: "",
      insurance: "",
      cep: "",
      street: "",
      street_number: "",
      complement: "",
      district: "",
      city: "",
      state: "",
      lgpd: true,
      g_name: "",
      g_relationship: "",
      g_cpf: "",
      g_phone: "",
    },
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [cepMsg, setCepMsg] = useState("");
  const [pending, start] = useTransition();
  const set = (k: keyof PatientInitial) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const validBirth = /^\d{4}-\d{2}-\d{2}$/.test(f.birth_date ?? "");
  const minor = isMinor(f.birth_date);
  const ageText = validBirth ? `${ageYears(f.birth_date!)} anos · ${minor ? "menor de idade, responsável obrigatório" : "maior de idade, sem responsável"}` : "";

  // CEP: busca o endereço no ViaCEP.
  const onCep = async (raw: string) => {
    const cep = maskCep(raw);
    setF((cur) => ({ ...cur, cep }));
    const digits = cep.replace(/\D/g, "");
    if (digits.length !== 8) return setCepMsg("");
    setCepMsg("Buscando endereço…");
    try {
      const r = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const d = await r.json();
      if (d.erro) return setCepMsg("CEP não encontrado. Preencha o endereço manualmente.");
      setF((cur) => ({ ...cur, street: d.logradouro || cur.street, district: d.bairro || cur.district, city: d.localidade || cur.city, state: d.uf || cur.state }));
      setCepMsg("Endereço preenchido pelo CEP. Confira e informe o número.");
    } catch {
      setCepMsg("Não foi possível buscar o CEP agora. Preencha o endereço manualmente.");
    }
  };

  const submit = () => {
    setErrors([]);
    start(async () => {
      const payload = minor ? f : { ...f, g_name: "", g_relationship: "", g_cpf: "", g_phone: "" };
      const r = await savePatient(payload);
      if (r.errors) setErrors(r.errors);
      else router.push(`/pacientes/${r.id}`);
    });
  };

  const sec = "text-xs font-bold tracking-widest text-muted sm:col-span-2";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <section className="card grid gap-4 sm:grid-cols-2">
        <span className="text-xs text-muted sm:col-span-2">Campos com * são obrigatórios.</span>
        <span className={sec}>DADOS DO PACIENTE</span>
        <label className="field sm:col-span-2">Nome completo *<input value={f.full_name} onChange={set("full_name")} autoComplete="off" className="input" /></label>
        <label className="field">Data de nascimento *<input type="date" value={f.birth_date ?? ""} onChange={set("birth_date")} className="input" /></label>
        <label className="field">Convênio<input value={f.insurance ?? ""} onChange={set("insurance")} placeholder="Particular" className="input" /></label>
        <label className="field">RG<input value={f.rg ?? ""} onChange={set("rg")} placeholder="00.000.000-0" className="input" /></label>
        <label className="field">CPF<input value={f.cpf ?? ""} onChange={(e) => setF({ ...f, cpf: maskCpf(e.target.value) })} inputMode="numeric" placeholder="000.000.000-00" className="input" /></label>
        {ageText && <div className={`rounded-xl px-3 py-2 text-[13px] sm:col-span-2 ${minor ? "bg-[#FFF4D6] text-[#7A5A00]" : "bg-surface text-body"}`}>{ageText}</div>}

        {minor && (
          <>
            <span className={sec}>RESPONSÁVEL (OBRIGATÓRIO PARA MENORES DE 18 ANOS)</span>
            <label className="field sm:col-span-2">Nome do responsável *<input value={f.g_name ?? ""} onChange={set("g_name")} className="input" /></label>
            <label className="field">Grau de parentesco *
              <select value={f.g_relationship ?? ""} onChange={set("g_relationship")} className="input">
                <option value="">Selecione</option>
                {RELS.map((r) => <option key={r}>{r}</option>)}
              </select>
            </label>
            <label className="field">CPF do responsável *<input value={f.g_cpf ?? ""} onChange={(e) => setF({ ...f, g_cpf: maskCpf(e.target.value) })} inputMode="numeric" placeholder="000.000.000-00" className="input" /></label>
            <label className="field">Telefone do responsável *<input value={f.g_phone ?? ""} onChange={(e) => setF({ ...f, g_phone: maskPhone(e.target.value) })} inputMode="tel" placeholder="(11) 90000-0000" className="input" /></label>
          </>
        )}

        <span className={sec}>CONTATO</span>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <span className="text-xs font-semibold text-body">{f.phones.length > 1 ? "Telefones *" : "Telefone *"}</span>
          {f.phones.map((p, i) => (
            <div key={i} className="flex gap-2">
              <input
                type="tel"
                aria-label={`Telefone ${i + 1}`}
                value={p.number}
                onChange={(e) => setF({ ...f, phones: f.phones.map((x, j) => (j === i ? { ...x, number: maskPhone(e.target.value) } : x)) })}
                placeholder="(11) 90000-0000"
                className="input min-w-0 flex-1"
              />
              <select aria-label="Tipo do número" value={p.kind} onChange={(e) => setF({ ...f, phones: f.phones.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)) })} className="input w-36">
                {KINDS.map((k) => <option key={k}>{k}</option>)}
              </select>
              {f.phones.length > 1 && (
                <button type="button" aria-label="Remover número" onClick={() => setF({ ...f, phones: f.phones.filter((_, j) => j !== i) })} className="flex size-11 items-center justify-center rounded-xl border border-line hover:bg-surface">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
                </button>
              )}
            </div>
          ))}
          <button type="button" onClick={() => setF({ ...f, phones: [...f.phones, { number: "", kind: "Celular" }] })} className="self-start text-[13px] font-semibold text-royal-text">+ Adicionar outro número</button>
        </div>
        <label className="field sm:col-span-2">E-mail<input type="email" value={f.email ?? ""} onChange={set("email")} className="input" /></label>

        <span className={sec}>ENDEREÇO</span>
        <label className="field">CEP<input value={f.cep ?? ""} onChange={(e) => onCep(e.target.value)} inputMode="numeric" maxLength={9} placeholder="00000-000" className="input" /></label>
        <span role="status" className="self-end pb-3 text-xs text-muted">{cepMsg}</span>
        <label className="field sm:col-span-2">Rua / avenida<input value={f.street ?? ""} onChange={set("street")} className="input" /></label>
        <label className="field">Número<input value={f.street_number ?? ""} onChange={set("street_number")} className="input" /></label>
        <label className="field">Complemento<input value={f.complement ?? ""} onChange={set("complement")} placeholder="apto, bloco…" className="input" /></label>
        <label className="field">Bairro<input value={f.district ?? ""} onChange={set("district")} className="input" /></label>
        <div className="grid grid-cols-[1fr_96px] gap-3">
          <label className="field">Cidade<input value={f.city ?? ""} onChange={set("city")} className="input" /></label>
          <label className="field">UF
            <select value={f.state ?? ""} onChange={set("state")} className="input">
              <option value="">—</option>
              {UFS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </label>
        </div>
      </section>

      <label className="flex items-start gap-3 rounded-2xl bg-white p-4 text-sm">
        <input type="checkbox" checked={f.lgpd} onChange={(e) => setF({ ...f, lgpd: e.target.checked })} className="mt-1 size-4 accent-royal" />
        <span>O paciente (ou responsável) assinou o termo de consentimento para uso dos dados de saúde (LGPD).</span>
      </label>

      {errors.length > 0 && (
        <div role="alert" className="flex flex-col gap-1 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
          <b>Falta preencher:</b>
          {errors.map((e) => <span key={e}>• {e}</span>)}
        </div>
      )}
      <div className="flex gap-2.5">
        <button type="button" onClick={() => router.push(cancelHref)} className="btn-ghost">Cancelar</button>
        <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Salvando…" : "Salvar paciente"}</button>
      </div>
    </form>
  );
}
