const query = window.matchMedia('(prefers-reduced-motion: reduce)');

export const motion = {
  get reduced() {
    return query.matches;
  },
  onChange(fn) {
    query.addEventListener?.('change', fn);
  },
};

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
