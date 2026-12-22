// Teste das estrelas do esquadrão pagas pelas missões, com Discord de mentira e arquivos temporários (não toca em data/).
// Rodar: node ferramentas/teste-estrelas-missao.js
const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'estrelas-'));
process.env.MISSOES_ARQUIVO = path.join(tmp, 'missoes.json');
process.env.MERITOS_FILE = path.join(tmp, 'meritos.json');

const { newProfile } = require('../src/combat/progression');
const fichas = {};
const getProfile = id => (fichas[id] ??= { ...newProfile(), name: `Jogador ${id.slice(-1)}`, money: 0 });
const alvo = require.resolve('../src/combat/profiles');
require.cache[alvo] = { id: alvo, filename: alvo, loaded: true, exports: { getProfile, allProfiles: () => fichas, save: () => {}, ensureProfile: getProfile } };

const store = require('../src/missions/store');
const meritos = require('../src/merits/store');
const runtime = require('../src/missions/runtime');
const { lerMissao } = require('../src/missions/validador');

const enviadas = [];
const cliente = { user: { id: '999' }, channels: { fetch: async () => ({ send: async p => { enviadas.push(JSON.stringify(p)); return { id: 'm' }; } }) } };
const pessoa = (id, cargo) => ({
  user: { id }, channelId: '111111111111111111', client: cliente, member: { roles: { cache: new Map(cargo ? [[cargo, {}]] : []) } },
  deferReply: async () => {}, editReply: async () => {}, reply: async p => { throw new Error(JSON.stringify(p)); },
});
const missao = (rank, estrelas, extra = {}) => ({
  meta: { nome: 'Ronda da vila', descricao: 'Uma ronda simples pela vila.', categoria: 'HISTORIA', rank, ...extra },
  inicio: 'a', etapas: { a: { tipo: 'NARRACAO', titulo: 'Ronda', texto: 'Tudo calmo.', proxima: 'CONCLUIR' } },
  recompensa: { xp: 0, moeda: 0, itens: [], ...(estrelas === undefined ? {} : { estrelas }) },
});
const publicar = (id, json) => {
  const r = store.salvarRascunho(id, json, { autor: 'staff', criar: true });
  assert.ok(!r.erro, r.erro);
  const p = store.publicar(id, store.missao(id).draftUpdatedAt, 'staff');
  assert.ok(!p.erro, `${p.erro} ${p.erros}`);
};
const jogar = async (quem, id) => {
  enviadas.length = 0;
  await runtime.aceitar(quem, id);
  await new Promise(r => setTimeout(r, 1200));
  return enviadas.join('\n');
};
const pontos = () => meritos.totals()?.touros_negros ?? meritos.standings().find(s => s.id === 'touros_negros')?.points ?? 0;

(async () => {
  runtime.iniciar(cliente);
  const valida = (rank, n) => lerMissao(missao(rank, n), store.catalogo()).ok;
  assert.ok(valida('D') && valida('C') && valida('C', 6) && valida('S', 100), 'campo opcional, C para cima');
  assert.ok(!valida('D', 3) && !valida('C', 101) && !valida('C', -1) && !valida('C', 1.5), 'rank D e valores errados são recusados');

  meritos.setSquadRoles('touros_negros', { roleId: 'cargo1' });
  publicar('mis_c', missao('C', 6));
  publicar('mis_rep', missao('B', 4, { repetivel: { cooldownHoras: 0 } }));

  assert.match(await jogar(pessoa('900000000000000009', 'cargo1'), 'mis_c'), /não há temporada ativa/);
  meritos.startSeason('Teste', 'staff');
  assert.match(await jogar(pessoa('900000000000000001', 'cargo1'), 'mis_c'), /ganhou \*\*6\*\* estrelas/);
  assert.strictEqual(pontos(), 6);
  assert.match(await jogar(pessoa('900000000000000002', 'cargo1'), 'mis_c'), /já tinha ganhado/);
  assert.strictEqual(pontos(), 6, 'a mesma missão não paga o esquadrão duas vezes');
  assert.match(await jogar(pessoa('900000000000000003', null), 'mis_c'), /não está em um esquadrão/);
  await jogar(pessoa('900000000000000001', 'cargo1'), 'mis_rep');
  await jogar(pessoa('900000000000000001', 'cargo1'), 'mis_rep');
  assert.strictEqual(pontos(), 14, 'a repetível paga a cada conclusão');
  await runtime.pagarPendentes?.();
  assert.strictEqual(pontos(), 14, 'reiniciar não paga de novo');
  console.log('estrelas nas missões: tudo certo');
  process.exit();
})().catch(e => { console.error(e); process.exit(1); });
