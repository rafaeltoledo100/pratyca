import { PageHeader } from "./page-header";

export function ComingSoon({ title, phase, items }: { title: string; phase: string; items: string[] }) {
  return (
    <>
      <PageHeader eyebrow={phase} title={title} />
      <section className="card flex max-w-2xl flex-col gap-3">
        <h2 className="text-lg font-bold">Em construção</h2>
        <p className="text-sm text-body">Esta área entra na próxima etapa do MVP. O banco de dados já está preparado para ela.</p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-body">
          {items.map((i) => <li key={i}>{i}</li>)}
        </ul>
      </section>
    </>
  );
}
