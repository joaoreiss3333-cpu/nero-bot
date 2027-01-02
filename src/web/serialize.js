// Transforma as fichas e as magias do bot no JSON que o site mostra (só dados, sem funções).
const { abilities, resolveAbility, typeLabel } = require('../combat/abilities');
const { grimoires, getGrimoire, baseOf, RARITIES } = require('../combat/grimoires');
const spirits = require('../combat/spirits');
const demons = require('../combat/demons');
const { cloversOf, rarityScale, attributeBonus } = require('../combat/clovers');
const lineage = require('../combat/lineages');
const traits = require('../combat/traits');
const { CATEGORIES, RARITIES: ITEM_RARITIES, inventoryOf, getItem } = require('../combat/items');
const { SLOTS, equippedOf, usesLeft } = require('../combat/equipment');
const economy = require('../combat/economy');
const crafting = require('../combat/crafting');
const hunger = require('../combat/hunger');
const { EFFECTS, getEffect } = require('../combat/effects');
const activeName = id => abilities[id]?.name ?? id;
const { learnCost, learnBlocker, nextStep, rankOf, attributeRequirements, spiritTree, demonTree, segundoTree } = require('../combat/characters');
const { segundoDe } = require('../combat/segundoGrimorio');
const { ATTRIBUTES, isMagicAttr, antiMagicBonus, xpToNext, maxHp, maxMana, maxEnergy, speed, capFor } = require('../combat/progression');
const C = require('../combat/config');
const { grimoireImagePath } = require('../combat/profileView');
const { DUNGEONS } = require('../dungeon/dungeons');
const Q = require('../missions/quests-config');
const ranks = require('../merits/ranks');
const { SQUADS } = require('../merits/store');
const broom = require('../exame/vassoura');
const wall = require('../exame/parede');
const { POINTS: DUEL_POINTS } = require('../exame/duelo');


const fs = require('fs');
const path = require('path');

const GIF_DIR = path.join(__dirname, '..', '..', 'assets', 'gifs');
// Só manda o GIF se o arquivo já estiver em assets/gifs (magia nova sem GIF mostra a inicial no site)
const gifUrl = gif => (!gif ? null : /^https?:/.test(gif) ? gif
  : fs.existsSync(path.join(GIF_DIR, gif)) ? `/gifs/${encodeURIComponent(gif)}` : null);

// Arte desenhada da árvore: ícone da magia (site/img/magias/<id>.png) e fundo do grimório (site/img/arvores/<id>.jpg).
// Sem o arquivo, a árvore mostra o GIF num círculo e o fundo comum. A data do arquivo na URL fura o cache do navegador.
const IMG_DIR = path.join(__dirname, '..', '..', 'site', 'img');
function artUrl(dir, file) {
  const full = path.join(IMG_DIR, dir, file);
  return fs.existsSync(full) ? `/img/${dir}/${file}?v=${Math.round(fs.statSync(full).mtimeMs / 1000)}` : null;
}
const treeArt = id => artUrl('arvores', `${id}.jpg`) ?? (baseOf(id) !== id ? treeArt(baseOf(id)) : null); // o evoluído sem fundo próprio usa o do comum

// Os bônus de uma magia ativa, em frases curtas. Ex: "+6 de dano, -20% de dano recebido"
function describeMods(mods = {}) {
  const out = [];
  if (mods.damagePct) out.push(`+${Math.round(mods.damagePct * 100)}% de dano`);
  if (mods.magicPct) out.push(`+${Math.round(mods.magicPct * 100)}% de dano das magias`);
  if (mods.physicalPct) out.push(`+${Math.round(mods.physicalPct * 100)}% de dano dos golpes físicos`);
  if (mods.damageBonus) out.push(`+${mods.damageBonus} de dano`);
  if (mods.missChance) out.push(`${Math.round(mods.missChance * 100)}% de chance de errar`);
  if (mods.damageResist) out.push(`-${Math.round(mods.damageResist * 100)}% de dano recebido`);
  if (mods.magicResist) out.push(`-${Math.round(mods.magicResist * 100)}% de dano de magia recebido`);
  if (mods.moveDelta) out.push(`${mods.moveDelta > 0 ? '+' : ''}${mods.moveDelta} casa(s) de movimento`);
  if (mods.dodgeDelta) out.push(`${mods.dodgeDelta > 0 ? '+' : ''}${Math.round(mods.dodgeDelta * 100)}% de esquiva`);
  if (mods.critChance) out.push(`+${Math.round(mods.critChance * 100)}% de crítico`);
  return out.join(', ');
}

// Frase da magia ativa que a habilidade liga. Ex: "🐺 Instinto Selvagem por 2 turno(s): +3 de dano, +1 casa(s) de movimento"
function describeActive(spec, fallbackName, { linked = false } = {}) {
  const bonus = [describeMods(spec.mods), spec.regen && `recupera vida${spec.regen.energy ? ` e ${spec.regen.energy} de energia` : ''} a cada fim de turno`].filter(Boolean).join(', ');
  const low = spec.lowHpMods && describeMods(spec.lowHpMods);
  return `${spec.emoji ?? '✨'} ${spec.name ?? fallbackName}${linked ? ' enquanto existir' : spec.turns ? ` por ${spec.turns} turno(s)` : ''}`
    + `${bonus ? `: ${bonus}` : ''}${low ? `; com menos da metade da vida, mais ${low}` : ''}`
    + `${spec.cutBy ? ` (só ${getEffect(spec.cutBy).name} interrompe)` : ''}`
    + `${spec.endsOnElement ? ` (acaba com um golpe de ${spec.endsOnElement === 'agua' ? 'água' : spec.endsOnElement})` : ''}`;
}

