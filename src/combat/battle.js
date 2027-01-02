const C = require('./config');
const { gridSizeFor, MOVES_PER_TURN, ENERGY_REGEN_PER_TURN } = C;
const { samePos, distance, DIRECTIONS } = require('./grid');
const { getAbility, resolveAbility } = require('./abilities');
const { getKit, getRanks, getCombatStats } = require('./characters');
const fx = require('./effects');
const { rarityScale: abilityScale, scaleOf, attributeBonus, powerOf, rollPower } = require('./clovers');
const lineage = require('./lineages');
const terreno = require('./terreno');

const battles = new Map(); // channelId -> batalha

// Todo turno começa pela movimentação (phase 'move') e depois passa para as ações (phase 'action'),
// quando ataque e ação bônus ficam liberados e o movimento fecha.
// queuedAttack: ataque preparado, resolvido só quando o atacante encerra o turno
const movesFor = player => {
  const mods = fx.getMods(player);
  return mods.noMove ? 0 : Math.max(0, MOVES_PER_TURN + mods.moveDelta + require('./spirits').moveBonus(player)); // o espírito (Salamandra grande) dá casas a mais
};

const newTurn = player => ({
  phase: 'move', movesLeft: movesFor(player), movesMax: movesFor(player), attacked: false, bonusUsed: false, queuedAttack: null,
});

// Os números do personagem (vida, mana, energia, atributos) vêm da ficha no momento em que a batalha começa
function newPlayer(user, team) {
  const stats = user.npc ? user.stats : getCombatStats(user.id); // npc: criatura do bot (caçada e masmorras), com os números prontos
  const player = {
    id: user.id,
    name: user.name,
    team, // 0 ou 1: quem é do mesmo time luta junto
    avatarUrl: user.avatarUrl,
    level: stats.level,
    attrs: stats.attrs,
    maxHp: stats.maxHp,
    maxMana: stats.maxMana,
    maxEnergy: stats.maxEnergy,
    hp: stats.maxHp,
    mana: stats.maxMana,
    energy: stats.maxEnergy,
    pos: null, // definida na fase de posicionamento
    spiritStage: stats.spiritStage, // estágio de crescimento do espírito (spirits.js)
    demon: stats.demon, // poder demoníaco (demons.js)
    spirit: stats.spirit, // espírito elemental (spirits.js): fortalece as magias do grimório do elemento
    grimoire: stats.grimoire, // as folhas (trevos) só fortalecem as magias deste grimório (clovers.js)
    lineage: stats.lineage, // vantagens e afinidade (lineages.js); os atributos dela já vêm somados em `attrs`
    trait: stats.trait, // vantagens do traço (traits.js)
    clovers: stats.clovers,
    npc: !!user.npc, // criatura controlada pelo bot (hunt.js, dungeon/)
    custom: user.custom, // golpes próprios da criatura (id -> habilidade), fora do catálogo
    abilities: user.npc ? user.abilities : [...getKit(user.id), ...stats.itemAbilities],
    gear: stats.gear ?? {}, // bônus dos itens equipados (equipment.js)
    ranks: user.npc ? user.ranks ?? {} : getRanks(user.id), // id da magia -> rank (ver resolveAbility)
    speed: stats.speed,
    effects: {}, // debuffs genéricos (ver effects.js)
    actives: {}, // magias ativas: o que uma magia deixou ligado nele (ver effects.js)
    cooldowns: {}, // id da habilidade -> turnos seus que faltam para poder usar de novo
    hpHistory: [stats.maxHp], // vida no início dos seus últimos turnos (usado para voltar no tempo)
  };
  // Inimigo grande (missões): ocupa N×N casas. Toda posição dada a ele leva o tamanho junto, e as contas de grid.js o respeitam
  if (user.size > 1) {
    let pos = null;
    player.size = user.size;
    Object.defineProperty(player, 'pos', { enumerable: true, get: () => pos, set: p => { pos = p && { col: p.col, row: p.row, size: player.size }; } });
  }
  return player;
}

const rand = ([min, max]) => min + Math.floor(Math.random() * (max - min + 1));

// Dano de um ataque: (valor sorteado + atributo × peso da magia) × raridade, trevos e linhagem (clovers.js)
const attackDamage = (attacker, attack) => rollPower(attacker, attack, attack.damage);

// Sifão Mágico: parte do dano de magia sofrido volta como mana. Retorna a linha do log ou ''.
function siphon(defender, ability, damage) {
  if (!(ability.magic || ability.grimoire) || damage <= 0 || defender.hp <= 0) return '';
  const mana = Math.min(defender.maxMana - defender.mana, fx.chanceRound(damage * (defender.gear?.siphon ?? 0)));
  if (mana <= 0) return '';
  defender.mana += mana;
  return `🌐 O Sifão Mágico transformou parte do golpe em **${mana}** de mana para ${defender.name}.`;
}

// Destreza na esquiva: rende cada vez menos (bônus máximo × D / (D + metade)), nunca passa do máximo
const dexterityDodge = p => {
  const d = p.attrs?.destreza ?? 0;
  return C.DEXTERITY_DODGE_MAX * d / (d + C.DEXTERITY_DODGE_HALF);
};
const { bodyResist } = fx;

// Maior velocidade começa; se empatar, sorteia entre os mais rápidos
function whoStarts(players) {
  const top = Math.max(...players.map(p => p.speed));
  const fastest = players.flatMap((p, i) => (p.speed === top ? [i] : []));
  return fastest[Math.floor(Math.random() * fastest.length)];
}

// teamA / teamB: listas de { id, name, avatarUrl } (uma party inteira ou um jogador sozinho). Os turnos alternam entre os times.
// O tamanho do mapa cresce com o número de jogadores.
function createBattle(channelId, teamA, teamB) {
  const players = [];
  for (let i = 0; i < Math.max(teamA.length, teamB.length); i++) {
    if (teamA[i]) players.push(newPlayer(teamA[i], 0));
    if (teamB[i]) players.push(newPlayer(teamB[i], 1));
  }
  const { cols, rows } = gridSizeFor(players.length);
  const battle = {
    channelId,
    players,
    cols,
    rows,
    phase: 'placement', // 'placement' (escolha dos setores iniciais) -> 'combat'
    current: whoStarts(players),
    round: 1,
    turn: null, // criado logo abaixo, depois de saber quem começa
    message: null, // mensagem do painel atual
    summons: [], // clones invocados (ver summonClones): ocupam casas no mapa e atacam sozinhos no fim do turno do dono
    pending: null, // ataque aguardando a reação do defensor
    over: false,
  };
  battle.turn = newTurn(players[battle.current]);
  battles.set(channelId, battle);
  return battle;
}

const getBattle = channelId => battles.get(channelId);
// A batalha em que o jogador está (o terreno usa para saber a casa dele), ou undefined
const battleOf = player => [...battles.values()].find(b => b.players.includes(player));

function endBattle(battle) {
  battle.over = true;
  clearTimeout(battle.idleTimer);
  if (battle.pending) clearTimeout(battle.pending.timer);
  battle.pending = null;
  battles.delete(battle.channelId);
}

const currentPlayer = b => b.players[b.current];
const isAlive = p => p.hp > 0;
const enemiesOf = (b, player) => b.players.filter(p => p.team !== player.team && isAlive(p) && fx.canReach(player, p));
const alliesOf = (b, player) => b.players.filter(p => p.team === player.team && p !== player && isAlive(p));
const findPlayer = (b, id) => b.players.find(p => p.id === id);

// O jogador está em alguma batalha, em qualquer canal? (o site usa para bloquear compras no meio da luta)
const inAnyBattle = userId => [...battles.values()].some(b => findPlayer(b, userId));

// Time vencedor (0 ou 1) quando só um time tem gente de pé; null se a luta continua
function winnerTeam(battle) {
  const teams = new Set(battle.players.filter(isAlive).map(p => p.team));
  return teams.size === 1 ? [...teams][0] : null;
}

const victoryText = (battle, team) => {
  const names = battle.players.filter(p => p.team === team).map(p => `**${p.name}**`);
  return `🏆 ${names.join(' e ')} ${names.length > 1 ? 'venceram' : 'venceu'} a batalha!`;
};

// Quem caiu desde a última vez: avisa e tira os clones deles do mapa. Retorna as linhas do log.
function collectFallen(battle) {
  const lines = [];
  for (const p of battle.players) {
    if (p.hp > 0 || p.fallen) continue;
    p.fallen = true;
    lines.push(...endDuel(battle, p)); // a corrente se desfaz quando um dos dois cai
    lines.push(`☠️ **${p.name}** foi derrotado!`);
    if (battle.dungeon && p.npc) lines.push(require('../dungeon/run').killLine(battle, p)); // mostra o XP que a criatura rendeu
  }
  battle.summons = (battle.summons ?? []).filter(s => battle.players.find(p => p.id === s.ownerId)?.hp > 0);
  return lines;
}

// Habilidades do jogador de um tipo ('attack' | 'bonus' | 'reaction')
// A habilidade `id` no rank do jogador (undefined se não existir)
// Magias copiadas pela Magia de Cópia: valem só enquanto a Magia Copiada estiver ativa
const copiedOf = player => (fx.hasActive(player, 'magia_copiada') ? player.copied ?? {} : {});

// Ids de tudo que o jogador pode usar agora: o kit dele + as magias copiadas
// + a ação bônus Subir, quando o mapa tem árvore, telhado ou pedra (terreno.js)
const ownedIds = player => [
  ...player.abilities, ...Object.keys(copiedOf(player)).filter(id => !player.abilities.includes(id)),
  ...(!player.npc && terreno.temOndeSubir(battleOf(player)) ? [terreno.SUBIR.id] : []),
];

