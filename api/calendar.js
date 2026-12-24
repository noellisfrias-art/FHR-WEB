import { getSupabaseAdmin } from "./_lib/supabaseAdmin.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Método no permitido." });
  }
  try {
    const db = getSupabaseAdmin();
    const seasonId = req.query?.seasonId;
    let query = db.from("matches")
      .select("id,season_id,tier_id,matchday,scheduled_at,status,home:teams!matches_home_team_id_fkey(id,name,franchise:franchises(name,short_name)),away:teams!matches_away_team_id_fkey(id,name,franchise:franchises(name,short_name)),tier:tiers(name,level),result:match_results(home_score,away_score,winner_team_id)")
      .order("tier_id").order("matchday").order("id");
    if (seasonId && /^\d{1,18}$/.test(String(seasonId))) query = query.eq("season_id", Number(seasonId));
    else {
      const { data: current, error: seasonError } = await db.from("seasons").select("id").eq("is_current", true).maybeSingle();
      if (seasonError) throw seasonError;
      if (!current) return res.status(200).json({ ok: true, season: null, matches: [] });
      query = query.eq("season_id", current.id);
    }
    const { data, error } = await query;
    if (error) throw error;
    return res.status(200).json({ ok: true, matches: data || [] });
  } catch (error) {
    console.error("FHR public calendar error:", error);
    return res.status(500).json({ ok: false, error: "No fue posible cargar el calendario." });
  }
}
