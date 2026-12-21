// Relógio das missões diárias e semanais: um fuso fixo (o do servidor), não o do computador onde o bot roda.
// A meia-noite é calculada pelo próprio fuso (duas passadas com Intl), então o horário de verão nunca a desloca.
// `definirRelogio` existe para os testes e para "congelar" o tempo se um dia for preciso.
const TZ = 'America/Sao_Paulo';

let agoraFn = () => Date.now();
const definirRelogio = fn => { agoraFn = fn ?? (() => Date.now()); };
const agora = () => agoraFn();

const partes = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' });
function local(ts) {
  const p = Object.fromEntries(partes.formatToParts(new Date(ts)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second, dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}
const dois = n => String(n).padStart(2, '0');
const chaveDe = l => `${l.y}-${dois(l.m)}-${dois(l.d)}`;

// Deslocamento do fuso (ms) numa data: o que falta somar ao "relógio de parede" para chegar ao UTC
function deslocamento(ts) {
  const l = local(ts);
  return Date.UTC(l.y, l.m - 1, l.d, l.h, l.min, l.s) - Math.floor(ts / 1000) * 1000;
}

// O instante (UTC, ms) em que o relógio do fuso marca y-m-d 00:00. Duas passadas: a primeira chuta, a segunda corrige pelo offset daquele dia.
function meiaNoite(y, m, d) {
  const chute = Date.UTC(y, m - 1, d, 0, 0, 0);
  const primeira = chute - deslocamento(chute);
  return chute - deslocamento(primeira);
}

const chaveDoDia = (ts = agora()) => chaveDe(local(ts));

// Domingo da semana (a semana vai de domingo a sábado); a chave é a data desse domingo
function chaveDaSemana(ts = agora()) {
  const l = local(ts);
  const domingo = new Date(Date.UTC(l.y, l.m - 1, l.d - l.dow));
  return chaveDe({ y: domingo.getUTCFullYear(), m: domingo.getUTCMonth() + 1, d: domingo.getUTCDate() });
}

function proximaMeiaNoite(ts = agora()) {
  const l = local(ts);
  const amanha = new Date(Date.UTC(l.y, l.m - 1, l.d + 1));
  return meiaNoite(amanha.getUTCFullYear(), amanha.getUTCMonth() + 1, amanha.getUTCDate());
}

function proximoDomingo(ts = agora()) {
  const l = local(ts);
  const alvo = new Date(Date.UTC(l.y, l.m - 1, l.d + (7 - l.dow)));
  return meiaNoite(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, alvo.getUTCDate());
}

module.exports = { TZ, definirRelogio, agora, chaveDoDia, chaveDaSemana, proximaMeiaNoite, proximoDomingo, meiaNoite };
