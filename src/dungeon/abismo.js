// Masmorra do Vulcão Ultime: a terceira masmorra (nível 15), a mesma do anime (cavernas de cristal vermelho, golens de pedra e
// a aranha gigante que os controla). O formato está explicado em dungeons.js.
// O id continua `abismo` (o nome antigo era Abismo Incandescente): os canais configurados e as imagens usam esse id.
// Só os monstros são do vulcão: os humanos são exploradores de Diamond, Spade e Heart que invadiram o lugar, cada um com a
// magia do próprio reino. Números provisórios (revisão geral depois).
//
// O que só ela tem:
//   heat    o calor tira um pouco de vida a cada sala nova (a Resistência segura parte)
//   traps   mais armadilhas no chão das lutas, incluindo as de lava
//   events  testes em que cada um tenta por si (`each`), escolhas em sequência (`next`) que podem perder o que ganhou
//           (`forfeit`), e brigas entre reinos em que o grupo escolhe o lado

const burn = { effect: 'queimadura', turns: 2, chance: 0.45 };
const bleed = { effect: 'sangramento', turns: 2, chance: 0.3 };

const weapon = name => [{ name, range: 1, power: 0.7 }];
const explorer = (side, name, hp, dmg, speed, grimoires, attack) => ({ name, kind: 'combate', side, hp, dmg, speed, grimoires, attacks: weapon(attack) });
const captain = (side, name, speed, grimoires, attack) => ({ name, kind: 'elite', side, speed, grimoires, attacks: weapon(attack) });
const monster = (name, hp, dmg, speed, attacks) => ({ name, kind: 'combate', side: 'fera', hp, dmg, speed, attacks });

