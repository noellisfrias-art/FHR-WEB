import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, requireFhrAdmin } from "../_lib/auth.js";

const ALLOWED_PLATFORMS = new Set(["Xbox", "PlayStation", "PC", "Switch"]);

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");

  if (!["GET", "POST", "PATCH"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST, PATCH");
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

    const supabase = getSupabaseAdmin();

    if (request.method === "GET") {
      const rawPage = Number.parseInt(request.query?.page ?? "1", 10);
      const page = Number.isInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 10000) : 1;
      const pageSize = 100;
      const from = (page - 1) * pageSize;
      const { data, error, count } = await supabase
        .from("people")
        .select("id, gamertag, platform, created_at", { count: "exact" })
        .eq("registration_status", "pending")
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) {
        return response.status(500).json({ error: "No fue posible consultar las solicitudes pendientes." });
      }

      const registrations = data ?? [];
      if (registrations.length) {
        const { data: accounts, error: accountsError } = await supabase
          .from("player_game_accounts")
          .select("person_id, platform, tracker_url")
          .in("person_id", registrations.map(item => item.id))
          .order("id", { ascending: true });
        if (accountsError) {
          return response.status(500).json({ error: "No fue posible consultar las cuentas de las solicitudes." });
        }
        const accountsByPerson = new Map();
        for (const account of accounts ?? []) {
          if (!accountsByPerson.has(account.person_id)) accountsByPerson.set(account.person_id, []);
          accountsByPerson.get(account.person_id).push(account);
        }
        for (const registration of registrations) registration.accounts = accountsByPerson.get(registration.id) ?? [];
      }

      return response.status(200).json({
        ok: true,
        page,
        pageSize,
        total: count ?? 0,
        registrations
      });
    }

    if (request.method === "POST") {
      const gamertag = typeof request.body?.gamertag === "string" ? request.body.gamertag.trim() : "";
      const platform = typeof request.body?.platform === "string" ? request.body.platform.trim() : "";

      if (gamertag.length < 2 || gamertag.length > 64) {
        return response.status(400).json({ error: "El gamertag debe tener entre 2 y 64 caracteres." });
      }
      if (!ALLOWED_PLATFORMS.has(platform)) {
        return response.status(400).json({ error: "Selecciona una plataforma válida." });
      }

      const { data, error } = await supabase
        .from("people")
        .insert({
          gamertag,
          platform,
          registration_status: "pending",
          is_active: true
        })
        .select("id, gamertag, platform, registration_status, created_at")
        .single();

      if (error) {
        return response.status(500).json({ error: "No fue posible registrar al jugador. Verifica los permisos de la base de datos." });
      }

      return response.status(201).json({ ok: true, registration: data });
    }

    const personId = String(request.body?.personId ?? "");
    const decision = request.body?.decision;
    if (!/^\d{1,18}$/.test(personId) || BigInt(personId) <= 0n) {
      return response.status(400).json({ error: "personId debe ser un identificador válido." });
    }
    if (!["approve", "reject"].includes(decision)) {
      return response.status(400).json({ error: "La decisión debe ser approve o reject." });
    }

    const registrationStatus = decision === "approve" ? "approved" : "rejected";
    const { data, error } = await supabase
      .from("people")
      .update({ registration_status: registrationStatus })
      .eq("id", personId)
      .eq("registration_status", "pending")
      .select("id, player_code, gamertag, platform, registration_status")
      .maybeSingle();

    if (error) {
      return response.status(500).json({ error: "No fue posible actualizar la solicitud." });
    }
    if (!data) {
      return response.status(409).json({ error: "La solicitud ya no está pendiente o no existe. Actualiza la lista." });
    }

    if (decision === "approve") {
      const { data: season, error: seasonError } = await supabase
        .from("seasons")
        .select("id")
        .eq("is_current", true)
        .maybeSingle();
      if (seasonError) throw seasonError;
      if (!season) {
        return response.status(409).json({
          ok: false,
          registration: data,
          error: "El registro fue aprobado, pero no existe una temporada actual para incorporarlo como DE."
        });
      }

      const { error: participationError } = await supabase
        .from("season_player_participation")
        .upsert({
          person_id: data.id,
          season_id: season.id,
          player_status: "DE"
        }, { onConflict: "person_id,season_id" });
      if (participationError) throw participationError;
    }

    return response.status(200).json({ ok: true, registration: data });
  } catch (_error) {
    return response.status(500).json({ error: "Error interno al gestionar las solicitudes de jugadores." });
  }
}
