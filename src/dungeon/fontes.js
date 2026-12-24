// De onde vem cada item: para a fabricação, o grupo da masmorra e o site dizerem aonde ir.
const { getItem } = require('../combat/items');

const all = () => Object.values(require('./dungeons').DUNGEONS);
// Materiais que só caem nesta masmorra: o dos baús, o troféu e os `drop` dos chefes que não saem em nenhuma outra
function exclusivosDe(dungeon) {
  const drops = d => Object.values(d.enemies).map(e => e.drop).filter(Boolean);
  const loot = d => Object.values(d.loot).flatMap(t => t.table.map(([id]) => id));
  const elsewhere = new Set(all().filter(d => d.id !== dungeon.id).flatMap(d => [...drops(d), ...loot(d)]));
  return [...new Set([dungeon.theme?.common, dungeon.theme?.trophy, ...drops(dungeon)])].filter(id => id && !elsewhere.has(id)).map(getItem);
}
// Os equipamentos com a cara da masmorra
const equipamentosDe = dungeon => (dungeon.theme?.gear ?? []).map(getItem);

// Onde se consegue um item, em poucas palavras ('' se não há lugar certo)
function fonteDe(id) {
  const only = all().find(d => exclusivosDe(d).some(i => i.id === id));
  if (only) return `${only.theme.common === id ? 'baús' : 'chefes'}: ${only.name}`;
  const { RECIPES, LOCATIONS } = require('../combat/crafting');
  const found = all().filter(d => Object.values(d.enemies).some(e => e.drop === id) || Object.values(d.loot).some(t => t.table.some(([x]) => x === id)));
  if (RECIPES[id]) return found.length ? 'fabrique com /criar ou ache em masmorras' : 'fabrique com /criar';
  const place = Object.values(LOCATIONS).filter(l => l.loot.some(x => x.item === id)).sort((a, b) => weight(b, id) - weight(a, id))[0];
  if (place) return place.name;
  return found.length ? `masmorras, a partir de ${found.sort((a, b) => a.minLevel - b.minLevel)[0].name}` : '';
}
const weight = (loc, id) => loc.loot.filter(x => x.item === id).reduce((s, x) => s + x.weight, 0) / loc.loot.reduce((s, x) => s + x.weight, 0);

module.exports = { exclusivosDe, equipamentosDe, fonteDe };
