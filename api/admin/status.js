import { getAuthenticatedUser, getDiscordUserId, requireFhrAdmin } from "../_lib/auth.js";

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

    return response.status(200).json({
      ok: true,
      role: authorization.role,
      discordIdentityVerified: Boolean(getDiscordUserId(auth.user))
    });
  } catch (_error) {
    return response.status(500).json({ error: "No fue posible comprobar el acceso administrativo." });
  }
}
