/** Evenly scattered stars as one tiling SVG, identical on server and client. */
export const starField = (() => {
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const dots = Array.from({ length: 74 }, () => {
    const big = r() > 0.88;
    return `<circle cx='${(r() * 800).toFixed(1)}' cy='${(r() * 800).toFixed(1)}' r='${(big ? 1.3 : 0.55 + r() * 0.4).toFixed(2)}' fill='%23${r() > 0.75 ? 'ffe6cc' : 'dfe8ff'}' opacity='${(big ? 0.95 : 0.3 + r() * 0.45).toFixed(2)}'/>`;
  }).join('');
  return `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='800'>${dots}</svg>")`;
})();
