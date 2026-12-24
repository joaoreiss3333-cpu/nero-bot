const {
  getBattle, endBattle, currentPlayer, findPlayer, abilitiesOf, abilityOf, ownedIds, winnerTeam, victoryText, collectFallen,
  movePlayer, resolveAttack, nextTurn, reactionBlock, abilityCost, resourceLabel, resourceOf, summonDistance, hitSummon,
  guardOptions, decoyFor, recoverBlocker, recoverResources, footprint, fleeLeader,
} = require('./battle');
const { getMods, emojiOf } = require('./effects');
const { canReach } = require('./effects');
const { panelPayload, asEdit } = require('./render');
const { playAction } = require('./actions');
const { formatCoord, distance } = require('./grid');
const { hitsIn, shapeOf, isWide } = require('./aim');
const { fleeChance } = require('../dungeon/rules');
const { ACTION_TIMEOUT_MS } = require('./config');
const { circuloContra } = require('./armadilhas');
const { trapsView } = require('./aimView');

const ephemeral = (interaction, content) => interaction.reply({ content, ephemeral: true });

// Se um time inteiro caiu, encerra a batalha e mostra o painel final com o vencedor. Retorna true se acabou.
async function finishIfWon(battle, text) {
  const team = winnerTeam(battle);
  if (team === null) return false;
  endBattle(battle);
  let ending = victoryText(battle, team);
  if (battle.hunt) ending += `\n\n${require('./hunt').huntOutcome(battle, team)}`;
  if (battle.shadow) ending += `\n\n${battle.shadow.outcome(team)}`; // /treinar: a vitória sobre a sombra rende XP
  if (battle.dungeon) ending = require('../dungeon/run').onBattleEnd(battle, team); // a expedição segue sozinha
  battle.message = await battle.message.channel.send(await panelPayload(battle, `${text}\n\n${ending}`));
  await battle.dungeon?.after?.(); // só depois do painel final aparece a próxima sala
  battle.exam?.resolve(team); // x1 do Exame de Admissão: avisa quem venceu para o exame seguir para o próximo duelo
  battle.shadow?.resolve(team);
  battle.mission?.resolve(team); // etapa COMBATE de uma missão: o fim da luta anda a missão (src/missions)
  if (battle.pvp) require('../missions/eventos').aoDuelo(battle, team); // vitória em duelo conta nas missões diárias/semanais
  return true;
}

// Congela o painel atual (sem botões) e abre o painel do próximo jogador (ou encerra, se um time ganhou).
async function passTurn(battle, text) {
  // Criaturas que pisaram em armadilhas de cinzas durante o movimento (battle.trapNews, ver movePlayer)
  if (battle.trapNews?.length) { text = [...battle.trapNews, text].filter(Boolean).join('\n'); battle.trapNews = []; }
  await battle.message.edit(asEdit(await panelPayload(battle, text, { frozen: true })));
  if (await finishIfWon(battle, '')) return;
  const end = nextTurn(battle);
  const full = end.log ? `${text}\n${end.log}` : text;
  if (await finishIfWon(battle, end.log)) return;
  battle.message = await battle.message.channel.send(await panelPayload(battle, full));
  return afterNewPanel(battle);
}

// Depois de um painel novo: quem está Atordoado perde a vez; na caçada, o javali joga sozinho no turno dele
async function afterNewPanel(battle) {
  if (battle.over || battle.pending) return;
  const me = currentPlayer(battle);
  if (getMods(me).skipTurn) return skipIfStunned(battle);
  if (battle.dungeon) return require('../dungeon/run').onTurn(battle);
  if (battle.hunt) {
    require('./hunt').armIdle(battle);
    if (me.npc) return require('./hunt').runNpcTurn(battle);
  }
  if (battle.shadow) { // treino de sombra: a cópia joga sozinha
    require('../treino/sombra').armIdle(battle);
    if (me.npc) return require('../dungeon/ai').runEnemyTurn(battle, 3000);
  }
  if (battle.mission) { // luta de uma missão: os inimigos jogam sozinhos
    require('../missions/combate').armarIdle(battle);
    if (me.npc) return require('../missions/combate').runNpcTurn(battle);
  }
}

// Quem está Atordoado perde o turno inteiro: depois de um instante para todos lerem, a vez passa sozinha
async function skipIfStunned(battle) {
  if (battle.over || battle.pending) return;
  const me = currentPlayer(battle);
  if (!getMods(me).skipTurn) return;
  await new Promise(resolve => setTimeout(resolve, 4000));
  if (battle.over || battle.pending || currentPlayer(battle) !== me) return;
  return passTurn(battle, `${emojiOf('atordoado')} ${me.name} está **Atordoado** e perdeu o turno.`);
}

