// Magias de Armadilha (Grimório das Cinzas). Tudo aqui é ESCONDIDO: quem planta escolhe a casa numa mira que só ele vê,
// e o canal só fica sabendo que "alguém fez algo em segredo". O nome da magia e o GIF aparecem quando ela dispara.
//
// Dois tipos:
//   1) Armadilhas no chão (`trap` na habilidade, ex: Amarração, Fosso, Mina): ficam numa casa (battle.ashTraps) e disparam
//      em quem PISAR nela andando. Depois de disparar, o símbolo fica no chão à mostra para todos (`sprung`), como nas masmorras. Pegam qualquer um, menos quem plantou e os aliados que receberam a Revelação do Covarde.
//   2) Círculos no corpo (`ward` na habilidade, ex: Contra-ataque dos Fracos): ficam em quem lançou (player.wards) e
//      disparam sozinhos quando uma MAGIA o acerta: devolvem o dobro em quem lançou.
//
// A Magia de Armadilha de quem plantou (attrs.magiaArmadilha) cresce a cada ponto: mais dano (pelo `attribute` da magia),
// menos chance de quem pisa pular fora e, nos círculos, menos chance de falhar e mais força antes de quebrar.
// Números provisórios (revisão geral depois): ficam em config.ARMADILHA.
const C = require('./config');
const fx = require('./effects');
const { rollPower } = require('./clovers');
const lineage = require('./lineages');
const { distance, samePos } = require('./grid');

const A = () => C.ARMADILHA;
const pontos = p => p?.attrs?.magiaArmadilha ?? 0;
// Rende cada vez menos: `max` × pontos / (pontos + metade)
const curva = (pts, max, metade) => (pts > 0 ? (max * pts) / (pts + metade) : 0);

// Como a ação aparece no canal quando é plantada: sem nome e sem GIF
const ESCONDIDA = { id: 'acao_escondida', name: 'algo em segredo', actionText: 'algo em segredo...' };
const textoEscondido = me => `🌫️ ${me.name} espalhou um pouco de cinza pelo chão... ninguém viu direito o que foi.`;

// As armadilhas ainda escondidas (as que já dispararam ficam só como símbolo no chão)
const ativas = battle => (battle.ashTraps ?? []).filter(t => !t.sprung);
const trapsOf = (battle, owner) => ativas(battle).filter(t => t.ownerId === owner.id);

// Quem enxerga as armadilhas de `owner`: ele mesmo e os aliados tocados pela Revelação do Covarde
const enxerga = (battle, viewer, ownerId) => viewer.id === ownerId || (battle.ashReveal?.[ownerId] ?? []).includes(viewer.id);
// As armadilhas que `viewer` consegue ver (para desenhar no mapa só dele)
const visiveisPara = (battle, viewer) => ativas(battle).filter(t => enxerga(battle, viewer, t.ownerId));
// Símbolos das que já dispararam: aparecem no mapa de todo mundo
const disparadas = battle => (battle.ashTraps ?? []).filter(t => t.sprung);

// Dá para plantar em `cell`? Retorna o motivo para não poder, ou null
function motivoPlantar(battle, me, cell) {
  const { isOccupied } = require('./battle');
  if (!cell || cell.col < 0 || cell.row < 0 || cell.col >= battle.cols || cell.row >= battle.rows) return 'Essa casa fica fora do mapa.';
  if (samePos(cell, me.pos)) return 'Escolha uma casa diferente da sua.';
  if (isOccupied(battle, cell, null)) return 'Tem alguém nessa casa.';
  if (require('./terreno').bloqueado(battle, cell)) return 'Essa casa tem uma construção, pedra ou abismo.';
  if (ativas(battle).some(t => samePos(t, cell))) return 'Já tem uma armadilha nessa casa.';
  return null;
}

// Planta a armadilha `ability` na casa `cell`. Passando do limite, a mais antiga de quem plantou se desfaz.
// Retorna { publico, privado }: a linha que o canal vê (sem dizer o quê) e a que só quem plantou vê.
function plantar(battle, me, ability, cell) {
  battle.ashTraps ??= [];
  const minhas = trapsOf(battle, me);
  let sumiu = '';
  if (minhas.length >= A().maxTraps) {
    const velha = minhas[0];
    battle.ashTraps = battle.ashTraps.filter(t => t !== velha);
    sumiu = ` A armadilha mais antiga (**${velha.name}**) se desfez: o limite é ${A().maxTraps}.`;
  }
  battle.ashTraps = battle.ashTraps.filter(t => !samePos(t, cell)); // plantar em cima do símbolo de uma que já disparou apaga o símbolo
  battle.ashTraps.push({ ownerId: me.id, abilityId: ability.id, name: ability.name, col: cell.col, row: cell.row });
  return { publico: textoEscondido(me), privado: `🪤 **${ability.name}** plantada em segredo.${sumiu}` };
}

