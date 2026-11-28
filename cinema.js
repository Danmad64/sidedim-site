/* Cinema mode demo: a film on the main screen; while it's fullscreen the side screen fades dark
   (SideDim's 400 ms fade), with Ambient glow taking the colours at the film's edge. No libraries. */
(() => {
  const stage = document.getElementById("cStage");
  if (!stage) return;
  const canvas = document.getElementById("cCanvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  const dim = stage.querySelector(".c-side .dim"), glow = stage.querySelector(".c-side .glow");
  const full = document.getElementById("cFull"), glowBtn = document.getElementById("cGlow");
  const darkBtns = [...stage.querySelectorAll("[data-dark]")];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stacked = matchMedia("(max-width: 640px)");
  let fullscreen = false, dark = 0.95, ambient = true, visible = false, raf = 0, last = 0, started = false;

  // The film: a slow sunset over the sea, letterboxed like a real movie. Its colours drift, so the glow follows.
  const W = canvas.width, H = canvas.height, bar = Math.round(H * 0.12);
  function film(t) {
    const k = (Math.sin(t * 0.09) + 1) / 2;                      // 0..1 over ~70 s
    // A real sunset only moves between deep blue, magenta and orange — never through green.
    const top = `hsl(${245 - k * 15}, 50%, ${10 + k * 8}%)`;
    const mid = `hsl(${(325 + k * 45) % 360}, 70%, ${40 + k * 8}%)`;
    const low = `hsl(${22 + k * 14}, 92%, ${55 + k * 6}%)`;
    const g = ctx.createLinearGradient(0, bar, 0, H * 0.62);
    g.addColorStop(0, top); g.addColorStop(0.65, mid); g.addColorStop(1, low);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.62);
    const sunY = H * 0.5 + Math.sin(t * 0.05) * H * 0.04;          // the sun, half set
    ctx.fillStyle = `hsl(${40 + k * 8}, 100%, 72%)`;
    ctx.beginPath(); ctx.arc(W * 0.62, sunY, H * 0.11, 0, Math.PI * 2); ctx.fill();
    const s = ctx.createLinearGradient(0, H * 0.62, 0, H);       // the sea
    s.addColorStop(0, `hsl(${300 - k * 40}, 45%, 26%)`); s.addColorStop(1, "hsl(230, 50%, 8%)");
    ctx.fillStyle = s; ctx.fillRect(0, H * 0.62, W, H * 0.38);
    for (let i = 0; i < 26; i++) {                                // sun glitter on the water
      const y = H * 0.64 + i * 4.2, w = 70 - i * 1.6 + Math.sin(t * 1.3 + i) * 10;
      ctx.fillStyle = `rgba(255, ${190 - i * 3}, 120, ${0.5 - i * 0.017})`;
      ctx.fillRect(W * 0.62 - w / 2 + Math.sin(t * 0.8 + i * 1.7) * 6, y, Math.max(4, w), 1.6);
    }
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, bar); ctx.fillRect(0, H - bar, W, bar);   // letterbox
  }

  // Ambient glow, like the app (Overlay/AmbientGlow.cs): the film's edge facing the side screen is read as 20 cells,
  // each keeping its own colour (deep blue sky high, orange sun and sea low), and the colours glide between reads.
  const CELLS = 20;
  const cur = Array.from({ length: CELLS }, () => [30, 20, 50]);
  let target = cur.map(c => c.slice());
  function sampleEdge(st) {
    // side by side: the film's right edge (between the letterbox bars); stacked on a phone: its bottom edge, above the bar
    const d = st ? ctx.getImageData(0, H - bar - 8, W, 8).data : ctx.getImageData(W - 8, bar, 8, H - 2 * bar).data;
    const along = st ? W : H - 2 * bar, out = [];
    for (let c = 0; c < CELLS; c++) {
      const a0 = Math.floor(c * along / CELLS), a1 = Math.floor((c + 1) * along / CELLS);
      let r = 0, g = 0, b = 0, n = 0;
      for (let a = a0; a < a1; a += 2) for (let k = 0; k < 8; k += 2) {
        const i = st ? (k * W + a) * 4 : (a * 8 + k) * 4;
        r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
      }
      out.push((n ? [r / n, g / n, b / n] : [0, 0, 0]).map(v => Math.min(255, 30 + v * 1.1)));
    }
    target = out;
  }
  // The light fades away from the edge with the app's curve, (1 - x)^2.4, over about a third of the screen.
  const falloff = depth => Array.from({ length: 9 }, (_, i) => { const x = i / 8; return `rgba(0,0,0,${Math.pow(1 - x, 2.4).toFixed(3)}) ${(x * depth * 100).toFixed(1)}%`; }).join(", ");
  let maskFor = null;
  function paintGlow(st) {
    if (maskFor !== st) { maskFor = st; glow.style.webkitMaskImage = glow.style.maskImage = `linear-gradient(${st ? 180 : 90}deg, ${falloff(st ? 0.42 : 0.34)})`; }
    for (let i = 0; i < CELLS; i++) for (let k = 0; k < 3; k++) cur[i][k] += (target[i][k] - cur[i][k]) * 0.12;
    glow.style.background = `linear-gradient(${st ? 90 : 180}deg, ${cur.map((c, i) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0}) ${((i + 0.5) / CELLS * 100).toFixed(1)}%`).join(", ")})`;
  }

  function apply() {
    stage.toggleAttribute("data-full", fullscreen);
    dim.style.opacity = fullscreen ? dark : 0;
    glow.style.opacity = fullscreen && ambient ? 1 : 0;
    full.textContent = fullscreen ? "Leave fullscreen" : "Watch fullscreen";
    full.setAttribute("aria-pressed", String(fullscreen));
    full.classList.toggle("on", fullscreen);
    darkBtns.forEach(b => b.classList.toggle("on", +b.dataset.dark === dark));
    glowBtn.classList.toggle("on", ambient); glowBtn.setAttribute("aria-pressed", String(ambient));
  }

  let lastSample = 0;
  function frame(now) {
    const t = now / 1000;
    film(t);
    if (now - lastSample > 220) { lastSample = now; sampleEdge(stacked.matches); }   // a few times a second, like the app
    paintGlow(stacked.matches);   // the glow comes from the edge facing the film: the left side, or the top on a phone
    if (visible && !reduce) raf = requestAnimationFrame(frame);
  }

  // The darkness slider (React Bits ElasticSlider, 5–95% like the app) reports here.
  window.addEventListener("sd:darkness", e => { dark = Math.max(0.05, Math.min(0.95, e.detail / 100)); if (!fullscreen) fullscreen = true; apply(); });
  full.addEventListener("click", () => { fullscreen = !fullscreen; apply(); });
  glowBtn.addEventListener("click", () => { ambient = !ambient; apply(); });
  darkBtns.forEach(b => b.addEventListener("click", () => { dark = +b.dataset.dark; if (!fullscreen) fullscreen = true; apply(); }));

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    cancelAnimationFrame(raf);
    if (visible) {
      raf = requestAnimationFrame(frame);
      // The first time you see it, the film goes fullscreen and the side screen fades down.
      if (!started) { started = true; setTimeout(() => { fullscreen = true; apply(); }, reduce ? 0 : 700); }
    }
  }, { threshold: 0.35 }).observe(stage);

  film(0); apply();
})();