// A habilidade no rank do jogador, já com o que a linhagem dele muda (custo, recarga, alcance...)
function abilityOf(player, id) {
  return lineage.adaptAbility(player, rankedAbility(player, id));
}

// Uma magia copiada usa o rank da cópia e nunca escala acima de um grimório épico (copiar um mítico rende menos que o original)
function rankedAbility(player, id) {
  if (player.custom?.[id]) return player.custom[id];
  if (id === terreno.SUBIR.id) return terreno.SUBIR;
  const copy = copiedOf(player)[id];
  if (copy && !player.abilities.includes(id)) {
    const base = getAbility(id);
    return base && { ...resolveAbility(base, copy.rank), attributeScale: Math.min(abilityScale(base), C.RARITY_SCALE.epico), copied: true };
  }
  return resolveAbility(getAbility(id), player.ranks?.[id] ?? 1);
}

const abilitiesOf = (player, type) =>
  ownedIds(player).map(id => abilityOf(player, id)).filter(a => a && a.type === type);

// Magias gastam mana (manaCost); o resto gasta energia (energyCost, que efeitos como Sufocamento encarecem)
const resourceOf = ability => (ability.manaCost !== undefined ? 'mana' : 'energy');
const resourceLabel = ability => (resourceOf(ability) === 'mana' ? 'mana' : 'energia');
const abilityCost = (player, ability) => (resourceOf(ability) === 'mana'
  ? Math.ceil(ability.manaCost * (1 - (player.gear?.manaDiscount ?? 0)))
  : Math.ceil(ability.energyCost * fx.getMods(player).energyCostMult));
const canAfford = (player, ability) => player[resourceOf(ability)] >= abilityCost(player, ability);
// Desconta o custo do recurso certo e retorna quanto foi gasto
function spend(player, ability) {
  const cost = abilityCost(player, ability);
  const res = resourceOf(ability);
  player[res] = Math.max(0, player[res] - cost);
  // `hpCost` (Apocalypra Astrauza): a magia também consome essa fração da vida máxima (nunca mata: sobra 1)
  if (ability.hpCost) player.hp = Math.max(1, player.hp - hpCostOf(player, ability));
  return cost;
}

// Vida que uma magia com `hpCost` tira de quem a usa
const hpCostOf = (player, ability) => Math.round(player.maxHp * (ability.hpCost ?? 0));

// Motivo pelo qual o jogador não pode usar essa reação agora (ou null se pode)
function reactionBlock(player, reaction, attack) {
  const mods = fx.getMods(player);
  if (mods.noReact) return 'não consegue reagir';
  if (mods.noMagic && reaction.magic) return 'está Selado e não consegue usar magias';
  if (reaction.onlyVsMagic && attack && !attack.magic) return 'só pode usar isso contra magia';
  if (reaction.onlyVsElement && attack && attack.element !== reaction.onlyVsElement) return `só pode usar isso contra magia de ${reaction.onlyVsElement}`; // ex: Dissolver só derrete gelo
  if (mods.noDodge && reaction.kind === 'dodge') return 'não consegue esquivar';
  if (reaction.notVsArea && attack && (attack.wide ?? require('./aim').isWide(attack))) return 'não consegue sair de um golpe em área só no reflexo'; // a Esquiva comum
  if (player.cooldowns?.[reaction.id] > 0) return 'está com essa reação em recarga';
  if (reaction.requiresActive && !fx.hasActive(player, reaction.requiresActive)) return `precisa de ${getAbility(reaction.requiresActive)?.name ?? 'outra magia'} ativo`; // ex: defesas dos Sonhos só dentro do Mundo do Glamour
  if (!canAfford(player, reaction)) return 'sem recurso';
  return null;
}

// Reações de bloqueio que aliados do defensor podem usar para protegê-lo (`guardsAllies`: alcance até o aliado atacado).
// Retorna [{ guardian, reaction }] só com as que dá para usar agora.
function guardOptions(battle, defender, attack) {
  const options = [];
  for (const guardian of battle.players) {
    if (guardian === defender || guardian.team !== defender.team || guardian.hp <= 0 || !guardian.pos || !defender.pos || !fx.canReach(guardian, defender)) continue;
    for (const reaction of abilitiesOf(guardian, 'reaction')) {
      if (!reaction.guardsAllies || distance(guardian.pos, defender.pos) > reaction.guardsAllies) continue;
      if (!reactionBlock(guardian, reaction, attack)) options.push({ guardian, reaction });
    }
  }
  return options;
}

// Depois de um efeito novo no meio do turno (ex: Lentidão), o movimento que sobrou nunca passa do permitido
const clampMoves = (battle, player) => {
  if (currentPlayer(battle) === player) battle.turn.movesLeft = Math.min(battle.turn.movesLeft, movesFor(player));
};

// A linha do meio divide o mapa no posicionamento: o time 0 começa na esquerda e o time 1 na direita.
// Retorna as colunas de um time, ex: { from: 0, to: 4, name: 'esquerdo', letters: 'A-E' }
function sideOf(battle, team) {
  const half = battle.cols / 2; // o número de colunas é sempre par (gridSizeFor)
  const [from, to] = team === 0 ? [0, half - 1] : [half, battle.cols - 1];
  return { from, to, name: team === 0 ? 'esquerdo' : 'direito', letters: `${C.COLUMN_LETTERS[from]}-${C.COLUMN_LETTERS[to]}` };
}

// Escolhe o setor inicial, só no lado do próprio time. Pode ser trocado até todos escolherem.
function placePlayer(battle, player, pos) {
  const side = sideOf(battle, player.team);
  if (pos.col < side.from || pos.col > side.to) {
    return { error: `Esse setor fica do lado do oponente. O seu é o lado **${side.name}** (colunas ${side.letters}).` };
  }
  if (battle.players.some(p => p !== player && p.pos && samePos(p.pos, pos))) {
    return { error: 'Esse setor não está disponível. Escolha outro.' };
  }
  if (terreno.bloqueado(battle, pos)) return { error: 'Esse setor tem uma construção, pedra ou abismo. Escolha outro.' };
  player.pos = pos;
  return { pos };
}

const allPlaced = battle => battle.players.every(p => p.pos);

// Retorna { dest } se o passo for válido, ou { error }
function checkStep(battle, player, dir) {
  const { dc, dr } = DIRECTIONS[dir];
  const dest = { ...player.pos, col: player.pos.col + dc, row: player.pos.row + dr };
  if (fx.getMods(player).noMove) return { error: 'Você está imobilizado e não pode se mover.' };
  if (battle.turn.phase !== 'move') return { error: 'A fase de movimento já acabou neste turno.' };
  if (battle.turn.movesLeft < 1) return { error: 'Você não tem mais movimento neste turno.' };
  if (!inBounds(battle, dest)) {
    return { error: 'Você não pode sair do mapa.' };
  }
  if (isOccupied(battle, dest, player)) return { error: 'Essa casa está ocupada.' };
  const blocked = terreno.motivoPasso(battle, player, dest); // estruturas, abismo e casas que custam mais
  if (blocked) return { error: blocked };
  return { dest };
}

// Casas que uma invocação ocupa: `size` N = um quadrado N×N a partir de `pos` (canto de cima à esquerda). Clones têm tamanho 1.
function footprint(summon) {
  const n = summon.size ?? 1;
  const cells = [];
  for (let dc = 0; dc < n; dc++) for (let dr = 0; dr < n; dr++) cells.push({ col: summon.pos.col + dc, row: summon.pos.row + dr });
  return cells;
}
// Menor distância entre as casas de uma invocação e uma posição (uma invocação grande alcança pelo lado mais próximo)
const summonDistance = (summon, pos) => Math.min(...footprint(summon).map(c => distance(c, pos)));

// A casa tem um jogador ou uma invocação? `except` é quem está perguntando (não conta contra si mesmo)
const isOccupied = (battle, pos, except) =>
  battle.players.some(p => p !== except && p.hp > 0 && p.pos && samePos(p.pos, pos))
  || (battle.summons ?? []).some(s => s !== except && footprint(s).some(c => samePos(c, pos)));

const inBounds = (battle, { col, row, size = 1 }) => col >= 0 && col + size <= battle.cols && row >= 0 && row + size <= battle.rows;
// Uma invocação de tamanho `size` cabe com o canto em `pos`? (dentro do mapa e sem ninguém nas casas, fora ela mesma)
const fits = (battle, pos, size, self) => footprint({ pos, size }).every(c => inBounds(battle, c) && !isOccupied(battle, c, self) && !terreno.bloqueado(battle, c));

// Planeja o teleporte de uma ação bônus (`teleport: 'self' | 'enemy'`): o destino é N casas numa direção (o mapa não mostra
// coordenadas no combate). Retorna { dest } (ou {} se a habilidade não teleporta) ou { error }.
// Uma ação bônus precisa de alvo inimigo se tiver alcance de alvo, teleportar o inimigo, empurrar ou aplicar efeito nele
const needsTarget = ability => (!ability.area || ability.area.atTarget) && (ability.type === 'attack' || ability.targetRange !== undefined || ability.teleport === 'enemy'
  || !!ability.push || !!ability.pull || (ability.applies ?? []).some(a => a.to === 'enemy'));

