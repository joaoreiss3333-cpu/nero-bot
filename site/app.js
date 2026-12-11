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

// ================= Desenhos (SVG) =================
// Trevo de `n` folhas. O de 5 folhas sai escuro com contorno dourado (o grimório do demônio, como no /perfil).
function clover(n = 4, { fill, stroke = '#0b090a', sw = 3 } = {}) {
  const demon = n >= 5;
  const leaf = 'M0,-3 C-7,-9 -17,-13 -13,-23 C-10,-29 -2,-27 0,-21 C2,-27 10,-29 13,-23 C17,-13 7,-9 0,-3Z';
  const s = n >= 5 ? 0.86 : 1;
  const leaves = Array.from({ length: n }, (_, i) => `<path d="${leaf}" transform="rotate(${(360 / n) * i}) scale(${s})"/>`).join('');
  return `<svg viewBox="-30 -30 60 60" aria-hidden="true"><g fill="${fill ?? (demon ? '#2a1f2f' : '#d6ab4e')}" stroke="${demon ? '#d6ab4e' : stroke}" stroke-width="${sw}" stroke-linejoin="round">${leaves}</g><circle r="3.4" fill="${demon ? '#b3141c' : '#0b090a'}"/></svg>`;
}

// Ícones de traço grosso (24×24): contorno de tinta + preenchimento colorido
const I = (body, fill = 'none') => `<svg viewBox="0 0 24 24" fill="${fill}" stroke="#0b090a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
  tree: I('<path d="M12 21v-7M9 21h6"/><path d="M12 14c-4.5 0-7-2.3-7-5.2C5 6 7.6 3 12 3s7 3 7 5.8c0 2.9-2.5 5.2-7 5.2Z" fill="#3f9a55"/><path d="M12 14l-3-3M12 12l3-2.5"/>'),
  scroll: I('<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8" fill="#f4e7c9"/><path d="M6 4a2 2 0 0 0-2 2v2h4V6a2 2 0 0 0-2-2Z" fill="#e9d6ac"/><path d="M8 20a2 2 0 0 1-2-2v-2h4v2a2 2 0 0 1-2 2ZM10 9h6M10 12h6M10 15h4"/>'),
  book: I('<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5Z" fill="#b3141c"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><path d="M12 7.5l1.2 2.3 2.3.3-1.7 1.6.4 2.3-2.2-1.2-2.2 1.2.4-2.3-1.7-1.6 2.3-.3Z" fill="#d6ab4e" stroke-width="1.4"/>'),
  hood: I('<path d="M12 3c-4 0-6.5 3.5-6.5 8 0 2-.6 3.8-1.5 5h16c-.9-1.2-1.5-3-1.5-5 0-4.5-2.5-8-6.5-8Z" fill="#2f7dd1"/><path d="M9 11.5c0-1.8 1.3-3 3-3s3 1.2 3 3-1.3 3-3 3-3-1.2-3-3Z" fill="#f4e7c9"/><path d="M4 16c1 2.8 4.2 5 8 5s7-2.2 8-5" fill="#2f7dd1"/>'),
  heart: I('<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" fill="#b3141c"/><path d="M8 9.5c.3-.9 1-1.5 1.8-1.6" stroke="#fff"/>'),
  crystal: I('<path d="M12 2.5 18.5 9 12 21.5 5.5 9Z" fill="#2f7dd1"/><path d="M5.5 9h13M9 9l3 12.5M15 9l-3 12.5M9 9l3-6.5L15 9"/>'),
  bolt: I('<path d="M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6Z" fill="#d6ab4e"/>'),
  wind: I('<path d="M3 8h10.5a2.5 2.5 0 1 0-2.4-3.2M3 12h15.5a2.5 2.5 0 1 1-2.4 3.2M3 16h8"/>'),
  cart: I('<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H7" fill="#d6ab4e"/><circle cx="9" cy="19" r="1.6" fill="#0b090a"/><circle cx="17" cy="19" r="1.6" fill="#0b090a"/>'),
  lock: I('<path d="M7 11V8a5 5 0 0 1 10 0v3"/><rect x="4.5" y="11" width="15" height="10" rx="2.5" fill="#d6ab4e"/><path d="M12 15v2.5"/>'),
  bag: I('<path d="M9 7V5.5a3 3 0 0 1 6 0V7"/><path d="M5.5 9.5A2.5 2.5 0 0 1 8 7h8a2.5 2.5 0 0 1 2.5 2.5V19a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2Z" fill="#a8693a"/><path d="M8.5 13h7v4h-7Z" fill="#d6ab4e"/><path d="M12 13v1.6"/>'),
  download: I('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>'),
};

// Faixa ilustrada do topo de uma página (arte em /img)
const bannerArt = (art, kicker, title, text = '', side = '') => `
  <div class="banner-art" style="--art:url('/img/${art}.jpg')"><div class="page-title">
    <div><div class="kicker">${kicker}</div><h1>${title}</h1>${text ? `<p>${text}</p>` : ''}</div>${side}</div></div>`;

// Capa ilustrada de um grimório (some se o arquivo não existir)
const coverImg = (id, cls = '') => `<img class="${cls}" src="/api/grimorios/${esc(id)}/capa?v=4" alt="" loading="lazy" onerror="this.remove()">`;

const loginButton = () => '<a class="btn discord" href="/auth/login">Entrar com Discord</a>';
const needLogin = what => `
  <div class="card empty-state">
    ${ICONS.lock}
    <h2>Entre para ver ${what}</h2>
    <p class="muted">Use a mesma conta do Discord com que você joga no servidor.</p>
    ${loginButton()}
  </div>`;

function renderAccount() {
  const el = document.getElementById('account');
  if (!me?.user) { el.innerHTML = loginButton(); return; }
  el.innerHTML = `
    ${me.character?.portrait || me.user.avatar ? `<img class="avatar" src="${esc(me.character?.portrait ?? me.user.avatar)}" alt="">` : '<span class="avatar"></span>'}
    <span>${esc(me.character?.name ?? me.user.username)}</span>
    <button class="btn small" id="logout">Sair</button>`;
  document.getElementById('logout').onclick = async () => {
    await api('/auth/logout', { method: 'POST' });
    me = null;
    renderAccount();
    route();
  };
}

// ================= Início =================
function pageHome() {
  const who = me?.character?.name ?? me?.user?.username;
  const feature = (href, art, title, text, go, pos = '50%') => `
    <a class="feature" href="${href}" style="--art:url('/img/${art}.jpg');--pos:${pos}"><h3>${title}</h3><p>${text}</p><span class="go">${go} →</span></a>`;
  $app.innerHTML = `
    <section class="hero">
      <div class="hero-text">
        <div class="kicker">${who ? `Bem-vindo de volta, ${esc(who)}` : 'RPG de batalhas no Discord'}</div>
        <h1>Desperte o seu <em>grimório</em></h1>
        <p>Batalhas táticas por turnos, num mapa em grade. Suba de nível, distribua atributos, escolha o seu
           caminho na árvore de magias e supere os seus limites.</p>
        <div class="actions">
          ${me?.user ? '<a class="btn primary" href="#/arvore">Abrir minha árvore</a><a class="btn" href="#/perfil">Ver minha ficha</a>' : loginButton()}
          <a class="btn" href="#/guia">Ler o guia</a>
        </div>
      </div>
    </section>
    <div class="grid features">
      ${feature('#/arvore', 'g_atributos', 'Árvore de magias', 'Gaste pontos de habilidade para aprender magias e evoluir os ranks.', 'Abrir')}
      ${feature('#/perfil', 'g_comecar', 'Sua ficha', 'O seu personagem, com aparência, história, atributos e magias.', 'Ver ficha', '0%')}
      ${feature('#/grimorios', 'g_grimorios', 'Grimórios', 'Todos os grimórios do servidor, as raridades e as magias de cada um.', 'Ver estante', '15%')}
      ${feature('#/linhagens', 'g_linhagens', 'Linhagens', 'O sangue do seu mago: atributos, vantagens e afinidade com grimórios.', 'Conhecer', '75%')}
      ${feature('#/guia', 'g_combate', 'Guia', 'Combate, progressão, atributos, efeitos e parties explicados.', 'Ler')}
    </div>`;
}

// ================= Guia =================
// Capítulos do guia: [título, o que tem dentro, [seção, resumo]...]
const GUIDE_CHAPTERS = [
  ['Primeiros passos', [['comecar', 'Da ficha à primeira batalha'], ['progressao', 'Níveis, XP, vida e mana'], ['atributos', 'O que cada ponto faz']]],
  ['Batalha', [['combate', 'Turnos, ações e golpes básicos'], ['efeitos', 'Debuffs e magias ativas'], ['parties', 'Lutar em grupo']]],
  ['Seu mago', [['grimorios', 'Cerimônia, raridades e trevos'], ['linhagens', 'Sangue, vantagens e afinidade']]],
  ['Mundo', [['mundo', 'Coleta, pesca e caça'], ['fome', 'Saciedade e comida'], ['itens', 'Raridades, receitas e moedas']]],
];

// Tabela longa que começa fechada, para a seção não virar um paredão
const fold = (title, body) => `<details class="fold"><summary>${title}</summary>${body}</details>`;

async function pageGuide(current) {
  const g = await api('/api/guia');
  const steps = s => s.map(([lvl, v]) => `nível ${lvl}+: <b>${v}</b>`).join(' · ');
  const basic = g.basics.map(a => `<tr><td><b>${esc(a.name)}</b></td><td>${esc(a.typeLabel)}</td>
    <td>${a.ranks[0].resourceCost.amount} ${a.ranks[0].resourceCost.resource}</td><td>${fxText(a.ranks[0].details.join(' · '))}</td></tr>`).join('');
  const sections = [
    ['comecar', 'Começando', `
      <ol>
        <li>Crie sua ficha com <code>/ficha</code> no canal de criação de fichas.</li>
        <li>Veja seu personagem com <code>/perfil</code> (ou aqui no site, em <a href="#/perfil">Perfil</a>).</li>
        <li>Distribua seus pontos de atributo com <code>/distribuir</code>.</li>
        <li>No nível 3, vá à <b>Torre dos Grimórios</b> e use <code>/cerimonia</code> para receber o seu grimório e o seu trevo (só uma vez).</li>
        <li>Compre as magias do seu grimório na <a href="#/arvore">Árvore</a>.</li>
        <li>Desafie alguém com <code>/batalha desafiar</code>.</li>
      </ol>`],
    ['progressao', 'Progressão', `
      <p>O nível máximo é <b>${g.maxLevel}</b>. Cada nível dá <b>${g.pointsPerLevel}</b> pontos de atributo físico
         (você começa com ${g.startingPoints}) e <b>${g.magicPointsPerLevel}</b> de atributo mágico (começa com ${g.magicStartingPoints}).
         Os pontos mágicos ficam guardados até você receber o grimório na cerimônia. Você ganha <b>${g.skillPointsStart}</b> ponto de habilidade no nível 1
         e mais <b>1 a cada ${g.skillPointsEvery} níveis</b>: não dá para comprar uma árvore inteira, então escolha um caminho.</p>
      <h3 style="margin-top:1.2em">Vida, mana e energia</h3>
      <p>Vida: <b>${g.hp.base}</b> no nível 1, +<b>${g.hp.perLevel}</b> por nível.<br>
         Mana: ${steps(g.manaSteps)}<br>Energia: ${steps(g.energySteps)}</p>
      ${fold('Tabela de XP por nível', `<table><tr><th>Nível</th><th>XP para o próximo</th></tr>
        ${g.xpTable.map(r => `<tr><td>${r.level}</td><td>${r.xp.toLocaleString('pt-BR')}</td></tr>`).join('')}</table>`)}`],
    ['atributos', 'Atributos', (() => { const pct = (v, d = 0) => `${(v * 100).toFixed(d).replace('.', ',')}%`; const dexAt = d => g.dodge.max * d / (d + g.dodge.half); return `
      <p>Cada atributo vai até <b>${g.attributeCap}</b>. Os <b>físicos</b> aparecem no perfil do personagem e os <b>mágicos</b>
         na página do grimório (botão <b>Grimório</b> no <code>/perfil</code>). Cada grupo tem os próprios pontos.</p>
      <table style="margin-top:1em"><tr><th>Atributo físico</th><th>O que faz</th></tr>
        <tr><td><b>Força</b></td><td>Dano dos golpes físicos (Soco, Chute).</td></tr>
        <tr><td><b>Destreza</b></td><td>Decide quem começa a batalha e soma em <b>toda</b> esquiva (normal e mágicas). Rende cada vez menos:
          30 pontos = +${pct(dexAt(30))}, 60 = +${pct(dexAt(60))}, 100 = +${pct(dexAt(100))}. A chance de esquiva nunca passa de <b>${pct(g.dodge.cap)}</b>.</td></tr>
        <tr><td><b>Resistência</b></td><td>Corta <b>${pct(g.resistPerPoint, 2)}</b> de qualquer golpe por ponto (100 pontos = ${pct(g.resistPerPoint * 100)}) e aumenta o Bloqueio.
          Somada às proteções das magias, a redução vai até ${pct(g.resistCap)}.</td></tr>
        <tr><td><b>Inteligência</b></td><td>Fabricação de itens: quanto mais raro o item, mais Inteligência a receita exige (veja <a href="#/guia/itens">Itens e fabricação</a>).</td></tr>
        <tr><td><b>Armas Brancas</b></td><td>Dano com armas e magias de espada (em breve).</td></tr>
      </table>
      <table style="margin-top:1em"><tr><th>Atributo mágico</th><th>O que faz</th></tr>
        <tr><td><b>Magia de Ataque</b></td><td>Dano das magias de ataque.</td></tr>
        <tr><td><b>Magia de Defesa</b></td><td>Quanto as barreiras mágicas (reações de bloqueio) absorvem.</td></tr>
        <tr><td><b>Magia de Criação</b></td><td>Vida das invocações (+${pct(g.parts.creationHpPerPoint * 100)} com 100 pontos) e o dano das magias de invocação.
          As magias que criam veículos e objetos (Carruagem de Aço, Locomotiva do Vigário...) só exigem Criação para aprender: o efeito delas não muda.</td></tr>
        <tr><td><b>Magia de Cura</b></td><td>Vida e mana recuperadas pelas magias de cura.</td></tr>
        <tr><td><b>Magia de Reforço</b></td><td>A força dos buffs que você lança, como o dano extra e a redução de dano (+${pct(g.parts.reinforcementPerPoint * 100)} com 100 pontos).
          Cresce a cada ponto; a duração e as casas extras de movimento não mudam.</td></tr>
        <tr><td><b>Magia de Restrição</b></td><td>Dano das magias de Restrição (as que prendem, travam ou atrapalham). Os efeitos delas duram o que a magia diz.</td></tr>
        <tr><td><b>Magia de Maldição</b></td><td>Efeitos que tiram vida a cada turno (Sangramento, Queimadura, Envenenado): mais chance de pegar
          e mais dano por turno (+${pct(g.parts.cursePowerPerPoint * 100)} com 100 pontos).</td></tr>
      </table>
      <p class="muted">Cada magia tem um atributo principal, que aumenta o número dela (dano, cura ou absorção). Além disso, Criação, Reforço
         e Maldição melhoram essas partes de <b>qualquer</b> magia sua: um ataque que causa sangramento também sangra mais com Maldição.</p>
      <p class="muted">Para comprar uma magia (ou um rank) na Árvore, além do nível e dos pontos de habilidade, você precisa de pontos no atributo dela.
         Quanto mais alto o nível da magia, mais pontos ela exige. Magias de Restrição e Maldição que causam dano também pedem um pouco de Magia de Ataque.</p>
      <p class="muted">As reações de esquiva têm recarga: a Esquiva só pode ser usada uma vez por rodada, e as esquivas mágicas precisam de mais tempo.</p>`; })()],
    ['combate', 'Combate', `
      <p>As batalhas acontecem num mapa em grade. No seu turno você primeiro se move (até <b>${g.movesPerTurn}</b> casas, sem diagonal)
         e depois age:</p>
      <ul>
        <li><b>Ataque</b>: uma por turno. O golpe é resolvido quando você encerra o turno, e aí o defensor escolhe a reação.</li>
        <li><b>Ação bônus</b>: uma por turno, acontece na hora (portais, curas, magias ativas...).</li>
        <li><b>Reação</b>: usada quando você é atacado (esquiva, bloqueio, capturas de magia...).</li>
      </ul>
      <p>Sem mana ou energia? O botão <b>Recuperar</b> gasta o turno inteiro (sem andar nem agir) e devolve parte das duas.</p>
      <p>Ataques gastam energia (golpes físicos) ou mana (magias). Todo ataque tem <b>${pct(g.critChance)}</b> de chance de crítico,
         que multiplica o dano por <b>${g.critMultiplier}</b>.</p>
      <h3>Habilidades de todo mundo</h3>
      <table><tr><th>Habilidade</th><th>Tipo</th><th>Custo</th><th>Detalhes</th></tr>${basic}</table>`],
    ['grimorios', 'Grimórios e raridades', `
      <p>O grimório define a sua árvore de magias. Ele é sorteado na <b>Cerimônia dos Grimórios</b> (<code>/cerimonia</code>, a partir do nível 3, uma única vez), junto com o trevo. Quanto mais raro, maior a escala do bônus de atributo nas magias dele.</p>
      <table><tr><th>Raridade</th><th>Chance</th><th>Escala do atributo</th></tr>
        ${g.rarities.map(r => `<tr><td><span class="tag rar-${r.id}">${esc(r.name)}</span></td><td>${esc(r.chance)}</td><td>${g.raritiesScale[r.id]}×</td></tr>`).join('')}</table>
      <p style="margin-top:1em"><a href="#/grimorios">Ver todos os grimórios →</a></p>`],
    ['linhagens', 'Linhagens', `
      <p>A linhagem é o sangue do seu mago. Você descobre a sua com <code>/linhagem</code> (precisa da ficha), <b>uma única vez</b>;
         depois disso, só com um spin de linhagem (<code>/spinlinhagem</code>). Ela dá três coisas:</p>
      <ul>
        <li><b>Atributos</b>: pontos a mais em dois atributos. Valem com qualquer grimório, contam para aprender magias e passam do limite.</li>
        <li><b>Vantagens</b>: poderes próprios da família.</li>
        <li><b>Afinidade</b>: se o seu grimório for um dos da família, as magias dele ficam mais fortes (dano, cura e defesa).
            Assim, um grimório comum nas mãos certas chega perto de um épico.</li>
      </ul>
      <table><tr><th>Raridade</th><th>Chance</th><th>Atributos</th><th>Magias da afinidade</th></tr>
        ${g.lineages.map(r => `<tr><td><span class="tag rar-${r.id}">${esc(r.name)}</span></td><td>${esc(r.chance)}</td><td>+${r.bonus[0]} e +${r.bonus[1]}</td>
          <td>+${r.affinity.min}% a +${r.affinity.max}%</td></tr>`).join('')}</table>
      <p class="muted">O ganho é maior em grimórios comuns e menor nos mais raros, que já são fortes sozinhos. Os valores são
         aproximados (um golpe médio com 60 pontos no atributo) e não contam os atributos nem as vantagens da linhagem.</p>
      <p style="margin-top:1em"><a href="#/linhagens">Ver todas as linhagens →</a></p>`],
    ['mundo', 'Mundo aberto', (() => { const w = g.world; const drops = loc => loc.drops.map(d => `${emojiImg(d.emoji)} ${esc(d.name)} <small class="muted">(${d.chance}%)</small>`).join(', ');
      const kindName = { coleta: 'Coleta', caca: 'Caça', pesca: 'Pesca' };
      return `
      <p>Cada canal da categoria <b>Mundo Aberto</b> é um lugar: use o comando no canal certo. Não há exigência de nível. Cada lugar tem a sua própria espera de
         <b>${w.cooldownHours} horas</b>, então dá para passar por todos e voltar quando cada um liberar.</p>
      <ul>
        <li><code>/coletar</code> na <b>Floresta</b>, no <b>Riacho</b>, no <b>Campo</b> e na <b>Montanha</b>: recursos básicos e, com pouquíssima chance, um item raro.</li>
        <li><code>/pescar</code> no <b>Riacho</b> e no <b>Lago</b>: peixes e, às vezes, uma truta. Às vezes ninguém morde.</li>
        <li><code>/cacar</code> na <b>Floresta</b>: um combate de verdade contra um javali selvagem (caça de iniciante). Você anda pelas setas do painel e ataca com o <code>/habilidade</code>; se vencer, leva carne, couro e, com sorte, uma presa.</li>
      </ul>
      <table><tr><th>Local</th><th>Atividade</th><th>O que dá (chance)</th></tr>
        ${w.locations.map(l => `<tr><td>${emojiImg(l.emoji)} <b>${esc(l.name)}</b></td><td>${kindName[l.kind]}</td><td>${drops(l)}</td></tr>`).join('')}</table>
      <p class="muted">Os itens mais raros (e os especiais, como as Pedras Mágicas) vêm de dungeons e missões, não da coleta.</p>`; })()],
    ['fome', 'Fome e comida', (() => { const h = g.world.hunger; const foods = g.world.recipes.filter(r => r.item.hunger).map(r => r.item);
      return `
      <p>Sua saciedade vai de 0 a ${h.max} e cai <b>1 ponto a cada ${h.messagesPerPoint} mensagens suas nos canais de RP</b> (parado ou fora do RP, não cai). Da metade para cima não muda nada; abaixo disso a fome enfraquece você nas batalhas:</p>
      <table><tr><th>Estado</th><th>Saciedade</th><th>Nas batalhas</th></tr>
        ${h.states.map(s => `<tr><td><b>${esc(s.name)}</b></td><td>${s.from === 0 ? '0' : s.from + '+'}</td><td>${esc(s.penalty)}</td></tr>`).join('')}</table>
      <p style="margin-top:1em">Veja a sua com <code>/fome</code> e coma com <code>/comer</code> (só come o necessário para encher). Comida se compra na <b>Feira</b>, se coleta
         (maçã) ou se cozinha com <code>/criar</code>: ${foods.map(f => `${emojiImg(f.emoji)} ${esc(f.name)}`).join(', ')}.</p>`; })()],
    ['itens', 'Itens e fabricação', (() => { const w = g.world; const mi = w.craftMinInt;
      return `
      <p>Itens vêm de três lugares: <b>coleta</b> no mundo aberto, <b>dungeons e missões</b> (em breve) e <b>fabricação</b> com <code>/criar</code>. Equipe 1 arma, 1 acessório e o broche com <code>/equipar</code>; consumíveis são usados na batalha pelo <code>/habilidade</code>.
         Cada item tem uma raridade, e o que é mais raro exige mais <b>Inteligência</b> e ingredientes mais raros. A fabricação nunca falha: se você tem o que a receita pede, o item sai.</p>
      <table><tr><th>Raridade</th><th>Inteligência mínima</th></tr>
        ${g.rarities.length ? Object.entries(mi).map(([id, n]) => `<tr><td>${esc({ comum: 'Comum', incomum: 'Incomum', raro: 'Raro', epico: 'Épico', lendario: 'Lendário' }[id])}</td><td>${n}</td></tr>`).join('') : ''}</table>
      ${fold(`Receitas (${w.recipes.length})`, `<table><tr><th>Item</th><th>Ingredientes</th><th>Inteligência</th></tr>
        ${w.recipes.map(r => `<tr><td>${emojiImg(r.item.emoji)} <b>${esc(r.item.name)}</b>${r.qty > 1 ? ` ×${r.qty}` : ''} <small class="muted">· ${esc(r.item.rarityName)}</small></td>
          <td>${r.ingredients.map(i => `${emojiImg(i.emoji)} ${esc(i.name)} ×${i.qty}`).join(', ')}</td><td>${r.minInt}+</td></tr>`).join('')}</table>`)}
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
  ];
  const byId = Object.fromEntries(sections.map(([id, title, body]) => [id, { id, title, body }]));
  const art = id => `--art:url('/img/g_${id}.jpg')`;
  const order = GUIDE_CHAPTERS.flatMap(([, list]) => list.map(([id]) => id));
  const section = byId[current];

  if (!section) {
    $app.innerHTML = `
      ${bannerArt('b_estante', 'Manual do cavaleiro mágico', 'Guia', 'Escolha um assunto. Se você acabou de chegar, comece pelo primeiro.')}
      ${GUIDE_CHAPTERS.map(([chapter, list]) => `
        <h2 class="chapter">${chapter}</h2>
        <div class="topics">${list.map(([id, summary]) => `
          <a class="topic" href="#/guia/${id}" style="${art(id)}">
            <span><b>${byId[id].title}</b><small>${summary}</small></span></a>`).join('')}</div>`).join('')}`;
    return;
  }

  const i = order.indexOf(section.id);
  const step = (id, label, cls) => (id ? `<a class="btn ${cls}" href="#/guia/${id}">${label.replace('*', byId[id].title)}</a>` : '<span></span>');
  $app.innerHTML = `
    <div class="guide">
      <nav class="toc"><a class="back" href="#/guia">← Todos os assuntos</a>${GUIDE_CHAPTERS.map(([chapter, list]) => `
        <span class="toc-group">${chapter}</span>
        ${list.map(([id]) => `<a href="#/guia/${id}"${id === section.id ? ' class="active" aria-current="page"' : ''}>${byId[id].title}</a>`).join('')}`).join('')}</nav>
      <div>
        <section class="card"><div class="sec-art" style="${art(section.id)}"><h2>${section.title}</h2></div>${section.body}</section>
        <div class="guide-steps">${step(order[i - 1], '← *', '')}${step(order[i + 1], '* →', 'primary')}</div>
      </div>
    </div>`;
}

