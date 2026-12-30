// O interpretador PURO das missões. Sem banco, sem Discord, sem relógio: `agora` vem de fora, o que o jogo sabe entra por
// `configurarAmbiente`. Cada evento (chegar, falar, entregar, vencer a luta, votar) é uma função
//   (missao, estado, ...entrada, agora) -> { estado, efeitos[] }
// e quem grava, posta, chama a IA e paga é o runtime (runtime.js). O teste (ferramentas/teste-missoes.js) joga missões inteiras aqui.
const { CONCLUIR, FALHAR, ETAPA_FIM, estadoVazio } = require('./tipos');
const Origem = require('./origem');

const MAX_PASSOS = 25; // rede para missão antiga com ciclo (o validador já recusa ciclo)

// Efeitos: { tipo: 'NARRAR'|'PASSO', titulo, texto } | { tipo: 'OBJETIVO', id } | { tipo: 'FALAR', personaId, direcao?, fixa? }
//          | { tipo: 'CONCLUIR' } | { tipo: 'FALHAR', motivo }

let amb = {
  nomeDaPersona: id => id,
  nomeDoItem: id => id,
  estaNoLocal: (local, channelId) => local?.modo === 'QUALQUER' || local?.channelId === channelId,
};
const configurarAmbiente = a => { amb = { ...amb, ...a }; };

const chaveDoNpc = personaId => `cm_${personaId}`;
const copia = e => structuredClone(e);

const saidaDeFalha = etapa => (etapa.tipo !== 'DECISAO' && etapa.tipo !== 'NARRACAO' && etapa.tipo !== 'ENTREGA' && etapa.falha ? etapa.falha : FALHAR);

const guardarNaBolsa = (bolsa, itens) => { for (const { itemId, qtd } of itens) bolsa[itemId] = (bolsa[itemId] ?? 0) + qtd; };
const listaDeItens = itens => itens.map(i => `${i.qtd}x ${amb.nomeDoItem(i.itemId)}`).join(', ');

// ---------------- Entrar numa etapa ----------------

// Entra em `destino` e segue enquanto for NARRACAO. Para na primeira etapa que espera o jogador.
function entrar(missao, estado, destino, agora, motivoDeFalha) {
  const e = copia(estado);
  const efeitos = [];
  let atual = destino;
  for (let passo = 0; ; passo++) {
    // Tudo que era da etapa anterior fica para trás
    Object.assign(e, { activeNpc: null, falas: {}, ouvidos: [], tentativas: {}, convencidos: [], perdidos: [], dicas: [], chegadas: [], prazoAte: null, votos: {} });
    if (atual === CONCLUIR) { e.etapa = ETAPA_FIM; efeitos.push({ tipo: 'CONCLUIR' }); break; }
    if (atual === FALHAR) { e.etapa = ETAPA_FIM; efeitos.push({ tipo: 'FALHAR', motivo: motivoDeFalha ?? 'A missão fracassou.' }); break; }
    const etapa = missao.etapas[atual];
    if (!etapa || passo >= MAX_PASSOS) {
      e.etapa = ETAPA_FIM;
      efeitos.push({ tipo: 'FALHAR', motivo: 'A rota desta missão está quebrada. Avise a staff.' });
      break;
    }
    e.etapa = atual;
    if (etapa.tipo === 'NARRACAO') {
      if (etapa.itens?.length) guardarNaBolsa(e.bolsa, etapa.itens);
      const recebido = etapa.itens?.length ? `\n-# Guardado na bolsa da missão: ${listaDeItens(etapa.itens)}.` : '';
      efeitos.push({ tipo: 'NARRAR', titulo: etapa.titulo ?? 'Missão', texto: etapa.texto + recebido });
      e.percurso.push(atual);
      atual = etapa.proxima;
      continue;
    }
    if (etapa.tipo === 'IR_ATE' && etapa.prazoMin) e.prazoAte = agora + etapa.prazoMin * 60_000;
    efeitos.push(...apresentacao(etapa));
    break;
  }
  return { estado: e, efeitos };
}

