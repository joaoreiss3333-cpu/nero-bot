// Estrelas dos Esquadrões: dados guardados em data/meritos.json.
// O placar nunca é guardado à parte: ele é sempre a soma dos registros (entries). Assim o ranking não tem como ficar
// diferente do histórico, e nada se perde se o bot reiniciar. Registros nunca são apagados: uma correção é um registro
// novo que aponta para o original.
const fs = require('fs');
const path = require('path');

// MERITOS_FILE só existe para os testes usarem um arquivo à parte
const FILE = process.env.MERITOS_FILE || path.join(__dirname, '..', '..', 'data', 'meritos.json');

// Os 9 esquadrões do servidor. O cargo de cada um é ligado pela staff no /estrelas configurar esquadrao.
const SQUADS = [
  { id: 'touros_negros', name: 'Touros Negros' },
  { id: 'alvorecer_dourado', name: 'Alvorecer Dourado' },
  { id: 'aguias_de_prata', name: 'Águias de Prata' },
  { id: 'reis_leoes_carmesins', name: 'Reis Leões Carmesins' },
  { id: 'rosa_azul', name: 'Rosa Azul' },
  { id: 'louva_a_deus_verdes', name: 'Louva-a-Deus Verdes' },
  { id: 'orcas_purpuras', name: 'Orcas Púrpuras' },
  { id: 'cervo_ciano', name: 'Cervo Ciano' },
  { id: 'pavoes_coral', name: 'Pavões Coral' },
];

// Valores de referência; a staff muda no /estrelas configurar valor. min = max quer dizer valor fixo.
const ACTIVITIES = [
  { id: 'missao_facil', name: 'Missão fácil', min: 3, max: 3 },
  { id: 'missao_media', name: 'Missão média', min: 6, max: 6 },
  { id: 'missao_dificil', name: 'Missão difícil', min: 10, max: 10 },
  { id: 'missao_especial', name: 'Missão especial', min: 15, max: 15 },
  { id: 'evento_participacao', name: 'Participação em evento oficial', min: 3, max: 5 },
  { id: 'evento_objetivo', name: 'Conclusão de objetivo de evento', min: 5, max: 10 },
  { id: 'feito_extraordinario', name: 'Feito extraordinário', min: 10, max: 15 },
];

const MAX_AMOUNT = 100; // teto de um único registro, contra erro de digitação

const empty = () => ({ version: 1, config: { staffRoleId: null, rewardTitle: null, values: {}, squads: {} }, seasons: [], entries: [], nextEntryId: 1,
  personal: [], nextPersonalId: 1, titles: { grao: [], reiMago: null } });

