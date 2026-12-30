// Golpe especial de um inimigo de missão sem grimório (campos `especial*` da aba Inimigos): a staff escolhe nome, alcance,
// recarga, efeito e se pega em área. O dano sai da régua: quanto mais o golpe faz, menos ele bate (como nas masmorras).
const { EFFECTS } = require('../combat/effects');

const LIMITES = { alcance: [1, 5], recarga: [2, 6] };
// Chances e turnos no padrão das criaturas de masmorra
const EFEITOS = {
  sangramento: { turns: 2, chance: 0.35 },
  envenenado: { turns: 2, chance: 0.5 },
  queimadura: { turns: 2, chance: 0.45 },
  encharcado: { turns: 2, chance: 0.6 },
  lentidao: { turns: 1, chance: 0.5 },
  cegueira: { turns: 1, chance: 0.5 },
  preso: { turns: 1, chance: 0.5 },
  congelado: { turns: 1, chance: 0.4 },
  sonolento: { turns: 1, chance: 0.4 },
  atordoado: { turns: 1, chance: 0.3 },
};
const POR_TURNO = ['sangramento', 'envenenado', 'queimadura'];

// Para o Estúdio: [{ id, nome }]
const opcoes = () => [
  { id: 'empurrar', nome: '💨 Empurra 1 casa' },
  ...Object.entries(EFEITOS).map(([id, e]) => ({ id, nome: `${EFFECTS[id].emoji} ${EFFECTS[id].name} (${Math.round(e.chance * 100)}% de chance, ${e.turns} turno${e.turns > 1 ? 's' : ''})` })),
];

const temEspecial = def => def.especial === 'sim' && !def.grimorio;

function erros(i) {
  if (!temEspecial(i)) return [];
  const out = [];
  const nome = String(i.especialNome ?? '').trim();
  if (nome.length < 2 || nome.length > 40) out.push('golpe especial: o nome deve ter de 2 a 40 letras.');
  for (const [campo, valor] of [['alcance', i.especialAlcance], ['recarga', i.especialRecarga]]) {
    const [min, max] = LIMITES[campo];
    if (!Number.isInteger(valor) || valor < min || valor > max) out.push(`golpe especial: ${campo} de ${min} a ${max}.`);
  }
  const efeito = i.especialEfeito || '';
  if (efeito && efeito !== 'empurrar' && !Object.hasOwn(EFEITOS, efeito)) out.push(`golpe especial: o efeito "${efeito}" não existe.`);
  return out;
}

// Força em relação ao golpe comum (1): de perto e sem efeito bate mais; alcance, efeito e área tiram dano
const forca = def => (1.5 - 0.1 * (def.especialAlcance - 1) - (def.especialEfeito ? 0.2 : 0)) * (def.especialArea === 'sim' ? 0.85 : 1);

// A habilidade pronta para o motor de batalha. `faixa(força)` -> dano [min, max]; `vida`: a vida de um jogador do nível
function golpeEspecial(def, id, faixa, vida) {
  const e = EFEITOS[def.especialEfeito];
  return {
    id, name: def.especialNome.trim(), type: 'attack', range: def.especialAlcance, energyCost: 0, cooldown: def.especialRecarga, damage: faixa(forca(def)),
    ...(def.especialEfeito === 'empurrar' && { push: 1 }),
    ...(e && { applies: [{ effect: def.especialEfeito, ...e, ...(POR_TURNO.includes(def.especialEfeito) && { power: Math.max(1, Math.round(vida * 0.02)) }) }] }),
    ...(def.especialArea === 'sim' && { splash: { radius: 1, share: 0.6 } }),
  };
}

module.exports = { EFEITOS, LIMITES, opcoes, temEspecial, erros, forca, golpeEspecial };
