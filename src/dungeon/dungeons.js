// Catálogo das masmorras. Uma masmorra nova é só um item a mais em DUNGEONS (mais as imagens em assets/dungeons/<id>/).
//
// O que cada uma tem (cada expedição sorteia só uma parte):
//   enemies  criaturas. `kind` diz a força (config.DUNGEON.ENEMY); `hp` e `dmg` ajustam em cima dela.
//            attacks: [{ name, range, power (× o golpe da criatura), cooldown, magic, applies, splash, push, lifesteal }]
//            summons: reforços que um chefe chama (viram invocações do motor de batalha)
//            grimoires: humanos sorteiam um grimório do servidor (dungeon/spells.js); `attacks` vira só o golpe de arma
//            side: de que lado é ('diamante', 'spade', 'fera', 'guardiao'); elite e chefe vêm com ajudantes do mesmo lado
//   fights   combates comuns (lista de criaturas, repetida até completar o número de inimigos)
//   elites, bosses  ids de criaturas (o `drop` de um chefe é o item que só ele solta, um para cada explorador)
//   stages   o que pode aparecer atrás das portas em cada etapa antes do chefe
//   events   salas de escolha. Uma opção com `attr` é um teste: dá certo mais vezes quanto mais pontos o melhor do grupo tem.
//            `stranger`: alguém que pode ser aliado ou inimigo (`hostile` é a chance de ser inimigo); `weight` faz sair mais vezes
//   loot     o que os baús dão: cada jogador sorteia o seu

const venom = { effect: 'envenenado', turns: 2, chance: 0.4 };
const bleed = { effect: 'sangramento', turns: 2, chance: 0.25 };

