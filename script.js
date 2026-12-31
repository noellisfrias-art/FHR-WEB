const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');
const main = document.querySelector('main');
const panels = {
  inicio: ['.hero', '.ticker'], liga: ['#liga'], franquicias: ['#franquicias'],
  competicion: ['#competicion'], draft: ['#draft'], reglamentos: ['#reglamentos'], acceso: ['#acceso'], registro: ['#player-registration'], admin: ['#admin']
};
const aliases = { inicio:'inicio', liga:'liga', franquicias:'franquicias', competicion:'competicion', calendario:'competicion', partidos:'competicion', clasificacion:'competicion', posiciones:'competicion', playoffs:'competicion', draft:'draft', reglamentos:'reglamentos', acceso:'acceso', 'player-registration':'registro', registro:'registro', admin:'admin', 'franchise-management':'admin' };

let publicDraftBoardRequest = 0;
async function loadPublicDraftBoard() {
  const board=document.querySelector("#public-draft-rounds"), tierSelect=document.querySelector("#public-draft-tier");
  const status=document.querySelector("#public-draft-status"), seasonLabel=document.querySelector("#public-draft-season");
  const refresh=document.querySelector("#public-draft-refresh");
  if(!board||!tierSelect||!status)return;
  const requestId=++publicDraftBoardRequest;
  if(refresh)refresh.disabled=true;
  status.textContent="Consultando el orden oficial de selección…";
  try{
    const query=tierSelect.value?"?tier_id="+encodeURIComponent(tierSelect.value):"";
    const response=await fetch("/api/admin/draft-order"+query,{cache:"no-store"});
    const result=await response.json();
    if(!response.ok||!result.ok)throw new Error(result.error||"No fue posible cargar el tablero.");
    if(requestId!==publicDraftBoardRequest)return;
    if(seasonLabel)seasonLabel.textContent=result.season?.name||"Sin temporada activa";
    const selectedTier=String(result.selectedTierId||"");
    if(Array.isArray(result.tiers)&&result.tiers.length){
      const current=tierSelect.value;
      tierSelect.replaceChildren(...result.tiers.map(tier=>new Option(tier.name,String(tier.id))));
      tierSelect.value=result.tiers.some(tier=>String(tier.id)===selectedTier)?selectedTier:current;
    }else tierSelect.replaceChildren(new Option("Sin Tiers activos",""));
    const franchises=new Map((result.franchises||[]).map(franchise=>[Number(franchise.id),franchise]));
    const picks=new Map((result.picks||[]).map(pick=>[Number(pick.pick_number),Number(pick.franchise_id)]));
    const selectedPicks=new Map((result.draftPicks||[]).map(pick=>[Number(pick.pick_number),pick]));
    const configured=result.picks?.length||0;
    const completed=selectedPicks.size;
    const tierName=(result.tiers||[]).find(tier=>String(tier.id)===String(tierSelect.value))?.name||"Tier sin seleccionar";
    const activeTierLabel=document.querySelector("#public-draft-active-tier");
    if(activeTierLabel)activeTierLabel.textContent=tierName;
    const progress=document.querySelector("#public-draft-progress");
    const remaining=document.querySelector("#public-draft-remaining");
    const state=document.querySelector("#public-draft-state");
    const last=document.querySelector("#public-draft-last");
    const lastNote=document.querySelector("#public-draft-last-note");
    const fill=document.querySelector("#public-draft-progress-fill");
    const progressLabel=document.querySelector("#public-draft-progress-label");
    if(progress)progress.textContent=completed+" de 84 jugadores seleccionados · "+configured+" turnos configurados";
    if(remaining)remaining.textContent=String(84-completed);
    if(state)state.textContent=result.season?.draft_status==="completed"?"Finalizado":result.draftReady?"En curso":"Pendiente de iniciar";
    if(last){const latest=[...(result.draftPicks||[])].sort((a,b)=>b.pick_number-a.pick_number)[0];last.textContent=latest?"#"+latest.pick_number+" · "+latest.gamertag:"Todavía no hay selecciones";}
    if(lastNote)lastNote.textContent=completed+" de 84 selecciones realizadas";
    if(fill)fill.style.width=(completed/84*100)+"%";
    if(progressLabel)progressLabel.textContent=completed+" de 84 selecciones realizadas";
    const fragment=document.createDocumentFragment();
    const priorSignings=result.preDraftSignings||[];
    const priorSection=document.createElement("section");priorSection.className="draft-round draft-prior-signings";
    const priorHeading=document.createElement("div");priorHeading.className="draft-round-heading";
    const priorTitle=document.createElement("h3");priorTitle.textContent="FICHAJES PREVIOS";
    const priorCount=document.createElement("span");priorCount.textContent=priorSignings.length+" jugadores incorporados";
    priorHeading.append(priorTitle,priorCount);priorSection.append(priorHeading);
    if(priorSignings.length){
      const priorGrid=document.createElement("div");priorGrid.className="draft-round-grid";
      priorSignings.forEach(signing=>{
        const franchise=franchises.get(Number(signing.franchise_id));
        const card=document.createElement("article");card.className="draft-pick-card is-picked";
        const top=document.createElement("div");top.className="draft-pick-top";
        const label=document.createElement("strong");label.textContent="FICHAJE PREVIO";
        const badge=document.createElement("span");badge.className="draft-pick-status";badge.textContent=signing.player_status==="DE"?"DE · GM/AGM":"FA";
        top.append(label,badge);
        const org=document.createElement("div");org.className="draft-pick-franchise";
        if(franchise?.logo_url){const logo=document.createElement("img");logo.src=franchise.logo_url;logo.alt="";logo.loading="lazy";org.append(logo);}
        const orgName=document.createElement("strong");orgName.textContent=signing.franchise_name||franchise?.name||"Franquicia";org.append(orgName);
        const divider=document.createElement("div");divider.className="draft-pick-divider";
        const player=document.createElement("div");player.className="draft-pick-player";
        const playerName=document.createElement("strong");playerName.textContent=signing.gamertag+(signing.player_code?" · "+signing.player_code:"");
        const playerNote=document.createElement("small");playerNote.textContent=(signing.team_name||"Equipo")+" · "+(signing.player_status==="DE"?"Desarrollo · GM/AGM de esta franquicia":"Agente libre");
        player.append(playerName,playerNote);card.append(top,org,divider,player);priorGrid.append(card);
      });
      priorSection.append(priorGrid);
    }else{
      const empty=document.createElement("p");empty.className="draft-round-empty";empty.textContent="No hay fichajes previos registrados en este Tier.";priorSection.append(empty);
    }
    fragment.append(priorSection);
    for(let round=1;round<=7;round++){
      const section=document.createElement("section");section.className="draft-round";
      const heading=document.createElement("div");heading.className="draft-round-heading";
      const title=document.createElement("h3");title.textContent="RONDA "+round+" · "+tierName.toLocaleUpperCase("es-MX");
      const count=document.createElement("span");count.textContent="12 selecciones";
      heading.append(title,count);
      const grid=document.createElement("div");grid.className="draft-round-grid";
      for(let slot=1;slot<=12;slot++){
        const pickNumber=(round-1)*12+slot, franchise=franchises.get(picks.get(pickNumber));
        const card=document.createElement("article");card.className="draft-pick-card"+(franchise?" is-configured":" is-unassigned");
        const top=document.createElement("div");top.className="draft-pick-top";
        const number=document.createElement("strong");number.textContent="R"+round+" · #"+pickNumber;
        const badge=document.createElement("span");badge.className="draft-pick-status";badge.textContent=franchise?"PENDIENTE":"SIN ASIGNAR";
        top.append(number,badge);
        const org=document.createElement("div");org.className="draft-pick-franchise";
        if(franchise){
          if(franchise.logo_url){const logo=document.createElement("img");logo.src=franchise.logo_url;logo.alt="";logo.loading="lazy";org.append(logo);}
          const name=document.createElement("strong");name.textContent=franchise.name;org.append(name);
        }else{
          const unknown=document.createElement("strong");unknown.textContent="Franquicia por asignar";org.append(unknown);
        }
        const divider=document.createElement("div");divider.className="draft-pick-divider";
        const player=document.createElement("div");player.className="draft-pick-player";
        const selected=selectedPicks.get(pickNumber);
        const playerName=document.createElement("strong");playerName.textContent=selected?.gamertag||"Por seleccionar";
        const playerState=document.createElement("small");playerState.textContent=selected?"Selección realizada":"Esperando elección";
        player.append(playerName,playerState);
        if(selected)badge.textContent="SELECCIONADO";
        card.append(top,org,divider,player);grid.append(card);
      }
      section.append(heading,grid);fragment.append(section);
    }
    board.replaceChildren(fragment);
    status.textContent=completed+" de 84 jugadores seleccionados en "+tierName+". "+(configured===84?"Orden de selección completo.":"Administración ha configurado "+configured+" de 84 turnos.") ;
  }catch(error){
    if(requestId!==publicDraftBoardRequest)return;
    board.replaceChildren();const message=document.createElement("p");message.className="draft-round-empty";message.textContent="No se pudo cargar el Draft. Intenta actualizar el tablero.";board.append(message);
    status.textContent=error.message||"No fue posible consultar el Draft.";
  }finally{if(requestId===publicDraftBoardRequest&&refresh)refresh.disabled=false;}
}
document.querySelector("#public-draft-tier")?.addEventListener("change",()=>loadPublicDraftBoard());
document.querySelector("#public-draft-refresh")?.addEventListener("click",()=>loadPublicDraftBoard());

