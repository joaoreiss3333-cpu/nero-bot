// O Santuário (`dungeon.engine: 'raizes'`): três raízes (sorteadas entre cinco), na ordem que o grupo quiser, e cada expedição monta as suas:
// um clima sorteado, de 1 a 3 trechos (com bifurcações e surpresas), um fim de raiz e um nó para decidir.
// A floresta guarda o ânimo (-6 a +6), que muda as lutas e o final. A semente floresce no fim, se for alimentada.
// Nada de run.js é importado: ele passa as funções dele em `api`.
const path = require('path');
const fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { TITLE, BODY, drawCover } = require('../combat/art');
const fx = require('../combat/effects');
const { getProfile } = require('../combat/profiles');
const { effectiveAttrs } = require('../combat/lineages');
const { ATTRIBUTES } = require('../combat/progression');
const R = require('./rules');
const { helpRequest, askWary } = require('./pedidos');

const ASSETS = path.join(__dirname, '..', '..', 'assets', 'dungeons');
const MOOD_MAX = 6;
const TRUST = 3; // a partir daqui a floresta confia (ou, negativo, se revolta)
const BLOOM = 2; // alimentos que fazem a semente florescer

// `pool`: as provas típicas de cada raiz (as de SHARED podem sair em qualquer uma)
const ROOTS = {
  memoria: { name: 'Raiz da Memória', emoji: '🔮', art: 'raiz_memoria.jpg', text: 'âmbar, lembranças presas e perguntas', pool: ['fragmentos', 'ecos', 'seiva', 'ancia'] },
  caca: { name: 'Raiz da Caça', emoji: '🍃', art: 'raiz_caca.jpg', text: 'trilhas, garras e quem corre mais', pool: ['perseguicao', 'ponte', 'ninho', 'emboscada'] },
  pacto: { name: 'Raiz do Pacto', emoji: '🤝', art: 'raiz_pacto.jpg', text: 'gente no caminho e escolhas com preço', pool: ['feridos', 'lenhadores', 'aposta', 'ancia'] },
  sono: { name: 'Raiz do Sono', emoji: '🌱', art: 'semente.jpg', text: 'esporos, sonhos e coisas que não são o que parecem', pool: ['cogumelos', 'ecos', 'fragmentos', 'aposta'] },
  ruina: { name: 'Raiz da Ruína', emoji: '☠️', art: 'desabamento.jpg', text: 'podridão, zumbidos e madeira que estala', pool: ['ninho', 'enxame', 'emboscada', 'ambar'] },
};
const SHARED = ['cogumelos', 'ambar', 'enxame', 'pedido'];

// O que se percebe de um caminho antes de entrar nele
const HINTS = {
  fragmentos: 'estátuas cobertas de musgo', ecos: 'uma voz muito velha', seiva: 'um cheiro doce', ancia: 'alguém cantarolando baixo',
  perseguicao: 'um vulto branco correndo', ponte: 'vento subindo de um buraco', ninho: 'casulos pendurados', emboscada: 'silêncio demais',
  feridos: 'fumaça de fogueira', lenhadores: 'batidas de machado', aposta: 'um barulho de dados', cogumelos: 'um brilho colorido no chão',
  pedido: 'alguém chamando por socorro', ambar: 'um zumbido no alto', enxame: 'um rumor que cresce',
};

// Cada raiz sorteia um clima
const CLIMATES = {
  calma: { name: 'Calma', text: 'Nada fora do comum. Por enquanto.' },
  florada: { name: 'Florada', text: 'Flores por toda parte: cada trecho vencido fecha um pouco das feridas.' },
  esporos: { name: 'Esporos', text: 'O ar está sujo: quem luta aqui pode começar envenenado.' },
  fome: { name: 'Raízes famintas', text: 'As raízes sugam um pouco de mana e energia a cada trecho.' },
  nevoa: { name: 'Névoa', text: 'Não dá para perceber o que há em cada caminho.' },
  fartura: { name: 'Fartura', text: 'O âmbar brota à toa: há um achado a mais no fim da raiz.' },
  olhar: { name: 'Olhar da árvore', text: 'A floresta está atenta: o ânimo muda em dobro aqui.' },
  lodo: { name: 'Lodo', text: 'O chão agarra os pés: quem luta aqui começa mais lento.' },
};

// ---------- Ânimo da floresta ----------

const moodText = mood => (mood >= TRUST ? '🌿 **A floresta confia em vocês.**'
  : mood > 0 ? '🌱 A floresta está curiosa.'
    : mood === 0 ? '🍃 A floresta observa em silêncio.'
      : mood > -TRUST ? '🥀 A floresta está desconfiada.' : '🔥 **A floresta está furiosa.**');

// Muda o ânimo e devolve a linha que conta o que aconteceu
function feel(run, amount) {
  const s = run.expedition;
  if (s.climate === 'olhar') amount *= 2;
  s.mood = Math.max(-MOOD_MAX, Math.min(MOOD_MAX, s.mood + amount));
  return `-# ${amount > 0 ? '🌿 A floresta gostou disso' : '🥀 A floresta não gostou disso'} (ânimo ${s.mood > 0 ? '+' : ''}${s.mood}).`;
}

