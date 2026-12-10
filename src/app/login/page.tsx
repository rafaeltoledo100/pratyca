import type { Metadata } from "next";
import { LogoMark } from "@/components/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-wrap gap-4 p-4">
      <section className="flex flex-[1_1_420px] flex-col justify-between gap-10 rounded-[28px] bg-ink p-10 text-white">
        <div className="flex items-center gap-3">
          <LogoMark />
          <span className="text-2xl font-extrabold tracking-tight">Prátyca</span>
        </div>
        <div className="flex max-w-md flex-col gap-4">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">A rotina da sua clínica, organizada em um só lugar.</h1>
          <p className="text-[#C9CBD1]">Agenda, prontuário por especialidade, documentos e financeiro para psicologia, fonoaudiologia, terapia ocupacional e psiquiatria.</p>
        </div>
        <p className="text-xs text-[#A9B0BC]">Dados de saúde protegidos conforme a LGPD.</p>
      </section>
      <section className="flex flex-[1_1_420px] items-center justify-center rounded-[28px] bg-surface p-10">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <h2 className="text-2xl font-extrabold tracking-tight">Bem-vinda(o)</h2>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
