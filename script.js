const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');
const main = document.querySelector('main');
const panels = {
  inicio: ['.hero', '.ticker'], liga: ['#liga'], franquicias: ['#franquicias'],
  competicion: ['#competicion'], reglamentos: ['#reglamentos'], acceso: ['#acceso'], registro: ['#player-registration'], admin: ['#admin']
};
const aliases = { inicio:'inicio', liga:'liga', franquicias:'franquicias', competicion:'competicion', calendario:'competicion', clasificacion:'competicion', reglamentos:'reglamentos', acceso:'acceso', 'player-registration':'registro', registro:'registro', admin:'admin', 'franchise-management':'admin' };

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
  if (key === 'clasificacion') document.querySelector('#clasificacion')?.scrollIntoView({block:'start',behavior:'auto'});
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

/* Calendario FHR: una sola vuelta, consulta por jornada o franquicia y fecha. */
(() => {
  const publication = '2PACX-1vTCt9oaPadh89hE0QSi8agWrL1BKlKd691I0sx1Xil24gvjkQYpVYUn6zMITG-3KoIa95Acoweh213N';
  const gids = {A:'346042742',B:'835223114',C:'1496993851',D:'271851885'};
  const root = document.querySelector('#calendario'); if (!root) return;
  const status = root.querySelector('#calendar-status');
  const roundSelect = root.querySelector('#calendar-round');
  const teamSelect = root.querySelector('#calendar-team');
  const viewSelect = root.querySelector('#calendar-view');
  const roundFilter = root.querySelector('#calendar-round-filter');
  const teamFilter = root.querySelector('#calendar-team-filter');
  const matchesBox = root.querySelector('#calendar-matches');
  const count = root.querySelector('#calendar-count');
  let activeTier = 'A'; let cache = {};
  const clean = value => String(value ?? '').replace(/^\uFEFF/,'').trim();
  const key = value => clean(value).toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  function parseCSV(text) {
    const rows=[]; let row=[]; let cell=''; let quoted=false;
    for(let i=0;i<text.length;i++){ const ch=text[i];
      if(ch==='"' && quoted && text[i+1]==='"'){cell+='"';i++;}
      else if(ch==='"') quoted=!quoted;
      else if(ch===',' && !quoted){row.push(cell);cell='';}
      else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(v=>clean(v)!==''))rows.push(row);row=[];cell='';}
      else cell+=ch;
    }
    if(cell.length||row.length){row.push(cell);if(row.some(v=>clean(v)!==''))rows.push(row);} return rows;
  }
  function normalizeRows(csv) {
    const rows=parseCSV(csv); if(rows.length<2)return [];
    // Busca una fila que realmente contenga los tres encabezados clave.
    // No basta con encontrar la palabra "jornada": aparece también en el título
    // descriptivo de la hoja, varias filas antes de la tabla.
    const headerAt=rows.findIndex(row=>{
      const cells=row.map(key);
      const hasRound=cells.some(v=>v==='jornada'||v==='round');
      const hasHome=cells.some(v=>['local','equipo local','home','home team','equipo 1','team 1','equipo a'].includes(v));
      const hasAway=cells.some(v=>['visitante','equipo visitante','away','away team','equipo 2','team 2','equipo b'].includes(v));
      return hasRound&&hasHome&&hasAway;
    });
    if(headerAt<0)return [];
    const headers=rows[headerAt].map(clean);
    const find=patterns=>headers.findIndex(h=>patterns.some(p=>p.test(key(h))));
    const roundCol=find([/^jornada$/,/^round$/]);
    const phaseCol=find([/^fase$/,/^ida vuelta$/,/^etapa$/,/^tipo$/]);
    const dateCol=find([/^fecha$/,/^date$/,/^fecha partido$/]);
    let homeCol=find([/^local$/,/^equipo local$/,/^home$/,/^home team$/,/^equipo 1$/,/^team 1$/,/^equipo a$/]);
    let awayCol=find([/^visitante$/,/^equipo visitante$/,/^away$/,/^away team$/,/^equipo 2$/,/^team 2$/,/^equipo b$/]);
    if(homeCol<0||awayCol<0){const teamCols=headers.map((h,i)=>({h:key(h),i})).filter(x=>/equipo|team|franquicia/.test(x.h));if(teamCols.length>=2){homeCol=teamCols[0].i;awayCol=teamCols[1].i;}}
    if(homeCol<0||awayCol<0)return [];
    return rows.slice(headerAt+1).map(row=>({
      jornada:clean(roundCol>=0?row[roundCol]:''),
      fase:clean(phaseCol>=0?row[phaseCol]:''),
      fecha:clean(dateCol>=0?row[dateCol]:''),
      local:clean(row[homeCol]), visitante:clean(row[awayCol])
    })).filter(m=>m.local&&m.visitante);
  }
  function filteredMatches() { return cache[activeTier] || []; }
  function setStatus(message,state){status.textContent=message;status.dataset.state=state||'';}
  function showMessage(message){matchesBox.replaceChildren();const p=document.createElement('p');p.className='calendar-loading';p.textContent=message;matchesBox.append(p);count.textContent='—';}
  function render() {
    const all=filteredMatches(); const mode=viewSelect.value;
    let visible=[];
    if(mode==='team'){
      const selected=teamSelect.value;
      visible=all.filter(m=>key(m.local)===key(selected)||key(m.visitante)===key(selected));
    } else {
      const selected=roundSelect.value;
      visible=all.filter((m,i)=>(m.jornada||'Jornada '+(i+1))===selected);
    }
    matchesBox.replaceChildren();
    if(!visible.length){showMessage('No hay enfrentamientos para esta selección. Revisa las fechas, jornada y fase publicadas.');return;}
    visible.forEach((match,index)=>{
      const card=document.createElement('article');card.className='calendar-match';
      const meta=document.createElement('span');meta.className='calendar-match-number';meta.textContent=String(index+1).padStart(2,'0');
      const home=document.createElement('strong');home.className='calendar-team';home.textContent=match.local;
      const vs=document.createElement('span');vs.className='calendar-vs';vs.textContent='VS';
      const away=document.createElement('strong');away.className='calendar-team calendar-away';away.textContent=match.visitante;
      const details=document.createElement('small');details.className='calendar-match-meta';
      details.textContent=[match.jornada,match.fecha].filter(Boolean).join(' · ');
      card.append(meta,home,vs,away,details);matchesBox.append(card);
    });
    count.textContent=visible.length+(visible.length===1?' ENFRENTAMIENTO':' ENFRENTAMIENTOS');
  }
  function populateFilters(matches){
    const rounds=[...new Set(matches.map(m=>m.jornada).filter(Boolean))];
    const teams=[...new Set(matches.flatMap(m=>[m.local,m.visitante]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
    roundSelect.replaceChildren();rounds.forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=v;roundSelect.append(o);});
    teamSelect.replaceChildren();teams.forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=v;teamSelect.append(o);});
    roundSelect.disabled=!rounds.length;teamSelect.disabled=!teams.length;
    if(!rounds.length&&!teams.length){showMessage('No se encontraron enfrentamientos. Comprueba los encabezados Jornada, Fecha, Local y Visitante.');return;}
    render();
  }
  async function loadTier(tier){
    activeTier=tier;root.querySelectorAll('[data-calendar-tier]').forEach(button=>{const active=button.dataset.calendarTier===tier;button.classList.toggle('is-active',active);button.setAttribute('aria-selected',String(active));});
    if(cache[tier]){setStatus('DATOS PUBLICADOS · TIER '+tier,'ok');populateFilters(cache[tier]);return;}
    setStatus('CARGANDO TIER '+tier,'loading');roundSelect.disabled=true;teamSelect.disabled=true;showMessage('Consultando enfrentamientos del Tier '+tier+'…');
    const url='https://docs.google.com/spreadsheets/d/e/'+publication+'/pub?gid='+gids[tier]+'&single=true&output=csv';
    try{const response=await fetch(url,{cache:'no-store'});if(!response.ok)throw new Error('HTTP '+response.status);const csv=await response.text();const matches=normalizeRows(csv);if(!matches.length)throw new Error('No se reconocieron las columnas de enfrentamientos');cache[tier]=matches;setStatus('DATOS PUBLICADOS · TIER '+tier,'ok');populateFilters(matches);}
    catch(error){setStatus('NO SE PUDO LEER TIER '+tier,'error');showMessage('No fue posible interpretar esta pestaña. Comprueba que esté publicada y tenga los encabezados Jornada, Fecha, Equipo_local y Equipo_visitante. ('+error.message+')');}
  }
  function updateView(){roundFilter.hidden=viewSelect.value!=='round';teamFilter.hidden=viewSelect.value!=='team';render();}
  root.addEventListener('click',event=>{const tab=event.target.closest('[data-calendar-tier]');if(tab)loadTier(tab.dataset.calendarTier);});
  roundSelect.addEventListener('change',render);teamSelect.addEventListener('change',render);viewSelect.addEventListener('change',updateView);
  loadTier('A');
})();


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