// O painel: a árvore, as três raízes, o ânimo e a semente
async function treeImage(dungeon, state) {
  const width = 1200, height = 800;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#14201a';
  ctx.fillRect(0, 0, width, height);
  const file = path.join(ASSETS, dungeon.id, 'arvore.jpg');
  if (fs.existsSync(file)) drawCover(ctx, await loadImage(file), 0, 0, width, height);
  // a floresta muda de cor com o ânimo
  if (state.mood) { ctx.fillStyle = state.mood > 0 ? `rgba(70,220,120,${state.mood * 0.025})` : `rgba(200,30,20,${-state.mood * 0.045})`; ctx.fillRect(0, 0, width, height); }

  const label = (text, x, y, size, color = '#eadfc4', font = BODY) => {
    ctx.font = `bold ${size}px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = 7; ctx.strokeStyle = '#0b090a'; ctx.strokeText(text, x, y);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
  };
  const box = (x, y, w, h) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fillStyle = 'rgba(8,10,8,0.84)'; ctx.fill(); ctx.strokeStyle = '#0b090a'; ctx.lineWidth = 7; ctx.stroke(); ctx.strokeStyle = '#d6ab4e'; ctx.lineWidth = 3; ctx.stroke(); };
  // sombra embaixo, para os quadros não brigarem com a arte
  const shade = ctx.createLinearGradient(0, 430, 0, height);
  shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.75)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 430, width, height - 430);

  (state.roots ?? Object.keys(ROOTS).slice(0, 3)).forEach((id, i) => {
    const root = ROOTS[id];
    const x = 30 + i * 390;
    const result = state.done.get(id);
    box(x, 560, 360, 100);
    label(root.name, x + 180, 590, 42, '#eadfc4', TITLE);
    label(result === 'curar' ? 'CURADA' : result === 'cortar' ? 'CORTADA' : 'à espera', x + 180, 634, 32, result === 'curar' ? '#7ee08a' : result === 'cortar' ? '#e06a55' : '#9c948a');
  });

  box(30, 680, 1140, 96);
  label('Fúria', 92, 728, 38, '#e06a55', TITLE);
  for (let i = 0; i < MOOD_MAX * 2 + 1; i++) {
    const value = i - MOOD_MAX;
    const lit = value === 0 ? true : value > 0 ? state.mood >= value : state.mood <= value;
    ctx.beginPath(); ctx.arc(180 + i * 46, 728, value === state.mood ? 22 : 15, 0, Math.PI * 2);
    ctx.fillStyle = !lit ? '#33312c' : value > 0 ? '#5fd46a' : value < 0 ? '#d0524a' : '#d6ab4e';
    ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#0b090a'; ctx.stroke();
  }
  label('Confiança', 830, 728, 38, '#7ee08a', TITLE);
  label(`Semente ${Math.min(state.seed, BLOOM)}/${BLOOM}`, 1040, 728, 36, state.seed >= BLOOM ? '#ffe14a' : '#eadfc4', TITLE);
  return { name: 'arvore.jpg', buffer: await canvas.encode('jpeg', 86) };
}

// ---------- Lutas ----------

const OBJECTIVES = {
  parasitas: '☠️ **O guardião está doente.** Derrubem os **outros inimigos primeiro** e ele se liberta (a floresta agradece). Matar o guardião antes a fere.',
  seiva: '🌿 **As raízes alimentam os inimigos:** enquanto o primeiro deles estiver de pé, todos se curam a cada rodada.',
  incendio: '🔥 **Vão atear fogo:** derrubem o **primeiro inimigo** antes da **rodada 3**, ou a floresta queima.',
};

const setup = (run, { objective, hurtFraction = 0 } = {}) => battle => {
  const mood = run.expedition?.mood ?? 0;
  for (const p of battle.players.filter(q => !q.npc)) {
    if (hurtFraction) p.hp = Math.max(1, p.hp - Math.round(p.maxHp * hurtFraction));
    // floresta revoltada agarra os pés; floresta amiga fecha um pouco das feridas
    if (mood <= -TRUST) fx.applyEffect(p, 'preso', { turns: 1 });
    if (mood >= TRUST) p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.1));
  }
  const climate = run.expedition?.climate;
  for (const p of battle.players.filter(q => !q.npc)) {
    if (climate === 'lodo') fx.applyEffect(p, 'lentidao', { turns: 2 });
    if (climate === 'esporos' && Math.random() < 0.5) fx.applyEffect(p, 'envenenado', { turns: 2, power: Math.max(1, Math.round(p.maxHp * 0.02)) });
  }
  battle.dungeon.engine = 'raizes';
  if (objective) {
    Object.assign(battle.dungeon, { objective, leaderFoe: battle.players.find(p => p.npc)?.id, round: battle.round, runId: run.id });
    battle.dungeon.run = run;
  }
};

// Uma criatura caiu. Retorna o texto extra.
function onFall(battle, creature) {
  const d = battle.dungeon;
  if (d.objective !== 'parasitas' || d.done) return '';
  const leader = battle.players.find(p => p.id === d.leaderFoe);
  if (creature.id === d.leaderFoe) {
    d.done = true;
    return `🥀 O guardião morreu ainda doente.\n${feel(d.run, -1)}`;
  }
  if (!leader || leader.hp <= 0 || battle.players.some(p => p.npc && p !== leader && p.hp > 0)) return '';
  d.done = true;
  leader.hp = 0;
  return `✨ Sem os parasitas, **${leader.name}** se acalma, faz uma reverência e vai embora.\n${feel(d.run, 1)}`;
}

// Começo de cada turno. Retorna o texto do que o objetivo fez (ou '').
function onTurn(battle) {
  const d = battle.dungeon;
  const foes = battle.players.filter(p => p.npc && p.hp > 0);
  const leader = foes.find(p => p.id === d.leaderFoe);
  if (d.objective === 'seiva' && leader && battle.round > d.round) {
    d.round = battle.round;
    const healed = foes.filter(p => p.hp < p.maxHp);
    for (const p of healed) p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.08));
    return healed.length ? `🌿 A seiva sobe pelas raízes: **${healed.map(p => p.name).join(', ')}** se curou um pouco.` : '';
  }
  if (d.objective === 'incendio' && !d.done && battle.round >= 3) {
    d.done = true;
    if (!leader) return '';
    const burned = battle.players.filter(p => !p.npc && p.hp > 0).map(p => {
      const damage = Math.max(0, Math.min(p.hp - 1, Math.round(p.maxHp * 0.2)));
      p.hp -= damage;
      return `${p.name} -${damage} ❤️`;
    }).join(' · ');
    return `🔥 **O fogo se espalhou!** ${burned}\n${feel(d.run, -2)}`;
  }
  return '';
}

async function commonFight(run, api, intro, extra = {}) {
  const options = run.dungeon.fights.filter(f => !run.usedFights.has(f.id) && (!extra.filter || extra.filter(f)));
  const chosen = R.pick(options.length ? options : run.dungeon.fights);
  run.usedFights.add(chosen.id);
  const won = await api.fight(run, 'combate', { fight: chosen, intro: `⚔️ ${intro}\n${chosen.text}`, setup: setup(run, extra) });
  if (won) remember(run, chosen);
  return won;
}

// A árvore guarda o que aconteceu, para perguntar depois
function remember(run, fight) {
  const names = fight.side ? [] : [...new Set(fight.enemies)].map(id => run.dungeon.enemies[id].name);
  if (names.length) run.expedition.seen.push(...names);
}

// ---------- Provas da Raiz da Memória ----------

const SPIRITS = ['Cervo', 'Coruja', 'Raposa', 'Tartaruga'];
const permutations = list => (list.length < 2 ? [list] : list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map(rest => [x, ...rest])));

// Quatro espíritos em fila: cada jogador só vê os pedaços dele; juntando todos, só uma ordem serve
function fragments() {
  const answer = R.shuffle(SPIRITS);
  const pos = (order, s) => order.indexOf(s);
  const facts = [];
  for (const a of SPIRITS) {
    const i = pos(answer, a);
    facts.push(i === 0 || i === 3
      ? { text: `**${a}** está numa das pontas.`, test: o => pos(o, a) === 0 || pos(o, a) === 3 }
      : { text: `**${a}** não está em nenhuma ponta.`, test: o => pos(o, a) === 1 || pos(o, a) === 2 });
    for (const b of SPIRITS) {
      const j = pos(answer, b);
      if (i < j) facts.push({ text: `**${a}** está em algum lugar à esquerda de **${b}**.`, test: o => pos(o, a) < pos(o, b) });
      if (j === i + 1) facts.push({ text: `**${a}** está colado à esquerda de **${b}**.`, test: o => pos(o, b) === pos(o, a) + 1 });
      if (a < b && Math.abs(i - j) > 1) facts.push({ text: `**${a}** e **${b}** não estão lado a lado.`, test: o => Math.abs(pos(o, a) - pos(o, b)) > 1 });
    }
  }
  const all = permutations(SPIRITS);
  const solutions = list => all.filter(o => list.every(f => f.test(o))).length;
  let clues = [];
  for (const fact of R.shuffle(facts)) {
    if (solutions([...clues, fact]) < solutions(clues)) clues.push(fact);
    if (solutions(clues) === 1) break;
  }
  for (const fact of [...clues]) if (solutions(clues.filter(f => f !== fact)) === 1) clues = clues.filter(f => f !== fact);
  const text = o => o.join(', ');
  const wrong = R.shuffle(all.filter(o => text(o) !== text(answer))).slice(0, 3);
  const options = R.shuffle([answer, ...wrong]).map(o => ({ id: text(o), label: text(o) }));
  return { clues: clues.map(f => f.text), options, answer: text(answer) };
}

const PRIZE = { title: '✅ A árvore se abriu', image: 'bau_aberto.jpg' };

const TRIALS = {
  async fragmentos(run, api) {
    const data = fragments();
    const image = api.art(run.dungeon, 'fragmentos.jpg');
    const group = api.alive(run);
    const clues = Object.fromEntries(group.map((m, i) => [m.id, data.clues.filter((_, k) => k % group.length === i)]));
    const choice = await api.ask(run, {
      body: `## 🔮 As quatro estátuas-espírito\nAs estátuas foram tiradas do lugar. Qual era a ordem **original**, da esquerda para a direita?\n${group.length > 1 ? '**Cada um só vê o seu pedaço da lembrança.** Toquem em *Ver meu fragmento* e contem um ao outro.' : 'Toque em *Ver meu fragmento* para ler a lembrança.'}${api.status(run)}`,
      options: data.options, image, clues,
    });
    if (run.over) return;
    if (choice === data.answer) return void (await api.reveal(run, 'reliquia', { ...PRIZE, text: `A ordem certa era mesmo **${data.answer}**.` }));
    await run.channel.send(api.card(`## ❌ Ordem errada\nEra **${data.answer}**. Os olhos das estátuas queimaram.\n${api.hurt(run, 0.22)}`, { image }));
  },

  async ecos(run, api) {
    const image = api.art(run.dungeon, 'ecos.jpg');
    const state = run.expedition;
    const creatures = Object.values(run.dungeon.enemies).filter(e => e.side === 'fera' && e.kind === 'combate').map(e => e.name);
    const questions = [];
    if (state.seen.length) {
      const right = R.pick(state.seen);
      questions.push({ text: 'Qual destas criaturas **o grupo já enfrentou** aqui?', right, wrong: creatures.filter(c => !state.seen.includes(c)) });
    }
    if (state.order.length > 1) {
      questions.push({ text: 'Em qual raiz vocês **entraram primeiro**?', right: ROOTS[state.order[0]].name, wrong: Object.values(ROOTS).map(r => r.name).filter(n => n !== ROOTS[state.order[0]].name) });
    }
    // sem lembrança nenhuma ainda, a árvore pergunta sobre ela mesma
    questions.push(...(questions.length ? [] : [
      { text: '*"Nasço fechada, abro para o sol, caio e viro comida de quem me fez. O que sou?"*', right: 'Uma folha', wrong: ['Uma semente', 'Uma raiz', 'A chuva', 'A noite'] },
      { text: '*"Quanto mais me cortam os braços, mais fundo eu finco os pés. O que sou?"*', right: 'Uma árvore podada', wrong: ['Um rio', 'Uma montanha', 'Um espírito', 'O vento'] },
    ]));
    const q = R.pick(questions);
    const options = R.shuffle([q.right, ...R.shuffle(q.wrong).slice(0, 3)]).map((label, i) => ({ id: `e${i}`, label }));
    const choice = await api.ask(run, { body: `## 🔮 A árvore pergunta\n${q.text}${api.status(run)}`, options, image });
    if (run.over) return;
    if (options.find(o => o.id === choice).label === q.right) {
      api.restore(run, 0.3);
      return void (await api.reveal(run, 'raro', { ...PRIZE, text: `*"Vocês prestam atenção."* A mana e a energia voltam um pouco.\n${feel(run, 1)}` }));
    }
    await run.channel.send(api.card(`## ❌ *"Vocês não lembram."*\nEra **${q.right}**.\n${api.hurt(run, 0.15)}\n${feel(run, -1)}`, { image }));
  },

  async seiva(run, api) {
    const image = api.art(run.dungeon, 'seiva.jpg');
    const group = api.alive(run);
    const sap = R.pick([
      { name: 'O poço de seiva dourada', heal: 0.5, price: 0.2, prize: 'reliquia', gift: 'uma relíquia' },
      { name: 'O poço de seiva clara', heal: 0.7, price: 0.3, prize: 'reliquia', gift: 'uma relíquia' },
      { name: 'O poço de seiva rala', heal: 0.3, price: 0.1, prize: 'raro', gift: 'um achado raro' },
    ]);
    const votes = await api.ask(run, {
      body: `## 💧 ${sap.name}\nCada um decide **por si e em segredo**.\n**Beber:** recupera ${Math.round(sap.heal * 100)}% da vida, mas a floresta sente.\n**Oferecer sangue:** perde ${Math.round(sap.price * 100)}% da vida, e a floresta retribui com ${sap.gift} só para você.\n**Passar:** nada acontece.${api.status(run)}`,
      options: [{ id: 'beber', label: 'Beber' }, { id: 'oferecer', label: 'Oferecer sangue' }, { id: 'passar', label: 'Passar' }],
      image, secret: true,
    });
    if (run.over) return;
    const who = choice => group.filter(m => votes.get(m.id) === choice);
    const lines = [];
    const drinkers = who('beber'), givers = who('oferecer');
    for (const m of drinkers) api.heal(run, sap.heal, [m]);
    if (drinkers.length) lines.push(`🍯 Beberam: **${drinkers.map(m => m.name).join(', ')}**.\n${feel(run, drinkers.length > 1 ? -2 : -1)}`);
    if (givers.length) lines.push(`🩸 Ofereceram: ${api.hurt(run, sap.price, givers)}\n${api.give(run, givers, sap.prize)}\n${feel(run, 1)}`);
    await run.channel.send(api.card(`## 💧 O poço se fecha\n${lines.join('\n') || 'Ninguém tocou na seiva.'}`, { image }));
  },

  // ---------- Provas da Raiz da Caça ----------

  async perseguicao(run, api) {
    const image = api.art(run.dungeon, 'perseguicao.jpg');
    const MOVES = {
      destreza: { label: 'Cortar caminho', terrain: ['As raízes formam atalhos estreitos, para quem for ágil.', 'Há troncos caídos em escada por cima da curva que ele vai fazer.'] },
      inteligencia: { label: 'Ler o rastro', terrain: ['O rastro se divide em três, e só um é de verdade.', 'Ele sumiu: restam folhas viradas e o silêncio dos pássaros.'] },
      resistencia: { label: 'Aguentar o ritmo', terrain: ['É uma subida longa e reta, sem onde se esconder.', 'O ar fica pesado de esporos: ganha quem não parar.'] },
      forca: { label: 'Abrir na marra', terrain: ['Uma cortina de cipós grossos fecha a trilha.', 'Um tronco podre bloqueia a passagem por onde ele entrou.'] },
    };
    const goal = R.rand(2, 4), limit = R.rand(2, 3);
    const ways = R.shuffle(Object.keys(MOVES)).slice(0, 3);
    await run.channel.send(api.card(`## 🍃 O cervo branco\nEle carrega um fruto dourado na galhada. Desta vez, alcancem-no **${goal} vezes** antes de errar **${limit} vezes**.\n-# Leiam o terreno: cada trecho favorece um jeito de correr.`, { image }));
    let gain = 0, lost = 0, last = null;
    while (gain < goal && lost < limit) {
      await api.pause();
      const attr = R.pick(ways.filter(a => a !== last));
      last = attr;
      const choice = await api.ask(run, {
        body: `## 🍃 Na trilha\n${'🟢'.repeat(gain)}${'⚪'.repeat(goal - gain)} alcance · ${'🔴'.repeat(lost)}${'⚪'.repeat(limit - lost)} tropeços\n\n*${R.pick(MOVES[attr].terrain)}*${api.status(run)}`,
        options: ways.map(id => ({ id, label: `${MOVES[id].label} (${ATTRIBUTES[id]})` })),
        image,
      });
      if (run.over) return;
      const hero = api.best(run, choice);
      // ler o terreno certo vale muito; errar a leitura ainda dá uma chance pequena
      const ok = Math.random() < R.testChance(hero.points, run.level) * (choice === attr ? 1.45 : 0.45);
      if (ok) gain++; else lost++;
      await run.channel.send(api.card(`${ok ? '🟢' : '🔴'} **${hero.member.name}** ${ok ? 'ganhou terreno.' : 'tropeçou.'}${ok ? '' : `\n${api.hurt(run, 0.06)}`}`));
    }
    if (gain < goal) return void (await run.channel.send(api.card('## 🍃 O cervo sumiu\nSó ficou o cheiro de folha nova.', { image })));
    await api.pause();
    const choice = await api.ask(run, {
      body: `## 🍃 Encurralado\nO cervo para, ofegante, e encara o grupo.${api.status(run)}`,
      options: [{ id: 'fruto', label: 'Pegar só o fruto' }, { id: 'galhada', label: 'Cortar a galhada' }],
      image,
    });
    if (run.over) return;
    if (choice === 'fruto') return void (await api.reveal(run, 'raro', { ...PRIZE, text: `O cervo abaixa a cabeça e deixa o fruto cair.\n${feel(run, 1)}` }));
    await api.reveal(run, 'reliquia', { ...PRIZE, title: '🥀 A galhada é de vocês', text: `O grito dele atravessa o santuário inteiro.\n${feel(run, -2)}` });
  },

  async ponte(run, api) {
    const image = api.art(run.dungeon, 'ponte.jpg');
    const group = api.alive(run);
    const bridge = R.pick([
      { name: 'A ponte viva', each: 1.5, cost: 0.06 },
      { name: 'A ponte viva', each: 2, cost: 0.07 },
      { name: 'A ponte velha e faminta', each: 2, cost: 0.1 },
      { name: 'O abismo largo', each: 2.5, cost: 0.06 },
    ]);
    const need = Math.ceil(group.length * bridge.each);
    const votes = await api.ask(run, {
      body: `## 🌿 ${bridge.name}\nA ponte precisa de **${need} ❤️ de vida** para crescer. Cada um escolhe **em segredo** quanto dá.\nCada ❤️ custa **${Math.round(bridge.cost * 100)}%** da sua vida. Se faltar, a ponte quebra e todos se machucam. Quem der menos fica com as mãos livres para pegar o que está preso nas raízes.${api.status(run)}`,
      options: [0, 1, 2, 3].map(n => ({ id: String(n), label: n ? '❤️'.repeat(n) : 'Nada' })),
      image, secret: true,
    });
    if (run.over) return;
    const gave = group.map(m => ({ m, n: Number(votes.get(m.id) ?? 0) }));
    const total = gave.reduce((s, g) => s + g.n, 0);
    const lines = gave.map(({ m, n }) => `**${m.name}** deu ${n ? '❤️'.repeat(n) : 'nada'}`);
    for (const { m, n } of gave) if (n) api.hurt(run, bridge.cost * n, [m]);
    if (total < need) {
      return void (await run.channel.send(api.card(`## ❌ A ponte quebrou (${total}/${need})\n${lines.join('\n')}\nTodos caíram entre os galhos.\n${api.hurt(run, 0.2)}`, { image })));
    }
    // quem deu menos que os outros aproveitou para pegar; sozinho, ou todos iguais, ganham todos
    const least = Math.min(...gave.map(g => g.n));
    const grabbers = gave.filter(g => g.n === least).map(g => g.m);
    await run.channel.send(api.card(`## ✅ A ponte cresceu (${total}/${need})\n${lines.join('\n')}\n\nAtravessando, pegaram o que estava preso:\n${api.give(run, grabbers, 'raro')}`, { image }));
  },

  async ninho(run, api) {
    const image = api.art(run.dungeon, 'guardiao.jpg');
    const choice = await api.ask(run, {
      body: `## ☠️ Um ninho na raiz\nAlgo dorme enrolado num casulo de cipós, em cima de um punhado de âmbar.${api.status(run)}`,
      options: [{ id: 'lutar', label: 'Limpar o ninho' }, { id: 'roubar', label: 'Roubar o âmbar (Destreza)' }, { id: 'volta', label: 'Dar a volta' }],
      image,
    });
    if (run.over) return;
    if (choice === 'volta') return void (await run.channel.send(api.card('O grupo passou longe, sem um ruído.', { image })));
    if (choice === 'roubar') {
      const hero = api.best(run, 'destreza');
      if (Math.random() < Math.min(0.95, R.testChance(hero.points, run.level) * (0.6 + Math.random() * 0.65))) {
        return void (await api.reveal(run, 'raro', { ...PRIZE, text: `${hero.member.name} tirou o âmbar sem acordar ninguém.` }));
      }
      await run.channel.send(api.card(`**${hero.member.name}** puxou o cipó errado.`, { image }));
    }
    const won = await commonFight(run, api, 'O ninho acorda!', { filter: f => !f.side });
    if (won) await api.reveal(run, 'raro', { ...PRIZE, title: '🎒 O âmbar do ninho', text: `O santuário respira melhor sem aquilo.\n${feel(run, 1)}` });
  },

  // ---------- Provas da Raiz do Pacto ----------

  async feridos(run, api) {
    const image = api.art(run.dungeon, 'feridos.jpg');
    const choice = await api.ask(run, {
      body: `## 🤝 Feridos no caminho\nGente de **${R.pick(['Diamond', 'Spade', 'Heart'])}**, caída ao lado de uma fogueira. *"${R.pick(['Por favor... só até conseguirmos andar.', 'Não temos como pagar agora. Mas pagamos.', 'Alguma coisa nas raízes pegou a gente.', 'Só um pouco de magia, e seguimos.'])}"*${api.status(run)}`,
      options: [{ id: 'curar', label: 'Cuidar deles (mana)' }, { id: 'saquear', label: 'Levar as bolsas' }, { id: 'ignorar', label: 'Seguir em frente' }],
      image,
    });
    if (run.over) return;
    if (choice === 'curar') {
      if (Math.random() < 0.3) {
        await run.channel.send(api.card('## 🤝 Era encenação\nAs "feridas" eram tinta. Os três se levantam com as armas na mão.', { image }));
        await api.pause();
        const won = await commonFight(run, api, 'Uma armadilha!', { filter: f => f.side, hurtFraction: 0.08 });
        if (won) await api.reveal(run, 'raro', { ...PRIZE, title: '🎒 As bolsas dos impostores', text: 'Havia coisas de muita gente aqui.' });
        return;
      }
      run.expedition.debt = true;
      return void (await run.channel.send(api.card(`## 🤝 Eles não vão esquecer\n*"A gente devolve isso."*\n${api.drain(run, 'mana', 0.25)}\n${feel(run, 1)}`, { image })));
    }
    if (choice === 'saquear') {
      await api.reveal(run, 'raro', { ...PRIZE, title: '🎒 As bolsas', text: `Eles não tinham como impedir.\n${feel(run, -1)}` });
      if (run.over || Math.random() < 0.5) return;
      await api.pause();
      return void (await commonFight(run, api, 'Os companheiros deles chegaram, e viram tudo.', { filter: f => f.side }));
    }
    await run.channel.send(api.card('O grupo passou sem olhar para trás.', { image }));
  },

  async lenhadores(run, api) {
    const image = api.art(run.dungeon, 'lenhadores.jpg');
    const choice = await api.ask(run, {
      body: `## 🪓 Machados na raiz\nSoldados de **${R.pick(['Diamond', 'Spade', 'Heart'])}** cortam uma raiz sagrada. Quem manda acena: *"${R.pick(['Ajudem, e a gente divide.', 'Tem âmbar para todo mundo. Peguem um machado.', 'Ou ajudam, ou saem da frente.'])}"*${api.status(run)}`,
      options: [{ id: 'lutar', label: 'Expulsá-los' }, { id: 'ajudar', label: 'Ajudar a cortar' }, { id: 'convencer', label: 'Convencer a irem embora (Inteligência)' }],
      image,
    });
    if (run.over) return;
    if (choice === 'ajudar' && Math.random() < 0.35) {
      await run.channel.send(api.card('## 🗡️ Passaram a perna em vocês\nCom a raiz no chão, o chefe deles muda de ideia: *"Âmbar demais para dividir."* Os machados se viram para o grupo.', { image }));
      await api.pause();
      const won = await commonFight(run, api, 'Os lenhadores traíram o trato!', { filter: f => f.side, hurtFraction: 0.08 });
      if (won) await api.reveal(run, 'raro', { ...PRIZE, title: '🎒 O que iam levar', text: `Ao menos o âmbar ficou com vocês.\n${feel(run, -1)}` });
      return;
    }
    if (choice === 'ajudar') {
      return void (await api.reveal(run, 'reliquia', { ...PRIZE, title: '🪓 A raiz caiu', text: `A divisão foi justa. A floresta não achou.\n${feel(run, -2)}` }));
    }
    if (choice === 'convencer') {
      const hero = api.best(run, 'inteligencia');
      if (Math.random() < Math.min(0.95, R.testChance(hero.points, run.level) * (0.6 + Math.random() * 0.65))) {
        return void (await run.channel.send(api.card(`## 🤝 Foram embora\n${hero.member.name} contou o que a árvore faz com quem a corta.\n${feel(run, 2)}`, { image })));
      }
      await run.channel.send(api.card(`Eles riram de **${hero.member.name}** e levantaram os machados.`, { image }));
    }
    const won = await commonFight(run, api, 'Os lenhadores atacam!', { filter: f => f.side, objective: 'incendio' });
    if (won) await api.reveal(run, 'raro', { ...PRIZE, title: '🎒 O que iam levar', text: `As raízes se fecham sobre o corte.\n${feel(run, 1)}` });
  },
};