// Resolve o ataque pendente com a reação escolhida (ou nenhuma). O painel atual é o da reação do alvo.
// Enquanto isso o ataque segue "pendente" (animando), para ninguém agir no meio. Depois a vez passa para o próximo.
// `guardian`: aliado que usou a reação para proteger o defensor (ou null, se quem reagiu foi o próprio defensor)
async function finishAttack(battle, reaction, guardian = null) {
  const { attack, attackerId, defenderId } = battle.pending;
  clearTimeout(battle.pending.timer);
  battle.pending.animating = true;

  const attacker = findPlayer(battle, attackerId);
  const defender = findPlayer(battle, defenderId);

  // A reação também é uma ação: aparece o embed (com GIF, se tiver), roda, some, e só então o resultado
  if (reaction) await playAction(battle.message.channel, (guardian ?? defender).name, reaction);

  battle.pending = null;
  const result = resolveAttack(attacker, defender, attack, reaction, battle, guardian);
  const fallen = collectFallen(battle);
  const log = [result.log, ...fallen].join('\n');
  // Golpe em área: o próximo atingido reage; o resultado deste fica no painel congelado
  if (battle.volley?.queue.length && winnerTeam(battle) === null) {
    await battle.message.edit(asEdit(await panelPayload(battle, log, { frozen: true })));
    return nextInVolley(battle, '');
  }
  battle.volley = null;
  return passTurn(battle, log);
}

// O golpe como cada atingido o recebe. Na explosão, só a casa mirada leva o golpe inteiro; em volta vale a parte
// do respingo (`splash`). O que o golpe faz em quem ataca acontece uma vez só, no primeiro.
function strikeFor(attack, aim, target, first) {
  const shape = shapeOf(attack).kind;
  const cells = target.pos && !target.ownerId ? [target.pos] : footprint(target);
  const outer = shape === 'burst' && !!attack.splash && !cells.some(c => distance(c, aim.cursor) === 0);
  const strike = { ...attack, splash: undefined, spread: shape !== 'single', wide: isWide(attack), share: outer ? attack.splash.share : 1 };
  const others = (attack.applies ?? []).filter(e => e.to !== 'self');
  if (outer) {
    Object.assign(strike, { applies: attack.splashApplies ? others : [], push: undefined, displace: undefined, detonate: undefined, charge: undefined });
  } else if (!first) Object.assign(strike, { applies: others, charge: undefined });
  return strike;
}

// Passa para o próximo atingido pelo golpe em área. Quem não pode reagir leva na hora.
async function nextInVolley(battle, text) {
  const volley = battle.volley;
  const me = findPlayer(battle, volley.attackerId);
  const lines = text ? [text] : [];
  while (volley.queue.length && winnerTeam(battle) === null) {
    const defender = findPlayer(battle, volley.queue.shift());
    if (!defender || defender.hp <= 0) continue;
    const attack = strikeFor(volley.attack, volley.aim, defender, volley.first);
    volley.first = false;
    // Iscas do defensor ou do time dele (Meus Belos Clones, Bonecos de Fios): o golpe pode acertar um clone, sem reação
    const decoy = decoyFor(battle, defender);
    if (decoy) {
      lines.push(`${decoy.emoji ?? '🎭'} ${me.name} foi enganado: **${attack.name}** acertou ${decoy.name} em vez de ${defender.name}!\n${hitSummon(battle, me, decoy, attack)}`);
      continue;
    }
    const guards = guardOptions(battle, defender, attack).length;
    // Círculo de contra-ataque escondido (armadilhas.js): dispara sozinho, sem pedir reação
    const circulo = !!circuloContra(defender, attack);
    // Criaturas da masmorra não reagem; e quem não consegue usar nenhuma reação também leva direto
    if (circulo || (!guards && (((battle.dungeon || battle.shadow) && defender.npc) || abilitiesOf(defender, 'reaction').every(a => reactionBlock(defender, a, attack))))) {
      const reaction = !circulo && battle.shadow && defender.npc ? require('../treino/sombra').reactionFor(defender, attack) : null; // a sombra às vezes esquiva ou defende
      lines.push(resolveAttack(me, defender, attack, reaction, battle).log, ...collectFallen(battle));
      continue;
    }
    if (lines.length) await battle.message.edit(asEdit(await panelPayload(battle, lines.join('\n'), { frozen: true })));
    battle.pending = { attack, attackerId: me.id, defenderId: defender.id, timer: null, animating: true };
    battle.message = await battle.message.channel.send(await panelPayload(
      battle,
      `👊 ${me.name} atacou com **${attack.name}**! ${defender.name}, escolha sua reação (${ACTION_TIMEOUT_MS / 1000}s).`,
    ));
    battle.pending.animating = false;
    battle.pending.timer = setTimeout(() => {
      if (battle.pending && !battle.pending.animating) finishAttack(battle, null).catch(console.error);
    }, ACTION_TIMEOUT_MS);
    return;
  }
  battle.volley = null;
  return passTurn(battle, lines.join('\n'));
}

