import { getSupabaseAdmin } from "./supabaseAdmin.js";
import { getAuthenticatedUser } from "./auth.js";

function validId(value) {
  return /^\d{1,18}$/.test(String(value ?? "")) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

async function requireSuperAdmin(request, response) {
  const auth = await getAuthenticatedUser(request);
  if (auth.error) {
    response.status(auth.error.status).json({ ok: false, error: auth.error.message });
    return null;
  }
  const supabase = getSupabaseAdmin();
  const { data: admin, error } = await supabase.from("admin_users")
    .select("role").eq("auth_user_id", auth.user.id).eq("is_active", true).maybeSingle();
  if (error) throw error;
  if (admin?.role !== "super_admin") {
    response.status(403).json({ ok: false, error: "Solo Super Admin puede configurar el orden del Draft." });
    return null;
  }
  return { auth, supabase };
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST");
    return response.status(405).json({ ok: false, error: "Método no permitido." });
  }

  try {
    // El tablero público solo consulta el orden. Guardar sigue requiriendo Super Admin.
    let supabase;
    if (request.method === "GET") {
      supabase = getSupabaseAdmin();
    } else {
      const access = await requireSuperAdmin(request, response);
      if (!access) return;
      supabase = access.supabase;
    }

    const { data: season, error: seasonError } = await supabase.from("seasons")
      .select("id,name,season_number,status,is_current,phase,draft_status")
      .eq("is_current", true).maybeSingle();
    if (seasonError) throw seasonError;
    if (!season) return response.status(200).json({ ok: true, season: null, tiers: [], franchises: [], picks: [] });

    const [{ data: tiers, error: tiersError }, { data: settings, error: settingsError }] = await Promise.all([
      supabase.from("tiers").select("id,name,sort_order,is_active").eq("is_active", true).order("sort_order"),
      supabase.from("season_tier_settings").select("tier_id,tier_name,is_active,sort_order")
        .eq("season_id", season.id).eq("is_active", true).order("sort_order")
    ]);
    if (tiersError) throw tiersError;
    if (settingsError) throw settingsError;

    const availableTierIds = new Set((settings || []).map(item => Number(item.tier_id)));
    const availableTiers = (tiers || []).filter(item => availableTierIds.has(Number(item.id)));
    const rawTierId = request.query?.tier_id == null ? "" : String(request.query.tier_id);
    const tierId = rawTierId ? Number(rawTierId) : Number(availableTiers[0]?.id);
    if (rawTierId && !validId(rawTierId)) return response.status(400).json({ ok: false, error: "Tier no válido." });
    if (tierId && !availableTierIds.has(tierId)) return response.status(404).json({ ok: false, error: "El Tier no está activo en esta temporada." });

    if (!tierId) {
      return response.status(200).json({ ok: true, season, tiers: availableTiers, selectedTierId: null, franchises: [], picks: [] });
    }

    const [{ data: registrations, error: registrationsError }, { data: savedPicks, error: picksError }] = await Promise.all([
      supabase.from("season_franchise_tier_registrations")
        .select("franchise_id,franchises!inner(id,name,short_name,logo_url)")
        .eq("season_id", season.id).eq("tier_id", tierId).eq("status", "registered"),
      supabase.from("season_tier_draft_order")
        .select("pick_number,franchise_id")
        .eq("season_id", season.id).eq("tier_id", tierId).order("pick_number")
    ]);
    if (registrationsError) throw registrationsError;
    if (picksError) throw picksError;

    const franchises = (registrations || []).map(row => ({
      id: row.franchises.id,
      name: row.franchises.name,
      short_name: row.franchises.short_name,
      logo_url: row.franchises.logo_url
    })).sort((a, b) => a.name.localeCompare(b.name, "es"));
    const picks = (savedPicks || []).map(row => ({
      pick_number: row.pick_number,
      franchise_id: row.franchise_id
    }));

    if (request.method === "GET") {
      return response.status(200).json({
        ok: true, season, tiers: availableTiers, selectedTierId: tierId,
        franchises, picks, canEdit: season.status === "active" && season.is_current &&
          season.phase === "preseason" && season.draft_status === "pending"
      });
    }

    if (season.status !== "active" || !season.is_current || season.phase !== "preseason" || season.draft_status !== "pending") {
      return response.status(409).json({ ok: false, error: "El orden solo puede modificarse antes de iniciar el Draft, durante la pretemporada." });
    }
    const body = request.body || {};
    const requestedTierId = Number(body.tier_id);
    if (!validId(body.tier_id) || requestedTierId !== tierId) {
      return response.status(400).json({ ok: false, error: "Selecciona un Tier válido." });
    }
    if (!Array.isArray(body.franchise_ids) || body.franchise_ids.length !== 84 ||
        body.franchise_ids.some(id => !validId(id))) {
      return response.status(400).json({ ok: false, error: "Debes indicar las 84 selecciones en orden." });
    }

    const { data: result, error: saveError } = await supabase.rpc("fhr_save_season_tier_draft_order", {
      p_season_id: season.id,
      p_tier_id: requestedTierId,
      p_franchise_ids: body.franchise_ids.map(Number)
    });
    if (saveError) {
      const message = saveError.message || "No fue posible guardar el orden.";
      return response.status(409).json({ ok: false, error: message });
    }
    return response.status(200).json({ ok: true, result, message: "Orden del Draft guardado correctamente." });
  } catch (error) {
    console.error("FHR draft order error:", error);
    return response.status(500).json({ ok: false, error: "No fue posible consultar o guardar el orden del Draft." });
  }
}
