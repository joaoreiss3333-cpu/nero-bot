// Site do servidor: SPA simples com rotas por hash (#/guia, #/arvore...). Os dados vêm da API do bot (/api/...).
const $app = document.getElementById('app');
let me = null; // ficha do jogador logado (ou null)

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = n => `${Math.round(n * 100)}%`;

// Efeitos e magias ativas (do /api/guia), para trocar o emoji deles pelo ícone desenhado nas descrições das magias
let EFFECT_LIST = [];
function fxText(text) {
  return EFFECT_LIST.reduce((html, e) => html.split(`${e.emoji} ${esc(e.name)}`)
    .join(`<img class="fx-icon" src="/img/efeitos/${esc(e.id)}.png" alt="" onerror="this.replaceWith('${e.emoji}')"> ${esc(e.name)}`), esc(text));
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Erro no servidor.'), { status: res.status });
  return data;
}

function toast(msg, kind = '') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.className = 'toast'), 3500);
}

// Trevo de `n` folhas. O de 5 folhas sai escuro com contorno dourado (o grimório do demônio, como no /perfil).
function clover(n = 4, { fill, stroke = '#0b090a', sw = 3 } = {}) {
  const demon = n >= 5;
  const leaf = 'M0,-3 C-7,-9 -17,-13 -13,-23 C-10,-29 -2,-27 0,-21 C2,-27 10,-29 13,-23 C17,-13 7,-9 0,-3Z';
  const s = n >= 5 ? 0.86 : 1;
  const leaves = Array.from({ length: n }, (_, i) => `<path d="${leaf}" transform="rotate(${(360 / n) * i}) scale(${s})"/>`).join('');
  return `<svg viewBox="-30 -30 60 60" aria-hidden="true"><g fill="${fill ?? (demon ? '#2a1f2f' : '#d6ab4e')}" stroke="${demon ? '#d6ab4e' : stroke}" stroke-width="${sw}" stroke-linejoin="round">${leaves}</g><circle r="3.4" fill="${demon ? '#b3141c' : '#0b090a'}"/></svg>`;
}

// Faixa ilustrada do topo de uma página (arte em /img)
const bannerArt = (art, kicker, title, text = '') => `
  <header class="frame banner-art" style="--art:url('/img/${art}.jpg')"><div>
    <div class="kicker">${kicker}</div><h1>${title}</h1>${text ? `<p>${text}</p>` : ''}</div></header>`;

// Capa ilustrada de um grimório (some se o arquivo não existir)
const coverImg = (id, cls = '', onFail = 'this.remove()') => `<img class="${cls}" src="/api/grimorios/${esc(id)}/capa?v=4" alt="" loading="lazy" onerror="${onFail}">`;

const loginButton = () => '<a class="btn discord" href="/auth/login">Entrar com Discord</a>';
const needLogin = what => `
  <div class="panel empty-state">
    ${ICONS.lock}
    <h2>Entre para ver ${what}</h2>
    <p class="muted">Use a mesma conta do Discord com que você joga no servidor.</p>
    ${loginButton()}
  </div>`;

// Área do jogador no topo: retrato, nome, nível e o menu dele
function renderAccount() {
  const el = document.getElementById('account');
  if (!me?.user) { el.innerHTML = loginButton(); return; }
  const name = me.character?.name ?? me.user.username;
  const pic = me.character?.portrait ?? me.user.avatar;
  el.innerHTML = `
    <details class="player">
      <summary aria-label="Menu de ${esc(name)}">
        ${pic ? `<img class="avatar" src="${esc(pic)}" alt="">` : '<span class="avatar"></span>'}
        <span><b>${esc(name)}</b><small>Nível ${me.level}</small></span>
      </summary>
      <div class="player-menu">
        <a href="#/perfil">${ICONS.helm} Minha ficha</a>
        <a href="#/arvore">${ICONS.tree} Minha árvore</a>
        <button type="button" id="logout">${ICONS.lock} Sair</button>
      </div>
    </details>`;
  document.getElementById('logout').onclick = async () => {
    await api('/auth/logout', { method: 'POST' });
    me = null;
    renderAccount();
    route();
  };
}

// ================= Início (menu principal do jogo) =================
function pageHome() {
  const who = me?.character?.name ?? me?.user?.username;
  const tile = (size, href, art, icon, title, text, go, pos = '50%') => `
    <a class="tile ${size}" href="${href}" style="--art:url('/img/${art}.jpg');--pos:${pos}">
      <span class="emblem">${ICONS[icon]}</span>
      <span class="body"><h3>${title}</h3><p>${text}</p><span class="go">${go} ${ICONS.arrow}</span></span></a>`;
  $app.innerHTML = `
    <section class="frame hero">
      <div class="hero-text">
        <div class="kicker">${who ? `Bem-vindo de volta, ${esc(who)}` : 'RPG de batalhas no Discord'}</div>
        <h1>Desperte o seu <em>grimório</em></h1>
        <p>Batalhas táticas por turnos, num mapa em grade. Suba de nível, distribua atributos, escolha o seu
           caminho na árvore de magias e supere os seus limites.</p>
        <div class="actions">
          ${me?.user
            ? '<a class="btn primary big" href="#/arvore">Abrir minha árvore</a><a class="btn" href="#/perfil">Ver minha ficha</a>'
            : loginButton()}
          <a class="btn ghost" href="#/guia">Ler o guia</a>
        </div>
      </div>
    </section>
    <h2 class="section-title">Menu principal</h2>
    <div class="menu-grid">
      ${tile('major', '#/arvore', 'g_atributos', 'tree', 'Árvore de magias', 'Gaste pontos de habilidade para aprender magias e evoluir os ranks.', 'Abrir árvore')}
      ${tile('major', '#/perfil', 'g_comecar', 'helm', 'Sua ficha', 'O seu personagem, com aparência, equipamento e atributos.', 'Ver ficha', '0%')}
      ${tile('', '#/grimorios', 'g_grimorios', 'book', 'Grimórios', 'Todos os grimórios do servidor, as raridades e as magias de cada um.', 'Ver estante', '15%')}
      ${tile('', '#/guia/linhagens', 'g_linhagens', 'crest', 'Linhagens', 'O sangue do seu mago: atributos, vantagens e afinidade com grimórios.', 'Conhecer', '75%')}
      ${tile('', '#/guia/tracos', 'g_tracos', 'star', 'Traços', 'A qualidade sorteada do seu mago, que soma com a linhagem.', 'Conhecer')}
      ${tile('wide', '#/guia', 'g_combate', 'scroll', 'Guia', 'Combate, progressão, atributos, efeitos e parties explicados.', 'Ler o manual')}
      ${tile('', '#/loja', 'b_loja', 'bag', 'Loja', 'As moedas do servidor. Ainda em preparação.', 'Visitar')}
    </div>`;
}

// ================= Guia =================
// Capítulos do guia: [título, o que tem dentro, [seção, resumo]...]
const GUIDE_CHAPTERS = [
  ['Primeiros passos', [['comecar', 'Da ficha à primeira batalha'], ['progressao', 'Níveis, XP, vida, mana e treinos'], ['atributos', 'O que cada ponto faz']]],
  ['Batalha', [['combate', 'Turnos, ações e golpes básicos'], ['efeitos', 'Debuffs e magias ativas'], ['parties', 'Lutar em grupo']]],
  ['Seu mago', [['grimorios', 'Cerimônia, raridades e trevos'], ['linhagens', 'Sangue, vantagens e afinidade'], ['tracos', 'Qualidades e a lista completa'], ['espiritos', 'Silph, Salamandra e Undine'], ['demonios', 'Trevo de 5 folhas e poder demoníaco']]],
  ['Mundo', [['viagem', 'Lugares, tempos e transportes'], ['mundo', 'Coleta, pesca e caça'], ['fome', 'Saciedade e comida'], ['itens', 'Raridades, receitas e moedas']]],
  ['Aventura', [['masmorras', 'Salas, chefes e recompensas'], ['missoes', 'História, eventos, diárias e semanais']]],
  ['Cavaleiros Mágicos', [['exame', 'As quatro fases da admissão'], ['esquadroes', 'Estrelas, temporadas e ranks']]],
];

const NO_BANNER = {}; // assuntos ainda sem site/img/g_<id>.jpg: o cartão mostra este ícone (ex.: { missoes: 'scroll' })
const CARD_X = { masmorras: '100%', viagem: '100%', missoes: '75%' }; // que parte do banner o cartão mostra (sem isto, o meio)
const CHAPTER_ICONS = ['flag', 'sword', 'helm', 'globe', 'chest', 'crest']; // um por capítulo, na mesma ordem

// Caixa de dica, aviso ou informação dentro do guia (dica = classe "dica": "tip" é o balão escondido do perfil)
const callout = (kind, title, body) => `<aside class="callout ${kind === 'tip' ? 'dica' : kind}">${ICONS[{ tip: 'star', warn: 'sword', info: 'scroll' }[kind]]}<div><strong>${title}</strong><p>${body}</p></div></aside>`;

