/*
 * Paper teasers: inline-SVG stories (see _includes/teasers/*.liquid).
 *
 * A teaser is a <figure class="tz" data-end="ms"> holding an <svg>. Its parts
 * animate on one timeline, declared with data attributes (times in ms):
 *   data-in="t0[,dur]"              fade in (add class pop to scale in, rise to slide up)
 *   data-out="t0[,dur]"             fade out
 *   data-glow="t0,dur[,t0,dur…]"    brief flash (opacity rises and falls)
 *   data-draw="t0[,dur]"            draw a stroke: pathLength="1", or data-dash="on off" for a dashed one
 *   data-move="#path,t0,dur"        travel along a path (the element sits at 0,0); hidden when not moving
 *   data-tw="attr,from,to,t0[,dur];…"     tween numeric attributes
 *   data-count="from,to,t0[,dur[,dec]];…" count a number in the text (data-fmt="{}%" wraps it)
 *   data-ease="lin|io|out"          easing for draw / move / tw / count
 *
 * The markup holds the last frame, so without JavaScript the figure is simply
 * the finished diagram. With it, a teaser plays once when half of it is on
 * screen and holds its last frame; after that, moving the pointer across it
 * (or dragging sideways on touch) runs the story back and forth.
 */
(() => {
  const figs = [...document.querySelectorAll('.tz')];
  if (!figs.length) return;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ease = {
    lin: p => p,
    out: p => 1 - Math.pow(1 - p, 3),
    io: p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
    back: p => 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2),
  };
  const nums = s => s.split(',').map(Number);
  const tidy = (v, dec) => String(Number(v.toFixed(dec)));

  // segments of a tween: the latest one that has started wins; before all of them, the first one holds
  const segAt = (segs, t) => {
    let s = segs[0];
    for (const x of segs) if (t >= x.t0) s = x;
    return s;
  };

  // a dash pattern that shows only the first p of a dashed stroke of length L
  const dashed = (pat, L, p) => {
    const want = p * L;
    if (want <= 0) return `0 ${Math.ceil(L) + 1}`;
    const out = [];
    let acc = 0, i = 0;
    while (acc < want - 1e-6) {
      const seg = Math.min(pat[i % pat.length], want - acc);
      out.push(seg.toFixed(2));
      acc += seg;
      i++;
    }
    if (out.length % 2 === 0) out.push('0');
    out.push(String(Math.ceil(L) + 1));
    return out.join(' ');
  };

  function compile(el, fig) {
    const d = el.dataset;
    const it = { el, last: {}, pop: el.classList.contains('pop'), rise: el.classList.contains('rise') };
    const ez = ease[d.ease];
    if (d.in) { const [t0, dur = 350] = nums(d.in); it.in = [t0, dur]; }
    if (d.out) { const [t0, dur = 300] = nums(d.out); it.out = [t0, dur]; }
    if (d.glow) it.glow = nums(d.glow);
    if (d.draw) {
      const [t0, dur = 600] = nums(d.draw);
      it.draw = { t0, dur, ez: ez || ease.io };
      if (d.dash) { it.draw.pat = d.dash.split(/[\s,]+/).map(Number); it.draw.len = el.getTotalLength(); }
    }
    if (d.move) {
      const [sel, t0, dur] = d.move.split(',');
      const path = fig.querySelector(sel.trim());
      it.move = { path, len: path.getTotalLength(), t0: +t0, dur: +dur, ez: ez || ease.lin };
    }
    if (d.tw) {
      it.tw = {};
      d.tw.split(';').filter(s => s.trim()).forEach(s => {
        const [a, f, to, t0, dur = 500] = s.split(',');
        (it.tw[a.trim()] = it.tw[a.trim()] || []).push({ f: +f, to: +to, t0: +t0, dur: +dur });
      });
      it.twEz = ez || ease.io;
    }
    if (d.count) {
      it.count = d.count.split(';').filter(s => s.trim()).map(s => {
        const [f, to, t0, dur = 600, dec = 0] = nums(s);
        return { f, to, t0, dur, dec };
      });
      it.fmt = d.fmt || '{}';
      it.countEz = ez || ease.io;
    }
    return it;
  }

  function render(it, t) {
    const { el } = it, st = el.style;
    let op = 1, tf = '';
    if (it.in) {
      const p = clamp((t - it.in[0]) / it.in[1]);
      op *= ease.out(p);
      if (it.pop) tf += ` scale(${(0.55 + 0.45 * ease.back(p)).toFixed(3)})`;
      if (it.rise) tf += ` translateY(${((1 - ease.out(p)) * 5).toFixed(2)}px)`;
    }
    if (it.out) op *= 1 - ease.out(clamp((t - it.out[0]) / it.out[1]));
    if (it.glow) {
      let g = 0;
      for (let i = 0; i < it.glow.length; i += 2) {
        const p = (t - it.glow[i]) / it.glow[i + 1];
        if (p > 0 && p < 1) g = Math.max(g, Math.sin(Math.PI * p));
      }
      op *= g;
    }
    if (it.move) {
      const m = it.move, p = (t - m.t0) / m.dur;
      if (p <= 0 || p >= 1) op = 0;
      else {
        const pt = m.path.getPointAtLength(m.len * m.ez(p));
        tf = `translate(${pt.x.toFixed(2)}px,${pt.y.toFixed(2)}px)` + tf;
        op *= clamp(Math.min(p, 1 - p) * 12);
      }
    }
    if (it.draw) {
      const w = it.draw, p = w.ez(clamp((t - w.t0) / w.dur));
      if (p !== it.last.draw) {
        it.last.draw = p;
        if (w.pat) st.strokeDasharray = dashed(w.pat, w.len, p);
        else { st.strokeDasharray = '1 1'; st.strokeDashoffset = (1 - p).toFixed(4); }
      }
      if (p <= 0) op = 0; // round caps would otherwise leave a dot
    }
    if (it.tw) {
      for (const a in it.tw) {
        const s = segAt(it.tw[a], t), p = it.twEz(clamp((t - s.t0) / s.dur));
        const v = (s.f + (s.to - s.f) * p).toFixed(2);
        if (v !== it.last[a]) { it.last[a] = v; el.setAttribute(a, v); }
      }
    }
    if (it.count) {
      const s = segAt(it.count, t), p = it.countEz(clamp((t - s.t0) / s.dur));
      const txt = it.fmt.replace('{}', tidy(s.f + (s.to - s.f) * p, s.dec));
      if (txt !== it.last.count) { it.last.count = txt; el.textContent = txt; }
    }
    const o = op.toFixed(3);
    if (o !== it.last.op) { it.last.op = o; st.opacity = o; }
    if (tf !== it.last.tf) { it.last.tf = tf; st.transform = tf; }
  }

  const SEL = '[data-in],[data-out],[data-glow],[data-draw],[data-move],[data-tw],[data-count]';
  const live = new Set();

  class Teaser {
    constructor(fig) {
      this.fig = fig;
      this.end = +fig.dataset.end || 10000;
      this.items = [...fig.querySelectorAll(SEL)].map(el => compile(el, fig));
      this.t = 0;
      this.done = false;
      this.held = false; // the pointer is driving the story
      fig.classList.add('tz-on');
      this.seek(0);
    }
    seek(t) {
      this.t = Math.max(0, Math.min(this.end, t));
      for (const it of this.items) render(it, this.t);
      this.fig.style.setProperty('--tz-p', (this.t / this.end).toFixed(4));
    }
    tick(dt) {
      this.seek(this.t + dt);
      if (this.t >= this.end) this.finish();
    }
    finish() {
      this.done = true;
      live.delete(this);
      this.fig.classList.add('tz-done');
    }
  }

  let raf = 0, last = 0;
  const loop = now => {
    const dt = Math.min(64, now - last);
    last = now;
    live.forEach(s => s.tick(dt));
    raf = live.size ? requestAnimationFrame(loop) : 0;
  };
  const wake = () => {
    if (!raf && live.size) { last = performance.now(); raf = requestAnimationFrame(loop); }
  };

  const scenes = new Map();
  figs.forEach(fig => {
    try {
      const s = new Teaser(fig);
      scenes.set(fig, s);
      fig.tzSeek = t => s.seek(t); // for checking a frame from the console
    } catch (e) {
      fig.classList.remove('tz-on');
    }
  });

  if (reduce || !('IntersectionObserver' in window)) {
    scenes.forEach(s => { s.seek(s.end); s.finish(); });
  } else {
    // play once half of it is on screen; pause while it is scrolled away
    const seen = new IntersectionObserver(entries => {
      entries.forEach(e => {
        const s = scenes.get(e.target);
        if (!s || s.done) return;
        if (e.isIntersecting && e.intersectionRatio >= 0.5) { live.add(s); wake(); }
        else live.delete(s);
      });
    }, { threshold: [0, 0.5] });
    scenes.forEach((s, fig) => seen.observe(fig));
  }

  // after the first showing, the pointer runs the story back and forth
  scenes.forEach((s, fig) => {
    let glide = 0, drag = null, dragged = 0;
    const at = x => {
      const r = fig.getBoundingClientRect();
      return clamp(((x - r.left) / r.width - 0.04) / 0.92);
    };
    const take = v => {
      if (!s.done) return;
      if (glide) { cancelAnimationFrame(glide); glide = 0; }
      if (!s.held) { s.held = true; fig.classList.add('tz-scrub'); }
      s.seek(v * s.end);
    };
    // let go: run on to the last frame, then hold again
    const release = () => {
      if (!s.held || glide) return;
      const from = s.t, t0 = performance.now(), dur = 300 + 900 * (1 - from / s.end);
      const step = now => {
        const k = Math.min(1, (now - t0) / dur);
        s.seek(from + (s.end - from) * ease.out(k));
        if (k < 1) { glide = requestAnimationFrame(step); return; }
        glide = 0;
        s.held = false;
        fig.classList.remove('tz-scrub');
      };
      glide = requestAnimationFrame(step);
    };
    fig.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') {
        if (e.movementX || e.movementY) take(at(e.clientX));
        return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.on && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) drag.on = true;
      if (drag.on) take(at(e.clientX));
    });
    fig.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') release(); });
    fig.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') drag = { x: e.clientX, y: e.clientY, on: false }; });
    const up = () => { if (drag && drag.on) { dragged = performance.now(); release(); } drag = null; };
    fig.addEventListener('pointerup', up);
    fig.addEventListener('pointercancel', up);
    // a sideways drag is not a tap on the link around the figure
    fig.addEventListener('click', e => {
      if (performance.now() - dragged < 500) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  });
})();
