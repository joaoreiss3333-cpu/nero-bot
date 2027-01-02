// Árvore de habilidades (#/arvore e prévia de qualquer grimório)
// ================= Árvore de habilidades =================
// Cada magia é um nó, e cada rank extra dela (II, III...) é outro nó logo abaixo, no mesmo galho.
// `after` liga a magia à anterior: é preciso aprender a de cima para liberar a de baixo. Pode ser uma lista, quando dois galhos se
// juntam: todas são exigidas, e a 1ª da lista decide em que coluna a magia fica.
// A mesma tela serve para a árvore do jogador (compra) e para a prévia de qualquer grimório (só leitura).
const NODE_W = 150, NODE_H = 156, GAP_X = 24, GAP_Y = 56;
const ZOOM_MIN = 0.45, ZOOM_MAX = 1.6;
let treeZoom = null, treeZoomOf = null; // zoom escolhido pelo jogador (guardado ao comprar uma magia)
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
let selectedId = null;
let justBought = null;
let fullTree = null;           // a árvore completa do jogador (grimório + aba do espírito, se ele tiver um)
const num = n => String(n).replace('.', ',');
let treeTab = 'grimorio';      // aba aberta: 'grimorio', 'espirito' ou 'demonio'

// Mostra a aba escolhida da árvore completa (o espírito só existe para quem absorveu o pergaminho)
function showTree(full) {
  fullTree = full;
  if (treeTab === 'espirito' && !full.spiritTree) treeTab = 'grimorio';
  if (treeTab === 'demonio' && !full.demonTree) treeTab = 'grimorio';
  renderTree(treeTab === 'espirito' ? full.spiritTree : treeTab === 'demonio' ? full.demonTree : full);
}

// Espaço extra depois da 1ª coluna, para os nós não taparem o rosto do personagem do fundo
const FIRST_COL_GAP = { estelar: 80, salamandra: 90 };
// Espaço vazio antes da 1ª coluna e depois da última ([esquerda, direita]), quando a árvore enche a imagem e o rosto cairia embaixo
// da 1ª coluna (Cinzas: 3 colunas x 4 linhas). A margem da direita evita a árvore ficar grudada na borda.
const SIDE_GAP = { cinzas: [190, 80], fogo_vermillion: [90, 0], agua_silva: [90, 0], agua: [190, 20] };

const parentIds = a => [a.after ?? []].flat();
const nodeKey = (id, r) => (r === 1 ? id : `${id}#${r}`);

const STATE_LABEL = { preview: 'Prévia', maxed: 'Aprendida (rank máximo)', learned: 'Aprendida', available: 'Disponível', reachable: 'Requisitos faltando', locked: 'Bloqueada' };

// Os nós da árvore: um por rank de cada magia. O rank 1 fica sob a magia anterior (`after`);
// o rank N fica sob o rank N-1. Os ranks vêm antes das magias filhas, para o galho da melhoria ficar junto.
function buildNodes(abilities) {
  const ids = new Set(abilities.map(a => a.id));
  const nodes = [];
  for (const a of abilities) {
    a.ranks.forEach((spec, i) => {
      const r = i + 1;
      const parents = r > 1 ? [nodeKey(a.id, r - 1)] : parentIds(a).filter(id => ids.has(id));
      nodes.push({
        key: nodeKey(a.id, r), a, r, spec,
        parent: parents[0] ?? null, parents,
      });
    });
  }
  return nodes;
}

// Posição de cada nó: filhos abaixo do pai, folhas lado a lado e o pai centralizado sobre os filhos
function layoutTree(nodes, firstGap = 0, shortFirst = false) {
  const kids = {};
  for (const n of nodes) if (n.parent) (kids[n.parent] ||= []).push(n);
  for (const list of Object.values(kids)) list.sort((x, y) => (y.r > 1) - (x.r > 1)); // galho dos ranks primeiro
  // Com personagem no fundo, os galhos mais curtos da raiz vão para a esquerda, para deixar o rosto à mostra
  const height = n => 1 + Math.max(0, ...(kids[n.key] || []).map(height));
  if (shortFirst) for (const n of nodes) if (!n.parent) kids[n.key]?.sort((x, y) => height(x) - height(y));
  const pos = {};
  let leaf = 0, maxDepth = 0;
  const place = (n, depth) => {
    maxDepth = Math.max(maxDepth, depth);
    const c = kids[n.key] || [];
    let x;
    if (!c.length) { x = leaf * (NODE_W + GAP_X) + (leaf ? firstGap : 0); leaf++; }
    else { const xs = c.map(k => place(k, depth + 1)); x = (xs[0] + xs[xs.length - 1]) / 2; }
    pos[n.key] = { x, y: depth * (NODE_H + GAP_Y) };
    return x;
  };
  nodes.filter(n => !n.parent).forEach(n => place(n, 0));
  return { pos, kids, width: Math.max(leaf, 1) * (NODE_W + GAP_X) - GAP_X + (leaf > 1 ? firstGap : 0), height: (maxDepth + 1) * (NODE_H + GAP_Y) - GAP_Y };
}

