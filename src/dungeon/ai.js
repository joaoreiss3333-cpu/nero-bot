// O turno de uma criatura da masmorra: chama reforços (chefes), anda até uma boa posição e ataca.
// Humanos gastam mana nas magias do grimório e, sem mana, usam o turno para recuperar.
// O golpe é resolvido pelo mesmo caminho dos jogadores, então o alvo escolhe a reação.
const { currentPlayer, enemiesOf, enemySummons, footprint, abilitiesOf, checkStep, movePlayer, startActions, applyBonus, canAfford, spend, recoverResources } = require('../combat/battle');
const { getMods } = require('../combat/effects');
const { distance, samePos, DIRECTIONS } = require('../combat/grid');
const { say } = require('../combat/ui');

const average = ([min, max]) => (min + max) / 2;

// Direções do menor caminho de `me` até uma casa a no máximo `range` de `target` (busca em largura, desviando de todos)
function pathTo(battle, me, target, range) {
  const key = p => `${p.col},${p.row}`;
  const seen = new Set([key(me.pos)]);
  const queue = [{ pos: me.pos, path: [] }];
  const blocked = pos => require('../combat/terreno').bloqueado(battle, pos) // construções, pedras e abismo
    || battle.players.some(p => p !== me && p.hp > 0 && p.pos && samePos(p.pos, pos))
    || (battle.summons ?? []).some(s => {
      const n = s.size ?? 1;
      return samePos({ ...s.pos, size: n }, pos);
    });
  while (queue.length) {
    const { pos, path } = queue.shift();
    if (distance(pos, target.pos) <= range) return path;
    for (const [dir, { dc, dr }] of Object.entries(DIRECTIONS)) {
      const next = { ...pos, col: pos.col + dc, row: pos.row + dr };
      const size = pos.size ?? 1;
      if (next.col < 0 || next.row < 0 || next.col + size > battle.cols || next.row + size > battle.rows) continue;
      if (seen.has(key(next)) || blocked(next)) continue;
      seen.add(key(next));
      queue.push({ pos: next, path: [...path, dir] });
    }
  }
  return null;
}

// Todas as casas a que dá para chegar com o movimento do turno: [{ pos, path }]
function reachable(battle, me) {
  const key = p => `${p.col},${p.row}`;
  const out = [{ pos: me.pos, path: [] }];
  const seen = new Set([key(me.pos)]);
  const start = me.pos;
  for (const spot of out) { // a lista cresce enquanto é percorrida (busca em largura)
    if (spot.path.length >= battle.turn.movesLeft) continue;
    for (const [dir, { dc, dr }] of Object.entries(DIRECTIONS)) {
      me.pos = spot.pos;
      const { dest, error } = checkStep(battle, me, dir);
      me.pos = start;
      if (error || seen.has(key(dest))) continue;
      seen.add(key(dest));
      out.push({ pos: dest, path: [...spot.path, dir] });
    }
  }
  return out;
}

// Para onde andar com o golpe escolhido: onde ele alcança, na distância que convém (colado se for corpo a corpo,
// longe se for de longe) e, empatando, o mais longe que der de onde está. Sem alcance, segue o caminho até o alvo.
function chooseRoute(battle, me, target, range) {
  const ideal = range <= 2 ? 1 : range;
  const options = reachable(battle, me).filter(o => distance(o.pos, target.pos) <= range);
  if (!options.length) return pathTo(battle, me, target, range) ?? [];
  const score = o => -Math.abs(distance(o.pos, target.pos) - ideal) * 10 + o.path.length + Math.random();
  return options.map(o => [score(o), o]).sort((a, b) => b[0] - a[0])[0][1].path;
}

// Chance de a criatura bater numa invocação que está mais perto (ou tão perto) que os jogadores: é assim que elas seguram o inimigo
const TAUNT = 0.6;
// A invocação inimiga mais próxima, como alvo: { id: 'summon:x', pos: a casa dela mais perto } ou null
function summonTarget(battle, me) {
  return enemySummons(battle, me)
    .map(s => ({ id: `summon:${s.id}`, hp: s.hp, pos: footprint(s).sort((a, b) => distance(a, me.pos) - distance(b, me.pos))[0] }))
    .sort((a, b) => distance(a.pos, me.pos) - distance(b.pos, me.pos))[0] ?? null;
}

