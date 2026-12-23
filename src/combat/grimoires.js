// Grimórios do servidor e suas raridades. Cada habilidade de um grimório declara `grimoire: '<id>'`
// em abilities.js, e quem possui o grimório (profile.grimoire) recebe essas habilidades no kit
// depois de comprá-las com pontos de habilidade (na árvore de habilidades do site).
const RARITIES = {
  comum: { name: 'Comum', chance: '55,7%' },
  raro: { name: 'Raro', chance: '27%' },
  epico: { name: 'Épico', chance: '14%' },
  lendario: { name: 'Lendário', chance: '3%' },
  mitico: { name: 'Mítico', chance: '0,3%' },
};

const slug = name => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

const NAMES_BY_RARITY = {
  comum: ['Fogo', 'Água', 'Vento', 'Terra', 'Plantas', 'Gelo', 'Fumaça', 'Névoa', 'Corrente', 'Pedra'],
  raro: ['Relâmpago', 'Veneno', 'Areia', 'Cerejeira', 'Aço', 'Fios', 'Espelho', 'Algodão', 'Cinzas'],
  epico: ['Mercúrio', 'Roseira', 'Espaço', 'Sangue', 'Corte', 'Cópia', 'Fera'],
  lendario: ['Escuridão', 'Sonhos', 'Árvore do Mundo', 'Luz', 'Pintura'],
  mitico: ['Tempo', 'Estelar', ['Anti Magia', 'antimagia']],
};

// id -> { id, name, rarity }
const grimoires = {};
for (const [rarity, names] of Object.entries(NAMES_BY_RARITY)) {
  for (const entry of names) { // entry: o nome, ou [nome, id] quando o id não é o nome sem acento
    const [name, id = slug(entry)] = [].concat(entry);
    grimoires[id] = { id, name, rarity };
  }
}

// Grimórios que não saem na Cerimônia nem no spin: o de Anti Magia é do demônio Liebe (trevo de 5 folhas) e por enquanto só a staff dá (/grimorio)
const NOT_ROLLED = ['antimagia'];

const getGrimoire = id => grimoires[id];

// Foto do grimório: assets/grimoires/<id>.(png|jpg|jpeg|webp); sem arquivo, quem desenha usa uma capa padrão
const IMAGE_DIR = require('path').join(__dirname, '..', '..', 'assets', 'grimoires');
function grimoireImagePath(id) {
  for (const ext of ['png', 'jpg', 'jpeg', 'webp']) {
    const file = require('path').join(IMAGE_DIR, `${id}.${ext}`);
    if (require('fs').existsSync(file)) return file;
  }
  return null;
}

module.exports = { NOT_ROLLED, grimoires, getGrimoire, grimoireImagePath, RARITIES };
