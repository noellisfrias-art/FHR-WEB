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
    const [{ data: franchises, error: franchiseError }, { data: staff, error: staffError }] = await Promise.all([
      supabase.from("franchises")
        .select("id, name, short_name, logo_url")
        .eq("is_active", true)
        .order("id", { ascending: true }),
      supabase.from("franchise_staff")
        .select("franchise_id, person_id, role, start_date, end_date")
        .eq("is_active", true)
        .in("role", ["GM", "AGM"])
    ]);

    if (franchiseError) throw franchiseError;
    if (staffError) throw staffError;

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

    const directory = (franchises || []).map(franchise => {
      const assignments = effectiveStaff.filter(item => item.franchise_id === franchise.id);
      const gmAssignment = assignments.find(item => item.role === "GM");
      const agmAssignment = assignments.find(item => item.role === "AGM");
      const gm = gmAssignment ? peopleById.get(gmAssignment.person_id) : null;
      const agm = agmAssignment ? peopleById.get(agmAssignment.person_id) : null;

      return {
        name: franchise.name,
        short_name: franchise.short_name,
        logo_url: franchise.logo_url,
        gm: gm ? { gamertag: gm.gamertag, player_code: gm.player_code } : null,
        agm: agm ? { gamertag: agm.gamertag, player_code: agm.player_code } : null
      };
    });

    return response.status(200).json({ ok: true, franchises: directory });
  } catch (error) {
    console.error("FHR public franchise directory error:", error);
    return response.status(500).json({ error: "No fue posible consultar la dirección de franquicias." });
  }
}
