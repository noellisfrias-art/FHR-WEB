const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');
const main = document.querySelector('main');
const panels = {
  inicio: ['.hero', '.ticker'],
  liga: ['#liga'],
  franquicias: ['#franquicias'],
  competicion: ['#competicion'],
  reglamentos: ['#reglamentos'],
  acceso: ['#acceso']
};
const aliases = {
  inicio: 'inicio',
  liga: 'liga',
  franquicias: 'franquicias',
  competicion: 'competicion',
  calendario: 'competicion',
  clasificacion: 'competicion',
  reglamentos: 'reglamentos',
  acceso: 'acceso'
};

function renderFranchise(slug) {
  const section = document.querySelector('#franquicias');
  if (!section) return;
  const grid = section.querySelector('.franchise-grid');
  const profiles = section.querySelector('.franchise-profiles');
  const profileList = section.querySelectorAll('[data-profile]');
  const activeProfile = slug ? section.querySelector('[data-profile="' + slug + '"]') : null;
  if (grid) grid.hidden = Boolean(activeProfile);
  if (profiles) profiles.hidden = !activeProfile;
  profileList.forEach((profile) => {
    const active = profile === activeProfile;
    profile.hidden = !active;
    profile.classList.toggle('is-active', active);
  });
}

function showPanel(key, updateHistory = true) {
  const franchiseSlug = key.startsWith('franquicia/') ? key.split('/')[1] : null;
  const selected = franchiseSlug ? 'franquicias' : (aliases[key] || 'inicio');
  const activeSelectors = panels[selected];
  main.querySelectorAll(':scope > section').forEach((section) => {
    section.classList.remove('tab-panel-active');
    section.setAttribute('aria-hidden', 'true');
  });
  activeSelectors.forEach((selector) => {
    const section = main.querySelector(selector);
    if (section) {
      section.classList.add('tab-panel-active');
      section.setAttribute('aria-hidden', 'false');
    }
  });
  nav?.querySelectorAll('a[href^="#"]').forEach((link) => {
    const linkKey = aliases[link.getAttribute('href').slice(1)];
    if (linkKey === selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  renderFranchise(franchiseSlug);
  if (updateHistory) history.replaceState(null, '', franchiseSlug ? '#franquicia/' + franchiseSlug : '#' + selected);
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (key === 'clasificacion') document.querySelector('#clasificacion')?.scrollIntoView({ block: 'start', behavior: 'auto' });
  if (nav && toggle) {
    nav.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Abrir menú');
  }
}

document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#"]');
  if (!link) return;
  const key = link.getAttribute('href').slice(1);
  if (aliases[key]) {
    event.preventDefault();
    showPanel(key);
  }
});

if (toggle && nav) {
  toggle.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', isOpen ? 'Cerrar menú' : 'Abrir menú');
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Abrir menú');
    }
  });
}

window.addEventListener('popstate', () => showPanel(location.hash.slice(1), false));
showPanel(location.hash.slice(1) || 'inicio', false);

 
// Navegación entre la galería general y las páginas individuales de franquicia
document.addEventListener('click', (event) => {
  const card = event.target.closest('.franchise-card[data-franchise]');
  if (card) {
    const slug = card.dataset.franchise;
    history.pushState(null, '', '#franquicia/' + slug);
    showPanel('franquicia/' + slug, false);
    return;
  }
  if (event.target.closest('[data-franchise-back]')) {
    history.pushState(null, '', '#franquicias');
    showPanel('franquicias', false);
  }
});


// Selector interactivo de las tablas de clasificación por Tier
document.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-tier-tab]');
  if (!tab) return;
  const section = tab.closest('.standings-section');
  if (!section) return;
  const selectedTier = tab.dataset.tierTab;
  section.querySelectorAll('[data-tier-tab]').forEach((item) => {
    const active = item === tab;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-selected', String(active));
  });
  section.querySelectorAll('[data-tier-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.tierPanel !== selectedTier;
  });
});