// O que sai no canal quando a cena chega a uma etapa que espera o grupo
function apresentacao(etapa) {
  const efeitos = [];
  if (etapa.tipo === 'DECISAO') efeitos.push({ tipo: 'NARRAR', titulo: etapa.titulo ?? 'Decisão', texto: etapa.texto });
  if (etapa.tipo === 'COMBATE' && etapa.texto) efeitos.push({ tipo: 'NARRAR', titulo: 'Combate', texto: etapa.texto });
  efeitos.push({ tipo: 'PASSO', titulo: 'Próximo passo', texto: instrucaoDaEtapa(etapa) });
  return efeitos;
}

const { ondeFica } = require('../viagem/lugares'); // o nome do lugar junto da menção: quem está longe não enxerga o canal
function instrucaoDaEtapa(etapa) {
  if (etapa.objetivo) return etapa.objetivo;
  switch (etapa.tipo) {
    case 'CONVERSA': return `Fale com ${etapa.npcs.map(n => `**${amb.nomeDaPersona(n.personaId)}**`).join(etapa.exige === 'qualquer' ? ' ou ' : ' e ')}: use o botão abaixo e depois \`/falar\`.`;
    case 'IR_ATE': return `Vá até ${etapa.destinos.length === 1 ? 'o lugar indicado' : 'os lugares indicados'} e escreva algo no canal: ${etapa.destinos.map(d => ondeFica(d.local.channelId)).join(', ')}.`;
    case 'ENTREGA': return `Entregue ${listaDeItens(etapa.itens)} pelo botão **Entregar**${etapa.local?.channelId ? ` em ${ondeFica(etapa.local.channelId)}` : ''}.`;
    case 'COMBATE': return `Clique em **Enfrentar**${etapa.local?.channelId ? ` em ${ondeFica(etapa.local.channelId)}` : ''}.`;
    case 'DECISAO': return 'Escolham pelos botões abaixo.';
    default: return 'Siga a missão.';
  }
}

// Instância recém-criada: já dentro da primeira etapa que espera alguém
function comecar(missao, versao, agora, dono = null) {
  return entrar(missao, { ...estadoVazio(versao), dono }, missao.inicio, agora);
}

// Toda saída passa aqui: fecha o objetivo (sucesso) ou narra o motivo (falha que vai para outra etapa)
function sairPara(missao, estado, destino, agora, { sucesso, motivo, antes = [] }) {
  const etapa = missao.etapas[estado.etapa];
  if (!etapa) return { estado, efeitos: [] };
  const efeitos = [...antes];
  const e = copia(estado);
  if (sucesso) { efeitos.push({ tipo: 'OBJETIVO', id: estado.etapa }); e.percurso.push(estado.etapa); }
  if (!sucesso && destino !== FALHAR && motivo) efeitos.push({ tipo: 'NARRAR', titulo: 'Deu errado', texto: motivo });
  const seguinte = entrar(missao, e, destino, agora, motivo);
  return { estado: seguinte.estado, efeitos: [...efeitos, ...seguinte.efeitos] };
}

function concluirEtapa(missao, estado, saida, agora, motivo) {
  const etapa = missao.etapas[estado.etapa];
  if (!etapa || etapa.tipo === 'DECISAO') return { estado, efeitos: [] };
  const destino = saida === 'proxima' ? etapa.proxima : saidaDeFalha(etapa);
  return sairPara(missao, estado, destino, agora, { sucesso: saida === 'proxima', ...(motivo ? { motivo } : {}) });
}

// Prazo lido a cada evento, sem timer: reiniciar o bot não perde nem inventa tempo
function verificarPrazo(missao, estado, agora) {
  const etapa = missao.etapas[estado.etapa];
  if (etapa?.tipo !== 'IR_ATE' || estado.prazoAte === null || agora <= estado.prazoAte) return null;
  return concluirEtapa(missao, estado, 'falha', agora, 'O prazo acabou antes de vocês chegarem a todos os lugares.');
}

// ---------------- IR_ATE ----------------

