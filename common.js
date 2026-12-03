// Shared helpers for index.html and detail.html: CSV loading, tooltips, line/area chart, small DOM helpers.
const fmt = d3.format(',');
const fmtP = (p) => (p >= 0.001 ? (+p).toFixed(3) : '<0.001');
const short = (b) => String(b).split('(')[0];
const sizeOf = (node) => Math.max(240, node.clientWidth || 600);
const TOPIC_COLORS = ['#0b5f63', '#20a39b', '#e0862f', '#8a63d2', '#1173c3', '#dc5448', '#6b7782', '#c2a15b'];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function tipFor(host) {
  let t = host.querySelector(':scope > .tip');
  if (!t) { t = el('div', 'tip'); host.append(t); }
  return {
    show(ev, lines) {
      const [x, y] = d3.pointer(ev, host);
      t.replaceChildren(...lines.filter((s) => s != null && s !== '').map((s, i) => el(i ? 'div' : 'b', null, s)));
      t.style.display = 'block';
      t.style.left = `${Math.max(0, Math.min(x + 12, host.clientWidth - t.offsetWidth - 4))}px`;
      t.style.top = `${y + 12}px`;
    },
    hide() { t.style.display = 'none'; },
  };
}

function fail(id, msg) {
  const host = document.getElementById(id);
  if (host) host.replaceChildren(el('p', 'fail', msg));
}

function legendInto(id, series) {
  document.getElementById(id).replaceChildren(...series.map((s) => { const sp = el('span'); const i = el('i'); i.style.background = s.color; sp.append(i, s.name); return sp; }));
}

// Smooth line + soft area chart over categorical x (the look of the reference dashboard).
function areaChart(host, { xs, series, yFmt, ref, aria, extra, height = 240 }) {
  const W = sizeOf(host), H = height, m = { t: 12, r: 16, b: 30, l: 50 };
  const x = d3.scalePoint().domain(xs).range([m.l, W - m.r]).padding(0.1);
  const all = series.flatMap((s) => s.values);
  let lo = d3.min(all), hi = d3.max(all);
  if (ref != null) { lo = Math.min(lo, ref); hi = Math.max(hi, ref); }
  const pad = (hi - lo) * 0.12 || 1;
  const y = d3.scaleLinear().domain([Math.max(0, lo - pad), hi + pad]).nice().range([H - m.b, m.t]);
  host.replaceChildren();
  const tip = tipFor(host);
  const svg = d3.select(host).insert('svg', ':first-child').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', aria);
  svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(yFmt).tickSize(-(W - m.l - m.r)))
    .call((g) => g.select('.domain').remove()).call((g) => g.selectAll('line').attr('stroke', '#edf0f3'))
    .call((g) => g.selectAll('text').attr('fill', 'var(--muted)').style('font-size', '11px'));
  const step = Math.ceil(xs.length * 44 / (W - m.l - m.r));
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickSize(0).tickPadding(10).tickValues(xs.filter((_, i) => i % Math.max(1, step) === 0)))
    .call((g) => g.select('.domain').attr('stroke', '#d5dbe1')).call((g) => g.selectAll('text').attr('fill', 'var(--muted)').style('font-size', '11px'));
  if (ref != null) svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(ref)).attr('y2', y(ref)).attr('stroke', '#7a8590').attr('stroke-dasharray', '4 4');
  const defs = svg.append('defs');
  series.forEach((s, i) => {
    const id = `${host.id}-g${i}`;
    const lg = defs.append('linearGradient').attr('id', id).attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
    lg.append('stop').attr('offset', '0%').attr('stop-color', s.color).attr('stop-opacity', 0.26);
    lg.append('stop').attr('offset', '100%').attr('stop-color', s.color).attr('stop-opacity', 0.02);
    const pts = s.values.map((v, j) => [x(xs[j]), y(v)]);
    svg.append('path').attr('d', d3.area().x((p) => p[0]).y0(H - m.b).y1((p) => p[1]).curve(d3.curveMonotoneX)(pts)).attr('fill', `url(#${id})`);
    svg.append('path').attr('d', d3.line().curve(d3.curveMonotoneX)(pts)).attr('fill', 'none').attr('stroke', s.color).attr('stroke-width', 2);
    svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', (p) => p[0]).attr('cy', (p) => p[1]).attr('r', 3.2).attr('fill', '#fff').attr('stroke', s.color).attr('stroke-width', 2);
  });
  const guide = svg.append('line').attr('y1', m.t).attr('y2', H - m.b).attr('stroke', '#b9c2ca').style('display', 'none');
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const j = d3.minIndex(xs, (v) => Math.abs(x(v) - px));
      guide.style('display', null).attr('x1', x(xs[j])).attr('x2', x(xs[j]));
      tip.show(ev, [String(xs[j]), ...series.map((s) => `${s.name}: ${yFmt(s.values[j])}`), extra ? extra(j) : null]);
    })
    .on('pointerleave', () => { guide.style('display', 'none'); tip.hide(); });
}

function loadAll(names) {
  return Promise.all(names.map((k) => d3.csv(`data/dash_${k}.csv`).then((rows) => [k, rows]))).then(Object.fromEntries);
}

function loadFailed(e) {
  console.error(e);
  document.querySelectorAll('.viz').forEach((v) => { v.textContent = '데이터 파일을 불러오지 못했습니다. 로컬에서는 이 폴더에서 python -m http.server 로 여세요.'; });
}

function onResize(node, fn) {
  let w0 = node.clientWidth, timer;
  new ResizeObserver(() => { const w = node.clientWidth; if (Math.abs(w - w0) < 4) return; w0 = w; clearTimeout(timer); timer = setTimeout(fn, 150); }).observe(node);
}
