/* Playable BBC Sounds Secret Easter Eggs: Snake, Card Match, and Flappy Bird */
(() => {
  function launchGameModal(kind, openModal, closeModal) {
    if (kind === "snake") {
      runSnake(openModal, closeModal);
    } else if (kind === "memory") {
      runMemory(openModal, closeModal);
    } else if (kind === "flappy") {
      runFlappy(openModal, closeModal);
    }
  }

  function runSnake(openModal, closeModal) {
    let cleanup = () => {};
    openModal(
      `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
         <div>
           <div class="eyebrow">SECRET ARCADE</div>
           <h3 style="margin:2px 0 0;font-size:1.25rem;">BBC Sounds Snake</h3>
         </div>
         <div id="snake-score" style="font-weight:800;color:var(--orange-accent);">Score: 0</div>
       </div>
       <p style="margin:0 0 10px;font-size:0.82rem;color:var(--text-gray);">Use Arrow keys or WASD to steer. Collect orange sound waves!</p>
       <canvas id="egg-canvas" width="440" height="320" style="width:100%;background:#111215;border:1px solid var(--border-line);border-radius:10px;display:block;"></canvas>
       <div style="display:flex;justify-content:space-between;margin-top:12px;">
         <button id="egg-restart" type="button" class="pill-btn pill-btn--primary pill-btn--compact">Restart</button>
         <button id="egg-close" type="button" class="pill-btn pill-btn--compact">Close</button>
       </div>`,
      { wide: true, onClose: () => cleanup() }
    );

    const cvs = document.getElementById("egg-canvas");
    const ctx = cvs.getContext("2d");
    const scoreEl = document.getElementById("snake-score");
    const cols = 22, rows = 16, cell = 20;
    let snake, dir, nextDir, food, score, alive, timer;

    function spawnFood() {
      while (true) {
        const fx = Math.floor(Math.random() * cols);
        const fy = Math.floor(Math.random() * rows);
        if (!snake.some((s) => s.x === fx && s.y === fy)) {
          food = { x: fx, y: fy };
          return;
        }
      }
    }

    function reset() {
      snake = [{ x: 10, y: 8 }, { x: 9, y: 8 }, { x: 8, y: 8 }];
      dir = { x: 1, y: 0 };
      nextDir = { x: 1, y: 0 };
      score = 0;
      alive = true;
      scoreEl.textContent = "Score: 0";
      spawnFood();
      draw();
    }

    function draw() {
      ctx.fillStyle = "#111215";
      ctx.fillRect(0, 0, cvs.width, cvs.height);
      ctx.fillStyle = "#ff751f";
      ctx.beginPath();
      ctx.arc(food.x * cell + cell / 2, food.y * cell + cell / 2, cell * 0.38, 0, Math.PI * 2);
      ctx.fill();

      snake.forEach((seg, idx) => {
        ctx.fillStyle = idx === 0 ? "#ff914d" : "#f7f7f7";
        ctx.fillRect(seg.x * cell + 2, seg.y * cell + 2, cell - 4, cell - 4);
      });

      if (!alive) {
        ctx.fillStyle = "rgba(0,0,0,0.68)";
        ctx.fillRect(0, 0, cvs.width, cvs.height);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 22px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Game Over — Press Restart", cvs.width / 2, cvs.height / 2);
      }
    }

    function tick() {
      if (!alive) return;
      dir = nextDir;
      const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
      if (
        head.x < 0 || head.x >= cols || head.y < 0 || head.y >= rows ||
        snake.some((s) => s.x === head.x && s.y === head.y)
      ) {
        alive = false;
        draw();
        return;
      }
      snake.unshift(head);
      if (head.x === food.x && head.y === food.y) {
        score += 10;
        scoreEl.textContent = `Score: ${score}`;
        spawnFood();
      } else {
        snake.pop();
      }
      draw();
    }

    function onKey(e) {
      const k = e.key.toLowerCase();
      if ((k === "arrowup" || k === "w") && dir.y === 0) { nextDir = { x: 0, y: -1 }; e.preventDefault(); }
      else if ((k === "arrowdown" || k === "s") && dir.y === 0) { nextDir = { x: 0, y: 1 }; e.preventDefault(); }
      else if ((k === "arrowleft" || k === "a") && dir.x === 0) { nextDir = { x: -1, y: 0 }; e.preventDefault(); }
      else if ((k === "arrowright" || k === "d") && dir.x === 0) { nextDir = { x: 1, y: 0 }; e.preventDefault(); }
    }

    window.addEventListener("keydown", onKey);
    reset();
    timer = setInterval(tick, 105);
    cleanup = () => {
      clearInterval(timer);
      window.removeEventListener("keydown", onKey);
    };
    document.getElementById("egg-restart").onclick = reset;
    document.getElementById("egg-close").onclick = closeModal;
  }

  function runMemory(openModal, closeModal) {
    const symbols = ["🎧", "🎙️", "📻", "🎵", "⚡", "★", "🌍", "🔬"];
    let deck = [], flipped = [], matched = new Set(), moves = 0, locked = false;

    openModal(
      `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
         <div>
           <div class="eyebrow">SECRET ARCADE</div>
           <h3 style="margin:2px 0 0;font-size:1.25rem;">BBC Sounds Card Match</h3>
         </div>
         <div id="mem-moves" style="font-weight:800;color:var(--orange-accent);">Moves: 0</div>
       </div>
       <div id="mem-grid" style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0;"></div>
       <div style="display:flex;justify-content:space-between;margin-top:12px;">
         <button id="egg-restart" type="button" class="pill-btn pill-btn--primary pill-btn--compact">New deck</button>
         <button id="egg-close" type="button" class="pill-btn pill-btn--compact">Close</button>
       </div>`,
      { wide: false }
    );

    const grid = document.getElementById("mem-grid");
    const movesEl = document.getElementById("mem-moves");

    function init() {
      deck = [...symbols, ...symbols].sort(() => Math.random() - 0.5);
      flipped = [];
      matched = new Set();
      moves = 0;
      locked = false;
      render();
    }

    function render() {
      movesEl.textContent = matched.size === deck.length ? `Won in ${moves} moves! 🎉` : `Moves: ${moves}`;
      grid.innerHTML = "";
      deck.forEach((sym, i) => {
        const isUp = flipped.includes(i) || matched.has(i);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.style.cssText = `height:68px;border-radius:10px;font-size:1.65rem;cursor:pointer;border:1.5px solid ${
          matched.has(i) ? "var(--orange-accent)" : "var(--border-line)"
        };background:${isUp ? "var(--selected-bg)" : "var(--input-bg)"};color:var(--text-white);`;
        btn.textContent = isUp ? sym : "?";
        btn.onclick = () => {
          if (locked || isUp) return;
          flipped.push(i);
          render();
          if (flipped.length === 2) {
            moves++;
            const [a, b] = flipped;
            if (deck[a] === deck[b]) {
              matched.add(a);
              matched.add(b);
              flipped = [];
              render();
            } else {
              locked = true;
              setTimeout(() => {
                flipped = [];
                locked = false;
                render();
              }, 620);
            }
          }
        };
        grid.appendChild(btn);
      });
    }

    init();
    document.getElementById("egg-restart").onclick = init;
    document.getElementById("egg-close").onclick = closeModal;
  }

  function runFlappy(openModal, closeModal) {
    let rafId = null;
    let cleanup = () => {};
    openModal(
      `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
         <div>
           <div class="eyebrow">SECRET ARCADE</div>
           <h3 style="margin:2px 0 0;font-size:1.25rem;">BBC Sounds Flappy Vinyl</h3>
         </div>
         <div id="flap-score" style="font-weight:800;color:var(--orange-accent);">Score: 0</div>
       </div>
       <p style="margin:0 0 10px;font-size:0.82rem;color:var(--text-gray);">Click or press Space to flap through the sound bars!</p>
       <canvas id="egg-canvas" width="440" height="320" style="width:100%;background:#111215;border:1px solid var(--border-line);border-radius:10px;display:block;cursor:pointer;"></canvas>
       <div style="display:flex;justify-content:space-between;margin-top:12px;">
         <button id="egg-restart" type="button" class="pill-btn pill-btn--primary pill-btn--compact">Restart</button>
         <button id="egg-close" type="button" class="pill-btn pill-btn--compact">Close</button>
       </div>`,
      { wide: true, onClose: () => cleanup() }
    );

    const cvs = document.getElementById("egg-canvas");
    const ctx = cvs.getContext("2d");
    const scoreEl = document.getElementById("flap-score");
    let birdY, vel, pipes, score, alive, frame;

    function reset() {
      birdY = 150;
      vel = 0;
      pipes = [];
      score = 0;
      alive = true;
      frame = 0;
      scoreEl.textContent = "Score: 0";
    }

    function flap() {
      if (!alive) {
        reset();
        return;
      }
      vel = -5.4;
    }

    function step() {
      ctx.fillStyle = "#111215";
      ctx.fillRect(0, 0, cvs.width, cvs.height);

      if (alive) {
        frame++;
        vel += 0.28;
        birdY += vel;
        if (frame % 85 === 0) {
          const gapTop = 45 + Math.random() * 140;
          pipes.push({ x: cvs.width, top: gapTop, gap: 96, passed: false });
        }
        pipes.forEach((p) => {
          p.x -= 2.5;
          if (!p.passed && p.x + 42 < 85) {
            p.passed = true;
            score++;
            scoreEl.textContent = `Score: ${score}`;
          }
          if (85 + 13 > p.x && 85 - 13 < p.x + 42) {
            if (birdY - 13 < p.top || birdY + 13 > p.top + p.gap) {
              alive = false;
            }
          }
        });
        pipes = pipes.filter((p) => p.x > -50);
        if (birdY < 12 || birdY > cvs.height - 12) alive = false;
      }

      ctx.fillStyle = "#303339";
      pipes.forEach((p) => {
        ctx.fillRect(p.x, 0, 42, p.top);
        ctx.fillRect(p.x, p.top + p.gap, 42, cvs.height - (p.top + p.gap));
        ctx.fillStyle = "#ff751f";
        ctx.fillRect(p.x - 2, p.top - 8, 46, 8);
        ctx.fillRect(p.x - 2, p.top + p.gap, 46, 8);
        ctx.fillStyle = "#303339";
      });

      // Spinning vinyl bird
      ctx.beginPath();
      ctx.arc(85, birdY, 14, 0, Math.PI * 2);
      ctx.fillStyle = "#1c1e24";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(85, birdY, 6, 0, Math.PI * 2);
      ctx.fillStyle = "#ff751f";
      ctx.fill();

      if (!alive) {
        ctx.fillStyle = "rgba(0,0,0,0.65)";
        ctx.fillRect(0, 0, cvs.width, cvs.height);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 20px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Tap or press Space to play again", cvs.width / 2, cvs.height / 2);
      }
      rafId = requestAnimationFrame(step);
    }

    function onKey(e) {
      if (e.code === "Space") {
        e.preventDefault();
        flap();
      }
    }

    cvs.onclick = flap;
    window.addEventListener("keydown", onKey);
    reset();
    rafId = requestAnimationFrame(step);
    cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKey);
    };
    document.getElementById("egg-restart").onclick = reset;
    document.getElementById("egg-close").onclick = closeModal;
  }

  window.BBCGames = { launchGameModal };
})();
