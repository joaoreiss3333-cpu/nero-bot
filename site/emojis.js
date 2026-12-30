// Troca, em toda a página, os emojis comuns pelos desenhos do bot (assets/emojis). Vale para o site e para a tela do Exame.
// O resto do código continua escrevendo o emoji comum: este arquivo observa a página e troca o que aparecer, antes de
// ser desenhado na tela. Emoji sem desenho continua como está. Campos de texto e listas (<option>) não aceitam imagem.
(() => {
  const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*/gu;
  const FORA = 'script, style, textarea, input, select, option, code, pre, svg, title, [contenteditable="true"]';
  const semDesenho = new Set(['©', '®', '™']);
  const chave = e => [...e].map(c => c.codePointAt(0).toString(16)).filter(h => h !== 'fe0f').join('-');

  function imagem(emoji) {
    const im = document.createElement('img');
    im.className = 'emoji-img';
    im.alt = emoji;
    im.onerror = () => { semDesenho.add(emoji); im.replaceWith(document.createTextNode(emoji)); };
    im.src = `/img/emojis/${chave(emoji)}.png`;
    return im;
  }

  function trocarTexto(no) {
    const texto = no.data;
    const achados = [...texto.matchAll(EMOJI)].filter(m => !semDesenho.has(m[0]));
    if (!achados.length || !no.parentElement || no.parentElement.closest(FORA)) return;
    const novo = document.createDocumentFragment();
    let fim = 0;
    for (const m of achados) {
      novo.append(texto.slice(fim, m.index), imagem(m[0]));
      fim = m.index + m[0].length;
    }
    novo.append(texto.slice(fim));
    no.replaceWith(novo);
  }

  function trocar(raiz) {
    if (raiz.nodeType === Node.TEXT_NODE) return trocarTexto(raiz);
    if (raiz.nodeType !== Node.ELEMENT_NODE || raiz.closest(FORA)) return;
    const andar = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    const textos = [];
    while (andar.nextNode()) textos.push(andar.currentNode);
    textos.forEach(trocarTexto);
  }

  new MutationObserver(mudancas => {
    for (const m of mudancas) {
      if (m.type === 'characterData') trocarTexto(m.target);
      else m.addedNodes.forEach(no => no.isConnected && trocar(no));
    }
  }).observe(document.body, { childList: true, characterData: true, subtree: true });
  trocar(document.body);
})();
