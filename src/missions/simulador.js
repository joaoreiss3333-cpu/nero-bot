// O simulador do Estúdio ("Testar"): joga o RASCUNHO no mesmo interpretador do jogo (regras.js), sem Discord e sem gravar nada.
// O servidor não guarda a sessão: ela vai e volta com cada pedido ({ estado, agora, fim }). A IA é a real (com limite por pessoa) ou `semIa`.
// Luta vira dois botões (vitória/derrota) e "Esperar" anda o relógio da simulação.
const R = require('./regras');
const ia = require('./ia');
const store = require('./store');
const { getItem } = require('../combat/items');
const { ETAPA_FIM } = require('./tipos');

const canalDaEtapa = etapa => (etapa?.local?.modo === 'FIXO' ? etapa.local.channelId : '0');
const nomeDoCanal = id => (id === '0' ? 'qualquer canal' : `#${id}`);

// Traduz os efeitos do interpretador no que a tela mostra, na ordem
async function eventosDosEfeitos(missao, efeitos, estado, { semIa, ctx }) {
  const eventos = [];
  for (const ef of efeitos) {
    if (ef.tipo === 'NARRAR') eventos.push({ tipo: 'narrar', titulo: ef.titulo, texto: ef.texto });
    else if (ef.tipo === 'PASSO') eventos.push({ tipo: 'passo', texto: ef.texto });
    else if (ef.tipo === 'FALAR') {
      const persona = store.persona(ef.personaId);
      if (!persona) continue;
      const f = ef.fixa ? { texto: ef.fixa, fonte: 'fixa' } : await ia.falaDaPersona(persona, '(o grupo acabou de fazer uma escolha)', { direcao: ef.direcao, semIa, conversationKey: ctx.chave });
      eventos.push({ tipo: 'npc', nome: persona.nome, titulo: persona.titulo, texto: f.texto, fonte: f.fonte });
    } else if (ef.tipo === 'CONCLUIR') eventos.push({ tipo: 'fim', ok: true, recompensa: R.recompensaFinal(missao, estado) });
    else if (ef.tipo === 'FALHAR') eventos.push({ tipo: 'fim', ok: false, motivo: ef.motivo });
  }
  return eventos;
}

// As ações que a tela oferece agora (botões e campo de texto)
function acoesDa(missao, sessao) {
  const e = sessao.estado;
  if (sessao.fim || e.etapa === ETAPA_FIM) return [];
  const etapa = missao.etapas[e.etapa];
  const lista = [];
  switch (etapa?.tipo) {
    case 'CONVERSA':
      if (e.activeNpc) lista.push({ acao: 'falar', rotulo: 'Dizer', texto: true });
      for (const n of etapa.npcs) {
        const chave = R.chaveDoNpc(n.personaId);
        if (e.activeNpc !== chave && (etapa.modo === 'objetivo' || !e.activeNpc) && !e.ouvidos.includes(n.personaId) && !e.convencidos.includes(n.personaId) && !e.perdidos.includes(n.personaId)) {
          lista.push({ acao: 'abrir', personaId: n.personaId, rotulo: `Falar com ${store.persona(n.personaId)?.nome ?? n.personaId}` });
        }
      }
      break;
    case 'IR_ATE':
      etapa.destinos.forEach((d, i) => { if (!e.chegadas.includes(i)) lista.push({ acao: 'chegar', indice: i, rotulo: `Chegar em ${d.nome ?? nomeDoCanal(d.local.channelId)}` }); });
      break;
    case 'ENTREGA': lista.push({ acao: 'entregar', rotulo: 'Entregar' }); break;
    case 'COMBATE': lista.push({ acao: 'vencer', rotulo: '⚔️ Vencer a luta' }, { acao: 'perder', rotulo: '💀 Perder a luta' }); break;
    case 'DECISAO': etapa.opcoes.forEach((o, i) => lista.push({ acao: 'votar', opcao: i, rotulo: o.rotulo })); break;
    default:
  }
  if (e.prazoAte !== null) lista.push({ acao: 'esperar', min: 5, rotulo: '⏳ Esperar 5 min' }, { acao: 'esperar', min: 35, rotulo: '⏳ Esperar 35 min' });
  return lista;
}

const novaSessao = () => ({ estado: null, agora: 1_000_000, fim: null });