// Estado do nó para o jogador
function stateOf(n, tree) {
  if (tree.preview) return 'preview';
  const { a, r } = n;
  if (a.rank >= r) return r === a.ranks.length ? 'maxed' : 'learned';
  if (a.rank < r - 1) return 'locked';                                            // falta o rank anterior
  if (r === 1 && parentIds(a).some(id => !((tree.byId[id]?.rank ?? 0) > 0))) return 'locked'; // falta a magia anterior
  return a.blocker ? 'reachable' : 'available'; // é o próximo passo, mas pode faltar nível ou pontos
}

// Uma árvore "de vitrine" a partir do catálogo (ninguém aprendeu nada)
const previewTree = g => ({
  grimoire: g, preview: true,
  abilities: g.abilities.map(a => ({ ...a, rank: 0, next: { rank: 1, cost: a.ranks[0].cost }, blocker: null })),
});

function renderTree(tree) {
  tree.byId = Object.fromEntries(tree.abilities.map(a => [a.id, a]));
  tree.nodes = buildNodes(tree.abilities);
  const nodeByKey = Object.fromEntries(tree.nodes.map(n => [n.key, n]));
  const laid = layoutTree(tree.nodes, FIRST_COL_GAP[tree.grimoire.id], !!tree.grimoire.treeArt);
  const [leftGap, rightGap] = (tree.grimoire.treeArt && SIDE_GAP[tree.grimoire.id]) || [0, 0];
  for (const p of Object.values(laid.pos)) p.x += leftGap;
  const { pos, kids, height } = laid, width = laid.width + leftGap + rightGap;
  for (const n of tree.nodes) for (const key of n.parents.slice(1)) (kids[key] ||= []).push(n); // os galhos que se juntam
  tree.kids = kids;
  if (!nodeByKey[selectedId]) {
    selectedId = (tree.nodes.find(n => stateOf(n, tree) === 'available') || tree.nodes.find(n => !n.parent) || tree.nodes[0])?.key;
  }

  const edges = tree.nodes.flatMap(n => n.parents.map(key => [n, key])).map(([n, key]) => {
    const p = pos[key], c = pos[n.key];
    // sai de baixo do nome do nó de cima, para a linha nunca passar por cima de texto
    const x1 = p.x + NODE_W / 2, y1 = p.y + NODE_H, x2 = c.x + NODE_W / 2, y2 = c.y - 4, my = (y1 + y2) / 2;
    const parentOwned = nodeByKey[key].a.rank >= nodeByKey[key].r;
    const cls = tree.preview ? '' : n.a.rank >= n.r ? 'on' : parentOwned ? 'open' : '';
    const d = `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`;
    return `<path class="back" d="${d}"/><path class="line ${cls} ${n.r > 1 ? 'upgrade' : ''}" d="${d}"/>`;
  }).join('');

  // Selo no canto do ícone: cadeado, aprendida, pode comprar ou tem rank novo para comprar
  const badge = (n, st) => {
    const { a, r } = n;
    if (st === 'locked') return `<span class="badge">${ICONS.padlock}</span>`;
    if (st === 'available') return `<span class="badge buy">${ICONS.plus}</span>`;
    if (st === 'learned' && a.next?.rank === r + 1 && !a.blocker) return `<span class="badge rankup">${ICONS.up}</span>`;
    if (st === 'learned' || st === 'maxed') return `<span class="badge done">${ICONS.check}</span>`;
    return '';
  };

  const nodes = tree.nodes.map(n => {
    const { a, r, spec } = n;
    const st = stateOf(n, tree);
    const pic = a.icon || a.gif;
    const label = `${nodeName(n)} · ${STATE_LABEL[st]}`;
    return `<button class="node ${st} ${r > 1 ? 'upgrade' : ''} ${n.key === selectedId ? 'selected' : ''} ${n.key === justBought ? 'burst' : ''}" data-key="${esc(n.key)}"
        style="left:${pos[n.key].x}px;top:${pos[n.key].y}px;width:${NODE_W}px" title="${esc(label)}" aria-label="${esc(label)}">
      <span class="orb ${a.icon ? 'art' : ''}">${pic ? `<img src="${esc(pic)}" alt="" loading="lazy" draggable="false">` : `<b>${esc(a.name[0])}</b>`}
        ${r > 1 ? `<span class="roman">${ROMAN[r - 1]}</span>` : ''}${badge(n, st)}</span>
      <span class="price">Nv ${spec.minLevel}${st === 'learned' || st === 'maxed' ? '' : ` · ${spec.cost} pt`}</span>
      <span class="n-name">${esc(a.name)}${r > 1 ? ` ${ROMAN[r - 1]}` : ''}</span>
    </button>`;
  }).join('');

  const g = tree.grimoire;
  const owned = !tree.preview;
  // Abas Grimório | Espírito (só para quem tem um espírito)
  const sp = fullTree?.spiritTree, dm = fullTree?.demonTree;
  const spiritTabs = (sp || dm) && owned ? `<nav class="tree-tabs" aria-label="Árvores">
      <button type="button" class="${treeTab === 'grimorio' ? 'on' : ''}" data-tab="grimorio">${coverImg(fullTree.grimoire.id, 'tab-img')}<span>Grimório ${esc(fullTree.grimoire.name)}</span></button>
      ${sp ? `<button type="button" class="spirit ${treeTab === 'espirito' ? 'on' : ''}" data-tab="espirito">${sp.grimoire.spirit.portrait ? `<img class="tab-img round" src="${esc(sp.grimoire.spirit.portrait)}" alt="">` : ''}<span>Espírito ${esc(sp.grimoire.name)}</span></button>` : ''}
      ${dm ? `<button type="button" class="spirit ${treeTab === 'demonio' ? 'on' : ''}" data-tab="demonio">${dm.grimoire.spirit.portrait ? `<img class="tab-img round" src="${esc(dm.grimoire.spirit.portrait)}" alt="">` : ''}<span>Demônio ${esc(dm.grimoire.name)}</span></button>` : ''}
    </nav>` : '';
  const sg = g.spirit;
  const isDemon = sg?.kind === 'demon';
  const kindName = isDemon ? 'Demônio' : 'Espírito';
  const demonNote = isDemon ? `<div class="notice lineage-note spirit-note">${sg.portrait ? `<img class="crest" src="${esc(sg.portrait)}" alt="">` : ''}<span><b>${esc(sg.title)} ${esc(g.name)}:</b> poder demoníaco de <b>${esc(sg.power)}</b>, vindo do trevo de 5 folhas. ${sg.soon ? 'As magias dele ainda serão definidas.' : `As magias abaixo não dependem do seu grimório e escalam entre um grimório lendário e um mítico (escala de atributo <b>×${num(sg.scaleTo)}</b>); as folhas do trevo também as fortalecem. Se o trevo perder as 5 folhas, o poder vai embora e os pontos gastos voltam.`}</span></div>` : '';
  const spiritNote = isDemon ? demonNote : sg ? `<div class="notice lineage-note spirit-note">${sg.portrait ? `<img class="crest" src="${esc(sg.portrait)}" alt="">` : ''}<span><b>${esc(sg.title)} ${esc(g.name)}:</b> todas as magias do Grimório ${esc(sg.grimoire.name)} ficam muito mais fortes (força de <b>×${num(sg.scaleFrom)}</b> para <b>×${num(sg.growth ? sg.scaleStart : sg.scaleTo)}</b> e <b>+${sg.growth ? sg.powerStart : sg.powerPct}%</b> de força${sg.growth ? `; a cada estágio que ela cresce o bônus sobe, até <b>×${num(sg.scaleTo)}</b> e <b>+${sg.powerPct}%</b>. Estágio atual: <b>${sg.stage} de ${sg.stages}</b>` : ''}). As magias abaixo só existem para quem tem o espírito${sg.needsDive ? ', e a maioria pede o <b>Mergulho Espiritual</b> ligado na batalha' : ''}.</span></div>` : '';
  const learnedCount = tree.abilities.filter(a => a.rank > 0).length;
  const note = owned ? '' : !me?.user
    ? `<div class="notice">Prévia do grimório. ${loginButton()} <span class="muted">para comprar as magias do seu.</span></div>`
    : me.grimoire
      ? `<div class="notice">Prévia: este não é o seu grimório. <a href="#/arvore">Abrir a árvore do ${esc(me.grimoire.name)}</a></div>`
      : '<div class="notice">Prévia. Você ainda não tem grimório: a staff define o seu.</div>';
  const res = (icon, value, text, cls = '') => `<div class="resource ${cls}">${icon}<span><b>${value}</b><small>${text}</small></span></div>`;
  const gain = (isDemon ? tree.affinity?.demons : tree.affinity?.affinity)?.find(a => a.id === g.id)?.gain;
  const legend = (color, icon, text) => `<span><i class="dot" style="--c:${color}">${icon}</i> ${text}</span>`;

  $app.innerHTML = `
    <div class="crumbs"><a href="#/grimorios">Estante de grimórios</a> › <span>${esc(sg ? fullTree.grimoire.name : g.name)}</span>${sg ? ` › <span>${kindName} ${esc(g.name)}</span>` : ''}</div>
    ${spiritTabs}
    <header class="frame tree-head ${sg ? 'spirit-head' : ''}">
      <div class="who">${sg ? (sg.portrait ? `<img class="cover spirit-portrait" src="${esc(sg.portrait)}" alt="${esc(g.name)}">` : '') : coverImg(g.id, 'cover')}<div>
        <div class="kicker">${isDemon ? 'Árvore do poder demoníaco' : sg ? 'Árvore do espírito' : 'Árvore de magias'}</div>
        <h1>${sg ? `${kindName} ${esc(g.name)}` : `Grimório ${esc(g.name)}`}</h1>
        <div class="meta"><span class="tag ${sg ? 'spirit-tag' : `rar-${g.rarity}`}">${esc(g.rarityName)}</span>
          <span>${tree.abilities.length} magia${tree.abilities.length === 1 ? '' : 's'}</span></div>
      </div></div>
      ${owned ? `<div class="resources">
        ${res(ICONS.helm, tree.level, 'Nível')}
        ${res(ICONS.book, `${learnedCount}/${tree.abilities.length}`, 'Aprendidas')}
        ${res('<img class="ico" src="/img/perfil/mana.png" alt="">', tree.skillPoints, tree.skillPoints === 1 ? 'Ponto de habilidade' : 'Pontos de habilidade', tree.skillPoints ? 'hot' : '')}
      </div>` : ''}
    </header>
    ${note}
    ${spiritNote}
    ${tree.affinity ? `<div class="notice lineage-note">${crest(tree.affinity, 'crest')} <span><b>Linhagem ${esc(tree.affinity.name)}:</b> as magias ${isDemon ? 'deste demônio' : 'deste grimório'} ficam cerca de <b>${gain}% mais fortes</b> com o seu sangue.</span></div>` : ''}
    <div class="tree-layout ${g.treeArt ? 'art' : ''}">
      <div class="tree-stage">
        <div class="zoom-bar">
          <button type="button" data-zoom="-" aria-label="Diminuir">${ICONS.minus}</button>
          <output id="zoom-value"></output>
          <button type="button" data-zoom="+" aria-label="Aumentar">${ICONS.plus}</button>
          <button type="button" data-zoom="0">${ICONS.target}<span class="label">Centralizar</span></button>
        </div>
        <div class="frame tree-view ${g.treeArt ? 'art' : ''}" ${g.treeArt ? `style="--tree-art:url('${esc(g.treeArt)}')"` : ''}>
          <div class="tree-sizer"><div class="tree" style="width:${width + 20}px;height:${height + 20}px">
            <svg width="${width + 20}" height="${height + 20}"><g transform="translate(10 10)">${edges}</g></svg><div style="position:absolute;left:10px;top:10px">${nodes}</div></div></div>
        </div>
        <div class="legend">
          ${owned ? `${legend('var(--red-hi)', ICONS.plus, 'Pode aprender')}
          ${legend('#9a6a3a', '', 'Falta nível, atributo ou pontos')}
          ${legend('var(--gold)', ICONS.check, 'Aprendida')}
          ${legend('var(--red)', ICONS.up, 'Tem rank novo liberado')}
          ${legend('#3b3336', ICONS.padlock, 'Bloqueada: aprenda o nó de cima')}` : ''}
          <span>II, III... são melhorias da magia de cima · arraste para mover · Ctrl + rolagem para zoom</span>
        </div>
      </div>
      <aside class="frame detail" id="detail" aria-live="polite"></aside>
    </div>`;

  justBought = null;
  $app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
    if (b.dataset.tab === treeTab) return; // já está nesta aba
    treeTab = b.dataset.tab;
    selectedId = null;
    showTree(fullTree);
  });
  setupTreeView(width + 20, height + 20, g.id);
  $app.querySelectorAll('.node').forEach(el => el.onclick = () => {
    selectedId = el.dataset.key;
    $app.querySelectorAll('.node.selected').forEach(x => x.classList.remove('selected'));
    el.classList.add('selected');
    renderDetail(nodeByKey[selectedId], tree);
    if (window.innerWidth <= 1080) document.getElementById('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  renderDetail(nodeByKey[selectedId], tree);
}

// Zoom, arrastar e centralizar a árvore
function setupTreeView(width, height, grimoireId) {
  const view = $app.querySelector('.tree-view');
  const sizer = view.querySelector('.tree-sizer');
  const treeEl = view.querySelector('.tree');
  const clamp = z => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
  // zoom que faz a árvore caber na caixa (sem ficar pequena demais para ler)
  const fit = () => {
    const css = getComputedStyle(view);
    const w = view.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    const h = view.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
    // no celular pode encolher mais; no computador não passa de 80%, para os nomes continuarem legíveis
    // com fundo próprio a árvore cabe inteira na largura, sem cortar as pontas
    if (view.classList.contains('art')) return Math.max(0.6, Math.min(1.1, w / width));
    return Math.max(window.innerWidth <= 660 ? 0.65 : 0.8, Math.min(1.1, w / width, h / height));
  };
  const apply = z => {
    const old = treeEl._zoom ?? z;
    const cx = view.scrollLeft + view.clientWidth / 2, cy = view.scrollTop + view.clientHeight / 2;
    treeEl._zoom = z;
    treeEl.style.transform = `scale(${z})`;
    sizer.style.width = `${width * z}px`;
    sizer.style.height = `${height * z}px`;
    view.scrollLeft = cx * (z / old) - view.clientWidth / 2;
    view.scrollTop = cy * (z / old) - view.clientHeight / 2;
    document.getElementById('zoom-value').textContent = `${Math.round(z * 100)}%`;
  };
  const center = () => { view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2; view.scrollTop = 0; };

  if (treeZoomOf !== grimoireId) { treeZoom = null; treeZoomOf = grimoireId; }
  apply(treeZoom ?? fit());
  center();

  $app.querySelectorAll('[data-zoom]').forEach(b => b.onclick = () => {
    if (b.dataset.zoom === '0') { treeZoom = null; apply(fit()); center(); return; }
    treeZoom = clamp(treeEl._zoom + (b.dataset.zoom === '+' ? 0.15 : -0.15));
    apply(treeZoom);
  });
  view.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    treeZoom = clamp(treeEl._zoom + (e.deltaY < 0 ? 0.1 : -0.1));
    apply(treeZoom);
  }, { passive: false });
  // arrastar com o mouse (no celular o toque já rola sozinho)
  view.onpointerdown = e => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('.node')) return;
    const start = { x: e.clientX, y: e.clientY, l: view.scrollLeft, t: view.scrollTop };
    view.classList.add('dragging');
    view.setPointerCapture(e.pointerId);
    view.onpointermove = m => { view.scrollLeft = start.l - (m.clientX - start.x); view.scrollTop = start.t - (m.clientY - start.y); };
    view.onpointerup = view.onpointercancel = () => { view.classList.remove('dragging'); view.onpointermove = null; };
  };
}

