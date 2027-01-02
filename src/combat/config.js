// Tamanho do mapa conforme o número de jogadores: 2 jogadores = 10 colunas e cada jogador a mais
// acrescenta 2 colunas, até o limite MAX_GRID (as colunas usam letras: máximo 26).
const BASE_GRID = 10;
const GRID_GROWTH_PER_EXTRA_PLAYER = 2;
const MAX_GRID = 20;
const COLUMN_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// As casas são quadradas e a imagem do mapa é larga (altura ~62% da largura): o número de linhas
// acompanha o de colunas nessa proporção, para o mapa manter sempre o mesmo tamanho na tela.
const MAP_HEIGHT_RATIO = 0.62;

function gridSizeFor(playerCount) {
  const extra = Math.max(0, playerCount - 2);
  const size = Math.min(MAX_GRID, BASE_GRID + extra * GRID_GROWTH_PER_EXTRA_PLAYER);
  return { cols: size, rows: Math.round(size * MAP_HEIGHT_RATIO) };
}

module.exports = {
  EMBED_COLOR: 0xb3141c,
  ACTION_TEXT_WAIT_MS: 3_000,      // o mesmo, para ações sem GIF
  ACTION_GIF_WAIT_MS: 12_000,     // quanto tempo o embed de uma ação fica na tela (o GIF roda) antes de sumir (0 = desliga)
  ACTION_GIF_CONTINUE_MS: 7_500,  // o jogo segue antes disso: a próxima mensagem sai com o GIF ainda rodando em cima
  COLUMN_LETTERS,
  gridSizeFor,
  MOVES_PER_TURN: 3,              // casas por turno (sem diagonal)
  SUMMON_MOVES: 2,                // casas que cada invocação anda no fim do turno do dono
  // ---- Treinos (/treinar): terceira forma de ganhar XP, bem menor que masmorras e missões. ----
  // XP fixo por nível do jogador: xpPerLevel × nível (nível 10 na sombra = 200 XP). Cresce para não ficar inútil, mas pesa cada vez menos na barra.
  TREINO: {
    concentracao: { xpPerLevel: 10, perDay: 1 },        // com a nota 100%; 1 por dia
    sombra: { xpPerLevel: 20, perDay: 1, power: 0.85 }, // na vitória; a sombra tem 85% dos atributos e da vida; 1 por dia
  },
  // ---- Progressão (todos os números de balanceamento ficam aqui) ----
  MAX_LEVEL: 50,
  ATTRIBUTE_CAP: 50,              // teto de cada atributo (dá para maximizar 3 físicos e 3 mágicos no nível 50)
  ATTRIBUTE_CAP_OVER_LEVEL: 5,    // antes do nível 45, o teto é o nível + 5: no nível 10, até 15 pontos em cada atributo
  STARTING_POINTS: 3,             // pontos para distribuir no nível 1
  // Pontos de habilidade (compram magias na árvore do site): 1 por nível = 50 no nível 50. Dá para zerar a árvore de qualquer grimório.
  SKILL_POINTS_START: 1,
  SKILL_POINTS_EVERY: 1,
  LEARN_COST_MAX: 4,              // por mais fundo que a magia esteja na árvore, ela nunca custa mais que isso (sem contar os ranks; `cost` na magia sobrescreve, como no Fogo)
  POINTS_PER_LEVEL: 3,            // pontos ganhos a cada nível (3 iniciais + 49 níveis × 3 = 150 pontos no total: 3 atributos no máximo)
  // Atributos mágicos (perfil do grimório) têm o próprio saldo de pontos, separado dos físicos. Contam desde o nível 1,
  // mas só podem ser gastos depois de ganhar o grimório (quem faz a cerimônia mais tarde não perde nada).
  MAGIC_STARTING_POINTS: 3,
  MAGIC_POINTS_PER_LEVEL: 3,
  // Anti Magia: quem a carrega não tem atributos mágicos nem recebe pontos deles. Em troca, cada N pontos mágicos que o nível
  // daria viram 1 ponto físico extra (nível 50: 150 / 5 = +30), porque o dano, o buff e a defesa dela saem todos dos físicos.
  ANTIMAGIA_MAGIC_PER_PHYSICAL: 5,
  XP_BASE: 100,                   // XP para sair do nível n = XP_BASE * n^XP_EXPONENT (arredondado para 10)
  XP_EXPONENT: 1.5,
  HP_BASE: 20,                    // vida no nível 1 (começa baixa de propósito)
  HP_PER_LEVEL: 20,               // vida sobe sozinha a cada nível (nível 50 = 1000)
  // Mana e energia sobem em degraus: [nível a partir do qual vale, valor]
  MANA_STEPS: [[1, 100], [10, 120], [20, 150], [35, 200]],
  ENERGY_STEPS: [[1, 100], [10, 120], [20, 150], [35, 200]],
  // Dano = valor sorteado no intervalo da habilidade + atributo * multiplicador (um multiplicador por atributo)
  // O número principal de cada magia (dano, cura) cresce com o atributo dela (`attribute`). Ataque rende mais no dano; as magias
  // de Restrição, Maldição e Criação têm o forte no efeito/invocação, então o dano delas cresce menos por ponto.
  DAMAGE_PER_POINT: { forca: 1.4, armasBrancas: 1.8, magiaAtaque: 2.2, magiaCura: 1.8, magiaRestricao: 1.7, magiaMaldicao: 1.8, magiaCriacao: 2, magiaArmadilha: 2 },
  // PESO da magia: o quanto ela aproveita o atributo. Sai do dano (ou cura, ou bloqueio) base dela: peso = (média da base / ref) ^ exp.
  // Uma magia inicial (média 10) tem peso 1; uma do fim da árvore (média 28) tem peso ~2,2. `attributeWeight` na habilidade fixa o peso.
  SPELL_WEIGHT: { ref: 10, blockRef: 8, exp: 0.75 },
  // Partes das magias que crescem com um atributo mágico, seja qual for o atributo principal da magia:
  // Atributos exigidos para comprar uma magia (ou um rank) na árvore. O atributo principal da magia precisa de
  // nível mínimo × perLevel, arredondado para múltiplos de `roundTo` (no mínimo `min`). `requires: { atributo: n }` na magia ou no rank sobrescreve.
  // Quem já tem a magia fica com ela: a regra vale para as próximas compras.
  ATTRIBUTE_REQUIREMENTS: { perLevel: 0.5, roundTo: 5, min: 5 },
  SPELL_PART_BONUS: {
    effectChance: { max: 0.25, half: 30 },   // Maldição e Restrição: +chance de o efeito pegar (rende cada vez menos: 30 pontos = +12,5%)
    cursePowerPerPoint: 0.24,                // Maldição: cada ponto soma isso (× força do efeito ^ 0,6) ao dano por turno, por acúmulo
    cursePowerExp: 0.6,
    holdTurnPerPoint: 0.008,                 // Restrição: chance de o efeito de prender durar +1 turno (50 pontos = 40%)
    holdDamage: 0.1,                         // quem está Preso, Imobilizado, Paralisado ou Congelado leva +10% de dano de todos...
    holdDamagePerPoint: 0.002,               // ...e +0,2% por ponto de Restrição de quem bate (50 pontos = +20% no total)
    reinforcementPerPoint: 0.02,             // Reforço: números dos buffs × (1 + 2% por ponto): 50 pontos = o dobro
    reinforcementResistCap: 0.5,             // redução de dano de um buff nunca passa disso
    reinforcementDamageCap: 0.6,             // nem o dano extra passa disso
    reinforcementPhysicalCap: 1.5,           // o bônus só de golpe físico pode mais: soco e chute são bem mais fracos que magia
    reinforcementDodgeCap: 0.3,              // nem a esquiva extra
    creationHpPerPoint: 0.08,                // Criação: vida das invocações × (1 + 8% por ponto): 50 pontos = 5 vezes
    summonDamage: 0.6,                       // quanto do atributo entra no golpe de uma invocação (ela bate todo turno, sem reação)
    thornsPerPoint: 0.1,                     // Defesa: dano dos espinhos das barreiras × (1 + 10% por ponto)
    regenShare: 0.45,                        // curas que voltam por vários turnos (Fênix, Hidra): fração de uma cura inteira, a cada turno
    manaPerPoint: 0.01,                      // Cura: mana devolvida pelas magias × (1 + 1% por ponto)
  },
  // Magias de Armadilha (src/combat/armadilhas.js). A Magia de Armadilha de quem plantou cresce a cada ponto, rendendo cada vez
  // menos (pontos / (pontos + half)): com `half` 30, 30 pontos = metade do máximo.
  ARMADILHA: {
    maxTraps: 4,                 // armadilhas de chão de uma pessoa ao mesmo tempo (a mais antiga some)
    half: 30,
    dodge: { base: 0.2, dexterity: 0.3, trapCut: 0.8 }, // chance de quem pisa pular fora: base + Destreza, cortada em até 80% pela Armadilha
    breakPerPoint: 0.0015,       // círculo de contra-ataque: cada ponto aguenta +0,15% da vida máxima antes de quebrar
  },
  // Defesa (Bloqueio e afins) absorve um valor sorteado no intervalo da habilidade + atributo × multiplicador, como um ataque ao contrário.
  // Os multiplicadores são ~metade dos de ataque: uma defesa absorve cerca de metade de um golpe de atributo igual.
  // Multiplicador do número INTEIRO da magia (dano, cura, bloqueio, invocação) por raridade do grimório (a habilidade pode sobrescrever com `attributeScale`).
  // Soco e habilidades sem grimório usam 1. O dano base e os efeitos também mudam de magia para magia.
  RARITY_SCALE: { comum: 1, raro: 1.15, epico: 1.32, lendario: 1.52, mitico: 1.75 },
  // Trevos do grimório (clovers.js): multiplicam a força INTEIRA das magias do próprio grimório (valor sorteado + atributo).
  // 4 e 5 folhas têm a mesma força; o de 5 se diferencia pela magia de demônio.
  CLOVER_MULT: { 3: 1, 4: 1.15, 5: 1.15 },
  // Chance de cada trevo no sorteio da Cerimônia dos Grimórios (/cerimonia)
  CLOVER_CHANCES: { 3: 0.89, 4: 0.1, 5: 0.01 },
  CEREMONY_MIN_LEVEL: 3,          // nível mínimo para a cerimônia
  CEREMONY_INTRO_MS: 7_000,       // quanto tempo o GIF da torre fica na tela antes do sorteio
  CEREMONY_ROULETTE_MS: 9_000,    // quanto tempo a roleta fica na tela antes do resultado
  CEREMONY_SPIN_MS: 8_000,        // o mesmo, no spin de grimório (a roleta só do grimório é mais curta)
  // Duelo da Corrente de Almas: quanto a vida máxima e os atributos dos dois andam rumo à média (1 = ficam iguais,
  // 0 = nada muda). Em 0,75 o mais forte ainda fica um pouco na frente.
  SOUL_DUEL_EQUALIZE: 0.75,
  DEFENSE_PER_POINT: { resistencia: 1, destreza: 1.4, magiaDefesa: 1.4 },
  // Destreza soma em TODA esquiva (normal e mágicas), mas rende cada vez menos: bônus = MAX × D / (D + HALF).
  // Com HALF 50: 25 pontos = +8%, 50 = +12,5%. Nunca chega a +25%.
  DEXTERITY_DODGE_MAX: 0.25,
  DEXTERITY_DODGE_HALF: 50,
  DODGE_CHANCE_CAP: 0.75,         // teto da chance de esquiva, somando tudo
  RESIST_PER_POINT: 0.004,        // Resistência: cada ponto corta 0,4% de qualquer golpe (50 pontos = 20%)
  DAMAGE_RESIST_CAP: 0.75,        // teto da redução de dano somando Resistência e proteções
  BASE_SPEED: 10,                 // velocidade = BASE_SPEED + Destreza
  EFFECT_MAX_STACKS: 5,           // máximo de stacks de um efeito acumulável (sangramento, veneno...)
  CRIT_CHANCE_BASE: 0.05,         // chance base de crítico em todo ataque (efeitos como Brilho Estelar somam)
  CRIT_MULTIPLIER: 1.5,           // o crítico multiplica o dano por isso
  ENERGY_REGEN_PER_TURN: 0,       // energia recuperada no início de cada turno (0 = não recupera)
  // Botão "Recuperar" da batalha: gasta o turno inteiro e devolve esses pontos de mana e de energia
  RECOVER: { mana: 25, energy: 15 },
  PARTY_MAX_SIZE: 4,              // jogadores por party (o mapa cresce junto: ver gridSizeFor)
  PARTY_INVITE_TIMEOUT_MS: 120_000, // tempo para aceitar o convite de party
  ACTION_TIMEOUT_MS: 60_000,      // tempo para o defensor escolher a reação
  CHALLENGE_TIMEOUT_MS: 120_000,  // tempo para o oponente aceitar o desafio
  // ---- Itens, coleta e fabricação (src/combat/crafting.js) ----
  GATHER_COOLDOWN_MS: 7_200_000, // espera de 2h; cada local (canal) tem a sua, então dá para coletar em todos e esperar cada um
  // Inteligência mínima para fabricar um item de cada raridade (a receita pode sobrescrever com `minInt`).
  // Valores baixos de propósito: dá para fabricar tudo sem gastar um atributo inteiro (o lendário pede 20 de 50).
  // Fome (hunger.js): saciedade de 0 a 100 que só cai com mensagens nos canais de RP. A fome nunca dá bônus: da metade para baixo, só penaliza nas batalhas.
  HUNGER_MAX: 100,
  HUNGER_MESSAGES_PER_POINT: 2,   // 2 mensagens de RP = 1 ponto: a primeira penalidade chega depois de ~100 mensagens
  // [a partir de quanto, nome, o que perde: fração da vida, energia e mana máximas]
  HUNGER_STATES: [
    [50, 'Normal', {}],
    [25, 'Com fome', { hp: 0.1 }],
    [1, 'Faminto', { hp: 0.2, energy: 0.2 }],
    [0, 'Esfomeado', { hp: 0.3, energy: 0.3, mana: 0.2 }],
  ],
  // Categorias do servidor que NÃO são de RP: todo canal fora delas conta como RP
  NON_RP_CATEGORIES: [
    '1574137757075247205', // Socialização
    '1574612053027721227', // Criação
    '1579114143015768175', // Importante
    '1579125466961551490', // Guia
    '1574609319289167993', // Recepção
    '1579129923740631161', // Voz
    '1576766873221988402', // magias especiais
    '1578787841893203980', // magia espirito
    '1574160130721710140', // magias
  ],
  // Canais do servidor (categoria Mundo Aberto e Reino) onde cada atividade acontece
  CHANNELS: {
    floresta: '1579945453321986158', riacho: '1579945496821239838', campo: '1579945543575142502',
    montanha: '1579945585291559126', lago: '1579948623553372250', plantacoes: '1582066238367080529',
    feira: '1579951702491136130', loja: '1579951915901390980',
  },
  CRAFT_MIN_INT: { comum: 0, incomum: 2, raro: 5, epico: 10, lendario: 20 },
  // ---- Masmorras (src/dungeon). Números provisórios (revisão geral depois) ----
  DUNGEON: {
    // Onde fica a entrada de cada masmorra (id da masmorra -> canal do mapa e o nome que aparece no guia do site)
    PLACES: {
      ruinas: { channel: '1579945585291559126', name: 'Montanha', area: 'Mundo Aberto' },
      cristais: { channel: '1579948722274574366', name: 'Mina', area: 'Mundo Aberto' },
      abismo: { channel: '1584781396801617960', name: 'Caverna Subterrânea Ultime', area: 'Vulcão Ultime' },
      catacumbas: { channel: '1579948623553372250', name: 'Lago', area: 'Mundo Aberto' },
      santuario: { channel: '1579945453321986158', name: 'Floresta', area: 'Mundo Aberto' },
    },
    LOBBY_MS: 5 * 60_000,          // tempo para o grupo se formar
    VOTE_MS: 90_000,               // tempo para o grupo escolher uma porta ou opção
    TURN_MS: 3 * 60_000,           // turno de batalha sem agir é pulado
    MAX_IDLE: 3,                   // tantas vezes seguidas sem ninguém responder: a expedição é abandonada
    NPC_DELAY_MS: 3_500,           // pausa antes de cada criatura agir
    CLOSE_MS: 30_000,              // depois do resumo final, o tópico da expedição se fecha
    FALLEN_SHARE: 0.5,             // quem caiu em alguma luta leva essa fração das recompensas
    AFTER_FIGHT: { mana: 0.25, energy: 0.5 },  // fôlego depois de cada luta (a vida não volta)
    REST: { hp: 0.4, mana: 0.4, energy: 0.6 }, // sala de descanso
    // XP: cada luta vale um peso (inimigo mais forte, peso maior). Uma expedição de peso 1 dá, de cada jogador, essa
    // fração do XP que falta para o nível seguinte: [a partir do nível, fração]. As masmorras de nível alto têm peso maior
    // (Ruínas ~0,9, Catacumbas e Santuário ~1,65), por isso a fração cai no 20. Meta: nível 50 em ~3 meses para quem joga quase
    // todo dia, somando treinos e missões (simulado em 30/12/2026, com missões até o rank B).
    TRAPS: [2, 3],                 // magias de armadilha escondidas no chão de cada luta (dungeon/traps.js)
    TRAP_DODGE: { base: 0.25, dexterity: 0.5 }, // chance de esquivar da armadilha: a base + o que a Destreza rende
    NPC_MANA: { combate: 0.8, elite: 1, boss: 1.5 }, // mana dos humanos, em fração da mana de um jogador do nível
    PAUSE_MS: 4_000,               // respiro entre uma mensagem com imagem e a próxima, para dar tempo de ver
    XP_WEIGHT: { combate: 0.15, elite: 0.3, mimico: 0.15, boss: 0.45 },
    XP_LEVEL_SHARE: [[1, 1.5], [6, 0.8], [11, 0.45], [20, 0.35]],
    THEME_DROP: { comum: [1, 2], raro: [2, 3], cristais: [1, 2], reliquia: [2, 3], tesouro: [3, 4] }, // material exclusivo que cada um acha por baú (`theme` da masmorra)
    // Força das criaturas, em fração da vida de um jogador do nível da masmorra
    ENEMY: {
      combate: { hp: 0.34, hit: 0.065, hpPerExtra: 0 },
      elite: { hp: 0.75, hit: 0.1, hpPerExtra: 0.5 },
      mimico: { hp: 0.7, hit: 0.09, hpPerExtra: 0.5 },
      boss: { hp: 1.2, hit: 0.1, hpPerExtra: 0.65 },
    },
    SOLO: { hp: 0.8, hit: 0.75 },    // quem explora sozinho enfrenta criaturas mais fracas
    // Cada explorador a mais deixa TODAS as criaturas mais fortes (soma sobre a vida e o dano de quem vai sozinho)
    PER_EXTRA: { hp: 0.1, hit: 0.06 },
    // A vida do jogador cresce mais rápido que o dano dele, então em nível alto as criaturas ficam um pouco mais fracas:
    // multiplicador = 1 - EASE.perLevel × (nível - 3), nunca abaixo de EASE.min
    EASE: { perLevel: 0.012, min: 0.5 },
    // Fuga: só quem lidera tenta, gastando o turno. Chance = base + o que a Destreza média do grupo rende (sobe a cada ponto).
    FLEE: { base: 0.2, max: 0.6, boss: 0.5 }, // no chefe a chance é a metade
  },
};