// Tabela longa que começa fechada, para a seção não virar um paredão
// Receitas do guia, separadas por tipo. O que se usa mostra o que faz; material só mostra a receita.
const RECIPE_GROUPS = [
  ['Armas', i => i.slot === 'arma'],
  ['Acessórios', i => i.slot && i.slot !== 'arma'],
  ['Consumíveis', i => i.category === 'consumivel'],
  ['Comidas', i => i.category === 'comida'],
  ['Materiais e componentes', i => i.category === 'material'],
  ['Caixas e outros', () => true],
];
function recipeGroups(recipes) {
  const order = ['comum', 'incomum', 'raro', 'epico', 'lendario', 'mitico'];
  const left = [...recipes].sort((a, b) => order.indexOf(a.item.rarity) - order.indexOf(b.item.rarity));
  return RECIPE_GROUPS.map(([title, test]) => {
    const list = left.filter(r => test(r.item));
    list.forEach(r => left.splice(left.indexOf(r), 1));
    if (!list.length) return '';
    const effect = i => (i.category === 'material' ? '' : `<br>${esc(i.description)}${i.hunger ? ` <b>+${i.hunger} de saciedade.</b>` : ''}`);
    return fold(`${title} (${list.length})`, `<table><tr><th>Item${title.startsWith('Materiais') ? '' : ' e o que faz'}</th><th>Ingredientes</th><th>Inteligência</th></tr>
      ${list.map(r => `<tr><td>${emojiImg(r.item.emoji)} <b>${esc(r.item.name)}</b>${r.qty > 1 ? ` ×${r.qty}` : ''} <small class="muted">· ${esc(r.item.rarityName)}</small>${effect(r.item)}</td>
        <td>${r.ingredients.map(i => `${emojiImg(i.emoji)} ${esc(i.name)} ×${i.qty}${i.future ? ' <small class="muted">(masmorras futuras)</small>' : ''}`).join(', ')}</td><td>${r.minInt}+</td></tr>`).join('')}</table>`);
  }).join('');
}

const fold = (title, body) => `<details class="fold"><summary>${title}</summary>${body}</details>`;

// Treinos (/treinar), no fim da página de Progressão
function trainingGuide(g) {
  const t = g.adventure.training; const day = n => (n === 1 ? '1 vez por dia' : `${n} vezes por dia`); return `
      <h3>Treinos</h3>
      <p>Use <code>/treinar</code> para ganhar um pouco de XP todo dia. Rende menos que masmorras e missões, mas é rápido. O valor é fixo e aumenta a cada nível seu.</p>
      <table><tr><th>Treino</th><th>XP</th><th>Nível 1</th><th>Nível 10</th><th>Nível 30</th><th>Limite</th></tr>
        <tr><td>${emojiImg('🧘')} <b>Concentração</b></td><td>Até <b>${t.concentracao.xpPerLevel} × o seu nível</b>, conforme a nota</td>${[1, 10, 30].map(n => `<td>${n * t.concentracao.xpPerLevel}</td>`).join('')}<td>${day(t.concentracao.perDay)}</td></tr>
        <tr><td>${emojiImg('👻')} <b>Sombra</b></td><td><b>${t.sombra.xpPerLevel} × o seu nível</b>, se vencer</td>${[1, 10, 30].map(n => `<td>${n * t.sombra.xpPerLevel}</td>`).join('')}<td>${day(t.sombra.perDay)}</td></tr></table>
      <p>Os dois limites são separados e voltam à meia-noite (horário de Brasília).</p>
      <h3>Treino de concentração</h3>
      <p>É um minijogo que abre dentro do Discord. São 6 ondas de até 8 segundos, cada vez mais difíceis.</p>
      <ul>
        <li>Toque nas <b>bolinhas de luz</b> o mais rápido que puder: quanto mais rápido, mais pontos.</li>
        <li>Não toque nas <b>pretas</b>, que nascem coladas nas de luz. Cada uma corta 15% da nota.</li>
        <li>No fim sai o seu conceito, de D a S. Quanto maior a nota, mais XP.</li>
      </ul>
      ${callout('info', 'Não abriu?', `Entre num canal de voz do servidor e tente de novo. Se fechar no meio, dá para voltar pelo <code>/treinar</code>, mas o tempo continua correndo.`)}
      <h3>Treino de sombra</h3>
      <p>Uma batalha de verdade contra uma cópia sua, que joga sozinha. Ela tem as mesmas magias, mas só <b>${pct(t.sombra.power)}</b> da sua vida e dos seus atributos, e não usa itens.</p>
      ${callout('warn', 'Só a vitória rende XP', `Perder, fugir ou ficar 10 minutos sem agir gasta o treino do dia e não rende nada. Recupere a <a href="#/guia/fome">saciedade</a> antes: a fome enfraquece você nas batalhas.`)}`;
}

