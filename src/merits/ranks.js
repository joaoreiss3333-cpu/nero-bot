// Ranks dos Cavaleiros Mágicos: a carreira de CADA pessoa (as estrelas do esquadrão ficam no placar de store.js).
// O rank nunca é guardado: ele sai da soma das estrelas pessoais (store.personalStars), então não tem como ficar errado.
// Só os dois do topo dependem da staff (/estrelas cavaleiro titulo): Grão Cavaleiro Mágico (com as estrelas) e Rei Mago (um só).
const store = require('./store');

// Cada grupo tem a sua insígnia (assets/emojis/rank_<id>.png, que entra no lugar do 🎖️ quando o nome do rank vem logo
// depois: ver emojiSkin.js) e os ranks de missão do mural que pode pegar.
const GROUPS = {
  junior: { name: 'Júnior', missions: ['D', 'C'] },
  intermediario: { name: 'Intermediário', missions: ['D', 'C', 'B'] },
  senior: { name: 'Sênior', missions: ['D', 'C', 'B', 'A'] },
  grao: { name: 'Grão Cavaleiro Mágico', missions: ['D', 'C', 'B', 'A', 'S'] },
  rei_mago: { name: 'Rei Mago', missions: ['D', 'C', 'B', 'A', 'S'] },
};

// Estrelas pessoais para chegar em cada classe (da 5ª, a primeira, até a 1ª). Números PROVISÓRIOS: rever quando houver
// missões de rank B, A e S. As de rank C precisam bastar para chegar a Intermediário, porque um Júnior não pega as de B.
const STARS = {
  junior: [0, 5, 12, 20, 30],
  intermediario: [40, 60, 85, 115, 150],
  senior: [190, 235, 285, 340, 400],
};
const GRAO_STARS = 500;

const LADDER = Object.entries(STARS).flatMap(([group, list]) => list.map((stars, i) => (
  { id: `${group}_${5 - i}`, group, name: `${GROUPS[group].name} ${5 - i}ª Classe`, stars })));
const GRAO = { id: 'grao', group: 'grao', name: GROUPS.grao.name, stars: GRAO_STARS };
const REI_MAGO = { id: 'rei_mago', group: 'rei_mago', name: GROUPS.rei_mago.name, stars: null };

const byStars = stars => LADDER.filter(r => stars >= r.stars).at(-1) ?? LADDER[0];

function rankOf(userId) {
  const title = store.titleOf(userId);
  if (title === 'rei_mago') return REI_MAGO;
  if (title === 'grao') return GRAO;
  return byStars(store.personalStars(userId));
}

// O próximo rank que se alcança com estrelas (null para Grão e Rei Mago)
function nextOf(rank) {
  const i = LADDER.indexOf(rank);
  return i < 0 ? null : LADDER[i + 1] ?? GRAO;
}

const missionsOf = rank => GROUPS[rank.group].missions;
// Por que a pessoa não pode pegar uma missão do mural desse rank (texto), ou null
function missionBlock(userId, missionRank) {
  const rank = rankOf(userId);
  if (missionsOf(rank).includes(missionRank)) return null;
  const need = Object.values(GROUPS).find(g => g.missions.includes(missionRank));
  return `Missão de rank ${missionRank}: precisa ser ${need?.name ?? 'de um rank maior'} (você é ${rank.name}).`;
}

// O que o site mostra no perfil
function publicKnight(userId) {
  const rank = rankOf(userId);
  const next = nextOf(rank);
  return { rank: rank.name, group: rank.group, stars: store.personalStars(userId), next: next && { name: next.name, stars: next.stars } };
}

module.exports = { GROUPS, LADDER, GRAO, REI_MAGO, GRAO_STARS, byStars, rankOf, nextOf, missionsOf, missionBlock, publicKnight };