// Dano de uma magia de armadilha em `alvo` (sem reação): valor sorteado + atributo × escala, menos as proteções dele.
// Já tira a vida e retorna o dano.
function ferir(owner, ability, alvo, range = ability.damage) {
  if (!range) return 0;
  const raw = rollPower(owner, ability, range) * fx.holdMult(owner, alvo) * lineage.targetMult(owner, alvo);
  const m = fx.getMods(alvo);
  const resist = Math.min(C.DAMAGE_RESIST_CAP, m.damageResist + m.magicResist + fx.bodyResist(alvo) + lineage.incomingResist(alvo, ability));
  const dmg = Math.max(1, Math.round(raw * (1 - resist)));
  alvo.hp = Math.max(0, alvo.hp - dmg);
  return dmg;
}

// Chance de quem pisou pular fora: a base + a Destreza dele, menos o que a Magia de Armadilha de quem plantou esconde
function chanceDeEscapar(vitima, owner) {
  const d = vitima.attrs?.destreza ?? 0;
  const base = A().dodge.base + curva(d, A().dodge.dexterity, vitima.level ?? 1);
  return Math.max(0, base * (1 - curva(pontos(owner), A().dodge.trapCut, A().half)));
}

// `player` acabou de andar para uma casa. Se havia uma armadilha de cinzas que pega ele, dispara.
// Retorna { lines, abilities } (as magias que dispararam, para mostrar o GIF) ou null.
function aoPisar(battle, player) {
  const trap = ativas(battle).find(t => samePos(t, player.pos));
  if (!trap || enxerga(battle, player, trap.ownerId)) return null; // quem plantou e quem recebeu a Revelação passam por cima
  const owner = battle.players.find(p => p.id === trap.ownerId);
  trap.sprung = true; // o símbolo fica no chão, à mostra
  const ability = owner && require('./battle').abilityOf(owner, trap.abilityId);
  if (!owner || !ability) return null;
  const lines = [`🪤 ${player.name} pisou numa armadilha escondida de ${owner.name}: **${ability.name}**!`];
  if (!fx.getMods(player).noDodge && Math.random() < chanceDeEscapar(player, owner)) {
    lines.push(`🍃 ${player.name} sentiu o chão ceder e saltou para fora a tempo.`);
    return { lines, abilities: [ability], owner };
  }
  const vida = player.hp;
  let dmg = ferir(owner, ability, player);
  // Como as armadilhas da masmorra, pisar numa nunca derruba (sobra 1 de vida): quem cai no meio do passo travaria o turno
  if (dmg && player.hp <= 0) { player.hp = 1; dmg = vida - 1; }
  if (dmg) lines.push(`${ability.trap.emoji} ${ability.trap.text(player)} (**${dmg}** de dano).`);
  else lines.push(`${ability.trap.emoji} ${ability.trap.text(player)}.`);
  if (player.hp > 0) lines.push(...fx.applyAbilityEffects({ ...ability, applies: ability.trap.applies }, owner, player));
  return { lines, abilities: [ability], owner };
}

// ---- Círculos de contra-ataque no corpo (Contra-ataque dos Fracos) ----

// Arma o círculo `ability.ward` em `me` (um de cada magia; desenhar de novo só renova). Retorna a linha que só ele vê.
function armarCirculo(me, ability) {
  me.wards = { ...(me.wards ?? {}), [ability.id]: { abilityId: ability.id } };
  return `🪤 **${ability.name}** desenhado em segredo. Ele dispara sozinho na próxima magia que acertar você.`;
}

// O círculo que vai disparar contra `attack` (só magias), ou null. O de chão (falha, mas não deixa o golpe chegar) vem antes.
function circuloContra(player, attack) {
  if (!attack?.magic || !player.wards) return null;
  const { abilityOf } = require('./battle');
  const ids = Object.keys(player.wards).map(id => abilityOf(player, id)).filter(a => a?.ward);
  return ids.find(a => a.ward.kind === 'circulo') ?? ids.find(a => a.ward.kind === 'corpo') ?? null;
}

// Chance de o círculo falhar (desenhado com pressa) e quanto de dano ele aguenta antes de quebrar
const chanceDeFalhar = (owner, ward) => Math.max(0, (ward.fail ?? 0) * (1 - curva(pontos(owner), 1, A().half)));
const limiteDoCirculo = (owner, ward) => Math.round(owner.maxHp * ((ward.breakAt ?? Infinity) + pontos(owner) * A().breakPerPoint));

