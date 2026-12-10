import { ComingSoon } from "@/components/coming-soon";

export const metadata = { title: "Documentos" };

export default function DocumentsPage() {
  return (
    <ComingSoon
      title="Documentos clínicos"
      phase="Etapa 3"
      items={["Laudos, atestados, pedidos de exame, relatórios e receituários", "Modelos prontos e modelos próprios da clínica", "Preenchimento automático com dados do paciente", "PDF assinado salvo no perfil do paciente"]}
    />
  );
}
