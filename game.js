(() => {
  "use strict";

  /**
   * Theme palette for the dark futuristic substation canvas.
   */
  const THEME = {
    bgCenter: "#0b1320",
    bgEdge: "#05080e",
    gridMinor: "rgba(38, 84, 124, 0.14)",
    gridMajor: "rgba(56, 138, 196, 0.24)",
    gridCross: "rgba(86, 186, 245, 0.35)",
    frameAccent: "rgba(64, 196, 255, 0.45)",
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
     * Match canvas backing store to viewport size and devicePixelRatio.
     */
    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = window.innerWidth;
      this.height = window.innerHeight;

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    /**
     * Main animation frame loop.
     * @param {number} now
     */
    loop(now) {
      const elapsedSec = (now - this.startTime) / 1000;
      this.render(elapsedSec);
      this.rafId = requestAnimationFrame(this.loop);
    }

    /**
     * Render the dark futuristic substation background and technical grid.
     * @param {number} elapsedSec
     */
    render(elapsedSec) {
      const { ctx, width, height } = this;

      this.drawBackground(ctx, width, height);
      this.drawGrid(ctx, width, height);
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
      ctx.fillText("SUBSTATION // SECTOR 01", pad + 12, pad + 20);

      ctx.fillStyle = THEME.hudSubtle;
      ctx.textAlign = "right";
      ctx.fillText("GRID STANDBY", width - pad - 12, pad + 20);
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    const canvas = document.getElementById("game-canvas");
    if (!canvas) return;

    const app = new SubstationCanvas(canvas);
    app.init();
  });
})();
