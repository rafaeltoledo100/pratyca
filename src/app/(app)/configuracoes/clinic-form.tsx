"use client";

import { useState, useTransition } from "react";
import { hoursSummary } from "@/lib/hours";
import { WEEKDAY_LABEL, type OpeningHours } from "@/lib/types";
import { changePassword, removeLogo, saveClinic, uploadLogo } from "./actions";

type Clinic = {
  name: string;
  tagline: string;
  unit_name: string;
  cnpj: string;
  phone: string;
  email: string;
  address: string;
  session_minutes: number;
  business_hours: OpeningHours;
  logo_url: string | null;
};

const HOURS = Array.from({ length: 33 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

export function ClinicForm({ initial }: { initial: Clinic }) {
  const [c, setC] = useState(initial);
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [pending, start] = useTransition();
  const set = (k: keyof Clinic) => (e: React.ChangeEvent<HTMLInputElement>) => setC({ ...c, [k]: e.target.value });
  const hours = c.business_hours;
  const setDay = (d: number, v: [string, string] | null) => {
    const next = { ...hours } as Record<string, [string, string]>;
    if (v) next[String(d)] = v;
    else delete next[String(d)];
    setC({ ...c, business_hours: next as OpeningHours });
  };

  const save = () =>
    start(async () => {
      const r = await saveClinic({ ...c, business_hours: hours as Record<string, [string, string]> });
      setMsg(r.error ? { err: r.error } : { ok: "Dados da clínica salvos." });
    });

  return (
    <div className="flex flex-col gap-4">
      <section className="card grid gap-4 sm:grid-cols-2" aria-label="Dados da clínica">
        <label className="field sm:col-span-2">Nome da clínica<input value={c.name} onChange={set("name")} className="input" /></label>
        <label className="field">Linha de apresentação<input value={c.tagline} onChange={set("tagline")} placeholder="Terapias infantis" className="input" /></label>
        <label className="field">Unidade<input value={c.unit_name} onChange={set("unit_name")} placeholder="Unidade Centro" className="input" /></label>
        <label className="field">CNPJ<input value={c.cnpj} onChange={set("cnpj")} placeholder="00.000.000/0000-00" className="input" /></label>
        <label className="field">Telefone / WhatsApp<input value={c.phone} onChange={set("phone")} placeholder="(11) 0000-0000" className="input" /></label>
        <label className="field">E-mail<input type="email" value={c.email} onChange={set("email")} className="input" /></label>
        <label className="field">Duração padrão da sessão (min)<input type="number" min={10} max={240} value={c.session_minutes} onChange={(e) => setC({ ...c, session_minutes: Number(e.target.value) })} className="input" /></label>
        <label className="field sm:col-span-2">Endereço<input value={c.address} onChange={set("address")} placeholder="Rua, número, bairro, cidade" className="input" /></label>

        <div aria-label="Horário de funcionamento" className="flex flex-col gap-3 rounded-2xl bg-subtle p-4 sm:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <span className="flex flex-col">
              <span className="text-sm font-semibold">Horário de funcionamento</span>
              <span className="text-xs text-muted">Regra da agenda: dias fechados ficam bloqueados e o sistema só sugere datas e horários dentro deste horário.</span>
            </span>
            <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold">{hoursSummary(hours)}</span>
          </div>
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const h = hours[String(d) as keyof OpeningHours];
            return (
              <div key={d} className="flex min-h-11 flex-wrap items-center gap-3">
                <span className="w-20 text-[13px] font-semibold">{WEEKDAY_LABEL[d]}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!!h}
                  aria-label={`${WEEKDAY_LABEL[d]}: ${h ? "aberto" : "fechado"}`}
                  onClick={() => setDay(d, h ? null : ["08:00", "18:00"])}
                  className={`relative h-7 w-12 rounded-full transition-colors ${h ? "bg-royal" : "bg-[#C9CBD1]"}`}
                >
                  <span className={`absolute top-1 size-5 rounded-full bg-white transition-[left] ${h ? "left-6" : "left-1"}`} />
                </button>
                <span className="w-16 text-xs text-muted">{h ? "Aberto" : "Fechado"}</span>
                {h ? (
                  <span className="flex items-center gap-2 text-[13px]">
                    <select aria-label={`${WEEKDAY_LABEL[d]}: abre às`} value={h[0]} onChange={(e) => setDay(d, [e.target.value, h[1]])} className="input min-h-10">
                      {HOURS.map((t) => <option key={t}>{t}</option>)}
                    </select>
                    às
                    <select aria-label={`${WEEKDAY_LABEL[d]}: fecha às`} value={h[1]} onChange={(e) => setDay(d, [h[0], e.target.value])} className="input min-h-10">
                      {HOURS.map((t) => <option key={t}>{t}</option>)}
                    </select>
                  </span>
                ) : (
                  <span className="text-xs text-muted">Sem atendimento · não aparece como opção na agenda</span>
                )}
              </div>
            );
          })}
        </div>

        {msg.err && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger sm:col-span-2">{msg.err}</p>}
        {msg.ok && <p role="status" className="rounded-xl bg-[#DDF5E4] px-3 py-2 text-sm text-[#146C2E] sm:col-span-2">{msg.ok}</p>}
        <button type="button" onClick={save} disabled={pending} className="btn-primary justify-self-start">{pending ? "Salvando…" : "Salvar alterações"}</button>
      </section>

      <div className="flex flex-wrap gap-4">
        <LogoBox url={c.logo_url} onChange={(u) => setC({ ...c, logo_url: u })} />
        <PasswordBox />
      </div>
    </div>
  );
}

