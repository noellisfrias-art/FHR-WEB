import { randomBytes, createHash } from "node:crypto";
import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, requireFhrAdmin } from "../_lib/auth.js";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");

  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Método no permitido." });
  }

  try {
    const auth = await getAuthenticatedUser(request);
    if (auth.error) {
      return response.status(auth.error.status).json({ error: auth.error.message });
    }

    const authorization = await requireFhrAdmin(auth.user);
    if (authorization.error) {
      return response.status(authorization.error.status).json({ error: authorization.error.message });
    }

    const personId = String(request.body?.personId ?? "");
    if (!/^\d{1,18}$/.test(personId) || BigInt(personId) <= 0n) {
      return response.status(400).json({ error: "personId debe ser un identificador válido." });
    }

    const code = randomBytes(16).toString("hex").toUpperCase();
    const codeHash = createHash("sha256").update(code, "utf8").digest("hex");

    const supabase = getSupabaseAdmin();
    const { error } = await supabase.rpc("issue_player_link_code", {
      p_person_id: personId,
      p_code_hash: codeHash,
      p_created_by_auth_user_id: auth.user.id
    });

    if (error) {
      return response.status(400).json({
        error: "No se pudo emitir el código. Verifica que el jugador exista, esté aprobado, activo y aún no esté vinculado."
      });
    }

    return response.status(201).json({
      ok: true,
      code,
      expiresInMinutes: 30,
      message: "Muestra este código al jugador una sola vez. No se almacena en texto legible."
    });
  } catch (_error) {
    return response.status(500).json({ error: "Error interno al generar el código de vinculación." });
  }
}
