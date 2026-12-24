import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, requireFhrAdmin } from "../_lib/auth.js";

function validId(value) {
  return /^\d{1,18}$/.test(String(value ?? "")) && BigInt(value) > 0n;
}
function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + "T12:00:00Z"));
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
  if (rotation.length % 2) rotation.push(null);
  const rounds = [];
  for (let round = 0; round < rotation.length - 1; round++) {
    const games = [];
    for (let i = 0; i < rotation.length / 2; i++) {
      const left = rotation[i], right = rotation[rotation.length - 1 - i];
      if (left && right) {
        const flip = Math.random() < 0.5;
        games.push({ home_team_id: flip ? left.id : right.id, away_team_id: flip ? right.id : left.id });
      }
    }
    rounds.push(games);
    rotation.splice(1, 0, rotation.pop());
  }
  return rounds;
}
function addDays(date, days) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Método no permitido." });
  }
  try {
    const auth = await getAuthenticatedUser(req);
    if (auth.error) return res.status(auth.error.status).json({ ok: false, error: auth.error.message });
    const access = await requireFhrAdmin(auth.user);
    if (access.error) return res.status(access.error.status).json({ ok: false, error: access.error.message });
    if (access.role !== "super_admin") return res.status(403).json({ ok: false, error: "Solo Super Admin puede administrar el calendario." });

    const db = getSupabaseAdmin();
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
    if (!validId(body.seasonId)) return res.status(400).json({ ok: false, error: "Selecciona una temporada válida." });
    if (body.startDate && !validDate(body.startDate)) return res.status(400).json({ ok: false, error: "La fecha inicial debe tener formato AAAA-MM-DD." });
    const seasonId = Number(body.seasonId);
    const { data: season, error: seasonError } = await db.from("seasons").select("id,name").eq("id", seasonId).maybeSingle();
    if (seasonError) throw seasonError;
    if (!season) return res.status(404).json({ ok: false, error: "La temporada no existe." });

    const { data: existing, error: existingError } = await db.from("matches").select("id,status").eq("season_id", seasonId).limit(1);
    if (existingError) throw existingError;
    if (existing?.length) return res.status(409).json({ ok: false, error: "Esta temporada ya tiene partidos. No se generó otro calendario para evitar duplicados." });

    const { data: teams, error: teamsError } = await db.from("teams")
      .select("id,name,tier_id,franchise_id,franchise:franchises!teams_franchise_id_fkey(name)")
      .eq("is_active", true).order("id");
    if (teamsError) throw teamsError;
    const { data: tiers, error: tiersError } = await db.from("tiers").select("id,name,level").eq("is_active", true).order("sort_order");
    if (tiersError) throw tiersError;

    const rows = [];
    for (const tier of tiers || []) {
      const group = (teams || []).filter(team => team.tier_id === tier.id);
      if (group.length < 2) continue;
      const rounds = roundRobin(group);
      rounds.forEach((games, index) => games.forEach(game => {
        rows.push({
          season_id: seasonId, tier_id: tier.id,
          home_team_id: game.home_team_id, away_team_id: game.away_team_id,
          matchday: index + 1,
          scheduled_at: body.startDate ? new Date(addDays(body.startDate, index * 7) + "T20:00:00-06:00").toISOString() : null,
          status: "scheduled", created_by: auth.user.id
        });
      }));
    }
    if (!rows.length) return res.status(422).json({ ok: false, error: "No hay suficientes equipos activos para generar el calendario." });
    const { data: inserted, error: insertError } = await db.from("matches").insert(rows).select("id");
    if (insertError) throw insertError;
    return res.status(201).json({
      ok: true, season: season.name, totalMatches: inserted?.length || rows.length,
      tiers: (tiers || []).map(t => ({ name: t.name, teams: (teams || []).filter(x => x.tier_id === t.id).length })),
      matchdays: Math.max(...rows.map(x => x.matchday))
    });
  } catch (error) {
    console.error("FHR calendar admin error:", error);
    return res.status(500).json({ ok: false, error: "No fue posible administrar el calendario." });
  }
}
