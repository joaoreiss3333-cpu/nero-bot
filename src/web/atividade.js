// Atividade do Discord (o treino de concentração): as rotas que a página em site/atividade usa.
// Dentro do Discord a página roda num iframe (<id do app>.discordsays.com) e não tem o cookie do site, então o login é pelo SDK:
// a página pede um `code` ao Discord, a gente troca por um token aqui (precisa do DISCORD_CLIENT_SECRET) e o token vai em cada chamada.
// Teste fora do Discord: com ATIVIDADE_DEV=1 no .env, abrir /?frame_id=dev&dev=<id do usuário> (nunca ligue isso no bot oficial).
const fs = require('fs');
const path = require('path');
const express = require('express');
const treino = require('../treino/concentracao');
const exame = require('../exame/atividade');

const ROOT = path.join(__dirname, '..', '..');
const clientId = () => process.env.DISCORD_CLIENT_ID || Buffer.from(process.env.DISCORD_TOKEN.split('.')[0], 'base64').toString();
const tokens = new Map(); // token do Discord -> { id, exp }

function userFrom(req) {
  if (process.env.ATIVIDADE_DEV === '1' && req.headers['x-dev-user']) return { id: String(req.headers['x-dev-user']) };
  const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
  const found = tokens.get(token);
  return found && found.exp > Date.now() ? found : null;
}

function mount(app, client) {
  treino.setClient(client);

  // A página inicial do iframe: o Discord abre a raiz do mapeamento com ?frame_id=..., e aí vem o jogo, não o site
  // Sem cache: o Discord guardava a página velha (treino) mesmo depois de a gente publicar a nova
  const noStore = (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); };
  app.use('/atividade', noStore);
  // A página sai com a versão dos arquivos no endereço (?v=hora da última mudança): arquivo novo = endereço novo, e o Discord baixa de novo
  const dir = path.join(ROOT, 'site', 'atividade');
  const stamp = () => Math.max(...['jogo.js', 'jogo.css', 'exame.js', 'exame.css', 'sdk.js', 'index.html'].map(f => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } })).toString(36);
  app.get('/', (req, res, next) => {
    if (!req.query.frame_id) return next();
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').replace(/\?v=\w+/g, `?v=${stamp()}`);
    res.set('Cache-Control', 'no-store').type('html').send(html);
  });

  app.use('/exame-img', express.static(path.join(ROOT, 'assets', 'exame'), { maxAge: '7d' })); // a arena e as peças da parede
  app.use('/exame-icones', express.static(path.join(ROOT, 'assets', 'emojis'), { maxAge: '7d' }));

  const api = express.Router();
  api.get('/config', (req, res) => res.json({ clientId: clientId() }));

  // Troca o `code` do SDK por um token e descobre quem é o jogador
  api.post('/token', async (req, res) => {
    try {
      if (!process.env.DISCORD_CLIENT_SECRET) return res.status(500).json({ error: 'Defina DISCORD_CLIENT_SECRET no .env.' });
      const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId(), client_secret: process.env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code: String(req.body?.code ?? '') }),
      });
      if (!tokenRes.ok) throw new Error(`token: ${tokenRes.status} ${await tokenRes.text()}`);
      const { access_token: token, expires_in: seconds } = await tokenRes.json();
      const userRes = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${token}` } });
      if (!userRes.ok) throw new Error(`usuário: ${userRes.status}`);
      const user = await userRes.json();
      tokens.set(token, { id: user.id, exp: Date.now() + Math.min(seconds ?? 3600, 6 * 3600) * 1000 });
      res.json({ access_token: token });
    } catch (err) {
      console.error('[atividade] login:', err.message);
      res.status(500).json({ error: 'Não foi possível entrar com o Discord.' });
    }
  });

  // O retrato dos candidatos do exame (a página não pode buscar direto no Discord): só de quem está num exame
  const avatars = new Map();
  api.get('/exame/avatar/:id', async (req, res) => {
    const url = exame.avatarOf(String(req.params.id));
    if (!url) return res.status(404).end();
    try {
      if (!avatars.has(url)) avatars.set(url, require('../combat/image').loadAvatar(url, { square: true }).then(c => c?.toBuffer('image/png') ?? null));
      const buf = await avatars.get(url);
      if (!buf) return res.status(404).end();
      res.set('Cache-Control', 'public, max-age=3600').type('png').send(buf);
    } catch { res.status(404).end(); }
  });

  api.use((req, res, next) => {
    req.activityUser = userFrom(req);
    if (!req.activityUser) return res.status(401).json({ error: 'Sessão da Atividade inválida. Feche e abra de novo.' });
    next();
  });
  // Qual tela abrir: o exame (se a pessoa é candidata de um exame em andamento) ou o treino de concentração
  const lastModo = new Map();
  api.get('/modo', (req, res) => {
    const modo = exame.sessionOf(req.activityUser.id) ? 'exame' : 'treino';
    if (lastModo.get(req.activityUser.id) !== modo) { lastModo.set(req.activityUser.id, modo); console.log(`[atividade] ${req.activityUser.id}: modo ${modo}`); } // só quando muda (a página consulta de 3 em 3 s)
    res.json({ modo });
  });
  api.get('/exame/estado', (req, res) => {
    const view = exame.estado(req.activityUser.id);
    return view ? res.json(view) : res.status(404).json({ error: 'Você não está num exame agora.' });
  });
  api.post('/exame/acao', (req, res) => {
    const r = exame.acao(req.activityUser.id, req.body ?? {});
    return r.error ? res.status(400).json(r) : res.json(r.view);
  });
  api.get('/concentracao/status', (req, res) => res.json(treino.status(req.activityUser.id)));
  api.post('/concentracao/iniciar', (req, res) => {
    const r = treino.iniciar(req.activityUser.id, req.body?.canal);
    return r.error ? res.status(400).json(r) : res.json(r.state);
  });
  api.get('/concentracao/estado', (req, res) => {
    const state = treino.estado(req.activityUser.id, String(req.query.sessao ?? ''));
    return state ? res.json(state) : res.status(404).json({ error: 'Esse treino não existe mais.' });
  });
  api.post('/concentracao/clique', (req, res) => {
    const { sessao, onda, orbe } = req.body ?? {};
    const state = treino.clique(req.activityUser.id, String(sessao ?? ''), onda, orbe);
    return state ? res.json(state) : res.status(404).json({ error: 'Esse treino não existe mais.' });
  });
  app.use('/api/atividade', api);
}

module.exports = { mount };