const rankLine = r => `${r.resourceCost.amount} ${r.resourceCost.resource}${r.cooldown ? ` · recarga ${r.cooldown}` : ''}`;
const nodeName = n => `${n.a.name}${n.r > 1 ? ` (Rank ${ROMAN[n.r - 1]})` : ''}`;
const selLink = n => `<a href="#" data-sel="${esc(n.key)}">${esc(nodeName(n))}</a>`;

// Separa os detalhes do rank em quadros de número (dano, alcance...) e na lista de efeitos
function splitDetails(details) {
  const stats = [], effects = [];
  for (const d of details) {
    let m;
    if ((m = d.match(/^(Dano|Cura|Absorve) (\d+–\d+)(.*)$/))) stats.push({ cls: m[1] === 'Cura' ? 'heal' : 'damage', label: m[1] === 'Absorve' ? 'Absorção' : m[1], value: m[2], extra: m[3].trim() });
    else if ((m = d.match(/^(Alcance|Raio de) (\d+)(?: casas)?$/))) stats.push({ label: m[1] === 'Alcance' ? 'Alcance' : 'Raio', value: m[2] });
    else if ((m = d.match(/^Atributo: (.+)$/))) stats.push({ label: 'Atributo', value: esc(m[1]) });
    else effects.push(d);
  }
  return { stats, effects };
}
const statTile = s => `<div class="stat ${s.cls ?? ''}"><small>${s.label}</small><b>${s.value}</b>${s.extra ? `<span>${esc(s.extra)}</span>` : ''}</div>`;

