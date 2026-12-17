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
