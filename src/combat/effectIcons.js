// Ícones desenhados dos efeitos e das magias ativas (site/img/efeitos/<id>.png). Nas mensagens do Discord eles são **emojis do
// aplicativo** (não ocupam vaga de nenhum servidor): ao ligar, o bot envia os que faltam. Sem eles (envio falhou,
// prévia sem Discord, efeito sem arquivo) vale o emoji comum do efeito.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadImage } = require('@napi-rs/canvas');

const DIR = path.join(__dirname, '..', '..', 'site', 'img', 'efeitos');
const emojis = new Map(); // id do efeito -> '<:nome:id>'
const images = new Map(); // id do efeito -> Promise<Image | null>

const customEmoji = id => emojis.get(id) ?? null;
const hasIcon = id => fs.existsSync(path.join(DIR, `${id}.png`));

function loadEffectIcon(id) {
  if (!images.has(id)) images.set(id, loadImage(path.join(DIR, `${id}.png`)).catch(() => null));
  return images.get(id);
}

// O nome do emoji leva um pedaço do hash do arquivo: se o desenho mudar, o novo é enviado e o antigo é apagado.
async function registerEffectIcons(client) {
  const manager = client.application.emojis;
  const existing = [...(await manager.fetch()).values()];
  let sent = 0;
  for (const file of fs.readdirSync(DIR).filter(f => f.endsWith('.png'))) {
    const id = path.basename(file, '.png');
    try {
      const data = fs.readFileSync(path.join(DIR, file));
      const base = id.slice(0, 22); // nome de emoji tem no máximo 32 caracteres
      const name = `fx_${base}_${crypto.createHash('sha1').update(data).digest('hex').slice(0, 6)}`;
      let emoji = existing.find(e => e.name === name);
      if (!emoji) {
        emoji = await manager.create({ attachment: data, name });
        sent++;
        const old = new RegExp(`^fx_${base}_[0-9a-f]{6}$`);
        for (const e of existing.filter(e => old.test(e.name))) await manager.delete(e.id);
      }
      emojis.set(id, `<:${emoji.name}:${emoji.id}>`);
    } catch (err) {
      console.error(`Ícone do efeito "${id}" não registrado:`, err.message);
    }
  }
  console.log(`Ícones de efeitos prontos: ${emojis.size} (${sent} enviados agora).`);
}

module.exports = { customEmoji, hasIcon, loadEffectIcon, registerEffectIcons };
