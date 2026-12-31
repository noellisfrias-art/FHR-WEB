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
const adminPanelLink = document.querySelector("#admin-panel-link");
const franchiseManagerLink = document.querySelector("#franchise-manager-link");
const playerRegistrationGmLink = document.querySelector("#player-registration-gm-link");
const adminPanelSection = document.querySelector("#admin");
const playerRegistrationLink = document.querySelector("#player-registration-link");
const playerRegistrationPortalLink = document.querySelector("#player-registration-portal-link");
const playerRegistrationSection = document.querySelector("#player-registration");
const playerRegistrationFormWrap = document.querySelector("#player-registration-form-wrap");
const playerRegistrationForm = document.querySelector("#player-registration-form");
const playerRegistrationFeedback = document.querySelector("#player-registration-feedback");
const playerRegistrationStatus = document.querySelector("#player-registration-status");
const playerLinkFormWrap = document.querySelector("#player-link-form-wrap");
const playerLinkForm = document.querySelector("#player-link-form");
const playerLinkCode = document.querySelector("#player-link-code");

const adminPlayersBody = document.querySelector("#admin-players-body");
const adminPlayersFeedback = document.querySelector("#admin-players-feedback");
const adminPlayersPage = document.querySelector("#admin-players-page");
const adminPrevButton = document.querySelector("#admin-players-prev");
const adminNextButton = document.querySelector("#admin-players-next");
const adminRefreshButton = document.querySelector("#admin-players-refresh");
const adminCodeResult = document.querySelector("#admin-code-result");
const adminRegistrationForm = document.querySelector("#admin-registration-form");
const adminRegistrationFeedback = document.querySelector("#admin-registration-feedback");
const adminPendingBody = document.querySelector("#admin-pending-body");
const adminPendingFeedback = document.querySelector("#admin-pending-feedback");
const adminStaffSection = document.querySelector("#admin-franchise-staff");
const adminStaffForm = document.querySelector("#admin-franchise-staff-form");
const adminStaffFranchise = document.querySelector("#admin-staff-franchise");
const adminStaffRole = document.querySelector("#admin-staff-role");
const adminStaffPerson = document.querySelector("#admin-staff-person");
const adminStaffFeedback = document.querySelector("#admin-staff-feedback");
const adminStaffCurrent = document.querySelector("#admin-staff-current");
const adminStaffSubmit = document.querySelector("#admin-staff-submit");
const adminUsersSection = document.querySelector("#admin-user-management");
const adminUsersForm = document.querySelector("#admin-users-form");
const adminUsersSelect = document.querySelector("#admin-users-select");
const adminUsersSubmit = document.querySelector("#admin-users-submit");
const adminUsersFeedback = document.querySelector("#admin-users-feedback");
const adminUsersBody = document.querySelector("#admin-users-body");
const adminDraftSection = document.querySelector("#admin-draft-preparation");
const adminSeasonsSection = document.querySelector("#admin-season-management");
const adminSeasonsForm = document.querySelector("#admin-seasons-form");
const adminSeasonsBody = document.querySelector("#admin-seasons-body");
const adminSeasonsFeedback = document.querySelector("#admin-seasons-feedback");
const adminSeasonsRefresh = document.querySelector("#admin-seasons-refresh");
const adminSeasonReset = document.querySelector("#admin-season-reset");
let adminSeasonsSession = null;
const adminDraftRefresh = document.querySelector("#admin-draft-refresh");
const adminDraftFeedback = document.querySelector("#admin-draft-feedback");
const adminDraftBody = document.querySelector("#admin-draft-body");
const adminDraftSeason = document.querySelector("#admin-draft-season");
const adminDraftEligible = document.querySelector("#admin-draft-eligible");
const adminDraftExcluded = document.querySelector("#admin-draft-excluded");
const adminDraftTotal = document.querySelector("#admin-draft-total");
const adminDraftTierSummary = document.querySelector("#admin-draft-tier-summary");
let adminDraftSession = null;
const adminDraftOrderTier = document.querySelector("#admin-draft-order-tier");
const adminDraftOrderBody = document.querySelector("#admin-draft-order-body");
const adminDraftOrderFeedback = document.querySelector("#admin-draft-order-feedback");
const adminDraftOrderProgress = document.querySelector("#admin-draft-order-progress");
const adminDraftOrderValidation = document.querySelector("#admin-draft-order-validation");
const adminDraftOrderSave = document.querySelector("#admin-draft-order-save");
const adminDraftOrderRefresh = document.querySelector("#admin-draft-order-refresh");
let adminDraftOrderCanEdit = false;
let adminDraftOrderFranchises = [];
let adminDraftCurrentData = null;
const adminDraftRounds = document.querySelector("#admin-draft-rounds");
const adminDraftLiveFeedback = document.querySelector("#admin-draft-live-feedback");
const adminDraftLiveState = document.querySelector("#admin-draft-live-state");
const adminDraftLiveProgress = document.querySelector("#admin-draft-live-progress");
const adminDraftLiveProgressFill = document.querySelector("#admin-draft-live-progress-fill");
const adminDraftStartButton = document.querySelector("#admin-draft-start");
const adminDraftFinishButton = document.querySelector("#admin-draft-finish");




let adminPage = 1;
let adminTotal = 0;

function setAdminFeedback(text) {
  if (adminPlayersFeedback) adminPlayersFeedback.textContent = text;
}

async function loadAdminPlayers(session, page = adminPage) {
  if (!session?.access_token || !adminPlayersBody) return;
  adminPage = page;
  setAdminFeedback("Consultando jugadores pendientes de vinculación…");
  adminPlayersBody.replaceChildren();
  try {
    const response = await fetch("/api/admin/players?page=" + encodeURIComponent(page), {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cargar el padrón.");
    adminTotal = result.total;
    adminPlayersBody.replaceChildren();
    if (!result.players.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 8;
      cell.textContent = "No hay jugadores aprobados en esta página.";
      row.append(cell);
      adminPlayersBody.append(row);
    } else {
      result.players.forEach(player => {
        const row = document.createElement("tr");
        [player.player_code || "—", player.gamertag || "Sin gamertag", player.platform || "—"].forEach((value, index) => {
          const cell = document.createElement("td");
          cell.textContent = value;
          if (index === 1 && player.accounts?.length) {
            const links = document.createElement("div");
            links.className = "player-account-links";
            player.accounts.forEach(account => {
              const link = document.createElement("a");
              link.href = account.tracker_url;
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              link.textContent = account.platform + " · Tracker";
              links.append(link);
            });
            cell.append(links);
          }
          row.append(cell);
        });
        const actionCell = document.createElement("td");
        if (!player.auth_user_id && !player.discord_user_id) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "button button-gold admin-issue-code";
          button.textContent = "Generar código";
          button.addEventListener("click", () => issuePlayerLinkCode(session, player.id, button));
          actionCell.append(button);
        } else {
          actionCell.textContent = "Discord vinculado";
        }
        row.append(actionCell);

        const mmrCell = document.createElement("td");
        const review = player.latestTierReview;
        const mmrInput = document.createElement("input");
        mmrInput.type = "number";
        mmrInput.min = "0";
        mmrInput.max = "3000";
        mmrInput.step = "1";
        mmrInput.inputMode = "numeric";
        mmrInput.placeholder = "MMR máximo verificado";
        mmrInput.className = "admin-tier-mmr-input";
        mmrInput.value = review?.mmr ?? "";
        mmrInput.setAttribute("aria-label", "MMR máximo verificado de " + (player.gamertag || "jugador"));
        mmrCell.append(mmrInput);
        row.append(mmrCell);

        const tierCell = document.createElement("td");
        const salaryCell = document.createElement("td");
        const initialTier = result.tiers.find(tier => tier.id === review?.tier_id);
        tierCell.textContent = initialTier
          ? initialTier.name + " · " + review.mmr + " MMR"
          : "Sin clasificar";
        salaryCell.textContent = initialTier?.salary_cap != null
          ? Number(initialTier.salary_cap).toLocaleString("es-MX")
          : "—";
        row.append(tierCell, salaryCell);

        const reviewCell = document.createElement("td");
        const saveReview = document.createElement("button");
        saveReview.type = "button";
        saveReview.className = "button button-gold";
        saveReview.textContent = review ? "Actualizar MMR" : "Guardar MMR";
        saveReview.disabled = !player.accounts?.length || !result.season;
        const getHighest = () => {
          const value = mmrInput.value.trim() === "" ? NaN : Number(mmrInput.value);
          return Number.isInteger(value) && value >= 0 && value <= 3000 ? value : null;
        };
        const updatePreview = () => {
          const highest = getHighest();
          const tier = highest !== null && result.tiers.find(item => highest >= item.mmr_min && highest <= item.mmr_max);
          tierCell.textContent = highest !== null
            ? (tier ? tier.name : "MMR fuera de rango") + " · " + highest + " MMR"
            : "Ingresa el MMR máximo verificado";
          salaryCell.textContent = tier?.salary_cap != null
            ? Number(tier.salary_cap).toLocaleString("es-MX")
            : "—";
          saveReview.disabled = !player.accounts?.length || !result.season || !tier;
        };
        mmrInput.addEventListener("input", updatePreview);
        saveReview.addEventListener("click", async () => {
          const highest = getHighest();
          const account = player.accounts?.[0];
          if (!account || !highest) return;
          saveReview.disabled = true;
          saveReview.textContent = "Guardando…";
          try {
            const response = await fetch("/api/admin/players", {
              method: "POST",
              headers: {
                Authorization: "Bearer " + session.access_token,
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                personId: player.id,
                accountId: account.id,
                mmr: highest
              }),
              cache: "no-store"
            });
            const saved = await response.json();
            if (!response.ok || !saved.ok) throw new Error(saved.error || "No fue posible guardar la revisión.");
            await loadAdminPlayers(session, adminPage);
          } catch (error) {
            setAdminFeedback(error.message || "No fue posible guardar la revisión.");
            saveReview.disabled = false;
            saveReview.textContent = "Reintentar";
          }
        });
        reviewCell.append(saveReview);
        row.append(reviewCell);
        adminPlayersBody.append(row);
      });
    }
    const pages = Math.max(1, Math.ceil(adminTotal / result.pageSize));
    if (adminPlayersPage) adminPlayersPage.textContent = "Página " + result.page + " de " + pages + " · " + adminTotal + " jugadores";
    if (adminPrevButton) adminPrevButton.disabled = result.page <= 1;
    if (adminNextButton) adminNextButton.disabled = result.page >= pages;
    setAdminFeedback("Padrón cargado correctamente.");
  } catch (error) {
    setAdminFeedback(error.message || "No fue posible cargar los jugadores.");
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 8;
    cell.textContent = "Error al consultar el padrón. Intenta actualizar la lista.";
    row.append(cell);
    adminPlayersBody.append(row);
  }
}

function setPendingFeedback(text) {
  if (adminPendingFeedback) adminPendingFeedback.textContent = text;
}

async function loadPendingRegistrations(session) {
  if (!session?.access_token || !adminPendingBody) return;
  setPendingFeedback("Consultando solicitudes pendientes…");
  adminPendingBody.replaceChildren();
  try {
    const response = await fetch("/api/admin/player-registrations", {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cargar las solicitudes.");
    if (!result.registrations.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 4;
      cell.textContent = "No hay solicitudes pendientes.";
      row.append(cell);
      adminPendingBody.append(row);
    } else {
      result.registrations.forEach(registration => {
        const row = document.createElement("tr");
        [registration.gamertag || "Sin gamertag", registration.platform || "—",
          registration.created_at ? new Date(registration.created_at).toLocaleDateString("es-MX") : "—"
        ].forEach((value, index) => {
          const cell = document.createElement("td");
          cell.textContent = value;
          if (index === 1 && registration.accounts?.length) {
            const links = document.createElement("div");
            links.className = "player-account-links";
            registration.accounts.forEach(account => {
              const link = document.createElement("a");
              link.href = account.tracker_url;
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              link.textContent = account.platform + " · Tracker";
              links.append(link);
            });
            cell.append(links);
          }
          row.append(cell);
        });
        const actions = document.createElement("td");
        const approve = document.createElement("button");
        approve.type = "button";
        approve.className = "button button-gold admin-approve-player";
        approve.textContent = "Aprobar";
        approve.addEventListener("click", () => decideRegistration(session, registration.id, "approve", approve));
        const reject = document.createElement("button");
        reject.type = "button";
        reject.className = "button button-outline admin-reject-player";
        reject.textContent = "Rechazar";
        reject.addEventListener("click", () => decideRegistration(session, registration.id, "reject", reject));
        actions.append(approve, reject);
        row.append(actions);
        adminPendingBody.append(row);
      });
    }
    setPendingFeedback(result.total + " solicitud(es) pendiente(s).");
  } catch (error) {
    setPendingFeedback(error.message || "No fue posible cargar las solicitudes.");
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.textContent = "Error al consultar las solicitudes. Intenta actualizar.";
    row.append(cell);
    adminPendingBody.append(row);
  }
}

async function decideRegistration(session, personId, decision, button) {
  const confirmation = decision === "approve"
    ? "¿Confirmas aprobar a este jugador? Se le asignará automáticamente su código FHR."
    : "¿Confirmas rechazar esta solicitud?";
  if (!window.confirm(confirmation)) return;
  button.disabled = true;
  try {
    const response = await fetch("/api/admin/player-registrations", {
      method: "PATCH",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ personId, decision }),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible procesar la solicitud.");
    setPendingFeedback(decision === "approve"
      ? "Jugador aprobado. Código asignado: " + result.registration.player_code
      : "Solicitud rechazada.");
    await loadPendingRegistrations(session);
    if (decision === "approve") await loadAdminPlayers(session, 1);
  } catch (error) {
    button.disabled = false;
    setPendingFeedback(error.message || "No fue posible procesar la solicitud.");
  }
}

async function issuePlayerLinkCode(session, personId, button) {
  button.disabled = true;
  button.textContent = "Generando…";
  if (adminCodeResult) {
    adminCodeResult.hidden = true;
    adminCodeResult.replaceChildren();
  }
  try {
    const response = await fetch("/api/admin/player-link-codes", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ personId }),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible generar el código.");
    if (adminCodeResult) {
      const heading = document.createElement("strong");
      heading.textContent = "CÓDIGO DE VINCULACIÓN · VÁLIDO POR 30 MINUTOS";
      const code = document.createElement("code");
      code.textContent = result.code;
      const note = document.createElement("p");
      note.textContent = "Entrégalo únicamente al jugador correspondiente. Este código solo se mostrará ahora.";
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "button button-outline";
      copy.textContent = "Copiar código";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(result.code);
          copy.textContent = "Copiado";
        } catch (_error) {
          copy.textContent = "No se pudo copiar";
        }
      });
      adminCodeResult.append(heading, code, note, copy);
      adminCodeResult.hidden = false;
    }
    button.textContent = "Código generado";
  } catch (error) {
    button.disabled = false;
    button.textContent = "Reintentar";
    setAdminFeedback(error.message || "No fue posible generar el código.");
  }
}