async function pageGuide(current) {
  const g = await api('/api/guia');
  // As listas completas só são buscadas no assunto delas
  const lineageTiers = current === 'linhagens' ? await api('/api/linhagens') : [];
  const traitTiers = current === 'tracos' ? await api('/api/tracos') : [];
  const steps = s => s.map(([lvl, v]) => `nível ${lvl}+: <b>${v}</b>`).join(' · ');
  const basic = g.basics.map(a => `<tr><td><b>${esc(a.name)}</b></td><td>${esc(a.typeLabel)}</td>
    <td>${a.ranks[0].resourceCost.amount} ${a.ranks[0].resourceCost.resource}</td><td>${fxText(a.ranks[0].details.join(' · '))}</td></tr>`).join('');
  const sections = [
    ['comecar', 'Começando', `
      <ol>
        <li>Crie sua ficha com <code>/ficha</code> no canal de criação de fichas. Depois do nome e da idade, a sua linhagem e o seu traço são sorteados; no fim você escolhe a aparência, escreve a história (se quiser) e a ficha vai para a staff. Os outros comandos liberam quando ela for aprovada.</li>
        <li>Veja seu personagem com <code>/perfil</code> (ou aqui no site, em <a href="#/perfil">Perfil</a>).</li>
        <li>Ande pelo mapa com <code>/viajar</code>: você só vê os canais do <a href="#/guia/viagem">lugar onde está</a>.</li>
        <li>Distribua seus pontos de atributo com <code>/distribuir</code>.</li>
        <li>No nível 3, vá à <b>Torre dos Grimórios</b> e use <code>/cerimonia</code> para receber o seu grimório e o seu trevo (só uma vez).</li>
        <li>Compre as magias do seu grimório na <a href="#/arvore">Árvore</a>.</li>
        <li>Desafie alguém com <code>/batalha desafiar</code>.</li>
      </ol>`],
    ['progressao', 'Progressão', `
      <p>O nível máximo é <b>${g.maxLevel}</b>. Cada nível dá <b>${g.pointsPerLevel}</b> pontos de atributo físico
         (você começa com ${g.startingPoints}) e <b>${g.magicPointsPerLevel}</b> de atributo mágico (começa com ${g.magicStartingPoints}).
         Os pontos mágicos ficam guardados até você receber o grimório na cerimônia. No nível ${g.maxLevel} dá para deixar no máximo <b>3 atributos físicos e 3 mágicos</b>. A exceção é a <a href="#/guia/demonios">Anti Magia</a>, que não recebe pontos mágicos e ganha físicos a mais no lugar. Os pontos de habilidade são outra coisa: só servem para comprar magias na árvore. Você ganha <b>${g.skillPointsStart}</b> ponto de habilidade no nível 1
         e mais <b>1 a cada nível</b>: no nível ${g.maxLevel} dá para completar a árvore de qualquer grimório.</p>
      <h3 style="margin-top:1.2em">Vida, mana e energia</h3>
      <p>Vida: <b>${g.hp.base}</b> no nível 1, +<b>${g.hp.perLevel}</b> por nível.<br>
         Mana: ${steps(g.manaSteps)}<br>Energia: ${steps(g.energySteps)}</p>
      ${fold('Tabela de XP por nível', `<table><tr><th>Nível</th><th>XP para o próximo</th></tr>
        ${g.xpTable.map(r => `<tr><td>${r.level}</td><td>${r.xp.toLocaleString('pt-BR')}</td></tr>`).join('')}</table>`)}
      ${g.adventure ? trainingGuide(g) : ''}`],
    ['atributos', 'Atributos', (() => { const pct = (v, d = 0) => `${(v * 100).toFixed(d).replace('.', ',')}%`; const dexAt = d => g.dodge.max * d / (d + g.dodge.half); return `
      <p>Cada atributo vai até <b>${g.attributeCap}</b>, e antes disso até o seu <b>nível + ${g.capOverLevel}</b>. No nível ${g.maxLevel} dá para ter 3 físicos e 3 mágicos no máximo. Os <b>físicos</b> aparecem no perfil do personagem e os <b>mágicos</b>
         na página do grimório (botão <b>Grimório</b> no <code>/perfil</code>). Cada grupo tem os próprios pontos.</p>
      <table style="margin-top:1em"><tr><th>Atributo físico</th><th>O que faz</th></tr>
        <tr><td><b>Força</b></td><td>Dano dos golpes físicos (Soco, Chute). Na Anti Magia, fortalece as três formas e aumenta a chance de atordoar e de selar.</td></tr>
        <tr><td><b>Destreza</b></td><td>Decide quem começa a batalha e soma em <b>toda</b> esquiva (normal e mágicas). Rende cada vez menos:
          15 pontos = +${pct(dexAt(15))}, 30 = +${pct(dexAt(30))}, 50 = +${pct(dexAt(50))}. A chance de esquiva nunca passa de <b>${pct(g.dodge.cap)}</b>.</td></tr>
        <tr><td><b>Resistência</b></td><td>Corta <b>${pct(g.resistPerPoint, 1)}</b> de qualquer golpe por ponto (50 pontos = ${pct(g.resistPerPoint * 50)}) e aumenta o Bloqueio.
          Somada às proteções das magias, a redução vai até ${pct(g.resistCap)}.</td></tr>
        <tr><td><b>Inteligência</b></td><td>Fabricação de itens: quanto mais raro o item, mais Inteligência a receita exige (veja <a href="#/guia/itens">Itens e fabricação</a>).</td></tr>
        <tr><td><b>Armas Brancas</b></td><td>Dano dos golpes de arma (Katana, Faca Paralisadora) e de todos os ataques da Anti Magia.</td></tr>
      </table>
      <table style="margin-top:1em"><tr><th>Atributo mágico</th><th>O que faz</th></tr>
        <tr><td><b>Magia de Ataque</b></td><td>Dano das magias de ataque.</td></tr>
        <tr><td><b>Magia de Defesa</b></td><td>Quanto as barreiras mágicas (reações de bloqueio) absorvem.</td></tr>
        <tr><td><b>Magia de Criação</b></td><td>Vida das invocações (+${pct(g.parts.creationHpPerPoint)} por ponto) e o dano delas. Nas masmorras, as criaturas também atacam as invocações que estiverem na frente.
          As magias que criam veículos e objetos (Carruagem de Aço, Locomotiva do Vigário...) só exigem Criação para aprender: o efeito delas não muda.</td></tr>
        <tr><td><b>Magia de Cura</b></td><td>Vida e mana recuperadas pelas magias de cura.</td></tr>
        <tr><td><b>Magia de Reforço</b></td><td>A força dos buffs que você lança, como o dano extra e a redução de dano (+${pct(g.parts.reinforcementPerPoint * 50)} com 50 pontos).
          Cresce a cada ponto; a duração e as casas extras de movimento não mudam.</td></tr>
        <tr><td><b>Magia de Restrição</b></td><td>Dano das magias de Restrição e os efeitos que prendem ou travam: pegam mais fácil e têm
          ${pct(g.parts.holdTurnPerPoint * 50)} de chance de durar 1 turno a mais com 50 pontos (menos o Atordoado). Todo alvo Preso, Imobilizado, Paralisado ou Congelado leva
          <b>+${pct(g.parts.holdDamage)}</b> de dano, e até +${pct(g.parts.holdDamage + g.parts.holdDamagePerPoint * 50)} de quem tem 50 de Restrição.</td></tr>
        <tr><td><b>Magia de Maldição</b></td><td>Efeitos que tiram vida a cada turno (Sangramento, Queimadura, Envenenado): mais chance de pegar
          e muito mais dano por turno, a cada ponto.</td></tr>
        <tr><td><b>Magia de Armadilha</b></td><td>Dano das armadilhas escondidas e dos círculos de contra-ataque. Também deixa as armadilhas mais difíceis de escapar
          e os círculos mais difíceis de falhar ou quebrar.</td></tr>
      </table>
      ${callout('info', 'Atributo principal', `Cada magia tem um atributo principal, que aumenta o número dela (dano, cura ou absorção). Quanto mais forte a base da magia, mais ela aproveita cada ponto. Além disso, Criação, Reforço,
         Restrição e Maldição melhoram essas partes de <b>qualquer</b> magia sua: um ataque que causa sangramento também sangra mais com Maldição.`)}
      ${callout('warn', 'Requisitos para aprender', `Para comprar uma magia (ou um rank) na Árvore, além do nível e dos pontos de habilidade, você precisa de pontos no atributo dela.
         Quanto mais alto o nível da magia, mais pontos ela exige.`)}
      ${callout('tip', 'Recarga das esquivas', `As reações de esquiva têm recarga: a Esquiva só pode ser usada uma vez por rodada, e as esquivas mágicas precisam de mais tempo. A Esquiva comum não escapa de golpes em área (cone, explosão ou em volta); as mágicas escapam.`)}`; })()],
    ['combate', 'Combate', `
      <p>As batalhas acontecem num mapa em grade. No seu turno você primeiro se move (até <b>${g.movesPerTurn}</b> casas, sem diagonal)
         e depois age, escolhendo nos menus <b>Ação Ofensiva</b> e <b>Ação Bônus</b> do painel:</p>
      <ul>
        <li><b>Ataque</b>: uma por turno. Você mira no mapa (um alvo, linha, cone ou explosão, conforme a magia) e confirma. O golpe é resolvido quando você encerra o turno: todo inimigo nas casas vermelhas é atingido e escolhe a própria reação. Atacar encerra o turno, então use a ação bônus antes.</li>
        <li><b>Fugir</b>: só quem lidera o grupo tenta; a chance sobe com a Destreza e, se falhar, o turno é perdido.</li>
        <li><b>Ação bônus</b>: uma por turno, acontece na hora (portais, curas, magias ativas...).</li>
        <li><b>Reação</b>: usada quando você é atacado (esquiva, bloqueio, capturas de magia...).</li>
      </ul>
      ${callout('tip', 'Sem mana ou energia?', `Sem mana ou energia? O botão <b>Recuperar</b> gasta o turno inteiro (sem andar nem agir) e devolve parte das duas.`)}
      <p>Ataques gastam energia (golpes físicos) ou mana (magias). Todo ataque tem <b>${pct(g.critChance)}</b> de chance de crítico,
         que multiplica o dano por <b>${g.critMultiplier}</b>.</p>
      <h3>Habilidades de todo mundo</h3>
      <table><tr><th>Habilidade</th><th>Tipo</th><th>Custo</th><th>Detalhes</th></tr>${basic}</table>`],
    ['grimorios', 'Grimórios e raridades', `
      <p>O grimório define a sua árvore de magias. Ele é sorteado na <b>Cerimônia dos Grimórios</b> (<code>/cerimonia</code>, a partir do nível 3, uma única vez), junto com o trevo. Quanto mais raro, mais fortes são as magias dele (dano, cura, bloqueio e invocações).</p>
      <table><tr><th>Raridade</th><th>Chance</th><th>Força das magias</th></tr>
        ${g.rarities.map(r => `<tr><td><span class="tag rar-${r.id}">${esc(r.name)}</span></td><td>${esc(r.chance)}</td><td>${g.raritiesScale[r.id]}×</td></tr>`).join('')}</table>
      <p style="margin-top:1em"><b>Magia de Comida:</b> quem tem o Grimório do Algodão e a linhagem Anão desperta um segundo grimório no nível 30. Ele é lendário, tem uma magia só e aparece numa aba própria da árvore de habilidades. Trocar de grimório ou de linhagem o faz sumir, e os pontos gastos nele voltam.</p>
      <p style="margin-top:1em"><a href="#/grimorios">Ver todos os grimórios →</a></p>`],
    ['linhagens', 'Linhagens', `
      <p>A linhagem é o sangue do seu mago. Ela é sorteada na criação da ficha, <b>uma única vez</b>;
         depois disso, só com um spin de linhagem (<code>/spinlinhagem</code>). Ela dá três coisas:</p>
      <ul>
        <li><b>Atributos</b>: uma % a mais em dois atributos, calculada sobre os pontos que você colocou neles. Vale com qualquer grimório, contam para aprender magias e passam do limite.</li>
        <li><b>Vantagens</b>: poderes próprios da família.</li>
        <li><b>Afinidade</b>: se o seu grimório for um dos da família, as magias dele ficam mais fortes (dano, cura e defesa).
            Assim, um grimório comum nas mãos certas chega perto de um épico.</li>
      </ul>
      <table><tr><th>Raridade</th><th>Chance</th><th>Atributos</th><th>Magias da afinidade</th></tr>
        ${g.lineages.map(r => `<tr><td><span class="tag rar-${r.id}">${esc(r.name)}</span></td><td>${esc(r.chance)}</td><td>+${r.bonus[0]}% e +${r.bonus[1]}%</td>
          <td>+${r.affinity.min}% a +${r.affinity.max}%</td></tr>`).join('')}</table>
      <p class="muted">O ganho é maior em grimórios comuns e menor nos mais raros, que já são fortes sozinhos. Os valores
         não contam os atributos nem as vantagens da linhagem.</p>
      <h3 style="margin-top:1.4em">Todas as linhagens</h3>
      ${lineageList(lineageTiers)}`],
    ['tracos', 'Traços', `
      <p>O traço é uma qualidade do seu mago, que soma com a linhagem. Ele é sorteado na criação da ficha,
         <b>uma única vez</b>; depois disso, só com um spin de traço (<code>/spintraco</code>). Os bônus de atributo são em % sobre os pontos que você colocou: atributo
         com 0 pontos continua em 0.</p>
      ${traitList(traitTiers)}`],
    ['espiritos', 'Espíritos elementais', `
      <p>Os espíritos são seres de mana que moram em <b>pergaminhos</b>. Quem absorve um deles ganha muito poder no seu elemento e uma
         <b>árvore de magias própria</b>, na aba do espírito dentro da árvore de habilidades do grimório (a aba só aparece para quem tem um espírito).</p>
      <ul>
        <li>Cada espírito é <b>único</b>: só um jogador do servidor tem o pergaminho de cada um.</li>
        <li>O pergaminho só aparece para quem tem o <b>grimório do elemento</b> dele, e só serve para essa pessoa.</li>
        <li>Cada pessoa absorve <b>um</b> espírito, e não tem volta. Use <code>/espirito</code> com o pergaminho no inventário.</li>
        <li>As magias do grimório do elemento ficam muito mais fortes, como um grimório de raridade bem maior.</li>
      </ul>
      <div class="spirit-cards">${(g.spirits ?? []).map(s => `
        <article class="spirit-card">
          ${s.portrait ? `<img src="${esc(s.portrait)}" alt="${esc(s.name)}" loading="lazy">` : ''}
          <div><h3>${esc(s.name)} <small class="muted">${esc(s.title)}</small></h3>
            <p>${esc(s.story)}</p>
            <p><b>Grimório:</b> ${esc(s.grimoire.name)} · <b>Pergaminho:</b> ${esc(s.scroll ?? '—')}</p>
            <p><b>Bônus:</b> força ×${String(s.scaleFrom).replace(".", ",")} → ×${String(s.growth ? s.scaleStart : s.scaleTo).replace(".", ",")}${s.growth ? ` (e até ×${String(s.scaleTo).replace(".", ",")} quando ela chega ao estágio grande)` : ''}, +${s.growth ? s.powerStart : s.powerPct}% de força${s.growth ? ` (até +${s.powerPct}%)` : ''} nas magias do grimório, e ${s.abilityCount} magias do espírito.</p></div>
        </article>`).join('')}</div>
      ${callout('info', 'Onde achar', 'Onde cada pergaminho pode ser encontrado ainda será definido.')}`],
    ['demonios', 'Poderes demoníacos', `
      <p>Nos grimórios de <b>cinco folhas</b> habita um demônio. Quem tira o <b>trevo de 5 folhas</b> (na cerimônia ou no <code>/spintrevo</code>) sorteia, na hora,
         um dos três poderes demoníacos, todos com a mesma chance. Veja o seu com <code>/demonio</code>.</p>
      <ul>
        <li>O poder <b>só dura enquanto o trevo tiver 5 folhas</b>: se um novo spin de trevo trouxer 3 ou 4 folhas, o demônio vai embora (os pontos gastos nas magias dele voltam).</li>
        <li>O trevo de 5 folhas tem a mesma força do de 4 nas magias, e ele também fortalece as magias do poder demoníaco.</li>
        <li><b>Liebe</b> não é uma árvore a mais: o <b>Grimório Anti Magia</b>, mítico, toma o lugar do seu grimório. Quem o carrega <b>não tem atributos mágicos</b>: em troca, ganha pontos físicos a mais conforme sobe de nível (<b>+${g.antimagiaBonusMax}</b> no nível ${g.maxLevel}). Se o poder for embora, o grimório antigo e os atributos mágicos voltam, e os pontos extras saem (se já foram gastos, você distribui os físicos de novo).
          <ul>
            <li><b>Onde pôr os pontos:</b> Armas Brancas é o dano de todos os ataques, Força fortalece as formas (Negra, Berserk e União Demoníaca) e a chance de atordoar e de selar, e Destreza aumenta a Defesa com Espada.</li>
            <li><b>Equipamento:</b> para os itens, os ataques dela são <b>golpes físicos</b>. Itens de dano físico ajudam; varinhas e cajados, não. Veja a <a href="#/guia/itens">linha da espada</a>.</li>
          </ul></li>
        <li><b>Lúcifero</b> e <b>Megicula</b> ficam ao lado do seu grimório, numa <b>árvore própria</b> na aba <b>Demônio</b> da árvore de habilidades (como a aba dos espíritos). Você mantém o seu grimório e ganha as duas árvores.</li>
        <li>As magias de Lúcifero e Megicula ficam <b>entre um grimório lendário e um mítico</b> (força ×${String((g.demons ?? []).find(d => !d.grimoire)?.scaleTo ?? '').replace('.', ',')}, contra ×${String(g.raritiesScale.lendario).replace('.', ',')} do lendário e ×${String(g.raritiesScale.mitico).replace('.', ',')} do mítico).</li>
      </ul>
      <div class="spirit-cards">${(g.demons ?? []).map(d => `
        <article class="spirit-card">
          ${d.portrait ? `<img src="${esc(d.portrait)}" alt="${esc(d.name)}" loading="lazy">` : ''}
          <div><h3>${esc(d.name)} <small class="muted">${esc(d.title)}</small></h3>
            <p>${esc(d.story)}</p>
            <p><b>Poder:</b> ${esc(d.power)} · <b>Como obter:</b> trevo de 5 folhas</p>
            <p>${d.grimoire ? `<b>Bônus:</b> vira o grimório <a href="#/grimorios">${esc(d.grimoire.name)}</a> (mítico, força ×${String(d.scaleTo).replace('.', ',')}), com ${d.abilityCount} magias de espada, defesa e formas, feitas para cortar magia.`
              : d.soon ? '<b>Bônus:</b> árvore própria de magias na aba Demônio. As magias dela ainda serão definidas.'
              : `<b>Bônus:</b> árvore própria de ${d.abilityCount} magias na aba Demônio, com força ×${String(d.scaleTo).replace('.', ',')}.`}</p></div>
        </article>`).join('')}</div>`],
    ['viagem', 'Viagens', (() => { const t = g.travel; return `
      <p>Você só vê os canais de RP do lugar onde está. Todo mundo começa em <b>${esc(t.start)}</b>. Para ir a outro lugar, use <code>/viajar</code>: escolha o destino e como quer ir. Durante o caminho, o seu canal é o da estrada, e na chegada ele muda sozinho.</p>
      ${callout('info', 'O tempo depende de onde você está', 'O /viajar mostra o tempo de cada destino antes de você partir, do mais perto ao mais longe.')}
      <h3>Jeitos de viajar</h3>
      <p>A pé todo mundo vai. A Vassoura Mágica é de quem termina o <a href="#/guia/exame">Exame de Admissão</a>, e as magias de transporte valem para quem já as aprendeu.</p>
      <p>A vassoura e as magias levam mais gente, até o limite de cada uma. Escolha quem vai: a pessoa precisa estar no mesmo lugar e aceitar o convite em até 2 minutos.</p>
      <table><tr><th>Como</th><th>Mais rápido que a pé</th><th>Pessoas (com você)</th></tr>
        ${t.ways.map(w => `<tr><td>${emojiImg(w.emoji)} ${esc(w.name)}</td><td>${w.faster}%</td><td>${w.seats}</td></tr>`).join('')}</table>
      <h3>Tempos saindo de ${esc(t.start)}, a pé</h3>
      <table><tr><th>Destino</th><th>Tempo</th><th>O que pede</th></tr>
        ${t.places.map(l => `<tr><td>${l.image ? `<img class="emoji-img" src="${esc(l.image)}" alt="">` : emojiImg(l.emoji)} ${esc(l.name)}</td><td>${l.time}</td><td>${l.needs ? esc(l.needs) : '<span class="muted">nada</span>'}</td></tr>`).join('')}</table>
      <p>Os <b>CTs</b> são as bases dos esquadrões, e qualquer um pode visitar.</p>
      <p>Não dá para partir no meio de uma batalha ou de uma masmorra.</p>`; })()],
    ['mundo', 'Mundo aberto', (() => { const w = g.world; const drops = loc => loc.drops.map(d => `${emojiImg(d.emoji)} ${esc(d.name)} <small class="muted">(${d.chance}%)</small>`).join(', ');
      const kindName = { coleta: 'Coleta', caca: 'Caça', pesca: 'Pesca' };
      return `
      <p>Cada canal da categoria <b>Mundo Aberto</b> é um lugar: use o comando no canal certo. Não há exigência de nível. Cada lugar tem a sua própria espera de
         <b>${w.cooldownHours} horas</b>, então dá para passar por todos e voltar quando cada um liberar.</p>
      <ul>
        <li><code>/coletar</code> na <b>Floresta</b>, no <b>Riacho</b>, no <b>Campo</b> e na <b>Montanha</b>: recursos básicos e, com pouquíssima chance, um item raro.</li>
        <li><code>/pescar</code> no <b>Riacho</b> e no <b>Lago</b>: peixes e, às vezes, uma truta. Às vezes ninguém morde.</li>
        <li><code>/cacar</code> na <b>Floresta</b>: um combate de verdade contra um javali selvagem (caça de iniciante). Você anda pelas setas do painel e ataca pelo menu <b>Ação Ofensiva</b>; se vencer, leva carne, couro e, com sorte, uma presa.</li>
      </ul>
      <table><tr><th>Local</th><th>Atividade</th><th>O que dá (chance)</th></tr>
        ${w.locations.map(l => `<tr><td>${emojiImg(l.emoji)} <b>${esc(l.name)}</b></td><td>${kindName[l.kind]}</td><td>${drops(l)}</td></tr>`).join('')}</table>
      ${callout('info', 'Itens raros', `Os itens mais raros (e os especiais, como as Pedras Mágicas) vêm de dungeons e missões, não da coleta.`)}`; })()],
    ['fome', 'Fome e comida', (() => { const h = g.world.hunger; const foods = g.world.recipes.filter(r => r.item.hunger).map(r => r.item);
      return `
      <p>Sua saciedade vai de 0 a ${h.max} e cai <b>1 ponto a cada ${h.messagesPerPoint} mensagens suas nos canais de RP</b> (parado ou fora do RP, não cai). Da metade para cima não muda nada; abaixo disso a fome enfraquece você nas batalhas:</p>
      <table><tr><th>Estado</th><th>Saciedade</th><th>Nas batalhas</th></tr>
        ${h.states.map(s => `<tr><td><b>${esc(s.name)}</b></td><td>${s.from === 0 ? '0' : s.from + '+'}</td><td>${esc(s.penalty)}</td></tr>`).join('')}</table>
      <p style="margin-top:1em">Veja a sua com <code>/fome</code> e coma com <code>/comer</code> (só come o necessário para encher). Comida se compra na <b>Feira</b>, se coleta
         (maçã) ou se cozinha com <code>/criar</code>: ${foods.map(f => `${emojiImg(f.emoji)} ${esc(f.name)}`).join(', ')}.</p>`; })()],
    ['itens', 'Itens e fabricação', (() => { const w = g.world; const mi = w.craftMinInt;
      return `
      <p>Itens vêm de três lugares: <b>coleta</b> no mundo aberto, <b>masmorras</b> (<code>/explorar masmorra</code>) e <b>fabricação</b> com <code>/criar</code>. Equipe 1 arma e 1 acessório com <code>/equipar</code>; consumíveis são usados na batalha pelos menus de ação.
         Cada item tem uma raridade, e o que é mais raro exige mais <b>Inteligência</b> e ingredientes mais raros. A fabricação nunca falha: se você tem o que a receita pede, o item sai.</p>
      <p><b>Fabricação em degraus:</b> os itens fortes são feitos de itens menores. Primeiro vêm os materiais da coleta e da caça;
         com eles se fazem <b>materiais trabalhados</b> (tábua, barra de ferro, couro curtido, tecido); depois entram os
         <b>materiais de masmorra</b>, que viram <b>componentes</b> (Cristal Lapidado, Núcleo Arcano); e só então o item final. Equipamento <b>épico ou lendário</b> só se consegue fabricando.</p>
      <p><b>Caixas de Roupas:</b> fabrique uma caixa (rank D, C, B, A ou S) com <code>/criar</code> e abra com <code>/abrir</code>: saem 3 peças de roupa avulsas.
         Quanto maior o rank, maior a chance de peça rara; a S só solta peças épicas, lendárias e míticas.</p>
      <p><b>Linha da magia:</b> Varinha → Varinha com Broche → Cajado Mágico → Cajado Arcano → Cajado Celestial. Cada um é
         ingrediente do próximo, e o novo já entra equipado. Os materiais marcados como <b>masmorras futuras</b> ainda não caem em lugar nenhum.</p>
      <p><b>Linha da espada:</b> Espada do Cavaleiro Caído → Lâmina do Juramento. Aumentam o dano físico, inclusive o dos ataques da <b>Anti Magia</b>, e não mudam o das outras magias. A Espada se fabrica com material das Ruínas (e, muito raramente, cai pronta lá); a Lâmina leva a Espada e materiais de cinco masmorras.
         A <b>Katana</b> e a <b>Faca Paralisadora</b> são diferentes: em vez de bônus, dão um golpe próprio.</p>
      <table><tr><th>Raridade</th><th>Inteligência mínima</th></tr>
        ${g.rarities.length ? Object.entries(mi).map(([id, n]) => `<tr><td>${esc({ comum: 'Comum', incomum: 'Incomum', raro: 'Raro', epico: 'Épico', lendario: 'Lendário' }[id])}</td><td>${n}</td></tr>`).join('') : ''}</table>
      <h3 style="margin-top:1.2em">O que cada item faz e como fabricar</h3>
      ${recipeGroups(w.recipes)}
      <h3 style="margin-top:1.2em">Lojas e moedas</h3>
      <p>A moeda do jogo é a <b>${esc(w.currency.name)}</b> ${emojiImg(w.currency.emoji)}. Venda qualquer item com <code>/vender</code> (as lojas pagam ${Math.round(w.sellRate * 100)}% do valor)
         e compre no Discord, com <code>/loja</code> e <code>/feira</code>, no canal de cada uma.</p>`; })()],
    ['efeitos', 'Efeitos', `
      <p>Efeitos negativos que as magias colocam no alvo. São os mesmos para todos os grimórios: cada magia escolhe quais
         aplica, por quantos turnos e com que força.</p>
      <table><tr><th>Efeito</th><th>O que faz</th></tr>
        ${g.effects.map(e => `<tr><td class="fx"><img src="/img/efeitos/${esc(e.id)}.png" alt="" loading="lazy" onerror="this.replaceWith('${e.emoji}')"> <b>${esc(e.name)}</b></td><td>${esc(e.desc ?? '')}</td></tr>`).join('')}</table>
      <p style="margin-top:1em">Os fortalecimentos não são efeitos: são <b>magias ativas</b>. Cada magia diz o que dá enquanto
         estiver ativa (mais dano, menos dano recebido, mais movimento...), e algumas liberam outras magias do grimório.
         Veja os detalhes de cada uma na árvore do grimório.</p>`],
    ['parties', 'Parties', `
      <p>Monte um grupo de até <b>${g.partyMaxSize}</b> jogadores com <code>/party criar</code> e <code>/party convidar</code>.
         Em party, o líder desafia e todos lutam juntos. O mapa cresce com o número de jogadores.</p>`],
    // Bot ainda na versão antiga (sem g.adventure): o guia abre sem os capítulos novos, em vez de dar erro
    ...(!g.adventure ? [] : [
    ['masmorras', 'Masmorras', (() => { const d = g.adventure.dungeons; const bold = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); return `
      <p>Uma masmorra é uma expedição de <b>1 a ${g.partyMaxSize}</b> jogadores: salas, escolhas, lutas e um chefe no fim. É de lá que saem os materiais dos equipamentos mais fortes. Você pode explorar <b>uma masmorra por dia</b>, seja qual for (vira à meia-noite, horário de Brasília).</p>
      <h3>Como entrar</h3>
      <ol>
        <li>Vá ao lugar do mapa onde a masmorra fica (veja a tabela abaixo) e use <code>/explorar masmorra</code>. Abre um grupo com ${g.partyMaxSize} vagas.</li>
        <li>Quem quiser ir junto clica em <b>Entrar</b>. Não precisa estar em party, mas cada um precisa do nível mínimo.</li>
        <li>Quem abriu o grupo (👑) clica em <b>Começar</b>. O grupo tem ${d.lobbyMin} minutos para partir.</li>
        <li>O bot cria um tópico só para a expedição, e tudo acontece lá dentro.</li>
      </ol>
      <h3>As masmorras</h3>
      <table><tr><th>Masmorra</th><th>Onde fica</th><th>Nível mínimo</th><th>Como é</th></tr>
        ${d.list.map(x => `<tr><td>${emojiImg(x.emoji)} <b>${esc(x.name)}</b></td><td>${x.place ? `<b>${esc(x.place.name)}</b><br><small>${esc(x.place.area)}</small>` : ''}</td><td>${x.minLevel}</td><td>${bold(x.description)}</td></tr>`).join('')}</table>
      <p>As criaturas acompanham o nível do grupo: se vocês forem mais fortes que a masmorra, elas também serão. Quanto mais gente, mais fortes elas ficam.</p>
      <h3>O caminho até o chefe</h3>
      <p>Nas três primeiras masmorras, cada sala tem 2 ou 3 portas, e cada porta dá uma pista do que há atrás. O grupo vota:
         vence a maioria e, no empate, decide quem lidera. Cada votação dura ${d.voteSec} segundos. Você pode encontrar:</p>
      <ul>
        <li><b>Lutas</b> comuns e de <b>elite</b> (mais difíceis e com mais XP).</li>
        <li><b>Baús</b>: podem ter itens, uma armadilha ou um monstro disfarçado. Examinar usa a Inteligência do melhor do grupo, e é só um palpite.</li>
        <li><b>Eventos</b> e <b>pedidos de ajuda</b>: escolhas com risco. Muitas usam os seus atributos, e nem todo mundo que pede ajuda é honesto.</li>
        <li><b>Descanso</b>: devolve ${pct(d.rest.hp)} da vida, ${pct(d.rest.mana)} da mana e ${pct(d.rest.energy)} da energia.</li>
      </ul>
      <p>Três delas têm regras próprias:</p>
      <ul>
        <li><b>Masmorra do Vulcão Ultime</b>: o calor tira vida a cada sala nova. Quanto mais Resistência, menos dói.</li>
        <li><b>Catacumbas Úmidas</b>: não tem portas, tem um mapa. Achem os três selos para abrir a tumba do chefe. A maré sobe a cada passo e, quando está alta, atrapalha nas lutas e machuca.</li>
        <li><b>Santuário das Raízes Esquecidas</b>: vocês passam por três raízes e a floresta reage às suas escolhas. Se ela confiar em vocês, ajuda; se ficar furiosa, luta contra. O chefe também depende disso.</li>
      </ul>
      ${callout('warn', 'A vida não volta sozinha', `Vida, mana e energia continuam de uma sala para outra. Vencer uma luta devolve ${pct(d.afterFight.mana)} da mana e ${pct(d.afterFight.energy)} da energia, mas nada de vida.
         Também há armadilhas escondidas no chão das lutas: a Destreza ajuda a escapar delas.`)}
      <h3>Recompensas</h3>
      <ul>
        <li>O XP e os itens só são entregues <b>se o chefe cair</b>. Cada um recebe os seus próprios itens.</li>
        <li>Quem cai numa luta fica fora do resto da expedição e recebe <b>${pct(d.fallenShare)}</b> das recompensas, se o grupo vencer.</li>
        <li>Se todos caírem, fugirem ou abandonarem, ninguém leva nada. A exploração do dia é gasta do mesmo jeito.</li>
        <li>Cada masmorra tem material que <b>só cai nela</b>. As receitas fortes misturam materiais de várias, então vale voltar às mais fáceis (veja <a href="#/guia/itens">Itens e fabricação</a>).</li>
      </ul>
      ${callout('info', 'Fugir e ficar parado', `Só quem lidera pode tentar fugir, no próprio turno. A Destreza média do grupo aumenta a chance, que vai até ${pct(d.flee.max)} (no chefe, cai pela metade). Quem demora mais de ${d.turnMin} minutos perde o turno,
         e a expedição é abandonada se ninguém responder ${d.maxIdle} vezes seguidas.`)}`; })()],
    ['missoes', 'Missões', (() => { const q = g.adventure.quests; const coin = `${esc(g.world.currency.name)} ${emojiImg(g.world.currency.emoji)}`;
      const list = l => `<table><tr><th>Missão</th><th>Objetivo</th></tr>${l.map(m => `<tr><td>${emojiImg(m.emoji)} <b>${esc(m.name)}</b></td><td>${esc(m.goal)}</td></tr>`).join('')}</table>`; return `
      <p>O painel <code>/missoes</code> reúne tudo: <b>Diárias</b>, <b>Semanais</b>, <b>História</b>, <b>Eventos</b> e as que estão <b>Em andamento</b>. Algumas missões não aparecem nele: você precisa ir até o lugar certo e procurar.</p>
      <h3>Onde pegar</h3>
      <table><tr><th>Onde</th><th>Como</th></tr>
        <tr><td><b>Painel</b></td><td><code>/missoes</code>, em qualquer canal, nas abas História e Eventos. Os eventos só abrem quando a staff libera.</td></tr>
        <tr><td><b>Com um personagem</b></td><td>Vá ao canal onde ele está (um vilarejo, por exemplo) e use <code>/procurar</code>. Não precisa ter esquadrão.</td></tr>
        <tr><td><b>No mural do esquadrão</b></td><td><code>/procurar</code> no canal do CT do seu esquadrão. Só os integrantes veem, e o seu rank limita quais você pode pegar (veja <a href="#/guia/esquadroes">Esquadrões e ranks</a>).</td></tr></table>
      <p>As missões têm rank, de <b>D</b> (mais simples) a <b>S</b>. Algumas pedem um nível, e as repetíveis têm um tempo de espera. A recompensa aparece antes de você aceitar.</p>
      <h3>O que acontece numa missão</h3>
      <ul>
        <li><b>Conversar</b>: clique em <b>Falar com…</b> e responda com <code>/falar</code>. Em algumas conversas você precisa convencer a pessoa, então pense no que vai dizer.</li>
        <li><b>Ir até um lugar</b>: escreva uma mensagem no canal pedido. Isso já conta como chegada. Pode haver prazo.</li>
        <li><b>Entregar</b>: junte os itens e clique em <b>Entregar</b>.</li>
        <li><b>Lutar</b>: clique em <b>Enfrentar</b>. É uma batalha normal, com o grupo todo.</li>
        <li><b>Decidir</b>: o grupo vota. A escolha pode mudar a história e a recompensa.</li>
      </ul>
      ${callout('tip', 'Em grupo', `Em party, só o líder aceita a missão, e entra junto quem cumprir os requisitos. Quem chegar depois pode entrar pela aba Em andamento.`)}
      ${callout('info', 'Perdeu o painel da missão?', `Na aba Em andamento, abra a missão e clique em <b>Reenviar o painel aqui</b>. É lá também que você pode abandoná-la.`)}
      <h3>Diárias e semanais</h3>
      <p>Você recebe <b>${q.perPeriod.diaria} diárias</b> e <b>${q.perPeriod.semanal} semanais</b> sorteadas. O progresso conta sozinho enquanto você joga.</p>
      <table><tr><th>Tipo</th><th>Recompensa de cada uma</th><th>Quando troca</th></tr>
        <tr><td><b>Diária</b></td><td>${q.reward.diaria.xpPorNivel} XP × seu nível (no mínimo ${q.reward.diaria.xp}) e ${q.reward.diaria.moeda} ${coin}</td><td>Meia-noite (horário de Brasília)</td></tr>
        <tr><td><b>Semanal</b></td><td>${q.reward.semanal.xpPorNivel} XP × seu nível (no mínimo ${q.reward.semanal.xp}) e ${q.reward.semanal.moeda} ${coin}</td><td>Na virada de sábado para domingo</td></tr></table>
      ${callout('warn', 'Não esqueça de resgatar', `Terminou? Clique em <b>Resgatar</b> na aba. O que não for resgatado antes da troca se perde.`)}
      <p>Os duelos só contam a partir de ${q.pvp.rodadasMinimas} rodadas, e vencer o mesmo adversário vale no máximo ${q.pvp.mesmoParPorDia} vezes por dia.</p>
      ${fold(`Diárias que podem sair (${q.daily.length})`, list(q.daily))}
      ${fold(`Semanais que podem sair (${q.weekly.length})`, list(q.weekly))}`; })()],
    ['exame', 'Exame de Admissão', (() => { const x = g.adventure.exam; return `
      <p>O Exame de Admissão é a prova para se tornar um Cavaleiro Mágico. A <b>staff</b> marca o dia, inscreve os candidatos e inicia o exame. Para participar, você precisa ter a ficha aprovada.</p>
      <p>São quatro fases, e os pontos se somam do começo ao fim. As três primeiras acontecem numa janela que abre dentro do Discord, pelo botão <b>Abrir o Exame</b>; a última é no canal.</p>
      ${callout('tip', 'Antes de começar', `Entre num canal de voz do servidor, se o Discord pedir, e abra o exame assim que o botão aparecer: são cerca de 4 minutos de espera. Cada fase explica as regras antes de valer.`)}
      <h3>1ª fase: a vassoura</h3>
      <p>São <b>${x.broomRounds} rajadas de vento</b>. Em cada uma, você faz duas escolhas e confirma:</p>
      <ul>
        <li><b>Inclinação</b>: incline para o lado de onde o vento sopra. Se ele virar no meio da rajada, vale o lado final.</li>
        <li><b>Mana</b>: vento forte pede mais mana. O ar pesado pede um pouco mais, e o leve, um pouco menos.</li>
      </ul>
      <p>Todos começam no chão e sobem conforme acertam. Cair tira pontos, e terminar no alto dá bônus. A sua mana precisa durar até a última rajada, então economize.</p>
      <h3>2ª fase: o tiro ao alvo</h3>
      <p>São <b>5 rodadas de 15 segundos</b>. Clique nos alvos que voam pela tela: na mosca vale 10 pontos, e depois 7, 4 e 2 na borda. A cada rodada há mais alvos, menores e mais rápidos.
         Há um pequeno intervalo entre os disparos, então mire antes de clicar.</p>
      <h3>3ª fase: a Parede Rúnica</h3>
      <p>Você tem <b>${x.wallRounds} rodadas</b> para derrubar uma parede de 15 blocos com as magias do seu grimório, uma por rodada.</p>
      <ul>
        <li>O bloco que brilha é o <b>ponto fraco</b>. Quebre-o e a parede inteira passa a levar mais dano.</li>
        <li>Blocos com <b>armadura rúnica</b> levam metade do dano, a não ser que a magia ignore bloqueio.</li>
        <li>A parede se regenera um pouco a cada rodada. Magias de Restrição travam isso, as de Maldição continuam rachando e as invocações batem sozinhas.</li>
        <li>Sem mana? <b>Respirar</b> gasta a rodada e devolve ${pct(x.breath)} dela.</li>
      </ul>
      <p>Vale até ${x.wall.wall} pontos pelo quanto você quebrar, mais ${x.wall.weak} pelo ponto fraco e ${x.wall.perRoundLeft} por rodada que sobrar se a parede cair inteira.</p>
      <h3>4ª fase: o x1</h3>
      <p>Um duelo de verdade contra outro candidato. Use <code>/x1</code> no canal do exame para escolher o adversário, que precisa aceitar. Você tem 3 minutos; quem ficar sem par é sorteado. Os duelos acontecem um de cada vez.</p>
      <table><tr><th>Resultado</th><th>Pontos</th></tr>
        <tr><td>Vitória</td><td>${x.duel.win}</td></tr><tr><td>Ficou sem adversário (folga)</td><td>${x.duel.bye}</td></tr>
        <tr><td>Empate</td><td>${x.duel.draw}</td></tr><tr><td>Derrota</td><td>${x.duel.loss}</td></tr></table>
      <p>Um duelo que passa de 20 minutos termina, e vence quem tiver mais vida, em %.</p>
      ${callout('info', 'Quem passa?', `No fim sai a classificação com a soma das quatro fases. Quem anuncia os aprovados é a staff.`)}`; })()],
    ['esquadroes', 'Esquadrões e ranks', (() => { const k = g.adventure.knights; const ord = ['5ª', '4ª', '3ª', '2ª', '1ª'];
      const badge = r => `<img class="emoji-img" src="/img/emojis/rank_${r.id}.png" alt="" loading="lazy" onerror="this.remove()"> <b>${esc(r.name)}</b>`;
      const upTo = r => (r.missions.length > 1 ? `${r.missions[0]} a ${r.missions.at(-1)}` : r.missions[0]); return `
      <p>Os Cavaleiros Mágicos do Reino Clover se dividem em <b>${k.squads.length} esquadrões</b>. Existem dois placares de estrelas: o do <b>esquadrão</b>, que é de todos os integrantes, e o <b>seu</b>, que define o seu rank.</p>
      <div class="squad-list">${k.squads.map(s => `<span><img src="/img/esquadroes/${esc(s.id)}.png" alt="" loading="lazy" onerror="this.remove()">${esc(s.name)}</span>`).join('')}</div>
      <table><tr><th></th><th>Estrelas do esquadrão</th><th>Suas estrelas</th></tr>
        <tr><td><b>De onde vêm</b></td><td>Missões que dão estrelas, eventos e feitos registrados pela staff</td><td>Missões do mural do esquadrão que dão estrelas</td></tr>
        <tr><td><b>Para que servem</b></td><td>A posição do esquadrão no ranking</td><td>Subir de rank</td></tr>
        <tr><td><b>Zeram?</b></td><td>O ranking recomeça a cada temporada, mas o histórico fica</td><td>Nunca</td></tr>
        <tr><td><b>Onde ver</b></td><td><code>/esquadrao</code></td><td><code>/cavaleiro</code></td></tr></table>
      ${callout('info', 'Estrelas são prestígio', `Elas não deixam ninguém mais forte na batalha. O que o rank muda são as missões que você pode pegar.`)}
      <h3>Como ganhar estrelas</h3>
      <ol>
        <li>No canal do CT do seu esquadrão, use <code>/procurar</code> para ver o mural.</li>
        <li>Escolha uma missão que dê estrelas. Só as de rank C para cima podem dar, e a quantidade aparece na recompensa.</li>
        <li>Conclua, sozinho ou com uma party do mesmo esquadrão. <b>Cada participante</b> ganha todas as estrelas da missão, sem dividir.</li>
      </ol>
      <p>O esquadrão ganha a mesma quantidade, se houver uma temporada em andamento. Uma missão comum dá estrelas uma vez para cada pessoa e uma vez para o esquadrão; a repetível dá a cada conclusão.</p>
      <h3>Ranks dos Cavaleiros Mágicos</h3>
      <p>Todo cavaleiro começa como <b>Júnior 5ª Classe</b> e sobe até a 1ª antes de passar ao rank seguinte. Até Sênior 1ª Classe, a subida é automática.</p>
      <table><tr><th>Rank</th>${ord.map(o => `<th>${o}</th>`).join('')}<th>Missões do mural</th></tr>
        ${k.ranks.map(r => `<tr><td>${badge(r)}</td>${r.stars.length ? r.stars.map(n => `<td>${n}</td>`).join('') : `<td colspan="5">${r.id === 'grao' ? `${k.graoStars} estrelas e a nomeação da staff` : 'Escolhido pela staff: só existe um'}</td>`}<td>${upTo(r)}</td></tr>`).join('')}</table>
      <p class="muted">Os números são o total de estrelas que você precisa ter para chegar a cada classe.</p>
      <h3>Temporadas</h3>
      <p>A staff abre e encerra as temporadas. No fim, a classificação e o esquadrão campeão ficam guardados para sempre, e a disputa recomeça. Em <code>/esquadrao</code> você vê o ranking, os integrantes, as conquistas e o histórico de cada um.</p>`; })()],
    ]),
  ];
  const byId = Object.fromEntries(sections.map(([id, title, body]) => [id, { id, title, body }]));
  const chapters = GUIDE_CHAPTERS.filter(([, list]) => list.every(([id]) => byId[id]));
  const art = id => `--art:url('/img/g_${id}.jpg')`;
  const order = chapters.flatMap(([, list]) => list.map(([id]) => id));
  const section = byId[current];

  if (!section) {
    $app.innerHTML = `
      ${bannerArt('b_estante', 'Manual do cavaleiro mágico', 'Guia', 'Escolha um assunto. Se você acabou de chegar, comece pelo primeiro.')}
      ${chapters.map(([chapter, list], c) => `
        <section class="chapter c${c}">
          <h2 class="section-title"><span class="emblem">${ICONS[CHAPTER_ICONS[c]]}</span>${chapter}</h2>
          <div class="topics">${list.map(([id, summary]) => `
            <a class="topic" href="#/guia/${id}">
              ${NO_BANNER[id] ? `<span class="art no-art">${ICONS[NO_BANNER[id]]}</span>` : `<span class="art" style="${art(id)}${CARD_X[id] ? `;--art-x:${CARD_X[id]}` : ''}"></span>`}
              <span class="body"><span><b>${byId[id].title}</b><small>${summary}</small></span>${ICONS.arrow}</span></a>`).join('')}</div>
        </section>`).join('')}`;
    return;
  }

  const i = order.indexOf(section.id);
  const chapterName = chapters.find(([, list]) => list.some(([id]) => id === section.id))[0];
  const step = (id, label, cls, icon) => (id ? `<a class="btn ${cls}" href="#/guia/${id}"><small>${icon} ${label}</small>${byId[id].title}</a>` : '');
  $app.innerHTML = `
    <div class="crumbs"><a href="#/guia">Guia</a> › <span>${chapterName}</span> › <span>${byId[section.id].title}</span></div>
    <div class="guide">
      <details class="toc" ${window.innerWidth > 900 ? 'open' : ''}><summary>Assuntos do guia</summary><nav aria-label="Assuntos do guia">${chapters.map(([chapter, list], c) => `
        <span class="toc-group">${ICONS[CHAPTER_ICONS[c]]} ${chapter}</span>
        ${list.map(([id]) => `<a href="#/guia/${id}"${id === section.id ? ' class="active" aria-current="page"' : ''}>${byId[id].title}</a>`).join('')}`).join('')}</nav></details>
      <div>
        <article class="frame article"><div class="sec-art${NO_BANNER[section.id] ? ' no-art' : ''}" style="${NO_BANNER[section.id] ? '' : art(section.id)}"><h1>${section.title}</h1></div><div class="content">${section.body}</div></article>
        <div class="guide-steps">${step(order[i - 1], 'Anterior', 'prev', ICONS.back)}${step(order[i + 1], 'Próximo', 'primary next', ICONS.arrow)}</div>
      </div>
    </div>`;
  $app.querySelectorAll('.article table').forEach(t => {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    t.replaceWith(wrap);
    wrap.append(t);
  });
  if (section.id === 'tracos' || section.id === 'linhagens') wireList();
}

