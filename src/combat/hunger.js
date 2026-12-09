// Fome: saciedade de 0 a 100 que cai conforme o jogador manda mensagens nos canais de RP (config.HUNGER_*). Fica na ficha
// como `hunger`: { value, messages } (mensagens já contadas para o próximo ponto). Ficha sem `hunger` está de barriga cheia.
const C = require('./config');
const { getItem, addItem } = require('./items');

const hungerOf = profile => profile.hunger?.value ?? C.HUNGER_MAX;

// Conta uma mensagem de RP. Retorna true se a saciedade mudou (aí, chame save()).
function countMessage(profile) {
  const h = (profile.hunger ??= { value: C.HUNGER_MAX });
  if (h.value <= 0) return false;
  h.messages = (h.messages ?? 0) + 1;
  if (h.messages < C.HUNGER_MESSAGES_PER_POINT) return false;
  h.messages = 0;
  h.value -= 1;
  return true;
}

// O que um degrau tira, em texto: "-20% de vida e energia máximas"
const PARTS = { hp: 'vida', energy: 'energia', mana: 'mana' };
function penaltyText(loss) {
  const byValue = new Map();
  for (const [key, value] of Object.entries(loss)) byValue.set(value, [...(byValue.get(value) ?? []), PARTS[key]]);
  if (!byValue.size) return 'sem penalidade';
  return [...byValue].map(([value, names]) => `-${Math.round(value * 100)}% de ${names.join(' e ')}`).join(', ');
}

// Degrau da saciedade: { name, loss: { hp, energy, mana }, text }
function stateOf(value) {
  const [, name, loss] = C.HUNGER_STATES.find(([from]) => value >= from) ?? C.HUNGER_STATES.at(-1);
  return { name, loss, text: penaltyText(loss) };
}

// Multiplicadores da vida, energia e mana máximas da batalha, pela fome de agora (1 = sem penalidade)
function hungerMultipliers(profile) {
  const { loss } = stateOf(hungerOf(profile));
  return { hp: 1 - (loss.hp ?? 0), energy: 1 - (loss.energy ?? 0), mana: 1 - (loss.mana ?? 0) };
}

// Come `qty` do item (só o necessário para encher; o resto não é gasto). Depois, chame save().
// Retorna { ok: true, item, eaten, gained, value } ou { ok: false, reason }.
function eat(profile, itemId, qty = 1) {
  const item = getItem(itemId);
  if (!item?.food) return { ok: false, reason: 'Isso não dá para comer.' };
  const have = profile.inventory?.[itemId] ?? 0;
  if (!have) return { ok: false, reason: `Você não tem ${item.emoji} **${item.name}**.` };
  const now = hungerOf(profile);
  if (now >= C.HUNGER_MAX) return { ok: false, reason: 'Você está de barriga cheia.' };
  const eaten = Math.min(qty, have, Math.ceil((C.HUNGER_MAX - now) / item.food.hunger));
  const value = Math.min(C.HUNGER_MAX, now + eaten * item.food.hunger);
  addItem(profile, itemId, -eaten);
  profile.hunger = { value };
  return { ok: true, item, eaten, gained: value - now, value };
}

module.exports = { hungerOf, stateOf, penaltyText, hungerMultipliers, countMessage, eat };
