"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogoMark } from "./logo";

type Item = { href: string; label: string; d: string };

const ICONS = {
  inicio: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  agenda: "M7 3v4M17 3v4M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
  pacientes: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  documentos: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  financeiro: "M3 3v18h18M7 15l4-4 3 3 6-6",
  agente: "M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z",
  config: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
};

export const SIDEBAR_COOKIE = "pratyca_sidebar";

export function Sidebar(props: {
  initialCollapsed: boolean;
  clinicName: string;
  userName: string;
  roleLabel: string;
  showFinance: boolean;
}) {
  const [collapsed, setCollapsed] = useState(props.initialCollapsed);
  const pathname = usePathname();
  const open = !collapsed;

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  };

  const care: Item[] = [
    { href: "/", label: "Visão geral", d: ICONS.inicio },
    { href: "/agenda", label: "Agenda", d: ICONS.agenda },
    { href: "/pacientes", label: "Pacientes", d: ICONS.pacientes },
    { href: "/documentos", label: "Documentos", d: ICONS.documentos },
  ];
  const mgmt: Item[] = [
    ...(props.showFinance ? [{ href: "/financeiro", label: "Financeiro", d: ICONS.financeiro }] : []),
    { href: "/agente", label: "Agente IA", d: ICONS.agente },
    { href: "/configuracoes", label: "Configurações", d: ICONS.config },
  ];

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const renderItems = (items: Item[]) =>
    items.map((it) => {
      const active = isActive(it.href);
      return (
        <Link
          key={it.href}
          href={it.href}
          aria-label={it.label}
          aria-current={active ? "page" : undefined}
          title={collapsed ? it.label : undefined}
          className={`flex min-h-11 items-center gap-3 whitespace-nowrap rounded-2xl px-3.5 text-sm font-semibold transition-colors ${
            open ? "justify-start" : "justify-center"
          } ${active ? "bg-ink text-white" : "text-body hover:bg-surface"}`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
            <path d={it.d} />
          </svg>
          {open && <span>{it.label}</span>}
        </Link>
      );
    });

  return (
    <nav
      aria-label="Menu principal"
      className={`flex w-full flex-col gap-6 rounded-[28px] bg-white py-5 transition-[width] duration-200 md:min-h-[calc(100vh-2rem)] ${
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

      {open && (
        <div className="flex flex-col gap-0.5 rounded-2xl bg-surface px-3.5 py-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Clínica</span>
          <span className="text-sm font-bold">{props.clinicName}</span>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        {open && <span className="px-3.5 pb-1 text-[11px] font-bold tracking-widest text-muted">ATENDIMENTO</span>}
        {renderItems(care)}
      </div>
      <div className="flex flex-col gap-1.5">
        {open && <span className="px-3.5 pb-1 text-[11px] font-bold tracking-widest text-muted">GESTÃO</span>}
        {renderItems(mgmt)}
      </div>

      <div className="grow" />

      <div className={`flex items-center gap-2.5 ${open ? "" : "flex-col"}`}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-bold text-white" aria-hidden="true">
          {props.userName.slice(0, 2).toUpperCase()}
        </span>
        {open && (
          <span className="flex min-w-0 grow flex-col">
            <span className="truncate text-[13px] font-bold">{props.userName}</span>
            <span className="text-xs text-muted">{props.roleLabel}</span>
          </span>
        )}
        <form action="/auth/signout" method="post">
          <button type="submit" aria-label="Sair" title="Sair" className="flex size-10 items-center justify-center rounded-full text-body hover:bg-surface">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>
        </form>
      </div>
    </nav>
  );
}