// Todas as magias ativas que as habilidades ligam, com o mesmo emoji e nome das frases de `describeActive`
// (o site usa para trocar o emoji pelo ícone desenhado)
function activeSpells() {
  const out = new Map();
  for (const a of Object.values(abilities)) {
    for (let rank = 1; rank <= (a.ranks?.length ?? 0) + 1; rank++) {
      const r = resolveAbility(a, rank);
      for (const [spec, fallback] of [[r.active, a], [r.allyActive, a], [r.selfActive, a], [r.alsoActive, r.alsoActive], [r.summon?.linkedActive, a]]) {
        if (!spec) continue;
        // formas que dividem uma ativa mas têm ícone próprio (`icon`, sem nome próprio): cada uma vira uma entrada com o ícone dela
        const id = !spec.name && spec.icon ? spec.icon : spec.id ?? fallback.id;
        out.set(id, { id, name: spec.name ?? fallback.name, emoji: spec.emoji ?? '✨' });
      }
    }
  }
  return [...out.values()];
}

// Os detalhes de combate da magia num determinado rank, como frases curtas
// Um efeito do `applies` de uma magia, numa linha (ex: "☠️ Envenenado x2 por 4 turno(s)")
function describeApplied(e) {
  const fx = getEffect(e.effect);
  if (!fx) return null;
  return `${fx.emoji} ${fx.name}${e.stacks > 1 ? ` x${e.stacks}` : ''}${e.effect === 'cegueira' && e.power ? ` (${Math.round(e.power * 100)}% de erro)` : ''}${e.elements ? ` a ${Object.entries(e.elements).map(([el, m]) => `${el} (+${Math.round((m - 1) * 100)}%)`).join(', ')}` : ''}${e.turns ? ` por ${e.turns} turno(s)` : ''}${e.chance ? ` (${Math.round(e.chance * 100)}%)` : ''}${e.holdsSleep ? ': enquanto durar, golpes não acordam o alvo' : ''}${e.to === 'self' ? ' em você' : ''}`;
}

// "Dano 16–23, +4,5 por ponto de Magia de Ataque": a base e o que cada ponto soma, já com a raridade do grimório
function describeNumber(label, a, range, kind) {
  const scale = rarityScale(a);
  const per = attributeBonus({ attrs: { [a.attribute]: 1 } }, a, range, kind) * scale;
  const num = n => String(Math.round(n * 10) / 10).replace('.', ',');
  return `${label} ${Math.round(range[0] * scale)}–${Math.round(range[1] * scale)}${per ? `, +${num(per)} por ponto de ${ATTRIBUTES[a.attribute]}` : ''}`;
}

