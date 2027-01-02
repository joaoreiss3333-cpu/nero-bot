// Duas coisas ficam no jogador durante a luta:
//
// 1) EFEITOS (player.effects): debuffs GENÉRICOS que as magias colocam no alvo (queimadura, preso, sonolento...).
//    São poucos e servem para todas as magias. Cada um é um dado do catálogo EFFECTS:
//      stackable   se aplicar de novo soma stacks (até config.EFFECT_MAX_STACKS); senão só renova a duração
//      dot         dano por stack no fim do turno de quem tem o efeito (a Resistência não reduz: ela só serve para o Bloqueio)
//      drainEnergy energia perdida por stack no fim do turno
//      mods        modificadores enquanto o efeito está ativo (ver getMods); pode ser uma função do estado (força vinda da magia)
//      stackMods   { stacks: mods } -> modificadores extras a partir de N stacks
//      vulnerable  { elemento: multiplicador } -> o dono leva mais dano desse elemento (ou função do estado)
//      endsOnHit   o efeito acaba quando o dono sofre dano direto; endsOnElement: ... só se o golpe for desse elemento
//                  (golpes com `keepsAsleep` na habilidade, como as magias dos Sonhos, não acordam o Sonolento)
//    A duração (turnos), os stacks e a força vêm da habilidade que aplica:
//      applies: [{ effect: 'sangramento', turns: 3, stacks: 1, power: 2, to: 'enemy' | 'self', chance: 0.5 }]
//      `power` é o dano por stack (dano contínuo) ou a chance de errar (Cegueira); `elements` diz os elementos do Vulnerável;
//      `holdsSleep: true` faz o alvo não acordar com golpes enquanto ESSE efeito durar (Fitas do Sono Profundo).
//
// 2) MAGIAS ATIVAS (player.actives): o que uma magia deixa ligado em alguém (normalmente em quem lançou), cada uma do seu
//    jeito. Não são um catálogo: a própria habilidade descreve o que dá, no campo `active`:
//      active: { turns: 3, mods: { damageBonus: 6, damageResist: 0.2 }, lowHpMods, endsOnElement: 'agua', id, name, emoji }
//    (`id` e `name` vêm da habilidade se faltarem; magias com o mesmo `id` renovam a mesma ativa em vez de somar).
//    Outras magias podem exigir uma ativa (`requiresActive: 'mundo_do_glamour'`) ou gastá-la (`consumesActive`).
//
// Os turnos contam no FIM de cada turno de quem tem o efeito/ativa (o dano contínuo também acontece nessa hora).
const C = require('./config');
const { customEmoji, hasIcon } = require('./effectIcons');
const { perksOf, perkSource } = require('./lineages');

