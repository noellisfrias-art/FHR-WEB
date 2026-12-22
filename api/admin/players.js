import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, requireFhrAdmin } from "../_lib/auth.js";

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

    const authorization = await requireFhrAdmin(auth.user);
    if (authorization.error) {
      return response.status(authorization.error.status).json({ error: authorization.error.message });
    }

    const rawPage = Number.parseInt(request.query?.page ?? "1", 10);
    const page = Number.isInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 10000) : 1;
    const pageSize = 100;
    const from = (page - 1) * pageSize;
    const supabase = getSupabaseAdmin();

    const { data, error, count } = await supabase
      .from("people")
      .select("id, player_code, gamertag, platform", { count: "exact" })
      .eq("registration_status", "approved")
      .eq("is_active", true)
      .is("auth_user_id", null)
      .is("discord_user_id", null)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      return response.status(500).json({ error: "No fue posible consultar el padrón de jugadores." });
    }

    const players = data ?? [];
    if (players.length) {
      const { data: accounts, error: accountsError } = await supabase
        .from("player_game_accounts")
        .select("person_id, platform, tracker_url")
        .in("person_id", players.map(player => player.id))
        .order("id", { ascending: true });
      if (accountsError) {
        return response.status(500).json({ error: "No fue posible consultar las cuentas de juego del padrón." });
      }
      const accountsByPerson = new Map();
      for (const account of accounts ?? []) {
        if (!accountsByPerson.has(account.person_id)) accountsByPerson.set(account.person_id, []);
        accountsByPerson.get(account.person_id).push(account);
      }
      for (const player of players) player.accounts = accountsByPerson.get(player.id) ?? [];
    }

    return response.status(200).json({
      ok: true,
      page,
      pageSize,
      total: count ?? 0,
      players
    });
  } catch (_error) {
    return response.status(500).json({ error: "Error interno al consultar los jugadores." });
  }
}
