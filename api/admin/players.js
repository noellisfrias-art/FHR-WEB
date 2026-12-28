import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, requireFhrAdmin } from "../_lib/auth.js";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");

  if (!["GET", "POST"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST");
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

    const rawPage = Number.parseInt(request.query?.page ?? "1", 10);
    const page = Number.isInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 10000) : 1;
    const pageSize = 100;
    const from = (page - 1) * pageSize;
    const supabase = getSupabaseAdmin();

    if (request.method === "POST") {
      if (authorization.role !== "super_admin") {
        return response.status(403).json({ error: "Solo Super Admin puede revisar MMR y asignar Tiers." });
      }
      const personId = Number(request.body?.personId);
      const accountId = Number(request.body?.accountId);
      const highestMmr = Number(request.body?.mmr);
      if (!Number.isSafeInteger(personId) || personId <= 0 ||
          !Number.isSafeInteger(accountId) || accountId <= 0 ||
          !Number.isSafeInteger(highestMmr) || highestMmr < 0 || highestMmr > 3000) {
        return response.status(400).json({ error: "Jugador, cuenta o MMR máximo verificado no válidos." });
      }
      const { data: season, error: seasonError } = await supabase
        .from("seasons").select("id,name,status,phase").eq("is_current", true).maybeSingle();
      if (seasonError) throw seasonError;
      if (!season) return response.status(409).json({ error: "No hay una temporada actual para registrar la revisión." });
      if (season.status !== "active" || season.phase !== "preseason") {
        return response.status(409).json({ error: "Las revisiones MMR y la asignación inicial de Tier solo pueden registrarse durante la pretemporada." });
      }

      const [{ data: account, error: accountError }, { data: tiers, error: tiersError }] = await Promise.all([
        supabase.from("player_game_accounts")
          .select("id,person_id,tracker_url").eq("id", accountId).eq("person_id", personId).maybeSingle(),
        supabase.from("season_tier_settings")
          .select("tier_id,tier_name,mmr_min,mmr_max,salary_cap").eq("season_id", season.id).eq("is_active", true).order("sort_order")
      ]);
      if (accountError) throw accountError;
      if (tiersError) throw tiersError;
      if (!account || !account.tracker_url) {
        return response.status(400).json({ error: "La cuenta de Tracker no corresponde al jugador o no tiene enlace." });
      }
      if (!tiers?.length) {
        return response.status(409).json({ error: "Primero configura los rangos MMR de los Tiers para esta temporada." });
      }
      const tier = (tiers || []).find(item => highestMmr >= item.mmr_min && highestMmr <= item.mmr_max);
      if (!tier) {
        return response.status(400).json({ error: "El MMR máximo verificado no pertenece a ningún rango activo de esta temporada." });
      }
      const { data: review, error: reviewError } = await supabase
        .from("player_season_tier_reviews")
        .insert({
          season_id: season.id,
          person_id: personId,
          player_game_account_id: accountId,
          tracker_status: "verified",
          mmr: highestMmr,
          mmr_1v1: null,
          mmr_2v2: null,
          mmr_3v3: null,
          highest_mmr_mode: null,
          tier_id: tier.tier_id,
          reviewer_auth_user_id: auth.user.id,
          review_notes: typeof request.body?.reviewNotes === "string" ? request.body.reviewNotes.trim().slice(0, 1000) || null : null
        })
        .select("id,season_id,person_id,mmr,mmr_1v1,mmr_2v2,mmr_3v3,highest_mmr_mode,tier_id,reviewed_at")
        .single();
      if (reviewError) throw reviewError;
      return response.status(200).json({ ok: true, review, tier: { id: tier.tier_id, name: tier.tier_name, mmr_min: tier.mmr_min, mmr_max: tier.mmr_max, salary_cap: tier.salary_cap } });
    }

    const { data, error, count } = await supabase
      .from("people")
      .select("id, player_code, gamertag, platform, auth_user_id, discord_user_id", { count: "exact" })
      .eq("registration_status", "approved")
      .eq("is_active", true)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      return response.status(500).json({ error: "No fue posible consultar el padrón de jugadores." });
    }

    const players = data ?? [];
    if (players.length) {
      const { data: accounts, error: accountsError } = await supabase
        .from("player_game_accounts")
        .select("id, person_id, platform, tracker_url")
        .in("person_id", players.map(player => player.id))
        .order("id", { ascending: true });
      if (accountsError) {
        return response.status(500).json({ error: "No fue posible consultar las cuentas de juego del padrón." });
      }
      const accountsByPerson = new Map();
      for (const account of accounts ?? []) {
        if (!accountsByPerson.has(account.person_id)) accountsByPerson.set(account.person_id, []);
        accountsByPerson.get(account.person_id).push(account);
      }
      for (const player of players) player.accounts = accountsByPerson.get(player.id) ?? [];
    }

    const { data: season, error: seasonError } = await supabase.from("seasons")
      .select("id,name,season_number").eq("is_current", true).maybeSingle();
    if (seasonError) throw seasonError;
    const { data: seasonTierRows, error: tiersError } = season
      ? await supabase.from("season_tier_settings")
          .select("tier_id,tier_name,mmr_min,mmr_max,salary_cap,sort_order")
          .eq("season_id", season.id).eq("is_active", true).order("sort_order", { ascending: true })
      : { data: [], error: null };
    if (tiersError) throw tiersError;
    const tiers = (seasonTierRows || []).map(tier => ({
      id: tier.tier_id, name: tier.tier_name, mmr_min: tier.mmr_min,
      mmr_max: tier.mmr_max, salary_cap: tier.salary_cap
    }));
    let reviews = [];
    if (season && players.length) {
      const { data: reviewRows, error: reviewError } = await supabase
        .from("player_season_tier_reviews")
        .select("id,person_id,player_game_account_id,mmr,mmr_1v1,mmr_2v2,mmr_3v3,highest_mmr_mode,tier_id,reviewed_at")
        .eq("season_id", season.id)
        .in("person_id", players.map(player => player.id))
        .order("reviewed_at", { ascending: false })
        .order("id", { ascending: false });
      if (reviewError) throw reviewError;
      reviews = reviewRows || [];
    }
    const latestByPerson = new Map();
    for (const review of reviews) {
      if (!latestByPerson.has(review.person_id)) latestByPerson.set(review.person_id, review);
    }
    for (const player of players) {
      player.latestTierReview = latestByPerson.get(player.id) || null;
    }

    return response.status(200).json({
      ok: true,
      page,
      pageSize,
      total: count ?? 0,
      season,
      tiers: tiers || [],
      players
    });
  } catch (_error) {
    return response.status(500).json({ error: "Error interno al consultar los jugadores." });
  }
}
