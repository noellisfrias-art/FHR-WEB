import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, getDiscordUserId } from "../_lib/auth.js";

const allowedPlatforms = new Set(["Xbox", "PlayStation", "Steam", "Epic Games", "Nintendo Switch"]);
const registrationFields = "id, player_code, gamertag, platform, registration_status, created_at";

function respond(res, status, body) {
  return res.status(status).json(body);
}

function validateAccounts(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 10) {
    return { error: "Agrega entre 1 y 10 cuentas de Rocket League." };
  }
  const seen = new Set();
  const accounts = [];
  for (const item of input) {
    const platform = typeof item?.platform === "string" ? item.platform.trim() : "";
    const trackerUrl = typeof item?.trackerUrl === "string" ? item.trackerUrl.trim() : "";
    if (!allowedPlatforms.has(platform)) return { error: "Selecciona una plataforma válida para cada cuenta." };
    let parsed;
    try { parsed = new URL(trackerUrl); } catch { return { error: "Cada cuenta necesita un enlace válido de Rocket League Tracker." }; }
    if (parsed.protocol !== "https:" || !["rocketleague.tracker.network", "www.rocketleague.tracker.network"].includes(parsed.hostname.toLowerCase())) {
      return { error: "Los enlaces deben pertenecer a https://rocketleague.tracker.network/." };
    }
    const normalized = parsed.toString();
    if (seen.has(normalized)) return { error: "No repitas el mismo enlace de Tracker." };
    seen.add(normalized);
    accounts.push({ platform, tracker_url: normalized });
  }
  return { accounts };
}

function legacyPlatform(platform) {
  if (platform === "Steam" || platform === "Epic Games") return "PC";
  if (platform === "Nintendo Switch") return "Switch";
  return platform;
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
    if (!discordUserId) return respond(res, 403, { ok: false, error: "No se pudo verificar tu identidad de Discord. Cierra sesión e inicia nuevamente con Discord." });

    const supabase = getSupabaseAdmin();
    const { data: ownRegistration, error: ownError } = await supabase
      .from("people").select(registrationFields).eq("auth_user_id", user.id).maybeSingle();
    if (ownError) throw ownError;

    if (req.method === "GET") {
      if (ownRegistration) {
        const { data: accounts, error: accountsError } = await supabase
          .from("player_game_accounts").select("id, platform, tracker_url, created_at")
          .eq("person_id", ownRegistration.id).order("id", { ascending: true });
        if (accountsError) throw accountsError;
        return respond(res, 200, { ok: true, registration: { ...ownRegistration, accounts: accounts || [] } });
      }
      const { data: discordRecord, error: discordError } = await supabase
        .from("people").select("id").eq("discord_user_id", discordUserId).maybeSingle();
      if (discordError) throw discordError;
      if (discordRecord) return respond(res, 200, { ok: true, registration: null, needsAdminLink: true });
      return respond(res, 200, { ok: true, registration: null, needsAdminLink: false });
    }

    const gamertag = typeof req.body?.gamertag === "string" ? req.body.gamertag.trim() : "";
    const validated = validateAccounts(req.body?.accounts);
    if (gamertag.length < 2 || gamertag.length > 64) return respond(res, 400, { ok: false, error: "El gamertag debe tener entre 2 y 64 caracteres." });
    if (validated.error) return respond(res, 400, { ok: false, error: validated.error });
    if (ownRegistration) return respond(res, 409, { ok: false, error: "Tu cuenta ya tiene una solicitud o registro FHR.", registration: ownRegistration });

    const { data: discordRecord, error: discordError } = await supabase
      .from("people").select("id").eq("discord_user_id", discordUserId).maybeSingle();
    if (discordError) throw discordError;
    if (discordRecord) return respond(res, 409, { ok: false, error: "Tu cuenta de Discord ya está asociada a un registro del padrón. Contacta a la administración para completar la vinculación." });

    const firstAccount = validated.accounts[0];
    const { data: registration, error: insertError } = await supabase
      .from("people").insert({
        gamertag,
        platform: legacyPlatform(firstAccount.platform),
        registration_status: "pending",
        is_active: true,
        auth_user_id: user.id,
        discord_user_id: discordUserId
      }).select(registrationFields).single();

    if (insertError) {
      if (insertError.code === "23505") return respond(res, 409, { ok: false, error: "Esta cuenta ya tiene un registro FHR. Actualiza la página para consultar su estado." });
      throw insertError;
    }

    const accountRows = validated.accounts.map(account => ({ ...account, person_id: registration.id }));
    const { error: accountInsertError } = await supabase.from("player_game_accounts").insert(accountRows);
    if (accountInsertError) {
      await supabase.from("people").delete().eq("id", registration.id);
      if (accountInsertError.code === "23505") return respond(res, 409, { ok: false, error: "Uno de esos enlaces de Tracker ya está registrado en FHR." });
      console.error("Player game accounts insert error:", accountInsertError);
      return respond(res, 500, { ok: false, error: "No fue posible guardar todas las cuentas. No se creó el registro; inténtalo nuevamente." });
    }

    return respond(res, 201, { ok: true, registration: { ...registration, accounts: accountRows } });
  } catch (error) {
    console.error("Player registration error:", error);
    return respond(res, 500, { ok: false, error: "No fue posible consultar o guardar tu registro. Intenta nuevamente." });
  }
}
