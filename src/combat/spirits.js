// Espíritos elementares (Salamandra, Silph e Undine). Cada espírito mora num pergaminho ÚNICO (um só jogador no servidor
// tem cada um) e só serve para quem tem o grimório do elemento dele (Silph = Vento).
//
// Quem absorve o pergaminho (`profile.spirit = 'silph'`, um espírito por pessoa) ganha duas coisas:
//   1) as magias do grimório do elemento ficam MUITO mais fortes (`scale` soma na escala de atributo e `power` multiplica a força):
//      um Vento (comum, escala 1) com a Silph chega perto de um grimório lendário/mítico;
//   2) uma árvore própria de magias do espírito (`spirit: 'silph'` nas magias de abilities.js), na aba do espírito dentro da
//      árvore do grimório no site. As magias dela contam como do grimório (trevos, linhagem...) e também recebem o bônus.
//
// Números provisórios (balanceamento fica para a revisão geral).
const SPIRITS = {
  silph: {
    id: 'silph',
    name: 'Silph',
    title: 'Espírito do Vento',
    grimoire: 'vento',
    scroll: 'pergaminho_silph',
    scale: 0.8, // escala de atributo +0,8: o Vento (1) vai a 1,8, entre o lendário (1,7) e o mítico (2)
    power: 0.08, // força final das magias do Vento +8% (junto com a escala, fica entre uma lendária e uma mítica)
    story: 'Uma das fadas do vento que vivem nas correntes de mana. Quem a absorve controla o vento ao redor como parte do próprio corpo.',
  },
};

const getSpirit = id => SPIRITS[id];
const spiritOf = holder => SPIRITS[holder?.spirit] ?? null;

// Bônus do espírito de `user` (jogador da ficha ou da batalha) numa magia: só vale para as magias do grimório dele, que é o
// elemento do espírito (cópias de outros grimórios não contam)
function bonusOf(user, ability) {
  const s = spiritOf(user);
  if (!s || !ability?.grimoire || ability.copied || ability.grimoire !== s.grimoire || ability.grimoire !== user.grimoire) return null;
  return s;
}

// Por que `profile` não pode absorver o espírito (texto), ou null se pode
function claimBlocker(profile, id) {
  const s = SPIRITS[id];
  if (!s) return 'esse espírito não existe';
  if (profile.spirit) return profile.spirit === id ? `você já tem ${s.name}` : `você já tem ${SPIRITS[profile.spirit]?.name ?? 'um espírito'}`;
  if (profile.grimoire !== s.grimoire) return `${s.name} só atende quem tem o Grimório do ${require('./grimoires').getGrimoire(s.grimoire).name}`;
  return null;
}

// Absorve o espírito: gasta o pergaminho e liga o espírito à ficha. Quem chama precisa salvar (save()).
// Retorna { error } ou { spirit }.
function claim(profile, id) {
  const { hasItem, addItem } = require('./items');
  const error = claimBlocker(profile, id);
  if (error) return { error };
  if (!hasItem(profile, SPIRITS[id].scroll)) return { error: 'você não tem o pergaminho dele' };
  addItem(profile, SPIRITS[id].scroll, -1);
  profile.spirit = id;
  return { spirit: SPIRITS[id] };
}

// O pergaminho só entra no inventário de quem pode usá-lo (um pergaminho de Vento não cai para quem não tem Vento)
const scrollAllowed = (profile, item) => !item.spirit || claimBlocker(profile, item.spirit) === null;

module.exports = { SPIRITS, getSpirit, spiritOf, bonusOf, claimBlocker, claim, scrollAllowed };
