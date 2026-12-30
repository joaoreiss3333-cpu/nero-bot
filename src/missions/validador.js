// Lê e valida uma missão (o JSON do Estúdio). Devolve TODOS os erros de uma vez, cada um começando com `Etapa "<id>": `
// (o editor do site acende o cartão da etapa pelo prefixo; erro sem prefixo vai para "geral").
// Puro: o que depende do jogo (itens, NPCs, inimigos) entra por `catalogo`.
//
// catalogo = { persona(id) -> bool, item(id) -> item | null, inimigo(id) -> bool }
const T = require('./tipos');
const Origem = require('./origem');
const { getGrimoire } = require('../combat/grimoires');
const { spellsFor } = require('../dungeon/spells');
const especial = require('./especial');
const { MAX_AMOUNT } = require('../merits/store');

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v.trim() : '');
const int = v => (Number.isInteger(v) ? v : null);
const entre = (n, [min, max]) => typeof n === 'number' && n >= min && n <= max;
const CANAL = /^\d{15,25}$/;

// Destinos de uma etapa (para o grafo)
function saidasDa(etapa) {
  const out = [];
  if (typeof etapa.proxima === 'string') out.push(etapa.proxima);
  if (typeof etapa.falha === 'string') out.push(etapa.falha);
  if (Array.isArray(etapa.opcoes)) for (const o of etapa.opcoes) if (typeof o?.destino === 'string') out.push(o.destino);
  if (Array.isArray(etapa.npcs)) for (const n of etapa.npcs) if (typeof n?.desafio?.combate === 'string') out.push(n.desafio.combate);
  return out;
}

function lerLocal(local, erro, { exigeCanal = false } = {}) {
  if (!isObj(local)) return erro('"local" falta.');
  if (local.modo === 'QUALQUER') return exigeCanal ? erro('o local precisa ser um canal específico (modo "FIXO").') : undefined;
  if (local.modo !== 'FIXO') return erro('"local.modo" deve ser "FIXO" (um canal) ou "QUALQUER".');
  if (!CANAL.test(str(local.channelId))) erro('"local.channelId" deve ser o ID de um canal do Discord.');
}

function lerItens(itens, erro, cat, min = 1) {
  if (!Array.isArray(itens) || itens.length < min || itens.length > T.LIMITES.itens[1]) return erro(`"itens" deve ter de ${min} a ${T.LIMITES.itens[1]} itens.`);
  for (const i of itens) {
    if (!isObj(i) || !cat.item(str(i.itemId))) erro(`o item "${str(i?.itemId)}" não existe.`);
    else if (!Number.isInteger(i.qtd) || i.qtd < 1 || i.qtd > 99) erro(`quantidade inválida para "${i.itemId}" (1 a 99).`);
  }
}

function lerDesafio(d, nome, erro, avisos) {
  if (!isObj(d)) return erro(`${nome}: a conversa com objetivo precisa de "desafio".`);
  if (str(d.criterio).length < 5) erro(`${nome}: "desafio.criterio" precisa dizer o que o jogador deve fazer.`);
  if (!Array.isArray(d.palavras)) erro(`${nome}: "desafio.palavras" deve ser uma lista de raízes (usadas quando a IA está desligada).`);
  if (!Array.isArray(d.palavrasProibidas)) erro(`${nome}: "desafio.palavrasProibidas" deve ser uma lista (pode ser vazia).`);
  if (!entre(d.tentativas, T.LIMITES.tentativas)) erro(`${nome}: "desafio.tentativas" deve ir de ${T.LIMITES.tentativas.join(' a ')}.`);
  if (!['falha', 'passa'].includes(d.aoEsgotar)) erro(`${nome}: "desafio.aoEsgotar" deve ser "falha" ou "passa".`);
  if (!['falha', 'tentativa', 'combate'].includes(d.aoViolar)) erro(`${nome}: "desafio.aoViolar" deve ser "falha", "tentativa" ou "combate".`);
  if (d.aoViolar === 'combate' && !str(d.combate)) erro(`${nome}: "aoViolar: combate" precisa de "desafio.combate" (o id de uma etapa COMBATE).`);
  if (d.dica && !entre(d.dicaApos, [1, 4])) erro(`${nome}: com "dica", "dicaApos" deve ir de 1 a 4.`);
  // Sem IA a conversa tem de poder andar: ou raízes, ou "passa" ao esgotar
  if (d.aoEsgotar !== 'passa' && !(d.palavras?.length)) erro(`${nome}: sem IA, a conversa só anda com "palavras" ou "aoEsgotar": "passa".`);
  if (d.aoEsgotar === 'falha') avisos.push(`${nome}: "aoEsgotar": "falha" faz a conversa falhar a missão. O recomendado é "passa".`);
  if (d.aoViolar === 'falha') avisos.push(`${nome}: "aoViolar": "falha" faz a conversa falhar a missão. O recomendado é "tentativa".`);
  if (isObj(d.reservas)) {
    for (const [k, f] of Object.entries(d.reservas)) {
      if (!T.DESFECHOS_DA_FALA.includes(k)) erro(`${nome}: reserva "${k}" desconhecida (use ${T.DESFECHOS_DA_FALA.join(', ')}).`);
      else if (!isObj(f) || str(f.fala).length < 3) erro(`${nome}: a reserva "${k}" precisa de "fala".`);
    }
  }
}