// ================= Grimórios =================
async function pageGrimoires(id) {
  const all = await api('/api/grimorios');
  const g = id && all.find(x => x.id === id);
  if (g) {
    if (!g.abilities.length) {
      $app.innerHTML = `<p><a href="#/grimorios">← Todos os grimórios</a></p>
        <div class="panel empty-state">${ICONS.book}<h2>Grimório ${esc(g.name)}</h2><p class="muted">A árvore deste grimório ainda está sendo preparada.</p></div>`;
      return;
    }
    // O grimório do próprio jogador abre a árvore com compra; os outros abrem como prévia
    if (me?.grimoire?.id === g.id) return pageArvore();
    renderTree(previewTree(g));
    evolutionNote(g, all);
    return;
  }
  const order = ['mitico', 'lendario', 'epico', 'raro', 'comum'];
  const book = x => {
    const ready = x.abilities.length > 0;
    const mine = me?.grimoire?.id === x.id;
    const tag = ready ? 'a' : 'div';
    return `<${tag} class="book rar-${x.rarity}${ready ? '' : ' soon'}${mine ? ' mine' : ''}" data-name="${esc(plain(x.name))}" ${ready ? `href="#/grimorios/${x.id}"` : ''}>
      <span class="gem"></span>
      ${mine ? '<span class="mine-tag">Seu grimório</span>' : ''}
      <div class="stage">${coverImg(x.id, '', "this.parentNode.classList.add('no-cover');this.remove()")}${bookIcon(x.rarity)}</div>
      ${ready ? '' : `<span class="seal"><span class="emblem">${ICONS.lock}</span></span>`}
      <div class="plate"><h3>${esc(x.name)}</h3>
        <span class="tag rar-${x.rarity}">${esc(x.rarityName)}</span>
        <span class="count">${ready ? `${x.abilities.length} magia${x.abilities.length === 1 ? '' : 's'}` : 'Em desenvolvimento'}</span></div>
    </${tag}>`;
  };
  const shelves = order.map(rar => {
    const list = all.filter(x => x.rarity === rar && !x.evolvesFrom); // os evoluídos ficam na página do grimório comum
    if (!list.length) return '';
    const ready = list.filter(x => x.abilities.length).length;
    return `<section class="shelf" data-rar="${rar}">
      <h2 class="section-title" style="--tone:var(--${rar})">${esc(list[0].rarityName)}<small>${list.length} grimório${list.length === 1 ? '' : 's'}${ready ? ` · ${ready} com magias` : ''}</small></h2>
      <div class="books">${list.map(book).join('')}</div></section>`;
  }).join('');
  $app.innerHTML = `
    ${bannerArt('b_grimorios', 'A Torre dos Grimórios', 'Grimórios', 'Abra um grimório para ver a árvore de magias. Os selados ainda estão sendo escritos.')}
    <div class="toolbar">
      <label class="search">${ICONS.search}<input type="search" id="book-search" placeholder="Procurar grimório pelo nome..." aria-label="Procurar grimório pelo nome"></label>
      <div class="filters">
        <button type="button" class="chip on" data-rar="">Todos</button>
        ${order.filter(r => all.some(x => x.rarity === r)).map(r => `<button type="button" class="chip rar-${r}" data-rar="${r}">${esc(all.find(x => x.rarity === r).rarityName)}</button>`).join('')}
      </div>
    </div>
    ${shelves}
    <div class="panel empty-state" id="no-books" hidden>${ICONS.book}<h2>Nenhum grimório encontrado</h2><p class="muted">Tente outro nome ou outra raridade.</p></div>`;

  let rar = '';
  const search = document.getElementById('book-search');
  const filter = () => {
    const text = plain(search.value.trim());
    let total = 0;
    $app.querySelectorAll('.shelf').forEach(shelf => {
      let shown = 0;
      shelf.querySelectorAll('.book').forEach(b => {
        b.hidden = !!(rar && shelf.dataset.rar !== rar) || !b.dataset.name.includes(text);
        if (!b.hidden) shown++;
      });
      shelf.hidden = !shown;
      total += shown;
    });
    document.getElementById('no-books').hidden = total > 0;
  };
  search.oninput = filter;
  $app.querySelectorAll('.chip').forEach(b => b.onclick = () => {
    rar = b.dataset.rar;
    $app.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b));
    filter();
  });
}

