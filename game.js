(() => {
  "use strict";

  /**
   * Procedural Web Audio API sound effects & ambient substation background music.
   */
  class SoundManager {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.bgmInterval = null;
      this.bgmStep = 0;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.muted) {
        this.stopMusic();
      } else {
        this.startMusic();
      }
      return this.muted;
    }

    playTone(freq, duration, type = "sine", gainVal = 0.08, slideTo = null) {
      if (this.muted) return;
      this.ensureContext();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }

      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    playMove() {
      this.playTone(260, 0.045, "triangle", 0.035, 320);
    }

    playTrace() {
      this.playTone(520, 0.09, "sine", 0.06, 780);
    }

    playEnclose() {
      this.playTone(440, 0.18, "sine", 0.07, 660);
      setTimeout(() => this.playTone(660, 0.22, "triangle", 0.06, 880), 70);
    }

    playSurgeHit() {
      this.playTone(150, 0.22, "sawtooth", 0.09, 65);
    }

    playVictory() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        setTimeout(() => this.playTone(f, 0.2, "triangle", 0.07), idx * 85);
      });
    }

    playFailure() {
      [330, 260, 180].forEach((f, idx) => {
        setTimeout(() => this.playTone(f, 0.22, "sawtooth", 0.06), idx * 110);
      });
    }

    startMusic() {
      if (this.muted || this.bgmInterval !== null) return;
      this.ensureContext();
      const notes = [110, 130.81, 146.83, 164.81, 146.83, 130.81];
      this.bgmInterval = window.setInterval(() => {
        if (this.muted) return;
        const freq = notes[this.bgmStep % notes.length];
        this.playTone(freq, 0.42, "sine", 0.025);
        this.bgmStep += 1;
      }, 480);
    }

    stopMusic() {
      if (this.bgmInterval !== null) {
        clearInterval(this.bgmInterval);
        this.bgmInterval = null;
      }
    }
  }

  /**
   * Theme palette for the dark futuristic substation canvas.
   */
  const THEME = {
    bgCenter: "#0b1320",
    bgEdge: "#05080e",
    gridMinor: "rgba(38, 84, 124, 0.14)",
    gridMajor: "rgba(56, 138, 196, 0.24)",
    gridCross: "rgba(86, 186, 245, 0.35)",
    conduitBase: "rgba(28, 86, 130, 0.32)",
    conduitGlow: "rgba(34, 211, 238, 0.55)",
    nodeCore: "#38bdf8",
    nodeRing: "rgba(56, 189, 248, 0.25)",
    frameAccent: "rgba(64, 196, 255, 0.45)",
    gridBorder: "rgba(56, 189, 248, 0.72)",
    cellHover: "rgba(56, 189, 248, 0.18)",
    cellCursor: "rgba(34, 211, 238, 0.85)",
    cellActive: "rgba(14, 165, 233, 0.35)",
    coordText: "rgba(125, 166, 201, 0.65)",
    hudText: "rgba(143, 184, 216, 0.72)",
    hudSubtle: "rgba(86, 148, 196, 0.42)",
    pulseGlow: "rgba(0, 212, 255, 0.08)",
  };

  const GRID_MINOR_SIZE = 32;
  const GRID_MAJOR_STEP = 4; // Major line every 4 minor cells (128px)

  class SubstationCanvas {
    /**
     * @param {HTMLCanvasElement} canvas
     */
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.rafId = null;
      this.startTime = performance.now();
      this.lastTime = this.startTime;
      this.mode = "menu"; // "menu" | "active"

      // Coordinate-based territory grid
      this.grid = {
        cols: 24,
        rows: 14,
        cellSize: 32,
        originX: 0,
        originY: 0,
        hoverCell: null, // { col, row } | null
        cursor: { col: 0, row: 0 },
        activeCells: new Set(),
      };

      // Futuristic planimeter control marker (player)
      this.player = {
        col: 0,
        row: 0,
        renderCol: 0,
        renderRow: 0,
        keysDown: new Set(),
        stepTimer: 0,
        stepInterval: 0.11, // seconds between steps when holding a key
        hitCooldown: 0,
      };

      // Electrical voltage surge hazards (disabled in Level 1 tutorial)
      this.hazards = {
        enabled: false,
        surges: [],
        movingArcs: [],
        playerHits: 0,
        maxHits: 3,
      };

      // Rotating spotlight system
      this.spotlight = {
        angle: 0,
        speed: 0.5,
        halfCone: Math.PI / 6,
      };

      // Plasma-conduit planimeter assembly
      this.planimeter = {
        nodes: [
          { col: 5, row: 4 },
          { col: 12, row: 4 },
          { col: 12, row: 9 },
        ],
        closed: false,
        enclosedCells: [],
        result: null, // "success" | "failure" | null
        feedbackText: "",
      };

      this.handleResize = this.resize.bind(this);
      this.loop = this.loop.bind(this);
    }

    /**
     * Initialize listeners and start the render loop.
     */
    init() {
      this.resize();
      window.addEventListener("resize", this.handleResize);
      this.rafId = requestAnimationFrame(this.loop);
    }

    /**
     * Set current visual mode.
     * @param {"menu" | "active"} mode
     */
    setMode(mode) {
      this.mode = mode;
    }

    /**
     * Match canvas backing store to viewport size and devicePixelRatio.
     */
    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      this.updateGridLayout();
    }

    /**
     * Compute centered square grid dimensions within the viewport frame.
     */
    updateGridLayout() {
      const { cols, rows } = this.grid;
      const padX = 72;
      const padTop = 128; // Leave room for the top HUD
      const padBottom = 68;

      const availW = Math.max(240, this.width - padX * 2);
      const availH = Math.max(180, this.height - padTop - padBottom);
      const cellSize = Math.max(16, Math.floor(Math.min(availW / cols, availH / rows)));

      this.grid.cellSize = cellSize;
      this.grid.originX = Math.floor((this.width - cols * cellSize) * 0.5);
      this.grid.originY = Math.floor(padTop + (availH - rows * cellSize) * 0.5);
    }

    /**
     * Convert screen coordinates to grid cell coordinates, or null if outside.
     * @param {number} screenX
     * @param {number} screenY
     * @returns {{ col: number, row: number } | null}
     */
    screenToCell(screenX, screenY) {
      const { cols, rows, cellSize, originX, originY } = this.grid;
      const col = Math.floor((screenX - originX) / cellSize);
      const row = Math.floor((screenY - originY) / cellSize);
      if (col < 0 || col >= cols || row < 0 || row >= rows) {
        return null;
      }
      return { col, row };
    }

    setHoverCell(cell) {
      this.grid.hoverCell = cell;
    }

    moveCursor(dCol, dRow) {
      const { cols, rows, cursor } = this.grid;
      cursor.col = Math.max(0, Math.min(cols - 1, cursor.col + dCol));
      cursor.row = Math.max(0, Math.min(rows - 1, cursor.row + dRow));
    }

    toggleCell(col, row) {
      const p = this.planimeter;

      // If already closed, start a new trace from this cell
      if (p.closed) {
        p.nodes = [{ col, row }];
        p.closed = false;
        p.enclosedCells = [];
        p.result = null;
        p.feedbackText = "";
        if (window.gameHUD) {
          window.gameHUD.update({ enclosedArea: 0, status: "ROUTING" });
        }
        return;
      }

      // Close the loop if clicking/activating P1 with at least 3 nodes
      if (p.nodes.length >= 3 && p.nodes[0].col === col && p.nodes[0].row === row) {
        this.closeTerritoryLoop();
        return;
      }

      const idx = p.nodes.findIndex((n) => n.col === col && n.row === row);
      if (idx !== -1) {
        p.nodes.splice(idx, 1);
        if (this.sound) this.sound.playTrace();
      } else {
        p.nodes.push({ col, row });
        if (this.sound) this.sound.playTrace();
        if (window.gameHUD) {
          window.gameHUD.update({ status: "ROUTING" });
        }
      }
    }

    /**
     * Close the boundary loop, compute enclosed cells, and compare with target area.
     */
    closeTerritoryLoop() {
      const p = this.planimeter;
      if (p.nodes.length < 3) return;

      p.closed = true;
      p.enclosedCells = this.computeEnclosedCells(p.nodes);

      const cellArea = 50;
      const cellCount = p.enclosedCells.length;
      const areaSqM = cellCount * cellArea;
      const targetArea = window.gameHUD ? window.gameHUD.state.targetArea : 1200;
      const targetCells = Math.round(targetArea / cellArea);

      if (areaSqM === targetArea) {
        p.result = "success";
        if (this.sound) this.sound.playVictory();
        p.feedbackText = `TARGET ACHIEVED: ${areaSqM} m² (${cellCount} CELLS)`;

        const level = window.gameHUD ? window.gameHUD.state.level : 1;
        const timeLeft = window.gameHUD ? window.gameHUD.state.timeRemaining : 0;
        const territoryPts = areaSqM;
        const levelBonus = level * 500;
        const timeBonus = timeLeft * 10;
        const noHitBonus = this.hazards.playerHits === 0 ? 150 : 0;
        const earned = territoryPts + levelBonus + timeBonus + noHitBonus;

        if (window.gameHUD) {
          window.gameHUD.update({
            enclosedArea: areaSqM,
            score: window.gameHUD.state.score + earned,
            status: "TARGET MATCHED",
          });
        }
        if (this.onLevelWin) {
          this.onLevelWin({
            areaSqM,
            cellCount,
            territoryPts,
            levelBonus,
            timeBonus,
            noHitBonus,
            earned,
            totalScore: window.gameHUD ? window.gameHUD.state.score : earned,
          });
        }
      } else {
        p.result = "failure";
        if (this.sound) this.sound.playEnclose();
        const diff = areaSqM < targetArea ? "TOO LOW" : "TOO HIGH";
        p.feedbackText = `AREA ${diff}: ${areaSqM} / ${targetArea} m² (${cellCount} / ${targetCells} CELLS)`;
        if (window.gameHUD) {
          window.gameHUD.update({
            enclosedArea: areaSqM,
            status: areaSqM < targetArea ? "AREA TOO LOW" : "AREA TOO HIGH",
          });
        }
        if (this.onLevelLose) {
          this.onLevelLose(p.feedbackText);
        }
      }
    }

    /**
     * Point-in-polygon (ray casting) over grid cell centers.
     * @param {{ col: number, row: number }[]} polygon
     * @returns {{ col: number, row: number }[]}
     */
    computeEnclosedCells(polygon) {
      const { cols, rows } = this.grid;
      const enclosed = [];

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (this.isPointInPolygon(c + 0.5, r + 0.5, polygon)) {
            enclosed.push({ col: c, row: r });
          }
        }
      }
      return enclosed;
    }

    isPointInPolygon(x, y, polygon) {
      let inside = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].col + 0.5;
        const yi = polygon[i].row + 0.5;
        const xj = polygon[j].col + 0.5;
        const yj = polygon[j].row + 0.5;

        const intersect =
          yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    }

    /**
     * Main animation frame loop.
     * @param {number} now
     */
    loop(now) {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      const elapsedSec = (now - this.startTime) / 1000;

      if (this.mode === "active") {
        const isLevel2 = window.gameHUD && window.gameHUD.state.level >= 2;
        const targetSpeed = isLevel2 ? 0.72 : 0.45;
        this.spotlight.speed += (targetSpeed - this.spotlight.speed) * Math.min(1, 3 * dt);
        this.spotlight.angle = (this.spotlight.angle + this.spotlight.speed * dt) % (Math.PI * 2);

        this.updatePlayer(dt);
        this.updateHazards(dt);
      }

      this.render(elapsedSec);
      this.rafId = requestAnimationFrame(this.loop);
    }

    /**
     * Update smooth player movement and held-key stepping.
     * @param {number} dt
     */
    updatePlayer(dt) {
      const p = this.player;

      // Handle held movement keys
      let dCol = 0;
      let dRow = 0;
      if (p.keysDown.has("ArrowUp") || p.keysDown.has("w") || p.keysDown.has("W")) dRow -= 1;
      if (p.keysDown.has("ArrowDown") || p.keysDown.has("s") || p.keysDown.has("S")) dRow += 1;
      if (p.keysDown.has("ArrowLeft") || p.keysDown.has("a") || p.keysDown.has("A")) dCol -= 1;
      if (p.keysDown.has("ArrowRight") || p.keysDown.has("d") || p.keysDown.has("D")) dCol += 1;

      if (dCol !== 0 || dRow !== 0) {
        p.stepTimer -= dt;
        if (p.stepTimer <= 0) {
          this.movePlayer(dCol, dRow);
          p.stepTimer = p.stepInterval;
        }
      } else {
        p.stepTimer = 0;
      }

      // Smooth exponential interpolation toward target grid cell
      const lerpFactor = 1 - Math.exp(-22 * dt);
      p.renderCol += (p.col - p.renderCol) * lerpFactor;
      p.renderRow += (p.row - p.renderRow) * lerpFactor;

      if (p.hitCooldown > 0) {
        p.hitCooldown = Math.max(0, p.hitCooldown - dt);
      }
    }

    /**
     * Initialize predictable patrolling electrical arc hazards for Level 2+.
     */
    initLevel2Hazards() {
      this.hazards.playerHits = 0;
      this.hazards.movingArcs = [
        {
          axis: "x", // moves horizontally along row 5
          fixedIndex: 5,
          pos: 4,
          min: 3,
          max: 20,
          dir: 1,
          speed: 3.5, // cells per second
          phase: "warning",
          timer: 1.4,
        },
        {
          axis: "y", // moves vertically along col 14
          fixedIndex: 14,
          pos: 10,
          min: 2,
          max: 11,
          dir: -1,
          speed: 2.8,
          phase: "warning",
          timer: 1.4,
        },
      ];
    }

    /**
     * Update moving electrical arc hazards and check player collision.
     * @param {number} dt
     */
    updateHazards(dt) {
      const h = this.hazards;
      if (!h.enabled) return;

      for (const arc of h.movingArcs) {
        arc.timer -= dt;

        if (arc.phase === "warning" && arc.timer <= 0) {
          arc.phase = "active";
          arc.timer = 2.6;
        } else if (arc.phase === "active") {
          arc.pos += arc.dir * arc.speed * dt;
          if (arc.pos >= arc.max) {
            arc.pos = arc.max;
            arc.dir = -1;
          } else if (arc.pos <= arc.min) {
            arc.pos = arc.min;
            arc.dir = 1;
          }

          if (arc.timer <= 0) {
            arc.phase = "cooldown";
            arc.timer = 1.0;
          }
        } else if (arc.phase === "cooldown" && arc.timer <= 0) {
          arc.phase = "warning";
          arc.timer = 1.4;
        }

        // Collision detection when arc is active
        if (arc.phase === "active" && this.player.hitCooldown <= 0) {
          const arcCol = arc.axis === "x" ? Math.round(arc.pos) : arc.fixedIndex;
          const arcRow = arc.axis === "y" ? Math.round(arc.pos) : arc.fixedIndex;

          if (this.player.col === arcCol && this.player.row === arcRow) {
            this.player.hitCooldown = 1.2;
            h.playerHits += 1;
            if (this.sound) this.sound.playSurgeHit();

            if (window.gameHUD) {
              const nextScore = Math.max(0, window.gameHUD.state.score - 100);
              window.gameHUD.update({
                score: nextScore,
                status: `ARC HIT (${h.playerHits}/${h.maxHits})`,
              });
            }

            if (h.playerHits >= h.maxHits && this.onLevelLose) {
              this.onLevelLose(
                `Substation overload: struck ${h.maxHits} times by moving plasma arcs.`
              );
            }
          }
        }
      }
    }

    /**
     * Move player by (dCol, dRow) with strict grid boundary collision.
     */
    movePlayer(dCol, dRow) {
      const { cols, rows } = this.grid;
      const nextCol = Math.max(0, Math.min(cols - 1, this.player.col + dCol));
      const nextRow = Math.max(0, Math.min(rows - 1, this.player.row + dRow));
      if (nextCol !== this.player.col || nextRow !== this.player.row) {
        if (this.sound) this.sound.playMove();
      }
      this.player.col = nextCol;
      this.player.row = nextRow;
      this.grid.cursor.col = nextCol;
      this.grid.cursor.row = nextRow;
    }

    /**
     * Render the dark futuristic substation background and technical grid.
     * @param {number} elapsedSec
     */
    render(elapsedSec) {
      const { ctx, width, height } = this;

      this.drawBackground(ctx, width, height);
      this.drawGrid(ctx, width, height);
      this.drawSubstationConduits(ctx, width, height, elapsedSec);
      if (this.mode === "active") {
        this.drawWithSpotlight(ctx, elapsedSec);
        this.drawPlayerMarker(ctx, elapsedSec);
        this.drawTutorialPrompt(ctx);
      }
      this.drawAmbientScan(ctx, width, height, elapsedSec);
      this.drawViewportFrame(ctx, width, height);
    }

    drawBackground(ctx, width, height) {
      const cx = width * 0.5;
      const cy = height * 0.5;
      const radius = Math.hypot(cx, cy);

      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      grad.addColorStop(0, THEME.bgCenter);
      grad.addColorStop(1, THEME.bgEdge);

      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    drawGrid(ctx, width, height) {
      const majorSize = GRID_MINOR_SIZE * GRID_MAJOR_STEP;
      const offsetX = (width % majorSize) * 0.5;
      const offsetY = (height % majorSize) * 0.5;

      // Minor grid lines
      ctx.beginPath();
      ctx.strokeStyle = THEME.gridMinor;
      ctx.lineWidth = 1;

      for (let x = offsetX % GRID_MINOR_SIZE; x < width; x += GRID_MINOR_SIZE) {
        const px = Math.floor(x) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height);
      }
      for (let y = offsetY % GRID_MINOR_SIZE; y < height; y += GRID_MINOR_SIZE) {
        const py = Math.floor(y) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
      }
      ctx.stroke();

      // Major grid lines
      ctx.beginPath();
      ctx.strokeStyle = THEME.gridMajor;
      ctx.lineWidth = 1;

      for (let x = offsetX; x < width; x += majorSize) {
        const px = Math.floor(x) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height);
      }
      for (let y = offsetY; y < height; y += majorSize) {
        const py = Math.floor(y) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
      }
      ctx.stroke();

      // Subtle crosshair ticks at major intersections
      ctx.beginPath();
      ctx.strokeStyle = THEME.gridCross;
      ctx.lineWidth = 1;
      const tick = 4;

      for (let x = offsetX; x < width; x += majorSize) {
        for (let y = offsetY; y < height; y += majorSize) {
          const px = Math.floor(x) + 0.5;
          const py = Math.floor(y) + 0.5;
          ctx.moveTo(px - tick, py);
          ctx.lineTo(px + tick, py);
          ctx.moveTo(px, py - tick);
          ctx.lineTo(px, py + tick);
        }
      }
      ctx.stroke();
    }

    /**
     * Draw ambient futuristic substation conduits and transformer nodes.
     */
    drawSubstationConduits(ctx, width, height, elapsedSec) {
      const cx = width * 0.5;
      const cy = height * 0.5;
      const spanX = Math.min(width * 0.36, 420);
      const spanY = Math.min(height * 0.3, 240);

      const routes = [
        [
          { x: 0, y: cy - spanY },
          { x: cx - spanX, y: cy - spanY },
          { x: cx - spanX * 0.55, y: cy - spanY * 0.35 },
          { x: cx + spanX * 0.55, y: cy - spanY * 0.35 },
          { x: cx + spanX, y: cy - spanY },
          { x: width, y: cy - spanY },
        ],
        [
          { x: 0, y: cy + spanY },
          { x: cx - spanX, y: cy + spanY },
          { x: cx - spanX * 0.55, y: cy + spanY * 0.35 },
          { x: cx + spanX * 0.55, y: cy + spanY * 0.35 },
          { x: cx + spanX, y: cy + spanY },
          { x: width, y: cy + spanY },
        ],
      ];

      ctx.save();
      ctx.lineWidth = 2;
      ctx.strokeStyle = THEME.conduitBase;

      for (const route of routes) {
        ctx.beginPath();
        route.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();

        // Draw transformer nodes at interior vertices
        for (let i = 1; i < route.length - 1; i++) {
          const { x, y } = route[i];
          ctx.beginPath();
          ctx.arc(x, y, 7, 0, Math.PI * 2);
          ctx.fillStyle = THEME.nodeRing;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(x, y, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = THEME.nodeCore;
          ctx.fill();
        }
      }

      // Animated plasma pulse traveling along the upper & lower conduits
      const pulseT = (elapsedSec * 0.22) % 1;
      for (const route of routes) {
        const pt = this.samplePolyline(route, pulseT);
        const glow = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, 18);
        glow.addColorStop(0, THEME.conduitGlow);
        glow.addColorStop(1, "rgba(34, 211, 238, 0)");

        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 18, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
    }

    /**
     * Draw the plasma-conduit planimeter assembly:
     * plasma conduit lines, boundary wheels, connection points, and control indicators.
     */
    drawPlanimeterAssembly(ctx, elapsedSec) {
      const { nodes, closed, enclosedCells } = this.planimeter;
      if (nodes.length === 0) return;

      const { cellSize, originX, originY } = this.grid;
      const toPx = (n) => ({
        x: originX + (n.col + 0.5) * cellSize,
        y: originY + (n.row + 0.5) * cellSize,
      });

      const pts = nodes.map(toPx);
      const pathPts = closed && pts.length >= 3 ? [...pts, pts[0]] : pts;

      ctx.save();

      // 0. Traced territory fill when boundary is closed
      if (closed && enclosedCells.length > 0) {
        const isSuccess = this.planimeter.result === "success";
        const isFailure = this.planimeter.result === "failure";
        ctx.fillStyle = isSuccess
          ? "rgba(16, 185, 129, 0.28)"
          : isFailure
            ? "rgba(248, 113, 113, 0.22)"
            : "rgba(6, 182, 212, 0.22)";
        ctx.strokeStyle = isSuccess
          ? "rgba(52, 211, 153, 0.55)"
          : isFailure
            ? "rgba(248, 113, 113, 0.45)"
            : "rgba(34, 211, 238, 0.32)";
        ctx.lineWidth = 1;
        for (const cell of enclosedCells) {
          const cx = originX + cell.col * cellSize;
          const cy = originY + cell.row * cellSize;
          ctx.fillRect(cx + 1, cy + 1, cellSize - 2, cellSize - 2);
          ctx.strokeRect(cx + 1, cy + 1, cellSize - 2, cellSize - 2);
        }
      }

      // 1. Plasma conduit lines
      if (pathPts.length >= 2) {
        // Outer plasma aura
        ctx.beginPath();
        pathPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = closed ? "rgba(34, 211, 238, 0.42)" : "rgba(34, 211, 238, 0.28)";
        ctx.lineWidth = 7;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();

        // Inner high-voltage plasma core
        ctx.beginPath();
        pathPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Animated energy pulse along the conduit assembly
        const pulseT = (elapsedSec * 0.35) % 1;
        const pulsePt = this.samplePolyline(pathPts, pulseT);
        const pulseGlow = ctx.createRadialGradient(
          pulsePt.x,
          pulsePt.y,
          0,
          pulsePt.x,
          pulsePt.y,
          14
        );
        pulseGlow.addColorStop(0, "rgba(224, 242, 254, 0.95)");
        pulseGlow.addColorStop(0.5, "rgba(34, 211, 238, 0.55)");
        pulseGlow.addColorStop(1, "rgba(34, 211, 238, 0)");
        ctx.fillStyle = pulseGlow;
        ctx.beginPath();
        ctx.arc(pulsePt.x, pulsePt.y, 14, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Boundary wheels & Connection points
      const wheelRadius = Math.max(8, cellSize * 0.32);
      pts.forEach((p, idx) => {
        const isEndpoint = idx === 0 || idx === pts.length - 1;

        if (isEndpoint) {
          // Rotating boundary wheel at assembly endpoints
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(elapsedSec * (idx === 0 ? 0.9 : -0.9));

          ctx.strokeStyle = "#7dd3fc";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, wheelRadius, 0, Math.PI * 2);
          ctx.stroke();

          // Wheel spokes
          ctx.strokeStyle = "rgba(125, 211, 252, 0.65)";
          ctx.lineWidth = 1.25;
          for (let s = 0; s < 4; s++) {
            const angle = (s * Math.PI) / 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(angle) * 3, Math.sin(angle) * 3);
            ctx.lineTo(Math.cos(angle) * wheelRadius, Math.sin(angle) * wheelRadius);
            ctx.stroke();
          }
          // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
        }

        // Connection point node
        ctx.fillStyle = "#082f49";
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Control indicator badge (P1, P2, ...)
        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = "#bae6fd";
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
        ctx.fillText(`P${idx + 1}`, p.x + 8, p.y - 6);
      });

      // 3. Control indicator: dashed guide from last node to player marker (when open)
      if (!closed) {
        const lastPt = pts[pts.length - 1];
        const playerPx = {
          x: originX + (this.player.renderCol + 0.5) * cellSize,
          y: originY + (this.player.renderRow + 0.5) * cellSize,
        };
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(lastPt.x, lastPt.y);
        ctx.lineTo(playerPx.x, playerPx.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
    }

    /**
     * Draw the futuristic planimeter control marker at the player's smooth position.
     */
    drawPlayerMarker(ctx, elapsedSec) {
      const { cellSize, originX, originY } = this.grid;
      const cx = originX + (this.player.renderCol + 0.5) * cellSize;
      const cy = originY + (this.player.renderRow + 0.5) * cellSize;
      const r = Math.max(8, cellSize * 0.34);

      ctx.save();

      // Ambient plasma glow
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.8);
      glow.addColorStop(0, "rgba(34, 211, 238, 0.45)");
      glow.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Rotating outer reticle ring
      ctx.translate(cx, cy);
      ctx.rotate(elapsedSec * 1.4);
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 1.75;
      ctx.setLineDash([r * 0.65, r * 0.45]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Precision crosshair ticks
      ctx.rotate(-elapsedSec * 1.4);
      const tick = r * 0.45;
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-r - 3, 0);
      ctx.lineTo(-r + tick, 0);
      ctx.moveTo(r - tick, 0);
      ctx.lineTo(r + 3, 0);
      ctx.moveTo(0, -r - 3);
      ctx.lineTo(0, -r + tick);
      ctx.moveTo(0, r - tick);
      ctx.lineTo(0, r + 3);
      ctx.stroke();

      // Central planimeter core
      ctx.fillStyle = "#ecfeff";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2.5, cellSize * 0.09), 0, Math.PI * 2);
      ctx.fill();

      // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
    }

    /**
     * Draw the plasma-conduit planimeter assembly:
     * plasma conduit lines, boundary wheels, connection points, and control indicators.
     */
    drawPlanimeterAssembly(ctx, elapsedSec) {
      const { nodes, closed, enclosedCells } = this.planimeter;
      if (nodes.length === 0) return;

      const { cellSize, originX, originY } = this.grid;
      const toPx = (n) => ({
        x: originX + (n.col + 0.5) * cellSize,
        y: originY + (n.row + 0.5) * cellSize,
      });

      const pts = nodes.map(toPx);
      const pathPts = closed && pts.length >= 3 ? [...pts, pts[0]] : pts;

      ctx.save();

      // 0. Traced territory fill when boundary is closed
      if (closed && enclosedCells.length > 0) {
        const isSuccess = this.planimeter.result === "success";
        const isFailure = this.planimeter.result === "failure";
        ctx.fillStyle = isSuccess
          ? "rgba(16, 185, 129, 0.28)"
          : isFailure
            ? "rgba(248, 113, 113, 0.22)"
            : "rgba(6, 182, 212, 0.22)";
        ctx.strokeStyle = isSuccess
          ? "rgba(52, 211, 153, 0.55)"
          : isFailure
            ? "rgba(248, 113, 113, 0.45)"
            : "rgba(34, 211, 238, 0.32)";
        ctx.lineWidth = 1;
        for (const cell of enclosedCells) {
          const cx = originX + cell.col * cellSize;
          const cy = originY + cell.row * cellSize;
          ctx.fillRect(cx + 1, cy + 1, cellSize - 2, cellSize - 2);
          ctx.strokeRect(cx + 1, cy + 1, cellSize - 2, cellSize - 2);
        }
      }

      // 1. Plasma conduit lines
      if (pathPts.length >= 2) {
        // Outer plasma aura
        ctx.beginPath();
        pathPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = closed ? "rgba(34, 211, 238, 0.42)" : "rgba(34, 211, 238, 0.28)";
        ctx.lineWidth = 7;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();

        // Inner high-voltage plasma core
        ctx.beginPath();
        pathPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Animated energy pulse along the conduit assembly
        const pulseT = (elapsedSec * 0.35) % 1;
        const pulsePt = this.samplePolyline(pathPts, pulseT);
        const pulseGlow = ctx.createRadialGradient(
          pulsePt.x,
          pulsePt.y,
          0,
          pulsePt.x,
          pulsePt.y,
          14
        );
        pulseGlow.addColorStop(0, "rgba(224, 242, 254, 0.95)");
        pulseGlow.addColorStop(0.5, "rgba(34, 211, 238, 0.55)");
        pulseGlow.addColorStop(1, "rgba(34, 211, 238, 0)");
        ctx.fillStyle = pulseGlow;
        ctx.beginPath();
        ctx.arc(pulsePt.x, pulsePt.y, 14, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Boundary wheels & Connection points
      const wheelRadius = Math.max(8, cellSize * 0.32);
      pts.forEach((p, idx) => {
        const isEndpoint = idx === 0 || idx === pts.length - 1;

        if (isEndpoint) {
          // Rotating boundary wheel at assembly endpoints
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(elapsedSec * (idx === 0 ? 0.9 : -0.9));

          ctx.strokeStyle = "#7dd3fc";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, wheelRadius, 0, Math.PI * 2);
          ctx.stroke();

          // Wheel spokes
          ctx.strokeStyle = "rgba(125, 211, 252, 0.65)";
          ctx.lineWidth = 1.25;
          for (let s = 0; s < 4; s++) {
            const angle = (s * Math.PI) / 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(angle) * 3, Math.sin(angle) * 3);
            ctx.lineTo(Math.cos(angle) * wheelRadius, Math.sin(angle) * wheelRadius);
            ctx.stroke();
          }
          // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
        }

        // Connection point node
        ctx.fillStyle = "#082f49";
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Control indicator badge (P1, P2, ...)
        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = "#bae6fd";
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
        ctx.fillText(`P${idx + 1}`, p.x + 8, p.y - 6);
      });

      // 3. Control indicator: dashed guide from last node to player marker (when open)
      if (!closed) {
        const lastPt = pts[pts.length - 1];
        const playerPx = {
          x: originX + (this.player.renderCol + 0.5) * cellSize,
          y: originY + (this.player.renderRow + 0.5) * cellSize,
        };
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(lastPt.x, lastPt.y);
        ctx.lineTo(playerPx.x, playerPx.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
    }

    /**
     * Clip grid, planimeter assembly, and hazards to a smoothly rotating spotlight cone,
     * restricting visibility outside the cone while keeping HUD and player marker visible.
     */
    drawWithSpotlight(ctx, elapsedSec) {
      const { cols, rows, cellSize, originX, originY } = this.grid;
      const gridW = cols * cellSize;
      const gridH = rows * cellSize;
      const cx = originX + gridW * 0.5;
      const cy = originY + gridH * 0.5;
      const radius = Math.hypot(gridW, gridH) * 0.65;
      const { angle, halfCone } = this.spotlight;

      // Dimmed darkness mask over the grid area outside the spotlight cone
      ctx.save();
      ctx.fillStyle = "rgba(3, 6, 12, 0.78)";
      ctx.fillRect(originX, originY, gridW, gridH);
      ctx.restore();

      ctx.save();

      // Define spotlight cone path and clip to it
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, angle - halfCone, angle + halfCone);
      ctx.closePath();
      ctx.clip();

      // Volumetric spotlight beam inside the cone
      const beam = ctx.createRadialGradient(cx, cy, 6, cx, cy, radius);
      beam.addColorStop(0, "rgba(56, 189, 248, 0.22)");
      beam.addColorStop(0.55, "rgba(14, 165, 233, 0.08)");
      beam.addColorStop(1, "rgba(6, 182, 212, 0)");
      ctx.fillStyle = beam;
      ctx.fillRect(originX - 20, originY - 20, gridW + 40, gridH + 40);

      // Render grid, planimeter assembly, and hazards only inside the spotlight cone
      this.drawTerritoryGrid(ctx);
      this.drawPlanimeterAssembly(ctx, elapsedSec);
      this.drawHazards(ctx, elapsedSec);

      ctx.restore();

      // Subtle glowing cone edge lines & central emitter hub
      ctx.save();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.34)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(angle - halfCone) * radius, cy + Math.sin(angle - halfCone) * radius);
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(angle + halfCone) * radius, cy + Math.sin(angle + halfCone) * radius);
      ctx.stroke();

      const hubGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 16);
      hubGlow.addColorStop(0, "rgba(125, 211, 252, 0.55)");
      hubGlow.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = hubGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    /**
     * Draw warning indicators and animated moving plasma arcs.
     */
    drawHazards(ctx, elapsedSec) {
      const { movingArcs, enabled } = this.hazards;
      if (!enabled || movingArcs.length === 0) return;

      const { cellSize, originX, originY } = this.grid;

      ctx.save();

      for (const arc of movingArcs) {
        const col = arc.axis === "x" ? arc.pos : arc.fixedIndex;
        const row = arc.axis === "y" ? arc.pos : arc.fixedIndex;
        const cx = originX + (col + 0.5) * cellSize;
        const cy = originY + (row + 0.5) * cellSize;

        // Draw subtle patrol track
        const x1 = originX + ((arc.axis === "x" ? arc.min : arc.fixedIndex) + 0.5) * cellSize;
        const y1 = originY + ((arc.axis === "y" ? arc.min : arc.fixedIndex) + 0.5) * cellSize;
        const x2 = originX + ((arc.axis === "x" ? arc.max : arc.fixedIndex) + 0.5) * cellSize;
        const y2 = originY + ((arc.axis === "y" ? arc.max : arc.fixedIndex) + 0.5) * cellSize;

        ctx.strokeStyle = "rgba(251, 191, 36, 0.16)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (arc.phase === "warning") {
          const pulse = 0.45 + 0.45 * Math.sin(elapsedSec * 14);
          ctx.strokeStyle = `rgba(251, 191, 36, ${pulse.toFixed(2)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, cellSize * 0.42, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = `rgba(251, 191, 36, ${Math.min(1, pulse + 0.2).toFixed(2)})`;
          ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("!", cx, cy);
        } else if (arc.phase === "active") {
          // Animated electric plasma arc node
          const r = cellSize * 0.45;
          const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.6);
          glow.addColorStop(0, "rgba(224, 242, 254, 0.95)");
          glow.addColorStop(0.5, "rgba(56, 189, 248, 0.55)");
          glow.addColorStop(1, "rgba(56, 189, 248, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy, r * 1.6, 0, Math.PI * 2);
          ctx.fill();

          // Jagged electric bolts radiating from the moving arc
          ctx.strokeStyle = "#e0f2fe";
          ctx.lineWidth = 2;
          for (let b = 0; b < 4; b++) {
            const ang = elapsedSec * 8 + (b * Math.PI) / 2;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(
              cx + Math.cos(ang + 0.25) * r * 0.6,
              cy + Math.sin(ang + 0.25) * r * 0.6
            );
            ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
            ctx.stroke();
          }
        } else {
          // Cooldown state: dim grounded node
          ctx.strokeStyle = "rgba(100, 116, 139, 0.45)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(cx, cy, cellSize * 0.25, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    /**
     * Draw simple tutorial instructions during Level 1.
     */
    drawTutorialPrompt(ctx) {
      if (!window.gameHUD || window.gameHUD.state.level !== 1) return;

      const { cols, cellSize, originX, originY } = this.grid;
      const gridW = cols * cellSize;
      const text =
        "TUTORIAL: Move (WASD/Arrows) • Place Node (Space/Click) • Close Loop on P1 or press C (Target: 600 m² / 12 cells)";

      ctx.save();
      ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = "rgba(186, 230, 253, 0.85)";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(text, originX + gridW * 0.5, originY - 22);
      ctx.restore();
    }

    /**
     * Draw the bounded coordinate-based square grid for territory enclosure.
     */
    drawTerritoryGrid(ctx) {
      const { cols, rows, cellSize, originX, originY, hoverCell, cursor, activeCells } =
        this.grid;
      const gridW = cols * cellSize;
      const gridH = rows * cellSize;

      ctx.save();

      // Subtle dark backing for the playable grid area
      ctx.fillStyle = "rgba(5, 10, 18, 0.72)";
      ctx.fillRect(originX, originY, gridW, gridH);

      // Active / selected cells
      ctx.fillStyle = THEME.cellActive;
      for (const key of activeCells) {
        const [c, r] = key.split(",").map(Number);
        ctx.fillRect(
          originX + c * cellSize + 1,
          originY + r * cellSize + 1,
          cellSize - 2,
          cellSize - 2
        );
      }

      // Hovered cell highlight
      if (hoverCell) {
        ctx.fillStyle = THEME.cellHover;
        ctx.fillRect(
          originX + hoverCell.col * cellSize,
          originY + hoverCell.row * cellSize,
          cellSize,
          cellSize
        );
      }

      // Interior square cell lines
      ctx.beginPath();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
      ctx.lineWidth = 1;

      for (let c = 1; c < cols; c++) {
        const x = originX + c * cellSize + 0.5;
        ctx.moveTo(x, originY);
        ctx.lineTo(x, originY + gridH);
      }
      for (let r = 1; r < rows; r++) {
        const y = originY + r * cellSize + 0.5;
        ctx.moveTo(originX, y);
        ctx.lineTo(originX + gridW, y);
      }
      ctx.stroke();

      // Clear outer grid boundary
      ctx.strokeStyle = THEME.gridBorder;
      ctx.lineWidth = 2;
      ctx.strokeRect(originX, originY, gridW, gridH);

      // Coordinate labels along top & left edges
      ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = THEME.coordText;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      for (let c = 0; c < cols; c += 2) {
        ctx.fillText(String(c).padStart(2, "0"), originX + (c + 0.5) * cellSize, originY - 5);
      }

      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let r = 0; r < rows; r += 2) {
        ctx.fillText(String(r).padStart(2, "0"), originX - 6, originY + (r + 0.5) * cellSize);
      }

      // Keyboard cursor highlight
      const curX = originX + cursor.col * cellSize;
      const curY = originY + cursor.row * cellSize;
      ctx.strokeStyle = THEME.cellCursor;
      ctx.lineWidth = 2;
      ctx.strokeRect(curX + 1, curY + 1, cellSize - 2, cellSize - 2);

      // Active coordinate readout
      const focus = hoverCell || cursor;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = THEME.hudText;
      ctx.fillText(
        `CELL [${String(focus.col).padStart(2, "0")}, ${String(focus.row).padStart(2, "0")}]`,
        originX,
        originY + gridH + 8
      );

      // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
    }

    /**
     * Draw the plasma-conduit planimeter assembly:
     * plasma conduit lines, boundary wheels, connection points, and control indicators.
     */
    drawPlanimeterAssembly(ctx, elapsedSec) {
      const { nodes, closed, enclosedCells } = this.planimeter;
      if (nodes.length === 0) return;

      const { cellSize, originX, originY } = this.grid;
      const toPx = (n) => ({
        x: originX + (n.col + 0.5) * cellSize,
        y: originY + (n.row + 0.5) * cellSize,
      });

      const pts = nodes.map(toPx);
      const pathPts = closed && pts.length >= 3 ? [...pts, pts[0]] : pts;

      ctx.save();

      // 0. Traced territory fill when boundary is closed
      if (closed && enclosedCells.length > 0) {
        const isSuccess = this.planimeter.result === "success";
        const isFailure = this.planimeter.result === "failure";
        ctx.fillStyle = isSuccess
          ? "rgba(16, 185, 129, 0.28)"
          : isFailure
            ? "rgba(248, 113, 113, 0.22)"
            : "rgba(6, 182, 212, 0.22)";
        ctx.strokeStyle = isSuccess
          ? "rgba(52, 211, 153, 0.55)"
          : isFailure
            ? "rgba(248, 113, 113, 0.45)"
            : "rgba(34, 211, 238, 0.32)";
        ctx.lineWidth = 1;
        for (const cell of enclosedCells) {
          const cx = originX + cell.col * cellSize;
          const cy = originY + cell.row * cellSize;
          ctx.fillRect(cx + 1, cy + 1, cellSize - 2, cellSize - 2);
          ctx.strokeRect(cx + 1, cy + 1, cellSize - 2, cellSize - 2);
        }
      }

      // 1. Plasma conduit lines
      if (pathPts.length >= 2) {
        // Outer plasma aura
        ctx.beginPath();
        pathPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = closed ? "rgba(34, 211, 238, 0.42)" : "rgba(34, 211, 238, 0.28)";
        ctx.lineWidth = 7;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();

        // Inner high-voltage plasma core
        ctx.beginPath();
        pathPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Animated energy pulse along the conduit assembly
        const pulseT = (elapsedSec * 0.35) % 1;
        const pulsePt = this.samplePolyline(pathPts, pulseT);
        const pulseGlow = ctx.createRadialGradient(
          pulsePt.x,
          pulsePt.y,
          0,
          pulsePt.x,
          pulsePt.y,
          14
        );
        pulseGlow.addColorStop(0, "rgba(224, 242, 254, 0.95)");
        pulseGlow.addColorStop(0.5, "rgba(34, 211, 238, 0.55)");
        pulseGlow.addColorStop(1, "rgba(34, 211, 238, 0)");
        ctx.fillStyle = pulseGlow;
        ctx.beginPath();
        ctx.arc(pulsePt.x, pulsePt.y, 14, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Boundary wheels & Connection points
      const wheelRadius = Math.max(8, cellSize * 0.32);
      pts.forEach((p, idx) => {
        const isEndpoint = idx === 0 || idx === pts.length - 1;

        if (isEndpoint) {
          // Rotating boundary wheel at assembly endpoints
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(elapsedSec * (idx === 0 ? 0.9 : -0.9));

          ctx.strokeStyle = "#7dd3fc";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, wheelRadius, 0, Math.PI * 2);
          ctx.stroke();

          // Wheel spokes
          ctx.strokeStyle = "rgba(125, 211, 252, 0.65)";
          ctx.lineWidth = 1.25;
          for (let s = 0; s < 4; s++) {
            const angle = (s * Math.PI) / 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(angle) * 3, Math.sin(angle) * 3);
            ctx.lineTo(Math.cos(angle) * wheelRadius, Math.sin(angle) * wheelRadius);
            ctx.stroke();
          }
          // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
        }

        // Connection point node
        ctx.fillStyle = "#082f49";
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Control indicator badge (P1, P2, ...)
        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = "#bae6fd";
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
        ctx.fillText(`P${idx + 1}`, p.x + 8, p.y - 6);
      });

      // 3. Control indicator: dashed guide from last node to player marker (when open)
      if (!closed) {
        const lastPt = pts[pts.length - 1];
        const playerPx = {
          x: originX + (this.player.renderCol + 0.5) * cellSize,
          y: originY + (this.player.renderRow + 0.5) * cellSize,
        };
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(lastPt.x, lastPt.y);
        ctx.lineTo(playerPx.x, playerPx.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
    }

    /**
     * Draw the futuristic planimeter control marker at the player's smooth position.
     */
    drawPlayerMarker(ctx, elapsedSec) {
      const { cellSize, originX, originY } = this.grid;
      const cx = originX + (this.player.renderCol + 0.5) * cellSize;
      const cy = originY + (this.player.renderRow + 0.5) * cellSize;
      const r = Math.max(8, cellSize * 0.34);

      ctx.save();

      // Ambient plasma glow
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.8);
      glow.addColorStop(0, "rgba(34, 211, 238, 0.45)");
      glow.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Rotating outer reticle ring
      ctx.translate(cx, cy);
      ctx.rotate(elapsedSec * 1.4);
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 1.75;
      ctx.setLineDash([r * 0.65, r * 0.45]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Precision crosshair ticks
      ctx.rotate(-elapsedSec * 1.4);
      const tick = r * 0.45;
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-r - 3, 0);
      ctx.lineTo(-r + tick, 0);
      ctx.moveTo(r - tick, 0);
      ctx.lineTo(r + 3, 0);
      ctx.moveTo(0, -r - 3);
      ctx.lineTo(0, -r + tick);
      ctx.moveTo(0, r - tick);
      ctx.lineTo(0, r + 3);
      ctx.stroke();

      // Central planimeter core
      ctx.fillStyle = "#ecfeff";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2.5, cellSize * 0.09), 0, Math.PI * 2);
      ctx.fill();

      // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
    }

    /**
     * Draw the plasma-conduit planimeter assembly:
     * plasma conduit lines, boundary wheels, connection points, and control indicators.
     */
    drawPlanimeterAssembly(ctx, elapsedSec) {
      const { nodes, closed, enclosedCells } = this.planimeter;
      if (nodes.length === 0) return;

      const { cellSize, originX, originY } = this.grid;
      const toPx = (n) => ({
        x: originX + (n.col + 0.5) * cellSize,
        y: originY + (n.row + 0.5) * cellSize,
      });

      const pts = nodes.map(toPx);
      const pathPts = closed && pts.length >= 3 ? [...pts, pts[0]] : pts;

      ctx.save();

      // 0. Traced territory fill when boundary is closed
      if (closed && enclosedCells.length > 0) {
        const isSuccess = this.planimeter.result === "success";
        const isFailure = this.planimeter.result === "failure";
        ctx.fillStyle = isSuccess
          ? "rgba(16, 185, 129, 0.28)"
          : isFailure
            ? "rgba(248, 113, 113, 0.22)"
            : "rgba(6, 182, 212, 0.22)";
        ctx.strokeStyle = isSuccess
          ? "rgba(52, 211, 153, 0.55)"
          : isFailure
            ? "rgba(248, 113, 113, 0.45)"
            : "rgba(34, 211, 238, 0.32)";
        ctx.lineWidth = 1;
        for (const cell of enclosedCells) {
          const cx = originX + cell.col * cellSize;
          const cy = originY + cell.row * cellSize;
          ctx.fillRect(cx + 1, cy + 1, cellSize - 2, cellSize - 2);
          ctx.strokeRect(cx + 1, cy + 1, cellSize - 2, cellSize - 2);
        }
      }

      // 1. Plasma conduit lines
      if (pathPts.length >= 2) {
        // Outer plasma aura
        ctx.beginPath();
        pathPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = closed ? "rgba(34, 211, 238, 0.42)" : "rgba(34, 211, 238, 0.28)";
        ctx.lineWidth = 7;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();

        // Inner high-voltage plasma core
        ctx.beginPath();
        pathPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Animated energy pulse along the conduit assembly
        const pulseT = (elapsedSec * 0.35) % 1;
        const pulsePt = this.samplePolyline(pathPts, pulseT);
        const pulseGlow = ctx.createRadialGradient(
          pulsePt.x,
          pulsePt.y,
          0,
          pulsePt.x,
          pulsePt.y,
          14
        );
        pulseGlow.addColorStop(0, "rgba(224, 242, 254, 0.95)");
        pulseGlow.addColorStop(0.5, "rgba(34, 211, 238, 0.55)");
        pulseGlow.addColorStop(1, "rgba(34, 211, 238, 0)");
        ctx.fillStyle = pulseGlow;
        ctx.beginPath();
        ctx.arc(pulsePt.x, pulsePt.y, 14, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Boundary wheels & Connection points
      const wheelRadius = Math.max(8, cellSize * 0.32);
      pts.forEach((p, idx) => {
        const isEndpoint = idx === 0 || idx === pts.length - 1;

        if (isEndpoint) {
          // Rotating boundary wheel at assembly endpoints
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(elapsedSec * (idx === 0 ? 0.9 : -0.9));

          ctx.strokeStyle = "#7dd3fc";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, wheelRadius, 0, Math.PI * 2);
          ctx.stroke();

          // Wheel spokes
          ctx.strokeStyle = "rgba(125, 211, 252, 0.65)";
          ctx.lineWidth = 1.25;
          for (let s = 0; s < 4; s++) {
            const angle = (s * Math.PI) / 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(angle) * 3, Math.sin(angle) * 3);
            ctx.lineTo(Math.cos(angle) * wheelRadius, Math.sin(angle) * wheelRadius);
            ctx.stroke();
          }
          // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
        }

        // Connection point node
        ctx.fillStyle = "#082f49";
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Control indicator badge (P1, P2, ...)
        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = "#bae6fd";
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
        ctx.fillText(`P${idx + 1}`, p.x + 8, p.y - 6);
      });

      // 3. Control indicator: dashed guide from last node to player marker (when open)
      if (!closed) {
        const lastPt = pts[pts.length - 1];
        const playerPx = {
          x: originX + (this.player.renderCol + 0.5) * cellSize,
          y: originY + (this.player.renderRow + 0.5) * cellSize,
        };
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(lastPt.x, lastPt.y);
        ctx.lineTo(playerPx.x, playerPx.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 4. Success / Failure feedback banner
      if (closed && this.planimeter.feedbackText) {
        const isSuccess = this.planimeter.result === "success";
        const bannerW = Math.min(this.grid.cols * cellSize, 460);
        const bannerH = 30;
        const bx = originX + (this.grid.cols * cellSize - bannerW) * 0.5;
        const by = originY + this.grid.rows * cellSize + 8;

        ctx.fillStyle = isSuccess
          ? "rgba(6, 78, 59, 0.88)"
          : "rgba(127, 29, 29, 0.88)";
        ctx.strokeStyle = isSuccess ? "#34d399" : "#f87171";
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, bannerW, bannerH);
        ctx.strokeRect(bx, by, bannerW, bannerH);

        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSuccess ? "#a7f3d0" : "#fecaca";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(this.planimeter.feedbackText, bx + bannerW * 0.5, by + bannerH * 0.5);
      }

      ctx.restore();
    }

    samplePolyline(points, t) {
      let totalLen = 0;
      const segLens = [];
      for (let i = 0; i < points.length - 1; i++) {
        const len = Math.hypot(
          points[i + 1].x - points[i].x,
          points[i + 1].y - points[i].y
        );
        segLens.push(len);
        totalLen += len;
      }

      let target = t * totalLen;
      for (let i = 0; i < segLens.length; i++) {
        if (target <= segLens[i] || i === segLens.length - 1) {
          const ratio = segLens[i] === 0 ? 0 : target / segLens[i];
          return {
            x: points[i].x + (points[i + 1].x - points[i].x) * ratio,
            y: points[i].y + (points[i + 1].y - points[i].y) * ratio,
          };
        }
        target -= segLens[i];
      }
      return points[0];
    }

    drawAmbientScan(ctx, width, height, elapsedSec) {
      const scanY = ((elapsedSec * 48) % (height + 160)) - 80;
      const grad = ctx.createLinearGradient(0, scanY - 60, 0, scanY + 60);
      grad.addColorStop(0, "rgba(0, 212, 255, 0)");
      grad.addColorStop(0.5, THEME.pulseGlow);
      grad.addColorStop(1, "rgba(0, 212, 255, 0)");

      ctx.fillStyle = grad;
      ctx.fillRect(0, scanY - 60, width, 120);
    }

    drawViewportFrame(ctx, width, height) {
      const pad = 20;
      const corner = 18;

      ctx.strokeStyle = THEME.frameAccent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();

      // Top-left
      ctx.moveTo(pad, pad + corner);
      ctx.lineTo(pad, pad);
      ctx.lineTo(pad + corner, pad);

      // Top-right
      ctx.moveTo(width - pad - corner, pad);
      ctx.lineTo(width - pad, pad);
      ctx.lineTo(width - pad, pad + corner);

      // Bottom-right
      ctx.moveTo(width - pad, height - pad - corner);
      ctx.lineTo(width - pad, height - pad);
      ctx.lineTo(width - pad - corner, height - pad);

      // Bottom-left
      ctx.moveTo(pad + corner, height - pad);
      ctx.lineTo(pad, height - pad);
      ctx.lineTo(pad, height - pad - corner);

      ctx.stroke();

      // Minimal technical header readout
      ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
      ctx.letterSpacing = "1.5px";
      ctx.fillStyle = THEME.hudText;
      ctx.textAlign = "left";
      ctx.fillText("PLASMA CONDUIT PLANIMETER // SECTOR 01", pad + 12, pad + 20);

      ctx.fillStyle = THEME.hudSubtle;
      ctx.textAlign = "right";
      ctx.fillText(
        this.mode === "active" ? "GRID ACTIVE" : "GRID STANDBY",
        width - pad - 12,
        pad + 20
      );
    }
  }

  /**
   * Manage dynamic in-game HUD state and DOM updates.
   */
  class GameHUD {
    constructor() {
      this.root = document.getElementById("game-hud");
      this.elLevel = document.getElementById("hud-level");
      this.elScore = document.getElementById("hud-score");
      this.elStatus = document.getElementById("hud-status");
      this.elEnclosedArea = document.getElementById("hud-enclosed-area");
      this.elTargetArea = document.getElementById("hud-target-area");
      this.elAreaBar = document.getElementById("hud-area-bar");
      this.elTimer = document.getElementById("hud-timer");

      this.state = {
        level: 1,
        score: 0,
        targetArea: 1200,
        enclosedArea: 0,
        timeRemaining: 120,
        status: "NOMINAL",
      };

      this.timerInterval = null;
    }

    show() {
      this.root.hidden = false;
      this.render();
    }

    hide() {
      this.root.hidden = true;
      this.stopTimer();
    }

    reset() {
      this.update({
        level: 1,
        score: 0,
        targetArea: 600,
        enclosedArea: 0,
        timeRemaining: 120,
        status: "NOMINAL",
      });
    }

    /**
     * Update one or more HUD fields and re-render.
     * @param {Partial<typeof this.state>} patch
     */
    update(patch) {
      Object.assign(this.state, patch);
      this.render();
    }

    startTimer() {
      this.stopTimer();
      this.timerInterval = window.setInterval(() => {
        if (this.state.timeRemaining > 0) {
          this.state.timeRemaining -= 1;
          if (this.state.timeRemaining <= 15 && this.state.status === "NOMINAL") {
            this.state.status = "LOW TIME";
          }
          this.render();
        } else {
          this.state.status = "TIME EXPIRED";
          this.render();
          this.stopTimer();
          if (this.onTimeExpired) {
            this.onTimeExpired();
          }
        }
      }, 1000);
    }

    stopTimer() {
      if (this.timerInterval !== null) {
        clearInterval(this.timerInterval);
        this.timerInterval = null;
      }
    }

    formatTime(seconds) {
      const clamped = Math.max(0, Math.floor(seconds));
      const mins = String(Math.floor(clamped / 60)).padStart(2, "0");
      const secs = String(clamped % 60).padStart(2, "0");
      return `${mins}:${secs}`;
    }

    render() {
      const { level, score, targetArea, enclosedArea, timeRemaining, status } =
        this.state;

      this.elLevel.textContent = String(level).padStart(2, "0");
      this.elScore.textContent = score.toLocaleString();
      this.elTargetArea.textContent = targetArea.toLocaleString();
      this.elEnclosedArea.textContent = enclosedArea.toLocaleString();
      this.elTimer.textContent = this.formatTime(timeRemaining);

      const pct = targetArea > 0 ? Math.min(100, (enclosedArea / targetArea) * 100) : 0;
      this.elAreaBar.style.width = `${pct.toFixed(1)}%`;

      this.elStatus.textContent = status;
      this.elStatus.classList.remove("status-nominal", "status-warning", "status-critical");
      if (status === "NOMINAL" || status === "CHARGED") {
        this.elStatus.classList.add("status-nominal");
      } else if (status === "LOW TIME" || status === "ROUTING") {
        this.elStatus.classList.add("status-warning");
      } else {
        this.elStatus.classList.add("status-critical");
      }
    }
  }

  /**
   * Manage Main Menu, Instructions, and Exit screen state transitions.
   */
  function initMenu(app, hud) {
    const mainMenu = document.getElementById("main-menu");
    const instructionsModal = document.getElementById("instructions-modal");
    const exitScreen = document.getElementById("exit-screen");
    const victoryScreen = document.getElementById("victory-screen");
    const retryScreen = document.getElementById("retry-screen");
    const pauseScreen = document.getElementById("pause-screen");
    const victoryMessage = document.getElementById("victory-message");
    const retryMessage = document.getElementById("retry-message");
    const hudMenuBtn = document.getElementById("btn-hud-menu");
    const hudAudioBtn = document.getElementById("btn-hud-audio");

    const btnStart = document.getElementById("btn-start");
    const btnInstructions = document.getElementById("btn-instructions");
    const btnExit = document.getElementById("btn-exit");
    const btnCloseInstructions = document.getElementById("btn-close-instructions");
    const btnReturnMenu = document.getElementById("btn-return-menu");
    const btnNextLevel = document.getElementById("btn-next-level");
    const btnVictoryMenu = document.getElementById("btn-victory-menu");
    const btnRetryLevel = document.getElementById("btn-retry-level");
    const btnRetryMenu = document.getElementById("btn-retry-menu");
    const btnResume = document.getElementById("btn-resume");
    const btnPauseRestart = document.getElementById("btn-pause-restart");
    const btnPauseMenu = document.getElementById("btn-pause-menu");

    function showOverlay(target) {
      [
        mainMenu,
        instructionsModal,
        exitScreen,
        victoryScreen,
        retryScreen,
        pauseScreen,
      ].forEach((el) => {
        const isTarget = el === target;
        el.hidden = !isTarget;
        el.classList.toggle("active", isTarget);
      });
    }

    function openMainMenu() {
      app.setMode("menu");
      hud.hide();
      if (app.sound) app.sound.stopMusic();
      hudMenuBtn.hidden = true;
      hudAudioBtn.hidden = true;
      showOverlay(mainMenu);
    }

    function startGame() {
      app.setMode("active");
      resetBoardForLevel(1);
      showOverlay(null);
      hud.reset();
      hud.show();
      hud.startTimer();
      if (app.sound) app.sound.startMusic();
      hudMenuBtn.hidden = false;
      hudAudioBtn.hidden = false;
    }

    function openInstructions() {
      showOverlay(instructionsModal);
    }

    function exitGame() {
      app.setMode("menu");
      hud.hide();
      hudMenuBtn.hidden = true;
      window.close();
      showOverlay(exitScreen);
    }

    function resetBoardForLevel(level) {
      app.hazards.enabled = level > 1;
      app.hazards.surges = [];
      if (level > 1) {
        app.initLevel2Hazards();
      } else {
        app.hazards.movingArcs = [];
      }
      app.planimeter.nodes = [];
      app.planimeter.closed = false;
      app.planimeter.enclosedCells = [];
      app.planimeter.result = null;
      app.planimeter.feedbackText = "";
    }

    function nextLevel() {
      const nextLvl = hud.state.level + 1;
      resetBoardForLevel(nextLvl);
      showOverlay(null);
      hud.update({
        level: nextLvl,
        targetArea: nextLvl === 1 ? 600 : 1200,
        enclosedArea: 0,
        timeRemaining: 120,
        status: "NOMINAL",
      });
      hud.startTimer();
    }

    function pauseGame() {
      if (app.mode !== "active") return;
      app.setMode("paused");
      hud.stopTimer();
      showOverlay(pauseScreen);
    }

    function resumeGame() {
      if (app.mode !== "paused") return;
      app.setMode("active");
      showOverlay(null);
      hud.startTimer();
    }

    function retryLevel() {
      const currLvl = hud.state.level;
      app.setMode("active");
      resetBoardForLevel(currLvl);
      showOverlay(null);
      hud.update({
        enclosedArea: 0,
        timeRemaining: 120,
        status: "NOMINAL",
      });
      hud.startTimer();
    }

    app.onLevelWin = (summary) => {
      hud.stopTimer();
      victoryMessage.innerHTML =
        `Enclosed ${summary.areaSqM} m² (${summary.cellCount} cells).<br><br>` +
        `<strong>Score Summary</strong><br>` +
        `Territory Accuracy: +${summary.territoryPts.toLocaleString()}<br>` +
        `Level Completion Bonus: +${summary.levelBonus.toLocaleString()}<br>` +
        `Efficiency Bonus (Time + Integrity): +${(summary.timeBonus + summary.noHitBonus).toLocaleString()}<br>` +
        `<strong>Total Score: ${summary.totalScore.toLocaleString()}</strong>`;
      showOverlay(victoryScreen);
    };

    app.onLevelLose = (reason) => {
      hud.stopTimer();
      if (app.sound) app.sound.playFailure();
      retryMessage.innerHTML =
        `${reason}<br><br>` +
        `<strong>Final Score: ${hud.state.score.toLocaleString()}</strong>`;
      showOverlay(retryScreen);
    };

    hud.onTimeExpired = () => {
      retryMessage.textContent = "Time expired before enclosing the target territory.";
      showOverlay(retryScreen);
    };

    btnStart.addEventListener("click", startGame);
    btnInstructions.addEventListener("click", openInstructions);
    btnExit.addEventListener("click", exitGame);
    btnCloseInstructions.addEventListener("click", openMainMenu);
    btnReturnMenu.addEventListener("click", openMainMenu);
    btnNextLevel.addEventListener("click", nextLevel);
    btnVictoryMenu.addEventListener("click", openMainMenu);
    btnRetryLevel.addEventListener("click", retryLevel);
    btnRetryMenu.addEventListener("click", openMainMenu);
    btnResume.addEventListener("click", resumeGame);
    btnPauseRestart.addEventListener("click", retryLevel);
    btnPauseMenu.addEventListener("click", openMainMenu);
    hudMenuBtn.addEventListener("click", pauseGame);
    hudAudioBtn.addEventListener("click", () => {
      if (!app.sound) return;
      const muted = app.sound.toggleMute();
      hudAudioBtn.textContent = muted ? "Audio: OFF" : "Audio: ON";
    });

    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (app.mode === "active") {
          pauseGame();
        } else if (app.mode === "paused") {
          resumeGame();
        }
      }
    });
  }

  /**
   * Wire mouse and keyboard controls for the coordinate-based grid.
   */
  function initGridControls(app) {
    const { canvas } = app;

    canvas.addEventListener("mousemove", (event) => {
      if (app.mode !== "active") return;
      const rect = canvas.getBoundingClientRect();
      const cell = app.screenToCell(event.clientX - rect.left, event.clientY - rect.top);
      app.setHoverCell(cell);
    });

    canvas.addEventListener("mouseleave", () => {
      app.setHoverCell(null);
    });

    canvas.addEventListener("click", (event) => {
      if (app.mode !== "active") return;
      const rect = canvas.getBoundingClientRect();
      const cell = app.screenToCell(event.clientX - rect.left, event.clientY - rect.top);
      if (!cell) return;
      app.grid.cursor = { ...cell };
      app.toggleCell(cell.col, cell.row);
    });

    window.addEventListener("keydown", (event) => {
      if (app.mode !== "active") return;

      const moveKeys = [
        "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
        "w", "W", "a", "A", "s", "S", "d", "D",
      ];

      if (moveKeys.includes(event.key)) {
        event.preventDefault();
        if (!app.player.keysDown.has(event.key)) {
          app.player.keysDown.add(event.key);
          app.player.stepTimer = 0; // Immediate step on initial press
        }
        return;
      }

      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        app.toggleCell(app.player.col, app.player.row);
      } else if ((event.key === "c" || event.key === "C") && !app.planimeter.closed) {
        event.preventDefault();
        app.closeTerritoryLoop();
      } else if (
        (event.key === "n" || event.key === "N") &&
        app.planimeter.result === "success" &&
        window.gameHUD &&
        window.gameHUD.state.level === 1
      ) {
        event.preventDefault();
        app.hazards.enabled = true;
        app.hazards.surges = [];
        app.planimeter.nodes = [];
        app.planimeter.closed = false;
        app.planimeter.enclosedCells = [];
        app.planimeter.result = null;
        app.planimeter.feedbackText = "";
        window.gameHUD.update({
          level: 2,
          targetArea: 1200,
          enclosedArea: 0,
          timeRemaining: 120,
          status: "NOMINAL",
        });
      }
    });

    window.addEventListener("keyup", (event) => {
      app.player.keysDown.delete(event.key);
    });

    window.addEventListener("blur", () => {
      app.player.keysDown.clear();
    });
  }

  window.addEventListener("DOMContentLoaded", () => {
    const canvas = document.getElementById("game-canvas");
    if (!canvas) return;

    const app = new SubstationCanvas(canvas);
    app.sound = new SoundManager();
    const hud = new GameHUD();
    window.gameHUD = hud;

    app.init();
    initMenu(app, hud);
    initGridControls(app);
  });
})();
