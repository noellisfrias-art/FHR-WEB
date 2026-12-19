import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://ekkphmfdttgaxntomyex.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_OR1l7O-3sOVTAcz6AQ902A_MqSHvQ-d";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const loginButton = document.querySelector("#discord-login");
const logoutButton = document.querySelector("#discord-logout");
const message = document.querySelector("#auth-message");
const status = document.querySelector("#auth-status");
const accountTrigger = document.querySelector("#account-trigger");
const accountTriggerLabel = document.querySelector("#account-trigger-label");
const accountAvatar = document.querySelector("#account-avatar");
const accountMenu = document.querySelector("#account-menu");
const accountDropdown = document.querySelector("#account-dropdown");

async function checkAdminAccess(session) {
  if (!session?.access_token) return;
  try {
    const response = await fetch("/api/admin/status", {
      method: "GET",
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: "no-store"
    });
    if (!response.ok) return;
    const result = await response.json();
    if (result.ok) {
      const roleLabel = result.role === "super_admin" ? "SUPERADMINISTRADOR FHR" : "ADMINISTRADOR OPERATIVO FHR";
      const identityLabel = result.discordIdentityVerified
        ? "Identidad de Discord verificada."
        : "No se pudo verificar la identidad de Discord; la vinculación de jugadores aún no está habilitada.";
      message.textContent = roleLabel + ". " + identityLabel;
      status.querySelector("strong").textContent = "ADMINISTRADOR ACTIVO";
      status.querySelector("small").textContent = result.role === "super_admin" ? "SUPER ADMIN" : "OPERACIONES";
    }
  } catch (_error) {
    // El estado de sesión sigue siendo válido aunque el diagnóstico administrativo no responda.
  }
}

function renderSession(session) {
  const signedIn = Boolean(session);
  loginButton.hidden = signedIn;
  logoutButton.hidden = !signedIn;
  if (signedIn) {
    const user = session.user;
    const discordName = user.user_metadata?.full_name || user.user_metadata?.name || user.user_metadata?.preferred_username || "cuenta de Discord";
    accountTriggerLabel.textContent = discordName;
    accountAvatar.textContent = discordName.trim().charAt(0).toUpperCase() || "F";
    message.textContent = "Sesión iniciada como " + discordName + ". La vinculación con el padrón FHR se realizará en el siguiente paso.";
    status.querySelector("strong").textContent = "SESIÓN ACTIVA";
    status.querySelector("small").textContent = "DISCORD";
  } else {
    accountTriggerLabel.textContent = "Mi cuenta";
    accountAvatar.textContent = "F";
    message.textContent = "Acceso seguro mediante Discord.";
    status.querySelector("strong").textContent = "ACCESO DISPONIBLE";
    status.querySelector("small").textContent = "FHR WEB 2.0";
  }
}

loginButton?.addEventListener("click", async () => {
  loginButton.disabled = true;
  message.textContent = "Conectando con Discord…";
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo: window.location.origin }
  });
  if (error) {
    message.textContent = "No fue posible iniciar sesión: " + error.message;
    loginButton.disabled = false;
  }
});

logoutButton?.addEventListener("click", async () => {
  logoutButton.disabled = true;
  const { error } = await supabase.auth.signOut();
  if (error) message.textContent = "No fue posible cerrar sesión: " + error.message;
  logoutButton.disabled = false;
});

supabase.auth.onAuthStateChange((_event, session) => {
  renderSession(session);
  if (session) checkAdminAccess(session);
});
const { data: { session }, error } = await supabase.auth.getSession();
if (error) message.textContent = "No se pudo comprobar la sesión: " + error.message;
renderSession(session);
if (session) checkAdminAccess(session);


accountTrigger?.addEventListener("click", () => {
  const isOpen = accountTrigger.getAttribute("aria-expanded") === "true";
  accountTrigger.setAttribute("aria-expanded", String(!isOpen));
  accountDropdown.hidden = isOpen;
});

document.addEventListener("click", (event) => {
  if (accountMenu && !accountMenu.contains(event.target)) {
    accountDropdown.hidden = true;
    accountTrigger?.setAttribute("aria-expanded", "false");
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && accountDropdown && !accountDropdown.hidden) {
    accountDropdown.hidden = true;
    accountTrigger?.setAttribute("aria-expanded", "false");
    accountTrigger?.focus();
  }
});
