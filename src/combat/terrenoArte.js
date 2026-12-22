// Desenho do terreno no mapa da batalha (terreno.js). As estruturas já aparecem na arte do cenário: aqui elas só
// ganham um símbolo meio transparente no meio da casa (ou o ícone pintado de assets/terreno, quando existir), para o jogador saber qual casa conta. As marcas de
// magia (poça, chamas...) pintam a casa com a cor delas e levam o ícone do efeito que dão.
const fs = require('fs');
const path = require('path');
const { loadImage } = require('@napi-rs/canvas');
const terreno = require('./terreno');
const { loadEffectIcon } = require('./effectIcons');

const TRACO = 'rgba(12,10,8,0.85)';
const ALFA_ESTRUTURA = 0.8;
const ALFA_POR_ESTRUTURA = { agua: 0.55 }; // a gota é bem viva e o rio tem muitas casas: um pouco mais apagada
const TAM_ESTRUTURA = 0.56; // lado do ícone da estrutura, em relação à casa

// Símbolos das estruturas, num quadrado de lado `s` com o canto em (0, 0)
const SIMBOLOS = {
  arvore(ctx, s) { // copa redonda e tronco
    ctx.fillStyle = '#6fbf4a';
    ctx.fillRect(s * 0.44, s * 0.55, s * 0.12, s * 0.35);
    ctx.strokeRect(s * 0.44, s * 0.55, s * 0.12, s * 0.35);
    ctx.beginPath(); ctx.arc(s * 0.5, s * 0.4, s * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  },
  mato(ctx, s) { // três folhas finas
    ctx.fillStyle = '#b9d65a';
    for (const [x, h] of [[0.3, 0.55], [0.5, 0.75], [0.7, 0.5]]) {
      ctx.beginPath(); ctx.moveTo(x * s - s * 0.08, s * 0.9); ctx.quadraticCurveTo(x * s, s * (0.9 - h), x * s + s * 0.08, s * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  },
  casa(ctx, s) { // telhado e paredes
    ctx.fillStyle = '#e8d3a8';
    ctx.beginPath(); ctx.moveTo(s * 0.12, s * 0.48); ctx.lineTo(s * 0.5, s * 0.14); ctx.lineTo(s * 0.88, s * 0.48); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillRect(s * 0.22, s * 0.48, s * 0.56, s * 0.38); ctx.strokeRect(s * 0.22, s * 0.48, s * 0.56, s * 0.38);
  },
  pedra(ctx, s) {
    ctx.fillStyle = '#c4c0b8';
    ctx.beginPath();
    [[0.14, 0.82], [0.22, 0.42], [0.46, 0.2], [0.74, 0.3], [0.88, 0.62], [0.78, 0.84]].forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * s, y * s));
    ctx.closePath(); ctx.fill(); ctx.stroke();
  },
  moveis(ctx, s) { // caixote
    ctx.fillStyle = '#d6a05a';
    ctx.fillRect(s * 0.18, s * 0.22, s * 0.64, s * 0.6); ctx.strokeRect(s * 0.18, s * 0.22, s * 0.64, s * 0.6);
    ctx.beginPath(); ctx.moveTo(s * 0.18, s * 0.22); ctx.lineTo(s * 0.82, s * 0.82); ctx.moveTo(s * 0.82, s * 0.22); ctx.lineTo(s * 0.18, s * 0.82); ctx.stroke();
  },
  ondas(ctx, s, cor) {
    ctx.strokeStyle = cor; ctx.lineWidth = s * 0.11;
    for (const y of [0.38, 0.66]) {
      ctx.beginPath(); ctx.moveTo(s * 0.1, y * s);
      ctx.bezierCurveTo(s * 0.3, (y - 0.16) * s, s * 0.45, (y + 0.16) * s, s * 0.62, y * s);
      ctx.bezierCurveTo(s * 0.75, (y - 0.12) * s, s * 0.85, (y - 0.04) * s, s * 0.92, y * s);
      ctx.stroke();
    }
  },
  agua(ctx, s) { SIMBOLOS.ondas(ctx, s, '#7cc8ff'); },
  lava(ctx, s) { SIMBOLOS.ondas(ctx, s, '#ff7a2b'); },
  gelo(ctx, s) { // floco de neve
    ctx.strokeStyle = '#dff6ff'; ctx.lineWidth = s * 0.09;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      ctx.moveTo(s * 0.5 + Math.cos(a) * s * 0.36, s * 0.5 + Math.sin(a) * s * 0.36);
      ctx.lineTo(s * 0.5 - Math.cos(a) * s * 0.36, s * 0.5 - Math.sin(a) * s * 0.36);
    }
    ctx.stroke();
  },
  areia(ctx, s) { // redemoinho
    ctx.strokeStyle = '#f0c77a'; ctx.lineWidth = s * 0.09;
    ctx.beginPath();
    for (let t = 0; t <= 1; t += 0.02) {
      const a = t * Math.PI * 4, r = s * 0.36 * t;
      ctx[t ? 'lineTo' : 'moveTo'](s * 0.5 + Math.cos(a) * r, s * 0.5 + Math.sin(a) * r);
    }
    ctx.stroke();
  },
  abismo(ctx, s) { // buraco com seta para baixo
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.beginPath(); ctx.ellipse(s * 0.5, s * 0.55, s * 0.38, s * 0.26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = s * 0.08;
    ctx.beginPath(); ctx.moveTo(s * 0.5, s * 0.15); ctx.lineTo(s * 0.5, s * 0.6); ctx.moveTo(s * 0.35, s * 0.46); ctx.lineTo(s * 0.5, s * 0.62); ctx.lineTo(s * 0.65, s * 0.46); ctx.stroke();
  },
  carregado(ctx, s) { // raio
    ctx.fillStyle = '#ffe14a';
    ctx.beginPath();
    [[0.58, 0.08], [0.26, 0.55], [0.48, 0.55], [0.38, 0.92], [0.76, 0.4], [0.54, 0.4]].forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * s, y * s));
    ctx.closePath(); ctx.fill(); ctx.stroke();
  },
  escombros(ctx, s) { // pedrinhas
    ctx.fillStyle = '#b8ada0';
    for (const [x, y, r] of [[0.3, 0.68, 0.17], [0.62, 0.7, 0.2], [0.46, 0.4, 0.15]]) {
      ctx.beginPath(); ctx.arc(x * s, y * s, r * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  },
};

function simbolo(ctx, nome, x, y, s, alfa) {
  const desenhar = SIMBOLOS[nome];
  if (!desenhar) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alfa;
  ctx.strokeStyle = TRACO;
  ctx.lineWidth = Math.max(1.2, s * 0.07);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 3;
  desenhar(ctx, s);
  ctx.restore();
}

// Desenha o terreno da batalha no mapa. `L`: a geometria do mapa (image.js layoutOf).
async function desenharTerreno(ctx, L, battle) {
  if (!terreno.ligado(battle)) return;
  const st = terreno.estado(battle);
  const lado = Math.min(L.cellW, L.cellH);
  // Marcas de magia: a casa ganha a cor da marca e o ícone do efeito
  for (const [k, m] of Object.entries(st.marcas)) {
    const [col, row] = k.split(',').map(Number);
    const def = terreno.MARCAS[m.tipo];
    const x = col * L.cellW, y = row * L.cellH;
    ctx.save();
    ctx.globalAlpha = m.tipo === 'nevoa' ? 0.4 : 0.28;
    ctx.fillStyle = def.cor;
    ctx.fillRect(x + 1, y + 1, L.cellW - 1, L.cellH - 1);
    ctx.restore();
    // No meio da casa; se ela também tem estrutura, vai para o canto de baixo à direita para não ficar por cima
    const temEstrutura = !!st.base[k];
    const s = lado * (temEstrutura ? 0.4 : 0.5);
    const ix = temEstrutura ? x + L.cellW - s - 2 : x + (L.cellW - s) / 2;
    const iy = temEstrutura ? y + L.cellH - s - 2 : y + (L.cellH - s) / 2;
    const icone = def.icone && await loadEffectIcon(def.icone);
    if (icone) {
      ctx.save(); ctx.globalAlpha = 0.85; ctx.drawImage(icone, ix, iy, s, s); ctx.restore();
    } else simbolo(ctx, m.tipo, ix, iy, s, 0.9);
  }
  // Estruturas: símbolo meio transparente no meio da casa
  for (const [k, letra] of Object.entries(st.base)) {
    const [col, row] = k.split(',').map(Number);
    const s = lado * TAM_ESTRUTURA;
    const id = terreno.ESTRUTURAS[letra].id;
    const x = col * L.cellW + (L.cellW - s) / 2, y = row * L.cellH + (L.cellH - s) / 2;
    const arte = await arteDe(id);
    const alfa = ALFA_POR_ESTRUTURA[id] ?? ALFA_ESTRUTURA;
    if (arte) { ctx.save(); ctx.globalAlpha = alfa; ctx.drawImage(arte, x, y, s, s); ctx.restore(); }
    else simbolo(ctx, id, x, y, s, alfa);
  }
}

// Ícone pintado da estrutura (assets/terreno/<id>.png), se já existir. Sem ele, usa o símbolo desenhado em código.
const artes = new Map();
async function arteDe(id) {
  if (!artes.has(id)) {
    const arquivo = path.join(__dirname, '../../assets/terreno', id + '.png');
    artes.set(id, fs.existsSync(arquivo) ? await loadImage(arquivo).catch(() => null) : null);
  }
  return artes.get(id);
}

// Quem está no alto ganha uma setinha para cima, por cima da peça (desenhada depois dos jogadores)
function desenharAlto(ctx, L, battle) {
  const lado = Math.min(L.cellW, L.cellH);
  for (const p of battle.players.filter(q => q.hp > 0 && q.alto && q.pos)) {
    const x = p.pos.col * L.cellW + L.cellW / 2, y = p.pos.row * L.cellH + 2, s = lado * 0.16;
    ctx.save();
    ctx.fillStyle = '#ffe9a8'; ctx.strokeStyle = TRACO; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s, y + s); ctx.lineTo(x - s, y + s); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

// Imagem do cenário de um canal com a grade maior (20 × 12) e os ícones das estruturas, sem ninguém (comando /mapa).
// Canal sem cenário próprio: o mapa padrão da batalha. Retorna o Buffer JPG.
async function desenharCenario(channelId) {
  const { cenarioDoCanal } = require('./cenarios');
  const { loadArt } = require('./art');
  const arquivo = cenarioDoCanal(channelId);
  const { createCanvas } = require('@napi-rs/canvas');
  const COLS = 20, ROWS = 12, CASA = 60, W = COLS * CASA, H = ROWS * CASA;
  const cv = createCanvas(W, H), ctx = cv.getContext('2d');
  const img = arquivo ? await loadImage(path.join(__dirname, '../..', arquivo)) : await loadArt('battle_map');
  const esc = Math.max(W / img.width, H / img.height), sw = W / esc, sh = H / esc; // mesmo recorte do meio da batalha
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1;
  for (let c = 1; c < COLS; c++) { ctx.beginPath(); ctx.moveTo(c * CASA + 0.5, 0); ctx.lineTo(c * CASA + 0.5, H); ctx.stroke(); }
  for (let r = 1; r < ROWS; r++) { ctx.beginPath(); ctx.moveTo(0, r * CASA + 0.5); ctx.lineTo(W, r * CASA + 0.5); ctx.stroke(); }
  await desenharTerreno(ctx, { cellW: CASA, cellH: CASA }, { channelId, cols: COLS, rows: ROWS, players: [], summons: [] });
  return cv.toBuffer('image/jpeg', 88);
}

module.exports = { desenharTerreno, desenharAlto, desenharCenario, SIMBOLOS };
