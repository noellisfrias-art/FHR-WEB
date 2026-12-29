import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const supabase = createClient("https://ekkphmfdttgaxntomyex.supabase.co", "sb_publishable_OR1l7O-3sOVTAcz6AQ902A_MqSHvQ-d");
const $ = s => document.querySelector(s);
const status = $("#calendar-status"), list = $("#calendar-matches");
const tierTabsContainer = document.querySelector(".calendar-tier-tabs");
let tierTabs = [];
const view = $("#calendar-view"), roundSelect = $("#calendar-round"), teamSelect = $("#calendar-team");
let allMatches = [], activeTier = "", activeTierId = null;
const tierName = t => String(t?.name || "").replace(/^Tier\s*/i, "").toUpperCase();
function renderTierTabs(tiers) {
  if (!tierTabsContainer) return;
  const unique = (tiers || []).filter(tier => tier?.name && tier?.id != null).map(tier => ({
    id: Number(tier.id), name: tier.name, key: tierName(tier)
  })).filter((tier, index, list) => list.findIndex(item => item.id === tier.id) === index);
  tierTabsContainer.replaceChildren();
  if (!unique.length) {
    tierTabs = [];
    activeTier = "";
    activeTierId = null;
    return;
  }
  if (!unique.some(tier => tier.id === activeTierId)) {
    activeTier = unique[0].key;
    activeTierId = unique[0].id;
  }
  unique.forEach(tier => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "calendar-tier-tab" + (tier.key === activeTier ? " is-active" : "");
    button.dataset.calendarTier = tier.key;
    button.dataset.tierId = String(tier.id);
    button.setAttribute("aria-selected", String(tier.id === activeTierId));
    button.textContent = tier.name.toUpperCase();
    button.addEventListener("click", () => {
      activeTier = tier.key;
      activeTierId = tier.id;
      tierTabs.forEach(tab => {
        const active = Number(tab.dataset.tierId) === activeTierId;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
      });
      render();
    });
    tierTabsContainer.append(button);
  });
  tierTabs = [...tierTabsContainer.querySelectorAll("[data-calendar-tier]")];
}
function teamName(t) { return t?.franchise?.name || t?.name || "Equipo"; }