function lerEtapa(id, e, cat, ctx) {
  const E = msg => ctx.erros.push(`Etapa "${id}": ${msg}`);
  const A = msg => ctx.avisos.push(`Etapa "${id}": ${msg}`);
  if (!isObj(e)) return E('deve ser um objeto.');
  if (!T.TIPOS_DE_ETAPA.includes(e.tipo)) return E(`tipo "${e.tipo}" desconhecido (use ${T.TIPOS_DE_ETAPA.join(', ')}).`);
  if (e.objetivo !== undefined && (typeof e.objetivo !== 'string' || e.objetivo.length > 200)) E('"objetivo" deve ser um texto de até 200 letras.');
  if (e.tipo !== 'DECISAO' && e.tipo !== 'NARRACAO' && e.proxima === undefined) E('falta "proxima".');
  if (e.tipo === 'NARRACAO' && e.proxima === undefined) E('falta "proxima".');

  switch (e.tipo) {
    case 'NARRACAO':
      if (!entre(str(e.texto).length, T.LIMITES.texto)) E(`"texto" deve ter de ${T.LIMITES.texto.join(' a ')} letras.`);
      if (e.itens !== undefined) { lerItens(e.itens, E, cat); for (const i of e.itens ?? []) ctx.dados.push({ itemId: i?.itemId, qtd: i?.qtd }); }
      break;
    case 'CONVERSA': {
      lerLocal(e.local, E);
      if (!['livre', 'ouvir', 'objetivo'].includes(e.modo)) { E('"modo" deve ser "livre", "ouvir" ou "objetivo".'); break; }
      if (!Array.isArray(e.npcs) || !entre(e.npcs.length, T.LIMITES.npcs)) { E(`"npcs" deve ter de ${T.LIMITES.npcs.join(' a ')} NPCs.`); break; }
      const vistos = new Set();
      e.npcs.forEach((n, i) => {
        const p = str(n?.personaId);
        if (!p || !cat.persona(p)) E(`o NPC "${p}" não existe (aba NPCs).`);
        if (vistos.has(p)) E(`o NPC "${p}" aparece duas vezes.`);
        vistos.add(p);
        if (e.modo === 'objetivo') lerDesafio(n?.desafio, `NPC ${p || i + 1}`, E, { push: A });
      });
      if (e.modo === 'objetivo') {
        if (e.falas !== 0 && e.falas !== undefined) E('no modo "objetivo", "falas" deve ser 0.');
        if (e.exige !== undefined && !['todos', 'qualquer'].includes(e.exige)) E('"exige" deve ser "todos" ou "qualquer".');
        const total = e.npcs.reduce((s, n) => s + (n?.desafio?.tentativas ?? 0), 0);
        if (total > T.LIMITES.mensagensPorEtapa) A(`a conversa pode pedir até ${total} mensagens do jogador (o recomendado é no máximo ${T.LIMITES.mensagensPorEtapa}).`);
      } else {
        if (!Number.isInteger(e.falas) || !entre(e.falas, T.LIMITES.falas)) E(`"falas" deve ser um NÚMERO de ${T.LIMITES.falas.join(' a ')} (a quantidade de trocas), não uma lista.`);
        else if (e.falas > T.LIMITES.mensagensPorEtapa) A('conversa longa: prefira até 6 trocas.');
      }
      break;
    }
    case 'IR_ATE': {
      if (!Array.isArray(e.destinos) || !entre(e.destinos.length, T.LIMITES.destinos)) { E(`"destinos" deve ter de ${T.LIMITES.destinos.join(' a ')} lugares.`); break; }
      e.destinos.forEach((d, i) => lerLocal(d?.local, m => E(`destino ${i + 1}: ${m}`), { exigeCanal: true }));
      if (!['livre', 'fixa'].includes(e.ordem)) E('"ordem" deve ser "livre" ou "fixa".');
      if (e.prazoMin !== undefined && !entre(e.prazoMin, T.LIMITES.prazoViagemMin)) E('"prazoMin" deve ir de 1 a 600 minutos.');
      if (e.falha !== undefined && e.prazoMin === undefined) E('"falha" só existe com "prazoMin" (a viagem só falha por prazo).');
      break;
    }
    case 'ENTREGA':
      lerLocal(e.local, E);
      lerItens(e.itens, E, cat);
      if (e.npc !== undefined && !cat.persona(str(e.npc?.personaId))) E(`o NPC "${str(e.npc?.personaId)}" não existe.`);
      ctx.pedidos.push({ id, itens: Array.isArray(e.itens) ? e.itens : [] });
      break;
    case 'COMBATE': {
      lerLocal(e.local, E, { exigeCanal: true });
      if (!Array.isArray(e.inimigos) || !entre(e.inimigos.length, T.LIMITES.inimigos)) { E(`"inimigos" deve ter de ${T.LIMITES.inimigos.join(' a ')} grupos.`); break; }
      let corpos = 0;
      for (const g of e.inimigos) {
        if (!cat.inimigo(str(g?.id))) E(`o inimigo "${str(g?.id)}" não existe (aba Inimigos).`);
        if (!Number.isInteger(g?.copias) || g.copias < 1 || g.copias > 8) E(`"copias" do inimigo "${str(g?.id)}" deve ir de 1 a 8.`);
        else corpos += g.copias;
      }
      if (corpos > T.LIMITES.corposMax) E(`no máximo ${T.LIMITES.corposMax} inimigos juntos (você pôs ${corpos}).`);
      if (e.texto !== undefined && str(e.texto).length > T.LIMITES.texto[1]) E('"texto" muito longo.');
      break;
    }
    case 'DECISAO': {
      lerLocal(e.local, E);
      if (!entre(str(e.texto).length, T.LIMITES.texto)) E(`"texto" deve ter de ${T.LIMITES.texto.join(' a ')} letras.`);
      if (!Array.isArray(e.opcoes) || !entre(e.opcoes.length, T.LIMITES.opcoes)) { E(`"opcoes" deve ter de ${T.LIMITES.opcoes.join(' a ')} opções.`); break; }
      if (!Number.isInteger(e.prazoMin) || !entre(e.prazoMin, T.LIMITES.prazoDecisaoMin)) E('"prazoMin" deve ir de 1 a 30.');
      if (e.npc !== undefined && !cat.persona(str(e.npc?.personaId))) E(`o NPC "${str(e.npc?.personaId)}" não existe.`);
      e.opcoes.forEach((o, i) => {
        const n = `opção ${i + 1}`;
        if (!entre(str(o?.rotulo).length, T.LIMITES.rotulo)) E(`${n}: "rotulo" deve ter de 1 a ${T.LIMITES.rotulo[1]} letras.`);
        if (typeof o?.destino !== 'string') E(`${n}: falta "destino".`);
        const c = o?.consequencia;
        if (c !== undefined) {
          if (!isObj(c)) E(`${n}: "consequencia" deve ser um objeto.`);
          else {
            for (const k of ['xpPct', 'moedaPct']) if (c[k] !== undefined && !entre(c[k], [-100, 100])) E(`${n}: "${k}" deve ir de -100 a 100.`);
            if (c.itens !== undefined) lerItens(c.itens, E, cat);
          }
        }
        if (o?.falaDoNpc !== undefined && !e.npc) E(`${n}: "falaDoNpc" precisa de "npc" na decisão.`);
      });
      break;
    }
  }
}

