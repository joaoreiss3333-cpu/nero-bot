// Estúdio de Missões (só da staff): #/estudio. Abas: Missões, NPCs e Inimigos. O servidor valida tudo (src/web/estudio.js);
// aqui a tela só desenha, salva o rascunho sozinha (autosave) e mostra os erros ao vivo.
// Regra de ouro da tela: digitar NUNCA redesenha o editor (só os contadores e erros mudam no lugar).
// Tudo aqui dentro fica escondido: nomes como "num" já existem em outros scripts do site e quebravam a página inteira.
(() => {
const EST = { opcoes: null, ed: null, sim: null };
const ESTAPI = '/api/estudio';
const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
const TIPO_NOME = { NARRACAO: '📖 Narração', CONVERSA: '💬 Conversa', IR_ATE: '🧭 Ir até', ENTREGA: '📦 Entrega', COMBATE: '⚔️ Combate', DECISAO: '🗳️ Decisão' };

async function pageEstudio(arg = '') {
  if (!me?.user) { $app.innerHTML = needLogin('o Estúdio'); return; }
  if (!me.podeEstudio) { $app.innerHTML = `<div class="panel empty-state error">${ICONS.lock}<h2>O Estúdio é só da staff</h2><p class="muted">Precisa da permissão de gerenciar o servidor no Discord.</p></div>`; return; }
  EST.opcoes = await api(`${ESTAPI}/opcoes`);
  const [aba, id] = arg.includes(':') ? [arg.split(':')[0], arg.split(':')[1]] : [arg || 'missoes', null];
  if (EST.ed && !(aba === 'm' && id === EST.ed.id)) await estFecharEditor();
  if (aba === 'm') return estEditor(id);
  const tabs = [['missoes', '📜 Missões'], ['npcs', '🧙 NPCs'], ['inimigos', '🐺 Inimigos']];
  $app.innerHTML = `
    <section class="est">
      <div class="section-title">Estúdio de Missões<small>só da staff</small></div>
      <div class="filters est-tabs">${tabs.map(([k, n]) => `<a class="chip ${aba === k ? 'on' : ''}" href="#/estudio/${k}">${n}</a>`).join('')}</div>
      <div id="est-corpo"></div>
    </section>`;
  if (aba === 'npcs') return estPecas('npcs');
  if (aba === 'inimigos') return estPecas('inimigos');
  return estLista();
}

// ================= Lista de missões =================
async function estLista() {
  const { missoes } = await api(`${ESTAPI}/missoes`);
  const cor = { PUBLICADA: 'rar-incomum', RASCUNHO: 'rar-raro', ARQUIVADA: 'rar-comum' };
  const corRank = { D: 'rar-comum', C: 'rar-incomum', B: 'rar-raro', A: 'rar-epico', S: 'rar-lendario' };
  const rank = r => r ? `<span class="tag ${corRank[r] ?? ''}">Rank ${esc(r)}</span>` : '';
  document.getElementById('est-corpo').innerHTML = `
    <div class="toolbar"><button class="btn primary" id="est-nova">＋ Nova missão</button>
      <span class="muted">Crie os NPCs e os inimigos antes, nas outras abas. A missão é um caminho de etapas: cada etapa diz para onde vai.</span></div>
    <div class="est-lista">${missoes.length ? missoes.map(m => `
      <a class="panel est-card" href="#/estudio/m:${esc(m.id)}">
        <b>${esc(m.nome)}</b>
        <span><span class="tag ${cor[m.status] ?? ''}">${esc(m.status)}</span> <span class="tag">${esc(m.categoria)}</span> ${rank(m.rank)}
          ${m.rankRascunho ? `<span class="muted">→ ${esc(m.rankRascunho)} no rascunho</span>` : ''}
          ${m.publishedVersion ? `<span class="muted">v${m.publishedVersion}</span>` : ''} ${m.temRascunho ? '<span class="tag rar-lendario">rascunho</span>' : ''}</span>
      </a>`).join('') : '<div class="panel empty-state"><h2>Nenhuma missão ainda</h2><p class="muted">Clique em <b>Nova missão</b> para começar.</p></div>'}</div>`;
  document.getElementById('est-nova').onclick = () => { location.hash = `#/estudio/m:m${hex(12)}`; };
}

// ================= NPCs e inimigos =================
const CAMPOS = {
  npcs: { tipo: 'NPC', vazio: () => ({ nome: '', titulo: '', personalidade: '', jeitoDeFalar: '', oQueSabe: '', nuncaRevela: '', imagemUrl: '', reserva: [{ fala: '', acao: '' }, { fala: '', acao: '' }, { fala: '', acao: '' }] }) },
  inimigos: { tipo: 'inimigo', vazio: () => ({ nome: '', nivel: 3, papel: 'combate', golpe: '', grimorio: '', tamanho: '1', imagemUrl: '' }) },
};

// NPCs separados por local. O servidor descobre o local pela descrição (src/missions/lugares.js); sem local fica no fim.
function estPorLocal(lista) {
  const ordem = nome => { const i = (EST.opcoes.lugares ?? []).indexOf(nome); return i < 0 ? 999 : i; };
  const nomes = [...new Set(lista.flatMap(p => p.locais ?? []))].sort((a, b) => ordem(a) - ordem(b) || a.localeCompare(b, 'pt-BR'));
  const grupos = nomes.map(nome => ({ nome, npcs: lista.filter(p => p.locais?.includes(nome)) }));
  const semLocal = lista.filter(p => !p.locais?.length);
  return semLocal.length ? [...grupos, { nome: 'Sem local', npcs: semLocal }] : grupos;
}

async function estPecas(rota, aberto = null) {
  const dados = await api(`${ESTAPI}/${rota}`);
  const lista = dados[rota];
  const cfg = CAMPOS[rota];
  const corpo = document.getElementById('est-corpo');
  const item = p => `<button class="est-item ${aberto === p.id ? 'on' : ''}" data-id="${esc(p.id)}"><b>${esc(p.nome)}</b><small>${rota === 'npcs' ? esc(p.titulo ?? '') : `nível ${p.nivel} · ${esc(p.papel)}`}</small></button>`;
  const itens = rota === 'npcs'
    ? estPorLocal(lista).map(g => `<div class="est-local">📍 ${esc(g.nome)}</div>${g.npcs.map(item).join('')}`).join('')
    : lista.map(item).join('');
  corpo.innerHTML = `
    <div class="est-duas">
      <div class="panel est-col">
        <button class="btn small" id="p-novo">＋ Novo ${cfg.tipo}</button>
        <div class="est-itens">${itens || '<p class="muted">Nada ainda.</p>'}</div>
      </div>
      <div class="panel" id="p-form"></div>
    </div>`;
  const abrir = p => estFormPeca(rota, p ? structuredClone(p) : cfg.vazio(), lista.find(x => x.id === p?.id)?.usos ?? []);
  corpo.querySelector('#p-novo').onclick = () => abrir(null);
  corpo.querySelectorAll('.est-item').forEach(b => { b.onclick = () => abrir(lista.find(p => p.id === b.dataset.id)); });
  abrir(aberto ? lista.find(p => p.id === aberto) : null);
  if (!aberto) document.getElementById('p-form').innerHTML = '<p class="muted">Escolha um à esquerda ou crie um novo.</p>';
}

function estCampo(rotulo, nome, valor, { area = false, tipo = 'text', dica = '' } = {}) {
  const v = esc(valor ?? '');
  return `<label class="est-campo"><span>${rotulo}${dica ? `<small>${dica}</small>` : ''}</span>${area ? `<textarea data-k="${nome}" rows="3">${v}</textarea>` : `<input data-k="${nome}" type="${tipo}" value="${v}">`}</label>`;
}

function estFormPeca(rota, p, usos) {
  const el = document.getElementById('p-form');
  const npc = rota === 'npcs';
  el.innerHTML = `
    <h3>${p.id ? esc(p.nome) : `Novo ${CAMPOS[rota].tipo}`}</h3>
    ${npc ? `
      ${estCampo('Nome *', 'nome', p.nome, { dica: 'obrigatório; sem < > @ # * _ ~ ` | : e sem "discord"' })}
      ${estCampo('Título', 'titulo', p.titulo, { dica: 'opcional; ex: Lenhador aposentado' })}
      ${estCampo('Personalidade', 'personalidade', p.personalidade, { area: true, dica: 'opcional; até 700 letras, em 3ª pessoa' })}
      ${estCampo('Jeito de falar', 'jeitoDeFalar', p.jeitoDeFalar, { area: true, dica: 'opcional' })}
      ${estCampo('O que sabe e pode contar', 'oQueSabe', p.oQueSabe, { area: true, dica: 'opcional; os assuntos dele na missão inteira' })}
      ${estCampo('Nunca revela', 'nuncaRevela', p.nuncaRevela, { area: true, dica: 'opcional' })}
      ${estCampo('Retrato (endereço da imagem) *', 'imagemUrl', p.imagemUrl, { dica: 'obrigatório; começa com https://' })}
      <div class="est-campo"><span>Falas de reserva<small>opcional, até 6; usadas quando a IA está desligada (na ordem da conversa)</small></span>
        <div id="reservas">${(p.reserva ?? []).map((r, i) => `<div class="est-par"><input data-r="${i}" data-f="fala" placeholder="fala" value="${esc(r.fala)}"><input data-r="${i}" data-f="acao" placeholder="ação (opcional)" value="${esc(r.acao ?? '')}"></div>`).join('')}</div>
        <div><button class="btn small" id="r-mais">＋ fala</button> <button class="btn small ghost" id="r-menos">− fala</button></div></div>` : `
      ${estCampo('Nome', 'nome', p.nome)}
      <label class="est-campo"><span>Nível<small>1 a 50: a vida e o dano saem do nível e do papel</small></span><input data-k="nivel" type="number" min="1" max="50" value="${esc(p.nivel)}"></label>
      <label class="est-campo"><span>Papel</span><select data-k="papel">${EST.opcoes.papeis.map(x => `<option ${p.papel === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="est-campo"><span>Tamanho no mapa<small>só o espaço que ocupa: não muda a vida nem o dano</small></span><select data-k="tamanho">${[['1', 'Normal (1×1)'], ['2', 'Grande (2×2)'], ['3', 'Gigante (3×3)']].map(([v, n]) => `<option value="${v}" ${String(p.tamanho ?? 1) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="est-campo"><span>Grimório<small>opcional: com um, só usa as magias de ataque que um jogador do nível dele poderia ter</small></span><select data-k="grimorio"><option value="">(nenhum: usa golpes)</option>${(EST.opcoes.grimorios ?? []).map(g => `<option value="${esc(g.id)}" ${p.grimorio === g.id ? 'selected' : ''}>${esc(g.nome)}</option>`).join('')}</select></label>
      <div id="p-golpes">
        ${estCampo('Nome do golpe', 'golpe', p.golpe, { dica: 'opcional; o golpe comum, de perto' })}
        <label class="est-campo"><span>Golpe especial<small>usado sempre que a recarga acaba; no resto do tempo, o golpe comum</small></span><select data-k="especial"><option value="">Não tem</option><option value="sim" ${p.especial === 'sim' ? 'selected' : ''}>Tem golpe especial</option></select></label>
        <div id="p-especial">
          ${estCampo('Nome do especial', 'especialNome', p.especialNome, { dica: 'ex: Investida' })}
          <label class="est-campo"><span>Alcance<small>1 a 5 casas; quanto mais longe, menos dano</small></span><input data-k="especialAlcance" type="number" min="1" max="5" value="${esc(p.especialAlcance ?? 1)}"></label>
          <label class="est-campo"><span>Recarga<small>2 a 6 turnos até poder usar de novo</small></span><input data-k="especialRecarga" type="number" min="2" max="6" value="${esc(p.especialRecarga ?? 3)}"></label>
          <label class="est-campo"><span>Efeito<small>com efeito, o golpe dá um pouco menos de dano</small></span><select data-k="especialEfeito"><option value="">(nenhum)</option>${(EST.opcoes.efeitosDoEspecial ?? []).map(x => `<option value="${esc(x.id)}" ${p.especialEfeito === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
          <label class="est-campo"><span>Pega em área<small>quem está colado no alvo leva 60% do dano</small></span><select data-k="especialArea"><option value="">Não</option><option value="sim" ${p.especialArea === 'sim' ? 'selected' : ''}>Sim</option></select></label>
        </div>
      </div>
      ${estCampo('Imagem (endereço)', 'imagemUrl', p.imagemUrl, { dica: 'opcional; o token da luta' })}`}
    <div id="p-erros" class="est-erros" hidden></div>
    <div class="est-acoes">
      <button class="btn primary" id="p-salvar">Salvar</button>
      ${npc ? '<button class="btn" id="p-testar">Testar fala</button>' : ''}
      ${p.id ? '<button class="btn ghost" id="p-remover">Remover</button>' : ''}
    </div>
    ${usos.length ? `<p class="muted">Em uso em: ${usos.map(esc).join(', ')}</p>` : ''}
    <div id="p-teste"></div>`;

  const ler = () => {
    el.querySelectorAll('[data-k]').forEach(i => { p[i.dataset.k] = i.type === 'number' ? Number(i.value) : i.value; });
    if (npc) {
      p.reserva = [...el.querySelectorAll('#reservas .est-par')].map(par => ({ fala: par.querySelector('[data-f=fala]').value, acao: par.querySelector('[data-f=acao]').value }));
      if (!p.imagemUrl) delete p.imagemUrl;
    } else if (!p.imagemUrl) delete p.imagemUrl;
    if (!p.nuncaRevela) p.nuncaRevela = '';
    return p;
  };
  const mostrarErros = erros => { const box = el.querySelector('#p-erros'); box.hidden = !erros?.length; box.innerHTML = (erros ?? []).map(e => `<div>⚠️ ${esc(e)}</div>`).join(''); };
  if (npc) {
    el.querySelector('#r-mais').onclick = () => { ler(); if (p.reserva.length < 6) p.reserva.push({ fala: '', acao: '' }); estFormPeca(rota, p, usos); };
    el.querySelector('#r-menos').onclick = () => { ler(); if (p.reserva.length > 0) p.reserva.pop(); estFormPeca(rota, p, usos); };
    el.querySelector('#p-testar').onclick = async () => {
      const msg = prompt('O que o jogador diz ao NPC?', 'Olá! Pode me ajudar?');
      if (msg === null) return;
      try {
        const r = await api(`${ESTAPI}/npcs/testar`, { method: 'POST', body: JSON.stringify({ dados: ler(), mensagem: msg }) });
        el.querySelector('#p-teste').innerHTML = `<div class="est-fala"><small>${r.fonte === 'fallback' ? 'fala de reserva (IA desligada ou indisponível)' : `resposta da IA (${esc(r.fonte)})`}</small><p>${esc(r.texto).replace(/\n/g, '<br>')}</p></div>`;
        mostrarErros([]);
      } catch (err) { mostrarErros(err.erros ?? [err.message]); }
    };
  }
  el.querySelector('#p-salvar').onclick = async () => {
    try {
      const r = await api(`${ESTAPI}/${rota}`, { method: 'POST', body: JSON.stringify({ dados: ler() }) });
      toast('Salvo.', 'ok');
      await estPecas(rota, r.peca.id);
    } catch (err) { mostrarErros(err.erros ?? [err.message]); }
  };
  if (!npc) { // com grimório ele só usa magia: os golpes não aparecem
    const grimorio = el.querySelector('[data-k=grimorio]'), especial = el.querySelector('[data-k=especial]');
    const mostrar = () => {
      el.querySelector('#p-golpes').style.display = grimorio.value ? 'none' : '';
      el.querySelector('#p-especial').style.display = especial.value ? '' : 'none';
    };
    grimorio.onchange = especial.onchange = mostrar;
    mostrar();
  }
  const rem = el.querySelector('#p-remover');
  if (rem) rem.onclick = async () => {
    if (!confirm(`Remover ${p.nome}?`)) return;
    try { await api(`${ESTAPI}/${rota}/${p.id}`, { method: 'DELETE' }); toast('Removido.', 'ok'); await estPecas(rota); } catch (err) { toast(err.message, 'error'); }
  };
}

// ================= Editor de missão =================
// ed = { id, novo, json, versao, status, erros[], avisos[], sujo, salvando, timer, previa }
const VAZIA = () => ({
  meta: { nome: '', descricao: '', categoria: 'HISTORIA', rank: 'D' },
  inicio: '',
  etapas: {},
  recompensa: { xp: 0, moeda: 0, itens: [] },
});

const ETAPA_NOVA = {
  NARRACAO: () => ({ tipo: 'NARRACAO', titulo: '', texto: '', proxima: 'CONCLUIR' }),
  CONVERSA: () => ({ tipo: 'CONVERSA', local: { modo: 'QUALQUER' }, modo: 'livre', npcs: [{ personaId: '' }], falas: 2, proxima: 'CONCLUIR' }),
  IR_ATE: () => ({ tipo: 'IR_ATE', destinos: [{ local: { modo: 'FIXO', channelId: '' } }], ordem: 'livre', proxima: 'CONCLUIR' }),
  ENTREGA: () => ({ tipo: 'ENTREGA', local: { modo: 'QUALQUER' }, itens: [{ itemId: '', qtd: 1 }], proxima: 'CONCLUIR' }),
  COMBATE: () => ({ tipo: 'COMBATE', local: { modo: 'QUALQUER' }, inimigos: [{ id: '', copias: 1 }], proxima: 'CONCLUIR' }),
  DECISAO: () => ({ tipo: 'DECISAO', local: { modo: 'QUALQUER' }, texto: '', prazoMin: 3, opcoes: [{ rotulo: '', destino: 'CONCLUIR' }, { rotulo: '', destino: 'CONCLUIR' }] }),
};

const getPath = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
function setPath(obj, path, valor, apagar = false) {
  const ks = path.split('.');
  const ultimo = ks.pop();
  const pai = ks.reduce((o, k) => (apagar ? o[k] : (o[k] ??= {})), obj);
  if (apagar) {
    delete pai[ultimo];
    // objetos opcionais que ficaram vazios saem juntos (reservas, consequencia, repetivel, npc...), subindo até algo que não está vazio
    const podaveis = ['reservas', 'consequencia', 'repetivel', 'falaDoNpc', 'npc'];
    const trilha = [...ks];
    while (trilha.length) {
      const alvo = trilha.reduce((o, k) => o[k], obj);
      if (Object.keys(alvo).length) break;
      const chave = trilha[trilha.length - 1];
      if (!podaveis.includes(chave) && !podaveis.includes(trilha[trilha.length - 2])) break;
      delete trilha.slice(0, -1).reduce((o, k) => o[k], obj)[chave];
      trilha.pop();
    }
  } else pai[ultimo] = valor;
}

async function estFecharEditor() {
  const ed = EST.ed;
  if (!ed) return;
  clearTimeout(ed.timer);
  if (ed.sujo && !ed.parado) await estSalvar(true).catch(() => {});
  EST.ed = null;
}

async function estEditor(id) {
  let aberto = null;
  try { aberto = (await api(`${ESTAPI}/missoes/${encodeURIComponent(id)}`)).missao; } catch (err) { if (err.status !== 404) throw err; }
  EST.ed = {
    id, novo: !aberto, json: aberto?.json ?? VAZIA(), versao: aberto?.versaoDoRascunho ?? 0, status: aberto?.status ?? 'RASCUNHO', publicada: aberto?.publishedVersion ?? null,
    erros: [], avisos: [], sujo: false, salvando: false, estado: aberto ? 'salvo' : 'novo', conflito: false,
  };
  estDesenhar();
  estPrevia();
}

const estOpcoesDeDestino = (ed, atual) => ['CONCLUIR', 'FALHAR', ...Object.keys(ed.json.etapas)].map(d => `<option value="${esc(d)}" ${atual === d ? 'selected' : ''}>${d === 'CONCLUIR' ? '🏁 CONCLUIR' : d === 'FALHAR' ? '💀 FALHAR' : `→ ${esc(d)}`}</option>`).join('');
const estSel = (ed, caminho, atual, vazio = false) => `<select data-p="${esc(caminho)}">${vazio ? `<option value="">(nenhum)</option>` : ''}${estOpcoesDeDestino(ed, atual)}</select>`;

function estLocal(caminho, local) {
  const modo = local?.modo ?? 'QUALQUER';
  return `<div class="est-linha"><select data-p="${caminho}.modo" data-local="1"><option value="QUALQUER" ${modo === 'QUALQUER' ? 'selected' : ''}>Em qualquer canal</option><option value="FIXO" ${modo === 'FIXO' ? 'selected' : ''}>Num canal específico</option></select>
    ${modo === 'FIXO' ? `<input data-p="${caminho}.channelId" placeholder="ID do canal" value="${esc(local.channelId ?? '')}" inputmode="numeric">` : ''}</div>`;
}

const estItemSel = (caminho, atual) => `<select data-p="${caminho}"><option value="">(escolha o item)</option>${EST.opcoes.itens.map(i => `<option value="${esc(i.id)}" ${atual === i.id ? 'selected' : ''}>${esc(i.emoji)} ${esc(i.nome)}</option>`).join('')}</select>`;
// "Onde se pega": no painel /missoes, com um NPC num canal, ou no mural do CT de um esquadrão
function estOrigem(m) {
  const o = m.origem ?? { tipo: 'LIVRE' };
  const canais = EST.opcoes.canais ?? [];
  const grupos = {};
  for (const c of canais) (grupos[c.categoria || 'Sem categoria'] ??= []).push(c);
  const seletorDeCanal = canalId => canais.length
    ? `<select data-p="meta.origem.canalId"><option value="">(escolha o canal)</option>${Object.entries(grupos).map(([g, cs]) => `<optgroup label="${esc(g)}">${cs.map(c => `<option value="${esc(c.id)}" ${canalId === c.id ? 'selected' : ''}>#${esc(c.nome)}</option>`).join('')}</optgroup>`).join('')}</select>`
    : `<input data-p="meta.origem.canalId" placeholder="ID do canal" value="${esc(canalId ?? '')}" inputmode="numeric">`;
  const tipo = `<select data-p="meta.origem.tipo" data-origem="1"><option value="LIVRE" ${o.tipo === 'LIVRE' ? 'selected' : ''}>No painel /missoes (qualquer lugar)</option><option value="NPC" ${o.tipo === 'NPC' ? 'selected' : ''}>Com um NPC, num lugar do mapa</option><option value="MURAL" ${o.tipo === 'MURAL' ? 'selected' : ''}>No mural do CT de um esquadrão</option></select>`;
  const extra = o.tipo === 'NPC'
    ? `<div class="est-linha">${lbl('Canal do lugar', seletorDeCanal(o.canalId), 'o jogador usa /procurar nesse canal')}${lbl('NPC que oferece', estPersonaSel('meta.origem.npcId', o.npcId))}</div>${lbl('O que o NPC diz ao oferecer', area('meta.oferta', m.oferta, 3), 'opcional: sem isso aparece a descrição')}`
    : o.tipo === 'MURAL'
      ? `<div class="est-linha">${lbl('Esquadrão', `<select data-p="meta.origem.esquadrao" data-opt="1"><option value="">Todos os esquadrões (cada um no seu mural)</option>${(EST.opcoes.esquadroes ?? []).map(s => `<option value="${esc(s.id)}" ${o.esquadrao === s.id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>`, 'o canal do mural cada esquadrão registra com /missaoadm mural')}</div>`
      : '';
  return `<div class="est-sub">${lbl('Onde se pega', tipo)}${extra}</div>`;
}
const estPersonaSel = (caminho, atual) => `<select data-p="${caminho}"><option value="">(escolha o NPC)</option>${EST.opcoes.personas.map(p => `<option value="${esc(p.id)}" ${atual === p.id ? 'selected' : ''}>${esc(p.nome)}${p.titulo ? ` — ${esc(p.titulo)}` : ''}</option>`).join('')}</select>`;
const estInimigoSel = (caminho, atual) => `<select data-p="${caminho}"><option value="">(escolha o inimigo)</option>${EST.opcoes.inimigos.map(p => `<option value="${esc(p.id)}" ${atual === p.id ? 'selected' : ''}>${esc(p.nome)} (nív. ${p.nivel}, ${esc(p.papel)})</option>`).join('')}</select>`;
const lbl = (t, corpo, dica = '') => `<label class="est-campo"><span>${t}${dica ? `<small>${dica}</small>` : ''}</span>${corpo}</label>`;
const inp = (caminho, v, extra = '') => `<input data-p="${caminho}" value="${esc(v ?? '')}" ${extra}>`;
const num = (caminho, v, extra = '') => `<input data-p="${caminho}" data-num="1" type="number" value="${esc(v ?? '')}" ${extra}>`;
const area = (caminho, v, rows = 3) => `<textarea data-p="${caminho}" rows="${rows}">${esc(v ?? '')}</textarea>`;
const numOpt = (caminho, v, extra = '') => `<input data-p="${caminho}" data-num="1" data-opt="1" type="number" value="${esc(v ?? '')}" ${extra}>`;
const opt = (caminho, v, extra = '') => `<input data-p="${caminho}" data-opt="1" value="${esc(v ?? '')}" ${extra}>`;

function estCamposDaEtapa(ed, id, e) {
  const c = `etapas.${id}`;
  const destino = (rot, k, vazio = false) => lbl(rot, estSel(ed, `${c}.${k}`, e[k], vazio));
  switch (e.tipo) {
    case 'NARRACAO': return `${lbl('Título', opt(`${c}.titulo`, e.titulo))}${lbl('Texto', area(`${c}.texto`, e.texto, 4), 'o que o grupo lê (até 1500 letras)')}${estItensDaEtapa(c, e.itens, 'Itens que o grupo recebe (vão para a bolsa da missão)')}${destino('Depois vai para', 'proxima')}`;
    case 'CONVERSA': return `
      ${lbl('Onde', estLocal(`${c}.local`, e.local))}
      ${lbl('Jeito', `<select data-p="${c}.modo" data-estrutura="1">${[['livre', 'Livre: N trocas somando os NPCs'], ['ouvir', 'Ouvir: N trocas com CADA NPC'], ['objetivo', 'Objetivo: convencer o NPC']].map(([v, n]) => `<option value="${v}" ${e.modo === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`)}
      ${e.modo === 'objetivo' ? lbl('Exige', `<select data-p="${c}.exige" data-opt="1"><option value="">todos os NPCs</option><option value="qualquer" ${e.exige === 'qualquer' ? 'selected' : ''}>qualquer um deles</option></select>`) : lbl('Quantas trocas', num(`${c}.falas`, e.falas, 'min="1" max="6"'), 'de 1 a 6 (o recomendado é 2 ou 3)')}
      ${lbl('Resumo para o jogador', opt(`${c}.objetivo`, e.objetivo), 'opcional: aparece no painel no lugar do texto automático')}
      <div class="est-sub">${(e.npcs ?? []).map((n, i) => estNpcDaEtapa(ed, id, e, n, i)).join('')}<button class="btn small" data-act="mais-npc" data-id="${esc(id)}">＋ NPC</button></div>
      ${destino('Quando terminar vai para', 'proxima')}${e.modo === 'objetivo' ? '' : ''}`;
    case 'IR_ATE': return `
      <div class="est-sub">${(e.destinos ?? []).map((d, i) => `<div class="est-linha"><b>Lugar ${i + 1}</b>${estLocal(`${c}.destinos.${i}.local`, d.local)}${opt(`${c}.destinos.${i}.nome`, d.nome, 'placeholder="nome (opcional)"')}${opt(`${c}.destinos.${i}.texto`, d.texto, 'placeholder="texto ao chegar (opcional)"')}<button class="btn small ghost" data-act="tira-destino" data-id="${esc(id)}" data-i="${i}">✕</button></div>`).join('')}<button class="btn small" data-act="mais-destino" data-id="${esc(id)}">＋ Lugar</button></div>
      ${lbl('Ordem', `<select data-p="${c}.ordem"><option value="livre" ${e.ordem === 'livre' ? 'selected' : ''}>Livre</option><option value="fixa" ${e.ordem === 'fixa' ? 'selected' : ''}>Na ordem</option></select>`, 'o jogador "chega" escrevendo uma mensagem no canal')}
      ${lbl('Prazo (minutos)', `<input data-p="${c}.prazoMin" data-num="1" data-opt="1" data-estrutura="1" type="number" value="${esc(e.prazoMin ?? '')}" min="1" max="600">`, 'opcional: sem prazo não falha')}
      ${destino('Chegando em todos vai para', 'proxima')}${e.prazoMin ? destino('Se o prazo acabar vai para', 'falha', true) : ''}`;
    case 'ENTREGA': return `${lbl('Onde', estLocal(`${c}.local`, e.local))}${lbl('Texto ao entregar', opt(`${c}.texto`, e.texto), 'opcional')}${lbl('Quem agradece', `<select data-p="${c}.npc.personaId" data-opt="1" data-estrutura="1"><option value="">(o NPC que deu a missão, se houver)</option>${EST.opcoes.personas.map(p => `<option value="${esc(p.id)}" ${e.npc?.personaId === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>`, 'a fala aparece com a foto e o nome dele')}${estItensDaEtapa(c, e.itens, 'Itens pedidos (a bolsa da missão primeiro, depois a mochila)')}${destino('Depois vai para', 'proxima')}`;
    case 'COMBATE': return `
      ${lbl('Onde', estLocal(`${c}.local`, e.local))}${lbl('Texto do começo da luta', opt(`${c}.texto`, e.texto), 'nunca o resultado')}
      <div class="est-sub">${(e.inimigos ?? []).map((g, i) => `<div class="est-linha">${estInimigoSel(`${c}.inimigos.${i}.id`, g.id)}${num(`${c}.inimigos.${i}.copias`, g.copias, 'min="1" max="8"')}<button class="btn small ghost" data-act="tira-inimigo" data-id="${esc(id)}" data-i="${i}">✕</button></div>`).join('')}<button class="btn small" data-act="mais-inimigo" data-id="${esc(id)}">＋ Inimigo</button><small class="muted">no máximo 8 inimigos juntos</small></div>
      ${destino('Vitória vai para', 'proxima')}${destino('Derrota vai para', 'falha', true)}`;
    case 'DECISAO': return `
      ${lbl('Onde', estLocal(`${c}.local`, e.local))}${lbl('Título', opt(`${c}.titulo`, e.titulo))}${lbl('A situação e a pergunta', area(`${c}.texto`, e.texto, 3))}
      ${lbl('Prazo da votação (min)', num(`${c}.prazoMin`, e.prazoMin, 'min="1" max="30"'), 'conta a partir do primeiro voto')}
      ${lbl('NPC da cena', `<select data-p="${c}.npc.personaId" data-opt="1" data-estrutura="1"><option value="">(nenhum)</option>${EST.opcoes.personas.map(p => `<option value="${esc(p.id)}" ${e.npc?.personaId === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>`, 'opcional: ele reage à escolha')}
      <div class="est-sub">${(e.opcoes ?? []).map((o, i) => `<div class="est-opcao"><div class="est-linha"><b>Opção ${i + 1}</b>${inp(`${c}.opcoes.${i}.rotulo`, o.rotulo, 'placeholder="texto do botão"')}${estSel(ed, `${c}.opcoes.${i}.destino`, o.destino)}<button class="btn small ghost" data-act="tira-opcao" data-id="${esc(id)}" data-i="${i}">✕</button></div>
        <div class="est-linha">${opt(`${c}.opcoes.${i}.desfecho`, o.desfecho, 'placeholder="o que acontece ao escolher (opcional)"')}${numOpt(`${c}.opcoes.${i}.consequencia.xpPct`, o.consequencia?.xpPct, 'placeholder="% XP" style="max-width:90px"')}${numOpt(`${c}.opcoes.${i}.consequencia.moedaPct`, o.consequencia?.moedaPct, 'placeholder="% moeda" style="max-width:100px"')}</div>
        ${e.npc ? `<div class="est-linha">${opt(`${c}.opcoes.${i}.falaDoNpc.fala`, o.falaDoNpc?.fala, 'placeholder="fala do NPC ao escolher (opcional)"')}</div>` : ''}</div>`).join('')}<button class="btn small" data-act="mais-opcao" data-id="${esc(id)}">＋ Opção</button></div>`;
    default: return '';
  }
}

function estItensDaEtapa(c, itens, titulo) {
  return `<div class="est-sub"><small class="muted">${titulo}</small>${(itens ?? []).map((it, i) => `<div class="est-linha">${estItemSel(`${c}.itens.${i}.itemId`, it.itemId)}${num(`${c}.itens.${i}.qtd`, it.qtd, 'min="1" max="99" style="max-width:90px"')}<button class="btn small ghost" data-act="tira-item" data-c="${c}" data-i="${i}">✕</button></div>`).join('')}<button class="btn small" data-act="mais-item" data-c="${c}">＋ Item</button></div>`;
}

function estNpcDaEtapa(ed, id, e, n, i) {
  const c = `etapas.${id}.npcs.${i}`;
  const d = n.desafio;
  return `<div class="est-npc"><div class="est-linha">${estPersonaSel(`${c}.personaId`, n.personaId)}<button class="btn small ghost" data-act="tira-npc" data-id="${esc(id)}" data-i="${i}">✕</button></div>
    ${lbl('O que ele sabe e faz nesta cena', opt(`${c}.contexto`, n.contexto), 'opcional (a IA lê)')}
    ${lbl('Última fala (direção)', opt(`${c}.ultimaFala`, n.ultimaFala), 'opcional: o que ele revela ao fechar')}
    ${e.modo === 'objetivo' ? estDesafio(ed, c, d) : ''}</div>`;
}

function estDesafio(ed, c, d) {
  if (!d) return `<button class="btn small" data-act="criar-desafio" data-c="${c}">＋ Definir o objetivo deste NPC</button>`;
  const p = `${c}.desafio`;
  const lista = v => esc((v ?? []).join(', '));
  return `<div class="est-desafio">
    ${lbl('O jogador precisa…', area(`${p}.criterio`, d.criterio, 2), 'em português: o juiz de IA lê isto')}
    ${lbl('É proibido…', opt(`${p}.proibido`, d.proibido), 'opcional')}
    ${lbl('Palavras-chave (sem IA)', `<input data-p="${p}.palavras" data-lista="1" value="${lista(d.palavras)}">`, 'raízes separadas por vírgula, ex: desculp, perdo')}
    ${lbl('Palavras proibidas (sem IA)', `<input data-p="${p}.palavrasProibidas" data-lista="1" value="${lista(d.palavrasProibidas)}">`, 'raízes; pode ficar vazio')}
    <div class="est-linha">${lbl('Tentativas', num(`${p}.tentativas`, d.tentativas, 'min="1" max="4"'))}${lbl('Dica aparece na tentativa', `<input data-p="${p}.dicaApos" data-num="1" data-opt="1" type="number" value="${esc(d.dicaApos ?? '')}" min="1" max="4">`)}</div>
    ${lbl('Dica (o NPC deixa escapar)', opt(`${p}.dica`, d.dica), 'opcional')}
    <div class="est-linha">${lbl('Ao esgotar as tentativas', `<select data-p="${p}.aoEsgotar"><option value="passa" ${d.aoEsgotar === 'passa' ? 'selected' : ''}>a conversa passa (recomendado)</option><option value="falha" ${d.aoEsgotar === 'falha' ? 'selected' : ''}>falha a missão</option></select>`)}
    ${lbl('Ao violar o proibido', `<select data-p="${p}.aoViolar" data-estrutura="1"><option value="tentativa" ${d.aoViolar === 'tentativa' ? 'selected' : ''}>conta como tentativa (recomendado)</option><option value="combate" ${d.aoViolar === 'combate' ? 'selected' : ''}>parte para a luta</option><option value="falha" ${d.aoViolar === 'falha' ? 'selected' : ''}>falha a missão</option></select>`)}</div>
    ${d.aoViolar === 'combate' ? lbl('Luta que começa', `<select data-p="${p}.combate">${Object.entries(ed.json.etapas).filter(([, x]) => x.tipo === 'COMBATE').map(([k]) => `<option value="${esc(k)}" ${d.combate === k ? 'selected' : ''}>${esc(k)}</option>`).join('') || '<option value="">(crie uma etapa de combate)</option>'}</select>`) : ''}
    <details><summary>Falas de reserva por desfecho (sem IA)</summary>${[['abertura', 'Quando se aproxima'], ['naoCumpriu', 'Quando ainda não conseguiu'], ['violou', 'Quando viola'], ['cumpriu', 'Quando cumpre']].map(([k, n]) => lbl(n, opt(`${p}.reservas.${k}.fala`, d.reservas?.[k]?.fala))).join('')}</details>
    <button class="btn small ghost" data-act="tira-desafio" data-c="${c}">Tirar o objetivo</button></div>`;
}

function estCartaoDaEtapa(ed, id, e) {
  const erros = ed.erros.filter(x => x.startsWith(`Etapa "${id}":`));
  const avisos = ed.avisos.filter(x => x.startsWith(`Etapa "${id}":`));
  return `<div class="est-etapa ${erros.length ? 'tem-erro' : ''}" id="etapa-${esc(id)}" data-etapa="${esc(id)}">
    <div class="est-etapa-topo"><span class="tag">${TIPO_NOME[e.tipo] ?? esc(e.tipo)}</span>
      <input class="est-id" data-renomear="${esc(id)}" value="${esc(id)}" title="Nome da etapa (letras minúsculas, números e _)">
      ${ed.json.inicio === id ? '<span class="tag rar-lendario">começa aqui</span>' : `<button class="btn small ghost" data-act="inicio" data-id="${esc(id)}">Começar aqui</button>`}
      <span class="est-sp"></span><button class="btn small ghost" data-act="sobe" data-id="${esc(id)}" title="Subir">↑</button><button class="btn small ghost" data-act="desce" data-id="${esc(id)}" title="Descer">↓</button><button class="btn small ghost" data-act="remove-etapa" data-id="${esc(id)}">Remover</button></div>
    <div class="est-etapa-corpo">${estCamposDaEtapa(ed, id, e)}</div>
    <div class="est-msgs" data-msgs="${esc(id)}">${erros.map(x => `<div class="erro">⚠️ ${esc(x.replace(`Etapa "${id}": `, ''))}</div>`).join('')}${avisos.map(x => `<div class="aviso">💡 ${esc(x.replace(`Etapa "${id}": `, ''))}</div>`).join('')}</div></div>`;
}

function estMapa(ed) {
  const ids = Object.keys(ed.json.etapas);
  if (!ids.length) return '';
  const saidas = e => [
    e.proxima && ['→', e.proxima], e.falha && ['✕', e.falha],
    ...(e.opcoes ?? []).map((o, i) => o.destino && [`${i + 1}`, o.destino]),
    ...(e.npcs ?? []).map(n => n.desafio?.combate && ['⚔️', n.desafio.combate]),
  ].filter(Boolean);
  return `<div class="est-mapa">${ids.map(id => `<div class="est-no ${ed.json.inicio === id ? 'ini' : ''}"><b>${esc(id)}</b><small>${TIPO_NOME[ed.json.etapas[id].tipo] ?? ''}</small>${saidas(ed.json.etapas[id]).map(([t, d]) => `<a href="#etapa-${esc(d)}" data-ir="${esc(d)}" class="${d === 'CONCLUIR' ? 'fim' : d === 'FALHAR' ? 'mal' : ''}">${t} ${esc(d)}</a>`).join('')}</div>`).join('')}</div>`;
}

function estDesenhar() {
  const ed = EST.ed;
  const m = ed.json.meta;
  const r = ed.json.recompensa;
  const faixa = EST.opcoes.faixas[m.rank] ?? { xp: [0, 0], moeda: [0, 0] };
  $app.innerHTML = `
    <section class="est" id="est-ed">
      <div class="est-topo panel">
        <a class="btn small ghost" href="#/estudio/missoes">← Missões</a>
        <h2 id="est-titulo">${esc(m.nome || 'Nova missão')}</h2>
        <span class="tag ${ed.status === 'PUBLICADA' ? 'rar-incomum' : ed.status === 'ARQUIVADA' ? 'rar-comum' : 'rar-raro'}">${esc(ed.status)}${ed.publicada ? ` · v${ed.publicada}` : ''}</span>
        <span class="est-estado" id="est-estado"></span>
        <span class="est-sp"></span>
        <button class="btn small" data-act="testar">▶ Testar</button>
        <button class="btn small primary" data-act="publicar">Publicar</button>
        ${ed.publicada ? `<button class="btn small ghost" data-act="arquivar">${ed.status === 'ARQUIVADA' ? 'Reativar' : 'Arquivar'}</button>` : ''}
        <button class="btn small ghost" data-act="descartar">${ed.publicada ? 'Descartar rascunho' : 'Apagar'}</button>
      </div>
      <div id="est-conflito"></div>
      <div id="est-problemas"></div>
      <div class="est-grade">
        <div>
          <div class="panel"><h3>A missão</h3>
            ${lbl('Nome', inp('meta.nome', m.nome))}
            ${lbl('Descrição', area('meta.descricao', m.descricao, 3), 'só o que o jogador sabe AO ACEITAR: nunca o final')}
            <div class="est-linha">${lbl('Categoria', `<select data-p="meta.categoria"><option value="HISTORIA" ${m.categoria === 'HISTORIA' ? 'selected' : ''}>História (sempre aberta)</option><option value="EVENTO" ${m.categoria === 'EVENTO' ? 'selected' : ''}>Evento (a staff abre com /missaoadm)</option></select>`)}
              ${lbl('Rank', `<select data-p="meta.rank" data-estrutura="1">${EST.opcoes.ranks.map(x => `<option ${m.rank === x ? 'selected' : ''}>${x}</option>`).join('')}</select>`)}
              ${lbl('Nível mínimo', `<input data-p="meta.nivelMinimo" data-num="1" data-opt="1" type="number" min="1" max="50" value="${esc(m.nivelMinimo ?? '')}">`)}
              ${lbl('Nível máximo', `<input data-p="meta.nivelMaximo" data-num="1" data-opt="1" type="number" min="1" max="50" value="${esc(m.nivelMaximo ?? '')}">`)}</div>
            ${estOrigem(m)}
            <div class="est-linha"><label class="est-check"><input type="checkbox" id="est-rep" ${m.repetivel ? 'checked' : ''}> Repetível</label>
              ${m.repetivel ? lbl('A cada (horas)', `<input data-p="meta.repetivel.cooldownHoras" data-num="1" type="number" min="0" value="${esc(m.repetivel.cooldownHoras)}">`) : ''}</div>
          </div>
          <div class="panel"><h3>Recompensa</h3>
            <div class="est-linha">${lbl('XP', num('recompensa.xp', r.xp, 'min="0"'), `faixa provisória do rank ${m.rank}: ${faixa.xp.join(' a ')}`)}${lbl('Moeda', num('recompensa.moeda', r.moeda, 'min="0"'), `faixa: ${faixa.moeda.join(' a ')}`)}</div>
            ${(EST.opcoes.ranksComEstrelas ?? []).includes(m.rank) ? `<div class="est-linha">${lbl('⭐ Estrelas do esquadrão', `<input data-p="recompensa.estrelas" data-num="1" data-opt="1" type="number" min="0" max="${EST.opcoes.maxEstrelas}" value="${esc(r.estrelas ?? '')}">`, 'opcional; vão para o esquadrão de quem aceitar. No mural, cada participante também ganha (rank de cavaleiro)')}</div>` : ''}
            ${estItensDaEtapa('recompensa', r.itens, 'Itens de prêmio (opcional)')}
          </div>
          <div class="panel"><h3>Etapas <small class="muted">${Object.keys(ed.json.etapas).length}</small></h3>
            <div id="est-etapas">${Object.entries(ed.json.etapas).map(([id, e]) => estCartaoDaEtapa(ed, id, e)).join('') || '<p class="muted">Nenhuma etapa ainda. Adicione a primeira abaixo.</p>'}</div>
            <div class="est-add">${Object.keys(TIPO_NOME).map(t => `<button class="btn small" data-act="nova-etapa" data-tipo="${t}">＋ ${TIPO_NOME[t]}</button>`).join('')}</div>
          </div>
        </div>
        <aside><div class="panel est-lateral"><h3>Mapa da rota</h3><div id="est-mapa">${estMapa(ed)}</div>
          <details><summary>Ver o JSON</summary><textarea id="est-json" rows="14" spellcheck="false">${esc(JSON.stringify(ed.json, null, 2))}</textarea><button class="btn small" data-act="aplicar-json">Aplicar JSON</button></details></div></aside>
      </div>
    </section>`;
  estLigar();
  estAtualizarEstado();
  estProblemas();
}

function estLigar() {
  const raiz = document.getElementById('est-ed');
  raiz.oninput = e => estMudou(e, false);
  raiz.onchange = e => estMudou(e, true);
  raiz.onclick = estClique;
  raiz.querySelectorAll('[data-renomear]').forEach(i => { i.onchange = () => estRenomear(i.dataset.renomear, i.value.trim()); });
  raiz.querySelector('#est-rep').onchange = e => { const ed = EST.ed; if (e.target.checked) ed.json.meta.repetivel = { cooldownHoras: 24 }; else delete ed.json.meta.repetivel; estMarcar(); estDesenhar(); };
  raiz.querySelectorAll('[data-ir]').forEach(a => { a.onclick = ev => { ev.preventDefault(); document.getElementById(`etapa-${a.dataset.ir}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }; });
}

// Um campo mudou: grava no JSON e agenda o autosave. NÃO redesenha (só a mudança de estrutura redesenha).
function estMudou(e, fim) {
  const el = e.target;
  const ed = EST.ed;
  if (el.id === 'est-json' || el.id === 'est-rep' || el.dataset.renomear) return;
  const caminho = el.dataset.p;
  if (!caminho) return;
  let v = el.value;
  let apagar = false;
  if (el.dataset.lista) v = v.split(/[,\n]/).map(x => x.trim()).filter(Boolean);
  else if (el.dataset.num) { if (v === '') { if (el.dataset.opt) apagar = true; v = 0; } else v = Number(v); }
  else if (el.dataset.opt && v === '') apagar = true;
  setPath(ed.json, caminho, v, apagar);
  if (caminho === 'meta.rank' && !(EST.opcoes.ranksComEstrelas ?? []).includes(v)) delete ed.json.recompensa.estrelas; // rank D não dá estrelas
  if (caminho === 'meta.nome') document.getElementById('est-titulo').textContent = v || 'Nova missão';
  estMarcar();
  // mudanças que trocam a forma da tela (e só quando o campo é "confirmado")
  if (fim && el.dataset.origem) {
    // trocou o jeito de pegar: guarda só o que vale para o novo jeito
    const o = ed.json.meta.origem ?? {};
    ed.json.meta.origem = o.tipo === 'NPC' ? { tipo: 'NPC', canalId: '', npcId: '' } : o.tipo === 'MURAL' ? { tipo: 'MURAL' } : { tipo: 'LIVRE' };
    if (o.tipo !== 'NPC') delete ed.json.meta.oferta;
    estDesenhar();
  } else if (fim && (el.dataset.estrutura || el.dataset.local)) {
    if (el.dataset.local && el.value === 'FIXO') setPath(ed.json, caminho.replace(/\.modo$/, '.channelId'), '');
    if (el.dataset.local && el.value === 'QUALQUER') setPath(ed.json, caminho.replace(/\.modo$/, '.channelId'), '', true);
    estDesenhar();
  } else if (fim && el.tagName === 'SELECT') { document.getElementById('est-mapa').innerHTML = estMapa(ed); }
}

function estRenomear(antigo, novo) {
  const ed = EST.ed;
  if (novo === antigo) return;
  if (!/^[a-z0-9_]{1,32}$/.test(novo) || ed.json.etapas[novo]) { toast('Nome inválido ou já usado (use letras minúsculas, números e _).', 'error'); return estDesenhar(); }
  const etapas = {};
  for (const [k, v] of Object.entries(ed.json.etapas)) etapas[k === antigo ? novo : k] = v;
  const troca = o => { for (const [k, v] of Object.entries(o)) { if (typeof v === 'string' && v === antigo && ['proxima', 'falha', 'destino', 'combate'].includes(k)) o[k] = novo; else if (v && typeof v === 'object') troca(v); } };
  ed.json.etapas = etapas;
  troca(ed.json.etapas);
  if (ed.json.inicio === antigo) ed.json.inicio = novo;
  estMarcar();
  estDesenhar();
}

function estClique(ev) {
  const b = ev.target.closest('[data-act]');
  if (!b) return;
  const ed = EST.ed;
  const { act, id, i, c, tipo } = b.dataset;
  const idx = Number(i);
  const re = () => { estMarcar(); estDesenhar(); };
  if (act === 'nova-etapa') {
    let n = 1; const base = tipo.toLowerCase();
    while (ed.json.etapas[`${base}${n}`]) n++;
    const nid = `${base}${n}`;
    ed.json.etapas[nid] = ETAPA_NOVA[tipo]();
    if (!ed.json.inicio) ed.json.inicio = nid;
    // a etapa de antes (a última) passa a apontar para a nova, para a rota já nascer ligada
    const ids = Object.keys(ed.json.etapas);
    const anterior = ed.json.etapas[ids[ids.length - 2]];
    if (anterior && anterior.tipo !== 'DECISAO' && anterior.proxima === 'CONCLUIR') anterior.proxima = nid;
    return re();
  }
  if (act === 'remove-etapa') { if (!confirm(`Remover a etapa "${id}"?`)) return; delete ed.json.etapas[id]; if (ed.json.inicio === id) ed.json.inicio = Object.keys(ed.json.etapas)[0] ?? ''; return re(); }
  if (act === 'inicio') { ed.json.inicio = id; return re(); }
  if (act === 'sobe' || act === 'desce') {
    const ks = Object.keys(ed.json.etapas); const p = ks.indexOf(id); const q = act === 'sobe' ? p - 1 : p + 1;
    if (q < 0 || q >= ks.length) return;
    [ks[p], ks[q]] = [ks[q], ks[p]];
    ed.json.etapas = Object.fromEntries(ks.map(k => [k, ed.json.etapas[k]]));
    return re();
  }
  const e = id ? ed.json.etapas[id] : null;
  if (act === 'mais-npc') { e.npcs.push({ personaId: '' }); return re(); }
  if (act === 'tira-npc') { e.npcs.splice(idx, 1); return re(); }
  if (act === 'criar-desafio') { getPath(ed.json, c).desafio = { criterio: '', palavras: [], palavrasProibidas: [], tentativas: 3, aoEsgotar: 'passa', aoViolar: 'tentativa' }; return re(); }
  if (act === 'tira-desafio') { delete getPath(ed.json, c).desafio; return re(); }
  if (act === 'mais-destino') { e.destinos.push({ local: { modo: 'FIXO', channelId: '' } }); return re(); }
  if (act === 'tira-destino') { e.destinos.splice(idx, 1); return re(); }
  if (act === 'mais-inimigo') { e.inimigos.push({ id: '', copias: 1 }); return re(); }
  if (act === 'tira-inimigo') { e.inimigos.splice(idx, 1); return re(); }
  if (act === 'mais-opcao') { if (e.opcoes.length < 4) e.opcoes.push({ rotulo: '', destino: 'CONCLUIR' }); return re(); }
  if (act === 'tira-opcao') { e.opcoes.splice(idx, 1); return re(); }
  if (act === 'mais-item') { const alvo = getPath(ed.json, c); (alvo.itens ??= []).push({ itemId: '', qtd: 1 }); return re(); }
  if (act === 'tira-item') { const alvo = getPath(ed.json, c); alvo.itens.splice(idx, 1); if (!alvo.itens.length && alvo.tipo === 'NARRACAO') delete alvo.itens; return re(); }
  if (act === 'aplicar-json') {
    try { ed.json = JSON.parse(document.getElementById('est-json').value); } catch { return toast('Esse JSON não está certo.', 'error'); }
    return re();
  }
  if (act === 'testar') return estSimular();
  if (act === 'publicar') return estPublicar();
  if (act === 'arquivar') return estArquivar();
  if (act === 'descartar') return estDescartar();
  if (act === 'manter') return estSalvar(false, true);
  if (act === 'abrir-salvo') { const alvo = ed.id; EST.ed = null; return estEditor(alvo); }
}

// ---------- Autosave, prévia e problemas ----------
function estMarcar() {
  const ed = EST.ed;
  ed.sujo = true;
  ed.estado = 'sujo';
  estAtualizarEstado();
  estAgendar();
  clearTimeout(ed.previaTimer);
  ed.previaTimer = setTimeout(estPrevia, 500);
}

function estAgendar() {
  clearTimeout(EST.ed.timer);
  EST.ed.timer = setTimeout(() => estSalvar().catch(() => {}), 1200);
}

function estAtualizarEstado() {
  const el = document.getElementById('est-estado');
  if (!el || !EST.ed) return;
  const t = { salvo: '✔ salvo', sujo: '● alterações…', salvando: '↻ salvando…', novo: '● ainda não salvo', erro: '⚠️ não salvou', conflito: '⚠️ conflito' }[EST.ed.estado];
  el.textContent = t;
  el.className = `est-estado ${EST.ed.estado}`;
}

// Um pedido por vez. Condicional na versão do rascunho que a tela viu (outro lugar mudou = 409).
async function estSalvar(ao_sair = false, forcar = false) {
  const ed = EST.ed;
  if (!ed || ed.salvando) { if (ed && !ao_sair) estAgendar(); return; }
  if (!ed.sujo && !forcar) return;
  ed.salvando = true;
  ed.estado = 'salvando';
  estAtualizarEstado();
  const enviado = JSON.stringify(ed.json);
  try {
    const r = ed.novo
      ? await api(`${ESTAPI}/missoes`, { method: 'POST', body: JSON.stringify({ rascunho: ed.json, idNovo: ed.id }) })
      : await api(`${ESTAPI}/missoes/${encodeURIComponent(ed.id)}/rascunho`, { method: 'PUT', body: JSON.stringify({ rascunho: ed.json, versao: ed.versao, forcar }) });
    ed.versao = r.versao;
    ed.novo = false;
    ed.conflito = false;
    ed.sujo = JSON.stringify(ed.json) !== enviado; // digitou durante o pedido: continua sujo
    ed.estado = ed.sujo ? 'sujo' : 'salvo';
    document.getElementById('est-conflito')?.replaceChildren();
    if (ed.sujo) estAgendar();
  } catch (err) {
    if (err.status === 409) {
      ed.conflito = true;
      ed.estado = 'conflito';
      const box = document.getElementById('est-conflito');
      if (box) box.innerHTML = '<div class="notice">O rascunho mudou em outro lugar (outra aba ou outra pessoa). <button class="btn small primary" data-act="manter">Manter o meu</button> <button class="btn small" data-act="abrir-salvo">Abrir o salvo</button></div>';
    } else { ed.estado = 'erro'; toast(err.message, 'error'); }
  } finally {
    ed.salvando = false;
    estAtualizarEstado();
  }
}

async function estPrevia() {
  const ed = EST.ed;
  if (!ed) return;
  try {
    const r = await api(`${ESTAPI}/missoes/previa`, { method: 'POST', body: JSON.stringify({ rascunho: ed.json }) });
    if (EST.ed !== ed) return;
    ed.erros = r.erros;
    ed.avisos = r.avisos;
    estProblemas();
  } catch { /* sem prévia por enquanto */ }
}

// Só troca os erros no lugar: o editor não é redesenhado
function estProblemas() {
  const ed = EST.ed;
  const caixa = document.getElementById('est-problemas');
  if (!caixa) return;
  const gerais = ed.erros.filter(x => !x.startsWith('Etapa "'));
  const totalEtapas = ed.erros.length - gerais.length;
  caixa.innerHTML = ed.erros.length
    ? `<div class="panel est-erros"><b>${ed.erros.length} problema(s) para resolver antes de publicar</b>${gerais.map(x => `<div>⚠️ ${esc(x)}</div>`).join('')}${totalEtapas ? `<div class="muted">${totalEtapas} nas etapas (marcadas em vermelho abaixo).</div>` : ''}</div>`
    : `<div class="panel est-ok">✔ Sem erros.${ed.avisos.length ? ` ${ed.avisos.length} aviso(s)` : ''}${ed.avisos.filter(x => !x.startsWith('Etapa "')).map(x => `<div class="aviso">💡 ${esc(x)}</div>`).join('')}</div>`;
  document.querySelectorAll('.est-etapa').forEach(card => {
    const id = card.dataset.etapa;
    const es = ed.erros.filter(x => x.startsWith(`Etapa "${id}":`));
    const av = ed.avisos.filter(x => x.startsWith(`Etapa "${id}":`));
    card.classList.toggle('tem-erro', es.length > 0);
    card.querySelector('[data-msgs]').innerHTML = es.map(x => `<div class="erro">⚠️ ${esc(x.replace(`Etapa "${id}": `, ''))}</div>`).join('') + av.map(x => `<div class="aviso">💡 ${esc(x.replace(`Etapa "${id}": `, ''))}</div>`).join('');
  });
  const mapa = document.getElementById('est-mapa');
  if (mapa) mapa.innerHTML = estMapa(ed);
}

// ---------- Publicar, arquivar, apagar ----------
async function estPublicar() {
  const ed = EST.ed;
  clearTimeout(ed.timer);
  while (ed.salvando) await new Promise(r => setTimeout(r, 100));
  if (ed.sujo) await estSalvar();
  if (ed.conflito || ed.sujo || ed.novo) return toast('Não consegui salvar o rascunho antes de publicar.', 'error');
  try {
    const r = await api(`${ESTAPI}/missoes/${encodeURIComponent(ed.id)}/publicar`, { method: 'POST', body: JSON.stringify({ versao: ed.versao }) });
    toast(`Publicada! Versão ${r.versao}.${r.avisos?.length ? ` (${r.avisos.length} aviso(s))` : ''}`, 'ok');
    const id = ed.id; EST.ed = null; await estEditor(id);
  } catch (err) {
    if (err.erros) { ed.erros = err.erros; estProblemas(); toast('A missão tem erros: veja a lista no alto.', 'error'); } else toast(err.message, 'error');
  }
}

async function estArquivar() {
  const ed = EST.ed;
  const arquivar = ed.status !== 'ARQUIVADA';
  if (arquivar && !confirm('Arquivar tira a missão da lista dos jogadores. Quem já está nela termina. Continuar?')) return;
  try { await api(`${ESTAPI}/missoes/${encodeURIComponent(ed.id)}/arquivar`, { method: 'POST', body: JSON.stringify({ arquivar }) }); toast(arquivar ? 'Arquivada.' : 'Reativada.', 'ok'); const id = ed.id; EST.ed = null; await estEditor(id); } catch (err) { toast(err.message, 'error'); }
}

async function estDescartar() {
  const ed = EST.ed;
  if (!confirm(ed.publicada ? 'Descartar o rascunho e voltar à versão publicada?' : 'Apagar esta missão (ela nunca foi publicada)?')) return;
  clearTimeout(ed.timer);
  try {
    if (!ed.novo) await api(`${ESTAPI}/missoes/${encodeURIComponent(ed.id)}/rascunho?versao=${ed.versao}`, { method: 'DELETE' });
    ed.sujo = false; ed.parado = true;
    toast('Pronto.', 'ok');
    location.hash = ed.publicada ? `#/estudio/m:${ed.id}` : '#/estudio/missoes';
    if (ed.publicada) { EST.ed = null; await estEditor(ed.id); }
  } catch (err) { toast(err.message, 'error'); }
}

// ================= Simulador =================
async function estSimular() {
  const ed = EST.ed;
  await estPrevia();
  if (ed.erros.length) { toast('Conserte os erros antes de testar.', 'error'); return; }
  EST.sim = { sessao: null, linhas: [], acoes: [], objetivos: [], semIa: true };
  const fundo = document.createElement('div');
  fundo.className = 'est-modal';
  fundo.innerHTML = `<div class="panel est-sim"><div class="est-sim-topo"><h3>▶ Testando: ${esc(ed.json.meta.nome)}</h3>
    <label class="est-check"><input type="checkbox" id="sim-ia" ${EST.opcoes.iaLigada ? '' : 'disabled'}> usar a IA${EST.opcoes.iaLigada ? '' : ' (desligada no servidor)'}</label>
    <button class="btn small" id="sim-reinicia">Recomeçar</button><button class="btn small ghost" id="sim-fecha">Fechar</button></div>
    <div id="sim-obj" class="muted"></div><div id="sim-conversa" class="est-conversa"></div><div id="sim-acoes" class="est-simacoes"></div></div>`;
  document.body.appendChild(fundo);
  const fechar = () => fundo.remove();
  fundo.querySelector('#sim-fecha').onclick = fechar;
  fundo.onclick = e => { if (e.target === fundo) fechar(); };
  fundo.querySelector('#sim-ia').onchange = e => { EST.sim.semIa = !e.target.checked; };
  fundo.querySelector('#sim-reinicia').onclick = () => { EST.sim = { ...EST.sim, sessao: null, linhas: [], acoes: [] }; estSimPasso({ acao: 'iniciar' }); };
  estSimPasso({ acao: 'iniciar' });
}

async function estSimPasso(pedido) {
  const s = EST.sim;
  try {
    const r = await api(`${ESTAPI}/missoes/testar`, { method: 'POST', body: JSON.stringify({ rascunho: EST.ed.json, sessao: s.sessao, pedido, semIa: s.semIa }) });
    s.sessao = r.sessao;
    s.linhas.push(...r.eventos);
    s.acoes = r.acoes;
    s.objetivos = r.objetivos ?? [];
  } catch (err) { s.linhas.push({ tipo: 'sistema', texto: `⚠️ ${err.message}` }); }
  estSimDesenhar();
}

function estSimDesenhar() {
  const s = EST.sim;
  const conv = document.getElementById('sim-conversa');
  if (!conv) return;
  conv.innerHTML = s.linhas.map(l => {
    if (l.tipo === 'narrar') return `<div class="sim-narra"><b>${esc(l.titulo)}</b><p>${esc(l.texto).replace(/\n/g, '<br>')}</p></div>`;
    if (l.tipo === 'passo') return `<div class="sim-passo">📍 ${esc(l.texto)}</div>`;
    if (l.tipo === 'npc') return `<div class="sim-npc"><b>${esc(l.nome)}</b> <small>${esc(l.titulo)} · ${l.fonte === 'fallback' ? 'reserva' : l.fonte === 'fixa' ? 'fala fixa' : 'IA'}</small><p>${esc(l.texto).replace(/\n/g, '<br>')}</p></div>`;
    if (l.tipo === 'jogador') return `<div class="sim-jogador">${esc(l.texto)}</div>`;
    if (l.tipo === 'juiz') return `<div class="sim-juiz">${esc(l.texto)}</div>`;
    if (l.tipo === 'fim') return l.ok ? `<div class="sim-fim ok">🏆 Missão concluída · ✨ ${l.recompensa.xp} XP · ${l.recompensa.moeda} moedas${l.recompensa.estrelas ? ` · ⭐ ${l.recompensa.estrelas} para o esquadrão` : ''}${l.recompensa.itens.length ? ` · ${l.recompensa.itens.map(i => `${i.qtd}x ${esc(i.itemId)}`).join(', ')}` : ''}</div>` : `<div class="sim-fim mal">❌ Missão fracassada: ${esc(l.motivo)}</div>`;
    return `<div class="sim-sistema">${esc(l.texto)}</div>`;
  }).join('');
  conv.scrollTop = conv.scrollHeight;
  document.getElementById('sim-obj').innerHTML = s.objetivos.map(o => `${o.feito ? '✅' : '⬜'} ${esc(o.texto)}`).join('<br>');
  const caixa = document.getElementById('sim-acoes');
  caixa.innerHTML = s.acoes.map((a, i) => a.texto
    ? `<form class="est-linha" data-i="${i}"><input name="t" placeholder="O que o jogador diz…" autocomplete="off"><button class="btn small primary">${esc(a.rotulo)}</button></form>`
    : `<button class="btn small" data-i="${i}">${esc(a.rotulo)}</button>`).join('') || '<span class="muted">Fim da simulação.</span>';
  caixa.querySelectorAll('button[data-i]').forEach(b => { b.onclick = () => estSimPasso(s.acoes[Number(b.dataset.i)]); });
  caixa.querySelectorAll('form').forEach(f => { f.onsubmit = ev => { ev.preventDefault(); const t = f.t.value.trim(); if (t) estSimPasso({ acao: 'falar', texto: t }); }; });
  caixa.querySelector('input')?.focus();
}
window.pageEstudio = pageEstudio;
})();
