const { COLUMN_LETTERS } = require('./config');

// "C3" -> { col: 2, row: 2 }; retorna null se for inválido ou estiver fora do mapa da batalha
function parseCoord(text, { cols, rows }) {
  const m = /^([A-Za-z])(\d{1,2})$/.exec(String(text).trim());
  if (!m) return null;
  const col = COLUMN_LETTERS.indexOf(m[1].toUpperCase());
  const row = Number(m[2]) - 1;
  if (col < 0 || col >= cols || row < 0 || row >= rows) return null;
  return { col, row };
}

const formatCoord = ({ col, row }) => `${COLUMN_LETTERS[col]}${row + 1}`;

// Texto de ajuda com os limites do mapa, ex: "colunas A-H, linhas 1-8"
const boundsHint = ({ cols, rows }) => `colunas A-${COLUMN_LETTERS[cols - 1]}, linhas 1-${rows}`;

// Uma posição pode ter `size` N (inimigo grande): um quadrado N×N a partir dela, que é o canto de cima à esquerda.
// Sem `size`, é uma casa só.
const gap = (a, sizeA = 1, b, sizeB = 1) => Math.max(0, b - (a + sizeA - 1), a - (b + sizeB - 1));

// Sem diagonais: a distância é a soma dos passos horizontais e verticais (entre os lados mais próximos, se for grande)
const distance = (a, b) => gap(a.col, a.size, b.col, b.size) + gap(a.row, a.size, b.row, b.size);

// Mesma casa (ou, se alguém é grande, dividem alguma casa)
const samePos = (a, b) => distance(a, b) === 0;

// Todas as casas que uma posição ocupa
function cellsOf({ col, row, size = 1 }) {
  const cells = [];
  for (let dc = 0; dc < size; dc++) for (let dr = 0; dr < size; dr++) cells.push({ col: col + dc, row: row + dr });
  return cells;
}

const DIRECTIONS = {
  up: { dc: 0, dr: -1 },
  down: { dc: 0, dr: 1 },
  left: { dc: -1, dr: 0 },
  right: { dc: 1, dr: 0 },
};

module.exports = { parseCoord, formatCoord, boundsHint, distance, samePos, cellsOf, DIRECTIONS };
