import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabase = createClient(
  "https://ekkphmfdttgaxntomyex.supabase.co",
  "sb_publishable_OR1l7O-3sOVTAcz6AQ902A_MqSHvQ-d"
);
const $ = (selector) => document.querySelector(selector);
const seasonSelect = $("#admin-playoffs-season");
const refreshButton = $("#admin-playoffs-refresh");
const generateButton = $("#admin-playoffs-generate");
const feedback = $("#admin-playoffs-feedback");
const seriesBody = $("#admin-playoffs-series-body");
const gamesBody = $("#admin-playoffs-games-body");
let session = null;
let seasons = [];
let currentSeason = null;

function message(value) {
  if (feedback) feedback.textContent = value;
}
function relation(value) {
  return Array.isArray(value) ? value[0] || null : value;
}
function teamLabel(team) {
  const item = relation(team);
  if (!item) return "Por definir";
  const franchise = relation(item.franchise);
  return franchise?.short_name || franchise?.name || item.name || "Equipo";
}
function roundLabel(round) {
  return ({ quarterfinal: "Cuartos", semifinal: "Semifinal", final: "Gran final" })[round] || round;
}
function statusLabel(status) {
  return ({ pending: "Pendiente", in_progress: "En curso", completed: "Finalizada" })[status] || status;
}
function authHeaders() {
  return { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" };
}
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...authHeaders(), ...(options.headers || {}) }, cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error(data.error || "No fue posible completar la operación.");
  return data;
}
async function loadSeasons() {
  if (!session?.access_token || !seasonSelect) return;
  const response = await request("/api/admin/seasons");
  seasons = response.seasons || [];
  const previous = seasonSelect.value;
  seasonSelect.replaceChildren(new Option("Seleccionar temporada", ""));
  seasons.forEach(season => seasonSelect.add(new Option(
    season.name + (season.is_current ? " · ACTUAL" : "") + " · " + season.phase,
    String(season.id)
  )));
  const keep = seasons.some(season => String(season.id) === previous);
  const preferred = seasons.find(season => season.is_current) || seasons[0];
  seasonSelect.value = keep ? previous : (preferred ? String(preferred.id) : "");
  await loadPlayoffs();
}
function renderSeries(series) {
  seriesBody.replaceChildren();
  if (!series.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.textContent = "Todavía no se han generado llaves para esta temporada.";
    row.append(cell);
    seriesBody.append(row);
    return;
  }
  series.forEach(item => {
    const row = document.createElement("tr");
    const values = [
      item.tier?.name || "Tier",
      roundLabel(item.round) + " " + item.series_number,
      teamLabel(item.home) + " vs " + teamLabel(item.away),
      "BO" + item.best_of,
      item.home_wins + " – " + item.away_wins,
      statusLabel(item.status)
    ];
    values.forEach(value => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    seriesBody.append(row);
  });
}
function renderGames(matches, series) {
  gamesBody.replaceChildren();
  const seriesById = new Map(series.map(item => [Number(item.id), item]));
  const pending = matches.filter(match => !relation(match.result));
  if (!pending.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.textContent = matches.length ? "No hay partidas pendientes de resultado." : "Las partidas aparecerán cuando se generen las llaves.";
    row.append(cell);
    gamesBody.append(row);
    return;
  }
  pending.forEach(match => {
    const seriesItem = seriesById.get(Number(match.playoff_series_id));
    const row = document.createElement("tr");
    const labelCell = document.createElement("td");
    labelCell.textContent = (seriesItem?.tier?.name || "Tier") + " · " + roundLabel(seriesItem?.round) + " " + (seriesItem?.series_number || "");
    const gameCell = document.createElement("td");
    gameCell.textContent = "Juego " + match.game_number + " · " + teamLabel(seriesItem?.home) + " vs " + teamLabel(seriesItem?.away);
    const scoreCell = document.createElement("td");
    const homeInput = document.createElement("input");
    homeInput.type = "number"; homeInput.min = "0"; homeInput.max = "99"; homeInput.step = "1";
    homeInput.placeholder = "Local"; homeInput.setAttribute("aria-label", "Goles del equipo local");
    const awayInput = document.createElement("input");
    awayInput.type = "number"; awayInput.min = "0"; awayInput.max = "99"; awayInput.step = "1";
    awayInput.placeholder = "Visitante"; awayInput.setAttribute("aria-label", "Goles del equipo visitante");
    scoreCell.append(homeInput, document.createTextNode(" – "), awayInput);
    const actionCell = document.createElement("td");
    const save = document.createElement("button");
    save.type = "button"; save.className = "button button-gold"; save.textContent = "Guardar resultado";
    save.addEventListener("click", async () => {
      const homeScore = Number(homeInput.value);
      const awayScore = Number(awayInput.value);
      if (homeInput.value === "" || awayInput.value === "" || !Number.isInteger(homeScore) || !Number.isInteger(awayScore) || homeScore < 0 || awayScore < 0 || homeScore === awayScore) {
        message("Ingresa dos marcadores válidos y sin empate.");
        return;
      }
      save.disabled = true; save.textContent = "Guardando…";
      try {
        await request("/api/admin/calendar?handler=playoffs", {
          method: "POST",
          body: JSON.stringify({ action: "record_game", seasonId: seasonSelect.value, matchId: match.id, homeScore, awayScore })
        });
        message("Resultado registrado. Se actualizó la serie y, si corresponde, avanzó el ganador.");
        await loadPlayoffs();
      } catch (error) {
        message(error.message);
        save.disabled = false; save.textContent = "Reintentar";
      }
    });
    actionCell.append(save);
    row.append(labelCell, gameCell, scoreCell, actionCell);
    gamesBody.append(row);
  });
}
async function loadPlayoffs() {
  if (!session?.access_token || !seasonSelect?.value) {
    generateButton.disabled = true;
    return;
  }
  generateButton.disabled = true;
  message("Consultando llaves y partidas de Playoffs…");
  try {
    const data = await request("/api/admin/calendar?handler=playoffs&seasonId=" + encodeURIComponent(seasonSelect.value));
    currentSeason = data.season;
    const series = data.series || [];
    const matches = data.matches || [];
    renderSeries(series);
    renderGames(matches, series);
    const canGenerate = currentSeason?.status === "active" && currentSeason?.phase === "playoffs" && series.length === 0;
    generateButton.disabled = !canGenerate;
    if (series.length) {
      message("Playoffs cargados: " + series.length + " series y " + matches.length + " partidas registradas. Las llaves ya no se pueden regenerar.");
    } else if (currentSeason?.phase !== "playoffs") {
      message("La temporada debe estar en fase Playoffs para generar las llaves. Fase actual: " + (currentSeason?.phase || "desconocida") + ".");
    } else {
      message("Listo para generar: se requieren 8 equipos por Tier y todos los resultados de temporada regular confirmados. Orden: porcentaje de victorias, diferencia de goles, goles a favor y enfrentamiento directo entre los empatados.");
    }
  } catch (error) {
    message(error.message);
    seriesBody.replaceChildren();
    gamesBody.replaceChildren();
  }
}
generateButton?.addEventListener("click", async () => {
  if (!seasonSelect?.value || generateButton.disabled) return;
  if (!window.confirm("Se crearán las llaves de todos los Tiers con los 8 mejores equipos. Cuartos y semifinales BO5; final BO7. Esta operación no se puede repetir. ¿Continuar?")) return;
  generateButton.disabled = true;
  message("Calculando clasificación y generando llaves…");
  try {
    const result = await request("/api/admin/calendar?handler=playoffs", {
      method: "POST",
      body: JSON.stringify({ action: "generate", seasonId: seasonSelect.value })
    });
    message("Llaves generadas: " + result.generated.series_created + " series en " + result.generated.tiers + " Tiers.");
    await loadPlayoffs();
  } catch (error) {
    message(error.message);
    generateButton.disabled = false;
  }
});
refreshButton?.addEventListener("click", async () => {
  try { await loadSeasons(); } catch (error) { message(error.message); }
});
seasonSelect?.addEventListener("change", loadPlayoffs);

supabase.auth.onAuthStateChange((_event, nextSession) => {
  session = nextSession;
  if (session) void loadSeasons().catch(error => message(error.message));
  else {
    seasonSelect?.replaceChildren(new Option("Inicia sesión como Super Admin", ""));
    generateButton.disabled = true;
    message("Inicia sesión como Super Admin para administrar Playoffs.");
  }
});
const initial = await supabase.auth.getSession();
session = initial.data?.session || null;
if (session) void loadSeasons().catch(error => message(error.message));
