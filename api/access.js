import { getSupabaseAdmin } from "./_lib/supabaseAdmin.js";
import { getAuthenticatedUser, getDiscordUserId } from "./_lib/auth.js";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");

  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ error: "Método no permitido." });
  }

  try {
    const auth = await getAuthenticatedUser(request);
    if (auth.error) {
      return response.status(auth.error.status).json({ error: auth.error.message });
    }

    const discordUserId = getDiscordUserId(auth.user);
    if (!discordUserId) {
      return response.status(403).json({ error: "La sesión no contiene una identidad verificada de Discord." });
    }

    const supabase = getSupabaseAdmin();
    const { data: admin, error: adminError } = await supabase
      .from("admin_users")
      .select("role")
      .eq("auth_user_id", auth.user.id)
      .eq("is_active", true)
      .maybeSingle();
    if (adminError) throw adminError;

    const { data: person, error: personError } = await supabase
      .from("people")
      .select("id, player_code, registration_status, is_active")
      .eq("auth_user_id", auth.user.id)
      .maybeSingle();
    if (personError) throw personError;

    let franchises = [];
    if (person?.is_active) {
      const { data: staffRows, error: staffError } = await supabase
        .from("franchise_staff")
        .select("id, franchise_id, role, start_date, end_date")
        .eq("person_id", person.id)
        .eq("is_active", true)
        .in("role", ["GM", "AGM"]);
      if (staffError) throw staffError;

      const activeStaff = (staffRows || []).filter(row =>
        (!row.start_date || row.start_date <= new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date())) &&
        (!row.end_date || row.end_date >= new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date()))
      );

      if (activeStaff.length) {
        const ids = [...new Set(activeStaff.map(row => row.franchise_id))];
        const { data: franchiseRows, error: franchiseError } = await supabase
          .from("franchises")
          .select("id, name, short_name, logo_url")
          .in("id", ids)
          .eq("is_active", true);
        if (franchiseError) throw franchiseError;

        const byId = new Map((franchiseRows || []).map(row => [row.id, row]));
        franchises = activeStaff
          .filter(row => byId.has(row.franchise_id))
          .map(row => ({
            id: row.franchise_id,
            name: byId.get(row.franchise_id).name,
            short_name: byId.get(row.franchise_id).short_name,
            logo_url: byId.get(row.franchise_id).logo_url,
            role: row.role,
            start_date: row.start_date,
            end_date: row.end_date
          }));
      }
    }

    const role = admin?.role ||
      (franchises.length ? "franchise_staff" :
        (person?.is_active && person.registration_status === "approved" ? "player" : "registered_user"));

    let currentSeason = null;
    let seasonPlayerStatus = null;
    if (person?.is_active && person.registration_status === "approved") {
      const { data: season, error: seasonError } = await supabase
        .from("seasons")
        .select("id, name, season_number, status")
        .eq("is_current", true)
        .maybeSingle();
      if (seasonError) throw seasonError;
      currentSeason = season || null;

      if (currentSeason) {
        const { data: participation, error: participationError } = await supabase
          .from("season_player_participation")
          .select("player_status")
          .eq("person_id", person.id)
          .eq("season_id", currentSeason.id)
          .maybeSingle();
        if (participationError) throw participationError;
        seasonPlayerStatus = participation?.player_status || null;
      }
    }

    return response.status(200).json({
      ok: true,
      authenticated: true,
      discordIdentityVerified: true,
      role,
      isAdmin: Boolean(admin),
      person: person ? {
        id: person.id,
        player_code: person.player_code,
        registration_status: person.registration_status,
        is_active: person.is_active
      } : null,
      currentSeason,
      seasonPlayerStatus,
      isPermanentFreeAgent: seasonPlayerStatus === "PFA",
      franchises
    });
  } catch (error) {
    console.error("FHR access resolution error:", error);
    return response.status(500).json({ error: "No fue posible resolver tus permisos FHR." });
  }
}
