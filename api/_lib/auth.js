import { getSupabaseAdmin } from "./supabaseAdmin.js";

export function getBearerToken(request) {
  const value = request.headers?.authorization || request.headers?.Authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(value);
  return match?.[1] || null;
}

export async function getAuthenticatedUser(request) {
  const token = getBearerToken(request);
  if (!token) {
    return { error: { status: 401, message: "Se requiere una sesión activa." } };
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    return { error: { status: 401, message: "La sesión no es válida o ha expirado." } };
  }

  return { user: data.user };
}

export async function requireFhrAdmin(user) {
  if (!getDiscordUserId(user)) {
    return { error: { status: 403, message: "El acceso administrativo requiere una identidad verificada de Discord." } };
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("admin_users")
    .select("role")
    .eq("auth_user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    throw new Error("No fue posible comprobar los permisos administrativos.");
  }
  if (!data || !["super_admin", "operations_admin"].includes(data.role)) {
    return { error: { status: 403, message: "Se requieren permisos de administrador FHR." } };
  }

  return { role: data.role };
}

export function getDiscordUserId(user) {
  const identities = Array.isArray(user.identities) ? user.identities : [];
  const identity = identities.find((item) => item.provider === "discord");
  const candidates = [
    identity?.user_id,
    identity?.identity_data?.sub
  ];

  const discordUserId = candidates.find(
    (value) => typeof value === "string" && /^\d{5,30}$/.test(value)
  );

  return discordUserId || null;
}