// ================= Grimórios =================
async function pageGrimoires(id) {
  const all = await api('/api/grimorios');
  const g = id && all.find(x => x.id === id);
  if (g) {
    if (!g.abilities.length) {
      $app.innerHTML = `<p><a href="#/grimorios">← Todos os grimórios</a></p>
        <div class="card empty-state">${ICONS.book}<h2>Grimório ${esc(g.name)}</h2><p class="muted">A árvore deste grimório ainda está sendo preparada.</p></div>`;
      return;
    }
    // O grimório do próprio jogador abre a árvore com compra; os outros abrem como prévia
    if (me?.grimoire?.id === g.id) return pageArvore();
    return renderTree(previewTree(g));
  }
  const order = ['mitico', 'lendario', 'epico', 'raro', 'comum'];
  $app.innerHTML = `
    ${bannerArt('tower', 'A Torre dos Grimórios', 'Grimórios', 'Abra um grimório para ver a árvore de magias. Os apagados ainda estão sendo escritos.')}
    ${order.map(rar => {
      const list = all.filter(x => x.rarity === rar);
      if (!list.length) return '';
      const ready = list.filter(x => x.abilities.length).length;
      return `<div class="shelf-head"><span class="tag rar-${rar}">${esc(list[0].rarityName)}</span>
          <span>${list.length} grimório${list.length === 1 ? '' : 's'}${ready ? ` · ${ready} com magias` : ''}</span></div>
        <div class="books">${list.map(x => `
          <div class="book rar-${rar} ${x.abilities.length ? '' : 'empty'} ${me?.grimoire?.id === x.id ? 'mine' : ''}" data-id="${x.abilities.length ? x.id : ''}"
               ${x.abilities.length ? 'role="link" tabindex="0"' : ''}>
            ${me?.grimoire?.id === x.id ? '<span class="tag mine-tag">Seu grimório</span>' : ''}
            ${coverImg(x.id)}
            <div class="plate"><h3>${esc(x.name)}</h3>
              <span class="count">${x.abilities.length ? `${x.abilities.length} magia${x.abilities.length === 1 ? '' : 's'}` : 'Em breve'}</span></div>
          </div>`).join('')}</div>`;
    }).join('')}`;
  $app.querySelectorAll('.book[data-id]').forEach(c => {
    if (!c.dataset.id) return;
    const open = () => (location.hash = `#/grimorios/${c.dataset.id}`);
    c.onclick = open;
    c.onkeydown = e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open());
  });
}