function aoChegar(missao, estado, channelId, agora) {
  const etapa = missao.etapas[estado.etapa];
  if (etapa?.tipo !== 'IR_ATE') return null;
  const prazo = verificarPrazo(missao, estado, agora);
  if (prazo) return prazo;
  const idx = etapa.destinos.findIndex((d, i) => !estado.chegadas.includes(i) && amb.estaNoLocal(d.local, channelId));
  if (idx < 0) return null;
  if (etapa.ordem === 'fixa' && idx !== estado.chegadas.length) return null; // fora de ordem: nada
  const e = copia(estado);
  e.chegadas.push(idx);
  const d = etapa.destinos[idx];
  const antes = d.texto ? [{ tipo: 'NARRAR', titulo: d.nome ?? 'Chegada', texto: d.texto }] : [];
  if (e.chegadas.length < etapa.destinos.length) return { estado: e, efeitos: antes };
  return sairPara(missao, e, etapa.proxima, agora, { sucesso: true, antes });
}

// ---------------- ENTREGA (bolsa primeiro, mochila depois) ----------------

function planoDaEntrega(etapa, bolsa) {
  const daBolsa = [];
  const daMochila = [];
  for (const { itemId, qtd } of etapa.itens) {
    const tem = Math.min(qtd, bolsa[itemId] ?? 0);
    if (tem) daBolsa.push({ itemId, qtd: tem });
    if (qtd - tem) daMochila.push({ itemId, qtd: qtd - tem });
  }
  return { daBolsa, daMochila };
}

// Chamada DEPOIS de o runtime tirar `daMochila` do inventário (na mesma fila da cena)
function aoEntregar(missao, estado, plano, agora) {
  const etapa = missao.etapas[estado.etapa];
  if (etapa?.tipo !== 'ENTREGA') return null;
  const e = copia(estado);
  for (const { itemId, qtd } of plano.daBolsa) e.bolsa[itemId] = Math.max(0, (e.bolsa[itemId] ?? 0) - qtd);
  // Quem agradece: o NPC escolhido na etapa ou, sem escolha, o NPC que passou a missão (com foto e nome); sem nenhum, só o texto
  const origem = Origem.origemDe(missao.meta);
  const personaId = etapa.npc?.personaId || (origem.tipo === 'NPC' ? origem.npcId : '');
  const antes = !etapa.texto ? [] : personaId ? [{ tipo: 'FALAR', personaId, fixa: etapa.texto }] : [{ tipo: 'NARRAR', titulo: 'Entrega', texto: etapa.texto }];
  return sairPara(missao, e, etapa.proxima, agora, { sucesso: true, antes });
}

// ---------------- CONVERSA ----------------

function abrirConversa(missao, estado, chave, channelId) {
  const etapa = missao.etapas[estado.etapa];
  if (etapa?.tipo !== 'CONVERSA' || !amb.estaNoLocal(etapa.local, channelId)) return { ok: false, motivo: 'Esse NPC não está disponível aqui.' };
  if (estado.activeNpc && estado.activeNpc !== chave && etapa.modo !== 'objetivo') return { ok: false, motivo: 'Termine a conversa aberta antes.' };
  if (!etapa.npcs.some(n => chaveDoNpc(n.personaId) === chave)) return { ok: false, motivo: 'Esse NPC não faz parte desta cena.' };
  return { ok: true, estado: { ...copia(estado), activeNpc: chave } };
}

const fixa = l => (l ? (l.acao ? `- ${l.fala}\n**${l.acao}**` : `- ${l.fala}`) : undefined);

function direcaoDaFala(missao, etapa, npc, ultima) {
  const outros = etapa.npcs.filter(o => o.personaId !== npc.personaId).map(o => amb.nomeDaPersona(o.personaId));
  return [
    `Cena da missao "${missao.meta.nome}".`,
    npc.contexto ? `O que voce sabe e faz nesta cena: ${npc.contexto}` : '',
    outros.length ? `Tambem estao nesta cena: ${outros.join(', ')}.` : '',
    ultima
      ? npc.ultimaFala ?? 'Esta e sua ultima fala desta conversa: feche o assunto de forma natural, dizendo o que a cena pede que voce revele.'
      : 'Continue a conversa conforme a cena, respondendo ao jogador sem encerrar o assunto ainda.',
  ].filter(Boolean).join('\n');
}

