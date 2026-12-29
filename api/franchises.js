import { getSupabaseAdmin } from "./_lib/supabaseAdmin.js";
import { getAuthenticatedUser, getDiscordUserId } from "./_lib/auth.js";
import seasonFranchiseRegistrationsHandler from "./_lib/seasonFranchiseRegistrations.js";

function getMexicoDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function handleManagementPost(request, response, supabase) {
  const auth = await getAuthenticatedUser(request);
  if (auth.error) return response.status(auth.error.status).json({ ok: false, error: auth.error.message });
  if (!getDiscordUserId(auth.user)) {
    return response.status(403).json({ ok: false, error: "Se requiere una identidad verificada de Discord." });
  }

  const body = request.body || {};
  const action = body.action;
  const { data: admin, error: adminError } = await supabase
    .from("admin_users").select("role")
    .eq("auth_user_id", auth.user.id).eq("is_active", true).maybeSingle();
  if (adminError) throw adminError;
  const isSuperAdmin = admin?.role === "super_admin";
  const canManageAnyFranchise = ["super_admin", "operations_admin"].includes(admin?.role);

  const { data: currentSeason, error: currentSeasonError } = await supabase
    .from("seasons").select("id,status,phase").eq("is_current", true).maybeSingle();
  if (currentSeasonError) throw currentSeasonError;
  if (["assign_player", "release_player"].includes(action) && currentSeason?.phase === "playoffs") {
    return response.status(409).json({ ok: false, error: "Los fichajes y las bajas están bloqueados durante los playoffs. La plantilla queda congelada." });
  }
  if (action === "rename_team" && (!currentSeason || currentSeason.status !== "active" || currentSeason.phase !== "preseason")) {
    return response.status(409).json({ ok: false, error: "Los nombres de los equipos solo pueden modificarse durante la pretemporada." });
  }

  const { data: actorPerson, error: actorError } = await supabase
    .from("people").select("id")
    .eq("auth_user_id", auth.user.id).eq("is_active", true)
    .eq("registration_status", "approved").maybeSingle();
  if (actorError) throw actorError;

  if (action === "assign_player") {
    const personId = Number(body.personId);
    const teamId = Number(body.teamId);
    if (!Number.isSafeInteger(personId) || personId <= 0 || !Number.isSafeInteger(teamId) || teamId <= 0) {
      return response.status(400).json({ ok: false, error: "Selecciona un jugador y un equipo válidos." });
    }
    const season = currentSeason;
    if (!season || season.status !== "active" || !["preseason", "regular_season"].includes(season.phase)) {
      return response.status(409).json({ ok: false, error: "La inscripción de jugadores no está disponible en esta fase de la temporada." });
    }

    const { data, error } = await supabase.rpc("fhr_assign_player", {
      p_actor_auth_user_id: auth.user.id,
      p_person_id: personId,
      p_team_id: teamId,
      p_season_id: season.id
    });
    if (error) {
      const status = /Solo el GM|No tienes una identidad|Un GM o AGM/i.test(error.message || "") ? 403 : 409;
      return response.status(status).json({ ok: false, error: error.message || "No fue posible completar el fichaje." });
    }
    return response.status(200).json({ ok: true, assignment: data });
  }

  if (action === "release_player") {
    const assignmentId = Number(body.assignmentId);
    if (!Number.isSafeInteger(assignmentId) || assignmentId <= 0) {
      return response.status(400).json({ ok: false, error: "Selecciona una asignación válida." });
    }
    const { data: assignment, error: assignmentError } = await supabase
      .from("player_assignments")
      .select("id, person_id, team_id, season_id, status, teams!inner(franchise_id)")
      .eq("id", assignmentId).eq("status", "active").maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) return response.status(404).json({ ok: false, error: "El jugador ya no tiene una asignación activa." });
    const franchiseId = Number(assignment.teams?.franchise_id);
    if (!isSuperAdmin) {
      if (!actorPerson?.id) return response.status(403).json({ ok: false, error: "No tienes permisos para liberar jugadores." });
      const today = getMexicoDate();
      const { data: activeStaff, error: staffError } = await supabase
        .from("franchise_staff").select("id,start_date,end_date")
        .eq("person_id", actorPerson.id).eq("franchise_id", franchiseId)
        .eq("is_active", true).in("role", ["GM", "AGM"]);
      if (staffError) throw staffError;
      const allowed = (activeStaff || []).some(row =>
        (!row.start_date || row.start_date <= today) && (!row.end_date || row.end_date >= today)
      );
      if (!allowed) return response.status(403).json({ ok: false, error: "Solo el GM o AGM de la franquicia puede liberar a sus jugadores." });
    }
    const { data: released, error: releaseError } = await supabase.rpc("fhr_release_player", {
      p_assignment_id: assignmentId,
      p_actor_id: auth.user.id
    });
    if (releaseError) {
      const message = releaseError.message || "No fue posible liberar al jugador.";
      const status = releaseError.code === "P0001" ? 409 : 500;
      return response.status(status).json({ ok: false, error: message });
    }
    if (!released) return response.status(409).json({ ok: false, error: "La asignación cambió; actualiza la plantilla e inténtalo de nuevo." });
    return response.status(200).json({ ok: true, assignment: released });
  }

  if (action === "rename_team") {
    const teamId = Number(body.teamId);
    const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
    if (!Number.isSafeInteger(teamId) || teamId <= 0 || name.length < 2 || name.length > 48) {
      return response.status(400).json({ ok: false, error: "El nombre debe tener entre 2 y 48 caracteres." });
    }
    const { data: team, error: teamError } = await supabase
      .from("teams").select("id, franchise_id").eq("id", teamId).eq("is_active", true).maybeSingle();
    if (teamError) throw teamError;
    if (!team) return response.status(404).json({ ok: false, error: "El equipo no existe o está inactivo." });

    if (!canManageAnyFranchise) {
      if (!actorPerson?.id) return response.status(403).json({ ok: false, error: "No tienes permisos para renombrar equipos." });
      const today = getMexicoDate();
      const { data: activeStaff, error: dateError } = await supabase
        .from("franchise_staff").select("id,start_date,end_date")
        .eq("person_id", actorPerson.id).eq("franchise_id", team.franchise_id)
        .eq("is_active", true).in("role", ["GM", "AGM"]);
      if (dateError) throw dateError;
      const allowed = (activeStaff || []).some(row =>
        (!row.start_date || row.start_date <= today) && (!row.end_date || row.end_date >= today)
      );
      if (!allowed) return response.status(403).json({ ok: false, error: "Solo el GM o AGM de la franquicia puede cambiar los nombres de sus equipos." });
    }

    const { data: duplicate, error: duplicateError } = await supabase
      .from("teams").select("id").eq("franchise_id", team.franchise_id).ilike("name", name).neq("id", teamId).maybeSingle();
    if (duplicateError) throw duplicateError;
    if (duplicate) return response.status(409).json({ ok: false, error: "Esa franquicia ya utiliza ese nombre en otro Tier." });

    const { data: updated, error: updateError } = await supabase
      .from("teams").update({ name, updated_at: new Date().toISOString() })
      .eq("id", teamId).select("id,name,franchise_id,tier_id").single();
    if (updateError) throw updateError;
    return response.status(200).json({ ok: true, team: updated });
  }

  return response.status(400).json({ ok: false, error: "Acción no reconocida." });
}

