import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser } from "../_lib/auth.js";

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

    const supabase = getSupabaseAdmin();
    const [{ data: admin, error: adminError }, { data: actorPerson, error: actorError }] = await Promise.all([
      supabase.from("admin_users").select("role")
        .eq("auth_user_id", auth.user.id).eq("is_active", true).maybeSingle(),
      supabase.from("people").select("id")
        .eq("auth_user_id", auth.user.id).eq("is_active", true)
        .eq("registration_status", "approved").maybeSingle()
    ]);
    if (adminError) throw adminError;
    if (actorError) throw actorError;
    let canManage = ["super_admin", "operations_admin"].includes(admin?.role);
    if (!canManage && actorPerson?.id) {
      const { data: staffRows, error: staffError } = await supabase
        .from("franchise_staff").select("id,start_date,end_date")
        .eq("person_id", actorPerson.id).eq("is_active", true).in("role", ["GM", "AGM"]);
      if (staffError) throw staffError;
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
      canManage = (staffRows || []).some(row =>
        (!row.start_date || row.start_date <= today) && (!row.end_date || row.end_date >= today)
      );
    }
    if (!canManage) {
      return response.status(403).json({ error: "Se requieren permisos de administración o dirección de franquicia." });
    }
    const rawSeasonId = request.query?.season_id == null ? "" : String(request.query.season_id);
    const requestedSeasonId = rawSeasonId ? Number(rawSeasonId) : null;

    if (rawSeasonId && (!/^\d+$/.test(rawSeasonId) || !Number.isSafeInteger(requestedSeasonId) || requestedSeasonId <= 0)) {
      return response.status(400).json({ error: "El identificador de temporada no es válido." });
    }

    let seasonQuery = supabase
      .from("seasons")
      .select("id, name, season_number, status, is_current, draft_status, phase");
    seasonQuery = requestedSeasonId
      ? seasonQuery.eq("id", requestedSeasonId)
      : seasonQuery.eq("is_current", true);

    const { data: season, error: seasonError } = await seasonQuery.maybeSingle();
    if (seasonError) throw seasonError;

    if (!season) {
      return response.status(200).json({
        ok: true,
        season: null,
        draftReady: false,
        message: requestedSeasonId
          ? "La temporada solicitada no existe."
          : "No hay una temporada marcada como actual. La elegibilidad de Draft se calculará cuando exista una temporada.",
        totals: { eligible: 0, excluded: 0, registeredApprovedActive: 0 },
        players: []
      });
    }

    const [
      peopleResult,
      participationResult,
      assignmentsResult,
      teamsResult,
      tiersResult,
      reviewsResult
    ] = await Promise.all([
      supabase
        .from("people")
        .select("id, player_code, gamertag, platform, discord_user_id, auth_user_id")
        .eq("registration_status", "approved")
        .eq("is_active", true)
        .order("gamertag", { ascending: true }),
      supabase
        .from("season_player_participation")
        .select("person_id, player_status")
        .eq("season_id", season.id),
      supabase
        .from("player_assignments")
        .select("person_id, team_id, assignment_type")
        .eq("season_id", season.id)
        .eq("status", "active"),
      supabase
        .from("teams")
        .select("id, name, franchise_id, tier_id")
        .eq("is_active", true),
      supabase
        .from("tiers")
        .select("id, name, level, sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
      supabase
        .from("player_season_tier_reviews")
        .select("person_id, mmr, tier_id, reviewed_at, id")
        .eq("season_id", season.id)
        .eq("tracker_status", "verified")
        .order("reviewed_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
    ]);

    const queryErrors = {
      people: peopleResult.error,
      participation: participationResult.error,
      assignments: assignmentsResult.error,
      teams: teamsResult.error,
      tiers: tiersResult.error,
      reviews: reviewsResult.error
    };
    const failedQueries = Object.entries(queryErrors)
      .filter(([, error]) => Boolean(error))
      .map(([query, error]) => ({
        query,
        code: error.code || null,
        message: error.message || "Error desconocido",
        details: error.details || null,
        hint: error.hint || null
      }));

    if (failedQueries.length) {
      console.error("FHR draft eligibility query failures:", failedQueries);
      throw new Error("Falló una o más consultas de elegibilidad: " +
        failedQueries.map(item => item.query + " (" + (item.code || "sin código") + "): " + item.message).join("; "));
    }

    const participationByPerson = new Map(
      (participationResult.data || []).map(row => [row.person_id, row.player_status])
    );
    const assignmentByPerson = new Map(
      (assignmentsResult.data || []).map(row => [row.person_id, row])
    );
    const teamById = new Map((teamsResult.data || []).map(row => [row.id, row]));
    const tierById = new Map((tiersResult.data || []).map(row => [row.id, row]));
    const reviewByPerson = new Map();
    for (const review of reviewsResult.data || []) {
      if (!reviewByPerson.has(review.person_id)) reviewByPerson.set(review.person_id, review);
    }

    const players = (peopleResult.data || []).map(person => {
      const playerStatus = participationByPerson.get(person.id) || null;
      const assignment = assignmentByPerson.get(person.id) || null;
      const review = reviewByPerson.get(person.id) || null;
      const playerTier = review ? tierById.get(review.tier_id) : null;
      const team = assignment ? teamById.get(assignment.team_id) : null;
      const tier = team ? tierById.get(team.tier_id) : null;
      const reasons = [];
      const signingReasons = [];

      if (!person.discord_user_id || !person.auth_user_id) {
        reasons.push("discord_not_linked");
        signingReasons.push("discord_not_linked");
      }
      if (!playerStatus) {
        reasons.push("no_season_participation");
        signingReasons.push("no_season_participation");
      }
      if (playerStatus === "PFA") {
        reasons.push("permanent_free_agent");
        signingReasons.push("permanent_free_agent");
      } else if (playerStatus !== "DE") {
        reasons.push("status_not_draft_eligible");
      }
      if (!["DE", "FA"].includes(playerStatus)) signingReasons.push("status_not_signable");
      if (assignment) {
        reasons.push("already_assigned");
        signingReasons.push("already_assigned");
      }

      const eligible = reasons.length === 0;
      const signingEligible = signingReasons.length === 0;
      return {
        person_id: person.id,
        player_code: person.player_code,
        gamertag: person.gamertag,
        platform: person.platform,
        mmr: review?.mmr ?? null,
        tier_id: review?.tier_id ?? null,
        tier: playerTier?.name ?? null,
        season_player_status: playerStatus,
        eligible,
        signing_eligible: signingEligible,
        signing_exclusion_reasons: signingReasons,
        exclusion_reasons: reasons,
        current_assignment: assignment ? {
          team_id: assignment.team_id,
          team_name: team?.name || null,
          tier: tier?.name || null,
          assignment_type: assignment.assignment_type
        } : null
      };
    });

    const eligible = players.filter(player => player.eligible).length;
    return response.status(200).json({
      ok: true,
      season,
      draftReady: season.status === "active" &&
        season.is_current === true &&
        season.phase === "preseason" &&
        season.draft_status === "in_progress",
      draftBlockedReason: season.status !== "active"
        ? "La temporada no está administrativamente activa."
        : season.is_current !== true
          ? "La temporada no está marcada como actual."
          : season.phase !== "preseason"
            ? "El Draft solo puede ejecutarse durante la pretemporada."
            : season.draft_status !== "in_progress"
              ? "El Draft todavía no está marcado como en curso."
              : null,
      totals: {
        eligible,
        excluded: players.length - eligible,
        registeredApprovedActive: players.length,
        activeTeams: teamsResult.data?.length || 0,
        activeTiers: tiersResult.data?.length || 0
      },
      tiers: tiersResult.data || [],
      players
    });
  } catch (error) {
    console.error("FHR draft eligibility error:", error);
    return response.status(500).json({ error: "No fue posible calcular la elegibilidad del Draft." });
  }
}
