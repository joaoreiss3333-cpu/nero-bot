// Ícones dos menus: o desenho de cada magia (site/img/magias/<id>.png), os dois menus da batalha (assets/ui/menu/<nome>.png)
// e o emblema de cada esquadrão (assets/esquadroes/<id>.png, para os CTs no /viajar) viram **emojis do aplicativo**. Ao ligar, o bot envia os que faltam.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const ROOT = path.join(__dirname, '..', '..');
const SOURCES = [
  { prefix: 'mg', dir: path.join(ROOT, 'site', 'img', 'magias') },
  { prefix: 'mn', dir: path.join(ROOT, 'assets', 'ui', 'menu') },
  { prefix: 'sq', dir: path.join(ROOT, 'assets', 'esquadroes') },
];
const emojis = new Map(); // 'mg:<id>', 'mn:<id>' ou 'sq:<id>' -> { id, name }

const abilityEmoji = id => emojis.get(`mg:${id}`) ?? null;
const menuEmoji = id => emojis.get(`mn:${id}`) ?? null;
const squadEmoji = id => emojis.get(`sq:${id}`) ?? null;

const hash = (data, size) => crypto.createHash('sha1').update(data).digest('hex').slice(0, size);

async function shrink(data) {
  const image = await loadImage(data);
  const canvas = createCanvas(128, 128);
  const scale = Math.min(128 / image.width, 128 / image.height);
  const w = image.width * scale, h = image.height * scale;
  canvas.getContext('2d').drawImage(image, (128 - w) / 2, (128 - h) / 2, w, h);
  return canvas.toBuffer('image/png');
}

// Nome do emoji (máximo 32): pedaço do id + hash do id (ids parecidos não se confundem) + hash do desenho
async function registerAbilityIcons(client) {
  const manager = client.application.emojis;
  const existing = [...(await manager.fetch()).values()];
  let sent = 0;
  for (const { prefix, dir } of SOURCES) {
    for (const file of fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.png')) : []) {
      const id = path.basename(file, '.png');
      try {
        const data = fs.readFileSync(path.join(dir, file));
        const tag = `_${hash(id, 5)}_`;
        const name = `${prefix}_${id.slice(0, 16)}${tag}${hash(data, 6)}`;
        let emoji = existing.find(e => e.name === name);
        if (!emoji) {
          emoji = await manager.create({ attachment: await shrink(data), name });
          sent++;
          for (const e of existing.filter(e => e.name.startsWith(`${prefix}_`) && e.name.includes(tag))) await manager.delete(e.id);
        }
        emojis.set(`${prefix}:${id}`, { id: emoji.id, name: emoji.name });
      } catch (err) {
        console.error(`Ícone "${id}" não registrado:`, err.message);
      }
    }
  }
  console.log(`Ícones das magias, menus e esquadrões prontos: ${emojis.size} (${sent} enviados agora).`);
}

module.exports = { abilityEmoji, menuEmoji, squadEmoji, emojis, registerAbilityIcons };