const matchIdentifiers = new Map();
function normalizeCodeSource(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
}
function buildTeamCodes(matches) {
  const franchises = new Map();
  (matches || []).forEach(match => {
    [match.home, match.away].forEach(team => {
      const name = team?.franchise?.name || team?.name || "EQUIPO";
      const key = name.toLocaleLowerCase("es");
      if (!franchises.has(key)) franchises.set(key, { key, name, source: team?.franchise?.short_name || name });
    });
  });
  const used = new Set();
  const codes = new Map();
  [...franchises.values()].sort((a,b) => a.name.localeCompare(b.name, "es")).forEach(franchise => {
    const words = String(franchise.source || franchise.name).split(/[-\s_]+/).map(normalizeCodeSource).filter(Boolean);
    const first = words[0] || "FHR";
    const second = words[1] || "";
    const compact = normalizeCodeSource(franchise.source || franchise.name) || "FHR";
    const candidates = [
      first.slice(0,3),
      (first.slice(0,2) + (second[0] || compact[2] || "X")).slice(0,3),
      (first[0] || "X") + second.slice(0,2),
      second.slice(0,3),
      compact.slice(0,3)
    ];
    for (let i=3;i<compact.length;i++) candidates.push(compact.slice(0,2) + compact[i]);
    let code = candidates.find(candidate => /^[A-Z]{3}$/.test(candidate) && !used.has(candidate));
    if (!code) {
      for (let a=0;a<compact.length && !code;a++) {
        for (let b=a+1;b<compact.length && !code;b++) {
          for (let d=b+1;d<compact.length;d++) {
            const candidate = compact[a] + compact[b] + compact[d];
            if (/^[A-Z]{3}$/.test(candidate) && !used.has(candidate)) { code=candidate; break; }
          }
        }
      }
    }
    if (!code) {
      for (let n=0;n<26;n++) {
        const candidate = (first.slice(0,2).padEnd(2,"X") + String.fromCharCode(65+n)).slice(0,3);
        if (!used.has(candidate)) { code=candidate; break; }
      }
    }
    if (!code) code = "F" + String(used.size % 100).padStart(2,"0");
    used.add(code);
    codes.set(franchise.key, code);
  });
  return codes;
}
function buildMatchIdentifiers(matches) {
  matchIdentifiers.clear();
  const teamCodes = buildTeamCodes(matches);
  const byTier = new Map();
  (matches || []).forEach(match => {
    const tierKey = String(match.tier_id ?? tierName(Array.isArray(match.tier) ? match.tier[0] : match.tier));
    if (!byTier.has(tierKey)) byTier.set(tierKey, []);
    byTier.get(tierKey).push(match);
  });
  byTier.forEach(tierMatches => {
    tierMatches.sort((a,b) => Number(a.matchday)-Number(b.matchday) || Number(a.id)-Number(b.id));
    tierMatches.forEach((match,index) => {
      const homeName = (match.home?.franchise?.name || match.home?.name || "EQUIPO").toLocaleLowerCase("es");
      const awayName = (match.away?.franchise?.name || match.away?.name || "EQUIPO").toLocaleLowerCase("es");
      const homeCode = teamCodes.get(homeName) || "LOC";
      const awayCode = teamCodes.get(awayName) || "VIS";
      const number = String(index+1).padStart(2,"0");
      const roomWords = ["OCTANE","FENNEC","MUSTY","FLIP","DOMINUS","CEILING","WAVEDASH","AERIAL","BOOST","PINCH","RESET","SUPersonic".toUpperCase(),"BACKBOARD","KICKOFF","TURBO","DRIBBLE","CHAMPION","ROCKET","NEOTOKYO","STARBASE"];
      const seed = String(match.id || (homeCode + awayCode)).split("").reduce((value, char) => ((value * 31) + char.charCodeAt(0)) >>> 0, 7);
      const tier = Array.isArray(match.tier) ? match.tier[0] : match.tier;
      const tierLetter = String(tier?.name || "").match(/(?:TIER\s*)?([A-Z])\b/i)?.[1]?.toUpperCase() || "";
      const awayTeamName = String(match.away?.name || match.away?.franchise?.name || "EQUIPO").trim();
      const awayFirstName = awayTeamName.split(/\s+/)[0].replace(/[^\p{L}\p{N}-]/gu, "");
      const password = match.room_password || match.password || (awayFirstName + tierLetter + String(match.matchday ?? ""));
      matchIdentifiers.set(String(match.id), {
        roomName: match.room_name || match.roomName || roomWords[seed % roomWords.length],
        password,
        ballchasingName: match.ballchasing_group_name || (homeCode + "-" + awayCode + "-" + number)
      });
    });
  });
}
function detailRow(label, value) {
  const row = document.createElement("div");
  row.className = "calendar-detail-row";
  const term = document.createElement("span");
  term.textContent = label;
  const data = document.createElement("strong");
  data.textContent = value || "Pendiente de asignar";
  row.append(term, data);
  return row;
}
function renderMatchDetail(match) {
  if (!list) return;
  const identifiers = matchIdentifiers.get(String(match.id)) || {};
  const detail = document.createElement("article");
  detail.className = "calendar-match-detail";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "calendar-detail-back";
  back.textContent = "← VOLVER A PARTIDOS";
  back.addEventListener("click", render);
  const heading = document.createElement("div");
  heading.className = "calendar-detail-heading";
  const eyebrow = document.createElement("span");
  eyebrow.textContent = "FHR · FICHA DEL ENCUENTRO";
  const title = document.createElement("h4");
  title.textContent = teamName(match.home) + "  vs  " + teamName(match.away);
  const statusText = document.createElement("p");
  statusText.className = "calendar-detail-status";
  statusText.textContent = match.result ? "RESULTADO REGISTRADO" : "PARTIDO PROGRAMADO";
  const room = document.createElement("div");
  room.className = "calendar-room-banner";
  const roomLabel = document.createElement("span");
  roomLabel.textContent = "NOMBRE DE SALA";
  const roomName = document.createElement("strong");
  roomName.textContent = identifiers.roomName || "Pendiente";
  room.append(roomLabel, roomName);
  heading.append(eyebrow, title, statusText, room);
  const grid = document.createElement("div");
  grid.className = "calendar-detail-grid";
  const tier = Array.isArray(match.tier) ? match.tier[0] : match.tier;
  const scheduled = match.scheduled_at ? new Date(match.scheduled_at).toLocaleString("es-MX", { dateStyle: "full", timeStyle: "short" }) : "Por definir";
  grid.append(
    detailRow("TIER", tier?.name || activeTier || "Por definir"),
    detailRow("JORNADA", match.matchday == null ? "Por definir" : String(match.matchday)),
    detailRow("FECHA Y HORA", scheduled),
    detailRow("ESTADO", match.result ? "Resultado registrado" : "Programado"),
    detailRow("MARCADOR", match.result ? match.result.home_score + " – " + match.result.away_score : "Pendiente"),
    detailRow("CONTRASEÑA", identifiers.password || "Pendiente de asignar"),
    detailRow("GRUPO BALLCHASING", match.ballchasing_group_name || identifiers.ballchasingName || "Pendiente de crear")
  );
  const replayUrl = match.ballchasing_url || match.ballchasing_group_url || match.replay_url || "";
  const footer = document.createElement("div");
  footer.className = "calendar-detail-replays";
  const label = document.createElement("strong");
  label.textContent = "REPETICIONES Y ESTADÍSTICAS";
  const note = document.createElement("p");
  note.textContent = replayUrl ? "El grupo de Ballchasing está disponible." : "El enlace de Ballchasing y las estadísticas aparecerán cuando se vincule el grupo del partido.";
  footer.append(label, note);
  if (replayUrl) {
    try {
      const url = new URL(replayUrl);
      if (url.protocol === "https:") {
        const link = document.createElement("a");
        link.href = url.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "ABRIR GRUPO BALLCHASING ↗";
        footer.append(link);
      }
    } catch (_) {}
  }
  detail.append(back, heading, grid, footer);
  list.replaceChildren(detail);
}
function render() {
  if (!list || !roundSelect || !teamSelect || !view) return;

  const matches = allMatches.filter(m =>
    m.tier_id != null
      ? Number(m.tier_id) === activeTierId
      : tierName(Array.isArray(m.tier) ? m.tier[0] : m.tier) === activeTier
  );
  const previousRound = roundSelect.value;
  const previousTeam = teamSelect.value;
  const rounds = [...new Set(matches.map(m => Number(m.matchday)).filter(Number.isFinite))].sort((a,b)=>a-b);
  const franchises = [...new Set(matches.flatMap(m => [teamName(m.home), teamName(m.away)]))].sort();

  roundSelect.replaceChildren(new Option("Todas las jornadas", ""));
  rounds.forEach(n => roundSelect.add(new Option("Jornada " + n, String(n))));
  roundSelect.disabled = rounds.length === 0;
  roundSelect.value = rounds.some(n => String(n) === previousRound) ? previousRound : "";

  teamSelect.replaceChildren(new Option("Todas las franquicias", ""));
  franchises.forEach(name => teamSelect.add(new Option(name, name)));
  teamSelect.disabled = franchises.length === 0;
  teamSelect.value = franchises.includes(previousTeam) ? previousTeam : "";

  const selectedRound = roundSelect.value;
  const selectedTeam = teamSelect.value;
  const filtered = matches.filter(m => view.value === "team"
    ? (!selectedTeam || teamName(m.home) === selectedTeam || teamName(m.away) === selectedTeam)
    : (!selectedRound || String(m.matchday) === selectedRound));

  $("#calendar-count").textContent = filtered.length + " PARTIDOS";
  list.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "calendar-loading";
    empty.textContent = matches.length
      ? "No hay partidos para los filtros seleccionados."
      : "Todavía no hay partidos publicados para este Tier.";
    list.append(empty);
    return;
  }

  const groupedRounds = new Map();
  filtered.slice().sort((a,b) => Number(a.matchday) - Number(b.matchday)).forEach(match => {
    const key = Number(match.matchday);
    if (!groupedRounds.has(key)) groupedRounds.set(key, []);
    groupedRounds.get(key).push(match);
  });

  groupedRounds.forEach((roundMatches, roundNumber) => {
    const section = document.createElement("section");
    section.className = "calendar-round-section";
    const heading = document.createElement("h4");
    heading.className = "calendar-round-heading";
    heading.textContent = "JORNADA " + roundNumber;
    const cards = document.createElement("div");
    cards.className = "calendar-round-matches";

    roundMatches.forEach(m => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "calendar-match-card";
      card.setAttribute("aria-label", "Ver detalles de " + teamName(m.home) + " contra " + teamName(m.away));
      const identifiers = matchIdentifiers.get(String(m.id)) || {};
      const meta = document.createElement("span");
      meta.className = "calendar-match-date";
      meta.textContent = m.scheduled_at
        ? new Date(m.scheduled_at).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })
        : "HORARIO POR DEFINIR";
      const matchup = document.createElement("strong");
      matchup.className = "calendar-match-title";
      matchup.textContent = teamName(m.home) + "  vs  " + teamName(m.away);
      const footer = document.createElement("div");
      footer.className = "calendar-match-card-footer";
      const result = document.createElement("small");
      result.textContent = m.result ? (m.result.home_score + " – " + m.result.away_score) : "POR JUGAR";
      const room = document.createElement("span");
      room.className = "calendar-match-room";
      room.textContent = identifiers.roomName || "SALA POR ASIGNAR";
      const action = document.createElement("span");
      action.className = "calendar-match-open";
      action.textContent = "VER FICHA  →";
      footer.append(result, room, action);
      card.append(meta, matchup, footer);
      card.addEventListener("click", () => renderMatchDetail(m));
      cards.append(card);
    });
    section.append(heading, cards);
    list.append(section);
  });
}
async function loadCalendar() {
  try {
    status.textContent = "CONSULTANDO SUPABASE";
    const response = await fetch("/api/calendar",{cache:"no-store"}), result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cargar el calendario.");
    allMatches = result.matches || [];
    buildMatchIdentifiers(allMatches);
    renderTierTabs(result.tiers || []);
    status.textContent = allMatches.length ? "TEMPORADA ACTUAL · SUPABASE" : "CALENDARIO PENDIENTE";
    render();
  } catch (e) { status.textContent = "ERROR DE CALENDARIO"; list.textContent = e.message; }
}
view?.addEventListener("change", () => {
  $("#calendar-round-filter").hidden = view.value !== "round";
  $("#calendar-team-filter").hidden = view.value !== "team";
  render();
});
roundSelect?.addEventListener("change",render); teamSelect?.addEventListener("change",render);
loadCalendar();

