// Liga o bot e o mantém atualizado com a main do GitHub (npm run auto, só no computador que hospeda o bot).
// Antes de atualizar, copia data/ para backups/. Se a versão nova não ligar, volta para a anterior.
const { spawn, execFileSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const CHECK_MS = 60_000;
const START_TIMEOUT_MS = 90_000;
const STABLE_MS = 15_000; // depois de ficar online, precisa se manter de pé por esse tempo
const KEEP_BACKUPS = 20;

let bot = null;
let badCommit = null; // versão que não ligou: espera um commit novo
let lastWarning = '';

const log = msg => console.log(`[atualizador ${new Date().toLocaleTimeString('pt-BR')}] ${msg}`);
const warnOnce = msg => { if (msg !== lastWarning) log(msg); lastWarning = msg; };
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const run = cmd => execSync(cmd, { cwd: ROOT, stdio: 'inherit' });

// Resolve true quando o bot fica online e continua de pé; false se ele cair ou demorar demais
function startBot() {
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['index.js'], { cwd: ROOT, stdio: ['inherit', 'pipe', 'inherit'] });
    bot = child;
    // Travou sem conectar: encerra, para a próxima verificação tentar de novo
    let timer = setTimeout(() => { resolve(false); stopBot(); }, START_TIMEOUT_MS);
    let online = false;
    child.stdout.on('data', chunk => {
      process.stdout.write(chunk);
      if (online || !chunk.toString().includes('Online como')) return;
      online = true;
      clearTimeout(timer);
      timer = setTimeout(() => resolve(true), STABLE_MS);
    });
    child.on('exit', code => {
      clearTimeout(timer);
      resolve(false);
      if (bot !== child) return; // parado de propósito
      bot = null;
      log(`O bot parou (código ${code}). Tento ligar de novo na próxima verificação.`);
    });
  });
}

function stopBot() {
  const child = bot;
  bot = null;
  if (!child || child.exitCode !== null) return Promise.resolve();
  return new Promise(resolve => { child.once('exit', resolve); child.kill(); });
}

function backupData() {
  const data = path.join(ROOT, 'data');
  if (!fs.existsSync(data)) return;
  const dir = path.join(ROOT, 'backups');
  fs.cpSync(data, path.join(dir, new Date().toISOString().replace(/[:.]/g, '-')), { recursive: true });
  for (const old of fs.readdirSync(dir).sort().slice(0, -KEEP_BACKUPS)) {
    fs.rmSync(path.join(dir, old), { recursive: true, force: true });
  }
}

// Instala pacotes e registra comandos só quando esses arquivos mudaram
function prepare(from, to) {
  const changed = git('diff', '--name-only', from, to).split('\n');
  if (changed.some(f => f === 'package.json' || f === 'package-lock.json')) run('npm install');
  if (changed.some(f => f.startsWith('commands/') || f === 'deploy-commands.js')) run('npm run deploy');
}

async function update() {
  git('fetch', '--quiet', 'origin', 'main');
  const current = git('rev-parse', 'HEAD');
  const latest = git('rev-parse', 'origin/main');
  if (current === latest || latest === badCommit) return;
  if (git('rev-list', '--count', `${latest}..${current}`) !== '0') return; // há commit local ainda não enviado
  if (git('branch', '--show-current') !== 'main') return warnOnce('A pasta não está na main: atualização pausada.');
  if (git('status', '--porcelain', '--untracked-files=no')) return warnOnce('Há mudanças sem commit nesta pasta: atualização pausada.');

  log(`Versão nova: ${git('log', '-1', '--format=%s (%an)', latest)}`);
  backupData();
  git('merge', '--ff-only', '--quiet', latest);
  await stopBot();
  let ok = false;
  try {
    prepare(current, latest);
    ok = await startBot();
  } catch (err) {
    log(err.message);
  }
  if (ok) return log('Atualizado.');

  badCommit = latest;
  log('A versão nova não ligou. Voltando para a anterior.');
  await stopBot();
  git('reset', '--keep', current);
  prepare(latest, current);
  await startBot();
}

async function loop() {
  try {
    await update();
    if (!bot) await startBot();
  } catch (err) {
    warnOnce(`Falha ao atualizar: ${err.message}`);
  }
  setTimeout(loop, CHECK_MS);
}

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { bot?.kill(); process.exit(); });

startBot().then(loop);