function details(a) {
  const out = [];
  if (a.attribute) out.push(`Atributo: ${ATTRIBUTES[a.attribute]}`); // o atributo principal da magia (o que aumenta o número dela)
  if (a.damage) out.push(describeNumber('Dano', a, a.damage, 'damage'));
  if (a.heal) out.push(describeNumber(a.allyActive?.regen ? 'Recupera (dividido por turno)' : 'Cura', a, a.heal, 'heal'));
  if (a.absorb) out.push(describeNumber('Absorve', a, a.absorb, 'block'));
  if (a.range) out.push(`Alcance ${a.range}`);
  if (a.targetRange) out.push(`Alcance ${a.targetRange}`);
  if (a.area) out.push(a.area.radius >= 99 ? 'Pega todos os inimigos' : a.area.atTarget ? `Área de ${a.area.radius} casa(s) em volta do alvo` : `Área de ${a.area.radius} casas`);
  if (a.radius) out.push(`Raio de ${a.radius} casas`);
  if (a.splash) out.push(`Respingo: ${Math.round(a.splash.share * 100)}% do dano a até ${a.splash.radius} casa(s) do alvo`);
  if (a.ignoreBlock) out.push('Ignora Bloqueio');
  if (a.momentum) out.push(`Embalo: +${Math.round(a.momentum * 100)}% de dano por casa andada no turno${Number.isFinite(a.momentumCap) ? ` (até +${Math.round(a.momentumCap * 100)}%)` : ''}`);
  if (a.hpCost) out.push(`Consome ${Math.round(a.hpCost * 100)}% da sua vida máxima (nunca mata)`);
  if (a.pierceBlock) out.push(`Passa pelas brechas: o Bloqueio segura só ${Math.round((1 - a.pierceBlock) * 100)}% do normal`);
  if (a.cutsThrough) out.push('Funciona até contra golpes que ignoram Bloqueio');
  if (a.guardsAllies) out.push(`Também protege um aliado a até ${a.guardsAllies} casas que for atacado`);
  if (a.fateBonus) out.push(`+${Math.round(a.fateBonus * 100)}% de chance quando o golpe seria fatal`);
  if (a.thorns) out.push(`Espinhos: ${a.thorns[0]}–${a.thorns[1]} de dano em quem atacar (cresce com ${ATTRIBUTES[a.attribute]})`);
  if (a.notVsArea) out.push('Não funciona contra golpes em área (cone, explosão ou em volta)');
  if (a.physicalBonus) out.push(`Absorve +${Math.round((a.physicalBonus - 1) * 100)}% contra ataques físicos`);
  if (a.weakVsSplash) out.push(`Só cobre uma direção: contra golpes em área absorve ${Math.round(a.weakVsSplash * 100)}%`);
  for (const [el, m] of Object.entries(a.elementBonus ?? {})) out.push(`Absorve +${Math.round((m - 1) * 100)}% contra magia de ${el === 'relampago' ? 'relâmpago' : el}`);
  if (a.speedBonus) out.push(`Absorve +${Math.round((a.speedBonus - 1) * 100)}% contra golpes difíceis de esquivar`);
  if (a.charge) out.push('Se acertar, você avança até o outro lado do alvo');
  if (a.detonate) out.push(`No fim do turno do alvo, o calor explode (${Math.round(a.detonate.share * 100)}% do dano) nele e em quem estiver a até ${a.detonate.radius} casa(s)`);
  if (a.ifBurning) out.push(`Em alvo já com Queimadura: ${a.ifBurning.map(describeApplied).join(', ')}`);
  if (a.bomb) out.push(`Área de ${a.bomb.radius} casa(s) em volta do alvo, marcada no mapa: explode no fim do seu próximo turno`);
  if (a.soulChain) out.push(`Puxa o alvo para o seu lado e divide a mana dos dois; ambos ficam ${getEffect('preso').emoji} Presos por ${a.soulChain} turnos`, `Nivela o duelo: vida máxima e atributos andam ${Math.round(C.SOUL_DUEL_EQUALIZE * 100)}% do caminho até a média (a vida atual mantém a mesma porcentagem)`, 'Ninguém de fora ataca, protege ou cura os dois; tudo volta ao normal quando a corrente acaba');
  if (a.ignoresPierce) out.push('Nada passa pelas brechas: segura inteiro até golpes que atravessam defesas');
  for (const id of a.cleanses ?? []) out.push(`Remove ${getEffect(id).emoji} ${getEffect(id).name}`);
  if (a.drown) out.push(`Em alvo já Preso ou Imobilizado: causa o dano e aplica ${a.drown.map(describeApplied).join(', ')}`);
  if (a.magicBonus) out.push(`Absorve +${Math.round((a.magicBonus - 1) * 100)}% contra magias`);
  for (const id of a.removesEffects ?? []) {
    const fx = getEffect(id);
    if (fx) out.push(`Tira ${fx.emoji} ${fx.name} do alvo`);
  }
  if (a.cursedBonus) out.push(`Contra alvos amaldiçoados: +${Math.round((a.cursedBonus - 1) * 100)}% de dano e absorve ${a.cursedDrain} de mana`);
  if (a.lifesteal) out.push(`Recupera ${Math.round(a.lifesteal * 100)}% do dano causado em vida`);
  if (a.requiresTargetEffect) out.push(`Só em alvos com ${getEffect(a.requiresTargetEffect)?.name}`);
  if (a.dodgePenalty >= 1) out.push('Impossível de esquivar');
  else if (a.dodgePenalty > 0) out.push(`-${Math.round(a.dodgePenalty * 100)}% de esquiva do alvo`);
  else if (a.dodgePenalty < 0) out.push(`Golpe lento: +${Math.round(-a.dodgePenalty * 100)}% de esquiva do alvo`);
  if (a.ignoresSpeed) out.push('A velocidade do golpe não reduz a chance de esquiva');
  if (a.piercesDarkness) out.push('A Magia de Escuridão não consegue absorver (ignora a Lua Negra e as defesas da Escuridão)');
  if (a.onlyVsMagic) out.push('Só contra magia');
  if (a.onlyVsElement) out.push(`Só contra magia de ${a.onlyVsElement}`);
  if (a.senseText) out.push('Ao acertar, mostra a mana atual do alvo');
  if (a.reflect) out.push(`Devolve ${Math.round(a.reflect * 100)}% do dano`);
  if (a.drainMana) out.push(`Drena ${a.drainMana} de mana`);
  if (a.devours) out.push(`Devora a magia: recupera em mana e em energia o que ela custou (no mínimo ${a.devours.min} de cada)`);
  if (a.dispels) out.push(a.dispels === true ? 'Apaga as magias ativas do alvo' : `Apaga ${a.dispels} magia ativa do alvo`);
  if (a.vsActiveBonus) out.push(`+${Math.round(a.vsActiveBonus * 100)}% de dano em quem mantém uma magia ativa`);
  if (a.cutsMagic) out.push('Corta magia: ignora as proteções mágicas do alvo e fura defesas de captura e reflexo');
  if (a.counter) out.push(`Contra-ataca: devolve ${Math.round(a.counter * 100)}% do dano da magia anulada`);
  if (a.magicReflect) out.push(`Rebate ${Math.round(a.magicReflect * 100)}% do que absorve de magia para quem a lançou`);
  if (a.cleansesSelf) out.push('Tira de você os efeitos negativos');
  if (a.drainArea) out.push(`Rouba ${a.drainArea} de mana de cada inimigo na área`);
  if (a.teleport === 'self') out.push(`Teleporta você até ${a.destRange} casas`);
  if (a.teleport === 'ally') out.push(`Leva quem foi escolhido até ${a.destRange} casas, por cima de tudo (direcao e casas)${a.passengers ? `; até ${a.passengers} aliados colados vão junto` : ''}`);
  if (a.activeAllies) out.push(`Até ${a.activeAllies} aliados colados em você também ganham`);
  if ((a.active?.mods?.moveDelta ?? 0) > 0 && a.type !== 'reaction') out.push('Já vale no turno em que é usada: o movimento reabre com as casas extras');
  if (a.teleport === 'enemy') out.push(`Teleporta o alvo até ${a.destRange} casas`);
  if (a.blink) out.push(a.blinkTo === 'attacker' ? 'Se esquivar, reaparece colado em quem atacou' : `Se esquivar, reaparece até ${a.blink} casas longe do atacante`);
  if (a.displace) out.push(`Joga o alvo para ${a.displace}+ casas de distância`);
  if (a.push) out.push(`Empurra o alvo ${a.push} casas`);
  if (a.pushAttacker) out.push(`Joga quem atacou ${a.pushAttacker} casas para longe`);
  if (a.pull) out.push('Puxa o alvo para o seu lado (aliado: ação bônus; inimigo: gasta a ação de ataque)');
  if (a.summon) {
    const s = a.summon;
    out.push(`Invoca ${s.label ? `${s.count}× ${s.label}` : `${s.count} clones`}, com ${Math.round(s.hp * (s.hp <= 1 ? 1 : rarityScale(a)))} de vida cada, até serem destruídas`);
    if (s.linkedActive) out.push(describeActive(s.linkedActive, a.name, { linked: true }));
    if (s.size > 1) out.push(`Ocupa ${s.size}×${s.size} casas no mapa`);
    if (s.push) out.push(`O impacto arremessa o alvo ${s.push} casas`);
    if (s.ambush) out.push(`Emboscada: nasce colada no alvo, a até ${a.targetRange} casas`);
    if (s.placed) out.push(`Nasce onde você escolher, até ${a.destRange} casas (direcao e casas)`);
    if (s.cleave) out.push('O golpe acerta todos os inimigos colados nela');
    if (s.decoy) out.push(`Isca: cada uma dá ${Math.round(s.decoy * 100)}% de chance de um ataque contra ${s.decoyTeam ? 'você ou um aliado' : 'você'} acertá-la no lugar (até 50%)`);
    if (s.idle) out.push('Não anda nem ataca: só serve de isca');
    if (s.armor) out.push(`Armadura: sofre ${Math.round(s.armor * 100)}% menos dano`);
  }
  if (a.restoreMana) out.push(`Recupera ${a.restoreMana[0]}–${a.restoreMana[1]} de mana`);
  if (a.healCap) out.push(`Volta até ${Math.round(a.healCap * 100)}% da vida`);
  if (a.manaRefund) out.push(`Recupera ${a.manaRefund} de mana`);
  if (a.requiresActive) out.push(`Exige ${activeName(a.requiresActive)} ativo${a.consumesActive ? ' (e o consome)' : ''}`);
  if (a.requiresLearned) out.push(`Exige já ter aprendido ${abilities[a.requiresLearned]?.name ?? a.requiresLearned}`);
  if (a.keepsAsleep) out.push('Não acorda quem está dormindo');
  if (a.copy) {
    out.push(`Copia 1 magia à sua escolha que o inimigo aprendeu`);
    out.push(`Guarda até ${a.copy.slots} cópia(s) ao mesmo tempo, por ${a.copy.turns} turnos`);
    out.push('Só copia magias cujo nível mínimo você já tem');
    out.push(a.copy.keepRank ? 'A cópia vem no rank do inimigo (até o que o seu nível permite)' : 'A cópia vem no rank 1');
    out.push('Cópias escalam no máximo como um grimório épico');
  }
  if (a.chance) out.push(`${Math.round(a.chance * 100)}% de chance`);
  for (const e of a.applies ?? []) {
    const line = describeApplied(e);
    if (line) out.push(line);
  }
  for (const e of a.summon?.applies ?? []) {
    const line = describeApplied(e);
    if (line) out.push(`Ataque da invocação: ${line}`);
  }
  if (a.splashApplies) out.push('Quem leva o respingo também sofre os efeitos');
  if (a.active) out.push(describeActive(a.active, a.name));
  if (a.allyRange !== undefined) out.push(`Em você ou num aliado a até ${a.allyRange} casas`);
  if (a.allyActive) out.push(describeActive(a.allyActive, a.name));
  if (a.selfActive) out.push(describeActive(a.selfActive, a.name));
  if (a.alsoActive) out.push(describeActive(a.alsoActive, a.alsoActive.name));
  out.push(...boostedBy(a));
  return out;
}

