import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { PatientForm } from "./form";

export const metadata: Metadata = { title: "Novo paciente" };

export default function NewPatientPage() {
  return (
    <>
      <PageHeader eyebrow="Pacientes › Novo" title="Cadastrar paciente" />
      <PatientForm />
    </>
  );
}