// O jogador falou com o NPC aberto. No objetivo, o runtime julga ANTES e passa o veredito (sem veredito = não cumpriu:
// nunca passa por omissão). A abertura (clicar em "Falar com") conta como troca no livre/ouvir e só apresenta no objetivo.
// Devolve { plano: { personaId, direcao, fallbackIndex, ultima, reserva?, dica? }, transicao } ou null.
function aoFalar(missao, estado, chave, agora, opcoes = {}) {
  const etapa = missao.etapas[estado.etapa];
  if (etapa?.tipo !== 'CONVERSA' || estado.activeNpc !== chave) return null;
  const npc = etapa.npcs.find(n => chaveDoNpc(n.personaId) === chave);
  if (!npc) return null;
  if (etapa.modo === 'objetivo') return npc.desafio ? aoFalarNoObjetivo(missao, etapa, estado, npc, npc.desafio, agora, opcoes) : null;

  const e = copia(estado);
  const turno = (e.falas[npc.personaId] ?? 0) + 1;
  e.falas[npc.personaId] = turno;
  const total = Object.values(e.falas).reduce((s, n) => s + n, 0);
  const ultima = etapa.modo === 'ouvir' ? turno >= etapa.falas : total >= etapa.falas;
  const plano = { personaId: npc.personaId, direcao: direcaoDaFala(missao, etapa, npc, ultima), fallbackIndex: turno - 1, ultima };
  if (!ultima) return { plano, transicao: { estado: e, efeitos: [] } };
  e.activeNpc = null;
  if (etapa.modo === 'ouvir') {
    e.ouvidos.push(npc.personaId);
    const faltam = etapa.npcs.filter(o => !e.ouvidos.includes(o.personaId));
    if (faltam.length) {
      return { plano, transicao: { estado: e, efeitos: [{ tipo: 'PASSO', titulo: 'Próximo passo', texto: `Falta ouvir ${faltam.map(f => `**${amb.nomeDaPersona(f.personaId)}**`).join(' e ')}.` }] } };
    }
  }
  return { plano, transicao: concluirEtapa(missao, e, 'proxima', agora) };
}

// Só devolve o desafio quando o juiz é necessário: o runtime não gasta IA à toa
function desafioEmJogo(missao, estado, chave) {
  const etapa = missao.etapas[estado.etapa];
  if (etapa?.tipo !== 'CONVERSA' || etapa.modo !== 'objetivo' || estado.activeNpc !== chave) return null;
  const npc = etapa.npcs.find(n => chaveDoNpc(n.personaId) === chave);
  return npc?.desafio ? { personaId: npc.personaId, nomeDoNpc: amb.nomeDaPersona(npc.personaId), contexto: npc.contexto, desafio: npc.desafio } : null;
}

const RESERVA_DO_DESFECHO = {
  abertura: ['abertura'], tentando: ['naoCumpriu'], violou: ['violou', 'naoCumpriu'], cumpriu: ['cumpriu'],
  cedeu: ['cumpriu'], violouFim: ['violou', 'naoCumpriu'], desistiu: ['naoCumpriu'], partiu: ['violou', 'naoCumpriu'],
};

