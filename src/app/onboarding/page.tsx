import { LogoMark } from "@/components/logo";
import { OnboardingForm } from "./form";

export default function OnboardingPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card flex w-full max-w-md flex-col gap-6 p-8">
        <LogoMark />
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-extrabold tracking-tight">Cadastre sua clínica</h1>
          <p className="text-sm text-body">Você será a administradora desta clínica e poderá convidar a equipe depois.</p>
        </div>
        <OnboardingForm />
      </div>
    </main>
  );
}