// `school`: o atributo mágico de quem aplica que fortalece o efeito (ver boostEntry):
//   'magiaRestricao' -> efeitos que prendem ou travam (mais chance de pegar e chance de durar +1 turno; o Atordoado só a de pegar)
//   'magiaMaldicao'  -> só efeitos que tiram vida a cada turno (mais chance de pegar e mais dano por turno)
//   sem school       -> o número vem fixo da magia (Encharcado, Vulnerável...)
const M = 'magiaMaldicao', Rs = 'magiaRestricao';
const EFFECTS = {
  // Dano por turno
  sangramento: { name: 'Sangramento', emoji: '🩸', school: M, stackable: true, dot: 1, desc: 'Dano a cada turno; acumula.' },
  queimadura: { name: 'Queimadura', emoji: '🔥', school: M, dot: 2, desc: 'Dano a cada turno; a água apaga.' },
  envenenado: { name: 'Envenenado', emoji: '☠️', school: M, stackable: true, dot: 1, desc: 'Dano a cada turno; acumula.' },
  // Elementais
  encharcado: { name: 'Encharcado', emoji: '💧', vulnerable: { relampago: 1.3, gelo: 1.3 }, desc: 'Leva mais dano de relâmpago e gelo; apaga a Queimadura.' },
  congelado: { name: 'Congelado', school: Rs, emoji: '🧊', mods: { noMove: true, noDodge: true }, endsOnElement: 'fogo', desc: 'Não se move nem esquiva; o fogo descongela.' },
  // Controle
  preso: { name: 'Preso', school: Rs, emoji: '🌿', mods: { noMove: true }, desc: 'Não se move (ainda ataca e reage).' },
  imobilizado: { name: 'Imobilizado', school: Rs, emoji: '⛓️', mods: { noMove: true, noDodge: true }, desc: 'Não se move nem esquiva.' },
  paralisado: { name: 'Paralisado', school: Rs, emoji: '🕰️', mods: { noMove: true, noReact: true }, desc: 'Não se move nem reage (ainda ataca).' },
  selado: { name: 'Selado', school: Rs, emoji: '🔒', mods: { noMagic: true }, desc: 'Não consegue usar magias (ainda usa golpes físicos e as reações básicas).' },
  atordoado: { name: 'Atordoado', school: Rs, emoji: '💫', mods: { noAct: true, noMove: true, noReact: true, skipTurn: true }, desc: 'Perde o turno inteiro. Depois, não pode ser atordoado de novo até jogar um turno.' }, // +1 turno seria forte demais
  sonolento: {
    name: 'Sonolento', emoji: '😴', stackable: true, endsOnHit: true,
    mods: { oneAction: true }, stackMods: { 3: { noAct: true } }, // com 3 stacks o alvo dorme de vez
    desc: 'Só uma ação por turno; com 3 acúmulos dorme. Acorda ao levar um golpe.',
  },
  lentidao: { name: 'Lentidão', school: Rs, emoji: '🐌', mods: { moveDelta: -1, dodgeDelta: -0.15 }, desc: 'Anda menos e esquiva menos.' },
  // Sentidos e energia
  cegueira: { name: 'Cegueira', school: Rs, emoji: '🙈', mods: s => ({ missChance: s.power || 0.4 }), desc: 'Chance de errar os golpes (a força vem da magia).' },
  escuridao: { name: 'Escuridão', emoji: '🌑', mods: { visionCap: 2 }, desc: 'Só enxerga alvos a até 2 casas.' },
  sufocamento: { name: 'Sufocamento', school: Rs, emoji: '😮‍💨', drainEnergy: 5, mods: { energyCostMult: 1.5 }, desc: 'Perde energia a cada turno e os golpes custam mais.' },
  // Fraqueza
  enfraquecido: { name: 'Enfraquecido', emoji: '🥀', mods: { magicPct: -0.2 }, desc: 'As magias dele causam menos dano.' },
  vulneravel: { name: 'Vulnerável', emoji: '🎯', vulnerable: s => s.elements ?? {}, desc: 'Leva mais dano de um elemento (definido pela magia).' },
};

// Pontos que `player` tem num atributo (0 para quem não tem ficha, como as invocações)
const attrOf = (player, attr) => player?.attrs?.[attr] ?? 0;

// Bônus que rende cada vez menos (como a Destreza): max × pontos / (pontos + half)
const diminishing = (points, { max, half }) => (points > 0 ? (max * points) / (points + half) : 0);

// Efeitos que seguram o alvo no lugar: quem está assim leva mais dano (holdMult)
const HOLDS = ['preso', 'imobilizado', 'paralisado', 'congelado'];
// Quanto a mais `target` sofre por estar preso: +10%, e mais um pouco por ponto de Restrição de quem bate
function holdMult(attacker, target) {
  if (!HOLDS.some(id => hasEffect(target, id))) return 1;
  const B = C.SPELL_PART_BONUS;
  return 1 + B.holdDamage + attrOf(attacker, Rs) * B.holdDamagePerPoint;
}

