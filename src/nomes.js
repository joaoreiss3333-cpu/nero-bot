// Acha cargos, canais e categorias do Discord pelo nome, sem ligar para emoji, enfeite, acento e letra diferente:
// "│・🔔〃：𝔑otificações" e "Notificações" são o mesmo nome. E diz quais cargos o bot nunca pode entregar.
const { PermissionFlagsBits: P } = require('discord.js');

// Letras que o NFKC não troca pelas comuns: versaletes (ʟᴇᴀᴋs) e letras brancas em bola ou quadrado (🅛🅴)
const VERSALETES = Object.fromEntries([...'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ'].map((c, i) => [c, 'abcdefghijklmnopqrstuvwyz'[i]]));
const BRANCAS = /[\u{1F150}-\u{1F169}\u{1F170}-\u{1F189}]/gu;
const letraBranca = c => { const n = c.codePointAt(0); return String.fromCharCode(97 + n - (n >= 0x1F170 ? 0x1F170 : 0x1F150)); };

// Só as letras e os números do nome, minúsculos e sem acento
const chave = nome => String(nome).replace(BRANCAS, letraBranca).replace(/\p{Extended_Pictographic}/gu, '')
  .normalize('NFKC').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/./gu, c => VERSALETES[c] ?? c).replace(/[^a-z0-9]/g, '');

// Procura `nome` na lista (cargos ou canais). Devolve { item } ou { problema } (texto para a staff): com dois iguais, não escolhe.
function achar(lista, nome, tipo = 'o cargo') {
  const itens = [...lista.values()].filter(i => chave(i.name) === chave(nome));
  if (itens.length === 1) return { item: itens[0] };
  if (itens.length) return { problema: `Há ${itens.length} parecidos com ${tipo} **${nome}** (${itens.map(i => `"${i.name}"`).join(', ')}). Deixe só um.` };
  const perto = [...lista.values()].filter(i => chave(i.name).includes(chave(nome))).slice(0, 3);
  return { problema: `Não achei ${tipo} **${nome}**${perto.length ? ` (parecido: ${perto.map(i => `"${i.name}"`).join(', ')})` : ''}.` };
}

// O membro tem o cargo com esse nome? Compara o nome inteiro ("Staff" não vale para "Staff de Eventos"); com dois iguais, não vale nenhum.
function temCargo(member, nome) {
  const { item } = achar(member?.guild?.roles.cache ?? new Map(), nome);
  return !!item && member.roles.cache.has(item.id);
}

// O primeiro emoji que o Discord aceita, tirado do nome de um cargo ("-ˏˋ 📰 ⁺₊°「Jornal」" → 📰), ou null
function emojiDe(nome) {
  for (const [m] of String(nome).matchAll(/\p{RI}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*/gu)) {
    const certo = [m, `${m}\uFE0F`].find(e => /^\p{RGI_Emoji}$/v.test(e));
    if (certo) return certo;
  }
  return null;
}

const PERMISSOES_DE_STAFF = [
  P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageMessages, P.ManageThreads, P.ManageWebhooks, P.ManageNicknames,
  P.ManageEvents, P.ManageGuildExpressions, P.KickMembers, P.BanMembers, P.ModerateMembers, P.MuteMembers, P.DeafenMembers, P.MoveMembers,
  P.ViewAuditLog, P.MentionEveryone,
].reduce((a, b) => a | b, 0n);

// O cargo dá algum poder de staff que nem todo mundo tem?
function deStaff(cargo) {
  const todos = cargo.guild?.roles?.everyone?.permissions?.bitfield ?? 0n;
  return !!((cargo.permissions?.bitfield ?? 0n) & ~todos & PERMISSOES_DE_STAFF);
}

// Por que o bot não pode entregar este cargo (texto) ou null
function naoEntrega(cargo) {
  if (deStaff(cargo)) return `O cargo "${cargo.name}" tem permissão de staff: o bot não entrega.`;
  if (!cargo.editable) return `O cargo "${cargo.name}" está acima do cargo do bot (ou é de outro bot): não consigo entregar.`;
  return null;
}

module.exports = { chave, achar, temCargo, emojiDe, deStaff, naoEntrega };