// ================= Linhagens =================
// Brasão da linhagem (um trevo enquanto a arte não existir)
const crest = (l, cls = 'crest') => (l.crest ? `<img class="${cls}" src="${esc(l.crest)}" alt="Brasão ${esc(l.name)}" loading="lazy">` : `<span class="${cls}">${clover(4)}</span>`);
// Liga o grimório comum ao evoluído por linhagem (Fogo <-> Fogo Vermillion, Água <-> Água Silva), no alto da prévia
function evolutionNote(g, all) {
  const evolved = g.evolvesFrom ? g : all.find(x => x.evolvesFrom === g.id);
  if (!evolved) return;
  const base = all.find(x => x.id === evolved.evolvesFrom);
  document.querySelector('.tree-head')?.insertAdjacentHTML('beforebegin', `<div class="notice">${g === evolved
    ? `${evolved.emoji} Evolução do grimório <a href="#/grimorios/${esc(base.id)}">${esc(base.name)}</a>, só para a linhagem <b>${esc(evolved.lineageName)}</b>: toma o lugar do comum, com estas magias.`
    : `${evolved.emoji} Com a linhagem <b>${esc(evolved.lineageName)}</b>, este grimório evolui para <a href="#/grimorios/${esc(evolved.id)}">${esc(evolved.name)}</a> (${esc(evolved.rarityName)}), com outra árvore no lugar desta.`}</div>`);
}

