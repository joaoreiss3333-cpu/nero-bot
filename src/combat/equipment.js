// Equipamentos e consumíveis: o que o personagem leva para a batalha. Os efeitos de cada item ficam em items.js:
//   slot    onde se equipa (SLOTS); sem `slot` não é equipável
//   bonus   bônus passivos enquanto equipado (frações: 0.08 = +8%), somados em player.gear na batalha:
//           magicPct (dano das magias), physicalPct (dano físico), healPct (cura), blockPct (quanto o bloqueio segura),
//           maxManaPct, maxHpPct, manaRegen, hpRegen (fração por turno), manaDiscount, damageResist, siphon (dano mágico
//           recebido que vira mana), move (casas a mais)
//   grants  habilidades que o item dá na batalha (abilities.js)
//   uses    consumível: quantos usos cada unidade rende (não precisa equipar)
// O que está equipado fica na ficha: profile.equipment = { slot: idDoItem }. Os usos já gastos da unidade aberta ficam em
// profile.itemUses = { idDoItem: gastos }.
const { getItem, addItem, hasItem } = require('./items');

// As roupas (camisa, calça e calçado) já têm espaço, mas ainda não existe nenhuma peça no catálogo
const SLOTS = { arma: 'Arma', acessorio: 'Acessório', broche: 'Broche (preso na Varinha)', camisa: 'Camisa', calca: 'Calça', calcado: 'Calçado' };

// { slot: item } do que está equipado (e ainda no inventário: item vendido ou gasto deixa de valer)
function equippedOf(profile) {
  const out = {};
  for (const [slot, id] of Object.entries(profile.equipment ?? {})) {
    const item = getItem(id);
    if (item?.slot === slot && hasItem(profile, id)) out[slot] = item;
  }
  return out;
}

// Tudo que os itens dão numa batalha: { bonus: { magicPct... }, abilities: [ids] }
function gearOf(profile) {
  const equipped = equippedOf(profile);
  if (equipped.arma?.id !== 'varinha') delete equipped.broche; // o broche só funciona preso na varinha
  const bonus = {};
  const abilities = [];
  for (const item of Object.values(equipped)) {
    for (const [key, value] of Object.entries(item.bonus ?? {})) bonus[key] = (bonus[key] ?? 0) + value;
    abilities.push(...(item.grants ?? []));
  }
  for (const id of Object.keys(profile.inventory ?? {})) {
    const item = getItem(id);
    if (item?.uses && hasItem(profile, id)) abilities.push(...(item.grants ?? []));
  }
  return { bonus, abilities };
}

// Usos que ainda restam somando todas as unidades
const usesLeft = (profile, id) => {
  const item = getItem(id);
  return item?.uses && hasItem(profile, id) ? item.uses * profile.inventory[id] - (profile.itemUses?.[id] ?? 0) : 0;
};

// Gasta um uso do consumível; a unidade sai do inventário quando os usos dela acabam. Depois, chame save().
function spendUse(profile, id) {
  const item = getItem(id);
  if (!usesLeft(profile, id)) return false;
  const spent = ((profile.itemUses ??= {})[id] ?? 0) + 1;
  if (spent >= item.uses) {
    delete profile.itemUses[id];
    addItem(profile, id, -1);
  } else {
    profile.itemUses[id] = spent;
  }
  return true;
}

// Equipa um item do inventário. Depois, chame save(). Retorna { ok, item, previous } ou { ok: false, reason }.
function equip(profile, id) {
  const item = getItem(id);
  if (!item || !hasItem(profile, id)) return { ok: false, reason: 'Você não tem esse item.' };
  if (!item.slot) return { ok: false, reason: `${item.emoji} **${item.name}** não é um equipamento.` };
  const previous = equippedOf(profile)[item.slot];
  (profile.equipment ??= {})[item.slot] = id;
  return { ok: true, item, previous: previous?.id === id ? undefined : previous };
}

// Tira o que está no espaço `slot`. Depois, chame save(). Retorna o item tirado, ou null.
function unequip(profile, slot) {
  const item = equippedOf(profile)[slot] ?? null;
  if (profile.equipment) delete profile.equipment[slot];
  return item;
}

module.exports = { SLOTS, equippedOf, gearOf, usesLeft, spendUse, equip, unequip };