function aoFalarNoObjetivo(missao, etapa, estado, npc, desafio, agora, opcoes) {
  const e = copia(estado);
  const nome = amb.nomeDaPersona(npc.personaId);
  const proibido = desafio.proibido ? ` (${desafio.proibido})` : '';
  const porDesfecho = {
    abertura: 'O jogador acabou de se aproximar. Apresente a situacao e reaja a ele, sem ceder ainda.',
    tentando: 'O jogador AINDA NAO conseguiu o que a cena pede. Reaja sem ceder e sem encerrar a conversa.',
    violou: `O jogador fez algo que nao se faz nesta cena${proibido}. Reaja mal, sem ceder, sem encerrar.`,
    cumpriu: npc.ultimaFala ?? 'O jogador CONSEGUIU o que a cena pedia: voce cede, convencido. Feche o assunto.',
    cedeu: `O jogador nao acertou, mas insistiu tanto que voce desiste de resistir. ${npc.ultimaFala ?? 'Ceda de ma vontade.'}`,
    violouFim: `O jogador fez algo que nao se faz nesta cena${proibido}. Encerre a conversa, sem ceder.`,
    desistiu: 'O jogador esgotou sua paciencia. Encerre a conversa sem ceder.',
    partiu: `O jogador fez algo que nao se faz nesta cena${proibido}. Diga uma ultima frase curta e parta para a luta.`,
  };
  const plano = (d, idx, ultima, dica = null) => {
    const reserva = RESERVA_DO_DESFECHO[d].map(k => desafio.reservas?.[k]).find(Boolean);
    return {
      personaId: npc.personaId,
      direcao: [
        `Cena da missao "${missao.meta.nome}".`,
        npc.contexto ? `O que voce sabe e faz nesta cena: ${npc.contexto}` : '',
        `Voce so' cede se o jogador fizer isto: ${desafio.criterio}. Nunca diga isso a ele nem de a resposta pronta.`,
        porDesfecho[d],
        dica ? (dica.nova ? `Deixe escapar, de forma natural, esta pista: ${dica.texto}` : `Voce ja deu esta pista e pode reforca-la: ${dica.texto}`) : '',
      ].filter(Boolean).join('\n'),
      fallbackIndex: idx, ultima,
      ...(reserva ? { reserva: fixa(reserva) } : {}),
      ...(dica?.nova ? { dica: dica.texto } : {}),
    };
  };

  if (opcoes.abertura) return { plano: plano('abertura', 0, false), transicao: { estado: e, efeitos: [] } };
  const v = opcoes.veredito;
  const tentativa = (e.tentativas[npc.personaId] ?? 0) + 1;
  e.tentativas[npc.personaId] = tentativa;
  const violou = v?.violouProibido === true;
  const cumpriu = !violou && v?.cumpriu === true; // violar vence cumprir na mesma fala
  const esgotou = !cumpriu && tentativa >= desafio.tentativas;
  const falhar = (d, motivo) => { e.activeNpc = null; return { plano: plano(d, tentativa, true), transicao: concluirEtapa(missao, e, 'falha', agora, motivo) }; };

  if (violou && desafio.aoViolar === 'falha') return falhar('violouFim', desafio.falhaPorViolar ?? `**${nome}** não aceitou o que você fez.`);
  if (violou && desafio.aoViolar === 'combate' && desafio.combate) {
    e.activeNpc = null;
    return { plano: plano('partiu', tentativa, true), transicao: sairPara(missao, e, desafio.combate, agora, { sucesso: false, antes: [{ tipo: 'NARRAR', titulo: 'A conversa acabou', texto: desafio.falhaPorViolar ?? `**${nome}** parte para cima.` }] }) };
  }
  if (cumpriu || (esgotou && desafio.aoEsgotar === 'passa')) {
    e.activeNpc = null;
    e.convencidos.push(npc.personaId);
    const troca = plano(cumpriu ? 'cumpriu' : 'cedeu', tentativa, true);
    const faltam = etapa.npcs.filter(o => !e.convencidos.includes(o.personaId) && !e.perdidos.includes(o.personaId));
    if (etapa.exige === 'qualquer' || !faltam.length) return { plano: troca, transicao: concluirEtapa(missao, e, 'proxima', agora) };
    return { plano: troca, transicao: { estado: e, efeitos: [{ tipo: 'PASSO', titulo: 'Próximo passo', texto: `**${nome}** cedeu. Ainda falta ${faltam.map(f => `**${amb.nomeDaPersona(f.personaId)}**`).join(' e ')}.` }] } };
  }
  if (esgotou) {
    const motivo = desafio.falhaPorEsgotar ?? `**${nome}** perdeu a paciência.`;
    if (etapa.exige !== 'qualquer') return falhar('desistiu', motivo);
    e.perdidos.push(npc.personaId);
    const restam = etapa.npcs.filter(o => !e.convencidos.includes(o.personaId) && !e.perdidos.includes(o.personaId));
    if (!restam.length) return falhar('desistiu', motivo);
    e.activeNpc = null;
    return { plano: plano('desistiu', tentativa, true), transicao: { estado: e, efeitos: [{ tipo: 'PASSO', titulo: 'Próximo passo', texto: `${motivo} Tente com outro.` }] } };
  }
  let dica = null;
  if (desafio.dica && tentativa >= desafio.dicaApos) {
    const nova = !e.dicas.includes(npc.personaId);
    if (nova) e.dicas.push(npc.personaId);
    dica = { texto: desafio.dica, nova };
  }
  return { plano: plano(violou ? 'violou' : 'tentando', tentativa, false, dica), transicao: { estado: e, efeitos: [] } };
}

