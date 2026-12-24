import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const supabase = createClient("https://ekkphmfdttgaxntomyex.supabase.co", "sb_publishable_OR1l7O-3sOVTAcz6AQ902A_MqSHvQ-d");
const $ = s => document.querySelector(s);
const status = $("#calendar-status"), list = $("#calendar-matches");
const tierTabs = [...document.querySelectorAll("[data-calendar-tier]")];
const view = $("#calendar-view"), roundSelect = $("#calendar-round"), teamSelect = $("#calendar-team");
let allMatches = [], activeTier = "A";
const tierName = t => String(t?.name || "").replace(/^Tier\s*/i, "").toUpperCase();
function teamName(t) { return t?.franchise?.name || t?.name || "Equipo"; }
function render() {
  if (!list) return;
  const matches = allMatches.filter(m => tierName(m.tier) === activeTier);
  const rounds = [...new Set(matches.map(m => m.matchday))].sort((a,b)=>a-b);
  roundSelect.replaceChildren(...rounds.map(n => new Option("Jornada " + n, n)));
  teamSelect.replaceChildren(new Option("Todas las franquicias", ""));
  [...new Set(matches.flatMap(m => [teamName(m.home), teamName(m.away)]))].sort().forEach(n => teamSelect.add(new Option(n,n)));
  const filtered = matches.filter(m => view.value === "team" ? (!teamSelect.value || teamName(m.home) === teamSelect.value || teamName(m.away) === teamSelect.value) : (!roundSelect.value || String(m.matchday) === roundSelect.value));
  $("#calendar-count").textContent = filtered.length + " PARTIDOS";
  list.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement("div"); empty.className = "calendar-loading";
    empty.textContent = "Todavía no hay partidos publicados para este filtro."; list.append(empty); return;
  }
  filtered.forEach(m => {
    const card = document.createElement("article"); card.className = "calendar-match-card";
    const meta = document.createElement("span"); meta.textContent = "JORNADA " + m.matchday + " · " + (m.scheduled_at ? new Date(m.scheduled_at).toLocaleString("es-MX",{dateStyle:"medium",timeStyle:"short"}) : "HORARIO POR DEFINIR");
    const matchup = document.createElement("strong"); matchup.textContent = teamName(m.home) + "  vs  " + teamName(m.away);
    const result = document.createElement("small");
    result.textContent = m.result ? (m.result.home_score + " – " + m.result.away_score) : "PARTIDO PROGRAMADO";
    card.append(meta, matchup, result); list.append(card);
  });
}
async function loadCalendar() {
  try {
    status.textContent = "CONSULTANDO SUPABASE";
    const {data: seasonData} = await supabase.from("seasons").select("id,name").eq("is_current",true).maybeSingle();
    const url = seasonData ? "/api/calendar?seasonId=" + seasonData.id : "/api/calendar";
    const response = await fetch(url,{cache:"no-store"}), result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cargar el calendario.");
    allMatches = result.matches || [];
    status.textContent = allMatches.length ? (seasonData?.name || "TEMPORADA ACTUAL").toUpperCase() : "CALENDARIO PENDIENTE";
    render();
  } catch (e) { status.textContent = "ERROR DE CALENDARIO"; list.textContent = e.message; }
}
tierTabs.forEach(tab => tab.addEventListener("click", () => {
  activeTier = tab.dataset.calendarTier;
  tierTabs.forEach(x => { const active = x === tab; x.classList.toggle("is-active",active); x.setAttribute("aria-selected",String(active)); });
  render();
}));
view?.addEventListener("change", () => {
  $("#calendar-round-filter").hidden = view.value !== "round";
  $("#calendar-team-filter").hidden = view.value !== "team";
  render();
});
roundSelect?.addEventListener("change",render); teamSelect?.addEventListener("change",render);
loadCalendar();

const seasonSelect = $("#admin-calendar-season"), startDate = $("#admin-calendar-start"), generate = $("#admin-calendar-generate");
const feedback = $("#admin-calendar-feedback");
async function loadAdminCalendarSeasons() {
  if (!seasonSelect) return;
  const {data:{session}} = await supabase.auth.getSession();
  if (!session) return;
  try {
    const r = await fetch("/api/admin/seasons",{headers:{Authorization:"Bearer "+session.access_token},cache:"no-store"});
    const data = await r.json(); if (!r.ok || !data.ok) throw new Error(data.error || "No se pudieron consultar temporadas.");
    seasonSelect.replaceChildren(new Option("Seleccionar temporada",""));
    (data.seasons || []).forEach(s => seasonSelect.add(new Option(s.name + (s.is_current ? " · ACTUAL" : ""),s.id)));
    if (data.seasons?.length) seasonSelect.value = String(data.seasons.find(s=>s.is_current)?.id || data.seasons[0].id);
  } catch(e) { feedback.textContent = e.message; }
}
generate?.addEventListener("click", async () => {
  if (!seasonSelect.value) { feedback.textContent = "Selecciona una temporada."; return; }
  if (!confirm("Se generará un calendario aleatorio de una vuelta para cada Tier. Cada franquicia enfrentará una vez a las otras 11 de su división. ¿Continuar?")) return;
  generate.disabled = true; feedback.textContent = "Generando enfrentamientos y guardando en Supabase…";
  try {
    const {data:{session}} = await supabase.auth.getSession();
    if (!session) throw new Error("Inicia sesión como Super Admin.");
    const response = await fetch("/api/admin/calendar",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({seasonId:seasonSelect.value,startDate:startDate.value || null}),cache:"no-store"});
    const result = await response.json(); if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible generar el calendario.");
    feedback.textContent = "Calendario creado: " + result.totalMatches + " partidos · " + result.matchdays + " jornadas por Tier. Ya está guardado en Supabase.";
    await loadCalendar();
  } catch(e) { feedback.textContent = e.message; }
  finally { generate.disabled = false; }
});
loadAdminCalendarSeasons();