// O golpe de magia `attack` (dano `damage`, já com as proteções) chegou em `defender`, que tem um círculo armado.
// Retorna { damage, lines, depois } : o dano que ele ainda leva, as linhas do log e, no círculo do corpo, uma função
// chamada depois que o golpe entrou (devolve o dobro).
function dispararCirculo(attacker, defender, attack, damage, circulo) {
  const w = circulo.ward;
  delete defender.wards[circulo.id]; // some depois de um uso (mesmo se falhar ou quebrar)
  const lines = [`🪤 Um círculo de cinzas escondido em ${defender.name} acendeu: **${circulo.name}**!`];
  const devolver = (base) => {
    const back = Math.max(1, Math.round(base * w.mult));
    attacker.hp = Math.max(1, attacker.hp - back); // como os outros reflexos, nunca derruba: sobra 1 de vida
    const out = [`↩️ A magia voltou com o dobro da força: ${attacker.name} sofreu **${back}** de dano.`];
    // A cópia mantém os efeitos da magia original: quem lançou sofre o que ela faria no alvo
    const efeitos = (attack.applies ?? []).filter(e => e.to !== 'self');
    if (efeitos.length) out.push(...fx.applyAbilityEffects({ ...attack, applyChance: undefined, applies: efeitos }, defender, attacker));
    return out;
  };
  if (w.kind === 'corpo') {
    // Isca: o golpe entra inteiro no corpo, e só então o círculo devolve
    lines.push(`🩸 ${defender.name} deixou o golpe chegar de propósito...`);
    // Devolve até o limite do círculo: um golpe gigante não volta inteiro em dobro
    return { damage, lines, depois: () => (damage > 0 ? devolver(Math.min(damage, limiteDoCirculo(defender, w))) : [`🌫️ O golpe não passou da pele: o círculo de ${defender.name} não teve o que devolver.`]) };
  }
  if (Math.random() < chanceDeFalhar(defender, w)) {
    lines.push(`💨 O círculo foi desenhado com pressa e falhou: a magia passou direto.`);
    return { damage, lines };
  }
  const limite = limiteDoCirculo(defender, w);
  if (damage > limite) {
    lines.push(`💥 **${attack.name}** era forte demais e quebrou o círculo: só segurou **${limite}** de dano.`);
    return { damage: damage - limite, lines };
  }
  lines.push(...devolver(damage));
  return { damage: 0, lines };
}

// ---- Revelação do Covarde e Ativação Total ----

// Aliados a até `radius` casas passam a enxergar (e a não cair em) todas as armadilhas de `me` até o fim da luta
function revelar(battle, me, radius) {
  const aliados = battle.players.filter(p => p !== me && p.team === me.team && p.hp > 0 && p.pos && distance(p.pos, me.pos) <= radius);
  if (!aliados.length) return `🕸️ ${me.name} soltou fios de cinza, mas não havia nenhum aliado perto para tocar.`;
  battle.ashReveal ??= {};
  battle.ashReveal[me.id] = [...new Set([...(battle.ashReveal[me.id] ?? []), ...aliados.map(p => p.id)])];
  return `🕸️ ${me.name} encostou fios de cinza em ${aliados.map(p => p.name).join(', ')}: agora ${aliados.length > 1 ? 'eles enxergam' : 'enxerga'} as armadilhas de ${me.name} e não ${aliados.length > 1 ? 'caem' : 'cai'} nelas (botão **Armadilhas** do painel).`;
}

// Todas as armadilhas de chão de `me` disparam de uma vez: os inimigos a até `radius` casas de alguma levam o golpe
// (uma vez cada) e as armadilhas se desfazem. Retorna as linhas do log.
function ativarTodas(battle, me, ability) {
  const minhas = trapsOf(battle, me);
  for (const t of minhas) t.sprung = true; // todas ficam à mostra no chão
  const { enemiesOf } = require('./battle');
  const pegos = enemiesOf(battle, me).filter(e => minhas.some(t => distance(t, e.pos) <= ability.burst.radius));
  const lines = [`🌋 ${me.name} ativou de uma vez as **${minhas.length}** armadilha(s) que tinha escondido pelo campo!`];
  if (!pegos.length) lines.push('💨 As cinzas explodiram, mas não havia nenhum inimigo perto delas.');
  for (const e of pegos) {
    const dmg = ferir(me, ability, e);
    lines.push(`🌫️ ${e.name} foi pego pela explosão de cinzas (**${dmg}** de dano).`);
    if (e.hp > 0) lines.push(...fx.applyAbilityEffects({ ...ability, applies: ability.burst.applies }, me, e));
  }
  return lines;
}

module.exports = {
  ESCONDIDA, textoEscondido, trapsOf, visiveisPara, disparadas, motivoPlantar, plantar, aoPisar, chanceDeEscapar,
  armarCirculo, circuloContra, dispararCirculo, chanceDeFalhar, limiteDoCirculo, revelar, ativarTodas,
};