// ---------------- COMBATE ----------------

const aoVencerCombate = (missao, estado, agora) => (missao.etapas[estado.etapa]?.tipo === 'COMBATE' ? concluirEtapa(missao, estado, 'proxima', agora) : null);

// Derrota: segue a `falha` da etapa (padrão FALHAR). Com `morteDefinitiva` (futuro), sempre falha.
function aoPerderCombate(missao, estado, agora, morteDefinitiva = false) {
  const etapa = missao.etapas[estado.etapa];
  if (etapa?.tipo !== 'COMBATE') return null;
  if (morteDefinitiva) return entrar(missao, estado, FALHAR, agora, 'O grupo caiu na luta.');
  return concluirEtapa(missao, estado, 'falha', agora, 'O grupo perdeu a luta.');
}

// ---------------- DECISAO (voto) ----------------

// Maioria decide na hora. Empate com todos votando, ou prazo vencido: o dono; sem o voto dele, a mais votada.
function apurarDecisao(nOpcoes, votos, eleitores, dono, prazoVencido) {
  const validos = eleitores.filter(id => votos[id] !== undefined && votos[id] < nOpcoes);
  if (!validos.length) return null;
  const contagem = Array.from({ length: nOpcoes }, (_, i) => validos.filter(id => votos[id] === i).length);
  const maioria = Math.floor(eleitores.length / 2) + 1;
  const vencedora = contagem.findIndex(n => n >= maioria);
  if (vencedora >= 0) return { opcao: vencedora, como: eleitores.length === 1 ? 'sozinho' : 'maioria' };
  if (validos.length < eleitores.length && !prazoVencido) return null;
  if (dono && validos.includes(dono)) return { opcao: votos[dono], como: 'dono' };
  return { opcao: contagem.indexOf(Math.max(...contagem)), como: 'maisVotada' };
}

function decidir(missao, estado, indice, agora) {
  const etapa = missao.etapas[estado.etapa];
  const opcao = etapa?.tipo === 'DECISAO' ? etapa.opcoes[indice] : undefined;
  if (!opcao) return null;
  const e = copia(estado);
  e.escolhas.push({ etapa: estado.etapa, opcao: indice });
  const antes = [{ tipo: 'NARRAR', titulo: `Escolha — ${opcao.rotulo}`, texto: opcao.desfecho ?? `O grupo decidiu: **${opcao.rotulo}**.` }];
  if (opcao.falaDoNpc && etapa.npc) {
    antes.push({
      tipo: 'FALAR', personaId: etapa.npc.personaId,
      ...(opcao.falaDoNpc.direcao ? { direcao: `O grupo acabou de escolher: "${opcao.rotulo}". ${opcao.falaDoNpc.direcao}` } : {}),
      ...(opcao.falaDoNpc.fala ? { fixa: fixa({ fala: opcao.falaDoNpc.fala, ...(opcao.falaDoNpc.acao ? { acao: opcao.falaDoNpc.acao } : {}) }) } : {}),
    });
  }
  return sairPara(missao, e, opcao.destino, agora, { sucesso: true, antes });
}

