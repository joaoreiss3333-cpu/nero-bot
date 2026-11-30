// Itens do jogo e o inventário dos jogadores.
// O inventário fica na ficha como `inventory`: { idDoItem: quantidade }. Itens que saírem do catálogo são ignorados.

// Categorias (a ordem aqui é a ordem em que aparecem no inventário)
const CATEGORIES = {
  consumivel: { name: 'Consumíveis', emoji: '🧪' },
  material: { name: 'Materiais', emoji: '🪨' },
  equipamento: { name: 'Equipamentos', emoji: '🗡️' },
  outro: { name: 'Outros', emoji: '📦' },
};

// Catálogo de itens. Cada item:
//   id: { name, emoji, category (chave de CATEGORIES), description, maxStack (opcional: limite da pilha; padrão 99) }
// Ex.: pocao_vida: { name: 'Poção de Vida', emoji: '❤️', category: 'consumivel', description: 'Recupera 20 de vida.' },
const ITEMS = {};

const DEFAULT_MAX_STACK = 99;

const getItem = id => (ITEMS[id] ? { id, maxStack: DEFAULT_MAX_STACK, ...ITEMS[id] } : null);

// Lista do inventário: [{ item, qty }], na ordem das categorias e depois por nome
function inventoryOf(profile) {
  const order = Object.keys(CATEGORIES);
  return Object.entries(profile.inventory ?? {})
    .map(([id, qty]) => ({ item: getItem(id), qty }))
    .filter(e => e.item && e.qty > 0)
    .sort((a, b) => order.indexOf(a.item.category) - order.indexOf(b.item.category) || a.item.name.localeCompare(b.item.name, 'pt-BR'));
}

// Soma `qty` (negativo tira) de um item. Retorna a quantidade final, ou null se o item não existe. Depois, chame save().
function addItem(profile, id, qty) {
  const item = getItem(id);
  if (!item) return null;
  profile.inventory ??= {};
  const total = Math.max(0, Math.min(item.maxStack, (profile.inventory[id] ?? 0) + qty));
  if (total) profile.inventory[id] = total;
  else delete profile.inventory[id];
  return total;
}

const hasItem = (profile, id, qty = 1) => (profile.inventory?.[id] ?? 0) >= qty;

module.exports = { CATEGORIES, ITEMS, getItem, inventoryOf, addItem, hasItem };