// Entrada de `applies` fortalecida pelo atributo de quem aplica (só vale para efeitos no inimigo), a cada ponto:
//   Maldição: a chance de pegar sobe e o dano por turno fica mais forte (vezes a raridade da magia, `ability`)
//   Restrição: a chance de pegar sobe, e o efeito ganha uma chance de durar +1 turno (`turnChance`; Atordoado não)
// As magias das Cinzas usam a Magia de Armadilha no lugar das duas, se ela for maior.
function boostEntry(entry, source, ability) {
  const def = EFFECTS[entry.effect];
  if (!def?.school) return entry;
  const B = C.SPELL_PART_BONUS;
  const points = Math.max(attrOf(source, def.school), ability?.grimoire === 'cinzas' ? attrOf(source, 'magiaArmadilha') : 0);
  const antimagia = ability?.grimoire === 'antimagia'; // sem atributos mágicos: a Força faz os efeitos pegarem mais fácil
  const out = { ...entry };
  if (entry.chance !== undefined) out.chance = Math.min(1, entry.chance + diminishing(antimagia ? attrOf(source, 'forca') : points, B.effectChance) + (source?.gear?.effectChance ?? 0)); // o último é dos itens
  if (def.dot) {
    const base = entry.power ?? def.dot;
    const { scaleOf, powerOf } = require('./clovers'); // aqui dentro: clovers.js depende deste arquivo
    const mult = ability?.grimoire ? scaleOf(source, ability) * powerOf(source, ability, 'damage') : 1;
    out.power = addPct(Math.max(1, Math.round((base + points * B.cursePowerPerPoint * base ** B.cursePowerExp) * mult)), source?.gear?.cursePct ?? 0);
  } else if (def.school === Rs && entry.effect !== 'atordoado' && points > 0) out.turnChance = Math.min(1, points * B.holdTurnPerPoint);
  return out;
}


// Ativa (buff) fortalecida pelo Reforço de quem lançou: os números dos `mods` crescem a cada ponto (a duração não muda).
// Não crescem: bônus sim/não (ex: noMove), efeitos negativos e as casas extras (`moveDelta`: não existe meia casa, e
// arredondar faria o bônus aparecer de uma vez num número fixo de pontos).
function boostActive(spec, caster, attr = 'magiaReforco') { // `attr`: o atributo que fortalece o buff (as formas do Anti Magia usam a Força)
  const points = attrOf(caster, attr);
  if (points <= 0) return spec;
  const B = C.SPELL_PART_BONUS;
  const mult = 1 + points * B.reinforcementPerPoint;
  const scale = mods => mods && Object.fromEntries(Object.entries(mods).map(([k, v]) => {
    if (typeof v !== 'number' || v <= 0 || k === 'energyCostMult' || k === 'visionCap' || k === 'moveDelta' || k === 'missChance') return [k, v];
    if (k === 'damageResist' || k === 'magicResist') return [k, Math.min(B.reinforcementResistCap, v * mult)];
    if (k === 'damagePct' || k === 'magicPct') return [k, Math.min(B.reinforcementDamageCap, v * mult)];
    if (k === 'physicalPct') return [k, Math.min(B.reinforcementPhysicalCap, v * mult)];
    if (k === 'dodgeDelta') return [k, Math.min(B.reinforcementDodgeCap, v * mult)];
    if (k === 'damageBonus') return [k, Math.round(v * mult)];
    return [k, v * mult];
  }));
  return { ...spec, mods: scale(spec.mods), lowHpMods: scale(spec.lowHpMods) };
}

const getEffect = id => EFFECTS[id];
// Emoji do efeito nas mensagens do Discord: o ícone desenhado, se registrado. O site usa o `emoji` comum.
const emojiOf = id => customEmoji(id) ?? EFFECTS[id].emoji;
// Mesma ideia para uma magia ativa (o ícone é o do `id` dela, ou o do `icon`, quando várias magias acendem a mesma ativa)
const iconIdOf = (id, a) => a.icon ?? id;
const activeEmoji = a => customEmoji(iconIdOf(a.id, a)) ?? a.emoji ?? '✨';
// Magias ativas (as que têm ícone) e efeitos que estão em `player`, para desenhar no painel
const listStatus = player => [
  ...Object.entries(activesOf(player)).filter(([id, a]) => hasIcon(iconIdOf(id, a))).map(([id, a]) => ({ id: iconIdOf(id, a), name: a.name, stacks: 1, turns: a.turns })),
  ...Object.entries(effectsOf(player)).map(([id, s]) => ({ id, name: EFFECTS[id].name, stacks: s.stacks, turns: s.turns })),
];

const NEUTRAL_MODS = () => ({
  moveDelta: 0, dodgeDelta: 0, damageBonus: 0, critChance: 0, missChance: 0, magicResist: 0, damageResist: 0, // magicResist: fração do dano de magia que o dono não sofre
  visionCap: Infinity, energyCostMult: 1, magicPct: 0, physicalPct: 0, damagePct: 0, // magicPct: fração a mais no dano das magias; physicalPct: nos golpes físicos; damagePct: em qualquer golpe (os buffs)
  noMove: false, noAct: false, noReact: false, noDodge: false, noMagic: false, oneAction: false, skipTurn: false,
});

