// Teste do Estúdio de Missões: joga missões inteiras em memória (sem Discord, sem IA). Rodar: node ferramentas/teste-missoes.js
// Cada teste confere uma regra do motor (regras.js), do validador (validador.js) ou da IA sem chave (ia.js).
const assert = require('assert');
const { lerMissao, lerPersona } = require('../src/missions/validador');
const R = require('../src/missions/regras');
const { lerEstado } = require('../src/missions/tipos');
const { regexDaRaiz, julgarPorPalavras, lerVeredito, normalizarTexto, cortarNaFrase } = require('../src/missions/ia');

const CANAL = '111111111111111111';
const CANAL2 = '222222222222222222';
const itens = { madeira: { name: 'Madeira' }, pocao: { name: 'Poção' } };
const catalogo = { persona: id => ['velho', 'guarda'].includes(id), item: id => itens[id] ?? null, inimigo: id => id === 'lobo' };
R.configurarAmbiente({ nomeDaPersona: id => ({ velho: 'Velho Tom', guarda: 'Guarda' }[id] ?? id), nomeDoItem: id => itens[id]?.name ?? id });

const missaoBase = () => ({
  meta: { nome: 'A Madeira do Velho', descricao: 'O velho Tom precisa de madeira para o inverno.', categoria: 'HISTORIA', rank: 'D' },
  inicio: 'abertura',
  etapas: {
    abertura: { tipo: 'NARRACAO', titulo: 'Inverno', texto: 'O frio chegou.', itens: [{ itemId: 'madeira', qtd: 2 }], proxima: 'conversa' },
    conversa: { tipo: 'CONVERSA', local: { modo: 'FIXO', channelId: CANAL }, modo: 'livre', npcs: [{ personaId: 'velho' }], falas: 2, proxima: 'viagem' },
    viagem: { tipo: 'IR_ATE', destinos: [{ local: { modo: 'FIXO', channelId: CANAL2 }, texto: 'Você chegou à floresta.' }], ordem: 'livre', proxima: 'entrega' },
    entrega: { tipo: 'ENTREGA', local: { modo: 'FIXO', channelId: CANAL }, itens: [{ itemId: 'madeira', qtd: 2 }], proxima: 'luta' },
    luta: { tipo: 'COMBATE', local: { modo: 'FIXO', channelId: CANAL }, inimigos: [{ id: 'lobo', copias: 2 }], proxima: 'escolha', falha: 'FALHAR' },
    escolha: { tipo: 'DECISAO', local: { modo: 'QUALQUER' }, texto: 'E agora?', prazoMin: 3, opcoes: [
      { rotulo: 'Ajudar', destino: 'CONCLUIR', consequencia: { xpPct: 50, itens: [{ itemId: 'pocao', qtd: 1 }] } },
      { rotulo: 'Ir embora', destino: 'CONCLUIR', consequencia: { moedaPct: -100 } },
    ] },
  },
  recompensa: { xp: 100, moeda: 50, itens: [] },
});

let ok = 0;
const teste = (nome, fn) => { try { fn(); ok++; console.log(`  ok  ${nome}`); } catch (e) { console.error(`FALHOU  ${nome}\n  ${e.stack}`); process.exitCode = 1; } };
const tem = (efeitos, tipo) => efeitos.find(e => e.tipo === tipo);

