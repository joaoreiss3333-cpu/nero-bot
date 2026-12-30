// O grimório aberto que serve de moldura para as imagens do bot (painel da batalha em livro.js e /perfil em profileImage.js):
// capa de couro, cantoneiras de trevo, duas páginas de pergaminho e a lombada. Quem usa escreve dentro de PAGE.
const { TITLE, BODY, drawCover } = require('./art');

const INK = '#0b090a', TEXT = '#1a1210', FADED = 'rgba(26,18,16,0.6)', GOLD = '#d6ab4e', PAPER = '#eadfc4', DANGER = '#a51f28';
const W = 1100, MID = W / 2, TOP = 36, HEAD = 96;
const PAGE = [{ x0: 74, x1: MID - 42 }, { x0: MID + 46, x1: W - 74 }]; // onde se escreve em cada página

function rounded(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

// Escreve e devolve a largura do texto
function write(ctx, text, x, y, { size = 28, font = BODY, color = TEXT, align = 'left', max = Infinity, min = 20, outline = 0 } = {}) {
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const set = () => { ctx.font = `${font === BODY ? 'bold ' : ''}${size}px ${font}`; };
  set();
  while (ctx.measureText(text).width > max && size > min) { size--; set(); }
  if (ctx.measureText(text).width > max) {
    while (text.length > 1 && ctx.measureText(`${text}…`).width > max) text = text.slice(0, -1).trimEnd();
    text += '…';
  }
  if (outline) { ctx.lineWidth = outline; ctx.strokeStyle = INK; ctx.strokeText(text, x, y); }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  return ctx.measureText(text).width; // largura de verdade, já com o tamanho ajustado
}

// Uma página: a borda de cima e a de baixo se curvam até a lombada. `drop` desce as folhas de baixo, que dão volume
function pagePath(ctx, side, bottom, drop = 0) {
  const outer = side ? W - 40 : 40, k = MID - outer, top = TOP + drop, end = bottom + drop;
  ctx.beginPath();
  ctx.moveTo(outer, top);
  ctx.bezierCurveTo(outer + k * 0.4, top - 10, outer + k * 0.85, top - 8, MID, top + 12);
  ctx.lineTo(MID, end + 8);
  ctx.bezierCurveTo(outer + k * 0.85, end - 10, outer + k * 0.4, end - 8, outer, end);
  ctx.closePath();
}

function drawBook(ctx, H, bottom, paper) {
  const leather = ctx.createLinearGradient(0, 0, 0, H);
  leather.addColorStop(0, '#4a2220'); leather.addColorStop(1, '#241010');
  rounded(ctx, 4, 4, W - 8, H - 8, 24); ctx.fillStyle = leather; ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.stroke();
  rounded(ctx, 15, 15, W - 30, H - 30, 15); ctx.lineWidth = 2.5; ctx.strokeStyle = GOLD; ctx.stroke();

  for (const drop of [12, 8, 4]) for (const side of [0, 1]) {
    pagePath(ctx, side, bottom, drop);
    ctx.fillStyle = drop === 8 ? '#b99f70' : '#e6d5ac'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = '#6b5232'; ctx.stroke();
  }
  for (const side of [0, 1]) {
    const x = side ? MID : 40, w = MID - 40;
    ctx.save();
    pagePath(ctx, side, bottom); ctx.clip();
    ctx.fillStyle = PAPER; ctx.fillRect(x, 0, w, H);
    if (paper) drawCover(ctx, paper, x, TOP - 12, w, bottom - TOP + 24);
    ctx.fillStyle = 'rgba(247,236,211,0.35)'; ctx.fillRect(x, 0, w, H);
    const fold = ctx.createLinearGradient(MID - 80, 0, MID + 80, 0); // sombra da lombada
    fold.addColorStop(0, 'rgba(60,35,15,0)'); fold.addColorStop(0.5, 'rgba(45,22,8,0.6)'); fold.addColorStop(1, 'rgba(60,35,15,0)');
    ctx.fillStyle = fold; ctx.fillRect(MID - 80, 0, 160, H);
    ctx.restore();
    pagePath(ctx, side, bottom); ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
  }
  // cantoneiras de metal com o trevo
  for (const [x, y, sx, sy] of [[4, 4, 1, 1], [W - 4, 4, -1, 1], [4, H - 4, 1, -1], [W - 4, H - 4, -1, -1]]) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(sx, sy);
    ctx.beginPath(); ctx.moveTo(0, 22); ctx.quadraticCurveTo(0, 0, 22, 0); ctx.lineTo(78, 0); ctx.lineTo(0, 78); ctx.closePath();
    ctx.fillStyle = GOLD; ctx.fill(); ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.stroke();
    ctx.fillStyle = INK;
    for (const [dx, dy] of [[0, -6 * sy], [-6, 3 * sy], [6, 3 * sy]]) { ctx.beginPath(); ctx.arc(26 + dx, 26 + dy, 5.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
}

// O título de uma página, com a linha embaixo
function pageHead(ctx, side, title) {
  const { x0, x1 } = PAGE[side];
  write(ctx, title, (x0 + x1) / 2, TOP + 52, { size: 46, font: TITLE, align: 'center', max: x1 - x0 - 40, min: 28 });
  ctx.fillStyle = 'rgba(26,18,16,0.28)';
  ctx.fillRect(x0, TOP + 84, x1 - x0, 2);
}

module.exports = { W, MID, TOP, HEAD, PAGE, INK, TEXT, FADED, GOLD, PAPER, DANGER, rounded, write, drawBook, pageHead };