function mergeMods(total, mods) {
  for (const [key, value] of Object.entries(mods)) {
    if (typeof value === 'boolean') total[key] = total[key] || value;
    else if (key === 'energyCostMult') total[key] *= value;
    else if (key === 'visionCap') total[key] = Math.min(total[key], value);
    else total[key] += value;
  }
}

// Quem está num duelo (`player.duel`, Corrente de Almas) fica isolado: só ele e o par do duelo se alcançam,
// seja para atacar, proteger ou curar
const canReach = (a, b) => a === b || (!a.duel && !b.duel) || a.duel?.with === b.id;

const effectsOf = player => (player.effects ??= {});
const activesOf = player => (player.actives ??= {});

const hasEffect = (player, id) => !!effectsOf(player)[id];
const hasActive = (player, id) => !!activesOf(player)[id];

// Valor de um campo do catálogo que pode ser fixo ou depender do estado (força vinda da magia)
const resolve = (field, state) => (typeof field === 'function' ? field(state) : field);

// Soma os modificadores de todos os efeitos e magias ativas do jogador
function getMods(player) {
  const total = NEUTRAL_MODS();
  const lowHp = player.hp < player.maxHp / 2;
  for (const [id, state] of Object.entries(effectsOf(player))) {
    const def = EFFECTS[id];
    if (def.mods) mergeMods(total, resolve(def.mods, state));
    for (const [need, mods] of Object.entries(def.stackMods ?? {})) {
      if (state.stacks >= Number(need)) mergeMods(total, mods);
    }
  }
  for (const a of Object.values(activesOf(player))) {
    if (a.mods) mergeMods(total, a.mods);
    if (a.lowHpMods && lowHp) mergeMods(total, a.lowHpMods);
  }
  const blood = perksOf(player); // linhagem: casas e esquiva a mais
  mergeMods(total, { moveDelta: blood.move ?? 0, dodgeDelta: blood.dodge ?? 0 });
  mergeMods(total, { moveDelta: player.gear?.move ?? 0, damageResist: player.gear?.damageResist ?? 0, dodgeDelta: player.gear?.dodge ?? 0, critChance: player.gear?.crit ?? 0 }); // itens equipados
  mergeMods(total, require('./terreno').modsDe(player)); // cobertura da casa (árvore, móveis)
  return total;
}

// Arredonda para um inteiro; a parte quebrada vira a chance de arredondar para cima
const chanceRound = value => Math.floor(value) + (Math.random() < value % 1 ? 1 : 0);

// Valor com uma fração a mais (ou a menos). A sobra que não fecha um ponto vira chance, para o bônus nunca sumir no
// arredondamento: 5 com +8% é 5, com 40% de chance de ser 6.
const addPct = (value, pct) => (pct ? chanceRound(value * (1 + pct)) : value);

// Fração que os itens de `user` somam a uma habilidade. `kind`: 'damage', 'heal' ou 'block'
function itemPct(user, ability, kind) {
  const gear = user.gear ?? {};
  if (kind === 'heal') return gear.healPct ?? 0;
  if (kind === 'block') return gear.blockPct ?? 0;
  const mods = getMods(user);
  // Anti Magia: os golpes dela são físicos para os itens (varinhas e cajados não ajudam)
  if (ability.grimoire !== 'antimagia' && (ability.magic || ability.grimoire)) return (gear.magicPct ?? 0) + mods.magicPct + mods.damagePct;
  return (gear.physicalPct ?? 0) + mods.physicalPct + mods.damagePct;
}

// Resistência (atributo): corta uma porcentagem de qualquer golpe recebido
const bodyResist = p => attrOf(p, 'resistencia') * C.RESIST_PER_POINT;

// Multiplicador de dano que o jogador sofre de um golpe de certo elemento (ex: Encharcado + relâmpago)
function vulnerability(player, element) {
  if (!element) return 1;
  return Object.entries(effectsOf(player)).reduce((mult, [id, state]) => mult * (resolve(EFFECTS[id].vulnerable, state)?.[element] ?? 1), 1);
}

