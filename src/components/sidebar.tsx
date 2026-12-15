"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogoMark } from "./logo";
import type { Menu } from "@/lib/types";

type Item = { id: Menu; href: string; label: string; d: string; filled?: boolean };

const ICONS = {
  inicio: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  agenda: "M7 3v4M17 3v4M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
  pacientes: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  prontuario: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5",
  documentos: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  equipe: "M12 11.75a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5zM6.25 19v-1a5.75 5.75 0 0 1 11.5 0v1zM18.5 13.3a2.8 2.8 0 1 0 0-5.6M5.5 13.3a2.8 2.8 0 1 1 0-5.6M19 14.9a4.2 4.2 0 0 1 3.75 4.1V19M5 14.9A4.2 4.2 0 0 0 1.25 19V19",
  financeiro: "M3 3v18h18M7 15l4-4 3 3 6-6",
  agente: "M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12zM8.5 12h.01M12 12h.01M15.5 12h.01",
  config: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
};

export const SIDEBAR_COOKIE = "pratyca_sidebar";

export type SidebarAlert = { title: string; text: string; href: string; dot: string };

export function Sidebar(props: {
  initialCollapsed: boolean;
  clinicName: string;
  logoUrl: string | null;
  userName: string;
  roleLabel: string;
  menus: Menu[];
  alerts: SidebarAlert[];
  weekLabel: string;
}) {
  const [collapsed, setCollapsed] = useState(props.initialCollapsed);
  const pathname = usePathname();
  const open = !collapsed;
  const can = (m: Menu) => m === "inicio" || props.menus.includes(m);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  };

  const care: Item[] = (
    [
      { id: "inicio", href: "/", label: "Visão geral", d: ICONS.inicio },
      { id: "agenda", href: "/agenda", label: "Agenda", d: ICONS.agenda },
      { id: "pacientes", href: "/pacientes", label: "Pacientes", d: ICONS.pacientes },
      { id: "prontuario", href: "/prontuario", label: "Prontuário", d: ICONS.prontuario },
      { id: "documentos", href: "/documentos", label: "Documentos", d: ICONS.documentos },
    ] as Item[]
  ).filter((i) => can(i.id));
  const mgmt: Item[] = (
    [
      { id: "equipe", href: "/equipe", label: "Equipe", d: ICONS.equipe },
      { id: "financeiro", href: "/financeiro", label: "Financeiro", d: ICONS.financeiro },
      { id: "agente", href: "/agente", label: "Assistente IA", d: ICONS.agente },
      { id: "config", href: "/configuracoes", label: "Configurações", d: ICONS.config },
    ] as Item[]
  ).filter((i) => can(i.id));

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const inAgent = pathname.startsWith("/agente");

  const renderItem = (it: Item) => {
    const active = isActive(it.href);
    const parentOfSub = it.id === "agente" && inAgent && open;
    return (
      <Link
        key={it.href}
        href={it.href}
        aria-label={it.label}
        aria-current={active && !parentOfSub ? "page" : undefined}
        title={collapsed ? it.label : undefined}
        className={`flex min-h-11 items-center gap-3 whitespace-nowrap rounded-2xl px-3.5 text-sm font-semibold transition-colors ${
          open ? "justify-start" : "justify-center"
        } ${parentOfSub ? "bg-surface text-ink" : active ? "bg-ink text-white" : "text-body hover:bg-surface"}`}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
          <path d={it.d} />
        </svg>
        {open && <span>{it.label}</span>}
      </Link>
    );
  };

  const sub = (href: string, label: string) => {
    const on = pathname === href;
    return (
      <Link
        key={href}
        href={href}
        aria-current={on ? "page" : undefined}
        className={`flex min-h-11 items-center whitespace-nowrap rounded-xl pl-[46px] pr-3.5 text-[13px] ${
          on ? "bg-ink font-bold text-white" : "font-medium text-body hover:bg-surface"
        }`}
      >
        {label}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Menu principal"
      className={`flex w-full flex-col gap-[22px] rounded-[28px] bg-white py-5 transition-[width] duration-200 md:sticky md:top-4 md:max-h-[calc(100vh-2rem)] md:min-h-[calc(100vh-2rem)] md:overflow-y-auto ${
        open ? "px-4 md:w-[260px]" : "px-3.5 md:w-[84px]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          {open && <span className="text-[22px] font-extrabold tracking-tight">Prátyca</span>}
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
          aria-expanded={open}
          className="hidden size-11 items-center justify-center rounded-2xl border border-line bg-surface md:flex"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={collapsed ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} />
          </svg>
        </button>
      </div>

      {props.logoUrl ? (
        // Logo da clínica, sem caixa ao redor; recolhido, mostra pequeno.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={props.logoUrl} alt={props.clinicName} className={open ? "mx-auto block h-auto w-full max-w-[200px]" : "mx-auto block h-auto w-10"} />
      ) : (
        open && (
          <div className="flex flex-col gap-0.5 rounded-2xl bg-surface px-3.5 py-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Clínica</span>
            <span className="text-sm font-bold">{props.clinicName}</span>
          </div>
        )
      )}

      <div className="flex flex-col gap-1.5">
        {open && <span className="px-3.5 pb-1 text-xs font-bold tracking-widest text-muted">ATENDIMENTO</span>}
        {care.map(renderItem)}
      </div>
      {mgmt.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {open && <span className="px-3.5 pb-1 text-xs font-bold tracking-widest text-muted">GESTÃO</span>}
          {mgmt.map((it) => (
            <div key={it.id} className="flex flex-col gap-1.5">
              {renderItem(it)}
              {it.id === "agente" && open && inAgent && (
                <>
                  {sub("/agente", "Conversas")}
                  {sub("/agente/configurar", "Configure seu agente")}
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grow" />

      {open ? (
        <section aria-label="Alertas da semana" className="flex flex-col gap-2.5 rounded-2xl bg-surface p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[13px] font-bold">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
              </svg>
              Alertas da semana
            </span>
            <span className="rounded-full bg-ink px-2 py-0.5 text-xs font-bold text-white">{props.alerts.length}</span>
          </div>
          <span className="text-xs text-muted">{props.weekLabel}</span>
          {props.alerts.length === 0 && <span className="text-xs text-body">Nada pendente por aqui.</span>}
          {props.alerts.map((al) => (
            <Link key={al.title + al.text} href={al.href} className="flex items-start gap-2 rounded-xl p-1.5 text-xs leading-snug text-body hover:bg-white">
              <span className="mt-1 size-2 shrink-0 rounded-full" style={{ background: al.dot }} aria-hidden="true" />
              <span>
                <b className="font-semibold text-ink">{al.title}</b> {al.text}
              </span>
            </Link>
          ))}
        </section>
      ) : (
        <Link
          href="/"
          aria-label={`${props.alerts.length} alertas da semana`}
          title={`${props.alerts.length} alertas da semana`}
          className="relative mx-auto flex size-11 items-center justify-center rounded-2xl bg-surface"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
          </svg>
          <span className="absolute -right-1 -top-1 rounded-full bg-ink px-1.5 text-xs font-bold text-white">{props.alerts.length}</span>
        </Link>
      )}

      <div className={`flex items-center gap-2.5 ${open ? "" : "flex-col"}`}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-bold text-white" aria-hidden="true">
          {props.userName
            .replace(/^Dra?\.\s*/, "")
            .split(" ")
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w[0])
            .join("")
            .toUpperCase()}
        </span>
        {open && (
          <span className="flex min-w-0 grow flex-col">
            <span className="truncate text-[13px] font-bold">{props.userName}</span>
            <span className="text-xs text-muted">{props.roleLabel}</span>
          </span>
        )}
        <form action="/auth/signout" method="post">
          <button type="submit" aria-label="Sair" title="Sair" className="flex size-11 items-center justify-center rounded-full text-body hover:bg-surface">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>
        </form>
      </div>
    </nav>
  );
}
