// Emojis desenhados no lugar dos emojis padrão (assets/emojis/<códigos>.png, ex.: 2764.png ou 1f468-200d-1f373.png).
// São **emojis do aplicativo**: ao ligar, o bot envia os que faltam. A troca é feita na saída, em toda mensagem que o
// bot manda (texto, embeds e emojis de botões), então o código continua escrevendo o emoji comum, e ele vale sempre que
// o desenho não existir ou não tiver sido enviado.
// As peças de roupa têm ícone próprio (assets/emojis/<id da peça>.png, a arte de assets/roupas em 128x128): ele entra no
// lugar do emoji comum quando o nome da peça vem logo depois ("👖 **Calça do Yami**"). As Caixas de Roupas e os demais itens, idem (os itens: assets/emojis/<id>.png, com a moldura da raridade; ferramentas/molduras-itens.js).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = path.join(__dirname, '..', '..', 'assets', 'emojis');
const custom = new Map(); // chave do emoji -> { id, name }

const EMOJI = /\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?(?:‍\p{Extended_Pictographic}️?)*/gu;
const CODE = /(```[\s\S]*?```|`[^`\n]*`)/; // dentro de código o emoji personalizado apareceria como texto cru
const keyOf = emoji => [...emoji].map(c => c.codePointAt(0).toString(16)).filter(h => h !== 'fe0f').join('-');

// Nomes das peças de roupa, do maior para o menor ("Calça do Asta Evoluído" antes de "Calça do Asta")
let pieces = null;
function pieceIcon(emoji, after) {
  pieces ??= Object.entries(require('./outfits').outfitItems()).filter(([, i]) => i.outfit)
    .concat(Object.entries(require('./boxes').boxItems()))
    .concat(Object.entries(require('./items').ITEMS).filter(([, i]) => !i.outfit && !i.box && i.emoji))
    .map(([id, i]) => ({ id, name: i.name, emoji: i.emoji })).sort((a, b) => b.name.length - a.name.length);
  const rest = after.slice(0, 100).replace(/^ \**/, '');
  const piece = pieces.find(p => p.emoji === emoji && rest.startsWith(p.name));
  return piece && custom.get(piece.id);
}

// Limites do Discord: o emoji personalizado ocupa bem mais caracteres, então a troca para quando o texto encheria
const LIMITS = { content: 2000, textDisplays: 4000, title: 256, description: 4096, name: 256, value: 1024 };

function skinText(text, budget) {
  return text.split(CODE).map((part, i) => (i % 2 ? part : part.replace(EMOJI, (match, at) => {
    const e = pieceIcon(match, part.slice(at + match.length)) ?? custom.get(keyOf(match));
    if (!e) return match;
    const markup = `<:${e.name}:${e.id}>`;
    const cost = markup.length - match.length;
    if (cost > budget.left) return match;
    budget.left -= cost;
    return markup;
  }))).join('');
}

const within = (text, limit) => (typeof text === 'string' ? skinText(text, { left: limit - text.length }) : text);

const textDisplayLength = list => (list ?? []).reduce((n, c) => n + (c.type === 10 ? c.content.length : 0) + textDisplayLength(c.components), 0);

function skinEmojiField(emoji) {
  if (!emoji?.name || emoji.id) return emoji;
  const e = custom.get(keyOf(emoji.name));
  return e ? { id: e.id, name: e.name } : emoji;
}

function skinComponent(c, budget) {
  const out = { ...c };
  if (c.type === 10) out.content = skinText(c.content, budget);
  if (c.emoji) out.emoji = skinEmojiField(c.emoji);
  // Botão com o emoji escrito no começo do rótulo: o rótulo não desenha emoji personalizado, o campo `emoji` sim
  if (c.type === 2 && !c.emoji && c.label) {
    const [first] = c.label.match(EMOJI) ?? [];
    const e = first && c.label.startsWith(first) && custom.get(keyOf(first));
    if (e) {
      out.emoji = { id: e.id, name: e.name };
      out.label = c.label.slice(first.length).trim() || undefined;
    }
  }
  if (c.options) out.options = c.options.map(o => (o.emoji ? { ...o, emoji: skinEmojiField(o.emoji) } : o));
  if (c.components) out.components = c.components.map(x => skinComponent(x, budget));
  if (c.accessory) out.accessory = skinComponent(c.accessory, budget);
  return out;
}

function skinMessage(data) {
  const out = { ...data };
  if (data.content) out.content = within(data.content, LIMITS.content);
  if (data.components) {
    const budget = { left: LIMITS.textDisplays - textDisplayLength(data.components) };
    out.components = data.components.map(c => skinComponent(c, budget));
  }
  if (data.embeds) {
    out.embeds = data.embeds.map(e => ({
      ...e,
      ...(e.title && { title: within(e.title, LIMITS.title) }),
      ...(e.description && { description: within(e.description, LIMITS.description) }),
      ...(e.fields && { fields: e.fields.map(f => ({ ...f, name: within(f.name, LIMITS.name), value: within(f.value, LIMITS.value) })) }),
    }));
  }
  return out;
}

const MODAL = 9; // resposta de interação que abre um formulário: títulos e campos não desenham emoji personalizado

function skinRequest(options) {
  const { body, fullRoute } = options;
  if (!custom.size || !body || !/\/(messages|callback|webhooks)\b/.test(fullRoute)) return options;
  if (/\/interactions\/.+\/callback/.test(fullRoute)) {
    if (!body.data || body.type === MODAL) return options;
    return { ...options, body: { ...body, data: skinMessage(body.data) } };
  }
  return { ...options, body: skinMessage(body) };
}

// O desenho próprio de um item, para botões e menus (que não têm o nome ao lado para a troca automática)
const itemIcon = (id, fallback) => custom.get(id) ?? { name: fallback };

// Passa a trocar os emojis de tudo que o client enviar. Chamar antes do login.
function installEmojiSkin(client) {
  const request = client.rest.request.bind(client.rest);
  client.rest.request = options => {
    let skinned = options;
    try { skinned = skinRequest(options); } catch (err) { console.error('Troca de emojis falhou:', err.message); }
    return request(skinned);
  };
}

// O nome do emoji leva um pedaço do hash do arquivo: se o desenho mudar, o novo é enviado e o antigo é apagado.
async function registerEmojis(client) {
  if (!fs.existsSync(DIR)) return;
  const manager = client.application.emojis;
  const existing = [...(await manager.fetch()).values()];
  let sent = 0;
  for (const file of fs.readdirSync(DIR).filter(f => f.endsWith('.png'))) {
    const key = path.basename(file, '.png');
    try {
      const data = fs.readFileSync(path.join(DIR, file));
      const base = `e${key.replace(/-/g, '_').slice(0, 24)}`;
      const name = `${base}_${crypto.createHash('sha1').update(data).digest('hex').slice(0, 4)}`;
      let emoji = existing.find(e => e.name === name);
      if (!emoji) {
        emoji = await manager.create({ attachment: data, name });
        sent++;
        const old = new RegExp(`^${base}_[0-9a-f]{4}$`);
        for (const e of existing.filter(e => old.test(e.name))) await manager.delete(e.id);
      }
      custom.set(key, { id: emoji.id, name: emoji.name });
    } catch (err) {
      console.error(`Emoji "${key}" não registrado:`, err.message);
    }
  }
  console.log(`Emojis desenhados prontos: ${custom.size} (${sent} enviados agora).`);
}

module.exports = { itemIcon, installEmojiSkin, registerEmojis, skinRequest, keyOf, custom };
