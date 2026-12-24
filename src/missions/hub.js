// O painel /missoes: um comando só, com abas dentro do container (a última aba aberta é lembrada na ficha).
// Cada modelo de missão registra a sua aba com `registrarAba` (a História e as Em andamento estão aqui; as diárias, semanais e
// side quests entram pelo mesmo caminho). Tudo é uma mensagem só do jogador (ephemeral) que se atualiza a cada clique.
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorBuilder, TextDisplayBuilder, StringSelectMenuBuilder, MessageFlags,
} = require('discord.js');
const store = require('./store');
const R = require('./regras');
const runtime = require('./runtime');
const Origem = require('./origem');
const { getProfile, save } = require('../combat/profiles');
const { getItem } = require('../combat/items');
const { fmt } = require('../combat/economy');
const { fail } = require('../combat/ui');

const texto = c => new TextDisplayBuilder().setContent(c);
const abas = new Map(); // id -> { emoji, nome, ordem, render(userId, arg, interaction) -> { titulo?, blocos[], linhas[] }, acao?(interaction, partes) }

function registrarAba(id, def) { abas.set(id, { ordem: 50, ...def }); }
const abasEmOrdem = () => [...abas.entries()].sort((a, b) => a[1].ordem - b[1].ordem);

// ---------------- Peças ----------------

const botao = (id, label, estilo = ButtonStyle.Secondary, desligado = false) => new ButtonBuilder().setCustomId(id).setLabel(String(label).slice(0, 80)).setStyle(estilo).setDisabled(desligado);

function linhaDeAbas(atual) {
  const botoes = abasEmOrdem().map(([id, a]) => botao(`ms:aba:${id}`, `${a.emoji} ${a.nome}`, id === atual ? ButtonStyle.Primary : ButtonStyle.Secondary));
  const linhas = [];
  for (let i = 0; i < botoes.length; i += 5) linhas.push(new ActionRowBuilder().addComponents(botoes.slice(i, i + 5)));
  return linhas;
}

function montar({ titulo, blocos, linhas = [], aba }) {
  const c = new ContainerBuilder().setAccentColor(runtime.COR).addTextDisplayComponents(texto(`## ${titulo}`));
  for (const b of blocos.filter(Boolean)) c.addSeparatorComponents(new SeparatorBuilder()).addTextDisplayComponents(texto(b));
  c.addSeparatorComponents(new SeparatorBuilder());
  for (const l of linhaDeAbas(aba)) c.addActionRowComponents(l);
  for (const l of linhas) c.addActionRowComponents(l);
  return { components: [c], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
}

const select = (id, placeholder, opcoes) => new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).addOptions(opcoes.slice(0, 25)));

// `meta`: missão do mural também dá as estrelas a cada participante (rank de Cavaleiro Mágico)
const recompensaTexto = (r, meta = null) => [
  r.xp ? `✨ ${r.xp} XP` : '', r.moeda ? fmt(r.moeda) : '',
  ...(r.itens ?? []).map(i => `${getItem(i.itemId)?.emoji ?? '📦'} ${i.qtd}x ${getItem(i.itemId)?.name ?? i.itemId}`),
  r.estrelas ? `⭐ ${r.estrelas} ${r.estrelas === 1 ? 'estrela' : 'estrelas'} para o esquadrão${meta?.origem?.tipo === 'MURAL' ? ' e para cada participante' : ''}` : '',
].filter(Boolean).join(' · ') || 'nenhuma';

// ---------------- Abas de história (HISTORIA e EVENTO) ----------------

function disponiveis(userId, categoria) {
  // Missões que se pegam com NPC ou no mural do esquadrão não aparecem aqui: é só no /procurar, no lugar delas
  return store.publicadas().filter(p => p.json.meta.categoria === categoria && Origem.origemDe(p.json.meta).tipo === 'LIVRE').map(p => ({ ...p, motivo: runtime.bloqueio(userId, p.id) }));
}

function abaDeCategoria(categoria, aba, vazio) {
  return {
    render(userId, arg) {
      const lista = disponiveis(userId, categoria);
      if (arg) {
        const p = lista.find(x => x.id === arg);
        if (p) return detalhe(p, aba);
      }
      const abertas = lista.filter(p => !p.motivo);
      const fechadas = lista.filter(p => p.motivo);
      const linha = p => `**${p.json.meta.nome}** · rank ${p.json.meta.rank}${p.json.meta.nivelMinimo ? ` · nível ${p.json.meta.nivelMinimo}+` : ''}`;
      return {
        titulo: categoria === 'EVENTO' ? 'Missões · Eventos' : 'Missões · História',
        blocos: [
          abertas.length ? `### Disponíveis · ${abertas.length}\n${abertas.map(linha).join('\n')}` : vazio,
          fechadas.length ? `### Indisponíveis agora · ${fechadas.length}\n${fechadas.slice(0, 8).map(p => `-# ${p.json.meta.nome}: ${p.motivo}`).join('\n')}` : '',
        ],
        linhas: lista.length ? [select(`ms:ver:${aba}`, 'Ver uma missão', lista.map(p => ({ label: p.json.meta.nome.slice(0, 100), description: p.motivo ? p.motivo.slice(0, 100) : `Rank ${p.json.meta.rank}`, value: p.id })))] : [],
      };
    },
  };
}