// Tira um achado sorteado da mochila de cada um que tiver algum. Retorna as linhas.
function takeFinds(run, api, members = api.alive(run)) {
  return members.filter(m => Object.keys(run.bag[m.id]).length).map(m => {
    const id = R.pick(Object.keys(run.bag[m.id]));
    const qty = run.bag[m.id][id];
    delete run.bag[m.id][id];
    return { m, id, qty, line: `**${m.name}:** ${R.lootText({ [id]: qty })}` };
  });
}

Object.assign(TRIALS, {
  async pedido(run, api) { await helpRequest(run, api, { setup: setup(run) }); },

  async cogumelos(run, api) {
    const image = api.art(run.dungeon, 'cogumelos.jpg');
    const EFFECTS = {
      vida: 'fecha feridas', folego: 'devolve o fôlego', achado: 'esconde um achado', murcho: 'seca a mana', sorte: 'agrada a floresta', veneno: 'é veneno puro',
    };
    const effects = R.shuffle(['veneno', ...R.shuffle(['vida', 'folego', 'achado', 'murcho', 'sorte']).slice(0, 2)]);
    const known = R.shuffle(effects).map(e => EFFECTS[e]).join(', um ');
    let options = ['Vermelho', 'Azul', 'Dourado'].map((label, i) => ({ id: String(i), label }));
    const body = `## 🌱 Três cogumelos\nDesta vez, um ${known}. As cores não dizem nada.`;
    let choice = await api.ask(run, { body: body + api.status(run), options: [...options, { id: 'estudar', label: '🔮 Estudar (Inteligência)' }, { id: 'nada', label: 'Não comer' }], image });
    if (choice === 'estudar') {
      const hero = api.best(run, 'inteligencia');
      let hint = `**${hero.member.name}** não reconheceu nenhum.`;
      if (Math.random() < R.testChance(hero.points, run.level)) {
        const bad = String(effects.indexOf('veneno'));
        hint = `**${hero.member.name}** tem certeza: o **${options[bad].label}** é o veneno.`;
        options = options.filter(o => o.id !== bad);
      }
      choice = await api.ask(run, { body: `${body}\n\n🔮 ${hint}`, options: [...options, { id: 'nada', label: 'Não comer' }], image });
    }
    if (run.over || choice === 'nada') return;
    const effect = effects[Number(choice)];
    if (effect === 'achado') return void (await api.reveal(run, 'raro', { ...PRIZE, title: '🌱 Algo dentro do cogumelo', text: 'Ele se abriu como uma bolsa.' }));
    let text;
    if (effect === 'vida') { api.heal(run, 0.45); text = '❤️ As feridas se fecham (+45% de vida).'; }
    else if (effect === 'folego') { api.restore(run, 0.6); text = '🔷⚡ O fôlego volta (+60% de mana e energia).'; }
    else if (effect === 'murcho') text = `A boca amarga, e a magia some.\n${api.drain(run, 'mana', 0.35)}`;
    else if (effect === 'sorte') text = `Um perfume bom sobe até a copa.\n${feel(run, 2)}`;
    else text = `☠️ Era o veneno.\n${api.hurt(run, 0.25)}`;
    await run.channel.send(api.card(text, { image }));
  },

  async ambar(run, api) {
    const image = api.art(run.dungeon, 'arvore_ambar.jpg');
    const found = [];
    const hive = R.pick([
      { text: 'uma colmeia quieta no meio deles', risks: [0.15, 0.3, 0.45] },
      { text: 'uma colmeia zumbindo no meio deles', risks: [0.25, 0.45, 0.65] },
      { text: 'uma colmeia enorme e furiosa no meio deles', risks: [0.35, 0.55, 0.75], rich: true },
    ]);
    for (const [i, risk] of hive.risks.entries()) {
      const choice = await api.ask(run, {
        body: `## 🍯 A árvore de âmbar\nHá frutos de âmbar lá em cima, e ${hive.text}.${hive.rich ? ' Os frutos são dos maiores.' : ''}\nChance de a colmeia cair: **${Math.round(risk * 100)}%**.${found.length ? `\nNo chão, **${found.length}** achado(s) esperando.` : ''}${api.status(run)}`,
        options: [{ id: 'sacudir', label: i ? 'Sacudir de novo' : 'Sacudir' }, { id: 'pegar', label: found.length ? 'Recolher e sair' : 'Deixar para lá' }],
        image,
      });
      if (run.over) return;
      if (choice === 'pegar') break;
      if (Math.random() < risk) return void (await run.channel.send(api.card(`## ❌ A colmeia caiu\nO grupo fugiu e largou tudo.\n${api.hurt(run, 0.22)}`, { image })));
      found.push(i === 2 ? 'reliquia' : i || hive.rich ? 'raro' : 'comum');
    }
    for (const kind of found) await api.reveal(run, kind, { ...PRIZE, title: '🍯 Âmbar recolhido', text: 'O grupo dividiu o que caiu.' });
  },

  async enxame(run, api) {
    const image = api.art(run.dungeon, 'enxame.jpg');
    const SWARMS = [
      { name: 'Uma nuvem de vespas', cost: 0.3, hit: 0.22, ways: { resistencia: 'Ficar imóvel', destreza: 'Correr' } },
      { name: 'Um rio de formigas vermelhas', cost: 0.25, hit: 0.18, ways: { destreza: 'Saltar pelas raízes', forca: 'Atravessar na marra' } },
      { name: 'Uma revoada de morcegos cegos', cost: 0.2, hit: 0.2, ways: { inteligencia: 'Enganar com barulho', resistencia: 'Aguentar agachado' } },
      { name: 'Uma praga de gafanhotos brilhantes', cost: 0.4, hit: 0.28, ways: { forca: 'Abanar as capas', inteligencia: 'Achar um abrigo' } },
    ];
    const swarm = R.pick(SWARMS);
    const votes = await api.ask(run, {
      body: `## ☠️ O enxame\n${swarm.name} desce o corredor. **Cada um escolhe o seu jeito**, em segredo.\n${Object.entries(swarm.ways).map(([a, l]) => `**${l}** (${ATTRIBUTES[a]})`).join(' · ')} · **Barreira de mana** (${Math.round(swarm.cost * 100)}% de mana, sem risco)${api.status(run)}`,
      options: [...Object.entries(swarm.ways).map(([id, label]) => ({ id, label })), { id: 'mana', label: 'Barreira de mana' }],
      image, secret: true,
    });
    if (run.over) return;
    const lines = api.alive(run).map(m => {
      const how = votes.get(m.id) ?? Object.keys(swarm.ways)[0];
      if (how === 'mana') { api.spend(run, m, 'mana', swarm.cost); return `🔷 **${m.name}** passou dentro da barreira.`; }
      const points = effectiveAttrs(getProfile(m.id))[how] ?? 0;
      return Math.random() < R.testChance(points, run.level) ? `✅ **${m.name}** passou sem uma picada.` : `❌ ${api.hurt(run, swarm.hit, [m])}`;
    });
    await run.channel.send(api.card(`## ☠️ O enxame passou\n${lines.join('\n')}`, { image }));
  },

  async aposta(run, api) {
    const image = api.art(run.dungeon, 'aposta.jpg');
    let number = R.rand(1, 9), wins = 0;
    while (wins < 3) {
      const choice = await api.ask(run, {
        body: `## 🍃 A raposa dos dados\nSaiu **${number}** (de 1 a 9). O próximo vai ser maior ou menor?\nAcertos: **${wins}**. Errou, ela leva um achado de cada um.${api.status(run)}`,
        options: [{ id: 'maior', label: 'Maior' }, { id: 'menor', label: 'Menor' }, { id: 'parar', label: wins ? 'Parar e receber' : 'Não jogar' }],
        image,
      });
      if (run.over) return;
      if (choice === 'parar') break;
      const next = R.pick([1, 2, 3, 4, 5, 6, 7, 8, 9].filter(n => n !== number));
      if ((next > number) !== (choice === 'maior')) {
        const lost = takeFinds(run, api);
        return void (await run.channel.send(api.card(`## ❌ Saiu ${next}\nA raposa riu.\n${lost.length ? `Levou:\n${lost.map(l => l.line).join('\n')}` : api.hurt(run, 0.15)}`, { image })));
      }
      number = next;
      wins++;
    }
    if (!wins) return void (await run.channel.send(api.card('A raposa deu de ombros e sumiu.', { image })));
    await api.reveal(run, wins >= 3 ? 'reliquia' : wins === 2 ? 'raro' : 'comum', { ...PRIZE, title: '🍃 A raposa paga', text: `${wins} acerto(s) seguidos.` });
  },

  async ancia(run, api) {
    const image = api.art(run.dungeon, 'ancia.jpg');
    const DEALS = {
      vigor: { label: 'Vida por relíquia', text: 'Cada um dá **30% da vida** e leva uma relíquia.', apply: async () => { await run.channel.send(api.card(api.hurt(run, 0.3), { image })); await api.reveal(run, 'reliquia', { ...PRIZE, text: 'A anciã cumpre o que promete.' }); } },
      cura: { label: 'Mana por cura total', text: 'Cada um dá **60% da mana** e fecha todas as feridas.', apply: () => { api.drain(run, 'mana', 0.6); api.heal(run, 1); return 'As feridas somem.'; } },
      perdao: { label: 'Um achado pelo perdão', text: 'Cada um entrega **um achado** e a floresta fica mais mansa.', apply: () => { const lost = takeFinds(run, api); return lost.length ? `${lost.map(l => l.line).join('\n')}\n${feel(run, 2)}` : 'Vocês não têm o que dar. Ela ri e some.'; } },
      vigilia: { label: 'Fôlego pela floresta', text: 'Mana e energia **cheias**, mas a floresta se magoa.', apply: () => { api.restore(run, 1); return `O fôlego volta inteiro.\n${feel(run, -1)}`; } },
      broto: { label: 'Sangue pela semente', text: 'Cada um dá **25% da vida** e a semente é alimentada.', apply: () => { run.expedition.seed++; return `${api.hurt(run, 0.25)}\n🌱 A semente brilha.`; } },
    };
    const offered = R.shuffle(Object.keys(DEALS)).slice(0, 2);
    const traitor = Math.random() < 0.3;
    const choice = await askWary(run, api, {
      traitor,
      body: `## 🤝 A anciã da raiz\n*"Só tenho dois tratos hoje."*\n${offered.map(k => `**${DEALS[k].label}:** ${DEALS[k].text}`).join('\n')}`,
      options: [...offered.map(k => ({ id: k, label: DEALS[k].label })), { id: 'nada', label: 'Recusar' }],
      image,
    });
    if (run.over || choice === 'nada') return;
    if (traitor) {
      return void (await run.channel.send(api.card(`## 🗡️ Não era a anciã\nA casca se abre: era um espírito trapaceiro usando o rosto dela. Ele cobra e não dá nada.\n${api.hurt(run, 0.2)}\n${api.drain(run, 'mana', 0.25)}`, { image })));
    }
    const text = await DEALS[choice].apply();
    if (text) await run.channel.send(api.card(text, { image }));
  },

  async emboscada(run, api) {
    const hero = api.best(run, 'inteligencia');
    const noticed = Math.random() < R.testChance(hero.points, run.level);
    await run.channel.send(api.card(`## ⚔️ Silêncio demais\n${noticed ? `**${hero.member.name}** percebeu a tempo.` : 'Ninguém percebeu. O primeiro golpe é deles.'}`, { image: api.art(run.dungeon, 'raiz_caca.jpg') }));
    await api.pause();
    const won = await commonFight(run, api, 'Emboscada!', { hurtFraction: noticed ? 0 : 0.12, objective: api.alive(run).length && Math.random() < 0.5 ? 'seiva' : undefined });
    if (won) await api.reveal(run, 'raro', { ...PRIZE, title: '🎒 O que carregavam', text: 'Sobrou isto da emboscada.' });
  },
});

