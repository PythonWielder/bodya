// Topographic contour lines behind the page: marching squares over a few smooth hills.
(() => {
  const c = document.getElementById('contours'), g = c.getContext('2d'), S = 10;
  const hills = [[.92, .1, 260, 9], [.7, .32, 190, 5], [.04, .62, 300, 8], [.5, 1.02, 340, 9], [1, .8, 220, 6], [.3, .02, 160, -3]];
  function draw() {
    const w = innerWidth, h = document.body.offsetHeight, d = Math.min(2, devicePixelRatio || 1);
    c.width = w * d; c.height = h * d; g.scale(d, d);
    const z = (x, y) => hills.reduce((s, [a, b, r, k]) => s + k * Math.exp(-((x - a * w) ** 2 + (y - b * h) ** 2) / (2 * r * r)), 0) + .35 * Math.sin(x / 83 + y / 131) + .3 * Math.sin(y / 67 - x / 190);
    const cols = Math.ceil(w / S), rows = Math.ceil(h / S), v = [];
    for (let j = 0; j <= rows; j++) { v.push([]); for (let i = 0; i <= cols; i++) v[j].push(z(i * S, j * S)); }
    for (let n = -3; n < 14; n++) {
      const L = n * .8 + .05;
      g.beginPath();
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const q = [v[j][i], v[j][i + 1], v[j + 1][i + 1], v[j + 1][i]], p = [];
        const cut = (a, b, x0, y0, x1, y1) => { if ((q[a] > L) !== (q[b] > L)) { const t = (L - q[a]) / (q[b] - q[a]); p.push([(i + x0 + (x1 - x0) * t) * S, (j + y0 + (y1 - y0) * t) * S]); } };
        cut(0, 1, 0, 0, 1, 0); cut(1, 2, 1, 0, 1, 1); cut(2, 3, 1, 1, 0, 1); cut(3, 0, 0, 1, 0, 0);
        for (let k = 0; k + 1 < p.length; k += 2) { g.moveTo(...p[k]); g.lineTo(...p[k + 1]); }
      }
      g.strokeStyle = n % 5 ? 'rgba(168,101,44,.28)' : 'rgba(150,82,30,.5)'; g.lineWidth = n % 5 ? 1 : 2; g.stroke();
    }
  }
  draw(); addEventListener('load', draw);
  let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(draw, 150); });
})();