export default async function handler(request, response) {
  if (request.query?.handler === "season-franchise-registrations") return seasonFranchiseRegistrationsHandler(request, response);
  if (request.method === "POST") {
    response.setHeader("Cache-Control", "no-store");
    try {
      return await handleManagementPost(request, response, getSupabaseAdmin());
    } catch (error) {
      console.error("FHR franchise management error:", error);
      return response.status(500).json({ ok: false, error: "No fue posible completar la operación." });
    }
  }

  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET, POST");
    return response.status(405).json({ error: "Método no permitido." });
  }

  try {
    const supabase = getSupabaseAdmin();
    const [
      { data: franchises, error: franchiseError },
      { data: staff, error: staffError },
      { data: season, error: seasonError },
      { data: teams, error: teamsError },
      { data: tiers, error: tiersError }
    ] = await Promise.all([
      supabase.from("franchises")
        .select("id, name, short_name, logo_url")
        .eq("is_active", true)
        .order("id", { ascending: true }),
      supabase.from("franchise_staff")
        .select("franchise_id, person_id, role, start_date, end_date")
        .eq("is_active", true)
        .in("role", ["GM", "AGM"]),
      supabase.from("seasons")
        .select("id")
        .eq("is_current", true)
        .maybeSingle(),
      supabase.from("teams")
        .select("id, name, franchise_id, tier_id")
        .eq("is_active", true),
      supabase.from("tiers")
        .select("id, name, sort_order")
        .order("sort_order", { ascending: true })
    ]);

    if (franchiseError) throw franchiseError;
    if (staffError) throw staffError;
    if (seasonError) throw seasonError;
    if (teamsError) throw teamsError;
    if (tiersError) throw tiersError;

    const { data: seasonTierSettings, error: seasonTierSettingsError } = season?.id
      ? await supabase.from("season_tier_settings")
          .select("tier_id,tier_name,mmr_min,mmr_max,salary_cap,is_active,sort_order")
          .eq("season_id", season.id).eq("is_active", true).order("sort_order")
      : { data: [], error: null };
    if (seasonTierSettingsError) throw seasonTierSettingsError;
    const seasonTierById = new Map((seasonTierSettings || []).map(item => [Number(item.tier_id), item]));
    const configuredTiers = (tiers || []).filter(tier => seasonTierById.has(Number(tier.id)));
    const activeSeasonTierIds = new Set(configuredTiers.map(tier => Number(tier.id)));

    const today = getMexicoDate();
    const effectiveStaff = (staff || []).filter(item =>
      (!item.start_date || item.start_date <= today) &&
      (!item.end_date || item.end_date >= today)
    );
    const personIds = [...new Set(effectiveStaff.map(item => item.person_id))];
    let peopleById = new Map();

    if (personIds.length) {
      const { data: people, error: peopleError } = await supabase
        .from("people")
        .select("id, gamertag, player_code")
        .in("id", personIds)
        .eq("is_active", true)
        .eq("registration_status", "approved");
      if (peopleError) throw peopleError;
      peopleById = new Map((people || []).map(person => [person.id, person]));
    }

    const teamsById = new Map((teams || []).filter(team => activeSeasonTierIds.has(Number(team.tier_id))).map(team => [team.id, team]));
    const assignmentsByPerson = new Map();
    if (season?.id) {
      const { data: assignments, error: assignmentsError } = await supabase
        .from("player_assignments")
        .select("id, person_id, team_id, joined_at, created_at")
        .eq("season_id", season.id)
        .eq("status", "active")
        .order("joined_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false });
      if (assignmentsError) throw assignmentsError;

      for (const assignment of assignments || []) {
        if (!assignmentsByPerson.has(assignment.person_id)) {
          assignmentsByPerson.set(assignment.person_id, assignment);
        }
      }
    }

    const assignedPersonIds = [...assignmentsByPerson.keys()];
    const assignedPeopleById = new Map();
    if (assignedPersonIds.length) {
      const { data: assignedPeople, error: assignedPeopleError } = await supabase
        .from("people")
        .select("id, gamertag, player_code")
        .in("id", assignedPersonIds)
        .eq("is_active", true)
        .eq("registration_status", "approved");
      if (assignedPeopleError) throw assignedPeopleError;
      for (const person of assignedPeople || []) assignedPeopleById.set(person.id, person);
    }
    const latestReviewByPerson = new Map();
    if (season?.id && assignedPersonIds.length) {
      const { data: reviews, error: reviewsError } = await supabase
        .from("player_season_tier_reviews")
        .select("person_id, mmr, tier_id, reviewed_at, id")
        .eq("season_id", season.id)
        .eq("tracker_status", "verified")
        .in("person_id", assignedPersonIds)
        .order("reviewed_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false });
      if (reviewsError) throw reviewsError;
      for (const review of reviews || []) {
        if (!latestReviewByPerson.has(review.person_id)) {
          latestReviewByPerson.set(review.person_id, review);
        }
      }
    }

    const franchiseBudgetTotals = new Map();
    const franchiseUnpricedTotals = new Map();
    for (const [personId, assignment] of assignmentsByPerson) {
      const team = teamsById.get(assignment.team_id);
      if (!team) continue;
      const review = latestReviewByPerson.get(personId);
      if (!review || !Number.isInteger(review.mmr) || !review.tier_id) {
        const key = `${team.franchise_id}:${team.tier_id}`;
        franchiseUnpricedTotals.set(key, (franchiseUnpricedTotals.get(key) || 0) + 1);
        continue;
      }
      const key = `${team.franchise_id}:${team.tier_id}`;
      franchiseBudgetTotals.set(key, (franchiseBudgetTotals.get(key) || 0) + review.mmr);
    }

    const directory = (franchises || []).map(franchise => {
      const assignments = effectiveStaff.filter(item => item.franchise_id === franchise.id);
      const gmAssignment = assignments.find(item => item.role === "GM");
      const agmAssignment = assignments.find(item => item.role === "AGM");
      const gm = gmAssignment ? peopleById.get(gmAssignment.person_id) : null;
      const agm = agmAssignment ? peopleById.get(agmAssignment.person_id) : null;

      const tierBudgets = configuredTiers.map(tier => {
        const settings = seasonTierById.get(Number(tier.id));
        const used = franchiseBudgetTotals.get(`${franchise.id}:${tier.id}`) || 0;
        const cap = Number(settings.salary_cap) || 0;
        const available = cap - used;
        const unpricedPlayers = franchiseUnpricedTotals.get(`${franchise.id}:${tier.id}`) || 0;
        return {
          tier_id: tier.id,
          tier: settings.tier_name,
          mmr_min: settings.mmr_min,
          mmr_max: settings.mmr_max,
          salary_cap: cap,
          used_mmr: used,
          available_mmr: available,
          utilization_percent: cap > 0 ? Math.round((used / cap) * 1000) / 10 : 0,
          unpriced_players: unpricedPlayers
        };
      });

      return {
        id: franchise.id,
        name: franchise.name,
        short_name: franchise.short_name,
        logo_url: franchise.logo_url,
        gm: gm ? { gamertag: gm.gamertag, player_code: gm.player_code } : null,
        agm: agm ? { gamertag: agm.gamertag, player_code: agm.player_code } : null,
        teams: (teams || []).filter(team => team.franchise_id === franchise.id && activeSeasonTierIds.has(Number(team.tier_id))).map(team => ({
          id: team.id,
          name: team.name,
          tier_id: team.tier_id,
          tier: seasonTierById.get(Number(team.tier_id))?.tier_name || (tiers || []).find(tier => tier.id === team.tier_id)?.name || null,
          roster: [...assignmentsByPerson.values()]
            .filter(assignment => assignment.team_id === team.id)
            .map(assignment => {
              const person = assignedPeopleById.get(assignment.person_id);
              const review = latestReviewByPerson.get(assignment.person_id);
              return person ? {
                assignment_id: assignment.id,
                team_id: assignment.team_id,
                person_id: person.id,
                player_code: person.player_code,
                gamertag: person.gamertag,
                mmr: review?.mmr ?? null
              } : null;
            })
            .filter(Boolean)
            .sort((a, b) => String(a.gamertag).localeCompare(String(b.gamertag), "es"))
        })),
        tier_budgets: tierBudgets
      };
    });

    return response.status(200).json({ ok: true, season_id: season?.id ?? null, franchises: directory });
  } catch (error) {
    console.error("FHR public franchise directory error:", error);
    return response.status(500).json({ error: "No fue posible consultar la dirección de franquicias." });
  }
}
