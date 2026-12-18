import { createHash } from "node:crypto";
import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, getDiscordUserId } from "../_lib/auth.js";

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

    const discordUserId = getDiscordUserId(auth.user);
    if (!discordUserId) {
      return response.status(403).json({
        error: "No se pudo verificar una identidad de Discord en esta sesión. Cierra sesión e inicia sesión nuevamente con Discord."
      });
    }

    const code = String(request.body?.code ?? "").trim().toUpperCase();
    if (!/^[0-9A-F]{32}$/.test(code)) {
      return response.status(400).json({ error: "El código debe tener 32 caracteres hexadecimales." });
    }

    const codeHash = createHash("sha256").update(code, "utf8").digest("hex");
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("consume_player_link_code", {
      p_code_hash: codeHash,
      p_auth_user_id: auth.user.id,
      p_discord_user_id: discordUserId
    });

    if (error) {
      return response.status(400).json({
        error: "No se pudo completar la vinculación. El código puede ser incorrecto, haber caducado, estar usado o no corresponder a un jugador elegible."
      });
    }

    return response.status(200).json({
      ok: true,
      playerCode: data,
      message: "Tu cuenta de Discord quedó vinculada al padrón FHR."
    });
  } catch (_error) {
    return response.status(500).json({ error: "Error interno al vincular la cuenta." });
  }
}
