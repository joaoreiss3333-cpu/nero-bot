// Traços: qualidades do personagem, sorteadas uma vez (/traco) e trocadas só com spin (/spintraco). Valem com qualquer
// grimório e linhagem. Um traço pode aumentar atributos (`attrs`: % sobre os pontos que o jogador colocou) e/ou dar as
// mesmas vantagens (`perks`) das linhagens (tabela PERKS em lineages.js, mais `hpMax` e `energyMax`). Tudo soma com a
// linhagem. Os números são um primeiro chute: entram no balanceamento geral.
const fs = require('fs');
const path = require('path');
const { ATTRIBUTES, PHYSICAL_ATTRIBUTES, MAGIC_ATTRIBUTES } = require('./progression');

const RARITIES = {
  comum: { name: 'Comum', chance: 65 },
  raro: { name: 'Rara', chance: 22 },
  epico: { name: 'Épica', chance: 9.5 },
  lendario: { name: 'Lendária', chance: 3 },
  mitico: { name: 'Mítica', chance: 0.5 },
};

// Atalhos para os traços que aumentam vários atributos de uma vez
const each = (group, pct) => Object.fromEntries(Object.keys(group).map(k => [k, pct]));
const ALL = pct => each(ATTRIBUTES, pct);
const PHYSICAL = pct => each(PHYSICAL_ATTRIBUTES, pct);
const MAGIC = pct => each(MAGIC_ATTRIBUTES, pct);

// Os atributos de um traço em texto ("+8% de Força", "+10% em todos os atributos físicos"...)
function attrLines(attrs) {
  const entries = Object.entries(attrs);
  if (!entries.length) return [];
  const [, pct] = entries[0];
  const whole = group => entries.length === Object.keys(group).length && entries.every(([k, v]) => k in group && v === pct);
  if (whole(ATTRIBUTES)) return [`+${pct}% em todos os atributos`];
  if (whole(PHYSICAL_ATTRIBUTES)) return [`+${pct}% em todos os atributos físicos`];
  if (whole(MAGIC_ATTRIBUTES)) return [`+${pct}% em todos os atributos mágicos`];
  return entries.map(([k, v]) => `+${v}% de ${ATTRIBUTES[k]}`);
}

// `effects`: o texto das vantagens; as linhas dos atributos entram sozinhas na frente
const T = (id, name, rarity, flavor, attrs, perks = {}, effects = []) => ({ id, name, rarity, flavor, attrs, perks, effects: [...attrLines(attrs), ...effects] });

