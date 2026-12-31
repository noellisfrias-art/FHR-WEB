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
    response.status(403).json({ ok: false, error: "Solo Super Admin puede administrar el Draft." });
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
    let supabase, actorId = null;
    if (request.method === "GET") {
      supabase = getSupabaseAdmin();
    } else {
      const access = await requireSuperAdmin(request, response);
      if (!access) return;
      supabase = access.supabase;
      actorId = access.auth.user.id;
    }

    const { data: season, error: seasonError } = await supabase.from("seasons")
      .select("id,name,season_number,status,is_current,phase,draft_status")
      .eq("is_current", true).maybeSingle();
    if (seasonError) throw seasonError;
    if (!season) return response.status(200).json({ ok: true, season: null, tiers: [], franchises: [], picks: [], draftPicks: [], preDraftSignings: [], eligiblePlayers: [] });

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
    if (!tierId) return response.status(200).json({ ok: true, season, tiers: availableTiers, selectedTierId: null, franchises: [], picks: [], draftPicks: [], preDraftSignings: [], eligiblePlayers: [] });

    const [
      registrationsResult, orderResult, draftPicksResult, peopleResult,
      participationResult, assignmentsResult, reviewsResult, teamsResult, staffResult
    ] = await Promise.all([
      supabase.from("season_franchise_tier_registrations")
        .select("franchise_id,franchises!inner(id,name,short_name,logo_url)")
        .eq("season_id", season.id).eq("tier_id", tierId).eq("status", "registered"),
      supabase.from("season_tier_draft_order").select("pick_number,franchise_id")
        .eq("season_id", season.id).eq("tier_id", tierId).order("pick_number"),
      supabase.from("season_tier_draft_picks").select("pick_number,franchise_id,person_id,assignment_id,picked_at")
        .eq("season_id", season.id).eq("tier_id", tierId).order("pick_number"),
      supabase.from("people").select("id,player_code,gamertag,platform,is_active,registration_status,discord_user_id,auth_user_id")
        .eq("is_active", true).eq("registration_status", "approved").order("gamertag"),
      supabase.from("season_player_participation").select("person_id,player_status").eq("season_id", season.id),
      supabase.from("player_assignments").select("id,person_id,team_id,assignment_type").eq("season_id", season.id).eq("status", "active"),
      supabase.from("player_season_tier_reviews").select("person_id,mmr,tier_id,reviewed_at,id")
        .eq("season_id", season.id).eq("tracker_status", "verified")
        .order("reviewed_at", { ascending: false, nullsFirst: false }).order("id", { ascending: false }),
      supabase.from("teams").select("id,name,tier_id,franchise_id").eq("tier_id", tierId).eq("is_active", true),
      supabase.from("franchise_staff").select("person_id,franchise_id,role,start_date,end_date").eq("is_active", true).in("role", ["GM","AGM"])
    ]);
    for (const [label, result] of [
      ["inscripciones",registrationsResult],["orden",orderResult],["selecciones",draftPicksResult],
      ["padrón",peopleResult],["participación",participationResult],["asignaciones",assignmentsResult],["MMR",reviewsResult],["equipos",teamsResult],["dirección de franquicias",staffResult]
    ]) if (result.error) throw new Error("Error consultando " + label + ": " + result.error.message);

    const franchises = (registrationsResult.data || []).map(row => ({
      id: row.franchises.id, name: row.franchises.name,
      short_name: row.franchises.short_name, logo_url: row.franchises.logo_url
    })).sort((a,b) => a.name.localeCompare(b.name,"es"));
    const picks = (orderResult.data || []).map(row => ({ pick_number: row.pick_number, franchise_id: row.franchise_id }));
    const people = peopleResult.data || [];
    const peopleById = new Map(people.map(person => [Number(person.id), person]));
    const draftPicks = (draftPicksResult.data || []).map(row => {
      const person = peopleById.get(Number(row.person_id));
      return { ...row, gamertag: person?.gamertag || "Jugador", player_code: person?.player_code || null };
    });

    const participationById = new Map((participationResult.data || []).map(row => [Number(row.person_id), row.player_status]));
    const assignments = assignmentsResult.data || [];
    const assignedIds = new Set(assignments.map(row => Number(row.person_id)));
    const teamsById = new Map((teamsResult.data || []).map(team => [Number(team.id), team]));
    const activeStaff = staffResult.data || [];
    const today = new Date().toISOString().slice(0, 10);
    const preDraftSignings = assignments.flatMap(assignment => {
      if (assignment.assignment_type !== "free_agent") return [];
      const person = peopleById.get(Number(assignment.person_id));
      const team = teamsById.get(Number(assignment.team_id));
      const playerStatus = participationById.get(Number(assignment.person_id));
      const franchise = franchises.find(item => Number(item.id) === Number(team?.franchise_id));
      if (!person || !team || !franchise || !["FA","DE"].includes(playerStatus)) return [];
      if (playerStatus === "DE") {
        const sameFranchiseStaff = activeStaff.some(staff => Number(staff.person_id) === Number(person.id) &&
          Number(staff.franchise_id) === Number(franchise.id) &&
          (!staff.start_date || staff.start_date <= today) && (!staff.end_date || staff.end_date >= today));
        if (!sameFranchiseStaff) return [];
      }
      return [{ assignment_id: assignment.id, person_id: person.id, gamertag: person.gamertag || "Jugador",
        player_code: person.player_code || null, player_status: playerStatus, team_id: team.id,
        team_name: team.name, franchise_id: franchise.id, franchise_name: franchise.name }];
    });
    const latestReviews = new Map();
    for (const review of reviewsResult.data || []) if (!latestReviews.has(Number(review.person_id))) latestReviews.set(Number(review.person_id), review);
    const selectedIds = new Set((await supabase.from("season_tier_draft_picks").select("person_id").eq("season_id", season.id)).data?.map(row => Number(row.person_id)) || []);
    const eligiblePlayers = people.filter(person => {
      const review = latestReviews.get(Number(person.id));
      return Boolean(person.discord_user_id && person.auth_user_id &&
        participationById.get(Number(person.id)) === "DE" &&
        !assignedIds.has(Number(person.id)) && !selectedIds.has(Number(person.id)) &&
        Number(review?.tier_id) === tierId);
    }).map(person => {
      const review = latestReviews.get(Number(person.id));
      return { id: person.id, gamertag: person.gamertag, player_code: person.player_code, platform: person.platform, mmr: review?.mmr ?? null };
    });

    if (request.method === "GET") {
      return response.status(200).json({
        ok: true, season, tiers: availableTiers, selectedTierId: tierId, franchises, picks, draftPicks, preDraftSignings, eligiblePlayers,
        canEdit: season.status === "active" && season.is_current && season.phase === "preseason" && season.draft_status === "pending",
        draftReady: season.status === "active" && season.is_current && season.phase === "preseason" && season.draft_status === "in_progress"
      });
    }

    const body = request.body || {};
    if (body.action === "set_draft_status") {
      const requestedStatus = body.status;
      if (!["in_progress", "completed"].includes(requestedStatus)) return response.status(400).json({ ok: false, error: "Estado de Draft no válido." });
      if (season.status !== "active" || !season.is_current || season.phase !== "preseason") return response.status(409).json({ ok: false, error: "El Draft solo se puede controlar durante la pretemporada de la temporada activa." });
      const expectedStatus = requestedStatus === "in_progress" ? "pending" : "in_progress";
      if (season.draft_status !== expectedStatus) return response.status(409).json({ ok: false, error: requestedStatus === "in_progress" ? "El Draft ya fue iniciado o finalizado." : "El Draft no está en curso." });
      const { data: activeTiers, error: activeTiersError } = await supabase.from("season_tier_settings").select("tier_id").eq("season_id", season.id).eq("is_active", true);
      if (activeTiersError) throw activeTiersError;
      if (!activeTiers?.length) return response.status(409).json({ ok: false, error: "No hay Tiers activos configurados para esta temporada." });
      for (const item of activeTiers) {
        const currentTierId = Number(item.tier_id);
        const [{ count: registrationCount, error: registrationError }, { count: orderCount, error: orderError }, { count: pickCount, error: pickError }] = await Promise.all([
          supabase.from("season_franchise_tier_registrations").select("franchise_id", { count: "exact", head: true }).eq("season_id", season.id).eq("tier_id", currentTierId).eq("status", "registered"),
          supabase.from("season_tier_draft_order").select("pick_number", { count: "exact", head: true }).eq("season_id", season.id).eq("tier_id", currentTierId),
          supabase.from("season_tier_draft_picks").select("pick_number", { count: "exact", head: true }).eq("season_id", season.id).eq("tier_id", currentTierId)
        ]);
        if (registrationError || orderError || pickError) throw registrationError || orderError || pickError;
        if (registrationCount !== 12 || orderCount !== 84) return response.status(409).json({ ok: false, error: "No se puede " + (requestedStatus === "in_progress" ? "iniciar" : "finalizar") + ": " + (item.tier_id) + " necesita 12 franquicias inscritas y 84 turnos configurados." });
        if (requestedStatus === "in_progress" && pickCount !== 0) return response.status(409).json({ ok: false, error: "Hay selecciones registradas antes de iniciar. Revisa el historial antes de continuar." });
        if (requestedStatus === "completed" && pickCount !== 84) return response.status(409).json({ ok: false, error: "No se puede finalizar: cada Tier debe completar sus 84 selecciones. Un Tier tiene " + pickCount + " de 84." });
      }
      const { data: changed, error: changeError } = await supabase.from("seasons").update({ draft_status: requestedStatus, updated_at: new Date().toISOString() })
        .eq("id", season.id).eq("draft_status", expectedStatus).select("id,draft_status").maybeSingle();
      if (changeError) throw changeError;
      if (!changed) return response.status(409).json({ ok: false, error: "El estado del Draft cambió en otra sesión. Actualiza el tablero." });
      return response.status(200).json({ ok: true, status: requestedStatus, message: requestedStatus === "in_progress" ? "Draft iniciado correctamente." : "Draft finalizado correctamente." });
    }
    if (body.action === "save_pick") {
      if (!validId(body.tier_id) || Number(body.tier_id) !== tierId ||
          !Number.isInteger(Number(body.pick_number)) || Number(body.pick_number) < 1 || Number(body.pick_number) > 84 ||
          !validId(body.person_id)) {
        return response.status(400).json({ ok: false, error: "Tier, número de pick o jugador no válido." });
      }
      const { data: result, error } = await supabase.rpc("fhr_make_season_tier_draft_pick", {
        p_season_id: season.id, p_tier_id: tierId, p_pick_number: Number(body.pick_number),
        p_person_id: Number(body.person_id), p_actor_id: actorId
      });
      if (error) return response.status(409).json({ ok: false, error: error.message || "No fue posible registrar la selección." });
      return response.status(200).json({ ok: true, result, message: "Jugador seleccionado y asignado a la franquicia." });
    }

    if (season.status !== "active" || !season.is_current || season.phase !== "preseason" || season.draft_status !== "pending") {
      return response.status(409).json({ ok: false, error: "El orden solo puede modificarse antes de iniciar el Draft, durante la pretemporada." });
    }
    const requestedTierId = Number(body.tier_id);
    if (!validId(body.tier_id) || requestedTierId !== tierId) return response.status(400).json({ ok: false, error: "Selecciona un Tier válido." });
    if (!Array.isArray(body.franchise_ids) || body.franchise_ids.length !== 84 || body.franchise_ids.some(id => !validId(id))) {
      return response.status(400).json({ ok: false, error: "Debes indicar las 84 selecciones en orden." });
    }
    const { data: result, error: saveError } = await supabase.rpc("fhr_save_season_tier_draft_order", {
      p_season_id: season.id, p_tier_id: requestedTierId, p_franchise_ids: body.franchise_ids.map(Number)
    });
    if (saveError) return response.status(409).json({ ok: false, error: saveError.message || "No fue posible guardar el orden." });
    return response.status(200).json({ ok: true, result, message: "Orden del Draft guardado correctamente." });
  } catch (error) {
    console.error("FHR draft order error:", error);
    return response.status(500).json({ ok: false, error: "No fue posible consultar o guardar el Draft." });
  }
}