// Um passo da simulação. Devolve { sessao, eventos, acoes } ou { erro }.
async function passo(missao, sessaoBruta, pedido, { semIa = true, quem = 'staff' } = {}) {
  const sessao = structuredClone(sessaoBruta ?? novaSessao());
  const ctx = { chave: `sim:${quem}` };
  const opc = { semIa, ctx };
  let transicao = null;
  const eventos = [];
  const acao = pedido?.acao;

  if (acao === 'iniciar' || !sessao.estado) {
    sessao.agora = 1_000_000;
    transicao = R.comecar(missao, 0, sessao.agora, 'sim');
  } else {
    const e = sessao.estado;
    const etapa = missao.etapas[e.etapa];
    if (sessao.fim) return { erro: 'A simulação acabou. Recomece.' };
    if (acao === 'abrir') {
      const chave = R.chaveDoNpc(String(pedido.personaId));
      const ab = R.abrirConversa(missao, e, chave, canalDaEtapa(etapa));
      if (!ab.ok) return { erro: ab.motivo };
      const r = R.aoFalar(missao, ab.estado, chave, sessao.agora, etapa.modo === 'objetivo' ? { abertura: true } : {});
      if (!r) return { erro: 'Essa conversa não está disponível.' };
      const fala = await ia.falaDaPersona(store.persona(r.plano.personaId), 'O jogador se aproxima e puxa conversa.', { direcao: r.plano.direcao, fallbackIndex: r.plano.fallbackIndex, reserva: r.plano.reserva, semIa, conversationKey: ctx.chave });
      eventos.push({ tipo: 'npc', nome: store.persona(r.plano.personaId).nome, titulo: store.persona(r.plano.personaId).titulo, texto: fala.texto, fonte: fala.fonte });
      transicao = r.transicao;
    } else if (acao === 'falar') {
      const chave = e.activeNpc;
      const fala = String(pedido.texto ?? '').slice(0, 800).trim();
      if (!chave || !fala) return { erro: 'Abra uma conversa e escreva algo.' };
      const d = R.desafioEmJogo(missao, e, chave);
      const veredito = d ? await ia.julgar({ desafio: d.desafio, nomeDoNpc: d.nomeDoNpc, contexto: d.contexto, fala: `Jogador: ${fala}` }, { semIa }) : undefined;
      const r = R.aoFalar(missao, e, chave, sessao.agora, d ? { veredito } : {});
      if (!r) return { erro: 'Essa conversa não está disponível.' };
      eventos.push({ tipo: 'jogador', texto: fala });
      if (veredito) eventos.push({ tipo: 'juiz', texto: `Juiz (${veredito.fonte}): ${veredito.cumpriu ? 'cumpriu' : 'não cumpriu'}${veredito.violouProibido ? ', VIOLOU' : ''} — ${veredito.motivo}` });
      const persona = store.persona(r.plano.personaId);
      const f = await ia.falaDaPersona(persona, `Jogador: ${fala}`, { direcao: r.plano.direcao, fallbackIndex: r.plano.fallbackIndex, reserva: r.plano.reserva, semIa, conversationKey: ctx.chave });
      eventos.push({ tipo: 'npc', nome: persona.nome, titulo: persona.titulo, texto: f.texto, fonte: f.fonte });
      transicao = r.transicao;
    } else if (acao === 'chegar') {
      const d = etapa?.destinos?.[Number(pedido.indice)];
      if (!d) return { erro: 'Esse destino não existe.' };
      transicao = R.aoChegar(missao, e, d.local.channelId, sessao.agora);
    } else if (acao === 'entregar') {
      if (etapa?.tipo !== 'ENTREGA') return { erro: 'Não há entrega agora.' };
      const plano = R.planoDaEntrega(etapa, e.bolsa);
      if (plano.daMochila.length) eventos.push({ tipo: 'sistema', texto: `Simulação: o jogador tinha na mochila ${plano.daMochila.map(i => `${i.qtd}x ${getItem(i.itemId)?.name ?? i.itemId}`).join(', ')}.` });
      transicao = R.aoEntregar(missao, e, plano, sessao.agora);
    } else if (acao === 'vencer') transicao = R.aoVencerCombate(missao, e, sessao.agora);
    else if (acao === 'perder') transicao = R.aoPerderCombate(missao, e, sessao.agora);
    else if (acao === 'votar') {
      const v = R.aoVotar(missao, e, 'sim', Number(pedido.opcao), ['sim'], sessao.agora);
      if (!v.ok) return { erro: v.motivo };
      transicao = v.transicao;
    } else if (acao === 'esperar') {
      sessao.agora += Math.max(1, Math.min(600, Number(pedido.min) || 5)) * 60_000;
      eventos.push({ tipo: 'sistema', texto: `Passaram-se ${pedido.min} minutos.` });
      transicao = R.verificarPrazo(missao, e, sessao.agora) ?? R.fecharDecisaoPorPrazo(missao, e, ['sim'], sessao.agora);
      if (!transicao) { sessao.estado = e; return { sessao, eventos, acoes: acoesDa(missao, sessao) }; }
    } else return { erro: 'Ação desconhecida.' };
    if (!transicao) return { erro: 'Isso não faz nada agora.' };
  }
  sessao.estado = transicao.estado;
  eventos.push(...await eventosDosEfeitos(missao, transicao.efeitos, transicao.estado, opc));
  const fim = eventos.find(x => x.tipo === 'fim');
  if (fim) sessao.fim = fim.ok ? 'concluida' : 'falhou';
  return { sessao, eventos, acoes: acoesDa(missao, sessao), objetivos: R.objetivosVisiveis(missao, sessao.estado) };
}

module.exports = { passo, novaSessao, acoesDa };
