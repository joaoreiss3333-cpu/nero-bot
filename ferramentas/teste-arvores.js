// Confere todas as árvores (grimórios, espíritos e demônios): node ferramentas/teste-arvores.js
// - visual: no máximo 4 nós por linha e 7 linhas, sem nó em cima de outro, todas dentro do mesmo molde (site/arvore-layout.js);
// - níveis: a última compra fica entre o 40 e o 46, a magia vem depois da anterior e a árvore inteira custa no máximo 50 pontos.
const assert = require('assert');
const { abilities } = require('../src/combat/abilities');
const { SEGUNDOS } = require('../src/combat/segundoGrimorio');
const { learnCost } = require('../src/combat/characters');
const { MOLDE, layoutTree } = require('../site/arvore-layout');

const trees = {};
for (const a of Object.values(abilities)) {
  const id = a.spirit ?? a.demon ?? a.grimoire;
  if (id && a.minLevel) (trees[id] ??= []).push(a);
}
const problems = [];
for (const [id, list] of Object.entries(trees)) {
  const check = (ok, text) => { if (!ok) problems.push(`${id}: ${text}`); };
  const ids = new Set(list.map(a => a.id));
  const levels = list.flatMap(a => [a.minLevel, ...(a.ranks ?? []).map(r => r.minLevel)]);
  const top = Math.max(...levels);
  const segundo = !!SEGUNDOS[id]; // segundo grimório (Comida): uma magia só, no nível em que ele desperta
  if (segundo) check(list.every(a => a.minLevel >= SEGUNDOS[id].minLevel), 'tem magia de nível abaixo do despertar');
  check(segundo || (top >= 40 && top <= 46), `a última compra é no nível ${top} (o padrão é de 40 a 46)`);
  let cost = 0;
  const nodes = [];
  for (const a of list) {
    const steps = [a, ...(a.ranks ?? [])];
    steps.forEach((s, i) => {
      cost += learnCost(a, i + 1);
      if (i) check(s.minLevel > steps[i - 1].minLevel, `${a.id}: o rank ${i + 1} não vem depois do anterior`);
      nodes.push({ key: i ? `${a.id}#${i + 1}` : a.id, parents: i ? [i > 1 ? `${a.id}#${i}` : a.id] : [a.after ?? []].flat().filter(p => ids.has(p)) });
    });
    for (const p of [a.after ?? []].flat()) check(ids.has(p) && abilities[p].minLevel < a.minLevel, `${a.id} (nível ${a.minLevel}) não vem depois de ${p}`);
  }
  check(cost <= 50, `custa ${cost} pontos`);
  const { pos, rows, maxRow } = layoutTree(nodes);
  check(maxRow <= MOLDE.COLS, `tem uma linha com ${maxRow} magias (o máximo é ${MOLDE.COLS}): ligue alguma mais abaixo`);
  check(rows <= 7, `tem ${rows} linhas (o máximo é 7)`);
  const all = Object.values(pos);
  all.forEach((p, i) => all.slice(i + 1).forEach(q => check(p.y !== q.y || Math.abs(p.x - q.x) >= MOLDE.NODE_W, 'dois nós se encostam')));
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
assert(Object.keys(trees).length > 30);
console.log(`árvores: ${Object.keys(trees).length} no padrão`);
process.exit(0);