const affinityLinks = l => [
  ...l.affinity.map(g => `<a class="tag rar-${g.rarity}" href="#/grimorios/${esc(g.id)}" title="Magias cerca de ${g.gain}% mais fortes">${esc(g.name)} +${g.gain}%</a>`),
  ...(l.demons ?? []).map(d => `<a class="tag spirit-tag" href="#/guia/demonios" title="Magias de ${esc(d.name)} cerca de ${d.gain}% mais fortes">${esc(d.power)} +${d.gain}%</a>`),
].join(' ') || '<span class="muted">nenhum grimório</span>';

// Lista do Guia (linhagens e traços): busca, filtro por raridade e cartões que abrem no clique.
// `items`: { rarity, rarityName, name, icon, mine (texto, se for o do jogador), body (HTML de dentro) }
const pickList = (tiers, items, placeholder) => `
  <div class="toolbar">
    <label class="search">${ICONS.search}<input type="search" id="list-search" placeholder="${placeholder}" aria-label="${placeholder}"></label>
    <div class="filters">
      <button class="chip on" data-rar="">Todas</button>
      ${tiers.map(t => `<button class="chip rar-${t.id}" data-rar="${t.id}" title="${esc(t.chance)} de chance">${esc(t.name)}</button>`).join('')}
    </div>
  </div>
  <div class="traits">${items.map(it => `
    <details class="trait rar-${it.rarity}" data-rar="${it.rarity}" data-name="${esc(plain(it.name))}">
      <summary>${it.icon}<span class="trait-head">
        <span class="tag rar-${it.rarity}">${esc(it.rarityName)}</span>
        <b>${esc(it.name)}</b>
        <small class="muted">${it.mine ? `${it.mine} · ` : ''}Abrir efeito</small>
      </span></summary>
      ${it.body}
    </details>`).join('')}</div>`;

