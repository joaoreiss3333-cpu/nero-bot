// Catálogo de habilidades. Cada uma tem um `type`:
//   attack   -> gasta a ação de ataque do turno (menu Ação Ofensiva do painel)
//   bonus    -> gasta a ação bônus do turno (menu Ação Bônus); precisa de `use(battle, user)` que retorna o log
//               `usesAttack: true` -> magia ofensiva que age na hora como a bônus, mas gasta a AÇÃO DE ATAQUE (aparece como Ataque)
//   reaction -> usada pelo defensor quando é atacado (aparece como botão)
// Reações têm um `kind` ('dodge', 'block' ou 'capture') que define como são resolvidas.
// Defesas `block` usam `absorb: [mín, máx]` + `attribute` (resistencia, magiaDefesa...) e escalam como um ataque
// (valor sorteado + atributo × config.DEFENSE_PER_POINT).
// `energyCost` é a energia gasta ao usar a habilidade. Magias usam `manaCost` no lugar (gastam mana, não energia).
// Ataques causam um dano sorteado em `damage: [mín, máx]` + atributo × multiplicador (config.DAMAGE_PER_POINT);
// `attribute` diz qual atributo conta. A árvore de habilidades vai melhorar esse intervalo.
// Magias de grimório precisam ser APRENDIDAS (na árvore de habilidades do site) para entrar no kit; é uma árvore:
//   minLevel -> nível mínimo do jogador para poder aprender
//   custo    -> comprar gasta PONTOS DE HABILIDADE (não de atributo): raiz = 1 e +1 a cada nível descendo a árvore
//               (characters.learnCost); `cost: N` sobrescreve. Os atributos só aumentam o dano/defesa das habilidades.
//   after    -> id da magia que precisa ter sido aprendida antes (a raiz da árvore não tem `after`)
//   ranks    -> evoluções da magia dentro da árvore (comprar de novo na árvore sobe para o próximo rank). A habilidade em si é o rank 1;
//               cada item de `ranks` é o rank 2, 3... com `minLevel` (e `cost`, opcional) próprios e os campos que mudam (damage, manaCost,
//               cooldown, applies, absorb...). Os campos se acumulam rank a rank (resolveAbility).
//
// Efeitos de combate (catálogo de debuffs genéricos em effects.js):
//   applies -> lista de efeitos que a habilidade aplica: { effect: 'sangramento', turns: 3, stacks: 1, power: 2, to: 'enemy'|'self', chance: 0.5 }
//              (só `effect` é obrigatório; ataque aplica no alvo se causar dano, ação bônus aplica em quem usou; `to` muda isso)
//   active  -> magia ativa que a habilidade liga em quem usou, com os bônus DELA: { turns, mods, lowHpMods, endsOnElement, id, name, emoji }
//              (ataque liga se acertar; ação bônus liga sempre). Ver effects.js.
//   requiresActive -> id da magia ativa que precisa estar ligada para usar esta; consumesActive -> ela se apaga ao usar esta
//   magic    -> true se for uma magia (reações como Chrono Stasis Grigora só funcionam contra magia)
//   cooldown -> turnos seus até poder usar de novo (1ª vez livre)
//   grimoire -> id do grimório (grimoires.js) a que a habilidade pertence; quem tem esse grimório recebe a habilidade no kit
//   element -> elemento do golpe ('fogo', 'gelo', 'relampago'...), usado nas interações (Encharcado, Congelado)
//
//   O bônus do atributo (config.DAMAGE_PER_POINT) é multiplicado pela escala da raridade do grimório (config.RARITY_SCALE);
//   `attributeScale` na habilidade sobrescreve. Dano base, mana e efeitos também variam por magia (um efeito forte pede dano menor).
//   Depois, a força inteira (valor sorteado + atributo) das magias do grimório de quem lança é multiplicada pelos trevos dele (clovers.js, config.CLOVER_MULT).
//   A árvore de habilidades melhora o `damage` base (e talvez a escala).
//
// Campos opcionais para o aviso da ação (o embed "X utilizou ..." com o GIF):
//   actionText -> como a ação aparece no título, ex: "um Soco" (padrão: o nome)
//   gif        -> URL do GIF, ou nome de um arquivo da pasta assets/gifs (ex: 'soco.gif').
//                 Sem GIF, o aviso aparece só com o título.
//   gifDurationMs -> quanto o jogo espera esse GIF rodar (padrão: ACTION_GIF_WAIT_MS)
const C = require('./config');
const fx = require('./effects');
const { rollPower, rollRange } = require('./clovers');
const lineage = require('./lineages');
const { distance } = require('./grid');
const NL = '\n';

// `user` e os aliados vivos a até `radius` casas dele (curas em grupo)
const alliesNear = (battle, user, radius) => battle.players.filter(p => p.hp > 0 && fx.canReach(user, p) && (p === user || (p.team === user.team && p.pos && user.pos && distance(p.pos, user.pos) <= radius)));
// Inimigos vivos de `user` a até `radius` casas dele (magias de área lançadas por ação bônus)
const foesInArea = (battle, user, radius) => battle.players.filter(p => p.hp > 0 && p.team !== user.team && p.pos && user.pos && distance(p.pos, user.pos) <= radius);

// Dano bruto de uma magia de ação bônus: (valor sorteado + atributo × escala da raridade) × trevos do grimório + bônus de efeitos
function rollMagic(ability, user) {
  return rollPower(user, ability, ability.damage) + fx.getMods(user).damageBonus;
}

// Mana que uma magia devolve: a mana máxima cresce pouco com o nível, então ela não usa a conta da cura, só +1% por ponto
const rollMana = (user, ability) => Math.round(rollRange(ability.restoreMana) * (1 + (user.attrs?.[ability.attribute] ?? 0) * C.SPELL_PART_BONUS.manaPerPoint));

// Dano de uma magia de ação bônus (sem reação): o dano bruto vezes `mult`, menos as resistências do alvo.
// Já tira a vida do alvo e retorna o dano causado.
function hitWithMagic(ability, user, foe, mult = 1) {
  const raw = rollMagic(ability, user) * fx.holdMult(user, foe) * lineage.targetMult(user, foe);
  const resist = Math.min(C.DAMAGE_RESIST_CAP, fx.getMods(foe).damageResist + fx.getMods(foe).magicResist + fx.bodyResist(foe) + lineage.incomingResist(foe, ability));
  if (Math.random() < (lineage.perksOf(foe).fate ?? 0)) return 0; // o destino (Enoteca) tirou o alvo do caminho
  const dmg = Math.max(1, Math.round(raw * mult * (1 - resist)));
  foe.hp = Math.max(0, foe.hp - dmg);
  return dmg;
}

// Magia de área: as invocações inimigas a até `radius` casas de `user` (pela casa mais próxima de cada uma) também levam o
// dano, uma vez cada (invocações não têm resistências nem efeitos). Retorna as linhas do log.
function hitSummonsInArea(ability, battle, user, radius) {
  const { enemySummons, summonDistance, damageSummon } = require('./battle'); // aqui dentro: battle.js já depende deste arquivo
  if (!user.pos) return [];
  return enemySummons(battle, user)
    .filter(s => summonDistance(s, user.pos) <= radius)
    .flatMap(s => damageSummon(battle, s, Math.max(1, Math.round(rollMagic(ability, user)))));
}

// Instinto Selvagem (Fera): os golpes e a investida acendem a mesma ativa, que só renova (+dano, +1 casa; mais dano com pouca vida)
// `icon`: o ícone que aparece na lista de efeitos (o da magia que acendeu; sem ele, o do próprio Instinto Selvagem)
const instintoSelvagem = (turns, icon) => ({
  id: 'instinto_selvagem', name: 'Instinto Selvagem', emoji: '🐺', turns, ...(icon && { icon }),
  mods: { damagePct: 0.12, moveDelta: 1 }, lowHpMods: { damagePct: 0.12 },
});

// Base das magias do poder demoníaco de Lúcifero (demons.js): `grimoire` é um id de poder (não está na estante) e `demon` as liga à ficha
const LUCIFERO = { grimoire: 'gravidade', demon: 'lucifero', attributeScale: 1.63, magic: true };
const MEGICULA = { grimoire: 'maldicao', demon: 'megicula', attributeScale: 1.63, magic: true };

const abilities = {
  soco: { id: 'soco', name: 'Soco', description: 'Um golpe físico simples, corpo a corpo. Gasta energia, não mana.', actionText: 'um Soco', gif: 'soco.gif', type: 'attack', range: 1, damage: [2, 4], attribute: 'forca', attributeWeight: 1, energyCost: 10 },
  chute: { id: 'chute', name: 'Chute', description: 'Um chute corpo a corpo, um pouco mais forte que o Soco. Gasta mais energia, não mana.', actionText: 'um Chute', gif: 'chute.gif', type: 'attack', range: 1, damage: [3, 5], attribute: 'forca', attributeWeight: 1.2, energyCost: 14 },

  // Golpes do javali da caçada (/cacar): só ele usa
  javali_chifrada: { id: 'javali_chifrada', name: 'Chifrada', description: 'O javali enfia as presas no alvo. Corpo a corpo, pode causar sangramento.', actionText: 'uma Chifrada', type: 'attack', range: 1, damage: [2, 4], attribute: 'forca', attributeWeight: 0.7, energyCost: 0, gifDurationMs: 2500,
    applies: [{ effect: 'sangramento', turns: 2, stacks: 1, power: 1, chance: 0.25 }] },
  javali_investida: { id: 'javali_investida', name: 'Investida', description: 'O javali dá uma cabeçada com todo o peso do corpo. Corpo a corpo.', actionText: 'uma Investida', type: 'attack', range: 1, damage: [3, 5], attribute: 'forca', attributeWeight: 0.7, energyCost: 0, cooldown: 3, gifDurationMs: 2500 },

  esquiva: { id: 'esquiva', name: 'Esquiva', description: 'Reação: tenta sair do caminho e evitar todo o dano do ataque. A Destreza aumenta a chance. Só dá para usar uma vez por rodada, e não funciona contra golpes em área (cone, explosão ou em volta).', type: 'reaction', kind: 'dodge', chance: 0.4, notVsArea: true, energyCost: 20, cooldown: 1, emoji: '💨', gif: 'esquiva.gif' }, // 40% (+ Destreza) de evitar todo o dano
  bloqueio: { id: 'bloqueio', name: 'Bloqueio', description: 'Reação: segura o golpe e absorve parte do dano. A Resistência aumenta o quanto você absorve.', type: 'reaction', kind: 'block', absorb: [3, 5], attribute: 'resistencia', attributeWeight: 1, energyCost: 10, emoji: '🛡️', gif: 'bloqueio.gif' }, // absorve um valor sorteado (3-5) + Resistência

  // ---- Itens (equipment.js). `item`: de qual item vem; `consumes`: gasta um uso dele; `once`: uma vez por batalha ----
  corte_katana: { id: 'corte_katana', item: 'katana', name: 'Corte de Katana', description: 'Um corte de katana, corpo a corpo. Usa Armas Brancas.', actionText: 'um Corte de Katana', gif: 'corte_katana.gif', type: 'attack', range: 1, damage: [4, 6], attribute: 'armasBrancas', attributeWeight: 0.9, energyCost: 16 },
  bloqueio_katana: { id: 'bloqueio_katana', item: 'katana', name: 'Bloqueio de Katana', description: 'Reação: apara o golpe com a lâmina e segura 35% do dano.', actionText: 'Bloqueio de Katana', gif: 'bloqueio_katana.gif', type: 'reaction', kind: 'block', share: 0.35, energyCost: 12, emoji: '🗡️' },
  golpe_faca: { id: 'golpe_faca', item: 'faca_paralisadora', name: 'Golpe Paralisador', description: 'Uma facada fraca, com 30% de chance de paralisar e envenenar.', actionText: 'um Golpe Paralisador', gif: 'golpe_faca.gif', type: 'attack', range: 1, damage: [1, 3], attribute: 'armasBrancas', attributeWeight: 0.6, energyCost: 12, cooldown: 2,
    applyChance: 0.3, applies: [{ effect: 'paralisado', turns: 1 }, { effect: 'envenenado', turns: 3 }] },
  usar_bola_fumaca: { id: 'usar_bola_fumaca', noAnnounce: true, item: 'bola_fumaca', consumes: true, once: true, name: 'Bola de Fumaça', description: 'Cega os inimigos a até 2 casas por 2 turnos.', type: 'bonus', usesAttack: true, energyCost: 0, area: { radius: 2 },
    applies: [{ effect: 'cegueira', turns: 2, power: 0.4, to: 'enemy' }] },
  usar_propriedades: { id: 'usar_propriedades', item: 'propriedades_especiais', consumes: true, once: true, name: 'Propriedades Especiais +α', description: '+20% no dano das magias por 3 turnos.', gif: 'propriedades_especiais.gif', type: 'bonus', energyCost: 0,
    active: { turns: 3, mods: { magicPct: 0.2 }, emoji: '🪡' } },
  usar_escorpiao: { id: 'usar_escorpiao', item: 'escorpiao_magico', consumes: true, once: true, name: 'Escorpião Mágico', description: '+40% no dano das magias por 3 turnos; depois -15% por 2 turnos.', gif: 'escorpiao_magico.gif', type: 'bonus', energyCost: 0,
    active: { turns: 3, mods: { magicPct: 0.4 }, emoji: '🦂', then: { id: 'ressaca_escorpiao', name: 'Ressaca do Escorpião', emoji: '🦂', turns: 2, mods: { magicPct: -0.15 } } } },
  usar_pocao_vida: { id: 'usar_pocao_vida', noAnnounce: true, item: 'pocao_vida', consumes: true, once: true, name: 'Poção de Vida', description: 'Recupera 30% da sua vida.', type: 'bonus', energyCost: 0,
    canUse: (battle, user) => (user.hp < user.maxHp ? null : 'Sua vida já está cheia.'),
    use(battle, user) {
      const healed = Math.min(user.maxHp - user.hp, Math.round(user.maxHp * 0.3));
      user.hp += healed;
      return `🍷 ${user.name} bebeu a poção: ❤️ +${healed} de vida.`;
    } },
  usar_pocao_mana: { id: 'usar_pocao_mana', noAnnounce: true, item: 'pocao_mana', consumes: true, once: true, name: 'Poção de Mana', description: 'Recupera 25% da sua mana.', type: 'bonus', energyCost: 0,
    canUse: (battle, user) => (user.mana < user.maxMana ? null : 'Sua mana já está cheia.'),
    use(battle, user) {
      const gained = Math.min(user.maxMana - user.mana, Math.round(user.maxMana * 0.25));
      user.mana += gained;
      return `🍶 ${user.name} bebeu a poção: 🔷 +${gained} de mana.`;
    } },
  usar_antidoto: { id: 'usar_antidoto', noAnnounce: true, item: 'antidoto', consumes: true, once: true, name: 'Antídoto', description: 'Tira o veneno do corpo.', type: 'bonus', energyCost: 0,
    canUse: (battle, user) => (user.effects?.envenenado ? null : 'Você não está envenenado.'),
    use(battle, user) {
      delete user.effects.envenenado;
      return `💊 ${user.name} tomou o antídoto e o veneno passou.`;
    } },
  usar_cabine_eilia: { id: 'usar_cabine_eilia', item: 'cabine_eilia', once: true, name: 'Cabine de Eilia', description: 'Cura 30% da vida sua ou de um aliado a até 2 casas.', actionText: 'Cabine de Eilia', gif: 'cabine_eilia.gif', type: 'bonus', energyCost: 0, allyRange: 2,
    use(battle, user, target) {
      const healed = Math.min(target.maxHp - target.hp, Math.round(target.maxHp * 0.3));
      target.hp += healed;
      return `🏥 A Cabine de Eilia cuidou de ${target.name}: ❤️ +${healed} de vida.`;
    } },
  usar_urna_sugadora: { id: 'usar_urna_sugadora', item: 'urna_sugadora', once: true, name: 'Urna Sugadora de Magia', description: 'Suga até 25% da mana de um inimigo a até 3 casas.', gif: 'urna_sugadora.gif', type: 'bonus', usesAttack: true, energyCost: 0, targetRange: 3,
    canUse: (battle, user, foe) => (foe.mana > 0 ? null : `${foe.name} não tem mana para ser sugada.`),
    use(battle, user, foe) {
      const lost = Math.min(foe.mana, Math.round(foe.maxMana * 0.25));
      foe.mana -= lost;
      user.mana = Math.min(user.maxMana, user.mana + lost);
      return `🏺 A urna de ${user.name} sugou **${lost}** de mana de ${foe.name}.`;
    } },

  // ---- Grimório do Tempo ----
  // Grimório MÍTICO. Começa com magias mais fracas (Esferas, Raio Refletor, Deslocamento) antes das três fortes.
  // Árvore: Esferas do Tempo -> { Deslocamento Atemporal }, { Raio Refletor do Tempo -> Chrono Stasis -> Chrono Stasis Grigora
  //         -> Chrono Anastasis }, { Cura Temporal } (sai do Chrono Stasis, no meio da árvore).
  // Muitas esferas pequenas de longe: atravessam paredes e algumas defesas (ignora o Bloqueio), dano baixo e barato
  esferas_do_tempo: {
    id: 'esferas_do_tempo', name: 'Esferas do Tempo', description: 'Lança pequenas esferas em grande quantidade, capazes de atravessar estruturas, paredes e alguns poderes. Ataque de longo alcance, barato e que ignora o Bloqueio.', actionText: 'Esferas do Tempo', gif: 'tempo_esferas_do_tempo.gif', grimoire: 'tempo', magic: true,
    type: 'attack', range: 5, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 14, ignoreBlock: true,
    minLevel: 2, // raiz da árvore do Tempo
    // Rank II: mais esferas
    ranks: [
      { minLevel: 14, damage: [12, 17], manaCost: 18 },
    ],
  },
  // Esquiva que acompanha golpes velozes: a velocidade do ataque (dodgePenalty) não atrapalha. Por ser mítica, um pouco acima
  // do Salto Fotônico da Luz (65%/75%)
  deslocamento_atemporal: {
    id: 'deslocamento_atemporal', name: 'Deslocamento Atemporal', description: 'Desloca-se rapidamente diante de ataques de alta velocidade. Reação de esquiva que não perde chance contra golpes rápidos ou difíceis de esquivar.', actionText: 'Deslocamento Atemporal', gif: 'tempo_deslocamento_atemporal.gif', grimoire: 'tempo', magic: true,
    type: 'reaction', kind: 'dodge', requiresAttribute: 'destreza', chance: 0.68, ignoresSpeed: true, manaCost: 13, cooldown: 2, emoji: '⏱️',
    minLevel: 4, after: 'esferas_do_tempo',
    // Rank II: esquiva mais fácil
    ranks: [
      { minLevel: 18, chance: 0.78 },
    ],
  },
  // Feixe de luz rebatido por Chrono Stasis até acertar: muito difícil de esquivar
  raio_refletor_do_tempo: {
    id: 'raio_refletor_do_tempo', name: 'Raio Refletor do Tempo', description: 'Solta um feixe de luz e cria Chrono Stasis pelo caminho para refletir o feixe de volta na direção do alvo até acertar. Ataque de longo alcance muito difícil de esquivar.', actionText: 'Raio Refletor do Tempo', gif: 'tempo_raio_refletor_do_tempo.gif', grimoire: 'tempo', magic: true,
    type: 'attack', range: 5, damage: [10, 15], attribute: 'magiaAtaque', manaCost: 17, dodgePenalty: 0.35,
    minLevel: 4, after: 'esferas_do_tempo',
  },
  // A magia de ataque mais forte do servidor. Dano bem acima do Soco e deixa o alvo Paralisado (imóvel e sem reação, ainda pode atacar)
  chrono_stasis: {
    id: 'chrono_stasis', name: 'Chrono Stasis', description: 'Prende o alvo numa esfera com um anel de algarismos romanos, onde ele revive o mesmo instante em loop. Causa dano e deixa o alvo Paralisado: não se move nem reage, mas ainda pode atacar.', actionText: 'Chrono Stasis', gif: 'chrono_stasis.gif', grimoire: 'tempo', magic: true,
    type: 'attack', range: 3, damage: [14, 20], attribute: 'magiaRestricao', manaCost: 28,
    minLevel: 6, after: 'raio_refletor_do_tempo', applies: [{ effect: 'paralisado', turns: 2 }], cooldown: 3,
    // O Paralisado (imóvel + sem reação) é o que a faz forte, então o dano sobe pouco por rank e o controle é limitado por recarga:
    // 2 turnos dão no máximo UM golpe livre; nunca dá para encadear uma paralisia na outra.
    ranks: [
      { minLevel: 20, damage: [21, 29] },
      { minLevel: 34, damage: [26, 35], manaCost: 35, applies: [{ effect: 'paralisado', turns: 3 }], cooldown: 4 },
    ],
  },
  // Captura a magia inimiga: ela é anulada por completo (sem prender o atacante: anular magia já é forte). Só funciona contra magia.
  // O rank 2 só a deixa mais barata.
  chrono_stasis_grigora: {
    id: 'chrono_stasis_grigora', name: 'Chrono Stasis Grigora', description: 'Toma o controle da mana ao redor e captura com Chrono Stasis qualquer feitiço inimigo, até os mais rápidos. Reação que anula por completo uma magia lançada contra você.', actionText: 'Chrono Stasis Grigora', gif: 'chrono_stasis_grigora.gif', grimoire: 'tempo',
    type: 'reaction', kind: 'capture', attribute: 'magiaDefesa', onlyVsMagic: true, manaCost: 25, cooldown: 2, emoji: '🕰️',
    minLevel: 14, after: 'chrono_stasis',
  },
  // Desfaz um ferimento voltando o tempo dele: só devolve o dano recente (nada de vida nova), até o limite do tempo guardado.
  // O custo alto e a recarga longa fazem o papel da reserva de tempo roubado (o sistema de roubar tempo ainda não existe).
  cura_temporal: {
    id: 'cura_temporal', name: 'Cura Temporal', description: 'Gasta parte do tempo que roubou dos inimigos para voltar o tempo de um ferimento até antes de ele existir: o sangue recua e a pele se fecha, como se o golpe nunca tivesse acontecido. Ação bônus que desfaz o dano que você ou um aliado a até 3 casas levou desde o turno anterior, até um limite, e estanca o Sangramento; custa muito e demora a recarregar.', actionText: 'Cura Temporal', gif: 'tempo_cura_temporal.gif', grimoire: 'tempo', magic: true,
    type: 'bonus', attribute: 'magiaCura', manaCost: 41, cooldown: 5, allyRange: 3, heal: [21, 30],
    use(battle, user, target) {
      const lost = Math.max(0, (target.hpHistory?.[0] ?? target.hp) - target.hp); // o dano desde o início do turno anterior
      const healed = Math.max(0, Math.min(lost, target.maxHp - target.hp, rollPower(user, this, this.heal)));
      target.hp += healed;
      const who = target === user ? 'do próprio ferimento' : `do ferimento de ${target.name}`;
      const lines = [healed > 0
        ? `⏪ ${user.name} voltou o tempo ${who}: ❤️ +${healed} de vida, como se o golpe nunca tivesse acontecido.`
        : `⏪ ${user.name} tentou voltar o tempo ${who}, mas não havia dano recente para desfazer.`];
      if (fx.hasEffect(target, 'sangramento')) {
        fx.removeEffect(target, 'sangramento');
        lines.push(`🩹 O Sangramento de ${target.name} recuou junto.`);
      }
      return lines.join(NL);
    },
    minLevel: 12, after: 'chrono_stasis',
  },
  // Volta no tempo em área: a vida de quem usa e dos aliados a até `radius` casas volta ao que era no início do turno anterior
  // (limitada a `healCap` da vida máxima, para não desfazer um golpe enorme de uma vez) e os debuffs somem. É o feitiço mais forte
  // do Tempo, então custa muito mais mana e tem recarga longa. Aliados = jogadores do mesmo `team` (ainda não existe luta em equipe:
  // por enquanto só afeta quem usou).
  chrono_anastasis: {
    id: 'chrono_anastasis', name: 'Chrono Anastasis', description: 'Um mostrador de relógio cobre a área e faz o tempo voltar. Você e os aliados próximos recuperam a vida perdida desde o turno anterior, perdem os efeitos negativos e parte da mana gasta volta.', actionText: 'Chrono Anastasis', gif: 'chrono_anastasis.gif', grimoire: 'tempo', magic: true,
    type: 'bonus', attribute: 'magiaCura', manaCost: 49, cooldown: 4, minLevel: 42, after: 'chrono_stasis_grigora',
    radius: 3, healCap: 0.4, manaRefund: 11,
    use(battle, user) {
      const affected = battle.players.filter(p => fx.canReach(user, p) && p === user
        || (user.team !== undefined && p.team === user.team && p.hp > 0 && p.pos && user.pos && distance(p.pos, user.pos) <= this.radius));
      let text = `⏪ ${user.name} usou **Chrono Anastasis** e voltou o tempo${affected.length > 1 ? ' de todos os aliados próximos' : ''}.`;
      for (const p of affected) {
        const healed = Math.min(Math.max(0, (p.hpHistory[0] ?? p.hp) - p.hp), Math.round(p.maxHp * this.healCap));
        p.hp += healed;
        const cleared = fx.clearDebuffs(p);
        const parts = [healed > 0 ? `❤️ +${healed} de vida` : 'nenhum dano para desfazer'];
        if (cleared.length) parts.push(`✨ removeu ${cleared.join(', ')}`);
        text += `${NL}${p.name}: ${parts.join(' · ')}.`;
      }
      user.mana = Math.min(user.maxMana, user.mana + this.manaRefund); // o tempo volta também para parte da mana gasta
      text += `${NL}🔷 ${user.name} recuperou ${this.manaRefund} de mana.`;
      return text;
    },
  },

  // ---- Grimório do Espaço (ÉPICO) ----
  // Mais fraco que o Tempo (mítico), mas com muito controle de posição. Escala de atributo da raridade (1,4x).
  // Árvore: Gate -> { Myriad Black -> Flapping -> Shootdown -> Destruction } e { Reflexo -> Mana Domination } e
  // { Esfera -> Red Room -> Crevice Men } e { Blackout }. Sem `ranks`: são muitas magias para comprar.
  // Esferas que apagam o que tocam: ignoram o Bloqueio. Só a mana domina uma magia espacial (Grigora, Mana Domination, Reflexo).
  archangel_shootdown: {
    id: 'archangel_shootdown', name: 'Archangel Shootdown', description: 'Dispara uma esfera de magia espacial que apaga o que toca. Atravessa o Bloqueio do alvo.', gif: 'espaco_archangel_shootdown.gif', grimoire: 'espaco', magic: true, element: 'espaco',
    type: 'attack', range: 4, damage: [16, 23], attribute: 'magiaAtaque', manaCost: 34, cooldown: 3, ignoreBlock: true,
    minLevel: 30, after: 'fallen_angel_flapping',
  },
  // Balas mágicas por portais ao redor do alvo: alcance maior e mais difícil de esquivar, dano um pouco menor
  myriad_black: {
    id: 'myriad_black', name: 'Myriad Black', description: 'Balas mágicas saem de portais ao redor do alvo: difíceis de esquivar e também atingem quem estiver colado nele.', gif: 'espaco_myriad_black.gif', grimoire: 'espaco', magic: true, element: 'espaco',
    type: 'attack', range: 4, damage: [9, 14], attribute: 'magiaAtaque', manaCost: 24, dodgePenalty: 0.25, splash: { radius: 1, share: 0.4 }, // balas por portais ao redor do alvo
    minLevel: 12, after: 'fallen_angel_gate',
  },
  // Massa de magia espacial que persegue o alvo; ao acertar, o teletransporta para longe (3+ casas de quem atacou)
  fallen_angel_flapping: {
    id: 'fallen_angel_flapping', name: 'Fallen Angel Flapping', description: 'Uma massa de magia espacial persegue o alvo e, ao acertar, o teletransporta para longe de você.', gif: 'espaco_fallen_angel_flapping.gif', grimoire: 'espaco', magic: true, element: 'espaco',
    type: 'attack', range: 4, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 27, cooldown: 3, dodgePenalty: 0.15, displace: 3,
    minLevel: 18, after: 'myriad_black',
  },
  // A grande massa: o golpe mais forte do Espaço, ignora Bloqueio, mas cara e com recarga
  archangel_destruction: {
    id: 'archangel_destruction', name: 'Archangel Destruction', description: 'A grande massa espacial, o golpe mais forte do Espaço. Ignora o Bloqueio e engole quem estiver perto do alvo.', gif: 'espaco_archangel_destruction.gif', grimoire: 'espaco', magic: true, element: 'espaco',
    type: 'attack', range: 4, damage: [19, 27], attribute: 'magiaAtaque', manaCost: 40, cooldown: 3, ignoreBlock: true, splash: { radius: 2, share: 0.6 }, // a grande massa engole quem está por perto
    minLevel: 34, after: 'archangel_shootdown',
  },
  // Portal: leva você N casas numa direção (o jogador escolhe direção e casas). Não funciona imobilizado.
  fallen_angel_gate: {
    id: 'fallen_angel_gate', name: 'Fallen Angel Gate', description: 'Abre um portal e te leva várias casas na direção que você escolher. Não funciona se você estiver imobilizado.', gif: 'espaco_fallen_angel_gate.gif', grimoire: 'espaco', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 21, cooldown: 2, teleport: 'self', destRange: 5,
    minLevel: 8, // raiz da árvore do Espaço
  },
  // O portal também devolve a magia inimiga ao lançador (metade do dano; nunca mata)
  fallen_angel_gate_reflexo: {
    id: 'fallen_angel_gate_reflexo', name: 'Fallen Angel Gate: Reflexo', description: 'Reação contra magia: o portal engole o feitiço inimigo e devolve parte do dano para quem lançou.', actionText: 'Fallen Angel Gate: Reflexo', gif: 'espaco_fallen_angel_gate_reflexo.gif', grimoire: 'espaco',
    type: 'reaction', kind: 'reflect', attribute: 'magiaDefesa', reflect: 0.5, onlyVsMagic: true, manaCost: 31, cooldown: 2, emoji: '🌀',
    minLevel: 14, after: 'fallen_angel_gate',
  },
  // Barreira esférica ao redor do alvo: ele não consegue se mover por 2 turnos (ainda reage e ataca)
  different_dimension_sphere: {
    id: 'different_dimension_sphere', name: 'Different Dimension Sphere', description: 'Prende o alvo numa barreira esférica: ele não consegue se mover, mas ainda ataca e reage.', gif: 'espaco_different_dimension_sphere.gif', grimoire: 'espaco', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 25, cooldown: 4, targetRange: 4, applies: [{ effect: 'preso', turns: 2, to: 'enemy' }],
    minLevel: 14, after: 'fallen_angel_gate',
  },
  // Leva o ALVO N casas numa direção (o jogador escolhe direção e casas): tira o inimigo do alcance ou o joga para longe de você
  blackout: {
    id: 'blackout', name: 'Blackout', description: 'Abre um portal sob o inimigo e o joga para outro lugar do mapa, tirando ele do seu caminho ou do alcance do seu time.', gif: 'espaco_blackout.gif', grimoire: 'espaco', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 28, cooldown: 4, targetRange: 5, teleport: 'enemy', destRange: 5,
    minLevel: 18, after: 'fallen_angel_gate',
  },
  // Domina a mana do lançador: anula a magia e ainda drena a mana dele. É a magia mais forte do Espaço (topo da árvore), só contra magia
  spatial_mana_domination: {
    id: 'spatial_mana_domination', name: 'Spatial Mana Domination', description: 'Reação contra magia: domina a mana de quem lançou, anula o feitiço e ainda drena a mana dele.', actionText: 'Spatial Mana Domination', gif: 'espaco_spatial_mana_domination.gif', grimoire: 'espaco',
    type: 'reaction', kind: 'capture', attribute: 'magiaDefesa', onlyVsMagic: true, drainMana: 25, manaCost: 31, cooldown: 2, emoji: '⬛',
    minLevel: 42, after: 'fallen_angel_gate_reflexo',
  },
  // Leva todos os inimigos para um cubo vermelho: o cenário vira o cubo e, por 4 turnos, eles não se movem e ficam mais fáceis de acertar
  unopening_red_room: {
    id: 'unopening_red_room', name: 'Unopening Red Room', description: 'Fecha todos os inimigos num cubo vermelho que toma o cenário da batalha. Causa dano e, por 4 turnos, eles não se movem e ficam mais fáceis de acertar.', actionText: 'Unopening Red Room', gif: 'espaco_unopening_red_room.gif', grimoire: 'espaco', magic: true, element: 'espaco',
    type: 'bonus', usesAttack: true, area: { radius: 99 }, damage: [8, 12], attribute: 'magiaRestricao', manaCost: 34, cooldown: 5, // 99: pega o mapa inteiro
    applies: [{ effect: 'preso', turns: 4, to: 'enemy' }, { effect: 'lentidao', turns: 4, to: 'enemy' }],
    active: { emoji: '🌀', turns: 5 }, // 5: fecha junto com o Preso; o cubo fica aberto: só com ele dá para chamar os Crevice Men
    mapArt: 'assets/ui/red_room_map.jpg', // enquanto está ativo, o chão da batalha vira este (image.js)
    minLevel: 22, after: 'different_dimension_sphere',
    use(battle, user) {
      const lines = [`🟥 ${user.name} fechou os inimigos na **Unopening Red Room**!`];
      for (const foe of foesInArea(battle, user, this.area.radius)) {
        lines.push(`🌀 ${foe.name} sofreu **${hitWithMagic(this, user, foe)}** de dano.`, ...fx.onHit(foe, this.element));
      }
      lines.push(...hitSummonsInArea(this, battle, user, this.area.radius));
      return lines.join(NL);
    },
  },
  // Figuras com armas brotam do chão: 3 clones aparecem no mapa e atacam sozinhos no fim do seu turno (andam 2 casas e batem
  // se ficarem coladas no inimigo, sem reação possível). Dano baixo cada um: o dano base mais uma fração (22%) do bônus do atributo.
  crevice_men: {
    id: 'crevice_men', name: 'Crevice Men', description: 'Com a Unopening Red Room aberta, figuras armadas brotam do chão e atacam os inimigos sozinhas. Elas são do mundo do cubo: somem quando ele fecha.', gif: 'espaco_crevice_men.gif', grimoire: 'espaco', magic: true,
    type: 'bonus', manaCost: 42, cooldown: 5, attribute: 'magiaCriacao', summon: { count: 3, hp: 14, damage: [2, 4], share: 0.22, label: 'Crevice Man', icon: 'crevice_men.png', onlyWhile: 'unopening_red_room', // somem quando o cubo fecha
      text: (owner, n, hp) => `👥 ${n} **Crevice Men** brotaram do chão do cubo, com ${hp} de vida cada. Eles lutam enquanto a Red Room estiver aberta.` },
    requiresActive: 'unopening_red_room',
    minLevel: 28, after: 'unopening_red_room',
  },

  // ---- Grimório da Escuridão (LENDÁRIO) ----
  // Espadeiro: tudo gira em torno da espada imbuída em trevas. Escala de atributo da raridade (1,7x). Sem `ranks`.
  // Árvore: Lâmina Negra -> { Corte da Escuridão -> { Corte Selvagem, Corte Dimensional } }, { Casulo Negro },
  //         { Lâmina Sem Fio -> Lua Negra -> Impulso da Morte }.
  // Lua Negra: magia ativa que apaga parte da magia recebida e libera o Impulso da Morte (que a consome).
  lamina_negra: {
    id: 'lamina_negra', name: 'Lâmina Negra Imbuída em Trevas', description: 'Cobre a espada de escuridão e a transforma numa lâmina mais longa. Um corte que alcança mais longe que um golpe comum.', actionText: 'Lâmina Negra Imbuída em Trevas', gif: 'escuridao_lamina_negra.gif', grimoire: 'escuridao', magic: true, element: 'trevas',
    type: 'attack', range: 2, damage: [9, 14], attribute: 'magiaAtaque', manaCost: 13, // a lâmina longa dá alcance 2, mas é o golpe mais fraco
    minLevel: 8, // raiz da árvore da Escuridão
  },
  // Onda de escuridão afiada que voa até o alvo (alcance longo)
  corte_da_escuridao: {
    id: 'corte_da_escuridao', name: 'Corte da Escuridão Imbuído em Trevas', description: 'Canaliza a escuridão na espada e a libera num corte afiado que voa até o oponente. Atinge de longe e cega o alvo com a Escuridão.', actionText: 'Corte da Escuridão Imbuído em Trevas', gif: 'escuridao_corte_da_escuridao.gif', grimoire: 'escuridao', magic: true, element: 'trevas',
    type: 'attack', range: 4, damage: [11, 16], attribute: 'magiaAtaque', manaCost: 20, applies: [{ effect: 'escuridao', turns: 1 }], // a escuridão cega o alvo por 1 turno
    minLevel: 12, after: 'lamina_negra',
  },
  // Vários cortes desordenados: dano menor, mas difíceis de esquivar
  corte_selvagem: {
    id: 'corte_selvagem', name: 'Corte Selvagem Imbuído em Trevas', description: 'Balança a espada imbuída em trevas de forma desordenada, soltando vários cortes de escuridão. Difícil de esquivar, cega o alvo e atinge quem estiver colado nele.', actionText: 'Corte Selvagem Imbuído em Trevas', gif: 'escuridao_corte_selvagem.gif', grimoire: 'escuridao', magic: true, element: 'trevas',
    type: 'attack', range: 3, damage: [12, 17], attribute: 'magiaAtaque', manaCost: 27, cooldown: 2, dodgePenalty: 0.3, splash: { radius: 1, share: 0.5 }, applies: [{ effect: 'escuridao', turns: 2 }], // os cortes desordenados também pegam quem está colado no alvo
    minLevel: 18, after: 'corte_da_escuridao',
  },
  // Barra descendente que corta até magia espacial: ignora Bloqueio e derruba as defesas do Espaço (Reflexo e Captura)
  corte_dimensional: {
    id: 'corte_dimensional', name: 'Corte Dimensional Imbuído em Trevas', description: 'Uma barra descendente de escuridão que voa até o oponente e corta até Magia Espacial. Ignora o Bloqueio e atravessa as defesas do Espaço.', actionText: 'Corte Dimensional Imbuído em Trevas', gif: 'escuridao_corte_dimensional.gif', grimoire: 'escuridao', magic: true, element: 'trevas',
    type: 'attack', range: 5, damage: [19, 27], attribute: 'magiaAtaque', manaCost: 40, cooldown: 3, ignoreBlock: true, cutsSpace: true,
    minLevel: 34, after: 'corte_da_escuridao',
  },
  // Esfera oca de escuridão: a defesa mais forte do grimório (absorve como um bloqueio mágico)
  casulo_negro: {
    id: 'casulo_negro', name: 'Casulo Negro', description: 'Cria uma esfera oca de escuridão ao seu redor. Reação que absorve boa parte do golpe recebido.', actionText: 'Casulo Negro', gif: 'escuridao_casulo_negro.gif', grimoire: 'escuridao',
    type: 'reaction', kind: 'block', absorb: [8, 12], attribute: 'magiaDefesa', manaCost: 21, emoji: '⚫',
    minLevel: 14, after: 'lamina_negra',
  },
  // Lado cego da lâmina: afasta o alvo do corpo a corpo (sem dano)
  lamina_negra_sem_fio: {
    id: 'lamina_negra_sem_fio', name: 'Lâmina Negra Sem Fio Imbuída em Trevas', description: 'Estende a lâmina de escuridão e acerta o alvo com o lado sem corte. Empurra o inimigo para longe, sem causar dano.', actionText: 'Lâmina Negra Sem Fio Imbuída em Trevas', gif: 'escuridao_lamina_negra_sem_fio.gif', grimoire: 'escuridao', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 18, cooldown: 3, targetRange: 2, push: 3,
    minLevel: 14, after: 'lamina_negra',
  },
  // Buraco negro: 3 turnos absorvendo 35% do dano de magia que você sofre; libera o Impulso da Morte
  lua_negra: {
    id: 'lua_negra', name: 'Lua Negra', description: 'Assume o controle da mana ao redor e cria um Buraco Negro que apaga a magia inimiga. Por alguns turnos, absorve parte do dano mágico que você recebe e libera o Impulso da Morte.', actionText: 'Lua Negra', gif: 'escuridao_lua_negra.gif', grimoire: 'escuridao', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 28, cooldown: 4, active: { emoji: '🌑', turns: 3, mods: { magicResist: 0.35 } },
    minLevel: 24, after: 'lamina_negra_sem_fio',
  },
  // Explosão focada no braço: só com a Lua Negra ativa (que é gasta no golpe). Corpo a corpo, enorme e ignora Bloqueio
  impulso_da_morte: {
    id: 'impulso_da_morte', name: 'Impulso da Morte', description: 'Condensa a Lua Negra no braço e empurra a espada contra o alvo numa explosão focada. Golpe corpo a corpo enorme que ignora o Bloqueio; exige a Lua Negra ativa e a consome.', actionText: 'Impulso da Morte', gif: 'escuridao_impulso_da_morte.gif', grimoire: 'escuridao', magic: true, element: 'escuridao',
    type: 'attack', range: 1, damage: [29, 38], attribute: 'magiaAtaque', manaCost: 40, cooldown: 2, ignoreBlock: true, applies: [{ effect: 'escuridao', turns: 2 }],
    requiresActive: 'lua_negra', consumesActive: 'lua_negra',
    minLevel: 42, after: 'lua_negra',
  },

  // ---- Grimório do Anti Magia (MÍTICO) ----
  // Grimório do demônio Liebe (trevo de 5 folhas): sozinho, sem outro grimório. As espadas saem do próprio grimório, sem gastar mana
  // (gastam um pouco de energia); as técnicas e as formas usam mana. As espadas são golpes físicos (não são `magic`: funcionam até Selado).
  // Escala de atributo da raridade (2x). Sem `ranks`: são 14 magias.
  // Atributos: golpes de espada = Armas Brancas (o Asta não usa magia), defesas = Destreza, formas = Força (escalam o buff com a Força).
  // Árvore (4 colunas, em cadeias para não ficar larga): Espada Matadora -> { Defesa com Espada -> Furacão Negro },
  //         { Habitadora -> { Corte Negro -> Chicote }, { Destruidora -> { Katana -> Divisor Negro }, { Estocada do Touro -> Meteorito Negro } } },
  //         { Forma Negra -> Berserk -> União Demoníaca }.
  // Ordem das espadas: Matadora, Habitadora, Destruidora, Katana.
  // Personalidade (cortar magia): `vsActiveBonus` (mais dano em quem tem magia ativa), `dispels` (apaga magias ativas), `cutsMagic` (ignora
  // proteções mágicas e fura capturas/reflexos), `magicReflect` (a defesa rebate a magia), `counter` (a captura contra-ataca) e Selado no Chicote.
  // As três formas dividem a mesma ativa (`forma_antimagia`): usar outra forma troca a anterior, nunca somam. Cada uma mostra o próprio ícone (`icon`).
  espada_matadora_de_demonios: {
    id: 'espada_matadora_de_demonios', name: 'Espada Matadora de Demônios', description: 'Saca do grimório uma enorme espada que corta magia, mas bate como uma lâmina cega contra qualquer outra coisa. Golpe corpo a corpo, sem gastar mana, que causa +30% de dano em quem mantém uma magia ativa.', actionText: 'Espada Matadora de Demônios', gif: 'antimagia_espada_matadora_de_demonios.gif', grimoire: 'antimagia',
    type: 'attack', range: 1, damage: [9, 14], attribute: 'armasBrancas', energyCost: 14, vsActiveBonus: 0.3,
    minLevel: 8, // raiz da árvore
  },
  katana_assassina_de_demonio: {
    id: 'katana_assassina_de_demonio', name: 'Katana Assassina de Demônio', description: 'Saca do grimório uma katana cujo fio corta magia e solta cortes voadores de Anti Magia. Ataque de curto e médio alcance, sem mana, que ignora as proteções mágicas do alvo e corta defesas de captura e reflexo.', actionText: 'Katana Assassina de Demônio', gif: 'antimagia_katana_assassina_de_demonio.gif', grimoire: 'antimagia',
    type: 'attack', range: 3, damage: [8, 12], attribute: 'armasBrancas', energyCost: 20, cutsMagic: true,
    minLevel: 20, after: 'espada_destruidora_de_demonios',
  },
  espada_habitadora_do_demonio: {
    id: 'espada_habitadora_do_demonio', name: 'Espada Habitadora do Demônio', description: 'Saca do grimório a espada que absorve a magia de quem ela fere. Ataque de médio alcance, sem mana, que suga a mana do alvo e apaga uma magia ativa dele.', actionText: 'Espada Habitadora do Demônio', gif: 'antimagia_espada_habitadora_do_demonio.gif', grimoire: 'antimagia',
    type: 'attack', range: 3, damage: [11, 16], attribute: 'armasBrancas', energyCost: 20, cooldown: 2, drainMana: 14, dispels: 1,
    minLevel: 12, after: 'espada_matadora_de_demonios',
  },
  espada_destruidora_de_demonios: {
    id: 'espada_destruidora_de_demonios', name: 'Espada Destruidora de Demônios', description: 'Saca do grimório a espada que corta a relação de causa e efeito da magia, absorvendo seus efeitos. Golpe corpo a corpo que apaga as magias ativas do alvo e tira de você os efeitos negativos.', actionText: 'Espada Destruidora de Demônios', gif: 'antimagia_espada_destruidora_de_demonios.gif', grimoire: 'antimagia',
    type: 'attack', range: 1, damage: [10, 14], attribute: 'armasBrancas', energyCost: 24, cooldown: 3, dispels: true, cleansesSelf: true,
    minLevel: 16, after: 'espada_habitadora_do_demonio',
  },
  defesa_com_espada: {
    id: 'defesa_com_espada', name: 'Defesa com Espada', description: 'Usa a Espada Matadora de Demônios para interceptar o golpe, bloqueando ataques físicos e mágicos ou rebatendo projéteis. Reação que absorve dano, muito mais contra magia, e com a borda da lâmina devolve parte da magia a quem a lançou.', actionText: 'Defesa com Espada', gif: 'antimagia_defesa_com_espada.gif', grimoire: 'antimagia',
    type: 'reaction', kind: 'block', absorb: [5, 8], attribute: 'destreza', energyCost: 12, cutsThrough: true, magicBonus: 1.8, magicReflect: 0.35, emoji: '⚔️',
    minLevel: 12, after: 'espada_matadora_de_demonios',
  },
  furacao_negro: {
    id: 'furacao_negro', name: 'Furacão Negro', description: 'A Anti Magia envolve o corpo e você gira soltando vários cortes voadores que dissipam qualquer magia em que tocam. Reação que anula por completo uma magia lançada contra você e aproveita o giro para contra-atacar, devolvendo metade do dano.', actionText: 'Furacão Negro', gif: 'antimagia_furacao_negro.gif', grimoire: 'antimagia',
    type: 'reaction', kind: 'capture', attribute: 'destreza', onlyVsMagic: true, counter: 0.5, manaCost: 21, cooldown: 2, emoji: '🌀',
    captureText: (defender, attacker, attack) => `🌀 ${defender.name} girou soltando cortes de Anti Magia: **Furacão Negro** dissipou **${attack.name}**!`,
    minLevel: 22, after: 'defesa_com_espada',
  },
  divisor_negro: {
    id: 'divisor_negro', name: 'Divisor Negro', description: 'Condensa a Anti Magia nas bordas da Espada Matadora de Demônios e estende a lâmina várias vezes além do tamanho normal. Um único golpe que cobre uma área larga à frente, sem gastar mana, e corta as proteções mágicas do alvo.', actionText: 'Divisor Negro', gif: 'antimagia_divisor_negro.gif', grimoire: 'antimagia',
    type: 'attack', range: 2, damage: [12, 17], attribute: 'armasBrancas', energyCost: 28, cutsMagic: true, cooldown: 2,
    minLevel: 22, after: 'katana_assassina_de_demonio',
  },
  corte_negro: {
    id: 'corte_negro', name: 'Corte Negro', description: 'Enche a Espada Habitadora do Demônio de Anti Magia e a balança, soltando cortes voadores que cortam as proteções mágicas, derrubam o oponente e podem deixá-lo inconsciente. Ataque de médio alcance em linha que empurra e pode atordoar.', actionText: 'Corte Negro', gif: 'antimagia_corte_negro.gif', grimoire: 'antimagia', magic: true,
    type: 'attack', range: 4, damage: [14, 19], attribute: 'armasBrancas', manaCost: 21, cutsMagic: true, cooldown: 2, push: 2,
    applies: [{ effect: 'atordoado', turns: 1, chance: 0.2 }],
    minLevel: 20, after: 'espada_habitadora_do_demonio',
  },
  chicote_de_anti_magia: {
    id: 'chicote_de_anti_magia', name: 'Chicote de Anti-Magia', description: 'Faz brotar da Espada Matadora de Demônios um chicote de Anti Magia que persegue o alvo à distância e golpeia com força. Ataque de médio alcance difícil de esquivar, que pode selar o fluxo de mana do alvo.', actionText: 'Chicote de Anti-Magia', gif: 'antimagia_chicote_de_anti_magia.gif', grimoire: 'antimagia', magic: true,
    type: 'attack', range: 4, damage: [13, 18], attribute: 'armasBrancas', manaCost: 20, cooldown: 2, dodgePenalty: 0.3,
    applies: [{ effect: 'selado', turns: 1, chance: 0.35 }],
    minLevel: 22, after: 'corte_negro',
  },
  estocada_do_touro: {
    id: 'estocada_do_touro', name: 'Estocada do Touro', description: 'Lança-se no ar com as duas espadas lado a lado e voa em linha reta, sem poder mudar de rota. Perfura quem estiver à frente, causa +25% de dano em quem tem magia ativa, apaga essas magias e leva você até o fim do avanço.', actionText: 'Estocada do Touro', gif: 'antimagia_estocada_do_touro.gif', grimoire: 'antimagia', magic: true,
    type: 'attack', range: 5, damage: [17, 23], attribute: 'armasBrancas', manaCost: 28, cooldown: 3, charge: true, dispels: true, vsActiveBonus: 0.25,
    chargeText: (attacker, defender) => `🐂 ${attacker.name} atravessou ${defender.name} com as duas espadas e dissipou a magia que estava à frente.`,
    minLevel: 26, after: 'espada_destruidora_de_demonios',
  },
  meteorito_negro: {
    id: 'meteorito_negro', name: 'Meteorito Negro', description: 'A Anti Magia envolve o corpo com matéria negra e você investe contra o alvo e o corta, mudando de direção na velocidade que quiser. Ataque de médio alcance que leva você até o alvo e, por 2 turnos, corta metade do dano de magia que você receber.', actionText: 'Meteorito Negro', gif: 'antimagia_meteorito_negro.gif', grimoire: 'antimagia', magic: true,
    type: 'attack', range: 5, damage: [16, 22], attribute: 'armasBrancas', manaCost: 27, cooldown: 3, charge: true, dodgePenalty: 0.2,
    active: { emoji: '☄️', turns: 2, mods: { magicResist: 0.5 } },
    chargeText: (attacker, defender) => `☄️ ${attacker.name} cortou ${defender.name} como um meteorito negro.`,
    minLevel: 30, after: 'estocada_do_touro',
  },
  forma_negra: {
    id: 'forma_negra', name: 'Forma Negra', description: 'Canaliza a Anti Magia por todo o corpo, revestindo-o de energia negra que aumenta sua força e velocidade e destrói as magias que chegam perto. Ação bônus: mais dano, mais movimento e proteção contra magia por alguns turnos.', actionText: 'Forma Negra', gif: 'antimagia_forma_negra.gif', grimoire: 'antimagia', magic: true,
    type: 'bonus', attribute: 'forca', manaCost: 21, cooldown: 4,
    active: { id: 'forma_antimagia', icon: 'forma_negra', emoji: '⚫', turns: 4, mods: { damagePct: 0.15, moveDelta: 1, magicResist: 0.25 } },
    minLevel: 20, after: 'espada_matadora_de_demonios',
  },
  forma_berserk: {
    id: 'forma_berserk', name: 'Forma Berserk', description: 'Perde o controle da Anti Magia, que consome uma parte muito maior do corpo e deixa a aparência monstruosa. Ação bônus: o poder sobe muito, mas os movimentos ficam descontrolados e você erra mais golpes e esquiva menos.', actionText: 'Forma Berserk', gif: 'antimagia_forma_berserk.gif', grimoire: 'antimagia', magic: true,
    type: 'bonus', attribute: 'forca', manaCost: 31, cooldown: 5,
    active: { id: 'forma_antimagia', icon: 'forma_berserk', emoji: '😈', turns: 3, mods: { damagePct: 0.3, moveDelta: 2, magicResist: 0.25, missChance: 0.2, dodgeDelta: -0.2 } },
    minLevel: 32, after: 'forma_negra',
  },
  uniao_demoniaca: {
    id: 'uniao_demoniaca', name: 'União Demoníaca', description: 'Estabelece uma união com Liebe e a Anti Magia toma o corpo todo, com chifres, asas e revestimento negro. Ação bônus: enorme aumento de força, velocidade e controle, com o maior bônus de dano, movimento e proteção do grimório.', actionText: 'União Demoníaca', gif: 'antimagia_uniao_demoniaca.gif', grimoire: 'antimagia', magic: true,
    type: 'bonus', attribute: 'forca', manaCost: 49, cooldown: 7,
    active: { id: 'forma_antimagia', icon: 'uniao_demoniaca', emoji: '🌑', turns: 4, mods: { damagePct: 0.35, moveDelta: 2, magicResist: 0.4, damageResist: 0.15, dodgeDelta: 0.15, critChance: 0.1 } },
    minLevel: 42, after: 'forma_berserk',
  },

  // ---- Poder demoníaco de Lúcifero: Gravidade (trevo de 5 folhas) ----
  // Árvore própria na aba "Demônio" da árvore do site (não é um grimório da estante). Escala de atributo entre o lendário (1,7) e o
  // mítico (2): `attributeScale` 1,63 (demons.js). As folhas do trevo também fortalecem estas magias. Sem `ranks`: são 13 magias.
  // Atributos: esmagar/prender = Restrição, objetos de pedra = Criação, pedras e árvores arremessadas = Ataque, o soco pesado = Força,
  // defesa = Defesa, esquiva sem atributo, transformações = Reforço.
  // Árvore (4 colunas): Presença do Rei Demônio -> { Luta Interna Pesada -> Gladiador de Combate Pesado },
  //   { Técnica de Pressão -> Arremesso de Rocha -> Tríade das Trevas -> Esmagamento Gravitacional -> Singularidade da Gravidade },
  //   { Distorção Espacial -> Desvio Espacial }, { Transformação 50% -> 80% -> 100% }.
  // As três transformações dividem a mesma ativa (`transformacao_lucifero`): usar outra troca a anterior, nunca somam.
  presenca_do_rei_demonio: {
    ...LUCIFERO, id: 'presenca_do_rei_demonio', name: 'Presença do Rei Demônio', description: 'Aumenta drasticamente a gravidade numa área à sua frente: tudo é jogado no chão, grandes projéteis param e árvores quebram ao meio. Ataque de curto alcance, difícil de esquivar, que prende o alvo ao chão.', actionText: 'Presença do Rei Demônio', gif: 'gravidade_presenca_do_rei_demonio.gif',
    type: 'attack', range: 2, damage: [8, 12], attribute: 'magiaRestricao', manaCost: 17, cooldown: 2, dodgePenalty: 0.4,
    applies: [{ effect: 'preso', turns: 2 }],
    minLevel: 8, // raiz da árvore
  },
  luta_interna_pesada: {
    ...LUCIFERO, magic: false, id: 'luta_interna_pesada', name: 'Luta Interna Pesada', description: 'Aproxima-se e soca o oponente em sequência, usando a gravidade para tornar os golpes mais pesados e rápidos e sobrecarregá-lo. Golpe físico de curto alcance que pode deixar o alvo mais lento.', actionText: 'Luta Interna Pesada', gif: 'gravidade_luta_interna_pesada.gif',
    type: 'attack', range: 1, damage: [10, 14], attribute: 'forca', energyCost: 16, dodgePenalty: 0.25,
    applies: [{ effect: 'lentidao', turns: 1, chance: 0.3 }],
    minLevel: 12, after: 'presenca_do_rei_demonio',
  },
  gladiador_de_combate_pesado: {
    ...LUCIFERO, id: 'gladiador_de_combate_pesado', name: 'Gladiador de Combate Pesado', description: 'Fabrica uma espada de rocha comprimida, corre até os oponentes e a balança em golpes rápidos, com a gravidade acelerando os movimentos. Ataque de curto alcance difícil de esquivar.', actionText: 'Gladiador de Combate Pesado', gif: 'gravidade_gladiador_de_combate_pesado.gif',
    type: 'attack', range: 1, damage: [14, 19], attribute: 'magiaCriacao', manaCost: 20, cooldown: 2, dodgePenalty: 0.3,
    minLevel: 18, after: 'luta_interna_pesada',
  },
  tecnica_de_pressao_do_deus_do_mal: {
    ...LUCIFERO, id: 'tecnica_de_pressao_do_deus_do_mal', name: 'Técnica de Pressão do Deus do Mal', description: 'Puxa uma grande pedra do chão e a comprime com pressão gravitacional na forma de uma grande espada, que controla por gestos e lança no alvo. Ataque de médio alcance.', actionText: 'Técnica de Pressão do Deus do Mal', gif: 'gravidade_tecnica_de_pressao_do_deus_do_mal.gif',
    type: 'attack', range: 4, damage: [12, 17], attribute: 'magiaCriacao', manaCost: 21, cooldown: 2,
    minLevel: 12, after: 'presenca_do_rei_demonio',
  },
  arremesso_de_rocha: {
    ...LUCIFERO, id: 'arremesso_de_rocha', name: 'Arremesso de Rocha', description: 'Ergue uma enorme rocha do solo, a suspende no ar e a lança com violência contra o oponente, que pode ser atingido ou esmagado sob o peso dela. Ataque de médio alcance que também atinge quem estiver colado no alvo.', actionText: 'Arremesso de Rocha', gif: 'gravidade_arremesso_de_rocha.gif',
    type: 'attack', range: 4, damage: [15, 21], attribute: 'magiaAtaque', manaCost: 24, cooldown: 2, splash: { radius: 1, share: 0.5 },
    minLevel: 16, after: 'tecnica_de_pressao_do_deus_do_mal',
  },
  triade_das_trevas: {
    ...LUCIFERO, id: 'triade_das_trevas', name: 'Tríade das Trevas', description: 'Manipula o solo ao redor e forma três grandes esferas de pedra suspensas no ar, que lança contra o oponente em alta velocidade. Ataque de longo alcance de grande dano físico, que atinge também quem estiver colado no alvo.', actionText: 'Tríade das Trevas', gif: 'gravidade_triade_das_trevas.gif',
    type: 'attack', range: 6, damage: [18, 24], attribute: 'magiaCriacao', manaCost: 31, cooldown: 3, splash: { radius: 1, share: 0.4 },
    minLevel: 24, after: 'arremesso_de_rocha',
  },
  esmagamento_gravitacional: {
    ...LUCIFERO, id: 'esmagamento_gravitacional', name: 'Esmagamento Gravitacional', description: 'Ergue objetos e estruturas ao redor, como árvores, suspende-os no ar e os arremessa contra o oponente, esmagando-o pelo impacto e pelo peso. Ataque de longo alcance difícil de esquivar.', actionText: 'Esmagamento Gravitacional', gif: 'gravidade_esmagamento_gravitacional.gif',
    type: 'attack', range: 6, damage: [20, 27], attribute: 'magiaAtaque', manaCost: 34, cooldown: 3, dodgePenalty: 0.25,
    minLevel: 30, after: 'triade_das_trevas',
  },
  singularidade_da_gravidade: {
    ...LUCIFERO, id: 'singularidade_da_gravidade', name: 'Singularidade da Gravidade', description: 'Cria um pequeno buraco negro que destrói tudo ao redor, cresce quanto mais se afasta de você e é lançado no oponente; a gravidade dele dobra o espaço-tempo e os ataques que vêm. Ataque de qualquer alcance que ignora o Bloqueio, atinge uma área e, por 2 turnos, reduz o dano que você recebe.', actionText: 'Singularidade da Gravidade', gif: 'gravidade_singularidade_da_gravidade.gif',
    type: 'attack', range: 7, damage: [28, 38], attribute: 'magiaAtaque', manaCost: 49, cooldown: 5, ignoreBlock: true, splash: { radius: 2, share: 0.6 },
    active: { emoji: '⚫', turns: 2, mods: { magicResist: 0.3, damageResist: 0.15 } },
    minLevel: 40, after: 'esmagamento_gravitacional',
  },
  distorcao_espacial: {
    ...LUCIFERO, id: 'distorcao_espacial', name: 'Distorção Espacial', description: 'Distorce o espaço à sua frente num buraco negro que absorve e desvia os ataques para dentro da distorção, impedindo que cheguem a você. Reação que absorve muito dano, até de golpes que ignoram o Bloqueio.', actionText: 'Distorção Espacial', gif: 'gravidade_distorcao_espacial.gif',
    type: 'reaction', kind: 'block', absorb: [8, 13], attribute: 'magiaDefesa', manaCost: 25, cooldown: 2, cutsThrough: true, emoji: '🌀',
    minLevel: 14, after: 'presenca_do_rei_demonio',
  },
  desvio_espacial: {
    ...LUCIFERO, id: 'desvio_espacial', name: 'Desvio Espacial', description: 'Usa a gravidade para impulsionar o corpo de lado em alta velocidade e desviar de ataques poderosos antes que acertem. Reação de esquiva que não perde chance contra golpes rápidos.', actionText: 'Desvio Espacial', gif: 'gravidade_desvio_espacial.gif',
    type: 'reaction', kind: 'dodge', requiresAttribute: 'destreza', chance: 0.62, ignoresSpeed: true, manaCost: 14, cooldown: 2, emoji: '💨',
    minLevel: 20, after: 'distorcao_espacial',
  },
  transformacao_50: {
    ...LUCIFERO, id: 'transformacao_50', name: 'Transformação Demoníaca 50%', description: 'Libera 50% do poder demoníaco: chifres curvos e asas de morcego de substância negra surgem, as pupilas viram fendas e a marca do rosto se expande. Ação bônus: mais dano, mais movimento e proteção contra magia por alguns turnos.', actionText: 'Transformação Demoníaca 50%', gif: 'gravidade_transformacao_50.gif',
    type: 'bonus', attribute: 'magiaReforco', manaCost: 25, cooldown: 4,
    active: { id: 'transformacao_lucifero', icon: 'transformacao_50', emoji: '😈', turns: 4, mods: { damagePct: 0.15, moveDelta: 1, magicResist: 0.15 } },
    minLevel: 22, after: 'presenca_do_rei_demonio',
  },
  transformacao_80: {
    ...LUCIFERO, id: 'transformacao_80', name: 'Transformação Demoníaca 80%', description: 'Libera 80% do poder demoníaco: mais dois chifres, a substância negra cobre metade do rosto e quase todo o corpo, e surgem uma cauda e um segundo par de asas. Ação bônus: o poder sobe bastante, com mais dano, movimento e proteção.', actionText: 'Transformação Demoníaca 80%', gif: 'gravidade_transformacao_80.gif',
    type: 'bonus', attribute: 'magiaReforco', manaCost: 39, cooldown: 5,
    active: { id: 'transformacao_lucifero', icon: 'transformacao_80', emoji: '🌑', turns: 4, mods: { damagePct: 0.22, moveDelta: 2, magicResist: 0.25, damageResist: 0.1 } },
    minLevel: 34, after: 'transformacao_50',
  },
  transformacao_100: {
    ...LUCIFERO, id: 'transformacao_100', name: 'Transformação Demoníaca 100%', description: 'Libera 100% do poder demoníaco: a substância escura cobre quase todo o corpo, asas e chifres crescem, marcas de fratura correm pelas asas e uma coroa negra se funde à cabeça. Ação bônus com o maior bônus de dano, movimento, proteção e crítico do poder.', actionText: 'Transformação Demoníaca 100%', gif: 'gravidade_transformacao_100.gif',
    type: 'bonus', attribute: 'magiaReforco', manaCost: 56, cooldown: 7,
    active: { id: 'transformacao_lucifero', icon: 'transformacao_100', emoji: '💥', turns: 4, mods: { damagePct: 0.3, moveDelta: 2, magicResist: 0.35, damageResist: 0.2, critChance: 0.1, dodgeDelta: 0.1 } },
    minLevel: 46, after: 'transformacao_80',
  },

  // ---- Poder demoníaco de MEGICULA: Proteção de Maldição (aba "Demônio" da árvore) ----
  // Runas e maldições: prende e enfraquece o inimigo, corrompe as magias que vêm contra você, explode quem foi marcado e regenera o
  // corpo. As duas Femcantações dependem de sacrifícios feitos no RP (`requiresSacrifice`, a staff registra com /sacrificio).
  // Escala 1,85 (entre o lendário e o mítico). Árvore: Mundo em Decadência -> { Vida Explosiva }, { Maldição da Carne Incessante ->
  // Femcantação Malévola 1 -> Femcantação Malévola 2 }; 5 magias + 3 ranks = 8 nós.
  mundo_em_decadencia: {
    ...MEGICULA, id: 'mundo_em_decadencia', name: 'Mundo em Decadência', description: 'Solta inúmeros fios de runas que desmontam as magias do oponente, enrolam-se nele para prendê-lo e aplicam maldições; enquanto dura, os círculos de runas lançados contra você são corrompidos e enfraquecidos, mas magias muito fortes ou rápidas não são anuladas por completo. Ataque de médio alcance que prende, apaga uma magia ativa do alvo e protege você contra magia.', actionText: 'Mundo em Decadência', gif: 'maldicao_mundo_em_decadencia.gif',
    type: 'attack', range: 4, damage: [8, 12], attribute: 'magiaMaldicao', manaCost: 21, cooldown: 3, dispels: 1,
    applies: [{ effect: 'preso', turns: 1 }, { effect: 'envenenado', turns: 3, chance: 0.6 }],
    active: { emoji: '🕸️', turns: 3, mods: { magicResist: 0.3 } }, // só reduz: golpes muito fortes ou rápidos ainda passam
    minLevel: 8, // raiz da árvore
    // Rank II: a corrupção das runas é mais forte
    ranks: [{ minLevel: 22, damage: [11, 16], active: { emoji: '🕸️', turns: 3, mods: { magicResist: 0.42 } } }],
  },
  vida_explosiva: {
    ...MEGICULA, id: 'vida_explosiva', name: 'Vida Explosiva', description: 'Detona o poder de demônio que ele mesmo colocou no alvo: dois círculos mágicos aparecem em volta de uma massa escura na barriga dele, o corpo incha com a magia acumulada, brilha e explode. Ataque de longo alcance de grande dano, que atinge também quem estiver colado no alvo.', actionText: 'Vida Explosiva', gif: 'maldicao_vida_explosiva.gif',
    type: 'attack', range: 7, damage: [24, 32], attribute: 'magiaMaldicao', manaCost: 41, cooldown: 4, splash: { radius: 1, share: 0.5 },
    minLevel: 18, after: 'mundo_em_decadencia',
    ranks: [{ minLevel: 30, damage: [30, 40], manaCost: 45 }],
  },
  maldicao_da_carne_incessante: {
    ...MEGICULA, id: 'maldicao_da_carne_incessante', name: 'Maldição da Carne Incessante', description: 'Amaldiçoa o próprio corpo para regenerá-lo em altíssima velocidade: membros cortados e feridas graves se refazem em instantes, e atacar qualquer parte que não seja o ponto vital é quase inútil. Ação bônus só em você, que cura na hora e regenera a cada turno.', actionText: 'Maldição da Carne Incessante', gif: 'maldicao_maldicao_da_carne_incessante.gif',
    type: 'bonus', attribute: 'magiaMaldicao', manaCost: 28, cooldown: 4, heal: [14, 20],
    active: { emoji: '🩹', turns: 3, regen: { hpPct: 0.04 }, mods: { damageResist: 0.12 } },
    minLevel: 14, after: 'mundo_em_decadencia',
    ranks: [{ minLevel: 26, heal: [20, 28], active: { emoji: '🩹', turns: 3, regen: { hpPct: 0.06 }, mods: { damageResist: 0.18 } } }],
  },
  femcantacao_malevola_1: {
    ...MEGICULA, id: 'femcantacao_malevola_1', name: 'Femcantação Malévola — 1º Estágio', description: 'O demônio passa a dividir metade do corpo do hospedeiro; como está fisicamente dentro dele, o hospedeiro fica muito mais difícil de matar. Ação bônus que reduz muito o dano recebido. Exige um corpo sacrificado no RP.', actionText: 'Femcantação Malévola (1º Estágio)', gif: 'maldicao_femcantacao_malevola_1.gif',
    type: 'bonus', attribute: 'magiaMaldicao', manaCost: 42, cooldown: 6, requiresSacrifice: 1,
    active: { id: 'femcantacao_malevola', icon: 'femcantacao_malevola_1', emoji: '👁️', turns: 4, mods: { damageResist: 0.3, magicResist: 0.2 } },
    minLevel: 28, after: 'maldicao_da_carne_incessante',
  },
  femcantacao_malevola_2: {
    ...MEGICULA, id: 'femcantacao_malevola_2', name: 'Femcantação Malévola — 2º Estágio', description: 'O demônio consegue se manifestar parcialmente fora do corpo do hospedeiro: o poder fica muito maior e ele ganha acesso aos atributos mágicos dos dois magos cujas almas estão ligadas à maldição. Ação bônus que aumenta muito o dano das magias e a proteção. Exige dois corpos sacrificados no RP (contando o do 1º Estágio, ambos de jogadores).', actionText: 'Femcantação Malévola (2º Estágio)', gif: 'maldicao_femcantacao_malevola_2.gif',
    type: 'bonus', attribute: 'magiaMaldicao', manaCost: 63, cooldown: 8, requiresSacrifice: 2,
    active: { id: 'femcantacao_malevola', icon: 'femcantacao_malevola_2', emoji: '👁️', turns: 4, mods: { damageResist: 0.4, magicResist: 0.3, magicPct: 0.35 } },
    minLevel: 40, after: 'femcantacao_malevola_1',
  },

  // ---- Grimório da Árvore do Mundo (LENDÁRIO) ----
  // Raízes e árvores mágicas: a semente fura defesas e suga mana, raízes esmagam e atacam em área, a Grande Árvore drena a
  // mana de todos ao redor e prende, a Yggdrasil cura o time e o freixo de Torineko bloqueia feitiços. Escala da raridade (1,7x).
  // Árvore: Semente de Mistilteinn -> { Proteção Mágica de Torineko }, { Florescer da Yggdrasil -> Descida da Árvore
  //         Mágica -> Formação Dracaena -> Grande Árvore Mistilteinn }.
  // As raízes deixam o alvo Preso: não se move (ainda pode atacar e reagir).
  // Semente atirada de perto: fura as defesas (ignora o Bloqueio), vira uma árvore que engole o alvo e suga a mana dele
  semente_de_mistilteinn: {
    id: 'semente_de_mistilteinn', name: 'Semente de Mistilteinn', description: 'Atira da mão uma semente mágica que fura as defesas do inimigo e, segundos depois, vira uma árvore que o engole e suga a mana dele para a Grande Árvore Mistilteinn. Curto alcance: ignora o Bloqueio, enraíza o alvo e rouba a mana dele.', actionText: 'Semente de Mistilteinn', gif: 'arvore_semente_de_mistilteinn.gif', grimoire: 'arvore_do_mundo', magic: true, element: 'planta',
    type: 'attack', range: 2, damage: [9, 14], attribute: 'magiaRestricao', manaCost: 18, cooldown: 2, ignoreBlock: true, drainMana: 11,
    applies: [{ effect: 'preso', turns: 2 }],
    minLevel: 8, // raiz da árvore
    // Rank II: mais dano e suga mais. Rank III: a árvore prende por mais tempo.
    ranks: [
      { minLevel: 20, damage: [12, 17], drainMana: 18 },
      { minLevel: 42, damage: [18, 25], drainMana: 25, applies: [{ effect: 'preso', turns: 3 }] },
    ],
  },
  // Freixo gigante: os galhos contornam e bloqueiam o feitiço (só contra magia, absorve muito)
  protecao_magica_de_torineko: {
    id: 'protecao_magica_de_torineko', name: 'Proteção Mágica de Torineko', description: 'Cria um freixo gigante e direciona os galhos para contornar e bloquear feitiços. Reação contra magia que absorve boa parte do dano.', actionText: 'Proteção Mágica de Torineko', gif: 'arvore_protecao_magica_de_torineko.gif', grimoire: 'arvore_do_mundo', magic: true,
    type: 'reaction', kind: 'block', absorb: [7, 11], attribute: 'magiaDefesa', onlyVsMagic: true, manaCost: 21, emoji: '🌳',
    minLevel: 12, after: 'semente_de_mistilteinn',
    // Rank II: galhos mais grossos
    ranks: [
      { minLevel: 34, absorb: [12, 18] },
    ],
  },
  // Cura você e os aliados a até `radius` casas (valor sorteado + Magia de Cura). Sem aliados por perto, cura só você.
  florescer_da_yggdrasil: {
    id: 'florescer_da_yggdrasil', name: 'Florescer da Yggdrasil', description: 'Brota uma árvore maciça que se espalha pela área e envolve os feridos com os galhos, levantando-os e curando lesões de todo tipo. Ação bônus que cura você e os aliados por perto.', actionText: 'Florescer da Yggdrasil', gif: 'arvore_florescer_da_yggdrasil.gif', grimoire: 'arvore_do_mundo', magic: true,
    type: 'bonus', manaCost: 39, cooldown: 4, radius: 4, heal: [10, 16], attribute: 'magiaCura',
    minLevel: 16, after: 'semente_de_mistilteinn',
    // Rank II: cura mais
    ranks: [
      { minLevel: 34, heal: [18, 26] },
    ],
    use(battle, user) {
      const affected = battle.players.filter(p => fx.canReach(user, p) && p.hp > 0 && (p === user
        || (p.team === user.team && p.pos && user.pos && distance(p.pos, user.pos) <= this.radius)));
      let text = `🌳 ${user.name} usou **Florescer da Yggdrasil**: os galhos curam ${affected.length > 1 ? 'o time' : 'quem os invocou'}.`;
      for (const p of affected) {
        const healed = Math.max(0, Math.min(p.maxHp - p.hp, rollPower(user, this, this.heal)));
        p.hp += healed;
        text += `${NL}${p.name}: ❤️ +${healed} de vida.`;
      }
      return text;
    },
  },
  // Raízes gigantes descem das nuvens e atacam todos os inimigos ao redor
  descida_da_arvore_magica: {
    id: 'descida_da_arvore_magica', name: 'Descida da Árvore Mágica', description: 'Emite um brilho esverdeado enquanto o céu se fecha em nuvens negras e ventanias; das nuvens descem as raízes de uma árvore gigante, que atacam os alvos e depois recuam. Atinge todos os inimigos ao seu redor.', actionText: 'Descida da Árvore Mágica', gif: 'arvore_descida_da_arvore_magica.gif', grimoire: 'arvore_do_mundo', magic: true, element: 'planta',
    type: 'bonus', usesAttack: true, manaCost: 37, cooldown: 4, area: { radius: 4 }, damage: [13, 19], attribute: 'magiaAtaque',
    minLevel: 24, after: 'florescer_da_yggdrasil',
    use(battle, user) {
      const lines = [`🌩️ O céu se fechou em nuvens negras e as raízes da **Árvore Mágica** desceram sobre os inimigos de ${user.name}.`];
      for (const foe of foesInArea(battle, user, this.area.radius)) {
        lines.push(`🌿 As raízes atingiram ${foe.name} (**${hitWithMagic(this, user, foe)}** de dano).`, ...fx.onHit(foe, this.element));
      }
      lines.push(...hitSummonsInArea(this, battle, user, this.area.radius));
      return lines.join(NL);
    },
  },
  // Raízes grandes envolvem um alvo colado e o apertam e torcem: dano alto e prende
  formacao_dracaena: {
    id: 'formacao_dracaena', name: 'Formação Dracaena', description: 'Toca a mão no chão e invoca várias raízes grandes que envolvem o alvo, apertando e torcendo até ele quebrar. Curto alcance: dano alto e o alvo fica enraizado.', actionText: 'Formação Dracaena', gif: 'arvore_formacao_dracaena.gif', grimoire: 'arvore_do_mundo', magic: true, element: 'planta',
    type: 'attack', range: 2, damage: [19, 26], attribute: 'magiaRestricao', manaCost: 33, cooldown: 3,
    applies: [{ effect: 'preso', turns: 1 }],
    minLevel: 26, after: 'descida_da_arvore_magica',
  },
  // Raízes numa área ampla absorvem a mana de todos os inimigos dentro dela; com essa mana nasce a Grande Árvore, que os prende
  grande_arvore_mistilteinn: {
    id: 'grande_arvore_mistilteinn', name: 'Grande Árvore Mistilteinn', description: 'Espalha raízes por uma área ampla que absorvem a mana de todos dentro dela; com essa mana, cria uma árvore enorme, capaz de engolir uma cidade, que captura os inimigos. Longo alcance: rouba mana e enraíza todos os inimigos ao seu redor.', actionText: 'Grande Árvore Mistilteinn', gif: 'arvore_grande_arvore_mistilteinn.gif', grimoire: 'arvore_do_mundo', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 35, cooldown: 5, area: { radius: 5 }, drainArea: 20,
    applies: [{ effect: 'preso', turns: 2, to: 'enemy' }],
    active: { emoji: '🌳', turns: 3 }, // 3: some junto com o Preso dos inimigos
    areaArt: 'assets/ui/arvore_mistilteinn.png', // enquanto está ativa, a árvore aparece no mapa cobrindo o alcance (image.js)
    minLevel: 42, after: 'formacao_dracaena',
    // A drenagem acontece aqui; o Preso de cada inimigo da área vem do `applies`
    use(battle, user) {
      (user.areaArtAt ??= {})[this.id] = { ...user.pos }; // a árvore fica onde nasceu, mesmo que quem usou ande
      const lines = [`🌳 As raízes de ${user.name} tomaram o campo e absorveram a mana ao redor: nasceu a **Grande Árvore Mistilteinn**.`];
      let total = 0;
      for (const foe of foesInArea(battle, user, this.area.radius)) {
        const lost = Math.min(foe.mana, this.drainArea);
        foe.mana -= lost;
        total += lost;
        lines.push(`🔷 ${foe.name} perdeu **${lost}** de mana para as raízes.`);
      }
      const gained = Math.min(user.maxMana - user.mana, total);
      user.mana += gained;
      if (gained) lines.push(`💚 ${user.name} absorveu **${gained}** de mana.`);
      return lines.join(NL);
    },
  },

  // ---- Grimório dos Sonhos (LENDÁRIO) ----
  // Controle pelo sono: o Mundo do Glamour puxa os inimigos para um sonho, onde ficam Sonolentos e Vulneráveis às magias
  // dos Sonhos (Sonolento x3 = dormindo, sem agir). As outras magias só funcionam com o Mundo ativo e acontecem DENTRO do sonho:
  // `keepsAsleep` faz elas não acordarem quem está dormindo, e o elemento `sonho` causa +25% em quem está Vulnerável a ele.
  // Qualquer outro golpe acorda o alvo. Escala de atributo da raridade (1,7x).
  // Sem ranks: com tantas magias, a progressão é a própria árvore, da mais fraca para a mais forte.
  // Árvore: Mundo do Glamour -> { Materialização dos Sonhos -> Manipulação do Mundo dos Sonhos }, { Névoa do Sono -> Fitas do Sono Profundo },
  //         { Materialização de Defesa -> Anéis da Vigília }.
  // Névoa escura no mapa inteiro: puxa os inimigos para o mundo dos sonhos e deixa o Mundo do Glamour ativo em quem usou
  mundo_do_glamour: {
    id: 'mundo_do_glamour', name: 'Mundo do Glamour', description: 'Libera uma névoa escura que puxa todos os inimigos para um mundo de sonhos e muda o cenário da batalha: onde ficam Sonolentos e Vulneráveis às magias dos Sonhos. Enquanto ele estiver aberto, seus golpes não os acordam e as outras magias dos Sonhos ficam liberadas.', actionText: 'Mundo do Glamour', gif: 'sonhos_mundo_do_glamour.gif', grimoire: 'sonhos', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 25, cooldown: 5, area: { radius: 99 }, // 99: pega o mapa inteiro
    applies: [{ effect: 'vulneravel', turns: 5, elements: { sonho: 1.35 }, to: 'enemy' }, { effect: 'sonolento', turns: 2, to: 'enemy' }],
    active: { emoji: '🌙', turns: 5 },
    mapArt: 'assets/ui/glamour_map.jpg', // enquanto está ativo, o chão da batalha vira este (image.js)
    minLevel: 8, // raiz da árvore dos Sonhos
  },
  // A imaginação ganha forma dentro do sonho e ataca o alvo (não o acorda)
  materializacao_dos_sonhos: {
    id: 'materializacao_dos_sonhos', name: 'Materialização dos Sonhos', description: 'Dentro do Mundo do Glamour, a imaginação ganha forma física em objetos, estruturas e criaturas que atacam o alvo. Só funciona com o Mundo do Glamour aberto e não acorda quem está dormindo.', actionText: 'Materialização dos Sonhos', gif: 'sonhos_materializacao_dos_sonhos.gif', grimoire: 'sonhos', magic: true, element: 'sonho',
    type: 'attack', range: 5, damage: [13, 18], attribute: 'magiaAtaque', manaCost: 21, dodgePenalty: 0.15, keepsAsleep: true,
    requiresActive: 'mundo_do_glamour',
    minLevel: 10, after: 'mundo_do_glamour',
  },
  // Dano baixo e muito sono: com o Mundo do Glamour, o alvo adormece rápido
  nevoa_do_sono: {
    id: 'nevoa_do_sono', name: 'Névoa do Sono', description: 'Manipula o mundo dos sonhos para encher o alvo de uma sonolência crescente. Causa pouco dano, mas deixa o alvo muito Sonolento, e com 3 acúmulos ele adormece.', actionText: 'Névoa do Sono', gif: 'sonhos_nevoa_do_sono.gif', grimoire: 'sonhos', magic: true, element: 'sonho',
    type: 'attack', range: 4, damage: [10, 14], attribute: 'magiaRestricao', manaCost: 26, cooldown: 2, keepsAsleep: true, // o forte dela é o sono, não o dano
    applies: [{ effect: 'sonolento', turns: 2, stacks: 2 }],
    requiresActive: 'mundo_do_glamour',
    minLevel: 18, after: 'mundo_do_glamour',
  },
  // O cenário muda à vontade de quem usa: você se move pelo sonho (o jogador escolhe direção e casas) e montanhas e construções te protegem
  manipulacao_do_mundo_dos_sonhos: {
    id: 'manipulacao_do_mundo_dos_sonhos', name: 'Manipulação do Mundo dos Sonhos', description: 'Com um gesto, o cenário do sonho muda por completo: montanhas e construções surgem e desaparecem. Leva você até outro ponto do mapa e ergue o Cenário Onírico, que reduz o dano recebido.', actionText: 'Manipulação do Mundo dos Sonhos', gif: 'sonhos_manipulacao_do_mundo_dos_sonhos.gif', grimoire: 'sonhos', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 28, cooldown: 4, teleport: 'self', destRange: 6,
    active: { id: 'cenario_onirico', icon: 'manipulacao_do_mundo_dos_sonhos', name: 'Cenário Onírico', emoji: '🏔️', turns: 2, mods: { damageResist: 0.25 } },
    teleportText: me => `🏔️ O cenário do sonho se moveu e levou ${me.name} para outro ponto do mapa.`,
    requiresActive: 'mundo_do_glamour',
    minLevel: 30, after: 'materializacao_dos_sonhos',
  },
  // Fitas roxas prendem o alvo no sonho: imobilizado, com sono, e enquanto as fitas o prendem nenhum golpe o acorda
  fitas_do_sono_profundo: {
    id: 'fitas_do_sono_profundo', name: 'Fitas do Sono Profundo', description: 'Fitas roxas surgem e prendem o alvo no mundo dos sonhos, onde quem controla tudo é você: quanto mais ele luta, mais elas apertam e mais sono ele sente. O alvo fica Imobilizado e Sonolento e, enquanto as fitas o prendem, nenhum golpe o acorda.', actionText: 'Fitas do Sono Profundo', gif: 'sonhos_fitas_do_sono_profundo.gif', grimoire: 'sonhos', magic: true, element: 'sonho',
    type: 'attack', range: 4, damage: [18, 25], attribute: 'magiaRestricao', manaCost: 35, cooldown: 3, keepsAsleep: true,
    applies: [{ effect: 'imobilizado', turns: 2, holdsSleep: true }, { effect: 'sonolento', turns: 2, stacks: 2 }],
    requiresActive: 'mundo_do_glamour',
    minLevel: 38, after: 'nevoa_do_sono',
  },
  // Materializa objetos ou magias sob medida para segurar o golpe: absorve mais contra magia
  materializacao_de_defesa: {
    id: 'materializacao_de_defesa', name: 'Materialização de Defesa', description: 'Materializa qualquer objeto, ou até outras magias, para se proteger de ataques de diferentes tipos de magia. Reação de defesa que absorve dano, e absorve ainda mais contra magias. Só funciona com o Mundo do Glamour aberto.', actionText: 'Materialização de Defesa', gif: 'sonhos_materializacao_de_defesa.gif', grimoire: 'sonhos', magic: true,
    type: 'reaction', kind: 'block', absorb: [8, 12], attribute: 'magiaDefesa', magicBonus: 1.4, manaCost: 20, emoji: '🧸',
    requiresActive: 'mundo_do_glamour',
    minLevel: 14, after: 'mundo_do_glamour',
  },
  // Esfera rosa com anéis de letras de sonho: por alguns turnos segura os ataques que vêm de fora
  aneis_da_vigilia: {
    id: 'aneis_da_vigilia', name: 'Anéis da Vigília', description: 'Materializa ao redor de si uma esfera de luz rosa cercada por anéis com letras de sonho que giram sem parar, e tudo o que você imagina como proteção ganha forma. Ação bônus que reduz bastante o dano recebido por alguns turnos. Só funciona com o Mundo do Glamour aberto.', actionText: 'Anéis da Vigília', gif: 'sonhos_aneis_da_vigilia.gif', grimoire: 'sonhos', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 31, cooldown: 5, active: { emoji: '💗', turns: 2, mods: { damageResist: 0.35 } },
    requiresActive: 'mundo_do_glamour',
    minLevel: 42, after: 'materializacao_de_defesa',
  },

  // ---- Grimório da Fera (ÉPICO) ----
  // Lutador: auras de animais que deixam o corpo mais forte e rápido. Escala de atributo da raridade (1,4x).
  // Os golpes e a investida acendem o Instinto Selvagem em quem usa (+dano e +1 casa de movimento; mais dano com pouca vida).
  // Com 7 magias, só a raiz tem rank (8 nós na árvore).
  // Árvore: Garra de Urso -> { Investida de Guepardo -> Beast Magic: Whale -> Rugido da Quimera },
  // { Armadura de Rinoceronte -> Regeneração da Hidra }, { Ferrões do Porco-Espinho Demoníaco }.
  // Garras de aura no braço: corpo a corpo; no rank a aura se estende e lança cortes no ar (mais alcance)
  garra_de_urso: {
    id: 'garra_de_urso', name: 'Garra de Urso', description: 'Envolve os braços numa aura alaranjada em forma de garras de urso, aumentando muito a força dos golpes. Ataque corpo a corpo que acende o Instinto Selvagem em você; no rank II, a aura se estende e alcança mais longe.', actionText: 'Garra de Urso', gif: 'fera_garra_de_urso.gif', grimoire: 'fera', magic: true,
    type: 'attack', range: 1, damage: [11, 15], attribute: 'magiaAtaque', manaCost: 14,
    active: instintoSelvagem(2, 'garra_de_urso'),
    minLevel: 6, // raiz da árvore da Fera
    // Rank II: mais dano e a aura alcança 2 casas
    ranks: [
      { minLevel: 16, damage: [13, 18], range: 2 },
    ],
  },
  // Aura de guepardo: ativa de velocidade (casas extras por alguns turnos, já no turno atual) e acende o Instinto Selvagem
  investida_de_guepardo: {
    id: 'investida_de_guepardo', name: 'Investida de Guepardo', description: 'Uma aura de guepardo aumenta sua velocidade e permite investidas extremamente rápidas. Por 3 turnos, contando com o atual, você anda 2 casas a mais por turno, e a investida acende o Instinto Selvagem. Não funciona imobilizado.', actionText: 'Investida de Guepardo', gif: 'fera_investida_de_guepardo.gif', grimoire: 'fera', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 18, cooldown: 4,
    active: { name: 'Aura de Guepardo', emoji: '🐆', turns: 3, mods: { moveDelta: 2 } },
    alsoActive: instintoSelvagem(2),
    minLevel: 10, after: 'garra_de_urso',
  },
  // Aura de rinoceronte: bloqueio mágico que segura impactos fortes
  armadura_de_rinoceronte: {
    id: 'armadura_de_rinoceronte', name: 'Armadura de Rinoceronte', description: 'Gera uma aura em forma de rinoceronte ao redor do corpo, capaz de impedir impactos poderosos. Reação que absorve boa parte do golpe recebido.', actionText: 'Armadura de Rinoceronte', gif: 'fera_armadura_de_rinoceronte.gif', grimoire: 'fera',
    type: 'reaction', kind: 'block', absorb: [7, 11], attribute: 'magiaDefesa', manaCost: 20, emoji: '🦏',
    minLevel: 12, after: 'garra_de_urso',
  },
  // Baleia de mana: o tamanho esmaga também quem está perto do alvo
  beast_magic_whale: {
    id: 'beast_magic_whale', name: 'Beast Magic: Whale', description: 'Uma enorme baleia feita de mana avança contra os adversários e os esmaga com seu tamanho e força. Atinge também quem está perto do alvo e acende o Instinto Selvagem.', actionText: 'Beast Magic: Whale', gif: 'fera_beast_magic_whale.gif', grimoire: 'fera', magic: true,
    type: 'attack', range: 4, damage: [20, 27], attribute: 'magiaAtaque', manaCost: 36, cooldown: 3,
    splash: { radius: 1, share: 0.55 }, active: instintoSelvagem(2, 'beast_magic_whale'),
    minLevel: 22, after: 'investida_de_guepardo',
  },
  // Rajada saída da boca da aura de leão com chifres: a magia mais forte da Fera (topo da árvore), de longa distância
  rugido_da_quimera: {
    id: 'rugido_da_quimera', name: 'Rugido da Quimera', description: 'Cria um par de círculos mágicos às costas, formando uma aura em forma de cabeça de leão com chifres, de cuja boca sai uma poderosa rajada de magia. Ataque de longa distância que acende o Instinto Selvagem em você.', actionText: 'Rugido da Quimera', gif: 'fera_rugido_da_quimera.gif', grimoire: 'fera',
    type: 'attack', range: 5, damage: [24, 32], attribute: 'magiaAtaque', manaCost: 42, cooldown: 3,
    active: instintoSelvagem(2, 'rugido_da_quimera'),
    minLevel: 42, after: 'beast_magic_whale',
  },
  // Espinhos da aura de porco-espinho disparados em todas as direções: área sem reação, pega todos ao redor (mesmo caídos)
  ferroes_do_porco_espinho_demoniaco: {
    id: 'ferroes_do_porco_espinho_demoniaco', name: 'Ferrões do Porco-Espinho Demoníaco', description: 'Forma às costas uma aura gigante de porco-espinho e dispara os espinhos como lanças que perfuram tudo ao redor, em todas as direções. Ataque em área que não dá chance de reação e atinge todos os inimigos próximos, até os que não conseguem se mover.', actionText: 'Ferrões do Porco-Espinho Demoníaco', gif: 'fera_ferroes_do_porco_espinho_demoniaco.gif', grimoire: 'fera',
    type: 'bonus', usesAttack: true, manaCost: 38, cooldown: 4, area: { radius: 3 }, damage: [14, 19], attribute: 'magiaAtaque',
    active: instintoSelvagem(2, 'ferroes_do_porco_espinho_demoniaco'),
    minLevel: 34, after: 'garra_de_urso',
    use(battle, user) {
      const lines = [`🦔 Os espinhos da fera de ${user.name} dispararam como lanças em todas as direções.`];
      for (const foe of foesInArea(battle, user, this.area.radius)) {
        lines.push(`🦔 ${foe.name} foi perfurado (**${hitWithMagic(this, user, foe)}** de dano).`, ...fx.onHit(foe));
      }
      lines.push(...hitSummonsInArea(this, battle, user, this.area.radius));
      return lines.join(NL);
    },
  },
  // Regeneração: cura na hora e continua curando; só cortar o fluxo de mana (Selado) interrompe
  regeneracao_da_hidra: {
    id: 'regeneracao_da_hidra', name: 'Regeneração da Hidra', description: 'Cria um par de círculos mágicos e regenera qualquer ferimento, a ponto de fazer membros inteiros crescerem de novo. Ação bônus que cura muito na hora, estanca Sangramento e Queimadura e continua curando por 3 turnos; só cortar o seu fluxo de mana (Selado) interrompe.', actionText: 'Regeneração da Hidra', gif: 'fera_regeneracao_da_hidra.gif', grimoire: 'fera',
    type: 'bonus', attribute: 'magiaCura', manaCost: 44, cooldown: 6, heal: [16, 23], cleanses: ['sangramento', 'queimadura'],
    selfActive: { id: 'regeneracao_da_hidra', name: 'Regeneração da Hidra', emoji: '🐍', turns: 3, regen: {}, cutBy: 'selado' },
    use(battle, user) {
      const healed = Math.max(0, Math.min(user.maxHp - user.hp, rollPower(user, this, this.heal)));
      user.hp += healed;
      const lines = [`🐍 ${user.name} começou a **se regenerar** como uma hidra: ❤️ +${healed} de vida.`];
      for (const id of this.cleanses) {
        if (!fx.hasEffect(user, id)) continue;
        fx.removeEffect(user, id);
        lines.push(`🩹 A ferida se fechou: **${fx.getEffect(id).name}** removido.`);
      }
      lines.push(fx.setActive(user, { ...this.selfActive, regen: { hp: Math.round(rollPower(user, this, this.heal) * C.SPELL_PART_BONUS.regenShare) } }));
      return lines.join(NL);
    },
    minLevel: 38, after: 'armadura_de_rinoceronte',
  },

  // ---- Grimório da Cópia (ÉPICO) ----
  // Uma magia só, que vira as magias do inimigo: tocando o grimório dele, quem usa ESCOLHE (o bot pergunta depois de escolher a magia)
  // uma magia de grimório que o inimigo aprendeu e pode lançá-la (ataque, bônus ou reação) enquanto durar o efeito
  // Magia Copiada, com os próprios atributos.
  // Limites: só de inimigos e com alcance de toque; só copia magias cujo nível mínimo você já tem; a escala de atributo da
  // cópia nunca passa a de um épico (ver battle.abilityOf); não copia magias que dependem de outro efeito (ex: Impulso da Morte).
  // Cada uso copia UMA magia: os ranks aumentam quantas cópias você guarda ao mesmo tempo (`slots`; a mais antiga sai
  // quando enche), por quantos turnos e, no III, a cópia vem no rank do inimigo (até o rank que o seu nível permite).
  // Os ranks são caros (`cost`), porque a árvore tem uma magia só.
  magia_de_copia: {
    id: 'magia_de_copia', name: 'Magia de Cópia', description: 'Ao tocar o grimório de outro mago, copia o atributo mágico dele e reproduz seus feitiços. Você escolhe uma magia que o inimigo aprendeu (de ataque, defesa ou suporte) e pode usá-la por alguns turnos, com os seus atributos, desde que já tenha o nível dela.', actionText: 'Magia de Cópia', gif: 'copia_magia_de_copia.gif', grimoire: 'copia', magic: true,
    type: 'bonus', manaCost: 21, cooldown: 5, targetRange: 1,
    copy: { slots: 1, turns: 3, keepRank: false },
    minLevel: 6, cost: 2, // raiz (e única magia) da árvore da Cópia
    // Rank II: alcança 2 casas, guarda 2 cópias por 4 turnos. Rank III: guarda 3 cópias por 5 turnos, no rank do inimigo.
    ranks: [
      { minLevel: 20, cost: 4, targetRange: 2, copy: { slots: 2, turns: 4, keepRank: false } },
      { minLevel: 42, cost: 6, copy: { slots: 3, turns: 5, keepRank: true } },
    ],
    // Magias do inimigo que entram na lista: de grimório, aprendidas por ele, que não dependem de outra magia ativa e que você não tem
    copyable(user, foe) {
      return foe.abilities.map(id => abilities[id])
        .filter(a => a?.grimoire && !a.requiresActive && !a.copy && !user.abilities.includes(a.id));
    },
    // Por que não dá para copiar essa magia (texto) ou null
    copyBlocker(user, a) {
      return (a.minLevel ?? 1) > user.level ? `você precisa do nível ${a.minLevel} para copiar **${a.name}** (está no ${user.level})` : null;
    },
    // Rank da cópia: 1, ou (no rank III da Cópia) o rank do inimigo, até o maior rank cujo nível você já tem
    copyRank(user, foe, a) {
      if (!this.copy.keepRank) return 1;
      let rank = 1;
      for (let r = 2; r <= (foe.ranks?.[a.id] ?? 1); r++) if ((a.ranks?.[r - 2]?.minLevel ?? 1) <= user.level) rank = r;
      return rank;
    },
    // A magia escolhida (`copyId`); sem escolha, só vale se houver exatamente uma possível
    pick(user, foe, copyId) {
      const list = this.copyable(user, foe);
      if (!list.length) return { error: `${foe.name} não tem nenhuma magia de grimório que dê para copiar.` };
      if (!copyId) {
        const allowed = list.filter(a => !this.copyBlocker(user, a));
        if (allowed.length === 1) return { ability: allowed[0] };
        if (!allowed.length) return { error: `Você ainda não tem nível para copiar nenhuma magia de ${foe.name}.` };
        return { error: `Escolha qual magia copiar na opção \`copiar\`. De ${foe.name} dá para copiar: ${allowed.map(a => `**${a.name}**`).join(', ')}.` };
      }
      const ability = list.find(a => a.id === copyId);
      if (!ability) return { error: `${foe.name} não tem essa magia para copiar.` };
      const blocker = this.copyBlocker(user, ability);
      return blocker ? { error: `Não dá: ${blocker}.` } : { ability };
    },
    canUse(battle, user, foe, { copyId } = {}) {
      return this.pick(user, foe, copyId).error ?? null;
    },
    use(battle, user, foe, { copyId } = {}) {
      const { ability: a } = this.pick(user, foe, copyId);
      if (!fx.hasActive(user, 'magia_copiada')) user.copied = {}; // as cópias antigas já tinham se desfeito
      const copies = user.copied ??= {};
      delete copies[a.id];
      copies[a.id] = { rank: this.copyRank(user, foe, a) };
      let dropped = '';
      while (Object.keys(copies).length > this.copy.slots) {
        const oldest = Object.keys(copies)[0];
        delete copies[oldest];
        dropped = ` A cópia de **${abilities[oldest].name}** se desfez para dar lugar.`;
      }
      fx.setActive(user, { id: 'magia_copiada', name: 'Magia Copiada', emoji: '📋', turns: this.copy.turns });
      const rank = copies[a.id].rank;
      return `📋 ${user.name} tocou o grimório de ${foe.name} e copiou **${a.name}**${rank > 1 ? ` (rank ${rank})` : ''} por ${this.copy.turns} turno(s).${dropped} Use pelos menus do painel.`;
    },
  },

  // ---- Grimório do Corte (ÉPICO) ----
  // Lâminas de mana nos antebraços: cortes que fazem sangrar (Sangramento acumula e ignora defesas) e uma defesa que parte
  // até golpes que ignoram Bloqueio (`cutsThrough`). Escala de atributo da raridade (1,4x). Todas têm ranks: são só 4 magias.
  // Árvore: Foice da Morte -> { Corte da Insanidade -> Foice Giratória da Morte }, { Foice Defensiva }.
  // Corte poderoso disparado da lâmina do antebraço: média distância e faz sangrar
  foice_da_morte: {
    id: 'foice_da_morte', name: 'Foice da Morte', description: 'Com a lâmina de mana no antebraço, dispara um corte poderoso, forte o bastante para partir rocha. Atinge de média distância e faz o alvo sangrar.', actionText: 'Foice da Morte', gif: 'corte_foice_da_morte.gif', grimoire: 'corte', magic: true,
    type: 'attack', range: 3, damage: [11, 16], attribute: 'magiaMaldicao', manaCost: 17,
    applies: [{ effect: 'sangramento', turns: 2, stacks: 1, power: 2 }],
    minLevel: 6, // raiz da árvore do Corte
    // Rank II: mais dano. Rank III: mais dano e o corte abre um sangramento mais fundo.
    ranks: [
      { minLevel: 16, damage: [13, 18], manaCost: 19 },
      { minLevel: 32, damage: [17, 24], manaCost: 24, applies: [{ effect: 'sangramento', turns: 3, stacks: 2, power: 2 }] },
    ],
  },
  // Enxurrada caótica de cortes voadores: difícil de esquivar, pega quem está colado no alvo e faz sangrar muito
  corte_da_insanidade: {
    id: 'corte_da_insanidade', name: 'Foice da Morte: Corte da Insanidade', description: 'As lâminas dos antebraços soltam uma enxurrada caótica de cortes voadores. Difícil de esquivar, também atinge quem está colado no alvo e abre vários sangramentos.', actionText: 'Foice da Morte: Corte da Insanidade', gif: 'corte_corte_da_insanidade.gif', grimoire: 'corte', magic: true,
    type: 'attack', range: 3, damage: [8, 12], attribute: 'magiaMaldicao', manaCost: 25, cooldown: 2, dodgePenalty: 0.3,
    splash: { radius: 1, share: 0.5 }, applies: [{ effect: 'sangramento', turns: 3, stacks: 2, power: 2 }],
    minLevel: 14, after: 'foice_da_morte',
    // Rank II: mais dano e mais sangramento
    ranks: [
      { minLevel: 36, damage: [12, 18], applies: [{ effect: 'sangramento', turns: 3, stacks: 3, power: 2 }] },
    ],
  },
  // Cortes precisos contra o golpe que chega: bloqueia e parte até golpes que ignoram Bloqueio (magia espacial, Corte Dimensional...)
  foice_defensiva: {
    id: 'foice_defensiva', name: 'Foice Defensiva', description: 'Cortes precisos contra o ataque que se aproxima, tentando parti-lo antes que atinja o corpo. Reação que absorve parte do golpe e funciona até contra ataques que atravessam o Bloqueio, como magias espaciais.', actionText: 'Foice Defensiva', gif: 'corte_foice_defensiva.gif', grimoire: 'corte',
    type: 'reaction', kind: 'block', absorb: [4, 7], attribute: 'magiaDefesa', manaCost: 17, cutsThrough: true, emoji: '🗡️',
    minLevel: 10, after: 'foice_da_morte',
    // Rank II e III: cortes mais precisos, absorvem mais
    ranks: [
      { minLevel: 22, absorb: [7, 11] },
      { minLevel: 42, absorb: [12, 17], manaCost: 22 },
    ],
  },
  // Disco de foice girando: alcance longo e atravessa defesas (ignora Bloqueio)
  foice_giratoria_da_morte: {
    id: 'foice_giratoria_da_morte', name: 'Foice Giratória da Morte', description: 'Uma enorme lâmina circular em forma de foice gira em alta velocidade e avança como um disco cortante. Alcance longo, atravessa o Bloqueio e faz o alvo sangrar.', actionText: 'Foice Giratória da Morte', gif: 'corte_foice_giratoria_da_morte.gif', grimoire: 'corte', magic: true,
    type: 'attack', range: 5, damage: [15, 22], attribute: 'magiaMaldicao', manaCost: 32, cooldown: 3, ignoreBlock: true, dodgePenalty: 0.15,
    applies: [{ effect: 'sangramento', turns: 2, stacks: 1, power: 3 }],
    minLevel: 20, after: 'corte_da_insanidade',
    // Rank II: disco maior, mais dano e sangramento mais forte
    ranks: [
      { minLevel: 42, damage: [23, 32], applies: [{ effect: 'sangramento', turns: 3, stacks: 2, power: 3 }] },
    ],
  },

  // ---- Grimório do Sangue (ÉPICO) ----
  // Sangue moldado em armas e criaturas. Os golpes de sangue fazem o alvo sangrar, e a Marionete só controla
  // quem está com Sangramento. A Foice rouba vida (`lifesteal`), a Besta protege quem a usa (muita água a dissolve), o Rebanho
  // invoca feras soltas e o Casulo cura o aliado mais ferido. Escala de atributo da raridade (1,4x).
  // Árvore: Foice -> { Marionete -> Andaime }, { Rebanho -> Besta Vermelha }, { Casulo de Sangue }.
  // Foice gigante de sangue: corpo a corpo, forte, rouba vida e faz o alvo sangrar
  foice_de_sangue_vital: {
    id: 'foice_de_sangue_vital', name: 'Foice de Sangue Vital', description: 'Molda uma grande quantidade de sangue numa foice gigante empunhada com a mão. Golpe corpo a corpo forte que drena parte do dano em vida e faz o alvo sangrar.', actionText: 'Foice de Sangue Vital', gif: 'sangue_foice_de_sangue_vital.gif', grimoire: 'sangue', magic: true,
    type: 'attack', range: 1, damage: [11, 16], attribute: 'magiaMaldicao', manaCost: 15, lifesteal: 0.25,
    applies: [{ effect: 'sangramento', turns: 2, stacks: 1, power: 1 }],
    minLevel: 6, // raiz da árvore do Sangue
    // Rank II: mais dano. Rank III: mais dano e drena mais vida.
    ranks: [
      { minLevel: 16, damage: [14, 20], manaCost: 18 },
      { minLevel: 32, damage: [18, 25], manaCost: 24, lifesteal: 0.35 },
    ],
  },
  // Sangue cobre o chão e crucifixos prendem os inimigos ao redor (sem dano): imóveis, sem esquiva e sangrando
  andaime_de_sangue_fresco: {
    id: 'andaime_de_sangue_fresco', name: 'Andaime de Sangue Fresco', description: 'Libera uma grande quantidade de sangue que cobre o chão, e crucifixos surgem prendendo pelos pulsos e pelo estômago quem estiver por perto. Os inimigos ao redor levam dano alto e ficam Imobilizados (sem se mover nem esquivar) e sangrando.', actionText: 'Andaime de Sangue Fresco', gif: 'sangue_andaime_de_sangue_fresco.gif', grimoire: 'sangue', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 44, cooldown: 5, area: { radius: 4 }, damage: [16, 23],
    applies: [{ effect: 'imobilizado', turns: 2, to: 'enemy' }, { effect: 'sangramento', turns: 3, stacks: 1, power: 1, to: 'enemy' }],
    minLevel: 42, after: 'fluxo_sanguineo_da_marionete',
    use(battle, user) {
      const lines = [`✝️ O sangue de ${user.name} cobriu o chão e os crucifixos se ergueram.`];
      for (const foe of foesInArea(battle, user, this.area.radius)) {
        lines.push(`🩸 ${foe.name} foi cravado num crucifixo (**${hitWithMagic(this, user, foe)}** de dano).`, ...fx.onHit(foe));
      }
      lines.push(...hitSummonsInArea(this, battle, user, this.area.radius));
      return lines.join(NL);
    },
  },
  // Controla quem está sangrando pelo próprio sangue: leva o alvo para onde quiser (o jogador escolhe direção e casas),
  // ele fica Paralisado e sangra forte
  fluxo_sanguineo_da_marionete: {
    id: 'fluxo_sanguineo_da_marionete', name: 'Fluxo Sanguíneo da Marionete', description: 'Controla pelo sangue alguém que já foi atingido pela sua magia: o alvo sente dor intensa e seus olhos ficam brancos. Só funciona em quem está com Sangramento: você o move pelo mapa, e ele fica Paralisado (sem se mover nem reagir) e sangra forte.', actionText: 'Fluxo Sanguíneo da Marionete', gif: 'sangue_fluxo_sanguineo_da_marionete.gif', grimoire: 'sangue', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 28, cooldown: 4, targetRange: 5, teleport: 'enemy', destRange: 3,
    requiresTargetEffect: 'sangramento',
    applies: [{ effect: 'paralisado', turns: 2, to: 'enemy' }, { effect: 'sangramento', turns: 2, stacks: 1, power: 3, to: 'enemy' }],
    teleportText: (me, foe) => `🪢 ${me.name} controlou o sangue de ${foe.name} e o arrastou como uma marionete.`,
    minLevel: 18, after: 'foice_de_sangue_vital',
    canUse(battle, user, foe) {
      return fx.hasEffect(foe, 'sangramento') ? null : `${foe.name} não está sangrando: faça-o sangrar antes (por exemplo, com uma magia de sangue).`;
    },
  },
  // Criatura de sangue presa ao usuário: golpe de perto que rasga defesas, e o sangue denso protege quem a usa
  besta_vermelha: {
    id: 'besta_vermelha', name: 'Besta Vermelha', description: 'Molda o sangue numa grande criatura sem olhos, presa a você por fios de sangue. Suas garras dilaceram defesas (ignora o Bloqueio) e fazem o alvo sangrar, e o sangue denso protege você, que recebe menos dano por alguns turnos; muita água a dissolve.', actionText: 'Besta Vermelha', gif: 'sangue_besta_vermelha.gif', grimoire: 'sangue', magic: true,
    type: 'attack', range: 2, damage: [17, 24], attribute: 'magiaMaldicao', manaCost: 36, cooldown: 3, ignoreBlock: true,
    applies: [{ effect: 'sangramento', turns: 3, stacks: 1, power: 1 }], active: { emoji: '👹', turns: 2, mods: { damageResist: 0.3 }, endsOnElement: 'agua' },
    minLevel: 28, after: 'rebanho_de_feras_vermelhas',
    // Rank II: garras mais fortes e a besta protege por mais tempo
    ranks: [
      { minLevel: 38, damage: [24, 32], active: { emoji: '👹', turns: 3, mods: { damageResist: 0.3 }, endsOnElement: 'agua' } },
    ],
  },
  // Várias feras de sangue menores e soltas: aparecem no mapa e atacam sozinhas no fim do seu turno
  rebanho_de_feras_vermelhas: {
    id: 'rebanho_de_feras_vermelhas', name: 'Rebanho de Feras Vermelhas', description: 'Molda o sangue em várias Bestas Vermelhas menores, de corpo inteiro e soltas de você. Elas aparecem no mapa e atacam os inimigos sozinhas até serem destruídas.', actionText: 'Rebanho de Feras Vermelhas', gif: 'sangue_rebanho_de_feras_vermelhas.gif', grimoire: 'sangue', magic: true,
    type: 'bonus', manaCost: 42, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 3, hp: 18, damage: [3, 5], share: 0.25, label: 'Fera Vermelha', icon: 'fera_vermelha.png',
      text: (owner, n, hp) => `👹 ${owner.name} moldou ${n} Fera(s) Vermelha(s) de sangue, com ${hp} de vida cada. Elas atacam sozinhas até serem destruídas.`,
    },
    minLevel: 22, after: 'foice_de_sangue_vital',
  },
  // Veias de sangue envolvem o aliado mais ferido por perto (ou você): curam, quebram as maldições (debuffs) e o fortalecem
  casulo_de_sangue: {
    id: 'casulo_de_sangue', name: 'Casulo de Sangue Quebra-Maldição', description: 'Veias de sangue saem do seu dedo e envolvem o alvo num orbe escuro que cura seus ferimentos. Cura o aliado mais ferido por perto (ou você), remove os efeitos negativos dele e o fortalece com a Transfusão.', actionText: 'Casulo de Sangue Quebra-Maldição', gif: 'sangue_casulo_de_sangue.gif', grimoire: 'sangue', magic: true,
    type: 'bonus', manaCost: 31, cooldown: 4, radius: 2, heal: [12, 18], attribute: 'magiaCura',
    minLevel: 16, after: 'foice_de_sangue_vital',
    // Rank II: cura mais e recarrega mais rápido
    ranks: [
      { minLevel: 32, heal: [20, 28], cooldown: 3 },
    ],
    use(battle, user) {
      const near = battle.players.filter(p => fx.canReach(user, p) && p.hp > 0 && (p === user
        || (p.team === user.team && p.pos && user.pos && distance(p.pos, user.pos) <= this.radius)));
      const target = near.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; // o mais ferido
      const healed = Math.max(0, Math.min(target.maxHp - target.hp, rollPower(user, this, this.heal)));
      target.hp += healed;
      const cleared = fx.clearDebuffs(target);
      const lines = [`🩸 ${user.name} envolveu ${target === user ? 'a si mesmo' : target.name} num **Casulo de Sangue**: ❤️ +${healed} de vida.`];
      if (cleared.length) lines.push(`✨ A maldição se quebrou: removeu ${cleared.join(', ')}.`);
      lines.push(fx.setActive(target, { id: 'transfusao', name: 'Transfusão', emoji: '💉', turns: 2, mods: { damagePct: 0.15 } }));
      return lines.join(NL);
    },
  },

  // ---- Grimório da Pintura (LENDÁRIO) ----
  // Pincel e paleta: cada pincelada vira uma figura com um papel diferente (queimar, devolver magia, prender, explodir em
  // área, efeitos elementais ao acaso, soco que atordoa). Escala de atributo da raridade (1,7x).
  // Árvore: Deux Tempêtes de Fogo e Gelo -> { Brincadeira de Deus -> Primavera da Restrição -> Braço Forte do Gigante
  //         Souterrain -> Lindworm de Quatro Cabeças }, { Urro Vívido do Dragão Vouivre Fantasma }.
  // Dois tornados, de fogo e de água: queima o alvo; a água dilui a Besta Vermelha (elemento `agua`)
  deux_tempetes: {
    id: 'deux_tempetes', name: 'Deux Tempêtes de Fogo e Gelo', description: 'Com uma pincelada, cria dois tornados, um de fogo e outro de água, feitos para combater feitiços de gelo e de fogo. Atinge de média distância e deixa o alvo com Queimadura; a água dissolve criaturas de sangue.', actionText: 'Deux Tempêtes de Fogo e Gelo', gif: 'pintura_deux_tempetes.gif', grimoire: 'pintura', magic: true, element: 'agua',
    type: 'attack', range: 3, damage: [10, 15], attribute: 'magiaMaldicao', manaCost: 17,
    applies: [{ effect: 'queimadura', turns: 2, power: 2 }],
    minLevel: 6, // raiz da árvore da Pintura
    // Rank II: mais dano. Rank III: mais dano e o fogo queima mais forte e por mais tempo.
    ranks: [
      { minLevel: 16, damage: [12, 17], manaCost: 19 },
      { minLevel: 34, damage: [16, 23], manaCost: 24, applies: [{ effect: 'queimadura', turns: 3, power: 3 }] },
    ],
  },
  // Figura barbuda pintada: a magia inimiga contorna a figura e volta para quem a lançou (só contra magia; nunca mata)
  brincadeira_de_deus: {
    id: 'brincadeira_de_deus', name: 'Brincadeira de Deus', description: 'Com uma pincelada, cria uma grande figura barbuda: o feitiço disparado contra você se curva ao redor dela e volta para quem o lançou. Reação contra magia que devolve parte do dano ao atacante.', actionText: 'Brincadeira de Deus', gif: 'pintura_brincadeira_de_deus.gif', grimoire: 'pintura',
    type: 'reaction', kind: 'reflect', attribute: 'magiaDefesa', reflect: 0.4, onlyVsMagic: true, manaCost: 28, cooldown: 2, emoji: '🧔',
    minLevel: 12, after: 'deux_tempetes',
    // Rank II: a figura devolve mais da magia
    ranks: [
      { minLevel: 32, reflect: 0.55 },
    ],
  },
  // A vouivre pintada solta uma explosão mágica na direção apontada: atinge também quem está perto do alvo
  vouivre_fantasma: {
    id: 'vouivre_fantasma', name: 'Urro Vívido do Dragão Vouivre Fantasma', description: 'Pinta uma vouivre, com cabeça e tronco de mulher, asas de morcego e cauda escamosa, que solta uma explosão mágica na direção do pincel. Atinge o alvo e também quem está perto dele.', actionText: 'Urro Vívido do Dragão Vouivre Fantasma', gif: 'pintura_vouivre_fantasma.gif', grimoire: 'pintura', magic: true,
    type: 'attack', range: 4, damage: [13, 18], attribute: 'magiaAtaque', manaCost: 31, cooldown: 2,
    splash: { radius: 1, share: 0.5 },
    minLevel: 16, after: 'deux_tempetes',
    // Rank II: explosão maior e mais forte
    ranks: [
      { minLevel: 42, damage: [18, 25], splash: { radius: 2, share: 0.5 } },
    ],
  },
  // Serpente de quatro cabeças: cada cabeça tem uma chance de aplicar um elemento (fogo, gelo, vento, veneno)
  lindworm_de_quatro_cabecas: {
    id: 'lindworm_de_quatro_cabecas', name: 'Lindworm de Quatro Cabeças', description: 'Pinta uma grande serpente de quatro cabeças, cada uma soltando uma explosão de um elemento diferente. Cada cabeça tem uma chance de deixar o alvo com Queimadura, Lentidão, Sufocamento ou Envenenado.', actionText: 'Lindworm de Quatro Cabeças', gif: 'pintura_lindworm_de_quatro_cabecas.gif', grimoire: 'pintura', magic: true,
    type: 'attack', range: 4, damage: [18, 25], attribute: 'magiaMaldicao', manaCost: 40, cooldown: 3,
    applies: [
      { effect: 'queimadura', turns: 2, power: 2, chance: 0.4 }, // cabeça de fogo
      { effect: 'lentidao', turns: 2, chance: 0.4 }, // cabeça de gelo
      { effect: 'sufocamento', turns: 2, chance: 0.4 }, // cabeça de vento
      { effect: 'envenenado', turns: 3, power: 2, chance: 0.4 }, // cabeça de veneno
    ],
    minLevel: 32, after: 'gigante_souterrain',
  },
  // Poço de tinta em forma de mola: prende o alvo (sem se mover e mais fácil de acertar), sem dano
  primavera_da_restricao: {
    id: 'primavera_da_restricao', name: 'Primavera da Restrição', description: 'Manipula a tinta da paleta para prender o alvo num poço em forma de mola. Ele não consegue se mover e fica mais fácil de acertar por alguns turnos.', actionText: 'Primavera da Restrição', gif: 'pintura_primavera_da_restricao.gif', grimoire: 'pintura', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 21, cooldown: 4, targetRange: 4,
    applies: [{ effect: 'preso', turns: 2, to: 'enemy' }, { effect: 'lentidao', turns: 2, to: 'enemy' }],
    minLevel: 14, after: 'brincadeira_de_deus',
    // Rank II: alcança mais longe e prende por mais tempo
    ranks: [
      { minLevel: 32, targetRange: 5, applies: [{ effect: 'preso', turns: 3, to: 'enemy' }, { effect: 'lentidao', turns: 3, to: 'enemy' }] },
    ],
  },
  // Gigante pintado meio saído do chão dá um soco de longe: muito forte e pode atordoar
  gigante_souterrain: {
    id: 'gigante_souterrain', name: 'Braço Forte do Gigante Souterrain', description: 'Pinta um gigante meio saído do chão, que dá um soco no alvo com um punho incrivelmente denso. Alcance longo, dano alto e uma chance de deixar o alvo Atordoado.', actionText: 'Braço Forte do Gigante Souterrain', gif: 'pintura_gigante_souterrain.gif', grimoire: 'pintura', magic: true,
    type: 'attack', range: 6, damage: [15, 22], attribute: 'magiaRestricao', manaCost: 34, cooldown: 3,
    applies: [{ effect: 'atordoado', turns: 1, chance: 0.25 }],
    minLevel: 28, after: 'primavera_da_restricao',
  },

  // ---- Grimório da Roseira (ÉPICO) ----
  // Rosas selvagens e espinhos: lança perfurante, vinhas que perseguem e prendem, um jardim em área que fica mais forte
  // contra inimigos amaldiçoados e uma barreira de espinhos com perfume que confunde. Escala de atributo da raridade (1,4x).
  // Árvore: Roseiral Caçador -> { Paraíso de Rosa Azul -> Lança Escarlate }, { Barreira de Espinhos e Rosas }.
  // Lança gigante de rosas torcidas, arremessada de longe: os espinhos fazem sangrar
  lanca_de_fios_escarlate: {
    id: 'lanca_de_fios_escarlate', name: 'Lança de Batalha Elegante de Fios Escarlate', description: 'Torce várias mechas de rosas selvagens na forma de uma lança gigante, com uma grande rosa na ponta do eixo, e a arremessa com a mão. Atinge de longe e os espinhos fazem o alvo sangrar.', actionText: 'Lança de Batalha Elegante de Fios Escarlate', gif: 'roseira_lanca_de_fios_escarlate.gif', grimoire: 'roseira', magic: true,
    type: 'attack', range: 5, damage: [19, 26], attribute: 'magiaMaldicao', manaCost: 33, cooldown: 3,
    applies: [{ effect: 'sangramento', turns: 3, stacks: 2, power: 2 }],
    minLevel: 30, after: 'paraiso_de_rosa_azul',
  },
  // Cabo de espada com vinhas no lugar da lâmina: perseguem o alvo (difícil de esquivar), prendem e viram uma árvore de espinhos
  roseiral_cacador: {
    id: 'roseiral_cacador', name: 'Roseiral Caçador de Cadáveres', description: 'Puxa do grimório o cabo de uma espada com vinhas espinhosas no lugar da lâmina. Elas perseguem o alvo mesmo que ele fuja e, ao capturá-lo, se erguem numa árvore de espinhos. Difícil de esquivar, prende o alvo no lugar e o faz sangrar.', actionText: 'Roseiral Caçador de Cadáveres', gif: 'roseira_roseiral_cacador.gif', grimoire: 'roseira', magic: true,
    type: 'attack', range: 4, damage: [10, 15], attribute: 'magiaRestricao', manaCost: 17, cooldown: 2, dodgePenalty: 0.25,
    applies: [{ effect: 'preso', turns: 1 }, { effect: 'sangramento', turns: 2, stacks: 1, power: 2 }],
    minLevel: 6, // raiz da árvore da Roseira
    // Rank II: mais dano e prende por mais tempo. Rank III: várias árvores de uma vez (atinge quem está perto do alvo).
    ranks: [
      { minLevel: 22, damage: [15, 21], applies: [{ effect: 'preso', turns: 2 }, { effect: 'sangramento', turns: 2, stacks: 1, power: 2 }] },
      { minLevel: 38, damage: [19, 27], splash: { radius: 2, share: 0.5 } },
    ],
  },
  // Jardim de rosas azuis em área: as vinhas prendem quem estiver perto e ficam mais fortes contra alvos amaldiçoados
  paraiso_de_rosa_azul: {
    id: 'paraiso_de_rosa_azul', name: 'Paraíso de Rosa Azul', description: 'Cria dois círculos mágicos no chão que geram roseiras azuis, cobrindo tudo ao redor e capturando os inimigos que tocam as vinhas. Contra alvos amaldiçoados (com algum efeito negativo), as vinhas ficam mais fortes e absorvem o poder da maldição.', actionText: 'Paraíso de Rosa Azul', gif: 'roseira_paraiso_de_rosa_azul.gif', grimoire: 'roseira', magic: true,
    type: 'bonus', usesAttack: true, manaCost: 35, cooldown: 4, area: { radius: 3 }, damage: [10, 14], attribute: 'magiaRestricao',
    cursedBonus: 1.5, cursedDrain: 8,
    applies: [{ effect: 'preso', turns: 2, to: 'enemy' }],
    minLevel: 24, after: 'roseiral_cacador',
    // Rank II: o jardim cobre mais chão e as vinhas batem mais forte
    ranks: [
      { minLevel: 42, area: { radius: 4 }, damage: [14, 20] },
    ],
    // Dano em todos os inimigos da área (antes de prendê-los). Amaldiçoado = já tem algum debuff:
    // leva mais dano e a Roseira absorve parte da mana dele.
    use(battle, user) {
      const lines = [`🌹 ${user.name} abriu o **Paraíso de Rosa Azul**: roseiras azuis cobrem o chão ao redor.`];
      for (const foe of foesInArea(battle, user, this.area.radius)) {
        const cursed = Object.keys(foe.effects ?? {}).length > 0; // todo efeito é negativo
        const dmg = hitWithMagic(this, user, foe, cursed ? this.cursedBonus : 1);
        lines.push(`🥀 As vinhas atingiram ${foe.name} (**${dmg}** de dano).`);
        if (cursed) {
          const drained = Math.min(foe.mana, this.cursedDrain);
          foe.mana -= drained;
          user.mana = Math.min(user.maxMana, user.mana + drained);
          lines.push(`💙 ${foe.name} está amaldiçoado: as vinhas ficaram mais fortes e absorveram ${drained} de mana da maldição.`);
        }
        lines.push(...fx.onHit(foe));
      }
      lines.push(...hitSummonsInArea(this, battle, user, this.area.radius));
      return lines.join(NL);
    },
  },
  // Barreira de roseiras: absorve o golpe, os espinhos ferem quem atacou e o perfume atrapalha os sentidos dele
  barreira_de_espinhos: {
    id: 'barreira_de_espinhos', name: 'Barreira de Espinhos e Rosas', description: 'Ergue uma barreira de roseiras que protege você e fere com espinhos quem a toca. As rosas soltam um perfume que inibe os sentidos do atacante. Reação que absorve parte do golpe, devolve dano de espinhos e deixa o atacante com Cegueira (erra mais golpes).', actionText: 'Barreira de Espinhos e Rosas', gif: 'roseira_barreira_de_espinhos.gif', grimoire: 'roseira',
    type: 'reaction', kind: 'block', absorb: [4, 7], attribute: 'magiaDefesa', manaCost: 18, emoji: '🌹',
    thorns: [3, 5],
    applies: [{ effect: 'cegueira', turns: 2, power: 0.2 }],
    minLevel: 10, after: 'roseiral_cacador',
    // Rank II: barreira mais grossa, espinhos maiores e as vinhas podem atar o atacante
    ranks: [
      { minLevel: 24, absorb: [7, 11], thorns: [5, 8], applies: [{ effect: 'cegueira', turns: 2, power: 0.2 }, { effect: 'preso', turns: 1, chance: 0.35 }] },
    ],
  },

  // ---- Grimório da Luz (LENDÁRIO) ----
  // Sem ranks: com tantas magias, a progressão é a própria árvore, da mais fraca para a mais forte.
  // Velocidade da luz: golpes difíceis de esquivar, feixes em área, cura e um avatar gigante. O Raio do Castigo Divino
  // é impossível de esquivar e a Escuridão não consegue absorvê-lo. Escala de atributo da raridade (1,7x).
  // Árvore: Espada de Luz do Julgamento -> { Chicote de Luz do Julgamento -> Luz de Avior -> Raio do Castigo Divino
  //         }, { Flash Cortador dos Céus -> Flechas do Julgamento }, { Partículas de Cura de Luz }, { Monarca
  //         Absoluto do Brilho Sagrado -> Salto Fotônico -> Espada de Luz Alongada }.
  // Fragmentos de luz lançados em alta velocidade: rápidos demais para esquivar com facilidade
  espada_de_luz_do_julgamento: {
    id: 'espada_de_luz_do_julgamento', name: 'Espada de Luz do Julgamento', description: 'Cria vários fragmentos de luz ao redor, quatro menores passando por um maior, e os lança em alta velocidade no alvo. Atinge de longe e, por ser veloz como a luz, é mais difícil de esquivar.', actionText: 'Espada de Luz do Julgamento', gif: 'luz_espada_de_luz_do_julgamento.gif', grimoire: 'luz', magic: true,
    type: 'attack', range: 4, damage: [10, 15], attribute: 'magiaAtaque', manaCost: 17, dodgePenalty: 0.15,
    minLevel: 6, // raiz da árvore da Luz
  },
  // Chicote longo de movimentos imprevisíveis: muito difícil de esquivar
  chicote_de_luz_do_julgamento: {
    id: 'chicote_de_luz_do_julgamento', name: 'Chicote de Luz do Julgamento', description: 'Manifesta um longo chicote de luz que se estende da mão, com movimentos imprevisíveis ao ser balançado, forte e veloz o bastante para destruir o teto de uma caverna. Alcance médio e muito difícil de esquivar.', actionText: 'Chicote de Luz do Julgamento', gif: 'luz_chicote_de_luz_do_julgamento.gif', grimoire: 'luz', magic: true,
    type: 'attack', range: 3, damage: [11, 15], attribute: 'magiaAtaque', manaCost: 24, dodgePenalty: 0.3,
    minLevel: 10, after: 'espada_de_luz_do_julgamento',
  },
  // Orbes ao redor disparam feixes finos: atinge o alvo e quem está perto dele
  flash_cortador_dos_ceus: {
    id: 'flash_cortador_dos_ceus', name: 'Flash Cortador dos Céus', description: 'Cria vários orbes de luz ao redor, que disparam finos feixes de luz. Alcance longo, e os feixes também acertam quem está perto do alvo.', actionText: 'Flash Cortador dos Céus', gif: 'luz_flash_cortador_dos_ceus.gif', grimoire: 'luz', magic: true,
    type: 'attack', range: 5, damage: [11, 16], attribute: 'magiaAtaque', manaCost: 25, cooldown: 2, splash: { radius: 1, share: 0.4 },
    minLevel: 14, after: 'espada_de_luz_do_julgamento',
  },
  // Vira luz e se teletransporta: esquiva com chance alta e, se der certo, reaparece longe do atacante (`blink` casas)
  salto_fotonico: {
    id: 'salto_fotonico', name: 'Salto Fotônico', description: 'Vira luz pura por um instante e se teletransporta na velocidade da luz: o ataque acerta só o rastro de brilho deixado para trás. Reação de esquiva com chance alta; se der certo, você reaparece até 3 casas longe do atacante.', actionText: 'Salto Fotônico', gif: 'luz_salto_fotonico.gif', grimoire: 'luz', magic: true,
    type: 'reaction', kind: 'dodge', requiresAttribute: 'destreza', chance: 0.65, blink: 3, manaCost: 20, cooldown: 2, emoji: '✨',
    minLevel: 12, after: 'monarca_absoluto',
  },
  // Grãos de luz envolvem o ferimento e o curam
  particulas_de_cura_de_luz: {
    id: 'particulas_de_cura_de_luz', name: 'Partículas de Cura de Luz', description: 'Gera uma esfera de luz ao redor da parte ferida do corpo; pequenos grãos de luz envolvem a lesão e a curam. Ação bônus que recupera a sua vida.', actionText: 'Partículas de Cura de Luz', gif: 'luz_particulas_de_cura_de_luz.gif', grimoire: 'luz', magic: true,
    type: 'bonus', manaCost: 25, cooldown: 4, heal: [12, 18], attribute: 'magiaCura',
    minLevel: 10, after: 'espada_de_luz_do_julgamento',
    use(battle, user) {
      const healed = Math.max(0, Math.min(user.maxHp - user.hp, rollPower(user, this, this.heal)));
      user.hp += healed;
      return `✨ Grãos de luz envolveram os ferimentos de ${user.name}: ❤️ +${healed} de vida.`;
    },
  },
  // Esfera de poder que se aplana em lâminas de luz e cai sobre todos os inimigos ao redor
  flechas_do_julgamento: {
    id: 'flechas_do_julgamento', name: 'Flechas do Julgamento', description: 'Libera o poder mágico numa esfera que se expande, se aplana e vira inúmeras lâminas de luz, que caem sozinhas sobre os alvos. Ação bônus que atinge todos os inimigos ao seu redor.', actionText: 'Flechas do Julgamento', gif: 'luz_flechas_do_julgamento.gif', grimoire: 'luz', magic: true,
    type: 'bonus', usesAttack: true, manaCost: 40, cooldown: 4, area: { radius: 4 }, damage: [15, 20], attribute: 'magiaAtaque',
    minLevel: 28, after: 'flash_cortador_dos_ceus',
    use(battle, user) {
      const lines = [`🗡️ A esfera de luz de ${user.name} se abriu em inúmeras lâminas, que caíram sobre os inimigos.`];
      for (const foe of foesInArea(battle, user, this.area.radius)) {
        lines.push(`✨ ${foe.name} foi atingido pelas lâminas (**${hitWithMagic(this, user, foe)}** de dano).`, ...fx.onHit(foe));
      }
      lines.push(...hitSummonsInArea(this, battle, user, this.area.radius));
      return lines.join(NL);
    },
  },
  // Luz concentrada lançada com o braço: explosão forte o bastante para parar um tornado (empurra o alvo)
  luz_de_avior: {
    id: 'luz_de_avior', name: 'Luz de Avior', description: 'Cerca-se de luz e, estendendo o braço, lança a luz concentrada no alvo. A explosão é forte o bastante para parar um tornado: dano alto e empurra o alvo para trás.', actionText: 'Luz de Avior', gif: 'luz_luz_de_avior.gif', grimoire: 'luz', magic: true,
    type: 'attack', range: 4, damage: [17, 24], attribute: 'magiaAtaque', manaCost: 32, cooldown: 3, push: 2,
    minLevel: 22, after: 'chicote_de_luz_do_julgamento',
  },
  // Avatar gigante de luz: por alguns turnos você bate mais forte e sofre menos dano (lento: recarga longa)
  monarca_absoluto: {
    id: 'monarca_absoluto', name: 'Monarca Absoluto do Brilho Sagrado', description: 'Emite luz do corpo e projeta uma imagem gigante de si mesmo. Por alguns turnos você causa mais dano e sofre menos; é lento para a Magia de Luz, então demora a recarregar.', actionText: 'Monarca Absoluto do Brilho Sagrado', gif: 'luz_monarca_absoluto.gif', grimoire: 'luz', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 21, cooldown: 5, active: { name: 'Monarca Absoluto', emoji: '👑', turns: 3, mods: { damagePct: 0.12, damageResist: 0.1 } },
    minLevel: 10, after: 'espada_de_luz_do_julgamento',
  },
  // Coluna de luz enorme: alcance muito amplo, impossível de esquivar e a Escuridão não consegue absorvê-la
  raio_do_castigo_divino: {
    id: 'raio_do_castigo_divino', name: 'Raio do Castigo Divino', description: 'Concentra a luz numa esfera entre as mãos até ela crescer e a libera numa enorme coluna de luz contra o oponente. Alcance muito amplo, rápido demais para esquivar, e a dispersão de energia é tão grande que a Magia de Escuridão não consegue absorvê-la.', actionText: 'Raio do Castigo Divino', gif: 'luz_raio_do_castigo_divino.gif', grimoire: 'luz', magic: true,
    type: 'attack', range: 7, damage: [25, 35], attribute: 'magiaAtaque', manaCost: 49, cooldown: 4, dodgePenalty: 1, piercesDarkness: true,
    minLevel: 42, after: 'luz_de_avior',
  },

  // ---- Grimório do Mercúrio (ÉPICO) ----
  // Metal líquido e pesado que alterna entre ataque e defesa: balas, lanças, lâmina flutuante, chuva em área,
  // um escudo forte contra golpes físicos e uma gaiola que prende o alvo. Escala de atributo da raridade (1,4x).
  // Árvore: Bala de Prata -> { Lanças de Prata }, { Lâmina de Prata -> Chuva Prateada -> { Lança Real Prateada
  //         Brilhante }, { Estrela de Prata da Execução } }, { Escudo de Mercúrio }.
  // Pequenas esferas de mercúrio condensado disparadas no alvo
  bala_de_prata: {
    id: 'bala_de_prata', name: 'Bala de Prata', description: 'Condensa mercúrio em pequenas esferas e as dispara contra o alvo. Ataque básico de média distância do grimório.', actionText: 'Bala de Prata', gif: 'mercurio_bala_de_prata.gif', grimoire: 'mercurio', magic: true,
    type: 'attack', range: 3, damage: [10, 15], attribute: 'magiaAtaque', manaCost: 15,
    minLevel: 6, // raiz da árvore do Mercúrio
    // Rank II e III: esferas mais densas, mais dano
    ranks: [
      { minLevel: 18, damage: [14, 19], manaCost: 19 },
      { minLevel: 42, damage: [21, 29], manaCost: 27 },
    ],
  },
  // Lança de mercúrio arremessada de longe; no rank II várias lanças saem juntas
  lancas_de_prata: {
    id: 'lancas_de_prata', name: 'Lanças de Prata', description: 'Gera uma lança de mercúrio e a arremessa contra o alvo, de longe. Várias lanças podem ser disparadas ao mesmo tempo, atingindo também quem está perto do alvo.', actionText: 'Lanças de Prata', gif: 'mercurio_lancas_de_prata.gif', grimoire: 'mercurio', magic: true,
    type: 'attack', range: 5, damage: [12, 17], attribute: 'magiaAtaque', manaCost: 22, cooldown: 1,
    minLevel: 12, after: 'bala_de_prata',
    // Rank II: múltiplas lanças (respingo em quem está perto do alvo)
    ranks: [
      { minLevel: 34, damage: [17, 25], splash: { radius: 1, share: 0.4 } },
    ],
  },
  // Espada de dois gumes que flutua e ataca sozinha: difícil de prever, faz sangrar
  lamina_de_prata: {
    id: 'lamina_de_prata', name: 'Lâmina de Prata', description: 'Cria uma espada de dois gumes feita de mercúrio, que flutua no ar e ataca sem precisar da mão do usuário. Média distância, mais difícil de esquivar e faz o alvo sangrar.', actionText: 'Lâmina de Prata', gif: 'mercurio_lamina_de_prata.gif', grimoire: 'mercurio', magic: true,
    type: 'attack', range: 3, damage: [12, 17], attribute: 'magiaMaldicao', manaCost: 21, dodgePenalty: 0.15,
    applies: [{ effect: 'sangramento', turns: 2, stacks: 1, power: 2 }],
    minLevel: 10, after: 'bala_de_prata',
  },
  // Barreira de metal pesado: absorve bem, e ainda mais contra golpes físicos e projéteis
  escudo_de_mercurio: {
    id: 'escudo_de_mercurio', name: 'Escudo de Mercúrio', description: 'Molda mercúrio líquido numa barreira metálica densa e espessa ao redor do corpo, que se recompõe com facilidade. Reação que absorve parte do golpe, e absorve ainda mais contra ataques físicos.', actionText: 'Escudo de Mercúrio', gif: 'mercurio_escudo_de_mercurio.gif', grimoire: 'mercurio',
    type: 'reaction', kind: 'block', absorb: [5, 8], attribute: 'magiaDefesa', manaCost: 15, physicalBonus: 1.5, emoji: '🪩',
    minLevel: 10, after: 'bala_de_prata',
    // Rank II: barreira mais espessa
    ranks: [
      { minLevel: 34, absorb: [10, 15] },
    ],
  },
  // Feixe de mercúrio brilhante que segue a palma da mão: perfura rocha (ignora Bloqueio) e alcança longe
  lanca_real_prateada: {
    id: 'lanca_real_prateada', name: 'Lança Real Prateada Brilhante', description: 'Estende a palma da mão e dela sai um longo feixe de mercúrio brilhante, que segue o movimento da mão e é afiado o bastante para perfurar metros de rocha. Alcance longo, dano alto e atravessa o Bloqueio.', actionText: 'Lança Real Prateada Brilhante', gif: 'mercurio_lanca_real_prateada.gif', grimoire: 'mercurio', magic: true,
    type: 'attack', range: 6, damage: [22, 31], attribute: 'magiaAtaque', manaCost: 42, cooldown: 3, ignoreBlock: true,
    minLevel: 38, after: 'chuva_prateada',
  },
  // Gotas de mercúrio caem do céu sobre todos os inimigos ao redor; o usuário desvia as gotas de si mesmo
  chuva_prateada: {
    id: 'chuva_prateada', name: 'Chuva Prateada', description: 'Invoca inúmeras gotas de mercúrio do céu, tão densas que rompem tudo no caminho. Ação bônus que atinge todos os inimigos ao seu redor; você controla as gotas para não ser atingido.', actionText: 'Chuva Prateada', gif: 'mercurio_chuva_prateada.gif', grimoire: 'mercurio', magic: true,
    type: 'bonus', usesAttack: true, manaCost: 38, cooldown: 4, area: { radius: 3 }, damage: [12, 16], attribute: 'magiaAtaque',
    minLevel: 26, after: 'lamina_de_prata',
    use(battle, user) {
      const lines = [`🌧️ ${user.name} fez cair uma **Chuva Prateada**: as gotas de mercúrio desviam dele e caem sobre os inimigos.`];
      for (const foe of foesInArea(battle, user, this.area.radius)) {
        lines.push(`🪩 ${foe.name} foi atingido pelas gotas (**${hitWithMagic(this, user, foe)}** de dano).`, ...fx.onHit(foe));
      }
      lines.push(...hitSummonsInArea(this, battle, user, this.area.radius));
      return lines.join(NL);
    },
  },
  // Gaiola gigante de mercúrio: as barras lançam lanças no alvo e bloqueiam fuga e contra-ataques
  estrela_de_prata: {
    id: 'estrela_de_prata', name: 'Estrela de Prata da Execução', description: 'Espalha fios e gotas de mercúrio pela área e os reúne numa gaiola gigante ao redor do alvo. As barras disparam Lanças de Prata nele e bloqueiam fugas e contra-ataques: causa dano e deixa o alvo sem se mover e sem reagir.', actionText: 'Estrela de Prata da Execução', gif: 'mercurio_estrela_de_prata.gif', grimoire: 'mercurio', magic: true,
    type: 'bonus', usesAttack: true, manaCost: 48, cooldown: 5, targetRange: 4, damage: [13, 18], attribute: 'magiaRestricao',
    applies: [{ effect: 'paralisado', turns: 2, to: 'enemy' }],
    minLevel: 42, after: 'chuva_prateada',
    use(battle, user, foe) {
      return [`✴️ ${user.name} prendeu ${foe.name} na **Estrela de Prata da Execução**: as barras dispararam lanças de prata (**${hitWithMagic(this, user, foe)}** de dano).`, ...fx.onHit(foe)].join(NL);
    },
  },

  // ---- Grimório do Algodão (RARO) ----
  // Ovelhas de algodão: cordas que prendem, ovelhas cozinheiras que curam vida e mana, uma almofada que lança o golpe de volta
  // e um carneiro gigante invocado (ocupa 3×3 casas) que arremessa o alvo para longe. Escala de atributo da raridade (1,15x).
  // Árvore: Laços de Ovelha -> { Almofada Macia de Ovelha }, { Ovelha Cozinheira -> Mestre Cozinheiro }, { Ovelha Dorminhoca }.
  // Cordas de algodão prendem o alvo ao ambiente: suspenso no ar, sem se mover e sem esquivar
  lacos_de_ovelha: {
    id: 'lacos_de_ovelha', name: 'Laços de Ovelha', description: 'Cria várias cordas de algodão que envolvem o alvo e se prendem ao ambiente ao redor, deixando-o suspenso no ar. Causa pouco dano, mas o alvo fica sem se mover e sem esquivar.', actionText: 'Laços de Ovelha', gif: 'algodao_lacos_de_ovelha.gif', grimoire: 'algodao', magic: true,
    type: 'attack', range: 3, damage: [7, 11], attribute: 'magiaRestricao', manaCost: 15, cooldown: 1,
    applies: [{ effect: 'imobilizado', turns: 1 }],
    minLevel: 4, // raiz da árvore do Algodão
    // Rank II: mais cordas, mais dano e o alvo fica preso por mais um turno
    ranks: [
      { minLevel: 16, damage: [11, 15], applies: [{ effect: 'imobilizado', turns: 2 }] },
    ],
  },
  // Um carneiro grande de algodão segura o golpe na barriga e lança de volta em alta velocidade
  almofada_macia_de_ovelha: {
    id: 'almofada_macia_de_ovelha', name: 'Almofada Macia de Ovelha', description: 'Cria um grande carneiro de algodão que segura o golpe na barriga, puxa o estômago para trás e lança o que recebeu de volta em alta velocidade. Reação de defesa que absorve dano e fere quem atacou.', actionText: 'Almofada Macia de Ovelha', gif: 'algodao_almofada_macia_de_ovelha.gif', grimoire: 'algodao', magic: true,
    type: 'reaction', kind: 'block', absorb: [4, 7], attribute: 'magiaDefesa', manaCost: 15, thorns: [3, 6], emoji: '🐑',
    thornsText: (attacker, hurt) => `🐑 A almofada de algodão lançou o golpe de volta em ${attacker.name} (**${hurt}** de dano).`,
    minLevel: 8, after: 'lacos_de_ovelha',
    // Rank II: segura e devolve mais
    ranks: [
      { minLevel: 24, absorb: [6, 11], thorns: [5, 8] },
    ],
  },
  // Uma semente vira tufo de algodão e depois uma ovelha de chef: a comida cura você e os aliados por perto
  ovelha_cozinheira: {
    id: 'ovelha_cozinheira', name: 'Ovelha Cozinheira', description: 'Uma pequena semente cresce até virar um tufo de algodão e depois ovelhas de chapéu de chef, que soltam pó do corpo e obedecem aos seus comandos, quase sempre para cozinhar. Ação bônus: a comida cura a sua vida e a dos aliados por perto.', actionText: 'Ovelha Cozinheira', gif: 'algodao_ovelha_cozinheira.gif', grimoire: 'algodao', magic: true,
    type: 'bonus', manaCost: 21, cooldown: 3, radius: 2, heal: [8, 12], attribute: 'magiaCura',
    minLevel: 10, after: 'lacos_de_ovelha',
    // Rank II: mais ovelhas, mais comida
    ranks: [
      { minLevel: 28, heal: [13, 20] },
    ],
    use(battle, user) {
      const lines = [`🐑 As Ovelhas Cozinheiras de ${user.name} prepararam um banquete.`];
      for (const p of alliesNear(battle, user, this.radius)) {
        const healed = Math.max(0, Math.min(p.maxHp - p.hp, rollPower(user, this, this.heal)));
        p.hp += healed;
        lines.push(`🍲 ${p.name} comeu: ❤️ +${healed} de vida.`);
      }
      return lines.join(NL);
    },
  },
  // A ovelha de bigode e lenço no pescoço: a comida dela devolve o poder mágico de quem come
  mestre_cozinheiro: {
    id: 'mestre_cozinheiro', name: 'Ovelha Cozinheira: Mestre Cozinheiro', description: 'Manifesta uma Ovelha Cozinheira de bigode e lenço no pescoço, capaz de preparar comida que restaura o poder mágico. Ação bônus: a comida recupera a sua mana e a dos aliados por perto.', actionText: 'Ovelha Cozinheira: Mestre Cozinheiro', gif: 'algodao_mestre_cozinheiro.gif', grimoire: 'algodao', magic: true,
    type: 'bonus', manaCost: 7, cooldown: 4, radius: 2, restoreMana: [18, 25], attribute: 'magiaCura',
    minLevel: 22, after: 'ovelha_cozinheira',
    // Rank II: pratos mais fortes e recarga menor
    ranks: [
      { minLevel: 42, restoreMana: [25, 31], cooldown: 3 },
    ],
    use(battle, user) {
      const lines = [`👨‍🍳 O Mestre Cozinheiro de ${user.name} serviu um prato cheio de mana.`];
      for (const p of alliesNear(battle, user, this.radius)) {
        const got = Math.max(0, Math.min(p.maxMana - p.mana, rollMana(user, this)));
        p.mana += got;
        lines.push(`🍽️ ${p.name} comeu: 🔷 +${got} de mana.`);
      }
      return lines.join(NL);
    },
  },
  // Carneiro gigante de algodão invocado no mapa (3×3 casas): persegue o inimigo e, como um aríete, o arremessa longe
  ovelha_dorminhoca: {
    id: 'ovelha_dorminhoca', name: 'Ataque da Ovelha Dorminhoca', description: 'Gera uma grande quantidade de algodão e a molda num carneiro gigante com chifres, que funciona como um aríete de curto alcance. Ação bônus que invoca o carneiro no mapa (ocupa 3×3 casas): ele persegue o inimigo, e o impacto o arremessa para longe.', actionText: 'Ataque da Ovelha Dorminhoca', gif: 'algodao_ovelha_dorminhoca.gif', grimoire: 'algodao', magic: true,
    type: 'bonus', manaCost: 44, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 1, size: 3, hp: 70, damage: [12, 18], share: 0.5, push: 4, label: 'Ovelha Dorminhoca', look: 'ovelha', icon: 'ovelha_dorminhoca.png', emoji: '🐏',
      text: (owner, n, hp) => (n
        ? `🐏 ${owner.name} moldou uma **Ovelha Dorminhoca** gigante de algodão, com ${hp} de vida. Ela investe sozinha contra os inimigos até ser destruída.`
        : `🐏 O algodão de ${owner.name} não encontrou espaço livre para formar a Ovelha Dorminhoca.`),
    },
    minLevel: 28, after: 'lacos_de_ovelha',
    // Rank II: o carneiro bate mais forte e aguenta mais
    ranks: [
      { minLevel: 42, summon: {
        count: 1, size: 3, hp: 85, damage: [16, 22], share: 0.5, push: 4, label: 'Ovelha Dorminhoca', look: 'ovelha', icon: 'ovelha_dorminhoca.png', emoji: '🐏',
        text: (owner, n, hp) => (n
          ? `🐏 ${owner.name} moldou uma **Ovelha Dorminhoca** gigante de algodão, com ${hp} de vida. Ela investe sozinha contra os inimigos até ser destruída.`
          : `🐏 O algodão de ${owner.name} não encontrou espaço livre para formar a Ovelha Dorminhoca.`),
      } },
    ],
  },

  // ---- Magia de Comida (LENDÁRIA): segundo grimório do Algodão + Anão, a partir do nível 30 (segundoGrimorio.js) ----
  // Uma magia só: o lobo come a magia que vem, devolve a mana e a energia dela (`devours`) e deixa quem usou muito forte e veloz.
  // A captura é sempre igual; o que o atributo aumenta é o buff, por isso ela é de Reforço (com 50 pontos, +150% de dano físico).
  banquete_do_glutao: {
    id: 'banquete_do_glutao', name: 'Banquete do Glutão', description: 'Com o grimório aberto, manifesta um lobo gigante de garfo e faca, que apunhala os feitiços e os arrasta para a boca. Reação contra magia: o lobo devora o golpe inteiro, e a comida vira mana, energia e uma força e velocidade absurdas por alguns turnos.', actionText: 'Banquete do Glutão', gif: 'comida_banquete_do_glutao.gif', grimoire: 'comida', segundo: 'comida', attributeScale: C.RARITY_SCALE.lendario, magic: true,
    type: 'reaction', kind: 'capture', attribute: 'magiaReforco', onlyVsMagic: true, manaCost: 30, cooldown: 4, emoji: '🐺',
    devours: { share: 1, min: 30 }, // mana e energia que voltam: o custo da magia comida, e nunca menos que `min`
    active: { turns: 3, emoji: '🍽️', mods: { physicalPct: 0.75, moveDelta: 2, dodgeDelta: 0.15 } },
    captureText: (me, foe, attack) => `🐺 O lobo glutão de ${me.name} espetou **${attack.name}** com o garfo e a faca e engoliu a magia inteira!`,
    minLevel: 30, cost: 5,
  },

  // ---- Grimório do Aço (RARO) ----
  // Lanças de aço com a cabeça girando em espiral (perfuram defesas), um muro de aço que brota do chão e correntes que prendem.
  // Escala de atributo da raridade (1,15x).
  // Árvore: Lança Espiral Impetuosa -> { Parede Armada do Castelo de Aço -> Carruagem de Aço -> Lança Espiral
  //         Flamejante }, { Restrição de Aço }.
  // Lança que estica o cabo a partir do chão até a cabeça em espiral acertar o alvo: longo alcance, barata
  lanca_espiral_impetuosa: {
    id: 'lanca_espiral_impetuosa', name: 'Lança Espiral Impetuosa', description: 'Bate a mão no chão e invoca uma longa lança de cabeça em espiral, que estica o cabo até acertar o oponente; também pode ser disparada pelo ar, ou só a cabeça, como uma bala de aço. Ataque de longo alcance; nos ranks, a ponta gira mais rápido e chega a perfurar o Bloqueio.', actionText: 'Lança Espiral Impetuosa', gif: 'aco_lanca_espiral_impetuosa.gif', grimoire: 'aco', magic: true,
    type: 'attack', range: 5, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 14,
    minLevel: 4, // raiz da árvore do Aço
    // Rank II: mais dano. Rank III: a bala de aço gira tão rápido que fura o Bloqueio e é mais difícil de esquivar.
    ranks: [
      { minLevel: 18, damage: [12, 17] },
      { minLevel: 42, damage: [18, 26], ignoreBlock: true, dodgePenalty: 0.1, manaCost: 22, cooldown: 1 },
    ],
  },
  // Muro de aço que brota do chão: segura muito, mas só cobre uma direção (golpes que se espalham passam pelos lados)
  parede_armada_do_castelo_de_aco: {
    id: 'parede_armada_do_castelo_de_aco', name: 'Parede Armada do Castelo de Aço', description: 'Invoca do chão um muro de aço com o desenho da capa do seu grimório na frente, forte o bastante para quebrar até um cristal afiado que o atinja. Reação que absorve muito dano, mas só cobre uma direção: contra golpes que se espalham em área ela segura metade.', actionText: 'Parede Armada do Castelo de Aço', gif: 'aco_parede_armada_do_castelo_de_aco.gif', grimoire: 'aco', magic: true,
    type: 'reaction', kind: 'block', absorb: [6, 10], attribute: 'magiaDefesa', manaCost: 18, emoji: '🏰', weakVsSplash: 0.5,
    minLevel: 8, after: 'lanca_espiral_impetuosa',
    // Rank II: o muro fica mais grosso e segura até golpes que atravessam o Bloqueio
    ranks: [
      { minLevel: 30, absorb: [11, 17], cutsThrough: true },
    ],
  },
  // Lança enorme girando em alta velocidade, empurrada de perto: a magia mais forte do Aço (topo da árvore, sem rank)
  lanca_espiral_flamejante: {
    id: 'lanca_espiral_flamejante', name: 'Lança Espiral Flamejante', description: 'Cria uma lança enorme de cabeça em espiral que gira em alta velocidade e, com um impulso, perfura blocos grossos de pedra. Golpe de curto alcance, forte, que atravessa o Bloqueio.', actionText: 'Lança Espiral Flamejante', gif: 'aco_lanca_espiral_flamejante.gif', grimoire: 'aco', magic: true,
    type: 'attack', range: 2, damage: [21, 30], attribute: 'magiaAtaque', manaCost: 32, cooldown: 2, ignoreBlock: true,
    minLevel: 34, after: 'carruagem_de_aco',
  },
  // Correntes de aço enrolam braços, pernas e tronco: o alvo fica sem se mover e sem esquivar
  restricao_de_aco: {
    id: 'restricao_de_aco', name: 'Restrição de Aço', description: 'Faz surgirem correntes de aço que se enrolam nos braços, nas pernas e no tronco do alvo, e apertam mais quanto mais ele tenta escapar. O alvo fica Imobilizado (sem se mover nem esquivar).', actionText: 'Restrição de Aço', gif: 'aco_restricao_de_aco.gif', grimoire: 'aco', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 21, cooldown: 4, targetRange: 4,
    applies: [{ effect: 'imobilizado', turns: 2, to: 'enemy' }],
    minLevel: 16, after: 'lanca_espiral_impetuosa',
    // Rank II: alcança mais longe e as correntes seguram por mais um turno
    ranks: [
      { minLevel: 38, targetRange: 5, applies: [{ effect: 'imobilizado', turns: 3, to: 'enemy' }] },
    ],
  },
  // Carruagem de três rodas que voa: ativa que dá casas extras de movimento por alguns turnos (já no turno em que é usada);
  // cabem 4, então até 3 aliados colados em você também ganham
  carruagem_de_aco: {
    id: 'carruagem_de_aco', name: 'Carruagem de Aço', description: 'Com o grimório aberto, molda uma carruagem de três rodas em aço, com um cavalo de metal na frente, que anda pela terra e também voa com as rodas brilhando em mana azul. Por 3 turnos, contando com o atual, você anda 3 casas a mais por turno, e até 3 aliados colados em você também. Não funciona imobilizado.', actionText: 'Carruagem de Aço', gif: 'aco_carruagem_de_aco.gif', grimoire: 'aco', magic: true,
    type: 'bonus', attribute: 'magiaCriacao', manaCost: 21, cooldown: 4,
    active: { emoji: '🐎', turns: 3, mods: { moveDelta: 3 } }, activeAllies: 3,
    minLevel: 12, after: 'parede_armada_do_castelo_de_aco',
    // Rank II: a carruagem dura mais
    ranks: [
      { minLevel: 34, active: { emoji: '🐎', turns: 4, mods: { moveDelta: 3 } } },
    ],
  },

  // ---- Grimório do Veneno (RARO) ----
  // Massas, cortinas, gás e criaturas de veneno: quase todo golpe deixa o alvo Envenenado (dano a cada turno, acumula).
  // Escala de atributo da raridade (1,15x).
  // Árvore: Fruta Proibida -> { Sombrinha Violeta }, { Intoxicação Venenosa -> Casa da Nuvem de Veneno -> Sopro do
  //         Basilisco }, { Aufwachen Dachs }.
  // Massa de veneno criada entre as mãos e lançada no alvo: médio alcance, envenena
  fruta_proibida: {
    id: 'fruta_proibida', name: 'Fruta Proibida', description: 'Separa as mãos e cria entre elas uma grande massa de veneno, que é lançada no alvo. Ataque de médio alcance que deixa o alvo Envenenado.', actionText: 'Fruta Proibida', gif: 'veneno_fruta_proibida.gif', grimoire: 'veneno', magic: true, element: 'veneno',
    type: 'attack', range: 4, damage: [8, 12], attribute: 'magiaMaldicao', manaCost: 14,
    applies: [{ effect: 'envenenado', turns: 3, stacks: 1, power: 1, to: 'enemy' }],
    minLevel: 4, // raiz da árvore do Veneno
    // Rank II: massa maior, mais dano e veneno mais forte
    ranks: [
      { minLevel: 18, damage: [12, 17], applies: [{ effect: 'envenenado', turns: 3, stacks: 2, power: 1, to: 'enemy' }] },
    ],
  },
  // Cortina de líquido venenoso: segura o golpe e envenena quem bate nela
  sombrinha_violeta: {
    id: 'sombrinha_violeta', name: 'Sombrinha Violeta', description: 'Estende a mão e ergue uma grande cortina de líquido venenoso que protege um alvo do ataque. Reação que absorve parte do golpe, em você ou num aliado a até 2 casas; quem bate na cortina se queima no veneno e fica Envenenado.', actionText: 'Sombrinha Violeta', gif: 'veneno_sombrinha_violeta.gif', grimoire: 'veneno', magic: true,
    type: 'reaction', kind: 'block', absorb: [5, 8], attribute: 'magiaDefesa', manaCost: 17, emoji: '☂️',
    guardsAllies: 2, // também protege um aliado a até 2 casas que for atacado (curto alcance)
    thorns: [1, 3],
    thornsText: (attacker, hurt) => `☂️ O veneno da cortina queimou ${attacker.name} (**${hurt}** de dano).`,
    applies: [{ effect: 'envenenado', turns: 2, stacks: 1, power: 1 }],
    minLevel: 8, after: 'fruta_proibida',
    // Rank II: cortina mais grossa
    ranks: [
      { minLevel: 30, absorb: [10, 14], thorns: [2, 4] },
    ],
  },
  // Veneno que se espalha pelo corpo do alvo: muito veneno e o corpo enfraquece (anda e esquiva menos)
  intoxicacao_venenosa: {
    id: 'intoxicacao_venenosa', name: 'Intoxicação Venenosa', description: 'Libera uma concentração de veneno que se espalha pelo corpo do alvo, deixando marcas arroxeadas na pele e minando a capacidade física dele. O alvo fica Envenenado várias vezes e com Lentidão (anda e esquiva menos).', actionText: 'Intoxicação Venenosa', gif: 'veneno_intoxicacao_venenosa.gif', grimoire: 'veneno', magic: true,
    type: 'bonus', attribute: 'magiaMaldicao', usesAttack: true, manaCost: 20, cooldown: 3, targetRange: 3,
    applies: [{ effect: 'envenenado', turns: 4, stacks: 2, power: 1, to: 'enemy' }, { effect: 'lentidao', turns: 2, to: 'enemy' }],
    minLevel: 10, after: 'fruta_proibida',
    // Rank II: o veneno penetra mais fundo e dura mais
    ranks: [
      { minLevel: 34, applies: [{ effect: 'envenenado', turns: 5, stacks: 3, power: 1, to: 'enemy' }, { effect: 'lentidao', turns: 3, to: 'enemy' }] },
    ],
  },
  // Fluxo de gás venenoso de longo alcance: o gás se espalha e envenena também quem está perto do alvo
  casa_da_nuvem_de_veneno: {
    id: 'casa_da_nuvem_de_veneno', name: 'Casa da Nuvem de Veneno', description: 'Junta as mãos e solta um grande fluxo de gás venenoso, capaz de corroer qualquer planta que toca. Ataque de longo alcance: o gás se espalha e deixa Envenenados o alvo e quem estiver colado nele.', actionText: 'Casa da Nuvem de Veneno', gif: 'veneno_casa_da_nuvem_de_veneno.gif', grimoire: 'veneno', magic: true, element: 'veneno',
    type: 'attack', range: 5, damage: [10, 14], attribute: 'magiaMaldicao', manaCost: 25, cooldown: 3,
    splash: { radius: 1, share: 0.5 }, splashApplies: true,
    applies: [{ effect: 'envenenado', turns: 3, stacks: 1, power: 1, to: 'enemy' }],
    minLevel: 18, after: 'intoxicacao_venenosa',
  },
  // Vários texugos de veneno invocados no mapa: perseguem os inimigos e a mordida envenena
  aufwachen_dachs: {
    id: 'aufwachen_dachs', name: 'Aufwachen Dachs', description: 'Cria vários texugos feitos de veneno, fortes o bastante para mastigar os membros de cadáveres reforçados com magia. Ação bônus que invoca 3 texugos no mapa: eles perseguem os inimigos e a mordida deixa o alvo Envenenado.', actionText: 'Aufwachen Dachs', gif: 'veneno_aufwachen_dachs.gif', grimoire: 'veneno', magic: true,
    type: 'bonus', manaCost: 37, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 3, hp: 12, damage: [2, 4], share: 0.2, label: 'Texugo de Veneno', icon: 'texugo_de_veneno.png', emoji: '🦡',
      applies: [{ effect: 'envenenado', turns: 2, stacks: 1, power: 1, to: 'enemy' }],
      text: (owner, n, hp) => (n
        ? `🦡 ${owner.name} moldou **${n} Texugo(s) de Veneno**, com ${hp} de vida cada. Eles caçam os inimigos sozinhos até serem destruídos.`
        : `🦡 O veneno de ${owner.name} não encontrou espaço livre para formar os texugos.`),
    },
    minLevel: 16, after: 'fruta_proibida',
    // Rank II: texugos mais resistentes e com a mordida mais forte
    ranks: [
      { minLevel: 42, summon: {
        count: 3, hp: 18, damage: [4, 8], share: 0.2, label: 'Texugo de Veneno', icon: 'texugo_de_veneno.png', emoji: '🦡',
        applies: [{ effect: 'envenenado', turns: 3, stacks: 1, power: 1, to: 'enemy' }],
        text: (owner, n, hp) => (n
          ? `🦡 ${owner.name} moldou **${n} Texugo(s) de Veneno**, com ${hp} de vida cada. Eles caçam os inimigos sozinhos até serem destruídos.`
          : `🦡 O veneno de ${owner.name} não encontrou espaço livre para formar os texugos.`),
      } },
    ],
  },
  // Serpente gigante de veneno (3×3 casas): persegue o inimigo e a névoa que ela exala envenena e debilita
  sopro_do_basilisco: {
    id: 'sopro_do_basilisco', name: 'Sopro do Basilisco', description: 'Transforma uma grande massa de veneno líquido num monstro serpentino gigante que exala uma névoa venenosa, causando tremores, espuma na boca e manchas escuras na pele. Ação bônus que invoca o basilisco no mapa (ocupa 3×3 casas): ele persegue o inimigo e deixa o alvo Envenenado e com Lentidão.', actionText: 'Sopro do Basilisco', gif: 'veneno_sopro_do_basilisco.gif', grimoire: 'veneno', magic: true,
    type: 'bonus', manaCost: 44, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 1, size: 3, hp: 50, damage: [8, 13], share: 0.5, label: 'Basilisco', icon: 'basilisco.png', emoji: '🐍',
      applies: [{ effect: 'envenenado', turns: 3, stacks: 2, power: 1, to: 'enemy' }, { effect: 'lentidao', turns: 2, to: 'enemy' }],
      text: (owner, n, hp) => (n
        ? `🐍 ${owner.name} transformou o veneno num **Basilisco** gigante, com ${hp} de vida. Ele exala névoa venenosa nos inimigos até ser destruído.`
        : `🐍 O veneno de ${owner.name} não encontrou espaço livre para formar o Basilisco.`),
    },
    minLevel: 26, after: 'casa_da_nuvem_de_veneno',
  },

  // ---- Grimório da Areia (RARO) ----
  // Blocos de areia que absorvem água, um cubo que prende o alvo e três golems de areia que nascem onde você escolher
  // (o jogador escolhe direção e casas). Escala de atributo da raridade (1,15x).
  // Árvore: Nuvem de Areia Esmagadora -> { Caixa de Areia },
  //         { Cavaleiro de Areia -> Cavaleiro de Armadura Pesada de Areia -> Cavaleiro de Armadura Blindada de Areia }.
  // Bloco de areia arremessado no alvo: médio alcance; a areia absorve a água e seca o Encharcado
  nuvem_de_areia_esmagadora: {
    id: 'nuvem_de_areia_esmagadora', name: 'Nuvem de Areia Esmagadora', description: 'Gera um grande bloco de areia e o joga no alvo; a areia é capaz de absorver água. Ataque de médio alcance que também tira o Encharcado do alvo.', actionText: 'Nuvem de Areia Esmagadora', gif: 'areia_nuvem_de_areia_esmagadora.gif', grimoire: 'areia', magic: true, element: 'areia',
    type: 'attack', range: 4, damage: [9, 13], attribute: 'magiaAtaque', manaCost: 14,
    removesEffects: ['encharcado'],
    removesText: (target, def) => `🏜️ A areia absorveu a água: ${def.emoji} **${def.name}** de ${target.name} acabou.`,
    minLevel: 4, // raiz da árvore da Areia
    // Rank II: bloco maior, mais dano
    ranks: [
      { minLevel: 16, damage: [12, 17] },
    ],
  },
  // Areia concentrada em volta do alvo forma um cubo que o prende: curto alcance
  caixa_de_areia: {
    id: 'caixa_de_areia', name: 'Caixa de Areia', description: 'Concentra areia em volta do alvo, que se fecha num cubo e o prende lá dentro. O alvo fica Imobilizado (sem se mover nem esquivar).', actionText: 'Caixa de Areia', gif: 'areia_caixa_de_areia.gif', grimoire: 'areia', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 20, cooldown: 4, targetRange: 2,
    applies: [{ effect: 'imobilizado', turns: 2, to: 'enemy' }],
    minLevel: 8, after: 'nuvem_de_areia_esmagadora',
    // Rank II: alcança mais longe e o cubo segura por mais um turno
    ranks: [
      { minLevel: 22, targetRange: 3, applies: [{ effect: 'imobilizado', turns: 3, to: 'enemy' }] },
    ],
  },
  // Golem sentinela, nasce onde você escolher: segura o inimigo (o golpe deixa Preso)
  cavaleiro_de_areia: {
    id: 'cavaleiro_de_areia', name: 'Cavaleiro de Areia', description: 'Invoca um golem sentinela feito só de areia, no lugar que você escolher, que faz o que o usuário mandar, como conter um adversário. Ação bônus que invoca o golem (use `direcao` e `casas` para escolher onde): ele persegue o inimigo e o golpe deixa o alvo Preso.', actionText: 'Cavaleiro de Areia', gif: 'areia_cavaleiro_de_areia.gif', grimoire: 'areia', magic: true,
    type: 'bonus', manaCost: 28, cooldown: 5, attribute: 'magiaCriacao', destRange: 5,
    summon: {
      placed: true, count: 1, hp: 30, damage: [3, 5], share: 0.25, label: 'Cavaleiro de Areia', icon: 'cavaleiro_de_areia.png', emoji: '🗿', remains: 'areia',
      applies: [{ effect: 'preso', turns: 1, to: 'enemy' }],
      text: (owner, n, hp) => (n
        ? `🗿 ${owner.name} ergueu um **Cavaleiro de Areia**, com ${hp} de vida. A sentinela vai atrás do inimigo para contê-lo.`
        : `🗿 A areia de ${owner.name} não encontrou espaço livre para formar o Cavaleiro de Areia.`),
    },
    minLevel: 12, after: 'nuvem_de_areia_esmagadora',
    // Rank II: sentinela mais resistente e o inimigo fica preso por mais tempo
    ranks: [
      { minLevel: 26, summon: {
        placed: true, count: 1, hp: 42, damage: [4, 7], share: 0.25, label: 'Cavaleiro de Areia', icon: 'cavaleiro_de_areia.png', emoji: '🗿', remains: 'areia',
        applies: [{ effect: 'preso', turns: 2, to: 'enemy' }],
        text: (owner, n, hp) => (n
          ? `🗿 ${owner.name} ergueu um **Cavaleiro de Areia**, com ${hp} de vida. A sentinela vai atrás do inimigo para contê-lo.`
          : `🗿 A areia de ${owner.name} não encontrou espaço livre para formar o Cavaleiro de Areia.`),
      } },
    ],
  },
  // Golem guerreiro grande (2×2), nasce onde você escolher: o golpe pega todos os inimigos colados nele
  cavaleiro_de_armadura_pesada: {
    id: 'cavaleiro_de_armadura_pesada', name: 'Cavaleiro de Armadura Pesada de Areia', description: 'Invoca um golem guerreiro feito só de areia, no lugar que você escolher, grande o bastante para dizimar vários alvos num só ataque. Ação bônus que invoca o golem (ocupa 2×2 casas; use `direcao` e `casas` para escolher onde): o golpe dele acerta todos os inimigos colados nele.', actionText: 'Cavaleiro de Armadura Pesada de Areia', gif: 'areia_cavaleiro_de_armadura_pesada.gif', grimoire: 'areia', magic: true,
    type: 'bonus', manaCost: 39, cooldown: 5, attribute: 'magiaCriacao', destRange: 5,
    summon: {
      placed: true, count: 1, size: 2, hp: 55, damage: [8, 12], share: 0.5, cleave: true, label: 'Cavaleiro de Armadura Pesada', icon: 'cavaleiro_de_armadura_pesada.png', emoji: '🗿', remains: 'areia',
      text: (owner, n, hp) => (n
        ? `🗿 ${owner.name} ergueu um **Cavaleiro de Armadura Pesada** de areia, com ${hp} de vida. O golpe dele varre todos os inimigos por perto.`
        : `🗿 A areia de ${owner.name} não encontrou espaço livre para formar o Cavaleiro de Armadura Pesada.`),
    },
    minLevel: 18, after: 'cavaleiro_de_areia',
    // Rank II: golem mais forte e mais resistente
    ranks: [
      { minLevel: 30, summon: {
        placed: true, count: 1, size: 2, hp: 75, damage: [11, 16], share: 0.5, cleave: true, label: 'Cavaleiro de Armadura Pesada', icon: 'cavaleiro_de_armadura_pesada.png', emoji: '🗿', remains: 'areia',
        text: (owner, n, hp) => (n
          ? `🗿 ${owner.name} ergueu um **Cavaleiro de Armadura Pesada** de areia, com ${hp} de vida. O golpe dele varre todos os inimigos por perto.`
          : `🗿 A areia de ${owner.name} não encontrou espaço livre para formar o Cavaleiro de Armadura Pesada.`),
      } },
    ],
  },
  // Golem gigante (3×3) e blindado com duas lâminas de meia-lua: o mais forte no ataque e na defesa (armadura reduz o dano que sofre)
  cavaleiro_de_armadura_blindada: {
    id: 'cavaleiro_de_armadura_blindada', name: 'Cavaleiro de Armadura Blindada de Areia', description: 'Invoca um golem de areia gigante e fortemente blindado, que empunha um par de facas com lâminas de meia-lua: a força máxima no ataque e na defesa. Ação bônus que invoca o golem gigante (ocupa 3×3 casas; use `direcao` e `casas` para escolher onde): a armadura reduz o dano que ele sofre e as lâminas acertam todos os inimigos colados nele.', actionText: 'Cavaleiro de Armadura Blindada de Areia', gif: 'areia_cavaleiro_de_armadura_blindada.gif', grimoire: 'areia', magic: true,
    type: 'bonus', manaCost: 53, cooldown: 6, attribute: 'magiaCriacao', destRange: 5,
    summon: {
      placed: true, count: 1, size: 3, hp: 90, armor: 0.35, damage: [12, 17], share: 0.6, cleave: true, label: 'Cavaleiro de Armadura Blindada', icon: 'cavaleiro_de_armadura_blindada.png', emoji: '⚔️', remains: 'areia',
      text: (owner, n, hp) => (n
        ? `⚔️ ${owner.name} ergueu o **Cavaleiro de Armadura Blindada** de areia, com ${hp} de vida e as lâminas de meia-lua em punho.`
        : `⚔️ A areia de ${owner.name} não encontrou espaço livre para formar o Cavaleiro de Armadura Blindada.`),
    },
    minLevel: 28, after: 'cavaleiro_de_armadura_pesada',
    // Rank II: o golem chega ao auge
    ranks: [
      { minLevel: 40, summon: {
        placed: true, count: 1, size: 3, hp: 120, armor: 0.35, damage: [15, 21], share: 0.6, cleave: true, label: 'Cavaleiro de Armadura Blindada', icon: 'cavaleiro_de_armadura_blindada.png', emoji: '⚔️', remains: 'areia',
        text: (owner, n, hp) => (n
          ? `⚔️ ${owner.name} ergueu o **Cavaleiro de Armadura Blindada** de areia, com ${hp} de vida e as lâminas de meia-lua em punho.`
          : `⚔️ A areia de ${owner.name} não encontrou espaço livre para formar o Cavaleiro de Armadura Blindada.`),
      } },
    ],
  },

  // ---- Grimório da Cerejeira (RARO) ----
  // Pétalas de cerejeira: lâminas finas que passam pelas brechas da defesa, uma tempestade que cega e esconde, uma nuvem
  // para voar pelo campo e clones de pétalas que enganam quem ataca. Escala de atributo da raridade (1,15x).
  // Árvore: Dança das Belas Lâminas de Cerejeira -> { Nuvem de Pétala de Cerejeira }, { Tempestade Mágica de Pétalas },
  //         { Meus Belos Clones }. A Dança é a raiz por ser a única que causa dano.
  // Enxame de pétalas cortantes de longo alcance: finas o bastante para passar pelas brechas da defesa
  danca_das_belas_laminas: {
    id: 'danca_das_belas_laminas', name: 'Dança das Belas Lâminas de Cerejeira', description: 'Lança um enxame de pétalas cortantes, tão finas e afiadas que passam por brechas pequenas nas defesas e atingem o oponente. Ataque de longo alcance: contra um Bloqueio, metade do que a defesa seguraria passa pelas brechas.', actionText: 'Dança das Belas Lâminas de Cerejeira', gif: 'cerejeira_danca_das_belas_laminas.gif', grimoire: 'cerejeira', magic: true, element: 'cerejeira',
    type: 'attack', range: 5, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 15, pierceBlock: 0.5,
    pierceText: '🌸 As pétalas finas passaram pelas brechas da defesa.',
    minLevel: 4, // raiz da árvore da Cerejeira
    // Rank II: mais pétalas, mais dano, e quase nada as segura
    ranks: [
      { minLevel: 18, damage: [12, 17], manaCost: 20, pierceBlock: 0.65 },
    ],
  },
  // Nuvem de pétalas fofas para se locomover rápido: ativa que dá casas extras de movimento por alguns turnos
  nuvem_de_petala: {
    id: 'nuvem_de_petala', name: 'Nuvem de Pétala de Cerejeira', description: 'Forma uma nuvem de pétalas de cerejeira fofas para se locomover rapidamente. Por 3 turnos, contando com o atual, você anda 2 casas a mais por turno. Não funciona imobilizado.', actionText: 'Nuvem de Pétala de Cerejeira', gif: 'cerejeira_nuvem_de_petala.gif', grimoire: 'cerejeira', magic: true,
    type: 'bonus', attribute: 'magiaCriacao', manaCost: 18, cooldown: 4,
    active: { emoji: '🌸', turns: 3, mods: { moveDelta: 2 } },
    minLevel: 8, after: 'danca_das_belas_laminas',
    // Rank II: a nuvem fica mais rápida
    ranks: [
      { minLevel: 28, active: { emoji: '🌸', turns: 3, mods: { moveDelta: 3 } } },
    ],
  },
  // Tempestade de pétalas em volta de você: os inimigos perdem a visão e a percepção de mana (Escuridão e Cegueira)
  tempestade_magica_de_petalas: {
    id: 'tempestade_magica_de_petalas', name: 'Tempestade Mágica de Pétalas de Cerejeira', description: 'Cobre a área com um enxame denso de pétalas que bloqueia a visão e a percepção de mana dos adversários, esconde você e seus aliados e desorienta os inimigos. Todos os inimigos na área ficam com Escuridão (só enxergam alvos a até 2 casas) e Cegueira (erram mais golpes).', actionText: 'Tempestade Mágica de Pétalas de Cerejeira', gif: 'cerejeira_tempestade_magica_de_petalas.gif', grimoire: 'cerejeira', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 31, cooldown: 5, area: { radius: 5 },
    applies: [{ effect: 'escuridao', turns: 2, to: 'enemy' }, { effect: 'cegueira', turns: 2, power: 0.25, to: 'enemy' }],
    minLevel: 12, after: 'danca_das_belas_laminas',
    // Rank II: a tempestade dura mais e desorienta mais
    ranks: [
      { minLevel: 38, applies: [{ effect: 'escuridao', turns: 3, to: 'enemy' }, { effect: 'cegueira', turns: 3, power: 0.35, to: 'enemy' }] },
    ],
  },
  // Clones de pétalas com o seu rosto: lutam um pouco, mas servem mesmo de isca (os golpes em você podem acertar um deles)
  meus_belos_clones: {
    id: 'meus_belos_clones', name: 'Meus Belos Clones', description: 'Cria vários clones de pétalas parecidos com você, tão realistas que enganam até Cavaleiros Mágicos experientes, e que voam sozinhos. Ação bônus que invoca 3 clones frágeis no mapa: enquanto existirem, cada ataque contra você pode acertar um deles no lugar (15% por clone, até 45%).', actionText: 'Meus Belos Clones', gif: 'cerejeira_meus_belos_clones.gif', grimoire: 'cerejeira', magic: true,
    type: 'bonus', manaCost: 29, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 3, hp: 5, damage: [1, 3], share: 0.1, decoy: 0.15, label: 'Clone de Pétalas', look: 'espelho', emoji: '🌸', remains: 'pétalas',
      text: (owner, n, hp) => (n
        ? `🌸 ${owner.name} criou **${n} clone(s) de pétalas** idênticos a si, com ${hp} de vida cada. Quem atacar pode acabar acertando um deles.`
        : `🌸 As pétalas de ${owner.name} não encontraram espaço livre para formar os clones.`),
    },
    minLevel: 18, after: 'danca_das_belas_laminas',
    // Rank II: um clone a mais e mais resistentes (com 4 clones a chance de enganar chega ao limite de 50%)
    ranks: [
      { minLevel: 42, summon: {
        count: 4, hp: 8, damage: [3, 5], share: 0.1, decoy: 0.15, label: 'Clone de Pétalas', look: 'espelho', emoji: '🌸', remains: 'pétalas',
        text: (owner, n, hp) => (n
          ? `🌸 ${owner.name} criou **${n} clone(s) de pétalas** idênticos a si, com ${hp} de vida cada. Quem atacar pode acabar acertando um deles.`
          : `🌸 As pétalas de ${owner.name} não encontraram espaço livre para formar os clones.`),
      } },
    ],
  },

  // ---- Grimório dos Fios (RARO) ----
  // Fios quase invisíveis que controlam o corpo do alvo, uma rede que prende vários, o gato Rouge que muda o destino
  // (esquiva que também protege aliados) e criações de fios que distraem: a Marionete Gigante e os Bonecos-isca.
  // Escala de atributo da raridade (1,15x).
  // Árvore: Boneca Dançante -> { Rede de Fios }, { Bonecos de Fios -> Marionete Gigante -> Fio Vermelho do Destino }.
  // O Rouge é a magia mais forte dos Fios: fica no fim da árvore, a mais cara (4 pontos).
  // Fios invisíveis prendem o alvo e controlam o corpo dele como uma marionete: curto alcance, difícil de esquivar
  boneca_dancante: {
    id: 'boneca_dancante', name: 'Boneca Dançante', description: 'Prende o alvo com fios praticamente invisíveis, que nem a mana detecta, e controla o corpo dele como uma marionete. Golpe de curto alcance, difícil de esquivar, que pode deixar o alvo Paralisado (o corpo não obedece: não se move nem reage).', actionText: 'Boneca Dançante', gif: 'fios_boneca_dancante.gif', grimoire: 'fios', magic: true, element: 'fios',
    type: 'attack', range: 2, damage: [8, 12], attribute: 'magiaRestricao', manaCost: 15, dodgePenalty: 0.2,
    applies: [{ effect: 'paralisado', turns: 1, chance: 0.5, to: 'enemy' }],
    minLevel: 4, // raiz da árvore dos Fios
    // Rank II: mais dano e os fios pegam o corpo com mais frequência
    ranks: [
      { minLevel: 16, damage: [11, 16], applies: [{ effect: 'paralisado', turns: 1, chance: 0.7, to: 'enemy' }] },
    ],
  },
  // Rede de fios lançada no alvo: prende ele e todo inimigo colado nele (área em volta do alvo, médio alcance)
  rede_de_fios: {
    id: 'rede_de_fios', name: 'Rede de Fios', description: 'Movimenta as mãos e libera vários fios que se entrelaçam numa grande rede, capaz de envolver e prender vários alvos numa área. O alvo e todos os inimigos colados nele ficam Presos (não se movem).', actionText: 'Rede de Fios', gif: 'fios_rede_de_fios.gif', grimoire: 'fios', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', usesAttack: true, manaCost: 22, cooldown: 4, targetRange: 4, area: { radius: 1, atTarget: true },
    applies: [{ effect: 'preso', turns: 2, to: 'enemy' }],
    minLevel: 8, after: 'boneca_dancante',
    // Rank II: rede maior, que segura por mais tempo
    ranks: [
      { minLevel: 22, area: { radius: 2, atTarget: true }, applies: [{ effect: 'preso', turns: 3, to: 'enemy' }] },
    ],
  },
  // O gato Rouge, feito de linhas vermelhas, muda o destino: esquiva que também salva aliados próximos, mais forte contra golpes fatais
  fio_vermelho_do_destino: {
    id: 'fio_vermelho_do_destino', name: 'Fio Vermelho do Destino — "Rouge"', description: 'Gera um gato de linhas vermelhas capaz de controlar o destino: ao tocar alguém com quem você tem laços, transforma um golpe certo num golpe que não acerta. Reação de esquiva que protege você ou um aliado a até 3 casas, e fica muito mais forte quando o golpe seria fatal.', actionText: 'Fio Vermelho do Destino — "Rouge"', gif: 'fios_fio_vermelho_do_destino.gif', grimoire: 'fios', magic: true,
    type: 'reaction', kind: 'dodge', requiresAttribute: 'destreza', chance: 0.45, manaCost: 22, cooldown: 3, emoji: '🐈', ignoresSpeed: true,
    guardsAllies: 3, fateBonus: 0.3,
    dodgeText: (reactor, defender, attacker, fatal) => (reactor === defender
      ? `🐈 Rouge tocou ${defender.name} e mudou o destino${fatal ? ' de um golpe fatal' : ''}: o ataque de ${attacker.name} não acertou!`
      : `🐈 Rouge, o gato de ${reactor.name}, tocou ${defender.name} e mudou o destino${fatal ? ' de um golpe fatal' : ''}: o ataque de ${attacker.name} não acertou!`),
    minLevel: 30, after: 'marionete_gigante',
    // Rank II: o gato muda o destino com mais facilidade
    ranks: [
      { minLevel: 42, chance: 0.55, fateBonus: 0.35 },
    ],
  },
  // Bonecos de fios que imitam pessoas e criaturas: iscas que atraem os ataques contra você ou qualquer aliado
  bonecos_de_fios: {
    id: 'bonecos_de_fios', name: 'Bonecos de Fios', description: 'Constrói com os fios bonecos de vários formatos, capazes de imitar criaturas ou pessoas, para confundir os adversários e atrair a atenção deles. Ação bônus que invoca 2 bonecos frágeis no mapa: enquanto existirem, cada ataque contra você ou um aliado pode acertar um deles no lugar (15% por boneco).', actionText: 'Bonecos de Fios', gif: 'fios_bonecos_de_fios.gif', grimoire: 'fios', magic: true,
    type: 'bonus', manaCost: 25, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 2, hp: 7, damage: [1, 3], share: 0.1, decoy: 0.15, decoyTeam: true, label: 'Boneco de Fios', icon: 'boneco_de_fios.png', emoji: '🪆', remains: 'fios soltos',
      text: (owner, n, hp) => (n
        ? `🪆 ${owner.name} costurou **${n} Boneco(s) de Fios**, com ${hp} de vida cada. Eles distraem os inimigos e atraem os golpes para si.`
        : `🪆 Os fios de ${owner.name} não encontraram espaço livre para formar os bonecos.`),
    },
    minLevel: 12, after: 'boneca_dancante',
    // Rank II: um boneco a mais e mais resistentes
    ranks: [
      { minLevel: 26, summon: {
        count: 3, hp: 9, damage: [2, 4], share: 0.1, decoy: 0.15, decoyTeam: true, label: 'Boneco de Fios', icon: 'boneco_de_fios.png', emoji: '🪆', remains: 'fios soltos',
        text: (owner, n, hp) => (n
          ? `🪆 ${owner.name} costurou **${n} Boneco(s) de Fios**, com ${hp} de vida cada. Eles distraem os inimigos e atraem os golpes para si.`
          : `🪆 Os fios de ${owner.name} não encontraram espaço livre para formar os bonecos.`),
      } },
    ],
  },
  // Marionete humanoide enorme (3×3): intimida e distrai vários inimigos (o golpe pega todos colados e os deixa com Cegueira)
  marionete_gigante: {
    id: 'marionete_gigante', name: 'Marionete Gigante', description: 'Reúne e entrelaça uma grande quantidade de fios numa enorme marionete humanoide, movida pelos fios, que intimida e distrai vários inimigos. Ação bônus que invoca a marionete (ocupa 3×3 casas): o golpe dela acerta todos os inimigos colados nela e os deixa com Cegueira (erram mais golpes).', actionText: 'Marionete Gigante', gif: 'fios_marionete_gigante.gif', grimoire: 'fios', magic: true,
    type: 'bonus', manaCost: 42, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 1, size: 3, hp: 70, damage: [5, 8], share: 0.4, cleave: true, label: 'Marionete Gigante', icon: 'marionete_gigante.png', emoji: '🎎', remains: 'fios soltos',
      applies: [{ effect: 'cegueira', turns: 1, power: 0.25, to: 'enemy' }],
      text: (owner, n, hp) => (n
        ? `🎎 ${owner.name} ergueu uma **Marionete Gigante** de fios, com ${hp} de vida. Ela intimida e distrai todos os inimigos por perto.`
        : `🎎 Os fios de ${owner.name} não encontraram espaço livre para formar a Marionete Gigante.`),
    },
    minLevel: 22, after: 'bonecos_de_fios',
    // Rank II: marionete maior e mais intimidadora
    ranks: [
      { minLevel: 34, summon: {
        count: 1, size: 3, hp: 95, damage: [7, 11], share: 0.4, cleave: true, label: 'Marionete Gigante', icon: 'marionete_gigante.png', emoji: '🎎', remains: 'fios soltos',
        applies: [{ effect: 'cegueira', turns: 2, power: 0.3, to: 'enemy' }],
        text: (owner, n, hp) => (n
          ? `🎎 ${owner.name} ergueu uma **Marionete Gigante** de fios, com ${hp} de vida. Ela intimida e distrai todos os inimigos por perto.`
          : `🎎 Os fios de ${owner.name} não encontraram espaço livre para formar a Marionete Gigante.`),
      } },
    ],
  },

  // ---- Grimório do Relâmpago (RARO) ----
  // Dois caminhos: o das Luvas e Botas (velocidade, golpes corpo a corpo com embalo, a forma de Fera da Batalha e o Ceranos,
  // que exige as Botas) e o do grimório (raios de longe cada vez mais fortes, até a Apocalypra Astrauza, que gasta vida).
  // Elemento `relampago`: quem está Encharcado leva mais dano. Escala de atributo da raridade (1,15x).
  // Sem ranks: com tantas magias, a progressão é a própria árvore, da mais fraca para a mais forte.
  // Árvore: Destruição do Relâmpago -> { Botas Sagradas -> { Demônio do Trovão -> Fera da Batalha Relâmpago }, { Ceranos } },
  //         { Salim Crescente -> Navio de Batalha da Fênix do Trovão -> Tenjiolia -> Irial Astrauza -> Apocalypra Astrauza }.
  // Esfera de raio lançada da ponta dos dedos, que explode ao tocar: média distância, barata (dá para lançar várias), pode queimar
  destruicao_do_relampago: {
    id: 'destruicao_do_relampago', name: 'Destruição do Relâmpago', description: 'Com as Luvas, concentra o raio na ponta dos dedos e lança uma esfera que explode ao tocar, dando choque e queimando; dá para lançar várias seguidas. Ataque de média distância, barato, que pode deixar o alvo com Queimadura.', actionText: 'Destruição do Relâmpago', gif: 'relampago_destruicao_do_relampago.gif', grimoire: 'relampago', magic: true, element: 'relampago',
    type: 'attack', range: 4, damage: [8, 12], attribute: 'magiaMaldicao', manaCost: 13,
    applies: [{ effect: 'queimadura', turns: 2, chance: 0.4, to: 'enemy' }],
    minLevel: 4, // raiz da árvore do Relâmpago
  },
  // Botas de raio: ativa de velocidade (casas extras já no turno atual), esquiva melhor e chutes reforçados
  botas_sagradas_do_relampago: {
    id: 'botas_sagradas_do_relampago', name: 'Botas Sagradas do Relâmpago', description: 'Calça botas de raio que aumentam o salto e a velocidade, deixam correr pela parede e reforçam os chutes. Por 3 turnos, contando com o atual, você anda 2 casas a mais, esquiva melhor e bate mais forte. O Ceranos só funciona com as Botas ativas. Não funciona imobilizado.', actionText: 'Botas Sagradas do Relâmpago', gif: 'relampago_botas_sagradas.gif', grimoire: 'relampago', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 20, cooldown: 4,
    active: { emoji: '👢', turns: 3, mods: { moveDelta: 2, dodgeDelta: 0.1, damagePct: 0.08 } },
    minLevel: 8, after: 'destruicao_do_relampago',
  },
  // Mãos e pés revestidos de raio, ricocheteando pelo lugar: quanto mais você andou no turno, mais forte o golpe
  demonio_do_trovao: {
    id: 'demonio_do_trovao', name: 'Demônio do Trovão', description: 'Reveste mãos e pés de raio e usa a velocidade para atacar ricocheteando pelo lugar; o embalo aumenta a força do golpe. Ataque de médio alcance, difícil de esquivar: cada casa que você andou neste turno soma +2 de dano (até +10).', actionText: 'Demônio do Trovão', gif: 'relampago_demonio_do_trovao.gif', grimoire: 'relampago', magic: true, element: 'relampago',
    type: 'attack', range: 3, damage: [9, 13], attribute: 'magiaAtaque', manaCost: 18, cooldown: 2, dodgePenalty: 0.15,
    momentum: 0.06, momentumCap: 0.3,
    minLevel: 12, after: 'botas_sagradas_do_relampago',
  },
  // Vira um raio disparado contra o alvo, com Botas e Luvas: longo alcance, atravessa defesas, muita mana; exige as Botas ativas
  ceranos: {
    id: 'ceranos', name: 'Ceranos', description: 'Com Botas e Luvas, cria cinco camadas de círculos de mana sob os pés e vira um raio disparado contra o alvo, atravessando defesas reforçadas. Ataque de longo alcance que ignora o Bloqueio e é difícil de esquivar, mas gasta muita mana e só funciona com as Botas Sagradas do Relâmpago ativas.', actionText: 'Ceranos', gif: 'relampago_ceranos.gif', grimoire: 'relampago', magic: true, element: 'relampago',
    type: 'attack', range: 5, damage: [16, 22], attribute: 'magiaAtaque', manaCost: 32, cooldown: 3, ignoreBlock: true, dodgePenalty: 0.2,
    requiresActive: 'botas_sagradas_do_relampago',
    minLevel: 24, after: 'botas_sagradas_do_relampago',
  },
  // Forma de Fera da Batalha: o corpo inteiro coberto de relâmpago, velocidade do raio e golpes que cortam
  fera_da_batalha_relampago: {
    id: 'fera_da_batalha_relampago', name: 'Fera da Batalha Relâmpago', description: 'Pega emprestada uma grande quantidade de mana natural e cobre o corpo inteiro de relâmpago: botas até as coxas, mãos com garras, chifres, cauda de raio e oito esferas flutuando nas costas. Nessa forma você se move na velocidade do relâmpago e seus golpes cortam até demônios. Por 3 turnos, contando com o atual: +3 casas, esquiva bem melhor e bate muito mais forte. Não funciona imobilizado.', actionText: 'Fera da Batalha Relâmpago', gif: 'relampago_fera_da_batalha.gif', grimoire: 'relampago', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 39, cooldown: 6,
    active: { emoji: '🐉', turns: 3, mods: { moveDelta: 3, dodgeDelta: 0.2, damagePct: 0.25 } },
    minLevel: 32, after: 'demonio_do_trovao',
  },
  // Relâmpago da palma da mão, incrivelmente rápido e que muda de direção para perseguir o alvo: longo alcance, quase impossível de esquivar
  tenjiolia: {
    id: 'tenjiolia', name: 'Tenjiolia', description: 'Estende a mão direita e libera um relâmpago da palma, incrivelmente rápido, que pode mudar de direção e perseguir o alvo. Ataque de longo alcance, forte e muito difícil de esquivar.', actionText: 'Tenjiolia', gif: 'relampago_tenjiolia.gif', grimoire: 'relampago', magic: true, element: 'relampago',
    type: 'attack', range: 5, damage: [15, 20], attribute: 'magiaAtaque', manaCost: 28, cooldown: 2, dodgePenalty: 0.4,
    minLevel: 22, after: 'navio_da_fenix_do_trovao',
  },
  // Grande bola de raios lançada com um gesto: média distância, e as faíscas atingem quem está perto do alvo
  salim_crescente: {
    id: 'salim_crescente', name: 'Salim Crescente do Deus dos Raios', description: 'Cria uma grande bola de raios à sua frente e, com um movimento da mão, a direciona ao adversário; as faíscas são vistas de longe. Ataque de média distância cujas faíscas também atingem quem estiver colado no alvo.', actionText: 'Salim Crescente do Deus dos Raios', gif: 'relampago_salim_crescente.gif', grimoire: 'relampago', magic: true, element: 'relampago',
    type: 'attack', range: 4, damage: [10, 14], attribute: 'magiaAtaque', manaCost: 22, cooldown: 2, splash: { radius: 1, share: 0.4 },
    minLevel: 10, after: 'destruicao_do_relampago',
  },
  // Círculo mágico no céu junta nuvens de tempestade e um grande relâmpago cai sobre o alvo: pode deixar Paralisado
  irial_astrauza: {
    id: 'irial_astrauza', name: 'Irial Astrauza', description: 'Ergue a mão e desenha um círculo mágico no céu; nuvens de tempestade se juntam em volta dele, concentram mana natural e um grande relâmpago cai sobre o alvo. Ataque de médio alcance, forte, que pode deixar o alvo Paralisado (não se move nem reage).', actionText: 'Irial Astrauza', gif: 'relampago_irial_astrauza.gif', grimoire: 'relampago', magic: true, element: 'relampago',
    type: 'attack', range: 4, damage: [19, 27], attribute: 'magiaRestricao', manaCost: 37, cooldown: 3,
    applies: [{ effect: 'paralisado', turns: 1, chance: 0.4, to: 'enemy' }],
    minLevel: 30, after: 'tenjiolia',
  },
  // Arco de raio com seis flechas grandes: longo alcance, atravessa barreiras (ignora o Bloqueio)
  navio_da_fenix_do_trovao: {
    id: 'navio_da_fenix_do_trovao', name: 'Navio de Batalha da Fênix do Trovão', description: 'Estende o braço direito e cria um grande arco de raio com seis flechas enormes, fortes o bastante para atravessar uma barreira mantida por cinquenta homens. Ataque de longo alcance que ignora o Bloqueio.', actionText: 'Navio de Batalha da Fênix do Trovão', gif: 'relampago_navio_da_fenix_do_trovao.gif', grimoire: 'relampago', magic: true, element: 'relampago',
    type: 'attack', range: 5, damage: [13, 18], attribute: 'magiaAtaque', manaCost: 27, cooldown: 3, ignoreBlock: true,
    minLevel: 16, after: 'salim_crescente',
  },
  // O raio supremo: matrizes de mana natural convertem a força vital em magia. Golpe mais forte do Relâmpago, mas custa vida
  apocalypra_astrauza: {
    id: 'apocalypra_astrauza', name: 'Apocalypra Astrauza', description: 'Forma várias matrizes de mana natural em volta da mão direita, que concentram mana e convertem a própria força vital em magia, e as libera num feixe de raios capaz de dominar o Mundo em Decadência e desintegrar um demônio; o corpo de quem usa fica carbonizado. O golpe mais forte do Relâmpago: longo alcance, ignora o Bloqueio e as defesas da Escuridão, mas consome 25% da sua vida máxima.', actionText: 'Apocalypra Astrauza', gif: 'relampago_apocalypra_astrauza.gif', grimoire: 'relampago', magic: true, element: 'relampago',
    type: 'attack', range: 5, damage: [30, 40], attribute: 'magiaAtaque', manaCost: 56, cooldown: 6, ignoreBlock: true, piercesDarkness: true,
    hpCost: 0.25,
    hpCostText: me => `🔥 As matrizes converteram a força vital de ${me.name} em magia: o corpo começa a carbonizar.`,
    minLevel: 40, after: 'irial_astrauza',
  },

  // ---- Grimório da Pedra (COMUM) ----
  // Rochas arremessadas de longe, muralhas e braçadeiras que seguram golpes, e manoplas e machado de pedra para o corpo a corpo.
  // Escala de atributo da raridade (1x). Só a raiz tem rank: com 7 magias, a árvore cresce pela escalada entre elas.
  // Árvore: Rocha Sólida -> { Chuva de Pedras -> Rocha Esmagada Teleguiada }, { Parede de Rochas -> Braçadeiras de Pedra },
  //         { Manopla de Pedra -> Machado de Pedra }.
  // Pedra grande que flutua acima da mão e é jogada no alvo: médio alcance, barata
  rocha_solida: {
    id: 'rocha_solida', name: 'Rocha Sólida', description: 'Constrói uma pedra grande que flutua acima da mão e a joga no alvo. Ataque de médio alcance, simples e barato.', actionText: 'Rocha Sólida', gif: 'pedra_rocha_solida.gif', grimoire: 'pedra', magic: true, element: 'pedra',
    type: 'attack', range: 4, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 11,
    minLevel: 4, // raiz da árvore da Pedra
    // Rank II: pedra maior, mais dano
    ranks: [
      { minLevel: 20, damage: [12, 17] },
    ],
  },
  // Vários pedaços de pedra lançados no alvo: médio alcance, e as pedras atingem também quem está colado nele
  chuva_de_pedras: {
    id: 'chuva_de_pedras', name: 'Chuva de Pedras', description: 'Estende as mãos e manifesta vários pedaços de pedra no ar ao redor, que são lançados no alvo. Ataque de médio alcance cujas pedras também atingem quem estiver colado no alvo.', actionText: 'Chuva de Pedras', gif: 'pedra_chuva_de_pedras.gif', grimoire: 'pedra', magic: true, element: 'pedra',
    type: 'attack', range: 4, damage: [10, 14], attribute: 'magiaAtaque', manaCost: 18, cooldown: 2, splash: { radius: 1, share: 0.5 },
    minLevel: 10, after: 'rocha_solida',
  },
  // Pedra gigante arredondada que persegue o alvo; depois de acertar, fica como escudo contra magias até o seu próximo turno
  rocha_esmagada_teleguiada: {
    id: 'rocha_esmagada_teleguiada', name: 'Rocha Esmagada Teleguiada', description: 'Gera uma pedra gigante arredondada e a lança no alvo; pelo tamanho e pela robustez, ela também serve de defesa contra feitiços. Ataque de médio alcance, difícil de esquivar e forte. Se acertar, a pedra fica com você e reduz em 25% o dano de magias que você sofrer até o fim do seu próximo turno.', actionText: 'Rocha Esmagada Teleguiada', gif: 'pedra_rocha_esmagada_teleguiada.gif', grimoire: 'pedra', magic: true, element: 'pedra',
    type: 'attack', range: 4, damage: [17, 23], attribute: 'magiaAtaque', manaCost: 31, cooldown: 3, dodgePenalty: 0.2,
    active: { name: 'Escudo de Rocha', emoji: '🪨', turns: 2, mods: { magicResist: 0.25 } },
    minLevel: 28, after: 'chuva_de_pedras',
  },
  // Rochas pontiagudas que brotam do chão: segura o golpe e fere quem atacou
  parede_de_rochas: {
    id: 'parede_de_rochas', name: 'Parede de Rochas', description: 'Ativa uma formação mágica no solo e faz emergir uma estrutura de rochas pontiagudas, que bloqueia a passagem e atinge quem estiver no caminho. Reação que absorve parte do golpe e fere quem atacou.', actionText: 'Parede de Rochas', gif: 'pedra_parede_de_rochas.gif', grimoire: 'pedra', magic: true,
    type: 'reaction', kind: 'block', absorb: [6, 9], attribute: 'magiaDefesa', manaCost: 15, emoji: '🪨',
    thorns: [2, 4],
    thornsText: (attacker, hurt) => `🪨 As rochas pontiagudas atingiram ${attacker.name} (**${hurt}** de dano).`,
    minLevel: 8, after: 'rocha_solida',
  },
  // Braços cruzados com as manoplas de rocha unidas: a defesa mais resistente da Pedra, contra golpes físicos e mágicos
  bracadeiras_de_pedra: {
    id: 'bracadeiras_de_pedra', name: 'Braçadeiras de Pedra', description: 'Forma uma espessa camada de rocha nos braços e, ao cruzá-los à frente do corpo, une as estruturas numa barreira extremamente resistente, que suporta impactos poderosos e bloqueia ataques físicos e mágicos. Reação de bloqueio que absorve muito dano.', actionText: 'Braçadeiras de Pedra', gif: 'pedra_bracadeiras_de_pedra.gif', grimoire: 'pedra', magic: true,
    type: 'reaction', kind: 'block', absorb: [13, 19], attribute: 'magiaDefesa', manaCost: 24, cooldown: 2, emoji: '💪',
    minLevel: 24, after: 'parede_de_rochas',
  },
  // Manoplas de rocha nos punhos: socos fortes de curto alcance que quebram defesas (o Bloqueio segura bem menos)
  manopla_de_pedra: {
    id: 'manopla_de_pedra', name: 'Manopla de Pedra', description: 'Molda uma espessa camada de rocha em volta dos punhos, formando grandes manoplas que aumentam o impacto dos golpes e quebram defesas físicas. Soco de curto alcance, forte: contra um Bloqueio, a defesa segura só metade do normal.', actionText: 'Manopla de Pedra', gif: 'pedra_manopla_de_pedra.gif', grimoire: 'pedra', magic: true, element: 'pedra',
    type: 'attack', range: 1, damage: [13, 17], attribute: 'magiaAtaque', manaCost: 18, pierceBlock: 0.5,
    pierceText: '💥 O soco de pedra quebrou parte da defesa.',
    minLevel: 14, after: 'rocha_solida',
  },
  // Grande machado de pedra: o golpe mais forte da Pedra, de curto alcance
  machado_de_pedra: {
    id: 'machado_de_pedra', name: 'Machado de Pedra', description: 'Molda e une várias rochas num grande machado de lâmina espessa e resistente, que usa o próprio peso para golpes devastadores. O golpe mais forte da Pedra: curto alcance, muito dano, e o Bloqueio segura só metade do normal.', actionText: 'Machado de Pedra', gif: 'pedra_machado_de_pedra.gif', grimoire: 'pedra', magic: true, element: 'pedra',
    type: 'attack', range: 1, damage: [26, 35], attribute: 'magiaAtaque', manaCost: 37, cooldown: 3, pierceBlock: 0.5,
    pierceText: '🪓 O peso do machado esmagou parte da defesa.',
    minLevel: 42, after: 'manopla_de_pedra',
  },

  // ---- Grimório da Corrente (COMUM) ----
  // Correntes de ferro que perseguem, perfuram e arremessam o alvo, pesos que quebram defesas, barreiras de correntes e a
  // Formação Constritora, que imobiliza e sela a magia do alvo. Escala de atributo da raridade (1x).
  // Só a raiz tem rank: com 7 magias, a árvore cresce pela escalada entre elas.
  // Árvore: Corrente de Escorpião -> { Dança da Víbora Impiedosa -> Formação Mágica da Corrente de Ferro Constritora },
  //         { Corrente Pesada -> Defesa de Corrente Pesada }, { Fortaleza de Correntes -> Contra-ataque Automático de Correntes }.
  // Corrente ponderada que se estende e persegue o alvo: longo alcance, difícil de esquivar e passa um pouco das defesas
  corrente_de_escorpiao: {
    id: 'corrente_de_escorpiao', name: 'Corrente de Escorpião', description: 'Cria uma corrente ponderada que se estende a qualquer comprimento e persegue o alvo, forte o bastante para romper vários espelhos sem perder velocidade. Ataque de longo alcance, barato, difícil de esquivar e que passa um pouco pelas defesas.', actionText: 'Corrente de Escorpião', gif: 'corrente_corrente_de_escorpiao.gif', grimoire: 'corrente', magic: true, element: 'corrente',
    type: 'attack', range: 5, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 11, dodgePenalty: 0.15, pierceBlock: 0.25,
    pierceText: '⛓️ A corrente rompeu parte da defesa sem perder velocidade.',
    minLevel: 4, // raiz da árvore da Corrente
    // Rank II: corrente mais pesada, mais dano
    ranks: [
      { minLevel: 24, damage: [14, 19] },
    ],
  },
  // Várias correntes perfuram o alvo de todas as direções e o arremessam longe
  danca_da_vibora_impiedosa: {
    id: 'danca_da_vibora_impiedosa', name: 'Dança da Víbora Impiedosa', description: 'Cria várias correntes manipuladas à vontade e as arremessa no alvo, perfurando-o em várias direções ao mesmo tempo; no fim, as correntes o arremessam contra o chão ou uma parede. Ataque de longo alcance que deixa o alvo Sangrando e o empurra 2 casas.', actionText: 'Dança da Víbora Impiedosa', gif: 'corrente_danca_da_vibora_impiedosa.gif', grimoire: 'corrente', magic: true, element: 'corrente',
    type: 'attack', range: 5, damage: [14, 19], attribute: 'magiaMaldicao', manaCost: 23, cooldown: 2, push: 2,
    applies: [{ effect: 'sangramento', turns: 3, stacks: 2, to: 'enemy' }],
    minLevel: 16, after: 'corrente_de_escorpiao',
  },
  // Correntes que envolvem e cravam o alvo no chão: imobiliza, sela a magia dele e revela quanta mana ele tem
  formacao_corrente_constritora: {
    id: 'formacao_corrente_constritora', name: 'Formação Mágica da Corrente de Ferro Constritora', description: 'Cria várias correntes que envolvem o alvo pelo tronco ou pelo corpo inteiro e crava as pontas de flecha no chão, mantendo-o no lugar. Quem prende sente a magia do aprisionado, e as correntes o impedem de usar qualquer feitiço, por mais poder mágico que ele tenha. Longo alcance, pouco dano: deixa o alvo Imobilizado e Selado (sem magias) e mostra a mana dele.', actionText: 'Formação Mágica da Corrente de Ferro Constritora', gif: 'corrente_formacao_constritora.gif', grimoire: 'corrente', magic: true, element: 'corrente',
    type: 'attack', range: 5, damage: [9, 14], attribute: 'magiaRestricao', manaCost: 39, cooldown: 4,
    applies: [{ effect: 'imobilizado', turns: 2, to: 'enemy' }, { effect: 'selado', turns: 2, to: 'enemy' }],
    senseText: (me, foe) => (foe.mana > 0
      ? `🔗 ${me.name} sentiu a magia de ${foe.name} pelas correntes: **${foe.mana}/${foe.maxMana}** de mana.`
      : `🔗 ${me.name} sentiu pelas correntes que ${foe.name} não tem magia nenhuma.`),
    cost: 4, // a magia mais forte da Corrente é a mais cara da árvore
    minLevel: 42, after: 'danca_da_vibora_impiedosa',
  },
  // Corrente com um grande peso esférico: médio alcance, forte e quebra defesas
  corrente_pesada: {
    id: 'corrente_pesada', name: 'Corrente Pesada', description: 'Cria uma corrente com um grande peso esférico, denso o bastante para quebrar rochas. Ataque de médio alcance, forte, que esmaga as defesas: o Bloqueio segura bem menos.', actionText: 'Corrente Pesada', gif: 'corrente_corrente_pesada.gif', grimoire: 'corrente', magic: true, element: 'corrente',
    type: 'attack', range: 3, damage: [13, 18], attribute: 'magiaAtaque', manaCost: 19, cooldown: 2, pierceBlock: 0.4,
    pierceText: '🪨 O peso esmagou parte da defesa.',
    minLevel: 12, after: 'corrente_de_escorpiao',
  },
  // A esfera da Corrente Pesada vira escudo: a defesa mais resistente da Corrente, ainda melhor contra golpes físicos
  defesa_de_corrente_pesada: {
    id: 'defesa_de_corrente_pesada', name: 'Defesa de Corrente Pesada', description: 'Invoca uma enorme esfera metálica presa a uma corrente e a posiciona à frente como escudo. Pela densidade, ela intercepta ataques físicos e bloqueia magias. Reação de bloqueio que absorve muito dano, ainda mais contra golpes físicos.', actionText: 'Defesa de Corrente Pesada', gif: 'corrente_defesa_de_corrente_pesada.gif', grimoire: 'corrente', magic: true,
    type: 'reaction', kind: 'block', absorb: [14, 20], attribute: 'magiaDefesa', manaCost: 26, cooldown: 2, emoji: '⚫', physicalBonus: 1.2,
    minLevel: 28, after: 'corrente_pesada',
  },
  // Correntes entrelaçadas numa barreira à frente: segura golpes físicos e mágicos
  fortaleza_de_correntes: {
    id: 'fortaleza_de_correntes', name: 'Fortaleza de Correntes', description: 'Manifesta muitas correntes de ferro que se entrelaçam rapidamente numa barreira física resistente à sua frente, capaz de bloquear golpes físicos e interceptar magias. Reação de bloqueio que absorve parte do golpe.', actionText: 'Fortaleza de Correntes', gif: 'corrente_fortaleza_de_correntes.gif', grimoire: 'corrente', magic: true,
    type: 'reaction', kind: 'block', absorb: [7, 11], attribute: 'magiaDefesa', manaCost: 15, emoji: '⛓️',
    minLevel: 8, after: 'corrente_de_escorpiao',
  },
  // Correntes sempre girando em volta: avançam sozinhas contra a magia que vem e chicoteiam quem a lançou, de longe
  contra_ataque_automatico_de_correntes: {
    id: 'contra_ataque_automatico_de_correntes', name: 'Contra-ataque Automático de Correntes', description: 'Manifesta correntes de ferro em movimento constante ao seu redor. Quando uma magia ofensiva se aproxima, elas avançam sozinhas para interceptá-la e neutralizá-la antes que chegue, e ainda atingem quem a lançou. Reação só contra magia: absorve muito dano e fere o conjurador, esteja ele longe ou perto.', actionText: 'Contra-ataque Automático de Correntes', gif: 'corrente_contra_ataque_automatico.gif', grimoire: 'corrente', magic: true,
    type: 'reaction', kind: 'block', onlyVsMagic: true, absorb: [13, 20], attribute: 'magiaDefesa', manaCost: 26, cooldown: 2, emoji: '⛓️', magicBonus: 1.25,
    thorns: [3, 6],
    thornsText: (attacker, hurt) => `⛓️ As correntes avançaram até ${attacker.name} e o atingiram (**${hurt}** de dano).`,
    minLevel: 32, after: 'fortaleza_de_correntes',
  },


  // ---- Grimório da Névoa (COMUM) ----
  // Teias e mãos de névoa que prendem e selam, projéteis de água condensada, um redemoinho que faz o atacante se perder,
  // ilusões que servem de isca e clones sólidos que lutam. Escala de atributo da raridade (1x).
  // Com 6 magias, ganha ranks nas magias do começo e do meio (9 nós).
  // Árvore: Teia de Aranha das Brumas -> { Projéteis de Água Condensada }, { Redemoinho de Bruma Ilusória -> Ilusões de Névoa },
  //         { Mãos Espectrais Seladoras -> Clones Sólidos de Brumas }.
  // Fio de névoa em forma de teia lançado no alvo: médio alcance, barato, prende o alvo
  teia_de_aranha_das_brumas: {
    id: 'teia_de_aranha_das_brumas', name: 'Teia de Aranha das Brumas', description: 'Lança no alvo um fio de névoa em forma de teia, que o captura e restringe. Ataque de médio alcance, barato, que deixa o alvo Preso.', actionText: 'Teia de Aranha das Brumas', gif: 'nevoa_teia_de_aranha_das_brumas.gif', grimoire: 'nevoa', magic: true, element: 'nevoa',
    type: 'attack', range: 3, damage: [7, 11], attribute: 'magiaRestricao', manaCost: 11,
    applies: [{ effect: 'preso', turns: 1, to: 'enemy' }],
    minLevel: 4, // raiz da árvore da Névoa
    // Rank II: teia mais grossa, mais dano e prende por mais tempo
    ranks: [
      { minLevel: 18, damage: [11, 16], applies: [{ effect: 'preso', turns: 2, to: 'enemy' }] },
    ],
  },
  // Névoa comprimida em projéteis de água em alta velocidade: longo alcance, passa pelas defesas e encharca
  projeteis_de_agua_condensada: {
    id: 'projeteis_de_agua_condensada', name: 'Projéteis de Água Condensada', description: 'Concentra e comprime a névoa ao redor em pequenos projéteis de água altamente condensada e os dispara em alta velocidade, usando a pressão do impacto para danificar defesas e estruturas mágicas. Ataque de longo alcance que passa pelas defesas e deixa o alvo Encharcado.', actionText: 'Projéteis de Água Condensada', gif: 'nevoa_projeteis_de_agua_condensada.gif', grimoire: 'nevoa', magic: true, element: 'agua',
    type: 'attack', range: 5, damage: [9, 13], attribute: 'magiaAtaque', manaCost: 15, pierceBlock: 0.3,
    pierceText: '💧 A pressão da água rachou parte da defesa.',
    applies: [{ effect: 'encharcado', turns: 2, to: 'enemy' }],
    minLevel: 8, after: 'teia_de_aranha_das_brumas',
    // Rank II: mais projéteis, mais dano
    ranks: [
      { minLevel: 28, damage: [15, 22] },
    ],
  },
  // Véu de névoa que envolve quem atacou: você some no meio dela e o atacante fica perdido, errando os golpes
  redemoinho_de_bruma_ilusoria: {
    id: 'redemoinho_de_bruma_ilusoria', name: 'Redemoinho de Bruma Ilusória', description: 'Levanta as mãos em direção ao atacante e gera um véu de névoa que o envolve, fazendo-o se perder e vagar sem rumo dentro dela. Reação de esquiva; se der certo, quem atacou fica com Cegueira e Lentidão, perdido na névoa.', actionText: 'Redemoinho de Bruma Ilusória', gif: 'nevoa_redemoinho_de_bruma_ilusoria.gif', grimoire: 'nevoa', magic: true,
    type: 'reaction', kind: 'dodge', requiresAttribute: 'destreza', chance: 0.5, manaCost: 15, cooldown: 2, emoji: '🌫️',
    applies: [{ effect: 'cegueira', turns: 2, power: 0.3, to: 'enemy' }, { effect: 'lentidao', turns: 2, to: 'enemy' }],
    dodgeText: (me, defender, attacker) => `🌫️ ${me.name} sumiu num redemoinho de névoa: ${attacker.name} errou o golpe e ficou perdido na bruma.`,
    minLevel: 12, after: 'teia_de_aranha_das_brumas',
  },
  // Imagens falsas de si mesmo na névoa: não atacam, mas cada golpe em você pode acertar uma delas (e ela se desfaz)
  ilusoes_de_nevoa: {
    id: 'ilusoes_de_nevoa', name: 'Ilusões de Névoa', description: 'Espalha uma densa camada de névoa e cria imagens falsas de si mesmo, trocando de lugar com elas para esconder onde está de verdade. Ação bônus que cria 2 ilusões: elas não atacam, mas cada ataque contra você pode acertar uma delas no lugar (25% por ilusão, até 50%); atingida, a ilusão se desfaz.', actionText: 'Ilusões de Névoa', gif: 'nevoa_ilusoes_de_nevoa.gif', grimoire: 'nevoa', magic: true,
    type: 'bonus', manaCost: 18, cooldown: 4, attribute: 'magiaCriacao',
    summon: {
      count: 2, hp: 1, damage: [0, 0], share: 0, decoy: 0.25, idle: true, label: 'Ilusão de Névoa', look: 'espelho', emoji: '🌫️', remains: 'névoa',
      text: (owner, n) => (n
        ? `🌫️ ${owner.name} espalhou a névoa e criou **${n} ilusão(ões)** de si mesmo. Quem atacar pode acabar acertando uma imagem falsa.`
        : `🌫️ A névoa de ${owner.name} não encontrou espaço livre para formar as ilusões.`),
    },
    minLevel: 24, after: 'redemoinho_de_bruma_ilusoria',
  },
  // Névoa espessa moldada em mãos com garras: agarram o alvo e quem está colado nele, e selam a magia deles
  maos_espectrais_seladoras: {
    id: 'maos_espectrais_seladoras', name: 'Mãos Espectrais Seladoras', description: 'Cobre a área com uma névoa espessa e a molda em várias mãos com garras, que agarram e atacam o alvo. Ataque de médio alcance que também pega quem estiver colado no alvo e deixa todos eles Selados (sem magias) no próximo turno.', actionText: 'Mãos Espectrais Seladoras', gif: 'nevoa_maos_espectrais_seladoras.gif', grimoire: 'nevoa', magic: true, element: 'nevoa',
    type: 'attack', range: 3, damage: [12, 17], attribute: 'magiaRestricao', manaCost: 24, cooldown: 3, splash: { radius: 1, share: 0.5 }, splashApplies: true,
    applies: [{ effect: 'selado', turns: 1, to: 'enemy' }],
    minLevel: 18, after: 'teia_de_aranha_das_brumas',
    // Rank II: mãos maiores, mais dano
    ranks: [
      { minLevel: 42, damage: [20, 27] },
    ],
  },
  // Clones sólidos de névoa, com o seu equipamento: lutam ao seu lado, atacam vários alvos e servem de escudo
  clones_solidos_de_brumas: {
    id: 'clones_solidos_de_brumas', name: 'Clones Sólidos de Brumas', description: 'Gera clones sólidos de si mesmo, com todo o equipamento, que imitam os seus movimentos e servem de estrutura física para atacar ou defender. Ação bônus que invoca 2 clones resistentes: eles lutam ao seu lado, atacando os inimigos, e cada ataque contra você pode acertar um deles no lugar (10% por clone).', actionText: 'Clones Sólidos de Brumas', gif: 'nevoa_clones_solidos_de_brumas.gif', grimoire: 'nevoa', magic: true,
    type: 'bonus', manaCost: 36, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 2, hp: 18, damage: [4, 8], share: 0.2, decoy: 0.1, label: 'Clone de Brumas', look: 'espelho', emoji: '🌫️', remains: 'névoa',
      text: (owner, n, hp) => (n
        ? `🌫️ ${owner.name} gerou **${n} clone(s) sólido(s) de brumas**, com ${hp} de vida cada, prontos para lutar.`
        : `🌫️ A névoa de ${owner.name} não encontrou espaço livre para formar os clones.`),
    },
    minLevel: 36, after: 'maos_espectrais_seladoras',
  },

  // ---- Grimório da Fumaça (COMUM) ----
  // Rajadas que empurram, prisões de fumaça sólida que imobilizam e sufocam, a fumaça venenosa e quase invisível do Jardim,
  // esquiva virando fumaça, a Locomotiva para correr e a fumaça grossa que esconde o grupo. Escala de atributo da raridade (1x).
  // Sem ranks: com 8 magias, a árvore cresce pela escalada entre elas.
  // Árvore: Rajada de Fumaça -> { Prisão Incapacitante -> Prisão do Rei Caído -> Jardim de Fumaça do Roubo },
  //         { Captura de Fumaça }, { Cortina de Fumaça -> Locomotiva do Vigário -> Fumaça Grossa do Eremita }.
  // Massa de fumaça comprimida disparada numa direção: médio alcance, barata, empurra o alvo
  rajada_de_fumaca: {
    id: 'rajada_de_fumaca', name: 'Rajada de Fumaça', description: 'Concentra a fumaça numa direção e a libera numa rajada contra o adversário, atingindo-o com uma massa de fumaça comprimida que o empurra para trás. Ataque de médio alcance, barato, que empurra o alvo 2 casas.', actionText: 'Rajada de Fumaça', gif: 'fumaca_rajada_de_fumaca.gif', grimoire: 'fumaca', magic: true, element: 'fumaca',
    type: 'attack', range: 3, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 11, push: 2,
    minLevel: 4, // raiz da árvore da Fumaça
  },
  // Cruz de fumaça sólida que prende braços e tronco: curto alcance, pouco dano, imobiliza; gasta muita mana
  prisao_incapacitante: {
    id: 'prisao_incapacitante', name: 'Prisão Incapacitante', description: 'Agacha na frente do alvo e toca o chão com as duas mãos: uma grande quantidade de fumaça sobe e envolve membros e tronco do oponente, prendendo-o numa cruz de fumaça condensada e sólida. Você não precisa manter a postura e pode seguir lutando, mas o feitiço gasta muita mana. Curto alcance, pouco dano, deixa o alvo Imobilizado por 2 turnos.', actionText: 'Prisão Incapacitante', gif: 'fumaca_prisao_incapacitante.gif', grimoire: 'fumaca', magic: true, element: 'fumaca',
    type: 'attack', range: 1, damage: [5, 8], attribute: 'magiaRestricao', manaCost: 27, cooldown: 3,
    applies: [{ effect: 'imobilizado', turns: 2, to: 'enemy' }],
    minLevel: 10, after: 'rajada_de_fumaca',
  },
  // Cúpula de fumaça girando em volta do alvo: prende, sufoca e o deixa sem enxergar longe; gasta muita mana
  prisao_do_rei_caido: {
    id: 'prisao_do_rei_caido', name: 'Prisão do Rei Caído', description: 'Gera nuvens de fumaça que circundam o alvo e giram até formar uma cúpula que se regenera, prendendo-o no centro. Pequenos vórtices nas paredes sopram fumaça para dentro, e quanto mais tempo preso, mais ele sufoca. O feitiço consome muita mana. Médio alcance: deixa o alvo Preso, com Sufocamento (perde energia e os golpes custam mais) e com Escuridão (só enxerga a 2 casas).', actionText: 'Prisão do Rei Caído', gif: 'fumaca_prisao_do_rei_caido.gif', grimoire: 'fumaca', magic: true, element: 'fumaca',
    type: 'attack', range: 3, damage: [9, 14], attribute: 'magiaRestricao', manaCost: 36, cooldown: 4,
    applies: [{ effect: 'preso', turns: 2, to: 'enemy' }, { effect: 'sufocamento', turns: 3, to: 'enemy' }, { effect: 'escuridao', turns: 2, to: 'enemy' }],
    minLevel: 24, after: 'prisao_incapacitante',
  },
  // Fumaça venenosa fina a ponto de ser invisível: quase impossível de perceber, envenena muito e pode derrubar o alvo
  jardim_de_fumaca_do_roubo: {
    id: 'jardim_de_fumaca_do_roubo', name: 'Jardim de Fumaça do Roubo', description: 'Libera uma fumaça venenosa mortal para todos, menos para você e quem você não quer ferir, e a afina até ficar imperceptível. Quem a inala perde o equilíbrio e os sentidos, cai no chão e perde o controle do corpo; inalada por muito tempo, ela mata. A magia mais forte da Fumaça: longo alcance, muito difícil de esquivar, deixa o alvo muito Envenenado e com Lentidão, com chance de deixá-lo Atordoado.', actionText: 'Jardim de Fumaça do Roubo', gif: 'fumaca_jardim_de_fumaca_do_roubo.gif', grimoire: 'fumaca', magic: true, element: 'fumaca',
    type: 'attack', range: 5, damage: [8, 14], attribute: 'magiaMaldicao', manaCost: 45, cooldown: 5, dodgePenalty: 0.4,
    applies: [{ effect: 'envenenado', turns: 4, stacks: 3, to: 'enemy' }, { effect: 'lentidao', turns: 2, to: 'enemy' }, { effect: 'atordoado', turns: 1, chance: 0.25, to: 'enemy' }],
    cost: 5, // a magia mais forte da Fumaça é a mais cara da árvore
    minLevel: 42, after: 'prisao_do_rei_caido',
  },
  // Fumaça que envolve alguém e o puxa até você: tira um aliado do perigo ou traz um inimigo para perto
  captura_de_fumaca: {
    id: 'captura_de_fumaca', name: 'Captura de Fumaça', description: 'Projeta fumaça até um alvo, envolve o corpo dele e o puxa até a sua posição, sem você precisar se aproximar. Ação bônus de longo alcance: traz um aliado para o seu lado (para tirá-lo do perigo) ou puxa um inimigo para perto; puxar um inimigo gasta a ação de ataque.', actionText: 'Captura de Fumaça', gif: 'fumaca_captura_de_fumaca.gif', grimoire: 'fumaca', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', manaCost: 14, cooldown: 2, targetRange: 6, pull: true, targetsAllies: true,
    pullText: (me, who) => `💨 A fumaça de ${me.name} envolveu ${who.name} e o puxou para o seu lado.`,
    minLevel: 8, after: 'rajada_de_fumaca',
  },
  // O corpo vira fumaça na hora do golpe: esquiva e reaparece um pouco longe
  cortina_de_fumaca: {
    id: 'cortina_de_fumaca', name: 'Cortina de Fumaça', description: 'Dispersa o corpo numa nuvem de fumaça e some por um instante da vista do adversário, evitando o golpe e reaparecendo em outra posição próxima. Reação de esquiva; se der certo, você reaparece até 3 casas longe de quem atacou.', actionText: 'Cortina de Fumaça', gif: 'fumaca_cortina_de_fumaca.gif', grimoire: 'fumaca', magic: true,
    type: 'reaction', kind: 'dodge', requiresAttribute: 'destreza', chance: 0.55, blink: 3, manaCost: 14, cooldown: 1, emoji: '💨',
    blinkText: me => `💨 O golpe atravessou só fumaça: ${me.name} se recompôs em outra casa, longe do atacante.`,
    minLevel: 8, after: 'rajada_de_fumaca',
  },
  // Carro a vapor de fumaça que corre e voa, com lugar para o grupo; a chaminé solta fumaça que despista quem persegue
  locomotiva_do_vigario: {
    id: 'locomotiva_do_vigario', name: 'Locomotiva do Vigário', description: 'Condensa a fumaça num veículo parecido com um carro a vapor, com quatro rodas, uma cabine para umas cinco pessoas e uma chaminé atrás. Ele corre em altíssima velocidade, sobe e viaja pelo ar, e a chaminé solta fumaça que cega quem persegue. Por 3 turnos, contando com o atual, você anda 3 casas a mais e esquiva um pouco mais, e até 4 aliados colados em você também. Não funciona imobilizado.', actionText: 'Locomotiva do Vigário', gif: 'fumaca_locomotiva_do_vigario.gif', grimoire: 'fumaca', magic: true,
    type: 'bonus', attribute: 'magiaCriacao', manaCost: 21, cooldown: 4,
    active: { emoji: '🚂', turns: 3, mods: { moveDelta: 3, dodgeDelta: 0.1 } }, activeAllies: 4,
    minLevel: 14, after: 'cortina_de_fumaca',
  },
  // Fumaça grossa que deixa você e o grupo invisíveis, com a mana suprimida: difíceis de acertar e golpes de surpresa
  fumaca_grossa_do_eremita: {
    id: 'fumaca_grossa_do_eremita', name: 'Fumaça Grossa do Eremita', description: 'Solta uma fumaça que deixa você e as pessoas ao seu redor invisíveis, e ainda suprime a sua mana, para se aproximar sem ser notado. Ação bônus: por 2 turnos, contando com o atual, você esquiva muito mais e bate mais forte com golpes de surpresa, e até 4 aliados colados em você também.', actionText: 'Fumaça Grossa do Eremita', gif: 'fumaca_fumaca_grossa_do_eremita.gif', grimoire: 'fumaca', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 24, cooldown: 5,
    active: { emoji: '🌫️', turns: 2, mods: { dodgeDelta: 0.25, damagePct: 0.1 } }, activeAllies: 4,
    minLevel: 28, after: 'locomotiva_do_vigario',
  },

  // ---- Grimório do Gelo (COMUM) ----
  // Pingentes, espinhos e blocos de gelo que brotam do chão ou caem do alto, barreiras de flocos de neve e o Dissolver,
  // que derrete qualquer gelo (até o do inimigo). Escala de atributo da raridade (1x). Os golpes são do elemento gelo
  // (Encharcado leva mais dano). Sem ranks: com 8 magias, a árvore cresce pela escalada entre elas.
  // Árvore: Presa de Gelo Celestial -> { Escudo de Gelo de Cristal -> Dissolver },
  //         { Cortador de Gelo -> Agulha de Gelo -> Ponte de Sincelo }, { Execução Glacial -> Bloco de Gelo de Jötunn }.
  // Pingente que sai do chão rápido demais para o alvo reagir: médio alcance, difícil de esquivar, pode cortar o ataque do inimigo
  presa_de_gelo_celestial: {
    id: 'presa_de_gelo_celestial', name: 'Presa de Gelo Celestial', description: 'Balança os braços na direção do alvo e um grande pingente de gelo sai do chão e o atinge, mais com impacto e corte do que com a ponta. Forma-se tão rápido que pode impedir o inimigo de atacar. Médio alcance, difícil de esquivar, com chance de deixar o alvo Atordoado.', actionText: 'Presa de Gelo Celestial', gif: 'gelo_presa_de_gelo_celestial.gif', grimoire: 'gelo', magic: true, element: 'gelo',
    type: 'attack', range: 3, damage: [8, 12], attribute: 'magiaRestricao', manaCost: 11, dodgePenalty: 0.2,
    applies: [{ effect: 'atordoado', turns: 1, chance: 0.2, to: 'enemy' }],
    minLevel: 4, // raiz da árvore do Gelo
  },
  // Barreiras de flocos de neve que aguentam até fogo, mas só cobrem a frente: golpes em área contornam e passam por trás
  escudo_de_gelo_de_cristal: {
    id: 'escudo_de_gelo_de_cristal', name: 'Escudo de Gelo de Cristal', description: 'Estende o braço e cria barreiras de flocos de neve de vários formatos e tamanhos, que aguentam ataques até de fogo, mas não protegem as costas. Reação de bloqueio um pouco mais forte contra magias; golpes em área contornam as barreiras e passam por trás.', actionText: 'Escudo de Gelo de Cristal', gif: 'gelo_escudo_de_gelo_de_cristal.gif', grimoire: 'gelo', magic: true,
    type: 'reaction', kind: 'block', absorb: [7, 11], attribute: 'magiaDefesa', manaCost: 14, cooldown: 1, emoji: '❄️', magicBonus: 1.15, weakVsSplash: 0.5,
    minLevel: 8, after: 'presa_de_gelo_celestial',
  },
  // Derrete na hora qualquer gelo, comum ou mágico: anula por completo uma magia de gelo (a do inimigo ou a própria refletida)
  dissolver: {
    id: 'dissolver', name: 'Dissolver', description: 'Levanta a mão e derrete na hora qualquer gelo, comum ou mágico, para se defender da magia de gelo do inimigo ou da própria, se for refletida de volta. Reação barata que anula por completo um golpe de gelo; não serve contra outros elementos.', actionText: 'Dissolver', gif: 'gelo_dissolver.gif', grimoire: 'gelo', magic: true,
    type: 'reaction', kind: 'capture', attribute: 'magiaDefesa', onlyVsElement: 'gelo', manaCost: 10, emoji: '💧',
    captureText: (me, foe, attack) => `💧 ${me.name} levantou a mão e **${attack.name}** derreteu na hora! Nenhum dano.`,
    minLevel: 14, after: 'escudo_de_gelo_de_cristal',
  },
  // Espinhos brotam das superfícies em volta do alvo, todos apontados para ele: cercado, difícil de esquivar, sangra
  cortador_de_gelo: {
    id: 'cortador_de_gelo', name: 'Cortador de Gelo', description: 'Estende o braço na direção do alvo e espinhos de gelo brotam das superfícies ao redor dele, todos apontados para o centro. Médio alcance: cercado, o alvo esquiva bem menos e fica Sangrando.', actionText: 'Cortador de Gelo', gif: 'gelo_cortador_de_gelo.gif', grimoire: 'gelo', magic: true, element: 'gelo',
    type: 'attack', range: 3, damage: [9, 13], attribute: 'magiaMaldicao', manaCost: 17, cooldown: 2, dodgePenalty: 0.3,
    applies: [{ effect: 'sangramento', turns: 3, stacks: 2, to: 'enemy' }],
    minLevel: 10, after: 'presa_de_gelo_celestial',
  },
  // Série de espinhos gigantes disparados do grimório que perfuram o que estiver no caminho: longo alcance, passa pelo Bloqueio
  agulha_de_gelo: {
    id: 'agulha_de_gelo', name: 'Agulha de Gelo', description: 'Dispara do grimório uma série de espinhos gigantes de gelo que voam até o alvo e perfuram tudo no caminho. Longo alcance: perfura as defesas (o Bloqueio segura bem menos) e deixa o alvo com Lentidão.', actionText: 'Agulha de Gelo', gif: 'gelo_agulha_de_gelo.gif', grimoire: 'gelo', magic: true, element: 'gelo',
    type: 'attack', range: 5, damage: [11, 16], attribute: 'magiaRestricao', manaCost: 22, cooldown: 2, pierceBlock: 0.35,
    pierceText: '🧊 Os espinhos de gelo perfuraram a defesa.',
    applies: [{ effect: 'lentidao', turns: 2, to: 'enemy' }],
    minLevel: 18, after: 'cortador_de_gelo',
  },
  // Bloco de gelo pontiagudo que se estende até o alvo ao ser liberado: forte e empurra o alvo para trás
  ponte_de_sincelo: {
    id: 'ponte_de_sincelo', name: 'Ponte de Sincelo', description: 'Cria um grande bloco de gelo pontiagudo que, ao ser liberado, se estende até o alvo. Ataque forte de médio alcance que empurra o alvo 2 casas.', actionText: 'Ponte de Sincelo', gif: 'gelo_ponte_de_sincelo.gif', grimoire: 'gelo', magic: true, element: 'gelo',
    type: 'attack', range: 3, damage: [14, 20], attribute: 'magiaAtaque', manaCost: 25, cooldown: 3, push: 2,
    minLevel: 24, after: 'agulha_de_gelo',
  },
  // Massa enorme de gelo maciço que avança para esmagar e congelar: pega vários inimigos, mas é lenta (fácil de esquivar)
  execucao_glacial: {
    id: 'execucao_glacial', name: 'Execução Glacial', description: 'Estende a mão e forma uma enorme massa de gelo maciço que avança para esmagar e congelar os alvos ao mesmo tempo. Médio alcance: pelo tamanho, atinge também quem está perto do alvo e deixa todos Congelados, mas é lenta e mais fácil de esquivar.', actionText: 'Execução Glacial', gif: 'gelo_execucao_glacial.gif', gifDurationMs: 12_000, grimoire: 'gelo', magic: true, element: 'gelo',
    type: 'attack', range: 3, damage: [12, 18], attribute: 'magiaRestricao', manaCost: 31, cooldown: 4, dodgePenalty: -0.2,
    splash: { radius: 1, share: 0.6 }, splashApplies: true,
    applies: [{ effect: 'congelado', turns: 1, to: 'enemy' }],
    minLevel: 20, after: 'presa_de_gelo_celestial',
  },
  // Bloco de gelo gigantesco derrubado sobre o oponente: a magia mais forte do Gelo, esmaga quem está embaixo
  bloco_de_gelo_de_jotunn: {
    id: 'bloco_de_gelo_de_jotunn', name: 'Bloco de Gelo de Jötunn', description: 'Cria um bloco de gelo gigantesco e o derruba sobre o oponente, esmagando-o com o peso. A magia mais forte do Gelo: médio alcance, atinge também quem está colado no alvo, deixa com Lentidão e tem chance de deixar Atordoado.', actionText: 'Bloco de Gelo de Jötunn', gif: 'gelo_bloco_de_gelo_de_jotunn.gif', grimoire: 'gelo', magic: true, element: 'gelo',
    type: 'attack', range: 3, damage: [22, 30], attribute: 'magiaRestricao', manaCost: 45, cooldown: 5,
    splash: { radius: 1, share: 0.5 },
    applies: [{ effect: 'lentidao', turns: 2, to: 'enemy' }, { effect: 'atordoado', turns: 1, chance: 0.35, to: 'enemy' }],
    cost: 5, // a magia mais forte do Gelo é a mais cara da árvore
    minLevel: 42, after: 'execucao_glacial',
  },

  // ---- Grimório da Terra (COMUM) ----
  // Colunas e massas de terra, uma muralha gigante que protege o grupo, golems feitos da terra sob os pés e uma toupeira
  // gigante que cava até o alvo e o embosca. Escala de atributo da raridade (1x). Com 6 magias, ganha 3 ranks (9 nós).
  // Árvore: Solo Ascendente -> { Artição da Muralha de Terra }, { Obstrução de Solo },
  //         { Mãe Terra Furiosa -> Mãe-Terra Dividida -> Garras de Caçador de Bruxas }.
  // Colunas de terra que brotam do solo e se chocam contra o alvo: longo alcance, barata
  solo_ascendente: {
    id: 'solo_ascendente', name: 'Solo Ascendente', description: 'Ajoelha-se e põe as mãos no chão: uma série de grandes colunas de terra brota do solo e se choca contra o alvo. Ataque de longo alcance e barato.', actionText: 'Solo Ascendente', gif: 'terra_solo_ascendente.gif', grimoire: 'terra', magic: true, element: 'terra',
    type: 'attack', range: 5, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 13,
    minLevel: 4, // raiz da árvore da Terra
    // Rank II: colunas maiores
    ranks: [
      { minLevel: 24, damage: [14, 20] },
    ],
  },
  // Muralha de terra de vários metros de espessura e andares de altura: bloqueio forte que protege aliados longe
  articao_da_muralha_de_terra: {
    id: 'articao_da_muralha_de_terra', name: 'Artição da Muralha de Terra', description: 'Bate as mãos no chão e ergue uma grande muralha de terra, com vários metros de espessura e a altura de vários andares. Reação de bloqueio forte, ainda melhor contra golpes físicos, que pode proteger um aliado a até 4 casas.', actionText: 'Artição da Muralha de Terra', gif: 'terra_articao_da_muralha_de_terra.gif', grimoire: 'terra', magic: true,
    type: 'reaction', kind: 'block', absorb: [9, 14], attribute: 'magiaDefesa', manaCost: 18, cooldown: 2, emoji: '🧱', physicalBonus: 1.2, guardsAllies: 4,
    minLevel: 8, after: 'solo_ascendente',
    // Rank II: muralha mais grossa
    ranks: [
      { minLevel: 36, absorb: [16, 24] },
    ],
  },
  // Massa de terra derrubada sobre o oponente: soterra, deixa Atordoado e depois Preso
  obstrucao_de_solo: {
    id: 'obstrucao_de_solo', name: 'Obstrução de Solo', description: 'Derruba uma grande massa de terra sobre o oponente, soterrando-o e prendendo seus movimentos. Médio alcance, pouco dano: deixa o alvo Atordoado por 1 turno e Preso por 2.', actionText: 'Obstrução de Solo', gif: 'terra_obstrucao_de_solo.gif', grimoire: 'terra', magic: true, element: 'terra',
    type: 'attack', range: 3, damage: [6, 10], attribute: 'magiaRestricao', manaCost: 25, cooldown: 4,
    applies: [{ effect: 'atordoado', turns: 1, to: 'enemy' }, { effect: 'preso', turns: 2, to: 'enemy' }],
    minLevel: 12, after: 'solo_ascendente',
    // Rank II: mais terra, o alvo fica soterrado por mais tempo
    ranks: [
      { minLevel: 42, damage: [11, 17], applies: [{ effect: 'atordoado', turns: 1, to: 'enemy' }, { effect: 'preso', turns: 3, to: 'enemy' }] },
    ],
  },
  // Golem grande (2×2) feito da terra sob os pés, nasce ao seu lado: esmaga o alvo com as mãos
  mae_terra_furiosa: {
    id: 'mae_terra_furiosa', name: 'Mãe Terra Furiosa', description: 'Invoca um golem musculoso e de forma simples, feito só da terra sob os seus pés, forte o bastante para esmagar o alvo com as mãos e que obedece aos seus comandos com facilidade. Ação bônus que invoca o golem ao seu lado (ocupa 2×2 casas): ele persegue o inimigo e bate forte.', actionText: 'Mãe Terra Furiosa', gif: 'terra_mae_terra_furiosa.gif', grimoire: 'terra', magic: true,
    type: 'bonus', manaCost: 34, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 1, size: 2, hp: 50, damage: [8, 12], share: 0.45, label: 'Golem da Mãe Terra', icon: 'golem_mae_terra.png', emoji: '🗿', remains: 'terra',
      text: (owner, n, hp) => (n
        ? `🗿 A terra sob os pés de ${owner.name} se ergueu num **Golem da Mãe Terra**, com ${hp} de vida, pronto para esmagar o inimigo.`
        : `🗿 A terra de ${owner.name} não encontrou espaço livre para formar o golem.`),
    },
    minLevel: 16, after: 'solo_ascendente',
  },
  // Vários golems menores, nascem onde você escolher: cercam e atacam de vários lados
  mae_terra_dividida: {
    id: 'mae_terra_dividida', name: 'Mãe-Terra Dividida', description: 'Invoca vários golems feitos da terra sob os seus pés, como os da Mãe Terra Furiosa, porém menores, para atacar de vários lados ao mesmo tempo. Ação bônus que invoca 3 golems no lugar que você escolher (use `direcao` e `casas`, até 4): eles perseguem os inimigos até serem destruídos.', actionText: 'Mãe-Terra Dividida', gif: 'terra_mae_terra_dividida.gif', grimoire: 'terra', magic: true,
    type: 'bonus', manaCost: 43, cooldown: 5, attribute: 'magiaCriacao', destRange: 4,
    summon: {
      placed: true, count: 3, hp: 18, damage: [4, 8], share: 0.25, label: 'Golem Menor de Terra', icon: 'golem_menor_de_terra.png', emoji: '🪨', remains: 'terra',
      text: (owner, n, hp) => (n
        ? `🪨 ${owner.name} dividiu a terra em **${n} Golem(s) Menor(es)**, com ${hp} de vida cada. Eles cercam os inimigos por vários lados.`
        : `🪨 A terra de ${owner.name} não encontrou espaço livre para formar os golems.`),
    },
    minLevel: 28, after: 'mae_terra_furiosa',
  },
  // Toupeira gigante (2×2) que cava por baixo da terra e nasce colada no alvo: a pegada esmaga e deixa Imobilizado
  garras_de_cacador_de_bruxas: {
    id: 'garras_de_cacador_de_bruxas', name: 'Garras de Caçador de Bruxas', description: 'Cria uma toupeira gigante de terra que cava rapidamente por baixo do chão e embosca os alvos pelas costas, com uma pegada forte o bastante para esmagar um adulto. Ação bônus que invoca a toupeira (ocupa 2×2 casas) colada num inimigo a até 6 casas: ela ataca na hora e a pegada deixa o alvo Imobilizado.', actionText: 'Garras de Caçador de Bruxas', gif: 'terra_garras_de_cacador_de_bruxas.gif', grimoire: 'terra', magic: true,
    type: 'bonus', manaCost: 49, cooldown: 5, attribute: 'magiaCriacao', targetRange: 6,
    summon: {
      ambush: true, count: 1, size: 2, hp: 60, damage: [13, 19], share: 0.5, label: 'Toupeira Caçadora de Bruxas', icon: 'toupeira_de_terra.png', emoji: '🦫', remains: 'terra',
      applies: [{ effect: 'imobilizado', turns: 1, to: 'enemy' }],
      text: (owner, n, hp) => (n
        ? `🦫 A terra tremeu: a **Toupeira Caçadora de Bruxas** de ${owner.name} cavou por baixo do chão e brotou atrás do alvo, com ${hp} de vida.`
        : `🦫 A toupeira de ${owner.name} não encontrou espaço livre perto do alvo para sair da terra.`),
    },
    cost: 5, // a magia mais forte da Terra é a mais cara da árvore
    minLevel: 42, after: 'mae_terra_dividida',
  },

  // ---- Grimório do Vento (COMUM) ----
  // Lâminas e tornados de vento, um falcão vivo de correntes de ar, a Arca para voar com o grupo e o Imperador do
  // Vento Cortante, uma lâmina de vento em volta de um objeto, base de golpes corpo a corpo e de uma defesa que afasta o
  // inimigo. Escala de atributo da raridade (1x). Sem ranks: com 8 magias, a árvore cresce pela escalada entre elas.
  // Árvore: Foice da Lua Crescente -> { Presa de Tornado -> Tornado Imponente },
  //         { Falcão Branco Veloz -> Arca do Vento Celestial },
  //         { Imperador dos Ventos Cortantes -> Indisposição -> Força do Vento }.
  // Lâmina fina de vento em forma de lua crescente: longo alcance, barata, corta e faz sangrar
  foice_da_lua_crescente: {
    id: 'foice_da_lua_crescente', name: 'Foice da Lua Crescente', description: 'Abre os braços e forma uma lâmina fina de vento em forma de lua crescente, lançada contra o alvo. Ataque de longo alcance e barato que deixa o alvo Sangrando.', actionText: 'Foice da Lua Crescente', gif: 'vento_foice_da_lua_crescente.gif', grimoire: 'vento', magic: true, element: 'vento',
    type: 'attack', range: 5, damage: [8, 11], attribute: 'magiaMaldicao', manaCost: 11,
    applies: [{ effect: 'sangramento', turns: 2, stacks: 1, to: 'enemy' }],
    minLevel: 4, // raiz da árvore do Vento
  },
  // Tornado horizontal que perfura oponentes e magias e despedaça rocha: médio alcance, passa pelas defesas
  presa_de_tornado: {
    id: 'presa_de_tornado', name: 'Presa de Tornado', description: 'Cria um grande tornado horizontal que perfura os oponentes e as magias deles, forte o bastante para despedaçar rocha. Ataque de médio alcance que perfura as defesas (o Bloqueio segura só metade).', actionText: 'Presa de Tornado', gif: 'vento_presa_de_tornado.gif', grimoire: 'vento', magic: true, element: 'vento',
    type: 'attack', range: 3, damage: [11, 15], attribute: 'magiaAtaque', manaCost: 18, cooldown: 2, pierceBlock: 0.5,
    pierceText: '🌪️ O tornado perfurou a defesa.',
    minLevel: 10, after: 'foice_da_lua_crescente',
  },
  // Tornado gerado junto do alvo, até dentro do feitiço dele: arremessa longe, sem chance de reagir direito, e ignora Bloqueio
  tornado_imponente: {
    id: 'tornado_imponente', name: 'Tornado Imponente', description: 'Gera um tornado enorme junto do alvo, capaz de fazê-lo voar longe sem chance de contra-atacar; pode surgir até dentro do feitiço do oponente e destruí-lo de dentro para fora. Médio alcance: difícil de esquivar, ignora o Bloqueio e arremessa o alvo 3 casas.', actionText: 'Tornado Imponente', gif: 'vento_tornado_imponente.gif', gifDurationMs: 12_000, grimoire: 'vento', magic: true, element: 'vento',
    type: 'attack', range: 3, damage: [14, 20], attribute: 'magiaAtaque', manaCost: 31, cooldown: 3, dodgePenalty: 0.25, ignoreBlock: true, push: 3,
    minLevel: 24, after: 'presa_de_tornado',
  },
  // Falcão de correntes de vento, como uma criatura viva: nasce onde você escolher e caça os inimigos
  falcao_branco_veloz: {
    id: 'falcao_branco_veloz', name: 'Falcão Branco Veloz', description: 'Manifesta um falcão feito de correntes de vento, com asas e garras, que obedece a qualquer comando como uma criatura viva; você controla o tamanho dele. Ação bônus que invoca o falcão no lugar que você escolher (use `direcao` e `casas`, até 3): ele persegue o inimigo e as garras fazem sangrar.', actionText: 'Falcão Branco Veloz', gif: 'vento_falcao_branco_veloz.gif', gifDurationMs: 12_000, grimoire: 'vento', magic: true,
    type: 'bonus', manaCost: 30, cooldown: 5, attribute: 'magiaCriacao', destRange: 3,
    summon: {
      placed: true, count: 1, hp: 28, damage: [6, 9], share: 0.35, label: 'Falcão Branco Veloz', icon: 'falcao_branco_veloz.png', emoji: '🦅', remains: 'vento',
      applies: [{ effect: 'sangramento', turns: 2, stacks: 1, to: 'enemy' }],
      text: (owner, n, hp) => (n
        ? `🦅 As correntes de vento de ${owner.name} tomaram a forma de um **Falcão Branco Veloz**, com ${hp} de vida. Ele mergulha sobre os inimigos até ser destruído.`
        : `🦅 O vento de ${owner.name} não encontrou espaço livre para formar o falcão.`),
    },
    minLevel: 14, after: 'foice_da_lua_crescente',
  },
  // Arca de redemoinhos para viajar e carregar o grupo: casas extras de movimento para você e os aliados colados
  arca_do_vento_celestial: {
    id: 'arca_do_vento_celestial', name: 'Arca do Vento Celestial', description: 'Consolida rajadas de vento em espiral sob os pés numa embarcação parecida com uma arca, feita de redemoinhos e movida por dois redemoinhos na traseira, que carrega mais de três pessoas por longas distâncias. Por 3 turnos, contando com o atual, você anda 3 casas a mais, e até 4 aliados colados em você também. Não funciona imobilizado.', actionText: 'Arca do Vento Celestial', gif: 'vento_arca_do_vento_celestial.gif', grimoire: 'vento', magic: true,
    type: 'bonus', attribute: 'magiaCriacao', manaCost: 21, cooldown: 4,
    active: { emoji: '⛵', turns: 3, mods: { moveDelta: 3 } }, activeAllies: 4,
    minLevel: 30, after: 'falcao_branco_veloz',
  },
  // Lâmina de vento em volta de um objeto (espada, graveto, varinha): golpe corpo a corpo forte que corta e faz sangrar
  imperador_dos_ventos_cortantes: {
    id: 'imperador_dos_ventos_cortantes', name: 'Imperador dos Ventos Cortantes', description: 'Cria uma lâmina de vento em volta de um objeto qualquer, como uma espada, um graveto ou uma varinha, para lutar corpo a corpo ou lançar magias de maior alcance. Golpe corpo a corpo forte que deixa o alvo Sangrando.', actionText: 'Imperador dos Ventos Cortantes', gif: 'vento_imperador_dos_ventos_cortantes.gif', gifDurationMs: 12_000, grimoire: 'vento', magic: true, element: 'vento',
    type: 'attack', range: 1, damage: [12, 16], attribute: 'magiaMaldicao', manaCost: 14,
    applies: [{ effect: 'sangramento', turns: 3, stacks: 1, to: 'enemy' }],
    minLevel: 10, after: 'foice_da_lua_crescente',
  },
  // Chicote de vento do Imperador: defesa que segura parte do golpe e joga o atacante para longe
  indisposicao: {
    id: 'indisposicao', name: 'Imperador do Vento Cortante: Indisposição', description: 'Prepara o Imperador do Vento Cortante nas mãos e o balança, enviando uma rajada de vento em forma de chicote que faz o oponente voar longe e mantém uma distância segura. Reação de bloqueio que absorve parte do golpe e joga quem atacou 3 casas para longe.', actionText: 'Imperador do Vento Cortante: Indisposição', gif: 'vento_indisposicao.gif', gifDurationMs: 12_000, grimoire: 'vento', magic: true,
    type: 'reaction', kind: 'block', absorb: [7, 12], attribute: 'magiaDefesa', manaCost: 20, cooldown: 2, emoji: '🌬️', pushAttacker: 3,
    minLevel: 18, after: 'imperador_dos_ventos_cortantes',
  },
  // Mergulho coberto por um turbilhão de vento sobre o oponente: corpo a corpo, quanto mais você andou no turno, maior o impacto
  forca_do_vento: {
    id: 'forca_do_vento', name: 'Imperador do Vento Cortante: Força do Vento', description: 'Cobre o Imperador do Vento Cortante com um turbilhão de vento e mergulha sobre o oponente, desencadeando um grande impacto no corpo dele. Golpe corpo a corpo muito forte: cada casa que você andou neste turno soma dano (até +6).', actionText: 'Imperador do Vento Cortante: Força do Vento', gif: 'vento_forca_do_vento.gif', grimoire: 'vento', magic: true, element: 'vento',
    type: 'attack', range: 1, damage: [24, 32], attribute: 'magiaAtaque', manaCost: 40, cooldown: 4, momentum: 0.06, momentumCap: 0.18,
    cost: 5, // o golpe mais forte do Imperador
    minLevel: 42, after: 'indisposicao',
  },

  // ---- Espírito Silph (do Grimório do Vento) ----
  // Magias do espírito do vento (spirits.js): só aparecem na aba do espírito, para quem absorveu o pergaminho da Silph.
  // Contam como magias do Vento (`grimoire: 'vento'`: trevos, linhagem e o bônus do espírito valem). Sem ranks (7 magias).
  // Quem usa "depois de absorver o espírito" precisa do Mergulho Espiritual ligado; "com o grimório aberto" não precisa.
  // Árvore: Sopro da Sylph -> Arco Branco Veloz -> Mergulho Espiritual -> { Tempestade Espiritual -> { Tempestade de Contenção, Espírito de Zéfiro } },
  //         { Dança Silenciosa }. As duas primeiras ("com o grimório aberto") não precisam do Mergulho; o resto pede.
  // Números provisórios: bem acima das magias do Vento comum, que é o ponto dos espíritos.
  // O usuário assimila Silph: dura 4 turnos, anda mais, esquiva mais e as magias saem mais fortes
  silph_mergulho_espiritual_de_vento: {
    id: 'silph_mergulho_espiritual_de_vento', name: 'Mergulho Espiritual de Vento', description: 'Com o grimório aberto, assimila o espírito elementar Silph no corpo e passa a conter e controlar o poder dele, aumentando dramaticamente o próprio poder mágico. Ação bônus que liga a Silph por 4 turnos: magias mais fortes, mais casas de movimento e mais chance de esquivar. As outras magias do espírito pedem esta ligada (exceto o Sopro da Sylph e o Arco Branco Veloz).', actionText: 'Mergulho Espiritual de Vento', gif: 'silph_mergulho_espiritual_de_vento.gif', gifDurationMs: 12_000, grimoire: 'vento', spirit: 'silph', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 28, cooldown: 6,
    active: { emoji: '🍃', turns: 4, mods: { magicPct: 0.25, moveDelta: 1, dodgeDelta: 0.1 } },
    minLevel: 18, after: 'silph_arco_branco_veloz',
  },
  // Feixe denso de vento em espiral saído da palma: médio alcance, forte e sem prender
  silph_tempestade_espiritual: {
    id: 'silph_tempestade_espiritual', name: 'Tempestade Espiritual', description: 'Depois de absorver o espírito, concentra mana na palma da mão e a libera num feixe denso de vento em espiral; com a Zona de Mana, pode dobrar os feixes. Ataque de médio alcance e dano alto, difícil de esquivar.', actionText: 'Tempestade Espiritual', gif: 'silph_tempestade_espiritual.gif', gifDurationMs: 12_000, grimoire: 'vento', spirit: 'silph', magic: true, element: 'vento',
    type: 'attack', range: 3, damage: [15, 21], attribute: 'magiaAtaque', manaCost: 24, cooldown: 1, dodgePenalty: 0.2,
    requiresActive: 'silph_mergulho_espiritual_de_vento',
    minLevel: 22, after: 'silph_mergulho_espiritual_de_vento',
  },
  // Vórtice comprimido num casulo e amarrado com correntes de vento: prende o alvo (Imobilizado)
  silph_tempestade_de_contencao: {
    id: 'silph_tempestade_de_contencao', name: 'Tempestade de Contenção', description: 'Depois de absorver o espírito, voa em círculos cada vez mais rápidos ao redor do alvo até criar um vórtice de vento, comprime o vórtice num casulo e o amarra com correntes de vento. Ataque de médio alcance que prende o alvo: ele fica Imobilizado.', actionText: 'Tempestade de Contenção', gif: 'silph_tempestade_de_contencao.gif', gifDurationMs: 12_000, grimoire: 'vento', spirit: 'silph', magic: true, element: 'vento',
    type: 'attack', range: 3, damage: [14, 19], attribute: 'magiaRestricao', manaCost: 34, cooldown: 3, dodgePenalty: 0.25,
    applies: [{ effect: 'imobilizado', turns: 2 }],
    requiresActive: 'silph_mergulho_espiritual_de_vento',
    minLevel: 36, after: 'silph_tempestade_espiritual',
  },
  // Dança no vento: esquiva alta que acompanha golpes velozes, até de magia de Luz
  silph_danca_silenciosa_do_espirito: {
    id: 'silph_danca_silenciosa_do_espirito', name: 'Dança Silenciosa do Espírito', description: 'Depois de absorver o espírito, assume o controle da mana ao redor e passa a prever e desviar dos ataques, até de Magia de Luz, como se dançasse numa corrente de vento. Reação de esquiva de alta chance que não perde para golpes velozes.', actionText: 'Dança Silenciosa do Espírito', gif: 'silph_danca_silenciosa_do_espirito.gif', gifDurationMs: 12_000, grimoire: 'vento', spirit: 'silph', magic: true,
    type: 'reaction', kind: 'dodge', requiresAttribute: 'destreza', chance: 0.72, ignoresSpeed: true, manaCost: 17, cooldown: 2, emoji: '🌬️',
    requiresActive: 'silph_mergulho_espiritual_de_vento',
    minLevel: 26, after: 'silph_mergulho_espiritual_de_vento',
  },
  // Espada de duas mãos feita de mana externa: corpo a corpo, o golpe forte do espírito
  silph_espirito_de_zefiro: {
    id: 'silph_espirito_de_zefiro', name: 'Espírito de Zéfiro', description: 'Depois de absorver o espírito, condensa a mana externa numa grande espada de duas mãos que, por ser parte mana externa, pode assumir as propriedades dela. Golpe corpo a corpo muito forte que deixa o alvo Sangrando.', actionText: 'Espírito de Zéfiro', gif: 'silph_espirito_de_zefiro.gif', gifDurationMs: 12_000, grimoire: 'vento', spirit: 'silph', magic: true, element: 'vento',
    type: 'attack', range: 1, damage: [26, 34], attribute: 'magiaCriacao', manaCost: 32, cooldown: 2,
    applies: [{ effect: 'sangramento', turns: 3, stacks: 1, to: 'enemy' }],
    requiresActive: 'silph_mergulho_espiritual_de_vento',
    minLevel: 42, after: 'silph_tempestade_espiritual',
  },
  // Bala enorme de correntes de vento lançada com a ajuda da Silph: longo alcance, empurra o alvo
  silph_sopro_da_sylph: {
    id: 'silph_sopro_da_sylph', name: 'Sopro da Sylph', description: 'Com o grimório aberto, convoca Sylph, o espírito do vento, e lança com a ajuda dela uma enorme bala de correntes de vento concentradas. Ataque de longo alcance e dano alto que empurra o alvo 2 casas.', actionText: 'Sopro da Sylph', gif: 'silph_sopro_da_sylph.gif', gifDurationMs: 12_000, grimoire: 'vento', spirit: 'silph', magic: true, element: 'vento',
    type: 'attack', range: 5, damage: [16, 22], attribute: 'magiaAtaque', manaCost: 31, cooldown: 3, push: 2,
    minLevel: 8, // raiz da aba da Silph
  },
  // Arco de vento com seis flechas grandes que se dividem em menores (a versão do espírito: bem mais forte que a do Vento comum)
  silph_arco_branco_veloz: {
    id: 'silph_arco_branco_veloz', name: 'Arco Branco Veloz', description: 'Com o grimório aberto, puxa o braço direito com a palma aberta, gera um grande arco de vento e dispara seis flechas grandes contra o alvo; elas podem barrar o ataque do oponente e se dividir em flechas menores. O poder das flechas pode ser amplificado com a ajuda de outra pessoa. Ataque de longo alcance muito forte que também atinge quem está perto do alvo.', actionText: 'Arco Branco Veloz', gif: 'silph_arco_branco_veloz.gif', gifDurationMs: 12_000, grimoire: 'vento', spirit: 'silph', magic: true, element: 'vento',
    type: 'attack', range: 5, damage: [23, 32], attribute: 'magiaAtaque', manaCost: 44, cooldown: 4, splash: { radius: 1, share: 0.5 },
    minLevel: 14, after: 'silph_sopro_da_sylph',
  },

  // ---- Espírito Salamandra (do Grimório do Fogo) ----
  // Magias do espírito do fogo (spirits.js): só aparecem na aba do espírito, para quem absorveu o pergaminho da Salamandra.
  // Contam como magias do Fogo (`grimoire: 'fogo'`: trevos, linhagem e o bônus do espírito valem). Sem ranks (8 nós).
  // A Salamandra começa pequena: as duas passivas "Estágio" (type 'passive', sem uso em batalha) a fazem crescer e somam força ao bônus dela.
  // Árvore: Garra da Salamandra -> { Onda de Calor -> Barreira de Fogo },
  //         { Estágio Médio -> { Fortalecimento Espiritual }, { Sopro da Salamandra }, { Estágio Grande -> Mergulho Espiritual: Fogo } }.
  // Números provisórios.
  // Cinco cortes de fogo com a garra: longo alcance, queima e corta
  salamandra_garra_da_salamandra: {
    id: 'salamandra_garra_da_salamandra', name: 'Garra da Salamandra', description: 'Com o grimório aberto, invoca a Salamandra, que cobre as garras em fogo e, com um golpe da perna, libera cinco grandes cortes capazes de queimar e cortar várias árvores. Ataque de longo alcance que queima e faz sangrar.', actionText: 'Garra da Salamandra', gif: 'salamandra_garra_da_salamandra.gif', gifDurationMs: 12_000, grimoire: 'fogo', spirit: 'salamandra', magic: true, element: 'fogo',
    type: 'attack', range: 5, damage: [14, 19], attribute: 'magiaAtaque', manaCost: 25, cooldown: 2,
    applies: [{ effect: 'queimadura', turns: 2, stacks: 1, to: 'enemy' }, { effect: 'sangramento', turns: 2, stacks: 1, to: 'enemy' }],
    minLevel: 8, // raiz da aba da Salamandra
  },
  // Onda de calor em volta do usuário: queima quem está perto e empurra para trás
  salamandra_onda_de_calor: {
    id: 'salamandra_onda_de_calor', name: 'Onda de Calor', description: 'Libera uma intensa onda de calor ao redor, queimando os oponentes próximos e gerando uma forte pressão que os empurra para trás. Age na hora, gasta o ataque, atinge quem está a até 2 casas e empurra 2 casas.', actionText: 'Onda de Calor', gif: 'salamandra_onda_de_calor.gif', gifDurationMs: 12_000, grimoire: 'fogo', spirit: 'salamandra', magic: true, element: 'fogo',
    type: 'bonus', usesAttack: true, area: { radius: 2 }, damage: [10, 14], attribute: 'magiaAtaque', manaCost: 24, cooldown: 3, push: 2,
    applies: [{ effect: 'queimadura', turns: 2, stacks: 1, to: 'enemy' }],
    minLevel: 10, after: 'salamandra_garra_da_salamandra',
  },
  // A Salamandra libera chamas que formam uma barreira: segura o golpe e queima quem ataca
  salamandra_barreira_de_fogo: {
    id: 'salamandra_barreira_de_fogo', name: 'Barreira de Fogo', description: 'A Salamandra libera uma enorme quantidade de chamas que formam uma grande barreira de fogo, impedindo a passagem dos oponentes e queimando quem tentar atravessar. Reação de bloqueio que absorve parte do golpe, fere e queima quem atacou.', actionText: 'Barreira de Fogo', gif: 'salamandra_barreira_de_fogo.gif', gifDurationMs: 12_000, grimoire: 'fogo', spirit: 'salamandra', magic: true,
    type: 'reaction', kind: 'block', absorb: [12, 18], attribute: 'magiaDefesa', manaCost: 23, cooldown: 2, emoji: '🔥', thorns: [3, 5],
    thornsText: (attacker, hurt) => `🔥 A barreira de fogo queimou ${attacker.name} (**${hurt}** de dano).`,
    applies: [{ effect: 'queimadura', turns: 2, stacks: 1 }],
    minLevel: 22, after: 'salamandra_onda_de_calor',
  },
  // Estágio 2: a Salamandra deixa de ser filhote (passiva: não se usa, só fortalece o espírito)
  salamandra_estagio_medio: {
    id: 'salamandra_estagio_medio', name: 'Salamandra: Estágio Médio', description: 'A Salamandra cresce e passa a ter tamanho médio. Passiva: deixa o espírito mais forte, e todas as magias do Fogo ganham mais poder. Você voa nela e anda 1 casa a mais por turno (4 no total). O ícone dela ao lado de você também cresce.', grimoire: 'fogo', spirit: 'salamandra', magic: true,
    type: 'passive', stage: 2, requiresAttribute: 'magiaReforco',
    minLevel: 14, after: 'salamandra_garra_da_salamandra',
  },
  // Buff: a Salamandra cresce por alguns turnos, mais resistente e com chamas mais intensas
  salamandra_fortalecimento_espiritual: {
    id: 'salamandra_fortalecimento_espiritual', name: 'Fortalecimento Espiritual', description: 'A Salamandra concentra a energia mágica e aumenta temporariamente de tamanho, resistência e intensidade das chamas, ficando mais difícil de conter. Ação bônus que liga o estado por 4 turnos: você recebe menos dano e suas magias saem mais fortes.', actionText: 'Fortalecimento Espiritual', gif: 'salamandra_fortalecimento_espiritual.gif', gifDurationMs: 12_000, grimoire: 'fogo', spirit: 'salamandra', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 25, cooldown: 6,
    active: { emoji: '🔥', turns: 4, mods: { damageResist: 0.2, magicPct: 0.2 } },
    minLevel: 18, after: 'salamandra_estagio_medio',
  },
  // Fluxo contínuo de fogo que vira uma bola explosiva: longo alcance, atinge quem está perto e prende no fogo
  salamandra_sopro_da_salamandra: {
    id: 'salamandra_sopro_da_salamandra', name: 'Sopro da Salamandra', description: 'Com o grimório aberto, invoca a Salamandra, o espírito do fogo, e lança uma enorme labareda da boca dela. O fluxo contínuo de fogo imobiliza alvos e incendeia grandes áreas, e pode ser condensado numa grande bola de fogo que explode ao contato. Ataque de longo alcance e dano alto que queima, prende o alvo e atinge quem está perto dele.', actionText: 'Sopro da Salamandra', gif: 'salamandra_sopro_da_salamandra.gif', gifDurationMs: 12_000, grimoire: 'fogo', spirit: 'salamandra', magic: true, element: 'fogo',
    type: 'attack', range: 5, damage: [20, 27], attribute: 'magiaAtaque', manaCost: 36, cooldown: 3, splash: { radius: 1, share: 0.5 },
    applies: [{ effect: 'queimadura', turns: 3, stacks: 1, to: 'enemy' }, { effect: 'preso', turns: 1 }],
    minLevel: 22, after: 'salamandra_estagio_medio',
  },
  // Estágio 3: a Salamandra vira uma fera gigante
  salamandra_estagio_grande: {
    id: 'salamandra_estagio_grande', name: 'Salamandra: Estágio Grande', description: 'A Salamandra chega ao tamanho máximo, uma fera gigante. Passiva: o espírito fica no auge da força, e todas as magias do Fogo ganham ainda mais poder. Você anda mais 1 casa por turno (5 no total). O ícone dela ao lado de você cresce de novo.', grimoire: 'fogo', spirit: 'salamandra', magic: true,
    type: 'passive', stage: 3, requiresAttribute: 'magiaReforco',
    minLevel: 36, after: 'salamandra_estagio_medio',
  },
  // Fusão com a Salamandra: aura de chamas, mais poder mágico e dano
  salamandra_mergulho_espiritual_fogo: {
    id: 'salamandra_mergulho_espiritual_fogo', name: 'Mergulho Espiritual: Fogo', description: 'Estabelece uma conexão profunda com a Salamandra e assimila a essência do espírito ao corpo, cercado por uma intensa aura de chamas. Aumenta bastante o poder mágico, a potência dos ataques e o controle sobre o fogo, e a aparência ganha traços do espírito. Ação bônus que liga o estado por 4 turnos: magias e dano bem mais fortes.', actionText: 'Mergulho Espiritual: Fogo', gif: 'salamandra_mergulho_espiritual_fogo.gif', gifDurationMs: 12_000, grimoire: 'fogo', spirit: 'salamandra', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 31, cooldown: 6,
    active: { emoji: '🌋', turns: 4, mods: { magicPct: 0.3, damageResist: 0.1 } },
    minLevel: 42, after: 'salamandra_estagio_grande',
  },

  // ---- Espírito Undine (do Grimório da Água) ----
  // Magias do espírito da água (spirits.js): só aparecem na aba do espírito, para quem absorveu o pergaminho da Undine.
  // Contam como magias da Água (`grimoire: 'agua'`: trevos, linhagem e o bônus do espírito valem). Sem ranks (9 nós).
  // O Vestido da Valquíria Sagrado exige já ter aprendido o Vestido da Valquíria (`requiresLearned`), que é do Água Silva: só a linhagem Silva chega nele.
  // Árvore: Projéteis Espirituais -> { Algemas de Água -> Redemoinho de Água },
  //         { Barreira Espiritual -> Santuário Lúdico -> Mergulho Espiritual: Água -> Vestido da Valquíria Sagrado },
  //         { Clone de Água -> Cavaleiros Blindados }.
  // Números provisórios.
  // Vários projéteis de água disparados de uma vez: médio alcance, molha o alvo
  undine_projeteis_espirituais_de_agua: {
    id: 'undine_projeteis_espirituais_de_agua', name: 'Projéteis Espirituais de Água', description: 'Manifesta vários projéteis de água ao redor e os dispara contra o oponente, um a um ou todos juntos, pressionando o adversário à distância. Ataque de médio alcance, difícil de esquivar, que deixa o alvo Encharcado.', actionText: 'Projéteis Espirituais de Água', gif: 'undine_projeteis_espirituais_de_agua.gif', gifDurationMs: 12_000, grimoire: 'agua', spirit: 'undine', magic: true, element: 'agua',
    type: 'attack', range: 4, damage: [13, 18], attribute: 'magiaAtaque', manaCost: 21, cooldown: 1, dodgePenalty: 0.2,
    applies: [{ effect: 'encharcado', turns: 2, to: 'enemy' }],
    minLevel: 8, // raiz da aba da Undine
  },
  // Algemas de água nos pulsos: prende o alvo no lugar, curto alcance
  undine_algemas_de_agua: {
    id: 'undine_algemas_de_agua', name: 'Algemas de Água', description: 'Manifesta algemas feitas de água ao redor dos pulsos ou membros do oponente, prendendo-os e restringindo os movimentos; o alvo ainda pode tentar escapar com força ou magia. Ataque de curto alcance que deixa o alvo Imobilizado: não anda nem esquiva.', actionText: 'Algemas de Água', gif: 'undine_algemas_de_agua.gif', gifDurationMs: 12_000, grimoire: 'agua', spirit: 'undine', magic: true, element: 'agua',
    type: 'attack', range: 2, damage: [8, 12], attribute: 'magiaRestricao', manaCost: 20, cooldown: 2, dodgePenalty: 0.15,
    applies: [{ effect: 'imobilizado', turns: 2 }],
    minLevel: 12, after: 'undine_projeteis_espirituais_de_agua',
  },
  // Turbilhão pequeno em volta do alvo: prende e deixa lento
  undine_redemoinho_de_agua: {
    id: 'undine_redemoinho_de_agua', name: 'Redemoinho de Água', description: 'Manifesta um pequeno redemoinho de água ao redor do oponente, envolvendo o corpo num turbilhão cuja pressão constante o mantém preso e dificulta a locomoção. Ataque de curto alcance que deixa o alvo Preso e com Lentidão.', actionText: 'Redemoinho de Água', gif: 'undine_redemoinho_de_agua.gif', gifDurationMs: 12_000, grimoire: 'agua', spirit: 'undine', magic: true, element: 'agua',
    type: 'attack', range: 2, damage: [9, 13], attribute: 'magiaRestricao', manaCost: 21, cooldown: 2, dodgePenalty: 0.2,
    applies: [{ effect: 'preso', turns: 2 }, { effect: 'lentidao', turns: 2 }],
    minLevel: 16, after: 'undine_algemas_de_agua',
  },
  // Parede de água que intercepta golpes contra você e aliados próximos
  undine_barreira_espiritual_de_agua: {
    id: 'undine_barreira_espiritual_de_agua', name: 'Barreira Espiritual de Água', description: 'Manifesta uma grande parede de água à frente, formando uma barreira que intercepta ataques contra você ou seus aliados e resiste a ataques mágicos, conforme a intensidade deles. Reação de bloqueio que absorve muito dano e também protege aliados a até 3 casas.', actionText: 'Barreira Espiritual de Água', gif: 'undine_barreira_espiritual_de_agua.gif', gifDurationMs: 12_000, grimoire: 'agua', spirit: 'undine', magic: true,
    type: 'reaction', kind: 'block', absorb: [12, 18], attribute: 'magiaDefesa', manaCost: 21, cooldown: 2, emoji: '🌊', guardsAllies: 3,
    minLevel: 14, after: 'undine_projeteis_espirituais_de_agua',
  },
  // Cópia de água do usuário: serve de isca (parte dos golpes pode acertá-la) e ajuda a lutar
  undine_clone_de_agua: {
    id: 'undine_clone_de_agua', name: 'Clone de Água', description: 'Cria uma cópia de si inteiramente feita de água, com a mesma aparência e os mesmos movimentos, que ajuda no combate, distrai o oponente e dificulta saber qual deles é o verdadeiro. Ação bônus que invoca um clone no mapa: cada ataque contra você pode acertá-lo no lugar (25%), e ele ainda ataca.', actionText: 'Clone de Água', gif: 'undine_clone_de_agua.gif', gifDurationMs: 12_000, grimoire: 'agua', spirit: 'undine', magic: true,
    type: 'bonus', manaCost: 25, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 1, hp: 22, damage: [4, 7], share: 0.2, decoy: 0.25, label: 'Clone de Água', look: 'espelho', emoji: '💧', remains: 'água',
      text: (owner, n, hp) => (n
        ? `💧 ${owner.name} criou um **Clone de Água** idêntico a si, com ${hp} de vida. Quem atacar pode acabar acertando o clone.`
        : `💧 A água de ${owner.name} não encontrou espaço livre para formar o clone.`),
    },
    minLevel: 14, after: 'undine_projeteis_espirituais_de_agua',
  },
  // Cavaleiros de água armados: dois sentinelas que perseguem e seguram os inimigos
  undine_cavaleiros_blindados: {
    id: 'undine_cavaleiros_blindados', name: 'Cavaleiros Blindados', description: 'Manifesta cavaleiros feitos inteiramente de água, com armaduras aquáticas, que auxiliam nos ataques, interceptam adversários e pressionam os oponentes; por serem construções mágicas, se desfazem se recebem ataques fortes o bastante. Ação bônus que invoca 2 cavaleiros no mapa, cujos golpes deixam o alvo Preso.', actionText: 'Cavaleiros Blindados', gif: 'undine_cavaleiros_blindados.gif', gifDurationMs: 12_000, grimoire: 'agua', spirit: 'undine', magic: true,
    type: 'bonus', manaCost: 32, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 2, hp: 24, damage: [4, 6], share: 0.2, label: 'Cavaleiro Blindado de Água', icon: 'cavaleiro_blindado_de_agua.png', emoji: '🛡️', remains: 'água',
      applies: [{ effect: 'preso', turns: 1, to: 'enemy' }],
      text: (owner, n, hp) => (n
        ? `🛡️ ${owner.name} ergueu **${n} Cavaleiro(s) Blindado(s) de Água**, com ${hp} de vida cada. Eles vão atrás dos inimigos para contê-los.`
        : `🛡️ A água de ${owner.name} não encontrou espaço livre para formar os cavaleiros.`),
    },
    minLevel: 20, after: 'undine_clone_de_agua',
  },
  // Domo de água em volta: aliados dentro ficam mais fortes, inimigos dentro ficam Enfraquecidos
  undine_santuario_ludico: {
    id: 'undine_santuario_ludico', name: 'Santuário Lúdico', description: 'Com o grimório aberto, invoca uma enorme quantidade de água e forma uma vasta estrutura aquática que envolve uma extensa área de combate. A água cria um ambiente mágico que reduz a eficácia das magias dos adversários e fortalece as magias dos aliados dentro do santuário. Ação bônus: por 3 turnos, você e os aliados a até 4 casas causam mais dano com magias, e os inimigos a até 4 casas ficam Enfraquecidos.', actionText: 'Santuário Lúdico', gif: 'undine_santuario_ludico.gif', gifDurationMs: 12_000, grimoire: 'agua', spirit: 'undine', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 36, cooldown: 6, radius: 4,
    active: { emoji: '🫧', turns: 3, mods: { magicPct: 0.2, magicResist: 0.1 } },
    applies: [{ effect: 'enfraquecido', turns: 3, to: 'enemy' }], // aplicado pelo use() em cada inimigo da área
    minLevel: 28, after: 'undine_barreira_espiritual_de_agua',
    use(battle, user) {
      const lines = [`🫧 ${user.name} ergueu o **Santuário Lúdico**: a água envolveu o campo de batalha.`];
      for (const ally of alliesNear(battle, user, this.radius)) if (ally !== user) lines.push(fx.applyAbilityActive(this, ally, user)); // quem usou liga o seu pelo fluxo normal
      for (const foe of foesInArea(battle, user, this.radius)) lines.push(...fx.applyAbilityEffects(this, user, foe, { defaultTo: 'enemy' }));
      return lines.filter(Boolean).join(NL);
    },
  },
  // Fusão com a Undine: aura de água e mana, mais poder mágico e resistência
  undine_mergulho_espiritual_agua: {
    id: 'undine_mergulho_espiritual_agua', name: 'Mergulho Espiritual: Água', description: 'Estabelece uma conexão profunda com a Undine e assimila a essência do espírito ao corpo, envolto por uma intensa aura de água e mana. Aumenta bastante o poder mágico, o controle sobre a água e a capacidade ofensiva e defensiva, e a aparência ganha traços do espírito. Ação bônus que liga o estado por 4 turnos: magias e dano mais fortes e menos dano recebido.', actionText: 'Mergulho Espiritual: Água', gif: 'undine_mergulho_espiritual_agua.gif', gifDurationMs: 12_000, grimoire: 'agua', spirit: 'undine', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 31, cooldown: 6,
    active: { emoji: '💧', turns: 4, mods: { magicPct: 0.3, damageResist: 0.12 } },
    minLevel: 36, after: 'undine_santuario_ludico',
  },
  // O Vestido da Valquíria no Estágio Sagrado: o modo mais forte da Água, purifica e destrói a malícia (e demônios)
  undine_vestido_da_valquiria_sagrado: {
    id: 'undine_vestido_da_valquiria_sagrado', name: 'Vestido da Valquíria Sagrado', description: 'Com o grimório aberto, assimila a Undine ao corpo e à armadura: a tiara vira uma pequena coroa com um halo, os ornamentos das costas ganham penas e a lança fica mais suave, com uma proteção arredondada junto ao cabo. Por ser um feitiço do Estágio Sagrado, purifica a malícia e destrói demônios. Exige já ter aprendido o Vestido da Valquíria. Ação bônus que limpa Queimadura, Sangramento e Veneno e liga um modo por 3 turnos: você anda 4 casas a mais, esquiva mais, causa bem mais dano e sofre menos.', actionText: 'Vestido da Valquíria Sagrado', gif: 'undine_vestido_da_valquiria_sagrado.gif', gifDurationMs: 12_000, grimoire: 'agua', spirit: 'undine', magic: true, element: 'agua',
    type: 'bonus', attribute: 'magiaReforco', manaCost: 42, cooldown: 6, cleanses: ['queimadura', 'sangramento', 'envenenado'],
    active: { name: 'Vestido da Valquíria Sagrado', emoji: '🌊', turns: 3, mods: { moveDelta: 4, dodgeDelta: 0.15, damagePct: 0.32, damageResist: 0.2 } },
    requiresLearned: 'vestido_da_valquiria',
    minLevel: 44, after: 'undine_mergulho_espiritual_agua',
    use(battle, user) {
      for (const id of this.cleanses) fx.removeEffect(user, id);
      return `✨ ${user.name} vestiu o **Vestido da Valquíria Sagrado**: a água purificou o corpo e a malícia se desfez.`;
    },
  },

  // ---- Grimório Estelar (MÍTICO) ----
  // Estrelas que o usuário gera e liga com feixes de luz: um disparo concentrado, um chicote de luz que corta tudo,
  // uma barreira retangular que segura até magia de demônio e o teletransporte até uma das estrelas.
  // Escala de atributo da raridade (2x): o dano base é mais baixo, como no Tempo. Com 4 magias, ganha ranks (9 nós).
  // Árvore: Quartile Hasta -> { Quartile Flagellum }, { Quartile Scutum -> Conjunção }.
  // Luz de quatro estrelas num feixe só: médio alcance, mais forte que o disparo de uma estrela
  quartile_hasta: {
    id: 'quartile_hasta', name: 'Quartile Hasta', description: 'Junta a luz de quatro estrelas num único feixe, maior e mais forte que o disparo de uma estrela só. Ataque de médio alcance.', actionText: 'Quartile Hasta', gif: 'estelar_quartile_hasta.gif', grimoire: 'estelar', magic: true, element: 'estelar',
    type: 'attack', range: 3, damage: [9, 14], attribute: 'magiaAtaque', manaCost: 13,
    minLevel: 4, // raiz da árvore Estelar
    // Rank II e III: feixe mais concentrado, mais dano
    ranks: [
      { minLevel: 14, damage: [12, 17] },
      { minLevel: 30, damage: [17, 24] },
    ],
  },
  // Linha de luz estelar ligando quatro estrelas, balançada como chicote: longo alcance, corta defesas e deixa o alvo sangrando
  quartile_flagellum: {
    id: 'quartile_flagellum', name: 'Quartile Flagellum', description: 'Estende da mão uma linha de luz estelar que liga quatro estrelas e a balança como um chicote, tão fina e afiada que corta pessoas e paredes com facilidade. Ataque de longo alcance que corta as defesas (o Bloqueio segura bem menos) e deixa o alvo Sangrando.', actionText: 'Quartile Flagellum', gif: 'estelar_quartile_flagellum.gif', grimoire: 'estelar', magic: true, element: 'estelar',
    type: 'attack', range: 5, damage: [12, 18], attribute: 'magiaMaldicao', manaCost: 20, cooldown: 2, pierceBlock: 0.4,
    pierceText: '✨ A linha de luz cortou a defesa como se fosse papel.',
    applies: [{ effect: 'sangramento', turns: 3, stacks: 2, to: 'enemy' }],
    minLevel: 12, after: 'quartile_hasta',
    // Rank II: chicote mais longo e afiado
    ranks: [
      { minLevel: 34, damage: [19, 27] },
    ],
  },
  // Quatro estrelas em retângulo ligadas por feixes de luz: barreira que segura até magia reforçada por demônio, e protege aliados
  quartile_scutum: {
    id: 'quartile_scutum', name: 'Quartile Scutum', description: 'Gera quatro estrelas e as organiza em retângulo; feixes de luz ligam as estrelas pelas bordas e formam uma barreira capaz de aguentar magia reforçada por poder de demônio. Reação de bloqueio, ainda mais forte contra magias, que segura até golpes que ignoram Bloqueio, e pode proteger um aliado a até 2 casas.', actionText: 'Quartile Scutum', gif: 'estelar_quartile_scutum.gif', grimoire: 'estelar', magic: true,
    type: 'reaction', kind: 'block', absorb: [9, 14], attribute: 'magiaDefesa', manaCost: 18, cooldown: 2, emoji: '✨', magicBonus: 1.25, cutsThrough: true, guardsAllies: 2,
    minLevel: 10, after: 'quartile_hasta',
    // Rank II: estrelas mais brilhantes, barreira mais resistente
    ranks: [
      { minLevel: 28, absorb: [14, 21] },
    ],
  },
  // Estrela acima da cabeça e um círculo com dois dedos: teletransporte instantâneo até o ponto embaixo de outra estrela
  conjuncao: {
    id: 'conjuncao', name: 'Conjunção', description: 'Coloca uma estrela acima da cabeça, ergue dois dedos e faz um círculo com eles, teletransportando-se para o ponto embaixo de uma das suas estrelas. Serve até para escapar de Magia Espacial. Reação de esquiva instantânea (a velocidade do golpe não atrapalha); se der certo, você reaparece até 5 casas longe de quem atacou.', actionText: 'Conjunção', gif: 'estelar_conjuncao.gif', grimoire: 'estelar', magic: true,
    type: 'reaction', kind: 'dodge', requiresAttribute: 'destreza', chance: 0.6, ignoresSpeed: true, blink: 5, manaCost: 15, cooldown: 2, emoji: '🌟',
    blinkText: me => `🌟 ${me.name} fez um círculo com os dedos e se teletransportou para baixo de outra estrela, longe do golpe.`,
    minLevel: 20, after: 'quartile_scutum',
    // Rank II: o círculo sai mais rápido
    ranks: [
      { minLevel: 42, chance: 0.7 },
    ],
  },

  // ---- Grimório do Espelho (RARO) ----
  // Sem ranks: com tantas magias, a progressão é a própria árvore, da mais fraca para a mais forte.
  // Espelhos que disparam e refletem raios de luz (longo alcance), teletransporte até um espelho, reflexo de magias e
  // a Duplicata Real: um clone saído do espelho que luta sozinho e libera o Refrão de Reflexão Dupla. Escala da raridade (1,15x).
  // Árvore: Raio Refletido -> { Magia de Espelhos -> Mudança de Espelhos -> Reflexão Completa }, { Refrão de Reflexão
  //         -> Refrão de Reflexão Grande }, { Raio de Reflexão Grande }, { Duplicata Real -> Refrão de Reflexão Dupla
  //         }.
  // Raio de luz disparado de um espelho, sem gesto nenhum: longo alcance, barato e rápido
  raio_refletido: {
    id: 'raio_refletido', name: 'Raio Refletido', description: 'Manifesta um espelho e dispara dele um raio de luz mágica no alvo, sem precisar de gesto nenhum, rápido e forte o bastante para atravessar uma parede. Ataque de longo alcance, barato e difícil de esquivar.', actionText: 'Raio Refletido', gif: 'espelho_raio_refletido.gif', grimoire: 'espelho', magic: true,
    type: 'attack', range: 5, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 13, dodgePenalty: 0.1,
    minLevel: 4, // raiz da árvore do Espelho
  },
  // Teletransporte até um espelho invocado onde você quiser (o jogador escolhe direção e casas)
  magia_de_espelhos: {
    id: 'magia_de_espelhos', name: 'Magia de Espelhos', description: 'Invoca um espelho no lugar que quiser e se teletransporta na hora até ele, surgindo à sua frente. Ação bônus para escapar, se reposicionar ou surpreender o adversário.', actionText: 'Magia de Espelhos', gif: 'espelho_magia_de_espelhos.gif', grimoire: 'espelho', magic: true,
    type: 'bonus', attribute: 'magiaCriacao', manaCost: 17, cooldown: 2, teleport: 'self', destRange: 5,
    teleportText: me => `🪞 ${me.name} entrou num espelho e surgiu na frente de outro, em outro ponto do mapa.`,
    minLevel: 8, after: 'raio_refletido',
  },
  // Espelho ampliado até o tamanho da magia: devolve o feitiço para quem lançou
  reflexao_completa: {
    id: 'reflexao_completa', name: 'Reflexão Completa', description: 'Salta na frente da magia que se aproxima com um espelho e o amplia até o tamanho dela, refletindo-a de volta para o conjurador. Reação contra magia: você não sofre dano e quem lançou recebe parte dele.', actionText: 'Reflexão Completa', gif: 'espelho_reflexao_completa.gif', grimoire: 'espelho', magic: true,
    type: 'reaction', kind: 'reflect', attribute: 'magiaDefesa', reflect: 0.6, onlyVsMagic: true, manaCost: 34, cooldown: 2, emoji: '🪞',
    minLevel: 36, after: 'mudanca_de_espelhos',
  },
  // Espelhos refletem a luz uns nos outros: acerta o alvo e quem está entre os espelhos (perto dele)
  refrao_de_reflexao: {
    id: 'refrao_de_reflexao', name: 'Refrão de Reflexão', description: 'Manifesta vários espelhos que refletem a luz uns nos outros e destroem tudo o que estiver entre eles. Ataque de longo alcance que também acerta quem está perto do alvo.', actionText: 'Refrão de Reflexão', gif: 'espelho_refrao_de_reflexao.gif', grimoire: 'espelho', magic: true,
    type: 'attack', range: 5, damage: [10, 15], attribute: 'magiaAtaque', manaCost: 22, cooldown: 2, splash: { radius: 1, share: 0.5 },
    minLevel: 12, after: 'raio_refletido',
  },
  // Esquiva por espelho: some na frente do golpe e reaparece colado no atacante
  mudanca_de_espelhos: {
    id: 'mudanca_de_espelhos', name: 'Mudança de Espelhos', description: 'Invoca um espelho num ponto que quiser e aparece na hora em frente a ele, esquivando o ataque ou ganhando uma posição melhor. Reação de esquiva; se der certo, você reaparece colado em quem atacou.', actionText: 'Mudança de Espelhos', gif: 'espelho_mudanca_de_espelhos.gif', grimoire: 'espelho', magic: true,
    type: 'reaction', kind: 'dodge', requiresAttribute: 'destreza', chance: 0.55, blink: 5, blinkTo: 'attacker', manaCost: 17, cooldown: 2, emoji: '🪞',
    blinkText: (me, foe) => `🪞 ${me.name} sumiu num espelho e reapareceu bem ao lado de ${foe.name}.`,
    minLevel: 16, after: 'magia_de_espelhos',
  },
  // Espelho grande: raio enorme, mais dano e mais difícil de esquivar, mas gasta muita mana
  raio_de_reflexao_grande: {
    id: 'raio_de_reflexao_grande', name: 'Raio de Reflexão Grande', description: 'Manifesta um grande espelho e dispara dele um grande raio de luz no alvo. O espelho ampliado pede mais magia: dano alto, longo alcance e difícil de esquivar, mas custa caro.', actionText: 'Raio de Reflexão Grande', gif: 'espelho_raio_de_reflexao_grande.gif', grimoire: 'espelho', magic: true,
    type: 'attack', range: 6, damage: [14, 20], attribute: 'magiaAtaque', manaCost: 32, cooldown: 3, dodgePenalty: 0.2,
    minLevel: 18, after: 'raio_refletido',
  },
  // O reflexo sai do espelho: luta sozinho no mapa e repete as suas magias (mais dano); libera o Refrão de Reflexão Dupla
  duplicata_real: {
    id: 'duplicata_real', name: 'Duplicata Real', description: 'Manifesta um espelho e invoca dele o seu reflexo, com tudo invertido. O clone usa as mesmas magias que você: aparece no mapa e luta sozinho até ser destruído, e enquanto ele existir seus golpes ficam mais fortes e o Refrão de Reflexão Dupla fica liberado.', actionText: 'Duplicata Real', gif: 'espelho_duplicata_real.gif', grimoire: 'espelho', magic: true,
    type: 'bonus', manaCost: 32, cooldown: 5, attribute: 'magiaCriacao',
    summon: {
      count: 1, hp: 30, damage: [5, 8], share: 0.4, label: 'Reflexo', look: 'espelho', emoji: '🪞', linkedActive: { id: 'duplicata_real', name: 'Duplicata Real', emoji: '🪞', mods: { damagePct: 0.12 } },
      text: (owner, n, hp) => (n
        ? `🪞 O reflexo de ${owner.name} saiu do espelho, com ${hp} de vida. Ele luta sozinho até ser destruído.`
        : `🪞 Não havia espaço livre para o reflexo de ${owner.name} sair do espelho.`),
    },
    minLevel: 24, after: 'raio_refletido',
  },
  // Série de espelhos grandes ao seu redor: a luz refletida atinge todos os inimigos por perto
  refrao_de_reflexao_grande: {
    id: 'refrao_de_reflexao_grande', name: 'Refrão de Reflexão Grande', description: 'Manifesta uma série de grandes espelhos que refletem luz mágica uns nos outros e destroem tudo o que estiver entre eles. Os espelhos ampliados pedem mais magia: atinge todos os inimigos ao seu redor.', actionText: 'Refrão de Reflexão Grande', gif: 'espelho_refrao_de_reflexao_grande.gif', grimoire: 'espelho', magic: true,
    type: 'bonus', usesAttack: true, manaCost: 45, cooldown: 4, area: { radius: 4 }, damage: [15, 21], attribute: 'magiaAtaque',
    minLevel: 36, after: 'refrao_de_reflexao',
    use(battle, user) {
      const lines = [`🪞 Os grandes espelhos de ${user.name} refletiram a luz uns nos outros.`];
      for (const foe of foesInArea(battle, user, this.area.radius)) {
        lines.push(`✨ ${foe.name} foi atingido pela luz refletida (**${hitWithMagic(this, user, foe)}** de dano).`, ...fx.onHit(foe));
      }
      lines.push(...hitSummonsInArea(this, battle, user, this.area.radius));
      return lines.join(NL);
    },
  },
  // Com a Duplicata Real ativa: o dobro de espelhos, médio alcance e dano muito alto em volta do alvo
  refrao_de_reflexao_dupla: {
    id: 'refrao_de_reflexao_dupla', name: 'Refrão de Reflexão Dupla', description: 'Com a Duplicata Real ativa, você e o reflexo manifestam o dobro de espelhos do Refrão de Reflexão, e a luz refletida destrói tudo o que estiver entre eles. Médio alcance, dano muito alto, e acerta também quem está perto do alvo.', actionText: 'Refrão de Reflexão Dupla', gif: 'espelho_refrao_de_reflexao_dupla.gif', grimoire: 'espelho', magic: true,
    type: 'attack', range: 3, damage: [23, 32], attribute: 'magiaAtaque', manaCost: 40, cooldown: 3, splash: { radius: 1, share: 0.6 },
    requiresActive: 'duplicata_real',
    minLevel: 42, after: 'duplicata_real',
  },

  // ---- Grimório Água Silva (ÉPICO, evolução da Água) ----
  // Só para a linhagem Silva: toma o lugar da Água comum (EVOLUTIONS em grimoires.js). O Dragão e a Serpente do Mar e o Vestido da
  // Valquíria da Noelle. Com 8 magias, sem ranks.
  // Árvore: Projétil de Água Benta -> { Serpente Marinha }, { Bobina Leviatã }; Serpente + Bobina -> Esferas -> Berço -> Ninho ->
  //         Rugido -> Vestido da Valquíria (modo ativo).
  // Grande bala de água benta: o impacto arremessa longe
  projetil_de_agua_benta: {
    id: 'projetil_de_agua_benta', name: 'Projétil de Água Benta', description: 'Junta massas de água numa grande bala e a lança no alvo, com tanta força que, mesmo desviada, arremessa quem a recebe. Ataque de longo alcance, barato, que empurra o alvo 1 casa.', actionText: 'Projétil de Água Benta', gif: 'agua_projetil_de_agua_benta.gif', grimoire: 'agua_silva', magic: true, element: 'agua',
    type: 'attack', range: 4, damage: [9, 13], attribute: 'magiaAtaque', manaCost: 14, push: 1,
    minLevel: 4,
  },
  // Serpente veloz que circula e mutila os alvos
  serpente_marinha: {
    id: 'serpente_marinha', name: 'Serpente Marinha Que Negocia a Morte', description: 'Libera do grimório um jato de água em forma de serpente, veloz a ponto de mutilar só ao avançar e capaz de derrubar vários alvos próximos. Ataque de médio alcance que atinge quem estiver colado no alvo e o deixa Sangrando.', actionText: 'Serpente Marinha Que Negocia a Morte', gif: 'agua_serpente_marinha.gif', grimoire: 'agua_silva', magic: true, element: 'agua',
    type: 'attack', range: 3, damage: [10, 14], attribute: 'magiaMaldicao', manaCost: 18, cooldown: 1, splash: { radius: 1, share: 0.5 },
    applies: [{ effect: 'sangramento', turns: 3, stacks: 1, to: 'enemy' }],
    minLevel: 10, after: 'projetil_de_agua_benta',
  },
  // Fio de água em forma de serpente que se enrola no alvo
  bobina_leviata: {
    id: 'bobina_leviata', name: 'Bobina Leviatã', description: 'Lança um fio de água em forma de serpente que se enrola numa bobina em volta do alvo para contê-lo. Ataque de médio alcance, de pouco dano, que deixa o alvo Preso e Encharcado.', actionText: 'Bobina Leviatã', gif: 'agua_bobina_leviata.gif', grimoire: 'agua_silva', magic: true, element: 'agua',
    type: 'attack', range: 3, damage: [7, 11], attribute: 'magiaRestricao', manaCost: 20, cooldown: 3,
    applies: [{ effect: 'preso', turns: 2, to: 'enemy' }, { effect: 'encharcado', turns: 2, to: 'enemy' }],
    minLevel: 14, after: 'projetil_de_agua_benta',
  },
  // Esferas giratórias: abrem crateras, jogam longe e encharcam
  esferas_de_agua_do_dragao_do_mar: {
    id: 'esferas_de_agua_do_dragao_do_mar', name: 'Esferas de Água do Dragão do Mar', description: 'Cria grandes esferas giratórias de água nas mãos e ao redor e as lança no alvo, com força para abrir crateras e jogar pessoas pelo ar. Ataque de médio alcance que atinge quem estiver perto, empurra o alvo e o deixa Encharcado.', actionText: 'Esferas de Água do Dragão do Mar', gif: 'agua_esferas_de_agua_do_dragao_do_mar.gif', grimoire: 'agua_silva', magic: true, element: 'agua',
    type: 'attack', range: 3, damage: [15, 20], attribute: 'magiaMaldicao', manaCost: 26, cooldown: 2, push: 2, splash: { radius: 1, share: 0.5 },
    applies: [{ effect: 'encharcado', turns: 2, to: 'enemy' }],
    minLevel: 20, after: ['serpente_marinha', 'bobina_leviata'],
  },
  // Esfera suave de turbilhão que acolhe e depois transporta
  berco_do_dragao_do_mar: {
    id: 'berco_do_dragao_do_mar', name: 'Berço do Dragão do Mar', description: 'Manifesta uma enorme e suave esfera de turbilhão com um anel de gotas, capaz de transportar grupos de pessoas. Reação de bloqueio que protege você ou um aliado a até 3 casas; quem foi acolhido anda 2 casas a mais no próximo turno.', actionText: 'Berço do Dragão do Mar', gif: 'agua_berco_do_dragao_do_mar.gif', grimoire: 'agua_silva', magic: true,
    type: 'reaction', kind: 'block', absorb: [11, 15], attribute: 'magiaDefesa', manaCost: 22, cooldown: 2, emoji: '🫧', guardsAllies: 3,
    active: { emoji: '🫧', turns: 1, mods: { moveDelta: 2 } },
    minLevel: 24, after: 'esferas_de_agua_do_dragao_do_mar',
  },
  // Cúpula de redemoinhos: segura perfurações de todos os lados e permite sair de surpresa
  ninho_do_dragao_do_mar: {
    id: 'ninho_do_dragao_do_mar', name: 'Ninho do Dragão do Mar', description: 'Agachado, com as mãos perto do chão, você ergue uma cúpula de redemoinhos de tamanho controlável, que segura várias perfurações de qualquer direção e da qual dá para sair atacando de surpresa. Reação de bloqueio muito forte, que segura até golpes que atravessam defesas, protege um aliado a até 3 casas e dá +15% de dano no próximo turno de quem estava dentro.', actionText: 'Ninho do Dragão do Mar', gif: 'agua_ninho_do_dragao_do_mar.gif', grimoire: 'agua_silva', magic: true,
    type: 'reaction', kind: 'block', absorb: [14, 19], attribute: 'magiaDefesa', manaCost: 30, cooldown: 3, emoji: '🌀', guardsAllies: 3,
    cutsThrough: true, ignoresPierce: true,
    active: { emoji: '🌀', turns: 1, mods: { damagePct: 0.15 } },
    minLevel: 32, after: 'berco_do_dragao_do_mar',
  },
  // O ataque mais forte da Água: o dragão faz a volta se o alvo desviar
  rugido_do_dragao_do_mar: {
    id: 'rugido_do_dragao_do_mar', name: 'Rugido do Dragão do Mar', description: 'Aponta o braço e dispara em voo um dragão do mar de dentes afiados e corpo em redemoinho; se o alvo desviar, você muda a direção no ar e o acerta pelas costas. Ataque de longo alcance, o mais forte da Água e muito difícil de esquivar.', actionText: 'Rugido do Dragão do Mar', gif: 'agua_rugido_do_dragao_do_mar.gif', grimoire: 'agua_silva', magic: true, element: 'agua',
    type: 'attack', range: 5, damage: [23, 31], attribute: 'magiaAtaque', manaCost: 39, cooldown: 3, dodgePenalty: 0.35,
    minLevel: 36, after: 'ninho_do_dragao_do_mar',
  },
  // Armadura de água com asas e jato e uma lança em espiral: modo ativo de velocidade, esquiva e dano, o mais forte da Água
  vestido_da_valquiria: {
    id: 'vestido_da_valquiria', name: 'Vestido da Valquíria', description: 'Com o grimório aberto, veste uma armadura de água com asas e um jato que o faz deslizar pelo ar, e empunha uma lança de água em espiral que fura outros feitiços. Ação bônus que liga um modo ativo por 3 turnos, contando com o atual: você anda 3 casas a mais, esquiva mais, causa mais dano e sofre menos.', actionText: 'Vestido da Valquíria', gif: 'agua_vestido_da_valquiria.gif', grimoire: 'agua_silva', magic: true, element: 'agua',
    type: 'bonus', attribute: 'magiaReforco', manaCost: 40, cooldown: 5,
    active: { name: 'Vestido da Valquíria', emoji: '🌊', turns: 3, mods: { moveDelta: 3, dodgeDelta: 0.12, damagePct: 0.25, damageResist: 0.15 } },
    minLevel: 42, after: 'rugido_do_dragao_do_mar',
  },

  // ---- Grimório da Água (COMUM) ----
  // Lança, punho e martelo de água, jatos pressurizados, o cilindro que prende e afoga, o Escudo (segura até relâmpago), a cortina e
  // as águas-vivas que curam. Escala de atributo da raridade (1x). Com 8 magias, sem ranks.
  // Árvore: Lança de Água -> { Punho Sagrado do Amor -> Martelo do Deus do Mar -> Cascata Destruidora },
  //         { Cortina de Água -> Operação Meduza }, { Escudo do Deus do Mar -> Cilindro de Água }.
  // Lança de água com uma fita: golpe barato, a raiz da árvore
  lanca_de_agua: {
    id: 'lanca_de_agua', name: 'Lança de Água', description: 'Cria uma lança feita de água, com uma fita de água presa a ela, que pode ser lançada no alvo. Ataque de curto alcance, barato.', actionText: 'Lança de Água', gif: 'agua_lanca_de_agua.gif', grimoire: 'agua', magic: true, element: 'agua',
    type: 'attack', range: 2, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 10,
    minLevel: 4, // raiz da árvore da Água
  },
  // Punho de água que copia os movimentos do usuário e esmaga o alvo
  punho_sagrado_do_amor: {
    id: 'punho_sagrado_do_amor', name: 'Punho Sagrado do Amor', description: 'Um punho de água, com uma cruz branca brilhante dentro, repete os seus movimentos em qualquer direção para esmagar o alvo, forte o bastante para abrir crateras. Ataque de curto alcance, forte, que esmaga parte da defesa.', actionText: 'Punho Sagrado do Amor', gif: 'agua_punho_sagrado_do_amor.gif', grimoire: 'agua', magic: true, element: 'agua',
    type: 'attack', range: 2, damage: [13, 18], attribute: 'magiaAtaque', manaCost: 15, pierceBlock: 0.25,
    pierceText: '👊 O punho esmagou parte da defesa.',
    minLevel: 8, after: 'lanca_de_agua',
  },
  // Antebraço gigante com um martelo, balançado como o braço do usuário
  martelo_do_deus_do_mar: {
    id: 'martelo_do_deus_do_mar', name: 'Martelo do Deus do Mar', description: 'Manifesta um enorme antebraço com um martelo igualmente grande acima de você, que golpeia na horizontal ou na vertical junto com o seu braço. Ataque de médio alcance que atinge quem estiver colado no alvo e o arremessa para trás.', actionText: 'Martelo do Deus do Mar', gif: 'agua_martelo_do_deus_do_mar.gif', grimoire: 'agua', magic: true, element: 'agua',
    type: 'attack', range: 3, damage: [15, 21], attribute: 'magiaAtaque', manaCost: 24, cooldown: 2, push: 2, splash: { radius: 1, share: 0.4 },
    minLevel: 18, after: 'punho_sagrado_do_amor',
  },
  // Cinco bolas de água acima da cabeça disparando jatos pressurizados
  cascata_destruidora: {
    id: 'cascata_destruidora', name: 'Cascata Destruidora', description: 'Levanta a mão e manifesta cinco bolas de água acima da cabeça, que disparam jatos de água pressurizada no alvo. Ataque de médio alcance, o mais forte da Água, difícil de esquivar, que fura parte da defesa e deixa o alvo Encharcado.', actionText: 'Cascata Destruidora', gif: 'agua_cascata_destruidora.gif', grimoire: 'agua', magic: true, element: 'agua',
    type: 'attack', range: 3, damage: [23, 32], attribute: 'magiaMaldicao', manaCost: 39, cooldown: 3, dodgePenalty: 0.2, pierceBlock: 0.3,
    pierceText: '💦 A pressão dos jatos furou parte da defesa.',
    applies: [{ effect: 'encharcado', turns: 2, to: 'enemy' }],
    minLevel: 42, after: 'martelo_do_deus_do_mar',
  },
  // Cilindro que prende (o centro fica seco); num alvo já preso, vira esfera e afoga
  cilindro_de_agua: {
    id: 'cilindro_de_agua', name: 'Cilindro de Água', description: 'Faz surgir aos pés do alvo um círculo de água que sobe num cilindro e o prende, deixando o centro seco para ele respirar; o cilindro também pode virar uma esfera para afogar. O alvo fica Preso e Encharcado; se já estava Preso ou Imobilizado, é afogado: leva dano e fica Sufocando.', actionText: 'Cilindro de Água', gif: 'agua_cilindro_de_agua.gif', grimoire: 'agua', magic: true,
    type: 'bonus', usesAttack: true, attribute: 'magiaRestricao', manaCost: 27, cooldown: 4, targetRange: 3, damage: [13, 19],
    drown: [{ effect: 'sufocamento', turns: 3 }],
    use(battle, user, foe) {
      const trapped = fx.hasEffect(foe, 'preso') || fx.hasEffect(foe, 'imobilizado');
      const lines = [trapped
        ? `🌊 O **Cilindro de Água** de ${user.name} se fechou numa esfera e começou a afogar ${foe.name}.`
        : `🌊 Um **Cilindro de Água** subiu em volta de ${foe.name}.`];
      if (trapped) {
        lines.push(`💢 ${foe.name} sofreu **${hitWithMagic(this, user, foe)}** de dano.`, ...fx.onHit(foe, 'agua'));
        if (foe.hp > 0) lines.push(...fx.applyAbilityEffects({ applies: this.drown }, user, foe));
      }
      if (foe.hp > 0) lines.push(...fx.applyAbilityEffects({ applies: [{ effect: 'preso', turns: 2 }, { effect: 'encharcado', turns: 2 }] }, user, foe));
      return lines.join(NL);
    },
    minLevel: 30, after: 'escudo_do_deus_do_mar',
  },
  // Cobre o corpo de água: apaga o fogo e amortece golpes
  cortina_de_agua: {
    id: 'cortina_de_agua', name: 'Cortina de Água', description: 'Cobre você com uma grande quantidade de água, útil para apagar o fogo que tomou o corpo. Ação bônus que apaga a sua Queimadura e reduz o dano que você sofre por 2 turnos.', actionText: 'Cortina de Água', gif: 'agua_cortina_de_agua.gif', grimoire: 'agua', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 13, cooldown: 3, cleanses: ['queimadura'],
    active: { emoji: '🌊', turns: 2, mods: { damageResist: 0.2 } },
    use(battle, user) {
      const had = fx.hasEffect(user, 'queimadura');
      fx.removeEffect(user, 'queimadura');
      return `🌊 ${user.name} se cobriu com uma **Cortina de Água**${had ? ' e apagou as chamas' : ''}.`;
    },
    minLevel: 6, after: 'lanca_de_agua',
  },
  // Enxame de águas-vivas que examina e cura a ferida
  operacao_meduza: {
    id: 'operacao_meduza', name: 'Operação Meduza', description: 'Cria um enxame de águas-vivas de água cujos tentáculos envolvem a ferida, permitindo analisá-la e curá-la. Ação bônus que cura você ou o aliado mais ferido a até 3 casas e estanca o Sangramento.', actionText: 'Operação Meduza', gif: 'agua_operacao_meduza.gif', grimoire: 'agua', magic: true,
    type: 'bonus', attribute: 'magiaCura', manaCost: 21, cooldown: 3, radius: 3, heal: [14, 20], cleanses: ['sangramento'],
    use(battle, user) {
      const target = alliesNear(battle, user, this.radius).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; // o mais ferido
      const healed = Math.max(0, Math.min(target.maxHp - target.hp, rollPower(user, this, this.heal)));
      target.hp += healed;
      const lines = [`🪼 As águas-vivas de ${user.name} envolveram ${target === user ? 'as próprias feridas' : `as feridas de ${target.name}`}: ❤️ +${healed} de vida.`];
      if (fx.hasEffect(target, 'sangramento')) {
        fx.removeEffect(target, 'sangramento');
        lines.push(`🩹 O Sangramento de ${target.name} foi estancado.`);
      }
      return lines.join(NL);
    },
    minLevel: 14, after: 'cortina_de_agua',
  },
  // Enorme escudo de água que, mesmo sendo água, segura relâmpago
  escudo_do_deus_do_mar: {
    id: 'escudo_do_deus_do_mar', name: 'Escudo do Deus do Mar', description: 'Manifesta um enorme escudo de água que levita perto de você e, apesar de ser água, consegue bloquear Magia de Relâmpago. Reação de bloqueio, muito mais forte contra relâmpago.', actionText: 'Escudo do Deus do Mar', gif: 'agua_escudo_do_deus_do_mar.gif', grimoire: 'agua', magic: true,
    type: 'reaction', kind: 'block', absorb: [7, 11], attribute: 'magiaDefesa', manaCost: 15, emoji: '🛡️', elementBonus: { relampago: 1.6 },
    minLevel: 8, after: 'lanca_de_agua',
  },

  // ---- Grimório das Plantas (COMUM) ----
  // Vinhas, raízes e flores: um chicote, um canhão de mana, vinhas que furam e prendem de longe e muito suporte (cura em
  // grupo, o Manto que libera o Paraíso de Cura e o Pólen que fortalece um aliado). Escala de atributo da raridade (1x).
  // Com 7 magias, só a raiz tem rank (8 nós).
  // Árvore: Flor do Canteiro -> { Flor de Canhão Mágico -> Vida Valtoria Verdejante }, { Pólen Mágico },
  //         { Berço de Flores -> Manto de Cura Floral -> Paraíso de Cura Floral }.
  // Raiz que surge do solo e chicoteia: golpe barato, a raiz da árvore
  flor_do_canteiro: {
    id: 'flor_do_canteiro', name: 'Flor do Canteiro', description: 'Estende a mão e uma raiz surge do solo para chicotear o alvo. Ataque de médio alcance, barato.', actionText: 'Flor do Canteiro', gif: 'plantas_flor_do_canteiro.gif', grimoire: 'plantas', magic: true, element: 'planta',
    type: 'attack', range: 3, damage: [8, 12], attribute: 'magiaAtaque', manaCost: 10,
    minLevel: 4, // raiz da árvore das Plantas
    // Rank II: raiz mais grossa
    ranks: [
      { minLevel: 18, damage: [12, 17] },
    ],
  },
  // Flor gigante que junta mana entre as pétalas e dispara um feixe explosivo
  flor_de_canhao_magico: {
    id: 'flor_de_canhao_magico', name: 'Flor de Canhão Mágico', description: 'Faz brotar inúmeras vinhas das quais nasce uma flor gigante, que reúne mana entre as pétalas e a dispara num feixe concentrado que explode no alvo. Ataque de médio alcance, forte, cuja explosão atinge quem estiver colado no alvo.', actionText: 'Flor de Canhão Mágico', gif: 'plantas_flor_de_canhao_magico.gif', grimoire: 'plantas', magic: true, element: 'planta',
    type: 'attack', range: 3, damage: [14, 20], attribute: 'magiaAtaque', manaCost: 21, cooldown: 2, splash: { radius: 1, share: 0.5 },
    minLevel: 10, after: 'flor_do_canteiro',
  },
  // Círculo mágico de onde brotam vinhas enormes que furam e restringem
  vida_valtoria_verdejante: {
    id: 'vida_valtoria_verdejante', name: 'Vida Valtoria Verdejante', description: 'Cria um grande círculo mágico no chão, de onde brotam vinhas capazes de crescer a comprimentos enormes para furar e restringir. Ataque de longo alcance que deixa o alvo Preso e Sangrando.', actionText: 'Vida Valtoria Verdejante', gif: 'plantas_vida_valtoria_verdejante.gif', grimoire: 'plantas', magic: true, element: 'planta',
    type: 'attack', range: 5, damage: [14, 19], attribute: 'magiaRestricao', manaCost: 31, cooldown: 3,
    applies: [{ effect: 'preso', turns: 2, to: 'enemy' }, { effect: 'sangramento', turns: 3, stacks: 1, to: 'enemy' }],
    minLevel: 30, after: 'flor_de_canhao_magico',
  },
  // Vinhas que levam flores até o alvo: o pólen amplifica o poder mágico dele
  polen_magico: {
    id: 'polen_magico', name: 'Pólen Mágico', description: 'Estende as mãos e faz brotar vinhas do corpo até o alvo, onde flores liberam um pólen que amplifica o poder mágico dele. Ação bônus em você ou num aliado a até 3 casas: mais dano e chance de crítico por 3 turnos.', actionText: 'Pólen Mágico', gif: 'plantas_polen_magico.gif', grimoire: 'plantas', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 18, cooldown: 4, allyRange: 3,
    allyActive: { id: 'polen_magico', name: 'Pólen Mágico', emoji: '🌼', turns: 3, mods: { damagePct: 0.2, critChance: 0.1 } },
    use(battle, user, target) {
      const who = target === user ? 'em si mesmo' : `em ${target.name}`;
      return [`🌼 ${user.name} espalhou o **Pólen Mágico** ${who}.`, fx.setActive(target, fx.boostActive(this.allyActive, user))].join(NL);
    },
    minLevel: 8, after: 'flor_do_canteiro',
  },
  // Berços florais esféricos, um para cada pessoa
  berco_de_flores_onirico_de_cura: {
    id: 'berco_de_flores_onirico_de_cura', name: 'Berço de Flores Onírico de Cura', description: 'Invoca vinhas que formam berços florais esféricos, um para cada pessoa, envolvendo-a em pétalas e lírios que curam as feridas. Ação bônus que cura você e todos os aliados a até 3 casas.', actionText: 'Berço de Flores Onírico de Cura', gif: 'plantas_berco_de_flores_onirico_de_cura.gif', grimoire: 'plantas', magic: true,
    type: 'bonus', attribute: 'magiaCura', manaCost: 22, cooldown: 3, radius: 3, heal: [10, 15],
    use(battle, user) {
      const lines = [`🌸 ${user.name} formou os **Berços de Flores**.`];
      for (const p of alliesNear(battle, user, this.radius)) {
        const healed = Math.max(0, Math.min(p.maxHp - p.hp, rollPower(user, this, this.heal)));
        p.hp += healed;
        lines.push(`🌷 ${p.name} foi envolvido pelas pétalas: ❤️ +${healed} de vida.`);
      }
      return lines.join(NL);
    },
    minLevel: 8, after: 'flor_do_canteiro',
  },
  // Vestido de flores com asas: cura forte em si mesmo e libera o Paraíso
  manto_de_cura_floral_da_princesa: {
    id: 'manto_de_cura_floral_da_princesa', name: 'Manto de Cura Floral da Princesa', description: 'Reveste-se de trepadeiras e flores num vestido com ornamentos em forma de asas e canaliza a mana para curar depressa até ferimentos críticos. Ação bônus que cura muito a sua vida; o Manto dura 4 turnos e libera o Paraíso de Cura Floral.', actionText: 'Manto de Cura Floral da Princesa', gif: 'plantas_manto_de_cura_floral_da_princesa.gif', grimoire: 'plantas', magic: true,
    type: 'bonus', attribute: 'magiaCura', manaCost: 28, cooldown: 4, heal: [23, 32],
    active: { emoji: '👑', turns: 4 },
    use(battle, user) {
      const healed = Math.max(0, Math.min(user.maxHp - user.hp, rollPower(user, this, this.heal)));
      user.hp += healed;
      return `👑 ${user.name} vestiu o **Manto de Cura Floral da Princesa**: ❤️ +${healed} de vida.`;
    },
    minLevel: 20, after: 'berco_de_flores_onirico_de_cura',
  },
  // Grande círculo com raízes: flores brotam perto dos feridos. Só com o Manto vestido
  paraiso_de_cura_floral_da_princesa: {
    id: 'paraiso_de_cura_floral_da_princesa', name: 'Paraíso de Cura Floral da Princesa', description: 'Vestindo o Manto, cria um grande círculo mágico e estende pequenas raízes pelo chão, e flores brotam perto das pessoas feridas, curando-as. Gasta a ação de ataque: cura muito você e todos os aliados a até 5 casas; exige o Manto de Cura Floral ativo.', actionText: 'Paraíso de Cura Floral da Princesa', gif: 'plantas_paraiso_de_cura_floral_da_princesa.gif', grimoire: 'plantas', magic: true,
    type: 'bonus', usesAttack: true, attribute: 'magiaCura', manaCost: 49, cooldown: 5, radius: 5, heal: [28, 40],
    requiresActive: 'manto_de_cura_floral_da_princesa',
    use(battle, user) {
      const lines = [`🌺 ${user.name} abriu o **Paraíso de Cura Floral**.`];
      for (const p of alliesNear(battle, user, this.radius)) {
        const healed = Math.max(0, Math.min(p.maxHp - p.hp, rollPower(user, this, this.heal)));
        p.hp += healed;
        lines.push(`💐 Flores brotaram perto de ${p.name}: ❤️ +${healed} de vida.`);
      }
      return lines.join(NL);
    },
    minLevel: 42, after: 'manto_de_cura_floral_da_princesa',
  },

  // ---- Grimório Fogo Vermillion (ÉPICO, evolução do Fogo) ----
  // Só para a linhagem Vermillion: toma o lugar do Fogo comum (EVOLUTIONS em grimoires.js). Os punhos da Mereoleona, os leões do
  // Fuegoleon e as espirais do Leopold. Com 10 magias, sem ranks.
  // Árvore (desenho do João, com dois galhos que se juntam): Chamas Espirais -> { Leo Palma }, { Profundas };
  //         Leo Palma + Profundas -> Ignis Columna -> Leo Rugiens; Profundas -> Calidos Brachium -> Barragem;
  //         Leo Rugiens + Barragem -> Purgatório -> Sol Perfurante -> Encarnação.
  // Soco envolto em chamas, corpo a corpo
  calidos_brachium: {
    id: 'calidos_brachium', name: 'Calidos Brachium', description: 'Envolve o punho numa aura flamejante e soca o oponente, cobrindo-o de chamas. Ataque corpo a corpo, forte para o que custa, que deixa o alvo com Queimadura.', actionText: 'Calidos Brachium', gif: 'fogo_calidos_brachium.gif', grimoire: 'fogo_vermillion', magic: true, element: 'fogo',
    type: 'attack', range: 1, damage: [15, 21], attribute: 'magiaMaldicao', manaCost: 20, cooldown: 1,
    applies: [{ effect: 'queimadura', turns: 3, to: 'enemy' }],
    minLevel: 20, after: 'chamas_espiral_profundas',
  },
  // Pilar de chamas em espiral que aguenta golpes velozes
  ignis_columna: {
    id: 'ignis_columna', name: 'Ignis Columna', description: 'Ergue ao seu redor um pilar de chamas espiraladas que protege até de cima e resiste a ataques de alta velocidade sem se quebrar. Reação de bloqueio, mais forte contra golpes difíceis de esquivar, e nada passa pelas brechas.', actionText: 'Ignis Columna', gif: 'fogo_ignis_columna.gif', grimoire: 'fogo_vermillion', magic: true,
    type: 'reaction', kind: 'block', absorb: [11, 15], attribute: 'magiaDefesa', manaCost: 20, cooldown: 1, emoji: '🔥', ignoresPierce: true, speedBonus: 1.35,
    minLevel: 18, after: ['leo_palma', 'chamas_espiral_profundas'],
  },
  // Palmas de leão de fogo ao redor do alvo, para imobilizá-lo
  leo_palma: {
    id: 'leo_palma', name: 'Leo Palma', description: 'Conjura várias palmas de leão feitas de fogo ao redor do alvo e as manipula à vontade para imobilizá-lo. Ataque de médio alcance, de pouco dano, que deixa o alvo Imobilizado.', actionText: 'Leo Palma', gif: 'fogo_leo_palma.gif', grimoire: 'fogo_vermillion', magic: true, element: 'fogo',
    type: 'attack', range: 3, damage: [6, 10], attribute: 'magiaRestricao', manaCost: 22, cooldown: 4,
    applies: [{ effect: 'imobilizado', turns: 2, to: 'enemy' }],
    minLevel: 10, after: 'chamas_espirais',
  },
  // Leão gigante de fogo que ruge uma explosão em área enorme
  leo_rugiens: {
    id: 'leo_rugiens', name: 'Leo Rugiens', description: 'Gera uma massa de fogo em forma de leão, grande o bastante para ser montado, e o comanda a soltar da boca uma explosão que incinera tudo no caminho. Ataque de médio alcance, muito forte, que atinge quem estiver até 2 casas do alvo.', actionText: 'Leo Rugiens', gif: 'fogo_leo_rugiens.gif', grimoire: 'fogo_vermillion', magic: true, element: 'fogo',
    type: 'attack', range: 3, damage: [18, 25], attribute: 'magiaAtaque', manaCost: 36, cooldown: 4, splash: { radius: 2, share: 0.7 },
    minLevel: 28, cost: 3, after: 'ignis_columna',
  },
  // Tornado de chamas saindo das palmas
  chamas_espirais: {
    id: 'chamas_espirais', name: 'Chamas Espirais', description: 'Gera chamas nas palmas que saem em espiral numa explosão em forma de tornado, capaz de incinerar o que estiver no caminho. Ataque de médio alcance que deixa o alvo com Queimadura.', actionText: 'Chamas Espirais', gif: 'fogo_chamas_espirais.gif', grimoire: 'fogo_vermillion', magic: true, element: 'fogo',
    type: 'attack', range: 3, damage: [9, 13], attribute: 'magiaMaldicao', manaCost: 14,
    applies: [{ effect: 'queimadura', turns: 2, to: 'enemy' }],
    minLevel: 4,
  },
  // Espiral maior, de longo alcance, com vários círculos
  chamas_espiral_profundas: {
    id: 'chamas_espiral_profundas', name: 'Chamas Espiral Profundas', description: 'Cria uma matriz de mana natural que gera uma Chama Espiral maior, que se estende por grandes distâncias, com vários círculos para atacar vários alvos. Ataque de longo alcance que atinge quem estiver perto do alvo e queima todos.', actionText: 'Chamas Espiral Profundas', gif: 'fogo_chamas_espiral_profundas.gif', grimoire: 'fogo_vermillion', magic: true, element: 'fogo',
    type: 'attack', range: 5, damage: [12, 17], attribute: 'magiaMaldicao', manaCost: 25, cooldown: 3, splash: { radius: 2, share: 0.5 }, splashApplies: true,
    applies: [{ effect: 'queimadura', turns: 3, to: 'enemy' }],
    minLevel: 14, after: 'chamas_espirais',
  },
  // Assimila a magia de fogo no corpo: força enorme
  encarnacao_do_fogo_infernal: {
    id: 'encarnacao_do_fogo_infernal', name: 'Encarnação do Fogo Infernal', description: 'Assimila uma grande quantidade de Magia de Fogo no corpo, que brilha como se você tivesse virado a própria chama, com a força muito ampliada. Ação bônus: +40% de dano e -15% de dano recebido por 4 turnos.', actionText: 'Encarnação do Fogo Infernal', gif: 'fogo_encarnacao_do_fogo_infernal.gif', grimoire: 'fogo_vermillion', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 42, cooldown: 6,
    active: { emoji: '😈', turns: 4, mods: { damagePct: 0.4, damageResist: 0.15 } },
    minLevel: 46, cost: 4, after: 'calidus_brachium_sol_perfurante',
  },
  // Rajadas de fogo vindas de várias direções
  calidos_brachium_barragem: {
    id: 'calidos_brachium_barragem', name: 'Calidos Brachium: Barragem', description: 'Toma o controle da mana ao redor e espanca o alvo com rajadas de fogo vindas de várias direções, num fluxo difícil de escapar ou defender. Ataque de médio alcance, difícil de esquivar e que passa por parte do Bloqueio.', actionText: 'Calidos Brachium: Barragem', gif: 'fogo_calidos_brachium_barragem.gif', grimoire: 'fogo_vermillion', magic: true, element: 'fogo',
    type: 'attack', range: 3, damage: [19, 26], attribute: 'magiaAtaque', manaCost: 32, cooldown: 3, dodgePenalty: 0.3, pierceBlock: 0.35,
    pierceText: '🔥 As rajadas vieram por todos os lados e furaram a defesa.',
    minLevel: 30, cost: 3, after: 'calidos_brachium',
  },
  // Rajada de socos em chamas azuis: devastadora, mas cobra do corpo
  purgatorio_de_calidus_brachium: {
    id: 'purgatorio_de_calidus_brachium', name: 'Purgatório de Calidus Brachium', description: 'Toma o controle da mana ao redor e despeja toda a força numa rajada de socos que cobre a área de chamas azuis, capazes de incinerar pedra; o esforço piora ferimentos e pode deixar você indefeso. Ataque enorme em área com Queimadura; consome 8% da sua vida e pode deixar você Paralisado.', actionText: 'Purgatório de Calidus Brachium', gif: 'fogo_purgatorio_de_calidus_brachium.gif', grimoire: 'fogo_vermillion', magic: true, element: 'fogo',
    type: 'attack', range: 3, damage: [24, 33], attribute: 'magiaMaldicao', manaCost: 43, cooldown: 5, hpCost: 0.08, splash: { radius: 2, share: 0.6 },
    applies: [{ effect: 'queimadura', turns: 3, power: 3, to: 'enemy' }, { effect: 'paralisado', turns: 2, chance: 0.5, to: 'self' }],
    minLevel: 38, cost: 4, after: ['leo_rugiens', 'calidos_brachium_barragem'],
  },
  // Anel de chamas que trava a mira, avanço e um soco que atravessa; o calor deixado dentro explode depois
  calidus_brachium_sol_perfurante: {
    id: 'calidus_brachium_sol_perfurante', name: 'Calidus Brachium: Sol Perfurante', description: 'Concentra a Magia de Fogo num anel de chamas que trava a mira, avança e dá um único soco que atravessa o inimigo num feixe de fogo; o calor deixado dentro dele detona logo depois em explosões circulares. Ataque de longo alcance que leva você até o alvo, passa por metade do Bloqueio e, no fim do turno dele, explode de novo, atingindo também quem estiver colado.', actionText: 'Calidus Brachium: Sol Perfurante', gif: 'fogo_calidus_brachium_sol_perfurante.gif', grimoire: 'fogo_vermillion', magic: true, element: 'fogo',
    type: 'attack', range: 5, damage: [26, 35], attribute: 'magiaAtaque', manaCost: 45, cooldown: 5, charge: true, pierceBlock: 0.5,
    pierceText: '☀️ O soco atravessou a defesa num feixe concentrado.',
    detonate: { share: 0.6, radius: 1 },
    minLevel: 42, cost: 4, after: 'purgatorio_de_calidus_brachium',
  },

  // ---- Grimório do Fogo (COMUM) ----
  // Bolas de fogo que explodem, a cruz que protege, amarras que atordoam, bombas-relógio, a corrente que divide a mana, o Leopardo
  // invocado e as chamas que curam. Escala de atributo da raridade (1x). Com 10 magias, sem ranks.
  // Árvore: Bola de Fogo Explosiva -> { Cruz de Chamas -> Rajada Bomba-Relógio -> Bola de Fogo Gigantesca },
  //         { Amarras de Chamas -> Arremesso Caótico -> Duelo da Corrente de Almas }, { Leopardo }, { Luz Santa -> Manto da Fênix }.
  // A raiz: explode e, mesmo cortada, os estilhaços acertam
  bola_de_fogo_explosiva: {
    id: 'bola_de_fogo_explosiva', name: 'Bola de Fogo Explosiva', description: 'Gera uma grande bola de fogo, comprime na palma e a lança; no contato ela explode e, mesmo cortada, ainda acerta com os estilhaços. Ataque de médio alcance cuja explosão atinge quem estiver colado no alvo e passa um pouco do Bloqueio.', actionText: 'Bola de Fogo Explosiva', gif: 'fogo_bola_de_fogo_explosiva.gif', grimoire: 'fogo', magic: true, element: 'fogo',
    type: 'attack', range: 3, damage: [9, 13], attribute: 'magiaAtaque', manaCost: 13, splash: { radius: 1, share: 0.4 }, pierceBlock: 0.25,
    pierceText: '🔥 Os estilhaços da bola de fogo passaram pela defesa.',
    minLevel: 4, // raiz da árvore do Fogo
  },
  // Bolas de fogo espalhadas numa área ampla, com fogo que não apaga fácil
  arremesso_caotico_da_prisao_da_morte: {
    id: 'arremesso_caotico_da_prisao_da_morte', name: 'Arremesso Caótico da Prisão da Morte', description: 'Envolto num manto de fogo, concentra a aura numa esfera e a lança; ela se divide em várias bolas que explodem numa área ampla, e esse fogo demora a se apagar. Gasta a ação de ataque: atinge todos os inimigos a até 5 casas e deixa uma Queimadura longa.', actionText: 'Arremesso Caótico da Prisão da Morte', gif: 'fogo_arremesso_caotico_da_prisao_da_morte.gif', grimoire: 'fogo', magic: true, element: 'fogo',
    type: 'bonus', usesAttack: true, attribute: 'magiaMaldicao', manaCost: 41, cooldown: 4, area: { radius: 5 }, damage: [14, 20],
    applies: [{ effect: 'queimadura', turns: 5, power: 3, to: 'enemy' }],
    use(battle, user) {
      const lines = [`☄️ O **Arremesso Caótico** de ${user.name} se dividiu em bolas de fogo por toda a área.`];
      for (const foe of foesInArea(battle, user, this.area.radius)) {
        lines.push(`💥 ${foe.name} foi atingido (**${hitWithMagic(this, user, foe)}** de dano).`, ...fx.onHit(foe, this.element));
      }
      lines.push(...hitSummonsInArea(this, battle, user, this.area.radius));
      return lines.join(NL);
    },
    minLevel: 34, cost: 3, after: 'formacao_de_amarras_de_chamas',
  },
  // Corda de fogo que aproveita o fogo já presente
  formacao_de_amarras_de_chamas: {
    id: 'formacao_de_amarras_de_chamas', name: 'Formação de Amarras de Chamas', description: 'Cria uma corda de fogo que se enrola no alvo e aproveita o fogo do ambiente, por isso costuma vir depois de outros ataques de fogo. Ataque de médio alcance que deixa o alvo Preso e pode Atordoá-lo; se ele já estiver em Queimadura, o atordoamento é certo.', actionText: 'Formação de Amarras de Chamas', gif: 'fogo_formacao_de_amarras_de_chamas.gif', grimoire: 'fogo', magic: true, element: 'fogo',
    type: 'attack', range: 3, damage: [8, 12], attribute: 'magiaRestricao', manaCost: 25, cooldown: 4,
    applies: [{ effect: 'preso', turns: 2, to: 'enemy' }, { effect: 'atordoado', turns: 1, chance: 0.4, to: 'enemy' }],
    ifBurning: [{ effect: 'atordoado', turns: 1, to: 'enemy' }],
    minLevel: 12, cost: 2, after: 'bola_de_fogo_explosiva',
  },
  // Corrente que liga os peitos: divide a mana e prende os dois frente a frente
  duelo_da_corrente_de_almas: {
    id: 'duelo_da_corrente_de_almas', name: 'Duelo da Corrente de Almas', description: 'Feitiço secreto: uma corrente de fogo indestrutível liga o seu peito ao do alvo, nivela o poder dos dois e impede a fuga, para um mago mais fraco encarar um muito mais forte. Ação bônus: puxa o alvo para o seu lado, divide a mana, aproxima a vida máxima e os atributos dos dois e os deixa Presos por 4 turnos, num duelo em que ninguém de fora interfere.', actionText: 'Duelo da Corrente de Almas', gif: 'fogo_duelo_da_corrente_de_almas.gif', grimoire: 'fogo', magic: true,
    type: 'bonus', attribute: 'magiaRestricao', manaCost: 14, cooldown: 8, targetRange: 3, soulChain: 4,
    canUse: (battle, user, foe) => (user.duel || foe.duel ? 'Um dos dois já está num duelo.' : null),
    use(battle, user, foe) {
      const { pullTo, startDuel } = require('./battle'); // aqui dentro: battle.js já depende deste arquivo
      const half = Math.floor((user.mana + foe.mana) / 2);
      user.mana = Math.min(user.maxMana, half);
      foe.mana = Math.min(foe.maxMana, half);
      const lines = [`⛓️ ${user.name} ligou o próprio peito ao de ${foe.name} com a **Corrente de Almas**.`,
        ...(distance(user.pos, foe.pos) > 1 ? pullTo(battle, user, foe, { pullText: (me, t) => `🔥 A corrente arrastou ${t.name} até ${me.name}.` }) : []),
        `🔷 A mana dos dois foi somada e dividida: ${user.name} ficou com ${user.mana} e ${foe.name} com ${foe.mana}.`];
      // +1 em você: o seu turno atual já conta
      lines.push(...startDuel(battle, user, foe, this.soulChain + 1));
      lines.push(fx.applyEffect(foe, 'preso', { turns: this.soulChain }), fx.applyEffect(user, 'preso', { turns: this.soulChain + 1 }));
      return lines.join(NL);
    },
    minLevel: 42, cost: 3, after: 'arremesso_caotico_da_prisao_da_morte',
  },
  // Leopardo de fogo que obedece como uma criatura viva
  leopardo_da_luz_guia: {
    id: 'leopardo_da_luz_guia', name: 'Leopardo da Luz Guia', description: 'Manifesta um leopardo feito de fogo, capaz de cumprir qualquer comando como se fosse uma criatura viva. Ação bônus que invoca o leopardo no mapa: ele persegue e ataca o inimigo, queimando-o.', actionText: 'Leopardo da Luz Guia', gif: 'fogo_leopardo_da_luz_guia.gif', grimoire: 'fogo', magic: true,
    type: 'bonus', attribute: 'magiaCriacao', manaCost: 28, cooldown: 5,
    summon: {
      count: 1, hp: 40, damage: [7, 11], share: 0.5, label: 'Leopardo da Luz Guia', icon: 'leopardo_da_luz_guia.png', emoji: '🐆', remains: 'brasas',
      applies: [{ effect: 'queimadura', turns: 2 }],
      text: (owner, n, hp) => (n
        ? `🐆 ${owner.name} manifestou um **Leopardo da Luz Guia**, com ${hp} de vida. Ele caça os inimigos até ser destruído.`
        : `🐆 As chamas de ${owner.name} não encontraram espaço livre para formar o leopardo.`),
    },
    minLevel: 18, cost: 2, after: 'bola_de_fogo_explosiva',
  },
  // Explosões que formam uma cruz e ficam como escudo
  cruz_de_chamas_brilhante: {
    id: 'cruz_de_chamas_brilhante', name: 'Cruz de Chamas Brilhante', description: 'Cria várias pequenas explosões que juntas formam uma grande cruz, que também serve de escudo. Ataque de médio alcance que atinge quem estiver colado no alvo e deixa a cruz protegendo você (reduz o dano recebido).', actionText: 'Cruz de Chamas Brilhante', gif: 'fogo_cruz_de_chamas_brilhante.gif', grimoire: 'fogo', magic: true, element: 'fogo',
    type: 'attack', range: 3, damage: [11, 16], attribute: 'magiaAtaque', manaCost: 21, cooldown: 2, splash: { radius: 1, share: 0.5 },
    active: { emoji: '✝️', turns: 2, mods: { damageResist: 0.2 } },
    minLevel: 8, cost: 2, after: 'bola_de_fogo_explosiva',
  },
  // Chuva de bolas de fogo que só explodem depois
  rajada_explosiva_de_bomba_relogio: {
    id: 'rajada_explosiva_de_bomba_relogio', name: 'Rajada Explosiva de Bomba-Relógio', description: 'Lança uma chuva de bolas de fogo sobre uma área grande, que só explodem depois de um tempo definido. Gasta a ação de ataque: marca no mapa a área a até 1 casa do alvo, que explode no fim do seu próximo turno e atinge os inimigos que ainda estiverem nela.', actionText: 'Rajada Explosiva de Bomba-Relógio', gif: 'fogo_rajada_explosiva_de_bomba_relogio.gif', grimoire: 'fogo', magic: true, element: 'fogo',
    type: 'bonus', usesAttack: true, attribute: 'magiaAtaque', manaCost: 32, cooldown: 4, targetRange: 5, damage: [24, 34], bomb: { radius: 1, fuse: 2 },
    use(battle, user, foe) {
      (battle.bombs ??= []).push({ ownerId: user.id, name: this.name, element: this.element, pos: { ...foe.pos }, radius: this.bomb.radius, fuse: this.bomb.fuse, raw: rollMagic(this, user) });
      return `💣 ${user.name} fez chover bolas de fogo ao redor de ${foe.name}. A área marcada no mapa **explode no fim do próximo turno de ${user.name}**: saiam dela!`;
    },
    minLevel: 22, cost: 3, after: 'cruz_de_chamas_brilhante',
  },
  // A maior explosão do Fogo
  bola_de_fogo_explosiva_gigantesca: {
    id: 'bola_de_fogo_explosiva_gigantesca', name: 'Bola de Fogo Explosiva Gigantesca', description: 'Concentra numa das mãos uma bola de fogo gigante e a lança no alvo; a explosão é capaz de destruir uma cidade. Ataque de curto alcance, o mais devastador do Fogo, que atinge quem estiver até 3 casas do alvo.', actionText: 'Bola de Fogo Explosiva Gigantesca', gif: 'fogo_bola_de_fogo_explosiva_gigantesca.gif', grimoire: 'fogo', magic: true, element: 'fogo',
    type: 'attack', range: 2, damage: [28, 38], attribute: 'magiaAtaque', manaCost: 49, cooldown: 5, splash: { radius: 3, share: 0.6 },
    minLevel: 36, cost: 4, after: 'rajada_explosiva_de_bomba_relogio',
  },
  // Velas flutuantes que cicatrizam as feridas de um grupo
  luz_santa_calmante: {
    id: 'luz_santa_calmante', name: 'Luz Santa Calmante', description: 'Manifesta várias velas de brilho suave que flutuam ao redor, e as feridas cicatrizam soltando vapor; dá para usar num grande grupo. Ação bônus que cura você e todos os aliados a até 4 casas.', actionText: 'Luz Santa Calmante', gif: 'fogo_luz_santa_calmante.gif', grimoire: 'fogo', magic: true,
    type: 'bonus', attribute: 'magiaCura', manaCost: 24, cooldown: 3, radius: 4, heal: [10, 15],
    use(battle, user) {
      const lines = [`🕯️ ${user.name} acendeu a **Luz Santa Calmante**.`];
      for (const p of alliesNear(battle, user, this.radius)) {
        const healed = Math.max(0, Math.min(p.maxHp - p.hp, rollPower(user, this, this.heal)));
        p.hp += healed;
        lines.push(`✨ As feridas de ${p.name} cicatrizaram: ❤️ +${healed} de vida.`);
      }
      return lines.join(NL);
    },
    minLevel: 10, after: 'bola_de_fogo_explosiva',
  },
  // Chamas que curam aos poucos, em você e num aliado ao mesmo tempo
  manto_da_fenix: {
    id: 'manto_da_fenix', name: 'Manto da Fênix', description: 'Envolve o corpo em chamas que, enquanto queimam, curam os ferimentos e restauram a resistência; pode ir em outra pessoa ou ser dividido com ela. Ação bônus em você, e também no aliado escolhido: recupera vida e energia no fim dos próximos 3 turnos. Um golpe de água apaga o manto.', actionText: 'Manto da Fênix', gif: 'fogo_manto_da_fenix.gif', grimoire: 'fogo', magic: true,
    type: 'bonus', attribute: 'magiaCura', manaCost: 28, cooldown: 5, allyRange: 3, heal: [7, 11],
    allyActive: { id: 'manto_da_fenix', name: 'Manto da Fênix', emoji: '🪶', turns: 3, regen: { energy: 12 }, endsOnElement: 'agua' },
    use(battle, user, target) {
      const lines = [`🪶 ${user.name} acendeu o **Manto da Fênix**${target === user ? '' : ` e o dividiu com ${target.name}`}.`];
      for (const p of new Set([user, target])) {
        lines.push(fx.setActive(p, { ...this.allyActive, regen: { ...this.allyActive.regen, hp: Math.round(rollPower(user, this, this.heal) * C.SPELL_PART_BONUS.regenShare) } }));
      }
      return lines.join(NL);
    },
    minLevel: 22, cost: 2, after: 'luz_santa_calmante',
  },
  // Bolha de estrelas que leva você ou um aliado (e quem estiver colado) por cima de tudo até o ponto escolhido, e estoura.
  // Não precisa do Mundo do Glamour.
  bolha_onirica_do_viajante: {
    id: 'bolha_onirica_do_viajante', name: 'Bolha Onírica do Viajante', description: 'Cria uma bolha de sonho cheia de estrelas e cores que carrega você ou um aliado em altíssima velocidade, por cima de obstáculos e defesas, até o ponto escolhido, onde estoura sem deixar rastro. Ação bônus (pode ser num aliado, direcao e casas para o destino); até 2 aliados colados em quem viaja vão junto. Não precisa do Mundo do Glamour.', actionText: 'Bolha Onírica do Viajante', gif: 'sonhos_bolha_onirica_do_viajante.gif', grimoire: 'sonhos', magic: true,
    type: 'bonus', attribute: 'magiaReforco', manaCost: 24, cooldown: 3, allyRange: 3, teleport: 'ally', destRange: 7, passengers: 2,
    teleportText: (me, who) => `🫧 A **Bolha Onírica** de ${me.name} levou ${who === me ? 'quem a criou' : who.name} voando por cima de tudo até o destino, e estourou.`,
    minLevel: 18, after: 'mundo_do_glamour',
  },
  // Espada grande de luz que se estica e muda de tamanho: cortes de longe, que pegam quem está perto do alvo
  espada_de_luz_alongada: {
    id: 'espada_de_luz_alongada', name: 'Espada de Luz Alongada', description: 'Manifesta uma grande espada de luz alongada, que muda de tamanho e abre cortes enormes a longas distâncias. Ataque de longo alcance que passa por parte do Bloqueio e também corta quem estiver colado no alvo.', actionText: 'Espada de Luz Alongada', gif: 'luz_espada_de_luz_alongada.gif', grimoire: 'luz', magic: true, element: 'luz',
    type: 'attack', range: 5, damage: [13, 18], attribute: 'magiaAtaque', manaCost: 27, cooldown: 2, splash: { radius: 1, share: 0.5 }, pierceBlock: 0.25,
    pierceText: '🗡️ A lâmina de luz cortou parte da defesa.',
    minLevel: 18, after: 'salto_fotonico',
  },

  // ---- Grimório das Cinzas (RARO) ----
  // Magias de Armadilha (src/combat/armadilhas.js): escondidas. Plantar gasta a ação bônus e o canal só vê "algo em segredo";
  // o nome e o GIF aparecem quando a armadilha dispara. As escondidas (`hidden`) custam a mesma mana, para a barra não entregar
  // qual foi usada. As duas últimas (correntes e balas) são Maldição. 9 magias: sem ranks. Escala de atributo da raridade (1,15x).
  // `trap`: fica numa casa e dispara em quem pisar ({ emoji, text, applies }); `ward`: círculo no corpo que devolve magias.
  // Árvore: Amarração -> { Fosso -> Mina -> Ativação Total }, { Revelação do Covarde -> Cinzas Destruidoras Alegres -> Formação
  //         de Absorção }, { Contra-ataque dos Fracos -> Armadilha Corporal }.
  // Círculo de cinzas escondido no chão: quem encosta fica amarrado
  armadilha_de_amarracao: {
    id: 'armadilha_de_amarracao', name: 'Armadilha de Amarração', description: 'Desenha escondido no chão um círculo de cinzas que amarra quem encosta nele. Ação bônus secreta: escolha uma casa a até 5; quem pisar nela fica Preso.', actionText: 'Armadilha de Amarração', gif: 'cinzas_amarracao.gif', grimoire: 'cinzas', magic: true,
    type: 'bonus', attribute: 'magiaArmadilha', manaCost: 15, range: 5, hidden: true,
    trap: { emoji: '🪢', text: p => `Fios de cinza saltaram do chão e amarraram ${p.name}`, applies: [{ effect: 'preso', turns: 2, to: 'enemy' }] },
    minLevel: 4, // raiz da árvore das Cinzas
  },
  // Buraco escondido que se abre embaixo de quem pisa
  armadilha_de_fosso: {
    id: 'armadilha_de_fosso', name: 'Armadilha de Fosso', description: 'Prepara escondido um círculo de cinzas que abre um buraco e derruba quem pisa nele. Ação bônus secreta: quem pisar na casa leva dano e fica Atordoado (perde o resto do turno).', actionText: 'Armadilha de Fosso', gif: 'cinzas_fosso.gif', grimoire: 'cinzas', magic: true,
    type: 'bonus', attribute: 'magiaArmadilha', manaCost: 15, range: 5, hidden: true, damage: [11, 16],
    trap: { emoji: '🕳️', text: p => `O chão se abriu e ${p.name} caiu num fosso de cinzas`, applies: [{ effect: 'atordoado', turns: 1, to: 'enemy' }] },
    minLevel: 8, after: 'armadilha_de_amarracao',
  },
  // Mina de cinzas: um feitiço de ataque simples que dispara num ponto escolhido, paralisa e envenena
  armadilha_mina: {
    id: 'armadilha_mina', name: 'Armadilha Mina', description: 'Esconde num ponto do chão um feitiço de ataque de cinzas que explode quando alguém pisa. Ação bônus secreta: quem pisar leva dano, fica Paralisado e Envenenado.', actionText: 'Armadilha Mina', gif: 'cinzas_mina.gif', grimoire: 'cinzas', magic: true,
    type: 'bonus', attribute: 'magiaArmadilha', manaCost: 16, range: 5, hidden: true, damage: [16, 22], cooldown: 2,
    trap: {
      emoji: '💥', text: p => `A mina de cinzas explodiu embaixo de ${p.name}`,
      applies: [{ effect: 'paralisado', turns: 2, to: 'enemy' }, { effect: 'envenenado', turns: 3, stacks: 2, power: 1, to: 'enemy' }],
    },
    minLevel: 14, after: 'armadilha_de_fosso',
  },
  // Todas as armadilhas escondidas disparam juntas: paralisam e cegam os inimigos perto delas
  armadilha_de_cinzas_ativacao_total: {
    id: 'armadilha_de_cinzas_ativacao_total', name: 'Armadilha de Cinzas: Ativação Total', description: 'Ativa de uma vez todas as armadilhas que espalhou escondido pelo campo, que paralisam e cegam os inimigos em volta. Gasta o ataque: cada armadilha sua explode e os inimigos a até 1 casa dela levam dano, ficam Paralisados e com Cegueira.', actionText: 'Armadilha de Cinzas: Ativação Total', gif: 'cinzas_ativacao_total.gif', grimoire: 'cinzas', magic: true,
    type: 'bonus', usesAttack: true, attribute: 'magiaArmadilha', manaCost: 30, cooldown: 3, damage: [8, 13],
    burst: { radius: 1, applies: [{ effect: 'paralisado', turns: 2, to: 'enemy' }, { effect: 'cegueira', turns: 2, power: 0.4, to: 'enemy' }] },
    canUse: (battle, me) => (require('./armadilhas').trapsOf(battle, me).length ? null : 'Você não tem nenhuma armadilha plantada no campo.'),
    use: (battle, me) => require('./armadilhas').ativarTodas(battle, me, abilities.armadilha_de_cinzas_ativacao_total).join(NL),
    minLevel: 32, after: 'armadilha_mina',
  },
  // Círculo de contra-ataque desenhado antes: devolve a magia com o dobro da força (pode falhar ou quebrar)
  contra_ataque_dos_fracos: {
    id: 'contra_ataque_dos_fracos', name: 'Contra-ataque dos Fracos', description: 'Desenha antes um círculo mágico que absorve a magia que bate no usuário e a devolve a quem lançou com o dobro da força, com os mesmos efeitos. Ação bônus secreta: dispara sozinho na próxima magia que te acertar; pode falhar, e uma magia forte demais quebra o círculo.', actionText: 'Contra-ataque dos Fracos', gif: 'cinzas_contra_ataque_dos_fracos.gif', grimoire: 'cinzas', magic: true,
    type: 'bonus', attribute: 'magiaArmadilha', manaCost: 15, cooldown: 5, hidden: true,
    ward: { kind: 'circulo', mult: 2, fail: 0.3, breakAt: 0.08 }, // falha 30% (cai com a Armadilha); aguenta até 8% da vida máxima (+0,15% por ponto)
    use: (battle, me) => require('./armadilhas').armarCirculo(me, abilities.contra_ataque_dos_fracos),
    minLevel: 20, after: 'armadilha_de_amarracao', // sai num nível acima da Mina: é a mais forte das duas
  },
  // O mesmo círculo, escondido na pele: o golpe entra inteiro e só então volta em dobro
  contra_ataque_armadilha_corporal: {
    id: 'contra_ataque_armadilha_corporal', name: 'Contra-ataque dos Fracos: Armadilha Corporal', description: 'Desenha o círculo de contra-ataque na própria pele, escondido sob a roupa, e deixa o golpe chegar de propósito como isca. Ação bônus secreta: na próxima magia que te acertar, você leva o golpe inteiro e ele volta com o dobro da força em quem lançou; nunca falha nem quebra.', actionText: 'Contra-ataque dos Fracos: Armadilha Corporal', gif: 'cinzas_contra_ataque_corporal.gif', grimoire: 'cinzas', magic: true,
    type: 'bonus', attribute: 'magiaArmadilha', manaCost: 15, cooldown: 6, hidden: true,
    ward: { kind: 'corpo', mult: 2, breakAt: 0.08 },
    use: (battle, me) => require('./armadilhas').armarCirculo(me, abilities.contra_ataque_armadilha_corporal),
    minLevel: 38, after: 'contra_ataque_dos_fracos',
  },
  // Fios de cinza nos aliados: eles passam a ver (e a não cair em) as armadilhas
  revelacao_do_covarde: {
    id: 'revelacao_do_covarde', name: 'Revelação do Covarde', description: 'Encosta fios de cinza nos aliados, que passam a enxergar onde estão todas as armadilhas espalhadas. Ação bônus: aliados a até 3 casas veem suas armadilhas até o fim da luta e não caem nelas.', actionText: 'Revelação do Covarde', gif: 'cinzas_revelacao_do_covarde.gif', grimoire: 'cinzas', magic: true,
    type: 'bonus', attribute: 'magiaArmadilha', manaCost: 11, cooldown: 2,
    use: (battle, me) => require('./armadilhas').revelar(battle, me, 3),
    minLevel: 6, after: 'armadilha_de_amarracao',
  },
  // Balas de cinza amaldiçoada: cada acerto no mesmo alvo apaga mais um sentido
  cinzas_destruidoras_alegres: {
    id: 'cinzas_destruidoras_alegres', name: 'Cinzas Destruidoras Alegres', description: 'Com o grimório aberto, junta cinzas em esferas e as atira como balas que carregam uma maldição sobre os cinco sentidos. Ataque de longo alcance: cada acerto no mesmo alvo piora, de Enfraquecido para Lentidão e, do terceiro em diante, Cegueira e Escuridão.', actionText: 'Cinzas Destruidoras Alegres', gif: 'cinzas_destruidoras_alegres.gif', grimoire: 'cinzas', magic: true,
    type: 'attack', range: 5, damage: [7, 11], attribute: 'magiaMaldicao', manaCost: 17, cooldown: 1,
    // `escalates`: efeitos conforme quantas vezes ESTA magia já acertou o alvo na luta (a última lista vale dali em diante)
    escalates: [
      [{ effect: 'enfraquecido', turns: 3 }],
      [{ effect: 'enfraquecido', turns: 3 }, { effect: 'lentidao', turns: 2 }],
      [{ effect: 'enfraquecido', turns: 3 }, { effect: 'cegueira', turns: 2, power: 0.4 }, { effect: 'escuridao', turns: 2 }],
    ],
    minLevel: 8, after: 'revelacao_do_covarde',
  },
  // Correntes de cinza amaldiçoada que se dividem: sugam a mana de vários alvos e os fazem definhar
  formacao_de_absorcao_de_cinzas: {
    id: 'formacao_de_absorcao_de_cinzas', name: 'Formação de Absorção de Cinzas', description: 'Com o grimório aberto, solta correntes de cinza amaldiçoada que se dividem entre vários alvos, sugam a mana deles e os fazem definhar. Ataque de longo alcance em área: suga mana do alvo principal para você e deixa todos os atingidos Envenenados.', actionText: 'Formação de Absorção de Cinzas', gif: 'cinzas_formacao_de_absorcao.gif', grimoire: 'cinzas', magic: true,
    type: 'attack', range: 5, damage: [12, 18], attribute: 'magiaMaldicao', manaCost: 35, cooldown: 3,
    splash: { radius: 2, share: 0.6 }, splashApplies: true, drainMana: 11,
    applies: [{ effect: 'envenenado', turns: 3, stacks: 2, power: 1, to: 'enemy' }],
    minLevel: 42, after: 'cinzas_destruidoras_alegres',
  },
};

const TYPE_LABEL = { attack: 'Ataque', bonus: 'Ação bônus', reaction: 'Reação', passive: 'Passiva' };
// Rótulo de uma habilidade: magias ofensivas que agem na hora (`usesAttack`) aparecem como Ataque, pois gastam a ação de ataque
const typeLabel = a => (a.usesAttack ? TYPE_LABEL.attack : TYPE_LABEL[a.type]);

const getAbility = id => abilities[id];

// A habilidade no rank do jogador: os campos de cada rank até ele sobrescrevem os da habilidade base
// (os `ranks` aplicam de forma acumulada: o rank 3 parte do que o rank 2 já mudou).
function resolveAbility(ability, rank = 1) {
  if (!ability || rank <= 1 || !ability.ranks) return ability && { ...ability, rank: 1 };
  const { minLevel, cost, ...changes } = Object.assign({}, ...ability.ranks.slice(0, rank - 1));
  return { ...ability, ...changes, rank: Math.min(rank, ability.ranks.length + 1) };
}

module.exports = { abilities, getAbility, resolveAbility, TYPE_LABEL, typeLabel };
