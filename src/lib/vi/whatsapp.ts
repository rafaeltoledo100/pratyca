import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION ?? "v23.0";

// Confere a assinatura X-Hub-Signature-256 que a Meta manda em cada webhook.
export function validSignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

async function graph(path: string, body: unknown) {
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message: string } };
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${json.error?.message ?? "erro desconhecido"}`);
  return json;
}

export async function sendText(to: string, text: string): Promise<string | undefined> {
  const json = await graph("messages", {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: { preview_url: false, body: text.slice(0, 4000) },
  });
  return json.messages?.[0]?.id;
}

// Marca como lida e mostra "digitando..." enquanto a Vi pensa.
export async function markReadTyping(messageId: string) {
  await graph("messages", {
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
    typing_indicator: { type: "text" },
  }).catch(() => undefined);
}

export type IncomingMessage = {
  id: string;
  from: string;
  name: string | null;
  text: string | null; // null = tipo que a Vi ainda não lê (áudio, imagem...)
  kind: string;
};

type WebhookBody = {
  entry?: {
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id: string; profile?: { name?: string } }[];
        messages?: {
          id: string;
          from: string;
          type: string;
          text?: { body: string };
          button?: { text: string };
          interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
        }[];
      };
    }[];
  }[];
};

export function extractMessages(body: WebhookBody): IncomingMessage[] {
  const out: IncomingMessage[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (change.field !== "messages" || !v?.messages) continue;
      if (v.metadata?.phone_number_id && v.metadata.phone_number_id !== process.env.WHATSAPP_PHONE_NUMBER_ID) continue;
      for (const m of v.messages) {
        const contact = v.contacts?.find((c) => c.wa_id === m.from);
        const text =
          m.type === "text" ? m.text?.body ?? null
          : m.type === "button" ? m.button?.text ?? null
          : m.type === "interactive" ? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null
          : null;
        out.push({ id: m.id, from: m.from, name: contact?.profile?.name ?? null, text, kind: m.type });
      }
    }
  }
  return out;
}
