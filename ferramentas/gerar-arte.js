// Gera UMA imagem pelo Codex (extensão do ChatGPT no VS Code, com login na sua própria conta).
// Uso: node ferramentas/gerar-arte.js <saida.png> "<pedido>" [imagem_de_exemplo ...]
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');

const [out, prompt, ...refs] = process.argv.slice(2);
if (!out || !prompt) {
  console.error('Uso: node ferramentas/gerar-arte.js <saida.png> "<pedido>" [imagem_de_exemplo ...]');
  process.exit(1);
}
if (fs.existsSync(out)) {
  console.error(`${out} já existe: escolha outro nome.`);
  process.exit(1);
}

const ext = path.join(os.homedir(), '.vscode', 'extensions');
const codex = (fs.existsSync(ext) ? fs.readdirSync(ext) : [])
  .filter(d => d.startsWith('openai.chatgpt-')).sort()
  .flatMap(d => {
    const bin = path.join(ext, d, 'bin');
    return fs.existsSync(bin) ? fs.readdirSync(bin).map(b => path.join(bin, b, process.platform === 'win32' ? 'codex.exe' : 'codex')) : [];
  })
  .filter(f => fs.existsSync(f)).pop();
if (!codex) {
  console.error('Não achei o Codex. Instale a extensão do ChatGPT (da OpenAI) no VS Code e faça login.');
  process.exit(1);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arte-'));
const logFile = path.join(dir, 'log.txt');
const log = fs.openSync(logFile, 'w');
const p = spawn(codex, ['exec', '--skip-git-repo-check', '-s', 'read-only', '-C', dir,
  ...refs.flatMap(r => ['-i', path.resolve(r)]), '-'], { stdio: ['pipe', log, log] });
p.stdin.end(`Use the built-in image_gen tool to generate exactly ONE image, then reply with the saved file path. Do not run any other commands.\n${prompt}`);
const kill = setTimeout(() => p.kill(), 12 * 60 * 1000);

console.log('Gerando, leva alguns minutos...');
p.on('close', () => {
  clearTimeout(kill);
  fs.closeSync(log);
  const text = fs.readFileSync(logFile, 'utf8');
  const id = /session id:\s*(\S+)/.exec(text)?.[1];
  const generated = id && path.join(os.homedir(), '.codex', 'generated_images', id);
  const file = generated && fs.existsSync(generated) && fs.readdirSync(generated).filter(f => f.endsWith('.png'))
    .map(f => path.join(generated, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!file) {
    console.error(`Não gerou (login, limite de imagens ou erro):\n${text.trim().slice(-600)}`);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.copyFileSync(file, out);
  console.log(`Pronto: ${out}`);
});