function removeEffect(player, id) {
  delete effectsOf(player)[id];
}

function removeActive(player, id) {
  delete activesOf(player)[id];
}

// Aplica um efeito. Retorna a linha de log (ou '' se nada mudou). Aplicar de novo renova a duração
// (fica a maior) e, se o efeito acumula, soma stacks até o limite.
function applyEffect(player, id, { turns = 2, stacks = 1, power, elements, holdsSleep } = {}) {
  const def = EFFECTS[id];
  if (!def) return '';
  if (perksOf(player).immune?.includes(id)) return `🧬 ${perkSource(player, 'immune').replace(/^o/, 'O')} protege ${player.name}: **${def.name}** não pega.`;
  if (id === 'atordoado' && player.stunGuard) return `💫 ${player.name} acabou de sair de um atordoamento e aguentou firme: não foi atordoado de novo.`;
  const active = effectsOf(player);
  let extra = '';

  // Interações entre efeitos
  if (id === 'queimadura') {
    if (active.encharcado) {
      removeEffect(player, 'encharcado');
      return `💨 O fogo evaporou o **Encharcado** de ${player.name}.`; // o vapor consome as duas coisas
    }
    if (active.congelado) {
      removeEffect(player, 'congelado');
      extra = `\n🧊 O calor descongelou ${player.name}.`;
    }
  }
  if (id === 'encharcado' && active.queimadura) {
    removeEffect(player, 'queimadura');
    extra = `\n💨 A água apagou a **Queimadura** de ${player.name}.`;
  }

  // `cutBy` (Regeneração da Hidra): a ativa se desfaz quando o dono recebe esse efeito
  for (const [key, a] of Object.entries({ ...activesOf(player) })) {
    if (a.cutBy !== id) continue;
    removeActive(player, key);
    extra += `\n✂️ **${a.name}** de ${player.name} foi interrompida.`;
  }

  const current = active[id];
  active[id] = {
    stacks: def.stackable ? Math.min(C.EFFECT_MAX_STACKS, (current?.stacks ?? 0) + stacks) : 1,
    turns: Math.max(current?.turns ?? 0, turns),
    power: Math.max(current?.power ?? 0, power ?? def.dot ?? 0),
  };
  // Vulnerável: os elementos de cada aplicação se somam (fica o maior multiplicador de cada)
  if (elements || current?.elements) {
    const merged = { ...current?.elements };
    for (const [el, mult] of Object.entries(elements ?? {})) merged[el] = Math.max(merged[el] ?? 1, mult);
    active[id].elements = merged;
  }
  if (holdsSleep || current?.holdsSleep) active[id].holdsSleep = true;
  const s = active[id].stacks;
  return `${emojiOf(id)} ${player.name} recebeu **${def.name}**${s > 1 ? ` (x${s})` : ''}${Number.isFinite(active[id].turns) ? ` por ${active[id].turns} turno(s)` : ''}.${extra}`;
}

// Aplica os efeitos de uma habilidade. `hit` = o golpe acertou (efeitos em quem ataca valem sempre).
function applyAbilityEffects(ability, source, target, { hit = true, defaultTo = 'enemy' } = {}) {
  const lines = [];
  // `applyChance` (Faca Paralisadora): um sorteio só decide todos os efeitos da habilidade
  if (ability.applyChance !== undefined && Math.random() >= ability.applyChance) return lines;
  for (const entry of ability.applies ?? []) {
    const to = entry.to ?? defaultTo;
    if (to === 'enemy' && !hit) continue;
    const who = to === 'self' ? source : target;
    let boosted = who !== source ? boostEntry(entry, source, ability) : entry; // Restrição/Maldição só fortalecem o que vai no inimigo
    // Linhagem: quem aplica pode esticar o efeito (Unsworth) e quem recebe pode encurtar (Bruxa). Atordoado não estica.
    if (who !== source) {
      const extra = (entry.effect === 'atordoado' ? 0 : perksOf(source).extendEffects ?? 0) - (perksOf(who).shortenEffects ?? 0);
      if (extra) boosted = { ...boosted, turns: Math.max(1, (boosted.turns ?? 2) + extra) };
    }
    if (boosted.chance !== undefined && Math.random() >= boosted.chance) continue;
    if (boosted.turnChance && Math.random() < boosted.turnChance) boosted = { ...boosted, turns: (boosted.turns ?? 2) + 1 };
    const line = applyEffect(who, boosted.effect, boosted);
    if (line) lines.push(line);
  }
  return lines;
}

