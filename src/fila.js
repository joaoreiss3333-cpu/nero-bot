// Uma tarefa de cada vez por id (ex.: por pessoa). Cada criarFila() é uma fila separada.
function criarFila() {
  const filas = new Map(); // id -> Promise da última tarefa
  return (id, tarefa) => {
    const vez = (filas.get(id) ?? Promise.resolve()).then(tarefa);
    const fim = vez.catch(() => {}).then(() => { if (filas.get(id) === fim) filas.delete(id); });
    filas.set(id, fim);
    return vez;
  };
}

module.exports = { criarFila };
