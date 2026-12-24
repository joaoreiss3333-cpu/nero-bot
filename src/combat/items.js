// Itens do jogo e o inventário dos jogadores.
// O inventário fica na ficha como `inventory`: { idDoItem: quantidade }. Itens que saírem do catálogo são ignorados.

// Categorias (a ordem aqui é a ordem em que aparecem no inventário)
const CATEGORIES = {
  consumivel: { name: 'Consumíveis', emoji: '🧪' },
  comida: { name: 'Comidas', emoji: '🍽️' },
  material: { name: 'Materiais', emoji: '🪨' },
  equipamento: { name: 'Equipamentos', emoji: '🗡️' },
  roupa: { name: 'Roupas', emoji: '👕' },
  outro: { name: 'Outros', emoji: '📦' },
};

// Raridades (os emojis são quadrados porque as bolinhas coloridas são das Pedras Mágicas), da mais comum à mais rara (a ordem importa: o índice mede o quão raro é)
const RARITIES = {
  comum: { name: 'Comum', emoji: '◻️' },
  incomum: { name: 'Incomum', emoji: '🟩' },
  raro: { name: 'Raro', emoji: '🟦' },
  epico: { name: 'Épico', emoji: '🟪' },
  lendario: { name: 'Lendário', emoji: '🟧' },
  mitico: { name: 'Mítico', emoji: '🟥' }, // por enquanto só nas roupas (outfits.js)
};

