// Catacumbas Úmidas: a quarta masmorra (nível 20). Não tem corredor de portas: o grupo explora um mapa alagado
// (dungeon/mapa.js) atrás dos três selos que abrem a tumba do chefe, enquanto a maré sobe.
// Os humanos são invasores de Diamond, Spade e Heart; só os monstros seguem o tema. Números provisórios.

const poison = { effect: 'envenenado', turns: 2, chance: 0.5 };
const bleed = { effect: 'sangramento', turns: 2, chance: 0.35 };
const slow = { effect: 'lentidao', turns: 1, chance: 0.5 };
const wet = { effect: 'encharcado', turns: 2, chance: 0.6 };

const weapon = name => [{ name, range: 1, power: 0.7 }];
const explorer = (side, name, hp, dmg, speed, grimoires, attack) => ({ name, kind: 'combate', side, hp, dmg, speed, grimoires, attacks: weapon(attack) });
const captain = (side, name, speed, grimoires, attack) => ({ name, kind: 'elite', side, speed, grimoires, attacks: weapon(attack) });
const monster = (name, hp, dmg, speed, attacks) => ({ name, kind: 'combate', side: 'fera', hp, dmg, speed, attacks });

module.exports = {
  id: 'catacumbas',
  name: 'Catacumbas Úmidas',
  emoji: '💧',
  minLevel: 20,
  power: { hp: 1.55, hit: 1.5 },
  traps: { count: [3, 5], types: ['agua', 'agua', 'gelo', 'veneno', 'vinhas', 'relampago'] },
  map: { cols: 4, rows: 3 },
  bossLoot: 'tesouro',
  description: 'Um labirinto de túmulos afundado num pântano. Ninguém conhece o caminho: achem os **três selos** para abrir a tumba do fundo, antes que a maré suba demais.',

  enemies: {
    // ---- Invasores ----
    diamante_arqueologo: explorer('diamante', 'Arqueólogo de Diamond', 0.9, 1, 0.5, ['areia', 'pedra', 'mercurio'], 'Lampião'),
    diamante_mergulhadora: explorer('diamante', 'Mergulhadora de Diamond', 1, 1.1, 0.9, ['agua', 'gelo', 'aco'], 'Arpão'),
    diamante_exorcista: explorer('diamante', 'Exorcista de Diamond', 0.8, 1.05, 0.5, ['luz', 'espelho', 'gelo'], 'Turíbulo'),
    spade_violadora: explorer('spade', 'Violadora de Túmulos de Spade', 1, 1.1, 0.9, ['corte', 'fumaca', 'corrente'], 'Pé de Cabra'),
    spade_colecionador: explorer('spade', 'Colecionador de Ossos de Spade', 1.3, 1, 0.3, ['sangue', 'escuridao', 'fera'], 'Foicinha'),
    spade_maldizente: explorer('spade', 'Maldizente de Spade', 0.75, 1.1, 0.5, ['veneno', 'nevoa', 'roseira'], 'Vela Negra'),
    heart_navegadora: explorer('heart', 'Navegadora de Heart', 0.85, 1.05, 0.9, ['agua', 'vento', 'relampago'], 'Golpe de Bússola'),
    heart_monge: explorer('heart', 'Monge de Heart', 1.4, 0.95, 0.3, ['terra', 'plantas', 'luz'], 'Cajado de Contas'),
    heart_espadachim: explorer('heart', 'Espadachim de Heart', 1, 1.15, 0.8, ['cerejeira', 'vento', 'agua'], 'Florete de Coral'),

    diamante_inquisidora: captain('diamante', 'Inquisidora de Diamond', 0.5, ['luz', 'corrente', 'aco'], 'Corrente de Prata'),
    spade_medico: captain('spade', 'Médico da Peste de Spade', 0.6, ['veneno', 'nevoa', 'sangue'], 'Bisturi Longo'),
    heart_mareomante: captain('heart', 'Mareomante de Heart', 0.7, ['agua', 'estelar', 'vento'], 'Palma da Maré'),

    diamante_erudito: { name: 'Erudito das Tumbas de Diamond', kind: 'boss', side: 'diamante', drop: 'mithril', dropChance: 0.9, speed: 0.5,
      intro: 'Sentado sobre o sarcófago aberto, um velho de barba branca fecha um livro. "Levei quarenta anos para chegar aqui. Não vou dividir."',
      grimoires: ['espelho', 'luz', 'mercurio', 'pedra'], attacks: weapon('Tomo Pesado'),
      summons: { name: 'Escavadores', label: 'Escavador', icon: 'diamante_arqueologo', count: 2, cooldown: 6, hp: 0.22, dmg: 0.4, text: 'chamou a equipe de escavação' } },
    spade_profeta: { name: 'Profeta dos Espinhos de Spade', kind: 'boss', side: 'spade', drop: 'mithril', dropChance: 0.9, speed: 0.7,
      intro: 'Velas negras se acendem sozinhas em volta da tumba. Um homem de coroa de espinhos abre os braços: "Os mortos daqui já são meus."',
      grimoires: ['escuridao', 'roseira', 'sangue', 'nevoa'], attacks: weapon('Coroa de Espinhos'),
      summons: { name: 'Seguidores', label: 'Seguidor', icon: 'spade_maldizente', count: 2, cooldown: 6, hp: 0.22, dmg: 0.4, text: 'estendeu a mão e os seguidores saíram da névoa' } },
    heart_princesa: { name: 'Cavaleira da Maré de Heart', kind: 'boss', side: 'heart', drop: 'mithril', dropChance: 0.9, speed: 0.8,
      intro: 'A água da tumba se abre como uma cortina. Uma cavaleira de tiara finca o tridente no chão: "O que dorme aqui não acorda. Voltem."',
      grimoires: ['agua', 'gelo', 'vento', 'estelar'], attacks: weapon('Tridente de Água') },

    // ---- Criaturas das catacumbas ----
    esqueleto: monster('Esqueleto Afogado', 0.95, 1, 0.5, [{ name: 'Espada Enferrujada', range: 1, power: 1, applies: [bleed] }]),
    afogado: monster('Afogado Inchado', 1.5, 0.9, 0.1, [
      { name: 'Agarrão', range: 1, power: 1, applies: [wet] },
      { name: 'Vômito de Lodo', range: 3, power: 0.8, cooldown: 3, applies: [slow] },
    ]),
    rato: monster('Ratazana da Cripta', 0.65, 1.05, 1, [{ name: 'Dentes Sujos', range: 1, power: 1, applies: [poison] }]),
    sanguessuga: monster('Sanguessuga Gigante', 1.1, 0.95, 0.4, [{ name: 'Ventosa', range: 1, power: 1, lifesteal: 0.5 }]),
    espectro: monster('Espectro Lamurioso', 0.7, 1.05, 0.8, [
      { name: 'Toque Gelado', range: 1, power: 1, magic: true },
      { name: 'Lamento', range: 3, power: 0.7, magic: true, cooldown: 3, splash: { radius: 1, share: 0.6 }, applies: [{ effect: 'sonolento', turns: 1, chance: 0.4 }] },
    ]),
    limo: monster('Limo de Ossos', 1.35, 0.85, 0.1, [
      { name: 'Engolir', range: 1, power: 1, applies: [slow] },
      { name: 'Cuspe de Ossos', range: 4, power: 0.8, cooldown: 3 },
    ]),
    cavaleiro_afogado: { name: 'Cavaleiro Submerso', kind: 'elite', side: 'fera', speed: 0.3, attacks: [
      { name: 'Âncora', range: 1, power: 1.2, push: 1 },
      { name: 'Onda Negra', range: 3, power: 0.9, cooldown: 3, splash: { radius: 1, share: 0.6 }, applies: [wet] },
    ] },
    ceifador: { name: 'Ceifador das Correntes', kind: 'elite', side: 'fera', speed: 0.8, attacks: [
      { name: 'Foice', range: 1, power: 1.1, lifesteal: 0.3 },
      { name: 'Corrente Puxadora', range: 3, power: 0.7, cooldown: 3, applies: [{ effect: 'preso', turns: 1 }] },
    ] },
    crocodilo: { name: 'Crocodilo Cego', kind: 'elite', side: 'fera', speed: 0.6, attacks: [
      { name: 'Mandíbula', range: 1, power: 1.3, applies: [bleed] },
      { name: 'Rabada', range: 2, power: 0.9, cooldown: 3, push: 2 },
    ] },

    rei_afogado: { name: 'Rei Afogado', kind: 'boss', side: 'fera', drop: 'essencia_estelar', dropChance: 0.45, speed: 0.4, hp: 1.2, dmg: 1.1,
      intro: 'A tampa do sarcófago desliza sozinha. O rei se levanta, a água escorrendo da coroa, e toda a catacumba se ajoelha com ela.',
      attacks: [
        { name: 'Maré do Trono', range: 5, power: 1.1, magic: true, cooldown: 3, splash: { radius: 2, share: 0.7 }, applies: [wet] },
        { name: 'Tridente Enferrujado', range: 2, power: 1.2, applies: [bleed] },
        { name: 'Ordem Real', range: 4, power: 0.6, magic: true, cooldown: 4, applies: [{ effect: 'preso', turns: 1 }] },
      ],
      summons: { name: 'Guarda do Rei', label: 'Guarda', icon: 'esqueleto', count: 2, cooldown: 5, hp: 0.22, dmg: 0.4, text: 'bateu o tridente e a guarda real se levantou' } },
    leviata: { name: 'Leviatã das Criptas', kind: 'boss', side: 'fera', drop: 'essencia_estelar', dropChance: 0.3, speed: 0.8, hp: 1.15,
      intro: 'O chão da tumba não é chão: é água parada. E algo muito comprido começa a se mexer debaixo dela.',
      attacks: [
        { name: 'Descarga Abissal', range: 5, power: 1, magic: true, cooldown: 3, splash: { radius: 2, share: 0.6 }, applies: [{ effect: 'preso', turns: 1, chance: 0.4 }] },
        { name: 'Bote do Fundo', range: 3, power: 1.2, cooldown: 3, push: 1 },
        { name: 'Presas', range: 1, power: 1.2, applies: [poison] },
      ] },
    lich: { name: 'Bibliotecário de Ossos', kind: 'boss', side: 'fera', drop: 'essencia_estelar', dropChance: 0.3, speed: 0.5,
      intro: '"Silêncio." Centenas de livros molhados se abrem ao mesmo tempo, e o bibliotecário morto vira a primeira página.',
      attacks: [
        { name: 'Página Maldita', range: 5, power: 1, magic: true, cooldown: 2, applies: [poison] },
        { name: 'Chama Verde', range: 4, power: 0.9, magic: true, cooldown: 4, splash: { radius: 2, share: 0.6 } },
        { name: 'Capa do Tomo', range: 1, power: 1 },
      ],
      summons: { name: 'Leitores Mortos', label: 'Leitor', icon: 'espectro', count: 2, cooldown: 5, hp: 0.22, dmg: 0.4, text: 'leu um nome e os mortos responderam' } },

    // O "baú que é um monstro" daqui é o sarcófago errado (o id continua `mimico`)
    mimico: { name: 'Sarcófago Faminto', kind: 'mimico', side: 'fera', speed: 0.4, attacks: [
      { name: 'Faixas', range: 3, power: 0.7, cooldown: 3, applies: [{ effect: 'preso', turns: 1 }] },
      { name: 'Sopro de Pó', range: 2, power: 0.9, cooldown: 4, splash: { radius: 1, share: 0.5 } },
      { name: 'Tampa Trituradora', range: 1, power: 1.3 },
    ] },
  },

  fights: [
    { id: 'escavacao', text: 'Lampiões de Diamond: uma equipe de escavação não quer testemunhas.', side: 'diamante' },
    { id: 'violadores', text: 'Gente de Spade arrombava túmulos e parou para olhar o grupo.', side: 'spade' },
    { id: 'expedicao_heart', text: 'Magos de Heart tentavam selar a cripta e atacam quem chega.', side: 'heart' },
    { id: 'ninhada', text: 'Os nichos de ossos estão cheios de olhos vermelhos.', enemies: ['rato', 'rato', 'sanguessuga'] },
    { id: 'ossario', text: 'Os ossos do chão começam a se juntar sozinhos.', enemies: ['esqueleto', 'esqueleto', 'limo'] },
    { id: 'poco', text: 'A água escura borbulha em volta dos joelhos.', enemies: ['afogado', 'sanguessuga', 'afogado'] },
    { id: 'lamentos', text: 'Um choro atravessa as paredes, e depois o dono dele.', enemies: ['espectro', 'espectro', 'esqueleto'] },
    { id: 'tres_lados', text: 'Um de cada reino brigava por um amuleto. Agora o problema é o grupo.', enemies: ['diamante_mergulhadora', 'spade_colecionador', 'heart_espadachim'] },
  ],
  elites: ['diamante_inquisidora', 'spade_medico', 'heart_mareomante', 'cavaleiro_afogado', 'ceifador', 'crocodilo'],
  bosses: ['diamante_erudito', 'spade_profeta', 'heart_princesa', 'rei_afogado', 'rei_afogado', 'leviata', 'leviata', 'lich', 'lich'],

  // [item, peso, mínimo, máximo]. O material exclusivo (`theme`) entra por fora, em todo baú
  // O que só existe aqui (além do `drop` dos chefes): `common` vem em todo baú e `trophy` é o troféu do chefe, um para cada explorador;
  // `gear`: os equipamentos com a cara dela (raros de achar prontos, quase sempre fabricados)
  theme: { common: 'cera_funebre', trophy: 'perola_abissal', gear: ['foice_coveiro', 'colar_rei_afogado', 'cetro_bibliotecario', 'urna_sugadora'] },
  loot: {
    comum: { rolls: 3, table: [
      ['cristal_arcano', 22, 2, 3], ['poeira_mana', 18, 3, 6], ['cristal_lapidado', 16, 1, 2], ['barra_ferro', 12, 2, 3],
      ['perola_rio', 9, 1, 2], ['seiva_dourada', 7, 1, 1], ['pocao_vida', 5, 1, 1], ['pocao_mana', 5, 1, 1], ['mithril', 5, 1, 1],
    ] },
    raro: { rolls: 3, table: [
      ['cristal_lapidado', 20, 2, 3], ['mithril', 18, 1, 2], ['perola_rio', 12, 2, 3], ['nucleo_arcano', 11, 1, 1],
      ['broche_magico', 6, 1, 1], ['cajado_magico', 3, 1, 1], ['propriedades_especiais', 3, 1, 1], ['essencia_estelar', 3, 1, 1],
      ['colar_rei_afogado', 1, 1, 1],
    ] },
    reliquia: { rolls: 2, table: [
      ['nucleo_arcano', 20, 1, 1], ['mithril', 20, 2, 3], ['essencia_estelar', 10, 1, 1], ['propriedades_especiais', 12, 1, 1],
      ['cajado_magico', 6, 1, 1], ['urna_sugadora', 2, 1, 1], ['colar_rei_afogado', 1, 1, 1], ['foice_coveiro', 1, 1, 1],
      ['cetro_bibliotecario', 1, 1, 1],
    ] },
    tesouro: { rolls: 4, table: [
      ['mithril', 21, 2, 4], ['cristal_lapidado', 18, 2, 4], ['nucleo_arcano', 15, 1, 1], ['essencia_estelar', 10, 1, 1],
      ['liga_mithril', 10, 1, 1], ['propriedades_especiais', 7, 1, 1], ['cajado_arcano', 2, 1, 1], ['urna_sugadora', 2, 1, 1],
      ['colar_rei_afogado', 1, 1, 1], ['foice_coveiro', 1, 1, 1], ['cetro_bibliotecario', 1, 1, 1],
    ] },
  },

};