// Fim do turno com um golpe mirado: acerta quem estiver nas casas vermelhas agora
async function endAimed(battle, me, interaction, attack, aim) {
  await interaction.deferUpdate();
  // Cegueira: o ataque pode errar por completo
  if (Math.random() < getMods(me).missChance) {
    return passTurn(battle, `${emojiOf('cegueira')} ${me.name} encerrou o turno, mas a **Cegueira** fez **${attack.name}** errar o alvo.`);
  }
  const hits = hitsIn(battle, me, aim.cells);
  if (!hits.foes.length && !hits.summons.length) {
    return passTurn(battle, `⏭️ ${me.name} encerrou o turno. Não sobrou ninguém na área de **${attack.name}**.`);
  }
  const names = [...hits.foes, ...hits.summons].map(t => t.name).join(', ');
  const lines = [`⏭️ ${me.name} encerrou o turno e atacou ${names} com **${attack.name}**!`];
  lines.push(...require('./terreno').aposMagia(battle, me, attack, aim.cells)); // o chão das casas vermelhas (poça, chamas...)
  // Invocações não reagem: o golpe sai direto
  for (const summon of hits.summons) lines.push(hitSummon(battle, me, summon, strikeFor(attack, aim, summon, false)));
  // Quem está na casa mirada é o primeiro (é nele que valem os efeitos do golpe em quem ataca)
  const queue = hits.foes.sort((a, b) => distance(a.pos, aim.cursor) - distance(b.pos, aim.cursor)).map(f => f.id);
  battle.volley = { attack, aim, attackerId: me.id, queue, first: true };
  return nextInVolley(battle, lines.join('\n'));
}

// Fuga fora da masmorra, com a mesma conta de lá: a Destreza média de quem foge contra o nível de quem fica
async function tryFlee(battle, me) {
  const average = (players, value) => players.reduce((sum, p) => sum + value(p), 0) / players.length;
  const mine = battle.players.filter(p => p.team === me.team && p.hp > 0);
  const foes = battle.players.filter(p => p.team !== me.team && p.hp > 0);
  const chance = fleeChance(average(mine, p => p.attrs?.destreza ?? 0), average(foes, p => p.level ?? 1), false);
  if (Math.random() >= chance) return passTurn(battle, `🚪 ${me.name} tentou fugir, mas não conseguiu escapar. O turno foi perdido.`);
  endBattle(battle);
  const who = mine.length > 1 ? `${me.name} gritou para recuar e o grupo **escapou**` : `${me.name} **fugiu** da luta`;
  await battle.message.edit(asEdit(await panelPayload(battle, `🚪 ${who}! Ninguém venceu.`, { frozen: true })));
  battle.shadow?.resolve(null);
  battle.mission?.resolve(null); // a missão continua na etapa de combate: podem enfrentar de novo
}