const LIST = [
  // ---- Comuns ----
  T('braco_ferro', 'Braço de Ferro', 'comum', 'Treino de todo dia, com ou sem magia.', { forca: 8 }),
  T('pes_ligeiros', 'Pés Ligeiros', 'comum', 'Quem cresceu correndo sabe sair da frente.', { destreza: 8 }),
  T('casca_grossa', 'Casca Grossa', 'comum', 'Já apanhou tanto que aprendeu a aguentar.', { resistencia: 8 }),
  T('rato_biblioteca', 'Rato de Biblioteca', 'comum', 'Leu mais grimórios do que viu batalhas.', { inteligencia: 8 }),
  T('mao_espadachim', 'Mão de Espadachim', 'comum', 'A lâmina parece uma extensão do braço.', { armasBrancas: 8 }),
  T('faz_tudo', 'Faz de Tudo', 'comum', 'Não é o melhor em nada, mas se vira em tudo.', ALL(3)),
  // ---- Raras ----
  T('explosao_mana', 'Explosão de Mana', 'raro', 'Solta a mana toda de uma vez.', { magiaAtaque: 10 }),
  T('guardiao', 'Espírito de Guardião', 'raro', 'Um cavaleiro mágico protege quem está atrás.', { magiaDefesa: 10 }),
  T('imaginacao_fertil', 'Imaginação Fértil', 'raro', 'Magia de criação começa na cabeça.', { magiaCriacao: 10 }),
  T('maos_curadoras', 'Mãos Curadoras', 'raro', 'A mana dele fecha feridas com facilidade.', { magiaCura: 10 }),
  T('corpo_mana', 'Corpo de Mana', 'raro', 'Reveste o corpo de mana sem pensar.', { magiaReforco: 10 }),
  T('amarras_firmes', 'Amarras Firmes', 'raro', 'O que ele prende não sai fácil.', { magiaRestricao: 10 }),
  T('palavra_amaldicoada', 'Palavra Amaldiçoada', 'raro', 'Onde a magia dele toca, demora a sarar.', { magiaMaldicao: 10 }),
  T('nunca_desistir', 'Nunca Desistir', 'raro', '"Não desistir é a minha magia!"', {}, { lowHp: 0.1 }, ['Com menos da metade da vida, magias causam 10% a mais de dano']),
  T('vigor', 'Vigor', 'raro', 'Ainda está de pé quando os outros já caíram.', {}, { hpMax: 0.07, energyMax: 0.08 }, ['+7% de vida máxima', '+8% de energia máxima']),
  // ---- Épicas ----
  T('leitura_ki', 'Leitura de Ki', 'epico', 'Sente a presença do inimigo antes do golpe, como no País do Sol.', { destreza: 12 }, { dodge: 0.06, attackDodge: 0.06 },
    ['+6% de chance de esquiva', 'Seus ataques são 6% mais difíceis de esquivar']),
  T('caca_gigantes', 'Caçador de Gigantes', 'epico', 'Adversário maior só dá mais vontade de vencer.', { forca: 12 }, { vsStronger: 0.1 },
    ['+10% de dano contra quem tem mais vida que você']),
  T('superar_limites', 'Superar os Limites', 'epico', '"Supere os seus limites. Aqui e agora."', { resistencia: 12 }, { lowHp: 0.1 },
    ['Com menos da metade da vida, magias causam 10% a mais de dano']),
  T('prodigio', 'Prodígio', 'epico', 'Aprende num dia o que os outros levam um ano.', { inteligencia: 12 }, { spellPower: 0.05 }, ['Magias 5% mais fortes (dano, cura e defesa)']),
  T('sede_batalha', 'Sede de Batalha', 'epico', 'Quanto mais forte a luta, mais vivo se sente.', { forca: 6, magiaAtaque: 6 }, { lifesteal: 0.08 },
    ['Recupera como vida 8% do dano das magias']),
  T('guerreiro_completo', 'Guerreiro Completo', 'epico', 'Corpo afiado em todos os sentidos.', PHYSICAL(7)),
  T('arcano_versatil', 'Arcano Versátil', 'epico', 'Nenhum tipo de magia é estranho para ele.', MAGIC(7)),
  // ---- Lendárias ----
  T('corta_magia', 'Corta-Magias', 'lendario', 'Uma vontade que atravessa qualquer feitiço.', { armasBrancas: 15 }, { pierceMagic: 0.15, magicResist: 0.06 },
    ['Ataques mágicos furam 15% do bloqueio', 'Recebe 6% menos dano de magia']),
  T('furia_leoa', 'Fúria da Leoa', 'lendario', 'Criada na selva de mana, ataca sem recuar.', { magiaAtaque: 15 }, { close: 0.08 },
    ['+8% de dano em alvos a até 2 casas']),
  T('vontade_inabalavel', 'Vontade Inabalável', 'lendario', 'Nem dor nem maldição dobram o seu coração.', { resistencia: 15 }, { damageResist: 0.04, shortenEffects: 1 },
    ['Recebe 4% menos dano', 'Efeitos negativos em você duram 1 turno a menos']),
  T('amado_mana', 'Amado pela Mana', 'lendario', 'A mana do mundo vem até ele por conta própria.', {}, { manaMax: 0.18, manaRegen: 0.02 },
    ['+18% de mana máxima', 'Recupera 2% da mana a cada turno']),
  T('conjuracao_veloz', 'Conjuração Veloz', 'lendario', 'A magia sai antes de o inimigo piscar.', {}, { cooldownCut: 1, reactionCut: 0.1 },
    ['Recargas de 3 turnos ou mais caem 1 turno', 'Reações custam 10% menos mana']),
  T('talento_nato', 'Talento Nato', 'lendario', 'Nasceu para ser cavaleiro mágico.', ALL(8)),
  // ---- Míticas ----
  T('zona_mana', 'Domínio da Zona de Mana', 'mitico', 'O ápice dos magos: a mana ao redor obedece.', MAGIC(12), { spellPower: 0.08, manaCut: 0.08 },
    ['Magias 8% mais fortes (dano, cura e defesa)', 'Magias custam 8% menos mana']),
  T('vontade_rei_mago', 'Vontade do Rei Mago', 'mitico', 'O sonho de quem vai proteger o reino inteiro.', ALL(10), { damageResist: 0.05, move: 1 },
    ['Recebe 5% menos dano', '+1 casa de movimento']),
  T('abencoado_espiritos', 'Abençoado pelos Espíritos', 'mitico', 'Um espírito elemental escolheu ficar ao seu lado.', { magiaAtaque: 12, magiaDefesa: 12, magiaCura: 12 },
    { spellPower: 0.08, manaRegen: 0.03 }, ['Magias 8% mais fortes (dano, cura e defesa)', 'Recupera 3% da mana a cada turno']),
  T('filho_destino', 'Filho do Destino', 'mitico', 'A sorte do trevo parece andar sempre com ele.', { destreza: 15, resistencia: 15 }, { fate: 0.1, dodge: 0.06, hpMax: 0.1 },
    ['10% de chance de um golpe errar você', '+6% de chance de esquiva', '+10% de vida máxima']),
];

const traits = Object.fromEntries(LIST.map(t => [t.id, t]));
const getTrait = id => traits[id];
const traitOf = holder => traits[holder?.trait];

// Ícone desenhado de um traço (null enquanto o arquivo não existir)
const ICON_DIR = path.join(__dirname, '..', '..', 'site', 'img', 'tracos');
const iconPath = id => {
  const file = path.join(ICON_DIR, `${id}.png`);
  return fs.existsSync(file) ? file : null;
};

// Sorteio: a raridade pela chance dela; dentro da raridade, todos iguais. `exclude`: o spin nunca devolve o mesmo traço.
function rollTrait(exclude) {
  let roll = Math.random() * Object.values(RARITIES).reduce((sum, r) => sum + r.chance, 0);
  const rarity = Object.keys(RARITIES).find(id => (roll -= RARITIES[id].chance) < 0) ?? 'comum';
  const pool = LIST.filter(t => t.rarity === rarity && t.id !== exclude);
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : rollTrait(exclude);
}

const chanceText = rarity => `${String(RARITIES[rarity].chance).replace('.', ',')}%`;

module.exports = { RARITIES, traits, getTrait, traitOf, iconPath, rollTrait, chanceText };
