// Santuário das Raízes Esquecidas: a quinta masmorra (nível 25). Sem portas nem mapa: o grupo desce por três raízes
// de uma árvore viva, que lembra o que vocês fazem, e o final muda conforme ela confia ou se revolta (dungeon/raizes.js).
// Os humanos são invasores de Diamond, Spade e Heart; só os monstros seguem o tema. Números provisórios.

const poison = { effect: 'envenenado', turns: 2, chance: 0.5 };
const bleed = { effect: 'sangramento', turns: 2, chance: 0.35 };
const slow = { effect: 'lentidao', turns: 1, chance: 0.5 };
const root = { effect: 'preso', turns: 1, chance: 0.5 };

const weapon = name => [{ name, range: 1, power: 0.7 }];
const explorer = (side, name, hp, dmg, speed, grimoires, attack) => ({ name, kind: 'combate', side, hp, dmg, speed, grimoires, attacks: weapon(attack) });
const captain = (side, name, speed, grimoires, attack) => ({ name, kind: 'elite', side, speed, grimoires, attacks: weapon(attack) });
const monster = (name, hp, dmg, speed, attacks) => ({ name, kind: 'combate', side: 'fera', hp, dmg, speed, attacks });

module.exports = {
  id: 'santuario',
  name: 'Santuário das Raízes Esquecidas',
  emoji: '🌳',
  minLevel: 25,
  power: { hp: 1.7, hit: 1.55 },
  traps: { count: [3, 5], types: ['vinhas', 'vinhas', 'veneno', 'veneno', 'relampago', 'agua'] },
  engine: 'raizes',
  bossLoot: 'tesouro',
  description: 'Um templo engolido por uma árvore viva. Ela **lembra o que vocês fazem**: curar ou cortar cada raiz decide quem espera no fim, e se a floresta vai lutar com vocês ou contra vocês.',

  enemies: {
    // ---- Invasores ----
    diamante_lenhador: explorer('diamante', 'Lenhador de Diamond', 1.35, 1.1, 0.3, ['aco', 'terra', 'pedra'], 'Machado'),
    diamante_botanica: explorer('diamante', 'Botânica de Diamond', 0.8, 1.05, 0.6, ['mercurio', 'gelo', 'espelho'], 'Tesoura de Poda'),
    diamante_cacador: explorer('diamante', 'Caçador de Diamond', 0.9, 1.15, 0.9, ['corrente', 'areia', 'vento'], 'Coronha da Besta'),
    spade_incendiario: explorer('spade', 'Incendiário de Spade', 0.85, 1.15, 0.6, ['fogo', 'fumaca', 'relampago'], 'Tocha'),
    spade_envenenadora: explorer('spade', 'Envenenadora de Spade', 0.75, 1.1, 0.8, ['veneno', 'nevoa', 'roseira'], 'Adaga Untada'),
    spade_armadilheiro: explorer('spade', 'Armadilheiro de Spade', 1.1, 1, 0.5, ['corrente', 'escuridao', 'sangue'], 'Gancho'),
    heart_druida: explorer('heart', 'Druida de Heart', 1, 1.05, 0.5, ['plantas', 'agua', 'cerejeira'], 'Cajado d\'Água'),
    heart_batedora: explorer('heart', 'Batedora de Heart', 0.8, 1.1, 1, ['vento', 'relampago', 'corte'], 'Lâmina Curta'),
    heart_vigia: explorer('heart', 'Vigia de Heart', 1.45, 0.95, 0.3, ['terra', 'luz', 'gelo'], 'Golpe de Escudo'),

    diamante_capita: captain('diamante', 'Capitã Madeireira de Diamond', 0.5, ['aco', 'corrente', 'fogo'], 'Serra de Aço'),
    spade_bruxo: captain('spade', 'Bruxo dos Corvos de Spade', 0.6, ['escuridao', 'nevoa', 'sangue'], 'Bastão Torto'),
    heart_dancarino: captain('heart', 'Dançarino de Lâminas de Heart', 0.9, ['cerejeira', 'vento', 'agua'], 'Leque de Pétalas'),

    diamante_incendiaria: { name: 'General da Queimada de Diamond', kind: 'boss', side: 'diamante', drop: 'seiva_dourada', speed: 0.7,
      intro: '"Uma árvore desse tamanho vale mais em cinzas do que de pé." A general acende a lança e sorri para as raízes.',
      grimoires: ['fogo', 'aco', 'mercurio', 'pedra'], attacks: weapon('Lança em Brasa'),
      summons: { name: 'Lenhadores', label: 'Lenhador', icon: 'diamante_lenhador', count: 2, cooldown: 6, hp: 0.22, dmg: 0.4, text: 'mandou os lenhadores avançarem' } },
    spade_tirano: { name: 'Tirano do Machado de Spade', kind: 'boss', side: 'spade', drop: 'seiva_dourada', speed: 0.5,
      intro: 'O machado de duas cabeças está cravado no tronco, e a seiva escorre por ele. "Chegaram tarde. Metade já é minha."',
      grimoires: ['escuridao', 'corrente', 'sangue', 'fera'], attacks: weapon('Machado Duplo') },
    heart_astrologo: { name: 'Astrólogo de Heart', kind: 'boss', side: 'heart', drop: 'seiva_dourada', speed: 0.6,
      intro: '"O coração desta árvore guarda mil anos de mana. Não posso deixar que outros o desperdicem." As estrelas se acendem sob a copa.',
      grimoires: ['estelar', 'luz', 'espelho', 'plantas'], attacks: weapon('Astrolábio'),
      summons: { name: 'Batedoras', label: 'Batedora', icon: 'heart_batedora', count: 2, cooldown: 6, hp: 0.22, dmg: 0.4, text: 'chamou as batedoras' } },

    // ---- Criaturas do santuário ----
    broto: monster('Broto Travesso', 0.7, 0.95, 0.8, [{ name: 'Chicote de Cipó', range: 2, power: 1, applies: [root] }]),
    lobo: monster('Lobo de Musgo', 0.95, 1.1, 1, [{ name: 'Mordida', range: 1, power: 1, applies: [bleed] }]),
    vespa: monster('Vespa Gigante', 0.6, 1.1, 1, [{ name: 'Ferrão', range: 1, power: 1, applies: [poison] }]),
    cogumelo: monster('Fungo Andante', 1.15, 0.9, 0.2, [
      { name: 'Cabeçada', range: 1, power: 1 },
      { name: 'Nuvem de Esporos', range: 3, power: 0.7, magic: true, cooldown: 3, splash: { radius: 1, share: 0.6 }, applies: [{ effect: 'sonolento', turns: 1, chance: 0.4 }] },
    ]),
    javali: monster('Javali de Casca', 1.5, 1, 0.5, [
      { name: 'Presas de Madeira', range: 1, power: 1.1 },
      { name: 'Investida', range: 3, power: 0.9, cooldown: 3, push: 1 },
    ]),
    aranha: monster('Aranha de Raízes', 0.9, 1, 0.7, [
      { name: 'Quelíceras', range: 1, power: 1, applies: [poison] },
      { name: 'Teia de Raiz', range: 4, power: 0.5, cooldown: 3, applies: [{ effect: 'preso', turns: 1 }] },
    ]),
    ent: monster('Ent Oco', 1.6, 0.95, 0.1, [{ name: 'Galho Pesado', range: 2, power: 1, applies: [slow] }]),
    fogo_fatuo: monster('Fogo-Fátuo', 0.6, 1.1, 0.9, [{ name: 'Chama Fria', range: 4, power: 1, magic: true }]),

    cervo: { name: 'Cervo Guardião', kind: 'elite', side: 'fera', speed: 0.9, attacks: [
      { name: 'Galhada', range: 1, power: 1.2, push: 1 },
      { name: 'Luz da Galhada', range: 4, power: 0.9, magic: true, cooldown: 3, splash: { radius: 1, share: 0.6 } },
    ] },
    urso: { name: 'Urso Ancestral', kind: 'elite', side: 'fera', speed: 0.4, attacks: [
      { name: 'Patada', range: 1, power: 1.3, applies: [bleed] },
      { name: 'Rugido', range: 3, power: 0.7, cooldown: 3, splash: { radius: 2, share: 0.6 }, applies: [slow] },
    ] },
    serpente: { name: 'Serpente de Cipó', kind: 'elite', side: 'fera', speed: 0.6, attacks: [
      { name: 'Bote', range: 2, power: 1.1, applies: [poison] },
      { name: 'Abraço', range: 1, power: 0.9, cooldown: 3, applies: [{ effect: 'imobilizado', turns: 1 }] },
    ] },

    arvore_mae: { name: 'Árvore-Mãe Corrompida', kind: 'boss', side: 'fera', drop: 'essencia_estelar', dropChance: 0.5, speed: 0.2, hp: 1.3, dmg: 1.1,
      intro: 'O rosto no tronco abre os olhos, vermelhos e cheios de dor. "VOCÊS TAMBÉM." O santuário inteiro estala.',
      attacks: [
        { name: 'Raízes do Fundo', range: 5, power: 1, magic: true, cooldown: 3, splash: { radius: 2, share: 0.7 }, applies: [{ effect: 'preso', turns: 1 }] },
        { name: 'Galho Esmagador', range: 2, power: 1.25 },
        { name: 'Seiva Negra', range: 4, power: 0.8, magic: true, cooldown: 2, applies: [poison] },
      ],
      summons: { name: 'Brotos', label: 'Broto', icon: 'broto', count: 2, cooldown: 5, hp: 0.22, dmg: 0.4, text: 'sacudiu a copa e os brotos caíram' } },
    rei_fungo: { name: 'Rei Fungo', kind: 'boss', side: 'fera', drop: 'essencia_estelar', dropChance: 0.35, speed: 0.4, hp: 1.15,
      intro: 'Onde a árvore apodreceu, alguém fez um trono. O rei se ergue numa nuvem de esporos.',
      attacks: [
        { name: 'Praga Real', range: 5, power: 1, magic: true, cooldown: 3, splash: { radius: 2, share: 0.6 }, applies: [poison] },
        { name: 'Cetro Podre', range: 2, power: 1.2 },
        { name: 'Pó do Sono', range: 4, power: 0.5, magic: true, cooldown: 4, applies: [{ effect: 'sonolento', turns: 1 }] },
      ],
      summons: { name: 'Cortesãos', label: 'Cortesão', icon: 'cogumelo', count: 2, cooldown: 5, hp: 0.22, dmg: 0.4, text: 'espalhou esporos e a corte brotou' } },
  },

  fights: [
    { id: 'madeireiros', text: 'O som de machados para de repente: soldados de Diamond viram o grupo.', side: 'diamante' },
    { id: 'saqueadores', text: 'Gente de Spade arrancava âmbar das raízes e não quer dividir.', side: 'spade' },
    { id: 'vigilantes', text: 'Magos de Heart tomam o grupo por profanadores.', side: 'heart' },
    { id: 'matilha', text: 'Olhos entre o musgo, por todos os lados.', enemies: ['lobo', 'lobo', 'broto'] },
    { id: 'enxame', text: 'Um zumbido grosso desce da copa.', enemies: ['vespa', 'vespa', 'aranha'] },
    { id: 'podridao', text: 'O chão fofo se levanta, soltando esporos.', enemies: ['cogumelo', 'fogo_fatuo', 'cogumelo'] },
    { id: 'bosque', text: 'As árvores pequenas não eram árvores.', enemies: ['ent', 'broto', 'javali'] },
  ],
  elites: ['diamante_capita', 'spade_bruxo', 'heart_dancarino', 'cervo', 'urso', 'serpente'],
  bosses: ['diamante_incendiaria', 'spade_tirano', 'heart_astrologo', 'arvore_mae', 'rei_fungo'],

  // [item, peso, mínimo, máximo]. O material exclusivo (`theme`) entra por fora, em todo baú
  // O que só existe aqui (além do `drop` dos chefes): `common` vem em todo baú e `trophy` é o troféu do chefe, um para cada explorador;
  // `gear`: os equipamentos com a cara dela (raros de achar prontos, quase sempre fabricados)
  theme: { common: 'esporo_luminoso', trophy: 'raiz_ancestral', gear: ['cajado_raizes', 'coroa_esporos', 'cabine_eilia'] },
  loot: {
    comum: { rolls: 3, table: [
      ['cristal_arcano', 16, 3, 4], ['poeira_mana', 14, 4, 7], ['cristal_lapidado', 16, 1, 2], ['madeira', 14, 4, 7],
      ['erva_medicinal', 12, 3, 5], ['seiva_dourada', 12, 1, 2], ['couro_javali', 6, 1, 2], ['pocao_vida', 5, 1, 1],
      ['pocao_mana', 5, 1, 1], ['mithril', 6, 1, 1],
    ] },
    raro: { rolls: 3, table: [
      ['seiva_dourada', 20, 2, 3], ['cristal_lapidado', 18, 2, 3], ['mithril', 18, 1, 2], ['nucleo_arcano', 12, 1, 1],
      ['broche_magico', 6, 1, 1], ['cajado_magico', 3, 1, 1], ['propriedades_especiais', 3, 1, 1], ['essencia_estelar', 4, 1, 1],
      ['coroa_esporos', 1, 1, 1],
    ] },
    reliquia: { rolls: 2, table: [
      ['nucleo_arcano', 19, 1, 2], ['mithril', 19, 2, 3], ['essencia_estelar', 11, 1, 1], ['propriedades_especiais', 12, 1, 1],
      ['cajado_magico', 6, 1, 1], ['cabine_eilia', 2, 1, 1], ['coroa_esporos', 1, 1, 1], ['cajado_raizes', 1, 1, 1],
    ] },
    tesouro: { rolls: 4, table: [
      ['mithril', 19, 2, 4], ['cristal_lapidado', 18, 2, 4], ['nucleo_arcano', 15, 1, 2], ['essencia_estelar', 11, 1, 1],
      ['liga_mithril', 11, 1, 2], ['propriedades_especiais', 7, 1, 1], ['cajado_arcano', 2, 1, 1], ['cabine_eilia', 2, 1, 1],
      ['coroa_esporos', 1, 1, 1], ['cajado_raizes', 1, 1, 1],
    ] },
  },

};
