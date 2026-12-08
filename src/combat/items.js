// Itens do jogo e o inventário dos jogadores.
// O inventário fica na ficha como `inventory`: { idDoItem: quantidade }. Itens que saírem do catálogo são ignorados.

// Categorias (a ordem aqui é a ordem em que aparecem no inventário)
const CATEGORIES = {
  consumivel: { name: 'Consumíveis', emoji: '🧪' },
  comida: { name: 'Comidas', emoji: '🍽️' },
  material: { name: 'Materiais', emoji: '🪨' },
  equipamento: { name: 'Equipamentos', emoji: '🗡️' },
  outro: { name: 'Outros', emoji: '📦' },
};

// Raridades (os emojis são quadrados porque as bolinhas coloridas são das Pedras Mágicas), da mais comum à mais rara (a ordem importa: o índice mede o quão raro é)
const RARITIES = {
  comum: { name: 'Comum', emoji: '◻️' },
  incomum: { name: 'Incomum', emoji: '🟩' },
  raro: { name: 'Raro', emoji: '🟦' },
  epico: { name: 'Épico', emoji: '🟪' },
  lendario: { name: 'Lendário', emoji: '🟧' },
};

// Catálogo de itens. Cada item:
//   id: { name, emoji, category (chave de CATEGORIES), rarity (chave de RARITIES; padrão 'comum'), value (preço de venda em moedas; sem value não dá para vender), description, maxStack (opcional: limite da pilha; padrão 99), unique (opcional: só um jogador do servidor pode ter), food (opcional: { hunger } = quanto de saciedade devolve ao comer) }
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
  // Só de dungeons e missões (não dá para coletar). Ainda sem uso em receitas.
  // Itens especiais de Black Clover. Por enquanto só existem no inventário: o efeito de cada um ainda não foi implementado.
  // Fabricáveis: varinha, katana, bola de fumaça e broche. Os outros só saem de dungeons/missões ou da loja.
  varinha: { name: 'Varinha', emoji: '🪄', category: 'equipamento', rarity: 'incomum', value: 60, description: 'Auxilia o uso da magia, aumentando os atributos mágicos.' },
  katana: { name: 'Katana', emoji: '🥷', category: 'equipamento', rarity: 'raro', value: 150, description: 'Lâmina afiada para quem luta com armas brancas.' },
  bola_fumaca: { name: 'Bola de Fumaça', emoji: '🎱', category: 'consumivel', rarity: 'incomum', value: 20, description: 'Cega os adversários.' },
  broche_magico: { name: 'Broche Mágico', emoji: '🧷', category: 'equipamento', rarity: 'raro', value: 180, description: 'Colocado numa varinha, amplia os poderes mágicos.' },
  pedras_de_mago: { name: 'Pedras de Mago', emoji: '🔹', category: 'equipamento', rarity: 'raro', value: 200, description: 'Pedras que amplificam o poder mágico.' },
  colar_reforco_magico: { name: 'Colar de Reforço Mágico', emoji: '📿', category: 'equipamento', rarity: 'raro', value: 250, description: 'Aumenta o poder mágico de quem o usa.' },
  aneis_aumento_magia: { name: 'Anéis de Aumento de Magia', emoji: '💍', category: 'equipamento', rarity: 'raro', value: 250, description: 'Aumentam o poder mágico de quem os usa.' },
  faca_paralisadora: { name: 'Faca Paralisadora', emoji: '🔪', category: 'consumivel', rarity: 'raro', value: 120, description: 'Paralisa o alvo e injeta veneno.' },
  cabine_eilia: { name: 'Cabine de Eilia', emoji: '🏥', category: 'equipamento', rarity: 'epico', value: 600, description: 'Cura os usuários.' },
  sifao_magico: { name: 'Sifão Mágico', emoji: '🌐', category: 'equipamento', rarity: 'epico', value: 700, description: 'Absorve a magia dos adversários e a redireciona.' },
  urna_sugadora: { name: 'Urna Sugadora de Magia', emoji: '🏺', category: 'equipamento', rarity: 'epico', value: 700, description: 'Absorve a magia dos adversários.' },
  // As 11 Pedras Mágicas: lendárias e únicas (só um jogador do servidor pode ter cada uma; não vendem, não fabricam). Só de dungeons. `color` é a cor da pedra.
  pedra_rubra: { name: 'Pedra Rubra', emoji: '🔴', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#c0392b', description: 'Uma das 11 Pedras Mágicas, de cor vermelha. Só existe uma no servidor. Amplifica o poder mágico.' },
  pedra_ambar: { name: 'Pedra Âmbar', emoji: '🟠', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#e67e22', description: 'Uma das 11 Pedras Mágicas, de cor alaranjada. Só existe uma no servidor. Amplifica o poder mágico.' },
  pedra_solar: { name: 'Pedra Solar', emoji: '🟡', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#f1c40f', description: 'Uma das 11 Pedras Mágicas, de cor amarela. Só existe uma no servidor. Amplifica o poder mágico.' },
  pedra_verdante: { name: 'Pedra Verdante', emoji: '🟢', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#27ae60', description: 'Uma das 11 Pedras Mágicas, de cor verde. Só existe uma no servidor. Amplifica o poder mágico.' },
  pedra_marinha: { name: 'Pedra Marinha', emoji: '🩵', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#1abc9c', description: 'Uma das 11 Pedras Mágicas, de cor turquesa. Só existe uma no servidor. Amplifica o poder mágico.' },
  pedra_celeste: { name: 'Pedra Celeste', emoji: '🔵', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#2e86de', description: 'Uma das 11 Pedras Mágicas, de cor azul. Só existe uma no servidor. Amplifica o poder mágico.' },
  pedra_violeta: { name: 'Pedra Violeta', emoji: '🟣', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#8e44ad', description: 'Uma das 11 Pedras Mágicas, de cor roxa. Só existe uma no servidor. Amplifica o poder mágico.' },
  pedra_rosada: { name: 'Pedra Rosada', emoji: '🩷', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#e8799f', description: 'Uma das 11 Pedras Mágicas, de cor rosa. Só existe uma no servidor. Amplifica o poder mágico.' },
  pedra_alva: { name: 'Pedra Alva', emoji: '⚪', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#ecf0f1', description: 'Uma das 11 Pedras Mágicas, de cor branca. Só existe uma no servidor. Amplifica o poder mágico.' },
  pedra_sombria: { name: 'Pedra Terrosa', emoji: '🟤', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#7b4a2a', description: 'Uma das 11 Pedras Mágicas, de cor marrom. Só existe uma no servidor. Amplifica o poder mágico.' },
  pedra_cinzenta: { name: 'Pedra Cinzenta', emoji: '🩶', category: 'equipamento', rarity: 'lendario', unique: true, maxStack: 1, color: '#95a5a6', description: 'Uma das 11 Pedras Mágicas, de cor cinza. Só existe uma no servidor. Amplifica o poder mágico.' },
  propriedades_especiais: { name: 'Propriedades Especiais +α', emoji: '🪡', category: 'consumivel', rarity: 'epico', value: 500, description: 'Ao ser injetada, aumenta drasticamente a magia durante alguns turnos.' },
  escorpiao_magico: { name: 'Escorpião Mágico', emoji: '🦂', category: 'consumivel', rarity: 'lendario', value: 1200, description: 'Aumenta drasticamente a magia do usuário por alguns turnos e depois o enfraquece.' },
  // Comida: matéria-prima (coleta, caça e pesca) e o que se cozinha com ela
  trigo: { name: 'Trigo', emoji: '🌰', category: 'material', value: 2, description: 'Grãos dourados do campo.' },
  farinha: { name: 'Farinha', emoji: '🫙', category: 'material', value: 5, description: 'Trigo moído, a base do pão.' },
  sal: { name: 'Sal', emoji: '🥫', category: 'material', value: 3, description: 'Tempero para qualquer prato.' },
  carne_javali: { name: 'Carne de Javali', emoji: '🥩', category: 'material', value: 6, description: 'Crua: precisa ser assada.' },
  couro_javali: { name: 'Couro de Javali', emoji: '🧥', category: 'material', rarity: 'incomum', value: 8, description: 'Pele grossa e resistente.' },
  presa_javali: { name: 'Presa de Javali', emoji: '🦷', category: 'material', rarity: 'raro', value: 25, description: 'Rara: só as maiores caças têm uma.' },
  truta: { name: 'Truta', emoji: '🐠', category: 'material', rarity: 'incomum', value: 12, description: 'Peixe grande e saboroso.' },
  maca: { name: 'Maçã', emoji: '🍎', category: 'comida', value: 3, food: { hunger: 8 }, description: 'Fresca, direto do pé.' },
  pao: { name: 'Pão', emoji: '🍞', category: 'comida', value: 6, food: { hunger: 18 }, description: 'Assado no forno a lenha.' },
  peixe_assado: { name: 'Peixe Assado', emoji: '🍢', category: 'comida', value: 10, food: { hunger: 22 }, description: 'Peixe na brasa.' },
  carne_assada: { name: 'Carne Assada', emoji: '🍗', category: 'comida', value: 18, food: { hunger: 35 }, description: 'Javali assado no carvão.' },
  ensopado_javali: { name: 'Ensopado de Javali', emoji: '🍲', category: 'comida', rarity: 'incomum', value: 30, food: { hunger: 55 }, description: 'Cozido longo, com ervas e cogumelos.' },
  // Fabricados
  tabua: { name: 'Tábua', emoji: '🟫', category: 'material', value: 5, description: 'Madeira aplainada.' },
  corda: { name: 'Corda', emoji: '➰', category: 'material', value: 8, description: 'Fibras trançadas.' },
  barra_ferro: { name: 'Barra de Ferro', emoji: '🔩', category: 'material', rarity: 'incomum', value: 25, description: 'Ferro fundido, pronto para forjar.' },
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
