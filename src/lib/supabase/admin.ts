import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Cliente com a chave de serviço (ignora RLS). Usar só em ações do administrador, no servidor. */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
