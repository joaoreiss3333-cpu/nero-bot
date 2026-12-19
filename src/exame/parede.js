// Regras da 3ª fase do exame: a Parede Rúnica. Aqui só tem conta (nada de Discord), para dar para testar com um script.
//
// A parede é uma grade de blocos. Em cada rodada o candidato escolhe UMA magia do próprio grimório e a parede reage ao que a
// magia tem: dano (com o atributo dele, como na batalha), área, ignorar bloqueio, custo de mana, recarga, invocação, buff de
// golpe, dano por turno (Maldição) e prender (Restrição). Magia sem uso na parede (esquiva, defesa, reação...) nem aparece.
//   - Um bloco brilha: é o PONTO FRACO. O golpe cai nele primeiro e, quebrado, a parede racha e passa a levar mais dano.
//   - Dois blocos têm armadura rúnica: levam metade do dano, a não ser que a magia ignore o bloqueio.
//   - Os blocos feridos se regeneram um pouco por rodada, a não ser que uma magia de Restrição prenda a parede.
// Os números são provisórios (balanceamento fica para a revisão geral).
const B = require('../combat/battle');
const { rollPower, attributeBonus, powerOf } = require('../combat/clovers');

const COLS = 5, ROWS = 3, ROUNDS = 5;
const BLOCK_HP = 30; // vida de cada bloco (a parede inteira: 15 × 30 = 450)
const ARMOR_FACTOR = 0.5; // bloco com armadura rúnica leva isso do dano
const CRACK_BONUS = 0.25; // depois do ponto fraco quebrado, a parede leva isso a mais
const REGEN = 4; // vida que cada bloco ferido recupera por rodada
const BREATH = 0.2; // fração da mana máxima que "Respirar" devolve
const AREA_SHARE = 0.4, AREA_RADIUS = 2; // área: até quantos blocos de distância (no máximo) e quanto do dano passa para os blocos em volta (magia de área sem `splash`)
const SUMMON_MULT = 2; // a invocação bate na parede todo turno: dano médio × quantidade × isto
const BURN_SHARE = 0.3, BURN_TURNS = 2; // Maldição: parte do golpe que continua rachando a parede
const HOLD_TURNS = 2; // Restrição: rodadas em que a parede não se regenera
const POINTS = { wall: 80, weak: 10, perRoundLeft: 5 }; // até 80 pelo tanto quebrado + 10 pelo ponto fraco + 5 por rodada que sobrar (se quebrar tudo)

const SIZE = COLS * ROWS;
const rowOf = i => Math.floor(i / COLS), colOf = i => i % COLS;
const dist = (a, b) => Math.abs(rowOf(a) - rowOf(b)) + Math.abs(colOf(a) - colOf(b));
const mid = ([a, b]) => (a + b) / 2;

// O desenho da parede de uma rodada de exame: o mesmo para todos os candidatos (para ser justo)
function newLayout(rng = Math.random) {
  const pool = [...Array(SIZE).keys()];
  const pick = () => pool.splice(Math.floor(rng() * pool.length), 1)[0];
  const mark = pick();
  return { mark, armored: [pick(), pick()] };
}

function newWall(layout) {
  return {
    blocks: Array.from({ length: SIZE }, (_, i) => ({ hp: BLOCK_HP, armored: layout.armored.includes(i) })),
    mark: layout.mark, cracked: false, burns: [], hold: 0,
  };
}
const standing = wall => wall.blocks.map((b, i) => (b.hp > 0 ? i : -1)).filter(i => i >= 0);
const wallHp = wall => wall.blocks.reduce((s, b) => s + Math.max(0, b.hp), 0);
const isBroken = wall => wallHp(wall) <= 0;