function planBonus(battle, me, ability, dir, steps, foe) {
  const reach = ability.targetRange + terreno.alcanceExtra(me, ability.targetRange); // no alto, alcança mais
  if (ability.targetRange !== undefined && distance(me.pos, foe.pos) > reach) {
    return { error: `Alvo fora de alcance: **${ability.name}** alcança ${reach} casas (sem diagonal).` };
  }
  if ((ability.active?.mods?.moveDelta ?? 0) > 0 && fx.getMods(me).noMove) return { error: `Você está imobilizado: **${ability.name}** não tira você do lugar.` };
  // Invocação em lugar escolhido (`summon.placed`): com direção e casas, a criatura nasce ali; sem eles, perto de você
  if (ability.summon?.placed) {
    if (!dir || !steps) return {};
    if (steps > ability.destRange) return { error: `**${ability.name}** alcança no máximo ${ability.destRange} casas.` };
    const { dc, dr } = DIRECTIONS[dir];
    const dest = { col: me.pos.col + dc * steps, row: me.pos.row + dr * steps };
    if (!fits(battle, dest, ability.summon.size ?? 1, null)) return { error: `Não cabe **${ability.summon.label}** ali: fica fora do mapa ou tem alguém no caminho.` };
    return { dest };
  }
  if (!ability.teleport) return {};
  const who = ability.teleport === 'self' ? me : foe; // 'ally' (Bolha Onírica): quem viaja é o alvo, você ou um aliado
  if (ability.teleport === 'self' && fx.getMods(me).noMove) return { error: 'Você está imobilizado: nem um portal tira você daqui.' };
  if (ability.teleport === 'ally' && fx.getMods(who).noMove) return { error: `${who === me ? 'Você está imobilizado' : `${who.name} está imobilizado`}: a bolha não consegue levantar voo.` };
  if (!dir || !steps) return { error: `**${ability.name}** precisa de uma direção e um número de casas (até ${ability.destRange}) para saber para onde levar ${ability.teleport === 'self' || who === me ? 'você' : 'o alvo'}.` };
  if (steps > ability.destRange) return { error: `**${ability.name}** leva no máximo ${ability.destRange} casas.` };
  const { dc, dr } = DIRECTIONS[dir];
  const dest = { ...who.pos, col: who.pos.col + dc * steps, row: who.pos.row + dr * steps };
  if (!inBounds(battle, dest)) return { error: 'Esse destino fica fora do mapa.' };
  if (isOccupied(battle, dest, who)) return { error: 'Essa casa está ocupada.' };
  if (terreno.bloqueado(battle, dest)) return { error: 'Esse destino tem uma construção, pedra ou abismo.' };
  return { dest };
}

// Casas livres do mapa, da mais próxima de `from` para a mais distante (se `except` é grande, onde ele inteiro cabe)
function freeCellsNear(battle, from, except) {
  const cells = [];
  for (let col = 0; col < battle.cols; col++) {
    for (let row = 0; row < battle.rows; row++) {
      const pos = except?.size > 1 ? { col, row, size: except.size } : { col, row };
      if (inBounds(battle, pos) && !isOccupied(battle, pos, except) && !terreno.bloqueado(battle, pos)) cells.push(pos);
    }
  }
  return cells.sort((a, b) => distance(a, from) - distance(b, from));
}

// Invoca as criaturas de `owner` nas casas livres mais próximas. Elas têm vida (`hp`) e ficam até serem destruídas.
// Invocar de novo com a mesma magia troca as antigas pelas novas (vida cheia); as de outras magias continuam.
// `linkedActive`: magia ativa ({ id, name, emoji, mods }) que o dono mantém enquanto alguma dessas criaturas estiver viva (ex: Duplicata Real).
// `at`: casa escolhida para a invocação nascer (`summon.placed`); sem ela, nasce perto do dono.
// Outros campos da invocação: `cleave` (o ataque pega todos os inimigos colados nela), `armor` (fração do dano que ela não sofre),
// `remains` (do que ela se desfaz ao ser destruída, ex: 'areia').
function summonClones(battle, owner, ability, at = null) {
  const { count, damage, share, label, size = 1, push, look, emoji, icon, linkedActive, applies, cleave, armor, remains, decoy, decoyTeam, idle, onlyWhile } = ability.summon;
  // Magia de Criação do dono: invocações mais resistentes (o dano delas já cresce pelo atributo da magia, via `bonus`)
  const mult = scaleOf(owner, ability) * powerOf(owner, ability, 'damage'); // raridade, folhas e linhagem do dono
  const extra = owner.gear?.summonPct ?? 0; // itens que fortalecem as invocações
  const hp = Math.max(1, Math.round(ability.summon.hp * (ability.summon.hp <= 1 ? 1 : (1 + (owner.attrs?.magiaCriacao ?? 0) * C.SPELL_PART_BONUS.creationHpPerPoint) * mult * (1 + extra)))); // as ilusões (1 de vida) somem com qualquer golpe
  battle.summons = battle.summons.filter(s => !(s.ownerId === owner.id && s.source === ability.id));
  // Cantos livres mais perto do dono (ou da casa escolhida) onde a invocação inteira cabe, sem uma encostar na outra
  const cells = [];
  for (const c of freeCellsNear(battle, at ?? owner.pos, null)) {
    if (cells.length >= count) break;
    const fp = footprint({ pos: c, size });
    if (fits(battle, c, size, null) && !cells.some(q => footprint({ pos: q, size }).some(a => fp.some(b => samePos(a, b))))) cells.push(c);
  }
  for (const pos of cells) {
    battle.summons.push({
      id: `s${battle.summonSeq = (battle.summonSeq ?? 0) + 1}`, source: ability.id, hp, maxHp: hp, linkedActive: linkedActive?.id,
      ownerId: owner.id, name: `${label ?? 'Clone'} de ${owner.name}`, pos, damage, size, push, look, emoji, icon, applies, cleave, armor, remains, decoy, decoyTeam, idle, onlyWhile,
      bonus: attributeBonus(owner, ability) * share * C.SPELL_PART_BONUS.summonDamage, mult,
      itemPct: fx.itemPct(owner, ability, 'damage') + extra,
    });
  }
  if (linkedActive && cells.length) fx.setActive(owner, { ...linkedActive, turns: Infinity });
  return [ability.summon.text?.(owner, cells.length, hp) ?? `👥 ${owner.name} fez ${cells.length} figura(s) brotarem do chão, com ${hp} de vida cada. Elas atacam sozinhas até serem destruídas.`];
}

// Tira uma invocação do mapa. Se era a última que mantinha a magia ativa ligada (linkedActive) do dono, ela acaba junto.
function destroySummon(battle, summon) {
  battle.summons = battle.summons.filter(s => s !== summon);
  const owner = battle.players.find(p => p.id === summon.ownerId);
  if (owner && summon.linkedActive && !battle.summons.some(s => s.ownerId === owner.id && s.linkedActive === summon.linkedActive)) {
    fx.removeActive(owner, summon.linkedActive);
  }
  if (summon.look === 'ovelha') return `🐏 A ${summon.name} foi destruída e se desfez em algodão.`;
  return summon.remains ? `💥 ${summon.name} foi destruído e se desfez em ${summon.remains}.` : `💥 ${summon.name} foi destruído.`;
}

// Clones-isca (`summon.decoy`, Meus Belos Clones): quando o dono é alvo de um ataque, cada clone vivo dá `decoy` de chance
// (até 50% no total) de o golpe acertar um deles no lugar. Retorna o clone atingido, ou null.
// `decoyTeam` (Bonecos de Fios): a isca atrai ataques contra qualquer aliado do dono, não só contra ele.
function decoyFor(battle, defender) {
  const teamOf = id => battle.players.find(p => p.id === id)?.team;
  const decoys = (battle.summons ?? []).filter(s => s.decoy
    && (s.ownerId === defender.id || (s.decoyTeam && teamOf(s.ownerId) === defender.team)));
  if (!decoys.length) return null;
  const chance = Math.min(0.5, decoys.reduce((sum, s) => sum + s.decoy, 0));
  return Math.random() < chance ? decoys[Math.floor(Math.random() * decoys.length)] : null;
}

// Dano que uma invocação realmente sofre: a armadura (`armor`) tira uma parte
const summonTakes = (summon, damage) => Math.max(1, Math.round(damage * (1 - (summon.armor ?? 0))));

// Invocações inimigas de `player` (as que ele pode atacar)
const enemySummons = (battle, player) => (battle.summons ?? []).filter(s => {
  const owner = battle.players.find(p => p.id === s.ownerId);
  return !owner || (owner.team !== player.team && fx.canReach(player, owner));
});

// Tira `damage` da vida de uma invocação atingida de raspão (área ou respingo). Retorna as linhas do log.
function damageSummon(battle, summon, damage) {
  damage = summonTakes(summon, damage);
  summon.hp = Math.max(0, summon.hp - damage);
  return [`💢 ${summon.name} também foi atingido (**${damage}** de dano).`, summon.hp > 0 ? `❤️ ${summon.name}: ${summon.hp}/${summon.maxHp} de vida.` : destroySummon(battle, summon)];
}

// Respingo (`splash`) ao redor de `center`: os outros inimigos e as invocações inimigas perto levam `share` do dano bruto.
// `skip` é o alvo principal (não leva duas vezes).
function splashAround(battle, attacker, attack, center, raw, skip) {
  const lines = [];
  for (const other of enemiesOf(battle, attacker).filter(p => p !== skip && distance(p.pos, center) <= attack.splash.radius)) {
    const splashDmg = Math.max(1, Math.round(raw * attack.splash.share * (1 - Math.min(C.DAMAGE_RESIST_CAP, fx.getMods(other).damageResist + (attack.magic ? fx.getMods(other).magicResist : 0) + bodyResist(other)))));
    other.hp = Math.max(0, other.hp - splashDmg);
    lines.push(`💢 ${other.name} também foi atingido (**${splashDmg}** de dano).`, ...fx.onHit(other, attack.element, attack));
    // `splashApplies` (ex: nuvem de veneno): quem leva o respingo também sofre os efeitos do golpe no alvo
    if (attack.splashApplies) lines.push(...fx.applyAbilityEffects({ ...attack, applies: (attack.applies ?? []).filter(e => e.to !== 'self') }, attacker, other));
  }
  for (const s of enemySummons(battle, attacker).filter(x => x !== skip && summonDistance(x, center) <= attack.splash.radius)) {
    lines.push(...damageSummon(battle, s, Math.max(1, Math.round(raw * attack.splash.share))));
  }
  return lines;
}