// ================= Linhagens =================
// Brasão da linhagem (um trevo enquanto a arte não existir)
const crest = (l, cls = 'crest') => (l.crest ? `<img class="${cls}" src="${esc(l.crest)}" alt="Brasão ${esc(l.name)}" loading="lazy">` : `<span class="${cls}">${clover(4)}</span>`);
const affinityLinks = l => (l.affinity.length
  ? l.affinity.map(g => `<a class="tag rar-${g.rarity}" href="#/grimorios/${esc(g.id)}" title="Magias cerca de ${g.gain}% mais fortes">${esc(g.name)} +${g.gain}%</a>`).join(' ')
  : '<span class="muted">nenhum grimório</span>');

const lineageCard = (l, mine) => `
  <article class="card lineage rar-${l.rarity} ${mine ? 'mine' : ''}" id="lin-${esc(l.id)}">
    ${mine ? '<span class="tag mine-tag">Sua linhagem</span>' : ''}
    ${crest(l)}
    <h3>${esc(l.name)}</h3>
    <p class="muted members">O sangue de ${esc(l.members)}</p>
    <div class="lin-attrs">${l.attrs.map(a => `<span class="pt-chip"><b>+${a.value}</b> ${esc(a.name)}</span>`).join('')}</div>
    <ul>${l.traits.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    <div class="lin-affinity"><b>Afinidade:</b> ${affinityLinks(l)}</div>
  </article>`;

