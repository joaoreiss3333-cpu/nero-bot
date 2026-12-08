// Fome: saciedade de 0 a 100 que cai com o tempo (config.HUNGER_*). Fica na ficha como `hunger`: { value, at },
// e a saciedade de agora é calculada na hora (sem timer). Ficha sem `hunger` está de barriga cheia.
const C = require('./config');
const { getItem, addItem } = require('./items');

const hungerOf = profile => {
  const h = profile.hunger;
  if (!h) return C.HUNGER_MAX;
  return Math.max(0, h.value - Math.floor((Date.now() - h.at) / C.HUNGER_DECAY_MS));
};

// Degrau da saciedade: { name, mult }
function stateOf(value) {
  const [, name, mult] = C.HUNGER_STATES.find(([from]) => value >= from) ?? C.HUNGER_STATES.at(-1);
  return { name, mult };
}

// Multiplicador da vida máxima da batalha, pela fome de agora
const maxHpMultiplier = profile => stateOf(hungerOf(profile)).mult;

// Minutos até a saciedade cair um ponto
const nextDropMs = profile => (profile.hunger ? C.HUNGER_DECAY_MS - ((Date.now() - profile.hunger.at) % C.HUNGER_DECAY_MS) : 0);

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
  profile.hunger = { value, at: Date.now() };
  return { ok: true, item, eaten, gained: value - now, value };
}

module.exports = { hungerOf, stateOf, maxHpMultiplier, nextDropMs, eat };