function renderFranchise(slug) {
  const section = document.querySelector('#franquicias');
  if (!section) return;
  const grid = section.querySelector('.franchise-grid');
  const profiles = section.querySelector('.franchise-profiles');
  const profileList = section.querySelectorAll('[data-profile]');
  const activeProfile = slug ? section.querySelector('[data-profile="' + slug + '"]') : null;
  section.classList.toggle('is-franchise-profile-open', Boolean(activeProfile));
  if (grid) grid.hidden = Boolean(activeProfile);
  if (profiles) profiles.hidden = !activeProfile;
  profileList.forEach(profile => { const active = profile === activeProfile; profile.hidden = !active; profile.classList.toggle('is-active', active); });
}
function showPanel(key, updateHistory = true) {
  const franchiseSlug = key.startsWith('franquicia/') ? key.split('/')[1] : null;
  const selected = franchiseSlug ? 'franquicias' : (aliases[key] || 'inicio');
  main.querySelectorAll(':scope > section').forEach(section => { section.classList.remove('tab-panel-active'); section.setAttribute('aria-hidden','true'); });
  panels[selected].forEach(selector => { const section = main.querySelector(selector); if (section) { section.classList.add('tab-panel-active'); section.setAttribute('aria-hidden','false'); } });
  const competitionView = key === 'posiciones' || key === 'clasificacion' ? 'positions' : (key === 'partidos' || key === 'calendario' ? 'matches' : (key === 'playoffs' ? 'playoffs' : 'overview'));
  main.dataset.competitionView = competitionView;
  nav?.querySelectorAll('a[href^="#"]').forEach(link => { const linkKey = link.getAttribute('href').slice(1); if (linkKey === key || (franchiseSlug && linkKey === 'franquicias')) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current'); });
  renderFranchise(franchiseSlug);
  if (updateHistory) history.replaceState(null,'',franchiseSlug ? '#franquicia/' + franchiseSlug : '#' + selected);
  window.scrollTo({top:0,behavior:'auto'});
  if (key === 'clasificacion' || key === 'posiciones') document.querySelector('#clasificacion')?.scrollIntoView({block:'start',behavior:'auto'});
  if (key === 'partidos' || key === 'calendario') document.querySelector('#calendario')?.scrollIntoView({block:'start',behavior:'auto'});
  if (key === 'draft') void loadPublicDraftBoard();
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


/* Dashboard: consume exclusivamente datos públicos existentes. */
(async function loadLeagueDashboard() {
  const root = document.querySelector("#inicio.fhr-dashboard");
  if (!root) return;
  const setText = (id, value) => { const node = document.getElementById(id); if (node) node.textContent = value; };
  const format = value => Number(value || 0).toLocaleString("es-MX");
  const status = document.getElementById("dashboard-data-status");
  try {
    const [franchiseResponse, calendarResponse] = await Promise.all([
      fetch("/api/franchises", { cache: "no-store" }),
      fetch("/api/admin/calendar?public=1", { cache: "no-store" })
    ]);
    const [franchiseData, calendarData] = await Promise.all([franchiseResponse.json(), calendarResponse.json()]);
    if (!franchiseResponse.ok || !franchiseData.ok) throw new Error(franchiseData.error || "No fue posible cargar las franquicias.");
    if (!calendarResponse.ok || !calendarData.ok) throw new Error(calendarData.error || "No fue posible cargar la temporada.");
    const franchises = Array.isArray(franchiseData.franchises) ? franchiseData.franchises : [];
    const teams = franchises.flatMap(franchise => Array.isArray(franchise.teams) ? franchise.teams : []);
    const players = teams.reduce((sum, team) => sum + (Array.isArray(team.roster) ? team.roster.length : 0), 0);
    const tiers = Array.isArray(calendarData.tiers) ? calendarData.tiers : [];
    const matches = Array.isArray(calendarData.matches) ? calendarData.matches : [];
    const matchdays = new Set(matches.map(match => match.matchday).filter(value => value !== null && value !== undefined)).size;
    setText("dashboard-franchises", format(franchises.length));
    setText("dashboard-teams", format(teams.length));
    setText("dashboard-players", format(players));
    setText("dashboard-tiers", format(tiers.length));
    setText("dashboard-matches", format(matches.length));
    setText("dashboard-matchdays", format(matchdays));
    setText("dashboard-season", calendarData.season?.name || "Sin temporada");
    setText("dashboard-season-note", calendarData.season?.is_current ? "Temporada marcada como vigente" : "Temporada consultada");
    const list = document.getElementById("dashboard-franchise-list");
    if (list) {
      list.replaceChildren();
      franchises.forEach(franchise => {
        const link = document.createElement("a");
        link.className = "dashboard-franchise-item";
        link.href = "#franquicias";
        if (franchise.logo_url) {
          const logo = document.createElement("img");
          logo.src = franchise.logo_url;
          logo.alt = "";
          logo.loading = "lazy";
          link.append(logo);
        } else {
          const mark = document.createElement("span");
          mark.className = "dashboard-franchise-placeholder";
          mark.textContent = String(franchise.short_name || franchise.name || "F").slice(0, 2).toUpperCase();
          link.append(mark);
        }
        const name = document.createElement("span");
        name.textContent = franchise.name || "Franquicia";
        link.append(name);
        list.append(link);
      });
      if (!franchises.length) list.innerHTML = '<p class="dashboard-loading">Aún no hay franquicias disponibles.</p>';
    }
    if (status) status.textContent = "Datos sincronizados desde los servicios oficiales de FHR.";
  } catch (error) {
    console.error("FHR dashboard data error:", error);
    if (status) status.textContent = "No fue posible actualizar el resumen. Intenta recargar la página.";
    ["dashboard-franchises","dashboard-teams","dashboard-players","dashboard-tiers","dashboard-matches","dashboard-matchdays"].forEach(id => setText(id, "—"));
    setText("dashboard-season", "No disponible");
    setText("dashboard-season-note", "Error al consultar la temporada");
    const list = document.getElementById("dashboard-franchise-list");
    if (list) list.innerHTML = '<p class="dashboard-loading">No fue posible cargar el directorio.</p>';
  }
})();


/* Directory search and live metadata. */
(async function enhanceFranchiseDirectory() {
  const root = document.querySelector("#franquicias");
  if (!root) return;
  const cards = [...root.querySelectorAll(".franchise-card[data-franchise]")];
  const search = document.getElementById("franchise-search");
  const count = document.getElementById("franchise-visible-count");
  const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").trim();
  const filterCards = () => {
    const query = normalize(search?.value);
    let visible = 0;
    cards.forEach(card => {
      const match = normalize(card.textContent).includes(query);
      card.hidden = !match;
      if (match) visible++;
    });
    if (count) count.textContent = String(visible);
  };
  search?.addEventListener("input", filterCards);
  try {
    const response = await fetch("/api/franchises", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || "No fue posible cargar el directorio.");
    const franchises = Array.isArray(result.franchises) ? result.franchises : [];
    const bySlug = new Map(franchises.map(franchise => [normalize(franchise.short_name), franchise]));
    cards.forEach(card => {
      const franchise = bySlug.get(normalize(card.dataset.franchise));
      if (!franchise) return;
      const name = card.querySelector(".franchise-card-name");
      if (name && franchise.name) name.textContent = franchise.name;
      const image = card.querySelector(".franchise-card-crest img");
      if (image && franchise.logo_url) image.src = franchise.logo_url;
      let meta = card.querySelector(".franchise-card-meta");
      if (!meta) {
        meta = document.createElement("span");
        meta.className = "franchise-card-meta";
        card.append(meta);
      }
      const gm = document.createElement("span");
      gm.textContent = "GM ";
      const gmName = document.createElement("b");
      gmName.textContent = franchise.gm?.gamertag || "Por asignar";
      gm.append(gmName);
      const team = document.createElement("span");
      team.textContent = (franchise.teams || []).length + " equipos";
      meta.replaceChildren(gm, team);
    });
    if (count) count.textContent = String(cards.filter(card => !card.hidden).length);
    filterCards();
  } catch (error) {
    console.error("FHR franchise directory error:", error);
  }
})();


/* Interactive team and player profile views, populated from the public franchise API. */
(async function teamAndPlayerProfiles() {
  const section = document.querySelector("#franquicias");
  if (!section) return;
  let directory = [];
  try {
    const response = await fetch("/api/franchises", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok || !payload.ok) throw new Error(payload.error || "No fue posible cargar perfiles.");
    directory = payload.franchises || [];
  } catch (error) {
    console.error("FHR team/player profiles:", error);
    return;
  }
  const modal = document.createElement("section");
  modal.className = "fhr-entity-profile";
  modal.hidden = true;
  modal.setAttribute("aria-live", "polite");
  modal.innerHTML = '<div class="fhr-entity-profile-inner"><button type="button" class="fhr-entity-back">← VOLVER A LA FRANQUICIA</button><div class="fhr-entity-content"></div></div>';
  section.append(modal);
  const content = modal.querySelector(".fhr-entity-content");
  const back = () => { modal.hidden = true; section.classList.remove("is-entity-profile-open"); };
  modal.querySelector(".fhr-entity-back").addEventListener("click", back);
  const findContext = node => {
    const profile = node.closest("[data-profile]");
    const franchise = directory.find(item => item.short_name === profile?.dataset.profile);
    const teamCard = node.closest(".tier-team-card");
    const tierName = teamCard?.querySelector(".tier-label")?.textContent?.replace(/^TIER\s*/i,"").trim();
    const team = franchise?.teams?.find(item => item.tier === tierName || item.name === teamCard?.querySelector("h5")?.textContent);
    return {franchise,team};
  };
  const openTeam = (franchise, team) => {
    if (!franchise || !team) return;
    const budget = (franchise.tier_budgets || []).find(item => Number(item.tier_id) === Number(team.tier_id));
    const players = team.roster || [];
    content.replaceChildren();
    const eyebrow = document.createElement("p"); eyebrow.className="fhr-entity-eyebrow"; eyebrow.textContent="PERFIL OFICIAL · EQUIPO";
    const title = document.createElement("h2"); title.textContent=team.name;
    const meta = document.createElement("p"); meta.className="fhr-entity-meta"; meta.textContent=franchise.name+" · "+team.tier;
    const stats = document.createElement("div"); stats.className="fhr-entity-stats";
    [[ "FRANQUICIA",franchise.name ],["TIER",team.tier],["JUGADORES",String(players.length)],["SALARY CAP",budget?Number(budget.salary_cap).toLocaleString("es-MX"):"No configurado"],["MMR UTILIZADO",budget?Number(budget.used_mmr).toLocaleString("es-MX"):"—"],["MMR DISPONIBLE",budget?Number(budget.available_mmr).toLocaleString("es-MX"):"—"]].forEach(([label,value])=>{const box=document.createElement("article");const l=document.createElement("span");l.textContent=label;const v=document.createElement("strong");v.textContent=value;box.append(l,v);stats.append(box);});
    const heading=document.createElement("h3");heading.textContent="PLANTILLA ACTUAL";
    const list=document.createElement("div");list.className="fhr-entity-roster";
    players.forEach(player=>{const button=document.createElement("button");button.type="button";button.className="fhr-player-link";button.textContent=player.gamertag+(player.player_code?" · "+player.player_code:"");button.addEventListener("click",()=>openPlayer(franchise,team,player));list.append(button);});
    if(!players.length){const empty=document.createElement("p");empty.textContent="Sin jugadores inscritos en esta plantilla.";list.append(empty);}
    content.append(eyebrow,title,meta,stats,heading,list);
    modal.querySelector(".fhr-entity-back").textContent="← VOLVER A "+franchise.name.toLocaleUpperCase("es");
    section.classList.add("is-entity-profile-open");modal.hidden=false;modal.scrollIntoView({behavior:"smooth",block:"start"});
  };
  const openPlayer = (franchise,team,player) => {
    content.replaceChildren();
    const eyebrow=document.createElement("p");eyebrow.className="fhr-entity-eyebrow";eyebrow.textContent="PERFIL OFICIAL · JUGADOR";
    const title=document.createElement("h2");title.textContent=player.gamertag||"Jugador";
    const meta=document.createElement("p");meta.className="fhr-entity-meta";meta.textContent=player.player_code||"Código FHR no disponible";
    const stats=document.createElement("div");stats.className="fhr-entity-stats";
    [["FRANQUICIA",franchise.name],["EQUIPO",team.name],["TIER",team.tier],["MMR VERIFICADO",player.mmr==null?"Pendiente":Number(player.mmr).toLocaleString("es-MX")],["CÓDIGO FHR",player.player_code||"No disponible"]].forEach(([label,value])=>{const box=document.createElement("article");const l=document.createElement("span");l.textContent=label;const v=document.createElement("strong");v.textContent=value;box.append(l,v);stats.append(box);});
    const note=document.createElement("p");note.className="fhr-entity-note";note.textContent="Las estadísticas competitivas se mostrarán cuando estén disponibles los resultados oficiales y la integración de Ballchasing.";
    content.append(eyebrow,title,meta,stats,note);
    modal.querySelector(".fhr-entity-back").textContent="← VOLVER AL EQUIPO";
    section.classList.add("is-entity-profile-open");modal.hidden=false;modal.scrollIntoView({behavior:"smooth",block:"start"});
  };
  section.addEventListener("click",event=>{
    const rosterItem=event.target.closest(".roster-list li");
    const teamCard=event.target.closest(".tier-team-card");
    if(!teamCard)return;
    const {franchise,team}=findContext(teamCard);
    if(rosterItem && team){
      const text=rosterItem.textContent.trim();
      const player=team.roster?.find(item=>text.includes(item.gamertag));
      if(player){event.preventDefault();openPlayer(franchise,team,player);return;}
    }
    if(event.target.closest(".tier-budget-summary"))return;
    if(event.target.closest(".roster-list"))return;
    if(event.target.closest("button,a,input"))return;
    openTeam(franchise,team);
  });
  section.querySelectorAll(".tier-team-card").forEach(card=>{
    card.tabIndex=0;card.setAttribute("role","button");card.setAttribute("aria-label","Abrir perfil del equipo "+(card.querySelector("h5")?.textContent||""));
    card.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();const {franchise,team}=findContext(card);openTeam(franchise,team);}});
  });
})();