// Um ataque acerta uma invocação: ela não reage nem tem resistências; o dano é o do golpe (com crítico) e sai da vida dela.
// O respingo do golpe pega quem estiver perto dela (a partir da casa dela mais perto do atacante).
function hitSummon(battle, attacker, summon, attack) {
  let raw = attackDamage(attacker, attack) + fx.getMods(attacker).damageBonus;
  const crit = Math.random() < C.CRIT_CHANCE_BASE + fx.getMods(attacker).critChance;
  if (crit) raw *= C.CRIT_MULTIPLIER;
  raw *= attack.share ?? 1;
  const damage = summonTakes(summon, raw);
  const center = footprint(summon).sort((a, b) => distance(a, attacker.pos) - distance(b, attacker.pos))[0];
  summon.hp = Math.max(0, summon.hp - damage);
  let log = `${attacker.name} usou **${attack.name}** em ${summon.name} (${damage} de dano).`;
  if (crit) log += `\n💥 **Golpe crítico!**`;
  if (summon.armor) log += `\n🛡️ A armadura de ${summon.name} segurou parte do golpe.`;
  log += summon.hp > 0 ? `\n❤️ ${summon.name} ficou com ${summon.hp}/${summon.maxHp} de vida.` : `\n${destroySummon(battle, summon)}`;
  if (attack.splash) {
    const lines = splashAround(battle, attacker, attack, center, raw, summon);
    if (lines.length) log += `\n${lines.join('\n')}`;
  }
  return log;
}

// Efeitos de posição e invocação de uma ação bônus (o teleporte já foi planejado por planBonus)
function applyBonus(battle, me, ability, dest, foe) {
  const lines = [];
  if (ability.teleport === 'self') { me.pos = dest; lines.push(ability.teleportText?.(me) ?? `🌀 ${me.name} atravessou um portal e reapareceu em outro ponto do mapa.`); }
  if (ability.teleport === 'enemy') { foe.pos = dest; lines.push(ability.teleportText?.(me, foe) ?? `⬛ ${foe.name} foi engolido pela escuridão e levado para outro ponto do mapa.`); }
  if (ability.teleport === 'ally') {
    // `passengers`: até N aliados colados em quem viaja vão na mesma bolha e descem nas casas livres junto ao destino
    const riders = battle.players.filter(p => p !== foe && p.team === me.team && p.hp > 0 && p.pos && distance(p.pos, foe.pos) === 1
      && fx.canReach(me, p) && !fx.getMods(p).noMove).slice(0, ability.passengers ?? 0);
    foe.pos = dest;
    lines.push(ability.teleportText(me, foe));
    for (const p of riders) {
      const cell = freeCellsNear(battle, dest, p).filter(c => distance(c, dest) === 1)[0];
      if (!cell) continue;
      p.pos = cell;
      lines.push(`🫧 ${p.name} foi junto na bolha.`);
    }
  }
  // `ambush` (Garras de Caçador de Bruxas): a criatura cava por baixo da terra e nasce colada no alvo
  if (ability.summon) lines.push(...summonClones(battle, me, ability, ability.summon.placed ? dest : ability.summon.ambush ? foe?.pos : null));
  if (ability.push) lines.push(...pushAway(battle, me, foe, ability.push));
  if (ability.pull) lines.push(...pullTo(battle, me, foe, ability));
  return lines;
}

// Magias de transporte (ativa com `moveDelta` positivo, ex: Carruagem de Aço): chamada depois de a ativa ligar em `me`.
// - `activeAllies`: até N aliados colados em você ganham a mesma ativa (os passageiros);
// - a ação bônus acontece depois do movimento, então ele reabre já com as casas extras, para valer no turno atual.
// Retorna as linhas do log.
function boostMovement(battle, me, ability) {
  const extra = ability.active?.mods?.moveDelta ?? 0;
  const lines = [];
  if (ability.activeAllies && ability.active) { // qualquer ativa com `activeAllies` (ex: Fumaça Grossa do Eremita) pega também os aliados colados
    const riders = battle.players
      .filter(p => p !== me && p.team === me.team && p.hp > 0 && p.pos && distance(p.pos, me.pos) === 1)
      .slice(0, ability.activeAllies);
    for (const p of riders) lines.push(fx.applyAbilityActive(ability, p, me)); // o Reforço de quem lançou vale para os passageiros
  }
  if (extra > 0 && currentPlayer(battle) === me && !fx.getMods(me).noMove) {
    battle.turn.phase = 'move';
    battle.turn.movesLeft = extra;
    lines.push(`🏃 Movimento reaberto: ${me.name} pode andar mais ${extra} casa(s) neste turno.`);
  }
  return lines;
}

// `pull` (Captura de Fumaça): leva `target` (aliado ou inimigo) para a casa livre colada em `me` mais perto de onde ele estava
function pullTo(battle, me, target, ability) {
  if (distance(me.pos, target.pos) === 1) return [`💨 ${target.name} já estava colado em ${me.name}.`];
  const dest = freeCellsNear(battle, me.pos, target).filter(c => distance(c, me.pos) === 1)
    .sort((a, b) => distance(a, target.pos) - distance(b, target.pos))[0];
  if (!dest) return [`💨 Não há casa livre ao lado de ${me.name} para trazer ${target.name}.`];
  target.pos = dest;
  return [ability.pullText?.(me, target) ?? `💨 ${target.name} foi puxado para o lado de ${me.name}.`];
}

// Empurra `target` até `steps` casas para longe de `from` (no eixo em que estão mais distantes), parando na borda ou num obstáculo
function pushAway(battle, from, target, steps) {
  const dc = target.pos.col - from.pos.col;
  const dr = target.pos.row - from.pos.row;
  const dir = Math.abs(dc) >= Math.abs(dr) ? { col: Math.sign(dc) || 1, row: 0 } : { col: 0, row: Math.sign(dr) };
  let moved = 0;
  let crash = null; // bateu numa parede ou na beirada do abismo (terreno.js)
  while (moved < steps) {
    const next = { ...target.pos, col: target.pos.col + dir.col, row: target.pos.row + dir.row };
    if (!inBounds(battle, next)) break;
    crash = terreno.choque(battle, target, next);
    if (crash || isOccupied(battle, next, target)) break;
    target.pos = next;
    moved++;
  }
  const lines = moved ? [`💥 ${target.name} foi empurrado ${moved} casa(s) para trás.`] : crash ? [] : [`💥 ${target.name} foi atingido, mas não tinha para onde recuar.`];
  if (crash) lines.push(...crash);
  if (moved || crash) lines.push(...terreno.aposEmpurrao(battle, target)); // quem estava no alto cai; água, lava...
  return lines;
}

// Busca em largura: o menor caminho (casa a casa, sem diagonal) até uma posição colada em algum inimigo. Retorna { steps, foe } ou null.
function pathToFoe(battle, summon, foes) {
  const size = summon.size ?? 1;
  const key = p => p.col + ',' + p.row;
  const seen = new Map([[key(summon.pos), null]]);
  const queue = [summon.pos];
  while (queue.length) {
    const cur = queue.shift();
    const near = foes.find(f => summonDistance({ pos: cur, size }, f.pos) <= 1);
    if (near) {
      const steps = [];
      for (let p = cur; seen.get(key(p)); p = seen.get(key(p))) steps.unshift(p);
      return { steps, foe: near };
    }
    for (const { dc, dr } of Object.values(DIRECTIONS)) {
      const next = { col: cur.col + dc, row: cur.row + dr };
      if (seen.has(key(next)) || !fits(battle, next, size, summon)) continue;
      seen.set(key(next), cur);
      queue.push(next);
    }
  }
  return null;
}

// No fim do turno do dono, cada clone anda até 2 casas rumo ao inimigo e, se ficar colado nele, ataca (sem reação).
// Retorna { lines }.
function runSummons(battle, owner) {
  const lines = [];
  for (const s of battle.summons.filter(x => x.ownerId === owner.id && !x.idle)) { // `idle` (Ilusões de Névoa): só fica parada, de isca
    // Cada clone persegue o inimigo vivo mais próximo, contornando obstáculos (jogadores, outras invocações, bordas)
    const foes = enemiesOf(battle, owner);
    if (!foes.length) continue;
    const size = s.size ?? 1;
    let foe = foes.sort((x, y) => summonDistance(s, x.pos) - summonDistance(s, y.pos))[0];
    if (summonDistance(s, foe.pos) > 1) {
      const path = pathToFoe(battle, s, foes);
      if (path) { for (const step of path.steps.slice(0, C.SUMMON_MOVES)) s.pos = step; foe = path.foe; }
    }
    if (summonDistance(s, foe.pos) <= 1) {
      // `cleave` (golems de areia): o golpe pega todos os inimigos colados na invocação, não só o alvo
      const targets = s.cleave ? enemiesOf(battle, owner).filter(e => summonDistance(s, e.pos) <= 1) : [foe];
      for (const t of targets) {
        const guard = Math.min(C.DAMAGE_RESIST_CAP, fx.getMods(t).damageResist + bodyResist(t));
        const dmg = Math.max(1, Math.round(fx.addPct((rand(s.damage) + s.bonus) * (s.mult ?? 1), s.itemPct) * (1 - guard)));
        t.hp = Math.max(0, t.hp - dmg);
        lines.push(`${s.emoji ?? '🗡️'} ${s.name} atacou ${t.name} (**${dmg}** de dano).`, ...fx.onHit(t));
        // `applies` da invocação (ex: veneno dos texugos e do basilisco): efeitos que a mordida deixa no alvo
        if (s.applies && t.hp > 0) lines.push(...fx.applyAbilityEffects({ applies: s.applies, grimoire: getAbility(s.source)?.grimoire, attributeScale: getAbility(s.source)?.attributeScale }, owner, t));
      }
      // `push` (Ovelha Dorminhoca): o impacto arremessa o alvo para longe, a partir da casa da invocação mais perto dele
      if (s.push && foe.hp > 0) {
        const from = footprint(s).sort((a, b) => distance(a, foe.pos) - distance(b, foe.pos))[0];
        lines.push(...pushAway(battle, { pos: from }, foe, s.push));
      }
    }
  }
  return { lines };
}