console.log('Validador');
teste('missão de exemplo é válida', () => { const l = lerMissao(missaoBase(), catalogo); assert.ok(l.ok, l.erros.join('\n')); });
teste('lista TODOS os erros, com prefixo de etapa', () => {
  const m = missaoBase();
  m.etapas.conversa.npcs = [{ personaId: 'fantasma' }];
  m.etapas.entrega.itens = [{ itemId: 'nada', qtd: 1 }];
  m.etapas.luta.inimigos = [{ id: 'dragao', copias: 1 }];
  const l = lerMissao(m, catalogo);
  assert.ok(!l.ok);
  for (const id of ['conversa', 'entrega', 'luta']) assert.ok(l.erros.some(e => e.startsWith(`Etapa "${id}":`)), `faltou erro de ${id}`);
});
teste('recusa ciclo', () => { const m = missaoBase(); m.etapas.entrega.proxima = 'conversa'; assert.ok(lerMissao(m, catalogo).erros.some(e => /volta/.test(e))); });
teste('recusa etapa que ninguém alcança', () => { const m = missaoBase(); m.etapas.solta = { tipo: 'NARRACAO', texto: 'x', proxima: 'CONCLUIR' }; assert.ok(lerMissao(m, catalogo).erros.some(e => /ninguém chega/.test(e))); });
teste('recusa missão sem caminho até CONCLUIR', () => { const m = missaoBase(); m.etapas.escolha.opcoes.forEach(o => { o.destino = 'FALHAR'; }); assert.ok(lerMissao(m, catalogo).erros.some(e => /CONCLUIR/.test(e))); });
teste('"falas" precisa ser número', () => { const m = missaoBase(); m.etapas.conversa.falas = ['oi', 'tchau']; assert.ok(lerMissao(m, catalogo).erros.some(e => /NÚMERO/.test(e))); });
teste('conversa com objetivo precisa andar sem IA', () => {
  const m = missaoBase();
  m.etapas.conversa = { tipo: 'CONVERSA', local: { modo: 'FIXO', channelId: CANAL }, modo: 'objetivo', falas: 0, npcs: [{ personaId: 'velho', desafio: { criterio: 'acalmar o velho', palavras: [], palavrasProibidas: [], tentativas: 3, aoEsgotar: 'falha', aoViolar: 'tentativa' } }], proxima: 'viagem' };
  assert.ok(lerMissao(m, catalogo).erros.some(e => /sem IA/.test(e)));
  m.etapas.conversa.npcs[0].desafio.aoEsgotar = 'passa';
  assert.ok(lerMissao(m, catalogo).ok);
});
teste('avisa entrega de item que ninguém dá', () => { const m = missaoBase(); m.etapas.abertura.itens = undefined; const l = lerMissao(m, catalogo); assert.ok(l.ok); assert.ok(l.avisos.some(a => /nenhuma etapa dá/.test(a))); });
teste('persona: nome com "discord" é recusado', () => {
  const p = { nome: 'Discord Tom', imagemUrl: 'https://exemplo.com/tom.png', titulo: 'Um velho', personalidade: 'Rabugento mas de bom coração.', jeitoDeFalar: 'Fala devagar e resmunga.', oQueSabe: 'Sabe onde fica a floresta.', reserva: [{ fala: 'Hum.' }, { fala: 'Vá.' }, { fala: 'Volte.' }] };
  assert.ok(!lerPersona(p).ok);
  p.nome = 'Velho Tom';
  assert.ok(lerPersona(p).ok, lerPersona(p).erros.join());
});
teste('persona: só o nome e o retrato são obrigatórios', () => {
  assert.ok(lerPersona({ nome: 'Yuno', imagemUrl: 'https://exemplo.com/yuno.png' }).ok);
  assert.ok(!lerPersona({ nome: 'Yuno' }).ok, 'sem retrato');
  assert.ok(!lerPersona({ imagemUrl: 'https://exemplo.com/yuno.png' }).ok, 'sem nome');
  const p = { nome: 'Yuno', imagemUrl: 'https://exemplo.com/yuno.png', reserva: [{ fala: '', acao: '' }] };
  assert.ok(lerPersona(p).ok);
  assert.equal(p.reserva.length, 0, 'linhas de reserva em branco saem');
});

