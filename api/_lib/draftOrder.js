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
      .select("id,name,season_number,status,is_current,phase,draft_status,draft_started_at")
      .eq("is_current", true).maybeSingle();
    if (seasonError) throw seasonError;
    if (!season) return response.status(200).json({ ok: true, season: null, tiers: [], franchises: [], picks: [], draftPicks: [], eligiblePlayers: [] });

    const [{ data: tiers, error: tiersError }, { data: settings, error: settingsError }] = await Promise.all([
      supabase.from("tiers").select("id,name,sort_order,is_active").eq("is_active", true).order("sort_order"),
      supabase.from("season_tier_settings").select("tier_id,tier_name,is_active,sort_order,draft_status")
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
    if (!tierId) return response.status(200).json({ ok: true, season, tiers: availableTiers, selectedTierId: null, franchises: [], picks: [], draftPicks: [], eligiblePlayers: [] });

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
      supabase.from("player_assignments").select("id,person_id,team_id,assignment_type,joined_at").eq("season_id", season.id).eq("status", "active"),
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
    let draftPicks = (draftPicksResult.data || []).map(row => {
      const person = peopleById.get(Number(row.person_id));
      return { ...row, gamertag: person?.gamertag || "Jugador", player_code: person?.player_code || null };
    });

    const participationById = new Map((participationResult.data || []).map(row => [Number(row.person_id), row.player_status]));
    const assignments = assignmentsResult.data || [];
    const assignedIds = new Set(assignments.map(row => Number(row.person_id)));
    const teamsById = new Map((teamsResult.data || []).map(team => [Number(team.id), team]));
    const activeStaff = staffResult.data || [];
    const today = new Date().toISOString().slice(0, 10);
    const priorAssignments = assignments.flatMap(assignment => {
      const person = peopleById.get(Number(assignment.person_id));
      const team = teamsById.get(Number(assignment.team_id));
      if (season.draft_started_at && assignment.joined_at && new Date(assignment.joined_at) > new Date(season.draft_started_at)) return [];
      const playerStatus = participationById.get(Number(assignment.person_id));
      const franchise = franchises.find(item => Number(item.id) === Number(team?.franchise_id));
      if (!person || !team || !franchise || !["FA","DE"].includes(playerStatus)) return [];
      const staffRole = activeStaff.find(staff => Number(staff.person_id) === Number(person.id) &&
        Number(staff.franchise_id) === Number(franchise.id) &&
        (!staff.start_date || staff.start_date <= today) && (!staff.end_date || staff.end_date >= today))?.role || null;
      if (playerStatus === "DE" && !["GM","AGM"].includes(staffRole)) return [];
      return [{
        assignment_id: assignment.id, person_id: person.id, gamertag: person.gamertag || "Jugador",
        player_code: person.player_code || null, player_status: playerStatus, team_id: team.id,
        team_name: team.name, franchise_id: franchise.id, franchise_name: franchise.name,
        selection_label: staffRole || "FA"
      }];
    }).sort((a,b) => {
      const aa = assignments.find(item => Number(item.id) === Number(a.assignment_id));
      const bb = assignments.find(item => Number(item.id) === Number(b.assignment_id));
      return (aa?.joined_at == null ? 1 : bb?.joined_at == null ? -1 : String(aa.joined_at).localeCompare(String(bb.joined_at))) || Number(a.assignment_id)-Number(b.assignment_id);
    });

    const occupiedPickNumbers = new Set(draftPicks.map(row => Number(row.pick_number)));
    for (const signing of priorAssignments) {
      const alreadySaved = draftPicks.find(row => Number(row.assignment_id) === Number(signing.assignment_id));
      if (alreadySaved) {
        Object.assign(alreadySaved, { is_pre_draft: true, selection_label: signing.selection_label,
          player_status: signing.player_status, team_name: signing.team_name });
        continue;
      }
      if ((settings || []).find(item => Number(item.tier_id) === Number(tierId))?.draft_status !== "pending") continue;
      const availableSlot = picks.find(item => Number(item.franchise_id) === Number(signing.franchise_id) &&
        !occupiedPickNumbers.has(Number(item.pick_number)));
      if (!availableSlot) continue;
      occupiedPickNumbers.add(Number(availableSlot.pick_number));
      draftPicks.push({
        pick_number: Number(availableSlot.pick_number), franchise_id: Number(signing.franchise_id),
        person_id: Number(signing.person_id), assignment_id: Number(signing.assignment_id),
        gamertag: signing.gamertag, player_code: signing.player_code,
        is_pre_draft: true, selection_label: signing.selection_label,
        player_status: signing.player_status, team_name: signing.team_name
      });
    }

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
        ok: true, season, tiers: availableTiers, selectedTierId: tierId, franchises, picks, draftPicks, eligiblePlayers,
        canEdit: season.status === "active" && season.is_current && season.phase === "preseason" && season.draft_status === "pending",
        tierDraftStatus: (settings || []).find(item => Number(item.tier_id) === Number(tierId))?.draft_status || "pending",
        canStartTier: season.status === "active" && season.is_current && season.phase === "preseason" && ["pending","in_progress"].includes(season.draft_status) && (settings || []).find(item => Number(item.tier_id) === Number(tierId))?.draft_status === "pending",
        draftReady: season.status === "active" && season.is_current && season.phase === "preseason" && (settings || []).find(item => Number(item.tier_id) === Number(tierId))?.draft_status === "in_progress",
        tierDraftCompleted: (settings || []).find(item => Number(item.tier_id) === Number(tierId))?.draft_status === "completed"
      });
    }

    const body = request.body || {};
    if (body.action === "set_draft_status") {
      const requestedStatus = body.status;
      const selectedTier = (settings || []).find(item => Number(item.tier_id) === Number(tierId));
      if (!selectedTier) return response.status(404).json({ ok: false, error: "Tier no disponible." });
      if (!["in_progress", "completed"].includes(requestedStatus)) return response.status(400).json({ ok: false, error: "Estado de Draft no válido." });
      if (season.status !== "active" || !season.is_current || season.phase !== "preseason") return response.status(409).json({ ok: false, error: "El Draft solo se puede controlar durante la pretemporada." });
      if (requestedStatus === "in_progress") {
        if (selectedTier.draft_status !== "pending" || !["pending","in_progress"].includes(season.draft_status)) return response.status(409).json({ ok: false, error: "Este Tier ya fue iniciado o finalizado." });
        const { data: started, error: startError } = await supabase.rpc("fhr_start_season_tier_draft", {
          p_season_id: season.id, p_tier_id: tierId, p_actor_id: actorId
        });
        if (startError) return response.status(409).json({ ok: false, error: startError.message || "No fue posible iniciar el Draft de este Tier." });
        return response.status(200).json({ ok: true, status: "in_progress", tier_id: tierId, result: started,
          message: "Draft iniciado para este Tier. Los fichajes previos ya ocupan sus turnos." });
      }
      if (selectedTier.draft_status !== "in_progress") return response.status(409).json({ ok: false, error: "Este Tier no tiene un Draft en curso." });
      const { count: pickCount, error: pickError } = await supabase.from("season_tier_draft_picks")
        .select("pick_number", { count: "exact", head: true }).eq("season_id", season.id).eq("tier_id", tierId);
      if (pickError) throw pickError;
      if (pickCount !== 84) return response.status(409).json({ ok: false, error: "No se puede terminar este Tier: tiene " + pickCount + " de 84 selecciones." });
      const { data: finished, error: finishError } = await supabase.from("season_tier_settings")
        .update({ draft_status: "completed" }).eq("season_id", season.id).eq("tier_id", tierId)
        .eq("draft_status", "in_progress").select("tier_id").maybeSingle();
      if (finishError) throw finishError;
      if (!finished) return response.status(409).json({ ok: false, error: "El estado del Tier cambió en otra sesión. Actualiza el tablero." });
      const { data: activeTiers, error: activeError } = await supabase.from("season_tier_settings")
        .select("tier_id,draft_status").eq("season_id", season.id).eq("is_active", true);
      if (activeError) throw activeError;
      const allCompleted = activeTiers?.length > 0 && activeTiers.every(item => item.draft_status === "completed");
      if (allCompleted) {
        const { error: seasonFinishError } = await supabase.from("seasons").update({ draft_status: "completed", updated_at: new Date().toISOString() })
          .eq("id", season.id).in("draft_status", ["pending","in_progress"]);
        if (seasonFinishError) throw seasonFinishError;
      } else if (season.draft_status === "pending") {
        const { error: seasonStartError } = await supabase.from("seasons").update({ draft_status: "in_progress", updated_at: new Date().toISOString() })
          .eq("id", season.id).eq("draft_status", "pending");
        if (seasonStartError) throw seasonStartError;
      }
      return response.status(200).json({ ok: true, status: "completed", tier_id: tierId,
        allTiersCompleted: allCompleted, message: allCompleted ? "Tier terminado. Los cuatro Tiers han completado el Draft." : "Draft de este Tier terminado. Puedes continuar con otro Tier." });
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
