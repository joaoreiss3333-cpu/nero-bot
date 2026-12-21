// Atividade do Discord (o treino de concentração): as rotas que a página em site/atividade usa.
// Dentro do Discord a página roda num iframe (<id do app>.discordsays.com) e não tem o cookie do site, então o login é pelo SDK:
// a página pede um `code` ao Discord, a gente troca por um token aqui (precisa do DISCORD_CLIENT_SECRET) e o token vai em cada chamada.
// Teste fora do Discord: com ATIVIDADE_DEV=1 no .env, abrir /?frame_id=dev&dev=<id do usuário> (nunca ligue isso no bot oficial).
const path = require('path');
const express = require('express');
const treino = require('../treino/concentracao');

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
  app.get('/', (req, res, next) => (req.query.frame_id ? res.sendFile(path.join(ROOT, 'site', 'atividade', 'index.html')) : next()));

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

  api.use((req, res, next) => {
    req.activityUser = userFrom(req);
    if (!req.activityUser) return res.status(401).json({ error: 'Sessão da Atividade inválida. Feche e abra de novo.' });
    next();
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