module.exports = {
  id: 'abismo',
  name: 'Masmorra do Vulcão Ultime',
  emoji: '🌋',
  minLevel: 15,
  power: { hp: 1.35, hit: 1.3 },
  heat: 0.05,
  traps: { count: [3, 5], types: ['lava', 'lava', 'fogo', 'fogo', 'relampago', 'veneno', 'vinhas'] },
  bossLoot: 'tesouro',
  description: 'Uma masmorra escondida dentro do Vulcão Ultime, com cavernas de cristal vermelho e círculos mágicos no chão. Exploradores de Diamond, Spade e Heart descem atrás das relíquias, e golens, feras de fogo e algo de muitas pernas guardam o caminho.',

  enemies: {
    // ---- Exploradores de Diamond ----
    diamante_batedor: explorer('diamante', 'Batedor de Diamond', 0.8, 1.05, 1, ['vento', 'areia', 'mercurio'], 'Punhalada'),
    diamante_alquimista: explorer('diamante', 'Alquimista de Diamond', 0.75, 1, 0.5, ['mercurio', 'agua', 'veneno'], 'Frascada'),
    diamante_guarda: explorer('diamante', 'Guarda de Diamond', 1.45, 0.95, 0.2, ['aco', 'terra', 'pedra'], 'Escudada'),
    diamante_duelista: explorer('diamante', 'Duelista de Diamond', 0.85, 1.15, 0.9, ['luz', 'gelo', 'espelho'], 'Estocada'),

    // ---- Exploradores de Spade ----
    spade_incursor: explorer('spade', 'Incursor de Spade', 1.15, 1.1, 0.7, ['corte', 'sangue', 'fera'], 'Machadinhas'),
    spade_necromante: explorer('spade', 'Necromante de Spade', 0.75, 1.05, 0.3, ['escuridao', 'veneno', 'nevoa'], 'Cajado de Caveira'),
    spade_espreitadora: explorer('spade', 'Espreitadora de Spade', 0.7, 1.15, 1, ['fumaca', 'corte', 'espaco'], 'Facas de Arremesso'),
    spade_lanceiro: explorer('spade', 'Lanceiro de Spade', 1.2, 1, 0.5, ['corrente', 'escuridao', 'roseira'], 'Lança Farpada'),

    // ---- Exploradores de Heart ----
    heart_guardia: explorer('heart', 'Guardiã de Heart', 1.15, 1, 0.6, ['agua', 'terra', 'vento'], 'Golpe de Bracelete'),
    heart_maga: explorer('heart', 'Maga de Heart', 0.75, 1.05, 0.5, ['plantas', 'cerejeira', 'agua'], 'Cajadada'),
    heart_arqueiro: explorer('heart', 'Arqueiro de Heart', 0.8, 1.1, 0.9, ['vento', 'relampago', 'estelar'], 'Golpe de Arco'),
    heart_curandeiro: explorer('heart', 'Curandeiro de Heart', 1, 0.95, 0.4, ['agua', 'plantas', 'luz'], 'Golpe de Concha'),

    // ---- Elites humanos ----
    diamante_coronel: captain('diamante', 'Coronel de Diamond', 0.5, ['aco', 'relampago', 'gelo'], 'Golpe de Comando'),
    diamante_artilheira: captain('diamante', 'Artilheira de Diamond', 0.4, ['mercurio', 'luz', 'pedra'], 'Coronhada de Canhão'),
    spade_algoz: captain('spade', 'Algoz de Spade', 0.3, ['corte', 'corrente', 'sangue'], 'Machado Negro'),
    spade_condessa: captain('spade', 'Condessa de Spade', 0.7, ['roseira', 'sangue', 'pintura'], 'Sombrinha Afiada'),
    heart_lamina: captain('heart', 'Lâmina de Heart', 1, ['agua', 'cerejeira', 'vento'], 'Sabre Fluido'),
    heart_sentinela: captain('heart', 'Sentinela Espiritual de Heart', 0.8, ['vento', 'estelar', 'agua'], 'Palma de Mana'),

    // ---- Chefes humanos ----
    diamante_general: { name: 'General da Expedição de Diamond', kind: 'boss', side: 'diamante', drop: 'mithril', dropChance: 0.8, speed: 0.4,
      intro: 'Um acampamento inteiro foi erguido na beira da lava. No meio dele, um general de armadura branca e dourada finca a lança no chão: tudo aqui agora é de Diamond.',
      grimoires: ['aco', 'relampago', 'pedra', 'gelo'],
      attacks: weapon('Lança de Comando'),
      summons: { name: 'Companhia do General', label: 'Guarda', icon: 'diamante_guarda', count: 2, cooldown: 5, hp: 0.25, dmg: 0.4, text: 'ergueu a lança e a companhia entrou em formação' } },
    diamante_engenheira: { name: 'Engenheira Arcana de Diamond', kind: 'boss', side: 'diamante', drop: 'mithril', dropChance: 0.8, speed: 0.6,
      intro: 'Lâminas de metal giram em volta de uma mulher de óculos dourados, que nem levanta os olhos das anotações: "Cobaias novas. Ótimo."',
      grimoires: ['mercurio', 'aco', 'espelho', 'luz'],
      attacks: weapon('Manopla Arcana'),
      summons: { name: 'Autômatos Arcanos', label: 'Autômato', icon: 'diamante_artilheira', count: 2, cooldown: 6, hp: 0.25, dmg: 0.4, text: 'estalou as manoplas e os autômatos se montaram' } },
    spade_discipulo: { name: 'Discípulo do Chifre Curvo de Spade', kind: 'boss', side: 'spade', drop: 'mithril', dropChance: 0.8, speed: 0.8,
      intro: 'A luz da lava some por um instante. Um homem pálido, de um chifre curvo, abre um grimório negro e sorri como se o calor não existisse.',
      grimoires: ['escuridao', 'sangue', 'corte', 'fera'],
      attacks: weapon('Garra de Trevas') },
    spade_marques: { name: 'Marquês dos Fios de Spade', kind: 'boss', side: 'spade', drop: 'mithril', dropChance: 0.8, speed: 0.6,
      intro: 'Exploradores caídos se levantam aos solavancos, presos por fios negros. No alto de uma rocha, um marquês de cabelos violeta rege todos eles.',
      grimoires: ['roseira', 'corrente', 'pintura', 'nevoa'],
      attacks: weapon('Fios Cortantes'),
      summons: { name: 'Marionetes do Marquês', label: 'Marionete', icon: 'spade_incursor', count: 2, cooldown: 5, hp: 0.22, dmg: 0.4, text: 'puxou os fios e as marionetes se ergueram' } },
    heart_sacerdotisa: { name: 'Sacerdotisa das Águas de Heart', kind: 'boss', side: 'heart', drop: 'mithril', dropChance: 0.8, speed: 0.7,
      intro: 'No meio do fogo, uma única sala está fresca. Asas de água se abrem atrás de uma sacerdotisa coroada: "Este selo não é de vocês."',
      grimoires: ['agua', 'vento', 'plantas', 'estelar'],
      attacks: weapon('Toque das Marés'),
      summons: { name: 'Espíritos da Maré', label: 'Espírito', icon: 'heart_maga', count: 2, cooldown: 6, hp: 0.22, dmg: 0.4, text: 'chamou os espíritos da maré' } },

    // ---- Criaturas do vulcão ----
    golem_pedra: monster('Golem de Pedra', 1.4, 1, 0.1, [
      { name: 'Punho de Laje', range: 1, power: 1.1, push: 1 },
      { name: 'Pisão', range: 2, power: 0.8, cooldown: 3, splash: { radius: 1, share: 0.5 }, applies: [{ effect: 'lentidao', turns: 1, chance: 0.5 }] },
    ]),
    aranha_ultime: monster('Aranha de Ultime', 0.75, 1, 0.9, [
      { name: 'Presas Rubras', range: 1, power: 1, applies: [{ effect: 'envenenado', turns: 2, chance: 0.4 }] },
      { name: 'Fio de Teia', range: 3, power: 0.5, cooldown: 4, applies: [{ effect: 'preso', turns: 1, chance: 0.5 }] },
    ]),
    salamandra: monster('Salamandra de Magma', 1, 1, 0.7, [
      { name: 'Mordida Ardente', range: 1, power: 1, applies: [burn] },
      { name: 'Cuspe de Magma', range: 4, power: 0.8, magic: true, cooldown: 3, applies: [burn] },
    ]),
    morcego_brasa: monster('Morcego de Brasa', 0.7, 0.95, 1, [
      { name: 'Presas em Brasa', range: 1, power: 1, lifesteal: 0.3 },
      { name: 'Rasante Flamejante', range: 3, power: 0.8, cooldown: 3, applies: [burn] },
    ]),
    cao_cinzas: monster('Cão de Cinzas', 1.05, 1.15, 0.9, [
      { name: 'Mandíbula em Brasa', range: 1, power: 1.1, applies: [bleed] },
      { name: 'Bote', range: 3, power: 0.9, cooldown: 3, push: 1 },
    ]),
    diabrete: monster('Diabrete de Escória', 0.75, 0.95, 0.8, [
      { name: 'Unhada', range: 1, power: 1 },
      { name: 'Punhado de Cinzas', range: 3, power: 0.5, magic: true, cooldown: 3, applies: [{ effect: 'cegueira', turns: 1, chance: 0.5 }] },
    ]),
    gosma_lava: monster('Gosma de Lava', 1.4, 0.85, 0.1, [
      { name: 'Abraço Fervente', range: 1, power: 1, applies: [burn] },
      { name: 'Bolha de Lava', range: 3, power: 0.8, magic: true, cooldown: 3, splash: { radius: 1, share: 0.5 }, applies: [{ effect: 'lentidao', turns: 1, chance: 0.5 }] },
    ]),

    golem_guardiao: { name: 'Golem Guardião', kind: 'elite', side: 'fera', speed: 0.1, size: 2, attacks: [
      { name: 'Punho Esmagador', range: 1, power: 1.2, push: 2 },
      { name: 'Chuva de Cristais', range: 4, power: 0.8, magic: true, cooldown: 3, splash: { radius: 1, share: 0.6 }, applies: [bleed] },
    ] },
    cavaleiro_obsidiana: { name: 'Cavaleiro de Obsidiana', kind: 'elite', side: 'fera', speed: 0.3, attacks: [
      { name: 'Montante de Obsidiana', range: 1, power: 1.2, applies: [bleed] },
      { name: 'Onda de Lâminas', range: 3, power: 0.9, cooldown: 3, splash: { radius: 1, share: 0.6 } },
    ] },
    escorpiao_magma: { name: 'Escorpião de Magma', kind: 'elite', side: 'fera', speed: 0.7, attacks: [
      { name: 'Pinças', range: 1, power: 1 },
      { name: 'Ferrão Fundido', range: 2, power: 1, cooldown: 3, applies: [{ effect: 'envenenado', turns: 2, chance: 0.6 }] },
      { name: 'Prisão de Pinça', range: 2, power: 0.5, cooldown: 4, applies: [{ effect: 'preso', turns: 1 }] },
    ] },
    serpente_fornalha: { name: 'Serpente da Fornalha', kind: 'elite', side: 'fera', speed: 0.8, attacks: [
      { name: 'Jato da Fornalha', range: 5, power: 1, magic: true, cooldown: 3, applies: [burn] },
      { name: 'Presas Ardentes', range: 1, power: 1.1, applies: [burn] },
      { name: 'Chicotada de Cauda', range: 2, power: 0.9, push: 1 },
    ] },

    // ---- Chefes monstros ----
    aranha_gigante: { name: 'Aranha Gigante de Ultime', kind: 'boss', side: 'fera', drop: 'essencia_estelar', dropChance: 0.3, speed: 0.6, hp: 1.2, dmg: 1.05, size: 3,
      intro: 'Um fio branco cai do teto, depois outro. Oito olhos vermelhos se acendem no escuro, e dentro do corpo da aranha pulsa a luz do item mágico que a transformou em monstro.',
      attacks: [
        { name: 'Jato de Teia', range: 4, power: 0.7, cooldown: 4, applies: [{ effect: 'preso', turns: 1 }] },
        { name: 'Pernas de Lança', range: 2, power: 1, cooldown: 3, splash: { radius: 1, share: 0.6 }, applies: [bleed] },
        { name: 'Presas Gigantes', range: 1, power: 1.2, applies: [{ effect: 'envenenado', turns: 2, chance: 0.6 }] },
      ],
      summons: { name: 'Golens da Aranha', label: 'Golem', icon: 'golem_pedra', count: 2, cooldown: 5, hp: 0.25, dmg: 0.4, text: 'repuxou os fios e os golens de pedra abriram os olhos' } },
    fenix_cinzas: { name: 'Fênix de Cinzas', kind: 'boss', side: 'fera', drop: 'essencia_estelar', dropChance: 0.2, speed: 1,
      intro: 'O teto do salão se ilumina como um sol. A ave desce em espiral, e onde as penas encostam a pedra derrete.',
      attacks: [
        { name: 'Chuva de Penas', range: 5, power: 0.9, magic: true, cooldown: 3, splash: { radius: 2, share: 0.6 }, applies: [burn] },
        { name: 'Voo Incendiário', range: 3, power: 1.1, cooldown: 4, push: 1, lifesteal: 0.4 },
        { name: 'Bicada', range: 1, power: 1, applies: [burn] },
      ] },
    tita_vulcanico: { name: 'Titã Vulcânico', kind: 'boss', side: 'fera', drop: 'essencia_estelar', dropChance: 0.2, speed: 0.1, hp: 1.15,
      intro: 'O lago de lava sobe de nível. Não é a lava que está subindo: é alguma coisa enorme ficando de pé dentro dela.',
      attacks: [
        { name: 'Erupção', range: 4, power: 1, magic: true, cooldown: 3, splash: { radius: 2, share: 0.7 }, applies: [burn] },
        { name: 'Punho de Basalto', range: 1, power: 1.3, push: 2 },
        { name: 'Rocha Fundida', range: 4, power: 0.9, applies: [{ effect: 'lentidao', turns: 1, chance: 0.5 }] },
      ],
      summons: { name: 'Crias do Vulcão', label: 'Cria', icon: 'gosma_lava', count: 2, cooldown: 5, hp: 0.22, dmg: 0.4, text: 'sacudiu as costas e pedaços de lava ganharam vida' } },
    dragao_abismo: { name: 'Dragão de Ultime', kind: 'boss', side: 'fera', drop: 'essencia_estelar', dropChance: 0.4, speed: 0.6, hp: 1.25, dmg: 1.15,
      intro: 'O calor para de repente, como se algo tivesse puxado o ar. Do fundo da cratera abrem-se dois olhos, e depois asas que cobrem o salão inteiro.',
      attacks: [
        { name: 'Sopro da Cratera', range: 5, power: 1.2, magic: true, cooldown: 3, splash: { radius: 2, share: 0.7 }, applies: [{ effect: 'queimadura', turns: 3 }] },
        { name: 'Cauda de Basalto', range: 2, power: 1, cooldown: 2, push: 2 },
        { name: 'Garras Negras', range: 1, power: 1.2, applies: [bleed] },
      ] },

    // O baú que é um monstro (o id continua `mimico`: é a força e o XP dele em config.DUNGEON)
    mimico: { name: 'Baú de Magma Devorador', kind: 'mimico', side: 'fera', speed: 0.5, attacks: [
      { name: 'Língua de Lava', range: 3, power: 0.7, cooldown: 3, applies: [{ effect: 'preso', turns: 1 }] },
      { name: 'Arroto de Brasas', range: 2, power: 0.9, cooldown: 4, splash: { radius: 1, share: 0.5 }, applies: [burn] },
      { name: 'Mordida do Baú', range: 1, power: 1.2 },
    ] },
  },

  fights: [
    { id: 'acampamento_diamante', text: 'Barracas brancas na beira da lava: uma expedição de Diamond não quer concorrência.', side: 'diamante' },
    { id: 'escavacao', text: 'Exploradores de Diamond arrancam relíquias da parede e se viram ao ouvir passos.', side: 'diamante' },
    { id: 'emboscada_spade', text: 'Capas negras saem da fumaça dos dois lados do caminho.', side: 'spade' },
    { id: 'saque_spade', text: 'Um bando de Spade divide o que tirou de quem veio antes.', side: 'spade' },
    { id: 'patrulha_heart', text: 'Uma patrulha de Heart avisa que ninguém passa daquele ponto.', side: 'heart' },
    { id: 'vigilia_heart', text: 'Magos de Heart selavam uma fenda e confundiram o grupo com saqueadores.', side: 'heart' },
    { id: 'ninhada', text: 'Ovos de pedra estalam e o chão se enche de brasas vivas.', enemies: ['salamandra', 'salamandra', 'morcego_brasa'] },
    { id: 'matilha', text: 'Uivos ecoam: uma matilha de cinzas fecha o cerco.', enemies: ['cao_cinzas', 'cao_cinzas', 'diabrete'] },
    { id: 'poco', text: 'O poço de lava borbulha, e as bolhas têm olhos.', enemies: ['gosma_lava', 'salamandra', 'gosma_lava'] },
    { id: 'revoada', text: 'O teto inteiro se acende: não eram cristais, eram asas.', enemies: ['morcego_brasa', 'morcego_brasa', 'diabrete'] },
    { id: 'golens', text: 'O que parecia um monte de rochas abre os olhos cor-de-rosa e fica de pé.', enemies: ['golem_pedra', 'golem_pedra', 'golem_pedra'] },
    { id: 'teias', text: 'Fios brancos cobrem o túnel, e todos começam a tremer ao mesmo tempo.', enemies: ['aranha_ultime', 'aranha_ultime', 'aranha_ultime', 'golem_pedra'] },
    { id: 'marionete', text: 'Um golem anda aos trancos, puxado por fios. Quem puxa desce do teto logo atrás.', enemies: ['golem_pedra', 'aranha_ultime', 'aranha_ultime'] },
    { id: 'cristais_vivos', text: 'O calor dos cristais vermelhos atraiu mais de uma fera, e nenhuma quer dividir o lugar.', enemies: ['golem_pedra', 'salamandra', 'morcego_brasa'] },
    { id: 'golem_e_diamond', text: 'Um explorador de Diamond acordou um golem ao arrancar um cristal da parede. Agora os dois vêm na direção do grupo.', enemies: ['diamante_duelista', 'golem_pedra', 'diamante_batedor'] },
    { id: 'fugitivos', text: 'Um mago de Spade corre na direção do grupo, com o que o perseguia logo atrás. Nenhum dos dois vai parar.', enemies: ['spade_necromante', 'cao_cinzas', 'cao_cinzas'] },
    { id: 'tres_reinos', text: 'Diamond, Spade e Heart brigavam pela mesma relíquia. Agora concordam em uma coisa: tirar o grupo dali.', enemies: ['diamante_duelista', 'spade_incursor', 'heart_maga'] },
  ],
  elites: [
    'diamante_coronel', 'diamante_artilheira', 'spade_algoz', 'spade_condessa', 'heart_lamina', 'heart_sentinela',
    'golem_guardiao', 'golem_guardiao', 'cavaleiro_obsidiana', 'escorpiao_magma', 'serpente_fornalha',
  ],
  bosses: [
    'diamante_general', 'diamante_engenheira', 'spade_discipulo', 'spade_marques', 'heart_sacerdotisa',
    'aranha_gigante', 'aranha_gigante', 'fenix_cinzas', 'fenix_cinzas', 'tita_vulcanico', 'tita_vulcanico', 'dragao_abismo', 'dragao_abismo',
  ],

  // 6 salas, com uma só chance de descanso no meio do caminho e outra antes do chefe
  stages: [
    ['combate', 'combate'],
    ['combate', 'evento', 'bau'],
    ['elite', 'combate', 'evento'],
    ['descanso', 'elite', 'evento'],
    ['elite', 'evento', 'bau'],
    ['elite', 'combate', 'descanso'],
  ],

  hints: {
    combate: ['Sombras discutem na parede do túnel.', 'Pegadas de bota na cinza.', 'Um estandarte e uma fogueira ainda fumegando.', 'Garras marcadas em brasa e olhos no escuro.'],
    elite: ['A porta de pedra derreteu de dentro para fora.', 'Uma mana esmagadora faz as pedrinhas flutuarem.', 'Armas partidas empilhadas na entrada.', 'Pegadas quadradas afundadas na pedra.'],
    bau: ['Um brilho dourado no meio da cinza.', 'Um antigo depósito, meio aberto.', 'Moedas derretidas no chão.'],
    evento: ['Jatos de vapor saem do chão.', 'Runas antigas acesas no arco.', 'Uma velha ponte de correntes range lá dentro.'],
    descanso: ['Uma brisa fresca e água correndo.', 'Um canto quieto com uma fogueira pequena.'],
  },

  events: [
    { id: 'circulos', title: 'O salão dos círculos', text: 'O chão inteiro está coberto de pequenos círculos mágicos, flutuando a um palmo da pedra. Entre eles, brilham as coisas de quem não conseguiu passar.', options: [
      { id: 'danca', label: 'Cada um passa por si (Destreza)', attr: 'destreza', each: true,
        text: 'Pé ante pé, cada um escolheu o próprio caminho entre os círculos, recolhendo o que dava.',
        success: { loot: 'comum' }, fail: { damage: 0.2 } },
      { id: 'ler', label: 'Ler os círculos (Inteligência)', attr: 'inteligencia',
        success: { text: 'Todos obedeciam a um círculo só. Apagado o primeiro, os outros sumiram em fila, e o salão ficou livre.', loot: 'raro' },
        fail: { text: 'O círculo errado se apagou. Os outros não gostaram.', damage: 0.2 } },
      { id: 'pedra', label: 'Rolar uma rocha na frente (Força)', attr: 'forca',
        success: { text: 'A rocha disparou tudo o que havia no caminho, e o grupo passou atrás dela.', loot: 'comum' },
        fail: { text: 'A rocha parou no meio, e as explosões vieram de volta.', damage: 0.16 } },
      { id: 'parede', label: 'Seguir colado na parede', success: { text: 'Sem círculos por ali, só cristais quentes roçando no braço.', damage: 0.07 } },
    ] },

    { id: 'teia', title: 'O túnel de teias', text: 'Fios grossos como cordas fecham o túnel. Presos neles há casulos do tamanho de mochilas, e um deles brilha por dentro.', options: [
      { id: 'cortar', label: 'Cortar os casulos (Destreza)', attr: 'destreza',
        success: { text: 'Corte limpo, sem balançar um fio sequer. Eram as mochilas de uma expedição inteira.', loot: 'reliquia' },
        fail: { text: 'Um fio vibrou, e a vibração subiu até o teto.', ambush: { id: 'teia_donas', intro: 'As donas da teia desceram!', enemies: ['aranha_ultime', 'aranha_ultime', 'golem_pedra'], loot: 'raro' } } },
      { id: 'queimar', label: 'Pôr fogo na teia', chance: 0.6,
        success: { text: 'A teia sumiu num clarão. Parte do que estava nos casulos aguentou o fogo.', loot: 'comum' },
        fail: { text: 'O fogo correu pelos fios até onde o grupo estava.', damage: 0.18 } },
      { id: 'arrancar', label: 'Arrancar tudo no braço (Resistência)', attr: 'resistencia',
        success: { text: 'Grudou em todo mundo, mas os fios cederam, e os casulos vieram junto.', loot: 'raro' },
        fail: { text: 'O grupo ficou grudado por um bom tempo, cansando no calor.', damage: 0.08, drain: { energy: 0.25 } } },
      { id: 'rastejar', label: 'Rastejar por baixo', success: { text: 'Devagar, sem encostar em nada. Lá em cima, alguma coisa mudou de lugar.' } },
    ] },

    { id: 'golem_caido', title: 'O golem adormecido', text: 'Um golem enorme está sentado contra a parede, de olhos apagados e com fios brancos amarrados nos braços. No peito dele, um núcleo vermelho ainda pulsa.', options: [
      { id: 'nucleo', label: 'Arrancar o núcleo (Força)', attr: 'forca',
        success: { text: 'O núcleo saiu com um estalo, e o golem virou um monte de pedras. Atrás dele havia um vão com um saco.', loot: 'reliquia' },
        fail: { text: 'O núcleo não saiu. Os olhos se acenderam.', ambush: { id: 'golem_acordou', intro: 'O golem acordou, e não era o único!', enemies: ['golem_pedra', 'golem_pedra', 'aranha_ultime'], loot: 'raro' } } },
      { id: 'libertar', label: 'Cortar os fios', success: { text: 'Sem os fios, o golem se levantou devagar, abriu a mão e deixou cair o que guardava. Depois voltou a dormir.', loot: 'raro' },
        betray: { chance: 0.35, text: 'Os fios eram a única coisa que segurava o golem no lugar.', damage: 0.22 } },
      { id: 'estudar', label: 'Estudar o núcleo (Inteligência)', attr: 'inteligencia',
        success: { text: 'O núcleo era mana pura. Com cuidado, o grupo bebeu um pouco dela.', restore: { mana: 0.45, energy: 0.2 } },
        fail: { text: 'O núcleo puxou mana em vez de dar.', drain: { mana: 0.25 } } },
      { id: 'passar', label: 'Passar na ponta dos pés', success: { text: 'O grupo podia jurar que a cabeça dele tinha virado.' } },
    ] },

    { id: 'rio_lava', title: 'O rio de lava', text: 'Um rio de lava corta o caminho. Só há uma fileira de pedras soltas e uma beirada estreita que ferve. **Aqui cada um atravessa por si.**', options: [
      { id: 'pedras', label: 'Pular pelas pedras (Destreza)', attr: 'destreza', each: true,
        text: 'Um de cada vez, o grupo pulou. Quem chegou inteiro achou os restos de uma expedição do outro lado.',
        success: { loot: 'comum' }, fail: { damage: 0.22 } },
      { id: 'beirada', label: 'Ir pela beirada (Resistência)', attr: 'resistencia', each: true, mult: 1.25,
        text: 'Devagar, com a pedra queimando a sola das botas. É mais seguro, mas não há nada para pegar por ali.',
        success: {}, fail: { damage: 0.14 } },
      { id: 'volta', label: 'Dar a volta', success: { text: 'O desvio passou ao lado de uma fornalha natural. Ninguém chegou bem.', damage: 0.08, drain: { energy: 0.25 } } },
    ] },

    { id: 'cofre', title: 'O cofre que desaba', text: 'Um cofre antigo, cheio de relíquias, com o teto rachando e a lava entrando pelas paredes. Quanto mais fundo, melhor o tesouro. **Se algo der errado, tudo o que saiu do cofre fica para trás.**', options: [
      { id: 'entrar', label: 'Pegar o que está na entrada', success: { text: 'Os sacos se enchem. Lá no fundo, dá para ver coisas bem melhores.', loot: 'comum', next: {
        title: 'Mais fundo no cofre', text: 'O chão já está morno. Parar agora ou avançar até a sala do meio?', options: [
          { id: 'sair', label: 'Sair com o que tem', success: { text: 'O grupo saiu antes de o teto ceder. Ninguém reclama de um saco cheio.' } },
          { id: 'meio', label: 'Avançar (Destreza)', attr: 'destreza',
            fail: { text: 'O teto desabou! O grupo correu e **largou tudo o que tinha pego no cofre**.', damage: 0.2, forfeit: true },
            success: { text: 'A sala do meio era um arsenal inteiro.', loot: 'raro', next: {
              title: 'A última sala', text: 'No fundo, um pedestal com um baú intocado. O cofre inteiro está caindo.', options: [
                { id: 'sair', label: 'Sair com o que tem', success: { text: 'Ganância mata. O grupo saiu rico e inteiro.' } },
                { id: 'fim', label: 'Buscar o baú (Destreza)', attr: 'destreza', mult: 0.75,
                  success: { text: 'O último a sair quase levou uma coluna na cabeça, mas o baú veio junto!', loot: 'reliquia' },
                  fail: { text: 'A lava engoliu o pedestal. Na fuga, **tudo o que saiu do cofre se perdeu**.', damage: 0.3, forfeit: true } },
              ] } },
          },
        ] } } },
      { id: 'ignorar', label: 'Nem entrar', success: { text: 'O estrondo atrás do grupo confirmou que foi uma boa ideia.' } },
    ] },

    { id: 'forja', title: 'A forja esquecida', text: 'Uma forja mágica ainda acesa, com um molde fechado sobre a bigorna e runas apagadas em volta.', options: [
      { id: 'martelar', label: 'Abrir o molde (Força)', attr: 'forca',
        success: { text: 'Três marretadas e o molde rachou, revelando o que um ferreiro antigo deixou pela metade.', loot: 'raro' },
        fail: { text: 'O molde estourou e espirrou metal quente.', damage: 0.2 } },
      { id: 'runas', label: 'Reacender as runas (Inteligência)', attr: 'inteligencia',
        success: { text: 'As runas acenderam em ordem, e a forja devolveu mana e fôlego ao grupo.', restore: { mana: 0.4, energy: 0.4 } },
        fail: { text: 'As runas puxaram mana em vez de dar.', drain: { mana: 0.25 } } },
      { id: 'passar', label: 'Passar longe', success: { text: 'Ferramenta alheia, problema alheio.' } },
    ] },

    { id: 'idolo', title: 'O ídolo das brasas', text: 'Um ídolo de pedra segura uma tigela de brasas. Em volta, oferendas de quem passou. Os olhos dele acompanham o grupo.', options: [
      { id: 'sangue', label: 'Oferecer sangue', success: { text: 'Cada um pôs a mão nas brasas. O ídolo aceitou, e o altar se abriu.', damage: 0.25, loot: 'reliquia' },
        betray: { chance: 0.25, text: 'Os olhos do ídolo se acendem: ele achou pouco, e cobra de novo.', damage: 0.2 } },
      { id: 'mana', label: 'Oferecer mana', success: { text: 'O ídolo bebeu a mana e soprou um calor manso que fechou as feridas.', drain: { mana: 0.35 }, heal: 0.3 },
        betray: { chance: 0.25, text: 'O calor manso vira brasa: havia uma maldição escondida na tigela.', damage: 0.22 } },
      { id: 'derrubar', label: 'Derrubar o ídolo (Força)', attr: 'forca',
        success: { text: 'A cabeça rolou para a lava. Dentro do pescoço havia um esconderijo.', loot: 'raro' },
        fail: { text: 'O ídolo nem se mexeu, mas os guardiões dele sim.', ambush: { id: 'idolo_guardas', intro: 'Os diabretes do ídolo despertaram!', enemies: ['diabrete', 'diabrete', 'cao_cinzas'], loot: 'comum' } } },
      { id: 'ignorar', label: 'Não encarar de volta', success: { text: 'Os olhos de pedra seguiram o grupo até a curva.' } },
    ] },

    { id: 'geiseres', title: 'O campo de gêiseres', text: 'O chão está cheio de buracos que cospem lava sem aviso. No meio do campo, há mochilas derretidas pela metade.', options: [
      { id: 'ritmo', label: 'Entender o ritmo (Inteligência)', attr: 'inteligencia',
        success: { text: 'Há um padrão. O grupo atravessou no tempo certo e ainda recolheu as mochilas.', loot: 'raro' },
        fail: { text: 'Não havia padrão nenhum onde o grupo achou que havia.', damage: 0.2 } },
      { id: 'correr', label: 'Cada um corre (Destreza)', attr: 'destreza', each: true,
        text: 'Correndo entre as colunas de fogo, cada um agarrou o que deu.',
        success: { loot: 'comum' }, fail: { damage: 0.18 } },
      { id: 'volta', label: 'Contornar pelas rochas', success: { text: 'O caminho pelas rochas foi longo e sufocante.', drain: { energy: 0.2 } } },
    ] },

    { id: 'ninho', title: 'O ninho incandescente', text: 'Num ninho de galhos carbonizados, ovos grandes brilham como brasa. Entre eles há coisas reluzentes que a mãe juntou.', options: [
      { id: 'roubar', label: 'Pegar os brilhos (Destreza)', attr: 'destreza',
        success: { text: 'Mãos leves. Nenhum ovo se mexeu.', loot: 'reliquia' },
        fail: { text: 'Um ovo rolou e rachou. Os gritos vieram de todo lado.', ambush: { id: 'ninho_furioso', intro: 'O ninho inteiro acordou!', enemies: ['salamandra', 'morcego_brasa', 'salamandra'], loot: 'raro' } } },
      { id: 'quebrar', label: 'Quebrar os ovos antes', success: { text: 'O barulho chamou quem cuidava deles.', ambush: { id: 'ninho_ovos', intro: 'Os donos do ninho atacam!', enemies: ['salamandra', 'cao_cinzas', 'morcego_brasa'], loot: 'reliquia' } } },
      { id: 'deixar', label: 'Deixar em paz', success: { text: 'Mãe nenhuma precisa de um motivo a mais.' } },
    ] },

    { id: 'acampamento', title: 'O acampamento vazio', text: 'Barracas rasgadas, mochilas abertas e uma fogueira fria. Quem estava aqui saiu sem levar nada.', options: [
      { id: 'descansar', label: 'Descansar um pouco', chance: 0.5,
        success: { text: 'Uma hora de sono, com um olho aberto. Ajudou.', heal: 0.25, restore: { energy: 0.4 } },
        fail: { text: 'O acampamento não estava vazio: era uma isca.', ambush: { id: 'acampamento_isca', intro: 'Saqueadores de Spade cercam o acampamento!', side: 'spade', loot: 'comum' } } },
      { id: 'revistar', label: 'Revistar com cuidado (Inteligência)', attr: 'inteligencia',
        success: { text: 'O grupo desviou do fio esticado na entrada e limpou as mochilas.', loot: 'raro' },
        fail: { text: 'Ninguém viu o fio esticado.', damage: 0.18 } },
      { id: 'seguir', label: 'Seguir em frente', success: { text: 'Lugar abandonado às pressas não é lugar de parar.' } },
    ] },

    { id: 'disputa', title: 'A ponte em disputa', text: 'Sobre uma ponte de pedra, um esquadrão de **Diamond** e um de **Spade** estão a um passo de se matar por uma relíquia. Ainda não viram o grupo.', options: [
      { id: 'contra_spade', label: 'Ajudar Diamond', success: { text: 'O grupo entrou do lado de Diamond.', ambush: { id: 'disputa_spade', intro: 'O grupo ataca Spade pelo flanco!', side: 'spade', loot: 'raro' } },
        betray: { chance: 0.45, text: 'Com Spade no chão, Diamond vira as armas para vocês. "A relíquia não vai ser dividida."', ambush: { intro: 'Os seus "aliados" atacam!', side: 'diamante' } } },
      { id: 'contra_diamante', label: 'Ajudar Spade', success: { text: 'O grupo entrou do lado de Spade.', ambush: { id: 'disputa_diamante', intro: 'O grupo ataca Diamond pelo flanco!', side: 'diamante', loot: 'raro' } },
        betray: { chance: 0.45, text: 'Enquanto vocês comemoravam, gente de Spade já revirava as mochilas.', steal: true } },
      { id: 'esperar', label: 'Esperar o momento (Inteligência)', attr: 'inteligencia', mult: 0.85,
        success: { text: 'Eles se derrubaram sozinhos. O grupo só passou recolhendo.', loot: 'reliquia' },
        fail: { text: 'Alguém viu o grupo escondido, e os dois lados acharam que era emboscada.', ambush: { id: 'disputa_todos', intro: 'Agora é todo mundo contra o grupo!', enemies: ['diamante_guarda', 'spade_lanceiro', 'diamante_duelista'], loot: 'raro' } } },
      { id: 'sair', label: 'Não se meter', success: { text: 'Briga dos outros. O grupo passou por baixo da ponte, no calor.', damage: 0.08 } },
    ] },

    { id: 'fornalha', title: 'A fornalha faminta', text: 'Uma fornalha de bronze com uma boca larga e brasas por dentro. Em volta, moedas derretidas e armas tortas: quem passou deixou algo.', options: [
      { id: 'achado', label: 'Alimentar com um achado', success: { text: 'A fornalha engoliu a oferta e devolveu uma peça forjada na hora.', loot: 'reliquia' },
        betray: { chance: 0.3, text: 'A fornalha cuspiu a oferta queimada e um jato de brasa.', damage: 0.18 } },
      { id: 'vida', label: 'Alimentar com sangue', success: { text: 'A fornalha bebeu e soltou o que guardava.', loot: 'reliquia', damage: 0.2 } },
      { id: 'apagar', label: 'Apagar as brasas (Resistência)', attr: 'resistencia',
        success: { text: 'O fogo morreu, e dentro das cinzas havia material intacto.', loot: 'raro' },
        fail: { text: 'O fogo cuspiu de volta.', damage: 0.2 } },
      { id: 'passar', label: 'Passar longe', success: { text: 'O calor da fornalha seguiu o grupo por um bom tempo.', damage: 0.05 } },
    ] },
    { id: 'chamine', title: 'A chaminé que assovia', text: 'Uma chaminé de rocha assovia um som agudo, e a cada assovio sobe uma coluna de fogo. Passar bem no intervalo leva a uma saleta com um baú.', options: [
      { id: 'tempo', label: 'Contar o tempo (Inteligência)', attr: 'inteligencia',
        success: { text: 'O grupo passou no vão exato, e o baú abriu sem pressa.', loot: 'reliquia' },
        fail: { text: 'A contagem errou por um segundo.', damage: 0.2 } },
      { id: 'correr', label: 'Cada um corre (Destreza)', attr: 'destreza', each: true,
        text: 'Cada um correu quando achou que era a hora. Quem não se queimou ainda pegou algo no baú.',
        success: { loot: 'raro' }, fail: { damage: 0.2 } },
      { id: 'tapar', label: 'Tapar a chaminé (Força)', attr: 'forca',
        success: { text: 'Uma rocha pesada calou o assovio. O baú ficou à vontade.', loot: 'raro' },
        fail: { text: 'A pressão estourou a rocha.', damage: 0.2 } },
      { id: 'sair', label: 'Dar meia-volta', success: { text: 'O assovio parecia rir atrás do grupo.' } },
    ] },
    { id: 'mercador_brasas', title: 'O mercador de brasas', text: 'Um homem de pele de cinzas vende relíquias sobre uma pedra quente. Ele só aceita pagamento em calor: vida ou mana.', options: [
      { id: 'vida', label: 'Pagar com vida', success: { text: 'Ele sorriu, pegou o que quis e entregou uma relíquia.', loot: 'reliquia', damage: 0.22 },
        betray: { chance: 0.3, text: 'A relíquia era uma imitação, e ele já tinha sumido na fumaça.', damage: 0.1 } },
      { id: 'mana', label: 'Pagar com mana', success: { text: 'Ele secou a mana do grupo e entregou uma peça valiosa.', loot: 'raro', drain: { mana: 0.3 } },
        betray: { chance: 0.3, text: 'A peça era uma isca. Ele vendia o grupo a quem vinha atrás.', ambush: { intro: 'Quem o mercador chamou chegou!', enemies: ['spade_incursor', 'spade_espreitadora', 'diabrete'] } } },
      { id: 'roubar', label: 'Roubar a banca (Destreza)', attr: 'destreza', mult: 0.85,
        success: { text: 'Mãos rápidas, bolsos cheios. Ele nem percebeu.', loot: 'reliquia' },
        fail: { text: 'Ele percebeu. E não estava sozinho.', ambush: { id: 'mercador_guardas', intro: 'Os guardas do mercador atacam!', enemies: ['diabrete', 'cao_cinzas', 'cao_cinzas'], loot: 'raro' } } },
      { id: 'recusar', label: 'Recusar o negócio', success: { text: 'Ele deu de ombros e voltou a abanar as brasas.' } },
    ] },
    { id: 'fonte_obsidiana', title: 'A fonte de obsidiana', text: 'Uma fonte de vidro negro, cheia de água clara no meio de tanta lava. Parece boa demais para ser verdade.', options: [
      { id: 'beber', label: 'Beber da fonte', chance: 0.55,
        success: { text: 'A água era pura. O calor foi embora do corpo de todos.', heal: 0.3, restore: { mana: 0.2, energy: 0.2 } },
        fail: { text: 'A água fervia por dentro, e a garganta de todo mundo também.', damage: 0.18 } },
      { id: 'analisar', label: 'Analisar a água (Inteligência)', attr: 'inteligencia',
        success: { text: 'Dava para beber, sim, e ainda havia um fundo falso com algo guardado.', heal: 0.2, loot: 'raro' },
        fail: { text: 'Nada conclusivo. O grupo perdeu um tempo precioso no calor.', damage: 0.08 } },
      { id: 'encher', label: 'Encher cantis e seguir', success: { text: 'A água ficou boa por um tempo e ajudou contra o calor.', restore: { energy: 0.2 } } },
      { id: 'ignorar', label: 'Não confiar', success: { text: 'Quem confia em fonte no meio da lava costuma se arrepender.' } },
    ] },
    { id: 'acorrentado', title: 'O explorador acorrentado', weight: 2,
      text: 'Alguém está acorrentado a um pilar, com a lava subindo devagar. O capuz cobre o rosto e não dá para ver o emblema.',
      stranger: {
        hostile: 0.55,
        help: 'Soltar', leave: 'Seguir viagem',
        left: 'O grupo desviou os olhos e seguiu.',
        friend: [
          { text: '🍀 Era um cavaleiro do **Reino de Clover**, deixado ali por saqueadores! Ele mostrou onde tinha escondido o que achou.', loot: 'reliquia' },
          { text: '🍀 Era um cavaleiro do **Reino de Clover** com magia de cura. Antes de subir, ele cuidou do grupo inteiro.', heal: 0.35, restore: { mana: 0.3 } },
        ],
        foe: [
          { id: 'isca_diamante', text: '💎 As correntes caíram sozinhas: era uma **isca de Diamond**!', intro: 'Era uma emboscada de Diamond!', side: 'diamante', loot: 'raro' },
          { id: 'isca_spade', text: '♠️ Ele riu e soltou as próprias correntes. **Era uma isca de Spade!**', intro: 'Era uma emboscada de Spade!', side: 'spade', loot: 'raro' },
          { id: 'isca_heart', text: '❤️ Era um prisioneiro de **Heart**, e os guardas dele chegaram achando que o grupo veio resgatá-lo.', intro: 'Os guardas de Heart atacam!', side: 'heart', loot: 'raro' },
        ],
      } },
  ],

  // [item, peso, mínimo, máximo]. A masmorra mais rica: épicos comuns, lendários de verdade no baú do chefe.
  // O que só existe aqui (além do `drop` dos chefes): `common` vem em todo baú e `trophy` é o troféu do chefe, um para cada explorador;
  // `gear`: os equipamentos com a cara dela (raros de achar prontos, quase sempre fabricados)
  theme: { common: 'obsidiana_viva', trophy: 'brasa_eterna', gear: ['anel_brasa', 'cajado_vulcanico', 'escorpiao_magico'] },
  loot: {
    comum: { rolls: 3, table: [
      ['cristal_arcano', 20, 1, 3], ['poeira_mana', 16, 3, 5], ['barra_ferro', 16, 1, 3], ['cristal_lapidado', 12, 1, 2],
      ['carvao', 10, 3, 5], ['couro_curtido', 6, 1, 2], ['seiva_dourada', 6, 1, 1], ['pocao_vida', 5, 1, 1],
      ['pocao_mana', 5, 1, 1], ['mithril', 4, 1, 1],
    ] },
    raro: { rolls: 3, table: [
      ['cristal_lapidado', 20, 1, 3], ['mithril', 16, 1, 2], ['nucleo_arcano', 9, 1, 1], ['seiva_dourada', 9, 1, 2],
      ['perola_rio', 8, 1, 2], ['barra_ferro', 10, 2, 4], ['broche_magico', 6, 1, 1], ['cajado_magico', 1, 1, 1],
      ['propriedades_especiais', 3, 1, 1], ['essencia_estelar', 2, 1, 1],
    ] },
    reliquia: { rolls: 2, table: [
      ['nucleo_arcano', 20, 1, 1], ['mithril', 22, 1, 2], ['essencia_estelar', 8, 1, 1], ['propriedades_especiais', 12, 1, 1],
      ['cajado_magico', 1, 1, 1], ['escorpiao_magico', 1, 1, 1],
    ] },
    tesouro: { rolls: 4, table: [
      ['mithril', 22, 2, 3], ['cristal_lapidado', 18, 2, 4], ['nucleo_arcano', 15, 1, 1], ['essencia_estelar', 9, 1, 1],
      ['liga_mithril', 9, 1, 1], ['propriedades_especiais', 7, 1, 1], ['escorpiao_magico', 1, 1, 1],
    ] },
  },

};