function LogoBox({ url, onChange }: { url: string | null; onChange: (u: string | null) => void }) {
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <section className="card flex min-w-[280px] flex-[1_1_300px] flex-col gap-3" aria-label="Logo da clínica">
      <span className="text-sm font-semibold">Logo</span>
      <div className="flex h-28 items-center justify-center rounded-2xl bg-subtle">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="Logo da clínica" className="max-h-24 max-w-[80%] object-contain" /> : <span className="text-xs text-muted">Sem logo</span>}
      </div>
      <span className="text-xs text-muted">Aparece no menu lateral e no cabeçalho dos documentos clínicos. PNG, JPG, WEBP ou SVG até 2 MB.</span>
      <div className="flex flex-wrap gap-2">
        <label className="btn-ghost cursor-pointer">
          {pending ? "Enviando…" : "Enviar imagem"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const fd = new FormData();
              fd.set("logo", f);
              start(async () => {
                const r = await uploadLogo(fd);
                if (r.error) setErr(r.error);
                else {
                  setErr("");
                  onChange(r.url ?? null);
                }
              });
            }}
          />
        </label>
        {url && <button type="button" onClick={() => start(async () => (await removeLogo(), onChange(null)))} className="btn-ghost">Remover</button>}
      </div>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
    </section>
  );
}

function PasswordBox() {
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [rep, setRep] = useState("");
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [pending, start] = useTransition();
  const checks: [string, boolean][] = [
    ["Mínimo de 8 caracteres", next.length >= 8],
    ["Letras e números", /[A-Za-zÀ-ÿ]/.test(next) && /\d/.test(next)],
    ["Uma letra maiúscula", /[A-ZÀ-Þ]/.test(next)],
    ["Senhas iguais", !!next && next === rep],
  ];
  const score = checks.filter((c) => c[1]).length;
  const type = show ? "text" : "password";
  return (
    <section className="card flex min-w-[280px] flex-[2_1_420px] flex-col gap-3" aria-label="Senha de acesso">
      <div className="flex items-start justify-between gap-2">
        <span className="flex flex-col">
          <span className="text-sm font-semibold">Senha de acesso</span>
          <span className="text-xs text-muted">Troca a senha de quem está conectado.</span>
        </span>
        <button type="button" onClick={() => setShow(!show)} aria-pressed={show} className="min-h-10 rounded-full px-3 text-xs font-semibold text-royal-text hover:bg-surface">{show ? "Ocultar" : "Mostrar"}</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="field">Senha atual<input type={type} autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} className="input" /></label>
        <label className="field">Nova senha<input type={type} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className="input" /></label>
        <label className="field">Confirmar nova senha<input type={type} autoComplete="new-password" value={rep} onChange={(e) => setRep(e.target.value)} className="input" /></label>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface"><div className="h-full rounded-full bg-royal transition-[width]" style={{ width: `${(score / 4) * 100}%` }} /></div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {checks.map(([l, ok]) => (
          <li key={l} className={`flex items-center gap-1.5 ${ok ? "text-[#1E6B2A]" : "text-muted"}`}><span className={`size-2 rounded-full ${ok ? "bg-[#2FA24F]" : "bg-[#C9CBD1]"}`} />{l}</li>
        ))}
      </ul>
      {msg.err && <p role="alert" className="text-sm text-danger">{msg.err}</p>}
      {msg.ok && <p role="status" className="text-sm text-[#146C2E]">{msg.ok}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending || score < 4 || !cur}
          onClick={() =>
            start(async () => {
              const r = await changePassword({ current: cur, next });
              if (r.error) setMsg({ err: r.error });
              else {
                setMsg({ ok: "Senha alterada com sucesso." });
                setCur("");
                setNext("");
                setRep("");
              }
            })
          }
          className="btn-dark"
        >
          Trocar senha
        </button>
        <span className="text-xs text-muted">Após a troca, outros dispositivos conectados precisarão entrar de novo.</span>
      </div>
    </section>
  );
}