// Encerra o turno de `me`. Se houver ataque preparado, ele é resolvido agora (o GIF do golpe já
// apareceu quando a habilidade foi escolhida): aparece o painel com as opções de reação do alvo.
async function endTurn(battle, me, interaction) {
  const attack = battle.turn.queuedAttack;
  if (attack && battle.turn.aim) return endAimed(battle, me, interaction, attack, battle.turn.aim);
  // Daqui para baixo: criaturas controladas pelo bot, que atacam um alvo sem mirar
  // Golpe preparado numa invocação: ela não reage, então o golpe é resolvido direto
  if (attack && String(battle.turn.queuedTargetId).startsWith('summon:')) {
    const summon = (battle.summons ?? []).find(s => `summon:${s.id}` === battle.turn.queuedTargetId);
    await interaction.deferUpdate();
    if (!summon || summonDistance(summon, me.pos) > attack.range) {
      return passTurn(battle, `⏭️ ${me.name} encerrou o turno. O ataque **${attack.name}** não alcançou o alvo.`);
    }
    if (Math.random() < getMods(me).missChance) {
      return passTurn(battle, `${emojiOf('cegueira')} ${me.name} encerrou o turno, mas **${attack.name}** errou ${summon.name}.`);
    }
    return passTurn(battle, `⏭️ ${me.name} encerrou o turno.\n${hitSummon(battle, me, summon, attack)}`);
  }
  const defender = attack && findPlayer(battle, battle.turn.queuedTargetId);

  if (!attack || !defender || defender.hp <= 0 || !canReach(me, defender) || distance(me.pos, defender.pos) > attack.range) {
    await interaction.deferUpdate();
    const miss = attack ? ` O ataque **${attack.name}** não alcançou o alvo.` : '';
    return passTurn(battle, `⏭️ ${me.name} encerrou o turno.${miss}`);
  }
  // Cegueira: o ataque pode errar o alvo por completo (o defensor nem precisa reagir)
  if (Math.random() < getMods(me).missChance) {
    await interaction.deferUpdate();
    return passTurn(battle, `${emojiOf('cegueira')} ${me.name} encerrou o turno, mas a **Cegueira** fez **${attack.name}** errar o alvo.`);
  }
  // Iscas do defensor ou do time dele (Meus Belos Clones, Bonecos de Fios): o golpe pode acertar um clone no lugar dele, sem reação
  const decoy = decoyFor(battle, defender);
  if (decoy) {
    await interaction.deferUpdate();
    return passTurn(battle, `⏭️ ${me.name} encerrou o turno.\n${decoy.emoji ?? '🎭'} ${me.name} foi enganado: **${attack.name}** acertou ${decoy.name} em vez de ${defender.name}!\n${hitSummon(battle, me, decoy, attack)}`);
  }

  // Criaturas da masmorra não reagem: o golpe sai direto, sem um painel de reação no meio.
  // O mesmo quando o alvo tem um círculo de contra-ataque escondido (armadilhas.js): ele dispara sozinho.
  if ((battle.dungeon && defender.npc && !guardOptions(battle, defender, attack).length) || circuloContra(defender, attack)) {
    await interaction.deferUpdate();
    const result = resolveAttack(me, defender, attack, null, battle);
    return passTurn(battle, [`⏭️ ${me.name} encerrou o turno.`, result.log, ...collectFallen(battle)].join('\n'));
  }

  // Tira os botões do painel do atacante e trava as ações enquanto o golpe é mostrado
  battle.pending = { attack, attackerId: me.id, defenderId: defender.id, timer: null, animating: true };
  await interaction.update(asEdit(
    await panelPayload(battle, `⏭️ ${me.name} encerrou o turno e atacou ${defender.name} com **${attack.name}**!`, { frozen: true }),
  ));

  // Sem nenhuma reação que o defensor consiga usar (sem energia, atordoado...), o golpe acontece direto
  if (abilitiesOf(defender, 'reaction').every(a => reactionBlock(defender, a, attack)) && !guardOptions(battle, defender, attack).length) {
    battle.message = await battle.message.channel.send(
      await panelPayload(battle, `👊 ${me.name} atacou ${defender.name} com **${attack.name}**, e ele não consegue reagir.`, { mention: false }),
    );
    return finishAttack(battle, null);
  }

  battle.message = await battle.message.channel.send(await panelPayload(
    battle,
    `👊 ${me.name} atacou com **${attack.name}**! ${defender.name}, escolha sua reação (${ACTION_TIMEOUT_MS / 1000}s).`,
  ));
  battle.pending.animating = false;
  battle.pending.timer = setTimeout(() => {
    if (battle.pending && !battle.pending.animating) finishAttack(battle, null).catch(console.error);
  }, ACTION_TIMEOUT_MS);
}