console.log('Motor');
teste('joga a missão inteira, sozinho', () => {
  const m = missaoBase();
  let { estado, efeitos } = R.comecar(m, 1, 0, 'u1');
  assert.equal(estado.etapa, 'conversa');
  assert.equal(estado.bolsa.madeira, 2, 'a narração deu madeira para a bolsa');
  assert.ok(tem(efeitos, 'NARRAR') && tem(efeitos, 'PASSO'));
  const chave = R.chaveDoNpc('velho');
  assert.ok(!R.abrirConversa(m, estado, chave, CANAL2).ok, 'canal errado não abre');
  const ab = R.abrirConversa(m, estado, chave, CANAL);
  assert.ok(ab.ok); estado = ab.estado;
  let f = R.aoFalar(m, estado, chave, 0); estado = f.transicao.estado;
  assert.equal(estado.etapa, 'conversa', 'ainda na 1ª troca'); assert.ok(!f.plano.ultima);
  f = R.aoFalar(m, estado, chave, 0); estado = f.transicao.estado;
  assert.ok(f.plano.ultima); assert.equal(estado.etapa, 'viagem');
  assert.equal(R.aoChegar(m, estado, CANAL, 0), null, 'canal errado não chega');
  const ch = R.aoChegar(m, estado, CANAL2, 0); estado = ch.estado;
  assert.equal(estado.etapa, 'entrega');
  const plano = R.planoDaEntrega(m.etapas.entrega, estado.bolsa);
  assert.deepEqual(plano.daMochila, [], 'a bolsa cobre tudo');
  const en = R.aoEntregar(m, estado, plano, 0); estado = en.estado;
  assert.equal(estado.etapa, 'luta'); assert.equal(estado.bolsa.madeira, 0);
  const vit = R.aoVencerCombate(m, estado, 0); estado = vit.estado;
  assert.equal(estado.etapa, 'escolha');
  const v = R.aoVotar(m, estado, 'u1', 0, ['u1'], 0);
  assert.ok(v.ok); assert.ok(tem(v.transicao.efeitos, 'CONCLUIR'));
  const pago = R.recompensaFinal(m, v.transicao.estado);
  assert.equal(pago.xp, 150); assert.equal(pago.moeda, 50); assert.deepEqual(pago.itens, [{ itemId: 'pocao', qtd: 1 }]);
});
teste('derrota no combate falha a missão (padrão)', () => {
  const m = missaoBase();
  const t = R.aoPerderCombate(m, { ...R.comecar(m, 1, 0).estado, etapa: 'luta' }, 0);
  assert.ok(tem(t.efeitos, 'FALHAR'));
});
teste('derrota com "falha" para outra etapa não falha', () => {
  const m = missaoBase();
  m.etapas.luta.falha = 'escolha';
  const t = R.aoPerderCombate(m, { ...R.comecar(m, 1, 0).estado, etapa: 'luta' }, 0);
  assert.ok(!tem(t.efeitos, 'FALHAR')); assert.equal(t.estado.etapa, 'escolha');
});
teste('IR_ATE com prazo vencido falha', () => {
  const m = missaoBase();
  m.etapas.viagem.prazoMin = 5;
  const e = R.entrar(m, R.comecar(m, 1, 0).estado, 'viagem', 1000).estado;
  assert.equal(e.prazoAte, 1000 + 5 * 60_000);
  const t = R.aoChegar(m, e, CANAL2, e.prazoAte + 1);
  assert.ok(tem(t.efeitos, 'FALHAR'));
});
teste('IR_ATE em ordem fixa ignora o destino fora de ordem', () => {
  const m = missaoBase();
  m.etapas.viagem.ordem = 'fixa';
  m.etapas.viagem.destinos.push({ local: { modo: 'FIXO', channelId: CANAL } });
  const e = R.entrar(m, R.comecar(m, 1, 0).estado, 'viagem', 0).estado;
  assert.equal(R.aoChegar(m, e, CANAL, 0), null);
  const t = R.aoChegar(m, e, CANAL2, 0);
  assert.deepEqual(t.estado.chegadas, [0]); assert.equal(t.estado.etapa, 'viagem');
});
teste('ENTREGA pega o que falta da mochila', () => {
  const m = missaoBase();
  const p = R.planoDaEntrega(m.etapas.entrega, { madeira: 1 });
  assert.deepEqual(p.daBolsa, [{ itemId: 'madeira', qtd: 1 }]); assert.deepEqual(p.daMochila, [{ itemId: 'madeira', qtd: 1 }]);
});
teste('votação: maioria, empate com dono, prazo', () => {
  assert.deepEqual(R.apurarDecisao(2, { a: 0, b: 0, c: 1 }, ['a', 'b', 'c'], 'a', false), { opcao: 0, como: 'maioria' });
  assert.equal(R.apurarDecisao(2, { a: 0, b: 1 }, ['a', 'b', 'c'], 'a', false), null, 'falta votar');
  assert.deepEqual(R.apurarDecisao(2, { a: 1, b: 0 }, ['a', 'b'], 'a', false), { opcao: 1, como: 'dono' });
  assert.deepEqual(R.apurarDecisao(2, { b: 1 }, ['a', 'b', 'c'], 'a', true), { opcao: 1, como: 'maisVotada' });
});
teste('votação fecha por prazo com os votos que houver', () => {
  const m = missaoBase();
  let e = { ...R.comecar(m, 1, 0, 'u1').estado, etapa: 'escolha' };
  const v = R.aoVotar(m, e, 'u1', 1, ['u1', 'u2', 'u3'], 0);
  assert.ok(v.ok); e = v.transicao.estado;
  assert.equal(R.fecharDecisaoPorPrazo(m, e, ['u1', 'u2', 'u3'], 1000), null, 'ainda no prazo');
  const t = R.fecharDecisaoPorPrazo(m, e, ['u1', 'u2', 'u3'], e.prazoAte + 1);
  assert.ok(tem(t.efeitos, 'CONCLUIR'));
});
teste('conversa com objetivo: cumpre, esgota e viola', () => {
  const m = missaoBase();
  m.etapas.conversa = { tipo: 'CONVERSA', local: { modo: 'FIXO', channelId: CANAL }, modo: 'objetivo', falas: 0, npcs: [{ personaId: 'guarda', desafio: { criterio: 'convencer o guarda', palavras: ['desculp'], palavrasProibidas: ['mato'], tentativas: 2, aoEsgotar: 'passa', aoViolar: 'tentativa', dica: 'Ele gosta de educação.', dicaApos: 1 } }], proxima: 'viagem' };
  const chave = R.chaveDoNpc('guarda');
  const inicio = { ...R.comecar(m, 1, 0).estado, etapa: 'conversa', activeNpc: chave };
  const ab = R.aoFalar(m, inicio, chave, 0, { abertura: true });
  assert.equal(ab.transicao.estado.etapa, 'conversa');
  const cumpre = R.aoFalar(m, inicio, chave, 0, { veredito: { cumpriu: true, violouProibido: false } });
  assert.equal(cumpre.transicao.estado.etapa, 'viagem');
  const violaECumpre = R.aoFalar(m, inicio, chave, 0, { veredito: { cumpriu: true, violouProibido: true } });
  assert.equal(violaECumpre.transicao.estado.etapa, 'conversa', 'violar vence cumprir');
  const t1 = R.aoFalar(m, inicio, chave, 0, { veredito: { cumpriu: false } });
  assert.equal(t1.transicao.estado.etapa, 'conversa'); assert.ok(t1.plano.dica, 'a dica sai na 1ª tentativa');
  const t2 = R.aoFalar(m, t1.transicao.estado, chave, 0, { veredito: { cumpriu: false } });
  assert.equal(t2.transicao.estado.etapa, 'viagem', 'esgotou: passa');
  const semVeredito = R.aoFalar(m, inicio, chave, 0, {});
  assert.equal(semVeredito.transicao.estado.etapa, 'conversa', 'sem veredito nunca passa');
});
teste('"ouvir": cada NPC precisa falar', () => {
  const m = missaoBase();
  m.etapas.conversa = { tipo: 'CONVERSA', local: { modo: 'FIXO', channelId: CANAL }, modo: 'ouvir', falas: 1, npcs: [{ personaId: 'velho' }, { personaId: 'guarda' }], proxima: 'viagem' };
  let e = { ...R.comecar(m, 1, 0).estado, etapa: 'conversa' };
  e = R.abrirConversa(m, e, R.chaveDoNpc('velho'), CANAL).estado;
  let f = R.aoFalar(m, e, R.chaveDoNpc('velho'), 0); e = f.transicao.estado;
  assert.equal(e.etapa, 'conversa'); assert.deepEqual(e.ouvidos, ['velho']);
  e = R.abrirConversa(m, e, R.chaveDoNpc('guarda'), CANAL).estado;
  f = R.aoFalar(m, e, R.chaveDoNpc('guarda'), 0);
  assert.equal(f.transicao.estado.etapa, 'viagem');
});
teste('estado antigo é lido sem perder nada e sem campo desconhecido', () => {
  const e = lerEstado({ versao: 2, etapa: 'x', lixo: 1 });
  assert.equal(e.etapa, 'x'); assert.deepEqual(e.bolsa, {}); assert.equal(e.lixo, undefined);
});