// Alcançáveis a partir de `inicio`; ciclos; algum caminho chega a CONCLUIR
function lerGrafo(m, ctx) {
  const ids = Object.keys(m.etapas);
  const saidas = Object.fromEntries(ids.map(id => [id, isObj(m.etapas[id]) ? saidasDa(m.etapas[id]) : []]));
  for (const id of ids) {
    for (const d of saidas[id]) if (d !== T.CONCLUIR && d !== T.FALHAR && !m.etapas[d]) ctx.erros.push(`Etapa "${id}": o destino "${d}" não existe.`);
  }
  if (!m.etapas[m.inicio]) return;
  const vistas = new Set();
  const visitar = id => { if (vistas.has(id) || !m.etapas[id]) return; vistas.add(id); saidas[id].forEach(visitar); };
  visitar(m.inicio);
  for (const id of ids) if (!vistas.has(id)) ctx.erros.push(`Etapa "${id}": nenhuma outra etapa leva até ela (ninguém chega aqui).`);
  // Ciclo (DFS com cor)
  const cor = {};
  let ciclo = null;
  const dfs = (id, rota) => {
    if (ciclo || !m.etapas[id]) return;
    if (cor[id] === 1) { ciclo = [...rota.slice(rota.indexOf(id)), id]; return; }
    if (cor[id] === 2) return;
    cor[id] = 1;
    for (const d of saidas[id]) dfs(d, [...rota, id]);
    cor[id] = 2;
  };
  dfs(m.inicio, []);
  if (ciclo) ctx.erros.push(`Etapa "${ciclo[0]}": a rota faz uma volta (${ciclo.join(' → ')}). Missão não pode ter ciclo.`);
  const chegaAoFim = id => { const memo = new Set(); const f = x => { if (x === T.CONCLUIR) return true; if (memo.has(x) || !m.etapas[x]) return false; memo.add(x); return saidas[x].some(f); }; return f(id); };
  if (!ciclo && !chegaAoFim(m.inicio)) ctx.erros.push('Nenhum caminho chega a "CONCLUIR": a missão não tem como ser completada.');
}

