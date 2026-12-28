import { getSupabaseAdmin } from "./supabaseAdmin.js";
import { getAuthenticatedUser, requireFhrAdmin } from "./auth.js";

function validId(value) {
  return /^\d{1,18}$/.test(String(value ?? "")) && BigInt(value) > 0n;
}

async function ensureSeasonSettings(supabase, seasonId) {
  const { data: existing, error: existingError } = await supabase
    .from("season_tier_settings").select("id").eq("season_id", seasonId).limit(1);
  if (existingError) throw existingError;
  if (existing?.length) return;

  const { data: previousSeason, error: previousSeasonError } = await supabase.from("seasons")
    .select("id").neq("id", seasonId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (previousSeasonError) throw previousSeasonError;

  let previousByTier = new Map();
  if (previousSeason?.id) {
    const { data: previousSettings, error: previousSettingsError } = await supabase
      .from("season_tier_settings")
      .select("tier_id,tier_name,tier_level,sort_order,mmr_min,mmr_max,salary_cap,is_active")
      .eq("season_id", previousSeason.id);
    if (previousSettingsError) throw previousSettingsError;
    previousByTier = new Map((previousSettings || []).map(row => [Number(row.tier_id), row]));
  }

  const { data: tiers, error: tiersError } = await supabase.from("tiers")
    .select("id,name,level,sort_order,mmr_min,mmr_max,salary_cap,is_active")
    .order("sort_order");
  if (tiersError) throw tiersError;
  const rows = (tiers || []).map(t => {
    const previous = previousByTier.get(Number(t.id));
    return {
      season_id: seasonId, tier_id: t.id,
      tier_name: previous?.tier_name || t.name,
      tier_level: previous?.tier_level ?? t.level,
      sort_order: previous?.sort_order ?? t.sort_order,
      mmr_min: previous?.mmr_min ?? (t.mmr_min ?? 0),
      mmr_max: previous?.mmr_max ?? (t.mmr_max ?? (t.mmr_min ?? 0)),
      salary_cap: previous?.salary_cap ?? (t.salary_cap ?? 0),
      is_active: previous?.is_active ?? Boolean(t.is_active)
    };
  });
  if (!rows.length) return;
  const { error } = await supabase.from("season_tier_settings")
    .upsert(rows, { onConflict: "season_id,tier_id", ignoreDuplicates: true });
  if (error) throw error;
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST");
    return response.status(405).json({ error: "Método no permitido." });
  }
  try {
    const auth = await getAuthenticatedUser(request);
    if (auth.error) return response.status(auth.error.status).json({ error: auth.error.message });
    const authorization = await requireFhrAdmin(auth.user);
    if (authorization.error) return response.status(authorization.error.status).json({ error: authorization.error.message });
    if (authorization.role !== "super_admin") {
      return response.status(403).json({ error: "Solo Super Admin puede configurar los Tiers y Salary Cap." });
    }

    const supabase = getSupabaseAdmin();
    if (request.method === "GET") {
      const { data: seasons, error: seasonsError } = await supabase.from("seasons")
        .select("id,name,status,phase,is_current").order("season_number");
      if (seasonsError) throw seasonsError;
      const selectedId = request.query?.season_id
        ? Number(request.query.season_id)
        : Number((seasons || []).find(s => s.is_current)?.id || 0);
      if (!validId(selectedId)) return response.status(200).json({ ok: true, seasons: seasons || [], selectedSeason: null, tiers: [] });
      const selectedSeason = (seasons || []).find(s => Number(s.id) === selectedId);
      if (!selectedSeason) return response.status(404).json({ error: "La temporada seleccionada no existe." });
      if (selectedSeason.status === "active" && selectedSeason.phase === "preseason") {
        await ensureSeasonSettings(supabase, selectedId);
      }
      const { data: tiers, error: tiersError } = await supabase.from("season_tier_settings")
        .select("id,tier_id,tier_name,tier_level,sort_order,mmr_min,mmr_max,salary_cap,is_active")
        .eq("season_id", selectedId).order("sort_order");
      if (tiersError) throw tiersError;
      const { count: matchCount, error: matchesError } = await supabase.from("matches")
        .select("id", { count: "exact", head: true }).eq("season_id", selectedId);
      if (matchesError) throw matchesError;
      const canEdit = selectedSeason.status === "active" && selectedSeason.phase === "preseason" && matchCount === 0;
      return response.status(200).json({ ok: true, seasons: seasons || [], selectedSeason, tiers: tiers || [], hasCalendar: matchCount > 0, canEdit });
    }

    const body = request.body || {};
    if (body.action === "create_tier") {
      const seasonId = Number(body.seasonId);
      const name = String(body.tier_name || "").trim();
      const min = Number(body.mmr_min);
      const max = Number(body.mmr_max);
      const cap = Number(body.salary_cap);
      if (!validId(seasonId) || !name || name.length > 40 ||
          !Number.isInteger(min) || min < 0 ||
          !Number.isInteger(max) || max <= min ||
          !Number.isInteger(cap) || cap < 0) {
        return response.status(400).json({ error: "Revisa el nombre, los rangos MMR y el Salary Cap del nuevo Tier." });
      }
      const { data, error } = await supabase.rpc("fhr_create_tier_with_teams", {
        p_season_id: seasonId, p_tier_name: name,
        p_mmr_min: min, p_mmr_max: max, p_salary_cap: cap
      });
      if (error) {
        const message = error.message || "No fue posible crear el Tier.";
        return response.status(409).json({ error: message });
      }
      return response.status(201).json({ ok: true, tier: data?.[0] || null, message: "Tier creado y equipos base generados para las franquicias activas." });
    }
    const seasonId = Number(body.seasonId);
    if (!validId(seasonId) || !Array.isArray(body.tiers) || !body.tiers.length) {
      return response.status(400).json({ error: "Selecciona una temporada y configura al menos un Tier." });
    }
    const { data: season, error: seasonError } = await supabase.from("seasons")
      .select("id,name,status,phase").eq("id", seasonId).maybeSingle();
    if (seasonError) throw seasonError;
    if (!season) return response.status(404).json({ error: "La temporada no existe." });
    if (season.status !== "active" || season.phase !== "preseason") {
      return response.status(409).json({ error: "Los rangos MMR y Salary Cap solo pueden modificarse durante la pretemporada de una temporada activa." });
    }
    const { count: matchCount, error: matchesError } = await supabase.from("matches")
      .select("id", { count: "exact", head: true }).eq("season_id", seasonId);
    if (matchesError) throw matchesError;
    if (matchCount > 0) return response.status(409).json({ error: "La configuración queda bloqueada cuando ya existe un calendario para esta temporada." });

    const seen = new Set();
    const rows = [];
    for (const item of body.tiers) {
      const tierId = Number(item.tier_id);
      const min = Number(item.mmr_min);
      const max = Number(item.mmr_max);
      const cap = Number(item.salary_cap);
      const level = Number(item.tier_level);
      const order = Number(item.sort_order);
      if (!validId(tierId) || seen.has(tierId) ||
          !Number.isInteger(min) || min < 0 ||
          !Number.isInteger(max) || max < min ||
          !Number.isInteger(cap) || cap < 0 ||
          !Number.isInteger(level) || level < 1 ||
          !Number.isInteger(order) || order < 1) {
        return response.status(400).json({ error: "Hay un Tier con MMR, Salary Cap u orden no válido." });
      }
      seen.add(tierId);
      rows.push({
        season_id: seasonId, tier_id: tierId,
        tier_name: String(item.tier_name || "").trim().slice(0, 40) || ("Tier " + level),
        tier_level: level, sort_order: order,
        mmr_min: min, mmr_max: max, salary_cap: cap,
        is_active: item.is_active !== false, updated_at: new Date().toISOString()
      });
    }
    rows.sort((a,b) => a.sort_order - b.sort_order);
    const active = rows.filter(r => r.is_active);
    for (let i = 1; i < active.length; i++) {
      if (active[i].mmr_max >= active[i-1].mmr_min) {
        return response.status(400).json({ error: "Los rangos MMR de los Tiers activos no pueden traslaparse." });
      }
    }
    const { data: validTiers, error: validTiersError } = await supabase.from("tiers")
      .select("id").in("id", rows.map(r => r.tier_id));
    if (validTiersError) throw validTiersError;
    if ((validTiers || []).length !== rows.length) {
      return response.status(400).json({ error: "Uno o más Tiers ya no existen." });
    }
    const { data, error } = await supabase.from("season_tier_settings")
      .upsert(rows, { onConflict: "season_id,tier_id" })
      .select("id,tier_id,tier_name,tier_level,sort_order,mmr_min,mmr_max,salary_cap,is_active");
    if (error) throw error;
    const { data: reclassifiedReviews, error: reclassifyError } = await supabase.rpc(
      "fhr_reclassify_season_tier_reviews", { p_season_id: seasonId }
    );
    if (reclassifyError) throw reclassifyError;
    return response.status(200).json({
      ok: true, tiers: data || [], reclassifiedReviews: Number(reclassifiedReviews) || 0,
      message: "Configuración de Tiers guardada y jugadores reclasificados."
    });
  } catch (error) {
    console.error("FHR season tier settings error:", error);
    return response.status(500).json({ error: "No fue posible guardar la configuración de Tiers." });
  }
}
