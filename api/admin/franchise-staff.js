import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, requireFhrAdmin } from "../_lib/auth.js";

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

function validId(value) {
  const text = String(value ?? "");
  return /^\d{1,18}$/.test(text) && BigInt(text) > 0n;
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");

  if (!["GET", "POST"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST");
    return response.status(405).json({ error: "Método no permitido." });
  }

  try {
    const auth = await getAuthenticatedUser(request);
    if (auth.error) {
      return response.status(auth.error.status).json({ error: auth.error.message });
    }

    const authorization = await requireFhrAdmin(auth.user);
    if (authorization.error) {
      return response.status(authorization.error.status).json({ error: authorization.error.message });
    }

    if (authorization.role !== "super_admin") {
      return response.status(403).json({ error: "Solo Super Admin puede consultar o modificar la dirección de franquicias." });
    }

    const supabase = getSupabaseAdmin();

    if (request.method === "GET") {
      const [{ data: franchises, error: franchiseError }, { data: staff, error: staffError }] = await Promise.all([
        supabase.from("franchises")
          .select("id, name, short_name, logo_url, gm_person_id, agm_person_id")
          .eq("is_active", true)
          .order("name", { ascending: true }),
        supabase.from("franchise_staff")
          .select("id, franchise_id, person_id, role, start_date, end_date, is_active")
          .eq("is_active", true)
      ]);
      if (franchiseError) throw franchiseError;
      if (staffError) throw staffError;

      const { data: candidates, error: candidatesError } = await supabase
        .from("people")
        .select("id, player_code, gamertag, discord_user_id")
        .eq("is_active", true)
        .eq("registration_status", "approved")
        .not("auth_user_id", "is", null)
        .not("discord_user_id", "is", null)
        .order("gamertag", { ascending: true });
      if (candidatesError) throw candidatesError;

      return response.status(200).json({
        ok: true,
        franchises: franchises || [],
        activeStaff: staff || [],
        eligiblePeople: candidates || []
      });
    }

    if (authorization.role !== "super_admin") {
      return response.status(403).json({ error: "Solo Super Admin puede asignar o destituir GM/AGM." });
    }

    if (request.body?.action === "remove") {
      const staffId = request.body?.staffId;
      if (!validId(staffId)) return response.status(400).json({ error: "Selecciona una asignación válida." });
      const { data: assignment, error: assignmentError } = await supabase
        .from("franchise_staff")
        .select("id, franchise_id, person_id, role, is_active")
        .eq("id", String(staffId)).eq("is_active", true).maybeSingle();
      if (assignmentError) throw assignmentError;
      if (!assignment) return response.status(404).json({ error: "El cargo ya no está activo." });
      const today = getMexicoDate();
      const { data: removed, error: removeError } = await supabase
        .from("franchise_staff")
        .update({ is_active: false, end_date: today })
        .eq("id", String(staffId)).eq("is_active", true)
        .select("id, franchise_id, person_id, role").maybeSingle();
      if (removeError) throw removeError;
      if (!removed) return response.status(409).json({ error: "El cargo ya fue modificado por otra operación." });
      const pointer = removed.role === "GM" ? "gm_person_id" : "agm_person_id";
      const { error: pointerError } = await supabase.from("franchises")
        .update({ [pointer]: null, updated_at: new Date().toISOString() })
        .eq("id", removed.franchise_id).eq(pointer, removed.person_id);
      if (pointerError) throw pointerError;
      return response.status(200).json({ ok: true, removed });
    }

    const franchiseId = request.body?.franchiseId;
    const personId = request.body?.personId;
    const role = request.body?.role;
    if (!validId(franchiseId) || !validId(personId)) {
      return response.status(400).json({ error: "Selecciona una franquicia y una persona válidas." });
    }
    if (!["GM", "AGM"].includes(role)) {
      return response.status(400).json({ error: "El cargo debe ser GM o AGM." });
    }

    const { data, error } = await supabase.rpc("assign_franchise_staff", {
      p_franchise_id: String(franchiseId),
      p_person_id: String(personId),
      p_role: role,
      p_actor_auth_user_id: auth.user.id,
      p_start_date: request.body?.startDate || getMexicoDate()
    });

    if (error) {
      console.error("FHR franchise staff assignment error:", error);
      return response.status(400).json({ error: "No se pudo asignar el cargo. Verifica que la persona esté aprobada, activa y vinculada con Discord." });
    }

    return response.status(200).json({ ok: true, assignment: data });
  } catch (error) {
    console.error("FHR franchise staff endpoint error:", error);
    return response.status(500).json({ error: "No fue posible gestionar el personal de franquicias." });
  }
}