async function handleButton(interaction) {
  const battle = getBattle(interaction.channelId);
  if (!battle || battle.message?.id !== interaction.message.id) {
    return ephemeral(interaction, 'Este painel não está mais ativo.');
  }
  const me = findPlayer(battle, interaction.user.id);
  if (!me) return ephemeral(interaction, 'Você não está nessa batalha.');
  if (battle.phase !== 'combat') return ephemeral(interaction, 'A batalha ainda não começou.');

  const [kind, arg, arg2] = interaction.customId.split(':');
  if (battle.dungeon) require('../dungeon/run').awake(battle);
  // Armadilhas de cinzas: qualquer um da luta pode olhar, a qualquer hora; cada um vê só as que enxerga
  if (kind === 'trp') return interaction.reply(await trapsView(battle, me));

  // Reação do defensor
  if (battle.pending) {
    if (battle.pending.animating) return ephemeral(interaction, 'A ação está acontecendo, aguarde um instante.');
    const defender = findPlayer(battle, battle.pending.defenderId);
    // Um aliado usa a reação dele para proteger o defensor (botão `guard:<id do aliado>:<reação>`)
    if (kind === 'guard') {
      if (me.id !== arg) return ephemeral(interaction, 'Só quem tem essa magia pode usá-la para proteger o aliado.');
      const option = guardOptions(battle, defender, battle.pending.attack).find(o => o.guardian.id === me.id && o.reaction.id === arg2);
      if (!option) return ephemeral(interaction, `Você não consegue proteger ${defender.name} agora (longe demais, sem recurso ou em recarga).`);
      await interaction.deferUpdate();
      return finishAttack(battle, option.reaction, me);
    }
    if (kind !== 'react' || me.id !== defender.id) {
      return ephemeral(interaction, `Aguardando a reação de ${defender.name}.`);
    }
    const reaction = ownedIds(me).includes(arg) ? abilityOf(me, arg) : null; // inclui reações copiadas
    const why = reaction && reactionBlock(me, reaction, battle.pending.attack);
    if (why === 'sem recurso') {
      return ephemeral(interaction, `Sem ${resourceLabel(reaction)} suficiente: **${reaction.name}** custa ${abilityCost(me, reaction)} e você tem ${me[resourceOf(reaction)]}.`);
    }
    if (why) return ephemeral(interaction, `Você ${why} agora.`);
    await interaction.deferUpdate(); // finishAttack já trava (animating) contra cliques duplos
    return finishAttack(battle, reaction);
  }

  if (kind === 'react') return ephemeral(interaction, 'Não há ataque para reagir agora.');
  if (currentPlayer(battle).id !== me.id) return ephemeral(interaction, 'Não é o seu turno.');

  if (kind === 'mv') {
    if (battle.ending) return interaction.deferUpdate(); // o GIF de uma ação ainda está rodando
    const result = movePlayer(battle, me, arg);
    if (result.error) return ephemeral(interaction, result.error);
    const unlocked = battle.turn.phase === 'action' ? ' Movimento esgotado.' : '';
    const trap = result.log ? `\n${result.log}` : ''; // pisou numa armadilha da masmorra ou de cinzas
    const text = `🏃 ${me.name} foi para **${formatCoord(me.pos)}**.${unlocked}${trap}`;
    if (!result.fired) return interaction.update(asEdit(await panelPayload(battle, text)));
    // Armadilha de cinzas: agora todos descobrem qual era (o GIF roda antes do resultado; os botões ficam travados)
    battle.ending = true;
    try {
      await interaction.deferUpdate();
      for (const ability of result.fired) await playAction(battle.message.channel, 'A armadilha', ability);
      if (await finishIfWon(battle, text)) return;
      return await interaction.editReply(asEdit(await panelPayload(battle, text)));
    } finally { battle.ending = false; }
  }

  // Recuperar mana e energia no lugar do turno inteiro
  if (kind === 'rec') {
    if (battle.ending) return interaction.deferUpdate(); // clique duplo
    const why = recoverBlocker(battle, me);
    if (why) return ephemeral(interaction, why);
    battle.ending = true;
    try {
      await interaction.deferUpdate();
      const got = recoverResources(me);
      return await passTurn(battle, `🔷 ${me.name} parou para recuperar o fôlego: **+${got.mana}** de mana e **+${got.energy}** de energia.`);
    } finally { battle.ending = false; }
  }

  // Fugir (só quem lidera o grupo): gasta o turno; se der certo, o grupo inteiro sai da luta
  if (kind === 'flee') {
    if (me.id !== fleeLeader(battle, me)) return ephemeral(interaction, 'Só quem lidera o grupo pode tentar fugir.');
    if (battle.ending) return interaction.deferUpdate();
    battle.ending = true;
    try {
      await interaction.deferUpdate();
      return await (battle.dungeon ? require('../dungeon/run').tryFlee(battle, me) : tryFlee(battle, me));
    } finally { battle.ending = false; }
  }

  if (kind === 'end') {
    if (battle.ending) return interaction.deferUpdate(); // clique duplo
    battle.ending = true;
    try { return await endTurn(battle, me, interaction); } finally { battle.ending = false; }
  }
}

module.exports = { handleButton, passTurn, endTurn, afterNewPanel };