// ---------- Surpresas no meio do caminho ----------

const SURPRISES = {
  async desabamento(run, api) {
    const image = api.art(run.dungeon, 'desabamento.jpg');
    await run.channel.send(api.card(`## ☠️ A raiz está desabando!\n${api.eachTest(run, { attr: 'destreza', text: 'Cada um corre por si.', success: {}, fail: { damage: 0.18 } })}`, { image }));
  },
  async patrulha(run, api) {
    await run.channel.send(api.card('## ⚔️ Uma patrulha\nPassos se aproximam por trás. Não dá tempo de se esconder.', { image: api.art(run.dungeon, 'raiz_caca.jpg') }));
    await api.pause();
    await commonFight(run, api, 'Fomos alcançados!', { filter: f => f.side });
  },
  async nascente(run, api) {
    api.heal(run, 0.2);
    api.restore(run, 0.2);
    await run.channel.send(api.card('## 💧 Uma nascente escondida\n❤️🔷⚡ O grupo bebe e recupera 20% de tudo.', { image: api.art(run.dungeon, 'semente.jpg') }));
  },
  async presente(run, api) {
    await api.reveal(run, 'comum', { title: '🍯 Um galho se curva', text: 'A árvore deixa cair um presente.', image: 'arvore_ambar.jpg' });
  },
};

