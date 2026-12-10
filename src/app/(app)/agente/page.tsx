import { ComingSoon } from "@/components/coming-soon";

export const metadata = { title: "Agente IA" };

export default function AgentPage() {
  return (
    <ComingSoon
      title="Agente IA no WhatsApp"
      phase="Etapa 5"
      items={["Agendar, remarcar e cancelar sessões pelo WhatsApp", "Confirmação automática 24h antes", "Respostas sobre valores, endereço e convênios", "Necessário: número dedicado, Meta Business verificado e acesso à WhatsApp Business API"]}
    />
  );
}