// Tira `amount` da parede: cai no bloco `target` (o ponto fraco, se não escolheram) ou no bloco em pé mais perto dele, e o que sobra passa para o próximo.
// `spread`: { radius, share } para magia de área (os blocos em volta do último atingido levam parte do dano).
function hitWall(wall, amount, { ignoreBlock = false, spread = null, target = wall.mark } = {}) {
  const before = standing(wall).length, hpBefore = wallHp(wall), markStanding = wall.blocks[wall.mark].hp > 0;
  const hit = [];
  const strike = (value, order) => {
    let left = value * (wall.cracked ? 1 + CRACK_BONUS : 1);
    for (const i of order) {
      if (left <= 0) break;
      const b = wall.blocks[i];
      if (b.hp <= 0) continue;
      const factor = b.armored && !ignoreBlock ? ARMOR_FACTOR : 1;
      const used = Math.min(left, b.hp / factor);
      b.hp -= used * factor; left -= used; hit.push(i);
    }
  };
  const byDistance = from => standing(wall).sort((a, b) => dist(a, from) - dist(b, from) || a - b);
  strike(amount, byDistance(target)); // cai no bloco escolhido (ou no ponto fraco, se ninguém escolheu) e, se ele já caiu, no mais perto
  if (spread && hit.length) {
    const center = hit[hit.length - 1];
    strike(amount * spread.share, byDistance(center).filter(i => dist(i, center) <= spread.radius && !hit.includes(i)));
  }
  const markBroken = markStanding && wall.blocks[wall.mark].hp <= 0;
  if (markBroken) wall.cracked = true;
  return { removed: Math.round(hpBefore - wallHp(wall)), blocks: before - standing(wall).length, markBroken };
}

// ---------- o personagem e as magias que servem na parede ----------
// A ficha vira o mesmo personagem da batalha (atributos, trevos, linhagem...), com mana cheia
function newCandidate(user) {
  const player = B.newPlayer({ id: user.id, name: user.name, avatarUrl: user.avatarUrl }, 0);
  return { id: user.id, name: user.name, player, mana: player.maxMana, wall: null, cooldowns: {}, actives: {}, boost: 0, summons: [], done: false };
}

const isMagic = a => !!(a.magic || a.grimoire);

// Como a parede enxerga a magia: golpe, invocação, mana, reforço (buff de golpe) ou preparo (liga outra magia). null = não serve.
// As magias do candidato que servem na parede agora (já fora de recarga e com mana), com o que cada uma faz
function optionsFor(c) {
  const ids = B.ownedIds(c.player);
  const all = ids.map(id => B.abilityOf(c.player, id)).filter(Boolean);
  const out = [];
  for (const a of all) {
    const kind = isMagic(a) ? kindOfAbility(a, all) : null;
    if (!kind) continue;
    if (a.requiresActive && !c.actives[a.requiresActive]) continue;
    const cost = B.abilityCost(c.player, a);
    out.push({ id: a.id, name: a.name, emoji: a.emoji, kind, cost, cooldown: c.cooldowns[a.id] ?? 0, affordable: c.mana >= cost, ability: a });
  }
  return out;
}
function kindOfAbility(a, all) {
  if (a.type === 'reaction' || a.hpCost) return null;
  if (a.damage && (a.type === 'attack' || a.type === 'bonus')) return 'hit';
  if (a.summon && !a.summon.onlyWhile) return 'summon';
  if (a.restoreMana) return 'mana';
  if (a.active?.mods?.magicPct > 0) return 'boost';
  if (a.active && all.some(x => x.requiresActive === a.id)) return 'prep';
  return null;
}
const usable = o => o.affordable && o.cooldown <= 0;