// Liga (ou renova) uma magia ativa em `player`. `spec`: { id, name, emoji, turns, mods, lowHpMods, endsOnElement }.
// Retorna a linha de log.
function setActive(player, spec) {
  const current = activesOf(player)[spec.id];
  activesOf(player)[spec.id] = { ...spec, turns: Math.max(current?.turns ?? 0, spec.turns ?? 2) };
  const turns = activesOf(player)[spec.id].turns;
  return `${activeEmoji(spec)} **${spec.name}** ${current ? 'renovada' : 'ativa'} em ${player.name}${Number.isFinite(turns) ? ` por ${turns} turno(s)` : ''}.`;
}

// A magia ativa que a habilidade liga (campo `active`) em `player`. Retorna a linha de log, ou '' se a habilidade não tem.
// `alsoActive`: uma segunda ativa ligada junto (ex: a Investida de Guepardo liga a própria aura e acende o Instinto Selvagem)
// `caster`: quem lançou (o Reforço dele fortalece a ativa); por padrão, o próprio `player`.
// Magias de Criação (veículos e objetos, ex: Carruagem de Aço) não crescem com atributo: a Criação só é requisito para aprender.
const activeGrows = ability => ability.attribute !== 'magiaCriacao' && !ability.item; // itens também não crescem
function applyAbilityActive(ability, player, caster = player) {
  const lines = [];
  const boost = spec => (activeGrows(ability) ? boostActive(spec, caster, ability.attribute === 'forca' ? 'forca' : 'magiaReforco') : spec);
  if (ability.active) lines.push(setActive(player, boost({ id: ability.id, name: ability.name, ...ability.active })));
  if (ability.alsoActive) lines.push(setActive(player, boost(ability.alsoActive)));
  return lines.join('\n');
}

// Remove todos os efeitos (debuffs) do jogador; as magias ativas ficam. Retorna os nomes removidos.
function clearDebuffs(player) {
  const removed = Object.keys(effectsOf(player)).map(id => EFFECTS[id].name);
  player.effects = {};
  return removed;
}

// O jogador levou um golpe direto: acorda o Sonolento (menos com golpes `keepsAsleep`), descongela se foi de fogo e
// desfaz magias ativas que quebram com esse elemento (ex: a Besta Vermelha com água)
function onHit(player, element, { keepsAsleep = false } = {}) {
  const lines = [];
  // `holdsSleep` (Fitas do Sono Profundo): enquanto as fitas prendem o alvo, nenhum golpe o acorda
  if (Object.values(effectsOf(player)).some(s => s.holdsSleep)) keepsAsleep = true;
  for (const id of Object.keys(effectsOf(player))) {
    const def = EFFECTS[id];
    if ((def.endsOnHit && !keepsAsleep) || (def.endsOnElement && def.endsOnElement === element)) {
      removeEffect(player, id);
      lines.push(`${emojiOf(id)} **${def.name}** de ${player.name} acabou ao ser atingido.`);
    }
  }
  for (const [id, a] of Object.entries(activesOf(player))) {
    if (a.endsOnElement && a.endsOnElement === element) {
      removeActive(player, id);
      lines.push(`${activeEmoji(a)} **${a.name}** de ${player.name} se desfez com o golpe.`);
    }
  }
  return lines;
}

