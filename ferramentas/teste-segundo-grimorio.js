// Testa a Magia de Comida (segundo grimório: Algodão + Anão no nível 30): node ferramentas/teste-segundo-grimorio.js
const assert = require('assert');
const { segundoDe, syncSegundo } = require('../src/combat/segundoGrimorio');
const { getAbility } = require('../src/combat/abilities');
const { learn, learnBlocker, segundoTree } = require('../src/combat/characters');
const { resolveAttack } = require('../src/combat/battle');
const fx = require('../src/combat/effects');
const view = require('../src/web/serialize');

const ficha = extra => ({ level: 30, grimoire: 'algodao', lineage: 'anao', clovers: 3, attrs: { magiaReforco: 15, forca: 50 }, skillPoints: 9, learned: [], ranks: {}, inventory: {}, ...extra });
const banquete = getAbility('banquete_do_glutao');

// Quem vê a aba
assert.equal(segundoDe(ficha())?.id, 'comida');
for (const outro of [{ level: 29 }, { lineage: 'silva' }, { lineage: null }, { grimoire: 'fogo' }]) {
  const p = ficha(outro);
  assert.equal(segundoDe(p), null);
  assert(learnBlocker(p, banquete), `não podia aprender com ${JSON.stringify(outro)}`);
  assert.equal(view.playerTree(p).segundoTree, null);
}
assert.deepEqual(segundoTree(ficha()).map(a => a.id), ['banquete_do_glutao']);
assert.equal(view.playerTree(ficha()).segundoTree.abilities.length, 1);
assert(!view.playerTree(ficha()).abilities.some(a => a.id === 'banquete_do_glutao'), 'não pode aparecer na árvore do Algodão');
assert(!view.catalog().some(g => g.id === 'comida'), 'não pode aparecer na estante');

// Compra, e a devolução dos pontos ao perder a linhagem
const p = ficha();
assert.equal(learn(p, banquete).cost, 5);
assert.equal(p.skillPoints, 4);
assert.equal(syncSegundo(p), null, 'quem continua anão não perde nada');
p.lineage = 'silva';
assert.equal(syncSegundo(p).refund, 5);
assert.equal(p.skillPoints, 9);
assert.deepEqual([p.learned, p.ranks], [[], {}]);
assert.equal(syncSegundo(p), null, 'os pontos não voltam duas vezes');

// Quem aprendeu quando a magia era do nível 25 e ainda não chegou ao 30 recebe os pontos de volta
const cedo = ficha({ level: 27, skillPoints: 0, learned: ['banquete_do_glutao'], ranks: { banquete_do_glutao: 1 } });
assert.equal(syncSegundo(cedo).refund, 5);
assert.deepEqual([cedo.skillPoints, cedo.learned], [5, []]);

// Batalha
const lutador = (name, extra) => ({ id: name, name, hp: 500, maxHp: 500, mana: 100, maxMana: 150, energy: 60, maxEnergy: 150, attrs: { forca: 50 }, effects: {}, actives: {}, cooldowns: {}, gear: {}, clovers: 3, abilities: [], ranks: {}, ...extra });
const magia = { id: 'x', name: 'Bola de Fogo', type: 'attack', magic: true, range: 5, damage: [20, 20], attribute: 'magiaAtaque', manaCost: 45 };
const charmy = lutador('Charmy', { grimoire: 'algodao', lineage: 'anao' }), inimigo = lutador('Inimigo');
const { log } = resolveAttack(inimigo, charmy, magia, banquete, null);
assert.equal(charmy.hp, 500, 'a magia foi comida inteira');
assert.equal(charmy.mana, 100 - 30 + 45);
assert.equal(charmy.energy, 60 + 45);
assert.equal(charmy.cooldowns.banquete_do_glutao, 4);
const mods = fx.getMods(charmy);
assert.deepEqual([mods.physicalPct, mods.moveDelta, mods.dodgeDelta], [0.75, 2, 0.15]);
assert.equal(fx.itemPct(charmy, getAbility('soco'), 'damage'), 0.75, 'o Soco fica mais forte');
assert.equal(fx.itemPct(charmy, getAbility('lacos_de_ovelha'), 'damage'), 0, 'as magias não ganham');

// Magia barata devolve o mínimo; o teto é respeitado; Anti Magia fura e não alimenta
const b = lutador('B', { mana: 150, energy: 150 });
resolveAttack(inimigo, b, { ...magia, manaCost: undefined }, banquete, null);
assert.deepEqual([b.mana, b.energy], [150, 150]);
const c = lutador('C');
resolveAttack(inimigo, c, { ...magia, cutsMagic: true }, banquete, null);
assert(c.hp < 500 && c.mana === 70 && !c.actives.banquete_do_glutao, 'a Anti Magia corta o lobo');
// O Reforço aumenta, até o limite
const d = lutador('D', { attrs: { magiaReforco: 50 } });
resolveAttack(inimigo, d, magia, banquete, null);
assert.equal(fx.getMods(d).physicalPct, 1.5);
// Cresce a cada ponto, sem parar antes dos 50
const fisico = pontos => { const x = lutador('X', { attrs: { magiaReforco: pontos } }); resolveAttack(inimigo, x, magia, banquete, null); return fx.getMods(x).physicalPct; };
for (let n = 1; n <= 50; n++) assert(fisico(n) > fisico(n - 1), `parou de crescer em ${n}`);
assert(learnBlocker(ficha({ attrs: { magiaDefesa: 50 } }), banquete).includes('Reforço'));
console.log([0, 15, 25, 50].map(n => `${n} de Reforço: +${Math.round(fisico(n) * 100)}%`).join(' | '));
console.log(log);
console.log('\nsegundo grimório: ok');
process.exit(0);