// Catálogo de itens. Cada item:
//   id: { name, emoji, category (chave de CATEGORIES), rarity (chave de RARITIES; padrão 'comum'), value (preço de venda em moedas; sem value não dá para vender), description, maxStack (opcional: limite da pilha; padrão 99), unique (opcional: só um jogador do servidor pode ter), food (opcional: { hunger } = quanto de saciedade devolve ao comer), slot/bonus/grants/uses (equipamentos e consumíveis: ver equipment.js) }
// Como obter: coletando (LOCATIONS) e fabricando (RECIPES) em crafting.js, ou direto com addItem (dungeons, missões, recompensas).
// ATENÇÃO: o catálogo abaixo é um ponto de partida (nomes e raridades provisórios), pode trocar à vontade.
const ITEMS = {
  // Recursos naturais (coleta)
  madeira: { name: 'Madeira', emoji: '🪵', category: 'material', value: 2, description: 'Troncos cortados, a base de quase tudo.' },
  folha: { name: 'Folhas', emoji: '🍃', category: 'material', value: 1, description: 'Folhas frescas.' },
  cogumelo: { name: 'Cogumelo', emoji: '🍄', category: 'material', value: 3, description: 'Cresce nas sombras da mata.' },
  seiva_dourada: { name: 'Seiva Dourada', emoji: '🍯', category: 'material', rarity: 'raro', value: 45, description: 'Rara: só escorre de árvores muito antigas.' },
  peixe: { name: 'Peixe', emoji: '🐟', category: 'material', value: 4, description: 'Pescado no riacho.' },
  argila: { name: 'Argila', emoji: '🥔', category: 'material', value: 2, description: 'Barro macio das margens.' },
  perola_rio: { name: 'Pérola do Riacho', emoji: '🫧', category: 'material', rarity: 'raro', value: 60, description: 'Rara: escondida dentro de mariscos.' },
  fibra: { name: 'Fibra Vegetal', emoji: '🌿', category: 'material', value: 2, description: 'Fibras resistentes de plantas.' },
  erva_medicinal: { name: 'Erva Medicinal', emoji: '🌱', category: 'material', value: 4, description: 'Boa para remédios.' },
  mel_silvestre: { name: 'Mel Silvestre', emoji: '🐝', category: 'material', rarity: 'incomum', value: 14, description: 'Doce e nutritivo.' },
  pedra: { name: 'Pedra', emoji: '🪨', category: 'material', value: 1, description: 'Pedra bruta.' },
  carvao: { name: 'Carvão', emoji: '🪫', category: 'material', value: 2, description: 'Combustível das forjas.' },
  minerio_ferro: { name: 'Minério de Ferro', emoji: '⛏️', category: 'material', rarity: 'incomum', value: 8, description: 'Precisa ser fundido numa forja.' },
  poeira_mana: { name: 'Poeira de Mana', emoji: '🧂', category: 'material', rarity: 'incomum', value: 6, description: 'Resíduo de mana que se acumula em lugares carregados de magia.' },
  cristal_arcano: { name: 'Cristal Arcano', emoji: '🔮', category: 'material', rarity: 'raro', value: 40, description: 'Guarda mana dentro de si.' },
  // Só de dungeons e missões (não dá para coletar).
  // Itens especiais de Black Clover. Os efeitos (slot, bonus, grants, uses) são explicados em equipment.js.
  // Quais têm receita: ver RECIPES em crafting.js. Os sem receita saem de dungeons/missões.
  varinha: { name: 'Varinha', emoji: '🪄', category: 'equipamento', rarity: 'incomum', value: 60, slot: 'arma', bonus: { magicPct: 0.08, healPct: 0.08 }, description: 'Auxilia o uso da magia: +8% no dano e na cura das magias.' },
  katana: { name: 'Katana', emoji: '🥷', category: 'equipamento', rarity: 'raro', value: 150, slot: 'arma', grants: ['corte_katana', 'bloqueio_katana'], description: 'Lâmina para quem luta com armas brancas: dá o golpe Corte de Katana e um bloqueio que segura 35% do dano.' },
  bola_fumaca: { name: 'Bola de Fumaça', emoji: '🎱', category: 'consumivel', rarity: 'incomum', value: 20, uses: 1, grants: ['usar_bola_fumaca'], description: 'Cega os adversários a até 2 casas por 2 turnos (40% de chance de errar). 1 uso.' },
  broche_magico: { name: 'Broche Mágico', emoji: '🧷', category: 'material', rarity: 'raro', value: 180, description: 'Amplia os poderes mágicos. Junte com uma Varinha no /criar para fazer a Varinha com Broche.' },
  varinha_broche: { name: 'Varinha com Broche', emoji: '🎇', category: 'equipamento', rarity: 'raro', value: 240, slot: 'arma', bonus: { magicPct: 0.12, healPct: 0.12 }, description: 'Uma varinha com o Broche Mágico preso: +12% no dano e na cura das magias.' },
  pedras_de_mago: { name: 'Pedras de Mago', emoji: '🔹', category: 'equipamento', rarity: 'raro', value: 200, slot: 'acessorio', bonus: { manaRegen: 0.04 }, description: 'Pedras que alimentam o mago: recuperam 4% da mana a cada turno.' },
  colar_reforco_magico: { name: 'Colar de Reforço Mágico', emoji: '📿', category: 'equipamento', rarity: 'raro', value: 250, slot: 'acessorio', bonus: { maxManaPct: 0.15 }, description: 'Reforça o poder mágico: +15% de mana máxima.' },
  aneis_aumento_magia: { name: 'Anéis de Aumento de Magia', emoji: '💍', category: 'equipamento', rarity: 'raro', value: 250, slot: 'acessorio', bonus: { magicPct: 0.08 }, description: 'Aumentam o poder mágico: +8% no dano das magias.' },
  faca_paralisadora: { name: 'Faca Paralisadora', emoji: '🔪', category: 'equipamento', rarity: 'raro', value: 120, slot: 'arma', grants: ['golpe_faca'], description: 'Arma curta: golpe fraco com 30% de chance de paralisar e envenenar o alvo.' },
  cabine_eilia: { name: 'Cabine de Eilia', emoji: '🏥', category: 'equipamento', rarity: 'epico', value: 600, slot: 'acessorio', grants: ['usar_cabine_eilia'], description: 'Cura os usuários: uma vez por batalha, recupera 30% da vida sua ou de um aliado.' },
  sifao_magico: { name: 'Sifão Mágico', emoji: '🌐', category: 'equipamento', rarity: 'epico', value: 700, slot: 'acessorio', bonus: { siphon: 0.1 }, description: 'Redireciona a magia dos adversários: 10% do dano mágico que você sofre vira mana.' },
  urna_sugadora: { name: 'Urna Sugadora de Magia', emoji: '🏺', category: 'equipamento', rarity: 'epico', value: 700, slot: 'acessorio', grants: ['usar_urna_sugadora'], description: 'Absorve a magia dos adversários: uma vez por batalha, suga até 25% da mana de um inimigo.' },
  // Pergaminhos de espíritos (spirits.js): únicos, só para quem tem o grimório do elemento. Absorvem-se com /espirito.
  pergaminho_silph: { name: 'Pergaminho da Silph', emoji: '📜', category: 'outro', rarity: 'mitico', unique: true, maxStack: 1, spirit: 'silph', description: 'Selado com o espírito do vento, Silph. Só atende quem tem o Grimório do Vento. Use /espirito para absorvê-la.' },
  pergaminho_undine: { name: 'Pergaminho da Undine', emoji: '📜', category: 'outro', rarity: 'mitico', unique: true, maxStack: 1, spirit: 'undine', description: 'Selado com o espírito da água, Undine. Só atende quem tem o Grimório da Água. Use /espirito para absorvê-la.' },
  pergaminho_salamandra: { name: 'Pergaminho da Salamandra', emoji: '📜', category: 'outro', rarity: 'mitico', unique: true, maxStack: 1, spirit: 'salamandra', description: 'Selado com o espírito do fogo, Salamandra. Só atende quem tem o Grimório do Fogo. Use /espirito para absorvê-lo.' },

  // As 11 Pedras Mágicas: lendárias e únicas (só um jogador do servidor pode ter cada uma; não vendem, não fabricam). Só de dungeons. `color` é a cor da pedra.
  pedra_rubra: { name: 'Pedra Rubra', emoji: '🔴', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#c0392b', slot: 'acessorio', bonus: { magicPct: 0.2 }, description: 'Uma das 11 Pedras Mágicas, de cor vermelha. Só existe uma no servidor. Equipada: +20% no dano das magias.' },
  pedra_ambar: { name: 'Pedra Âmbar', emoji: '🟠', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#e67e22', slot: 'acessorio', bonus: { physicalPct: 0.25 }, description: 'Uma das 11 Pedras Mágicas, de cor alaranjada. Só existe uma no servidor. Equipada: +25% no dano físico.' },
  pedra_solar: { name: 'Pedra Solar', emoji: '🟡', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#f1c40f', slot: 'acessorio', bonus: { healPct: 0.25 }, description: 'Uma das 11 Pedras Mágicas, de cor amarela. Só existe uma no servidor. Equipada: +25% nas curas.' },
  pedra_verdante: { name: 'Pedra Verdante', emoji: '🟢', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#27ae60', slot: 'acessorio', bonus: { hpRegen: 0.04 }, description: 'Uma das 11 Pedras Mágicas, de cor verde. Só existe uma no servidor. Equipada: recupera 4% da vida a cada turno.' },
  pedra_marinha: { name: 'Pedra Marinha', emoji: '🩵', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#1abc9c', slot: 'acessorio', bonus: { manaRegen: 0.06 }, description: 'Uma das 11 Pedras Mágicas, de cor turquesa. Só existe uma no servidor. Equipada: recupera 6% da mana a cada turno.' },
  pedra_celeste: { name: 'Pedra Celeste', emoji: '🔵', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#2e86de', slot: 'acessorio', bonus: { maxManaPct: 0.25 }, description: 'Uma das 11 Pedras Mágicas, de cor azul. Só existe uma no servidor. Equipada: +25% de mana máxima.' },
  pedra_violeta: { name: 'Pedra Violeta', emoji: '🟣', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#8e44ad', slot: 'acessorio', bonus: { manaDiscount: 0.2 }, description: 'Uma das 11 Pedras Mágicas, de cor roxa. Só existe uma no servidor. Equipada: magias custam 20% menos mana.' },
  pedra_rosada: { name: 'Pedra Rosada', emoji: '🩷', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#e8799f', slot: 'acessorio', bonus: { maxHpPct: 0.15 }, description: 'Uma das 11 Pedras Mágicas, de cor rosa. Só existe uma no servidor. Equipada: +15% de vida máxima.' },
  pedra_alva: { name: 'Pedra Alva', emoji: '⚪', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#ecf0f1', slot: 'acessorio', bonus: { damageResist: 0.12 }, description: 'Uma das 11 Pedras Mágicas, de cor branca. Só existe uma no servidor. Equipada: você sofre 12% menos dano.' },
  pedra_sombria: { name: 'Pedra Terrosa', emoji: '🟤', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#7b4a2a', slot: 'acessorio', bonus: { blockPct: 0.3 }, description: 'Uma das 11 Pedras Mágicas, de cor marrom. Só existe uma no servidor. Equipada: seus bloqueios seguram 30% a mais.' },
  pedra_cinzenta: { name: 'Pedra Cinzenta', emoji: '🩶', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#95a5a6', slot: 'acessorio', bonus: { move: 1 }, description: 'Uma das 11 Pedras Mágicas, de cor cinza. Só existe uma no servidor. Equipada: +1 casa de movimento.' },
  propriedades_especiais: { name: 'Propriedades Especiais +α', emoji: '🪡', category: 'consumivel', rarity: 'epico', value: 500, uses: 3, grants: ['usar_propriedades'], description: 'Ao ser injetada, +20% no dano das magias por 3 turnos. Rende 3 usos (um por batalha).' },
  escorpiao_magico: { name: 'Escorpião Mágico', emoji: '🦂', category: 'consumivel', rarity: 'lendario', value: 1200, uses: 5, grants: ['usar_escorpiao'], description: '+40% no dano das magias por 3 turnos e depois -15% por 2 turnos. Rende 5 usos (um por batalha).' },
  // Comida: matéria-prima (coleta, caça e pesca) e o que se cozinha com ela
  trigo: { name: 'Trigo', emoji: '🌰', category: 'material', value: 2, description: 'Grãos dourados do campo.' },
  farinha: { name: 'Farinha', emoji: '🫙', category: 'material', value: 5, description: 'Trigo moído, a base do pão.' },
  batata: { name: 'Batata', emoji: '🍠', category: 'material', value: 3, description: 'Colhida na terra das plantações. Crua: precisa ser assada.' },
  sal: { name: 'Sal', emoji: '🥫', category: 'material', value: 3, description: 'Tempero para qualquer prato.' },
  carne_javali: { name: 'Carne de Javali', emoji: '🥩', category: 'material', value: 6, description: 'Crua: precisa ser assada.' },
  couro_javali: { name: 'Couro de Javali', emoji: '🧥', category: 'material', rarity: 'incomum', value: 8, description: 'Pele grossa e resistente.' },
  presa_javali: { name: 'Presa de Javali', emoji: '🦷', category: 'material', rarity: 'raro', value: 25, description: 'Rara: só as maiores caças têm uma.' },
  truta: { name: 'Truta', emoji: '🐠', category: 'material', rarity: 'incomum', value: 12, description: 'Peixe grande e saboroso.' },
  maca: { name: 'Maçã', emoji: '🍎', category: 'comida', value: 3, food: { hunger: 8 }, description: 'Fresca, direto do pé.' },
  pao: { name: 'Pão', emoji: '🍞', category: 'comida', value: 6, food: { hunger: 18 }, description: 'Assado no forno a lenha.' },
  batata_assada: { name: 'Batata Assada', emoji: '🧆', category: 'comida', value: 7, food: { hunger: 20 }, description: 'Batata assada na brasa.' },
  peixe_assado: { name: 'Peixe Assado', emoji: '🍢', category: 'comida', value: 10, food: { hunger: 22 }, description: 'Peixe na brasa.' },
  carne_assada: { name: 'Carne Assada', emoji: '🍗', category: 'comida', value: 18, food: { hunger: 35 }, description: 'Javali assado no carvão.' },
  ensopado_javali: { name: 'Ensopado de Javali', emoji: '🍲', category: 'comida', rarity: 'incomum', value: 30, food: { hunger: 55 }, description: 'Cozido longo, com ervas e cogumelos.' },
  suco_maca: { name: 'Suco de Maçã', emoji: '🧃', category: 'comida', rarity: 'comum', value: 9, food: { hunger: 20 }, description: 'Três maçãs espremidas na hora.' },
  sopa_cogumelo: { name: 'Sopa de Cogumelos', emoji: '🥣', category: 'comida', rarity: 'comum', value: 16, food: { hunger: 30 }, description: 'Quente e leve, com ervas da mata.' },
  espetinho: { name: 'Espetinho de Javali', emoji: '🥓', category: 'comida', rarity: 'comum', value: 20, food: { hunger: 40 }, description: 'Carne e cogumelos no espeto.' },
  torta_maca: { name: 'Torta de Maçã', emoji: '🥧', category: 'comida', rarity: 'incomum', value: 28, food: { hunger: 45 }, description: 'Massa fina, maçã e mel.' },
  truta_ervas: { name: 'Truta com Ervas', emoji: '🥘', category: 'comida', rarity: 'incomum', value: 30, food: { hunger: 45 }, description: 'Truta na panela com ervas frescas.' },
  bolo_mel: { name: 'Bolo de Mel', emoji: '🍰', category: 'comida', rarity: 'incomum', value: 45, food: { hunger: 60 }, description: 'Fofo e bem doce, sustenta por muito tempo.' },
  banquete: { name: 'Banquete dos Cavaleiros', emoji: '🍱', category: 'comida', rarity: 'raro', value: 90, food: { hunger: 100 }, description: 'Um banquete digno de um esquadrão: enche a saciedade toda.' },
  // Fabricados
  couro_curtido: { name: 'Couro Curtido', emoji: '👜', category: 'material', rarity: 'incomum', value: 20, description: 'Couro de javali tratado com ervas.' },
  tecido: { name: 'Tecido', emoji: '🧶', category: 'material', rarity: 'comum', value: 9, description: 'Fibras tecidas num pano firme.' },
  frasco: { name: 'Frasco', emoji: '🫗', category: 'material', rarity: 'comum', value: 4, description: 'Frasco de barro para poções.' },
  // Só das masmorras: nas Ruínas Esquecidas, o Osso Antigo sai dos baús e cada chefe solta o seu material
  osso_antigo: { name: 'Osso Antigo', emoji: '🦴', category: 'material', rarity: 'incomum', value: 10, description: 'Ossos carregados de magia velha. Sai dos baús das Ruínas Esquecidas.' },
  seda_aranha: { name: 'Seda da Aranha Rainha', emoji: '🕸️', category: 'material', rarity: 'raro', value: 60, description: 'Fio resistente como aço. Só a Aranha Rainha e os chefes de Diamond, nas Ruínas, soltam.' },
  tinta_sombria: { name: 'Tinta Sombria', emoji: '🖋️', category: 'material', rarity: 'raro', value: 60, description: 'Tinta negra de um grimório tocado por um demônio. Só os chefes de Spade, nas Ruínas, soltam.' },
  coracao_colosso: { name: 'Coração do Colosso', emoji: '🫀', category: 'material', rarity: 'raro', value: 60, description: 'A pedra que movia o gigante. Só o Colosso, chefe das Ruínas, solta.' },
  // Materiais exclusivos das outras masmorras (`theme` de cada uma): o comum vem em todo baú, e o troféu sai do chefe, um para cada explorador
  lasca_prismatica: { name: 'Lasca Prismática', emoji: '🎐', category: 'material', rarity: 'incomum', value: 12, description: 'Um caco de cristal que muda de cor conforme a luz. Só existe na Gruta dos Cristais.' },
  coracao_geodo: { name: 'Coração de Geodo', emoji: '🥚', category: 'material', rarity: 'raro', value: 90, description: 'O centro vivo de um geodo, ainda pulsando mana. Só os chefes da Gruta dos Cristais soltam.' },
  obsidiana_viva: { name: 'Obsidiana Viva', emoji: '🌚', category: 'material', rarity: 'incomum', value: 18, description: 'Vidro negro com veios de lava que nunca esfriam. Só existe no Abismo Incandescente.' },
  brasa_eterna: { name: 'Brasa Eterna', emoji: '🧨', category: 'material', rarity: 'epico', value: 140, description: 'Uma brasa que queima há séculos sem virar cinza. Só os chefes do Abismo Incandescente soltam.' },
  cera_funebre: { name: 'Cera Fúnebre', emoji: '🪔', category: 'material', rarity: 'incomum', value: 22, description: 'Cera das velas que iluminam os mortos: a chama dela é fria. Só existe nas Catacumbas Úmidas.' },
  perola_abissal: { name: 'Pérola Abissal', emoji: '🐚', category: 'material', rarity: 'epico', value: 160, description: 'Uma pérola negra criada onde a maré nunca viu o sol. Só os chefes das Catacumbas Úmidas soltam.' },
  esporo_luminoso: { name: 'Esporo Luminoso', emoji: '💮', category: 'material', rarity: 'incomum', value: 26, description: 'Flutua devagar e brilha no escuro. Só existe no Santuário das Raízes Esquecidas.' },
  raiz_ancestral: { name: 'Raiz Ancestral', emoji: '🪴', category: 'material', rarity: 'epico', value: 180, description: 'Uma raiz mais velha que os quatro reinos. Só os chefes do Santuário das Raízes Esquecidas soltam.' },
  // Equipamentos das masmorras: cada um tem o tema da sua. As receitas misturam materiais de mais de uma (crafting.js)
  espada_antiga: { name: 'Espada do Cavaleiro Caído', emoji: '🤺', category: 'equipamento', rarity: 'raro', value: 140, slot: 'arma', grants: ['corte_espada_antiga'], description: 'Lâmina achada nas Ruínas. Golpe de Armas Brancas que passa por 30% do bloqueio.' },
  bracelete_prismatico: { name: 'Bracelete Prismático', emoji: '🎗️', category: 'equipamento', rarity: 'raro', value: 220, slot: 'acessorio', bonus: { blockPct: 0.2, damageResist: 0.02 }, description: 'Cristais da Gruta que endurecem com o impacto: seus bloqueios seguram 20% a mais e você sofre 2% menos dano.' },
  manto_sombras: { name: 'Manto das Sombras', emoji: '🦇', category: 'equipamento', rarity: 'epico', value: 550, slot: 'acessorio', bonus: { dodge: 0.06 }, description: 'Tingido com Tinta Sombria, confunde os olhos: +6% de chance em toda esquiva.' },
  varinha_prismatica: { name: 'Varinha de Geodo', emoji: '🔦', category: 'equipamento', rarity: 'epico', value: 750, slot: 'arma', bonus: { magicPct: 0.12, crit: 0.08 }, description: 'O geodo concentra a mana num ponto só: +12% no dano das magias e +8% de chance de crítico.' },
  lamina_obsidiana: { name: 'Lâmina de Obsidiana', emoji: '🪒', category: 'equipamento', rarity: 'epico', value: 800, slot: 'arma', grants: ['corte_obsidiana', 'aparar_obsidiana'], bonus: { physicalPct: 0.08 }, description: 'Forjada no Abismo: +8% no dano físico e um corte de Armas Brancas com 40% de chance de queimar. Também apara: segura 35% do golpe.' },
  anel_brasa: { name: 'Anel da Brasa', emoji: '🏵️', category: 'equipamento', rarity: 'epico', value: 600, slot: 'acessorio', onHit: { effect: 'queimadura', turns: 2, chance: 0.2 }, bonus: { cursePct: 0.1 }, description: 'Uma brasa presa em ouro: seus golpes têm 20% de chance de queimar, e o dano por turno que você causa sobe 10%.' },
  cajado_vulcanico: { name: 'Cajado Vulcânico', emoji: '🪈', category: 'equipamento', rarity: 'epico', value: 850, slot: 'arma', bonus: { magicPct: 0.14, cursePct: 0.2 }, description: 'Feito para queimar devagar: +14% no dano das magias e +20% no dano por turno (queimadura, veneno e sangramento).' },
  foice_coveiro: { name: 'Foice do Coveiro', emoji: '🪝', category: 'equipamento', rarity: 'epico', value: 850, slot: 'arma', grants: ['ceifa_coveiro', 'aparar_foice'], bonus: { physicalPct: 0.06 }, description: 'Das Catacumbas: +6% no dano físico e uma ceifada de Armas Brancas que alcança 2 casas e rouba 20% do dano como vida. Também apara: segura 35% do golpe.' },
  colar_rei_afogado: { name: 'Colar do Rei Afogado', emoji: '🦈', category: 'equipamento', rarity: 'epico', value: 650, slot: 'acessorio', bonus: { lifesteal: 0.08 }, description: 'O rei ainda tem sede: 8% do dano dos seus golpes volta como vida.' },
  cetro_bibliotecario: { name: 'Cetro do Bibliotecário', emoji: '📕', category: 'equipamento', rarity: 'epico', value: 850, slot: 'arma', bonus: { magicPct: 0.12, effectChance: 0.1 }, description: 'Guarda maldições que ninguém mais lê: +12% no dano das magias e +10% de chance de os efeitos de Restrição e Maldição pegarem.' },
  cajado_raizes: { name: 'Cajado das Raízes', emoji: '🎋', category: 'equipamento', rarity: 'epico', value: 850, slot: 'arma', bonus: { summonPct: 0.25, healPct: 0.15 }, description: 'Ainda vivo: suas invocações têm +25% de vida e de dano, e suas curas rendem 15% a mais.' },
  coroa_esporos: { name: 'Coroa das Flores Antigas', emoji: '👒', category: 'equipamento', rarity: 'epico', value: 650, slot: 'acessorio', bonus: { hpRegen: 0.01, healPct: 0.05 }, description: 'As flores cuidam de quem as usa: recupera 1% da vida a cada turno e +5% nas curas.' },
  // Lendários de fabricação: só com materiais das cinco masmorras, um para cada jeito de lutar
  lamina_juramento: { name: 'Lâmina do Juramento', emoji: '🎖️', category: 'equipamento', rarity: 'lendario', value: 2200, slot: 'arma', grants: ['golpe_juramento', 'aparar_juramento'], bonus: { physicalPct: 0.15 }, description: 'Cinco masmorras numa lâmina só: +15% no dano físico e um golpe pesado de Armas Brancas que passa por 30% do bloqueio e pode fazer sangrar. Também apara: segura 40% do golpe.' },
  manto_guardiao: { name: 'Manto do Guardião', emoji: '🥻', category: 'equipamento', rarity: 'lendario', value: 1900, slot: 'acessorio', bonus: { damageResist: 0.1, maxHpPct: 0.08 }, description: 'Seda, pedra e raiz trançadas: você sofre 10% menos dano e tem +8% de vida máxima.' },
  orbe_vida: { name: 'Orbe da Vida', emoji: '🌍', category: 'equipamento', rarity: 'lendario', value: 1900, slot: 'acessorio', bonus: { summonPct: 0.25, healPct: 0.2 }, description: 'Uma pequena árvore cresce lá dentro: suas invocações têm +25% de vida e de dano, e suas curas rendem 20% a mais.' },
  rosario_maldicoes: { name: 'Rosário das Cem Maldições', emoji: '🕷️', category: 'equipamento', rarity: 'lendario', value: 1900, slot: 'acessorio', bonus: { cursePct: 0.3, effectChance: 0.12 }, description: 'Cada conta é um nome esquecido: +30% no dano por turno e +12% de chance de os efeitos de Restrição e Maldição pegarem.' },
  // Componentes: fabricados com os materiais de cima
  cristal_lapidado: { name: 'Cristal Lapidado', emoji: '💠', category: 'material', rarity: 'raro', value: 110, description: 'Cristais Arcanos refinados com poeira de mana.' },
  nucleo_arcano: { name: 'Núcleo Arcano', emoji: '🔯', category: 'material', rarity: 'epico', value: 300, description: 'Mana condensada, o centro dos itens mais poderosos.' },
  // Das masmorras mais pesadas (um item com `future: true` ainda não cai em lugar nenhum)
  mithril: { name: 'Mithril', emoji: '🥈', category: 'material', rarity: 'epico', value: 150, description: 'Metal raríssimo. Vem das masmorras mais perigosas.' },
  essencia_estelar: { name: 'Essência Estelar', emoji: '🌠', category: 'material', rarity: 'lendario', value: 600, description: 'Um fragmento de magia vindo do céu. Vem das masmorras mais perigosas.' },
  liga_mithril: { name: 'Liga de Mithril', emoji: '🥉', category: 'material', rarity: 'epico', value: 500, description: 'Mithril forjado com ferro.' },
  cajado_magico: { name: 'Cajado Mágico', emoji: '🦯', category: 'equipamento', rarity: 'raro', value: 450, slot: 'arma', bonus: { magicPct: 0.15, healPct: 0.15 }, description: 'Um cajado feito a partir da Varinha com Broche: +15% no dano e na cura das magias.' },
  cajado_arcano: { name: 'Cajado Arcano', emoji: '🔱', category: 'equipamento', rarity: 'epico', value: 900, slot: 'arma', bonus: { magicPct: 0.19, healPct: 0.19 }, description: 'O cajado com um Núcleo Arcano: +19% no dano e na cura das magias.' },
  cajado_celestial: { name: 'Cajado Celestial', emoji: '🎆', category: 'equipamento', rarity: 'lendario', value: 2000, slot: 'arma', bonus: { magicPct: 0.24, healPct: 0.24 }, description: 'O ápice dos cajados: +24% no dano e na cura das magias.' },
  bracelete_mana: { name: 'Bracelete de Mana', emoji: '⌚', category: 'equipamento', rarity: 'incomum', value: 70, slot: 'acessorio', bonus: { maxManaPct: 0.08 }, description: 'Couro e ferro banhados em poeira de mana: +8% de mana máxima.' },
  amuleto_vida: { name: 'Amuleto de Vida', emoji: '🧿', category: 'equipamento', rarity: 'raro', value: 220, slot: 'acessorio', bonus: { maxHpPct: 0.1 }, description: 'Um amuleto de osso e cristal: +10% de vida máxima.' },
  capa_seda: { name: 'Capa de Seda Encantada', emoji: '🧣', category: 'equipamento', rarity: 'epico', value: 500, slot: 'acessorio', bonus: { damageResist: 0.08 }, description: 'Tecida com a seda da Aranha Rainha: você sofre 8% menos dano.' },
  pocao_vida: { name: 'Poção de Vida', emoji: '🍷', category: 'consumivel', rarity: 'incomum', value: 30, uses: 1, grants: ['usar_pocao_vida'], description: 'Na batalha, recupera 30% da sua vida. 1 uso.' },
  pocao_mana: { name: 'Poção de Mana', emoji: '🍶', category: 'consumivel', rarity: 'incomum', value: 30, uses: 1, grants: ['usar_pocao_mana'], description: 'Na batalha, recupera 25% da sua mana. 1 uso.' },
  antidoto: { name: 'Antídoto', emoji: '💊', category: 'consumivel', rarity: 'comum', value: 15, uses: 1, grants: ['usar_antidoto'], description: 'Na batalha, tira o veneno do corpo. 1 uso.' },
  tabua: { name: 'Tábua', emoji: '🟫', category: 'material', value: 5, description: 'Madeira aplainada.' },
  corda: { name: 'Corda', emoji: '➰', category: 'material', value: 8, description: 'Fibras trançadas.' },
  barra_ferro: { name: 'Barra de Ferro', emoji: '🔩', category: 'material', rarity: 'incomum', value: 25, description: 'Ferro fundido, pronto para forjar.' },

  // Roupas de personagens (uma peça por espaço, outfits.js) e as Caixas de Roupas por rank (boxes.js)
  ...require('./outfits').outfitItems(),
  ...require('./boxes').boxItems(),
};

const DEFAULT_MAX_STACK = 99;

const getItem = id => (ITEMS[id] ? { id, maxStack: DEFAULT_MAX_STACK, rarity: 'comum', ...ITEMS[id] } : null);

// Lista do inventário: [{ item, qty }], na ordem das categorias e depois por nome
function inventoryOf(profile) {
  const order = Object.keys(CATEGORIES);
  return Object.entries(profile.inventory ?? {})
    .map(([id, qty]) => ({ item: getItem(id), qty }))
    .filter(e => e.item && e.qty > 0)
    .sort((a, b) => order.indexOf(a.item.category) - order.indexOf(b.item.category) || a.item.name.localeCompare(b.item.name, 'pt-BR'));
}

// ID do jogador que tem o item único (ou undefined, se está livre)
const ownerOf = id => Object.entries(require('./profiles').allProfiles()).find(([, p]) => (p.inventory?.[id] ?? 0) > 0)?.[0];

// Soma `qty` (negativo tira) de um item. Retorna a quantidade final, ou null se o item não existe. Depois, chame save().
function addItem(profile, id, qty) {
  const item = getItem(id);
  if (!item) return null;
  profile.inventory ??= {};
  // Pergaminho de espírito: só entra em quem tem o grimório do elemento dele (spirits.js)
  if (item.spirit && qty > 0 && !require('./spirits').scrollAllowed(profile, item)) return profile.inventory[id] ?? 0;
  // Item único que já é de outro jogador: não entra (devolve a quantidade que a ficha já tinha)
  if (item.unique && qty > 0) {
    const owner = ownerOf(id);
    if (owner && require('./profiles').allProfiles()[owner] !== profile) return profile.inventory[id] ?? 0;
  }
  const total = Math.max(0, Math.min(item.maxStack, (profile.inventory[id] ?? 0) + qty));
  if (total) profile.inventory[id] = total;
  else delete profile.inventory[id];
  return total;
}

const hasItem = (profile, id, qty = 1) => (profile.inventory?.[id] ?? 0) >= qty;

module.exports = { CATEGORIES, RARITIES, ITEMS, ownerOf, getItem, inventoryOf, addItem, hasItem };