// Bombas-relógio (`battle.bombs`): o pavio conta nos fins de turno do dono (Rajada Explosiva) ou de `tickId`; uma bomba com
// `targetId` (Sol Perfurante) está presa no corpo de alguém e explode onde ele estiver. Quando o pavio acaba, os inimigos e
// invocações inimigas que ainda estiverem na área levam o dano (sem reação). Retorna as linhas do log.
function runBombs(battle, ending) {
  const lines = [];
  for (const bomb of (battle.bombs ?? []).filter(b => (b.tickId ?? b.ownerId) === ending.id)) {
    const owner = battle.players.find(p => p.id === bomb.ownerId);
    const center = bomb.targetId ? battle.players.find(p => p.id === bomb.targetId)?.pos : bomb.pos;
    if (--bomb.fuse > 0) continue;
    battle.bombs = battle.bombs.filter(b => b !== bomb);
    if (!owner || !center || (owner.hp <= 0 && !bomb.targetId)) continue;
    const hit = enemiesOf(battle, owner).filter(e => distance(e.pos, center) <= bomb.radius);
    const summons = enemySummons(battle, owner).filter(s => summonDistance(s, center) <= bomb.radius);
    lines.push(`💥 A **${bomb.name}** de ${owner.name} explodiu${hit.length || summons.length ? '!' : ', mas não havia mais ninguém na área.'}`);
    for (const foe of hit) {
      const resist = Math.min(C.DAMAGE_RESIST_CAP, fx.getMods(foe).damageResist + fx.getMods(foe).magicResist + bodyResist(foe) + lineage.incomingResist(foe, { magic: true }));
      const damage = Math.max(1, Math.round(bomb.raw * (1 - resist)));
      foe.hp = Math.max(0, foe.hp - damage);
      lines.push(`🔥 ${foe.name} sofreu **${damage}** de dano.`, ...fx.onHit(foe, bomb.element));
    }
    for (const s of summons) lines.push(...damageSummon(battle, s, Math.max(1, Math.round(bomb.raw))));
  }
  return lines;
}

// ---- Duelo da Corrente de Almas ----
// Enquanto a corrente durar, a vida máxima e os atributos dos dois andam rumo à média (config.SOUL_DUEL_EQUALIZE), para o
// mais fraco poder enfrentar o mais forte. A vida atual acompanha em porcentagem (ligar não cura nem fere ninguém), e
// ninguém de fora alcança os dois (effects.canReach). O tempo conta nos turnos de quem lançou; quando acaba, ou um dos
// dois cai, tudo volta ao normal.
function resizeHp(player, maxHp) {
  const ratio = maxHp / player.maxHp;
  const scale = hp => (hp > 0 ? Math.min(maxHp, Math.max(1, Math.round(hp * ratio))) : 0);
  player.hp = scale(player.hp);
  player.hpHistory = (player.hpHistory ?? []).map(scale);
  player.maxHp = maxHp;
}

function startDuel(battle, caster, foe, turns) {
  const toward = (own, other) => Math.round(own + ((own + other) / 2 - own) * C.SOUL_DUEL_EQUALIZE);
  const before = [caster, foe].map(p => ({ maxHp: p.maxHp, attrs: { ...p.attrs } }));
  const keys = new Set(before.flatMap(b => Object.keys(b.attrs)));
  const lines = [];
  [caster, foe].forEach((p, i) => {
    const own = before[i], other = before[1 - i];
    const original = { maxHp: p.maxHp, attrs: p.attrs };
    p.attrs = Object.fromEntries([...keys].map(k => [k, toward(own.attrs[k] ?? 0, other.attrs[k] ?? 0)]));
    resizeHp(p, toward(own.maxHp, other.maxHp));
    p.duel = { with: (i ? caster : foe).id, original, turns: i ? undefined : turns };
    fx.setActive(p, { id: 'duelo_da_corrente_de_almas', name: 'Duelo da Corrente de Almas', emoji: '⛓️', turns: Infinity });
    lines.push(`⚖️ ${p.name}: vida máxima ${own.maxHp} → **${p.maxHp}** (❤️ ${p.hp}).`);
  });
  lines.push('Os atributos dos dois se aproximaram, e ninguém de fora consegue interferir no duelo.');
  return lines;
}

function endDuel(battle, player) {
  if (!player.duel) return [];
  const pair = [player, battle.players.find(p => p.id === player.duel.with)].filter(p => p?.duel);
  for (const p of pair) {
    p.attrs = p.duel.original.attrs;
    resizeHp(p, p.duel.original.maxHp);
    delete p.duel;
    fx.removeActive(p, 'duelo_da_corrente_de_almas');
  }
  return [`⛓️ A **Corrente de Almas** se desfez: ${pair.map(p => p.name).join(' e ')} voltaram à força normal.`];
}

// Teletransporta `target` para uma casa livre aleatória a pelo menos `minDist` casas de `from`. Retorna true se moveu.
function displaceFar(battle, target, from, minDist) {
  const options = freeCellsNear(battle, from, target).filter(c => distance(c, from) >= minDist);
  if (!options.length) return false;
  target.pos = options[Math.floor(Math.random() * options.length)];
  return true;
}

function movePlayer(battle, player, dir) {
  const step = checkStep(battle, player, dir);
  if (step.error) return step;
  battle.turn.movesLeft -= terreno.custo(battle, step.dest, player); // água e escombros gastam 2
  battle.turn.moved = (battle.turn.moved ?? 0) + 1; // casas andadas no turno (embalo do `momentum`)
  player.pos = step.dest;
  if (battle.turn.movesLeft < 1) battle.turn.phase = 'action'; // gastou todo o movimento: libera as ações
  // O que a casa faz em quem entra (terreno.js) e as armadilhas escondidas da masmorra (dungeon/traps.js): o efeito
  // pode tirar o movimento que sobrou
  const logs = terreno.aoEntrar(battle, player, dir);
  if (battle.traps && !player.npc) logs.push(require('../dungeon/traps').spring(battle, player));
  // Armadilhas de cinzas escondidas (armadilhas.js): pegam qualquer um, criatura ou jogador. Quem chama o movimento de uma
  // criatura não mostra o log, então ele espera em `battle.trapNews` e sai no próximo painel (passTurn).
  const ash = require('./armadilhas').aoPisar(battle, player);
  if (ash) {
    step.fired = ash.abilities; // o painel mostra o GIF da armadilha que disparou
    if (player.npc) (battle.trapNews ??= []).push(...ash.lines);
    else logs.push(ash.lines.join('\n'));
  }
  step.dest = player.pos; // o gelo pode ter feito escorregar
  step.log = logs.filter(Boolean).join('\n');
  if (step.log) {
    clampMoves(battle, player);
    if (battle.turn.movesLeft < 1) battle.turn.phase = 'action';
  }
  return step;
}

// Recuperar (botão do painel): troca o turno inteiro por mana e energia. Retorna o motivo para não poder, ou null.
function recoverBlocker(battle, player) {
  const t = battle.turn;
  if (t.moved || t.attacked || t.bonusUsed) return 'Recuperar gasta o turno inteiro: só dá antes de se mover ou agir.';
  if (fx.getMods(player).noAct) return 'Você não consegue agir neste turno.';
  if (player.mana >= player.maxMana && player.energy >= player.maxEnergy) return 'Sua mana e sua energia já estão cheias.';
  return null;
}

// Devolve a mana e a energia. Retorna quanto voltou de cada; quem chama passa o turno.
function recoverResources(player) {
  const gain = (key, max) => {
    const got = Math.min(player[max] - player[key], C.RECOVER[key]);
    player[key] += got;
    return got;
  };
  return { mana: gain('mana', 'maxMana'), energy: gain('energy', 'maxEnergy') };
}

// Quem pode mandar o grupo fugir: na masmorra, quem lidera a expedição; fora dela, o líder do time (o primeiro dele)
const fleeLeader = (battle, player) => (battle.dungeon ? battle.dungeon.leaderId : battle.players.find(p => p.team === player.team && p.hp > 0)?.id);

// Encerra a fase de movimento (mesmo sem ter se movido) e libera ataque e ação bônus
function startActions(battle) {
  battle.turn.phase = 'action';
}

