// Catálogo das masmorras. Uma masmorra nova é só um item a mais em DUNGEONS (mais as imagens em assets/dungeons/<id>/).
//
// O que cada uma tem (cada expedição sorteia só uma parte):
//   enemies  criaturas. `kind` diz a força (config.DUNGEON.ENEMY); `hp` e `dmg` ajustam em cima dela.
//            attacks: [{ name, range, power (× o golpe da criatura), cooldown, magic, applies, splash, push, lifesteal }]
//            summons: reforços que um chefe chama (viram invocações do motor de batalha)
//            grimoires: humanos sorteiam um grimório do servidor (dungeon/spells.js); `attacks` vira só o golpe de arma
//            size: 2 (grande, 2×2 casas no mapa) ou 3 (gigante, 3×3)
//            side: de que lado é ('diamante', 'spade', 'fera', 'guardiao'); elite e chefe vêm com ajudantes do mesmo lado
//   fights   combates comuns (lista de criaturas, repetida até completar o número de inimigos)
//   elites, bosses  ids de criaturas (o `drop` de um chefe é o item que só ele solta, um para cada explorador)
//   stages   o que pode aparecer atrás das portas em cada etapa antes do chefe
//   events   salas de escolha. Uma opção com `attr` é um teste: dá certo mais vezes quanto mais pontos o melhor do grupo tem.
//            `stranger`: alguém que pode ser aliado ou inimigo (`hostile` é a chance de ser inimigo); `weight` faz sair mais vezes
//            Resultados aceitam: text, damage, heal, drain/restore ({ mana, energy }), loot e `ambush` (uma luta, como `fights`, com `intro` e `loot` opcional)
//   loot     o que os baús dão: cada jogador sorteia o seu
//   theme    o que é exclusivo da masmorra: { common, trophy, gear } (guia no fim de cada uma; onde cada item cai: fontes.js)
//   power    ({ hp, hit }) deixa todas as criaturas mais fortes; bossLoot: qual tabela de loot é o baú do chefe (padrão 'raro')
//   drop     de um chefe: `dropChance` (padrão 1) é a chance de cada explorador receber o item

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
      { id: 'ofertar', label: 'Ofertar mana', success: { text: 'O altar bebeu a mana e se abriu.', loot: 'raro', drain: { mana: 0.3 } },
        betray: { chance: 0.3, text: 'O altar não se fechou: continuou puxando, e uma descarga veio junto.', damage: 0.18 } },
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
    { id: 'biblioteca', title: 'A biblioteca desabada', text: 'Estantes tombadas e livros espalhados. Algumas páginas ainda brilham com tinta de mana.', options: [
      { id: 'ler', label: 'Folhear os livros certos (Inteligência)', attr: 'inteligencia',
        success: { text: 'Entre as páginas, um mapa de esconderijos. Um deles ainda estava intacto.', loot: 'raro' },
        fail: { text: 'A tinta de mana estava solta: o pó subiu e sugou o fôlego do grupo.', drain: { mana: 0.15 } } },
      { id: 'fundo', label: 'Revirar o fundo escuro (Destreza)', attr: 'destreza',
        success: { text: 'No fundo, uma caixa de pesquisador ainda fechada.', loot: 'comum' },
        fail: { text: 'As estantes eram o ninho de algo que não gostou da visita.', ambush: { id: 'biblioteca_ninho', intro: 'Algo saiu de trás das estantes!', enemies: ['aranha', 'aranha', 'morcego'], loot: 'comum' } } },
      { id: 'levar', label: 'Levar as estantes inteiras', chance: 0.5,
        success: { text: 'Dentro de uma das estantes havia um fundo falso cheio de material.', loot: 'raro' },
        fail: { text: 'Carregar aquilo tudo cansou o grupo à toa.', drain: { energy: 0.2 } } },
      { id: 'deixar', label: 'Deixar para os ratos', success: { text: 'O grupo seguiu sem mexer em nada.' } },
    ] },
    { id: 'espelho', title: 'O espelho rachado', text: 'Um espelho de corpo inteiro, rachado ao meio, mostra o grupo um pouco diferente do que é.', options: [
      { id: 'tocar', label: 'Tocar o reflexo', chance: 0.5,
        success: { text: 'O reflexo sorriu e devolveu um pedaço de vigor ao grupo.', heal: 0.25, restore: { mana: 0.2 } },
        fail: { text: 'O reflexo puxou de volta: algo saiu do espelho.', ambush: { id: 'espelho_reflexo', intro: 'O reflexo ganhou corpo!', enemies: ['slime', 'slime', 'morcego'], loot: 'comum' } } },
      { id: 'quebrar', label: 'Quebrar o vidro (Força)', attr: 'forca',
        success: { text: 'Atrás do vidro havia um nicho com o que alguém escondeu.', loot: 'raro' },
        fail: { text: 'Os cacos voaram para todo lado.', damage: 0.12 } },
      { id: 'encarar', label: 'Encarar cada um por si (Resistência)', attr: 'resistencia', each: true,
        text: 'Cada um encarou o próprio reflexo até ele piscar primeiro.',
        success: { loot: 'comum' }, fail: { damage: 0.14 } },
      { id: 'cobrir', label: 'Cobrir o espelho e seguir', success: { text: 'Um pano velho resolveu o problema.' } },
    ] },
    { id: 'poco_moedas', title: 'O poço das moedas', text: 'Um poço raso, forrado de moedas antigas e pedidos que ninguém mais lembra.', options: [
      { id: 'jogar', label: 'Jogar mana na água', success: { text: 'A água brilhou, e o poço devolveu mais do que recebeu.', loot: 'raro', drain: { mana: 0.2 } },
        betray: { chance: 0.3, text: 'O poço devolveu a oferta em forma de pedras afiadas.', damage: 0.15 } },
      { id: 'descer', label: 'Descer pela corda (Destreza)', attr: 'destreza',
        success: { text: 'No fundo, entre as moedas, havia material de verdade.', loot: 'comum' },
        fail: { text: 'A corda estalou e o grupo caiu no fundo.', damage: 0.15 } },
      { id: 'beber', label: 'Beber um gole', chance: 0.5,
        success: { text: 'A água era limpa e muito fria. As feridas pararam de doer.', heal: 0.3 },
        fail: { text: 'A água estava parada há séculos.', damage: 0.12, drain: { energy: 0.15 } } },
      { id: 'ignorar', label: 'Passar reto', success: { text: 'Pedidos dos outros não são problema do grupo.' } },
    ] },
    { id: 'desertores', title: 'Os desertores', text: 'Três soldados de Diamond sentados ao redor de uma fogueira apagada. As armas estão no chão, e eles têm cara de fome.', options: [
      { id: 'dividir', label: 'Dividir comida com eles', success: { text: 'Eles comeram em silêncio e, em troca, mostraram onde esconderam suprimentos.', loot: 'comum' },
        betray: { chance: 0.35, text: 'Quando o grupo baixou a guarda, os "desertores" pegaram as armas de volta.', ambush: { intro: 'Era um golpe: os soldados atacam!', enemies: ['diamante_mercenario', 'diamante_atirador', 'diamante_soldado'] } } },
      { id: 'intimidar', label: 'Mandar que saiam (Força)', attr: 'forca',
        success: { text: 'Eles correram e deixaram para trás o que carregavam.', loot: 'comum' },
        fail: { text: 'Eles se levantaram, e não estavam tão desarmados assim.', ambush: { id: 'desertores_luta', intro: 'Os soldados aceitaram a briga!', enemies: ['diamante_soldado', 'diamante_mercenario'], loot: 'comum' } } },
      { id: 'negociar', label: 'Negociar uma passagem (Inteligência)', attr: 'inteligencia',
        success: { text: 'Em troca de uma promessa, eles contaram um atalho e deram um suprimento.', loot: 'raro' },
        fail: { text: 'A conversa azedou e custou tempo e fôlego ao grupo.', drain: { energy: 0.15 } } },
      { id: 'seguir', label: 'Seguir sem olhar', success: { text: 'Cada um com a sua guerra.' } },
    ] },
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
  // O que só existe aqui (além do `drop` dos chefes): `common` vem em todo baú e `trophy` é o troféu do chefe, um para cada explorador;
  // `gear`: os equipamentos com a cara dela (raros de achar prontos, quase sempre fabricados)
  theme: { common: 'osso_antigo', gear: ['espada_antiga', 'manto_sombras', 'capa_seda'] },
  loot: {
    comum: { rolls: 2, table: [
      ['minerio_ferro', 22, 1, 3], ['carvao', 18, 1, 3], ['poeira_mana', 20, 1, 3], ['fibra', 12, 2, 4],
      ['erva_medicinal', 12, 1, 3], ['cogumelo', 9, 2, 4], ['barra_ferro', 5, 1, 1], ['cristal_arcano', 2, 1, 1],
    ] },
    raro: { rolls: 3, table: [
      ['poeira_mana', 18, 2, 4], ['barra_ferro', 14, 1, 2], ['cristal_arcano', 14, 1, 2], ['seiva_dourada', 12, 1, 1],
      ['perola_rio', 9, 1, 1], ['bola_fumaca', 8, 1, 1], ['varinha', 1.5, 1, 1], ['faca_paralisadora', 0.5, 1, 1],
      ['espada_antiga', 0.5, 1, 1],
    ] },
    cristais: { rolls: 2, table: [
      ['poeira_mana', 60, 2, 4], ['cristal_arcano', 40, 1, 2],
    ] },
  },

};