const RUINAS = {
  id: 'ruinas',
  name: 'Ruínas Esquecidas',
  emoji: '🏛️',
  minLevel: 3,
  description: 'Um castelo antigo engolido pela terra, cheio de luz e armadilhas. Cavaleiros mágicos de outros reinos também querem o tesouro.',

  enemies: {
    // ---- Cavaleiros mágicos de outros reinos ----
    diamante_soldado: { name: 'Soldado de Diamond', kind: 'combate', side: 'diamante', hp: 1.1, dmg: 1, speed: 0.4,
      grimoires: ['aco', 'terra', 'pedra', 'gelo'],
      attacks: [{ name: 'Estocada', range: 1, power: 0.7 }] },
    diamante_maga: { name: 'Maga de Diamond', kind: 'combate', side: 'diamante', hp: 0.75, dmg: 0.95, speed: 0.6,
      grimoires: ['gelo', 'agua', 'vento', 'pedra'],
      attacks: [{ name: 'Golpe de Cajado', range: 1, power: 0.7 }] },
    spade_cavaleiro: { name: 'Cavaleiro de Spade', kind: 'combate', side: 'spade', hp: 1, dmg: 1.1, speed: 0.6,
      grimoires: ['corte', 'vento', 'fogo', 'relampago'],
      attacks: [{ name: 'Golpe de Espada', range: 1, power: 0.7 }] },
    spade_mago: { name: 'Mago de Spade', kind: 'combate', side: 'spade', hp: 0.7, dmg: 0.95, speed: 0.5,
      grimoires: ['escuridao', 'veneno', 'nevoa', 'fumaca'],
      attacks: [{ name: 'Golpe de Adaga', range: 1, power: 0.7 }] },

    diamante_mercenario: { name: 'Mercenário de Diamond', kind: 'combate', side: 'diamante', hp: 1.35, dmg: 1, speed: 0.2,
      grimoires: ['terra', 'pedra', 'mercurio'],
      attacks: [{ name: 'Murro de Ferro', range: 1, power: 0.7 }] },
    diamante_atirador: { name: 'Atirador de Diamond', kind: 'combate', side: 'diamante', hp: 0.7, dmg: 1.05, speed: 0.8,
      grimoires: ['mercurio', 'espelho', 'vento'],
      attacks: [{ name: 'Coronhada', range: 1, power: 0.7 }] },
    diamante_aprendiz: { name: 'Aprendiz de Diamond', kind: 'combate', side: 'diamante', hp: 0.6, dmg: 0.85, speed: 0.7,
      grimoires: ['agua', 'gelo', 'plantas'],
      attacks: [{ name: 'Cajadada', range: 1, power: 0.7 }] },
    diamante_veterano: { name: 'Veterano de Diamond', kind: 'combate', side: 'diamante', hp: 1.15, dmg: 1.05, speed: 0.3,
      grimoires: ['fogo', 'corrente', 'areia'],
      attacks: [{ name: 'Golpe de Sabre', range: 1, power: 0.7 }] },
    spade_duelista: { name: 'Duelista de Spade', kind: 'combate', side: 'spade', hp: 0.85, dmg: 1.1, speed: 1,
      grimoires: ['corte', 'cerejeira', 'sangue'],
      attacks: [{ name: 'Adagas Cruzadas', range: 1, power: 0.7 }] },
    spade_brutamontes: { name: 'Brutamontes de Spade', kind: 'combate', side: 'spade', hp: 1.4, dmg: 1, speed: 0.2,
      grimoires: ['fumaca', 'corrente', 'fera'],
      attacks: [{ name: 'Cabeçada', range: 1, power: 0.7 }] },
    spade_alquimista: { name: 'Alquimista de Spade', kind: 'combate', side: 'spade', hp: 0.65, dmg: 0.9, speed: 0.5,
      grimoires: ['veneno', 'roseira', 'nevoa'],
      attacks: [{ name: 'Frasco Quebrado', range: 1, power: 0.7 }] },
    spade_feiticeira: { name: 'Feiticeira de Spade', kind: 'combate', side: 'spade', hp: 0.7, dmg: 1, speed: 0.5,
      grimoires: ['escuridao', 'gelo', 'espaco'],
      attacks: [{ name: 'Golpe de Cajado', range: 1, power: 0.7 }] },

    diamante_comandante: { name: 'Comandante de Diamond', kind: 'elite', side: 'diamante', speed: 0.7,
      grimoires: ['relampago', 'agua', 'espelho'],
      attacks: [{ name: 'Estocada de Florete', range: 1, power: 0.7 }] },
    diamante_cacador: { name: 'Caçador de Diamond', kind: 'elite', side: 'diamante', speed: 0.6,
      grimoires: ['aco', 'mercurio', 'pedra'],
      attacks: [{ name: 'Braço de Cristal', range: 1, power: 0.7 }] },
    spade_inquisidor: { name: 'Inquisidor de Spade', kind: 'elite', side: 'spade', speed: 0.3,
      grimoires: ['corrente', 'fumaca', 'plantas'],
      attacks: [{ name: 'Chicotada de Ferro', range: 1, power: 0.7 }] },
    spade_assassina: { name: 'Assassina de Spade', kind: 'elite', side: 'spade', speed: 1,
      grimoires: ['nevoa', 'veneno', 'corte'],
      attacks: [{ name: 'Lâminas Finas', range: 1, power: 0.7 }] },
    diamante_capitao: { name: 'Capitão de Diamond', kind: 'elite', side: 'diamante', speed: 0.4,
      grimoires: ['aco', 'terra', 'pedra', 'gelo'],
      attacks: [{ name: 'Soco de Manopla', range: 1, power: 0.7 }] },
    spade_executor: { name: 'Executor de Spade', kind: 'elite', side: 'spade', speed: 0.8,
      grimoires: ['corte', 'sangue', 'escuridao'],
      attacks: [{ name: 'Golpe de Foice', range: 1, power: 0.7 }] },

    general_diamante: { name: 'General de Diamond', kind: 'boss', side: 'diamante', drop: 'seda_aranha', speed: 0.5,
      intro: 'Cristais brotam do chão em fileiras. Um general de capa branca já estava esperando ao lado do tesouro, com um novelo de seda rara no cinto.',
      grimoires: ['gelo', 'pedra', 'relampago', 'aco'],
      attacks: [{ name: 'Golpe de Espada', range: 1, power: 0.7 }],
      summons: { name: 'Reforços de Diamond', label: 'Recruta', icon: 'diamante_soldado', count: 2, cooldown: 6, hp: 0.22, dmg: 0.4, text: 'chamou o esquadrão dele' } },
    discipulo_spade: { name: 'Discípulo das Trevas de Spade', kind: 'boss', side: 'spade', drop: 'tinta_sombria', speed: 0.7,
      intro: 'As luzes das paredes se apagam uma a uma. Um mago de um chifre só abre um grimório manchado de tinta negra.',
      grimoires: ['escuridao', 'sangue', 'corte'],
      attacks: [{ name: 'Garra', range: 1, power: 0.7 }],
      summons: { name: 'Sombras Servas', label: 'Sombra', icon: 'spade_mago', count: 2, cooldown: 6, hp: 0.25, dmg: 0.4, text: 'fez as sombras ganharem corpo' } },

    diamante_marechal: { name: 'Marechal de Diamond', kind: 'boss', side: 'diamante', drop: 'seda_aranha', speed: 0.2,
      intro: 'O chão treme. Um velho marechal coberto de cristal se levanta do trono de pedra, com um novelo de seda rara preso à armadura.',
      grimoires: ['terra', 'pedra', 'aco'],
      attacks: [{ name: 'Punho de Cristal', range: 1, power: 0.7 }],
      summons: { name: 'Tropa do Marechal', label: 'Guarda', icon: 'diamante_mercenario', count: 2, cooldown: 6, hp: 0.25, dmg: 0.4, text: 'bateu o cajado e os guardas apareceram' } },
    diamante_cristalina: { name: 'Feiticeira de Cristal de Diamond', kind: 'boss', side: 'diamante', drop: 'seda_aranha', speed: 0.7,
      intro: 'Centenas de cristais refletem o mesmo rosto. A feiticeira de tiara sorri sem alegria, segurando um novelo de seda rara.',
      grimoires: ['gelo', 'espelho', 'vento'],
      attacks: [{ name: 'Lasca de Cristal', range: 1, power: 0.7 }] },
    spade_possesso: { name: 'Hospedeiro de Demônio de Spade', kind: 'boss', side: 'spade', drop: 'tinta_sombria', speed: 0.9,
      intro: 'Um rapaz de um chifre só ri no meio do salão. A mana dele pesa tanto que as pedras racham.',
      grimoires: ['fogo', 'relampago', 'escuridao', 'fera'],
      attacks: [{ name: 'Garra Demoníaca', range: 1, power: 0.7 }] },
    spade_arquiduque: { name: 'Arquiduque de Spade', kind: 'boss', side: 'spade', drop: 'tinta_sombria', speed: 0.5,
      intro: 'Um nobre de Spade bate a bengala no chão, como quem recebe visitas. O grimório dele já está aberto.',
      grimoires: ['sangue', 'roseira', 'espaco', 'pintura'],
      attacks: [{ name: 'Bengalada', range: 1, power: 0.7 }],
      summons: { name: 'Criados do Arquiduque', label: 'Criado', icon: 'spade_alquimista', count: 2, cooldown: 6, hp: 0.2, dmg: 0.4, text: 'estalou os dedos e os criados surgiram' } },

    // ---- Feras e guardiões das ruínas ----
    morcego: { name: 'Morcego das Cavernas', kind: 'combate', side: 'fera', hp: 0.75, dmg: 0.9, speed: 1,
      attacks: [{ name: 'Mordida Sugadora', range: 1, power: 1, lifesteal: 0.3 }] },
    slime: { name: 'Slime de Mana', kind: 'combate', side: 'fera', hp: 1.25, dmg: 0.8, speed: 0.2,
      attacks: [
        { name: 'Pancada Gosmenta', range: 1, power: 1 },
        { name: 'Cuspe de Mana', range: 3, power: 0.8, magic: true, cooldown: 3, applies: [{ effect: 'lentidao', turns: 1, chance: 0.5 }] },
      ] },
    aranha: { name: 'Aranha da Cripta', kind: 'combate', side: 'fera', hp: 0.85, dmg: 0.9, speed: 0.7,
      attacks: [
        { name: 'Picada', range: 1, power: 1, applies: [venom] },
        { name: 'Teia', range: 3, power: 0.4, cooldown: 4, applies: [{ effect: 'preso', turns: 1 }] },
      ] },
    gargula: { name: 'Gárgula de Pedra', kind: 'elite', side: 'guardiao', speed: 0.8,
      attacks: [
        { name: 'Rasante', range: 3, power: 1.1, cooldown: 3, push: 1 },
        { name: 'Garras', range: 1, power: 1 },
      ] },
    aranha_rainha: { name: 'Aranha Rainha', kind: 'boss', side: 'fera', drop: 'seda_aranha', speed: 0.6,
      intro: 'Fios grossos como cordas cobrem o salão. Do teto, algo enorme desce devagar.',
      attacks: [
        { name: 'Chuva de Teias', range: 4, power: 0.8, cooldown: 4, applies: [{ effect: 'preso', turns: 1 }], splash: { radius: 1, share: 0.5 } },
        { name: 'Presas da Rainha', range: 1, power: 1, applies: [{ effect: 'envenenado', turns: 2, chance: 0.6 }] },
        { name: 'Ferrão', range: 3, power: 0.8 },
      ],
      summons: { name: 'Ninhada', label: 'Filhote', icon: 'aranha', count: 2, cooldown: 6, hp: 0.2, dmg: 0.35, text: 'rompeu os casulos e os filhotes saíram' } },
    colosso: { name: 'Colosso das Ruínas', kind: 'boss', side: 'guardiao', drop: 'coracao_colosso', speed: 0.2,
      intro: 'As pedras do salão se arrastam sozinhas e se empilham até ganhar olhos.',
      attacks: [
        { name: 'Terremoto', range: 2, power: 1.2, cooldown: 3, splash: { radius: 2, share: 0.7 }, applies: [{ effect: 'lentidao', turns: 1 }] },
        { name: 'Punho de Pedra', range: 1, power: 1.1, push: 1 },
        { name: 'Pedregulho', range: 4, power: 0.8 },
      ] },

    // O baú que é um monstro (o id continua `mimico`: é a força e o XP dele em config.DUNGEON)
    mimico: { name: 'Baú Devorador', kind: 'mimico', side: 'fera', speed: 0.5,
      attacks: [
        { name: 'Laço de Tripas', range: 3, power: 0.7, cooldown: 3, applies: [{ effect: 'preso', turns: 1 }] },
        { name: 'Ácido do Estômago', range: 2, power: 0.9, cooldown: 4, applies: [venom] },
        { name: 'Mordida do Baú', range: 1, power: 1.2 },
      ] },
  },

  // `side`: quem aparece é sorteado entre todos os cavaleiros daquele reino. `enemies`: grupo fixo.
  fights: [
    { id: 'patrulha_diamante', text: 'Uma patrulha do Reino de Diamond bloqueia o corredor.', side: 'diamante' },
    { id: 'saqueadores_diamante', text: 'Soldados de Diamond estavam saqueando a sala.', side: 'diamante' },
    { id: 'escolta_diamante', text: 'Um grimório se abre atrás de cada pilar: magos de Diamond.', side: 'diamante' },
    { id: 'batedores_spade', text: 'Capas negras: batedores do Reino de Spade.', side: 'spade' },
    { id: 'emboscada_spade', text: 'Uma emboscada de Spade sai das sombras.', side: 'spade' },
    { id: 'ritual_spade', text: 'Cavaleiros de Spade interrompem um ritual para receber o grupo.', side: 'spade' },
    { id: 'revoada', text: 'Um bater de asas enche o corredor.', enemies: ['morcego', 'morcego', 'slime'] },
    { id: 'teias', text: 'Algo se mexe entre as teias.', enemies: ['aranha', 'morcego', 'aranha'] },
    { id: 'poca', text: 'A poça azul no chão abre os olhos.', enemies: ['slime', 'slime', 'morcego'] },
  ],
  elites: ['diamante_capitao', 'diamante_comandante', 'diamante_cacador', 'spade_executor', 'spade_inquisidor', 'spade_assassina', 'gargula'],
  // as feras repetidas saem um pouco mais, para os materiais delas não ficarem raros demais
  bosses: [
    'general_diamante', 'diamante_marechal', 'diamante_cristalina', 'discipulo_spade', 'spade_possesso', 'spade_arquiduque',
    'aranha_rainha', 'aranha_rainha', 'colosso', 'colosso',
  ],

  stages: [
    ['combate', 'combate'],
    ['combate', 'bau', 'evento'],
    ['combate', 'elite', 'evento'],
    ['elite', 'bau', 'descanso'],
  ],

  // Cada pista tem a sua imagem de porta: porta_<tipo>_<posição na lista>.jpg (sem o arquivo, usa porta_<tipo>.jpg)
  hints: {
    combate: ['Ouvem-se vozes e passos de bota.', 'Há marcas de espada na pedra.', 'Uma capa rasgada no chão.', 'Um grimório brilha no escuro.'],
    elite: ['O ar fica pesado. Uma mana enorme espera.', 'Uma aura roxa vaza pela porta.', 'A porta está amassada por dentro.'],
    bau: ['Um brilho dourado no fundo.', 'Parece um antigo depósito.', 'Moedas velhas espalhadas na entrada.'],
    evento: ['Água pingando e pedras soltas.', 'Símbolos antigos cobrem o arco.', 'Alguém passou por ali há pouco.'],
    descanso: ['Uma brisa morna e cheiro de brasa.', 'Silêncio. Só o som de água limpa.'],
  },

  events: [
    { id: 'parede', title: 'A parede rachada', text: 'Uma parede está cheia de rachaduras, e do outro lado dá para ver um brilho.', options: [
      { id: 'quebrar', label: 'Quebrar (Força)', attr: 'forca',
        success: { text: 'A parede veio abaixo e revelou um nicho escondido.', loot: 'raro' },
        fail: { text: 'A parede desabou em cima do grupo.', damage: 0.15 } },
      { id: 'mecanismo', label: 'Procurar mecanismo (Inteligência)', attr: 'inteligencia',
        success: { text: 'Uma pedra solta abriu uma passagem sem fazer barulho.', loot: 'raro' },
        fail: { text: 'Nada se mexeu. O tempo passou e o grupo seguiu em frente.' } },
      { id: 'seguir', label: 'Seguir em frente', success: { text: 'Melhor não mexer no que está quieto.' } },
    ] },
    { id: 'ponte', title: 'A ponte quebrada', text: 'Um abismo corta o caminho. Do outro lado há um saco de viagem esquecido.', options: [
      { id: 'saltar', label: 'Saltar (Destreza)', attr: 'destreza',
        success: { text: 'Um salto limpo: o saco é de vocês.', loot: 'comum' },
        fail: { text: 'A borda cedeu e a queda doeu.', damage: 0.2 } },
      { id: 'volta', label: 'Dar a volta', success: { text: 'O caminho longo cansou o grupo, mas ninguém se machucou.', drain: { energy: 0.1 } } },
    ] },
    { id: 'altar', title: 'O altar antigo', text: 'Um altar de pedra ainda guarda um resto de magia e parece pedir algo em troca.', options: [
      { id: 'ofertar', label: 'Ofertar mana', success: { text: 'O altar bebeu a mana e se abriu.', loot: 'raro', drain: { mana: 0.3 } } },
      { id: 'tocar', label: 'Tocar sem oferecer nada', chance: 0.5,
        success: { text: 'Uma luz morna percorreu o grupo.', heal: 0.25 },
        fail: { text: 'O altar não gostou do atrevimento.', damage: 0.15 } },
      { id: 'ignorar', label: 'Ignorar', success: { text: 'O grupo passou sem olhar para trás.' } },
    ] },
    { id: 'veios', title: 'Os veios de cristal', text: 'Cristais crescem no teto de uma galeria que range sem parar.', options: [
      { id: 'minerar', label: 'Minerar e aguentar (Resistência)', attr: 'resistencia',
        success: { text: 'As pedras caíram, o grupo aguentou e saiu de bolsos cheios.', loot: 'cristais' },
        fail: { text: 'A galeria desabou antes de dar para pegar qualquer coisa.', damage: 0.2 } },
      { id: 'sair', label: 'Sair de fininho', success: { text: 'Nenhum cristal vale um teto na cabeça.' } },
    ] },
    { id: 'viajante', title: 'O viajante ferido', weight: 2,
      text: 'Um cavaleiro mágico caído pede ajuda. O capuz cobre o rosto, e não dá para ver o emblema do reino.',
      stranger: {
        hostile: 0.45,
        help: 'Ajudar', leave: 'Seguir viagem',
        left: 'O grupo não quis arriscar e foi embora.',
        friend: [
          { text: '🍀 Era um cavaleiro do **Reino de Clover**! Agradecido, ele dividiu o que tinha na bolsa.', loot: 'comum' },
          { text: '🍀 Era um cavaleiro do **Reino de Clover**, especialista em cura. Ele cuidou das feridas do grupo antes de partir.', heal: 0.3 },
        ],
        foe: [
          { id: 'impostor_diamante', text: '💎 O capuz caiu: era um **batedor de Diamond**, e o resto do esquadrão estava escondido!', intro: 'Era uma armadilha de Diamond!', side: 'diamante', loot: 'comum' },
          { id: 'impostor_spade', text: '♠️ O capuz caiu: era um **espião de Spade**, e ele não estava sozinho!', intro: 'Era uma armadilha de Spade!', side: 'spade', loot: 'comum' },
        ],
      } },
    { id: 'laminas', title: 'O corredor das lâminas', text: 'Lâminas antigas vão e voltam num corredor estreito.', options: [
      { id: 'passar', label: 'Passar correndo (Destreza)', attr: 'destreza',
        success: { text: 'Ninguém foi tocado. No fim do corredor, uma caixa de suprimentos.', loot: 'comum' },
        fail: { text: 'As lâminas pegaram de raspão.', damage: 0.2 } },
      { id: 'desarmar', label: 'Desarmar (Inteligência)', attr: 'inteligencia',
        success: { text: 'As lâminas pararam. Dá até para aproveitar o metal.', loot: 'comum' },
        fail: { text: 'O mecanismo disparou na cara do grupo.', damage: 0.15 } },
    ] },
  ],

  // [item, peso, mínimo, máximo]. Muito material de fabricação; equipamento pronto é raro.
  loot: {
    comum: { rolls: 2, table: [
      ['minerio_ferro', 22, 1, 3], ['carvao', 18, 1, 3], ['poeira_mana', 20, 1, 3], ['fibra', 12, 2, 4],
      ['erva_medicinal', 12, 1, 3], ['cogumelo', 9, 2, 4], ['barra_ferro', 5, 1, 1], ['osso_antigo', 14, 1, 2], ['cristal_arcano', 1, 1, 1],
    ] },
    raro: { rolls: 3, table: [
      ['poeira_mana', 18, 2, 4], ['barra_ferro', 14, 1, 2], ['osso_antigo', 14, 1, 2], ['cristal_arcano', 13, 1, 2], ['seiva_dourada', 12, 1, 1],
      ['perola_rio', 9, 1, 1], ['bola_fumaca', 8, 1, 1], ['varinha', 4, 1, 1], ['faca_paralisadora', 3, 1, 1],
      ['pedras_de_mago', 2, 1, 1], ['colar_reforco_magico', 1, 1, 1], ['aneis_aumento_magia', 1, 1, 1],
    ] },
    cristais: { rolls: 2, table: [['poeira_mana', 60, 2, 4], ['cristal_arcano', 40, 1, 2]] },
  },
};

const DUNGEONS = { ruinas: RUINAS };

const getDungeon = id => DUNGEONS[id] ?? null;

module.exports = { DUNGEONS, getDungeon };
