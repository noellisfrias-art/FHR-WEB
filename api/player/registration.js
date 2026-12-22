import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, getDiscordUserId } from "../_lib/auth.js";

const allowedPlatforms = new Set(["Xbox", "PlayStation", "PC", "Switch"]);
const registrationFields = "id, player_code, gamertag, platform, registration_status, created_at";

function respond(res, status, body) {
  return res.status(status).json(body);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return respond(res, 405, { ok: false, error: "Método no permitido." });
  }

  try {
    const auth = await getAuthenticatedUser(req);
    if (auth.error) return respond(res, auth.error.status, { ok: false, error: auth.error.message });

    const user = auth.user;
    const discordUserId = getDiscordUserId(user);
    if (!discordUserId) {
      return respond(res, 403, {
        ok: false,
        error: "No se pudo verificar tu identidad de Discord. Cierra sesión e inicia nuevamente con Discord."
      });
    }

    const supabase = getSupabaseAdmin();

    const { data: ownRegistration, error: ownError } = await supabase
      .from("people")
      .select(registrationFields)
      .eq("auth_user_id", user.id)
      .maybeSingle();

    if (ownError) throw ownError;

    if (req.method === "GET") {
      if (ownRegistration) return respond(res, 200, { ok: true, registration: ownRegistration });

      const { data: discordRecord, error: discordError } = await supabase
        .from("people")
        .select("id")
        .eq("discord_user_id", discordUserId)
        .maybeSingle();

      if (discordError) throw discordError;
      if (discordRecord) {
        return respond(res, 200, {
          ok: true,
          registration: null,
          needsAdminLink: true
        });
      }

      return respond(res, 200, { ok: true, registration: null, needsAdminLink: false });
    }

    const gamertag = typeof req.body?.gamertag === "string" ? req.body.gamertag.trim() : "";
    const platform = typeof req.body?.platform === "string" ? req.body.platform : "";

    if (gamertag.length < 2 || gamertag.length > 64) {
      return respond(res, 400, { ok: false, error: "El gamertag debe tener entre 2 y 64 caracteres." });
    }
    if (!allowedPlatforms.has(platform)) {
      return respond(res, 400, { ok: false, error: "Selecciona una plataforma válida." });
    }

    if (ownRegistration) {
      return respond(res, 409, {
        ok: false,
        error: "Tu cuenta ya tiene una solicitud o registro FHR.",
        registration: ownRegistration
      });
    }

    const { data: discordRecord, error: discordError } = await supabase
      .from("people")
      .select("id")
      .eq("discord_user_id", discordUserId)
      .maybeSingle();

    if (discordError) throw discordError;
    if (discordRecord) {
      return respond(res, 409, {
        ok: false,
        error: "Tu cuenta de Discord ya está asociada a un registro del padrón. Contacta a la administración para completar la vinculación."
      });
    }

    const { data: registration, error: insertError } = await supabase
      .from("people")
      .insert({
        gamertag,
        platform,
        registration_status: "pending",
        is_active: true,
        auth_user_id: user.id,
        discord_user_id: discordUserId
      })
      .select(registrationFields)
      .single();

    if (insertError) {
      if (insertError.code === "23505") {
        return respond(res, 409, { ok: false, error: "Esta cuenta ya tiene un registro FHR. Actualiza la página para consultar su estado." });
      }
      throw insertError;
    }

    return respond(res, 201, { ok: true, registration });
  } catch (error) {
    console.error("Player registration error:", error);
    return respond(res, 500, { ok: false, error: "No fue posible consultar o guardar tu registro. Intenta nuevamente." });
  }
}