// O macaco leva o achado de UMA pessoa; dá para correr atrás
async function thief(run, api) {
  const image = api.art(run.dungeon, 'ladrao.jpg');
  const carrying = api.alive(run).filter(m => Object.keys(run.bag[m.id]).length);
  if (!carrying.length) return SURPRISES.presente(run, api);
  const [{ m, id, qty, line }] = takeFinds(run, api, [R.pick(carrying)]);
  const choice = await api.ask(run, {
    body: `## 🍃 Ladrãozinho!\nUm espírito-macaco arrancou de ${line}.${api.status(run)}`,
    options: [{ id: 'correr', label: 'Correr atrás (Destreza)' }, { id: 'trocar', label: 'Oferecer mana por ele' }, { id: 'deixar', label: 'Deixar ir' }],
    image,
  });
  if (run.over || choice === 'deixar') return;
  const hero = api.best(run, 'destreza');
  const back = choice === 'trocar' || Math.random() < R.testChance(hero.points, run.level);
  const cost = choice === 'trocar' ? api.drain(run, 'mana', 0.2) : '';
  if (back) run.bag[m.id][id] = (run.bag[m.id][id] ?? 0) + qty;
  await run.channel.send(api.card(back ? `✅ O achado voltou para **${m.name}**. ${cost}` : '❌ Ele sumiu entre os galhos.', { image }));
}
SURPRISES.ladrao = thief;