// Quais atributos mágicos fortalecem as partes da magia (além do atributo principal, que já aparece no dano/cura/absorção)
function boostedBy(a) {
  const out = [];
  const schools = new Set([...(a.applies ?? []), ...(a.summon?.applies ?? [])]
    .filter(e => e.to !== 'self').map(e => getEffect(e.effect)?.school).filter(Boolean));
  if (schools.has('magiaMaldicao')) out.push(`O dano por turno fica mais forte com ${ATTRIBUTES.magiaMaldicao}`);
  if (a.grimoire === 'antimagia') { // só atributos físicos
    if (schools.size) out.push(`Com ${ATTRIBUTES.forca}, os efeitos pegam mais fácil`);
    if (a.active?.mods && a.attribute === 'forca') out.push(`O buff fica mais forte com ${ATTRIBUTES.forca}`);
    return out;
  }
  if (schools.has('magiaRestricao')) out.push(`Com ${ATTRIBUTES.magiaRestricao}, os efeitos pegam mais fácil e podem durar 1 turno a mais`);
  if (a.summon?.hp > 1) out.push(`A vida das invocações cresce com ${ATTRIBUTES.magiaCriacao}`);
  if (a.trap) out.push(`Com ${ATTRIBUTES.magiaArmadilha}, fica mais difícil pular fora da armadilha`);
  if (a.ward?.kind === 'circulo') out.push(`Com ${ATTRIBUTES.magiaArmadilha}, o círculo falha menos e aguenta magias mais fortes`);
  if ((a.active?.mods || a.alsoActive || a.allyActive?.mods) && a.attribute !== 'magiaCriacao') out.push(`O buff fica mais forte com ${a.attribute === 'forca' ? ATTRIBUTES.forca : ATTRIBUTES.magiaReforco}`); // veículos e objetos de Criação não crescem
  return out;
}

const costOf = a => (a.manaCost !== undefined ? { amount: a.manaCost, resource: 'mana' } : { amount: a.energyCost ?? 0, resource: 'energia' });

