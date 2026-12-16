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

function showPanel(key, updateHistory = true) {
  const selected = aliases[key] || 'inicio';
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
  if (updateHistory) history.replaceState(null, '', '#' + selected);
  window.scrollTo({ top: 0, behavior: 'auto' });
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