// Toda ENTREGA pede o que a rota deu antes (itens de NARRACAO/consequência) ou o que o jogador já tem (aviso)
function avisarEntregas(ctx) {
  for (const p of ctx.pedidos) {
    const faltando = p.itens.filter(i => !ctx.dados.some(d => d.itemId === i?.itemId && d.qtd >= i?.qtd));
    if (faltando.length) ctx.avisos.push(`Etapa "${p.id}": a entrega pede ${faltando.map(i => `${i.qtd}x ${i.itemId}`).join(', ')}, que nenhuma etapa dá. O jogador precisará ter na mochila.`);
  }
}

function lerMissao(raw, catalogo) {
  const ctx = { erros: [], avisos: [], pedidos: [], dados: [] };
  const cat = {
    persona: id => catalogo?.persona?.(id) ?? false,
    item: id => catalogo?.item?.(id) ?? null,
    inimigo: id => catalogo?.inimigo?.(id) ?? false,
  };
  if (!isObj(raw)) return { ok: false, erros: ['A missão deve ser um objeto.'], avisos: [], missao: null };
  const G = msg => ctx.erros.push(msg);

  const meta = raw.meta;
  if (!isObj(meta)) G('Falta o bloco "meta".');
  else {
    if (!entre(str(meta.nome).length, T.LIMITES.nome)) G(`meta.nome deve ter de ${T.LIMITES.nome.join(' a ')} letras.`);
    if (!entre(str(meta.descricao).length, T.LIMITES.descricao)) G(`meta.descricao deve ter de ${T.LIMITES.descricao.join(' a ')} letras (o que se sabe AO ACEITAR, nunca o final).`);
    if (!T.CATEGORIAS.includes(meta.categoria)) G(`meta.categoria deve ser ${T.CATEGORIAS.join(' ou ')}.`);
    if (!T.RANKS.includes(meta.rank)) G(`meta.rank deve ser ${T.RANKS.join(', ')}.`);
    for (const k of ['nivelMinimo', 'nivelMaximo']) if (meta[k] !== undefined && !(Number.isInteger(meta[k]) && meta[k] >= 1 && meta[k] <= 50)) G(`meta.${k} deve ir de 1 a 50.`);
    if (meta.nivelMinimo && meta.nivelMaximo && meta.nivelMinimo > meta.nivelMaximo) G('meta.nivelMinimo não pode ser maior que nivelMaximo.');
    if (meta.repetivel !== undefined && !(isObj(meta.repetivel) && Number.isInteger(meta.repetivel.cooldownHoras) && meta.repetivel.cooldownHoras >= 0)) G('meta.repetivel deve ser { "cooldownHoras": número }.');
    for (const e of Origem.validar(meta.origem, id => cat.persona(id))) G(e);
    if (meta.oferta !== undefined && str(meta.oferta).length > 600) G('meta.oferta: até 600 letras (o que o NPC diz ao oferecer a missão).');
  }
  if (!isObj(raw.etapas) || !Object.keys(raw.etapas).length) G('A missão precisa de pelo menos uma etapa.');
  else {
    for (const id of Object.keys(raw.etapas)) if (!T.ID_DE_ETAPA.test(id)) G(`Etapa "${id}": o id deve ter só letras minúsculas, números e _ (até 32).`);
    if (typeof raw.inicio !== 'string' || !raw.etapas[raw.inicio]) G('"inicio" deve ser o id de uma etapa existente.');
    for (const [id, e] of Object.entries(raw.etapas)) lerEtapa(id, e, cat, ctx);
    lerGrafo(raw, ctx);
    avisarEntregas(ctx);
    if (isObj(raw.etapas)) {
      // Descrição não pode entregar o final: só um lembrete quando a missão tem decisão
      const decisoes = Object.values(raw.etapas).filter(e => e?.tipo === 'DECISAO').length;
      if (decisoes && str(meta?.descricao).length > 400) ctx.avisos.push('A descrição está longa: lembre que ela é o que o jogador sabe AO ACEITAR.');
    }
  }
  const r = raw.recompensa;
  if (!isObj(r)) G('Falta o bloco "recompensa".');
  else {
    for (const k of ['xp', 'moeda']) {
      if (!Number.isInteger(r[k]) || r[k] < 0) G(`recompensa.${k} deve ser um número inteiro (0 ou mais).`);
      else if (r[k] > T.TETO[k]) G(`recompensa.${k} passa do teto (${T.TETO[k]}): confira se não sobrou um zero.`);
      else if (T.FAIXA_DO_RANK[meta?.rank] && r[k] > 0 && !entre(r[k], T.FAIXA_DO_RANK[meta.rank][k])) {
        ctx.avisos.push(`recompensa.${k} (${r[k]}) está fora da faixa provisória do rank ${meta.rank} (${T.FAIXA_DO_RANK[meta.rank][k].join(' a ')}).`);
      }
    }
    if (r.estrelas !== undefined) {
      if (!Number.isInteger(r.estrelas) || r.estrelas < 0 || r.estrelas > MAX_AMOUNT) G(`recompensa.estrelas deve ser um número inteiro de 0 a ${MAX_AMOUNT}.`);
      else if (r.estrelas && !T.RANKS_COM_ESTRELAS.includes(meta?.rank)) G('recompensa.estrelas: só missões de rank C para cima dão estrelas ao esquadrão.');
    }
    if (r.itens !== undefined) lerItens(r.itens, G, cat, 0);
  }
  if (ctx.erros.length) return { ok: false, erros: ctx.erros, avisos: ctx.avisos, missao: null };
  return { ok: true, erros: [], avisos: ctx.avisos, missao: raw };
}

