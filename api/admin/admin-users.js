import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, getDiscordUserId, requireFhrAdmin } from "../_lib/auth.js";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST", "PATCH"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST, PATCH");
    return response.status(405).json({ error: "Método no permitido." });
  }

  try {
    const auth = await getAuthenticatedUser(request);
    if (auth.error) return response.status(auth.error.status).json({ error: auth.error.message });
    const access = await requireFhrAdmin(auth.user);
    if (access.error) return response.status(access.error.status).json({ error: access.error.message });
    if (access.role !== "super_admin") {
      return response.status(403).json({ error: "Solo Super Admin puede gestionar administradores." });
    }

    const supabase = getSupabaseAdmin();

    if (request.method === "GET") {
      const [{ data: admins, error: adminsError }, { data: people, error: peopleError }] = await Promise.all([
        supabase.from("admin_users")
          .select("id, auth_user_id, role, is_active, created_at")
          .order("created_at", { ascending: true }),
        supabase.from("people")
          .select("id, player_code, gamertag, auth_user_id, discord_user_id, registration_status, is_active")
          .eq("registration_status", "approved")
          .eq("is_active", true)
          .not("auth_user_id", "is", null)
          .not("discord_user_id", "is", null)
          .order("player_code", { ascending: true })
      ]);
      if (adminsError) throw adminsError;
      if (peopleError) throw peopleError;

      const users = [];
      for (let page = 1; page <= 10; page += 1) {
        const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 100 });
        if (error) throw error;
        const batch = data?.users || [];
        users.push(...batch);
        if (batch.length < 100) break;
      }

      const usersById = new Map(users.map(user => [user.id, user]));
      const peopleByAuthId = new Map((people || []).map(person => [person.auth_user_id, person]));
      const displayName = user => user?.user_metadata?.full_name ||
        user?.user_metadata?.name ||
        user?.user_metadata?.preferred_username ||
        "Usuario de Discord";
      const adminDetails = (admins || []).map(item => {
        const person = peopleByAuthId.get(item.auth_user_id);
        return {
          ...item,
          display_name: person?.gamertag || displayName(usersById.get(item.auth_user_id)),
          player_code: person?.player_code || null,
          discord_user_id: person?.discord_user_id || getDiscordUserId(usersById.get(item.auth_user_id))
        };
      });

      const activeAdminIds = new Set((admins || [])
        .filter(item => item.is_active)
        .map(item => item.auth_user_id));
      const availableDiscordUsers = (people || [])
        .filter(person => !activeAdminIds.has(person.auth_user_id))
        .map(person => ({
          auth_user_id: person.auth_user_id,
          discord_user_id: person.discord_user_id,
          player_code: person.player_code,
          display_name: person.gamertag || "Jugador sin gamertag"
        }));

      return response.status(200).json({ ok: true, admins: adminDetails, availableDiscordUsers });
    }

    const targetId = String(request.body?.authUserId || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId)) {
      return response.status(400).json({ error: "Selecciona una cuenta válida." });
    }

    const { data: targetPerson, error: personError } = await supabase
      .from("people")
      .select("id, player_code, gamertag, discord_user_id, auth_user_id, registration_status, is_active")
      .eq("auth_user_id", targetId)
      .maybeSingle();
    if (personError) throw personError;
    if (!targetPerson || targetPerson.registration_status !== "approved" ||
        !targetPerson.is_active || !targetPerson.discord_user_id) {
      return response.status(400).json({
        error: "Solo puedes dar acceso a jugadores aprobados, activos y vinculados con Discord."
      });
    }

    const { data: targetResult, error: targetError } = await supabase.auth.admin.getUserById(targetId);
    if (targetError || !targetResult?.user) {
      return response.status(404).json({ error: "No se encontró la cuenta seleccionada." });
    }

    const { data: existing, error: existingError } = await supabase
      .from("admin_users")
      .select("id, role, is_active")
      .eq("auth_user_id", targetId)
      .maybeSingle();
    if (existingError) throw existingError;

    if (request.method === "POST") {
      if (existing?.role === "super_admin") {
        return response.status(409).json({ error: "No se puede modificar la cuenta Super Admin desde este módulo." });
      }
      if (existing) {
        const { error } = await supabase.from("admin_users")
          .update({
            role: "operations_admin",
            is_active: true,
            created_by_auth_user_id: auth.user.id,
            updated_at: new Date().toISOString()
          })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("admin_users").insert({
          auth_user_id: targetId,
          role: "operations_admin",
          is_active: true,
          created_by_auth_user_id: auth.user.id
        });
        if (error) throw error;
      }
      return response.status(200).json({
        ok: true,
        message: `Acceso de Administrador operativo activado para ${targetPerson.player_code} · ${targetPerson.gamertag}.`
      });
    }

    if (targetId === auth.user.id || existing?.role === "super_admin") {
      return response.status(409).json({ error: "No puedes desactivar tu propia cuenta Super Admin." });
    }
    if (!existing) return response.status(404).json({ error: "No existe ese registro administrativo." });

    const { error } = await supabase.from("admin_users")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("role", "operations_admin");
    if (error) throw error;

    return response.status(200).json({ ok: true, message: "Administrador operativo desactivado." });
  } catch (error) {
    console.error("FHR admin users error:", error);
    return response.status(500).json({ error: "No fue posible gestionar los administradores." });
  }
}
