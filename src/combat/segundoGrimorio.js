// Segundo grimório: uma magia a mais que desperta em quem junta um grimório, uma linhagem e um nível. Não é sorteado, não aparece na
// estante e não toma o lugar do grimório: vira uma aba própria na árvore do site, ao lado da principal (como a dos espíritos).
//   comida -> Grimório do Algodão + linhagem Anão, a partir do nível 30 (a Charmy)
// As magias dele declaram `grimoire: '<id>'` e `segundo: '<id>'` em abilities.js.
const SEGUNDOS = {
  comida: {
    id: 'comida', name: 'Comida', rarity: 'lendario', from: 'algodao', lineage: 'anao', minLevel: 30, emoji: '🍽️',
    story: 'O sangue anão despertou uma segunda magia no grimório: o lobo glutão, que devora os feitiços dos outros.',
  },
};

const combina = (s, holder) => holder?.grimoire === s.from && holder?.lineage === s.lineage;

// O segundo grimório de `profile`, ou null. Antes do nível, ele ainda não apareceu.
const segundoDe = profile => Object.values(SEGUNDOS).find(s => combina(s, profile) && profile.level >= s.minLevel) ?? null;

const magiasDe = id => Object.values(require('./abilities').abilities).filter(a => a.segundo === id);

// Quem troca de grimório ou de linhagem (ou está abaixo do nível dele) perde o segundo grimório: as magias saem da ficha e os pontos gastos voltam.
// Retorna null se nada mudou, ou { segundo, refund }. Quem chama salva.
function syncSegundo(profile) {
  const { learnCost } = require('./characters'); // aqui dentro para não criar dependência circular no carregamento
  for (const s of Object.values(SEGUNDOS)) {
    if (combina(s, profile) && profile.level >= s.minLevel) continue;
    let refund = 0;
    for (const a of magiasDe(s.id)) {
      if (!profile.learned?.includes(a.id)) continue;
      for (let r = 1; r <= (profile.ranks?.[a.id] ?? 1); r++) refund += learnCost(a, r);
      profile.learned = profile.learned.filter(x => x !== a.id);
      delete profile.ranks?.[a.id];
    }
    if (!refund) continue;
    profile.skillPoints = (profile.skillPoints ?? 0) + refund;
    return { segundo: s, refund };
  }
  return null;
}

// A perda em texto, para os comandos do Discord (null se nada mudou)
const segundoText = change => change && `${change.segundo.emoji} A Magia de **${change.segundo.name}** adormeceu. **${change.refund}** ponto(s) de habilidade voltaram.`;

module.exports = { SEGUNDOS, segundoDe, magiasDe, syncSegundo, segundoText };
