export function PageHeader({ eyebrow, title, children }: { eyebrow?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        {eyebrow && <span className="text-[13px] text-muted">{eyebrow}</span>}
        <h1 className="h-page">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2.5">{children}</div>}
    </header>
  );
}

export function StatusChip({ status }: { status: string }) {
  const map: Record<string, string> = {
    confirmada: "bg-royal-soft text-royal-text",
    realizada: "bg-ink text-white",
    agendada: "bg-[#EEF0F3] text-body",
    falta: "bg-danger-soft text-danger",
    cancelada: "bg-[#EEF0F3] text-muted line-through",
  };
  const label: Record<string, string> = {
    confirmada: "Confirmada", realizada: "Realizada", agendada: "Aguardando", falta: "Falta", cancelada: "Cancelada",
  };
  return <span className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${map[status] ?? ""}`}>{label[status] ?? status}</span>;
}