console.log('IA sem chave');
teste('raiz casa com terminação livre e sem acento', () => {
  assert.ok(regexDaRaiz('procur').test('eu procurei a chave'));
  assert.ok(regexDaRaiz('machuc').test('ele se machuquei'));
  assert.ok(!regexDaRaiz('procur').test('improcurado'));
});
teste('juiz por palavras: proibida vence', () => {
  const d = { palavras: ['desculp'], palavrasProibidas: ['mato'] };
  assert.equal(julgarPorPalavras(d, 'Peço desculpas!').cumpriu, true);
  const v = julgarPorPalavras(d, 'desculpa, mas eu te mato');
  assert.equal(v.violouProibido, true);
});
teste('veredito ilegível NÃO cumpre; só true literal vale', () => {
  assert.equal(lerVeredito('claro, ele cumpriu!').cumpriu, false);
  assert.equal(lerVeredito('{"cumpriu":"true"}').cumpriu, false);
  assert.equal(lerVeredito('```json\n{"cumpriu":true,"violouProibido":false,"motivo":"ok"}\n```').cumpriu, true);
});
teste('corta na frase', () => {
  assert.equal(cortarNaFrase('Primeira frase. Segunda frase que passa do limite', 30), 'Primeira frase.');
  assert.equal(normalizarTexto('Ação!  Ótimo'), 'acao otimo');
});

console.log(`\n${ok} testes passaram${process.exitCode ? ' (com falhas acima)' : ''}.`);