let data = empty();
let broken = false; // arquivo existe mas não deu para ler: nada é gravado, para não apagar o que está lá
try {
  data = { ...empty(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
  data.config = { ...empty().config, ...data.config };
} catch (err) {
  if (err.code !== 'ENOENT') {
    broken = true;
    console.error('[estrelas] Não foi possível ler data/meritos.json; o sistema fica só leitura até corrigir:', err.message);
  }
}

function save() {
  if (broken) throw new Error('data/meritos.json está corrompido; nada foi gravado.');
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(data, null, 2));
  fs.renameSync(`${FILE}.tmp`, FILE);
}

// ---------- Configuração ----------
const getSquad = id => SQUADS.find(s => s.id === id) ?? null;
const squadConfig = id => data.config.squads[id] ?? {};
const config = () => data.config;

function activity(id) {
  const base = ACTIVITIES.find(a => a.id === id);
  if (!base) return null;
  return { ...base, ...data.config.values[id] };
}
const activities = () => ACTIVITIES.map(a => activity(a.id));

function setSquadRoles(squadId, { roleId, captainRoleId, viceRoleId }) {
  const cur = squadConfig(squadId);
  data.config.squads[squadId] = {
    roleId: roleId === undefined ? cur.roleId ?? null : roleId,
    captainRoleId: captainRoleId === undefined ? cur.captainRoleId ?? null : captainRoleId,
    viceRoleId: viceRoleId === undefined ? cur.viceRoleId ?? null : viceRoleId,
  };
  save();
}

function setActivityValue(id, min, max) {
  data.config.values[id] = { min, max };
  save();
}

function setStaffRole(roleId) { data.config.staffRoleId = roleId; save(); }
function setRewardTitle(text) { data.config.rewardTitle = text; save(); }

// ---------- Temporadas ----------
const activeSeason = () => data.seasons.find(s => !s.end) ?? null;
const seasons = () => [...data.seasons].reverse(); // mais recente primeiro
const getSeason = id => data.seasons.find(s => s.id === id) ?? null;

// Pontos por esquadrão: de uma temporada (seasonId) ou de toda a história (seasonId = null)
function totals(seasonId = null) {
  const sum = Object.fromEntries(SQUADS.map(s => [s.id, 0]));
  for (const e of data.entries) {
    if (seasonId !== null && e.season !== seasonId) continue;
    if (e.squad in sum) sum[e.squad] += e.amount;
  }
  return sum;
}

// Classificação: mais estrelas primeiro; empate desempata pelo histórico e depois pelo nome
function standings(seasonId = null) {
  const pts = totals(seasonId);
  const all = totals(null);
  const list = SQUADS.map(s => ({ squad: s.id, name: s.name, points: pts[s.id], historic: all[s.id] }))
    .sort((a, b) => b.points - a.points || b.historic - a.historic || a.name.localeCompare(b.name, 'pt'));
  // Posição com empate: quem tem os mesmos pontos divide a posição
  list.forEach((row, i) => { row.pos = i > 0 && list[i - 1].points === row.points ? list[i - 1].pos : i + 1; });
  return list;
}

function startSeason(name, by) {
  if (activeSeason()) return { error: 'Já existe uma temporada ativa. Encerre-a antes de iniciar outra.' };
  const id = (data.seasons.at(-1)?.id ?? 0) + 1;
  const season = { id, name, start: new Date().toISOString(), end: null, startedBy: by, final: null, winners: [] };
  data.seasons.push(season);
  save();
  return { season };
}

function endSeason(by) {
  const season = activeSeason();
  if (!season) return { error: 'Não há temporada ativa.' };
  const final = standings(season.id).map(({ squad, points, pos }) => ({ squad, points, pos }));
  season.end = new Date().toISOString();
  season.endedBy = by;
  season.final = final;
  // Vencedor: quem ficou em 1º com pontos acima de zero (empate em 1º registra todos)
  season.winners = final.filter(r => r.pos === 1 && r.points > 0).map(r => r.squad);
  save();
  return { season };
}

// ---------- Registros ----------
const getEntry = id => data.entries.find(e => e.id === id) ?? null;
const correctionOf = id => data.entries.find(e => e.corrects === id) ?? null;

// Registros do mais novo para o mais antigo, com filtros opcionais
function entries({ squad = null, season = null } = {}) {
  return data.entries.filter(e => (!squad || e.squad === squad) && (season === null || e.season === season)).reverse();
}

// Confere tudo sem gravar; devolve { error } ou o registro pronto. Chamado de novo na confirmação, porque algo pode ter
// mudado entre o pedido e o clique (outra pessoa deu o mesmo mérito, a temporada acabou...).
function validate(req) {
  const season = activeSeason();
  if (!season) return { error: 'Não há temporada ativa. Inicie uma com `/estrelas temporada iniciar`.' };
  if (!getSquad(req.squad)) return { error: 'Esquadrão desconhecido.' };
  const reason = req.reason?.trim();
  if (!reason || reason.length < 5) return { error: 'A justificativa é obrigatória (pelo menos 5 letras).' };

  if (req.op === 'adicionar') {
    const act = req.activity ? activity(req.activity) : null;
    if (req.activity && !act) return { error: 'Atividade desconhecida.' };
    let amount = req.amount;
    if (act) {
      if (amount == null) {
        if (act.min !== act.max) return { error: `${act.name} vale de ${act.min} a ${act.max} estrelas: informe a \`quantidade\`.` };
        amount = act.min;
      }
      if (amount < act.min || amount > act.max) return { error: `${act.name} vale ${act.min === act.max ? act.min : `de ${act.min} a ${act.max}`} estrelas.` };
    }
    if (amount == null) return { error: 'Informe a `quantidade` ou escolha uma `atividade`.' };
    if (amount < 1 || amount > MAX_AMOUNT) return { error: `A quantidade precisa ficar entre 1 e ${MAX_AMOUNT}.` };
    const code = req.code?.trim().toLowerCase() || null;
    if (code) {
      const dup = data.entries.find(e => e.op === 'adicionar' && e.code === code && e.squad === req.squad && !correctionOf(e.id));
      if (dup) return { error: `Esse código (\`${code}\`) já deu estrelas a esse esquadrão no registro #${dup.id}. Para dar de novo, corrija o registro antigo primeiro.` };
    }
    return { entry: { op: 'adicionar', squad: req.squad, season: season.id, amount, activity: act?.id ?? null, code, reason, participants: req.participants ?? [] } };
  }

  if (req.op === 'remover') {
    let amount = req.amount;
    let corrects = null;
    if (req.corrects != null) {
      const orig = getEntry(req.corrects);
      if (!orig) return { error: `O registro #${req.corrects} não existe.` };
      if (orig.op !== 'adicionar') return { error: 'Só dá para corrigir um registro de estrelas adicionadas.' };
      if (orig.squad !== req.squad) return { error: `O registro #${orig.id} é de outro esquadrão (${getSquad(orig.squad).name}).` };
      if (orig.season !== season.id) return { error: `O registro #${orig.id} é de uma temporada já encerrada; o resultado dela fica como foi.` };
      const prev = correctionOf(orig.id);
      if (prev) return { error: `O registro #${orig.id} já foi corrigido no registro #${prev.id}.` };
      amount ??= orig.amount;
      if (amount > orig.amount) return { error: `A correção não pode tirar mais que as ${orig.amount} estrelas do registro #${orig.id}.` };
      corrects = orig.id;
    }
    if (amount == null) return { error: 'Informe a `quantidade` a remover.' };
    if (amount < 1 || amount > MAX_AMOUNT) return { error: `A quantidade precisa ficar entre 1 e ${MAX_AMOUNT}.` };
    return { entry: { op: corrects ? 'correcao' : 'remover', squad: req.squad, season: season.id, amount: -amount, activity: null, code: null, reason, participants: [], corrects } };
  }
  return { error: 'Operação desconhecida.' };
}

function record(req, by) {
  const res = validate(req);
  if (res.error) return res;
  const entry = { id: data.nextEntryId++, ...res.entry, by, at: new Date().toISOString() };
  data.entries.push(entry);
  try {
    save();
  } catch (err) {
    data.entries.pop(); // não gravou: desfaz na memória também
    data.nextEntryId--;
    return { error: `Não foi possível salvar: ${err.message}` };
  }
  return { entry };
}

// ---------- Estrelas pessoais (a carreira de cada Cavaleiro Mágico: ranks.js) ----------
// Independem de temporada e nunca zeram. Registro: { id, user, amount, code, reason, squad, by, at }; o total é a soma.
const personalStars = userId => data.personal.reduce((n, e) => (e.user === userId ? n + e.amount : n), 0);
const personalEntries = userId => data.personal.filter(e => e.user === userId).reverse(); // mais novo primeiro
const MAX_PERSONAL = 1000; // teto de um único registro da staff

// `code` (ex.: missao-<id>): a mesma missão não paga a mesma pessoa duas vezes. Devolve { entry }, { duplicate } ou { error }.
function recordPersonal({ user, amount, code = null, reason, squad = null }, by) {
  if (!Number.isInteger(amount) || !amount || Math.abs(amount) > MAX_PERSONAL) return { error: `A quantidade precisa ficar entre 1 e ${MAX_PERSONAL}.` };
  if (code && data.personal.some(e => e.user === user && e.code === code)) return { duplicate: true };
  if (personalStars(user) + amount < 0) return { error: `Essa pessoa só tem ${personalStars(user)} estrela(s).` };
  const entry = { id: data.nextPersonalId++, user, amount, code, reason, squad, by, at: new Date().toISOString() };
  data.personal.push(entry);
  try {
    save();
  } catch (err) {
    data.personal.pop();
    data.nextPersonalId--;
    return { error: `Não foi possível salvar: ${err.message}` };
  }
  return { entry };
}

// Títulos dados pela staff: 'grao' (vários), 'rei_mago' (um só no reino) ou null
const titleOf = userId => (data.titles.reiMago === userId ? 'rei_mago' : data.titles.grao.includes(userId) ? 'grao' : null);
const reiMago = () => data.titles.reiMago;
// Virar Rei Mago não apaga o título de Grão: quem deixa o cargo volta a ser o que era. null tira os dois.
function setTitle(userId, title) {
  if (title !== 'rei_mago' && data.titles.reiMago === userId) data.titles.reiMago = null;
  if (title === 'rei_mago') data.titles.reiMago = userId;
  if (title === 'grao' && !data.titles.grao.includes(userId)) data.titles.grao.push(userId);
  if (title === null) data.titles.grao = data.titles.grao.filter(id => id !== userId);
  save();
}

module.exports = {
  personalStars, personalEntries, recordPersonal, titleOf, reiMago, setTitle, MAX_PERSONAL,
  SQUADS, ACTIVITIES, MAX_AMOUNT, FILE,
  getSquad, squadConfig, config, activity, activities,
  setSquadRoles, setActivityValue, setStaffRole, setRewardTitle,
  activeSeason, seasons, getSeason, totals, standings, startSeason, endSeason,
  getEntry, correctionOf, entries, validate, record,
};
