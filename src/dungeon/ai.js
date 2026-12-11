// O turno de uma criatura da masmorra: chama reforços (chefes), anda até alcançar alguém e ataca.
// O golpe é resolvido pelo mesmo caminho dos jogadores, então o alvo escolhe a reação.
const { currentPlayer, enemiesOf, abilitiesOf, checkStep, movePlayer, startActions, applyBonus } = require('../combat/battle');
const { getMods } = require('../combat/effects');
const { distance, samePos, DIRECTIONS } = require('../combat/grid');
const { say } = require('../combat/ui');

const average = ([min, max]) => (min + max) / 2;

// Direções do menor caminho de `me` até uma casa a no máximo `range` de `target` (busca em largura, desviando de todos)
function pathTo(battle, me, target, range) {
  const key = p => `${p.col},${p.row}`;
  const seen = new Set([key(me.pos)]);
  const queue = [{ pos: me.pos, path: [] }];
  const blocked = pos => battle.players.some(p => p !== me && p.hp > 0 && p.pos && samePos(p.pos, pos))
    || (battle.summons ?? []).some(s => {
      const n = s.size ?? 1;
      return pos.col >= s.pos.col && pos.col < s.pos.col + n && pos.row >= s.pos.row && pos.row < s.pos.row + n;
    });
  while (queue.length) {
    const { pos, path } = queue.shift();
    if (distance(pos, target.pos) <= range) return path;
    for (const [dir, { dc, dr }] of Object.entries(DIRECTIONS)) {
      const next = { col: pos.col + dc, row: pos.row + dr };
      if (next.col < 0 || next.row < 0 || next.col >= battle.cols || next.row >= battle.rows) continue;
      if (seen.has(key(next)) || blocked(next)) continue;
      seen.add(key(next));
      queue.push({ pos: next, path: [...path, dir] });
    }
  }
  return null;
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
  const attacks = abilitiesOf(me, 'attack').filter(a => ready(a) && !(mods.noMagic && a.magic));
  // Alvo: o mais perto; empatando, o mais machucado
  const target = [...foes].sort((a, b) => distance(me.pos, a.pos) - distance(me.pos, b.pos) || a.hp - b.hp)[0];
  const reach = a => Math.min(a.range, mods.visionCap);

  // O golpe especial (com recarga) tem prioridade; depois, o mais forte
  const preferred = [...attacks].sort((a, b) => (b.cooldown ? 1 : 0) - (a.cooldown ? 1 : 0) || average(b.damage) - average(a.damage));

  if (preferred.length) {
    // Anda até onde o golpe preferido alcança (quem prefere um golpe de longe nem precisa chegar perto)
    const path = pathTo(battle, me, target, reach(preferred[0])) ?? [];
    for (const dir of path) {
      if (battle.turn.phase !== 'move' || battle.turn.movesLeft < 1 || checkStep(battle, me, dir).error) break;
      movePlayer(battle, me, dir);
    }
  }
  if (battle.turn.phase === 'move') startActions(battle);

  // Reforços: só quando os anteriores já caíram
  const call = abilitiesOf(me, 'bonus').find(a => a.summon && ready(a));
  if (call && !battle.summons.some(s => s.ownerId === me.id)) {
    lines.push(...applyBonus(battle, me, call, null, target));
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
    return passTurn(battle, [...lines, `⏭️ ${me.name} avançou, mas não alcançou ninguém.`].join('\n'));
  }
  const shim = {
    deferUpdate: async () => {},
    update: async payload => { await battle.message.edit(payload); },
  };
  if (lines.length) await battle.message.channel.send(say(lines.join('\n'))).catch(() => {}); // reforços chegando
  return endTurn(battle, me, shim);
}

module.exports = { pathTo, planTurn, runEnemyTurn };