// O que a linhagem de quem lançou faz quando uma magia fere (`targets`: quem levou dano; `damage`: o total). Retorna linhas.
function lineageHit(attacker, targets, damage, ability) {
  if (!ability.grimoire || damage <= 0) return [];
  const p = lineage.perksOf(attacker);
  const lines = [];
  const healed = Math.min(attacker.maxHp - attacker.hp, Math.round(damage * (p.lifesteal ?? 0)));
  if (healed > 0) { attacker.hp += healed; lines.push(`🧬 ${attacker.name} recuperou **${healed}** de vida do golpe.`); }
  const mana = Math.min(attacker.maxMana - attacker.mana, Math.round((ability.manaCost ?? 0) * (p.manaRefund ?? 0)));
  if (mana > 0) { attacker.mana += mana; lines.push(`🧬 ${attacker.name} recuperou **${mana}** de mana.`); }
  for (const t of targets) {
    if (t.hp > 0 && p.envenom && Math.random() < p.envenom) lines.push(...fx.applyAbilityEffects({ applies: [{ effect: 'envenenado', turns: 3 }] }, attacker, t));
  }
  return lines;
}

// Resolve um ataque. reaction: habilidade de reação usada pelo defensor, ou null.
// `battle` é opcional: só é preciso para golpes que mexem no mapa (displace)
// `guardian`: aliado que usou a reação (de bloqueio, `guardsAllies`) para proteger o defensor; ele paga e os atributos são dele
function resolveAttack(attacker, defender, attack, reaction, battle, guardian = null) {
  // Dentro do Mundo do Glamour, nenhum golpe de quem abriu o sonho acorda o alvo (nem Soco); o dos aliados acorda
  if (fx.hasActive(attacker, 'mundo_do_glamour')) attack = { ...attack, keepsAsleep: true };
  const reactor = guardian ?? defender;
  // Dano bruto: golpe + bônus de efeitos do atacante, com chance de crítico e vulnerabilidade do alvo ao elemento
  let raw = attackDamage(attacker, attack) + fx.getMods(attacker).damageBonus;
  // `momentum` (Demônio do Trovão): cada casa que o atacante andou neste turno soma uma % de dano, até `momentumCap`
  const moved = attack.momentum && battle && currentPlayer(battle) === attacker ? battle.turn.moved ?? 0 : 0;
  const momentum = Math.min(attack.momentumCap ?? Infinity, moved * (attack.momentum ?? 0)); // em fração: 0.06 = +6%
  raw *= 1 + momentum;
  const held = fx.holdMult(attacker, defender); // alvo preso leva mais dano
  raw = Math.round(raw * held * lineage.targetMult(attacker, defender)); // Kira, Swing
  raw = Math.round(raw * (attack.share ?? 1)); // na explosão, quem está fora da casa mirada leva só uma parte
  // `vsActiveBonus` (Anti Magia): corta a magia que o alvo mantém ligada, então o golpe pesa mais contra quem tem magia ativa
  const cutsActive = attack.vsActiveBonus && Object.keys(defender.actives ?? {}).length > 0;
  if (cutsActive) raw = Math.round(raw * (1 + attack.vsActiveBonus));
  const crit = Math.random() < C.CRIT_CHANCE_BASE + fx.getMods(attacker).critChance;
  if (crit) raw *= C.CRIT_MULTIPLIER;
  const vuln = fx.vulnerability(defender, attack.element);
  const dm = fx.getMods(defender);
  // `piercesDarkness` (Raio do Castigo Divino): a Escuridão não absorve o golpe (ignora a Lua Negra e as defesas da Escuridão)
  const darkFails = attack.piercesDarkness && dm.magicResist > 0;
  // `cutsMagic` (Anti Magia): a lâmina corta as proteções mágicas do alvo (ativas e efeitos); só a Resistência do corpo e a linhagem seguram
  const shielded = dm.damageResist + (attack.magic && !attack.piercesDarkness ? dm.magicResist : 0); // Lua Negra (só magia) e escudos como os Anéis da Vigília (tudo)
  const spellResist = attack.cutsMagic ? 0 : shielded;
  const cutShield = attack.cutsMagic && shielded > 0;
  const blood = lineage.incomingResist(defender, attack); // linhagem (Staria, Tium)
  const resist = Math.min(C.DAMAGE_RESIST_CAP, spellResist + bodyResist(defender) + blood); // + Resistência do corpo, contra qualquer golpe
  let damage = Math.max(1, Math.round(raw * vuln * (1 - resist)));
  let log = `${attacker.name} usou **${attack.name}** em ${defender.name} (${damage} de dano).`;
  if (momentum) log += `\n⚡ O embalo de ${moved} casa(s) somou **+${Math.round(momentum * 100)}%** de dano.`;
  if (held > 1) log += `\n⛓️ ${defender.name} está preso no lugar: **+${Math.round((held - 1) * 100)}%** de dano.`;
  if (crit) log += `\n💥 **Golpe crítico!**`;
  if (darkFails) log += `\n☀️ A dispersão de luz é grande demais: a escuridão de ${defender.name} não consegue absorvê-la.`;
  if (cutsActive) log += `\n⚫ **${attack.name}** corta a magia que ${defender.name} mantém ligada: **+${Math.round(attack.vsActiveBonus * 100)}%** de dano.`;
  if (cutShield) log += `\n✂️ A lâmina de Anti Magia cortou as proteções mágicas de ${defender.name}: elas não seguraram nada.`;
  if (spellResist > 0) log += `\n🛡️ As proteções de ${defender.name} reduziram o dano em ${Math.round(resist * 100)}%.`; // só a Resistência não avisa (todo golpe teria a linha)
  if (blood > 0) log += `\n🧬 ${lineage.perkSource(defender, 'damageResist', 'magicResist').replace(/^o/, 'O')} segurou parte do golpe.`;
  if (vuln > 1) log += `\n💧 ${defender.name} está vulnerável a esse elemento (dano x${+vuln.toFixed(2)}).`;

  // Círculo de contra-ataque escondido (Contra-ataque dos Fracos, armadilhas.js): dispara sozinho contra magias, no lugar da reação
  const ash = require('./armadilhas');
  const circulo = !reaction && !guardian && ash.circuloContra(defender, attack);
  let depoisDoCirculo = null;
  let devoured = false; // o lobo do Banquete do Glutão comeu a magia
  if (circulo) {
    const r = ash.dispararCirculo(attacker, defender, attack, damage, circulo);
    damage = r.damage;
    depoisDoCirculo = r.depois;
    log += `\n${r.lines.join('\n')}`;
  }

  if (reaction) {
    if (attack.piercesDarkness && reaction.grimoire === 'escuridao') {
      log += `\n${reaction.emoji} ${defender.name} usou **${reaction.name}**, mas a escuridão não consegue absorver **${attack.name}**: a luz passou direto.`;
    } else if (attack.cutsMagic && reaction.grimoire !== 'antimagia' && ['capture', 'reflect'].includes(reaction.kind)) {
      log += `\n${reaction.emoji} ${defender.name} usou **${reaction.name}**, mas **${attack.name}** corta a magia da defesa ao meio: ela falhou.`;
    } else if (attack.cutsSpace && reaction.grimoire === 'espaco' && ['capture', 'reflect'].includes(reaction.kind)) {
      log += `\n${reaction.emoji} ${defender.name} usou **${reaction.name}**, mas **${attack.name}** corta a magia espacial ao meio: a defesa falhou.`;
    } else if (reaction.kind === 'dodge') {
      // `fateBonus` (Fio Vermelho do Destino): chance extra quando o golpe derrubaria o alvo
      const fatal = damage >= defender.hp;
      const chance = Math.max(0, Math.min(
        C.DODGE_CHANCE_CAP,
        reaction.chance + dexterityDodge(reactor) + fx.getMods(reactor).dodgeDelta - (reaction.ignoresSpeed ? 0 : attack.dodgePenalty ?? 0) // golpes que cercam ou perseguem o alvo (dodgePenalty) são mais difíceis de esquivar; `ignoresSpeed` (Deslocamento Atemporal) não liga para isso
          + (fatal ? reaction.fateBonus ?? 0 : 0),
      ));
      if (Math.random() < chance) {
        damage = 0;
        if (reaction.dodgeText) log += `\n${reaction.dodgeText(reactor, defender, attacker, fatal)}`;
        else log += `\n${reaction.emoji} ${defender.name} usou **${reaction.name}** e desviou! Nenhum dano.`;
        // `applies` numa esquiva (Redemoinho de Bruma Ilusória): quem atacou sofre esses efeitos quando o golpe erra
        if (reaction.applies) {
          const lines = fx.applyAbilityEffects(reaction, reactor, attacker);
          if (lines.length) log += `\n${lines.join('\n')}`;
        }
        // `blink` (Salto Fotônico): reaparece numa casa livre a até `blink` casas, a mais longe possível do atacante.
        // `blinkTo: 'attacker'` (Mudança de Espelhos): reaparece colado no atacante, para surpreendê-lo
        if (battle && reaction.blink && defender.pos && attacker.pos && !fx.getMods(defender).noMove) {
          const near = freeCellsNear(battle, defender.pos, defender).filter(c => distance(c, defender.pos) <= reaction.blink);
          const dest = reaction.blinkTo === 'attacker'
            ? near.filter(c => distance(c, attacker.pos) === 1)[0]
            : near.sort((a, b) => distance(b, attacker.pos) - distance(a, attacker.pos))[0];
          if (dest && !samePos(dest, defender.pos)) {
            defender.pos = dest;
            log += `\n${reaction.blinkText?.(defender, attacker) ?? `✨ O golpe acertou só o rastro de luz: ${defender.name} reapareceu longe, pronto para revidar.`}`;
          }
        }
      } else {
        log += `\n${reaction.emoji} ${reactor.name} tentou **${reaction.name}**${guardian ? ` para proteger ${defender.name}` : ''}, mas falhou.`;
      }
    } else if (reaction.kind === 'capture') {
      // Captura a magia: ela é anulada; se a reação tiver `applies`, quem a lançou sofre esses efeitos
      // `counter` (Furacão Negro): parte do dano da magia anulada volta em quem lançou (nunca mata)
      const counterBack = Math.round(damage * (reaction.counter ?? 0));
      damage = 0;
      devoured = !!reaction.devours;
      if (counterBack > 0) attacker.hp = Math.max(1, attacker.hp - counterBack);
      log += `\n${reaction.captureText?.(defender, attacker, attack) ?? `${reaction.emoji} ${defender.name} usou **${reaction.name}** e capturou a magia!`}`;
      const lines = fx.applyAbilityEffects(reaction, defender, attacker);
      if (lines.length) log += `\n${lines.join('\n')}`;
      if (counterBack > 0) log += `\n↩️ ${defender.name} aproveitou o giro e contra-atacou: ${attacker.name} sofreu **${counterBack}** de dano.`;
      if (reaction.drainMana) { // domina a mana do atacante junto com a magia
        const lost = Math.min(attacker.mana, reaction.drainMana);
        attacker.mana -= lost;
        log += `\n🔷 ${attacker.name} perdeu ${lost} de mana.`;
      }
    } else if (reaction.kind === 'reflect') {
      // Devolve parte da magia ao lançador (nunca o mata: sobra pelo menos 1 de vida)
      const back = Math.round(damage * reaction.reflect);
      damage = 0;
      attacker.hp = Math.max(1, attacker.hp - back);
      const how = reaction.grimoire === 'espaco' ? 'abriu um portal e devolveu a magia' : `usou **${reaction.name}** e a magia voltou contra quem a lançou`;
      log += `\n${reaction.emoji} ${defender.name} ${how}: ${attacker.name} sofreu **${back}** de dano!`;
    } else if (reaction.kind === 'block' && attack.ignoreBlock && !reaction.cutsThrough) { // `cutsThrough` (Foice Defensiva) parte até golpes que ignoram Bloqueio
      log += `\n${reaction.emoji} ${reactor.name} usou **${reaction.name}**${guardian ? ` para proteger ${defender.name}` : ''}, mas **${attack.name}** ${attack.grimoire === 'espaco' ? 'apaga tudo que toca' : 'atravessa a defesa'}: nada foi absorvido.`;
    } else if (reaction.kind === 'block') {
      // Defesa escala como um ataque: valor sorteado + atributo × multiplicador (Bloqueio usa Resistência; defesas mágicas, Magia de Defesa)
      // `physicalBonus` (Escudo de Mercúrio): o metal pesado absorve mais contra golpes físicos
      // `magicBonus` (Materialização de Defesa): o objeto imaginado é feito sob medida contra a magia que vem
      const physical = reaction.physicalBonus && !attack.magic ? reaction.physicalBonus : reaction.magicBonus && attack.magic ? reaction.magicBonus : 1;
      // `weakVsSplash` (Parede Armada do Castelo de Aço): o muro só cobre uma direção, então golpes que se espalham (`splash`) passam pelos lados
      const spread = reaction.weakVsSplash && (attack.splash || attack.spread) ? reaction.weakVsSplash : 1;
      // `pierceBlock` (Dança das Belas Lâminas de Cerejeira): parte do golpe passa pelas brechas e a defesa segura menos
      // `ignoresPierce` (Ninho do Dragão do Mar): nada passa pelas brechas dessa defesa
      const gaps = reaction.ignoresPierce ? 1 : 1 - (attack.pierceBlock ?? 0);
      // `elementBonus` (Escudo do Deus do Mar): absorve mais contra magia de certo elemento
      const element = (reaction.elementBonus?.[attack.element] ?? 1)
        * (reaction.speedBonus && attack.dodgePenalty > 0 ? reaction.speedBonus : 1); // `speedBonus` (Ignis Columna): contra golpes velozes
      // `share` (Bloqueio de Katana): segura uma fração do golpe; as outras defesas sorteiam um valor
      const holds = reaction.share !== undefined
        ? fx.chanceRound(damage * reaction.share * gaps)
        : Math.round(rollPower(reactor, reaction, reaction.absorb)
          * (reaction.grimoire ? 1 : 1 + (lineage.perksOf(reactor).blockBonus ?? 0)) * physical * element * spread * gaps); // o Bloqueio comum também ganha o `blockBonus`
      const absorbed = Math.min(damage, reaction.share !== undefined ? fx.addPct(holds, fx.itemPct(reactor, reaction, 'block')) : holds); // rollPower já conta os itens
      damage -= absorbed;
      log += guardian
        ? `\n${reaction.emoji} ${guardian.name} usou **${reaction.name}** para proteger ${defender.name} e absorveu ${absorbed} de dano.`
        : `\n${reaction.emoji} ${defender.name} usou **${reaction.name}** e absorveu ${absorbed} de dano.`;
      if (spread < 1) log += `\n↔️ **${attack.name}** veio de vários lados: o muro só segurou uma parte.`;
      if (gaps < 1) log += `\n${attack.pierceText ?? `🗡️ Parte de **${attack.name}** passou pelas brechas da defesa.`}`;
      // `blockReflect` (Ideale): parte do que a defesa segurou volta em quem atacou (nunca mata)
      const back = Math.round(absorbed * (lineage.perksOf(reactor).blockReflect ?? 0));
      if (back > 0) {
        attacker.hp = Math.max(1, attacker.hp - back);
        log += `\n🧬 A armadilha de ${reactor.name} devolveu **${back}** de dano em ${attacker.name}.`;
      }
      // `magicReflect` (Defesa com Espada): a borda da lâmina rebate parte da magia que ela segurou de volta em quem lançou (nunca mata)
      const rebound = attack.magic && reaction.magicReflect ? Math.round(absorbed * reaction.magicReflect) : 0;
      if (rebound > 0) {
        attacker.hp = Math.max(1, attacker.hp - rebound);
        log += `\n🔁 A borda da lâmina rebateu a magia: ${attacker.name} sofreu **${rebound}** de dano.`;
      }
      // `active` num bloqueio (Berço e Ninho do Dragão do Mar): a ativa liga em quem foi protegido e em quem protegeu
      for (const p of new Set([defender, reactor])) {
        const line = fx.applyAbilityActive(reaction, p, reactor);
        if (line) log += `\n${line}`;
      }
      // `pushAttacker` (Imperador do Vento Cortante: Indisposição): a defesa joga quem atacou para longe
      if (battle && reaction.pushAttacker && attacker.pos && reactor.pos) {
        log += `\n${pushAway(battle, reactor, attacker, reaction.pushAttacker).join('\n')}`;
      }
      // Barreira com espinhos (`thorns`): quem atacou se fere nela (nunca morre disso) e sofre os efeitos da barreira
      if (reaction.thorns) {
        const hurt = Math.max(1, Math.round(rand(reaction.thorns) * (1 + (reactor.attrs?.[reaction.attribute] ?? 0) * C.SPELL_PART_BONUS.thornsPerPoint) * scaleOf(reactor, reaction) * powerOf(reactor, reaction, 'block')));
        attacker.hp = Math.max(1, attacker.hp - hurt);
        log += `\n${reaction.thornsText?.(attacker, hurt) ?? `🌹 Os espinhos feriram ${attacker.name} (**${hurt}** de dano).`}`;
        const lines = fx.applyAbilityEffects(reaction, reactor, attacker);
        if (lines.length) log += `\n${lines.join('\n')}`;
      }
    }
  }

  // `fate` (Enoteca): o destino faz o golpe errar
  if (damage > 0 && Math.random() < (lineage.perksOf(defender).fate ?? 0)) {
    damage = 0;
    log += `\n🧬 O fio do destino puxou ${defender.name} para fora do golpe!`;
  }
  defender.hp = Math.max(0, defender.hp - damage);
  log += `\n❤️ ${defender.name} sofreu **${damage}** de dano.`;
  if (depoisDoCirculo) log += `\n${depoisDoCirculo().join('\n')}`; // Armadilha Corporal: o golpe entrou, agora volta em dobro
  if (damage > 0) {
    const lines = lineageHit(attacker, [defender], damage, attack);
    const drained = siphon(defender, attack, damage);
    if (drained) lines.push(drained);
    // `thornBleed` (Roselei): quem atacou colado sangra
    if (lineage.perksOf(defender).thornBleed && attacker.pos && defender.pos && distance(attacker.pos, defender.pos) <= 1) {
      lines.push(fx.applyEffect(attacker, 'sangramento', { turns: 2 }));
    }
    if (lines.length) log += `\n${lines.join('\n')}`;
  }
  // Roubo de vida (`lifesteal`): quem ataca recupera uma parte do dano que causou
  const steal = (attack.lifesteal ?? 0) + (attacker.gear?.lifesteal ?? 0); // o do golpe e o dos itens
  if (steal && damage > 0) {
    const healed = Math.min(attacker.maxHp - attacker.hp, Math.round(damage * steal));
    if (healed > 0) { attacker.hp += healed; log += `\n🩸 ${attacker.name} drenou o sangue do golpe e recuperou **${healed}** de vida.`; }
  }
  if (reaction) {
    const cost = spend(reactor, reaction);
    if (reaction.cooldown) reactor.cooldowns[reaction.id] = reaction.cooldown; // a recarga conta nos turnos de quem reagiu
    log += `\n${resourceOf(reaction) === 'mana' ? '🔷' : '⚡'} ${reactor.name} gastou ${cost} de ${resourceLabel(reaction)}.`;
  }
  // `devours` (Banquete do Glutão): a magia comida vira mana e energia, e liga a ativa da reação. Depois do custo, para não perder no teto
  if (devoured) {
    const meal = Math.max(reaction.devours.min, Math.round((attack.manaCost ?? 0) * reaction.devours.share));
    const mana = Math.min(defender.maxMana - defender.mana, meal), energy = Math.min(defender.maxEnergy - defender.energy, meal);
    defender.mana += mana;
    defender.energy += energy;
    log += `\n🍖 ${defender.name} digeriu a magia: 🔷 +${mana} de mana e ⚡ +${energy} de energia.\n${fx.applyAbilityActive(reaction, defender)}`;
  }

  // `charge` (Sol Perfurante): o golpe leva quem atacou até o alvo, de preferência do outro lado dele (atravessou)
  if (battle && attack.charge && damage > 0 && attacker.pos && defender.pos && !fx.getMods(attacker).noMove) {
    // `ideal`: a casa logo atrás do alvo, seguindo a linha do avanço
    const dc = defender.pos.col - attacker.pos.col, dr = defender.pos.row - attacker.pos.row;
    const ideal = Math.abs(dc) >= Math.abs(dr)
      ? { col: defender.pos.col + Math.sign(dc), row: defender.pos.row }
      : { col: defender.pos.col, row: defender.pos.row + Math.sign(dr) };
    const dest = freeCellsNear(battle, defender.pos, attacker).filter(c => distance(c, defender.pos) === 1)
      .sort((a, b) => distance(a, ideal) - distance(b, ideal))[0];
    if (dest) {
      attacker.pos = dest;
      log += `\n${attack.chargeText?.(attacker, defender) ?? `☄️ ${attacker.name} avançou e atravessou ${defender.name} com o soco.`}`;
    }
  }
  // `detonate` (Sol Perfurante): o calor fica dentro do alvo e explode no fim do turno dele (uma bomba presa nele)
  if (battle && attack.detonate && damage > 0 && defender.hp > 0) {
    (battle.bombs ??= []).push({ ownerId: attacker.id, targetId: defender.id, tickId: defender.id, name: attack.name, element: attack.element,
      radius: attack.detonate.radius, fuse: 1, raw: raw * attack.detonate.share });
    log += `\n♨️ O calor ficou preso no corpo de ${defender.name} e **vai explodir no fim do turno dele**. Afastem-se!`;
  }

  // Golpe em área (`splash`): os outros inimigos e as invocações inimigas perto do alvo também levam uma parte do dano,
  // sem direito a reação
  if (battle && attack.splash) {
    const hitLines = splashAround(battle, attacker, attack, defender.pos, raw, defender);
    if (hitLines.length) log += `\n${hitLines.join('\n')}`;
  }

  // Efeitos: só se o golpe causou dano e o alvo continua de pé (o golpe também pode acordar/descongelar o alvo)
  if (damage > 0 && defender.hp > 0) {
    const burning = fx.hasEffect(defender, 'queimadura'); // antes do golpe aplicar a dele
    const lines = [...fx.onHit(defender, attack.element, attack), ...fx.applyAbilityEffects(attack, attacker, defender)];
    if (attacker.gear?.onHit) lines.push(...fx.applyAbilityEffects({ applies: attacker.gear.onHit }, attacker, defender)); // itens (Anel da Brasa)
    // `ifBurning` (Formação de Amarras de Chamas): efeitos a mais se o alvo já estava em chamas
    if (burning && attack.ifBurning) lines.push(...fx.applyAbilityEffects({ ...attack, applies: attack.ifBurning }, attacker, defender));
    // `removesEffects` (Nuvem de Areia Esmagadora): o golpe tira esses efeitos do alvo (a areia absorve a água do Encharcado)
    for (const id of attack.removesEffects ?? []) {
      if (!fx.hasEffect(defender, id)) continue;
      fx.removeEffect(defender, id);
      const def = fx.getEffect(id);
      lines.push(attack.removesText?.(defender, { ...def, emoji: fx.emojiOf(id) }) ?? `${fx.emojiOf(id)} **${def.name}** de ${defender.name} acabou.`);
    }
    // `escalates` (Cinzas Destruidoras Alegres): os efeitos pioram a cada vez que ESTA magia acerta o mesmo alvo
    if (attack.escalates) {
      defender.hitCounts ??= {};
      const n = defender.hitCounts[attack.id] = (defender.hitCounts[attack.id] ?? 0) + 1;
      lines.push(...fx.applyAbilityEffects({ ...attack, applies: attack.escalates[Math.min(n, attack.escalates.length) - 1] }, attacker, defender));
    }
    if (attack.senseText) lines.push(attack.senseText(attacker, defender)); // `senseText` (Corrente Constritora): quem prende sente a magia do alvo
    const activeLine = fx.applyAbilityActive(attack, attacker); // ex: a Garra de Urso acende o Instinto Selvagem em quem bateu
    if (activeLine) lines.push(activeLine);
    if (battle && attack.displace && displaceFar(battle, defender, attacker.pos, attack.displace)) {
      lines.push(`🌀 ${defender.name} foi atingido e teletransportado para outro ponto do mapa!`);
    }
    if (battle && attack.push) lines.push(...pushAway(battle, attacker, defender, attack.push)); // explosão que joga o alvo para trás (Luz de Avior)
    // `drainMana` num ataque (Semente de Mistilteinn): o alvo perde mana e quem atacou absorve o que foi sugado
    if (attack.drainMana) {
      const lost = Math.min(defender.mana, attack.drainMana);
      defender.mana -= lost;
      attacker.mana = Math.min(attacker.maxMana, attacker.mana + lost);
      if (lost) lines.push(`🔷 ${attacker.name} sugou **${lost}** de mana de ${defender.name}.`);
    }
    // `dispels` (Anti Magia): o golpe apaga as magias ativas do alvo; `cleansesSelf` (Espada Destruidora): quem atacou perde os efeitos negativos
    if (attack.dispels) {
      const limit = attack.dispels === true ? Infinity : attack.dispels; // `dispels: N` apaga só N magias ativas
      for (const [id, a] of Object.entries(defender.actives ?? {}).slice(0, limit)) {
        fx.removeActive(defender, id);
        lines.push(`⚫ A Anti Magia apagou **${a.name}** de ${defender.name}.`);
      }
    }
    if (attack.cleansesSelf) {
      const removed = fx.clearDebuffs(attacker);
      if (removed.length) lines.push(`⚫ A espada absorveu os efeitos que afetavam ${attacker.name}: ${removed.join(', ')}.`);
    }
    if (lines.length) log += `\n${lines.join('\n')}`;
  }
  return { damage, log, defeated: defender.hp === 0 };
}

