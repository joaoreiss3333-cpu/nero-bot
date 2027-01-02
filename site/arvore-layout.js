// O molde das árvores de magia: onde cada nó fica. Só conta, sem tela, para o teste (ferramentas/teste-arvores.js) poder usar.
// Toda árvore segue o mesmo padrão (o da Escuridão): 4 colunas, a raiz no meio, o mesmo tamanho de ícone e o rosto do personagem do
// fundo à mostra. O que muda de um grimório para o outro são as ramificações. Uma linha comporta no máximo 4 nós.
const MOLDE = {
  COLS: 4, NODE_W: 150, NODE_H: 156, GAP_X: 24, GAP_Y: 56,
  GAP_Y_MIN: 30,            // com 6 linhas ou mais, as linhas se aproximam até isto
  ROWS_FULL: 5,             // até aqui cabe tudo com o espaço normal
  FACE: [0.37, 0.54],       // faixa da altura do quadro onde fica o rosto (sempre na 1ª coluna)
  VIEW_H: 1075, TOP: 44, FRAME_H: 1172, // altura útil, margem de cima e altura do quadro, no tamanho cheio (800 × 1200)
  SCALE: 1.08,              // maior tamanho que as 4 colunas ocupam no quadro cheio
};

// Espaço entre as linhas conforme a quantidade delas
const rowGap = rows => (rows <= MOLDE.ROWS_FULL ? MOLDE.GAP_Y : MOLDE.GAP_Y_MIN);
const treeHeight = rows => rows * MOLDE.NODE_H + (rows - 1) * rowGap(rows);

// As linhas que passam pelo rosto do personagem
function faceRows(rows) {
  const s = Math.min(MOLDE.SCALE, MOLDE.VIEW_H / treeHeight(rows));
  const out = new Set();
  for (let r = 1; r < rows; r++) {
    const top = (MOLDE.TOP + r * (MOLDE.NODE_H + rowGap(rows)) * s) / MOLDE.FRAME_H;
    if (top < MOLDE.FACE[1] && top + (MOLDE.NODE_H * s) / MOLDE.FRAME_H > MOLDE.FACE[0] + 0.03) out.add(r);
  }
  return out;
}

const permutations = list => (list.length < 2 ? [list] : list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map(p => [x, ...p])));

// Encaixa uma linha: cada nó o mais perto possível de onde quer ficar (`want`), sem trocar a ordem, com 1 coluna de distância
function fitRow(want, lo, hi) {
  const n = want.length, step = n > 1 ? Math.min(1, (hi - lo) / (n - 1)) : 1;
  const groups = [];
  want.forEach((w, i) => {
    groups.push({ sum: w - i * step, n: 1 });
    while (groups.length > 1 && groups.at(-2).sum / groups.at(-2).n > groups.at(-1).sum / groups.at(-1).n) {
      const g = groups.pop();
      groups.at(-1).sum += g.sum; groups.at(-1).n += g.n;
    }
  });
  const top = Math.max(lo, hi - (n - 1) * step);
  return groups.flatMap(g => Array(g.n).fill(Math.min(top, Math.max(lo, g.sum / g.n)))).map((v, i) => v + i * step);
}

