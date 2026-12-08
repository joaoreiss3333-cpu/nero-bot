// Moeda do jogo e venda de itens. O saldo fica na ficha como `money`. O nome da moeda é provisório.
const C = require('./config');
const { getItem, addItem } = require('./items');

// O que a loja vende (estoque ilimitado), pelo preço cheio do item. Itens que não estão aqui só saem de coleta, fabricação e dungeons.
const SHOPS = {
  loja: { name: 'Loja', emoji: '🛒', channel: C.CHANNELS.loja, place: 'Loja-de-Poções',
    vendor: { name: 'Tobias, o lojista', emoji: '🤵', greeting: 'Seja bem-vindo à minha loja, viajante! Equipamento bom e preço justo: dê uma olhada no que tenho hoje.', ask: 'Boa escolha! Quantos você vai querer?', thanks: 'Negócio fechado! Volte sempre que precisar.' },
    stock: ['varinha', 'katana', 'bola_fumaca', 'tabua', 'corda', 'barra_ferro', 'carvao', 'minerio_ferro', 'poeira_mana', 'madeira'] },
  feira: { name: 'Feira', emoji: '🧺', channel: C.CHANNELS.feira, place: 'Feira',
    vendor: { name: 'Dona Marta, a feirante', emoji: '🧓', greeting: 'Chegue mais perto, meu bem! Tudo fresquinho e feito hoje. Qual o seu apetite?', ask: 'Ótimo, está fresquinho! Quantos vão ser?', thanks: 'Pode levar, e bom apetite! Volte sempre.' },
    stock: ['maca', 'pao', 'peixe_assado', 'carne_assada', 'ensopado_javali', 'sal', 'farinha', 'trigo', 'mel_silvestre', 'erva_medicinal'] },
};

const CURRENCY = { name: 'moedas', emoji: '🪙' };
const SELL_RATE = 0.5; // as lojas pagam essa fração do valor do item (as compras, quando existirem, custam o valor cheio)

const moneyOf = profile => profile.money ?? 0;
const sellPrice = item => Math.max(1, Math.floor((item.value ?? 0) * SELL_RATE));
const fmt = n => `${n} ${CURRENCY.emoji}`;

// Vende `qty` do item (ou tudo, se qty for omitida). Depois, chame save().
// Retorna { ok: true, item, qty, total } ou { ok: false, reason }.
function sell(profile, itemId, qty) {
  const item = getItem(itemId);
  if (!item) return { ok: false, reason: 'Item não encontrado.' };
  if (!item.value) return { ok: false, reason: `${item.emoji} **${item.name}** não pode ser vendido.` };
  const have = profile.inventory?.[itemId] ?? 0;
  if (!have) return { ok: false, reason: `Você não tem ${item.emoji} **${item.name}**.` };
  const n = qty ?? have;
  if (n > have) return { ok: false, reason: `Você só tem ${have} de ${item.emoji} **${item.name}**.` };
  const total = sellPrice(item) * n;
  addItem(profile, itemId, -n);
  profile.money = moneyOf(profile) + total;
  return { ok: true, item, qty: n, total };
}

// Compra `qty` do item na loja. Depois, chame save(). Retorna { ok: true, item, qty, total } ou { ok: false, reason }.
function buy(profile, itemId, qty = 1, shopId = 'loja') {
  const item = SHOPS[shopId]?.stock.includes(itemId) ? getItem(itemId) : null;
  if (!item) return { ok: false, reason: `${SHOPS[shopId]?.name ?? 'A loja'} não vende isso.` };
  const total = item.value * qty;
  if (moneyOf(profile) < total) return { ok: false, reason: `Você precisa de **${fmt(total)}** para isso e tem só **${fmt(moneyOf(profile))}**.` };
  const room = item.maxStack - (profile.inventory?.[itemId] ?? 0);
  if (room < qty) return { ok: false, reason: `Você só aguenta carregar mais ${room} de ${item.emoji} **${item.name}**.` };
  profile.money = moneyOf(profile) - total;
  addItem(profile, itemId, qty);
  return { ok: true, item, qty, total };
}

module.exports = { SHOPS, buy, CURRENCY, SELL_RATE, moneyOf, sellPrice, fmt, sell };