function wireList() {
  let rar = '';
  const search = document.getElementById('list-search');
  const filter = () => $app.querySelectorAll('.trait').forEach(el => {
    el.hidden = (rar && el.dataset.rar !== rar) || !el.dataset.name.includes(plain(search.value.trim()));
  });
  search.oninput = filter;
  $app.querySelectorAll('.chip').forEach(b => b.onclick = () => {
    rar = b.dataset.rar;
    $app.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b));
    filter();
  });
}

// Todas as linhagens (no Guia)
const lineageList = tiers => pickList(tiers, tiers.flatMap(t => t.lineages).map(l => ({
  rarity: l.rarity, rarityName: l.rarityName, name: l.name, mine: me?.lineage?.id === l.id && 'Sua linhagem',
  icon: `<span class="trait-icon">${crest(l)}</span>`,
  body: `<p class="muted">O sangue de ${esc(l.members)}</p>
    <div class="lin-attrs">${l.attrs.map(a => `<span class="pt-chip"><b>+${a.value}%</b> ${esc(a.name)}</span>`).join('')}</div>
    <ul>${l.traits.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    <div class="lin-affinity"><b>Afinidade:</b> ${affinityLinks(l)}</div>`,
})), 'Pesquisar linhagem...');

// ================= Traços =================
const traitIcon = t => `<span class="trait-icon">${t.icon ? `<img src="${esc(t.icon)}" alt="" loading="lazy">` : clover(4)}</span>`;

