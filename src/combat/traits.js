// Traços: qualidades do personagem, sorteadas uma vez (/traco) e trocadas só com spin (/spintraco). Valem com qualquer
// grimório e linhagem. Cada um dá as mesmas vantagens (`perks`) das linhagens (tabela PERKS em lineages.js, mais `hpMax`
// e `energyMax`), que se somam às da linhagem. Os números são um primeiro chute: entram no balanceamento geral.
const fs = require('fs');
const path = require('path');

const RARITIES = {
  comum: { name: 'Comum', chance: 65 },
  raro: { name: 'Rara', chance: 22 },
  epico: { name: 'Épica', chance: 9.5 },
  lendario: { name: 'Lendária', chance: 3 },
  mitico: { name: 'Mítica', chance: 0.5 },
};

const T = (id, name, rarity, flavor, perks, effects) => ({ id, name, rarity, flavor, perks, effects });

const LIST = [
  // ---- Comuns ----
  T('corpo_treinado', 'Corpo Treinado', 'comum', 'Treino de todo dia, com ou sem magia.', { hpMax: 0.06 }, ['+6% de vida máxima']),
  T('folego', 'Fôlego Inesgotável', 'comum', 'Ainda está de pé quando os outros já caíram.', { energyMax: 0.08 }, ['+8% de energia máxima']),
  T('reserva_mana', 'Reserva de Mana', 'comum', 'Nasceu com um pouco mais de mana que o normal.', { manaMax: 0.08 }, ['+8% de mana máxima']),
  T('pes_ligeiros', 'Pés Ligeiros', 'comum', 'Quem cresceu correndo sabe sair da frente.', { dodge: 0.04 }, ['+4% de chance de esquiva']),
  T('casca_grossa', 'Casca Grossa', 'comum', 'Já apanhou tanto que aprendeu a aguentar.', { damageResist: 0.03 }, ['Recebe 3% menos dano']),
  T('mira_afiada', 'Mira Afiada', 'comum', 'Não desperdiça magia atirando para o lado.', { attackDodge: 0.06 }, ['Seus ataques são 6% mais difíceis de esquivar']),
  // ---- Raras ----
  T('nunca_desistir', 'Nunca Desistir', 'raro', '"Não desistir é a minha magia!"', { lowHp: 0.1 }, ['Com menos da metade da vida, magias causam 10% a mais de dano']),
  T('controle_mana', 'Controle de Mana', 'raro', 'Gasta só a mana que o golpe precisa.', { manaCut: 0.08 }, ['Magias custam 8% menos mana']),
  T('guardiao', 'Espírito de Guardião', 'raro', 'Um cavaleiro mágico protege quem está atrás.', { blockBonus: 0.1 }, ['Bloqueios absorvem 10% a mais']),
  T('instinto', 'Instinto de Batalha', 'raro', 'De perto, o corpo age antes da cabeça.', { close: 0.08 }, ['+8% de dano em alvos a até 2 casas']),
  T('maos_curadoras', 'Mãos Curadoras', 'raro', 'A mana dele fecha feridas com facilidade.', { healPower: 0.1 }, ['Curas 10% mais fortes']),
  // ---- Épicas ----
  T('superar_limites', 'Superar os Limites', 'epico', '"Supere os seus limites. Aqui e agora."', { lowHp: 0.12, damageResist: 0.03 },
    ['Com menos da metade da vida, magias causam 12% a mais de dano', 'Recebe 3% menos dano']),
  T('leitura_ki', 'Leitura de Ki', 'epico', 'Sente a presença do inimigo antes do golpe, como no País do Sol.', { dodge: 0.08, attackDodge: 0.06 },
    ['+8% de chance de esquiva', 'Seus ataques são 6% mais difíceis de esquivar']),
  T('sede_batalha', 'Sede de Batalha', 'epico', 'Quanto mais forte a luta, mais vivo se sente.', { lifesteal: 0.08 }, ['Recupera como vida 8% do dano das magias']),
  T('caca_gigantes', 'Caçador de Gigantes', 'epico', 'Adversário maior só dá mais vontade de vencer.', { vsStronger: 0.1, piercePhysical: 0.1 },
    ['+10% de dano contra quem tem mais vida que você', 'Golpes físicos furam 10% do bloqueio']),
  T('prodigio', 'Prodígio', 'epico', 'Aprende num dia o que os outros levam um ano.', { spellPower: 0.06 }, ['Magias 6% mais fortes (dano, cura e defesa)']),
  // ---- Lendárias ----
  T('corta_magia', 'Corta-Magias', 'lendario', 'Uma vontade que atravessa qualquer feitiço.', { pierceMagic: 0.18, magicResist: 0.08 },
    ['Ataques mágicos furam 18% do bloqueio', 'Recebe 8% menos dano de magia']),
  T('amado_mana', 'Amado pela Mana', 'lendario', 'A mana do mundo vem até ele por conta própria.', { manaMax: 0.18, manaRegen: 0.02 },
    ['+18% de mana máxima', 'Recupera 2% da mana a cada turno']),
  T('vontade_inabalavel', 'Vontade Inabalável', 'lendario', 'Nem dor nem maldição dobram o seu coração.', { damageResist: 0.06, shortenEffects: 1 },
    ['Recebe 6% menos dano', 'Efeitos negativos em você duram 1 turno a menos']),
  T('furia_leoa', 'Fúria da Leoa', 'lendario', 'Criada na selva de mana, ataca sem recuar.', { damagePower: 0.1, close: 0.08 },
    ['Dano das magias 10% mais forte', '+8% de dano em alvos a até 2 casas']),
  T('conjuracao_veloz', 'Conjuração Veloz', 'lendario', 'A magia sai antes de o inimigo piscar.', { cooldownCut: 1, reactionCut: 0.1 },
    ['Recargas de 3 turnos ou mais caem 1 turno', 'Reações custam 10% menos mana']),
  // ---- Míticas ----
  T('zona_mana', 'Domínio da Zona de Mana', 'mitico', 'O ápice dos magos: a mana ao redor obedece.', { spellPower: 0.1, manaCut: 0.1 },
    ['Magias 10% mais fortes (dano, cura e defesa)', 'Magias custam 10% menos mana']),
  T('vontade_rei_mago', 'Vontade do Rei Mago', 'mitico', 'O sonho de quem vai proteger o reino inteiro.', { spellPower: 0.07, damageResist: 0.07, move: 1 },
    ['Magias 7% mais fortes (dano, cura e defesa)', 'Recebe 7% menos dano', '+1 casa de movimento']),
  T('abencoado_espiritos', 'Abençoado pelos Espíritos', 'mitico', 'Um espírito elemental escolheu ficar ao seu lado.', { spellPower: 0.08, manaRegen: 0.03 },
    ['Magias 8% mais fortes (dano, cura e defesa)', 'Recupera 3% da mana a cada turno']),
  T('filho_destino', 'Filho do Destino', 'mitico', 'A sorte do trevo parece andar sempre com ele.', { fate: 0.1, dodge: 0.06, damageResist: 0.05 },
    ['10% de chance de um golpe errar você', '+6% de chance de esquiva', 'Recebe 5% menos dano']),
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