// Joga a parte de movimento e ações do turno da criatura. Deixa o golpe preparado em battle.turn.
// Retorna as linhas do que aconteceu antes do golpe.
function planTurn(battle) {
  const me = currentPlayer(battle);
  const mods = getMods(me);
  const lines = [];
  const foes = enemiesOf(battle, me);
  if (mods.noAct || !foes.length) return lines;

  const ready = a => !(me.cooldowns[a.id] > 0);
  const all = abilitiesOf(me, 'attack').filter(ready);
  const spells = all.filter(a => a.grimoire);
  // Alvo: o mais perto; empatando, o mais machucado
  const player = [...foes].sort((a, b) => distance(me.pos, a.pos) - distance(me.pos, b.pos) || a.hp - b.hp)[0];
  const minion = summonTarget(battle, me);
  const target = minion && distance(me.pos, minion.pos) <= distance(me.pos, player.pos) && Math.random() < TAUNT ? minion : player;
  const reach = a => Math.min(a.range, mods.visionCap);

  // Humano (tem magias): escolhe uma que dê para pagar; sem mana para nenhuma, para e recupera o fôlego.
  // Selado, sobra o golpe de arma. Criaturas usam o golpe especial quando está pronto, ou o mais forte.
  let preferred;
  if (me.maxMana > 0 && !mods.noMagic) {
    const paid = spells.filter(a => canAfford(me, a));
    if (!paid.length && me.mana < me.maxMana) {
      const got = recoverResources(me);
      lines.push(`🔷 ${me.name} parou para recuperar o fôlego: **+${got.mana}** de mana.`);
      return lines;
    }
    preferred = paid.sort(() => Math.random() - 0.5);
    if (!preferred.length) preferred = all.filter(a => !a.grimoire);
  } else {
    preferred = all.filter(a => !a.grimoire && !(mods.noMagic && a.magic))
      .sort((a, b) => (b.cooldown ? 1 : 0) - (a.cooldown ? 1 : 0) || average(b.damage) - average(a.damage));
  }

  if (!preferred.length && mods.noMagic) { // só tem magias (cavaleiro de missão)
    lines.push(`🔒 ${me.name} está selado e não conseguiu usar magia.`);
    return lines;
  }

  const route = chooseRoute(battle, me, target, preferred.length ? reach(preferred[0]) : 1);
  for (const dir of route) {
    if (battle.turn.phase !== 'move' || battle.turn.movesLeft < 1 || checkStep(battle, me, dir).error) break;
    movePlayer(battle, me, dir);
  }
  if (battle.turn.phase === 'move') startActions(battle);

  // Reforços: só quando os anteriores já caíram
  const call = abilitiesOf(me, 'bonus').find(a => a.summon && ready(a));
  if (call && !battle.summons.some(s => s.ownerId === me.id)) {
    lines.push(...applyBonus(battle, me, call, null, player));
    me.cooldowns[call.id] = call.cooldown;
    battle.turn.bonusUsed = true;
  }

  const dist = distance(me.pos, target.pos);
  const attack = preferred.find(a => reach(a) >= dist); // se não chegou, usa o que alcançar
  if (attack) {
    battle.turn.attacked = true;
    battle.turn.queuedAttack = attack;
    battle.turn.queuedTargetId = target.id;
    if (attack.cooldown) me.cooldowns[attack.id] = attack.cooldown;
    spend(me, attack); // magia custa mana (golpes de criatura custam zero)
  }
  return lines;
}

async function runEnemyTurn(battle, delayMs) {
  const { endTurn, passTurn } = require('../combat/panel');
  const me = currentPlayer(battle);
  await new Promise(resolve => setTimeout(resolve, delayMs));
  if (battle.over || battle.pending || currentPlayer(battle) !== me || getMods(me).skipTurn) return;
  const lines = planTurn(battle);
  if (!battle.turn.queuedAttack) {
    const stopped = lines.some(l => l.startsWith('🔷') || l.startsWith('🔒'));
    return passTurn(battle, (stopped ? lines : [...lines, `⏭️ ${me.name} avançou, mas não alcançou ninguém.`]).join('\n'));
  }
  const shim = {
    deferUpdate: async () => {},
    update: async payload => { await battle.message.edit(payload); },
  };
  if (lines.length) await battle.message.channel.send(say(lines.join('\n'))).catch(() => {}); // reforços chegando
  // magia do grimório aparece como a de um jogador (com o GIF), antes do resultado
  const attack = battle.turn.queuedAttack;
  if (attack.grimoire || battle.mission) await require('../combat/actions').playAction(battle.message.channel, me.name, attack);
  if (battle.over || currentPlayer(battle) !== me) return;
  return endTurn(battle, me, shim);
}

module.exports = { pathTo, reachable, planTurn, runEnemyTurn };