// Fim do turno de `player`: dano contínuo, drenagem de energia e contagem regressiva dos efeitos e das magias ativas.
// Retorna { lines, defeated }.
function endOfTurn(player) {
  const lines = [];
  // Linhagem: recupera um pouco de mana (Élfica) ou de vida (Anão) a cada turno
  const blood = perksOf(player);
  if (player.hp > 0) {
    const mana = Math.min(player.maxMana - player.mana, Math.round(player.maxMana * (blood.manaRegen ?? 0)));
    const hp = Math.min(player.maxHp - player.hp, Math.round(player.maxHp * (blood.hpRegen ?? 0)));
    if (mana > 0) { player.mana += mana; lines.push(`🧬 ${player.name} recuperou ${mana} de mana (${perkSource(player, 'manaRegen')}).`); }
    if (hp > 0) { player.hp += hp; lines.push(`🧬 ${player.name} recuperou ${hp} de vida (${perkSource(player, 'hpRegen')}).`); }
  }
  // Itens equipados que devolvem mana ou vida a cada turno
  if (player.hp > 0) {
    const mana = Math.min(player.maxMana - player.mana, chanceRound(player.maxMana * (player.gear?.manaRegen ?? 0)));
    const hp = Math.min(player.maxHp - player.hp, chanceRound(player.maxHp * (player.gear?.hpRegen ?? 0)));
    if (mana > 0) { player.mana += mana; lines.push(`🎒 ${player.name} recuperou ${mana} de mana (equipamento).`); }
    if (hp > 0) { player.hp += hp; lines.push(`🎒 ${player.name} recuperou ${hp} de vida (equipamento).`); }
  }
  player.stunGuard = false; // jogou o turno: pode ser atordoado de novo (se foi este turno que ele perdeu, volta a valer abaixo)
  for (const [id, state] of Object.entries({ ...effectsOf(player) })) {
    const def = EFFECTS[id];
    if (def.dot) {
      const damage = Math.max(1, state.power * state.stacks);
      player.hp = Math.max(0, player.hp - damage);
      lines.push(`${emojiOf(id)} ${player.name} sofreu **${damage}** de dano de ${def.name}.`);
    }
    if (def.drainEnergy) {
      const lost = Math.min(player.energy, def.drainEnergy * state.stacks);
      player.energy -= lost;
      lines.push(`${emojiOf(id)} ${player.name} perdeu ${lost} de energia (${def.name}).`);
    }
    state.turns -= 1;
    if (state.turns <= 0) {
      removeEffect(player, id);
      if (id === 'atordoado') player.stunGuard = true;
      lines.push(`✔️ **${def.name}** de ${player.name} acabou.`);
    }
  }
  for (const [id, a] of Object.entries({ ...activesOf(player) })) {
    // `regen` (Manto da Fênix): a ativa devolve vida e energia no fim de cada turno de quem a tem
    if (a.regen && player.hp > 0) {
      const hp = Math.min(player.maxHp - player.hp, (a.regen.hp ?? 0) + Math.round(player.maxHp * (a.regen.hpPct ?? 0)));
      const energy = Math.min(player.maxEnergy - player.energy, a.regen.energy ?? 0);
      player.hp += hp;
      player.energy += energy;
      const got = [hp && `${hp} de vida`, energy && `${energy} de energia`].filter(Boolean).join(' e ');
      if (got) lines.push(`${activeEmoji(a)} ${player.name} recuperou ${got} (${a.name}).`);
    }
    a.turns -= 1;
    if (a.turns <= 0) {
      removeActive(player, id);
      lines.push(`✔️ **${a.name}** de ${player.name} acabou.`);
      if (a.then) lines.push(setActive(player, a.then)); // ex: a ressaca do Escorpião Mágico
    }
  }
  return { lines, defeated: player.hp === 0 };
}

// Texto curto das magias ativas e dos efeitos, para o painel. Ex: "🐺 Instinto Selvagem (2t) • 🔥 Queimadura (2t) • 🩸 Sangramento x3 (1t)"
function describeEffects(player) {
  const turns = t => (Number.isFinite(t) ? ` (${t}t)` : '');
  return [
    require('./terreno').statusDe(player), // no alto, coberto, escondido
    ...Object.values(activesOf(player)).map(a => `${activeEmoji(a)} ${a.name}${turns(a.turns)}`),
    ...Object.entries(effectsOf(player)).map(([id, s]) => `${emojiOf(id)} ${EFFECTS[id].name}${s.stacks > 1 ? ` x${s.stacks}` : ''}${turns(s.turns)}`),
  ].filter(Boolean).join(' • ');
}

module.exports = {
  EFFECTS, canReach, getEffect, emojiOf, listStatus, hasEffect, hasActive, getMods, vulnerability, bodyResist, holdMult, applyEffect, applyAbilityEffects, boostEntry, boostActive,
  setActive, applyAbilityActive, addPct, chanceRound, itemPct, removeEffect, removeActive, clearDebuffs, onHit, endOfTurn, describeEffects,
};