// Gruta dos Cristais: nível 8, 5 salas antes do chefe, criaturas mais fortes (`power`) e tesouros mais raros.
// Mesmo molde das Ruínas, mas com cavaleiros, feras, escolhas e chefes próprios.
const CRISTAIS = {
  id: 'cristais',
  name: 'Gruta dos Cristais',
  emoji: '💠',
  minLevel: 8,
  power: { hp: 1.15, hit: 1.15 },
  bossLoot: 'tesouro',
  description: 'Uma caverna imensa onde a mana virou cristal. Mineradores, ladrões e cavaleiros de outros reinos disputam o veio, e algo bem maior dorme no fundo.',

  enemies: {
    // ---- Cavaleiros mágicos de Diamond ----
    diamante_minerador: { name: 'Minerador de Diamond', kind: 'combate', side: 'diamante', hp: 1.3, dmg: 1, speed: 0.2,
      grimoires: ['pedra', 'terra', 'aco'],
      attacks: [{ name: 'Picaretada', range: 1, power: 0.7 }] },
    diamante_lapidaria: { name: 'Lapidária de Diamond', kind: 'combate', side: 'diamante', hp: 0.7, dmg: 1, speed: 0.5,
      grimoires: ['luz', 'espelho', 'gelo'],
      attacks: [{ name: 'Golpe de Cinzel', range: 1, power: 0.7 }] },
    diamante_exploradora: { name: 'Exploradora de Diamond', kind: 'combate', side: 'diamante', hp: 0.8, dmg: 1, speed: 0.9,
      grimoires: ['corrente', 'vento', 'agua'],
      attacks: [{ name: 'Chicote de Corda', range: 1, power: 0.7 }] },
    diamante_sentinela: { name: 'Sentinela de Diamond', kind: 'combate', side: 'diamante', hp: 1.25, dmg: 0.95, speed: 0.3,
      grimoires: ['aco', 'mercurio', 'relampago'],
      attacks: [{ name: 'Lançada', range: 1, power: 0.7 }] },
    diamante_geomante: { name: 'Geomante de Diamond', kind: 'combate', side: 'diamante', hp: 0.9, dmg: 1, speed: 0.4,
      grimoires: ['areia', 'plantas', 'pedra'],
      attacks: [{ name: 'Cajadada de Geodo', range: 1, power: 0.7 }] },
    // ---- Cavaleiros mágicos de Spade ----
    spade_saqueador: { name: 'Saqueador de Spade', kind: 'combate', side: 'spade', hp: 0.85, dmg: 1.05, speed: 0.9,
      grimoires: ['corte', 'sangue', 'fumaca'],
      attacks: [{ name: 'Facada Rápida', range: 1, power: 0.7 }] },
    spade_ritualista: { name: 'Ritualista de Spade', kind: 'combate', side: 'spade', hp: 0.7, dmg: 1, speed: 0.4,
      grimoires: ['escuridao', 'veneno', 'sangue'],
      attacks: [{ name: 'Golpe de Osso', range: 1, power: 0.7 }] },
    spade_cacador: { name: 'Caçador de Tesouros de Spade', kind: 'combate', side: 'spade', hp: 0.8, dmg: 1.1, speed: 0.8,
      grimoires: ['fera', 'relampago', 'corte'],
      attacks: [{ name: 'Coronhada de Besta', range: 1, power: 0.7 }] },
    spade_bruxo: { name: 'Bruxo da Poeira de Spade', kind: 'combate', side: 'spade', hp: 0.75, dmg: 0.95, speed: 0.5,
      grimoires: ['nevoa', 'espaco', 'fumaca'],
      attacks: [{ name: 'Tapa de Cinzas', range: 1, power: 0.7 }] },
    spade_cultista: { name: 'Cultista de Spade', kind: 'combate', side: 'spade', hp: 1, dmg: 1.05, speed: 0.5,
      grimoires: ['sangue', 'escuridao', 'roseira'],
      attacks: [{ name: 'Punhal Ritual', range: 1, power: 0.7 }] },

    // ---- Elites humanos ----
    diamante_prisma: { name: 'Cavaleiro Prisma de Diamond', kind: 'elite', side: 'diamante', speed: 0.7,
      grimoires: ['luz', 'espelho', 'gelo'],
      attacks: [{ name: 'Estocada de Cristal', range: 1, power: 0.7 }] },
    diamante_forjador: { name: 'Forjador de Diamond', kind: 'elite', side: 'diamante', speed: 0.2,
      grimoires: ['aco', 'fogo', 'mercurio'],
      attacks: [{ name: 'Marretada Rubra', range: 1, power: 0.7 }] },
    diamante_arcanista: { name: 'Arcanista da Tempestade de Diamond', kind: 'elite', side: 'diamante', speed: 0.8,
      grimoires: ['relampago', 'vento', 'agua'],
      attacks: [{ name: 'Descarga de Mão', range: 1, power: 0.7 }] },
    spade_carniceiro: { name: 'Carniceiro de Spade', kind: 'elite', side: 'spade', speed: 0.3,
      grimoires: ['sangue', 'corte', 'fera'],
      attacks: [{ name: 'Cutelada', range: 1, power: 0.7 }] },
    spade_ilusionista: { name: 'Ilusionista de Spade', kind: 'elite', side: 'spade', speed: 0.8,
      grimoires: ['espelho', 'escuridao', 'espaco'],
      attacks: [{ name: 'Carta Afiada', range: 1, power: 0.7 }] },
    spade_envenenadora: { name: 'Envenenadora de Spade', kind: 'elite', side: 'spade', speed: 0.7,
      grimoires: ['veneno', 'nevoa', 'roseira'],
      attacks: [{ name: 'Seringa Negra', range: 1, power: 0.7 }] },

    // ---- Chefes humanos ----
    diamante_duquesa: { name: 'Duquesa dos Cristais de Diamond', kind: 'boss', side: 'diamante', drop: 'mithril', dropChance: 0.6, speed: 0.7,
      intro: 'Cacos de cristal flutuam ao redor de uma mulher de coroa azul-gelo. Ela estava ali havia dias, dando ordens a mineradores que já nem respiram.',
      grimoires: ['gelo', 'luz', 'espelho', 'pedra'],
      attacks: [{ name: 'Leque de Cristal', range: 1, power: 0.7 }],
      summons: { name: 'Cristais Vivos', label: 'Cristal', icon: 'diamante_lapidaria', count: 2, cooldown: 6, hp: 0.22, dmg: 0.4, text: 'estalou o leque e os cristais ganharam corpo' } },
    diamante_capitao_mor: { name: 'Capitão-Mor das Minas de Diamond', kind: 'boss', side: 'diamante', drop: 'mithril', dropChance: 0.6, speed: 0.3,
      intro: 'A picareta-alabarda arrasta uma fileira de faíscas pela pedra. O veterano cheio de cicatrizes sorri: aquele veio é dele há trinta anos.',
      grimoires: ['aco', 'terra', 'relampago', 'pedra'],
      attacks: [{ name: 'Golpe de Alabarda', range: 1, power: 0.7 }],
      summons: { name: 'Turma da Mina', label: 'Minerador', icon: 'diamante_minerador', count: 2, cooldown: 6, hp: 0.25, dmg: 0.4, text: 'soprou o apito e a turma da mina chegou' } },
    spade_sacerdote: { name: 'Sumo-Sacerdote de Spade', kind: 'boss', side: 'spade', drop: 'mithril', dropChance: 0.6, speed: 0.5,
      intro: 'Velas de chama roxa surgem em volta de cada cristal. Um velho de chifres bem altos lê em voz baixa um grimório que flutua sozinho.',
      grimoires: ['escuridao', 'sangue', 'veneno', 'roseira'],
      attacks: [{ name: 'Cajado de Ossos', range: 1, power: 0.7 }],
      summons: { name: 'Fiéis do Culto', label: 'Fiel', icon: 'spade_cultista', count: 2, cooldown: 6, hp: 0.22, dmg: 0.4, text: 'ergueu o grimório e os fiéis saíram da sombra' } },
    spade_rei_ladroes: { name: 'Rei dos Ladrões de Spade', kind: 'boss', side: 'spade', drop: 'mithril', dropChance: 0.6, speed: 1,
      intro: 'Uma risada ecoa por toda a gruta. De cima de uma pilha de joias roubadas, um homem de chapéu de pena roxa faz uma reverência exagerada.',
      grimoires: ['corte', 'fumaca', 'espaco', 'relampago'],
      attacks: [{ name: 'Adagas Gêmeas', range: 1, power: 0.7 }],
      summons: { name: 'Bando do Rei', label: 'Ladrão', icon: 'spade_saqueador', count: 2, cooldown: 6, hp: 0.2, dmg: 0.4, text: 'assobiou e o bando saiu dos buracos' } },

    // ---- Feras e guardiões da gruta ----
    escaravelho: { name: 'Escaravelho de Cristal', kind: 'combate', side: 'fera', hp: 1.3, dmg: 0.85, speed: 0.2,
      attacks: [
        { name: 'Mandíbulas', range: 1, power: 1 },
        { name: 'Investida Cristalina', range: 3, power: 0.9, cooldown: 3, push: 1 },
      ] },
    lagarto: { name: 'Lagarto Prismático', kind: 'combate', side: 'fera', hp: 0.8, dmg: 1, speed: 0.8,
      attacks: [
        { name: 'Mordida', range: 1, power: 1 },
        { name: 'Raio Prismático', range: 4, power: 0.8, magic: true, cooldown: 3, applies: [{ effect: 'cegueira', turns: 1, chance: 0.5 }] },
      ] },
    mariposa: { name: 'Mariposa Lunar', kind: 'combate', side: 'fera', hp: 0.6, dmg: 0.9, speed: 1,
      attacks: [
        { name: 'Asas Cortantes', range: 1, power: 1 },
        { name: 'Pó Lunar', range: 3, power: 0.6, magic: true, cooldown: 3, applies: [{ effect: 'sonolento', turns: 1, chance: 0.4 }] },
      ] },
    fungo: { name: 'Fungo Cantante', kind: 'combate', side: 'fera', hp: 1.1, dmg: 0.8, speed: 0.1,
      attacks: [
        { name: 'Chicote de Micélio', range: 2, power: 1 },
        { name: 'Esporos Cantantes', range: 3, power: 0.5, magic: true, cooldown: 2, applies: [venom] },
      ] },
    verme: { name: 'Verme das Profundezas', kind: 'combate', side: 'fera', hp: 1.2, dmg: 1, speed: 0.3,
      attacks: [
        { name: 'Mordida Ácida', range: 1, power: 1, applies: [bleed] },
        { name: 'Cuspe de Ácido', range: 3, power: 0.8, cooldown: 3, applies: [{ effect: 'lentidao', turns: 1, chance: 0.5 }] },
      ] },
    sentinela_ametista: { name: 'Sentinela de Ametista', kind: 'elite', side: 'guardiao', speed: 0.4,
      attacks: [
        { name: 'Espadão de Cristal', range: 1, power: 1.1, push: 1 },
        { name: 'Raio de Ametista', range: 4, power: 0.9, magic: true, cooldown: 3, splash: { radius: 1, share: 0.5 } },
      ] },
    basilisco: { name: 'Basilisco de Quartzo', kind: 'elite', side: 'fera', speed: 0.7,
      attacks: [
        { name: 'Olhar de Pedra', range: 4, power: 0.6, magic: true, cooldown: 4, applies: [{ effect: 'preso', turns: 1 }] },
        { name: 'Presas', range: 1, power: 1, applies: [{ effect: 'envenenado', turns: 2, chance: 0.5 }] },
        { name: 'Chicote de Cauda', range: 2, power: 0.9, push: 1 },
      ] },

    // ---- Chefes monstros ----
    serpente_prismatica: { name: 'Serpente Prismática', kind: 'boss', side: 'fera', drop: 'mithril', dropChance: 0.6, speed: 0.7,
      intro: 'Cada escama reflete o grupo inteiro, mil vezes. Do meio dos cristais, uma serpente do tamanho de um corredor ergue a cabeça e abre as mandíbulas, já brilhando.',
      attacks: [
        { name: 'Feixe Prismático', range: 5, power: 1, magic: true, cooldown: 3, splash: { radius: 1, share: 0.6 }, applies: [{ effect: 'cegueira', turns: 1, chance: 0.5 }] },
        { name: 'Abraço de Cristal', range: 2, power: 0.9, cooldown: 4, applies: [{ effect: 'preso', turns: 1 }] },
        { name: 'Presas Vítreas', range: 1, power: 1.1, applies: [bleed] },
      ] },
    golem_geodo: { name: 'Golem de Geodo', kind: 'boss', side: 'guardiao', drop: 'nucleo_arcano', dropChance: 0.4, speed: 0.2,
      intro: 'O que parecia uma parede se fende ao meio. Lá dentro, um coração de ametista bate no ritmo de passos enormes.',
      attacks: [
        { name: 'Marreta de Geodo', range: 1, power: 1.2, push: 1 },
        { name: 'Chuva de Cacos', range: 4, power: 0.9, cooldown: 3, splash: { radius: 2, share: 0.6 } },
        { name: 'Pulso de Ametista', range: 3, power: 0.9, magic: true, cooldown: 4, applies: [{ effect: 'lentidao', turns: 2 }] },
      ],
      summons: { name: 'Fragmentos do Geodo', label: 'Fragmento', icon: 'escaravelho', count: 2, cooldown: 6, hp: 0.22, dmg: 0.4, text: 'rachou o próprio corpo e os fragmentos andaram' } },
    dragao_cristal: { name: 'Dragão de Cristal', kind: 'boss', side: 'fera', drop: 'nucleo_arcano', dropChance: 0.7, speed: 0.6, hp: 1.15, dmg: 1.1,
      intro: 'O ar fica gelado. No fundo da gruta, o que parecia um monte de cristais respira e se desdobra em asas. O dragão abre um olho, e a gruta inteira treme.',
      attacks: [
        { name: 'Sopro Glacial', range: 5, power: 1.1, magic: true, cooldown: 3, splash: { radius: 2, share: 0.6 }, applies: [{ effect: 'congelado', turns: 1, chance: 0.4 }] },
        { name: 'Cauda de Cristal', range: 2, power: 1, push: 2 },
        { name: 'Garras', range: 1, power: 1.2, applies: [bleed] },
      ] },

    // O baú que é um monstro (o id continua `mimico`: é a força e o XP dele em config.DUNGEON)
    mimico: { name: 'Baú Cristalino Devorador', kind: 'mimico', side: 'fera', speed: 0.5,
      attacks: [
        { name: 'Língua de Ametista', range: 3, power: 0.7, cooldown: 3, applies: [{ effect: 'preso', turns: 1 }] },
        { name: 'Cuspe de Cacos', range: 2, power: 0.9, cooldown: 4, splash: { radius: 1, share: 0.5 } },
        { name: 'Mordida do Baú', range: 1, power: 1.2 },
      ] },
  },

  fights: [
    { id: 'minerio', text: 'Marretas ecoam: mineradores de Diamond cavam o veio e não gostam de ser interrompidos.', side: 'diamante' },
    { id: 'acampamento_diamante', text: 'Uma fogueira e armaduras brancas: um esquadrão de Diamond descansava ali.', side: 'diamante' },
    { id: 'lapidacao', text: 'Uma disputa de feitiços ilumina a sala: magos de Diamond brigam por um geodo.', side: 'diamante' },
    { id: 'contrabando', text: 'Sacos cheios de cristal e olhares tortos: saqueadores de Spade.', side: 'spade' },
    { id: 'ritual_cristal', text: 'Um círculo de sangue envolve um cristal: Spade, no meio de um ritual.', side: 'spade' },
    { id: 'tocaia_spade', text: 'Passos leves demais. Uma tocaia de Spade fecha a saída.', side: 'spade' },
    { id: 'colonia', text: 'O chão vibra com patas de pedra.', enemies: ['escaravelho', 'escaravelho', 'lagarto'] },
    { id: 'lago', text: 'A água azul se acende, e algo se mexe dentro dela.', enemies: ['lagarto', 'mariposa', 'mariposa'] },
    { id: 'esporos', text: 'Esporos flutuam no ar e uma melodia estranha começa.', enemies: ['fungo', 'fungo', 'verme'] },
    { id: 'tuneis', text: 'O teto do túnel racha: tem algo cavando.', enemies: ['verme', 'escaravelho', 'verme'] },
    { id: 'disputa', text: 'Diamond e Spade se atracavam por um veio, e uma fera já tinha se metido. Agora todos olham para o grupo.', enemies: ['diamante_minerador', 'spade_saqueador', 'escaravelho'] },
    { id: 'tres_lados', text: 'Um cavaleiro de cada reino e um monstro no meio: a mesa estava servida para três.', enemies: ['diamante_exploradora', 'spade_cultista', 'lagarto'] },
  ],
  elites: ['diamante_prisma', 'diamante_forjador', 'diamante_arcanista', 'spade_carniceiro', 'spade_ilusionista', 'spade_envenenadora', 'sentinela_ametista', 'basilisco'],
  bosses: [
    'diamante_duquesa', 'diamante_capitao_mor', 'spade_sacerdote', 'spade_rei_ladroes',
    'serpente_prismatica', 'serpente_prismatica', 'golem_geodo', 'golem_geodo', 'dragao_cristal',
  ],

  // 5 salas, com menos descansos e mais elites do que nas Ruínas
  stages: [
    ['combate', 'combate'],
    ['combate', 'evento', 'bau'],
    ['combate', 'elite', 'evento'],
    ['elite', 'bau', 'evento'],
    ['combate', 'elite', 'descanso'],
  ],

  hints: {
    combate: ['Marteladas ecoam ao longe.', 'Pegadas de bota na poeira de cristal.', 'Clarões de feitiço atrás da curva.', 'Cascas vazias e rastros de gosma no chão.'],
    elite: ['O cristal da entrada está rachado de dentro para fora.', 'Uma mana pesada faz tudo tremer.', 'Armaduras amassadas empilhadas na porta.'],
    bau: ['Um brilho dourado entre os cristais.', 'Uma velha oficina de mineiros.', 'Moedas e picaretas espalhadas.'],
    evento: ['Água pingando e um cântico distante.', 'Trilhos antigos descem para o escuro.', 'Uma névoa azul escapa pela fresta.'],
    descanso: ['Cogumelos luminosos e um riacho calmo.', 'Uma fonte quente e silêncio.'],
  },

  events: [
    { id: 'eco', title: 'A estalactite do eco', text: 'Cada passo ecoa pela galeria, e uma estalactite enorme de cristal pende sobre o caminho, trincada.', options: [
      { id: 'silencio', label: 'Atravessar em silêncio (Destreza)', attr: 'destreza',
        success: { text: 'Pé ante pé, o grupo passou. Do outro lado, uma bolsa de mineiro esquecida.', loot: 'comum' },
        fail: { text: 'Um passo em falso, um eco enorme e a gruta inteira acordou.', ambush: { id: 'eco_colonia', intro: 'A colônia acordou com o barulho!', enemies: ['escaravelho', 'lagarto', 'escaravelho'], loot: 'comum' } } },
      { id: 'quebrar', label: 'Derrubar a estalactite (Força)', attr: 'forca',
        success: { text: 'O cristal despencou e abriu um veio brilhante no chão.', loot: 'cristais' },
        fail: { text: 'Um pedaço caiu torto, em cima do grupo.', damage: 0.15 } },
      { id: 'volta', label: 'Dar a volta', success: { text: 'O desvio foi longo e cansou todo mundo.', drain: { energy: 0.12 } } },
    ] },
    { id: 'lago', title: 'O lago de mana', text: 'Um lago de água leitosa brilha em azul, e o ar em volta é doce de tanta mana solta.', options: [
      { id: 'beber', label: 'Beber a água', chance: 0.55,
        success: { text: 'A mana desceu pela garganta como mel. O grupo se sentiu renovado.', restore: { mana: 0.4 }, heal: 0.1 },
        fail: { text: 'A água estava pesada demais: o grupo passou mal.', damage: 0.1, drain: { mana: 0.15 } } },
      { id: 'mergulhar', label: 'Mergulhar no fundo (Resistência)', attr: 'resistencia',
        success: { text: 'No fundo gelado, entre os ossos de alguém, havia um nicho cheio de coisas.', loot: 'raro' },
        fail: { text: 'A água gelada travou os músculos. O grupo voltou à tona sem nada.', damage: 0.15 } },
      { id: 'seguir', label: 'Contornar o lago', success: { text: 'Nem toda água brilhante é amiga.' } },
    ] },
    { id: 'geodo', title: 'O geodo gigante', text: 'Um geodo do tamanho de uma carroça pulsa no meio da sala, rachado, soltando faíscas de mana.', options: [
      { id: 'abrir', label: 'Abrir à força (Força)', attr: 'forca',
        success: { text: 'O geodo se abriu inteiro. Dentro, um jardim de ametistas.', loot: 'raro' },
        fail: { text: 'O geodo explodiu na cara do grupo.', damage: 0.18 } },
      { id: 'absorver', label: 'Absorver a mana dele (Inteligência)', attr: 'inteligencia',
        success: { text: 'A mana fluiu em silêncio para o grupo, e o geodo apagou.', restore: { mana: 0.5 } },
        fail: { text: 'O fluxo virou do avesso e puxou mana de quem tentou.', drain: { mana: 0.2 } } },
      { id: 'ignorar', label: 'Deixar quieto', success: { text: 'Geodo pulsando nunca é boa notícia.' } },
    ] },
    { id: 'trilhos', title: 'O vagonete da mina', text: 'Um vagonete velho espera nos trilhos, no topo de uma ladeira que desce para o escuro.', options: [
      { id: 'embarcar', label: 'Embarcar e descer (Destreza)', attr: 'destreza',
        success: { text: 'O vagonete voou, fez uma curva impossível e parou num depósito cheio de cristais.', loot: 'cristais' },
        fail: { text: 'O vagonete descarrilou no meio da descida.', damage: 0.2 } },
      { id: 'revistar', label: 'Revistar o vagonete (Inteligência)', attr: 'inteligencia',
        success: { text: 'Num fundo falso, as economias de um mineiro.', loot: 'comum' },
        fail: { text: 'Só ferrugem e uma gaita sem som.' } },
      { id: 'andar', label: 'Descer a pé', success: { text: 'Mais devagar, mas inteiro.', drain: { energy: 0.08 } } },
    ] },
    { id: 'cogumelos', title: 'O jardim cantante', text: 'Cogumelos enormes brilham em verde e rosa e murmuram uma melodia suave que dá sono.', options: [
      { id: 'comer', label: 'Provar um cogumelo', chance: 0.5,
        success: { text: 'Doce, quente, e as feridas fecharam sozinhas.', heal: 0.25 },
        fail: { text: 'O gosto era de ferro, e o chão começou a girar.', damage: 0.1 } },
      { id: 'colher', label: 'Colher com cuidado (Inteligência)', attr: 'inteligencia',
        success: { text: 'O grupo escolheu só os bons e saiu com a bolsa cheia de ervas.', loot: 'comum' },
        fail: { text: 'Uma nuvem de esporos explodiu na cara do grupo.', damage: 0.1 } },
      { id: 'passar', label: 'Passar tampando os ouvidos', success: { text: 'A melodia ficou para trás.' } },
    ] },
    { id: 'sobrevivente', title: 'O sobrevivente da lanterna', weight: 2,
      text: 'Alguém encolhido contra a parede levanta uma lanterna fraca e pede ajuda. O capuz esconde o rosto e o emblema.',
      stranger: {
        hostile: 0.5,
        help: 'Ajudar', leave: 'Seguir viagem',
        left: 'O grupo não quis arriscar e passou direto.',
        friend: [
          { text: '🍀 Era um cavaleiro do **Reino de Clover** que se perdeu da missão! Em agradecimento, abriu a mochila e dividiu o que achou na gruta.', loot: 'raro' },
          { text: '🍀 Era um cavaleiro do **Reino de Clover** com magia de cura. Ele devolveu o fôlego ao grupo antes de seguir caminho.', heal: 0.25, restore: { mana: 0.25 } },
        ],
        foe: [
          { id: 'iscas_diamante', text: '💎 A lanterna caiu e o capuz também: era uma **isca de Diamond**, e o esquadrão estava escondido atrás dos cristais!', intro: 'Era uma emboscada de Diamond!', side: 'diamante', loot: 'raro' },
          { id: 'iscas_spade', text: '♠️ O capuz caiu e mostrou uma máscara de Spade. **Era uma isca!**', intro: 'Era uma emboscada de Spade!', side: 'spade', loot: 'raro' },
        ],
      } },
    { id: 'ressonante', title: 'O cristal que grita', text: 'Um cristal gigante vibra em uma nota que dói nos dentes. Os cristais em volta tremem junto, e dá para sentir a mana vazando.', options: [
      { id: 'quebrar', label: 'Quebrar o núcleo (Armas Brancas)', attr: 'armasBrancas',
        success: { text: 'O golpe foi limpo, o grito parou e o núcleo caiu inteiro.', loot: 'raro' },
        fail: { text: 'O golpe estilhaçou o cristal, e os cacos acordaram quem dormia por perto.', damage: 0.08, ambush: { id: 'ressonante_estilhacos', intro: 'O grito acordou a gruta!', enemies: ['mariposa', 'lagarto', 'verme'], loot: 'comum' } } },
      { id: 'afinar', label: 'Afinar o cristal (Inteligência)', attr: 'inteligencia',
        success: { text: 'A nota subiu, suavizou e virou uma canção. O cristal cedeu mana ao grupo.', restore: { mana: 0.35, energy: 0.25 } },
        fail: { text: 'A nota desafinou de vez e o grupo ficou zonzo.', drain: { energy: 0.2 } } },
      { id: 'seguir', label: 'Tampar os ouvidos e seguir', success: { text: 'O zumbido acompanhou o grupo por um bom tempo.' } },
    ] },
    { id: 'veio_vivo', title: 'O veio que respira', text: 'Um veio de cristal pulsa na parede como se respirasse. Cada pulso lança uma luz fraca pelo corredor.', options: [
      { id: 'sincronizar', label: 'Cortar no ritmo (Destreza)', attr: 'destreza',
        success: { text: 'Um corte limpo no intervalo da pulsação soltou um cristal inteiro.', loot: 'cristais' },
        fail: { text: 'O veio contraiu e cuspiu estilhaços.', damage: 0.14 } },
      { id: 'forcar', label: 'Arrancar de uma vez (Força)', attr: 'forca',
        success: { text: 'O veio gritou, mas cedeu, e o grupo saiu carregado.', loot: 'raro' },
        fail: { text: 'O veio gritou, e a gruta respondeu.', ambush: { id: 'veio_colonia', intro: 'A gruta acordou com o grito!', enemies: ['escaravelho', 'verme', 'escaravelho'], loot: 'comum' } } },
      { id: 'alimentar', label: 'Alimentar com mana', success: { text: 'O veio bebeu a mana e soltou um cristal de presente.', loot: 'cristais', drain: { mana: 0.2 } },
        betray: { chance: 0.25, text: 'O veio bebeu demais e deu um choque de volta.', damage: 0.15 } },
      { id: 'deixar', label: 'Deixar respirando', success: { text: 'O grupo passou devagar, de lado.' } },
    ] },
    { id: 'geada', title: 'A câmara de geada', text: 'Uma câmara onde o ar é gelo puro. Do outro lado, uma mochila de mineiro congelada no chão.', options: [
      { id: 'correr', label: 'Cada um corre (Resistência)', attr: 'resistencia', each: true,
        text: 'Um de cada vez, o grupo atravessou a câmara. Quem chegou inteiro tirou algo da mochila.',
        success: { loot: 'comum' }, fail: { damage: 0.18 } },
      { id: 'derreter', label: 'Derreter o caminho (Inteligência)', attr: 'inteligencia',
        success: { text: 'Uma runa de calor abriu uma passagem e soltou o que estava preso no gelo.', loot: 'raro' },
        fail: { text: 'A runa explodiu e deixou todo mundo tremendo.', drain: { mana: 0.15, energy: 0.1 } } },
      { id: 'volta', label: 'Procurar outro caminho', success: { text: 'O desvio foi longo e frio.', drain: { energy: 0.12 } } },
    ] },
    { id: 'mineiros', title: 'Mineiros soterrados', text: 'Um desabamento fechou a galeria. Pelo vão, dá para ouvir batidas ritmadas: tem gente viva do outro lado.', options: [
      { id: 'cavar', label: 'Cavar até abrir (Força)', attr: 'forca',
        success: { text: 'Os mineiros saíram tossindo e agradeceram com o que tinham nos bolsos.', loot: 'comum', heal: 0.15 },
        fail: { text: 'A pedra cedeu para o lado errado.', damage: 0.15 } },
      { id: 'escorar', label: 'Escorar o teto antes (Inteligência)', attr: 'inteligencia',
        success: { text: 'Com a galeria segura, o resgate foi tranquilo, e a gratidão foi generosa.', loot: 'raro' },
        fail: { text: 'O cálculo estava errado, e o teto desceu mais um pouco.', damage: 0.1, drain: { energy: 0.1 } } },
      { id: 'chamar', label: 'Chamar os mineiros de volta', success: { text: 'Eles pararam de bater e saíram sozinhos, mas não parecem muito felizes.', loot: 'comum' },
        betray: { chance: 0.3, text: 'Os "mineiros" eram saqueadores usando o desabamento como isca.', ambush: { intro: 'Era uma isca de Spade!', enemies: ['spade_saqueador', 'spade_cacador', 'spade_saqueador'] } } },
      { id: 'seguir', label: 'Não dá tempo', success: { text: 'As batidas ficaram para trás, mais fracas a cada passo.' } },
    ] },
    { id: 'balanca', title: 'A balança de cristais', text: 'Uma balança de pedra com dois pratos. Em um deles, um cristal brilhante. O outro está vazio e parece esperar algo.', options: [
      { id: 'mana', label: 'Pôr mana no prato', success: { text: 'A balança pesou a oferta e abriu o tesouro do outro lado.', loot: 'raro', drain: { mana: 0.25 } } },
      { id: 'vida', label: 'Pôr sangue no prato', success: { text: 'A balança aceitou o sangue e abriu um nicho mais rico.', loot: 'tesouro', damage: 0.22 },
        betray: { chance: 0.3, text: 'A balança tombou para o lado errado e cobrou mais.', damage: 0.15 } },
      { id: 'trocar', label: 'Trocar o cristal pelo seu peso (Inteligência)', attr: 'inteligencia',
        success: { text: 'O grupo achou o contrapeso exato, e a balança entregou os dois.', loot: 'raro' },
        fail: { text: 'A balança travou e chiou um alarme antigo.', drain: { energy: 0.15 } } },
      { id: 'nao', label: 'Não mexer', success: { text: 'Uma balança quieta também diz algo.' } },
    ] },
    { id: 'tres_cristais', title: 'Os três cristais', text: 'Num altar, três cristais brotam lado a lado: um vermelho, um azul e um verde. Uma inscrição gasta diz que só um deles é verdadeiro.', options: [
      { id: 'vermelho', label: 'Tocar o vermelho', chance: 0.34,
        success: { text: 'O cristal vermelho se partiu em luz. O altar se abriu e entregou o tesouro.', loot: 'raro' },
        fail: { text: 'O vermelho era falso. Uma onda de calor varreu o altar.', damage: 0.15 } },
      { id: 'azul', label: 'Tocar o azul', chance: 0.34,
        success: { text: 'O cristal azul se partiu em luz. O altar se abriu e entregou o tesouro.', loot: 'raro' },
        fail: { text: 'O azul era falso. Uma rajada de gelo cortou o ar.', damage: 0.15 } },
      { id: 'verde', label: 'Tocar o verde', chance: 0.34,
        success: { text: 'O cristal verde se partiu em luz. O altar se abriu e entregou o tesouro.', loot: 'raro' },
        fail: { text: 'O verde era falso. Um gás doce e pesado saiu do altar.', damage: 0.1, drain: { mana: 0.15 } } },
      { id: 'nenhum', label: 'Não tocar em nada', success: { text: 'Quem desconfia de altar costuma viver mais.' } },
    ] },
  ],

  // [item, peso, mínimo, máximo]. Mais material e equipamento do que nas Ruínas, e uma chance de peça épica.
  // O que só existe aqui (além do `drop` dos chefes): `common` vem em todo baú e `trophy` é o troféu do chefe, um para cada explorador;
  // `gear`: os equipamentos com a cara dela (raros de achar prontos, quase sempre fabricados)
  theme: { common: 'lasca_prismatica', trophy: 'coracao_geodo', gear: ['bracelete_prismatico', 'varinha_prismatica', 'sifao_magico'] },
  loot: {
    comum: { rolls: 2, table: [
      ['poeira_mana', 22, 2, 4], ['cristal_arcano', 20, 1, 2], ['minerio_ferro', 16, 1, 3], ['barra_ferro', 12, 1, 2],
      ['cogumelo', 8, 2, 4], ['erva_medicinal', 8, 1, 3], ['carvao', 8, 1, 3], ['cristal_lapidado', 5, 1, 1],
      ['pocao_vida', 3, 1, 1], ['pocao_mana', 3, 1, 1],
    ] },
    raro: { rolls: 3, table: [
      ['cristal_arcano', 18, 2, 3], ['poeira_mana', 14, 2, 5], ['cristal_lapidado', 13, 1, 2], ['barra_ferro', 10, 1, 2],
      ['seiva_dourada', 8, 1, 1], ['perola_rio', 8, 1, 1], ['broche_magico', 5, 1, 1], ['mithril', 4, 1, 1],
      ['pedras_de_mago', 0.5, 1, 1], ['colar_reforco_magico', 0.5, 1, 1], ['aneis_aumento_magia', 0.5, 1, 1],
      ['bracelete_prismatico', 0.5, 1, 1], ['nucleo_arcano', 2, 1, 1],
    ] },
    cristais: { rolls: 2, table: [
      ['poeira_mana', 40, 3, 5], ['cristal_arcano', 40, 2, 3], ['cristal_lapidado', 20, 1, 2],
    ] },
    tesouro: { rolls: 4, table: [
      ['cristal_lapidado', 26, 2, 3], ['mithril', 18, 1, 2], ['nucleo_arcano', 9, 1, 1], ['cristal_arcano', 14, 3, 5],
      ['broche_magico', 8, 1, 1], ['pedras_de_mago', 0.5, 1, 1], ['cajado_magico', 1, 1, 1], ['propriedades_especiais', 4, 1, 1],
      ['bracelete_prismatico', 0.5, 1, 1],
      ['essencia_estelar', 1, 1, 1],
    ] },
  },

};

const DUNGEONS = { ruinas: RUINAS, cristais: CRISTAIS, abismo: require('./abismo'), catacumbas: require('./catacumbas'), santuario: require('./santuario') };

const getDungeon = id => DUNGEONS[id] ?? null;

module.exports = { DUNGEONS, getDungeon };