// Passa a vez. Antes, o fim do turno de quem jogava: dano contínuo, drenagem de energia e contagem dos efeitos.
// Retorna { log }: o que os efeitos e os clones fizeram, e quem caiu. Quem decide se a luta acabou é winnerTeam().
// O turno pula quem já caiu.
function nextTurn(battle) {
  const leaving = currentPlayer(battle);
  const end = fx.endOfTurn(leaving);
  // `onlyWhile` (Crevice Men): a invocação só existe enquanto a magia ativa do dono durar; some antes de poder agir
  const gone = battle.summons.filter(s => s.ownerId === leaving.id && s.onlyWhile && !fx.hasActive(leaving, s.onlyWhile));
  if (gone.length) {
    battle.summons = battle.summons.filter(s => !gone.includes(s));
    end.lines.push(`🌀 O cubo se fechou: ${gone.length > 1 ? `os ${gone.length} Crevice Men sumiram` : 'o Crevice Man sumiu'} junto com ele.`);
  }
  if (!end.defeated) end.lines.push(...runSummons(battle, leaving).lines); // os clones de quem terminou o turno agem agora
  end.lines.push(...runBombs(battle, leaving));
  end.lines.push(...terreno.fimDoTurno(battle, leaving)); // as marcas de magia dele perdem um turno
  if (leaving.duel?.turns !== undefined && --leaving.duel.turns <= 0) end.lines.push(...endDuel(battle, leaving));
  end.lines.push(...collectFallen(battle));
  for (const id of Object.keys(leaving.cooldowns)) {
    leaving.cooldowns[id] -= 1;
    if (leaving.cooldowns[id] <= 0) delete leaving.cooldowns[id];
  }

  if (winnerTeam(battle) !== null) return { log: end.lines.join('\n') }; // a luta acabou: ninguém começa um turno novo
  do {
    battle.current = (battle.current + 1) % battle.players.length;
    if (battle.current === 0) battle.round++;
  } while (!isAlive(currentPlayer(battle)));
  const p = currentPlayer(battle);
  p.hpHistory = [...p.hpHistory, p.hp].slice(-2);
  end.lines.push(...terreno.inicioDoTurno(battle, p)); // a casa onde ele está faz efeito de novo (poça, chamas...)
  battle.turn = newTurn(p);
  p.energy = Math.min(p.maxEnergy, p.energy + ENERGY_REGEN_PER_TURN);
  return { log: end.lines.join('\n') };
}

module.exports = {
  siphon, lineageHit, sideOf, createBattle, getBattle, battleOf, inAnyBattle, endBattle, currentPlayer, enemiesOf, alliesOf, isAlive, winnerTeam, victoryText, collectFallen, needsTarget, findPlayer, abilitiesOf, abilityOf, ownedIds, abilityCost, resourceOf, resourceLabel, canAfford, spend, reactionBlock, clampMoves,
  hpCostOf, pullTo, startDuel, planBonus, applyBonus, boostMovement, guardOptions, decoyFor, isOccupied, freeCellsNear, footprint, summonDistance, enemySummons, hitSummon, damageSummon, runSummons, placePlayer, allPlaced, checkStep, movePlayer, startActions, fleeLeader, resolveAttack, nextTurn,
  recoverBlocker, recoverResources, pushAway, newPlayer, // newPlayer: o exame (src/exame/parede.js) monta o personagem igual ao da batalha
};
