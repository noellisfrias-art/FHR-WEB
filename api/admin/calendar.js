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
  const rounds = [];
  for (let round = 0; round < rotation.length - 1; round++) {
    const games = [];
    for (let i = 0; i < rotation.length / 2; i++) {
      const left = rotation[i];
      const right = rotation[rotation.length - 1 - i];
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
      const seasonId = req.query?.seasonId;
      let query = db.from("matches")
        .select("id,season_id,tier_id,matchday,scheduled_at,status,home:teams!matches_home_team_id_fkey(id,name,franchise:franchises(name,short_name)),away:teams!matches_away_team_id_fkey(id,name,franchise:franchises(name,short_name)),tier:tiers(name,level),result:match_results(home_score,away_score,winner_team_id)")
        .order("tier_id").order("matchday").order("id");
      if (seasonId && /^\d{1,18}$/.test(String(seasonId))) {
        query = query.eq("season_id", Number(seasonId));
      } else {
        const { data: current, error: seasonError } = await db.from("seasons")
          .select("id").eq("is_current", true).maybeSingle();
        if (seasonError) throw seasonError;
        if (!current) return res.status(200).json({ ok: true, season: null, matches: [] });
        query = query.eq("season_id", current.id);
      }
      const { data, error } = await query;
      if (error) throw error;
      return res.status(200).json({ ok: true, matches: data || [] });
    }

    const auth = await getAuthenticatedUser(req);
    if (auth.error) return res.status(auth.error.status).json({ ok: false, error: auth.error.message });
    const access = await requireFhrAdmin(auth.user);
    if (access.error) return res.status(access.error.status).json({ ok: false, error: access.error.message });
    if (access.role !== "super_admin") {
      return res.status(403).json({ ok: false, error: "Solo Super Admin puede administrar el calendario." });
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
    if (season.phase !== "preseason" || season.status === "completed") {
      return res.status(409).json({ ok: false, error: "El calendario solo puede generarse durante la pretemporada." });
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

    const { data: approvedRegistrations, error: registrationsError } = await db
      .from("season_franchise_tier_registrations")
      .select("franchise_id,tier_id")
      .eq("season_id", seasonId)
      .eq("status", "approved");
    if (registrationsError) throw registrationsError;
    if (!approvedRegistrations?.length) {
      return res.status(422).json({ ok: false, error: "No hay franquicias inscritas y aprobadas por Tier para esta temporada. Primero abre las inscripciones y aprueba las solicitudes de los GM." });
    }
    const approvedKeys = new Set(approvedRegistrations.map(row => String(row.franchise_id) + ":" + String(row.tier_id)));
    const { data: teams, error: teamsError } = await db.from("teams")
      .select("id,name,tier_id,franchise_id")
      .eq("is_active", true).order("id");
    if (teamsError) throw teamsError;
    const { data: tiers, error: tiersError } = await db.from("tiers")
      .select("id,name,level").eq("is_active", true).order("sort_order");
    if (tiersError) throw tiersError;

    if (!tiers || tiers.length !== 4) {
      return res.status(422).json({ ok: false, error: "Se requieren exactamente cuatro Tiers activos para generar el calendario FHR." });
    }

    const rows = [];
    const tierSummary = [];
    for (const tier of tiers) {
      const group = (teams || []).filter(team =>
        Number(team.tier_id) === Number(tier.id) &&
        approvedKeys.has(String(team.franchise_id) + ":" + String(team.tier_id))
      );
      const franchiseIds = new Set(group.map(team => Number(team.franchise_id)));
      if (group.length !== 12 || franchiseIds.size !== 12) {
        return res.status(422).json({
          ok: false,
          error: tier.name + ": se requieren 12 equipos activos, uno por cada franquicia. Actualmente hay " + group.length + " equipos y " + franchiseIds.size + " franquicias."
        });
      }

      const rounds = roundRobin(group);
      if (rounds.length !== 11 || rounds.some(round => round.length !== 6)) {
        throw new Error("La generación de enfrentamientos no produjo 11 jornadas completas para " + tier.name + ".");
      }
      rounds.forEach((games, index) => games.forEach(game => {
        rows.push({
          season_id: seasonId,
          tier_id: tier.id,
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
      tierSummary.push({ name: tier.name, teams: group.length, matchdays: rounds.length, matches: rounds.length * 6 });
    }

    if (rows.length !== 264) {
      throw new Error("El calendario no alcanzó los 264 partidos esperados; no se guardó.");
    }

    // Una sola inserción: PostgreSQL confirma los 264 partidos juntos o revierte todo.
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
      matchdays: 11,
      matchesPerMatchday: 6
    });
  } catch (error) {
    console.error("FHR calendar admin error:", error);
    return res.status(500).json({ ok: false, error: "No fue posible administrar el calendario." });
  }
}
