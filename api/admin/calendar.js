import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, requireFhrAdmin } from "../_lib/auth.js";

function validId(value) {
  return /^\d{1,18}$/.test(String(value ?? "")) && BigInt(value) > 0n;
}
function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
function roundRobin(teams) {
  const rotation = shuffled(teams);
  if (rotation.length % 2 === 1) rotation.push(null);
  const rounds = [];
  for (let round = 0; round < rotation.length - 1; round++) {
    const games = [];
    for (let i = 0; i < rotation.length / 2; i++) {
      const left = rotation[i];
      const right = rotation[rotation.length - 1 - i];
      if (!left || !right) continue;
      const flip = Math.random() < 0.5;
      games.push({
        home_team_id: flip ? left.id : right.id,
        away_team_id: flip ? right.id : left.id
      });
    }
    rounds.push(games);
    rotation.splice(1, 0, rotation.pop());
  }
  return rounds;
}
function addDays(date, days) {
  const value = new Date(date + "T12:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Método no permitido." });
  }

  try {
    const db = getSupabaseAdmin();
    if (req.method === "GET" && String(req.query?.public || "") === "1") {
      const requestedSeasonId = req.query?.seasonId;
      let seasonQuery = db.from("seasons").select("id,name,is_current");
      if (requestedSeasonId && validId(requestedSeasonId)) {
        seasonQuery = seasonQuery.eq("id", Number(requestedSeasonId));
      } else {
        seasonQuery = seasonQuery.eq("is_current", true);
      }
      const { data: season, error: seasonError } = await seasonQuery.maybeSingle();
      if (seasonError) throw seasonError;
      if (!season) return res.status(200).json({ ok: true, season: null, tiers: [], matches: [] });

      const [{ data: data, error }, { data: settings, error: settingsError }] = await Promise.all([
        db.from("matches")
          .select("id,season_id,tier_id,matchday,scheduled_at,status,home:teams!matches_home_team_id_fkey(id,name,franchise:franchises(name,short_name)),away:teams!matches_away_team_id_fkey(id,name,franchise:franchises(name,short_name)),tier:tiers(name,level),result:match_results(home_score,away_score,winner_team_id)")
          .eq("season_id", season.id).order("tier_id").order("matchday").order("id"),
        db.from("season_tier_settings")
          .select("tier_id,tier_name,tier_level,sort_order")
          .eq("season_id", season.id).eq("is_active", true).order("sort_order")
      ]);
      if (error) throw error;
      if (settingsError) throw settingsError;
      const tiers = (settings || []).map(item => ({
        id: item.tier_id, name: item.tier_name, level: item.tier_level, sort_order: item.sort_order
      }));
      return res.status(200).json({ ok: true, season, tiers, matches: data || [] });
    }

    const auth = await getAuthenticatedUser(req);
    if (auth.error) return res.status(auth.error.status).json({ ok: false, error: auth.error.message });
    const access = await requireFhrAdmin(auth.user);
    if (access.error) return res.status(access.error.status).json({ ok: false, error: access.error.message });
    if (access.role !== "super_admin") {
      return res.status(403).json({ ok: false, error: "Solo Super Admin puede administrar el calendario." });
    }

    if (String(req.query?.handler || "") === "playoffs") {
      const seasonId = req.method === "GET" ? req.query?.seasonId : req.body?.seasonId;
      if (!validId(seasonId)) return res.status(400).json({ ok: false, error: "Selecciona una temporada válida." });
      if (req.method === "GET") {
        const [{ data: series, error: seriesError }, { data: matches, error: matchesError }, { data: season, error: seasonError }] = await Promise.all([
          db.from("playoff_series")
            .select("id,season_id,tier_id,round,series_number,home_team_id,away_team_id,best_of,status,home_wins,away_wins,winner_team_id,next_series_id,home:teams!playoff_series_home_team_id_fkey(id,name,franchise:franchises(name,short_name)),away:teams!playoff_series_away_team_id_fkey(id,name,franchise:franchises(name,short_name)),tier:tiers(name,level)")
            .eq("season_id", seasonId).order("tier_id").order("round").order("series_number"),
          db.from("matches")
            .select("id,season_id,tier_id,playoff_series_id,game_number,home_team_id,away_team_id,status,scheduled_at,result:match_results(home_score,away_score,winner_team_id,confirmed_at)")
            .eq("season_id", seasonId).eq("match_type", "playoffs").order("tier_id").order("playoff_series_id").order("game_number"),
          db.from("seasons").select("id,name,status,phase").eq("id", seasonId).maybeSingle()
        ]);
        if (seriesError) throw seriesError;
        if (matchesError) throw matchesError;
        if (seasonError) throw seasonError;
        return res.status(200).json({ ok: true, season, series: series || [], matches: matches || [] });
      }
      const body = req.body || {};
      if (body.action === "generate") {
        const { data, error } = await db.rpc("fhr_generate_playoffs", {
          p_season_id: String(seasonId), p_actor_id: String(auth.user.id)
        });
        if (error) return res.status(409).json({ ok: false, error: error.message || "No fue posible generar las llaves." });
        return res.status(201).json({ ok: true, generated: data });
      }
      if (body.action === "record_game") {
        if (!validId(body.matchId) || !Number.isInteger(body.homeScore) || !Number.isInteger(body.awayScore)) {
          return res.status(400).json({ ok: false, error: "Partido o marcador no válido." });
        }
        const { data, error } = await db.rpc("fhr_record_playoff_game", {
          p_match_id: String(body.matchId), p_home_score: body.homeScore,
          p_away_score: body.awayScore, p_actor_id: String(auth.user.id)
        });
        if (error) return res.status(409).json({ ok: false, error: error.message || "No fue posible registrar el resultado." });
        return res.status(200).json({ ok: true, result: data });
      }
      return res.status(400).json({ ok: false, error: "Acción de Playoffs no reconocida." });
    }

    if (req.method === "GET") {
      const seasonId = req.query?.seasonId;
      if (!validId(seasonId)) return res.status(400).json({ ok: false, error: "Selecciona una temporada válida." });
      const { data, error } = await db.from("matches")
        .select("id,season_id,tier_id,home_team_id,away_team_id,matchday,scheduled_at,status,home:teams!matches_home_team_id_fkey(id,name,franchise:franchises(name,short_name)),away:teams!matches_away_team_id_fkey(id,name,franchise:franchises(name,short_name)),tier:tiers(name,level),result:match_results(home_score,away_score,winner_team_id)")
        .eq("season_id", seasonId).order("tier_id").order("matchday").order("id");
      if (error) throw error;
      return res.status(200).json({ ok: true, matches: data || [] });
    }

    const body = req.body || {};
    if (!validId(body.seasonId)) {
      return res.status(400).json({ ok: false, error: "Selecciona una temporada válida." });
    }
    if (body.startDate && !validDate(body.startDate)) {
      return res.status(400).json({ ok: false, error: "La fecha inicial debe tener formato AAAA-MM-DD." });
    }

    const seasonId = Number(body.seasonId);
    const { data: season, error: seasonError } = await db.from("seasons")
      .select("id,name,status,phase").eq("id", seasonId).maybeSingle();
    if (seasonError) throw seasonError;
    if (!season) return res.status(404).json({ ok: false, error: "La temporada no existe." });
    if (season.status !== "active" || season.phase !== "preseason") {
      return res.status(409).json({ ok: false, error: "El calendario solo puede generarse durante la pretemporada de una temporada activa." });
    }

    const { data: existing, error: existingError } = await db.from("matches")
      .select("id").eq("season_id", seasonId).limit(1);
    if (existingError) throw existingError;
    if (existing?.length) {
      return res.status(409).json({
        ok: false,
        error: "Esta temporada ya tiene partidos. No se reemplazó el calendario existente."
      });
    }

    const { data: registered, error: registrationsError } = await db
      .from("season_franchise_tier_registrations")
      .select("franchise_id,tier_id")
      .eq("season_id", seasonId)
      .eq("status", "registered");
    if (registrationsError) throw registrationsError;
    if (!registered?.length) {
      return res.status(422).json({ ok: false, error: "Todavía no hay franquicias inscritas por sus GM/AGM en esta temporada." });
    }
    const registeredKeys = new Set(registered.map(row => String(row.franchise_id) + ":" + String(row.tier_id)));
    const { data: teams, error: teamsError } = await db.from("teams")
      .select("id,name,tier_id,franchise_id")
      .eq("is_active", true).order("id");
    if (teamsError) throw teamsError;
    const { data: tierSettings, error: tiersError } = await db.from("season_tier_settings")
      .select("tier_id,tier_name,tier_level,sort_order")
      .eq("season_id", seasonId).eq("is_active", true).order("sort_order");
    if (tiersError) throw tiersError;
    if (!tierSettings?.length) {
      return res.status(422).json({ ok: false, error: "La temporada no tiene Tiers activos configurados." });
    }

    const rows = [];
    const tierSummary = [];
    for (const tier of tierSettings) {
      const group = (teams || []).filter(team =>
        Number(team.tier_id) === Number(tier.tier_id) &&
        registeredKeys.has(String(team.franchise_id) + ":" + String(team.tier_id))
      );
      if (!group.length) continue;
      const franchiseIds = new Set(group.map(team => Number(team.franchise_id)));
      if (group.length !== franchiseIds.size) {
        return res.status(422).json({ ok: false, error: tier.tier_name + ": hay más de un equipo de la misma franquicia inscrito." });
      }
      if (group.length < 2) {
        return res.status(422).json({ ok: false, error: tier.tier_name + ": se necesitan al menos 2 franquicias inscritas para crear enfrentamientos." });
      }
      const rounds = roundRobin(group);
      const expectedRounds = group.length % 2 === 0 ? group.length - 1 : group.length;
      const expectedMatches = group.length * (group.length - 1) / 2;
      const actualMatches = rounds.reduce((sum, round) => sum + round.length, 0);
      if (rounds.length !== expectedRounds || actualMatches !== expectedMatches) {
        throw new Error("La generación de enfrentamientos no produjo una vuelta completa para " + tier.tier_name + ".");
      }
      rounds.forEach((games, index) => games.forEach(game => {
        rows.push({
          season_id: seasonId,
          tier_id: tier.tier_id,
          home_team_id: game.home_team_id,
          away_team_id: game.away_team_id,
          matchday: index + 1,
          scheduled_at: body.startDate
            ? new Date(addDays(body.startDate, index * 7) + "T20:00:00-06:00").toISOString()
            : null,
          status: "scheduled",
          created_by: auth.user.id
        });
      }));
      tierSummary.push({
        tier_id: tier.tier_id, name: tier.tier_name, teams: group.length,
        matchdays: rounds.length, matches: actualMatches,
        byes_per_matchday: group.length % 2
      });
    }
    if (!rows.length) {
      return res.status(422).json({ ok: false, error: "Ningún Tier tiene al menos dos franquicias inscritas." });
    }
    const maxMatchdays = Math.max(...tierSummary.map(tier => tier.matchdays));

    // Una sola inserción: PostgreSQL confirma todos los partidos juntos o revierte todo.
    // El trigger check_team_once_per_matchday serializa jornadas y bloquea duplicados concurrentes.
    const { data: inserted, error: insertError } = await db.from("matches").insert(rows).select("id");
    if (insertError) {
      if (String(insertError.message || "").includes("Un equipo no puede jugar más de un partido")) {
        return res.status(409).json({ ok: false, error: "Otra generación de calendario se ejecutó al mismo tiempo. Actualiza la página y revisa la temporada." });
      }
      throw insertError;
    }

    return res.status(201).json({
      ok: true,
      season: season.name,
      totalMatches: inserted?.length || rows.length,
      tiers: tierSummary,
      matchdays: maxMatchdays,
      matchesPerMatchday: null
    });
  } catch (error) {
    console.error("FHR calendar admin error:", error);
    return res.status(500).json({ ok: false, error: "No fue posible administrar el calendario." });
  }
}
