// Sprite sheet player on a canvas: fps, play/pause, step, flip, background, pivot guide.

export class SpritePlayer {
  constructor(canvasEl, { fps = 12, bg = 'checker', showPivot = false } = {}) {
    this.cv = canvasEl;
    this.g = canvasEl.getContext('2d');
    this.fps = fps;
    this.bg = bg;
    this.flip = false;
    this.showPivot = showPivot;
    this.playing = true;
    this.frame = 0;
    this.sheet = null;
    this.meta = null;
    this.onFrame = null;
    this._last = 0;
    this._acc = 0;
    this._raf = null;
    this._visible = true;
    this._io = new IntersectionObserver((es) => { this._visible = es[0].isIntersecting; if (this._visible) this._kick(); }, { threshold: 0 });
    this._io.observe(canvasEl);
  }

  set(sheet, meta) {
    this.sheet = sheet;
    this.meta = meta;
    this.frame = Math.min(this.frame, meta.count - 1);
    this.draw();
    this._kick();
  }

  _kick() {
    if (this._raf || !this._visible) return;
    this._last = performance.now();
    const tick = (now) => {
      this._raf = null;
      if (!this._visible || !this.cv.isConnected) return;
      if (this.playing && this.meta) {
        this._acc += now - this._last;
        const step = 1000 / this.fps;
        if (this._acc >= step) {
          const n = Math.floor(this._acc / step);
          this._acc -= n * step;
          this.frame = (this.frame + n) % this.meta.count;
          this.draw();
        }
      }
      this._last = now;
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  play(v = !this.playing) { this.playing = v; this._acc = 0; this._kick(); }
  step(d) { if (!this.meta) return; this.playing = false; this.frame = (this.frame + d + this.meta.count) % this.meta.count; this.draw(); }
  goto(i) { if (!this.meta) return; this.frame = i; this.draw(); }

  draw() {
    const { cv, g } = this;
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    if (this.bg === 'checker') {
      const s = Math.max(8, Math.round(W / 24));
      for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) {
        g.fillStyle = ((x / s + y / s) & 1) ? '#20232b' : '#2a2e38';
        g.fillRect(x, y, s, s);
      }
    } else if (this.bg && this.bg !== 'none') {
      g.fillStyle = this.bg;
      g.fillRect(0, 0, W, H);
    }
    if (!this.sheet || !this.meta) return;
    const { frameSize: fs, cols } = this.meta;
    const i = this.frame;
    const sx = (i % cols) * fs, sy = Math.floor(i / cols) * fs;
    const scale = Math.min(W / fs, H / fs);
    const dw = fs * scale, dh = fs * scale;
    const dx = (W - dw) / 2, dy = (H - dh) / 2;
    g.imageSmoothingEnabled = scale < 1 || !this.pixel;
    g.save();
    if (this.flip) { g.translate(W, 0); g.scale(-1, 1); }
    g.drawImage(this.sheet, sx, sy, fs, fs, dx, dy, dw, dh);
    g.restore();
    if (this.showPivot && this.meta.pivot) {
      const py = dy + this.meta.pivot.y * dh;
      g.strokeStyle = 'rgba(124,92,255,.75)';
      g.setLineDash([4, 4]);
      g.beginPath(); g.moveTo(0, py); g.lineTo(W, py); g.stroke();
      g.setLineDash([]);
    }
    this.onFrame && this.onFrame(i);
  }

  destroy() {
    this._io.disconnect();
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }
}

/** Decode a stored sheet blob into an ImageBitmap, cached by a key such as `${id}:${updatedAt}`. */
const cache = new Map();
export function sheetImage(key, blob) {
  if (cache.has(key)) return cache.get(key);
  const p = createImageBitmap(blob);
  cache.set(key, p);
  if (cache.size > 80) cache.delete(cache.keys().next().value);
  return p;
}