function setPlayerRegistrationStatus(title, detail) {
  if (!playerRegistrationStatus) return;
  playerRegistrationStatus.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent = title;
  const note = document.createElement("p");
  note.textContent = detail;
  playerRegistrationStatus.append(heading, note);
  playerRegistrationStatus.hidden = false;
}

async function loadPlayerRegistration(session) {
  if (!playerRegistrationSection || !session?.access_token) return;
  playerRegistrationSection.hidden = false;
  if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = "Consultando tu registro…";
  try {
    const response = await fetch("/api/player/registration", {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible consultar tu registro.");

    if (result.needsAdminLink) {
      if (playerRegistrationFormWrap) playerRegistrationFormWrap.hidden = true;
      if (playerLinkFormWrap) playerLinkFormWrap.hidden = false;
      setPlayerRegistrationStatus(
        "CUENTA PENDIENTE DE VINCULACIÓN",
        "Tu cuenta de Discord ya aparece en el padrón FHR. Contacta a la administración para completar la vinculación; no necesitas crear otro registro."
      );
      if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = "No se creó una solicitud duplicada.";
      return;
    }

    const registration = result.registration;
    if (!registration) {
      if (playerRegistrationFormWrap) playerRegistrationFormWrap.hidden = false;
      if (playerLinkFormWrap) playerLinkFormWrap.hidden = false;
      if (playerRegistrationStatus) playerRegistrationStatus.hidden = true;
      if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = "Tu cuenta de Discord quedará vinculada automáticamente a la solicitud.";
      return;
    }

    if (playerRegistrationFormWrap) playerRegistrationFormWrap.hidden = true;
    if (playerLinkFormWrap) playerLinkFormWrap.hidden = true;
    const state = registration.registration_status;
    if (state === "approved") {
      setPlayerRegistrationStatus(
        "REGISTRO APROBADO · " + (registration.player_code || "CÓDIGO FHR"),
        "Tu registro fue aprobado. Gamertag principal: " + registration.gamertag + " · Plataformas: " + ((registration.accounts || []).map(account => account.platform).join(", ") || registration.platform) + "."
      );
    } else if (state === "rejected") {
      setPlayerRegistrationStatus(
        "SOLICITUD NO APROBADA",
        "Tu solicitud fue revisada y no fue aprobada. Contacta a la administración de FHR si necesitas aclarar o corregir tus datos."
      );
    } else {
      setPlayerRegistrationStatus(
        "SOLICITUD EN REVISIÓN",
        "Recibimos tu registro de " + registration.gamertag + " con " + ((registration.accounts || []).length || 0) + " cuenta(s) de juego. La administración revisará la solicitud antes de asignarte un código FHR."
      );
    }
    if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = "Estado consultado desde el padrón oficial FHR.";
  } catch (error) {
    if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = error.message || "No fue posible consultar tu registro.";
  }
}

const draftReasonLabels = {
  discord_not_linked: "Discord sin vincular",
  no_season_participation: "Sin participación en temporada",
  permanent_free_agent: "PFA · agente libre permanente",
  status_not_draft_eligible: "Estado distinto de DE",
  already_assigned: "Ya tiene asignación activa"
};

async function loadDraftEligibility(session) {
  if (!session?.access_token || !adminDraftBody) return;
  adminDraftSession = session;
  adminDraftRefresh.disabled = true;
  adminDraftFeedback.textContent = "Consultando temporada y padrón…";
  adminDraftBody.replaceChildren();
  try {
    const response = await fetch("/api/admin/draft-eligibility", {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible revisar la elegibilidad.");
    adminDraftSeason.textContent = result.season
      ? (result.season.name || ("Temporada " + result.season.season_number))
      : "Sin temporada";
    adminDraftEligible.textContent = String(result.totals?.eligible ?? 0);
    adminDraftExcluded.textContent = String(result.totals?.excluded ?? 0);
    adminDraftTotal.textContent = String(result.totals?.registeredApprovedActive ?? 0);
    if (!result.season) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 5;
      cell.textContent = result.message || "No hay una temporada actual configurada.";
      row.append(cell);
      adminDraftBody.append(row);
      adminDraftTierSummary.textContent = "La distribución por Tier aparecerá cuando exista una temporada.";
      adminDraftFeedback.textContent = "No hay temporada actual configurada. No se ha generado ninguna selección ni asignación.";
      return;
    }
    if (!result.players?.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 5;
      cell.textContent = "No hay jugadores aprobados y activos en el padrón.";
      row.append(cell);
      adminDraftBody.append(row);
    } else {
      result.players.forEach(player => {
        const row = document.createElement("tr");
        const values = [
          player.player_code || "—",
          player.gamertag || "Sin gamertag",
          player.season_player_status || "Sin registro"
        ];
        values.forEach(value => {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.append(cell);
        });
        const eligibility = document.createElement("td");
        eligibility.textContent = player.eligible ? "Elegible" : "Excluido";
        row.append(eligibility);
        const reason = document.createElement("td");
        const reasons = (player.exclusion_reasons || []).map(code => draftReasonLabels[code] || code);
        const assignment = player.current_assignment;
        reason.textContent = player.eligible
          ? "Cumple los requisitos"
          : reasons.join(" · ") || "Revisar registro";
        if (assignment?.team_name) {
          reason.textContent += " · " + assignment.team_name + (assignment.tier ? " (" + assignment.tier + ")" : "");
        }
        row.append(reason);
        adminDraftBody.append(row);
      });
    }
    const tierCounts = new Map();
    (result.players || []).filter(player => player.eligible).forEach(player => {
      const tier = player.current_assignment?.tier || "Sin asignar";
      tierCounts.set(tier, (tierCounts.get(tier) || 0) + 1);
    });
    adminDraftTierSummary.textContent = result.draftReady
      ? "Draft habilitado para revisión. Elegibilidad calculada desde el padrón y participación de temporada."
      : "La temporada existe, pero el estado del Draft todavía no está marcado como en curso.";
    adminDraftFeedback.textContent = result.totals.eligible + " elegible(s) · " + result.totals.excluded + " excluido(s). Esta consulta no modifica datos.";
  } catch (error) {
    adminDraftFeedback.textContent = error.message || "No fue posible consultar el estado del Draft.";
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.textContent = "Error al consultar. Puedes intentar actualizar la revisión.";
    row.append(cell);
    adminDraftBody.append(row);
  } finally {
    adminDraftRefresh.disabled = false;
  }
}
adminDraftRefresh?.addEventListener("click", () => loadDraftEligibility(adminDraftSession));

function validateDraftOrderInputs() {
  const rows = [...(adminDraftOrderBody?.querySelectorAll("[data-draft-franchise-id]") || [])];
  const positions = new Map();
  const counts = new Map();
  const roundFranchises = new Map();
  let filled = 0;
  let invalid = false;
  let roundConflict = false;
  rows.forEach(row => {
    const franchiseId = Number(row.dataset.draftFranchiseId);
    const inputs = [...row.querySelectorAll("input[data-draft-pick]")];
    let franchiseCount = 0;
    inputs.forEach(input => {
      input.setCustomValidity("");
      if (input.value === "") return;
      const value = Number(input.value);
      filled++;
      franchiseCount++;
      if (!Number.isInteger(value) || value < 1 || value > 84 || positions.has(value)) {
        invalid = true;
        input.setCustomValidity(positions.has(value) ? "Esta selección ya está asignada." : "Escribe un número del 1 al 84.");
        return;
      }
      const round = Math.floor((value - 1) / 12) + 1;
      const roundKey = round + ":" + franchiseId;
      if (roundFranchises.has(roundKey)) {
        invalid = true;
        roundConflict = true;
        input.setCustomValidity("Esta franquicia ya tiene una selección en la ronda " + round + ".");
      } else {
        roundFranchises.set(roundKey, value);
      }
      positions.set(value, franchiseId);
    });
    counts.set(franchiseId, franchiseCount);
    if (franchiseCount > 7) invalid = true;
  });
  const missing = [];
  for (let pick = 1; pick <= 84; pick++) if (!positions.has(pick)) missing.push(pick);
  const wrongCounts = [...counts.values()].filter(count => count !== 7).length;
  const valid = rows.length === 12 && filled === 84 && missing.length === 0 && wrongCounts === 0 && !invalid;
  if (adminDraftOrderProgress) adminDraftOrderProgress.textContent = filled + " / 84 selecciones asignadas · " + (12 - wrongCounts) + " / 12 franquicias completas";
  if (adminDraftOrderValidation) {
    adminDraftOrderValidation.textContent = valid
      ? "Orden completo: 84 posiciones únicas, siete selecciones por franquicia y una por ronda."
      : roundConflict
        ? "Una franquicia no puede tener dos selecciones en la misma ronda. Cada ronda debe incluir a las 12 franquicias."
        : invalid
          ? "Hay números repetidos o fuera del rango permitido. Corrige las posiciones marcadas."
          : "Faltan " + missing.length + " posiciones y " + wrongCounts + " franquicia(s) por completar.";
  }
  if (adminDraftOrderSave) adminDraftOrderSave.disabled = !valid || !adminDraftOrderCanEdit;
  return { valid, positions };
}

function renderDraftOrderFranchises(franchises, picks) {
  if (!adminDraftOrderBody) return;
  adminDraftOrderBody.replaceChildren();
  const savedByFranchise = new Map();
  (picks || []).forEach(item => {
    if (!savedByFranchise.has(Number(item.franchise_id))) savedByFranchise.set(Number(item.franchise_id), []);
    savedByFranchise.get(Number(item.franchise_id)).push(Number(item.pick_number));
  });
  franchises.forEach(franchise => {
    const row = document.createElement("tr");
    row.dataset.draftFranchiseId = String(franchise.id);
    const nameCell = document.createElement("td");
    const nameWrap = document.createElement("div");
    nameWrap.className = "draft-order-franchise";
    if (franchise.logo_url) {
      const logo = document.createElement("img");
      logo.src = franchise.logo_url;
      logo.alt = "";
      logo.loading = "lazy";
      nameWrap.append(logo);
    }
    const name = document.createElement("strong");
    name.textContent = franchise.name;
    nameWrap.append(name);
    nameCell.append(nameWrap);
    row.append(nameCell);
    const saved = (savedByFranchise.get(Number(franchise.id)) || []).sort((a, b) => a - b);
    for (let index = 0; index < 7; index++) {
      const cell = document.createElement("td");
      const input = document.createElement("input");
      input.type = "number";
      input.min = "1";
      input.max = "84";
      input.step = "1";
      input.inputMode = "numeric";
      input.placeholder = String(index + 1);
      input.value = saved[index] == null ? "" : String(saved[index]);
      input.dataset.draftPick = "true";
      input.setAttribute("aria-label", "Selección " + (index + 1) + " de " + franchise.name);
      input.disabled = !adminDraftOrderCanEdit;
      input.addEventListener("input", validateDraftOrderInputs);
      cell.append(input);
      row.append(cell);
    }
    adminDraftOrderBody.append(row);
  });
  validateDraftOrderInputs();
}

function renderAdminDraftBoard(result) {
  if (!adminDraftRounds) return;
  adminDraftRounds.replaceChildren();
  const order = new Map((result.picks || []).map(item => [Number(item.pick_number), Number(item.franchise_id)]));
  const franchises = new Map((result.franchises || []).map(item => [Number(item.id), item]));
  const selected = new Map((result.draftPicks || []).map(item => [Number(item.pick_number), item]));
  const players = result.eligiblePlayers || [];
  const completed = selected.size;
  if (adminDraftLiveState) adminDraftLiveState.textContent = result.draftReady ? "DRAFT EN CURSO" : result.season?.draft_status === "completed" ? "DRAFT FINALIZADO" : "DRAFT PENDIENTE";
  if (adminDraftLiveProgress) adminDraftLiveProgress.firstElementChild.textContent = completed + " de 84 selecciones realizadas";
  if (adminDraftLiveProgressFill) adminDraftLiveProgressFill.style.width = (completed / 84 * 100) + "%";
  if (adminDraftStartButton) adminDraftStartButton.hidden = result.season?.draft_status !== "pending";
  if (adminDraftFinishButton) adminDraftFinishButton.hidden = result.season?.draft_status !== "in_progress";
  if (adminDraftStartButton) adminDraftStartButton.disabled = !result.canEdit || result.picks?.length !== 84 || result.franchises?.length !== 12;
  if (adminDraftFinishButton) adminDraftFinishButton.disabled = !result.draftReady || completed !== 84;
  if (adminDraftLiveFeedback) {
    adminDraftLiveFeedback.textContent = result.draftReady
      ? "Selecciona un jugador en el pick correspondiente. La selección se guarda y asigna al equipo automáticamente."
      : result.season?.draft_status === "completed" ? "El Draft está finalizado. Las selecciones quedan bloqueadas." : "Configura los 84 turnos en cada Tier y utiliza «Iniciar Draft» para habilitar las selecciones.";
  }
  const priorSignings = result.preDraftSignings || [];
  const priorSection = document.createElement("section"); priorSection.className = "draft-round draft-prior-signings";
  const priorHeading = document.createElement("div"); priorHeading.className = "draft-round-heading";
  const priorTitle = document.createElement("h4"); priorTitle.textContent = "FICHAJES PREVIOS";
  const priorCount = document.createElement("span"); priorCount.textContent = priorSignings.length + " jugadores incorporados";
  priorHeading.append(priorTitle, priorCount);
  priorSection.append(priorHeading);
  if (priorSignings.length) {
    const priorGrid = document.createElement("div"); priorGrid.className = "draft-round-grid";
    priorSignings.forEach(signing => {
      const card = document.createElement("article"); card.className = "draft-pick-card is-picked";
      const top = document.createElement("div"); top.className = "draft-pick-top";
      const label = document.createElement("strong"); label.textContent = "FICHAJE PREVIO";
      const badge = document.createElement("span"); badge.className = "draft-pick-status"; badge.textContent = signing.player_status === "DE" ? "DE · GM/AGM" : "FA";
      top.append(label, badge);
      const org = document.createElement("div"); org.className = "draft-pick-franchise";
      const franchise = franchises.get(Number(signing.franchise_id));
      if (franchise?.logo_url) { const logo = document.createElement("img"); logo.src = franchise.logo_url; logo.alt = ""; logo.loading = "lazy"; org.append(logo); }
      const orgName = document.createElement("strong"); orgName.textContent = signing.franchise_name || franchise?.name || "Franquicia"; org.append(orgName);
      const divider = document.createElement("div"); divider.className = "draft-pick-divider";
      const player = document.createElement("div"); player.className = "draft-pick-player";
      const playerName = document.createElement("strong"); playerName.textContent = signing.gamertag + (signing.player_code ? " · " + signing.player_code : "");
      const playerNote = document.createElement("small"); playerNote.textContent = (signing.team_name || "Equipo") + " · " + (signing.player_status === "DE" ? "Desarrollo · GM/AGM de esta franquicia" : "Agente libre");
      player.append(playerName, playerNote);
      card.append(top, org, divider, player); priorGrid.append(card);
    });
    priorSection.append(priorGrid);
  } else {
    const empty = document.createElement("p"); empty.className = "draft-round-empty"; empty.textContent = "No hay fichajes previos registrados en este Tier."; priorSection.append(empty);
  }
  adminDraftRounds.append(priorSection);
  if (result.picks?.length !== 84 || result.franchises?.length !== 12) {
    const empty = document.createElement("p");
    empty.className = "draft-round-empty";
    empty.textContent = "Este Tier necesita las 84 posiciones configuradas y 12 franquicias inscritas antes de mostrar las selecciones.";
    adminDraftRounds.append(empty);
    return;
  }
  for (let round = 1; round <= 7; round++) {
    const section = document.createElement("section"); section.className = "draft-round";
    const heading = document.createElement("div"); heading.className = "draft-round-heading";
    const title = document.createElement("h4"); title.textContent = "RONDA " + round;
    const count = document.createElement("span"); count.textContent = "12 selecciones";
    heading.append(title, count);
    const grid = document.createElement("div"); grid.className = "draft-round-grid";
    for (let slot = 1; slot <= 12; slot++) {
      const pickNumber = (round - 1) * 12 + slot;
      const franchise = franchises.get(order.get(pickNumber));
      const chosen = selected.get(pickNumber);
      const card = document.createElement("article");
      card.className = "draft-pick-card " + (chosen ? "is-picked" : franchise ? "is-configured" : "is-unassigned");
      const top = document.createElement("div"); top.className = "draft-pick-top";
      const number = document.createElement("strong"); number.textContent = "R" + round + " · #" + pickNumber;
      const badge = document.createElement("span"); badge.className = "draft-pick-status";
      badge.textContent = chosen ? "SELECCIONADO" : franchise ? "PENDIENTE" : "SIN ASIGNAR";
      top.append(number, badge);
      const org = document.createElement("div"); org.className = "draft-pick-franchise";
      if (franchise?.logo_url) { const logo = document.createElement("img"); logo.src = franchise.logo_url; logo.alt = ""; logo.loading = "lazy"; org.append(logo); }
      const orgName = document.createElement("strong"); orgName.textContent = franchise?.name || "Franquicia por asignar"; org.append(orgName);
      const divider = document.createElement("div"); divider.className = "draft-pick-divider";
      const control = document.createElement("div"); control.className = "draft-admin-player-control";
      if (chosen) {
        const picked = document.createElement("strong"); picked.className = "draft-admin-picked-player";
        picked.textContent = chosen.gamertag + (chosen.player_code ? " · " + chosen.player_code : "");
        const sub = document.createElement("small"); sub.textContent = "Asignado a la franquicia";
        control.append(picked, sub);
      } else {
        const select = document.createElement("select");
        select.className = "draft-admin-player-select";
        select.setAttribute("aria-label", "Jugador para pick " + pickNumber + " de " + (franchise?.name || "franquicia"));
        select.add(new Option(result.draftReady ? "Seleccionar jugador…" : "Draft aún no iniciado", ""));
        players.forEach(player => {
          const label = player.gamertag + (player.player_code ? " · " + player.player_code : "") + (player.mmr != null ? " · " + player.mmr + " MMR" : "");
          select.add(new Option(label, String(player.id)));
        });
        select.disabled = !result.draftReady || !franchise || players.length === 0;
        select.addEventListener("change", async () => {
          if (!select.value || !adminDraftSession?.access_token) return;
          const player = players.find(item => String(item.id) === select.value);
          if (!player || !window.confirm("¿Confirmas seleccionar a " + player.gamertag + " para " + franchise.name + " en el pick #" + pickNumber + "? Se asignará automáticamente a su equipo de este Tier.")) {
            select.value = "";
            return;
          }
          select.disabled = true;
          if (adminDraftLiveFeedback) adminDraftLiveFeedback.textContent = "Guardando selección #" + pickNumber + "…";
          try {
            const response = await fetch("/api/admin/draft-order?tier_id=" + encodeURIComponent(adminDraftOrderTier.value), {
              method: "POST",
              headers: { Authorization: "Bearer " + adminDraftSession.access_token, "Content-Type": "application/json" },
              body: JSON.stringify({ action: "save_pick", tier_id: Number(adminDraftOrderTier.value), pick_number: pickNumber, person_id: Number(player.id) })
            });
            const saved = await response.json();
            if (!response.ok || !saved.ok) throw new Error(saved.error || "No fue posible guardar la selección.");
            if (adminDraftLiveFeedback) adminDraftLiveFeedback.textContent = "Pick #" + pickNumber + " guardado. " + player.gamertag + " fue asignado a " + franchise.name + ".";
            await loadDraftOrder();
          } catch (error) {
            if (adminDraftLiveFeedback) adminDraftLiveFeedback.textContent = error.message || "No fue posible guardar la selección.";
            select.disabled = false;
            select.value = "";
          }
        });
        control.append(select);
        if (result.draftReady && !players.length) {
          const note = document.createElement("small"); note.textContent = "No hay jugadores elegibles disponibles para este Tier."; control.append(note);
        }
      }
      card.append(top, org, divider, control); grid.append(card);
    }
    section.append(heading, grid); adminDraftRounds.append(section);
  }
}

async function loadDraftOrder(session = adminDraftSession) {
  if (!session?.access_token || !adminDraftOrderBody) return;
  if (adminDraftOrderRefresh) adminDraftOrderRefresh.disabled = true;
  if (adminDraftOrderFeedback) adminDraftOrderFeedback.textContent = "Consultando franquicias inscritas y orden guardado…";
  try {
    const query = adminDraftOrderTier?.value ? "?tier_id=" + encodeURIComponent(adminDraftOrderTier.value) : "";
    const response = await fetch("/api/admin/draft-order" + query, {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cargar el orden del Draft.");
    if (adminDraftOrderTier && result.tiers?.length) {
      const previous = String(result.selectedTierId || "");
      adminDraftOrderTier.replaceChildren();
      result.tiers.forEach(tier => adminDraftOrderTier.add(new Option(tier.name, String(tier.id))));
      if (result.tiers.some(tier => String(tier.id) === previous)) adminDraftOrderTier.value = previous;
    } else if (adminDraftOrderTier && !result.tiers?.length) {
      adminDraftOrderTier.replaceChildren(new Option("Sin Tiers activos", ""));
    }
    adminDraftOrderCanEdit = Boolean(result.canEdit);
    adminDraftOrderFranchises = result.franchises || [];
    adminDraftCurrentData = result;
    renderAdminDraftBoard(result);
    if (!result.season) {
      adminDraftOrderBody.innerHTML = '<tr><td colspan="8">No hay temporada actual configurada.</td></tr>';
      adminDraftOrderFeedback.textContent = "No hay una temporada actual.";
      if (adminDraftOrderSave) adminDraftOrderSave.disabled = true;
      return;
    }
    if (adminDraftOrderFranchises.length !== 12) {
      adminDraftOrderBody.innerHTML = '<tr><td colspan="8">Este Tier necesita exactamente 12 franquicias inscritas para configurar sus 84 selecciones.</td></tr>';
      adminDraftOrderFeedback.textContent = "Franquicias inscritas: " + adminDraftOrderFranchises.length + " de 12.";
      if (adminDraftOrderSave) adminDraftOrderSave.disabled = true;
      if (adminDraftOrderProgress) adminDraftOrderProgress.textContent = "No se puede configurar el Draft todavía.";
      return;
    }
    renderDraftOrderFranchises(adminDraftOrderFranchises, result.picks || []);
    const statusText = adminDraftOrderCanEdit
      ? "Puedes editar el orden. Los cambios se aplicarán únicamente al Tier seleccionado."
      : "El orden está bloqueado porque el Draft ya inició, terminó o la temporada no está en pretemporada.";
    if (adminDraftOrderFeedback) adminDraftOrderFeedback.textContent = result.picks?.length
      ? "Orden guardado: " + result.picks.length + " de 84 selecciones. " + statusText
      : "Todavía no hay un orden guardado para este Tier. " + statusText;
  } catch (error) {
    if (adminDraftOrderFeedback) adminDraftOrderFeedback.textContent = error.message || "No fue posible cargar el orden del Draft.";
    adminDraftOrderBody.innerHTML = '<tr><td colspan="8">No se pudo cargar la configuración. Intenta actualizar.</td></tr>';
    if (adminDraftOrderSave) adminDraftOrderSave.disabled = true;
  } finally {
    if (adminDraftOrderRefresh) adminDraftOrderRefresh.disabled = false;
  }
}

async function changeAdminDraftStatus(nextStatus) {
  if (!adminDraftSession?.access_token) return;
  const isStart = nextStatus === "in_progress";
  const prompt = isStart
    ? "¿Iniciar el Draft? Se bloqueará la edición del orden y se habilitarán las selecciones en todos los Tiers."
    : "¿Finalizar el Draft? Se bloquearán nuevas selecciones en todos los Tiers.";
  if (!window.confirm(prompt)) return;
  if (adminDraftStartButton) adminDraftStartButton.disabled = true;
  if (adminDraftFinishButton) adminDraftFinishButton.disabled = true;
  if (adminDraftLiveFeedback) adminDraftLiveFeedback.textContent = isStart ? "Validando órdenes e iniciando Draft…" : "Verificando selecciones y finalizando Draft…";
  try {
    const response = await fetch("/api/admin/draft-order?tier_id=" + encodeURIComponent(adminDraftOrderTier?.value || ""), {
      method: "POST",
      headers: { Authorization: "Bearer " + adminDraftSession.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_draft_status", status: nextStatus })
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cambiar el estado del Draft.");
    if (adminDraftLiveFeedback) adminDraftLiveFeedback.textContent = result.message;
    await loadDraftOrder();
  } catch (error) {
    if (adminDraftLiveFeedback) adminDraftLiveFeedback.textContent = error.message || "No fue posible cambiar el estado del Draft.";
    if (adminDraftStartButton) adminDraftStartButton.disabled = false;
    if (adminDraftFinishButton) adminDraftFinishButton.disabled = false;
  }
}

adminDraftOrderTier?.addEventListener("change", () => loadDraftOrder());
adminDraftOrderRefresh?.addEventListener("click", () => loadDraftOrder());
adminDraftStartButton?.addEventListener("click", () => changeAdminDraftStatus("in_progress"));
adminDraftFinishButton?.addEventListener("click", () => changeAdminDraftStatus("completed"));
adminDraftOrderSave?.addEventListener("click", async () => {
  if (!adminDraftSession?.access_token) return;
  const validation = validateDraftOrderInputs();
  if (!validation.valid) {
    if (adminDraftOrderFeedback) adminDraftOrderFeedback.textContent = "Completa las 84 selecciones y corrige los números repetidos antes de guardar.";
    return;
  }
  const franchiseIds = Array(84);
  validation.positions.forEach((franchiseId, pickNumber) => { franchiseIds[pickNumber - 1] = franchiseId; });
  if (!window.confirm("¿Guardar el orden de 84 selecciones para este Tier? El orden anterior de este Tier será reemplazado.")) return;
  adminDraftOrderSave.disabled = true;
  if (adminDraftOrderFeedback) adminDraftOrderFeedback.textContent = "Guardando orden…";
  try {
    const response = await fetch("/api/admin/draft-order?tier_id=" + encodeURIComponent(adminDraftOrderTier.value), {
      method: "POST",
      headers: { Authorization: "Bearer " + adminDraftSession.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ tier_id: Number(adminDraftOrderTier.value), franchise_ids: franchiseIds })
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible guardar el orden.");
    if (adminDraftOrderFeedback) adminDraftOrderFeedback.textContent = "Orden guardado correctamente: 84 selecciones y siete turnos por franquicia.";
    await loadDraftOrder();
  } catch (error) {
    if (adminDraftOrderFeedback) adminDraftOrderFeedback.textContent = error.message || "No fue posible guardar el orden.";
    validateDraftOrderInputs();
  }
});

const seasonPhaseLabels = {
  preseason: "Pretemporada",
  regular_season: "Temporada regular",
  playoffs: "Playoffs",
  closing: "Cierre"
};

function resetSeasonForm() {
  if (!adminSeasonsForm) return;
  adminSeasonsForm.reset();
  document.querySelector("#admin-season-id").value = "";
  document.querySelector("#admin-season-status").value = "upcoming";
  document.querySelector("#admin-season-draft").value = "pending";
  document.querySelector("#admin-season-submit").textContent = "Crear temporada";
}

function editSeason(season) {
  document.querySelector("#admin-season-id").value = season.id;
  document.querySelector("#admin-season-name").value = season.name || "";
  document.querySelector("#admin-season-number").value = season.season_number;
  document.querySelector("#admin-season-start").value = season.start_date || "";
  document.querySelector("#admin-season-playoffs").value = season.playoffs_start_date || "";
  document.querySelector("#admin-season-end").value = season.end_date || "";
  document.querySelector("#admin-season-status").value = season.status || "upcoming";
  document.querySelector("#admin-season-draft").value = season.draft_status || "pending";
  document.querySelector("#admin-season-current").checked = Boolean(season.is_current);
  document.querySelector("#admin-season-submit").textContent = "Guardar cambios";
  adminSeasonsForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function loadAdminSeasons(session = adminSeasonsSession) {
  if (!session?.access_token || !adminSeasonsBody) return;
  adminSeasonsSession = session;
  adminSeasonsFeedback.textContent = "Consultando temporadas y fases…";
  adminSeasonsBody.replaceChildren();
  try {
    const response = await fetch("/api/admin/seasons", {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible consultar temporadas.");
    const seasons = result.seasons || [];
    if (!seasons.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 5;
      cell.textContent = "Todavía no hay temporadas registradas.";
      row.append(cell);
      adminSeasonsBody.append(row);
    }
    seasons.forEach(season => {
      const row = document.createElement("tr");
      const name = document.createElement("td");
      name.textContent = (season.name || "Temporada") + (season.is_current ? " · ACTUAL" : "");
      const phase = document.createElement("td");
      phase.textContent = seasonPhaseLabels[season.phase] || season.phase;
      const calendar = document.createElement("td");
      calendar.textContent = [season.start_date || "Inicio pendiente", season.playoffs_start_date || "Playoffs opcionales", season.end_date || "Cierre pendiente"].join(" · ");
      const state = document.createElement("td");
      state.textContent = season.status + " / Draft: " + season.draft_status;
      const action = document.createElement("td");
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "button button-outline";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => editSeason(season));
      action.append(edit);

      const nextPhases = {
        preseason: [["regular_season", "Iniciar temporada regular"]],
        regular_season: [["playoffs", "Iniciar playoffs"], ["closing", "Cerrar temporada"]],
        playoffs: [["closing", "Cerrar temporada"]],
        closing: []
      }[season.phase] || [];
      if (nextPhases.length) {
        const phaseSelect = document.createElement("select");
        phaseSelect.setAttribute("aria-label", "Siguiente fase de " + season.name);
        nextPhases.forEach(([value, label]) => phaseSelect.add(new Option(label, value)));
        const advance = document.createElement("button");
        advance.type = "button";
        advance.className = "button button-gold";
        advance.textContent = "Cambiar fase";
        advance.addEventListener("click", async () => {
          if (!adminSeasonsSession?.access_token) return;
          const targetPhase = phaseSelect.value;
          let reason = "";
          let forceClose = false;
          if (targetPhase === "closing" && !window.confirm("¿Confirmas el cierre de esta temporada? El cierre no se puede revertir.")) return;
          advance.disabled = true;
          advance.textContent = "Procesando…";
          adminSeasonsFeedback.textContent = "Validando transición de fase…";
          const sendPhase = async (extra = {}) => fetch("/api/admin/seasons", {
            method: "PUT",
            headers: { Authorization: "Bearer " + adminSeasonsSession.access_token, "Content-Type": "application/json" },
            body: JSON.stringify({ action: "change_phase", id: season.id, phase: targetPhase, reason, forceClose, ...extra }),
            cache: "no-store"
          });
          try {
            let phaseResponse = await sendPhase();
            let phaseResult = await phaseResponse.json();
            if (!phaseResponse.ok && targetPhase === "closing" && phaseResult.pendingResults > 0) {
              reason = window.prompt("Hay resultados sin validar. Escribe el motivo para autorizar excepcionalmente el cierre (mínimo 10 caracteres):") || "";
              if (reason.trim().length < 10) throw new Error("No se autorizó la excepción. No se modificó la fase.");
              forceClose = true;
              phaseResponse = await sendPhase();
              phaseResult = await phaseResponse.json();
            }
            if (!phaseResponse.ok || !phaseResult.ok) throw new Error(phaseResult.error || "No fue posible cambiar la fase.");
            adminSeasonsFeedback.textContent = "Fase actualizada y cambio registrado en auditoría.";
            await loadAdminSeasons(adminSeasonsSession);
          } catch (error) {
            adminSeasonsFeedback.textContent = error.message || "No fue posible cambiar la fase.";
          } finally {
            advance.disabled = false;
            advance.textContent = "Cambiar fase";
          }
        });
        action.append(phaseSelect, advance);
      } else {
        const closed = document.createElement("span");
        closed.textContent = "Temporada cerrada";
        action.append(closed);
      }
      row.append(name, phase, calendar, state, action);
      adminSeasonsBody.append(row);
    });
    adminSeasonsFeedback.textContent = "Temporadas actualizadas · las fases se controlan manualmente desde este panel.";
    void loadAdminSeasonTierSettings(session);
  } catch (error) {
    adminSeasonsFeedback.textContent = error.message || "No fue posible consultar temporadas.";
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.textContent = "No se pudo cargar la información.";
    row.append(cell);
    adminSeasonsBody.append(row);
  }
}

adminSeasonsForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const session = adminSeasonsSession;
  if (!session?.access_token) {
    adminSeasonsFeedback.textContent = "Inicia sesión como Super Admin para continuar.";
    return;
  }
  const id = document.querySelector("#admin-season-id").value;
  const body = {
    id: id || undefined,
    name: document.querySelector("#admin-season-name").value.trim(),
    season_number: Number(document.querySelector("#admin-season-number").value),
    start_date: document.querySelector("#admin-season-start").value || null,
    playoffs_start_date: document.querySelector("#admin-season-playoffs").value || null,
    end_date: document.querySelector("#admin-season-end").value || null,
    status: document.querySelector("#admin-season-status").value,
    draft_status: document.querySelector("#admin-season-draft").value,
    is_current: document.querySelector("#admin-season-current").checked
  };
  const submit = document.querySelector("#admin-season-submit");
  submit.disabled = true;
  adminSeasonsFeedback.textContent = "Guardando temporada…";
  try {
    const response = await fetch("/api/admin/seasons", {
      method: id ? "PUT" : "POST",
      headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible guardar la temporada.");
    resetSeasonForm();
    adminSeasonsFeedback.textContent = "Temporada guardada correctamente.";
    await loadAdminSeasons(session);
  } catch (error) {
    adminSeasonsFeedback.textContent = error.message || "No fue posible guardar la temporada.";
  } finally {
    submit.disabled = false;
  }
});
adminSeasonsRefresh?.addEventListener("click", () => loadAdminSeasons());
adminSeasonReset?.addEventListener("click", resetSeasonForm);


const adminTierSettingsSeason = document.querySelector("#admin-tier-settings-season");
const adminTierSettingsBody = document.querySelector("#admin-tier-settings-body");
const adminTierSettingsFeedback = document.querySelector("#admin-tier-settings-feedback");
const adminTierSettingsRefresh = document.querySelector("#admin-tier-settings-refresh");
const adminTierSettingsSave = document.querySelector("#admin-tier-settings-save");
const adminTierCreateName = document.querySelector("#admin-tier-create-name");
const adminTierCreateMin = document.querySelector("#admin-tier-create-min");
const adminTierCreateMax = document.querySelector("#admin-tier-create-max");
const adminTierCreateCap = document.querySelector("#admin-tier-create-cap");
const adminTierCreateSubmit = document.querySelector("#admin-tier-create-submit");
let adminTierSettingsEditable = false;

async function loadAdminSeasonTierSettings(session = adminSeasonsSession) {
  if (!session?.access_token || !adminTierSettingsSeason || !adminTierSettingsBody) return;
  adminTierSettingsFeedback.textContent = "Consultando rangos MMR y Salary Cap…";
  adminTierSettingsBody.replaceChildren();
  try {
    const selected = adminTierSettingsSeason.value;
    const query = selected ? "?season_id=" + encodeURIComponent(selected) : "";
    const response = await fetch("/api/admin/season-tier-settings" + query, {
      headers: { Authorization: "Bearer " + session.access_token }, cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible consultar la configuración.");
    const previous = selected || String(result.selectedSeason?.id || "");
    adminTierSettingsSeason.replaceChildren(new Option("Seleccionar temporada", ""));
    (result.seasons || []).forEach(season => {
      const option = new Option(season.name + (season.is_current ? " · ACTUAL" : ""), String(season.id));
      adminTierSettingsSeason.add(option);
    });
    if (previous && (result.seasons || []).some(s => String(s.id) === previous)) adminTierSettingsSeason.value = previous;
    if (!result.selectedSeason) {
      adminTierSettingsEditable = false;
      adminTierSettingsSave.disabled = true;
      if (adminTierCreateSubmit) adminTierCreateSubmit.disabled = true;
      adminTierSettingsBody.innerHTML = '<tr><td colspan="5">Selecciona una temporada para configurar sus Tiers.</td></tr>';
      adminTierSettingsFeedback.textContent = "No hay una temporada seleccionada.";
      return;
    }
    (result.tiers || []).forEach(tier => {
      const row = document.createElement("tr");
      row.dataset.tierId = String(tier.tier_id);
      row.dataset.tierName = tier.tier_name;
      row.dataset.tierLevel = String(tier.tier_level);
      row.dataset.sortOrder = String(tier.sort_order);
      const name = document.createElement("td");
      name.textContent = tier.tier_name;
      const makeNumberCell = (field, value, min = 0) => {
        const cell = document.createElement("td");
        const input = document.createElement("input");
        input.type = "number"; input.min = String(min); input.step = "1";
        input.value = String(value); input.dataset.field = field;
        input.setAttribute("aria-label", tier.tier_name + " " + field);
        input.style.width = "110px";
        cell.append(input); return cell;
      };
      const activeCell = document.createElement("td");
      const active = document.createElement("input");
      active.type = "checkbox"; active.checked = Boolean(tier.is_active); active.dataset.field = "is_active";
      active.setAttribute("aria-label", tier.tier_name + " activo");
      activeCell.append(active);
      row.append(name, makeNumberCell("mmr_min", tier.mmr_min), makeNumberCell("mmr_max", tier.mmr_max), makeNumberCell("salary_cap", tier.salary_cap), activeCell);
      adminTierSettingsBody.append(row);
    });
    const editable = Boolean(result.canEdit);
    adminTierSettingsEditable = editable;
    adminTierSettingsSave.disabled = !adminTierSettingsEditable;
    if (adminTierCreateSubmit) adminTierCreateSubmit.disabled = !adminTierSettingsEditable;
    adminTierSettingsFeedback.textContent = editable
      ? "Temporada " + result.selectedSeason.name + " · editable durante pretemporada y antes de generar el calendario."
      : result.hasCalendar ? "El calendario ya fue generado. La configuración queda bloqueada." : "Configuración histórica o fuera de pretemporada: solo lectura.";
  } catch (error) {
    adminTierSettingsEditable = false;
    if (adminTierSettingsSave) adminTierSettingsSave.disabled = true;
    if (adminTierCreateSubmit) adminTierCreateSubmit.disabled = true;
    adminTierSettingsFeedback.textContent = error.message || "No fue posible consultar la configuración.";
    const row = document.createElement("tr"); const cell = document.createElement("td");
    cell.colSpan = 5; cell.textContent = "No se pudo cargar la configuración."; row.append(cell); adminTierSettingsBody.append(row);
  }
}

adminTierSettingsSeason?.addEventListener("change", () => loadAdminSeasonTierSettings());
adminTierSettingsRefresh?.addEventListener("click", () => loadAdminSeasonTierSettings());
adminTierCreateSubmit?.addEventListener("click", async () => {
  const session = adminSeasonsSession;
  const seasonId = Number(adminTierSettingsSeason?.value);
  const tier_name = adminTierCreateName?.value.trim() || "";
  const mmr_min = Number(adminTierCreateMin?.value);
  const mmr_max = Number(adminTierCreateMax?.value);
  const salary_cap = Number(adminTierCreateCap?.value);
  if (!session?.access_token || !seasonId || !tier_name ||
      !Number.isInteger(mmr_min) || mmr_min < 0 ||
      !Number.isInteger(mmr_max) || mmr_max <= mmr_min ||
      !Number.isInteger(salary_cap) || salary_cap < 0) {
    adminTierSettingsFeedback.textContent = "Completa el nombre, MMR mínimo, MMR máximo y Salary Cap con valores válidos.";
    return;
  }
  adminTierCreateSubmit.disabled = true;
  adminTierSettingsFeedback.textContent = "Creando Tier y sus equipos base…";
  try {
    const response = await fetch("/api/admin/season-tier-settings", {
      method: "POST",
      headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_tier", seasonId, tier_name, mmr_min, mmr_max, salary_cap }),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible crear el Tier.");
    adminTierCreateName.value = "";
    adminTierCreateMin.value = "";
    adminTierCreateMax.value = "";
    adminTierCreateCap.value = "";
    adminTierSettingsFeedback.textContent = result.message + " Equipos creados: " + (result.tier?.teams_created ?? 0) + ".";
    await loadAdminSeasonTierSettings(session);
  } catch (error) {
    adminTierSettingsFeedback.textContent = error.message || "No fue posible crear el Tier.";
  } finally {
    adminTierCreateSubmit.disabled = !adminTierSettingsEditable;
  }
});
adminTierSettingsSave?.addEventListener("click", async () => {
  const session = adminSeasonsSession;
  if (!session?.access_token || !adminTierSettingsSeason.value) {
    adminTierSettingsFeedback.textContent = "Selecciona una temporada válida."; return;
  }
  const tiers = Array.from(adminTierSettingsBody.querySelectorAll("tr[data-tier-id]")).map(row => ({
    tier_id: Number(row.dataset.tierId), tier_name: row.dataset.tierName,
    tier_level: Number(row.dataset.tierLevel), sort_order: Number(row.dataset.sortOrder),
    mmr_min: Number(row.querySelector('[data-field="mmr_min"]').value),
    mmr_max: Number(row.querySelector('[data-field="mmr_max"]').value),
    salary_cap: Number(row.querySelector('[data-field="salary_cap"]').value),
    is_active: row.querySelector('[data-field="is_active"]').checked
  }));
  adminTierSettingsSave.disabled = true;
  adminTierSettingsFeedback.textContent = "Guardando configuración por temporada…";
  try {
    const response = await fetch("/api/admin/season-tier-settings", {
      method: "POST",
      headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ seasonId: Number(adminTierSettingsSeason.value), tiers }), cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible guardar la configuración.");
    adminTierSettingsFeedback.textContent = "Rangos MMR y Salary Cap guardados. Jugadores reclasificados: " + (result.reclassifiedReviews ?? 0) + ".";
    await loadAdminSeasonTierSettings(session);
  } catch (error) {
    adminTierSettingsFeedback.textContent = error.message || "No fue posible guardar la configuración.";
  } finally {
    adminTierSettingsSave.disabled = !adminTierSettingsEditable;
  }
});


async function loadAdminUsers(session) {
  if (!adminUsersSection || !session?.access_token) return;
  adminUsersFeedback.textContent = "Consultando jugadores aprobados y vinculados…";
  adminUsersBody.replaceChildren();
  try {
    const response = await fetch("/api/admin/admin-users", {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible consultar administradores.");

    adminUsersSelect.replaceChildren(new Option("Seleccionar cuenta Discord", ""));
    (result.availableDiscordUsers || []).forEach(user => {
      adminUsersSelect.add(new Option((user.player_code || "SIN CÓDIGO") + " · " + user.display_name + " · Discord " + user.discord_user_id, user.auth_user_id));
    });

    if (!result.admins?.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 4;
      cell.textContent = "No hay administradores registrados.";
      row.append(cell);
      adminUsersBody.append(row);
    } else {
      result.admins.forEach(admin => {
        const row = document.createElement("tr");
        const name = document.createElement("td");
        name.textContent = (admin.player_code ? admin.player_code + " · " : "") + admin.display_name + (admin.discord_user_id ? " · " + admin.discord_user_id : "");
        const role = document.createElement("td");
        role.textContent = admin.role === "super_admin" ? "Super Admin" : "Administrador operativo";
        const state = document.createElement("td");
        state.textContent = admin.is_active ? "Activo" : "Inactivo";
        const action = document.createElement("td");
        if (admin.role === "operations_admin" && admin.is_active) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "button button-outline";
          button.textContent = "Desactivar";
          button.addEventListener("click", () => changeAdminUser(session, admin.auth_user_id, "PATCH", button));
          action.append(button);
        } else if (admin.role === "super_admin") {
          action.textContent = "Protegido";
        } else {
          action.textContent = "Sin acceso activo";
        }
        row.append(name, role, state, action);
        adminUsersBody.append(row);
      });
    }
    adminUsersFeedback.textContent =
      (result.availableDiscordUsers || []).length +
      " jugadores aprobados, activos y vinculados con Discord disponibles para recibir acceso administrativo.";
  } catch (error) {
    adminUsersFeedback.textContent = error.message || "No fue posible cargar administradores.";
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.textContent = "Error al consultar administradores.";
    row.append(cell);
    adminUsersBody.append(row);
  }
}

async function changeAdminUser(session, authUserId, method, button) {
  if (!window.confirm("¿Confirmas desactivar el acceso de este administrador operativo?")) return;
  button.disabled = true;
  try {
    const response = await fetch("/api/admin/admin-users", {
      method,
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ authUserId }),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible actualizar el administrador.");
    await loadAdminUsers(session);
  } catch (error) {
    adminUsersFeedback.textContent = error.message || "No fue posible actualizar el administrador.";
    button.disabled = false;
  }
}

adminUsersForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || !adminUsersSelect.value) {
    adminUsersFeedback.textContent = "Selecciona una cuenta Discord que ya haya iniciado sesión en FHR.";
    return;
  }
  adminUsersSubmit.disabled = true;
  adminUsersSubmit.textContent = "Activando…";
  try {
    const response = await fetch("/api/admin/admin-users", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ authUserId: adminUsersSelect.value }),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible activar el administrador.");
    adminUsersFeedback.textContent = result.message || "Administrador activado.";
    adminUsersForm.reset();
    await loadAdminUsers(session);
  } catch (error) {
    adminUsersFeedback.textContent = error.message || "No fue posible activar el administrador.";
  } finally {
    adminUsersSubmit.disabled = false;
    adminUsersSubmit.textContent = "Dar acceso operativo";
  }
});

async function loadFranchiseStaff(session) {
  if (!adminStaffSection || !session?.access_token) return;
  adminStaffFeedback.textContent = "Consultando franquicias y personal elegible…";
  adminStaffCurrent.replaceChildren();
  try {
    const response = await fetch("/api/admin/franchise-staff", {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cargar las franquicias.");

    adminStaffFranchise.replaceChildren(new Option("Seleccionar franquicia", ""));
    (result.franchises || []).forEach(franchise => {
      adminStaffFranchise.add(new Option(franchise.name, String(franchise.id)));
    });
    adminStaffPerson.replaceChildren(new Option("Seleccionar jugador elegible", ""));
    (result.eligiblePeople || []).forEach(person => {
      adminStaffPerson.add(new Option(
        (person.player_code || "SIN CÓDIGO") + " · " + person.gamertag,
        String(person.id)
      ));
    });

    const today = new Date().toISOString().slice(0, 10);
    const activeStaff = (result.activeStaff || []).filter(item =>
      (!item.start_date || item.start_date <= today) &&
      (!item.end_date || item.end_date >= today)
    );
    const peopleById = new Map((result.eligiblePeople || []).map(person => [person.id, person]));
    if (!result.franchises?.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 4;
      cell.textContent = "No hay franquicias activas.";
      row.append(cell);
      adminStaffCurrent.append(row);
    } else {
      result.franchises.forEach(franchise => {
        const row = document.createElement("tr");
        const name = document.createElement("th");
        name.textContent = franchise.name;
        row.append(name);
        const actions = document.createElement("td");
        ["GM", "AGM"].forEach(role => {
          const cell = document.createElement("td");
          const assignment = activeStaff.find(item =>
            item.franchise_id === franchise.id && item.role === role
          );
          const person = assignment ? peopleById.get(assignment.person_id) : null;
          cell.textContent = person?.gamertag || (assignment ? "Asignación registrada" : "Por anunciar");
          row.append(cell);
          if (assignment) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "button button-outline";
            button.textContent = "Destituir " + role;
            button.addEventListener("click", () => removeFranchiseStaff(session, assignment.id, franchise.name, role));
            actions.append(button);
          }
        });
        row.append(actions);
        adminStaffCurrent.append(row);
      });
    }
    adminStaffFeedback.textContent =
      (result.franchises || []).length + " franquicias · " +
      (result.eligiblePeople || []).length + " jugadores elegibles para dirección.";
  } catch (error) {
    adminStaffFeedback.textContent = error.message || "No fue posible cargar la dirección de franquicias.";
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.textContent = "Error al consultar la dirección de franquicias.";
    row.append(cell);
    adminStaffCurrent.append(row);
  }
}

async function removeFranchiseStaff(session, staffId, franchiseName, role) {
  if (!window.confirm("¿Confirmas destituir el cargo " + role + " de " + franchiseName + "? La persona conservará su registro de jugador.")) return;
  try {
    const response = await fetch("/api/admin/franchise-staff", {
      method: "POST",
      headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remove", staffId }),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible destituir el cargo.");
    adminStaffFeedback.textContent = "Cargo " + role + " destituido correctamente.";
    await loadFranchiseStaff(session);
  } catch (error) {
    adminStaffFeedback.textContent = error.message || "No fue posible destituir el cargo.";
  }
}

adminStaffForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    adminStaffFeedback.textContent = "Inicia sesión con Discord como Super Admin.";
    return;
  }
  const franchiseId = adminStaffFranchise.value;
  const role = adminStaffRole.value;
  const personId = adminStaffPerson.value;
  if (!franchiseId || !role || !personId) {
    adminStaffFeedback.textContent = "Selecciona franquicia, cargo y jugador.";
    return;
  }
  adminStaffSubmit.disabled = true;
  adminStaffSubmit.textContent = "Asignando…";
  adminStaffFeedback.textContent = "Validando la asignación…";
  try {
    const response = await fetch("/api/admin/franchise-staff", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ franchiseId, role, personId }),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible asignar el cargo.");
    adminStaffFeedback.textContent = "Cargo asignado correctamente.";
    adminStaffForm.reset();
    await loadFranchiseStaff(session);
  } catch (error) {
    adminStaffFeedback.textContent = error.message || "No fue posible asignar el cargo.";
  } finally {
    adminStaffSubmit.disabled = false;
    adminStaffSubmit.textContent = "Asignar cargo";
  }
});

playerLinkForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = "Inicia sesión con Discord para vincular tu registro.";
    return;
  }
  const code = playerLinkCode?.value.trim().toUpperCase() || "";
  if (!/^[0-9A-F]{32}$/.test(code)) {
    if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = "El código debe contener 32 caracteres hexadecimales.";
    return;
  }
  const submit = playerLinkForm.querySelector('button[type="submit"]');
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Vinculando…";
  }
  if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = "Validando el código de vinculación…";
  try {
    const response = await fetch("/api/player/link", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ code }),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible vincular tu cuenta.");
    playerLinkForm.reset();
    if (playerRegistrationFeedback) playerRegistrationFeedback.textContent =
      "Cuenta vinculada correctamente. Tu código FHR es " + (result.playerCode || "el registrado en el padrón") + ".";
    await loadPlayerRegistration(session);
    await loadFhrAccess(session);
  } catch (error) {
    if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = error.message || "No fue posible vincular tu cuenta.";
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = "Vincular mi cuenta";
    }
  }
});

async function loadFhrAccess(session) {
  if (!session?.access_token) return;
  try {
    const response = await fetch("/api/access", {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible consultar tus permisos.");
    const roleNames = {
      super_admin: "Super Admin FHR",
      operations_admin: "Administrador operativo FHR",
      franchise_staff: "Dirección de franquicia FHR",
      player: "Jugador FHR",
      registered_user: "Cuenta Discord registrada"
    };
    const assignments = (result.franchises || []).map(item =>
      item.role + " · " + item.name
    );
    const detail = assignments.length ? " · " + assignments.join(" / ") : "";
    const seasonDetail = result.isPermanentFreeAgent
      ? " · PFA (agente libre permanente de la temporada)"
      : (result.seasonPlayerStatus ? " · Estado de temporada: " + result.seasonPlayerStatus : "");
    message.textContent = (roleNames[result.role] || "Cuenta FHR") + detail + seasonDetail + ".";
  } catch (_error) {
    // El inicio de sesión permanece disponible aunque el diagnóstico de permisos falle.
  }
}

let franchiseManagementState = { teams: [], budgets: [], players: [], access: null, loaded: false };

async function loadFranchiseManagement(session, access) {
  const section = document.querySelector("#franchise-management");
  if (!section || !session?.access_token) return;
  const canManageAllFranchises = ["super_admin", "operations_admin"].includes(access.role);
  const canUse = canManageAllFranchises || access.role === "franchise_staff";
  if (!canUse) {
    section.hidden = true;
    return;
  }

  if (adminPanelSection) adminPanelSection.hidden = false;
  const isFranchiseStaff = access.role === "franchise_staff" || (access.franchises || []).length > 0;
  const isManagerOnly = access.role === "franchise_staff";
  adminPanelSection?.classList.toggle("franchise-manager-mode", isManagerOnly);
  if (franchiseManagerLink) { franchiseManagerLink.hidden = !isFranchiseStaff; franchiseManagerLink.style.display = isFranchiseStaff ? "inline-flex" : "none"; }
  if (playerRegistrationGmLink) playerRegistrationGmLink.hidden = !isFranchiseStaff;
  if (adminPanelLink) adminPanelLink.hidden = !["super_admin", "operations_admin"].includes(access.role);
  if (isManagerOnly) {
    const title = document.querySelector("#admin-title");
    const eyebrow = document.querySelector("#admin .admin-panel-heading .eyebrow");
    const description = document.querySelector("#admin .admin-panel-heading p:not(.eyebrow)");
    const roleLabel = document.querySelector("#admin .admin-panel-role");
    if (title) title.innerHTML = 'MENÚ DE <em>FRANQUICIA.</em>';
    if (eyebrow) eyebrow.textContent = "FHR / DIRECCIÓN DE FRANQUICIA";
    if (description) description.textContent = "Gestiona los nombres, plantillas y presupuestos de los equipos de tu franquicia.";
    if (roleLabel) roleLabel.textContent = (access.franchises || []).map(item => item.role).join(" / ") + " ACTIVO";
  }
  section.hidden = false;
  franchiseManagementState.access = access;
  const nameSelect = document.querySelector("#franchise-team-name-select");
  const signingTeam = document.querySelector("#franchise-signing-team");
  const playerSelect = document.querySelector("#franchise-signing-player");
  const nameInput = document.querySelector("#franchise-team-name-input");
  const nameFeedback = document.querySelector("#franchise-team-name-feedback");
  const budgetFeedback = document.querySelector("#franchise-signing-budget");
  const signingFeedback = document.querySelector("#franchise-signing-feedback");
  const rosterBody = document.querySelector("#franchise-roster-body");
  const rosterFeedback = document.querySelector("#franchise-roster-feedback");
  const nameForm = document.querySelector("#franchise-team-name-form");
  const signingForm = document.querySelector("#franchise-signing-form");

  const refresh = async () => {
    nameFeedback.textContent = "Consultando equipos, presupuestos y jugadores DE y FA…";
    try {
      const latestSession = await supabase.auth.getSession();
      const accessToken = latestSession.data?.session?.access_token || session.access_token;
      const headers = { Authorization: "Bearer " + accessToken };
      const franchiseResponse = await fetch("/api/franchises", { cache: "no-store" });
      const franchiseResult = await franchiseResponse.json();
      if (!franchiseResponse.ok || !franchiseResult.ok) throw new Error(franchiseResult.error || "No fue posible cargar las franquicias.");
      let eligibilityResult = { players: [] };
      let eligibilityError = "";
      try {
        const eligibilityResponse = await fetch("/api/admin/draft-eligibility", { headers, cache: "no-store" });
        const payload = await eligibilityResponse.json();
        if (!eligibilityResponse.ok || !payload.ok) throw new Error(payload.error || "No fue posible consultar los jugadores DE y FA.");
        eligibilityResult = payload;
      } catch (error) {
        eligibilityError = error.message || "No fue posible consultar los jugadores DE y FA.";
      }

      const allowedIds = new Set((access.franchises || []).map(item => Number(item.id)));
      const franchises = canManageAllFranchises
        ? (franchiseResult.franchises || [])
        : (franchiseResult.franchises || []).filter(franchise => allowedIds.has(Number(franchise.id)));
      const teams = franchises.flatMap(franchise => (franchise.teams || []).map(team => ({
        ...team,
        franchise_id: franchise.id,
        franchise_name: franchise.name,
        budget: (franchise.tier_budgets || []).find(item => Number(item.tier_id) === Number(team.tier_id)) || null
      })));
      franchiseManagementState.teams = teams;
      franchiseManagementState.budgets = franchises;
      if (rosterBody) {
        rosterBody.replaceChildren();
        const rosterRows = franchises.flatMap(franchise => (franchise.teams || []).flatMap(team =>
          (team.roster || []).map(player => ({ franchise, team, player }))
        ));
        rosterRows.forEach(({ franchise, team, player }) => {
          const row = document.createElement("tr");
          [team.name, player.gamertag + " · " + (player.player_code || ""), team.tier || "—",
            Number.isInteger(Number(player.mmr)) ? Number(player.mmr).toLocaleString("es-MX") + " MMR" : "Pendiente"
          ].forEach(value => { const cell = document.createElement("td"); cell.textContent = value; row.append(cell); });
          const action = document.createElement("td");
          const button = document.createElement("button");
          button.type = "button";
          button.className = "button button-outline";
          button.textContent = "Release";
          button.addEventListener("click", async () => {
            if (!window.confirm("¿Confirmas liberar a " + player.gamertag + " de " + team.name + "? Conservará su registro en el padrón y su costo dejará de contar en el Salary Cap.")) return;
            button.disabled = true;
            try {
              const latest = await supabase.auth.getSession();
              const active = latest.data?.session;
              if (!active) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");
              const response = await fetch("/api/franchises", {
                method: "POST",
                headers: { Authorization: "Bearer " + active.access_token, "Content-Type": "application/json" },
                body: JSON.stringify({ action: "release_player", assignmentId: player.assignment_id }),
                cache: "no-store"
              });
              const result = await response.json();
              if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible liberar al jugador.");
              if (rosterFeedback) rosterFeedback.textContent = player.gamertag + " fue liberado. El presupuesto y roster se actualizaron.";
              await refresh();
            } catch (error) {
              if (rosterFeedback) rosterFeedback.textContent = error.message || "No fue posible completar el release.";
              button.disabled = false;
            }
          });
          action.append(button); row.append(action); rosterBody.append(row);
        });
        if (rosterFeedback) rosterFeedback.textContent = rosterRows.length
          ? rosterRows.length + " jugadores activos en los equipos autorizados."
          : "No hay jugadores actualmente fichados en esta franquicia.";
        if (!rosterRows.length) {
          const row = document.createElement("tr"); const cell = document.createElement("td");
          cell.colSpan = 5; cell.textContent = "No hay jugadores en el roster."; row.append(cell); rosterBody.append(row);
        }
      }
      franchiseManagementState.players = (eligibilityResult.players || []).filter(player =>
        player.signing_eligible && player.tier_id && Number.isInteger(Number(player.mmr))
      );

      const fillTeams = select => {
        select.replaceChildren(new Option("Seleccionar equipo", ""));
        teams.forEach(team => select.add(new Option(
          team.franchise_name + " · " + team.name + " · " + (team.tier || "Tier"),
          String(team.id)
        )));
      };
      fillTeams(nameSelect);
      fillTeams(signingTeam);
      playerSelect.replaceChildren(new Option("Selecciona primero un equipo", ""));
      nameInput.value = "";
      budgetFeedback.textContent = "Selecciona un equipo para consultar su Salary Cap.";
      nameFeedback.textContent = teams.length + " equipos disponibles para cambiar sus nombres.";
      if (!teams.length) nameFeedback.textContent = "No hay equipos disponibles para tu franquicia.";
      if (eligibilityError && signingFeedback) {
        signingFeedback.textContent = eligibilityError + " El registro de nombres sigue disponible.";
      } else if (signingFeedback) {
        signingFeedback.textContent = franchiseManagementState.players.length +
          " jugadores DE/FA elegibles con MMR verificado.";
      }
      franchiseManagementState.loaded = true;
    } catch (error) {
      nameFeedback.textContent = error.message || "No fue posible cargar la gestión de franquicia.";
    }
  };

  if (nameSelect && nameSelect.dataset.bound !== "true") {
    nameSelect.dataset.bound = "true";
    nameSelect.addEventListener("change", () => {
      const team = franchiseManagementState.teams.find(item => String(item.id) === nameSelect.value);
      nameInput.value = team?.name || "";
    });
  }
  if (signingTeam && signingTeam.dataset.bound !== "true") {
    signingTeam.dataset.bound = "true";
    signingTeam.addEventListener("change", () => {
      const team = franchiseManagementState.teams.find(item => String(item.id) === signingTeam.value);
      const budget = team?.budget;
      budgetFeedback.textContent = budget
        ? team.name + " · " + budget.tier + " · Salary Cap " +
          Number(budget.salary_cap).toLocaleString("es-MX") + " · Usado " +
          Number(budget.used_mmr).toLocaleString("es-MX") + " · Disponible " +
          Number(budget.available_mmr).toLocaleString("es-MX") + " MMR."
        : "No fue posible consultar el presupuesto de este equipo.";
      playerSelect.replaceChildren(new Option("Seleccionar jugador compatible", ""));
      franchiseManagementState.players
        .filter(player => Number(player.tier_id) === Number(team?.tier_id))
        .forEach(player => playerSelect.add(new Option(
          player.gamertag + " · " + player.tier + " · " + Number(player.mmr).toLocaleString("es-MX") + " MMR",
          String(player.person_id)
        )));
      if (playerSelect.options.length === 1) {
        playerSelect.options[0].textContent = "No hay jugadores DE/FA elegibles de este Tier";
      }
    });
  }
  if (nameForm && nameForm.dataset.bound !== "true") {
    nameForm.dataset.bound = "true";
    nameForm.addEventListener("submit", async event => {
      event.preventDefault();
      const current = await supabase.auth.getSession();
      const activeSession = current.data?.session;
      if (!activeSession) return;
      const submit = nameForm.querySelector('button[type="submit"]');
      submit.disabled = true;
      nameFeedback.textContent = "Guardando nombre oficial…";
      try {
        const response = await fetch("/api/franchises", {
          method: "POST",
          headers: { Authorization: "Bearer " + activeSession.access_token, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "rename_team", teamId: nameSelect.value, name: nameInput.value }),
          cache: "no-store"
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cambiar el nombre.");
        nameFeedback.textContent = "Nombre actualizado: " + result.team.name + ".";
        await refresh();
      } catch (error) {
        nameFeedback.textContent = error.message || "No fue posible cambiar el nombre.";
      } finally {
        submit.disabled = false;
      }
    });
  }
  if (signingForm && signingForm.dataset.bound !== "true") {
    signingForm.dataset.bound = "true";
    signingForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (!signingTeam.value || !playerSelect.value) {
        signingFeedback.textContent = "Selecciona un equipo y un jugador elegible.";
        return;
      }
      const player = franchiseManagementState.players.find(item => String(item.person_id) === playerSelect.value);
      if (!window.confirm("¿Confirmas el fichaje de " + (player?.gamertag || "este jugador") + "? Se registrará en la temporada actual y descontará su MMR del Salary Cap.")) return;
      const current = await supabase.auth.getSession();
      const activeSession = current.data?.session;
      if (!activeSession) return;
      const submit = document.querySelector("#franchise-signing-submit");
      submit.disabled = true;
      signingFeedback.textContent = "Validando elegibilidad, Tier y Salary Cap…";
      try {
        const response = await fetch("/api/franchises", {
          method: "POST",
          headers: { Authorization: "Bearer " + activeSession.access_token, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "assign_player", teamId: signingTeam.value, personId: playerSelect.value }),
          cache: "no-store"
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible completar el fichaje.");
        signingFeedback.textContent = "Fichaje confirmado. Costo: " +
          Number(result.assignment.mmr_cost).toLocaleString("es-MX") + " MMR · Disponible después del fichaje: " +
          Number(result.assignment.available_after).toLocaleString("es-MX") + " MMR.";
        await refresh();
      } catch (error) {
        signingFeedback.textContent = error.message || "No fue posible completar el fichaje.";
      } finally {
        submit.disabled = false;
      }
    });
  }
  await refresh();
}


async function loadSeasonFranchiseRegistrations(session, access) {
  const form = document.querySelector("#season-tier-registration-form");
  const adminSection = document.querySelector("#admin-season-franchise-registrations");
  if (!session?.access_token) return;
  const isAdmin = ["super_admin","operations_admin"].includes(access?.role);
  if (adminSection) adminSection.hidden = !isAdmin;
  const feedback = document.querySelector("#season-tier-registration-feedback");
  const tableBody = document.querySelector("#season-tier-registration-body");
  const franchiseSelect = document.querySelector("#season-tier-registration-franchise");
  const tierOptions = document.querySelector("#season-tier-registration-options");
  const seasonLabel = document.querySelector("#season-tier-registration-season");
  const adminBody = document.querySelector("#admin-season-franchise-body");
  const adminFeedback = document.querySelector("#admin-season-franchise-feedback");
  const createForm = document.querySelector("#admin-new-franchise-form");
  const createFeedback = document.querySelector("#admin-new-franchise-feedback");
  try {
    const response = await fetch("/api/franchises?handler=season-franchise-registrations", {
      headers:{Authorization:"Bearer "+session.access_token}, cache:"no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cargar las inscripciones.");
    const season = result.season;
    if (seasonLabel) seasonLabel.value = season ? season.name + " · " + (season.phase === "preseason" ? "Pretemporada" : season.phase) : "Sin temporada vigente";
    if (form) {
      const franchises = result.myFranchises || [];
      const isSuperAdmin = access?.role === "super_admin";
      franchiseSelect.replaceChildren(new Option("Seleccionar franquicia",""));
      franchises.forEach(item=>franchiseSelect.add(new Option(item.name+(isSuperAdmin ? "" : " · "+item.role),item.id)));
      tierOptions.replaceChildren();
      (result.tiers||[]).forEach(tier=>{
        const label=document.createElement("label"); label.className="season-tier-option";
        const input=document.createElement("input"); input.type="checkbox"; input.name="tierIds"; input.value=String(tier.id);
        const text=document.createElement("span"); text.textContent=tier.name;
        const existing=(result.registrations||[]).find(row=>Number(row.tier_id)===Number(tier.id)&&Number(row.franchise_id)===Number(franchiseSelect.value));
        label.append(input,text); tierOptions.append(label);
      });
      if (!franchises.length) {
        form.hidden=true;
        if (feedback) feedback.textContent=isSuperAdmin ? "No hay franquicias activas disponibles para inscribir." : "Tu cuenta no tiene una asignación GM/AGM vigente para inscribir una franquicia.";
      } else {
        form.hidden=false;
        if (!season || season.phase!=="preseason" || season.status!=="active") {
          form.querySelector("button[type=submit]").disabled=true;
          if (feedback) feedback.textContent="Las inscripciones solo están abiertas durante la pretemporada de una temporada activa.";
        } else {
          form.querySelector("button[type=submit]").disabled=false;
          if (feedback) feedback.textContent=isSuperAdmin
            ? "Super Admin: puedes inscribir cualquier franquicia activa en los Tiers que selecciones."
            : "Selecciona tu franquicia y los Tiers en los que participará. La inscripción queda registrada directamente durante la pretemporada.";
        }
      }
      const renderMyRows=()=>{
        if (!tableBody) return;
        tableBody.replaceChildren();
        const rows=(result.registrations||[]).filter(row=>!franchiseSelect.value||Number(row.franchise_id)===Number(franchiseSelect.value));
        if (!rows.length) { const tr=document.createElement("tr"); const td=document.createElement("td"); td.colSpan=3; td.textContent="Esta franquicia todavía no está inscrita en ningún Tier."; tr.append(td); tableBody.append(tr); return; }
        rows.forEach(row=>{const tr=document.createElement("tr"); [row.tier_name,({registered:"Inscrita",withdrawn:"Retirada"}[row.status]||row.status),new Date(row.submitted_at).toLocaleDateString("es-MX")].forEach(value=>{const td=document.createElement("td");td.textContent=value;tr.append(td)});tableBody.append(tr)});
      };
      franchiseSelect.onchange=()=>{
        tierOptions.querySelectorAll('input[name="tierIds"]').forEach(input=>{
          const row=(result.registrations||[]).find(item=>Number(item.franchise_id)===Number(franchiseSelect.value)&&Number(item.tier_id)===Number(input.value));
          input.checked=Boolean(row && row.status==="registered");
          input.disabled=false;
        });
        renderMyRows();
      };
      franchiseSelect.dispatchEvent(new Event("change"));
      renderMyRows();
    }
    if (isAdmin && adminBody) {
      adminBody.replaceChildren();
      const rows=result.allRegistrations||[];
      if (!rows.length) {const tr=document.createElement("tr");const td=document.createElement("td");td.colSpan=5;td.textContent="No hay franquicias inscritas en esta temporada.";tr.append(td);adminBody.append(tr);}
      rows.forEach(item=>{
        const tr=document.createElement("tr");
        [item.season_name,item.franchise_name,item.tier_name,({registered:"Inscrita",withdrawn:"Retirada"}[item.status]||item.status)].forEach(value=>{const td=document.createElement("td");td.textContent=value;tr.append(td)});
        const action=document.createElement("td");
        if(item.status==="registered" && result.season?.phase==="preseason" && result.season?.status==="active"){
          const remove=document.createElement("button");
          remove.type="button";remove.className="button button-outline";remove.textContent="Retirar inscripción";
          remove.setAttribute("aria-label","Retirar inscripción de "+item.franchise_name+" en "+item.tier_name);
          remove.addEventListener("click",async()=>{
            if(!window.confirm("¿Retirar únicamente a "+item.franchise_name+" del "+item.tier_name+"? Los demás Tiers no se modificarán."))return;
            remove.disabled=true;remove.textContent="Retirando…";
            try{
              const latest=await supabase.auth.getSession();const active=latest.data?.session;
              if(!active)throw new Error("Sesión expirada.");
              const res=await fetch("/api/franchises?handler=season-franchise-registrations",{method:"POST",headers:{Authorization:"Bearer "+active.access_token,"Content-Type":"application/json"},body:JSON.stringify({action:"withdraw_registration",registrationId:item.id}),cache:"no-store"});
              const data=await res.json();if(!res.ok||!data.ok)throw new Error(data.error||"No fue posible retirar la inscripción.");
              if(adminFeedback)adminFeedback.textContent=item.franchise_name+" fue retirada del "+item.tier_name+". Los demás Tiers permanecen sin cambios.";
              await loadSeasonFranchiseRegistrations(active,access);
            }catch(error){if(adminFeedback)adminFeedback.textContent=error.message||"No fue posible retirar la inscripción.";remove.disabled=false;remove.textContent="Reintentar";}
          });
          action.append(remove);
        }else{
          action.textContent=item.status==="registered"?"Solo editable en pretemporada":"Sin acciones";
        }
        tr.append(action);adminBody.append(tr);
      });
      if(adminFeedback)adminFeedback.textContent=rows.length+" registros de inscripción. Puedes retirar una inscripción por Tier durante la pretemporada.";
    }
    if (createForm) {
      createForm.hidden=access?.role!=="super_admin";
      if(createForm.dataset.bound!=="true"){
        createForm.dataset.bound="true";
        createForm.addEventListener("submit",async event=>{
          event.preventDefault();const name=document.querySelector("#admin-new-franchise-name").value.trim();const shortName=document.querySelector("#admin-new-franchise-short").value.trim();
          const submit=createForm.querySelector("button[type=submit]");submit.disabled=true;
          try {const latest=await supabase.auth.getSession();const active=latest.data?.session;if(!active)throw new Error("Sesión expirada.");
            const res=await fetch("/api/franchises?handler=season-franchise-registrations",{method:"POST",headers:{Authorization:"Bearer "+active.access_token,"Content-Type":"application/json"},body:JSON.stringify({action:"create_franchise",name,shortName}),cache:"no-store"});
            const data=await res.json();if(!res.ok||!data.ok)throw new Error(data.error||"No fue posible registrar la franquicia.");
            createForm.reset();if(createFeedback)createFeedback.textContent="Franquicia registrada y equipos creados para los Tiers activos.";await loadSeasonFranchiseRegistrations(active,access);
          }catch(error){if(createFeedback)createFeedback.textContent=error.message||"No fue posible registrar la franquicia.";}finally{submit.disabled=false;}
        });
      }
    }
    if(form && form.dataset.bound!=="true"){
      form.dataset.bound="true";
      form.addEventListener("submit",async event=>{
        event.preventDefault();const franchiseId=franchiseSelect.value;const tierIds=Array.from(tierOptions.querySelectorAll('input[name="tierIds"]:checked')).map(input=>Number(input.value));
        if(!franchiseId||!tierIds.length){if(feedback)feedback.textContent="Selecciona tu franquicia y al menos un Tier.";return;}
        const submit=form.querySelector("button[type=submit]");submit.disabled=true;
        try{const latest=await supabase.auth.getSession();const active=latest.data?.session;if(!active)throw new Error("Sesión expirada.");
          const res=await fetch("/api/franchises?handler=season-franchise-registrations",{method:"POST",headers:{Authorization:"Bearer "+active.access_token,"Content-Type":"application/json"},body:JSON.stringify({action:"submit",franchiseId,tierIds}),cache:"no-store"});
          const data=await res.json();if(!res.ok||!data.ok)throw new Error(data.error||"No fue posible enviar la inscripción.");
          if(feedback)feedback.textContent="Solicitud enviada. Los Tiers seleccionados quedaron pendientes de revisión.";
          await loadSeasonFranchiseRegistrations(active,access);
        }catch(error){if(feedback)feedback.textContent=error.message||"No fue posible enviar la inscripción.";}finally{submit.disabled=false;}
      });
    }
  } catch(error) {
    if(feedback)feedback.textContent=error.message||"No fue posible consultar las inscripciones.";
    if(adminFeedback)adminFeedback.textContent=error.message||"No fue posible consultar las inscripciones.";
  }
}

let adminAccessCheckedToken = null;
let adminAccessRequestId = 0;

async function checkAdminAccess(session) {
  if (!session?.access_token) {
    adminAccessCheckedToken = null;
    adminAccessRequestId++;
    return;
  }
  if (adminAccessCheckedToken === session.access_token) return;

  // Cada sesión/token tiene su propia comprobación. Una respuesta antigua nunca
  // puede sobrescribir los permisos de una renovación más reciente.
  const requestId = ++adminAccessRequestId;
  try {
    const response = await fetch("/api/access", {
      method: "GET",
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.error || "No fue posible comprobar los permisos.");
    }
    if (requestId !== adminAccessRequestId) return;

    adminAccessCheckedToken = session.access_token;
    const isAdmin = ["super_admin", "operations_admin"].includes(result.role);
    const hasFranchiseRole = (result.franchises || []).length > 0;

    // Los accesos se actualizan inmediatamente, sin esperar la carga del roster.
    if (adminPanelLink) adminPanelLink.hidden = !isAdmin;
    if (franchiseManagerLink) {
      franchiseManagerLink.hidden = !hasFranchiseRole;
      franchiseManagerLink.style.display = hasFranchiseRole ? "inline-flex" : "none";
    }
    if (playerRegistrationGmLink) playerRegistrationGmLink.hidden = !hasFranchiseRole;

    if (isAdmin && adminPanelSection) adminPanelSection.hidden = false;

    if (adminStaffSection) {
      adminStaffSection.hidden = result.role !== "super_admin";
      if (result.role === "super_admin") void loadFranchiseStaff(session);
    }
    if (adminUsersSection) {
      adminUsersSection.hidden = result.role !== "super_admin";
      if (result.role === "super_admin") void loadAdminUsers(session);
    }
    if (adminDraftSection) {
      adminDraftSection.hidden = result.role !== "super_admin";
      if (result.role === "super_admin") { void loadDraftEligibility(session); void loadDraftOrder(session); }
    }
    if (adminSeasonsSection) {
      adminSeasonsSection.hidden = result.role !== "super_admin";
      if (result.role === "super_admin") void loadAdminSeasons(session);
    }

    if (isAdmin) {
      void loadPendingRegistrations(session);
      void loadAdminPlayers(session, 1);
      status.querySelector("strong").textContent = "ADMINISTRADOR ACTIVO";
      status.querySelector("small").textContent = result.role === "super_admin" ? "SUPER ADMIN" : "OPERACIONES";
    }

    // Inicializa el módulo de franquicia en segundo plano. No bloquea los menús.
    if (isAdmin || hasFranchiseRole) {
      void loadFranchiseManagement(session, result);
      void loadSeasonFranchiseRegistrations(session, result);
    } else if (adminPanelSection) {
      adminPanelSection.hidden = true;
    }
  } catch (_error) {
    // Si la consulta falla, no se destruyen accesos ya concedidos. La siguiente
    // renovación o entrada al módulo podrá volver a comprobarlos.
    if (requestId === adminAccessRequestId) adminAccessCheckedToken = null;
  }
}

function activateAdminTab() {
  const main = document.querySelector("main");
  if (!main || !adminPanelSection) return;
  main.querySelectorAll(":scope > section").forEach(section => {
    section.classList.remove("tab-panel-active");
    section.setAttribute("aria-hidden", "true");
  });
  adminPanelSection.classList.add("tab-panel-active");
  adminPanelSection.setAttribute("aria-hidden", "false");
  adminPanelSection.hidden = false;
}

function setFranchiseManagerView(enabled) {
  if (!adminPanelSection) return;
  adminPanelSection.classList.toggle("franchise-manager-mode", Boolean(enabled));
  const title = document.querySelector("#admin-title");
  const eyebrow = document.querySelector("#admin .admin-panel-heading .eyebrow");
  const description = document.querySelector("#admin .admin-panel-heading p:not(.eyebrow)");
  const roleLabel = document.querySelector("#admin .admin-panel-role");
  if (enabled) {
    if (title) title.innerHTML = 'MENÚ DE <em>FRANQUICIA.</em>';
    if (eyebrow) eyebrow.textContent = "FHR / DIRECCIÓN DE FRANQUICIA";
    if (description) description.textContent = "Gestiona los nombres, plantillas y presupuestos de los equipos de tu franquicia.";
    if (roleLabel) roleLabel.textContent = (franchiseManagementState.access?.franchises || []).map(item => item.role + " · " + item.name).join(" / ") + " ACTIVO";
  } else {
    if (title) title.innerHTML = 'PANEL DE <em>ADMINISTRACIÓN.</em>';
    if (eyebrow) eyebrow.textContent = "FHR / CONTROL INSTITUCIONAL";
    if (description) description.textContent = "Herramientas internas de la Federación Hispana de Rocket.";
    if (roleLabel) roleLabel.textContent = "ACCESO ADMINISTRATIVO";
  }
}


/* Navegación guiada: GM/AGM y Administración muestran una tarea a la vez. */
function initGuidedManagementMenus() {
  const adminInner = document.querySelector("#admin .admin-panel-inner");
  const gm = document.querySelector("#franchise-management");
  if (!adminInner || !gm) return;

  const directRange = (root, start, end) => {
    const children = [...root.children];
    const a = children.indexOf(start), b = end ? children.indexOf(end) : children.length;
    return a >= 0 ? children.slice(a, b >= 0 ? b : children.length) : [];
  };
  const precedingHeading = (root, target) => {
    const children = [...root.children];
    let node = target;
    while (node && node.parentElement !== root) node = node.parentElement;
    const index = children.indexOf(node);
    for (let i = index; i >= 0; i--) {
      if (children[i].matches(".admin-module-heading")) return children[i];
    }
    return node;
  };
  const createBack = (text, callback) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-outline guided-menu-back";
    button.textContent = "← Volver al menú";
    button.addEventListener("click", callback);
    return button;
  };
  const makeController = (root, nav, keep, className) => {
    const original = new Map();
    const back = createBack("← Volver al menú", () => {
      [...root.children].forEach(node => {
        if (original.has(node)) node.hidden = original.get(node);
      });
      original.clear();
      back.remove();
      root.classList.remove(className);
      nav.hidden = false;
    });
    return nodes => {
      if (!original.size) [...root.children].forEach(node => original.set(node, node.hidden));
      [...root.children].forEach(node => {
        if (!keep.includes(node)) node.hidden = !nodes.includes(node);
      });
      nav.hidden = true;
      root.classList.add(className);
      root.insertBefore(back, root.firstChild);
    };
  };

  const gmNav = gm.querySelector(".gm-task-menu");
  if (gmNav && !gmNav.dataset.guidedReady) {
    gmNav.dataset.guidedReady = "true";
    const gmControl = makeController(gm, gmNav, [], "guided-single-view");
    const children = [...gm.children];
    const nameHeading = [...gm.querySelectorAll(":scope > .admin-module-heading")][0];
    const rosterHeading = [...gm.querySelectorAll(":scope > .admin-module-heading")][1];
    const registrationHeading = [...gm.querySelectorAll(":scope > .admin-module-heading")][2];
    const nameForm = gm.querySelector("#franchise-team-name-form");
    const signingForm = gm.querySelector("#franchise-signing-form");
    const registrationForm = gm.querySelector("#season-tier-registration-form");
    const taskNodes = [
      directRange(gm, nameHeading, signingForm),
      directRange(gm, signingForm, rosterHeading),
      directRange(gm, rosterHeading, registrationHeading),
      directRange(gm, registrationHeading, null)
    ];
    gmNav.querySelectorAll("a").forEach((link, index) => {
      link.addEventListener("click", event => {
        event.preventDefault();
        const nodes = taskNodes[index] || [];
        if (nodes.length) gmControl(nodes);
      });
    });
  }

  const adminNav = adminInner.querySelector(".admin-quick-menu");
  if (adminNav && !adminNav.dataset.guidedReady) {
    adminNav.dataset.guidedReady = "true";
    const header = adminInner.querySelector(":scope > .admin-panel-heading");
    const help = adminInner.querySelector(":scope > .admin-help-note");
    const adminControl = makeController(adminInner, adminNav, [header], "guided-single-view");
    adminNav.querySelectorAll("a").forEach(link => {
      link.addEventListener("click", event => {
        event.preventDefault();
        const selector = link.getAttribute("href");
        const target = selector ? adminInner.querySelector(selector) : null;
        if (!target) return;
        let nodes = [];
        const direct = [...adminInner.children];
        let directTarget = target;
        while (directTarget && directTarget.parentElement !== adminInner) directTarget = directTarget.parentElement;
        if (!directTarget) return;
        if (directTarget.matches(".admin-module-heading")) {
          const index = direct.indexOf(directTarget);
          let end = direct.length;
          for (let i = index + 1; i < direct.length; i++) {
            if (direct[i].matches(".admin-module-heading") || direct[i].matches("section.admin-module")) { end = i; break; }
          }
          nodes = direct.slice(index, end);
        } else if (directTarget.matches("section.admin-module")) {
          nodes = [directTarget];
        } else {
          const heading = precedingHeading(adminInner, directTarget);
          if (heading && heading !== directTarget) {
            const start = direct.indexOf(heading);
            const end = direct.indexOf(directTarget);
            let stop = direct.length;
            for (let i = Math.max(start + 1, end + 1); i < direct.length; i++) {
              if (direct[i].matches(".admin-module-heading") || direct[i].matches("section.admin-module")) { stop = i; break; }
            }
            nodes = direct.slice(start, stop);
          } else nodes = [directTarget];
        }
        if (help) nodes = nodes.filter(node => node !== help);
        if (nodes.length) adminControl(nodes);
      });
    });
  }
}
initGuidedManagementMenus();

franchiseManagerLink?.addEventListener("click", async event => {
  event.preventDefault();
  const current = await supabase.auth.getSession();
  const session = current.data?.session;
  if (!session?.access_token) {
    if (message) message.textContent = "Inicia sesión con Discord para acceder al Menú GM / AGM.";
    return;
  }

  try {
    // Revalida los cargos al entrar: una cuenta puede tener simultáneamente Super Admin y GM/AGM.
    const response = await fetch("/api/access", {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const access = await response.json();
    if (!response.ok || !access.ok || !(access.franchises || []).length) {
      throw new Error(access.error || "Tu cuenta no tiene un cargo GM/AGM vigente.");
    }
    franchiseManagementState.access = access;
    if (franchiseManagerLink) {
      franchiseManagerLink.hidden = false;
      franchiseManagerLink.style.display = "inline-flex";
    }
    if (playerRegistrationGmLink) playerRegistrationGmLink.hidden = false;
    if (adminPanelLink) adminPanelLink.hidden = !["super_admin", "operations_admin"].includes(access.role);

    const parentPanel = document.querySelector("#admin");
    const managerSection = document.querySelector("#franchise-management");
    activateAdminTab();
    if (parentPanel) parentPanel.hidden = false;
    if (managerSection) managerSection.hidden = false;
    setFranchiseManagerView(true);
    history.replaceState(null, "", "#franchise-management");
    requestAnimationFrame(() => managerSection?.scrollIntoView({ behavior: "smooth", block: "start" }));

    // La navegación no espera a que terminen las consultas de roster y Salary Cap.
    void loadSeasonFranchiseRegistrations(session, access);
    if (!franchiseManagementState.loaded) {
      void loadFranchiseManagement(session, access);
    }
  } catch (error) {
    if (message) message.textContent = error.message || "No fue posible abrir el Menú GM / AGM.";
  }
});
playerRegistrationGmLink?.addEventListener("click", () => franchiseManagerLink?.click());

adminPanelLink?.addEventListener("click", event => {
  event.preventDefault();
  const parentPanel = document.querySelector("#admin");
  activateAdminTab();
  if (parentPanel) parentPanel.hidden = false;
  setFranchiseManagerView(false);
  history.replaceState(null, "", "#admin");
  requestAnimationFrame(() => parentPanel?.scrollIntoView({ behavior: "smooth", block: "start" }));
});

function renderSession(session) {
  const signedIn = Boolean(session);
  loginButton.hidden = signedIn;
  logoutButton.hidden = !signedIn;
  if (playerRegistrationLink) playerRegistrationLink.hidden = !signedIn;
  if (playerRegistrationPortalLink) playerRegistrationPortalLink.hidden = !signedIn;
  if (!signedIn) {
    if (playerRegistrationSection) playerRegistrationSection.hidden = true;
    if (adminPanelLink) adminPanelLink.hidden = true;
    if (franchiseManagerLink) { franchiseManagerLink.hidden = true; franchiseManagerLink.style.display = "none"; }
    if (playerRegistrationGmLink) playerRegistrationGmLink.hidden = true;
    if (adminPanelSection) adminPanelSection.hidden = true;
    if (adminStaffSection) adminStaffSection.hidden = true;
    if (adminUsersSection) adminUsersSection.hidden = true;
    if (adminDraftSection) adminDraftSection.hidden = true;
    if (adminSeasonsSection) adminSeasonsSection.hidden = true;
  }
  if (signedIn) {
    const user = session.user;
    const discordName = user.user_metadata?.full_name || user.user_metadata?.name || user.user_metadata?.preferred_username || "cuenta de Discord";
    accountTriggerLabel.textContent = discordName;
    accountAvatar.textContent = discordName.trim().charAt(0).toUpperCase() || "F";
    message.textContent = "Sesión iniciada como " + discordName + ". Ya puedes consultar o completar tu registro de jugador FHR.";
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
  if (session) {
    loadFhrAccess(session);
    checkAdminAccess(session);
    loadPlayerRegistration(session);
  }
});
const { data: { session }, error } = await supabase.auth.getSession();
if (error) message.textContent = "No se pudo comprobar la sesión: " + error.message;
renderSession(session);
if (session) {
  loadFhrAccess(session);
  checkAdminAccess(session);
  loadPlayerRegistration(session);
}



const addGameAccountButton = document.querySelector("#player-add-game-account");
const gameAccountsList = document.querySelector("#player-game-accounts-list");
addGameAccountButton?.addEventListener("click", () => {
  if (!gameAccountsList || gameAccountsList.querySelectorAll("[data-game-account]").length >= 10) {
    if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = "Puedes registrar hasta 10 cuentas.";
    return;
  }
  const row = document.createElement("div");
  row.className = "player-game-account-row";
  row.setAttribute("data-game-account", "");
  row.innerHTML = '<div class="admin-registration-field"><label>PLATAFORMA</label><select name="accountPlatform" required><option value="">Seleccionar plataforma</option><option value="Xbox">Xbox</option><option value="PlayStation">PlayStation</option><option value="Steam">Steam</option><option value="Epic Games">Epic Games</option><option value="Nintendo Switch">Nintendo Switch</option></select></div><div class="admin-registration-field"><label>ENLACE ROCKET LEAGUE TRACKER</label><input name="trackerUrl" type="url" placeholder="https://rocketleague.tracker.network/..." required></div><button class="button button-outline" type="button" data-remove-game-account>Quitar cuenta</button>';
  gameAccountsList.append(row);
});
gameAccountsList?.addEventListener("click", event => {
  const remove = event.target.closest("[data-remove-game-account]");
  if (remove) remove.closest("[data-game-account]")?.remove();
});

playerRegistrationForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = "Inicia sesión con Discord para enviar tu solicitud.";
    return;
  }

  const gamertag = document.querySelector("#player-registration-gamertag")?.value.trim() || "";
  const accounts = Array.from(playerRegistrationForm.querySelectorAll("[data-game-account]")).map(row => ({
    platform: row.querySelector('[name="accountPlatform"]')?.value || "",
    trackerUrl: row.querySelector('[name="trackerUrl"]')?.value.trim() || ""
  }));
  const submit = playerRegistrationForm.querySelector('button[type="submit"]');
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Enviando…";
  }
  if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = "Guardando tu solicitud…";

  try {
    const response = await fetch("/api/player/registration", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ gamertag, accounts }),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible enviar tu solicitud.");
    playerRegistrationForm.reset();
    await loadPlayerRegistration(session);
  } catch (error) {
    if (playerRegistrationFeedback) playerRegistrationFeedback.textContent = error.message || "No fue posible enviar tu solicitud.";
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = "Enviar solicitud";
    }
  }
});

adminRegistrationForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    if (adminRegistrationFeedback) adminRegistrationFeedback.textContent = "Inicia sesión como administrador para registrar jugadores.";
    return;
  }
  const gamertag = document.querySelector("#admin-registration-gamertag")?.value.trim() || "";
  const platform = document.querySelector("#admin-registration-platform")?.value || "";
  const submit = adminRegistrationForm.querySelector('button[type="submit"]');
  if (submit) {
    submit.disabled = true;
    submit.textContent = "Registrando…";
  }
  if (adminRegistrationFeedback) adminRegistrationFeedback.textContent = "Guardando solicitud…";
  try {
    const response = await fetch("/api/admin/player-registrations", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ gamertag, platform }),
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible registrar al jugador.");
    adminRegistrationForm.reset();
    if (adminRegistrationFeedback) adminRegistrationFeedback.textContent =
      "Solicitud registrada correctamente. " + result.registration.gamertag + " quedó pendiente de aprobación.";
    await loadPendingRegistrations(session);
  } catch (error) {
    if (adminRegistrationFeedback) adminRegistrationFeedback.textContent = error.message || "No fue posible registrar al jugador.";
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = "Registrar solicitud";
    }
  }
});

adminRefreshButton?.addEventListener("click", async () => {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) loadAdminPlayers(session, adminPage);
});
adminPrevButton?.addEventListener("click", async () => {
  const { data: { session } } = await supabase.auth.getSession();
  if (session && adminPage > 1) loadAdminPlayers(session, adminPage - 1);
});
adminNextButton?.addEventListener("click", async () => {
  const { data: { session } } = await supabase.auth.getSession();
  if (session && adminPage * 100 < adminTotal) loadAdminPlayers(session, adminPage + 1);
});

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
