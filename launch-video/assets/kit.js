// Shared helpers. Everything drawn is a pure function of timeline time.
(function () {
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const outCubic = (u) => 1 - Math.pow(1 - u, 3);
  const inOut = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

  // Wraps each character so text can be typed by a seekable stagger.
  function chars(el) {
    const text = el.textContent;
    el.textContent = '';
    return [...text].map((c) => {
      const s = document.createElement('span');
      s.textContent = c;
      s.style.whiteSpace = 'pre-wrap';
      el.appendChild(s);
      return s;
    });
  }
  const typeIn = (tl, el, at, dur) => {
    const c = chars(el);
    tl.fromTo(c, { opacity: 0 }, { opacity: 1, duration: 0.01, stagger: dur / c.length, ease: 'none' }, at);
  };

  // Calls draw(t) for every frame of the scene, in any seek order.
  function onFrame(tl, duration, draw) {
    const p = { t: 0 };
    tl.to(p, { t: duration, duration, ease: 'none', onUpdate: () => draw(p.t) }, 0);
    draw(0);
  }

  function flarePos(f, t) {
    const u = clamp((t - f.t0) / f.dur);
    const e = f.ease ? f.ease(u) : outCubic(u);
    const hang = Math.max(0, t - f.t0 - f.dur);
    let x = f.x0 + (f.x1 - f.x0) * e + Math.sin(u * 5 + f.seed) * 14 * (1 - u) * u * 4;
    let y = f.y0 + (f.y1 - f.y0) * e + hang * 9;
    if (f.gather && t > f.gather.t0) {
      const g = Math.pow(clamp((t - f.gather.t0) / f.gather.dur), 2.4);
      x += (f.gather.x - x) * g;
      y += (f.gather.y - y) * g;
    }
    return { x, y };
  }

  function drawFlare(ctx, f, t, cam) {
    if (t < f.t0 || (f.gather && t >= f.gather.t0 + f.gather.dur)) return;
    const s = f.size;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const now = flarePos(f, t);
    const flick = 0.88 + 0.12 * Math.sin(t * 47 + f.seed * 9);
    // light it throws on the air
    const R = s * 26 * flick;
    let g = ctx.createRadialGradient(now.x, now.y + cam, 0, now.x, now.y + cam, R);
    g.addColorStop(0, 'rgba(255,110,50,.55)'); g.addColorStop(0.25, 'rgba(255,91,46,.2)'); g.addColorStop(1, 'rgba(255,91,46,0)');
    ctx.fillStyle = g; ctx.fillRect(now.x - R, now.y + cam - R, R * 2, R * 2);
    // trail
    for (let i = 70; i > 0; i--) {
      const tt = t - i * 0.013;
      if (tt < f.t0) continue;
      const p = flarePos(f, tt), q = flarePos(f, tt + 0.013), k = 1 - i / 70;
      // two butt-capped strokes: a wide soft one and a hot core
      for (const [w, a] of [[1.5, 0.22], [0.6, 0.6]]) {
        ctx.strokeStyle = `rgba(255,${Math.round(80 + 120 * k)},${Math.round(36 + 90 * k * k)},${a * k * k})`;
        ctx.lineWidth = s * w * (0.35 + 0.65 * k);
        ctx.beginPath(); ctx.moveTo(p.x, p.y + cam); ctx.lineTo(q.x, q.y + cam); ctx.stroke();
      }
    }
    // sparks shed on the way
    const N = f.sparks || 90, span = f.span || f.dur + 1.6;
    for (let k = 0; k < N; k++) {
      const te = f.t0 + (k / N) * span, age = t - te, life = 0.5 + rnd(k + f.seed) * 0.9;
      if (age < 0 || age > life) continue;
      const p = flarePos(f, te), a = rnd(k * 3 + f.seed) * 6.283, v = s * (3 + rnd(k * 7) * 9);
      const x = p.x + Math.cos(a) * v * age, y = p.y + Math.sin(a) * v * age + s * 9 * age * age + cam;
      ctx.fillStyle = `rgba(255,${150 + Math.round(90 * rnd(k))},90,${1 - age / life})`;
      ctx.beginPath(); ctx.arc(x, y, s * 0.13 * (1.3 - age / life), 0, 7); ctx.fill();
    }
    g = ctx.createRadialGradient(now.x, now.y + cam, 0, now.x, now.y + cam, s * 2.4 * flick);
    g.addColorStop(0, '#fffaf0'); g.addColorStop(0.24, '#fff0cf'); g.addColorStop(0.4, 'rgba(255,160,80,.6)'); g.addColorStop(0.68, 'rgba(255,100,50,.16)'); g.addColorStop(1, 'rgba(255,91,46,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(now.x, now.y + cam, s * 2.4 * flick, 0, 7); ctx.fill();
    ctx.restore();
  }

  function sky(ctx, cam) {
    const g = ctx.createLinearGradient(0, 0, 0, 1080);
    const h = clamp(1 - cam / 1500);
    g.addColorStop(0, '#07080d'); g.addColorStop(0.55, `rgb(${11 + 5 * h},${13 + 9 * h},${24 + 20 * h})`); g.addColorStop(1, `rgb(${13 + 24 * h},${16 + 18 * h},${30 + 34 * h})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1920, 1080);
    for (let i = 0; i < 260; i++) {
      const y = (rnd(i * 2 + 1) * 1500 - 420) + cam * 0.22;
      if (y < -5 || y > 900) continue;
      ctx.fillStyle = `rgba(247,243,234,${0.15 + 0.6 * rnd(i * 5) * rnd(i * 9)})`;
      const r = 0.7 + rnd(i * 7) * 1.5;
      ctx.beginPath(); ctx.arc(rnd(i * 3 + 2) * 1920, y, r, 0, 7); ctx.fill();
    }
  }

  const ridge = (h) => (x) => h.y + Math.sin(x / h.w + h.p) * h.a + Math.sin(x / (h.w * 0.37) + h.p * 2) * h.a * 0.3;

  // One hill, lit from above by whatever flares are up.
  function hill(ctx, h, cam, lights) {
    const r = ridge(h), oy = cam * h.d;
    if (h.y - h.a * 1.4 + oy > 1080) return;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(0, 1085);
    for (let x = 0; x <= 1920; x += 12) ctx.lineTo(x, r(x) + oy);
    ctx.lineTo(1920, 1085); ctx.closePath();
    ctx.fillStyle = h.c; ctx.fill(); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      const R = 900 * (l.a ?? 1), y = Math.max(l.y, r(l.x) + oy - 700);
      const g = ctx.createRadialGradient(l.x, y, 0, l.x, y, R + 500);
      const a = 0.42 * (l.a ?? 1);
      g.addColorStop(0, `rgba(255,110,60,${a})`); g.addColorStop(0.5, `rgba(255,91,46,${a * 0.4})`); g.addColorStop(1, 'rgba(255,91,46,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1920, 1080);
    }
    ctx.restore();
  }

  // A small house with one window. s = width in px.
  function house(ctx, x, y, s, lit, person) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s / 100, s / 100);
    ctx.fillStyle = '#05060a';
    ctx.fillRect(-46, -58, 92, 70);
    ctx.beginPath(); ctx.moveTo(-58, -56); ctx.lineTo(0, -98); ctx.lineTo(58, -56); ctx.closePath(); ctx.fill();
    ctx.fillRect(22, -100, 13, 30);
    if (lit > 0) {
      const g = ctx.createLinearGradient(0, -50, 0, -12);
      g.addColorStop(0, `rgba(255,214,140,${lit})`); g.addColorStop(1, `rgba(255,160,80,${lit})`);
      ctx.fillStyle = g; ctx.fillRect(-26, -50, 52, 36);
      if (person) {
        ctx.fillStyle = '#1a0d08';
        ctx.beginPath(); ctx.arc(-5, -33, 6.2, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-18, -14); ctx.quadraticCurveTo(-17, -26, -5, -26); ctx.quadraticCurveTo(6, -26, 8, -14); ctx.fill();
        ctx.beginPath(); ctx.moveTo(8, -15); ctx.lineTo(13, -26); ctx.lineTo(15, -26); ctx.lineTo(10, -14); ctx.fill();
        ctx.fillRect(-26, -16, 52, 2);
      }
      ctx.fillStyle = '#05060a'; ctx.fillRect(-0.8, -50, 1.6, person ? 6 : 36);
      ctx.fillRect(-26, -45, 52, 1.4);
    }
    ctx.restore();
  }

  window.Kit = { rnd, clamp, inOut, outCubic, chars, typeIn, onFrame, flarePos, drawFlare, sky, hill, ridge, house };
})();