async function pageLineages() {
  const tiers = await api('/api/linhagens');
  const total = tiers.reduce((s, t) => s + t.lineages.length, 0);
  $app.innerHTML = `
    ${bannerArt('b_linhagens', 'O sangue do mago', 'Linhagens', `${total} linhagens. Descubra a sua com <code>/linhagem</code> no Discord: ela dá atributos, vantagens e afinidade com alguns grimórios. O <b>+%</b> de cada um é quanto as magias dele ficam mais fortes.`)}
    ${tiers.map(t => `
      <div class="shelf-head"><span class="tag rar-${t.id}">${esc(t.name)}</span>
        <span>${esc(t.chance)} de chance · atributos +${t.bonus[0]} e +${t.bonus[1]}</span></div>
      <div class="lineages">${t.lineages.map(l => lineageCard(l, me?.lineage?.id === l.id)).join('')}</div>`).join('')}`;
}

// ================= Perfil =================
// Emblema do trevo (a mesma arte do bot)
const cloverArt = (n, cls) => `<img class="${cls}" src="/img/trevos/${n}.png" alt="">`;

// Medalha de nível (o losango é desenhado no CSS)
const levelBadge = level => `<div class="level-badge" title="Nível"><div class="lv"><small>NÍVEL</small><b>${level}</b></div></div>`;