// Uma magia do catálogo com todos os ranks (sem dados do jogador)
function publicAbility(a) {
  const rankCount = (a.ranks?.length ?? 0) + 1;
  return {
    id: a.id,
    name: a.name,
    description: a.description ?? null,
    type: a.type,
    typeLabel: typeLabel(a),
    gif: gifUrl(a.gif),
    icon: artUrl('magias', `${a.id}.png`),
    grimoire: a.grimoire ?? null,
    after: a.after ?? null,
    ranks: Array.from({ length: rankCount }, (_, i) => {
      const rank = i + 1;
      const r = resolveAbility(a, rank);
      return {
        rank,
        minLevel: rank === 1 ? a.minLevel ?? 1 : a.ranks[i - 1].minLevel ?? 1,
        cost: learnCost(a, rank),
        // atributos exigidos para comprar este rank: [{ id, name, value }]
        requires: Object.entries(attributeRequirements(a, rank)).map(([id, value]) => ({ id, name: ATTRIBUTES[id], value })),
        resourceCost: costOf(r),
        cooldown: r.cooldown ?? 0,
        details: details(r),
      };
    }),
  };
}

// A árvore do grimório não mostra as magias dos espíritos (elas têm a aba própria: spiritTreeOf)
const grimoireAbilities = id => Object.values(abilities).filter(a => a.grimoire === id && !a.spirit);

// Lista de grimórios (com as magias de quem já tem árvore pronta)
function catalog() {
  return Object.values(grimoires).map(g => ({
    ...g,
    rarityName: RARITIES[g.rarity].name,
    lineageName: g.lineage ? lineage.getLineage(g.lineage).name : null, // grimório evoluído: fica fora da estante, na página do comum
    treeArt: treeArt(g.id),
    abilities: grimoireAbilities(g.id).map(publicAbility),
  }));
}

// Um espírito elemental para o site: o que ele dá e como se consegue
function publicSpirit(s, profile = null) {
  const g = getGrimoire(profile?.grimoire && baseOf(profile.grimoire) === s.grimoire ? profile.grimoire : s.grimoire);
  const max = spirits.strengthFor(s, spirits.stagesOf(s).length + 1, g.id);
  const start = spirits.strengthFor(s, 1, g.id);
  return {
    id: s.id, name: s.name, title: s.title, story: s.story,
    grimoire: { id: g.id, name: g.name, rarity: g.rarity },
    portrait: artUrl('espiritos', `${s.id}.jpg`),
    scroll: getItem(s.scroll)?.name ?? null,
    scaleFrom: C.RARITY_SCALE[g.rarity],
    // bônus no auge (espíritos que crescem, como a Salamandra, começam mais fracos: scaleStart/powerStart)
    scaleTo: Math.round((C.RARITY_SCALE[g.rarity] + max.scale) * 100) / 100,
    powerPct: Math.round(max.power * 100),
    growth: spirits.stagesOf(s).length > 0,
    scaleStart: Math.round((C.RARITY_SCALE[g.rarity] + start.scale) * 100) / 100,
    powerStart: Math.round(s.power * 100),
    stage: spirits.stageOf(profile),
    stages: spirits.stagesOf(s).length + 1,
    needsDive: Object.values(abilities).some(a => a.spirit === s.id && a.requiresActive),
    abilityCount: Object.values(abilities).filter(a => a.spirit === s.id).length,
  };
}

// Um poder demoníaco para o site: o que dá e como se consegue
function publicDemon(d, profile = null) {
  const own = d.grimoire ? Object.values(abilities).filter(a => a.grimoire === d.grimoire) : Object.values(abilities).filter(a => a.demon === d.id);
  return {
    id: d.id, name: d.name, title: d.title, power: d.power, story: d.story, soon: !!d.soon,
    grimoire: d.grimoire ? { id: d.grimoire, name: getGrimoire(d.grimoire).name, rarity: getGrimoire(d.grimoire).rarity } : null,
    portrait: artUrl('demonios', `${d.id}.jpg`),
    scaleTo: d.scale ?? C.RARITY_SCALE.mitico,
    abilityCount: own.length,
    own: profile?.demon === d.id,
  };
}

// A árvore do poder demoníaco do jogador (aba "Demônio" ao lado do grimório): no mesmo formato da árvore do espírito. A Liebe não tem aba: o poder dela é o próprio grimório.
function demonTreeOf(profile, g) {
  const d = demons.demonOf(profile);
  if (!d || d.grimoire) return null;
  return {
    grimoire: { id: d.id, name: d.name, rarity: g.rarity, rarityName: d.title, treeArt: treeArt(d.id), spirit: { kind: 'demon', ...publicDemon(d, profile) } },
    affinity: lineage.demonAffinity(lineage.lineageOf(profile)).some(x => x.id === d.id) ? publicLineage(lineage.lineageOf(profile)) : null, // a linhagem fortalece este demônio
    skillPoints: profile.skillPoints ?? 0,
    level: profile.level,
    abilities: demonTree(profile).map(a => {
      const step = nextStep(profile, a);
      const blocker = learnBlocker(profile, a);
      return { ...publicAbility(a), rank: rankOf(profile, a.id), next: step ? { rank: step.rank, cost: learnCost(a, step.rank) } : null, blocker: step ? blocker : null };
    }),
  };
}

// A árvore do segundo grimório do jogador (aba da Comida): só existe a partir do nível dele
function segundoTreeOf(profile) {
  const s = segundoDe(profile);
  if (!s) return null;
  const cover = grimoireImagePath(s.id) ? `/api/grimorios/${s.id}/capa?v=4` : null;
  return {
    grimoire: {
      id: s.id, name: s.name, rarity: s.rarity, rarityName: RARITIES[s.rarity].name, treeArt: treeArt(s.id),
      spirit: { kind: 'segundo', portrait: cover, story: s.story, from: getGrimoire(s.from).name, lineage: lineage.getLineage(s.lineage).name },
    },
    skillPoints: profile.skillPoints ?? 0,
    level: profile.level,
    abilities: segundoTree(profile).map(a => {
      const step = nextStep(profile, a);
      const blocker = learnBlocker(profile, a);
      return { ...publicAbility(a), rank: rankOf(profile, a.id), next: step ? { rank: step.rank, cost: learnCost(a, step.rank) } : null, blocker: step ? blocker : null };
    }),
  };
}

