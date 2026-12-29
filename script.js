const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');
const main = document.querySelector('main');
const panels = {
  inicio: ['.hero', '.ticker'], liga: ['#liga'], franquicias: ['#franquicias'],
  competicion: ['#competicion'], reglamentos: ['#reglamentos'], acceso: ['#acceso'], registro: ['#player-registration'], admin: ['#admin']
};
const aliases = { inicio:'inicio', liga:'liga', franquicias:'franquicias', competicion:'competicion', calendario:'competicion', partidos:'competicion', clasificacion:'competicion', posiciones:'competicion', playoffs:'competicion', reglamentos:'reglamentos', acceso:'acceso', 'player-registration':'registro', registro:'registro', admin:'admin', 'franchise-management':'admin' };

function renderFranchise(slug) {
  const section = document.querySelector('#franquicias');
  if (!section) return;
  const grid = section.querySelector('.franchise-grid');
  const profiles = section.querySelector('.franchise-profiles');
  const profileList = section.querySelectorAll('[data-profile]');
  const activeProfile = slug ? section.querySelector('[data-profile="' + slug + '"]') : null;
  if (grid) grid.hidden = Boolean(activeProfile);
  if (profiles) profiles.hidden = !activeProfile;
  profileList.forEach(profile => { const active = profile === activeProfile; profile.hidden = !active; profile.classList.toggle('is-active', active); });
}
function showPanel(key, updateHistory = true) {
  const franchiseSlug = key.startsWith('franquicia/') ? key.split('/')[1] : null;
  const selected = franchiseSlug ? 'franquicias' : (aliases[key] || 'inicio');
  main.querySelectorAll(':scope > section').forEach(section => { section.classList.remove('tab-panel-active'); section.setAttribute('aria-hidden','true'); });
  panels[selected].forEach(selector => { const section = main.querySelector(selector); if (section) { section.classList.add('tab-panel-active'); section.setAttribute('aria-hidden','false'); } });
  nav?.querySelectorAll('a[href^="#"]').forEach(link => { const linkKey = aliases[link.getAttribute('href').slice(1)]; if (linkKey === selected) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current'); });
  renderFranchise(franchiseSlug);
  if (updateHistory) history.replaceState(null,'',franchiseSlug ? '#franquicia/' + franchiseSlug : '#' + selected);
  window.scrollTo({top:0,behavior:'auto'});
  if (key === 'clasificacion' || key === 'posiciones') document.querySelector('#clasificacion')?.scrollIntoView({block:'start',behavior:'auto'});
  if (nav && toggle) { nav.classList.remove('open'); toggle.setAttribute('aria-expanded','false'); toggle.setAttribute('aria-label','Abrir menú'); }
}
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]'); if (!link) return;
  // Los accesos privados tienen su propio flujo de autenticación y permisos en auth.js.
  // No deben ser interceptados por el enrutador público, porque eso los manda al panel Admin.
  if (link.id === 'franchise-manager-link' ||
      link.id === 'player-registration-gm-link' ||
      link.id === 'admin-panel-link') return;
  const key = link.getAttribute('href').slice(1);
  if (aliases[key]) { event.preventDefault(); showPanel(key); }
});
if (toggle && nav) {
  toggle.addEventListener('click', () => { const isOpen = nav.classList.toggle('open'); toggle.setAttribute('aria-expanded',String(isOpen)); toggle.setAttribute('aria-label',isOpen ? 'Cerrar menú' : 'Abrir menú'); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { nav.classList.remove('open'); toggle.setAttribute('aria-expanded','false'); toggle.setAttribute('aria-label','Abrir menú'); } });
}
window.addEventListener('popstate', () => showPanel(location.hash.slice(1),false));
showPanel(location.hash.slice(1) || 'inicio',false);
/* Salary Cap público: presupuesto independiente por Tier y franquicia. */
(async function loadFranchiseSalaryCaps() {
  const root = document.querySelector("#franquicias");
  if (!root) return;
  const formatMmr = value => Number(value || 0).toLocaleString("es-MX");
  const normalize = value => String(value || "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").trim().toLocaleLowerCase("es");
  try {
    const response = await fetch("/api/franchises", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible consultar el Salary Cap.");
    (result.franchises || []).forEach(franchise => {
      const profile = [...root.querySelectorAll(".franchise-profile")].find(item =>
        normalize(item.querySelector(".profile-main h3")?.textContent) === normalize(franchise.name)
      );
      if (!profile) return;
      const management = profile.querySelectorAll("[data-management-role]");
      management.forEach(node => {
        const role = node.dataset.managementRole;
        const person = role === "GM" ? franchise.gm : franchise.agm;
        node.textContent = person?.gamertag || "Por anunciar";
      });
      (franchise.teams || []).forEach(team => {
        const tierLetter = String(team.tier || "").replace(/[^A-D]/g, "").slice(-1).toLowerCase();
        const card = profile.querySelector(".tier-team-card.tier-" + tierLetter);
        const heading = card?.querySelector("h5");
        if (heading && team.name) heading.textContent = team.name;
        const rosterGroups = card?.querySelectorAll(".roster-group");
        if (rosterGroups?.length && Array.isArray(team.roster) && team.roster.length) {
          const activeGroup = rosterGroups[0];
          const label = activeGroup.querySelector(".roster-label");
          if (label) label.textContent = "PLANTILLA ACTIVA";
          const list = activeGroup.querySelector(".roster-list");
          if (list) {
            list.replaceChildren();
            team.roster.forEach(player => {
              const item = document.createElement("li");
              item.textContent = player.gamertag + (player.player_code ? " · " + player.player_code : "");
              list.append(item);
            });
          }
          if (rosterGroups[1]) rosterGroups[1].hidden = true;
        }
      });
      (franchise.tier_budgets || []).forEach(budget => {
        const tierLetter = String(budget.tier || "").replace(/[^A-D]/g, "").slice(-1).toLowerCase();
        const card = profile.querySelector(".tier-team-card.tier-" + tierLetter);
        if (!card) return;
        let summary = card.querySelector(".tier-budget-summary");
        if (!summary) {
          summary = document.createElement("div");
          summary.className = "tier-budget-summary";
          const roster = card.querySelector(".roster-group");
          card.insertBefore(summary, roster || null);
        }
        const cap = Number(budget.salary_cap) || 0;
        const used = Number(budget.used_mmr) || 0;
        const available = Number(budget.available_mmr) || 0;
        const percent = Math.max(0, Math.min(100, Number(budget.utilization_percent) || 0));
        const balanceLabel = available >= 0
          ? formatMmr(available) + " MMR disponibles"
          : "Excedido por " + formatMmr(Math.abs(available)) + " MMR";
        summary.replaceChildren();
        const heading = document.createElement("div");
        heading.className = "tier-budget-heading";
        const label = document.createElement("span");
        label.textContent = "SALARY CAP";
        const amount = document.createElement("strong");
        amount.textContent = formatMmr(cap);
        heading.append(label, amount);
        const usedLine = document.createElement("div");
        usedLine.className = "tier-budget-used";
        usedLine.textContent = formatMmr(used) + " MMR utilizados";
        const track = document.createElement("div");
        track.className = "tier-budget-track";
        const fill = document.createElement("span");
        fill.style.width = percent + "%";
        track.append(fill);
        const availableLine = document.createElement("strong");
        availableLine.className = "tier-budget-available";
        availableLine.textContent = balanceLabel;
        summary.append(heading, usedLine, track, availableLine);
        if (budget.unpriced_players > 0) {
          const warning = document.createElement("small");
          warning.className = "tier-budget-warning";
          warning.textContent = budget.unpriced_players + " jugador(es) sin MMR verificado; saldo provisional.";
          summary.append(warning);
        }
      });
    });
  } catch (error) {
    console.error("FHR franchise salary cap display error:", error);
  }
})();
document.addEventListener('click', event => {
  const card = event.target.closest('.franchise-card[data-franchise]');
  if (card) { history.pushState(null,'','#franquicia/' + card.dataset.franchise); showPanel('franquicia/' + card.dataset.franchise,false); return; }
  if (event.target.closest('[data-franchise-back]')) { history.pushState(null,'','#franquicias'); showPanel('franquicias',false); }
});
document.addEventListener('click', event => {
  const tab = event.target.closest('[data-tier-tab]'); if (!tab) return;
  const section = tab.closest('.standings-section'); if (!section) return;
  const selectedTier = tab.dataset.tierTab;
  section.querySelectorAll('[data-tier-tab]').forEach(item => { const active = item === tab; item.classList.toggle('is-active',active); item.setAttribute('aria-selected',String(active)); });
  section.querySelectorAll('[data-tier-panel]').forEach(panel => { panel.hidden = panel.dataset.tierPanel !== selectedTier; });
});

async function loadFranchiseLeadership() {
  try {
    const response = await fetch("/api/franchises", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cargar la dirección.");
    const bySlug = new Map((result.franchises || []).map(franchise => [franchise.short_name, franchise]));

    document.querySelectorAll("[data-profile]").forEach(profile => {
      const franchise = bySlug.get(profile.dataset.profile);
      if (!franchise) return;
      const gm = profile.querySelector('[data-management-role="GM"]');
      const agm = profile.querySelector('[data-management-role="AGM"]');
      if (gm) gm.textContent = franchise.gm?.gamertag || "Por anunciar";
      if (agm) agm.textContent = franchise.agm?.gamertag || "Por anunciar";
    });
  } catch (_error) {
    // El directorio conserva los valores editoriales si el servicio no está disponible.
  }
}

loadFranchiseLeadership();