/* Calendario FHR: lectura directa de las pestañas publicadas en Google Sheets. */
(() => {
  const publication = '2PACX-1vTCt9oaPadh89hE0QSi8agWrL1BKlKd691I0sx1Xil24gvjkQYpVYUn6zMITG-3KoIa95Acoweh213N';
  const gids = { A: '346042742', B: '835223114', C: '1496993851', D: '271851885' };
  const root = document.querySelector('#calendario');
  if (!root) return;
  const status = root.querySelector('#calendar-status');
  const roundSelect = root.querySelector('#calendar-round');
  const matchesBox = root.querySelector('#calendar-matches');
  const count = root.querySelector('#calendar-count');
  let activeTier = 'A';
  let cache = {};

  const clean = value => String(value ?? '').replace(/^\uFEFF/, '').trim();
  const key = value => clean(value).toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  function parseCSV(text) {
    const rows = []; let row = []; let cell = ''; let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = !quoted;
      else if (ch === ',' && !quoted) { row.push(cell); cell = ''; }
      else if ((ch === '\n' || ch === '\r') && !quoted) {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); if (row.some(v => clean(v) !== '')) rows.push(row);
        row = []; cell = '';
      } else cell += ch;
    }
    if (cell.length || row.length) { row.push(cell); if (row.some(v => clean(v) !== '')) rows.push(row); }
    return rows;
  }

  function columnIndex(headers, patterns) {
    return headers.findIndex(h => patterns.some(p => p.test(key(h))));
  }

  function normalizeRows(csv) {
    const rows = parseCSV(csv);
    if (rows.length < 2) return [];
    let headerAt = rows.findIndex(row => row.some(v => /jornada|round|local|visitante|home|away|equipo/i.test(key(v))));
    if (headerAt < 0) headerAt = 0;
    const headers = rows[headerAt].map(clean);
    const roundCol = columnIndex(headers, [/^jornada$/, /^jornada numero$/, /^round$/]);
    let homeCol = columnIndex(headers, [/^local$/, /^equipo local$/, /^home$/, /^home team$/, /^equipo 1$/, /^team 1$/, /^equipo a$/]);
    let awayCol = columnIndex(headers, [/^visitante$/, /^equipo visitante$/, /^away$/, /^away team$/, /^equipo 2$/, /^team 2$/, /^equipo b$/]);
    if (homeCol < 0 || awayCol < 0) {
      const teamCols = headers.map((h,i) => ({h:key(h),i})).filter(x => /equipo|team|franquicia/.test(x.h));
      if (teamCols.length >= 2) { homeCol = teamCols[0].i; awayCol = teamCols[1].i; }
    }
    if (homeCol < 0 || awayCol < 0) return [];
    return rows.slice(headerAt + 1).map(row => ({
      jornada: clean(roundCol >= 0 ? row[roundCol] : ''),
      local: clean(row[homeCol]),
      visitante: clean(row[awayCol])
    })).filter(item => item.local && item.visitante);
  }

  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state || '';
  }

  function showMessage(message) {
    matchesBox.replaceChildren();
    const p = document.createElement('p'); p.className = 'calendar-loading'; p.textContent = message;
    matchesBox.append(p); count.textContent = '—';
  }

  function renderRounds(matches) {
    const rounds = [...new Set(matches.map((m,i) => m.jornada || 'Jornada ' + (i + 1)))];
    roundSelect.replaceChildren();
    rounds.forEach(round => {
      const option = document.createElement('option'); option.value = round; option.textContent = round;
      roundSelect.append(option);
    });
    roundSelect.disabled = rounds.length === 0;
    if (rounds.length) renderRound(matches, rounds[0]);
    else showMessage('No se encontraron enfrentamientos. Revisa que la hoja tenga columnas Jornada, Local y Visitante (o Equipo 1 y Equipo 2).');
  }

  function renderRound(matches, selected) {
    const visible = matches.filter((m,i) => (m.jornada || 'Jornada ' + (i + 1)) === selected);
    matchesBox.replaceChildren();
    visible.forEach((match, index) => {
      const card = document.createElement('article'); card.className = 'calendar-match';
      const number = document.createElement('span'); number.className = 'calendar-match-number'; number.textContent = String(index + 1).padStart(2,'0');
      const home = document.createElement('strong'); home.className = 'calendar-team'; home.textContent = match.local;
      const vs = document.createElement('span'); vs.className = 'calendar-vs'; vs.textContent = 'VS';
      const away = document.createElement('strong'); away.className = 'calendar-team calendar-away'; away.textContent = match.visitante;
      card.append(number, home, vs, away); matchesBox.append(card);
    });
    count.textContent = visible.length + (visible.length === 1 ? ' ENFRENTAMIENTO' : ' ENFRENTAMIENTOS');
  }

  async function loadTier(tier) {
    activeTier = tier;
    root.querySelectorAll('[data-calendar-tier]').forEach(button => {
      const active = button.dataset.calendarTier === tier;
      button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active));
    });
    if (cache[tier]) { setStatus('DATOS PUBLICADOS · TIER ' + tier, 'ok'); renderRounds(cache[tier]); return; }
    setStatus('CARGANDO TIER ' + tier, 'loading');
    roundSelect.disabled = true;
    showMessage('Consultando los enfrentamientos del Tier ' + tier + '…');
    const url = 'https://docs.google.com/spreadsheets/d/e/' + publication + '/pub?gid=' + gids[tier] + '&single=true&output=csv';
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const csv = await response.text();
      const matches = normalizeRows(csv);
      if (!matches.length) throw new Error('No se reconocieron las columnas de enfrentamientos');
      cache[tier] = matches;
      setStatus('DATOS PUBLICADOS · TIER ' + tier, 'ok');
      renderRounds(matches);
    } catch (error) {
      setStatus('NO SE PUDO LEER TIER ' + tier, 'error');
      showMessage('No fue posible interpretar esta pestaña. Comprueba que esté publicada y que sus encabezados identifiquen Jornada, Local y Visitante. (' + error.message + ')');
    }
  }

  root.addEventListener('click', event => {
    const tab = event.target.closest('[data-calendar-tier]');
    if (tab) loadTier(tab.dataset.calendarTier);
  });
  roundSelect.addEventListener('change', () => {
    if (cache[activeTier]) renderRound(cache[activeTier], roundSelect.value);
  });
  loadTier('A');
})();