// A árvore do espírito do jogador (aba do espírito dentro do grimório): as magias do espírito, no mesmo formato da árvore do grimório
function spiritTreeOf(profile, g) {
  const s = spirits.spiritOf(profile);
  if (!s || s.grimoire !== baseOf(profile.grimoire)) return null;
  return {
    grimoire: { id: s.id, name: s.name, rarity: g.rarity, rarityName: s.title, treeArt: treeArt(s.id), spirit: publicSpirit(s, profile) },
    skillPoints: profile.skillPoints ?? 0,
    level: profile.level,
    abilities: spiritTree(profile).map(a => {
      const step = nextStep(profile, a);
      const blocker = learnBlocker(profile, a);
      return { ...publicAbility({ ...a, grimoire: g.id }), rank: rankOf(profile, a.id), next: step ? { rank: step.rank, cost: learnCost(a, step.rank) } : null, blocker: step ? blocker : null };
    }),
  };
}

// A árvore do grimório do jogador, com o estado de cada magia para ele
function playerTree(profile) {
  if (!profile.grimoire) return null;
  const g = getGrimoire(profile.grimoire);
  return {
    grimoire: { ...g, rarityName: RARITIES[g.rarity].name, treeArt: treeArt(g.id) },
    affinity: lineage.lineageOf(profile)?.affinity.includes(g.id) ? publicLineage(lineage.lineageOf(profile)) : null, // a linhagem fortalece este grimório
    skillPoints: profile.skillPoints ?? 0,
    level: profile.level,
    spiritTree: spiritTreeOf(profile, g), // aba do espírito (só quem absorveu o pergaminho)
    segundoTree: segundoTreeOf(profile), // aba do segundo grimório (Comida: Algodão + Anão no nível 25)
    demonTree: demonTreeOf(profile, g), // aba do poder demoníaco (Lúcifero e Megicula, de quem tirou o trevo de 5 folhas)
    abilities: grimoireAbilities(g.id).map(a => {
      const step = nextStep(profile, a);
      const blocker = learnBlocker(profile, a);
      return {
        ...publicAbility(a),
        rank: rankOf(profile, a.id),
        next: step ? { rank: step.rank, cost: learnCost(a, step.rank) } : null,
        blocker: step ? blocker : null,
      };
    }),
  };
}

// Versão do arquivo do retrato (muda quando a ficha troca a imagem), para o navegador não mostrar a antiga
const portraitVersion = file => { try { return Math.round(fs.statSync(file).mtimeMs); } catch { return 0; } };