// Persona (NPC que fala): os campos que a staff preenche. O prompt é montado pelo servidor (ia.js), nunca escrito à mão.
function lerPersona(p) {
  const erros = [];
  if (!isObj(p)) return { ok: false, erros: ['O NPC deve ser um objeto.'] };
  const nome = str(p.nome);
  if (!entre(nome.length, [2, 32]) || /[<>@#*_~`|\\:]/.test(nome)) erros.push('nome: de 2 a 32 letras, sem < > @ # * _ ~ ` | \\ :.');
  if (/discord|clyde/i.test(nome)) erros.push('nome: não pode ter "discord" nem "clyde" (o Discord recusa).');
  // Só o nome e o retrato são obrigatórios; o resto é opcional (a IA e a cena se viram com o que houver)
  if (str(p.titulo).length > 60) erros.push('titulo: até 60 letras.');
  if (str(p.personalidade).length > 700) erros.push('personalidade: até 700 letras.');
  if (str(p.jeitoDeFalar).length > 400) erros.push('jeitoDeFalar: até 400 letras.');
  if (str(p.oQueSabe).length > 1200) erros.push('oQueSabe: até 1200 letras.');
  if (str(p.nuncaRevela).length > 600) erros.push('nuncaRevela: até 600 letras.');
  if (p.reserva !== undefined && !Array.isArray(p.reserva)) erros.push('reserva deve ser uma lista de falas.');
  else if (Array.isArray(p.reserva)) p.reserva = p.reserva.filter(f => str(f?.fala) || str(f?.acao)); // linhas em branco saem
  if (Array.isArray(p.reserva) && p.reserva.length > 6) erros.push('reserva: no máximo 6 falas (usadas quando a IA está desligada).');
  else if (Array.isArray(p.reserva)) p.reserva.forEach((f, i) => {
    if (!entre(str(f?.fala).length, [3, 220])) erros.push(`reserva ${i + 1}: "fala" de 3 a 220 letras.`);
    if (str(f?.acao).length > 160) erros.push(`reserva ${i + 1}: "acao" até 160 letras.`);
  });
  if (!str(p.imagemUrl)) erros.push('imagemUrl: o retrato do NPC é obrigatório.');
  else if (!/^https?:\/\//.test(str(p.imagemUrl))) erros.push('imagemUrl deve começar com http:// ou https://');
  return { ok: !erros.length, erros };
}

// Inimigo da luta: nível e papel decidem a força (vida e dano pela régua do jogo), nunca números à mão.
const PAPEIS = ['combate', 'elite', 'boss'];
function lerInimigo(i) {
  const erros = [];
  if (!isObj(i)) return { ok: false, erros: ['O inimigo deve ser um objeto.'] };
  if (!entre(str(i.nome).length, [2, 40])) erros.push('nome: de 2 a 40 letras.');
  if (!(Number.isInteger(i.nivel) && i.nivel >= 1 && i.nivel <= 50)) erros.push('nivel: de 1 a 50.');
  if (!PAPEIS.includes(i.papel)) erros.push(`papel: ${PAPEIS.join(', ')}.`);
  if (i.imagemUrl && !/^https?:\/\//.test(str(i.imagemUrl))) erros.push('imagemUrl deve começar com http:// ou https://');
  if (i.golpe !== undefined && str(i.golpe).length > 40) erros.push('golpe: até 40 letras.');
  if (str(i.tamanho) && ![1, 2, 3].includes(Number(i.tamanho))) erros.push('tamanho: 1, 2 ou 3 (casas de lado no mapa).');
  erros.push(...especial.erros(i));
  if (str(i.grimorio)) { // opcional: sem grimório, o inimigo só usa o golpe
    if (!getGrimoire(str(i.grimorio))) erros.push(`grimorio: "${str(i.grimorio)}" não existe.`);
    else if (!spellsFor(str(i.grimorio), 'combate').length) erros.push(`grimorio: ${getGrimoire(str(i.grimorio)).name} não tem magia de ataque que um inimigo saiba usar.`);
  }
  return { ok: !erros.length, erros };
}

module.exports = { lerMissao, lerPersona, lerInimigo, saidasDa, PAPEIS };
