import { getSupabaseAdmin } from "./_lib/supabaseAdmin.js";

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

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");

  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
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
        .select("id, franchise_id, tier_id")
        .eq("is_active", true),
      supabase.from("tiers")
        .select("id, name, salary_cap, sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
    ]);

    if (franchiseError) throw franchiseError;
    if (staffError) throw staffError;
    if (seasonError) throw seasonError;
    if (teamsError) throw teamsError;
    if (tiersError) throw tiersError;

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

    const teamsById = new Map((teams || []).map(team => [team.id, team]));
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

      const tierBudgets = (tiers || []).map(tier => {
        const used = franchiseBudgetTotals.get(`${franchise.id}:${tier.id}`) || 0;
        const cap = Number(tier.salary_cap) || 0;
        const available = cap - used;
        const unpricedPlayers = franchiseUnpricedTotals.get(`${franchise.id}:${tier.id}`) || 0;
        return {
          tier_id: tier.id,
          tier: tier.name,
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
        tier_budgets: tierBudgets
      };
    });

    return response.status(200).json({ ok: true, season_id: season?.id ?? null, franchises: directory });
  } catch (error) {
    console.error("FHR public franchise directory error:", error);
    return response.status(500).json({ error: "No fue posible consultar la dirección de franquicias." });
  }
}
