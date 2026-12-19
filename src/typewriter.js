// Эффект печатной машинки. Тап по тексту — допечатать сразу.
import { motion } from './motion.js';

export function typewrite(container, paragraphs, { speed = 34, onDone } = {}) {
  container.replaceChildren();
  const caret = document.createElement('span');
  caret.className = 'caret';

  let p = 0;
  let c = 0;
  let timer = 0;
  let done = false;
  let node = null;

  function finish() {
    if (done) return;
    done = true;
    clearTimeout(timer);
    container.replaceChildren(
      ...paragraphs.map((text) => {
        const el = document.createElement('p');
        el.textContent = text;
        return el;
      }),
    );
    container.lastChild?.appendChild(caret);
    container.removeEventListener('click', finish);
    onDone?.();
  }

  function step() {
    if (done) return;
    if (!node) {
      node = document.createElement('p');
      node.appendChild(document.createTextNode(''));
      container.appendChild(node);
      node.appendChild(caret);
    }
    const text = paragraphs[p];
    c += 1;
    node.firstChild.textContent = text.slice(0, c);
    const ch = text[c - 1];

    if (c >= text.length) {
      p += 1;
      c = 0;
      node = null;
      if (p >= paragraphs.length) return finish();
      timer = setTimeout(step, speed * 14);
      return;
    }
    // Паузы на знаках препинания делают ритм живым
    const pause = /[.!?…]/.test(ch) ? 9 : /[,;:—]/.test(ch) ? 4 : 1;
    timer = setTimeout(step, speed * pause * (0.7 + Math.random() * 0.6));
  }

  if (motion.reduced) {
    finish();
  } else {
    container.addEventListener('click', finish);
    step();
  }
  return { skip: finish };
}
