import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requireMenu } from "@/lib/clinic";
import { PatientForm } from "./form";

export const metadata: Metadata = { title: "Novo paciente" };

export default async function NewPatientPage() {
  await requireMenu("pacientes");
  return (
    <>
      <PageHeader eyebrow="Pacientes › Novo" title="Novo paciente" />
      <PatientForm cancelHref="/pacientes" />
    </>
  );
}