// Estimativa (sem sortear) do que a magia faz, para o menu
function describe(c, o) {
  const a = o.ability;
  if (o.kind === 'hit') {
    const lo = Math.round((a.damage[0] + attributeBonus(c.player, a)) * powerOf(c.player, a, 'damage'));
    const hi = Math.round((a.damage[1] + attributeBonus(c.player, a)) * powerOf(c.player, a, 'damage'));
    return `dano ${lo === hi ? lo : `${lo}-${hi}`}${a.splash || a.area ? ' · área' : ''}${a.ignoreBlock ? ' · fura armadura' : ''}${a.attribute === 'magiaMaldicao' ? ' · racha depois' : ''}${a.attribute === 'magiaRestricao' ? ' · trava a regeneração' : ''}`;
  }
  if (o.kind === 'summon') return `invoca ${a.summon.count ?? 1}, bate sozinho todo turno`;
  if (o.kind === 'mana') return `devolve ~${Math.round(mid(a.restoreMana))} de mana`;
  if (o.kind === 'boost') return `próximo golpe +${Math.round(a.active.mods.magicPct * 100)}%`;
  return 'prepara outra magia';
}

// ---------- a rodada de UM candidato ----------
// `choice`: id de uma magia, 'respirar' ou nada. Devolve as linhas do que aconteceu. Mexe em `c` (mana, parede...).
function playRound(c, choice, roundsLeft, opts = {}) {
  const wall = c.wall, lines = [];
  for (const id of Object.keys(c.cooldowns)) c.cooldowns[id] = Math.max(0, c.cooldowns[id] - 1);
  // o que já estava rolando: invocações batem sozinhas e a Maldição segue rachando
  let passive = 0;
  for (const s of c.summons) passive += s;
  for (const b of wall.burns) passive += b.dmg;
  wall.burns = wall.burns.map(b => ({ ...b, turns: b.turns - 1 })).filter(b => b.turns > 0);
  if (passive > 0) {
    const r = hitWall(wall, passive);
    lines.push(`🌀 invocações e rachaduras: **${r.removed}**${r.blocks ? ` (${r.blocks} bloco${r.blocks > 1 ? 's' : ''})` : ''}${r.markBroken ? ' · 🌟 ponto fraco quebrado!' : ''}`);
  }
  const o = choice && choice !== 'respirar' ? optionsFor(c).find(x => x.id === choice) : null;
  if (o && usable(o) && !isBroken(wall)) {
    const a = o.ability;
    c.mana -= o.cost;
    if (a.cooldown) c.cooldowns[a.id] = a.cooldown + 1; // +1: o desconto do começo da próxima rodada não conta
    if (a.consumesActive) delete c.actives[a.consumesActive];
    if (o.kind === 'hit') {
      let dmg = rollPower(c.player, a, a.damage);
      dmg = Math.round(dmg * (1 + c.boost));
      const boosted = c.boost > 0; c.boost = 0;
      const spread = a.splash ? { radius: Math.min(a.splash.radius, AREA_RADIUS), share: a.splash.share }
        : a.area ? { radius: Math.min(a.area.radius, AREA_RADIUS), share: AREA_SHARE } : null;
      const target = Number.isInteger(opts.target) && opts.target >= 0 && opts.target < SIZE ? opts.target : wall.mark;
      const r = hitWall(wall, dmg, { ignoreBlock: !!a.ignoreBlock, spread, target });
      if (a.attribute === 'magiaMaldicao') wall.burns.push({ dmg: Math.max(1, Math.round(dmg * BURN_SHARE)), turns: BURN_TURNS });
      if (a.attribute === 'magiaRestricao') wall.hold = HOLD_TURNS + 1;
      lines.push(`${o.emoji ?? '✨'} **${a.name}**: **${r.removed}** de dano${boosted ? ' (reforçado)' : ''}${target !== wall.mark ? ` · mirou na linha ${rowOf(target) + 1}, coluna ${colOf(target) + 1}` : ''}${r.blocks ? ` · ${r.blocks} bloco${r.blocks > 1 ? 's' : ''} caíram` : ''}${r.markBroken ? ' · 🌟 ponto fraco quebrado!' : ''}${a.attribute === 'magiaMaldicao' ? ' · a rachadura continua' : ''}${a.attribute === 'magiaRestricao' ? ' · a parede travou' : ''}`);
    } else if (o.kind === 'summon') {
      const per = (mid(a.summon.damage ?? [2, 4]) * (a.summon.count ?? 1) + attributeBonus(c.player, a) * 0.3) * SUMMON_MULT;
      c.summons.push(Math.max(1, Math.round(per)));
      lines.push(`${o.emoji ?? '🐾'} **${a.name}**: invocou ${a.summon.count ?? 1}, que bate${(a.summon.count ?? 1) > 1 ? 'm' : ''} na parede todo turno`);
    } else if (o.kind === 'mana') {
      const got = Math.max(0, Math.min(c.player.maxMana - c.mana, rollPower(c.player, a, a.restoreMana)));
      c.mana += got;
      lines.push(`${o.emoji ?? '💧'} **${a.name}**: recuperou **${got}** de mana`);
    } else if (o.kind === 'boost') {
      c.boost = Math.max(c.boost, a.active.mods.magicPct);
      lines.push(`${o.emoji ?? '⬆️'} **${a.name}**: o próximo golpe sai ${Math.round(c.boost * 100)}% mais forte`);
    } else {
      c.actives[a.id] = true;
      lines.push(`${o.emoji ?? '✨'} **${a.name}**: pronto, libera outra magia`);
    }
  } else if (choice && choice !== 'respirar' && !isBroken(wall)) {
    lines.push('💨 não conseguiu usar a magia escolhida (sem mana ou em recarga)');
  } else if (!isBroken(wall)) {
    const got = Math.min(c.player.maxMana - c.mana, Math.round(c.player.maxMana * BREATH));
    c.mana += got;
    lines.push(got > 0 ? `😮‍💨 respirou: +**${got}** de mana` : '😮‍💨 descansou (a mana já estava cheia)');
  }
  // a parede se regenera (se não estiver travada)
  if (wall.hold > 0) wall.hold--;
  else if (!isBroken(wall)) for (const b of wall.blocks) if (b.hp > 0 && b.hp < BLOCK_HP) b.hp = Math.min(BLOCK_HP, b.hp + REGEN);
  if (isBroken(wall)) { c.done = true; c.leftOver = roundsLeft; }
  return lines;
}