// Todos os traços (no Guia)
const traitList = tiers => pickList(tiers, tiers.flatMap(t => t.traits).map(t => ({
  rarity: t.rarity, rarityName: t.rarityName, name: t.name, mine: me?.trait?.id === t.id && 'Seu traço',
  icon: traitIcon(t),
  body: `<p class="muted">${esc(t.flavor)}</p><ul>${t.effects.map(e => `<li>${esc(e)}</li>`).join('')}</ul>`,
})), 'Pesquisar traço...');

// Texto sem acento e em minúsculas, para a busca
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Emoji desenhado do bot (assets/emojis); sem o desenho, cai no emoji comum
const emojiKey = e => [...e].map(c => c.codePointAt(0).toString(16)).filter(h => h !== 'fe0f').join('-');
const emojiImg = e => (e ? `<img class="emoji-img" src="/img/emojis/${emojiKey(e)}.png" alt="${esc(e)}" onerror="this.replaceWith(document.createTextNode(this.alt))">` : '');

// ================= Loja =================
// Reservada para os preços das moedas pagas do servidor (as lojas de itens do jogo ficam só no Discord).
// Quando os pacotes forem definidos, preencha COIN_PACKS: { name, amount, price, description }.
// A compra ainda não existe (o botão fica desligado).
const COIN_PACKS = [];
const coinPack = p => `
  <article class="panel coin-pack${p ? '' : ' sealed'}">
    <div class="pedestal">${p ? ICONS.bag : ICONS.chest}</div>
    <h3>${p ? esc(p.name) : 'Baú selado'}</h3>
    ${p ? `<p><b>${esc(p.amount)}</b> moedas</p><p>${esc(p.description)}</p><p><b>${esc(p.price)}</b></p>` : '<p>Ainda não há o que vender aqui.</p>'}
    <button type="button" class="btn" disabled>${ICONS.padlock} Em breve</button>
  </article>`;

function pageLoja() {
  $app.innerHTML = `
    ${bannerArt('b_loja', 'Moedas do servidor', 'Loja', 'O mercador ainda está arrumando as prateleiras.')}
    <h2 class="section-title">Em breve<small>Os preços das moedas do servidor vão aparecer aqui</small></h2>
    <div class="coin-grid">${(COIN_PACKS.length ? COIN_PACKS : [null, null, null]).map(coinPack).join('')}</div>`;
}

// ================= Rotas =================
const routes = { '': pageHome, guia: pageGuide, linhagens: () => pageGuide('linhagens'), tracos: () => pageGuide('tracos'), grimorios: pageGrimoires, arvore: pageArvore, perfil: pagePerfil, loja: pageLoja, estudio: pageEstudio };

// Comandos do Discord (/ficha, /perfil...) viram botões que copiam
function wireCommands() {
  $app.querySelectorAll('code').forEach(code => {
    const text = code.textContent.trim();
    if (!text.startsWith('/')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cmd';
    b.title = 'Copiar comando';
    b.innerHTML = `${esc(text)}${ICONS.copy}`;
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast(`Comando ${text} copiado. Cole no Discord.`, 'ok');
      } catch {
        toast(`Não deu para copiar. Digite ${text} no Discord.`, 'error');
      }
    };
    code.replaceWith(b);
  });
}

let currentRoute = 0;
async function route() {
  const [name = '', arg] = location.hash.replace(/^#\/?/, '').split('/');
  const turn = ++currentRoute;
  closeMenu();
  document.querySelectorAll('.nav a').forEach(a => {
    const on = a.dataset.route === name;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  // páginas de leitura são um pouco mais estreitas
  $app.classList.toggle('read', ['guia', 'linhagens', 'tracos'].includes(name));
  const page = routes[name] || pageHome;
  // só mostra o "carregando" se a página demorar
  const wait = setTimeout(() => ($app.innerHTML = `<div class="loading">${clover(4)} Abrindo o grimório...</div>`), 250);
  try {
    await page(arg);
  } catch (err) {
    if (err.status === 401) { me = null; renderAccount(); $app.innerHTML = needLogin('esta página'); }
    else $app.innerHTML = `<div class="panel empty-state error">${ICONS.lock}<h2>Algo deu errado</h2><p class="muted">${esc(err.message)}</p><button type="button" class="btn primary" onclick="location.reload()">Tentar de novo</button></div>`;
  } finally {
    clearTimeout(wait);
  }
  if (turn !== currentRoute) return;
  wireCommands();
  $app.style.animation = 'none';
  void $app.offsetWidth; // reinicia a animação de entrada
  $app.style.animation = '';
  window.scrollTo(0, 0);
}

const menuBtn = () => document.getElementById('menu-btn');
function closeMenu() {
  document.body.classList.remove('menu-open');
  menuBtn().setAttribute('aria-expanded', 'false');
  document.querySelector('.player')?.removeAttribute('open');
}

(async function init() {
  if (new URLSearchParams(location.search).get('erro') === 'login') {
    toast('Não foi possível entrar com o Discord. Tente de novo.', 'error');
    history.replaceState(null, '', location.pathname + location.hash);
  }
  document.getElementById('brand').insertAdjacentHTML('afterbegin', clover(4));
  document.getElementById('footer').innerHTML = `${clover(4)} Black Clover Nexus RP · um jogo do servidor, jogado no Discord`;
  document.querySelectorAll('.nav a').forEach(a => a.insertAdjacentHTML('afterbegin', ICONS[a.dataset.icon]));
  menuBtn().innerHTML = ICONS.menu;
  menuBtn().onclick = () => menuBtn().setAttribute('aria-expanded', String(document.body.classList.toggle('menu-open')));
  // fecha o menu do jogador ao clicar fora ou num link dele
  document.addEventListener('click', e => {
    const player = document.querySelector('.player[open]');
    if (player && (!player.contains(e.target) || e.target.closest('.player-menu a'))) player.removeAttribute('open');
  });
  try { me = await api('/api/me'); if (!me.user) me = null; } catch { me = null; }
  renderAccount();
  if (me?.podeEstudio) document.querySelector('.nav').insertAdjacentHTML('beforeend', `<a href="#/estudio" data-route="estudio" data-icon="flag">${ICONS.flag} Estúdio</a>`);
  try { const g = await api('/api/guia'); EFFECT_LIST = [...g.effects, ...(g.buffs ?? [])]; } catch { /* sem a lista, as descrições ficam com os emojis */ }
  window.addEventListener('hashchange', route);
  route();
})();