// ---------- O fim de cada raiz ----------

async function guardian(run, api, rootId, { asleep = false } = {}) {
  const enemyId = run.expedition.guards.pop();
  const def = run.dungeon.enemies[enemyId];
  const image = api.art(run.dungeon, 'guardiao.jpg');
  // criatura doente só faz sentido com companhia; gente põe fogo ou bebe das raízes
  const objective = def.grimoires ? R.pick(['incendio', 'seiva']) : api.alive(run).length > 1 ? 'parasitas' : 'seiva';
  let foeCut = 0, hurtFraction = 0, note = '';
  if (asleep) {
    const choice = await api.ask(run, {
      body: `## 👑 O guardião dorme\n**${def.name}** ressona em cima do nó da raiz.${api.status(run)}`,
      options: [{ id: 'passar', label: 'Passar sem acordar (todos)' }, { id: 'atacar', label: 'Atacar de surpresa' }],
      image,
    });
    if (run.over) return false;
    if (choice === 'passar') {
      const results = api.alive(run).map(m => ({ m, ok: Math.random() < R.testChance(effectiveAttrs(getProfile(m.id)).destreza ?? 0, run.level) }));
      const lines = results.map(r => `${r.ok ? '✅' : '❌'} **${r.m.name}**`).join('\n');
      const ok = results.every(r => r.ok);
      await run.channel.send(api.card(`## ${ok ? '✅ Passaram' : '❌ Ele acordou!'}\n${lines}${ok ? '\n-# Sem luta, mas também sem o XP dela.' : ''}`, { image }));
      if (ok) return true;
      hurtFraction = 0.1;
    } else { foeCut = 0.2; note = '\nO primeiro golpe foi de vocês: os inimigos começam feridos.'; }
  }
  await run.channel.send(api.card(`## 👑 O fim da ${ROOTS[rootId].name}\n**${def.name}** guarda o nó da raiz.\n${OBJECTIVES[objective]}${note}`, { image }));
  await api.pause();
  const prepare = setup(run, { objective, hurtFraction });
  return api.fight(run, 'elite', { enemyId, intro: `☠️ **${def.name}**!\n${OBJECTIVES[objective]}`, setup: battle => {
    prepare(battle);
    for (const p of battle.players.filter(q => q.npc)) p.hp = Math.max(1, Math.round(p.maxHp * (1 - foeCut)));
  } });
}