// Barra de 10 gomos (como no /perfil): cada gomo vale um décimo do limite do atributo
function segments(value, cap) {
  const filled = (value / cap) * 10;
  return `<div class="segs">${Array.from({ length: 10 }, (_, i) => {
    if (filled >= i + 1) return '<i class="on"></i>';
    if (filled > i) return `<i class="part" style="--p:${Math.round((filled - i) * 100)}%"></i>`;
    return '<i></i>';
  }).join('')}</div>`;
}

function pagePerfil() {
  if (!me?.user) { $app.innerHTML = needLogin('a sua ficha'); return; }
  const p = me;
  const c = p.character ?? {};
  const name = c.name ?? p.user.username;
  const portrait = c.portrait ?? p.user.avatar;
  const xpPct = p.xpToNext ? Math.min(100, (p.xp / p.xpToNext) * 100) : 100;
  const group = (id, title) => `
    <div class="attr-group ${id}"><h3>${title}</h3>${p.attrs.filter(a => a.group === id).map(a => `
      <div class="attr"><span>${esc(a.name)}${a.bonus ? ` <small class="lin-bonus" title="Pontos da linhagem">+${a.bonus}</small>` : ''}</span>${segments(a.value + a.bonus, p.attributeCap)}<b>${a.value + a.bonus}</b></div>`).join('')}</div>`;

  $app.innerHTML = `
    ${!c.name ? `<div class="notice">Você ainda não criou a ficha do personagem. Use <code>/ficha</code> no Discord para dar nome, idade,
      aparência e história a ele; por enquanto aparecem o seu nome e o seu avatar do Discord.</div>` : ''}
    <section class="card sheet">
      <div>
        <div class="portrait">${portrait ? `<img src="${esc(portrait)}" alt="Aparência de ${esc(name)}">` : `<div class="no-pic">${clover(4)}</div>`}</div>
        <div class="nameplate"><span class="tag">@${esc(p.user.username)}</span></div>
      </div>
      <div class="sheet-main">
        <div class="sheet-head">
          <div>
            <div class="kicker">Ficha do cavaleiro mágico</div>
            <h1>${esc(name)}</h1>
            <div class="sub">${c.age != null ? `${esc(c.age)} anos` : 'Idade desconhecida'}</div>
          </div>
          ${levelBadge(p.level)}
        </div>
        <div class="xp">
          <div class="xp-top"><span>Experiência</span><span>${p.xpToNext ? `${p.xp.toLocaleString('pt-BR')} / ${p.xpToNext.toLocaleString('pt-BR')} XP` : 'Nível máximo'}</span></div>
          <div class="meter"><span style="width:${xpPct}%"></span></div>
        </div>
        <div class="grim-row">
          ${p.grimoire ? `
            <div class="grim-book">${p.grimoire.cover ? `<img src="${esc(p.grimoire.cover)}" alt="">` : bookIcon(p.grimoire.rarity)}</div>
            <div style="flex:1;min-width:160px">
              <div class="muted" style="font-weight:800;font-size:13px;letter-spacing:.08em">GRIMÓRIO</div>
              <div class="gname">${esc(p.grimoire.name)}</div>
              <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px">
                <span class="tag rar-${p.grimoire.rarity}">${esc(p.grimoire.rarityName)}</span>
                ${p.grimoire.clovers ? `<span class="clover-count" title="As folhas do trevo fortalecem as magias do grimório">${cloverArt(p.grimoire.clovers, 'mini')} Trevo de ${p.grimoire.clovers} folhas</span>` : ''}
              </div>
            </div>
            <a class="btn small" href="#/arvore">Árvore →</a>`
          : `<div class="grim-book">${bookIcon('comum')}</div>
             <div><div class="gname">Sem grimório</div><div class="muted">A staff define o seu grimório.</div></div>`}
        </div>
        <div class="grim-row">
          ${p.lineage ? `
            ${crest(p.lineage, 'lin-mini')}
            <div style="flex:1;min-width:160px">
              <div class="muted" style="font-weight:800;font-size:13px;letter-spacing:.08em">LINHAGEM</div>
              <div class="gname">${esc(p.lineage.name)}</div>
              <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px"><span class="tag rar-${p.lineage.rarity}">${esc(p.lineage.rarityName)}</span>
                ${p.grimoire && p.lineage.affinity.some(g => g.id === p.grimoire.id) ? `<span class="affinity-on">✓ Magias do seu grimório +${p.lineage.affinity.find(g => g.id === p.grimoire.id).gain}%</span>` : ''}</div>
              <ul class="lin-traits">${p.lineage.traits.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
            </div>
            <a class="btn small" href="#/linhagens">Linhagens →</a>`
          : '<div class="lin-mini">' + clover(4) + '</div><div><div class="gname">Linhagem desconhecida</div><div class="muted">Descubra com <code>/linhagem</code> no Discord.</div></div>'}
        </div>
        <div class="points">
          <span class="pt-chip ${p.points ? 'hot' : ''}"><b>${p.points}</b> ponto${p.points === 1 ? '' : 's'} físico${p.points === 1 ? '' : 's'}</span>
          <span class="pt-chip ${p.magicPoints && p.grimoire ? 'hot' : ''}"><b>${p.magicPoints}</b> ponto${p.magicPoints === 1 ? '' : 's'} mágico${p.magicPoints === 1 ? '' : 's'}</span>
          <span class="pt-chip ${p.skillPoints ? 'hot' : ''}"><b>${p.skillPoints}</b> ponto${p.skillPoints === 1 ? '' : 's'} de habilidade</span>
        </div>
      </div>
    </section>

    <div class="stats">
      <div class="stat hp">${ICONS.heart}<div><small>VIDA</small><b>${p.stats.hp}</b></div></div>
      <div class="stat mana">${ICONS.crystal}<div><small>MANA</small><b>${p.stats.mana}</b></div></div>
      <div class="stat energy">${ICONS.bolt}<div><small>ENERGIA</small><b>${p.stats.energy}</b></div></div>
      <div class="stat speed">${ICONS.wind}<div><small>VELOCIDADE</small><b>${p.stats.speed}</b></div></div>
    </div>

    <h2>Atributos</h2>
    <div class="card">
      <div class="attr-cols">${group('fisico', 'Físicos')}${group('magico', 'Mágicos · Grimório')}</div>
      ${p.points ? `<p class="muted" style="margin:14px 0 0">Você tem ${p.points} ponto(s) físico(s) para distribuir com <code>/distribuir</code> no Discord.</p>` : ''}
      ${p.magicPoints ? `<p class="muted" style="margin:6px 0 0">${p.grimoire
        ? `Você tem ${p.magicPoints} ponto(s) mágico(s) para distribuir com <code>/distribuir</code> no Discord.`
        : `Você tem ${p.magicPoints} ponto(s) mágico(s) guardados: eles liberam quando você receber o grimório na cerimônia.`}</p>` : ''}
    </div>

    ${c.story ? `<h2>História</h2><div class="card"><p class="story">${esc(c.story)}</p></div>` : ''}

    <h2>Magias aprendidas</h2>
    <div class="card">
      ${p.learned.length ? `<div class="spells">${p.learned.map(a => `
        <a class="spell" href="#/arvore" title="${esc(a.name)}">
          <span class="medal">${a.gif ? `<img src="${esc(a.gif)}" alt="" loading="lazy">` : `<b>${esc(a.name[0])}</b>`}</span>
          <span class="sname">${esc(a.name)}</span>
          <span class="stype">${esc(a.typeLabel)}</span>
          ${a.ranks > 1 ? `<span class="pips">${Array.from({ length: a.ranks }, (_, i) => `<i class="${i < a.rank ? 'on' : ''}"></i>`).join('')}</span>` : ''}
        </a>`).join('')}</div>`
      : `<p class="muted" style="margin:0">Nenhuma ainda. ${p.grimoire ? '<a href="#/arvore">Abra a árvore</a> para comprar a primeira.' : ''}</p>`}
    </div>

    <h2>Card do /perfil</h2>
    <div class="card" style="text-align:center">
      <img class="card-img" src="/api/me/card.png?t=${Date.now()}" alt="Card do perfil de ${esc(name)}" loading="lazy">
      <a class="btn" style="margin-top:16px" href="/api/me/card.png" download="perfil-${esc(name)}.png">${ICONS.download} Baixar imagem</a>
    </div>`;
}

// Livro desenhado (quando o grimório não tem imagem de capa), na cor da raridade
const bookIcon = rarity => `
  <svg viewBox="0 0 70 86" aria-hidden="true" style="width:100%;height:100%">
    <rect x="3" y="3" width="62" height="78" rx="6" fill="var(--${rarity})" stroke="#0b090a" stroke-width="4"/>
    <rect x="3" y="3" width="14" height="78" rx="4" fill="rgba(23,18,28,.35)" stroke="#0b090a" stroke-width="4"/>
    <path d="M3 20h14M3 64h14" stroke="#d6ab4e" stroke-width="4"/>
    <circle cx="41" cy="42" r="15" fill="#2a1f2f" stroke="#0b090a" stroke-width="3"/>
    <g transform="translate(41 43) scale(.42)" fill="#d6ab4e" stroke="#0b090a" stroke-width="4">
      ${[0, 90, 180, 270].map(r => `<path transform="rotate(${r})" d="M0,-3 C-7,-9 -17,-13 -13,-23 C-10,-29 -2,-27 0,-21 C2,-27 10,-29 13,-23 C17,-13 7,-9 0,-3Z"/>`).join('')}
    </g>
  </svg>`;

// ================= Árvore de habilidades =================
// Cada magia é um nó, e cada rank extra dela (II, III...) é outro nó logo abaixo, no mesmo galho.
// `after` liga a magia à anterior: é preciso aprender a de cima para liberar a de baixo.
// A mesma tela serve para a árvore do jogador (compra) e para a prévia de qualquer grimório (só leitura).
const NODE_W = 136, NODE_H = 150, GAP_X = 26, GAP_Y = 54, ORB = 84;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
let selectedId = null;
let justBought = null;

// Espaço extra depois da 1ª coluna, para os nós não taparem o rosto do personagem do fundo
const FIRST_COL_GAP = { estelar: 80 };

const nodeKey = (id, r) => (r === 1 ? id : `${id}#${r}`);

// Os nós da árvore: um por rank de cada magia. O rank 1 fica sob a magia anterior (`after`);
// o rank N fica sob o rank N-1. Os ranks vêm antes das magias filhas, para o galho da melhoria ficar junto.
function buildNodes(abilities) {
  const ids = new Set(abilities.map(a => a.id));
  const nodes = [];
  for (const a of abilities) {
    a.ranks.forEach((spec, i) => {
      const r = i + 1;
      nodes.push({
        key: nodeKey(a.id, r), a, r, spec,
        parent: r > 1 ? nodeKey(a.id, r - 1) : a.after && ids.has(a.after) ? a.after : null,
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
  if (r === 1 && a.after && !((tree.byId[a.after]?.rank ?? 0) > 0)) return 'locked'; // falta a magia anterior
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
  const { pos, kids, width, height } = layoutTree(tree.nodes, FIRST_COL_GAP[tree.grimoire.id], !!tree.grimoire.treeArt);
  tree.kids = kids;
  if (!nodeByKey[selectedId]) {
    selectedId = (tree.nodes.find(n => stateOf(n, tree) === 'available') || tree.nodes.find(n => !n.parent) || tree.nodes[0])?.key;
  }

  const edges = tree.nodes.filter(n => n.parent && pos[n.parent]).map(n => {
    const p = pos[n.parent], c = pos[n.key];
    const x1 = p.x + NODE_W / 2, y1 = p.y + ORB + 4, x2 = c.x + NODE_W / 2, y2 = c.y - 4, my = (y1 + y2) / 2;
    const parentOwned = nodeByKey[n.parent].a.rank >= nodeByKey[n.parent].r;
    const cls = tree.preview ? '' : n.a.rank >= n.r ? 'on' : parentOwned ? 'open' : '';
    return `<path class="${cls} ${n.r > 1 ? 'upgrade' : ''}" d="M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}"/>`;
  }).join('');

  const nodes = tree.nodes.map(n => {
    const { a, r, spec } = n;
    const st = stateOf(n, tree);
    const pic = a.icon || a.gif;
    return `<button class="node ${st} ${r > 1 ? 'upgrade' : ''} ${n.key === selectedId ? 'selected' : ''} ${n.key === justBought ? 'burst' : ''}" data-key="${esc(n.key)}"
        style="left:${pos[n.key].x}px;top:${pos[n.key].y}px;width:${NODE_W}px" title="${esc(a.name)}${r > 1 ? ` — Rank ${ROMAN[r - 1]}` : ''}">
      <span class="orb ${a.icon ? 'art' : ''}">${pic ? `<img src="${esc(pic)}" alt="" loading="lazy">` : `<b>${esc(a.name[0])}</b>`}
        ${r > 1 ? `<span class="roman">${ROMAN[r - 1]}</span>` : ''}</span>
      <span class="lvl">Nv ${spec.minLevel}</span>
      <span class="price">${st === 'learned' || st === 'maxed' ? '✓' : `${spec.cost} pt`}</span>
      <span class="n-name">${r > 1 ? `<small>Rank ${ROMAN[r - 1]}</small>` : ''}${esc(a.name)}</span>
    </button>`;
  }).join('');

  const g = tree.grimoire;
  const owned = !tree.preview;
  const learnedCount = tree.abilities.filter(a => a.rank > 0).length;
  const note = owned ? '' : !me?.user
    ? `<div class="banner">Prévia do grimório. ${loginButton()} <span class="muted">para comprar as magias do seu.</span></div>`
    : me.grimoire
      ? `<div class="banner">Prévia: este não é o seu grimório. <a href="#/arvore">Abrir a árvore do ${esc(me.grimoire.name)} →</a></div>`
      : '<div class="banner">Prévia. Você ainda não tem grimório: a staff define o seu.</div>';

  $app.innerHTML = `
    <p style="margin-bottom:8px"><a href="#/grimorios">← Estante de grimórios</a></p>
    <div class="tree-head">
      <div class="who">${coverImg(g.id, 'cover')}<div>
        <div class="kicker">Árvore de magias</div>
        <h1>Grimório ${esc(g.name)}</h1>
        <div class="meta"><span class="tag rar-${g.rarity}">${esc(g.rarityName)}</span>
          <span>${tree.abilities.length} magia${tree.abilities.length === 1 ? '' : 's'}${owned ? ` · ${learnedCount} aprendida(s) · nível ${tree.level}` : ''}</span></div>
      </div></div>
      ${owned ? `<span class="points-pill">${tree.skillPoints} ponto${tree.skillPoints === 1 ? '' : 's'} de habilidade</span>` : ''}
    </div>
    ${note}
    ${tree.affinity ? `<div class="banner">${crest(tree.affinity, 'lin-mini small')} <b>Linhagem ${esc(tree.affinity.name)}:</b> as magias deste grimório ficam cerca de <b>${tree.affinity.affinity.find(a => a.id === g.id)?.gain}% mais fortes</b> com o seu sangue.</div>` : ''}
    <div class="tree-layout">
      <div class="tree-wrap ${g.treeArt ? 'art' : ''}" ${g.treeArt ? `style="--tree-art:url('${esc(g.treeArt)}')"` : ''}><div class="tree" style="width:${width}px;height:${height}px">
        <svg width="${width}" height="${height}">${edges}</svg>${nodes}</div></div>
      <aside class="card detail" id="detail"></aside>
    </div>
    <div class="legend">
      ${owned ? `<span><i class="dot available"></i> Pode comprar</span>
      <span><i class="dot reachable"></i> Liberada, falta nível ou pontos</span>
      <span><i class="dot learned"></i> Aprendida</span>
      <span><i class="dot maxed"></i> Rank máximo</span>
      <span><i class="dot locked"></i> Bloqueada: compre o nó de cima</span>` : ''}
      <span><i class="dot upgrade"></i> Melhoria (rank II, III...) da magia de cima</span>
    </div>`;

  justBought = null;
  // Árvore larga: diminui para caber na caixa (até 55%); se precisar diminuir mais (celular), rola para o lado,
  // começando centralizada na raiz
  const wrap = $app.querySelector('.tree-wrap');
  const treeEl = wrap.querySelector('.tree');
  const room = wrap.clientWidth - 54; // padding lateral da caixa + bordas
  const fit = room / width;
  treeEl.style.zoom = fit < 1 && fit >= 0.55 ? fit : '';
  wrap.scrollLeft = (wrap.scrollWidth - wrap.clientWidth) / 2;
  $app.querySelectorAll('.node').forEach(el => el.onclick = () => {
    selectedId = el.dataset.key;
    $app.querySelectorAll('.node.selected').forEach(x => x.classList.remove('selected'));
    el.classList.add('selected');
    renderDetail(nodeByKey[selectedId], tree);
    if (window.innerWidth <= 900) document.getElementById('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  renderDetail(nodeByKey[selectedId], tree);
}

const rankLine = r => `${r.resourceCost.amount} ${r.resourceCost.resource}${r.cooldown ? ` · recarga ${r.cooldown}` : ''}`;
const nodeName = n => `${n.a.name}${n.r > 1 ? ` (Rank ${ROMAN[n.r - 1]})` : ''}`;
const selLink = n => `<a href="#" data-sel="${esc(n.key)}">${esc(nodeName(n))}</a>`;

function renderDetail(n, tree) {
  const el = document.getElementById('detail');
  if (!n) { el.innerHTML = ''; return; }
  const { a, r, spec } = n;
  const st = stateOf(n, tree);
  const parent = n.parent && tree.nodes.find(x => x.key === n.parent);
  const parentOwned = parent && parent.a.rank >= parent.r;
  const children = tree.kids[n.key] || [];
  const isNext = !tree.preview && a.next && a.next.rank === r;
  const prev = r > 1 && a.ranks[r - 2];

  let action = '';
  if (st === 'maxed' || st === 'learned') action = `<div class="maxed-note">✓ ${r > 1 ? `Rank ${ROMAN[r - 1]} comprado` : 'Aprendida'}${st === 'maxed' && a.ranks.length > 1 ? ' · rank máximo' : ''}</div>`;
  else if (isNext) {
    action = `${a.blocker ? `<div class="blocker">🔒 ${esc(a.blocker.replace(/\*\*/g, ''))}</div>` : ''}
      <button class="btn primary buy" id="buy" ${a.blocker ? 'disabled' : ''}>
        ${r === 1 ? 'Aprender' : `Evoluir para rank ${ROMAN[r - 1]}`} · ${spec.cost} pt</button>`;
  } else if (st === 'locked') action = `<div class="blocker">🔒 Compre antes ${esc(nodeName(parent))}</div>`;

  el.innerHTML = `
    ${a.gif ? `<img src="${esc(a.gif)}" alt="">` : ''}
    <h3>${esc(a.name)}${r > 1 ? ` <span class="rank-tag">Rank ${ROMAN[r - 1]}</span>` : ''}</h3>
    <div class="muted" style="font-size:13px">${esc(a.typeLabel)}${r > 1 ? ' · melhoria' : ''}${a.ranks.length > 1 ? ` · ${a.ranks.length} ranks` : ''}${!tree.preview && a.rank ? ` · você tem o rank ${ROMAN[a.rank - 1]}` : ''}</div>
    ${a.description ? `<p class="desc">${esc(a.description)}</p>` : ''}
    ${parent ? `<div class="req ${parentOwned || tree.preview ? '' : 'missing'}">${tree.preview ? '↑' : parentOwned ? '✓' : '✗'} Requer: ${selLink(parent)}</div>`
      : '<div class="req">◆ Início da árvore</div>'}
    ${children.length ? `<div class="req">↓ Libera: ${children.map(selLink).join(', ')}</div>` : ''}
    <div class="rank-block">
      <b>${r > 1 ? `Rank ${ROMAN[r - 1]}` : 'Rank I'}</b> · nível ${spec.minLevel} · ${spec.cost} pt · ${rankLine(spec)}
      ${spec.requires?.length ? `<div class="muted" style="font-size:13px;margin-top:4px">Exige ${spec.requires.map(q => `<b>${q.value}</b> de ${esc(q.name)}`).join(' e ')}</div>` : ''}
      <ul>${spec.details.map(d => `<li>${fxText(d)}</li>`).join('')}</ul>
    </div>
    ${prev ? `<div class="rank-block muted" style="font-size:13px"><b>Antes (rank ${ROMAN[r - 2]})</b> · ${rankLine(prev)}
      <ul>${prev.details.map(d => `<li>${fxText(d)}</li>`).join('')}</ul></div>` : ''}
    ${action}`;

  el.querySelectorAll('[data-sel]').forEach(l => l.onclick = e => {
    e.preventDefault();
    document.querySelector(`.node[data-key="${CSS.escape(l.dataset.sel)}"]`)?.click();
  });

  const buy = document.getElementById('buy');
  if (buy && !a.blocker) buy.onclick = async () => {
    buy.disabled = true;
    try {
      const res = await api('/api/arvore/comprar', { method: 'POST', body: JSON.stringify({ id: a.id }) });
      const freed = [
        ...(res.rank === 1 ? res.tree.abilities.filter(x => x.after === a.id).map(x => x.name) : []),
        ...(res.rank < a.ranks.length ? [`Rank ${ROMAN[res.rank]}`] : []),
      ];
      toast(`${res.rank === 1 ? `📖 Você aprendeu ${a.name}!` : `⬆️ ${a.name} subiu para o rank ${ROMAN[res.rank - 1]}!`}${freed.length ? ` Liberou: ${freed.join(', ')}.` : ''}`, 'ok');
      me = await api('/api/me');
      justBought = nodeKey(a.id, res.rank);
      selectedId = justBought;
      renderTree(res.tree);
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
    $app.innerHTML = `<div class="card empty-state">${ICONS.book}<h2>Você ainda não tem um grimório</h2>
      <p class="muted">A partir do nível 3, use <code>/cerimonia</code> na Torre dos Grimórios para receber o seu grimório. A árvore de magias aparece aqui.</p>
      <a class="btn" href="#/grimorios">Conhecer os grimórios</a></div>`;
    return;
  }
  renderTree(tree);
}

// Emoji desenhado do bot (assets/emojis); sem o desenho, cai no emoji comum
const emojiKey = e => [...e].map(c => c.codePointAt(0).toString(16)).filter(h => h !== 'fe0f').join('-');
const emojiImg = e => (e ? `<img class="emoji-img" src="/img/emojis/${emojiKey(e)}.png" alt="${esc(e)}" onerror="this.replaceWith(document.createTextNode(this.alt))">` : '');

// ================= Loja =================
// Reservada para os preços das moedas pagas do servidor (as lojas de itens do jogo ficam só no Discord)
function pageLoja() {
  $app.innerHTML = `
    ${bannerArt('b_loja', 'Moedas do servidor', 'Loja', '')}
    <div class="card empty-state"><h2>Em breve</h2>
      <p class="muted">Os preços das moedas do servidor vão aparecer aqui.</p></div>`;
}

// ================= Inventário =================
async function pageInventario() {
  if (!me?.user) { $app.innerHTML = needLogin('o seu inventário'); return; }
  const inv = await api('/api/inventario');
  const head = bannerArt('b_inventario', 'Mochila do mago', 'Inventário', '',
    `<span class="pt-chip"><b>${inv.money}</b> ${emojiImg(inv.currency.emoji)} ${esc(inv.currency.name)}</span>` + (inv.total ? `<span class="pt-chip"><b>${inv.total}</b> ${inv.total === 1 ? 'item' : 'itens'}</span>` : ''));
  const hungerCard = `<div class="card hunger"><b>🍖 Fome:</b> ${esc(inv.hunger.state)} <span class="muted">· ${esc(inv.hunger.penalty)} nas batalhas</span><div class="bar"><i style="width:${inv.hunger.value}%"></i></div><small class="muted">${inv.hunger.value}/${inv.hunger.max} · coma com <code>/comer</code></small></div>`;
  const gearCard = `<h2>Equipamento</h2><div class="card"><div class="gear">${inv.equipment.map(({ label, item }) => `
    <div class="gear-slot${item ? '' : ' empty'}"${item ? ` title="${esc(item.description)}"` : ''}>
      <small>${esc(label)}</small>
      <span class="slot">${item ? `<span class="emoji">${emojiImg(item.emoji)}</span>` : ''}</span>
      <b>${item ? esc(item.name) : 'Vazio'}</b>
    </div>`).join('')}</div>
    <p class="muted">Equipe pelo Discord com <code>/equipar</code> e tire com <code>/desequipar</code>.</p></div>`;
  if (!inv.categories.length) {
    $app.innerHTML = `${head}${gearCard}
      <div class="card empty-state">${ICONS.bag}<h2>Inventário vazio</h2>
        <p class="muted">Você ainda não tem nenhum item. Os itens que você conseguir pelo caminho aparecem aqui
        (e no Discord, com <code>/inventario</code>).</p></div>${hungerCard}`;
    return;
  }
  $app.innerHTML = `${head}${gearCard}${hungerCard}${inv.categories.map(c => `
    <h2>${emojiImg(c.emoji)} ${esc(c.name)}</h2>
    <div class="card"><div class="items">${c.items.map(it => `
      <div class="item" title="${esc(it.description)}">
        <span class="slot">${it.emoji ? `<span class="emoji">${emojiImg(it.emoji)}</span>` : `<b>${esc(it.name[0])}</b>`}<span class="qty">×${it.qty}</span></span>
        <span class="iname">${esc(it.name)} <small class="muted">· ${emojiImg(it.rarityEmoji)} ${esc(it.rarityName)}${it.equipped ? ' · <b>equipado</b>' : ''}${it.uses ? ` · ${it.uses} uso(s)` : ''}</small></span>
        ${it.description ? `<span class="idesc">${esc(it.description)}</span>` : ''}
      </div>`).join('')}</div></div>`).join('')}`;
}

// ================= Rotas =================
const routes = { '': pageHome, guia: pageGuide, linhagens: pageLineages, grimorios: pageGrimoires, arvore: pageArvore, perfil: pagePerfil, inventario: pageInventario, loja: pageLoja };

async function route() {
  const [name = '', arg] = location.hash.replace(/^#\/?/, '').split('/');
  document.body.classList.remove('menu-open');
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('active', a.dataset.route === name));
  const page = routes[name] || pageHome;
  try {
    await page(arg);
  } catch (err) {
    if (err.status === 401) { me = null; renderAccount(); $app.innerHTML = needLogin('esta página'); return; }
    $app.innerHTML = `<div class="card empty-state"><h2>Algo deu errado</h2><p class="muted">${esc(err.message)}</p></div>`;
  }
  window.scrollTo(0, 0);
}

(async function init() {
  if (new URLSearchParams(location.search).get('erro') === 'login') {
    toast('Não foi possível entrar com o Discord. Tente de novo.', 'error');
    history.replaceState(null, '', location.pathname + location.hash);
  }
  document.getElementById('brand').insertAdjacentHTML('afterbegin', clover(4));
  document.getElementById('footer').innerHTML = `${clover(4)} Grimórios RPG · um jogo do servidor, jogado no Discord`;
  try { me = await api('/api/me'); if (!me.user) me = null; } catch { me = null; }
  renderAccount();
  try { const g = await api('/api/guia'); EFFECT_LIST = [...g.effects, ...(g.buffs ?? [])]; } catch { /* sem a lista, as descrições ficam com os emojis */ }
  window.addEventListener('hashchange', route);
  route();
})();
