// Poderes demoníacos (trevo de 5 folhas). Quem tira o trevo de 5 folhas (spin de trevo ou cerimônia) sorteia um dos três demônios
// (`profile.demon`); o poder só vale enquanto o trevo da pessoa tiver 5 folhas (ao perder o trevo de 5 folhas, perde o poder).
//   liebe    -> Anti Magia: vira o grimório da pessoa (grimório mítico `antimagia`); o grimório antigo fica guardado em `profile.formerGrimoire`
//   lucifero -> Gravidade: uma árvore própria ao lado do grimório (aba "Demônio" na árvore do site), com as magias `demon: 'lucifero'`
//   megicula -> Proteção de Maldição: idem, mas as magias ainda não foram definidas
// As magias do demônio escalam entre um grimório lendário (1,52) e um mítico (1,75): `scale` abaixo. Elas contam como do grimório da pessoa
// para as folhas do trevo (5 folhas = 4 folhas, clovers.js), mas não recebem bônus de espírito.
// Da linhagem, recebem as vantagens de sempre e, só na Zogratis, a afinidade (`DEMON_AFFINITY` em lineages.js).
//
// Números provisórios (balanceamento fica para a revisão geral).
const DEMONS = {
  liebe: {
    id: 'liebe',
    name: 'Liebe',
    title: 'Demônio da Anti Magia',
    power: 'Anti Magia',
    grimoire: 'antimagia', // o poder DELE é o grimório: sozinho, no lugar do grimório comum
    story: 'O demônio preso na espada de Asta. Corta e dissipa qualquer magia, e a Anti Magia dele toma o corpo de quem o carrega.',
  },
  lucifero: {
    id: 'lucifero',
    name: 'Lúcifero',
    title: 'Rei dos Demônios',
    power: 'Gravidade',
    scale: 1.63, // força das magias dele: entre o lendário (1,52) e o mítico (1,75)
    story: 'O Rei dos Demônios, senhor da gravidade. Esmaga, suspende e arremessa tudo ao redor, e abre buracos negros que dobram até o espaço-tempo.',
  },
  megicula: {
    id: 'megicula',
    name: 'Megicula',
    title: 'Demônio da Proteção de Maldição',
    power: 'Proteção de Maldição',
    scale: 1.63,
    story: 'A demônia das maldições e da morte, de olhos que nunca piscam. Quem a carrega ganha uma proteção feita de maldição.',
  },
};

const getDemon = id => DEMONS[id];
const demonOf = holder => DEMONS[holder?.demon] ?? null;
const DEMON_IDS = Object.keys(DEMONS);

// Sorteia um demônio (os três têm a mesma chance)
const rollDemon = () => DEMON_IDS[Math.floor(Math.random() * DEMON_IDS.length)];

// Magias do poder demoníaco da pessoa (a aba do demônio na árvore do site)
const demonAbilities = id => Object.values(require('./abilities').abilities).filter(a => a.demon === id);

// Devolve os pontos das magias do demônio que a pessoa tinha comprado e as tira da ficha
function refundDemonSpells(profile, id) {
  const { learnCost } = require('./characters');
  for (const a of demonAbilities(id)) {
    if (!profile.learned?.includes(a.id)) continue;
    for (let r = 1; r <= (profile.ranks?.[a.id] ?? 1); r++) profile.skillPoints = (profile.skillPoints ?? 0) + learnCost(a, r);
    profile.learned = profile.learned.filter(x => x !== a.id);
    delete profile.ranks?.[a.id];
  }
}

// Tira o poder demoníaco da ficha (e devolve o grimório antigo de quem era da Liebe). Retorna true se mudou algo; quem chama salva.
function dropDemon(profile) {
  const d = DEMONS[profile.demon];
  if (!profile.demon) return false;
  if (d) refundDemonSpells(profile, d.id);
  if (d?.grimoire && profile.grimoire === d.grimoire && profile.formerGrimoire) profile.grimoire = profile.formerGrimoire;
  delete profile.formerGrimoire;
  delete profile.demon;
  return true;
}

// Dá o demônio `id` à pessoa (troca o anterior, se houver). Quem chama salva.
function grantDemon(profile, id) {
  const d = DEMONS[id];
  if (!d) return null;
  dropDemon(profile); // primeiro tira o anterior (e devolve o grimório antigo, se era a Liebe)
  profile.demon = id;
  if (d.grimoire && profile.grimoire !== d.grimoire) { // o grimório antigo fica guardado para o caso de perder o poder
    if (profile.grimoire) profile.formerGrimoire = profile.grimoire;
    profile.grimoire = d.grimoire;
  }
  return d;
}

// O poder só dura com o trevo de 5 folhas: sem ele, o demônio vai embora. Roda a cada leitura da ficha (profiles.js).
function syncDemon(profile) {
  if (!profile.demon) return false;
  const d = DEMONS[profile.demon];
  if (d?.grimoire && profile.grimoire !== d.grimoire) { delete profile.demon; delete profile.formerGrimoire; return true; } // trocou o grimório da Liebe por outro: o poder acabou
  const { cloversOf } = require('./clovers');
  return cloversOf(profile) !== 5 ? dropDemon(profile) : false;
}

module.exports = { DEMONS, DEMON_IDS, getDemon, demonOf, rollDemon, demonAbilities, dropDemon, grantDemon, syncDemon };