function playerProfile(profile, user) {
  const g = profile.grimoire && getGrimoire(profile.grimoire);
  const hasPortrait = !!(profile.portraitUrl && fs.existsSync(profile.portraitUrl));
  return {
    user: user && { id: user.id, username: user.username, avatar: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256` : null },
    // A ficha do personagem (a mesma do /perfil)
    character: {
      name: profile.name ?? null,
      age: profile.age ?? null,
      story: profile.story ?? null,
      portrait: hasPortrait ? `/api/me/retrato?v=${portraitVersion(profile.portraitUrl)}` : null,
    },
    level: profile.level,
    maxLevel: C.MAX_LEVEL,
    xp: profile.xp,
    xpToNext: profile.level >= C.MAX_LEVEL ? 0 : xpToNext(profile.level),
    points: profile.points,
    magicPoints: profile.magicPoints ?? 0,
    antimagiaBonus: profile.antimagia?.bonus ?? null, // pontos físicos extras da Anti Magia (null = tem atributos mágicos)
    skillPoints: profile.skillPoints ?? 0,
    attrs: Object.entries(ATTRIBUTES).map(([id, name]) => ({ id, name, value: profile.attrs[id] ?? 0, bonus: (lineage.effectiveAttrs(profile)[id] ?? 0) - (profile.attrs[id] ?? 0), group: isMagicAttr(id) ? 'magico' : 'fisico' })),
    lineage: lineage.lineageOf(profile) ? publicLineage(lineage.lineageOf(profile)) : null,
    trait: traits.traitOf(profile) ? publicTrait(traits.traitOf(profile)) : null,
    attributeCap: C.ATTRIBUTE_CAP,
    levelCap: capFor(profile.level), // teto no nível atual
    stats: { hp: Math.round(maxHp(profile.level) * (1 + (lineage.perksOf(profile).hpMax ?? 0))), mana: Math.round(maxMana(profile.level) * (1 + (lineage.perksOf(profile).manaMax ?? 0))), energy: Math.round(maxEnergy(profile.level) * (1 + (lineage.perksOf(profile).energyMax ?? 0))), speed: speed({ attrs: lineage.effectiveAttrs(profile) }) },
    spirit: spirits.spiritOf(profile) ? publicSpirit(spirits.spiritOf(profile), profile) : null,
    demon: demons.demonOf(profile) ? publicDemon(demons.demonOf(profile), profile) : null,
    grimoire: g ? { ...g, rarityName: RARITIES[g.rarity].name, clovers: cloversOf(profile), cover: grimoireImagePath(g.id) ? `/api/grimorios/${g.id}/capa` : null } : null,
    learned: profile.learned.map(id => abilities[id] && ({
      id, name: abilities[id].name, rank: rankOf(profile, id), ranks: (abilities[id].ranks?.length ?? 0) + 1,
      gif: gifUrl(abilities[id].gif), typeLabel: typeLabel(abilities[id]),
    })).filter(Boolean),
  };
}

// Inventário do jogador, já agrupado por categoria (só as categorias com itens)
function playerInventory(profile) {
  const entries = inventoryOf(profile);
  const equipped = equippedOf(profile);
  return {
    // Todos os espaços de equipamento, vazios ou não
    equipment: Object.entries(SLOTS)
      .map(([slot, label]) => ({ slot, label, item: equipped[slot] ? publicItem(equipped[slot]) : null })),
    categories: Object.entries(CATEGORIES)
      .map(([id, c]) => ({
        id, name: c.name, emoji: c.emoji,
        items: entries.filter(e => e.item.category === id)
          .map(({ item, qty }) => ({ id: item.id, name: item.name, emoji: item.emoji ?? null, description: item.description ?? '', rarity: item.rarity, rarityName: ITEM_RARITIES[item.rarity].name, rarityEmoji: ITEM_RARITIES[item.rarity].emoji, qty,
            equipped: Object.values(equipped).some(e => e.id === item.id), uses: item.uses ? usesLeft(profile, item.id) : null })),
      }))
      .filter(c => c.items.length),
    total: entries.reduce((s, e) => s + e.qty, 0),
    money: economy.moneyOf(profile),
    currency: economy.CURRENCY,
    hunger: hungerView(profile),
  };
}

// Fome do jogador: saciedade, degrau e o que ele tira nas batalhas
function hungerView(profile) {
  const value = hunger.hungerOf(profile);
  const state = hunger.stateOf(value);
  return { value, max: C.HUNGER_MAX, state: state.name, penalty: state.text };
}

// Desenho próprio do item, quando existe: as peças de roupa (assets/roupas) e as Caixas de Roupas (assets/caixas)
const ASSETS_DIR = path.join(__dirname, '..', '..', 'assets');
function itemImage(item) {
  const file = item.outfit ? `roupas/${item.id}.png` : item.box ? `caixas/${item.box}.png` : item.spirit ? `emojis/${item.id}.png` : null;
  return file && fs.existsSync(path.join(ASSETS_DIR, file)) ? `/img/${file}` : null;
}

// Um item como o site mostra (loja, receitas, coleta)
const publicItem = item => ({
  id: item.id, name: item.name, emoji: item.emoji ?? null, image: itemImage(item), description: item.description ?? '', value: item.value ?? 0,
  rarity: item.rarity, rarityName: ITEM_RARITIES[item.rarity].name, rarityEmoji: ITEM_RARITIES[item.rarity].emoji,
  hunger: item.food?.hunger ?? null, category: item.category, slot: item.slot ?? null,
});

// As lojas do servidor, com vendedor e o que vendem
function shops() {
  return Object.entries(economy.SHOPS).map(([id, s]) => ({
    id, name: s.name, emoji: s.emoji, place: s.place, vendor: s.vendor,
    items: s.stock.map(getItem).map(publicItem),
  }));
}

// Mundo aberto, fome, fabricação e economia, para o guia
function worldGuide() {
  const total = loc => loc.loot.reduce((sum, l) => sum + l.weight, 0);
  return {
    currency: economy.CURRENCY, sellRate: economy.SELL_RATE,
    cooldownHours: C.GATHER_COOLDOWN_MS / 3_600_000,
    locations: Object.values(crafting.LOCATIONS).map(loc => ({
      name: loc.name, emoji: loc.emoji, kind: loc.kind ?? 'coleta',
      drops: loc.loot.filter(l => l.item).map(l => ({ ...publicItem(getItem(l.item)), chance: Math.round(l.weight / total(loc) * 1000) / 10, min: l.min, max: l.max })),
    })),
    hunger: { max: C.HUNGER_MAX, messagesPerPoint: C.HUNGER_MESSAGES_PER_POINT, states: C.HUNGER_STATES.map(([from, name, loss]) => ({ from, name, penalty: hunger.penaltyText(loss) })) },
    craftMinInt: C.CRAFT_MIN_INT,
    recipes: crafting.allRecipes().map(r => ({
      item: publicItem(r.item), qty: r.qty, minInt: r.minInt,
      ingredients: Object.entries(r.ingredients).map(([id, n]) => ({ ...publicItem(getItem(id)), qty: n, future: !!getItem(id).future })),
    })),
  };
}

// Uma linhagem como o site mostra
function publicLineage(l) {
  const r = lineage.RARITIES[l.rarity];
  return {
    id: l.id, name: l.name, rarity: l.rarity, rarityName: r.name, members: l.members, traits: l.traits,
    crest: artUrl('linhagens', `${l.id}.png`),
    attrs: Object.entries(lineage.lineagePct(l)).map(([id, value]) => ({ id, name: ATTRIBUTES[id], value })),
    affinity: l.affinity.map(id => getGrimoire(id)).filter(Boolean).map(g => ({ id: g.id, name: g.name, rarity: g.rarity, gain: lineage.grimoireGain(l, g) })),
    demons: lineage.demonAffinity(l), // poderes demoníacos que ela também fortalece
  };
}

// Todas as linhagens, agrupadas por raridade (da mais rara para a mais comum)
function lineageCatalog() {
  return Object.entries(lineage.RARITIES).reverse().map(([id, r]) => ({
    id, name: r.name, chance: lineage.chanceText(id), bonus: r.bonus,
    // menor e maior ganho da afinidade, conforme a raridade do grimório
    affinity: (gains => ({ min: Math.min(...gains), max: Math.max(...gains) }))(Object.keys(C.RARITY_SCALE).map(g => lineage.affinityGain(id, g))),
    lineages: Object.values(lineage.lineages).filter(l => l.rarity === id).map(publicLineage),
  }));
}

// Um traço como o site mostra
const publicTrait = t => ({
  id: t.id, name: t.name, rarity: t.rarity, rarityName: traits.RARITIES[t.rarity].name, flavor: t.flavor, effects: t.effects,
  icon: artUrl('tracos', `${t.id}.png`),
});

// Todos os traços, do mais comum ao mais raro
const traitCatalog = () => Object.entries(traits.RARITIES).map(([id, r]) => ({
  id, name: r.name, chance: traits.chanceText(id), traits: Object.values(traits.traits).filter(t => t.rarity === id).map(publicTrait),
}));

// Masmorras, missões, treinos, esquadrões e exame, para o guia
// Viagens (/viajar): tempos a pé saindo da capital e quanto cada jeito de viajar economiza
function travelGuide() {
  const T = require('../viagem/lugares');
  const faster = tempo => Math.round((1 - tempo) * 100);
  return {
    start: T.LUGARES[T.INICIAL].nome,
    places: Object.values(T.LUGARES).filter(l => l.id !== T.INICIAL)
      .map(l => ({ name: l.nome, emoji: l.emoji, image: l.esquadrao ? `/img/esquadroes/${l.esquadrao}.png` : null, sec: T.segundos(T.INICIAL, l.id), needs: l.requer ? T.ACESSOS[l.requer].nome : null }))
      .sort((a, b) => a.sec - b.sec).map(({ sec, ...l }) => ({ ...l, time: T.textoTempo(sec) })),
    ways: [{ name: T.VASSOURA.nome, emoji: T.VASSOURA.emoji, tempo: T.VASSOURA.tempo, seats: T.VASSOURA.vagas }, ...Object.entries(T.MAGIAS).map(([id, m]) => ({ name: m.nome ?? abilities[id].name, emoji: m.emoji, tempo: m.tempo, seats: m.vagas }))]
      .sort((a, b) => b.tempo - a.tempo).map(({ tempo, ...w }) => ({ ...w, faster: faster(tempo) })),
  };
}

function adventureGuide() {
  const D = C.DUNGEON;
  const quest = ({ emoji, nome, objetivo }) => ({ emoji, name: nome, goal: objetivo });
  return {
    dungeons: {
      list: Object.values(DUNGEONS).map(d => ({ name: d.name, emoji: d.emoji, minLevel: d.minLevel, description: d.description, place: D.PLACES[d.id] && { name: D.PLACES[d.id].name, area: D.PLACES[d.id].area } })),
      lobbyMin: D.LOBBY_MS / 60_000, voteSec: D.VOTE_MS / 1000, turnMin: D.TURN_MS / 60_000, maxIdle: D.MAX_IDLE,
      fallenShare: D.FALLEN_SHARE, afterFight: D.AFTER_FIGHT, rest: D.REST, flee: D.FLEE,
    },
    quests: {
      perPeriod: Q.SORTEIO, reward: Q.RECOMPENSA, pvp: Q.PVP,
      daily: Q.DIARIAS.map(quest), weekly: Q.SEMANAIS.map(quest),
    },
    training: C.TREINO,
    knights: {
      squads: SQUADS.map(q => ({ id: q.id, name: q.name })),
      ranks: Object.entries(ranks.GROUPS).map(([id, r]) => ({ id, name: r.name, missions: r.missions, stars: ranks.LADDER.filter(l => l.group === id).map(l => l.stars) })),
      graoStars: ranks.GRAO_STARS,
    },
    exam: { broomRounds: broom.ROUNDS, wallRounds: wall.ROUNDS, wall: wall.POINTS, breath: wall.BREATH, duel: DUEL_POINTS },
  };
}

// Números do jogo para o guia (sempre iguais ao config.js)
function guide() {
  return {
    maxLevel: C.MAX_LEVEL,
    attributeCap: C.ATTRIBUTE_CAP,
    startingPoints: C.STARTING_POINTS,
    pointsPerLevel: C.POINTS_PER_LEVEL,
    magicStartingPoints: C.MAGIC_STARTING_POINTS,
    magicPointsPerLevel: C.MAGIC_POINTS_PER_LEVEL,
    antimagiaBonusMax: antiMagicBonus(C.MAX_LEVEL),
    parts: C.SPELL_PART_BONUS,
    capOverLevel: C.ATTRIBUTE_CAP_OVER_LEVEL,
    skillPointsStart: C.SKILL_POINTS_START,
    skillPointsEvery: C.SKILL_POINTS_EVERY,
    movesPerTurn: C.MOVES_PER_TURN,
    partyMaxSize: C.PARTY_MAX_SIZE,
    critChance: C.CRIT_CHANCE_BASE,
    critMultiplier: C.CRIT_MULTIPLIER,
    hp: { base: C.HP_BASE, perLevel: C.HP_PER_LEVEL },
    manaSteps: C.MANA_STEPS,
    energySteps: C.ENERGY_STEPS,
    raritiesScale: C.RARITY_SCALE,
    cloverMult: C.CLOVER_MULT,
    xpTable: [1, 5, 10, 20, 30, 40, 49].map(l => ({ level: l, xp: xpToNext(l) })),
    attributes: Object.values(ATTRIBUTES),
    dodge: { max: C.DEXTERITY_DODGE_MAX, half: C.DEXTERITY_DODGE_HALF, cap: C.DODGE_CHANCE_CAP },
    resistPerPoint: C.RESIST_PER_POINT,
    resistCap: C.DAMAGE_RESIST_CAP,
    rarities: Object.entries(RARITIES).map(([id, r]) => ({ id, ...r })),
    effects: Object.entries(EFFECTS).map(([id, e]) => ({ id, name: e.name, emoji: e.emoji, desc: e.desc })),
    buffs: activeSpells(),
    spirits: Object.values(spirits.SPIRITS).map(publicSpirit),
    demons: Object.values(demons.DEMONS).map(d => publicDemon(d)),
    lineages: lineageCatalog().map(({ lineages, ...r }) => ({ ...r, count: lineages.length })),
    world: worldGuide(),
    adventure: adventureGuide(),
    travel: travelGuide(),
    basics: ['soco', 'chute', 'esquiva', 'bloqueio'].map(id => publicAbility(abilities[id])),
  };
}

module.exports = { catalog, playerTree, playerProfile, playerInventory, guide, lineageCatalog, traitCatalog, shops };
