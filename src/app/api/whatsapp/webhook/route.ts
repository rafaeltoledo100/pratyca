import { after } from "next/server";
import { handleIncoming } from "@/lib/vi/agent";
import { extractMessages, validSignature } from "@/lib/vi/whatsapp";

// A Vi pode levar alguns segundos (IA + ferramentas). O webhook responde 200 na hora
// e a resposta ao paciente é processada depois, com after().
export const maxDuration = 60;

// Verificação do webhook na Meta (botão "Verificar e salvar").
export async function GET(request: Request) {
  const url = new URL(request.url);
  const ok =
    url.searchParams.get("hub.mode") === "subscribe" &&
    !!process.env.WHATSAPP_VERIFY_TOKEN &&
    url.searchParams.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN;
  return ok ? new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new Response("Assinatura inválida", { status: 401 });
  }
  let messages;
  try {
    messages = extractMessages(JSON.parse(raw));
  } catch {
    return new Response("JSON inválido", { status: 400 });
  }
  if (messages.length) {
    after(async () => {
      for (const m of messages) {
        try {
          await handleIncoming(m);
        } catch (e) {
          console.error("[vi] falha ao processar mensagem", m.id, e);
        }
      }
    });
  }
  return new Response("ok", { status: 200 });
}