function detalhe(p, aba) {
  const m = p.json.meta;
  const objetivos = Object.keys(p.json.etapas).length;
  return {
    titulo: m.nome,
    blocos: [
      `${m.descricao}`,
      `**Rank** ${m.rank}${m.nivelMinimo ? ` · **Nível** ${m.nivelMinimo}${m.nivelMaximo ? `–${m.nivelMaximo}` : '+'}` : ''}${m.repetivel ? ` · 🔁 repetível (a cada ${m.repetivel.cooldownHoras} h)` : ''}\n**Recompensa** ${recompensaTexto(p.json.recompensa, m)}\n-# ${objetivos} etapas · a party do líder entra junto`,
      p.motivo ? `⛔ ${p.motivo}` : '',
    ],
    linhas: [new ActionRowBuilder().addComponents(botao(`ms:ace:${p.id}`, 'Aceitar missão', ButtonStyle.Success, Boolean(p.motivo)), botao(`ms:aba:${aba}`, '← Voltar'))],
  };
}

registrarAba('historia', { emoji: '📜', nome: 'História', ordem: 40, ...abaDeCategoria('HISTORIA', 'historia', 'Nenhuma missão de história disponível no momento.') });
registrarAba('eventos', { emoji: '🎪', nome: 'Eventos', ordem: 45, ...abaDeCategoria('EVENTO', 'eventos', 'Nenhum evento aberto no momento.') });

// ---------------- Em andamento ----------------

registrarAba('andamento', {
  emoji: '🧭', nome: 'Em andamento', ordem: 90,
  render(userId, arg) {
    const cenas = store.cenasAtivasDe(userId).map(c => runtime.carregar(c.id)).filter(Boolean);
    if (arg) {
      const c = cenas.find(x => x.cena.id === arg);
      if (c) {
        const obj = R.objetivosVisiveis(c.missao, c.cena.estado);
        return {
          titulo: c.missao.meta.nome,
          blocos: [
            obj.map(o => `${o.feito ? '✅ ~~' : '⬜ '}${o.texto}${o.feito ? '~~' : ''}`).join('\n') || 'Sem objetivos ainda.',
            `**Grupo** ${c.cena.membros.map(id => getProfile(id).name ?? 'Aventureiro').join(', ')}\n**Recompensa** ${recompensaTexto(c.missao.recompensa, c.missao.meta)}`,
          ],
          linhas: [new ActionRowBuilder().addComponents(
            botao(`ms:rep:${c.cena.id}`, '📍 Reenviar o painel aqui', ButtonStyle.Primary),
            botao(`ms:abd:${c.cena.id}`, '🚪 Abandonar', ButtonStyle.Danger),
            botao('ms:aba:andamento', '← Voltar'),
          )],
        };
      }
    }
    return {
      titulo: 'Missões · Em andamento',
      blocos: [cenas.length ? cenas.map(c => `**${c.missao.meta.nome}** · rank ${c.missao.meta.rank}\n-# ${R.objetivosVisiveis(c.missao, c.cena.estado).filter(o => !o.feito).map(o => o.texto).join(' ') || '—'}`).join('\n\n') : 'Você não está em nenhuma missão agora. Pegue uma na aba **História**.'],
      linhas: cenas.length ? [select('ms:ver:andamento', 'Abrir uma missão', cenas.map(c => ({ label: c.missao.meta.nome.slice(0, 100), value: c.cena.id })))] : [],
    };
  },
});

// ---------------- Entrada ----------------

const abaLembrada = userId => (abas.has(getProfile(userId).missoesAba) ? getProfile(userId).missoesAba : 'historia');

function painel(userId, aba, arg) {
  const def = abas.get(aba) ?? abas.get('historia');
  const id = abas.has(aba) ? aba : 'historia';
  const p = def.render(userId, arg);
  return montar({ ...p, aba: id });
}

async function abrir(interaction, abaPedida) {
  const aba = abaPedida ?? abaLembrada(interaction.user.id);
  return interaction.reply(painel(interaction.user.id, aba));
}

async function handleHubComponent(interaction) {
  const [, acao, a, b] = interaction.customId.split(':');
  const uid = interaction.user.id;
  const mostrar = (aba, arg) => interaction.update(painel(uid, aba, arg));

  if (acao === 'aba') {
    getProfile(uid).missoesAba = a;
    save();
    return mostrar(a);
  }
  if (acao === 'ver') return mostrar(a, interaction.values?.[0]);
  if (acao === 'ace') return runtime.aceitar(interaction, a);
  if (acao === 'abd') return runtime.abandonar(interaction, a);
  if (acao === 'loc') return require('./procurar').acao(interaction, a);
  if (acao === 'join') return runtime.entrarNaCena(interaction, a);
  // Ações de uma aba registrada por outro modelo: ms:t:<aba>:<resto>
  if (acao === 't' && abas.get(a)?.acao) return abas.get(a).acao(interaction, b, { mostrar: (abaId, arg) => mostrar(abaId, arg) });
  return interaction.reply(fail('Esse botão não funciona mais.'));
}

module.exports = { registrarAba, abrir, painel, handleHubComponent, montar, botao, select, texto, recompensaTexto };