// Pontos de quem está com esta parede agora. `roundsLeft`: rodadas que sobraram quando terminou de quebrar
function pointsFor(c) {
  const wall = c.wall, total = SIZE * BLOCK_HP;
  const frac = 1 - wallHp(wall) / total;
  const weak = wall.blocks[wall.mark].hp <= 0;
  return Math.round(frac * POINTS.wall) + (weak ? POINTS.weak : 0) + (isBroken(wall) ? (c.leftOver ?? 0) * POINTS.perRoundLeft : 0);
}

// A parede em emoji, uma linha de 15: 🌟 ponto fraco em pé, 🛡️ armadura, 🟫 inteiro, 🟧 ferido, ⬛ caiu
function wallLine(wall) {
  return wall.blocks.map((b, i) => (b.hp <= 0 ? '⬛' : i === wall.mark ? '🌟' : b.armored ? '🛡️' : b.hp < BLOCK_HP ? '🟧' : '🟫')).join('');
}
// Como está o bloco `i`: mark (ponto fraco em pé), armor (armadura em pé), whole, hurt ou gone (caiu)
const blockState = (wall, i) => { const b = wall.blocks[i]; return b.hp <= 0 ? 'gone' : i === wall.mark ? 'mark' : b.armored ? 'armor' : b.hp < BLOCK_HP ? 'hurt' : 'whole'; };
const wallPercent = wall => Math.round((1 - wallHp(wall) / (SIZE * BLOCK_HP)) * 100);

module.exports = {
  COLS, ROWS, ROUNDS, BLOCK_HP, POINTS, BREATH,
  newLayout, newWall, hitWall, wallHp, isBroken, newCandidate, optionsFor, usable, describe, playRound, pointsFor, wallLine, wallPercent, blockState,
};
