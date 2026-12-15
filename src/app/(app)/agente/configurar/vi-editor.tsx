"use client";

import { useState, useTransition } from "react";
import { GROUPS, type FieldDef } from "./groups";
import { saveViConfig } from "./actions";

type Values = Record<string, string | number | boolean | string[]>;

const SAMPLE = { paciente: "Beatriz", data: "sexta, 18/12", hora: "14:00", profissional: "Ana Lima", prazo: "60 minutos", valor: "R$ 180,00", vencimento: "15/12", restantes: "2", link: "https://suaclinica.com.br/privacidade" };

export function ViEditor(props: { saved: Record<string, unknown>; pros: string[]; staff: string[]; clinicName: string; isAdmin: boolean }) {
  const initial: Values = {};
  for (const g of GROUPS) for (const f of g.fields) initial[f.k] = (props.saved[f.k] as Values[string]) ?? f.def;
  const [v, setV] = useState<Values>(initial);
  const [saved, setSaved] = useState<Values>(initial);
  const [gi, setGi] = useState(0);
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [pending, start] = useTransition();
  const group = GROUPS[gi];
  const nome = String(v.nome || "Vi");
  const dirtyKeys = Object.keys(v).filter((k) => JSON.stringify(v[k]) !== JSON.stringify(saved[k]));
  const pendingIn = (i: number) => GROUPS[i].fields.filter((f) => dirtyKeys.includes(f.k)).length;

  const fill = (t: string) =>
    t
      .replaceAll("{clinica}", props.clinicName)
      .replaceAll("{formas}", String(v.formas || "Pix ou cartão na recepção"))
      .replace(/\{(\w+)\}/g, (m, k: string) => (k in SAMPLE ? SAMPLE[k as keyof typeof SAMPLE] : m));
  const preview = [
    { title: "Primeiro contato", text: String(v.apresentacao || `Oi! Eu sou a ${nome}, assistente virtual da ${props.clinicName}. Como posso te ajudar?`) },
    { title: "Pedido de confirmação", text: String(v.textoConf || "") },
    { title: "Transferência para a secretária", text: String(v.msgTransf || "") },
  ].filter((p) => p.text);

  const options = (f: FieldDef) => (f.k === "quem" ? props.staff : f.options ?? []);
  const choices = (f: FieldDef) => (f.k === "pros" || f.k === "prosNovos" ? props.pros : f.choices ?? []);

  const save = () =>
    start(async () => {
      const r = await saveViConfig(v);
      if (r.error) setMsg({ err: r.error });
      else {
        setSaved(v);
        setMsg({ ok: "Configuração salva. A próxima conversa já segue as novas regras." });
      }
    });

  const field = (f: FieldDef) => {
    const id = `vi-${f.k}`;
    const disabled = !!f.lock && !props.isAdmin;
    const set = (x: Values[string]) => setV({ ...v, [f.k]: x });
    if (f.t === "bool") {
      const on = !!v[f.k];
      return (
        <div key={f.k} className="flex items-center justify-between gap-4 rounded-2xl bg-subtle px-4 py-3">
          <span className="flex flex-col">
            <span className="text-[13px] font-semibold">{f.label}</span>
            {f.help && <span className="text-xs text-muted">{f.help}</span>}
          </span>
          <button type="button" role="switch" aria-checked={on} aria-label={f.label} disabled={disabled} onClick={() => set(!on)} className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-royal" : "bg-[#C9CBD1]"}`}>
            <span className={`absolute top-1 size-5 rounded-full bg-white transition-[left] ${on ? "left-6" : "left-1"}`} />
          </button>
        </div>
      );
    }
    const chips = choices(f);
    const sel = (v[f.k] as string[]) ?? [];
    return (
      <div key={f.k} className="flex flex-col gap-1.5">
        <label htmlFor={id} className="flex items-center gap-2 text-[13px] font-semibold">
          {f.label}
          {f.lock && <span className="rounded-md bg-surface px-1.5 py-0.5 text-xs font-normal text-muted">Só implantação</span>}
        </label>
        {f.help && <span className="text-xs text-muted">{f.help}</span>}
        {f.t === "text" && <input id={id} value={String(v[f.k] ?? "")} placeholder={f.ex} disabled={disabled} onChange={(e) => set(e.target.value)} className="input" />}
        {f.t === "area" && <textarea id={id} value={String(v[f.k] ?? "")} placeholder={f.ex} disabled={disabled} onChange={(e) => set(e.target.value)} rows={Math.min(8, Math.max(3, (f.ex ?? "").split("\n").length + 1))} className="input resize-y py-2.5" />}
        {f.t === "num" && (
          <span className="flex items-center gap-2">
            <input id={id} type="number" min={0} value={Number(v[f.k] ?? 0)} disabled={disabled} onChange={(e) => set(Number(e.target.value))} className="input w-28" />
            <span className="text-xs text-muted">{f.unit}</span>
          </span>
        )}
        {f.t === "select" && (
          <select id={id} value={String(v[f.k] ?? "")} disabled={disabled} onChange={(e) => set(e.target.value)} className="input">
            {f.k === "quem" && <option value="">Selecione</option>}
            {options(f).map((o) => <option key={o}>{o}</option>)}
          </select>
        )}
        {f.t === "chips" && (
          <div id={id} role="group" aria-label={f.label} className="flex flex-wrap gap-1.5">
            {chips.length === 0 && <span className="text-xs text-muted">Nenhuma opção cadastrada.</span>}
            {chips.map((c) => {
              // Lista vazia = todos liberados (padrão da assistente).
              const on = sel.length === 0 || sel.includes(c);
              const toggle = () => {
                const base = sel.length === 0 ? chips.slice() : sel.slice();
                const next = on ? base.filter((x) => x !== c) : [...base, c];
                set(next.length === chips.length ? [] : next);
              };
              return (
                <button key={c} type="button" aria-pressed={on} disabled={disabled} onClick={toggle} className={`min-h-10 rounded-full px-3.5 text-[13px] font-semibold ${on ? "bg-ink text-white" : "bg-surface text-body"}`}>
                  {c}
                </button>
              );
            })}
          </div>
        )}
        {f.ex && f.t !== "chips" && (
          <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="whitespace-pre-line"><b className="font-semibold">Exemplo: </b>{f.ex.replaceAll("{clinica}", props.clinicName)}</span>
            <button type="button" disabled={disabled} onClick={() => set(f.t === "num" ? Number(f.ex) : f.ex!.replaceAll("{clinica}", props.clinicName))} className="min-h-8 rounded-full px-2.5 font-semibold text-royal-text hover:bg-surface">Usar exemplo</button>
          </span>
        )}
      </div>
    );
  };

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-3xl flex-col gap-1">
          <span className="text-[13px] text-muted">Assistente IA › Configure seu agente</span>
          <h1 className="text-3xl font-light tracking-tight">Configure seu agente</h1>
          <span className="text-[13px] text-body">Tudo o que a {nome} fala e faz no WhatsApp vem destes campos. Cada campo traz um exemplo do que escrever. Ao salvar, a próxima conversa já segue as novas regras.</span>
        </div>
        <button type="button" onClick={save} disabled={pending || dirtyKeys.length === 0} className="btn-primary">
          {pending ? "Salvando…" : dirtyKeys.length ? `Salvar ${dirtyKeys.length} ${dirtyKeys.length === 1 ? "alteração" : "alterações"}` : "Tudo salvo"}
        </button>
      </header>
      {msg.err && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">{msg.err}</p>}
      {msg.ok && <p role="status" className="rounded-2xl bg-[#DDF5E4] px-4 py-3 text-sm text-[#146C2E]">{msg.ok}</p>}

      <div className="flex flex-wrap items-start gap-4">
        <nav aria-label="Grupos de configuração" className="card flex min-w-[220px] flex-[1_1_220px] flex-col gap-1 p-3">
          {GROUPS.map((g, i) => (
            <button key={g.title} type="button" aria-current={i === gi ? "step" : undefined} onClick={() => setGi(i)} className={`flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-left text-[13px] ${i === gi ? "bg-ink font-semibold text-white" : "text-body hover:bg-subtle"}`}>
              <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs ${i === gi ? "bg-white/15" : "bg-surface"}`}>{i + 1}</span>
              <span className="flex-1">{g.title}</span>
              {pendingIn(i) > 0 && <span className="rounded-full bg-royal px-1.5 text-xs font-bold text-white">{pendingIn(i)}</span>}
            </button>
          ))}
        </nav>

        <section aria-label={group.title} className="card flex min-w-0 flex-[3_1_480px] flex-col gap-4">
          <span className="text-xs font-bold tracking-widest text-muted">GRUPO {gi + 1} DE {GROUPS.length}</span>
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-light">{group.title}</h2>
            <span className="text-[13px] text-body">{group.desc}</span>
          </div>
          {group.fields.map(field)}
          {group.note && <span className="rounded-2xl bg-[#FFF4D6] px-4 py-3 text-[13px] text-[#7A5A00]">{group.note}</span>}
          <div className="flex justify-between gap-2">
            <button type="button" onClick={() => setGi(gi - 1)} disabled={gi === 0} className="btn-ghost">Grupo anterior</button>
            <button type="button" onClick={() => setGi(gi + 1)} disabled={gi === GROUPS.length - 1} className="btn-ghost">Próximo grupo</button>
          </div>
        </section>

        <aside aria-label="Prévia no WhatsApp" className="flex min-w-[260px] flex-[1_1_280px] flex-col gap-3 rounded-3xl bg-[#E7F5EC] p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 items-center justify-center rounded-full bg-[#1F8A4C] text-sm font-bold text-white">{nome.slice(0, 1).toUpperCase()}</span>
            <span className="flex flex-col">
              <b className="text-sm font-semibold">Prévia no WhatsApp</b>
              <span className="text-xs text-body">Mensagens com dados de exemplo</span>
            </span>
          </div>
          {preview.map((p) => (
            <div key={p.title} className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-[#1F6B3A]">{p.title}</span>
              <div className="whitespace-pre-line rounded-2xl rounded-tl-md bg-white px-3.5 py-2.5 text-[13px] leading-relaxed shadow-sm">{fill(p.text)}</div>
            </div>
          ))}
          <span className="text-xs text-body">Os campos entre chaves, como {"{paciente}"}, {"{data}"} e {"{hora}"}, são trocados pelos dados reais da sessão.</span>
          <b className="text-xs font-semibold">Variáveis que você pode usar</b>
          <div className="flex flex-wrap gap-1">
            {["{paciente}", "{data}", "{hora}", "{profissional}", "{prazo}", "{valor}", "{vencimento}", "{formas}", "{restantes}", "{clinica}", "{link}"].map((x) => (
              <span key={x} className="rounded-md bg-white px-1.5 py-0.5 font-mono text-xs">{x}</span>
            ))}
          </div>
          <b className="text-xs font-semibold">Limites que não mudam</b>
          <span className="text-xs leading-relaxed text-body">A {nome} nunca dá orientação clínica, não trata de pagamento, não lê prontuário, não finge ser pessoa e, em crise, sempre passa os contatos de emergência. Esses limites valem mesmo que um campo diga o contrário.</span>
        </aside>
      </div>
    </>
  );
}