function aoVotar(missao, estado, votante, indice, eleitores, agora) {
  const etapa = missao.etapas[estado.etapa];
  if (etapa?.tipo !== 'DECISAO' || !etapa.opcoes[indice]) return { ok: false, motivo: 'Não há decisão para votar aqui agora.' };
  const lista = eleitores.length ? eleitores : [votante];
  if (!lista.includes(votante)) return { ok: false, motivo: 'Só quem está na missão vota.' };
  const e = copia(estado);
  e.votos[votante] = indice; // mudar o voto vale até fechar
  if (e.prazoAte === null) e.prazoAte = agora + etapa.prazoMin * 60_000; // o prazo conta do 1º voto
  const apurada = apurarDecisao(etapa.opcoes.length, e.votos, lista, e.dono, agora > e.prazoAte);
  if (apurada) return { ok: true, transicao: decidir(missao, e, apurada.opcao, agora) };
  return { ok: true, transicao: { estado: e, efeitos: [{ tipo: 'PASSO', titulo: 'Votação', texto: `Voto registrado em **${etapa.opcoes[indice].rotulo}**. Faltam ${lista.filter(id => e.votos[id] === undefined).length} voto(s).` }] } };
}

// Prazo da votação vencido (o runtime chama no timer e a cada evento): fecha com os votos que houver
function fecharDecisaoPorPrazo(missao, estado, eleitores, agora) {
  const etapa = missao.etapas[estado.etapa];
  if (etapa?.tipo !== 'DECISAO' || estado.prazoAte === null || agora <= estado.prazoAte) return null;
  const apurada = apurarDecisao(etapa.opcoes.length, estado.votos, eleitores, estado.dono, true);
  return apurada ? decidir(missao, estado, apurada.opcao, agora) : null;
}

// ---------------- Recompensa e objetivos ----------------

// Soma as consequências das escolhas; nunca deixa a recompensa negativa
function recompensaFinal(missao, estado) {
  let xpPct = 0;
  let moedaPct = 0;
  const itens = [...(missao.recompensa.itens ?? [])];
  for (const { etapa, opcao } of estado.escolhas) {
    const c = missao.etapas[etapa]?.opcoes?.[opcao]?.consequencia;
    if (!c) continue;
    xpPct += c.xpPct ?? 0;
    moedaPct += c.moedaPct ?? 0;
    itens.push(...(c.itens ?? [])); // item de consequência é pago no fim, como o resto da recompensa
  }
  return {
    xp: Math.max(0, Math.round(missao.recompensa.xp * (1 + xpPct / 100))),
    moeda: Math.max(0, Math.round(missao.recompensa.moeda * (1 + moedaPct / 100))),
    itens,
    estrelas: missao.recompensa.estrelas ?? 0, // para o esquadrão (as escolhas não mudam)
  };
}

// Objetivos pelo PERCURSO (o caminho não tomado nunca aparece pendente)
function objetivosVisiveis(missao, estado) {
  const feitos = estado.percurso.filter(id => missao.etapas[id] && missao.etapas[id].tipo !== 'NARRACAO')
    .map(id => ({ texto: instrucaoDaEtapa(missao.etapas[id]), feito: true }));
  const atual = missao.etapas[estado.etapa];
  return atual ? [...feitos, { texto: instrucaoDaEtapa(atual), feito: false }] : feitos;
}

module.exports = {
  MAX_PASSOS, configurarAmbiente, chaveDoNpc, entrar, comecar, concluirEtapa, verificarPrazo, aoChegar, planoDaEntrega, aoEntregar,
  abrirConversa, aoFalar, desafioEmJogo, aoVencerCombate, aoPerderCombate, apurarDecisao, decidir, aoVotar, fecharDecisaoPorPrazo,
  recompensaFinal, objetivosVisiveis, instrucaoDaEtapa,
};