const ENDINGS = {
  guardiao: (run, api, rootId) => guardian(run, api, rootId),
  adormecido: (run, api, rootId) => guardian(run, api, rootId, { asleep: true }),
  async horda(run, api, rootId) {
    await run.channel.send(api.card(`## ⚔️ O fim da ${ROOTS[rootId].name}\nNão há um guardião: há **muitos**. Duas levas, sem descanso entre elas.`, { image: api.art(run.dungeon, 'guardiao.jpg') }));
    await api.pause();
    if (!(await commonFight(run, api, 'Primeira leva!'))) return false;
    await api.pause();
    return commonFight(run, api, 'Segunda leva!', { objective: 'seiva' });
  },
};

// ---------- O nó: a escolha que mais pesa ----------

const mark = (run, rootId, result) => run.expedition.done.set(rootId, result);

async function cure(run, api, image) {
  api.drain(run, 'mana', 0.3);
  api.drain(run, 'energy', 0.3);
  api.heal(run, 0.25);
  await run.channel.send(api.card(`## 🌿 A raiz volta a viver\nFolhas novas nascem em volta do grupo e fecham parte das feridas (❤️ +25%).\n${feel(run, 2)}`, { image }));
}

const NODES = {
  async coracao(run, api, rootId, image) {
    const choice = await api.ask(run, {
      body: `## ${ROOTS[rootId].emoji} O nó da ${ROOTS[rootId].name}\nUm coração de madeira pulsa, fraco.\n**Curar:** gasta 30% de mana e energia, e a floresta não esquece.\n**Cortar:** o âmbar lá dentro vale uma fortuna.${api.status(run)}`,
      options: [{ id: 'curar', label: 'Curar a raiz' }, { id: 'cortar', label: 'Cortar e levar o âmbar' }],
      image,
    });
    if (run.over) return;
    mark(run, rootId, choice);
    if (choice === 'curar') return cure(run, api, image);
    await api.reveal(run, 'reliquia', { ...PRIZE, title: '🪓 A raiz secou', text: `O âmbar saiu inteiro.\n${feel(run, -2)}` });
  },

  async podre(run, api, rootId, image) {
    const choice = await api.ask(run, {
      body: `## ☠️ O nó está podre\nA praga tomou o coração da ${ROOTS[rootId].name}.\n**Limpar** (Inteligência): se der certo, a raiz se salva.\n**Queimar:** seguro, mas a floresta sente.\n**Raspar o âmbar:** vale muito, e a praga pega em quem toca.${api.status(run)}`,
      options: [{ id: 'limpar', label: 'Limpar a praga' }, { id: 'queimar', label: 'Queimar tudo' }, { id: 'raspar', label: 'Raspar o âmbar' }],
      image,
    });
    if (run.over) return;
    if (choice === 'limpar') {
      const hero = api.best(run, 'inteligencia');
      if (Math.random() < R.testChance(hero.points, run.level)) { mark(run, rootId, 'curar'); return cure(run, api, image); }
      mark(run, rootId, 'cortar');
      return void (await run.channel.send(api.card(`## ❌ A praga estourou\n${api.hurt(run, 0.25)}\n${feel(run, -1)}`, { image })));
    }
    mark(run, rootId, 'cortar');
    if (choice === 'queimar') return void (await run.channel.send(api.card(`A praga virou cinza, e o nó junto.\n${feel(run, -1)}`, { image })));
    await api.reveal(run, 'reliquia', { ...PRIZE, title: '☠️ Âmbar contaminado', text: `${api.hurt(run, 0.2)}\n${feel(run, -2)}` });
  },

  async morador(run, api, rootId, image) {
    const traitor = Math.random() < 0.35;
    const choice = await askWary(run, api, {
      traitor,
      body: `## 🌱 Alguém mora no nó\nUm espírito pequeno vive dentro do coração da ${ROOTS[rootId].name}. *"É a minha casa."*`,
      options: [{ id: 'consertar', label: 'Consertar a casa (mana)' }, { id: 'expulsar', label: 'Expulsar e levar o âmbar' }, { id: 'dividir', label: 'Pedir só um pouco' }],
      image,
    });
    if (run.over) return;
    if (traitor && choice !== 'expulsar') {
      mark(run, rootId, 'cortar');
      return void (await run.channel.send(api.card(`## 🗡️ Era um parasita\nEle só queria tempo (e a sua magia) para terminar de devorar o nó.\n${api.drain(run, 'mana', 0.3)}\n${api.hurt(run, 0.15)}`, { image })));
    }
    if (choice === 'consertar') { mark(run, rootId, 'curar'); return cure(run, api, image); }
    if (choice === 'expulsar') {
      mark(run, rootId, traitor ? 'curar' : 'cortar');
      return void (await api.reveal(run, 'reliquia', { ...PRIZE, title: traitor ? '🌿 Era um parasita!' : '🪓 A casa ficou vazia', text: traitor ? `Arrancado dali, ele mostrou os dentes. A raiz respira aliviada.\n${feel(run, 2)}` : `Ele foi embora chorando.\n${feel(run, -2)}` }));
    }
    mark(run, rootId, 'curar');
    await api.reveal(run, 'comum', { ...PRIZE, title: '🤝 Um presente pequeno', text: `Ele divide o que pode.\n${feel(run, 1)}` });
  },
};

// ---------- A clareira ----------

async function clearing(run, api) {
  const image = api.art(run.dungeon, 'semente.jpg');
  const state = run.expedition;
  const OFFERS = {
    vida: { label: 'Dar sangue (20% de vida)', pay: () => api.hurt(run, 0.2) },
    mana: { label: 'Dar mana (30%)', pay: () => api.drain(run, 'mana', 0.3) },
    energia: { label: 'Dar energia (40%)', pay: () => api.drain(run, 'energy', 0.4) },
    achado: { label: 'Enterrar um achado', pay: () => takeFinds(run, api).map(l => l.line).join('\n') || 'Sem achados, a terra levou sangue.\n' + api.hurt(run, 0.15) },
  };
  const offered = R.shuffle(Object.keys(OFFERS)).slice(0, 2);
  const choice = await api.ask(run, {
    body: `## 🌱 Uma clareira\nHoje a semente pede coisas diferentes. Alimentada **${BLOOM} vezes**, ela floresce no fim.\n${moodText(state.mood)}${api.status(run)}`,
    options: [...offered.map(id => ({ id, label: OFFERS[id].label })), { id: 'descansar', label: 'Só descansar' }],
    image,
  });
  if (run.over) return;
  if (choice === 'descansar') {
    api.heal(run, 0.3);
    api.restore(run, 0.4);
    return void (await run.channel.send(api.card('❤️🔷⚡ O grupo recuperou o fôlego na beira da fonte.', { image })));
  }
  state.seed++;
  const cost = OFFERS[choice].pay();
  api.restore(run, 0.15);
  await run.channel.send(api.card(`## 🌱 A semente brilha (${Math.min(state.seed, BLOOM)}/${BLOOM})\n${cost}`, { image }));
}

