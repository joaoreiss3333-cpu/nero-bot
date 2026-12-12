// Catálogo das masmorras. Uma masmorra nova é só um item a mais em DUNGEONS (mais as imagens em assets/dungeons/<id>/).
//
// O que cada uma tem (cada expedição sorteia só uma parte):
//   enemies  criaturas. `kind` diz a força (config.DUNGEON.ENEMY); `hp` e `dmg` ajustam em cima dela.
//            attacks: [{ name, range, power (× o golpe da criatura), cooldown, magic, applies, splash, push, lifesteal }]
//            summons: reforços que um chefe chama (viram invocações do motor de batalha)
//   fights   combates comuns (lista de criaturas, repetida até completar o número de inimigos)
//   elites, bosses  ids de criaturas (o `drop` de um chefe é o item que só ele solta, um para cada explorador)
//   stages   o que pode aparecer atrás das portas em cada etapa antes do chefe
//   events   salas de escolha. Uma opção com `attr` é um teste: dá certo mais vezes quanto mais pontos o melhor do grupo tem.
//   loot     o que os baús dão: cada jogador sorteia o seu

const venom = { effect: 'envenenado', turns: 2, chance: 0.4 };
const bleed = { effect: 'sangramento', turns: 2, chance: 0.25 };

const RUINAS = {
  id: 'ruinas',
  name: 'Ruínas Esquecidas',
  emoji: '🏛️',
  minLevel: 3,
  description: 'Um templo engolido pela terra. Os corredores mudam de um dia para o outro, e o que dorme lá embaixo também.',

  enemies: {
    morcego: { name: 'Morcego das Cavernas', kind: 'combate', hp: 0.75, dmg: 0.9, speed: 1,
      attacks: [{ name: 'Mordida Sugadora', range: 1, power: 1, lifesteal: 0.3 }] },
    slime: { name: 'Slime de Mana', kind: 'combate', hp: 1.25, dmg: 0.8, speed: 0.2,
      attacks: [
        { name: 'Pancada Gosmenta', range: 1, power: 1 },
        { name: 'Cuspe de Mana', range: 3, power: 0.8, magic: true, cooldown: 3, applies: [{ effect: 'lentidao', turns: 1, chance: 0.5 }] },
      ] },
    esqueleto: { name: 'Esqueleto Guerreiro', kind: 'combate', hp: 1, dmg: 1.1, speed: 0.4,
      attacks: [{ name: 'Golpe de Espada', range: 1, power: 1, applies: [bleed] }] },
    arqueiro: { name: 'Esqueleto Arqueiro', kind: 'combate', hp: 0.7, dmg: 0.9, speed: 0.6,
      attacks: [{ name: 'Flecha de Osso', range: 4, power: 1 }] },
    aranha: { name: 'Aranha da Cripta', kind: 'combate', hp: 0.85, dmg: 0.9, speed: 0.7,
      attacks: [
        { name: 'Picada', range: 1, power: 1, applies: [venom] },
        { name: 'Teia', range: 3, power: 0.4, cooldown: 4, applies: [{ effect: 'preso', turns: 1 }] },
      ] },

    mimico: { name: 'Mímico', kind: 'mimico', speed: 0.5,
      attacks: [
        { name: 'Língua Pegajosa', range: 2, power: 0.8, cooldown: 3, applies: [{ effect: 'lentidao', turns: 2 }] },
        { name: 'Mordida do Baú', range: 1, power: 1.2 },
      ] },

    cavaleiro: { name: 'Cavaleiro Oco', kind: 'elite', speed: 0.4,
      attacks: [
        { name: 'Giro da Montante', range: 1, power: 1.2, cooldown: 3, splash: { radius: 1, share: 0.6 } },
        { name: 'Montante', range: 1, power: 1, applies: [bleed] },
      ] },
    gargula: { name: 'Gárgula de Pedra', kind: 'elite', speed: 0.8,
      attacks: [
        { name: 'Rasante', range: 3, power: 1.1, cooldown: 3, push: 1 },
        { name: 'Garras', range: 1, power: 1 },
      ] },

    aranha_rainha: { name: 'Aranha Rainha', kind: 'boss', drop: 'seda_aranha', speed: 0.6,
      intro: 'Fios grossos como cordas cobrem o salão. Do teto, algo enorme desce devagar.',
      attacks: [
        { name: 'Chuva de Teias', range: 4, power: 0.8, cooldown: 4, applies: [{ effect: 'preso', turns: 1 }], splash: { radius: 1, share: 0.5 } },
        { name: 'Presas da Rainha', range: 1, power: 1, applies: [{ effect: 'envenenado', turns: 2, chance: 0.6 }] },
        { name: 'Ferrão', range: 3, power: 0.8 },
      ],
      summons: { name: 'Ninhada', label: 'Filhote', icon: 'aranha', count: 2, cooldown: 6, hp: 0.2, dmg: 0.35, text: 'rompeu os casulos e os filhotes saíram' } },
    necromante: { name: 'Necromante das Ruínas', kind: 'boss', drop: 'tinta_sombria', speed: 0.7,
      intro: 'Velas verdes se acendem sozinhas. Um mago encapuzado abre um grimório sem trevo nenhum na capa.',
      attacks: [
        { name: 'Véu Sombrio', range: 4, power: 0.9, magic: true, cooldown: 4, applies: [{ effect: 'escuridao', turns: 2 }] },
        { name: 'Orbe Sombrio', range: 5, power: 1, magic: true },
      ],
      summons: { name: 'Erguer os Mortos', label: 'Morto-vivo', icon: 'esqueleto', count: 2, cooldown: 6, hp: 0.25, dmg: 0.4, text: 'ergueu os mortos do chão' } },
    colosso: { name: 'Colosso das Ruínas', kind: 'boss', drop: 'coracao_colosso', speed: 0.2,
      intro: 'As pedras do salão se arrastam sozinhas e se empilham até ganhar olhos.',
      attacks: [
        { name: 'Terremoto', range: 2, power: 1.2, cooldown: 3, splash: { radius: 2, share: 0.7 }, applies: [{ effect: 'lentidao', turns: 1 }] },
        { name: 'Punho de Pedra', range: 1, power: 1.1, push: 1 },
        { name: 'Pedregulho', range: 4, power: 0.8 },
      ] },
  },

  fights: [
    { id: 'revoada', text: 'Um bater de asas enche o corredor.', enemies: ['morcego', 'morcego', 'slime'] },
    { id: 'patrulha', text: 'Ossos se levantam e erguem as armas.', enemies: ['esqueleto', 'arqueiro'] },
    { id: 'teias', text: 'Algo se mexe entre as teias.', enemies: ['aranha', 'morcego', 'aranha'] },
    { id: 'poca', text: 'A poça azul no chão abre os olhos.', enemies: ['slime', 'arqueiro', 'slime'] },
    { id: 'cripta', text: 'As tampas dos túmulos deslizam.', enemies: ['esqueleto', 'aranha', 'arqueiro'] },
  ],
  elites: ['cavaleiro', 'gargula'],
  bosses: ['aranha_rainha', 'necromante', 'colosso'],

  stages: [
    ['combate', 'combate'],
    ['combate', 'bau', 'evento'],
    ['combate', 'elite', 'evento'],
    ['elite', 'bau', 'descanso'],
  ],

  hints: {
    combate: ['Ouve-se um rosnado no corredor.', 'Há marcas de garras na pedra.', 'Ossos estalam no escuro.', 'Um cheiro azedo sai dali.'],
    elite: ['O ar fica pesado. Algo grande espera.', 'Uma luz roxa pulsa atrás da porta.', 'A porta está amassada por dentro.'],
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
    { id: 'viajante', title: 'O viajante ferido', text: 'Um explorador caído pede ajuda. Ele aperta a mochila contra o peito.', options: [
      { id: 'ajudar', label: 'Ajudar (gasta energia)', success: { text: 'Agradecido, ele dividiu o que tinha na mochila.', loot: 'comum', drain: { energy: 0.25 } } },
      { id: 'deixar', label: 'Seguir viagem', success: { text: 'O grupo desejou boa sorte e foi embora.' } },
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
