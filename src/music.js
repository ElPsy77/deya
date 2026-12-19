// Кнопка музыки. Никакого автоплея — звук включается только по нажатию.
export function setupMusic(button, src) {
  if (!src) return;
  button.hidden = false;
  let audio = null;

  button.addEventListener('click', async () => {
    if (!audio) {
      audio = new Audio(src);
      audio.loop = true;
      audio.volume = 0.6;
    }
    if (audio.paused) {
      try {
        await audio.play();
        button.setAttribute('aria-pressed', 'true');
        button.setAttribute('aria-label', 'Выключить музыку');
      } catch (err) {
        console.warn('Не удалось включить музыку', err);
      }
    } else {
      audio.pause();
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-label', 'Включить музыку');
    }
  });
}
