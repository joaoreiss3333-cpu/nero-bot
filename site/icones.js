// Ícones da interface. Os grandes são desenhos pintados; os de botões e selos são de linha.
// Ícones de linha, que pegam a cor do texto (botões pequenos e selos)
const L = body => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const ICONS = {
  // pintados (site/img/icones)
  ...Object.fromEntries(['home', 'scroll', 'book', 'tree', 'helm', 'bag', 'crest', 'star', 'crystal', 'sword', 'flag', 'globe', 'chest', 'lock']
    .map(n => [n, `<img class="ico" src="/img/icones/${n}.png" alt="">`])),
  // de linha
  check: L('<path d="m4 12.500 5 5L20 6.500"/>'),
  cross: L('<path d="M6 6l12 12M18 6 6 18"/>'),
  up: L('<path d="M12 20V5M5 11l7-7 7 7"/>'),
  padlock: L('<path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5Z"/>'),
  copy: L('<path d="M9 9h11v11H9ZM5 15H4V4h11v1"/>'),
  search: L('<circle cx="11" cy="11" r="6.500"/><path d="m16 16 5 5"/>'),
  plus: L('<path d="M12 5v14M5 12h14"/>'),
  minus: L('<path d="M5 12h14"/>'),
  target: L('<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'),
  menu: L('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  arrow: L('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  back: L('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
};
