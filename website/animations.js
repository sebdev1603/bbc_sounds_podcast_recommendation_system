/* BBC Sounds Animation & Physics Engine
 * Ports all bespoke Tkinter/GDI+ animations from gui_parts/{effects,login_view,widgets,pages,detail_view}.py:
 * 1. Interactive DJ Vinyl Turntable (scratching, momentum, stylus sparks/gouges, speed-ramped shatter & fly-off)
 * 2. Sign-in Continue coil+launch+reveal & Sign-out page-to-Continue-button shrink+elastic bounce
 * 3. Two-phase outgoing + elastic incoming tab & pagination slides
 * 4. Seamless Card <-> Detail & Mini-Bar <-> Detail element-reuse hero morphs + detail UI bloom + settled hold
 * 5. Card Play -> Mini-Bar settled morph & Mini-Bar CRT TV turn-off beam on Dismiss
 * 6. Grid Insert (neighbor slot shift + drop-in) & Cover-sampled ~95-particle Evaporate with neighbor reflow
 */
(() => {
  const { t } = window.BBCI18n;

  // --- Exact Math Curves from gui_parts/theme.py ---

  function easeOutElastic(p, damping = 5.2, frequency = 1.15) {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    return 1 - Math.exp(-damping * p) * Math.cos(p * frequency * Math.PI * 2);
  }

  function easeInOutCubic(u) {
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  }

  function smoothstep(u) {
    const x = Math.max(0, Math.min(1, u));
    return x * x * (3 - 2 * x);
  }

  function lerp(a, b, u) {
    return a + (b - a) * u;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function cssVar(name, fallback = "#16171a") {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function parseHex(hex) {
    const s = String(hex || "").trim();
    if (s.startsWith("#") && s.length === 7) {
      return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
    }
    const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
    return [22, 23, 26];
  }

  function blendHex(c1, c2, u) {
    const t0 = clamp(u, 0, 1);
    const [r1, g1, b1] = parseHex(c1);
    const [r2, g2, b2] = parseHex(c2);
    const r = Math.round(r1 + (r2 - r1) * t0);
    const g = Math.round(g1 + (g2 - g1) * t0);
    const b = Math.round(b1 + (b2 - b1) * t0);
    return `rgb(${r},${g},${b})`;
  }

  function runLoop(durationMs, onFrame, onDone) {
    const start = performance.now();
    let last = start;
    let elapsed = 0;
    let cancelled = false;
    let rafId = null;

    function tick(now) {
      if (cancelled) return;
      const dt = clamp(now - last, 4, 42);
      last = now;
      elapsed = Math.min(durationMs, elapsed + dt);
      const p = durationMs <= 0 ? 1 : elapsed / durationMs;
      onFrame(p, dt / 1000);
      if (p < 1) {
        rafId = requestAnimationFrame(tick);
      } else if (onDone) {
        onDone();
      }
    }

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }

  // =========================================================================
  // 1. INTERACTIVE DJ VINYL TURNTABLE (Scratch, Sparks, Shatter & Fly-Off)
  // =========================================================================

  function createVinylController(canvasEl, fxCanvasEl, isReducedMotionFn) {
    let rafId = null;
    let fxRafId = null;
    let running = false;

    const normalTickSpeed = 30.0;
    const vinylDegPerTick = 2.2;
    const ringText = "LISTEN · DISCOVER · STREAM · SHARE · BBC SOUND · ";

    const spinState = {
      tick: 0,
      velocity: normalTickSpeed,
      lastTs: null,
    };

    const scratch = {
      active: false,
      lastAngle: 0,
      lastTime: 0,
      velocity: 0,
    };

    const wear = {
      totalDeg: 0,
      nextMarkDeg: 320,
      oneWayDeg: 0,
      oneWayDir: 0,
      marks: [], // { kind: 'arc'|'line', ... }
      shattered: false,
      flewOff: false,
      sparkUntil: 0,
    };

    function getGeom(cssW, cssH) {
      const unit = Math.min(cssW, cssH);
      const cx = cssW * 0.50;
      const cy = clamp(cssH * 0.49, unit * 0.46, unit * 0.52);
      const outerR = unit * 0.44;
      const midR = outerR * 0.82;
      const innerR = outerR * 0.65;
      const vinylR = outerR * 0.50;
      const labelR = vinylR * 0.36;
      const pivotX = cx + vinylR * 1.06;
      const pivotY = cy - vinylR * 0.92;
      const baseR = Math.max(14, vinylR * 0.20);
      const elbowX = pivotX - vinylR * 0.10;
      const elbowY = pivotY + vinylR * 0.74;
      const tipX = cx + vinylR * 0.60;
      const tipY = cy + vinylR * 0.18;
      const headX = tipX - vinylR * 0.09;
      const headY = tipY + vinylR * 0.08;
      const stylusRFrac = Math.hypot(headX - cx, headY - cy) / Math.max(1, vinylR);
      const stylusDeg = ((Math.atan2(headY - cy, headX - cx) * 180) / Math.PI + 360) % 360;
      return {
        cx, cy, unit, outerR, midR, innerR, vinylR, labelR,
        pivotX, pivotY, baseR, elbowX, elbowY, tipX, tipY, headX, headY,
        stylusRFrac, stylusDeg,
      };
    }

    function drawCircularRing(ctx, cx, cy, radius, text, rotDeg, color, fontPx) {
      ctx.save();
      ctx.font = `700 ${fontPx}px "BBC Reith Sans", "Segoe UI", sans-serif`;
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const step = 360 / text.length;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === " ") continue;
        const deg = rotDeg + i * step;
        const rad = ((deg - 90) * Math.PI) / 180;
        ctx.save();
        ctx.translate(cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius);
        ctx.rotate((deg * Math.PI) / 180);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }

    function drawVinylDisc(ctx, cx, cy, vinylR, labelR, vinylDeg, scaleY = 1.0) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, scaleY);

      // Disc body
      ctx.beginPath();
      ctx.arc(0, 0, vinylR, 0, Math.PI * 2);
      ctx.fillStyle = "#111215";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#2e3138";
      ctx.stroke();

      // Rotating specular sheen wedges
      const vRad = (vinylDeg * Math.PI) / 180;
      for (const base of [-25, -205]) {
        const a0 = vRad + (base * Math.PI) / 180;
        const a1 = a0 - (38 * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, vinylR - 3, a1, a0);
        ctx.closePath();
        ctx.fillStyle = "#24272e";
        ctx.fill();
      }

      // Glint arcs
      ctx.beginPath();
      ctx.arc(0, 0, vinylR * 0.84, vRad - 0.92, vRad - 0.60);
      ctx.strokeStyle = "#555a66";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, vinylR * 0.68, vRad - 4.10, vRad - 3.75);
      ctx.strokeStyle = "#4a4f5a";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Grooves
      for (const [frac, stroke] of [
        [0.92, "#292c33"],
        [0.81, "#1e2026"],
        [0.70, "#2c2f36"],
        [0.58, "#1e2026"],
        [0.47, "#2a2d34"],
      ]) {
        ctx.beginPath();
        ctx.arc(0, 0, vinylR * frac, 0, Math.PI * 2);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Scratches carved onto vinyl
      for (const mk of wear.marks) {
        if (mk.kind === "arc") {
          const sr = vinylR * mk.rFrac;
          const a0 = ((vinylDeg + mk.baseDeg) * Math.PI) / 180;
          const a1 = a0 + (mk.extDeg * Math.PI) / 180;
          ctx.beginPath();
          ctx.arc(0, 0, sr, Math.min(a0, a1), Math.max(a0, a1));
          ctx.strokeStyle = mk.col;
          ctx.lineWidth = mk.w;
          ctx.stroke();
        } else {
          const r1 = vinylR * mk.r1f;
          const r2 = vinylR * mk.r2f;
          const a1 = ((vinylDeg + mk.a1) * Math.PI) / 180;
          const a2 = ((vinylDeg + mk.a2) * Math.PI) / 180;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a1) * r1, Math.sin(a1) * r1);
          ctx.lineTo(Math.cos(a2) * r2, Math.sin(a2) * r2);
          ctx.strokeStyle = mk.col;
          ctx.lineWidth = mk.w;
          ctx.lineCap = "round";
          ctx.stroke();
        }
      }

      // Centre orange BBC Sounds label
      ctx.beginPath();
      ctx.arc(0, 0, labelR, 0, Math.PI * 2);
      ctx.fillStyle = "#ff751f";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#f7f7f7";
      ctx.stroke();

      ctx.save();
      ctx.rotate(vRad);
      // Label marker dot
      ctx.beginPath();
      ctx.arc(0, -labelR * 0.68, 3, 0, Math.PI * 2);
      ctx.fillStyle = "#111111";
      ctx.fill();

      ctx.fillStyle = "#f7f7f7";
      ctx.font = `800 ${Math.max(8, Math.round(labelR * 0.29))}px "BBC Reith Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("BBC", 0, -labelR * 0.44);

      ctx.save();
      ctx.rotate(Math.PI);
      ctx.fillStyle = "#111111";
      ctx.font = `800 ${Math.max(7, Math.round(labelR * 0.21))}px "BBC Reith Sans", sans-serif`;
      ctx.fillText("SOUNDS", 0, -labelR * 0.46);
      ctx.restore();
      ctx.restore();

      // Spindle hole
      const spR = Math.max(5, vinylR * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, spR, 0, Math.PI * 2);
      ctx.fillStyle = "#111111";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#f7f7f7";
      ctx.stroke();

      ctx.restore();
    }

    function drawTonearm(ctx, g, nowMs) {
      const { pivotX, pivotY, baseR, vinylR, elbowX, elbowY, tipX, tipY, headX, headY } = g;
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, baseR, 0, Math.PI * 2);
      ctx.fillStyle = "#2b2e35";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#7c808b";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pivotX, pivotY, baseR * 0.55, 0, Math.PI * 2);
      ctx.fillStyle = "#565b66";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#c7cbd4";
      ctx.stroke();

      // Counterweight stub
      ctx.beginPath();
      ctx.moveTo(pivotX, pivotY);
      ctx.lineTo(pivotX + baseR * 0.55, pivotY - baseR * 0.72);
      ctx.strokeStyle = "#aeb3bd";
      ctx.lineWidth = Math.max(5, Math.round(vinylR * 0.06));
      ctx.lineCap = "round";
      ctx.stroke();

      // Curved arm tube
      ctx.beginPath();
      ctx.moveTo(pivotX, pivotY);
      ctx.quadraticCurveTo(elbowX, elbowY, tipX, tipY);
      ctx.strokeStyle = "#c6cad2";
      ctx.lineWidth = Math.max(4, Math.round(vinylR * 0.045));
      ctx.lineCap = "round";
      ctx.stroke();

      // Headshell
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(headX, headY);
      ctx.strokeStyle = "#1f2126";
      ctx.lineWidth = Math.max(8, Math.round(vinylR * 0.09));
      ctx.lineCap = "butt";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(headX, headY, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = "#ff751f";
      ctx.fill();

      // Stylus spark flash when scratching
      if (nowMs < wear.sparkUntil) {
        for (const [angDeg, len, col] of [
          [20, 9, "#fff2cc"],
          [115, 8, "#ffb347"],
          [-55, 8, "#ffffff"],
        ]) {
          const ar = (angDeg * Math.PI) / 180;
          ctx.beginPath();
          ctx.moveTo(headX, headY);
          ctx.lineTo(headX + Math.cos(ar) * len, headY + Math.sin(ar) * len);
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.8;
          ctx.lineCap = "round";
          ctx.stroke();
        }
      }
    }

    function paintSingleFrame(now) {
      if (!canvasEl) return;
      const dpr = window.devicePixelRatio || 1;
      const cssW = canvasEl.clientWidth || 460;
      const cssH = canvasEl.clientHeight || 460;
      if (canvasEl.width !== Math.round(cssW * dpr) || canvasEl.height !== Math.round(cssH * dpr)) {
        canvasEl.width = Math.round(cssW * dpr);
        canvasEl.height = Math.round(cssH * dpr);
      }
      const ctx = canvasEl.getContext("2d");
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const g = getGeom(cssW, cssH);
      const tVal = spinState.tick;
      const vinylDeg = (tVal * vinylDegPerTick) % 360;

      // 3 concentric counter-rotating text rings
      drawCircularRing(ctx, g.cx, g.cy, g.outerR, ringText, tVal * 0.45, "#d2d5db", Math.max(11, Math.round(g.unit * 0.032)));
      drawCircularRing(ctx, g.cx, g.cy, g.midR, ringText, -tVal * 0.60, "#f7f7f7", Math.max(10, Math.round(g.unit * 0.028)));
      drawCircularRing(ctx, g.cx, g.cy, g.innerR, ringText, tVal * 0.80, "#ff751f", Math.max(9, Math.round(g.unit * 0.023)));

      if (wear.shattered || wear.flewOff) {
        // Empty turntable spindle + click-to-replace prompt
        const spR = Math.max(5, g.vinylR * 0.08);
        ctx.beginPath();
        ctx.arc(g.cx, g.cy, spR, 0, Math.PI * 2);
        ctx.fillStyle = "#1b1d22";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#6e7380";
        ctx.stroke();

        ctx.fillStyle = "#a8abb1";
        ctx.font = `600 ${Math.max(10, Math.round(g.vinylR * 0.115))}px "BBC Reith Sans", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(
          wear.flewOff ? "Vinyl flew off! Click to replace" : "Vinyl shattered! Click to replace",
          g.cx,
          g.cy + g.vinylR * 0.52
        );
      } else {
        drawVinylDisc(ctx, g.cx, g.cy, g.vinylR, g.labelR, vinylDeg, 1.0);
      }

      drawTonearm(ctx, g, now);
      ctx.restore();
    }

    function cancelFx() {
      if (fxRafId) {
        cancelAnimationFrame(fxRafId);
        fxRafId = null;
      }
      if (fxCanvasEl) {
        fxCanvasEl.classList.add("hidden");
        const ctx = fxCanvasEl.getContext("2d");
        ctx.clearRect(0, 0, fxCanvasEl.width, fxCanvasEl.height);
      }
    }

    function triggerFlyOff(spinDir, curVinylDeg, spinVelTicks) {
      wear.flewOff = true;
      scratch.active = false;
      wear.marks = [];
      if (!fxCanvasEl) return;

      const rect = canvasEl.getBoundingClientRect();
      const g = getGeom(rect.width, rect.height);
      const dpr = window.devicePixelRatio || 1;
      const winW = window.innerWidth;
      const winH = window.innerHeight;
      fxCanvasEl.width = Math.round(winW * dpr);
      fxCanvasEl.height = Math.round(winH * dpr);
      fxCanvasEl.classList.remove("hidden");
      const ctx = fxCanvasEl.getContext("2d");

      const dirSign = spinDir >= 0 ? 1 : -1;
      const spinDegS = Math.abs(spinVelTicks) * vinylDegPerTick;
      const speedT = clamp((spinDegS - 100) / 1000, 0, 1);
      const st = {
        x: rect.left + g.cx,
        y: rect.top + g.cy,
        vx: dirSign * (200 + 960 * speedT),
        vy: -(110 + 360 * speedT),
        ang: curVinylDeg,
        omega: dirSign * (260 + 940 * speedT),
        startT: performance.now(),
        lastT: performance.now(),
      };
      const gravity = 1060;

      function stepFly(now) {
        const dt = clamp((now - st.lastT) / 1000, 0.005, 0.036);
        st.lastT = now;
        st.vy += gravity * dt;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.ang = (st.ang + st.omega * dt) % 360;

        const wob = 1.0 - 0.15 * Math.abs(Math.sin(((now - st.startT) / 1000) * 14.0));
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, winW, winH);
        drawVinylDisc(ctx, st.x, st.y, g.vinylR, g.labelR, st.ang, wob);
        ctx.restore();

        const onScreen =
          st.x > -g.vinylR - 80 &&
          st.x < winW + g.vinylR + 80 &&
          st.y > -g.vinylR - 240 &&
          st.y < winH + g.vinylR + 90;
        if (onScreen) {
          fxRafId = requestAnimationFrame(stepFly);
        } else {
          cancelFx();
        }
      }
      fxRafId = requestAnimationFrame(stepFly);
    }

    function triggerShatter(spinDir) {
      wear.shattered = true;
      scratch.active = false;
      wear.marks = [];
      if (!fxCanvasEl) return;

      const rect = canvasEl.getBoundingClientRect();
      const g = getGeom(rect.width, rect.height);
      const dpr = window.devicePixelRatio || 1;
      const winW = window.innerWidth;
      const winH = window.innerHeight;
      fxCanvasEl.width = Math.round(winW * dpr);
      fxCanvasEl.height = Math.round(winH * dpr);
      fxCanvasEl.classList.remove("hidden");
      const ctx = fxCanvasEl.getContext("2d");

      const shCx = rect.left + g.cx;
      const shCy = rect.top + g.cy;
      const dirSign = spinDir >= 0 ? 1 : -1;
      const shards = [];

      function addShard(localPts, fillC, strokeC, radM, burstV, popV, omegaV, shrink = 0.72) {
        const cxs = localPts.reduce((s, p) => s + p[0], 0) / localPts.length;
        const cys = localPts.reduce((s, p) => s + p[1], 0) / localPts.length;
        const rel = localPts.map(([px, py]) => [(px - cxs) * shrink, (py - cys) * shrink]);
        const kick = 6 + Math.random() * 14;
        const sx = shCx + cxs + Math.cos(radM) * kick;
        const sy = shCy + cys + Math.sin(radM) * kick;
        const spread = radM + (Math.random() - 0.5) * 0.65;
        const vx = Math.cos(spread) * burstV - Math.sin(radM) * (80 + Math.random() * 110) * dirSign;
        const vy = Math.sin(spread) * burstV - popV;
        shards.push({ rel, sx, sy, vx, vy, ang: 0, omega: omegaV, fillC, strokeC });
      }

      function irregularAngles(count, offset = 0) {
        const ws = Array.from({ length: count }, () => 0.4 + Math.random() * 1.4);
        const tot = ws.reduce((a, b) => a + b, 0);
        let cur = offset;
        return ws.map((w) => {
          const nxt = cur + 360 * (w / tot);
          const pair = [cur, nxt];
          cur = nxt;
          return pair;
        });
      }

      // Outer, mid, orange label, and splinter shards (~68 total)
      irregularAngles(22, Math.random() * 20).forEach(([a0, a1], i) => {
        const am = (a0 + a1) * 0.5;
        const rIn = g.vinylR * (0.62 + Math.random() * 0.18);
        const rOut = g.vinylR * (0.94 + Math.random() * 0.06);
        const pts = [
          [rIn * Math.cos((a0 * Math.PI) / 180), rIn * Math.sin((a0 * Math.PI) / 180)],
          [rOut * Math.cos(((a0 + 2) * Math.PI) / 180), rOut * Math.sin(((a0 + 2) * Math.PI) / 180)],
          [rOut * Math.cos((am * Math.PI) / 180), rOut * Math.sin((am * Math.PI) / 180)],
          [rOut * Math.cos(((a1 - 2) * Math.PI) / 180), rOut * Math.sin(((a1 - 2) * Math.PI) / 180)],
          [rIn * Math.cos((a1 * Math.PI) / 180), rIn * Math.sin((a1 * Math.PI) / 180)],
        ];
        addShard(
          pts,
          i % 2 === 0 ? "#111216" : "#1b1d24",
          "#727b8c",
          (am * Math.PI) / 180,
          250 + Math.random() * 260,
          150 + Math.random() * 230,
          (Math.random() > 0.5 ? 1 : -1) * (200 + Math.random() * 360)
        );
      });

      irregularAngles(16, 12).forEach(([a0, a1], i) => {
        const am = (a0 + a1) * 0.5;
        const rIn = g.vinylR * 0.36;
        const rOut = g.vinylR * 0.64;
        const pts = [
          [rIn * Math.cos((am * Math.PI) / 180), rIn * Math.sin((am * Math.PI) / 180)],
          [rOut * Math.cos((a0 * Math.PI) / 180), rOut * Math.sin((a0 * Math.PI) / 180)],
          [rOut * Math.cos((a1 * Math.PI) / 180), rOut * Math.sin((a1 * Math.PI) / 180)],
        ];
        addShard(
          pts,
          i % 2 === 0 ? "#16181e" : "#21242d",
          "#666f80",
          (am * Math.PI) / 180,
          200 + Math.random() * 240,
          170 + Math.random() * 210,
          (Math.random() > 0.5 ? 1 : -1) * (230 + Math.random() * 340)
        );
      });

      irregularAngles(8, 5).forEach(([a0, a1]) => {
        const am = (a0 + a1) * 0.5;
        const rIn = g.vinylR * 0.10;
        const rOut = g.vinylR * 0.34;
        const pts = [
          [rIn * Math.cos((a0 * Math.PI) / 180), rIn * Math.sin((a0 * Math.PI) / 180)],
          [rOut * Math.cos((a0 * Math.PI) / 180), rOut * Math.sin((a0 * Math.PI) / 180)],
          [rOut * Math.cos((am * Math.PI) / 180), rOut * Math.sin((am * Math.PI) / 180)],
          [rOut * Math.cos((a1 * Math.PI) / 180), rOut * Math.sin((a1 * Math.PI) / 180)],
          [rIn * Math.cos((a1 * Math.PI) / 180), rIn * Math.sin((a1 * Math.PI) / 180)],
        ];
        addShard(
          pts,
          "#ff751f",
          "#f7f7f7",
          (am * Math.PI) / 180,
          175 + Math.random() * 210,
          200 + Math.random() * 190,
          (Math.random() > 0.5 ? 1 : -1) * (250 + Math.random() * 320)
        );
      });

      for (let i = 0; i < 20; i++) {
        const a = Math.random() * Math.PI * 2;
        const rc = g.vinylR * (0.25 + Math.random() * 0.7);
        const bx = rc * Math.cos(a);
        const by = rc * Math.sin(a);
        const sz = Math.max(3, g.vinylR * 0.035);
        addShard(
          [[bx - sz, by - sz * 0.4], [bx + sz, by], [bx - sz * 0.5, by + sz * 0.6]],
          i % 5 === 0 ? "#ff751f" : "#252933",
          "#8d95a6",
          a,
          330 + Math.random() * 320,
          180 + Math.random() * 260,
          (Math.random() > 0.5 ? 1 : -1) * 440,
          1.0
        );
      }

      const startT = performance.now();
      let lastT = startT;
      const gravity = 1400;

      function stepShatter(now) {
        const rawDt = clamp((now - lastT) / 1000, 0.005, 0.036);
        lastT = now;
        const elapsed = (now - startT) / 1000;

        // Speed-ramp matching login_view.py: fast crack -> dramatic slow-mo hang -> gravity fall!
        let tScale, gMult;
        if (elapsed < 0.09) {
          tScale = 1.45; gMult = 0.45;
        } else if (elapsed < 0.16) {
          const u = (elapsed - 0.09) / 0.07;
          const eu = 1 - (1 - u) * (1 - u);
          tScale = 1.45 - 1.34 * eu;
          gMult = 0.45 - 0.30 * eu;
        } else if (elapsed < 0.56) {
          tScale = 0.11; gMult = 0.15;
        } else if (elapsed < 0.76) {
          const u = (elapsed - 0.56) / 0.20;
          tScale = 0.11 + 1.04 * u * u;
          gMult = 0.15 + 0.85 * u * u;
        } else {
          tScale = 1.15; gMult = 1.0;
        }

        const dtS = rawDt * tScale;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, winW, winH);

        let anyVisible = false;
        for (const sh of shards) {
          sh.vy += gravity * gMult * dtS;
          sh.sx += sh.vx * dtS;
          sh.sy += sh.vy * dtS;
          sh.ang = (sh.ang + sh.omega * dtS) % 360;
          if (sh.sy < winH + 120) {
            anyVisible = true;
            const rad = (sh.ang * Math.PI) / 180;
            const ca = Math.cos(rad), sa = Math.sin(rad);
            ctx.beginPath();
            sh.rel.forEach(([px, py], idx) => {
              const x = sh.sx + px * ca - py * sa;
              const y = sh.sy + px * sa + py * ca;
              if (idx === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.closePath();
            ctx.fillStyle = sh.fillC;
            ctx.fill();
            ctx.strokeStyle = sh.strokeC;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
        ctx.restore();

        if (anyVisible) {
          fxRafId = requestAnimationFrame(stepShatter);
        } else {
          cancelFx();
        }
      }

      fxRafId = requestAnimationFrame(stepShatter);
    }

    function carveScratch(deltaDeg, curVinylDeg, g, nowMs) {
      const n = wear.marks.length;
      if (n >= 34) return;
      const severity = Math.min(1, n / 20);
      if (n >= 8 && n % 4 === 0) {
        const r1f = clamp(g.stylusRFrac + (Math.random() - 0.5) * (0.08 + 0.16 * severity), 0.41, 0.94);
        const r2f = clamp(r1f + (0.09 + 0.12 * Math.random()) * (Math.random() > 0.5 ? 1 : -1), 0.41, 0.94);
        const a1 = (g.stylusDeg - curVinylDeg + 360) % 360;
        const a2 = (a1 + (8 + 14 * Math.random()) * (deltaDeg >= 0 ? 1 : -1) + 360) % 360;
        wear.marks.push({
          kind: "line",
          r1f, a1, r2f, a2,
          col: severity > 0.55 ? "#dce2ed" : "#aab2c2",
          w: severity > 0.55 ? 1.5 : 1.2,
        });
      } else {
        const rFrac = clamp(g.stylusRFrac + (Math.random() - 0.5) * (0.05 + 0.19 * severity), 0.41, 0.95);
        const ext = (12 + 24 * Math.random() + 12 * severity) * (deltaDeg >= 0 ? 1 : -1);
        const baseDeg = (g.stylusDeg - curVinylDeg + 360) % 360;
        const col = severity < 0.30 ? "#8d95a6" : severity < 0.65 ? "#c2c9d6" : "#eef2f8";
        wear.marks.push({ kind: "arc", rFrac, baseDeg, extDeg: ext, col, w: severity > 0.65 ? 1.6 : 1.2 });
      }
      wear.sparkUntil = nowMs + 115;
      if (wear.marks.length >= 24 && !wear.shattered && !wear.flewOff) {
        triggerShatter(deltaDeg);
      }
    }

    function localPos(e) {
      const r = canvasEl.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    }

    canvasEl.addEventListener("pointerdown", (e) => {
      const p = localPos(e);
      const g = getGeom(p.w, p.h);
      const dist = Math.hypot(p.x - g.cx, p.y - g.cy);
      if (dist > g.outerR * 1.08) return;

      if (wear.shattered || wear.flewOff) {
        if (dist <= g.vinylR * 1.18) {
          cancelFx();
          wear.totalDeg = 0;
          wear.nextMarkDeg = 320;
          wear.oneWayDeg = 0;
          wear.oneWayDir = 0;
          wear.marks = [];
          wear.shattered = false;
          wear.flewOff = false;
          paintSingleFrame(performance.now());
        }
        return;
      }

      canvasEl.setPointerCapture(e.pointerId);
      scratch.active = true;
      scratch.lastAngle = (Math.atan2(p.y - g.cy, p.x - g.cx) * 180) / Math.PI;
      scratch.lastTime = performance.now();
      scratch.velocity = 0;
      spinState.velocity = 0;
      canvasEl.style.cursor = "grabbing";
    });

    canvasEl.addEventListener("pointermove", (e) => {
      const p = localPos(e);
      const g = getGeom(p.w, p.h);
      const dist = Math.hypot(p.x - g.cx, p.y - g.cy);
      if (!scratch.active) {
        canvasEl.style.cursor = dist <= g.outerR * 1.06 ? "grab" : "default";
        return;
      }
      const now = performance.now();
      if (dist < 5) {
        scratch.lastTime = now;
        return;
      }
      const ang = (Math.atan2(p.y - g.cy, p.x - g.cx) * 180) / Math.PI;
      const deltaDeg = ((ang - scratch.lastAngle + 540) % 360) - 180;
      scratch.lastAngle = ang;

      const deltaTick = deltaDeg / vinylDegPerTick;
      spinState.tick = (spinState.tick + deltaTick + 36000) % 36000;
      const dt = Math.max(0.004, (now - scratch.lastTime) / 1000);
      scratch.lastTime = now;
      const instVel = clamp(deltaTick / dt, -450, 450);
      scratch.velocity = scratch.velocity * 0.45 + instVel * 0.55;

      const curVdeg = (spinState.tick * vinylDegPerTick) % 360;
      if (Math.abs(deltaDeg) > 0.5) {
        const dir = deltaDeg > 0 ? 1 : -1;
        if (wear.oneWayDir === 0 || dir === wear.oneWayDir) {
          wear.oneWayDir = dir;
          wear.oneWayDeg += Math.abs(deltaDeg);
        } else if (Math.abs(deltaDeg) >= 4) {
          wear.oneWayDir = dir;
          wear.oneWayDeg = Math.abs(deltaDeg);
        }
      }
      if (wear.oneWayDeg >= 1080 && !wear.flewOff && !wear.shattered) {
        triggerFlyOff(deltaDeg, curVdeg, scratch.velocity);
        return;
      }

      wear.totalDeg += Math.abs(deltaDeg);
      if (wear.totalDeg >= wear.nextMarkDeg) {
        carveScratch(deltaDeg, curVdeg, g, now);
        wear.nextMarkDeg = wear.totalDeg + 34;
      }
      paintSingleFrame(now);
    });

    const endDrag = (e) => {
      if (!scratch.active) return;
      scratch.active = false;
      const now = performance.now();
      spinState.velocity = now - scratch.lastTime > 80 ? 0 : clamp(scratch.velocity, -450, 450);
      spinState.lastTs = now;
      canvasEl.style.cursor = "grab";
      if (e && e.pointerId != null) {
        try { canvasEl.releasePointerCapture(e.pointerId); } catch (_err) { /* ignore */ }
      }
    };
    canvasEl.addEventListener("pointerup", endDrag);
    canvasEl.addEventListener("pointercancel", endDrag);

    function loop(now) {
      if (!running) return;
      if (!scratch.active && !isReducedMotionFn()) {
        const dt = spinState.lastTs == null ? 0.016 : clamp((now - spinState.lastTs) / 1000, 0.004, 0.05);
        spinState.lastTs = now;
        // Relax momentum smoothly toward normal playback speed
        const relax = 1 - Math.exp(-3.2 * dt);
        spinState.velocity += (normalTickSpeed - spinState.velocity) * relax;
        spinState.tick = (spinState.tick + spinState.velocity * dt + 36000) % 36000;
      } else {
        spinState.lastTs = now;
      }
      paintSingleFrame(now);
      rafId = requestAnimationFrame(loop);
    }

    return {
      start() {
        if (running) return;
        running = true;
        spinState.lastTs = null;
        paintSingleFrame(performance.now());
        rafId = requestAnimationFrame(loop);
      },
      paintStatic() {
        paintSingleFrame(performance.now());
      },
      stop() {
        running = false;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        cancelFx();
      },
    };
  }

  // =========================================================================
  // 2. SIGN-IN COIL + LAUNCH & SIGN-OUT SHRINK TO CONTINUE BUTTON
  // =========================================================================

  function expandLoginButtonToHome(btnEl, curtainEl, isReducedMotion, buildHomeAsync, onComplete) {
    if (isReducedMotion || !btnEl || !curtainEl) {
      Promise.resolve(buildHomeAsync()).then(() => onComplete && onComplete());
      return;
    }
    const r = btnEl.getBoundingClientRect();
    const startX = r.left, startY = r.top, startW = r.width, startH = r.height;
    const coilW = Math.max(24, startW * 0.80);
    const coilH = Math.max(18, startH * 0.78);
    const coilX = startX + (startW - coilW) / 2;
    const coilY = startY + (startH - coilH) / 2;
    const startCol = cssVar("--orange-accent", "#ff751f");
    const chargedCol = cssVar("--orange-hl", "#ff914d");
    const targetBg = cssVar("--dark-bg", "#16171a");
    const winW = window.innerWidth;
    const winH = window.innerHeight;

    curtainEl.innerHTML = "";
    curtainEl.classList.remove("hidden");
    curtainEl.style.opacity = "1";
    curtainEl.style.transform = "none";

    // Phase 1 (0..120ms): Anticipation coil inward & charge bright orange
    runLoop(
      120,
      (u) => {
        const e = 1 - (1 - u) * (1 - u);
        curtainEl.style.left = `${lerp(startX, coilX, e)}px`;
        curtainEl.style.top = `${lerp(startY, coilY, e)}px`;
        curtainEl.style.width = `${lerp(startW, coilW, e)}px`;
        curtainEl.style.height = `${lerp(startH, coilH, e)}px`;
        curtainEl.style.borderRadius = "11px";
        curtainEl.style.background = blendHex(startCol, chargedCol, e);
      },
      () => {
        // Phase 2 (240ms): Launch outward across viewport & blend to target theme bg
        const homePromise = Promise.resolve(buildHomeAsync());
        runLoop(
          240,
          (u) => {
            const e = 1 - Math.pow(1 - u, 3.2);
            curtainEl.style.left = `${lerp(coilX, 0, e)}px`;
            curtainEl.style.top = `${lerp(coilY, 0, e)}px`;
            curtainEl.style.width = `${lerp(coilW, winW, e)}px`;
            curtainEl.style.height = `${lerp(coilH, winH, e)}px`;
            curtainEl.style.borderRadius = u < 0.85 ? "16px" : `${16 * ((1 - u) / 0.15)}px`;
            curtainEl.style.background = blendHex(chargedCol, cssVar("--dark-bg", targetBg), smoothstep(u / 0.82));
          },
          async () => {
            await homePromise;
            // Phase 3 (210ms): Smoothly fade/lift curtain revealing Home
            runLoop(
              210,
              (u) => {
                curtainEl.style.opacity = String(1 - smoothstep(u));
              },
              () => {
                curtainEl.classList.add("hidden");
                curtainEl.style.opacity = "1";
                if (onComplete) onComplete();
              }
            );
          }
        );
      }
    );
  }

  function shrinkPageToLoginButton(curtainEl, prepareLoginSync, getContinueBtnEl, isReducedMotion, onComplete) {
    if (isReducedMotion || !curtainEl) {
      prepareLoginSync();
      if (onComplete) onComplete();
      return;
    }
    const startCol = cssVar("--dark-bg", "#16171a");
    const winW = window.innerWidth;
    const winH = window.innerHeight;

    // Cover full window with current theme bg + orange border before revealing login underneath
    curtainEl.innerHTML = "";
    curtainEl.classList.remove("hidden");
    curtainEl.style.opacity = "1";
    curtainEl.style.transform = "none";
    curtainEl.style.left = "0px";
    curtainEl.style.top = "0px";
    curtainEl.style.width = `${winW}px`;
    curtainEl.style.height = `${winH}px`;
    curtainEl.style.borderRadius = "0px";
    curtainEl.style.background = startCol;
    curtainEl.style.border = "2px solid #ff751f";

    // Switch DOM underneath to Login & paint static vinyl frame
    prepareLoginSync();
    const btnEl = getContinueBtnEl();
    const r = btnEl ? btnEl.getBoundingClientRect() : { left: 80, top: winH / 2, width: 150, height: 44 };
    const endX = r.left, endY = r.top, endW = r.width, endH = r.height;
    const squashW = Math.max(24, endW * 0.78);
    const squashH = Math.max(18, endH * 0.76);
    const squashX = endX + (endW - squashW) / 2;
    const squashY = endY + (endH - squashH) / 2;
    const impactCol = "#ff8b3d";
    const accentCol = "#ff751f";

    if (btnEl) btnEl.style.visibility = "hidden";

    // Total 500ms: 0..0.64 cubic contract into squashed button -> 0.64..1.00 elastic bounce onto Continue ->
    runLoop(
      500,
      (p) => {
        if (p < 0.64) {
          const u = p / 0.64;
          const e = easeInOutCubic(u);
          curtainEl.style.left = `${lerp(0, squashX, e)}px`;
          curtainEl.style.top = `${lerp(0, squashY, e)}px`;
          curtainEl.style.width = `${lerp(winW, squashW, e)}px`;
          curtainEl.style.height = `${lerp(winH, squashH, e)}px`;
          curtainEl.style.borderRadius = `${lerp(0, 14, Math.min(1, u / 0.25))}px`;
          curtainEl.style.background = blendHex(startCol, impactCol, smoothstep(u / 0.85));
        } else {
          const u = (p - 0.64) / 0.36;
          const sp = easeOutElastic(u, 3.2, 1.55);
          const cw = Math.max(12, lerp(squashW, endW, sp));
          const ch = Math.max(12, lerp(squashH, endH, sp));
          curtainEl.style.left = `${endX + (endW - cw) / 2}px`;
          curtainEl.style.top = `${endY + (endH - ch) / 2}px`;
          curtainEl.style.width = `${cw}px`;
          curtainEl.style.height = `${ch}px`;
          curtainEl.style.borderRadius = "11px";
          curtainEl.style.border = "none";
          curtainEl.style.background = blendHex(impactCol, accentCol, Math.min(1, u / 0.65));
          if (u >= 0.72) {
            if (btnEl) btnEl.style.visibility = "";
            curtainEl.style.opacity = String(Math.max(0, 1 - (u - 0.72) / 0.28));
          }
        }
      },
      () => {
        if (btnEl) btnEl.style.visibility = "";
        curtainEl.classList.add("hidden");
        curtainEl.style.border = "none";
        curtainEl.style.opacity = "1";
        if (onComplete) onComplete();
      }
    );
  }

  // =========================================================================
  // 3. TWO-PHASE OUTGOING + ELASTIC INCOMING TAB & PAGINATION SLIDES
  // =========================================================================

  async function slideStageTransition(stageEl, scrollEl, direction, tabDistance, isReducedMotion, renderNextAsync) {
    if (isReducedMotion || direction === 0 || !stageEl) {
      await renderNextAsync();
      if (scrollEl) scrollEl.scrollTop = 0;
      return;
    }

    const width = Math.max(320, (scrollEl ? scrollEl.clientWidth : window.innerWidth) * 0.92);
    // Start fetching/preparing data immediately in parallel with outgoing slide!
    let nextReady = false;
    let applyPromise = null;

    await new Promise((resolve) => {
      runLoop(
        165,
        (p) => {
          const eased = Math.pow(p, 2.2);
          stageEl.style.transform = `translate3d(${Math.round(-direction * width * eased)}px, 0, 0)`;
          stageEl.style.opacity = String(1 - 0.45 * eased);
        },
        resolve
      );
    });

    stageEl.style.visibility = "hidden";
    applyPromise = renderNextAsync();
    await applyPromise;
    nextReady = true;

    if (scrollEl) scrollEl.scrollTop = 0;
    stageEl.style.transform = `translate3d(${direction * width}px, 0, 0)`;
    stageEl.style.opacity = "1";
    stageEl.style.visibility = "";

    const ratio = clamp((Math.max(1, tabDistance) - 1) / 7, 0, 1);
    const entryMs = Math.round(265 + 45 * ratio);
    const damping = 6.4 - 0.7 * ratio;
    const freq = 1.02 + 0.12 * ratio;

    if (nextReady) {
      await new Promise((resolve) => {
        runLoop(
          entryMs,
          (p) => {
            const eased = easeOutElastic(p, damping, freq);
            const x = Math.round(direction * width * (1 - eased));
            stageEl.style.transform = `translate3d(${x}px, 0, 0)`;
          },
          () => {
            stageEl.style.transform = "";
            resolve();
          }
        );
      });
    }
  }

  function slidePaginationSwap(holderEl, direction, isReducedMotion, swapDOMSync) {
    if (isReducedMotion || !holderEl) {
      swapDOMSync();
      return;
    }
    runLoop(
      95,
      (p) => {
        const e = p * p;
        holderEl.style.transform = `translate3d(${Math.round(-direction * 240 * e)}px, 0, 0)`;
        holderEl.style.opacity = String(1 - 0.65 * e);
      },
      () => {
        swapDOMSync();
        holderEl.style.transform = `translate3d(${direction * 260}px, 0, 0)`;
        holderEl.style.opacity = "1";
        runLoop(
          255,
          (p) => {
            const e = easeOutElastic(p, 4.8, 1.22);
            holderEl.style.transform = `translate3d(${Math.round(direction * 260 * (1 - e))}px, 0, 0)`;
          },
          () => {
            holderEl.style.transform = "";
          }
        );
      }
    );
  }

  // =========================================================================
  // 4. MINI-BAR CRT TV TURN-OFF BEAM (340ms 3-Phase Scanline -> Phosphor Dot)
  // =========================================================================

  function animateMiniBarCRTDismiss(miniBarEl, heroLayerEl, isReducedMotion, onDone) {
    if (isReducedMotion || !miniBarEl || miniBarEl.classList.contains("hidden")) {
      if (miniBarEl) miniBarEl.classList.add("hidden");
      if (onDone) onDone();
      return;
    }
    const r = miniBarEl.getBoundingClientRect();
    const midX = r.left + r.width / 2;
    const midY = r.top + r.height / 2;
    const fw = r.width;
    const fh = r.height;
    const baseBg = cssVar("--mini-bar-bg", "#262228");
    const accent = cssVar("--orange-accent", "#ff751f");

    miniBarEl.classList.add("hidden");

    const beam = document.createElement("div");
    beam.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${fw}px;height:${fh}px;border-radius:12px;background:${baseBg};border:1px solid #ffffff;box-shadow:0 0 18px rgba(255,145,77,0.65);pointer-events:none;`;
    heroLayerEl.appendChild(beam);

    runLoop(
      340,
      (p) => {
        let cw, ch, bg, bd;
        if (p < 0.42) {
          const u = p / 0.42;
          const e = 1 - Math.pow(1 - u, 3);
          cw = Math.max(4, fw * (1 + 0.018 * (1 - Math.abs(2 * u - 1))));
          ch = Math.max(3, lerp(fh, 3, e));
          bg = blendHex(baseBg, "#fff5eb", Math.min(1, u * 1.15));
          bd = blendHex(accent, "#ffffff", Math.min(1, u * 1.3));
        } else if (p < 0.82) {
          const u = (p - 0.42) / 0.40;
          const e = smoothstep(u);
          cw = Math.max(6, lerp(fw, 6, e));
          ch = u < 0.72 ? 3 : lerp(3, 6, (u - 0.72) / 0.28);
          bg = "#ffffff";
          bd = "#ffd7b0";
        } else {
          const u = (p - 0.82) / 0.18;
          const dot = Math.max(1, 6 * (1 - u));
          cw = dot;
          ch = dot;
          bg = blendHex("#ffffff", accent, Math.min(1, u * 1.1));
          bd = bg;
        }
        beam.style.left = `${midX - cw / 2}px`;
        beam.style.top = `${midY - ch / 2}px`;
        beam.style.width = `${cw}px`;
        beam.style.height = `${ch}px`;
        beam.style.borderRadius = `${Math.min(12, ch / 2)}px`;
        beam.style.background = bg;
        beam.style.borderColor = bd;
      },
      () => {
        beam.remove();
        if (onDone) onDone();
      }
    );
  }

  // =========================================================================
  // 5. CARD PLAY -> MINI-BAR SETTLED SINGLE-SURFACE MORPH
  // =========================================================================

  function computedFontPx(el, fallback) {
    if (!el) return fallback;
    const v = parseFloat(window.getComputedStyle(el).fontSize);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  }

  let _measureCtx = null;
  function measureTextWidthPx(text, refEl) {
    if (!text || !refEl) return 0;
    if (!_measureCtx) {
      const c = document.createElement("canvas");
      _measureCtx = c.getContext("2d");
    }
    const cs = window.getComputedStyle(refEl);
    _measureCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return _measureCtx.measureText(text).width;
  }

  function nextFrame() {
    return new Promise((resolve) => requestAnimationFrame(resolve));
  }

  function animateCardPlayToMiniBar({
    sourceCoverEl,
    sourcePlayBtnEl,
    miniBarEl,
    heroLayerEl,
    coverHTML,
    isReducedMotion,
  }) {
    if (isReducedMotion || !sourceCoverEl || !miniBarEl || miniBarEl.classList.contains("hidden")) {
      return;
    }
    const covStart = sourceCoverEl.getBoundingClientRect();
    const playStart = sourcePlayBtnEl ? sourcePlayBtnEl.getBoundingClientRect() : covStart;
    const barEnd = miniBarEl.getBoundingClientRect();
    const covEndEl = miniBarEl.querySelector("#mini-bar-cover");
    const titleEndEl = miniBarEl.querySelector("#mini-bar-title");
    const subEndEl = miniBarEl.querySelector("#mini-bar-subtitle");
    const playEndEl = miniBarEl.querySelector("#mini-bar-play-btn");
    const dismissEndEl = miniBarEl.querySelector("#mini-bar-dismiss-btn");

    if (!covEndEl || barEnd.width < 20) return;

    const covEnd = covEndEl.getBoundingClientRect();
    const playEnd = playEndEl ? playEndEl.getBoundingClientRect() : null;
    const dismissEnd = dismissEndEl ? dismissEndEl.getBoundingClientRect() : null;
    const titleEnd = titleEndEl ? titleEndEl.getBoundingClientRect() : null;
    const subEnd = subEndEl ? subEndEl.getBoundingClientRect() : null;

    // Constant inner padding-box offsets relative to barEnd (accounting for 1px border)
    const boxBorder = 1;
    const titleRelX = titleEnd ? titleEnd.left - (barEnd.left + boxBorder) : 0;
    const titleRelY = titleEnd ? titleEnd.top - (barEnd.top + boxBorder) : 0;
    const titleW = titleEnd ? titleEnd.width : 0;
    const subRelX = subEnd ? subEnd.left - (barEnd.left + boxBorder) : 0;
    const subRelY = subEnd ? subEnd.top - (barEnd.top + boxBorder) : 0;
    const subW = subEnd ? subEnd.width : 0;
    const disRightInset = dismissEnd ? (barEnd.right - boxBorder) - dismissEnd.right : 0;
    const disRelY = dismissEnd ? dismissEnd.top - (barEnd.top + boxBorder) : 0;

    // Bounding box of source cover + play button
    const startLeft = Math.min(covStart.left, playStart.left) - 8;
    const startTop = Math.min(covStart.top, playStart.top) - 8;
    const startRight = Math.max(covStart.right, playStart.right) + 8;
    const startBottom = Math.max(covStart.bottom, playStart.bottom) + 8;
    const startW = startRight - startLeft;
    const startH = startBottom - startTop;

    const cardBg = cssVar("--card-bg", "#1d1f23");
    const miniBg = cssVar("--mini-bar-bg", "#262228");
    const accent = cssVar("--orange-accent", "#ff751f");

    // Hide live mini-bar during flight so only our morphing surface is visible
    miniBarEl.style.visibility = "hidden";

    const box = document.createElement("div");
    box.style.cssText = `position:fixed;overflow:hidden;border-radius:14px;border:${boxBorder}px solid var(--border-line);box-shadow:var(--shadow-elevated);pointer-events:none;`;

    const leftBar = document.createElement("div");
    leftBar.style.cssText = `position:absolute;left:0;top:6px;bottom:6px;width:3px;background:${accent};opacity:0;`;

    const covNode = document.createElement("div");
    covNode.innerHTML = coverHTML;
    const covInner = covNode.firstElementChild;
    covInner.style.position = "absolute";
    covInner.style.borderRadius = "9px";

    const titleNode = document.createElement("div");
    titleNode.className = "mini-bar-title";
    titleNode.textContent = titleEndEl ? titleEndEl.textContent : "";
    titleNode.style.cssText = `position:absolute;left:${titleRelX}px;top:${titleRelY}px;width:${titleW}px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:0;`;

    const subNode = document.createElement("div");
    subNode.className = "mini-bar-subtitle";
    subNode.textContent = subEndEl ? subEndEl.textContent : "";
    subNode.style.cssText = `position:absolute;left:${subRelX}px;top:${subRelY}px;width:${subW}px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:0;`;

    const playNode = document.createElement("div");
    playNode.className = "pill-btn pill-btn--primary pill-btn--compact";
    playNode.style.cssText = "position:absolute;padding:0;pointer-events:none;transition:none;";
    playNode.textContent = "▶";

    const dismissNode = document.createElement("div");
    dismissNode.className = "pill-btn pill-btn--compact";
    dismissNode.style.cssText = "position:absolute;padding:0;pointer-events:none;transition:none;transform:scale(0);opacity:0;";
    dismissNode.textContent = dismissEndEl ? dismissEndEl.textContent : t("Dismiss");

    box.append(leftBar, covInner, titleNode, subNode, playNode, dismissNode);
    heroLayerEl.appendChild(box);

    runLoop(
      490,
      (p) => {
        // Settle by 86% so every element rests at exact final pixels before handoff
        const mp = Math.min(1, p / 0.86);
        const boxE = 1 - Math.pow(1 - mp, 3.2);
        const covPosE = mp >= 1 ? 1 : easeOutElastic(mp, 4.8, 1.22);
        const covSzE = mp >= 1 ? 1 : easeOutElastic(mp, 4.6, 1.25);
        const playE = mp >= 1 ? 1 : easeOutElastic(mp, 5.0, 1.18);

        const bx = lerp(startLeft, barEnd.left, boxE);
        const by = lerp(startTop, barEnd.top, boxE);
        const bw = lerp(startW, barEnd.width, boxE);
        const bh = lerp(startH, barEnd.height, boxE);
        const innerW = bw - 2 * boxBorder;
        const innerH = bh - 2 * boxBorder;

        box.style.left = `${bx}px`;
        box.style.top = `${by}px`;
        box.style.width = `${bw}px`;
        box.style.height = `${bh}px`;
        box.style.background = blendHex(cardBg, miniBg, boxE);
        leftBar.style.opacity = String(clamp((mp - 0.42) / 0.46, 0, 1));

        const cSz = clamp(lerp(covStart.width, covEnd.width, covSzE), 28, 320);
        const cx = lerp(covStart.left + covStart.width / 2, covEnd.left + covEnd.width / 2, covPosE) - (bx + boxBorder);
        const rawCy = lerp(covStart.top + covStart.height / 2, covEnd.top + covEnd.height / 2, covPosE) - (by + boxBorder);
        const cy = clamp(rawCy, cSz / 2, Math.max(cSz / 2, innerH - cSz / 2));
        covInner.style.left = `${cx - cSz / 2}px`;
        covInner.style.top = `${cy - cSz / 2}px`;
        covInner.style.width = `${cSz}px`;
        covInner.style.height = `${cSz}px`;

        if (playEnd) {
          const pw = lerp(playStart.width, playEnd.width, boxE);
          const ph = lerp(playStart.height, playEnd.height, boxE);
          const pcx = lerp(playStart.left + playStart.width / 2, playEnd.left + playEnd.width / 2, playE) - (bx + boxBorder);
          const rawPcy = lerp(playStart.top + playStart.height / 2, playEnd.top + playEnd.height / 2, playE) - (by + boxBorder);
          const pcy = clamp(rawPcy, ph / 2, Math.max(ph / 2, innerH - ph / 2));
          playNode.style.left = `${pcx - pw / 2}px`;
          playNode.style.top = `${pcy - ph / 2}px`;
          playNode.style.width = `${pw}px`;
          playNode.style.height = `${ph}px`;
          if (mp >= 0.45 && playEndEl) {
            playNode.textContent = playEndEl.textContent;
          }
        }

        if (titleEnd && mp >= 0.36) {
          const tp = clamp((mp - 0.36) / 0.50, 0, 1);
          titleNode.style.opacity = String(tp);
        }
        if (subEnd && mp >= 0.44) {
          const sp = clamp((mp - 0.44) / 0.46, 0, 1);
          subNode.style.opacity = String(sp);
        }
        if (dismissEnd && mp >= 0.44) {
          const dp = clamp((mp - 0.44) / 0.48, 0, 1);
          const pe = dp >= 1 ? 1 : easeOutElastic(dp, 5.0, 1.20);
          dismissNode.style.left = `${innerW - disRightInset - dismissEnd.width}px`;
          dismissNode.style.top = `${disRelY}px`;
          dismissNode.style.width = `${dismissEnd.width}px`;
          dismissNode.style.height = `${dismissEnd.height}px`;
          dismissNode.style.opacity = String(clamp(dp * 1.4, 0, 1));
          dismissNode.style.transform = `scale(${Math.max(0.05, pe)})`;
        }
      },
      () => {
        setTimeout(() => {
          miniBarEl.style.visibility = "";
          box.remove();
        }, 80);
      }
    );
  }

  // =========================================================================
  // 6. SEAMLESS HERO EXPAND (CARD / MINI-BAR -> PROGRAMME DETAILS + UI BLOOM)
  // =========================================================================

  async function animateHeroToDetail({
    sourceKind, // 'card' | 'mini_bar'
    sourceBoxEl,
    sourceCoverEl,
    sourceTitleEl,
    miniBarEl,
    viewportEl,
    heroLayerEl,
    coverHTML,
    titleText,
    categoryText,
    avgText,
    isReducedMotion,
    renderDetailAsync,
  }) {
    if (isReducedMotion || !sourceBoxEl || !sourceCoverEl || !viewportEl) {
      await renderDetailAsync();
      return;
    }

    const areaRect = viewportEl.getBoundingClientRect();
    const boxStart = sourceBoxEl.getBoundingClientRect();
    const covStart = sourceCoverEl.getBoundingClientRect();
    const titStart = sourceTitleEl ? sourceTitleEl.getBoundingClientRect() : null;
    const isMini = sourceKind === "mini_bar";
    const titStartFs = computedFontPx(sourceTitleEl, isMini ? 16 : 15);
    const covStartRadius = parseFloat(window.getComputedStyle(sourceCoverEl).borderRadius) || 8;

    // Sample mini-bar elements & exact text widths BEFORE rendering detail hides the mini-bar
    let miniSubRect = null;
    let miniPlayRect = null;
    let miniDismissRect = null;
    let miniPlayLabel = "";
    let miniDismissLabel = "";
    let catOffsetX = 0;
    let avgOffsetX = 0;
    let subStartFs = 13;
    if (isMini && miniBarEl) {
      const subEl = miniBarEl.querySelector("#mini-bar-subtitle");
      const playEl = miniBarEl.querySelector("#mini-bar-play-btn");
      const disEl = miniBarEl.querySelector("#mini-bar-dismiss-btn");
      if (subEl) {
        miniSubRect = subEl.getBoundingClientRect();
        subStartFs = computedFontPx(subEl, 13);
        const rawSub = subEl.textContent || "";
        const catLabel = t(categoryText || "");
        const catIdx = catLabel ? rawSub.indexOf(catLabel) : -1;
        catOffsetX = catIdx >= 0
          ? measureTextWidthPx(rawSub.slice(0, catIdx), subEl)
          : measureTextWidthPx(`${rawSub.split("·")[0]}· `, subEl);
        const avgLabel = avgText ? t(avgText) : "";
        const avgIdx = avgLabel ? rawSub.indexOf(avgLabel) : -1;
        avgOffsetX = avgIdx >= 0
          ? measureTextWidthPx(rawSub.slice(0, avgIdx), subEl)
          : measureTextWidthPx(`${rawSub.split("·").slice(0, 2).join("·")}· `, subEl);
      }
      if (playEl) {
        miniPlayRect = playEl.getBoundingClientRect();
        miniPlayLabel = playEl.textContent.trim();
      }
      if (disEl) {
        miniDismissRect = disEl.getBoundingClientRect();
        miniDismissLabel = disEl.textContent.trim();
      }
    }

    const startBg = cssVar(isMini ? "--mini-bar-bg" : "--card-bg");
    const endBg = cssVar("--dark-bg");
    const accent = cssVar("--orange-accent");
    const orangeHl = cssVar("--orange-hl");

    // Create full-viewport morphing surface starting at card / mini-bar bounds
    const expander = document.createElement("div");
    expander.style.cssText = `position:fixed;left:${boxStart.left}px;top:${boxStart.top}px;width:${boxStart.width}px;height:${boxStart.height}px;background:${startBg};border-radius:14px;overflow:hidden;pointer-events:none;z-index:86;box-shadow:var(--shadow-elevated);`;

    const covWrap = document.createElement("div");
    covWrap.innerHTML = coverHTML;
    const covEl = covWrap.firstElementChild;
    covEl.style.cssText = `position:fixed;left:${covStart.left}px;top:${covStart.top}px;width:${covStart.width}px;height:${covStart.height}px;border-radius:${covStartRadius}px;z-index:87;pointer-events:none;box-shadow:var(--shadow-elevated);`;

    const catNode = document.createElement("div");
    catNode.className = "eyebrow";
    catNode.textContent = t((categoryText || "Programme").toUpperCase());
    const catStartLeft = miniSubRect ? miniSubRect.left + catOffsetX : titStart ? titStart.left : covStart.left;
    const catStartTop = miniSubRect ? miniSubRect.top : titStart ? titStart.top - 18 : covStart.bottom + 8;
    catNode.style.cssText = `position:fixed;left:${catStartLeft}px;top:${catStartTop}px;z-index:87;pointer-events:none;opacity:${isMini ? "0.85" : "0"};`;

    const titNode = document.createElement("div");
    titNode.textContent = titleText || "";
    const titStartLeft = titStart ? titStart.left : covStart.left;
    const titStartTop = titStart ? titStart.top : covStart.bottom + 10;
    const titStartW = titStart ? titStart.width : Math.max(160, boxStart.width - 24);
    titNode.style.cssText = `position:fixed;left:${titStartLeft}px;top:${titStartTop}px;width:${titStartW}px;font-weight:800;color:var(--text-white);font-size:${titStartFs}px;line-height:1.15;z-index:87;pointer-events:none;`;

    let avgNode = null;
    let playMorphNode = null;
    let backMorphNode = null;

    if (isMini && miniSubRect && avgText) {
      avgNode = document.createElement("div");
      avgNode.textContent = t(avgText);
      avgNode.style.cssText = `position:fixed;left:${miniSubRect.left + avgOffsetX}px;top:${miniSubRect.top}px;font-size:${subStartFs}px;font-weight:700;color:var(--gold-star);z-index:87;pointer-events:none;white-space:nowrap;`;
      heroLayerEl.appendChild(avgNode);
    }

    if (isMini && miniPlayRect) {
      playMorphNode = document.createElement("div");
      playMorphNode.style.cssText = `position:fixed;left:${miniPlayRect.left}px;top:${miniPlayRect.top}px;width:${miniPlayRect.width}px;height:${miniPlayRect.height}px;border-radius:10px;background:${accent};color:var(--primary-btn-fg);font-weight:700;font-size:0.84rem;display:flex;align-items:center;justify-content:center;z-index:87;pointer-events:none;`;
      playMorphNode.innerHTML = `<span class="pm-txt">${miniPlayLabel}</span><svg class="pm-tri" viewBox="0 0 24 24" style="width:28px;height:28px;fill:#000;display:none;transform:translateX(2px);"><polygon points="7,4 7,20 20,12"/></svg>`;
      heroLayerEl.appendChild(playMorphNode);
    }

    if (isMini && miniDismissRect) {
      backMorphNode = document.createElement("div");
      backMorphNode.className = "pill-btn pill-btn--compact";
      backMorphNode.style.cssText = `position:fixed;left:${miniDismissRect.left}px;top:${miniDismissRect.top}px;width:${miniDismissRect.width}px;height:${miniDismissRect.height}px;z-index:87;pointer-events:none;transition:none;`;
      backMorphNode.textContent = miniDismissLabel;
      heroLayerEl.appendChild(backMorphNode);
    }

    heroLayerEl.append(expander, covEl, catNode, titNode);

    // Hide pageStage BEFORE building detail DOM so it never flashes before Phase 1 starts
    const pageStage = document.getElementById("page-stage");
    if (pageStage) pageStage.style.visibility = "hidden";

    const cleanupOverlay = () => {
      if (pageStage) pageStage.style.visibility = "";
      expander.remove();
      covEl.remove();
      catNode.remove();
      titNode.remove();
      if (avgNode) avgNode.remove();
      if (playMorphNode) playMorphNode.remove();
      if (backMorphNode) backMorphNode.remove();
    };

    try {
      // Build the actual Programme Details DOM underneath & wait 1 frame so flex/clamp layout settles
      await renderDetailAsync();
      await nextFrame();

      const destCovEl = document.getElementById("detail-cover-target");
      const destTitleEl = document.querySelector(".detail-title");
      const destCatEl = document.querySelector(".detail-right .eyebrow");
      const destPlaySqEl = document.querySelector(".detail-play-sq");
      const destBackBtnEl = document.getElementById("detail-back-btn");
      const destAvgEl = document.getElementById("detail-ratings-avg") || document.getElementById("detail-ratings-sub");

      const covEnd = destCovEl ? destCovEl.getBoundingClientRect() : { left: areaRect.left + 160, top: areaRect.top + 115, width: 290, height: 290 };
      const covEndRadius = destCovEl ? (parseFloat(window.getComputedStyle(destCovEl).borderRadius) || 12) : 12;
      const titEnd = destTitleEl ? destTitleEl.getBoundingClientRect() : { left: covEnd.left + 328, top: covEnd.top + 28, width: 420 };
      const titEndFs = computedFontPx(destTitleEl, 32);
      const catEnd = destCatEl ? destCatEl.getBoundingClientRect() : { left: titEnd.left, top: covEnd.top + 4 };
      const catEndFs = computedFontPx(destCatEl, 12);
      const playEnd = destPlaySqEl ? destPlaySqEl.getBoundingClientRect() : null;
      const backEnd = destBackBtnEl ? destBackBtnEl.getBoundingClientRect() : null;
      const avgEnd = destAvgEl ? destAvgEl.getBoundingClientRect() : null;
      const avgEndFs = computedFontPx(destAvgEl, subStartFs);

      if (destTitleEl) {
        const dtCs = window.getComputedStyle(destTitleEl);
        titNode.style.lineHeight = dtCs.lineHeight;
        titNode.style.letterSpacing = dtCs.letterSpacing;
      }

      if (backMorphNode && destBackBtnEl && backEnd) {
        backMorphNode._targetText = destBackBtnEl.textContent;
        backMorphNode._targetW = backEnd.width;
        backMorphNode._targetH = backEnd.height;
      }

      // Phase 1 (380ms, settled by 86%): Expand surface + elastic glide to exact measured targets
      await new Promise((resolve) => {
        runLoop(
          380,
          (p) => {
            const mp = Math.min(1, p / 0.86);
            const boxE = mp >= 1 ? 1 : clamp(easeOutElastic(mp, 5.2, 1.15), 0, 1);
            const heroE = mp >= 1 ? 1 : easeOutElastic(mp, 4.3, 1.28);
            const smooth = 1 - Math.pow(1 - mp, 3);

            expander.style.left = `${lerp(boxStart.left, areaRect.left, boxE)}px`;
            expander.style.top = `${lerp(boxStart.top, areaRect.top, boxE)}px`;
            expander.style.width = `${lerp(boxStart.width, areaRect.width, boxE)}px`;
            expander.style.height = `${lerp(boxStart.height, areaRect.height, boxE)}px`;
            expander.style.borderRadius = `${lerp(14, 0, smooth)}px`;
            expander.style.background = blendHex(startBg, endBg, smooth);

            const cSz = clamp(lerp(covStart.width, covEnd.width, heroE), 40, 460);
            const cx = lerp(covStart.left + covStart.width / 2, covEnd.left + covEnd.width / 2, heroE);
            const cy = lerp(covStart.top + covStart.height / 2, covEnd.top + covEnd.height / 2, heroE);
            covEl.style.left = `${cx - cSz / 2}px`;
            covEl.style.top = `${cy - cSz / 2}px`;
            covEl.style.width = `${cSz}px`;
            covEl.style.height = `${cSz}px`;
            covEl.style.borderRadius = `${lerp(covStartRadius, covEndRadius, smooth)}px`;

            catNode.style.left = `${lerp(catStartLeft, catEnd.left, heroE)}px`;
            catNode.style.top = `${lerp(catStartTop, catEnd.top, heroE)}px`;
            catNode.style.fontSize = `${lerp(subStartFs, catEndFs, smooth)}px`;
            catNode.style.opacity = String(isMini ? 1 : smooth);
            catNode.style.color = orangeHl;

            titNode.style.left = `${lerp(titStartLeft, titEnd.left, heroE)}px`;
            titNode.style.top = `${lerp(titStartTop, titEnd.top, heroE)}px`;
            titNode.style.width = `${lerp(titStartW, titEnd.width, smooth)}px`;
            titNode.style.fontSize = `${lerp(titStartFs, titEndFs, clamp(heroE, 0, 1.06))}px`;

            if (avgNode && avgEnd) {
              avgNode.style.left = `${lerp(miniSubRect.left + avgOffsetX, avgEnd.left, heroE)}px`;
              avgNode.style.top = `${lerp(miniSubRect.top, avgEnd.top, heroE)}px`;
              avgNode.style.fontSize = `${lerp(subStartFs, avgEndFs, smooth)}px`;
            }

            if (playMorphNode && playEnd) {
              const pw = lerp(miniPlayRect.width, playEnd.width, smooth);
              const ph = lerp(miniPlayRect.height, playEnd.height, smooth);
              const pcx = lerp(miniPlayRect.left + miniPlayRect.width / 2, playEnd.left + playEnd.width / 2, heroE);
              const pcy = lerp(miniPlayRect.top + miniPlayRect.height / 2, playEnd.top + playEnd.height / 2, heroE);
              playMorphNode.style.left = `${pcx - pw / 2}px`;
              playMorphNode.style.top = `${pcy - ph / 2}px`;
              playMorphNode.style.width = `${pw}px`;
              playMorphNode.style.height = `${ph}px`;
              playMorphNode.style.borderRadius = `${lerp(10, 17, smooth)}px`;
              if (mp >= 0.42) {
                playMorphNode.querySelector(".pm-txt").style.display = "none";
                playMorphNode.querySelector(".pm-tri").style.display = "block";
              }
            }

            if (backMorphNode && backEnd) {
              const bw = lerp(miniDismissRect.width, backEnd.width, smooth);
              const bh = lerp(miniDismissRect.height, backEnd.height, smooth);
              const bcx = lerp(miniDismissRect.left + miniDismissRect.width / 2, backEnd.left + backEnd.width / 2, heroE);
              const bcy = lerp(miniDismissRect.top + miniDismissRect.height / 2, backEnd.top + backEnd.height / 2, heroE);
              backMorphNode.style.left = `${bcx - bw / 2}px`;
              backMorphNode.style.top = `${bcy - bh / 2}px`;
              backMorphNode.style.width = `${bw}px`;
              backMorphNode.style.height = `${bh}px`;
              if (mp >= 0.45 && backMorphNode._targetText) {
                backMorphNode.textContent = backMorphNode._targetText;
              }
            }
          },
          resolve
        );
      });

      // Phase 2: Reveal detail page & bloom in all secondary cards, pills, and rating bars
      cleanupOverlay();

      const bloomTargets = [
        ...(isMini ? [] : [destPlaySqEl, destBackBtnEl]),
        document.querySelector(".detail-play-label"),
        document.getElementById("detail-fav-btn"),
        document.getElementById("detail-rate-btn"),
        document.getElementById("detail-dl-btn"),
        ...document.querySelectorAll(".detail-bottom-grid .sub-card, .detail-column > .sub-card"),
      ].filter(Boolean);

      bloomTargets.forEach((el, idx) => {
        el.classList.remove("detail-bloom-in");
        void el.offsetWidth;
        el.style.animationDelay = `${idx * 28}ms`;
        el.classList.add("detail-bloom-in");
      });

      document.querySelectorAll("#detail-ratings-bars .rating-bar-fill").forEach((barEl, idx) => {
        const targetW = barEl.style.width;
        barEl.style.transition = "none";
        barEl.style.width = "0%";
        requestAnimationFrame(() => {
          setTimeout(() => {
            barEl.style.transition = "width 0.44s cubic-bezier(0.22, 1, 0.36, 1)";
            barEl.style.width = targetW;
          }, 40 + idx * 50);
        });
      });
    } catch (err) {
      cleanupOverlay();
      throw err;
    }
  }

  // =========================================================================
  // 7. REVERSE HERO SHRINK (PROGRAMME DETAILS -> CARD OR MINI-BAR)
  // =========================================================================

  async function shrinkDetailToOrigin({
    targetKind, // 'card' | 'mini_bar'
    podcastId,
    savedScrollTop,
    viewportEl,
    scrollEl,
    miniBarEl,
    heroLayerEl,
    coverHTML,
    titleText,
    categoryText,
    isReducedMotion,
    renderDestAsync,
  }) {
    const destCovCurrent = document.getElementById("detail-cover-target");
    const destTitCurrent = document.querySelector(".detail-title");
    const destPlayCurrent = document.querySelector(".detail-play-sq");

    if (isReducedMotion || !destCovCurrent || !viewportEl) {
      await renderDestAsync();
      if (scrollEl && savedScrollTop != null && targetKind === "card") {
        scrollEl.scrollTop = savedScrollTop;
      }
      return;
    }

    const areaStart = viewportEl.getBoundingClientRect();
    const covStart = destCovCurrent.getBoundingClientRect();
    const covStartRadius = parseFloat(window.getComputedStyle(destCovCurrent).borderRadius) || 12;
    const titStart = destTitCurrent ? destTitCurrent.getBoundingClientRect() : covStart;
    const titStartFs = computedFontPx(destTitCurrent, 32);
    const playStart = destPlayCurrent ? destPlayCurrent.getBoundingClientRect() : null;
    const startBg = cssVar("--dark-bg");
    const accent = cssVar("--orange-accent");
    const boxBorder = 1;

    // Place full-viewport shrinker BEFORE rebuilding destination page so nothing flashes
    const shrinker = document.createElement("div");
    shrinker.style.cssText = `position:fixed;left:${areaStart.left}px;top:${areaStart.top}px;width:${areaStart.width}px;height:${areaStart.height}px;background:${startBg};border:${boxBorder}px solid transparent;overflow:hidden;pointer-events:none;z-index:86;box-shadow:var(--shadow-elevated);`;

    const leftBar = document.createElement("div");
    leftBar.style.cssText = `position:absolute;left:0;top:6px;bottom:6px;width:3px;background:${accent};opacity:0;`;

    const covWrap = document.createElement("div");
    covWrap.innerHTML = coverHTML;
    const covNode = covWrap.firstElementChild;
    covNode.style.cssText = `position:absolute;left:${covStart.left - (areaStart.left + boxBorder)}px;top:${covStart.top - (areaStart.top + boxBorder)}px;width:${covStart.width}px;height:${covStart.height}px;border-radius:${covStartRadius}px;`;

    const titNode = document.createElement("div");
    titNode.textContent = titleText || "";
    titNode.style.cssText = `position:absolute;left:${titStart.left - (areaStart.left + boxBorder)}px;top:${titStart.top - (areaStart.top + boxBorder)}px;font-weight:800;font-size:${titStartFs}px;color:var(--text-white);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`;

    const subNode = document.createElement("div");
    subNode.className = "mini-bar-subtitle";
    subNode.style.cssText = "position:absolute;opacity:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";

    const playNode = document.createElement("div");
    playNode.style.cssText = `position:absolute;background:${accent};color:var(--primary-btn-fg);font-weight:700;font-size:0.84rem;display:flex;align-items:center;justify-content:center;border-radius:17px;`;
    playNode.innerHTML = `<svg class="sh-tri" viewBox="0 0 24 24" style="width:28px;height:28px;fill:#000;transform:translateX(2px);"><polygon points="7,4 7,20 20,12"/></svg><span class="sh-txt" style="display:none;"></span>`;
    if (!playStart || targetKind !== "mini_bar") {
      playNode.style.display = "none";
    } else {
      playNode.style.left = `${playStart.left - (areaStart.left + boxBorder)}px`;
      playNode.style.top = `${playStart.top - (areaStart.top + boxBorder)}px`;
      playNode.style.width = `${playStart.width}px`;
      playNode.style.height = `${playStart.height}px`;
    }

    const dismissNode = document.createElement("div");
    dismissNode.className = "pill-btn pill-btn--compact";
    dismissNode.style.cssText = "position:absolute;padding:0;pointer-events:none;transition:none;opacity:0;transform:scale(0);";

    shrinker.append(leftBar, covNode, titNode, subNode, playNode, dismissNode);
    heroLayerEl.appendChild(shrinker);

    // Build destination page underneath, restore scroll, and wait 1 frame for exact live target rects
    await renderDestAsync();
    if (scrollEl && savedScrollTop != null && targetKind === "card") {
      scrollEl.scrollTop = savedScrollTop;
    }
    await nextFrame();

    let isMini = targetKind === "mini_bar";
    let cardEl = null;
    if (!isMini) {
      cardEl = document.querySelector(`#page-stage .podcast-card[data-pid="${podcastId}"]`);
      if (!cardEl && miniBarEl && !miniBarEl.classList.contains("hidden")) {
        isMini = true;
      }
    }

    let boxEnd, covEnd, covEndRadius, titEnd, titEndFs, subEnd, playEnd, disEnd, targetBg;
    let subRelX = 0, subRelY = 0, subW = 0, disRightInset = 0, disRelY = 0;
    if (isMini && miniBarEl && !miniBarEl.classList.contains("hidden")) {
      boxEnd = miniBarEl.getBoundingClientRect();
      const cEl = miniBarEl.querySelector("#mini-bar-cover");
      covEnd = cEl.getBoundingClientRect();
      covEndRadius = parseFloat(window.getComputedStyle(cEl).borderRadius) || 9;
      const tEl = miniBarEl.querySelector("#mini-bar-title");
      const sEl = miniBarEl.querySelector("#mini-bar-subtitle");
      const pEl = miniBarEl.querySelector("#mini-bar-play-btn");
      const dEl = miniBarEl.querySelector("#mini-bar-dismiss-btn");
      titEnd = tEl ? tEl.getBoundingClientRect() : null;
      titEndFs = computedFontPx(tEl, 16);
      subEnd = sEl ? sEl.getBoundingClientRect() : null;
      playEnd = pEl ? pEl.getBoundingClientRect() : null;
      disEnd = dEl ? dEl.getBoundingClientRect() : null;
      if (sEl) subNode.textContent = sEl.textContent;
      if (pEl) playNode.querySelector(".sh-txt").textContent = pEl.textContent;
      if (dEl) dismissNode.textContent = dEl.textContent;
      if (subEnd) {
        subRelX = subEnd.left - (boxEnd.left + boxBorder);
        subRelY = subEnd.top - (boxEnd.top + boxBorder);
        subW = subEnd.width;
        subNode.style.left = `${subRelX}px`;
        subNode.style.top = `${subRelY}px`;
        subNode.style.width = `${subW}px`;
      }
      if (disEnd) {
        disRightInset = (boxEnd.right - boxBorder) - disEnd.right;
        disRelY = disEnd.top - (boxEnd.top + boxBorder);
      }
      if (titEnd) {
        titNode.style.width = `${titEnd.width}px`;
      }
      targetBg = cssVar("--mini-bar-bg");
      miniBarEl.style.visibility = "hidden";
      if (playStart) playNode.style.display = "flex";
    } else if (cardEl) {
      boxEnd = cardEl.getBoundingClientRect();
      const cEl = cardEl.querySelector(".podcast-cover");
      covEnd = cEl.getBoundingClientRect();
      covEndRadius = parseFloat(window.getComputedStyle(cEl).borderRadius) || 8;
      const tEl = cardEl.querySelector(".podcast-card-title");
      titEnd = tEl ? tEl.getBoundingClientRect() : null;
      titEndFs = computedFontPx(tEl, 15);
      targetBg = cssVar("--card-bg");
      cardEl.style.visibility = "hidden";
      playNode.style.display = "none";
    } else {
      shrinker.remove();
      return;
    }

    const dur = isMini ? 500 : 370;
    await new Promise((resolve) => {
      runLoop(
        dur,
        (p) => {
          const mp = Math.min(1, p / 0.86);
          const boxE = 1 - Math.pow(1 - mp, 3.2);
          const covE = mp >= 1 ? 1 : easeOutElastic(mp, isMini ? 4.8 : 4.5, 1.23);
          const playE = mp >= 1 ? 1 : easeOutElastic(mp, 5.0, 1.18);

          const bx = lerp(areaStart.left, boxEnd.left, boxE);
          const by = lerp(areaStart.top, boxEnd.top, boxE);
          const bw = lerp(areaStart.width, boxEnd.width, boxE);
          const bh = lerp(areaStart.height, boxEnd.height, boxE);
          const innerW = bw - 2 * boxBorder;
          const innerH = bh - 2 * boxBorder;

          shrinker.style.left = `${bx}px`;
          shrinker.style.top = `${by}px`;
          shrinker.style.width = `${bw}px`;
          shrinker.style.height = `${bh}px`;
          shrinker.style.borderRadius = `${lerp(0, isMini ? 14 : 13, boxE)}px`;
          shrinker.style.background = blendHex(startBg, targetBg, boxE);
          shrinker.style.borderColor = mp > 0.35 ? "var(--border-line)" : "transparent";

          if (isMini) {
            leftBar.style.opacity = String(clamp((mp - 0.45) / 0.45, 0, 1));
          }

          const cSz = clamp(lerp(covStart.width, covEnd.width, covE), 28, 460);
          const cx = lerp(covStart.left + covStart.width / 2, covEnd.left + covEnd.width / 2, covE) - (bx + boxBorder);
          const rawCy = lerp(covStart.top + covStart.height / 2, covEnd.top + covEnd.height / 2, covE) - (by + boxBorder);
          // Strictly clamp cover inside mini-bar inner bounds so elastic overshoot never spills below the bar
          const cy = isMini ? clamp(rawCy, cSz / 2, Math.max(cSz / 2, innerH - cSz / 2)) : rawCy;
          covNode.style.left = `${cx - cSz / 2}px`;
          covNode.style.top = `${cy - cSz / 2}px`;
          covNode.style.width = `${cSz}px`;
          covNode.style.height = `${cSz}px`;
          covNode.style.borderRadius = `${lerp(covStartRadius, covEndRadius, boxE)}px`;

          if (titEnd) {
            const tx = lerp(titStart.left, titEnd.left, boxE) - (bx + boxBorder);
            const ty = lerp(titStart.top, titEnd.top, boxE) - (by + boxBorder);
            titNode.style.left = `${tx}px`;
            titNode.style.top = `${ty}px`;
            titNode.style.fontSize = `${lerp(titStartFs, titEndFs, boxE)}px`;
            if (!isMini && mp > 0.35) {
              titNode.style.opacity = String(Math.max(0, 1 - (mp - 0.35) / 0.40));
            }
          }

          if (isMini && playStart && playEnd) {
            const pw = lerp(playStart.width, playEnd.width, boxE);
            const ph = lerp(playStart.height, playEnd.height, boxE);
            const pcx = lerp(playStart.left + playStart.width / 2, playEnd.left + playEnd.width / 2, playE) - (bx + boxBorder);
            const rawPcy = lerp(playStart.top + playStart.height / 2, playEnd.top + playEnd.height / 2, playE) - (by + boxBorder);
            const pcy = clamp(rawPcy, ph / 2, Math.max(ph / 2, innerH - ph / 2));
            playNode.style.left = `${pcx - pw / 2}px`;
            playNode.style.top = `${pcy - ph / 2}px`;
            playNode.style.width = `${pw}px`;
            playNode.style.height = `${ph}px`;
            playNode.style.borderRadius = `${lerp(17, 10, boxE)}px`;
            if (mp >= 0.45) {
              playNode.querySelector(".sh-tri").style.display = "none";
              playNode.querySelector(".sh-txt").style.display = "inline";
            }
          }

          if (isMini && subEnd && mp >= 0.46) {
            const sp = clamp((mp - 0.46) / 0.44, 0, 1);
            subNode.style.opacity = String(sp);
          }

          if (isMini && disEnd && mp >= 0.44) {
            const dp = clamp((mp - 0.44) / 0.48, 0, 1);
            const pe = dp >= 1 ? 1 : easeOutElastic(dp, 5.0, 1.20);
            dismissNode.style.left = `${innerW - disRightInset - disEnd.width}px`;
            dismissNode.style.top = `${disRelY}px`;
            dismissNode.style.width = `${disEnd.width}px`;
            dismissNode.style.height = `${disEnd.height}px`;
            dismissNode.style.opacity = String(clamp(dp * 1.4, 0, 1));
            dismissNode.style.transform = `scale(${Math.max(0.05, pe)})`;
          }
        },
        resolve
      );
    });

    // Settled hold so handoff to live widget is 100% invisible
    await new Promise((r) => setTimeout(r, isMini ? 85 : 35));
    if (miniBarEl) miniBarEl.style.visibility = "";
    if (cardEl) cardEl.style.visibility = "";
    shrinker.remove();
  }

  // =========================================================================
  // 8. GRID INSERT (NEIGHBOR SHIFT + DROP-IN) & PARTICLE EVAPORATE + REFLOW
  // =========================================================================

  function animateGridInsert(gridEl, isReducedMotion, onComplete) {
    const cards = gridEl ? Array.from(gridEl.querySelectorAll(".podcast-card")) : [];
    if (isReducedMotion || !cards.length) {
      if (onComplete) setTimeout(onComplete, 120);
      return;
    }

    const newCard = cards[0];
    const rects = cards.map((c) => c.getBoundingClientRect());

    // Shift cards 1..N back by 1 slot (into slot k-1) and hide card 0 at y=-42px
    const shifts = [];
    for (let k = 1; k < cards.length; k++) {
      const dx = rects[k - 1].left - rects[k].left;
      const dy = rects[k - 1].top - rects[k].top;
      cards[k].style.transition = "none";
      cards[k].style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      shifts.push({ el: cards[k], dx, dy });
    }

    newCard.style.transition = "none";
    newCard.style.opacity = "0";
    newCard.style.transform = "translate3d(0, -42px, 0)";
    const origBorder = newCard.style.borderColor;
    newCard.style.borderColor = "var(--orange-accent)";

    runLoop(
      520,
      (p) => {
        if (shifts.length) {
          const se = easeOutElastic(Math.min(1, p / 0.85), 5.2, 1.08);
          for (const s of shifts) {
            s.el.style.transform = `translate3d(${s.dx * (1 - se)}px, ${s.dy * (1 - se)}px, 0)`;
          }
        }
        if (p >= 0.18) {
          const np = Math.min(1, (p - 0.18) / 0.82);
          const ne = easeOutElastic(np, 4.2, 1.30);
          newCard.style.opacity = String(Math.min(1, np * 3));
          newCard.style.transform = `translate3d(0, ${-42 * (1 - ne)}px, 0)`;
        }
      },
      () => {
        for (const s of shifts) {
          s.el.style.transform = "";
          s.el.style.transition = "";
        }
        newCard.style.transform = "";
        newCard.style.opacity = "";
        newCard.style.transition = "";
        newCard.style.borderColor = origBorder;
        if (onComplete) setTimeout(onComplete, 480);
      }
    );
  }

  function sampleCardColors(cardEl) {
    const img = cardEl ? cardEl.querySelector(".podcast-cover img") : null;
    if (img && img.complete && img.naturalWidth > 4) {
      try {
        const cvs = document.createElement("canvas");
        cvs.width = 5;
        cvs.height = 5;
        const ctx = cvs.getContext("2d");
        ctx.drawImage(img, 0, 0, 5, 5);
        const data = ctx.getImageData(0, 0, 5, 5).data;
        const out = [];
        for (let i = 0; i < data.length; i += 4) {
          out.push(`rgb(${data[i]},${data[i + 1]},${data[i + 2]})`);
        }
        if (out.length) return out;
      } catch (_e) {
        /* fallback below */
      }
    }
    return ["var(--orange-accent)", "var(--orange-hl)", "var(--gold-star)", "var(--text-gray)"];
  }

  function evaporateCardWithReflow(cardEl, heroLayerEl, isReducedMotion, onComplete) {
    if (isReducedMotion || !cardEl) {
      if (onComplete) onComplete();
      return;
    }
    const gridEl = cardEl.parentElement;
    const allCards = gridEl ? Array.from(gridEl.querySelectorAll(".podcast-card")) : [cardEl];
    const idx = allCards.indexOf(cardEl);
    const rects = allCards.map((c) => c.getBoundingClientRect());
    const r = rects[idx >= 0 ? idx : 0];
    const palette = sampleCardColors(cardEl);

    cardEl.style.visibility = "hidden";

    // Spawn ~92 rising cover-sampled particles on a single lightweight overlay canvas!
    const dpr = window.devicePixelRatio || 1;
    const fx = document.createElement("canvas");
    fx.width = Math.round(window.innerWidth * dpr);
    fx.height = Math.round(window.innerHeight * dpr);
    fx.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;";
    heroLayerEl.appendChild(fx);
    const ctx = fx.getContext("2d");

    const particles = Array.from({ length: 92 }, (_, i) => ({
      x: r.left + Math.random() * r.width,
      y: r.top + Math.random() * r.height,
      vx: (Math.random() - 0.5) * 150,
      vy: -35 - Math.random() * 145,
      r: 2.5 + Math.random() * 4.5,
      col: palette[i % palette.length],
      delay: Math.random() * 0.16,
    }));

    // Following cards (idx+1 .. end) slide elastically into their new (k-1) slot!
    const followers = [];
    if (idx >= 0) {
      for (let k = idx + 1; k < allCards.length; k++) {
        const dx = rects[k - 1].left - rects[k].left;
        const dy = rects[k - 1].top - rects[k].top;
        allCards[k].style.transition = "none";
        followers.push({ el: allCards[k], dx, dy });
      }
    }

    runLoop(
      540,
      (p, dt) => {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

        for (const pt of particles) {
          if (p < pt.delay) continue;
          const lp = clamp((p - pt.delay) / (1 - pt.delay), 0, 1);
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy -= 40 * dt;
          ctx.globalAlpha = Math.max(0, 1 - lp * lp);
          ctx.fillStyle = pt.col;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(0.6, pt.r * (1 - 0.65 * lp)), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        if (p >= 0.16 && followers.length) {
          const rp = clamp((p - 0.16) / 0.84, 0, 1);
          const re = easeOutElastic(rp, 5.2, 1.08);
          for (const f of followers) {
            f.el.style.transform = `translate3d(${f.dx * re}px, ${f.dy * re}px, 0)`;
          }
        }
      },
      () => {
        fx.remove();
        for (const f of followers) {
          f.el.style.transform = "";
          f.el.style.transition = "";
        }
        if (onComplete) onComplete();
      }
    );
  }

  window.BBCAnim = {
    easeOutElastic,
    createVinylController,
    expandLoginButtonToHome,
    shrinkPageToLoginButton,
    slideStageTransition,
    slidePaginationSwap,
    animateMiniBarCRTDismiss,
    animateCardPlayToMiniBar,
    animateHeroToDetail,
    shrinkDetailToOrigin,
    animateGridInsert,
    evaporateCardWithReflow,
  };
})();