function renderDetail(n, tree) {
  const el = document.getElementById('detail');
  if (!n) { el.innerHTML = ''; return; }
  const { a, r, spec } = n;
  const st = stateOf(n, tree);
  const parents = n.parents.map(key => tree.nodes.find(x => x.key === key));
  const has = p => p.a.rank >= p.r;
  const children = tree.kids[n.key] || [];
  const isNext = !tree.preview && a.next && a.next.rank === r;
  const owned = st === 'maxed' || st === 'learned';
  const prev = r > 1 && a.ranks[r - 2];
  const later = a.ranks.slice(r);
  const { stats, effects } = splitDetails(spec.details);
  const cost = spec.resourceCost;

  // ✓/✗ só quando é a ficha do jogador e a magia ainda não foi aprendida
  const req = (ok, html) => {
    const check = !tree.preview && !owned;
    return `<li class="${check ? (ok ? 'ok' : 'missing') : ''}">${check ? (ok ? ICONS.check : ICONS.cross) : ICONS.arrow}<span>${html}</span></li>`;
  };
  const attrTotal = id => { const x = me?.attrs?.find(y => y.id === id); return x ? x.value + x.bonus : 0; };
  const reqs = [
    ...(parents.length ? parents.map(p => req(has(p), `Aprender antes ${selLink(p)}`)) : [req(true, 'Início da árvore')]),
    req(tree.level >= spec.minLevel, `Nível ${spec.minLevel}`),
    ...(spec.requires ?? []).map(q => req(attrTotal(q.id) >= q.value, `${q.value} de ${esc(q.name)}${!tree.preview && !owned ? ` <span class="muted">(você tem ${attrTotal(q.id)})</span>` : ''}`)),
    req(tree.skillPoints >= spec.cost, `${spec.cost} ponto${spec.cost === 1 ? '' : 's'} de habilidade`),
  ].join('');

  let action = '';
  if (owned) action = `<div class="done-note">${ICONS.check} ${r > 1 ? `Rank ${ROMAN[r - 1]} comprado` : 'Aprendida'}${st === 'maxed' && a.ranks.length > 1 ? ' · rank máximo' : ''}</div>`;
  else if (isNext) {
    action = `${a.blocker ? `<div class="blocker">${ICONS.padlock}<span>${esc(a.blocker.replace(/\*\*/g, ''))}</span></div>` : ''}
      <button class="btn primary big" id="buy" ${a.blocker ? 'disabled' : ''}>
        ${r === 1 ? 'Aprender' : `Evoluir para rank ${ROMAN[r - 1]}`} · ${spec.cost} pt</button>`;
  } else if (st === 'locked') action = `<div class="blocker">${ICONS.padlock}<span>Compre antes ${esc(parents.filter(p => !has(p)).map(nodeName).join(' e '))}</span></div>`;

  const stateClass = owned ? 'state-learned' : st === 'available' ? 'state-available' : st === 'preview' ? '' : 'state-locked';
  const list = items => `<ul>${items.map(d => `<li>${fxText(d)}</li>`).join('')}</ul>`;

  el.innerHTML = `
    <div class="detail-scroll">
      ${a.gif ? `<img class="demo" src="${esc(a.gif)}" alt="Demonstração de ${esc(a.name)}">` : ''}
      <div class="detail-body">
        <h2>${esc(a.name)}</h2>
        <div class="badges">
          <span class="tag ${stateClass}">${STATE_LABEL[st]}</span>
          <span class="tag">${esc(a.typeLabel)}</span>
          ${a.ranks.length > 1 ? `<span class="tag">Rank ${ROMAN[r - 1]} de ${ROMAN[a.ranks.length - 1]}</span>` : ''}
          ${!tree.preview && a.rank && a.rank !== r ? `<span class="tag">Você tem o rank ${ROMAN[a.rank - 1]}</span>` : ''}
        </div>
        ${a.description ? `<p class="desc">${esc(a.description)}</p>` : '<p></p>'}
        <div class="stats">
          ${a.type === 'passive' ? '' : statTile({ cls: cost.resource === 'mana' ? 'mana' : 'energy', label: cost.resource === 'mana' ? 'Mana' : 'Energia', value: cost.amount })}
          ${spec.cooldown ? statTile({ label: 'Recarga', value: spec.cooldown }) : ''}
          ${stats.map(statTile).join('')}
        </div>
        ${effects.length ? `<h4>Efeitos</h4>${list(effects)}` : ''}
        <h4>Requisitos</h4>
        <ul class="reqs">${reqs}</ul>
        ${children.length ? `<h4>Libera</h4><ul>${children.map(c => `<li>${selLink(c)}</li>`).join('')}</ul>` : ''}
        ${prev ? `<h4>Antes, no rank ${ROMAN[r - 2]}</h4><p class="muted">${rankLine(prev)}</p>${list(prev.details)}` : ''}
        ${later.length ? `<h4>Próximos ranks</h4>${later.map((s, i) => `<details class="ranks-more"><summary>Rank ${ROMAN[r + i]} · nível ${s.minLevel} · ${s.cost} pt · ${rankLine(s)}</summary>${list(s.details)}</details>`).join('')}` : ''}
      </div>
    </div>
    <div class="detail-foot">${action}</div>`;

  el.querySelectorAll('[data-sel]').forEach(l => l.onclick = e => {
    e.preventDefault();
    document.querySelector(`.node[data-key="${CSS.escape(l.dataset.sel)}"]`)?.click();
  });

  const buy = document.getElementById('buy');
  if (buy && !a.blocker) buy.onclick = async () => {
    buy.disabled = true;
    try {
      const res = await api('/api/arvore/comprar', { method: 'POST', body: JSON.stringify({ id: a.id }) });
      const newTree = treeTab === 'espirito' ? res.tree.spiritTree : treeTab === 'demonio' ? res.tree.demonTree : res.tree;
      const freed = [
        ...(res.rank === 1 ? newTree.abilities.filter(x => parentIds(x).includes(a.id) && parentIds(x).every(id => newTree.abilities.find(y => y.id === id)?.rank > 0)).map(x => x.name) : []),
        ...(res.rank < a.ranks.length ? [`Rank ${ROMAN[res.rank]}`] : []),
      ];
      toast(`${res.rank === 1 ? `Você aprendeu ${a.name}!` : `${a.name} subiu para o rank ${ROMAN[res.rank - 1]}!`}${freed.length ? ` Liberou: ${freed.join(', ')}.` : ''}`, 'ok');
      me = await api('/api/me');
      justBought = nodeKey(a.id, res.rank);
      selectedId = justBought;
      showTree(res.tree);
    } catch (err) {
      toast(err.message, 'error');
      buy.disabled = false;
    }
  };
}

async function pageArvore() {
  if (!me?.user) { $app.innerHTML = needLogin('a sua árvore de habilidades'); return; }
  const { tree } = await api('/api/arvore');
  if (!tree) {
    $app.innerHTML = `<div class="panel empty-state">${ICONS.book}<h2>Você ainda não tem um grimório</h2>
      <p class="muted">A partir do nível 3, use <code>/cerimonia</code> na Torre dos Grimórios para receber o seu grimório. A árvore de magias aparece aqui.</p>
      <a class="btn" href="#/grimorios">Conhecer os grimórios</a></div>`;
    return;
  }
  treeTab = 'grimorio';
  selectedId = null;
  showTree(tree);
}