const seasonSelect = $("#admin-calendar-season"), startDate = $("#admin-calendar-start"), generate = $("#admin-calendar-generate");
const feedback = $("#admin-calendar-feedback");
let adminCalendarSession = null;

async function loadAdminCalendarStatus(session = adminCalendarSession) {
  if (!seasonSelect || !generate || !feedback) return;
  const seasonId = seasonSelect.value;
  if (!session?.access_token || !seasonId) {
    generate.disabled = true;
    feedback.textContent = session?.access_token ? "Selecciona una temporada." : "Inicia sesión como Super Admin para administrar el calendario.";
    return;
  }
  generate.disabled = true;
  feedback.textContent = "Consultando partidos guardados en Supabase…";
  try {
    const response = await fetch("/api/admin/calendar?seasonId=" + encodeURIComponent(seasonId), {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible consultar el calendario.");
    const matches = result.matches || [];
    if (matches.length) {
      const counts = new Map();
      matches.forEach(match => {
        const name = match.tier?.name || "Tier";
        counts.set(name, (counts.get(name) || 0) + 1);
      });
      const summary = [...counts.entries()].map(([name, count]) => name + ": " + count).join(" · ");
      feedback.textContent = "Calendario existente: " + matches.length + " partidos. " + summary + ". No se duplicará.";
      generate.disabled = true;
    } else {
      feedback.textContent = "Temporada sin partidos. Puedes generar una vuelta aleatoria para cada Tier con al menos dos franquicias inscritas.";
      generate.disabled = false;
    }
  } catch (error) {
    feedback.textContent = error.message || "No fue posible consultar el calendario.";
    generate.disabled = true;
  }
}

async function loadAdminCalendarSeasons(sessionOverride = null) {
  if (!seasonSelect) return;
  const activeSession = sessionOverride || (await supabase.auth.getSession()).data.session;
  adminCalendarSession = activeSession;
  if (!activeSession?.access_token) {
    seasonSelect.replaceChildren(new Option("Inicia sesión para consultar temporadas", ""));
    generate.disabled = true;
    feedback.textContent = "Inicia sesión con Discord como Super Admin para generar el calendario.";
    return;
  }
  try {
    const response = await fetch("/api/admin/seasons", {
      headers: { Authorization: "Bearer " + activeSession.access_token },
      cache: "no-store"
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || "No se pudieron consultar temporadas.");
    const seasons = data.seasons || [];
    const previous = seasonSelect.value;
    seasonSelect.replaceChildren(new Option("Seleccionar temporada", ""));
    seasons.forEach(season => {
      seasonSelect.add(new Option(season.name + (season.is_current ? " · ACTUAL" : ""), String(season.id)));
    });
    const keepPrevious = seasons.some(season => String(season.id) === previous);
    const preferred = seasons.find(season => season.is_current) || seasons[0];
    seasonSelect.value = keepPrevious ? previous : (preferred ? String(preferred.id) : "");
    if (!seasons.length) feedback.textContent = "No hay temporadas registradas para generar un calendario.";
    else await loadAdminCalendarStatus(activeSession);
  } catch (error) {
    generate.disabled = true;
    feedback.textContent = error.message || "No se pudieron consultar temporadas.";
  }
}

seasonSelect?.addEventListener("change", () => loadAdminCalendarStatus());

generate?.addEventListener("click", async (event) => {
  event.preventDefault();
  if (generate.disabled) {
    feedback.textContent = feedback.textContent || "El generador todavía no está disponible. Revisa la temporada y los permisos.";
    return;
  }

  // Mostrar respuesta inmediata: así el usuario sabe que el clic sí fue recibido.
  generate.disabled = true;
  feedback.textContent = "Preparando la generación del calendario…";

  try {
    let activeSession = adminCalendarSession;
    if (!activeSession?.access_token) {
      const current = await supabase.auth.getSession();
      activeSession = current.data?.session || null;
    }
    if (!activeSession?.access_token) {
      throw new Error("No se encontró una sesión activa. Cierra sesión y vuelve a entrar con Discord.");
    }
    if (!seasonSelect?.value) {
      throw new Error("Selecciona una temporada antes de generar el calendario.");
    }

    const confirmed = window.confirm("Se generará una vuelta aleatoria para cada Tier con al menos dos franquicias inscritas. El número de jornadas y partidos se adaptará a los participantes. ¿Continuar?");
    if (!confirmed) {
      feedback.textContent = "Generación cancelada. No se realizaron cambios.";
      generate.disabled = false;
      return;
    }

    feedback.textContent = "Sorteando los enfrentamientos y guardando el calendario en Supabase…";
    const response = await fetch("/api/admin/calendar", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + activeSession.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        seasonId: seasonSelect.value,
        startDate: startDate?.value || null
      }),
      cache: "no-store"
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) {
      throw new Error(result.error || ("No fue posible generar el calendario (HTTP " + response.status + ")."));
    }
    feedback.textContent = "Calendario creado: " + result.totalMatches + " partidos · " +
      result.matchdays + " jornadas como máximo. Ya está guardado en Supabase.";
    await loadCalendar();
    await loadAdminCalendarStatus(activeSession);
  } catch (error) {
    feedback.textContent = error.message || "No fue posible generar el calendario.";
    generate.disabled = false;
  }
});

supabase.auth.onAuthStateChange((_event, session) => {
  if (session) {
    void loadAdminCalendarSeasons(session);
  } else {
    adminCalendarSession = null;
    if (seasonSelect) seasonSelect.replaceChildren(new Option("Inicia sesión para consultar temporadas", ""));
    if (generate) generate.disabled = true;
    if (feedback) feedback.textContent = "Inicia sesión con Discord como Super Admin para generar el calendario.";
  }
});
loadAdminCalendarSeasons();
