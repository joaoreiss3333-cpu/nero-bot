// /procurar: as missões que dá para pegar NESTE canal. Duas fontes (ver origem.js):
//   - NPC: o canal é o local do NPC (o vilarejo, a igreja...) e ele oferece a missão.
//   - Mural: o canal é o CT de um esquadrão (registrado com /missaoadm mural); só integrantes dele veem.
// Aceitar é o mesmo `ms:ace:<id>` do /missoes (runtime.aceitar confere o lugar de novo, o painel aqui é só vitrine).
const {
  ActionRowBuilder, ButtonStyle, ContainerBuilder, SeparatorBuilder, SectionBuilder, ThumbnailBuilder, MessageFlags,
} = require('discord.js');
const store = require('./store');
const runtime = require('./runtime');
const Origem = require('./origem');
const hub = require('./hub');
const { squadOf } = require('../merits/members');
const { SQUADS } = require('../merits/store');

const { texto, botao, select, recompensaTexto } = hub;
const nomeDoEsquadrao = id => SQUADS.find(s => s.id === id)?.name ?? id;

// As missões deste canal para esta pessoa, já com o motivo de não poder pegar (se houver)
function doCanal(interaction) {
  const uid = interaction.user.id;
  const canalId = interaction.channelId;
  const murais = store.extras().murais ?? {};
  const squad = squadOf(interaction.member);
  const esquadraoDoMural = Object.keys(murais).find(id => murais[id] === canalId) ?? null;
  const lista = [];
  for (const p of store.publicadas()) {
    const meta = p.json.meta;
    const o = Origem.origemDe(meta);
    if (o.tipo === 'NPC' && o.canalId === canalId) lista.push({ ...p, fonte: 'NPC', motivo: runtime.bloqueio(uid, p.id) });
    if (o.tipo === 'MURAL' && esquadraoDoMural && (!o.esquadrao || o.esquadrao === esquadraoDoMural)) {
      // quem não é do esquadrão dono do mural não vê as missões dele
      if (squad?.id !== esquadraoDoMural) continue;
      lista.push({ ...p, fonte: 'MURAL', motivo: runtime.bloqueio(uid, p.id) ?? Origem.bloqueioDeOrigem(meta, { canalId, userId: uid, squad, murais }) });
    }
  }
  return { lista, esquadraoDoMural, squad };
}

const linha = p => `**${p.json.meta.nome}** · rank ${p.json.meta.rank}${p.json.meta.nivelMinimo ? ` · nível ${p.json.meta.nivelMinimo}+` : ''}`;

function container(titulo, blocos, linhas, persona = null) {
  const c = new ContainerBuilder().setAccentColor(runtime.COR);
  c.addTextDisplayComponents(texto(`## ${titulo}`));
  for (const b of blocos.filter(Boolean)) {
    c.addSeparatorComponents(new SeparatorBuilder());
    if (persona?.imagemUrl && b === blocos[0]) c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(texto(b)).setThumbnailAccessory(new ThumbnailBuilder().setURL(persona.imagemUrl)));
    else c.addTextDisplayComponents(texto(b));
  }
  c.addSeparatorComponents(new SeparatorBuilder());
  for (const l of linhas) c.addActionRowComponents(l);
  return { components: [c], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
}

function lista(interaction) {
  const { lista: todas, esquadraoDoMural, squad } = doCanal(interaction);
  if (!todas.length) {
    const dica = esquadraoDoMural && squad?.id !== esquadraoDoMural
      ? `Este é o mural do CT dos **${nomeDoEsquadrao(esquadraoDoMural)}**: só os integrantes veem as missões dele.`
      : 'Não há missões para pegar neste canal agora.';
    return container('📍 Missões do local', [dica], []);
  }
  const abertas = todas.filter(p => !p.motivo);
  const fechadas = todas.filter(p => p.motivo);
  const blocos = [];
  if (esquadraoDoMural) blocos.push(`🪧 **Mural do CT · ${nomeDoEsquadrao(esquadraoDoMural)}**`);
  // As do NPC agrupadas por quem oferece
  const porNpc = new Map();
  for (const p of abertas) { const k = p.fonte === 'NPC' ? p.json.meta.origem.npcId : '_mural'; porNpc.set(k, [...(porNpc.get(k) ?? []), p]); }
  for (const [k, ms] of porNpc) {
    const persona = k === '_mural' ? null : store.persona(k);
    blocos.push(`${persona ? `### ${persona.nome}\n${persona.titulo ? `-# ${persona.titulo}\n` : ''}` : '### Disponíveis\n'}${ms.map(linha).join('\n')}`);
  }
  if (!abertas.length) blocos.push('Nenhuma missão disponível para você agora.');
  if (fechadas.length) blocos.push(`### Indisponíveis agora\n${fechadas.slice(0, 8).map(p => `-# ${p.json.meta.nome}: ${p.motivo}`).join('\n')}`);
  return container('📍 Missões do local', blocos, [select('ms:loc:ver', 'Ver uma missão', todas.map(p => ({ label: p.json.meta.nome.slice(0, 100), description: (p.motivo ?? `Rank ${p.json.meta.rank}`).slice(0, 100), value: p.id })))]);
}

function detalhe(interaction, id) {
  const p = doCanal(interaction).lista.find(x => x.id === id);
  if (!p) return lista(interaction);
  const m = p.json.meta;
  const persona = p.fonte === 'NPC' ? store.persona(m.origem.npcId) : null;
  const abertura = persona ? `**${persona.nome}**\n${persona.titulo ? `-# ${persona.titulo}\n` : ''}${m.oferta || m.descricao}` : (m.oferta || m.descricao);
  return container(m.nome, [
    abertura,
    `**Rank** ${m.rank}${m.nivelMinimo ? ` · **Nível** ${m.nivelMinimo}${m.nivelMaximo ? `–${m.nivelMaximo}` : '+'}` : ''}${m.repetivel ? ` · 🔁 repetível (a cada ${m.repetivel.cooldownHoras} h)` : ''}\n**Recompensa** ${recompensaTexto(p.json.recompensa, m)}\n-# ${Object.keys(p.json.etapas).length} etapas · a party do líder entra junto${p.fonte === 'MURAL' ? ' (só integrantes do esquadrão)' : ''}`,
    p.motivo ? `⛔ ${p.motivo}` : '',
  ], [new ActionRowBuilder().addComponents(botao(`ms:ace:${p.id}`, 'Aceitar missão', ButtonStyle.Success, Boolean(p.motivo)), botao('ms:loc:lista', '← Voltar'))], persona);
}

async function abrir(interaction) { return interaction.reply(lista(interaction)); }

// ms:loc:ver (select) | ms:loc:lista
async function acao(interaction, qual) {
  if (qual === 'ver') return interaction.update(detalhe(interaction, interaction.values?.[0]));
  return interaction.update(lista(interaction));
}

module.exports = { abrir, acao, doCanal };
