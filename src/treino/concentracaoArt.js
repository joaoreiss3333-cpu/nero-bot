// O cartão de resultado do treino de concentração, que o bot posta no canal quando a Atividade termina
// (o jogo em si é desenhado no navegador: site/atividade).
const { createCanvas } = require('@napi-rs/canvas');
const { TITLE, BODY } = require('../combat/art');

const GOLD = '#f2c94c', GREEN = '#7dff8f', RED = '#ff5a5a';

// Aleatório fixo (o fundo é sempre o mesmo)
function seeded(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }

function glow(x, cx, cy, r, color, alpha) {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.save(); x.globalAlpha = alpha; x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); x.restore();
}

// Fundo: céu noturno com anéis de meditação saindo do centro e estrelas
function background(x, w, h, cx, cy) {
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0a0e1f'); g.addColorStop(0.5, '#141a36'); g.addColorStop(1, '#090c19');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  glow(x, cx, cy, Math.max(w, h) * 0.6, '#2b3a8a', 0.35);
  x.strokeStyle = 'rgba(140,165,255,.07)'; x.lineWidth = 2;
  for (let r = 70; r < Math.max(w, h); r += 62) { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); }
  const rnd = seeded(42);
  for (let i = 0; i < 110; i++) {
    x.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.45})`;
    x.beginPath(); x.arc(rnd() * w, rnd() * h, 0.6 + rnd() * 1.4, 0, 7); x.fill();
  }
}

function text(x, str, px, py, { font, color = '#fff', align = 'left' } = {}) {
  x.save(); x.font = font; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'alphabetic';
  x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 7;
  x.fillText(str, px, py); x.restore();
}

// O cartão: anel da nota, letra do conceito e os números
async function renderResult({ score, grade, got, whites, blacks, avgSeconds, xp, name }) {
  const w = 800, h = 360;
  const canvas = createCanvas(w, h);
  const x = canvas.getContext('2d');
  background(x, w, h, 190, 190);
  x.fillStyle = GOLD; x.fillRect(0, 0, w, 4); x.fillRect(0, h - 4, w, 4);

  const cx = 190, cy = 190, R = 118;
  const color = score >= 0.75 ? GREEN : score >= 0.4 ? GOLD : RED;
  glow(x, cx, cy, R * 1.7, color, 0.25);
  x.lineWidth = 22; x.lineCap = 'round';
  x.strokeStyle = 'rgba(255,255,255,.1)'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
  if (score > 0.005) { x.strokeStyle = color; x.beginPath(); x.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, score)); x.stroke(); }
  text(x, grade, cx, cy + 36, { font: `130px ${TITLE}`, align: 'center' });
  text(x, `${Math.round(score * 100)}%`, cx, cy + 82, { font: `bold 30px ${BODY}`, color, align: 'center' });

  text(x, 'TREINO CONCLUÍDO', 360, 76, { font: `44px ${TITLE}`, color: GOLD });
  if (name) text(x, name, 360, 106, { font: `bold 22px ${BODY}`, color: 'rgba(255,255,255,.7)' });
  const rows = [
    ['Bolinhas de luz', `${got} de ${whites}`],
    ['Tempo médio por toque', avgSeconds ? `${avgSeconds.toFixed(1)}s` : '—'],
    ['Bolinhas pretas tocadas', `${blacks}`],
    ['XP ganho', xp > 0 ? `+${xp}` : '0'],
  ];
  rows.forEach(([label, value], i) => {
    const y = 160 + i * 52;
    text(x, label, 360, y, { font: `bold 26px ${BODY}`, color: 'rgba(255,255,255,.8)' });
    text(x, value, w - 50, y, { font: `34px ${TITLE}`, color: i === 2 && blacks ? RED : i === 3 ? GOLD : '#fff', align: 'right' });
    x.strokeStyle = 'rgba(255,255,255,.12)'; x.lineWidth = 1; x.beginPath(); x.moveTo(360, y + 14); x.lineTo(w - 50, y + 14); x.stroke();
  });
  return canvas.encode('jpeg', 90);
}

module.exports = { renderResult };