// nodes: [{ key, parents: [key] }] (o 1º pai decide o galho). Devolve { pos: { key: { x, y } }, kids, width, height, rows, maxRow }
function layoutTree(nodes) {
  const M = MOLDE, byKey = Object.fromEntries(nodes.map(n => [n.key, n]));
  const kids = {};
  for (const n of nodes) if (n.parents[0]) (kids[n.parents[0]] ||= []).push(n);
  const baseRow = {};
  const rowOf = n => (baseRow[n.key] ??= n.parents.length ? 1 + Math.max(...n.parents.map(k => rowOf(byKey[k]))) : 0);
  nodes.forEach(rowOf);
  const rows = Math.max(...Object.values(baseRow)) + 1;
  const face = faceRows(rows);
  const count = r => nodes.filter(n => baseRow[n.key] === r).length;
  const maxRow = Math.max(...Array.from({ length: rows }, (_, r) => count(r)));
  const last = Math.max(M.COLS, maxRow) - 1, mid = last / 2;
  const roots = nodes.filter(n => !n.parents.length);

  // Um nó sem filhos numa linha cheia que passa pelo rosto pode descer uma linha, na ponta esquerda (só a linha de ligação fica ali)
  const drops = [null, ...nodes.filter(n => n.parents.length === 1 && !kids[n.key] && face.has(baseRow[n.key]) && count(baseRow[n.key]) > last
    && baseRow[n.key] + 1 < M.ROWS_FULL && count(baseRow[n.key] + 1) <= last)];

  // Todas as ordens possíveis dos galhos; fica a mais bonita (ligações curtas, nada cruzando, rosto livre)
  const forks = Object.keys(kids).filter(k => kids[k].length > 1);
  let orders = [{}];
  for (const k of forks) {
    const ps = permutations(kids[k]);
    if (orders.length * ps.length > 3000) { orders = orders.map(o => ({ ...o, [k]: kids[k] })); continue; }
    orders = orders.flatMap(o => ps.map(p => ({ ...o, [k]: p })));
  }
  let best = null;
  for (const order of orders) for (const drop of drops) {
    const lines = Array.from({ length: rows + (drop ? 1 : 0) }, () => []);
    const walk = n => {
      const r = baseRow[n.key];
      if (n === drop) { lines[r].push({ n, ghost: true }); lines[r + 1].push({ n }); } else lines[r].push({ n });
      (order[n.key] ?? kids[n.key] ?? []).forEach(walk);
    };
    roots.forEach(walk);
    while (!lines.at(-1).length) lines.pop();
    const x = {}, row = {};
    let cost = drop ? 3 : 0;
    lines.forEach((line, r) => {
      if (!line.length) return;
      let at;
      if (r === 0) at = fitRow(line.map(() => mid), 0, last);
      else if (r === 1) at = { 1: [mid], 2: [mid - 1, mid + 1], 3: [0, mid, last] }[line.length] ?? line.map((_, i) => (i * last) / (line.length - 1));
      else {
        const want = line.map(({ n }) => {
          const sib = order[n.parents[0]] ?? kids[n.parents[0]];
          const joint = n.parents.length > 1 && n.parents.every(k => (kids[k] ?? []).every(c => c === n));
          if (joint) return n.parents.reduce((s, k) => s + x[k], 0) / n.parents.length;
          return x[n.parents[0]] + sib.indexOf(n) - (sib.length - 1) / 2;
        });
        if (line[0].ghost && x[drop.parents[0]] > 0.1) cost += 500; // a ligação desceria por cima de outra magia
        if (line[0].ghost) at = [0, ...fitRow(want.slice(1), 1, last)];
        else {
          if (line.some(c => c.ghost)) cost += 500; // só desce pela ponta esquerda
          at = fitRow(want, face.has(r) && line.length <= last ? 1 : 0, last);
        }
      }
      line.forEach(({ n, ghost }, i) => {
        if (!ghost && face.has(r) && at[i] < 0.9) cost += 40;
        if (!ghost && n === drop) at[i] = Math.min(at[i], 0);
        x[n.key] = at[i]; if (!ghost) row[n.key] = r;
      });
    });
    const edges = nodes.flatMap(n => n.parents.map(k => [k, n.key]));
    for (const [a, b] of edges) cost += (x[a] - x[b]) ** 2;
    for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
      const [a, b] = edges[i], [c, d] = edges[j];
      if (row[a] === row[c] && (x[a] - x[c]) * (x[b] - x[d]) < 0) cost += 30;
    }
    for (const k of forks) order[k]?.forEach((n, i) => { cost += Math.abs(i - kids[k].indexOf(n)) * 0.02; }); // no empate, a ordem do código
    if (!best || cost < best.cost - 1e-9) best = { cost, x, row, rows: lines.length };
  }
  const gap = rowGap(best.rows), pos = {};
  for (const n of nodes) pos[n.key] = { x: best.x[n.key] * (M.NODE_W + M.GAP_X), y: best.row[n.key] * (M.NODE_H + gap) };
  return { pos, kids, width: last * (M.NODE_W + M.GAP_X) + M.NODE_W, height: treeHeight(best.rows), rows: best.rows, maxRow };
}

if (typeof module !== 'undefined') module.exports = { MOLDE, layoutTree, faceRows };
