// BrickScanner & Spatial Grid — adapted from Destroy Any Website's DOM block collector & 64px spatial grid.
// Maps [data-brick-id] elements into document-space hitboxes synchronized via getBoundingClientRect().

const CELL_SIZE = 64;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export class BrickScanner {
  constructor(root = document) {
    this.root = root;
    this.bricks = [];
    this.byId = new Map();
    this.grid = [];
    this.cols = 0;
    this.rows = 0;
    this.worldW = 1280;
    this.worldH = 720;
    this.queryStamp = 1;
  }

  /**
   * Discover all [data-brick-id] elements in the DOM and preserve existing state for known IDs.
   */
  scan() {
    const nodes = [...this.root.querySelectorAll('[data-brick-id]')];
    const nextBricks = [];
    const nextById = new Map();

    for (const el of nodes) {
      const id = el.dataset.brickId;
      if (!id) continue;

      const parsedHp = Math.max(1, parseInt(el.dataset.brickHp || '1', 10) || 1);
      const type = el.dataset.brickType || 'standard';
      const existing = this.byId.get(id);

      if (existing) {
        existing.el = el;
        existing.type = type;
        nextBricks.push(existing);
        nextById.set(id, existing);
      } else {
        const brick = {
          id,
          el,
          type,
          initialHp: parsedHp,
          hp: parsedHp,
          alive: true,
          docX: 0,
          docY: 0,
          w: 0,
          h: 0,
          fillColor: '#38bdf8',
          borderColor: '#bae6fd',
          stamp: 0,
        };
        nextBricks.push(brick);
        nextById.set(id, brick);
      }
    }

    this.bricks = nextBricks;
    this.byId = nextById;
    this.remeasure();
    this.syncAllVisuals();
    return this.bricks;
  }

  /**
   * Recompute exact document-space bounding boxes using getBoundingClientRect() + window scroll offsets,
   * then rebuild the 64px spatial grid.
   */
  remeasure() {
    const sx = window.scrollX || window.pageXOffset || 0;
    const sy = window.scrollY || window.pageYOffset || 0;
    this.worldW = Math.max(window.innerWidth, document.documentElement.scrollWidth);
    this.worldH = Math.max(window.innerHeight, document.documentElement.scrollHeight);

    for (const b of this.bricks) {
      const el = b.el;
      if (!el || !el.isConnected) continue;

      // Read layout rect cleanly; .is-broken keeps its box via visibility:hidden (zero CLS).
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && !el.classList.contains('is-breaking')) {
        b.docX = r.left + sx;
        b.docY = r.top + sy;
        b.w = r.width;
        b.h = r.height;
      }

      const cs = window.getComputedStyle(el);
      b.borderColor = cs.borderTopColor || '#38bdf8';
      b.fillColor = this._pickTierColor(b.type, cs);
    }

    this.buildGrid();
  }

  _pickTierColor(type, cs) {
    if (cs && cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
      return cs.backgroundColor;
    }
    if (type === 'armored') return '#ffd731';
    if (type === 'bonus') return '#55db9c';
    if (type === 'hazard') return '#fb4903';
    return '#e9ccff';
  }

  buildGrid() {
    this.cols = Math.max(1, Math.ceil(this.worldW / CELL_SIZE) + 1);
    this.rows = Math.max(1, Math.ceil(this.worldH / CELL_SIZE) + 1);
    this.grid = new Array(this.cols * this.rows);

    for (const b of this.bricks) {
      if (!b.alive || b.w <= 0 || b.h <= 0) continue;
      const c0 = clamp(Math.floor(b.docX / CELL_SIZE), 0, this.cols - 1);
      const c1 = clamp(Math.floor((b.docX + b.w) / CELL_SIZE), 0, this.cols - 1);
      const r0 = clamp(Math.floor(b.docY / CELL_SIZE), 0, this.rows - 1);
      const r1 = clamp(Math.floor((b.docY + b.h) / CELL_SIZE), 0, this.rows - 1);

      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const idx = r * this.cols + c;
          (this.grid[idx] || (this.grid[idx] = [])).push(b);
        }
      }
    }
  }

  /**
   * Query unique alive bricks intersecting a viewport rectangle.
   * Callback receives (brick, viewportX, viewportY).
   */
  queryViewportRect(vx, vy, vw, vh, scrollX, scrollY, fn) {
    const dx = vx + scrollX;
    const dy = vy + scrollY;
    const stamp = ++this.queryStamp;

    const c0 = clamp(Math.floor(dx / CELL_SIZE), 0, this.cols - 1);
    const c1 = clamp(Math.floor((dx + vw) / CELL_SIZE), 0, this.cols - 1);
    const r0 = clamp(Math.floor(dy / CELL_SIZE), 0, this.rows - 1);
    const r1 = clamp(Math.floor((dy + vh) / CELL_SIZE), 0, this.rows - 1);

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const bucket = this.grid[r * this.cols + c];
        if (!bucket) continue;
        for (const b of bucket) {
          if (!b.alive || b.stamp === stamp) continue;
          b.stamp = stamp;
          const bx = b.docX - scrollX;
          const by = b.docY - scrollY;
          if (bx < vx + vw && bx + b.w > vx && by < vy + vh && by + b.h > vy) {
            if (fn(b, bx, by) === false) return;
          }
        }
      }
    }
  }

  applyHitVisual(brick) {
    const el = brick.el;
    el.classList.remove('is-hit');
    // Force animation restart on rapid consecutive hits
    void el.offsetWidth;
    el.classList.add('is-hit');
    this.syncBrickVisual(brick);
  }

  markBroken(brick) {
    brick.alive = false;
    brick.hp = 0;
    const el = brick.el;
    el.classList.remove('is-hit');
    el.classList.add('is-breaking');
    this.syncBrickVisual(brick);

    window.setTimeout(() => {
      if (!brick.alive) {
        el.classList.remove('is-breaking');
        el.classList.add('is-broken');
      }
    }, 210);

    this.buildGrid();
  }

  syncBrickVisual(brick) {
    const el = brick.el;
    const hpText = el.querySelector('[data-hp-text]');
    if (hpText) {
      hpText.textContent = `${Math.max(0, brick.hp)}/${brick.initialHp}`;
    }

    const pips = el.querySelectorAll('.hp-pips span');
    pips.forEach((pip, idx) => {
      pip.classList.toggle('lost', idx >= brick.hp);
    });

    const dmgTaken = brick.initialHp - Math.max(0, brick.hp);
    if (brick.alive && dmgTaken > 0) {
      el.dataset.damage = String(Math.min(2, dmgTaken));
    } else {
      delete el.dataset.damage;
    }
  }

  syncAllVisuals() {
    for (const b of this.bricks) {
      this.syncBrickVisual(b);
    }
  }

  resetAll() {
    for (const b of this.bricks) {
      b.hp = b.initialHp;
      b.alive = true;
      b.el.classList.remove('is-hit', 'is-breaking', 'is-broken');
      delete b.el.dataset.damage;
      this.syncBrickVisual(b);
    }
    this.remeasure();
  }

  getCounts() {
    let remaining = 0;
    for (const b of this.bricks) {
      if (b.alive) remaining++;
    }
    return { remaining, total: this.bricks.length };
  }
}