// ---------- Montar uma raiz ----------

// As provas que ainda não saíram nesta raiz (as típicas pesam o dobro das que saem em qualquer uma)
function trialsFor(state, rootId) {
  const own = ROOTS[rootId].pool.filter(t => !state.used.has(t));
  const shared = SHARED.filter(t => !state.used.has(t));
  const list = [...new Set(R.shuffle([...own, ...own, ...shared]))];
  // se as provas desta raiz já saíram todas, vale qualquer outra que ainda não saiu
  return list.length ? list : R.shuffle(Object.keys(TRIALS).filter(t => !state.used.has(t)));
}

async function walkRoot(run, api, rootId) {
  const state = run.expedition;
  const root = ROOTS[rootId];
  state.climate = state.climates.pop();
  const climate = CLIMATES[state.climate];
  const steps = R.pick([1, 2, 2, 2, 3]);
  const image = api.art(run.dungeon, root.art);
  await run.channel.send(api.card(`## ${root.emoji} ${root.name}\n**${climate.name}:** ${climate.text}`, { image }));

  for (let i = 0; i < steps && !run.over; i++) {
    await api.pause();
    const options = trialsFor(state, rootId);
    let trial = options[0];
    // a raiz às vezes se divide em dois caminhos
    if (options.length > 1 && Math.random() < 0.65) {
      const ways = options.slice(0, 2);
      const hints = ways.map((t, k) => `**${k ? 'Direita' : 'Esquerda'}:** ${state.climate === 'nevoa' ? 'névoa fechada' : HINTS[t]}`).join('\n');
      const choice = await api.ask(run, {
        body: `## ${root.emoji} A raiz se divide\n${hints}${api.status(run)}`,
        options: [{ id: '0', label: '⬅️ Esquerda' }, { id: '1', label: '➡️ Direita' }],
        image,
      });
      if (run.over) return false;
      trial = ways[Number(choice)];
    }
    state.used.add(trial);
    await TRIALS[trial](run, api);
    if (run.over) return false;
    if (state.climate === 'florada') api.heal(run, 0.08);
    if (state.climate === 'fome') { api.drain(run, 'mana', 0.1); api.drain(run, 'energy', 0.1); }
    if (state.surprises.length && Math.random() < 0.3) {
      await api.pause();
      await SURPRISES[state.surprises.pop()](run, api);
    }
  }
  if (run.over) return false;
  await api.pause();
  if (!(await ENDINGS[R.pick(['guardiao', 'guardiao', 'guardiao', 'adormecido', 'horda'])](run, api, rootId)) || run.over) return false;
  if (state.climate === 'fartura') await api.reveal(run, 'raro', { title: '🍯 A fartura da raiz', text: 'Âmbar escorrendo pelas paredes.', image: 'arvore_ambar.jpg' });
  await api.pause();
  await NODES[state.nodes.pop()](run, api, rootId, image);
  return !run.over;
}

// ---------- A expedição ----------

// O final: depende do ânimo. Fica em run.expedition.finale, que o run.js usa na hora do chefe.
function finaleFor(run) {
  const { mood } = run.expedition;
  const bosses = run.dungeon.bosses;
  const humans = bosses.filter(id => run.dungeon.enemies[id].grimoires);
  const beasts = bosses.filter(id => !run.dungeon.enemies[id].grimoires);
  if (mood >= TRUST) {
    return {
      bossId: R.pick(humans), art: 'final_confianca.jpg',
      title: '## 🌿 A floresta está com vocês\nQuem invadiu o coração da árvore vai ter que passar por vocês **e por ela**. As raízes já seguram o inimigo.',
      prepare: battle => {
        const boss = battle.players.find(p => p.npc);
        boss.hp = Math.round(boss.maxHp * 0.75);
        fx.applyEffect(boss, 'preso', { turns: 2 });
      },
    };
  }
  if (mood <= -TRUST) {
    return {
      bossId: R.pick(beasts), art: 'final_furia.jpg', extra: 'reliquia',
      title: '## 🔥 A floresta se voltou contra vocês\nO que dorme no coração da árvore acordou furioso. Ele está **mais forte**, mas guarda mais coisa.',
      prepare: battle => { for (const p of battle.players.filter(q => q.npc)) { p.maxHp = Math.round(p.maxHp * 1.15); p.hp = p.maxHp; } },
    };
  }
  return { bossId: R.pick(bosses), art: 'portal_chefe.jpg', title: '## 👑 O coração do santuário\nA floresta não vai ajudar nem atrapalhar. É entre vocês e quem chegou antes.' };
}

async function explore(run, api) {
  const elites = R.shuffle(run.dungeon.elites);
  // um guardião gente, um bicho e um qualquer
  const human = elites.find(id => run.dungeon.enemies[id].grimoires), beast = elites.find(id => !run.dungeon.enemies[id].grimoires);
  const guards = R.shuffle([human, beast, elites.find(id => id !== human && id !== beast)]);
  const state = run.expedition = {
    mood: 0, seed: 0, done: new Map(), order: [], seen: [], used: new Set(), guards, debt: false, climate: null, roots: R.shuffle(Object.keys(ROOTS)).slice(0, 3),
    climates: R.shuffle(Object.keys(CLIMATES)), nodes: R.shuffle(Object.keys(NODES)), surprises: R.shuffle(Object.keys(SURPRISES)),
  };

  await run.channel.send(api.card('## 🌱 Uma semente\nNa entrada, uma semente dourada cai na mão do grupo. Três raízes se abrem para o escuro (a árvore nunca abre as mesmas), e ela parece **prestar atenção em tudo**.', { image: api.art(run.dungeon, 'semente.jpg') }));

  while (!run.over && state.done.size < 3) {
    await api.pause();
    if (run.over) return;
    const left = state.roots.filter(id => !state.done.has(id)).map(id => [id, ROOTS[id]]);
    const rootId = await api.ask(run, {
      body: `## 🌳 ${run.dungeon.name}\n${moodText(state.mood)}\n\n${left.map(([, r]) => `${r.emoji} **${r.name}:** ${r.text}`).join('\n')}${api.status(run)}`,
      options: left.map(([id, r]) => ({ id, label: r.name })),
      image: await treeImage(run.dungeon, state).catch(() => api.art(run.dungeon, 'arvore.jpg')),
    });
    if (run.over) return;
    state.order.push(rootId);

    if (!(await walkRoot(run, api, rootId))) return;
    state.climate = null;
    if (state.done.size < 3) { await api.pause(); await clearing(run, api); }
  }
  if (run.over) return;

  await api.pause();
  if (state.seed >= BLOOM) {
    api.heal(run, 0.5);
    api.restore(run, 0.5);
    await api.reveal(run, 'reliquia', { title: '🌸 A semente floresceu', text: 'Uma flor enorme se abre, cura o grupo (❤️🔷⚡ +50%) e entrega o que tinha dentro.', image: 'semente.jpg' });
  }
  if (state.debt && !run.over) {
    await api.pause();
    api.heal(run, 0.3);
    await api.reveal(run, 'raro', { title: '🤝 Os feridos voltaram', text: 'Já de pé, eles trouxeram curativos (❤️ +30%) e a parte deles do espólio.', image: 'feridos.jpg' });
  }
  state.finale = finaleFor(run);
}

module.exports = { explore, onTurn, onFall, setup, fragments, finaleFor, treeImage, OBJECTIVES, TRIALS, SURPRISES, NODES, ENDINGS, ROOTS };
