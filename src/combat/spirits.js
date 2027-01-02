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
const { baseOf } = require('./grimoires');

// Num grimório evoluído (Fogo Vermillion), que já é mais raro, o espírito soma só metade da escala: no auge, chega à mesma força
// final de quem tem o comum (1,32 + 0,315 = 1,63)
const EVOLVED_SCALE = 0.5;

const SPIRITS = {
  silph: {
    id: 'silph',
    name: 'Silph',
    title: 'Espírito do Vento',
    grimoire: 'vento',
    scroll: 'pergaminho_silph',
    icon: [0.3], // tamanho do ícone ao lado do personagem na batalha (fração da casa), por estágio: a Silph é bem pequena, só decoração
    scale: 0.63, // o Vento (1) vai a 1,63, entre o lendário (1,52) e o mítico (1,75)
    power: 0.08, // força final das magias do Vento +8% (junto com a escala, fica entre uma lendária e uma mítica)
    story: 'Uma das fadas do vento que vivem nas correntes de mana. Quem a absorve controla o vento ao redor como parte do próprio corpo.',
  },
  undine: {
    id: 'undine',
    name: 'Undine',
    title: 'Espírito da Água',
    grimoire: 'agua',
    scroll: 'pergaminho_undine',
    icon: [0.3], // pequena, só decoração (como a Silph)
    scale: 0.63, // o Água (1) vai a 1,63, entre o lendário e o mítico
    power: 0.08,
    story: 'Uma dama das águas, serena, de cabelos e vestido feitos de ondas. Quem a absorve ganha o controle da água e a armadura sagrada da Valquíria.',
  },
  salamandra: {
    id: 'salamandra',
    name: 'Salamandra',
    title: 'Espírito do Fogo',
    grimoire: 'fogo',
    scroll: 'pergaminho_salamandra',
    icon: [0.5, 0.74, 1.05], // cresce a cada estágio
    scale: 0.33, // pequena: o Fogo (1) vai a 1,33. Cada estágio que ela cresce soma mais, até 0,63 / 0,08 (igual à Silph)
    power: 0.04,
    stages: [
      { ability: 'salamandra_estagio_medio', scale: 0.15, power: 0.02, move: 1 }, // voa nela: +1 casa por turno
      { ability: 'salamandra_estagio_grande', scale: 0.15, power: 0.02, move: 1 }, // +1 de novo: 2 a mais no total (5 casas)
    ],
    story: 'Um espírito de fogo com corpo de lagarto-dragão, asas e uma juba de chamas. Começa pequena e cresce junto com quem a carrega, até virar uma fera gigante.',
  },
};

// Espíritos que crescem (Salamandra): `stages` são magias PASSIVAS da árvore do espírito (type: 'passive'). Cada uma comprada faz o
// espírito crescer um estágio e soma o `scale`/`power` dela ao bônus base. Sem comprar nenhuma, ele fica no estágio 1 (o menor).
const stagesOf = s => s.stages ?? [];
// Estágio do espírito de `holder` (ficha ou jogador da batalha), de 1 até 1 + número de passivas: usa `spiritStage` se já calculado
function stageOf(holder) {
  if (holder?.spiritStage) return holder.spiritStage;
  const s = SPIRITS[holder?.spirit];
  return s ? 1 + stagesOf(s).filter(st => holder.learned?.includes(st.ability)).length : 1;
}
// Bônus total do espírito no estágio dado: { scale, power }
const strengthAt = (s, stage = 1) => stagesOf(s).slice(0, Math.max(0, stage - 1)).reduce((sum, st) => ({ scale: sum.scale + st.scale, power: sum.power + st.power }), { scale: s.scale, power: s.power });

// O mesmo, conforme o grimório de quem tem o espírito
const strengthFor = (s, stage, grimoire) => {
  const b = strengthAt(s, stage);
  return grimoire && grimoire !== s.grimoire && baseOf(grimoire) === s.grimoire ? { ...b, scale: b.scale * EVOLVED_SCALE } : b;
};

// Casas a mais por turno que o espírito dá no estágio dele (a Salamandra média/grande carrega o dono voando)
const moveBonus = holder => {
  const s = SPIRITS[holder?.spirit];
  return s ? stagesOf(s).slice(0, Math.max(0, stageOf(holder) - 1)).reduce((sum, st) => sum + (st.move ?? 0), 0) : 0;
};

// Tamanho (fração da casa) do ícone do espírito na batalha, no estágio dele. Os ícones são só visuais: o espírito não age, as magias são do jogador.
const iconSize = (s, stage = 1) => s.icon[Math.min(stage, s.icon.length) - 1];

const getSpirit = id => SPIRITS[id];
const spiritOf = holder => SPIRITS[holder?.spirit] ?? null;

// Bônus do espírito de `user` (jogador da ficha ou da batalha) numa magia: só vale para as magias do grimório dele, que é o
// elemento do espírito (cópias de outros grimórios não contam)
function bonusOf(user, ability) {
  const s = spiritOf(user);
  if (!s || !ability?.grimoire || ability.copied || ability.grimoire !== (ability.spirit ? s.grimoire : user.grimoire) || baseOf(user.grimoire) !== s.grimoire) return null;
  return { ...s, ...strengthFor(s, stageOf(user), user.grimoire) };
}

// Por que `profile` não pode absorver o espírito (texto), ou null se pode
function claimBlocker(profile, id) {
  const s = SPIRITS[id];
  if (!s) return 'esse espírito não existe';
  if (profile.spirit) return profile.spirit === id ? `você já tem ${s.name}` : `você já tem ${SPIRITS[profile.spirit]?.name ?? 'um espírito'}`;
  if (baseOf(profile.grimoire) !== s.grimoire) return `${s.name} só atende quem tem o Grimório do ${require('./grimoires').getGrimoire(s.grimoire).name}`;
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

// O espírito só vale enquanto o grimório for do elemento dele: quem troca de grimório (cerimônia, spin, staff) PERDE o espírito.
// As magias dele saem da ficha e os pontos de habilidade gastos voltam. Retorna true se mudou algo (quem chama salva).
function dropMismatchedSpirit(profile) {
  const s = SPIRITS[profile.spirit];
  if (!profile.spirit || (s && s.grimoire === baseOf(profile.grimoire))) return false;
  const { getAbility } = require('./abilities');
  const { learnCost } = require('./characters');
  for (const id of [...(profile.learned ?? [])]) {
    const a = getAbility(id);
    if (!a?.spirit) continue;
    for (let r = 1; r <= (profile.ranks?.[id] ?? 1); r++) profile.skillPoints = (profile.skillPoints ?? 0) + learnCost(a, r);
    profile.learned = profile.learned.filter(x => x !== id);
    delete profile.ranks?.[id];
  }
  delete profile.spirit;
  return true;
}

// O pergaminho só entra no inventário de quem pode usá-lo (um pergaminho de Vento não cai para quem não tem Vento)
const scrollAllowed = (profile, item) => !item.spirit || claimBlocker(profile, item.spirit) === null;

module.exports = { moveBonus, dropMismatchedSpirit, iconSize, SPIRITS, getSpirit, spiritOf, stageOf, stagesOf, strengthAt, strengthFor, bonusOf, claimBlocker, claim, scrollAllowed };
