import { SoundFX } from './sound-fx.js';
import { BrickScanner } from './brick-scanner.js';

(() => {
  'use strict';

  // When loaded inside shooter.html's iframe as a destructible target, stay passive
  if (window.self !== window.top) {
    document.documentElement.classList.add('in-destroy-iframe');
    return;
  }

  const $ = (sel) => document.querySelector(sel);
  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const rand = (min, max) => min + Math.random() * (max - min);

  // ==================== DOM REFS ====================
  const hudBar = $('#hudBar');
  const hudScore = $('#hudScore');
  const hudCombo = $('#hudCombo');
  const hudBricks = $('#hudBricks');
  const hudLives = $('#hudLives');
  const hudEffects = $('#hudEffects');

  const btnStart = $('#btnStart');
  const btnPause = $('#btnPause');
  const btnReset = $('#btnReset');
  const btnQuit = $('#btnQuit');
  const btnMute = $('#btnMute');
  const gameHud = $('#gameHud');

  const arenaPage = $('#arenaPage');
  const canvas = $('#breakerCanvas');
  const ctx = canvas.getContext('2d');

  const gameToast = $('#gameToast');
  const surpriseModal = $('#surpriseModal');
  const btnContinueBreaker = $('#btnContinueBreaker');
  const launchHint = $('#launchHint');
  const endBanner = $('#endBanner');
  const endBadge = $('#endBadge');
  const endTitle = $('#endTitle');
  const endSubtitle = $('#endSubtitle');
  const endScore = $('#endScore');
  const endBest = $('#endBest');
  const endCombo = $('#endCombo');
  const endBroken = $('#endBroken');
  const btnBannerReplay = $('#btnBannerReplay');
  const btnBannerQuit = $('#btnBannerQuit');

  // ==================== CORE SYSTEMS ====================
  const sound = new SoundFX();
  const scanner = new BrickScanner(document);

  const BASE_PADDLE_W = 148;
  const PADDLE_H = 16;
  const BALL_R = 8;
  const BASE_SPEED = 470;
  const MAX_SPEED = 780;
  const HAZARD_SPEED = 900;

  const state = {
    active: false,
    paused: false,
    over: false,
    score: 0,
    combo: 1,
    maxCombo: 1,
    lives: 3,
    brokenCount: 0,
    elapsed: 0,
    vw: window.innerWidth,
    vh: window.innerHeight,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    hudBottom: 68,
    paddle: { x: window.innerWidth / 2, y: window.innerHeight - 36, w: BASE_PADDLE_W, h: PADDLE_H },
    balls: [],
    particles: [],
    popRings: [],
    floatingTexts: [],
    effects: {
      widePaddle: 0,
      doubleScore: 0,
      hazardBoost: 0,
      pierceBall: 0,
      brokenKeys: 0,
    },
    hitStop: 0,
    slowMo: 0,
    bonusCycle: 0,
    customCounter: 0,
    pointerX: window.innerWidth / 2,
    keys: new Set(),
  };

  let toastTimer = null;
  function showToast(msg, tone = 'info') {
    gameToast.textContent = msg;
    gameToast.style.background =
      tone === 'bonus' ? '#55db9c' : tone === 'hazard' ? '#fb4903' : tone === 'armor' ? '#ffd731' : '#ffffff';
    gameToast.style.color = tone === 'hazard' ? '#ffffff' : '#000000';
    gameToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => gameToast.classList.remove('show'), 2100);
  }

  // ==================== CANVAS SYNC & LAYOUT ====================
  function resizeCanvas() {
    state.vw = window.innerWidth;
    state.vh = window.innerHeight;
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(state.vw * state.dpr);
    canvas.height = Math.round(state.vh * state.dpr);
    canvas.style.width = `${state.vw}px`;
    canvas.style.height = `${state.vh}px`;

    const hudRect = hudBar.getBoundingClientRect();
    state.hudBottom = Math.max(48, Math.round(hudRect.bottom));
    state.paddle.y = state.vh - 34;
    state.paddle.x = clamp(state.paddle.x, state.paddle.w / 2 + 8, state.vw - state.paddle.w / 2 - 8);
  }

  // ==================== BALL & PADDLE SPAWN ====================
  function spawnAttachedBall() {
    state.balls.push({
      x: state.paddle.x,
      y: state.paddle.y - PADDLE_H / 2 - BALL_R - 2,
      vx: 0,
      vy: 0,
      r: BALL_R,
      stuck: true,
      flatTime: 0,
      trail: [],
    });
  }

  function launchAttachedBalls() {
    let launched = false;
    for (const ball of state.balls) {
      if (!ball.stuck) continue;
      ball.stuck = false;
      const angle = rand(-0.42, 0.42); // slight random launch angle from vertical
      const spd = state.effects.hazardBoost > 0 ? HAZARD_SPEED * 0.85 : BASE_SPEED;
      ball.vx = Math.sin(angle) * spd;
      ball.vy = -Math.cos(angle) * spd;
      launched = true;
    }
    if (launched) {
      sound.play('launch');
      launchHint.hidden = true;
    }
  }

  function spawnMultiBalls(originX, originY) {
    if (state.balls.length >= 6) return;
    const angles = [-0.55, 0.55];
    for (const a of angles) {
      if (state.balls.length >= 6) break;
      const spd = BASE_SPEED * 1.06;
      state.balls.push({
        x: originX,
        y: originY,
        vx: Math.sin(a) * spd,
        vy: -Math.cos(a) * spd,
        r: BALL_R,
        stuck: false,
        flatTime: 0,
        trail: [],
      });
    }
  }

  // ==================== GAME LIFECYCLE ====================
  function startOrResumeGame() {
    sound.init();
    if (!state.active) {
      state.active = true;
      state.paused = false;
      state.over = false;
      document.body.classList.add('game-active');
      resizeCanvas();
      scanner.remeasure();
      if (state.balls.length === 0) {
        spawnAttachedBall();
      }
      launchHint.hidden = false;
      showToast('Mode Casse-briques activé — Espace ou clic pour lancer !');
    } else if (state.over) {
      resetGame(true);
    } else {
      state.paused = !state.paused;
      showToast(state.paused ? 'Partie en pause' : 'Partie reprise');
    }
    updateHud();
  }

  function resetGame(autoStart = state.active) {
    sound.init();
    sound.play('reset');
    scanner.resetAll();

    state.score = 0;
    state.combo = 1;
    state.maxCombo = 1;
    state.lives = 3;
    state.brokenCount = 0;
    state.elapsed = 0;
    state.over = false;
    state.paused = false;
    state.balls = [];
    state.particles = [];
    state.popRings = [];
    state.floatingTexts = [];
    state.effects.widePaddle = 0;
    state.effects.doubleScore = 0;
    state.effects.hazardBoost = 0;
    state.effects.pierceBall = 0;
    state.effects.brokenKeys = 0;
    state.hitStop = 0;
    state.slowMo = 0;
    state.paddle.w = BASE_PADDLE_W;

    endBanner.hidden = true;
    if (surpriseModal) surpriseModal.hidden = true;
    state.surpriseTriggered = false;

    if (autoStart) {
      state.active = true;
      document.body.classList.add('game-active');
      resizeCanvas();
      spawnAttachedBall();
      launchHint.hidden = false;
    } else {
      launchHint.hidden = true;
    }

    updateHud();
    showToast('Site réparé ! Toutes les briques sont restaurées.');
  }

  function quitGameMode() {
    state.active = false;
    state.paused = false;
    state.over = false;
    state.balls = [];
    state.particles = [];
    state.popRings = [];
    state.floatingTexts = [];
    document.body.classList.remove('game-active');
    launchHint.hidden = true;
    endBanner.hidden = true;
    if (surpriseModal) surpriseModal.hidden = true;
    if (surpriseModal) surpriseModal.hidden = true;
    state.surpriseTriggered = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    updateHud();
    showToast('Retour au mode navigation normal');
  }

  // ==================== DESTRUCTION & FX (ADAPTED FROM GAME.JS) ====================
  function spawnShardBurst(vx, vy, bw, bh, color, borderColor, count) {
    for (let i = 0; i < count; i++) {
      const px = vx + rand(4, Math.max(8, bw - 4));
      const py = vy + rand(4, Math.max(8, bh - 4));
      state.particles.push({
        kind: 'shard',
        x: px,
        y: py,
        w: rand(6, 13),
        h: rand(5, 10),
        vx: rand(-240, 240),
        vy: rand(-340, -60),
        rot: rand(0, Math.PI * 2),
        vr: rand(-10, 10),
        color: i % 3 === 0 ? borderColor : color,
        life: rand(0.45, 0.85),
        maxLife: 0.85,
      });
    }
  }

  function spawnSparks(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(90, 320);
      state.particles.push({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        r: rand(2, 4),
        color,
        life: rand(0.18, 0.42),
        maxLife: 0.42,
      });
    }
  }

  function addFloatingText(x, y, text, color) {
    state.floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  function triggerScreenShake() {
    arenaPage.classList.remove('screen-shake');
    void arenaPage.offsetWidth;
    arenaPage.classList.add('screen-shake');
  }

  const SLUSH_CONFETTI = ['#4da2ff', '#55db9c', '#e9ccff', '#fb4903', '#ffd731', '#5c4ade'];

  function spawnConfettiBurst(cx, cy, count = 36) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(140, 420);
      state.particles.push({
        kind: 'shard',
        x: cx,
        y: cy,
        w: rand(7, 14),
        h: rand(5, 11),
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 120,
        rot: rand(0, Math.PI * 2),
        vr: rand(-12, 12),
        color: SLUSH_CONFETTI[i % SLUSH_CONFETTI.length],
        life: rand(0.7, 1.3),
        maxLife: 1.3,
      });
    }
  }

  function applyBrickEffect(brick, bx, by) {
    const cx = bx + brick.w / 2;
    const cy = by + brick.h / 2;

    if (brick.type === 'bonus') {
      sound.play('bonus', state.combo);
      const choice = state.bonusCycle % 4;
      state.bonusCycle++;
      if (choice === 0) {
        state.effects.widePaddle = 12;
        addFloatingText(cx, cy, 'RAQUETTE XL !', '#55db9c');
        showToast('Bonus : Raquette XL pendant 12s !', 'bonus');
      } else if (choice === 1) {
        spawnMultiBalls(cx, cy);
        addFloatingText(cx, cy, 'MULTI-BALLES !', '#55db9c');
        showToast('Bonus : Multi-Balles activé !', 'bonus');
      } else if (choice === 2) {
        state.effects.pierceBall = 6;
        addFloatingText(cx, cy, 'BOULE DE DÉMOLITION !', '#fb4903');
        showToast('Bonus : Balle perforante pendant 6s !', 'bonus');
      } else {
        state.effects.doubleScore = 10;
        addFloatingText(cx, cy, 'SCORE x2 !', '#55db9c');
        showToast('Bonus : Multiplicateur x2 pendant 10s !', 'bonus');
      }
    } else if (brick.type === 'hazard') {
      sound.play('hazard', state.combo);
      state.effects.hazardBoost = 5;
      state.effects.brokenKeys = 4;
      triggerScreenShake();
      addFloatingText(cx, cy, 'CLAVIER CASSÉ !', '#fb4903');
      showToast('⚠ Clavier cassé : touches ← → inversées (4s) + Surcharge !', 'hazard');
      for (const b of state.balls) {
        if (b.stuck) continue;
        const mag = Math.hypot(b.vx, b.vy) || 1;
        const target = HAZARD_SPEED;
        b.vx = (b.vx / mag) * target;
        b.vy = (b.vy / mag) * target;
      }
    }
  }

  function hitBrick(brick, bx, by, impactX, impactY) {
    if (!brick.alive) return;
    brick.hp -= 1;

    const mult = (state.effects.doubleScore > 0 ? 2 : 1) * state.combo;
    const basePts = brick.type === 'armored' ? 150 : brick.type === 'bonus' ? 200 : brick.type === 'hazard' ? 250 : 100;

    if (brick.hp <= 0) {
      scanner.markBroken(brick);
      state.brokenCount += 1;
      const pts = basePts * mult;
      state.score += pts;
      state.combo = Math.min(12, state.combo + 1);
      state.maxCombo = Math.max(state.maxCombo, state.combo);

      sound.play('break', state.combo);
      state.popRings.push({ x: bx, y: by, w: brick.w, h: brick.h, color: '#000000', life: 0.2, maxLife: 0.2 });
      spawnShardBurst(bx, by, brick.w, brick.h, brick.fillColor, '#000000', 14);
      spawnSparks(impactX, impactY, '#ffd731', 8);
      addFloatingText(bx + brick.w / 2, by + brick.h / 2, `+${pts}`, '#000000');

      applyBrickEffect(brick, bx, by);

      if (brick.id === 'hero-title') {
        state.hitStop = 0.22;
        state.slowMo = 0.45;
        spawnConfettiBurst(bx + brick.w / 2, by + brick.h / 2, 34);
      }

      // 3-stage narrative game scenario twist
      if (state.brokenCount === 3) {
        showToast('Le site commence à fissurer… continuez !', 'armor');
      } else if (!state.surpriseTriggered && (state.brokenCount >= 6 || (brick.id === 'hero-title' && brick.hp <= 1))) {
        triggerSurpriseTwist();
      }

      checkVictory(bx + brick.w / 2, by + brick.h / 2);
    } else {
      scanner.applyHitVisual(brick);
      const pts = 40 * mult;
      state.score += pts;
      state.combo = Math.min(12, state.combo + 1);
      state.maxCombo = Math.max(state.maxCombo, state.combo);

      sound.play(brick.type === 'armored' ? 'armorCrack' : 'hit', state.combo);
      spawnSparks(impactX, impactY, '#ffd731', 9);
      addFloatingText(impactX, impactY - 8, `-${1} PV`, '#fb4903');

      if (!state.surpriseTriggered && brick.id === 'hero-title' && brick.hp === 1) {
        triggerSurpriseTwist();
      }
    }

    updateHud();
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function showEndBanner(victory) {
    state.over = true;
    state.paused = false;
    launchHint.hidden = true;

    let best = 0;
    try {
      best = parseInt(localStorage.getItem('casse-site-best') || '0', 10) || 0;
      if (state.score > best) {
        best = state.score;
        localStorage.setItem('casse-site-best', String(best));
      }
    } catch {}

    const isNewRecord = state.score > 0 && state.score >= best;
    endBadge.textContent = isNewRecord ? '🏆 NOUVEAU RECORD !' : victory ? 'ACTE I TERMINÉ' : 'PLUS DE BALLES';
    endTitle.textContent = victory ? 'VICTOIRE !' : 'RAQUETTE KO';
    endSubtitle.textContent = victory
      ? 'Les stickers sont en miettes… mais un monde secret dort SOUS cette page. Prêt pour l’Acte II ?'
      : 'Plus de balles ? Parfait. Qui a besoin d’une raquette quand le Stickman a un lance-roquettes ?';
    endScore.textContent = state.score.toLocaleString('fr-FR');
    if (endBest) endBest.textContent = best.toLocaleString('fr-FR');
    endCombo.textContent = `x${state.maxCombo}`;
    endBroken.textContent = `${state.brokenCount} / ${scanner.bricks.length}`;

    endBanner.hidden = false;
  }

  function checkVictory(cx = state.vw / 2, cy = state.vh / 2) {
    const { remaining } = scanner.getCounts();
    if (remaining === 0 && !state.over) {
      state.hitStop = 0.25;
      state.slowMo = 0.5;
      spawnConfettiBurst(cx, cy, 46);
      sound.play('victory');
      window.setTimeout(() => {
        if (!state.over && scanner.getCounts().remaining === 0) {
          showEndBanner(true);
        }
      }, 360);
    }
  }

  // ==================== PHYSICS STEP ====================
  function updatePhysics(dt) {
    if (!state.active || state.paused || state.over) return;

    state.elapsed += dt;

    // Timers for bonus/hazard effects
    if (state.effects.widePaddle > 0) state.effects.widePaddle = Math.max(0, state.effects.widePaddle - dt);
    if (state.effects.doubleScore > 0) state.effects.doubleScore = Math.max(0, state.effects.doubleScore - dt);
    if (state.effects.hazardBoost > 0) state.effects.hazardBoost = Math.max(0, state.effects.hazardBoost - dt);
    if (state.effects.pierceBall > 0) state.effects.pierceBall = Math.max(0, state.effects.pierceBall - dt);
    if (state.effects.brokenKeys > 0) state.effects.brokenKeys = Math.max(0, state.effects.brokenKeys - dt);

    const targetPaddleW = state.effects.widePaddle > 0 ? BASE_PADDLE_W * 1.55 : BASE_PADDLE_W;
    state.paddle.w += (targetPaddleW - state.paddle.w) * Math.min(1, dt * 12);

    // Keyboard paddle control (inverted if brokenKeys malus is active!)
    const rawDir =
      (state.keys.has('ArrowRight') || state.keys.has('KeyD') ? 1 : 0) -
      (state.keys.has('ArrowLeft') || state.keys.has('KeyA') ? 1 : 0);
    const moveDir = state.effects.brokenKeys > 0 ? -rawDir : rawDir;
    if (moveDir !== 0) {
      state.paddle.x += moveDir * 760 * dt;
      state.pointerX = state.paddle.x;
    } else {
      state.paddle.x += (state.pointerX - state.paddle.x) * Math.min(1, dt * 24);
    }
    state.paddle.x = clamp(state.paddle.x, state.paddle.w / 2 + 6, state.vw - state.paddle.w / 2 - 6);

    const scrollX = window.scrollX || window.pageXOffset || 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const topWall = state.hudBottom + 4;

    const pLeft = state.paddle.x - state.paddle.w / 2;
    const pRight = state.paddle.x + state.paddle.w / 2;
    const pTop = state.paddle.y - state.paddle.h / 2;
    const pBot = state.paddle.y + state.paddle.h / 2;

    for (let bi = state.balls.length - 1; bi >= 0; bi--) {
      const ball = state.balls[bi];
      if (ball.stuck) {
        ball.x = state.paddle.x;
        ball.y = pTop - ball.r - 2;
        continue;
      }

      // Record trail
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 9) ball.trail.shift();

      // Clamp speed
      const maxSpd = state.effects.hazardBoost > 0 ? HAZARD_SPEED : MAX_SPEED;
      let spd = Math.hypot(ball.vx, ball.vy);
      if (spd < BASE_SPEED * 0.88) {
        const k = (BASE_SPEED * 0.92) / (spd || 1);
        ball.vx *= k;
        ball.vy *= k;
      } else if (spd > maxSpd) {
        const k = maxSpd / spd;
        ball.vx *= k;
        ball.vy *= k;
      }

      // Anti-stuck logic: avoid near-horizontal endless loops
      if (Math.abs(ball.vy) < 95) {
        ball.flatTime += dt;
        if (ball.flatTime > 1.8) {
          ball.vy += (ball.vy >= 0 ? 1 : -1) * 150;
          const newMag = Math.hypot(ball.vx, ball.vy) || 1;
          const keepSpd = clamp(spd, BASE_SPEED, maxSpd);
          ball.vx = (ball.vx / newMag) * keepSpd;
          ball.vy = (ball.vy / newMag) * keepSpd;
          ball.flatTime = 0;
        }
      } else {
        ball.flatTime = Math.max(0, ball.flatTime - dt * 2);
      }

      // Sub-stepping so fast balls never tunnel through bricks
      const moveDist = Math.hypot(ball.vx, ball.vy) * dt;
      const steps = Math.max(1, Math.ceil(moveDist / (ball.r * 0.45)));
      const sdt = dt / steps;

      for (let s = 0; s < steps; s++) {
        ball.x += ball.vx * sdt;
        ball.y += ball.vy * sdt;

        // Viewport wall collisions
        if (ball.x - ball.r < 0) {
          ball.x = ball.r;
          ball.vx = Math.abs(ball.vx);
          sound.play('wall');
        } else if (ball.x + ball.r > state.vw) {
          ball.x = state.vw - ball.r;
          ball.vx = -Math.abs(ball.vx);
          sound.play('wall');
        }

        if (ball.y - ball.r < topWall) {
          ball.y = topWall + ball.r;
          ball.vy = Math.abs(ball.vy);
          sound.play('wall');
        }

        // Paddle collision (when moving downward)
        if (ball.vy > 0 && ball.x + ball.r >= pLeft && ball.x - ball.r <= pRight && ball.y + ball.r >= pTop && ball.y - ball.r <= pBot) {
          const hitRatio = clamp((ball.x - state.paddle.x) / (state.paddle.w / 2), -0.95, 0.95);
          const bounceAngle = hitRatio * (Math.PI * 0.37); // max ~66 deg from vertical
          const curSpeed = clamp(Math.hypot(ball.vx, ball.vy) * 1.015, BASE_SPEED, maxSpd);

          ball.vx = Math.sin(bounceAngle) * curSpeed;
          ball.vy = -Math.cos(bounceAngle) * curSpeed;
          ball.y = pTop - ball.r - 0.5;
          ball.flatTime = 0;
          sound.play('paddle');
          spawnSparks(ball.x, pTop, '#38bdf8', 5);
          continue;
        }

        // Brick collisions via spatial grid
        let hitSomething = false;
        scanner.queryViewportRect(
          ball.x - ball.r - 2,
          ball.y - ball.r - 2,
          ball.r * 2 + 4,
          ball.r * 2 + 4,
          scrollX,
          scrollY,
          (brick, bx, by) => {
            const closestX = clamp(ball.x, bx, bx + brick.w);
            const closestY = clamp(ball.y, by, by + brick.h);
            const dx = ball.x - closestX;
            const dy = ball.y - closestY;
            const distSq = dx * dx + dy * dy;

            if (distSq <= ball.r * ball.r) {
              const piercing = state.effects.pierceBall > 0 && brick.hp <= 1;
              if (!piercing) {
                // Determine collision axis cleanly
                const overlapLeft = ball.x + ball.r - bx;
                const overlapRight = bx + brick.w - (ball.x - ball.r);
                const overlapTop = ball.y + ball.r - by;
                const overlapBottom = by + brick.h - (ball.y - ball.r);
                const minOverlapX = Math.min(overlapLeft, overlapRight);
                const minOverlapY = Math.min(overlapTop, overlapBottom);

                if (minOverlapX < minOverlapY) {
                  ball.vx = overlapLeft < overlapRight ? -Math.abs(ball.vx) : Math.abs(ball.vx);
                  ball.x += overlapLeft < overlapRight ? -minOverlapX : minOverlapX;
                } else {
                  ball.vy = overlapTop < overlapBottom ? -Math.abs(ball.vy) : Math.abs(ball.vy);
                  ball.y += overlapTop < overlapBottom ? -minOverlapY : minOverlapY;
                }
              }

              hitBrick(brick, bx, by, closestX, closestY);
              hitSomething = true;
              return false; // stop after 1 brick per substep for predictable bounces
            }
          }
        );

        if (hitSomething) break;
      }

      // Check ball lost at bottom
      if (ball.y - ball.r > state.vh + 12) {
        state.balls.splice(bi, 1);
      }
    }

    // Handle losing all balls
    if (state.balls.length === 0 && !state.over) {
      state.lives -= 1;
      state.combo = 1;
      sound.play('loseLife');
      if (state.lives <= 0) {
        showEndBanner(false);
      } else {
        spawnAttachedBall();
        launchHint.hidden = false;
        showToast(`Balle perdue ! Il reste ${state.lives} vie${state.lives > 1 ? 's' : ''}.`, 'hazard');
      }
      updateHud();
    }
  }

  function updateEffects(dt) {
    // Particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      if (p.kind === 'shard') {
        p.vy += 880 * dt;
        p.vx *= 1 - 0.6 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      } else {
        p.vx *= 1 - 2.5 * dt;
        p.vy *= 1 - 2.5 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }

    // Pop rings
    for (let i = state.popRings.length - 1; i >= 0; i--) {
      const r = state.popRings[i];
      r.life -= dt;
      if (r.life <= 0) state.popRings.splice(i, 1);
    }

    // Floating score popups
    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const f = state.floatingTexts[i];
      f.life -= dt;
      f.y -= 42 * dt;
      if (f.life <= 0) state.floatingTexts.splice(i, 1);
    }
  }

  // ==================== RENDERING ====================
  function render() {
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.clearRect(0, 0, state.vw, state.vh);

    if (!state.active && state.particles.length === 0 && state.popRings.length === 0) return;

    // Pop rings on brick break
    for (const r of state.popRings) {
      const t = 1 - r.life / r.maxLife;
      const expand = t * 14;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.strokeRect(r.x - expand / 2, r.y - expand / 2, r.w + expand, r.h + expand);
      ctx.restore();
    }

    // Particles (shards + sparks)
    for (const p of state.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === 'shard') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#000000';
        ctx.stroke();
      }
      ctx.restore();
    }

    if (!state.active) return;

    // Top arena boundary line right under HUD
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, state.hudBottom + 1);
    ctx.lineTo(state.vw, state.hudBottom + 1);
    ctx.stroke();
    ctx.restore();

    // Paddle (Slush flat sticker pill — turns into ESPACE keycap when brokenKeys is active!)
    const px = state.paddle.x - state.paddle.w / 2;
    const py = state.paddle.y - state.paddle.h / 2;
    const isWide = state.effects.widePaddle > 0;
    const isBrokenKeys = state.effects.brokenKeys > 0;

    ctx.save();
    ctx.fillStyle = isBrokenKeys ? '#fb4903' : isWide ? '#55db9c' : '#000000';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(px, py, state.paddle.w, state.paddle.h, isBrokenKeys ? 8 : 999);
    } else {
      ctx.rect(px, py, state.paddle.w, state.paddle.h);
    }
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#000000';
    ctx.stroke();
    if (isBrokenKeys) {
      ctx.font = '800 10px "Aeonik Pro", "Inter", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ESPACE (INVERSÉ)', state.paddle.x, state.paddle.y + 0.5);
    }
    ctx.restore();

    // Balls + flat sticker trails
    const hot = state.effects.hazardBoost > 0 || state.effects.pierceBall > 0;
    const piercing = state.effects.pierceBall > 0;
    for (const ball of state.balls) {
      const drawR = piercing ? ball.r * 1.25 : ball.r;
      for (let i = 0; i < ball.trail.length; i++) {
        const pt = ball.trail[i];
        const frac = (i + 1) / (ball.trail.length + 1);
        ctx.save();
        ctx.globalAlpha = frac * (piercing ? 0.65 : 0.45);
        ctx.fillStyle = hot ? '#fb4903' : '#4da2ff';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, drawR * frac * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = hot ? '#fb4903' : '#ffd731';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, drawR, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#000000';
      ctx.stroke();
      ctx.restore();
    }

    // Floating score texts
    for (const f of state.floatingTexts) {
      const alpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 14px "Aeonik Pro", "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(f.text, f.x + 1, f.y + 1);
      ctx.fillStyle = '#000000';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    // Paused watermark
    if (state.paused && !state.over) {
      ctx.save();
      ctx.fillStyle = 'rgba(220, 238, 255, 0.72)';
      ctx.fillRect(0, state.hudBottom, state.vw, state.vh - state.hudBottom);
      ctx.font = '800 26px "Aeonik Pro", "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText('PAUSE — Appuyez sur Espace pour reprendre', state.vw / 2, state.vh / 2);
      ctx.restore();
    }
  }

  // ==================== HUD TELEMETRY ====================
  function updateHud() {
    const { remaining, total } = scanner.getCounts();
    hudScore.textContent = state.score.toLocaleString('fr-FR');
    hudCombo.textContent = `x${state.combo}`;
    hudBricks.textContent = `${remaining} / ${total}`;
    const hearts = '♥'.repeat(Math.max(0, state.lives)) || '0';
    hudLives.textContent = `${hearts} · ${state.balls.length}`;

    if (gameHud) {
      gameHud.hidden = !state.active;
      const topAnchor = state.active ? gameHud.getBoundingClientRect().bottom : hudBar.getBoundingClientRect().bottom;
      state.hudBottom = Math.max(48, Math.round(topAnchor));
    }

    btnStart.textContent = !state.active
      ? 'Jouer au Casse-briques'
      : state.paused
        ? 'Reprendre'
        : 'En jeu';
    if (btnPause) {
      btnPause.textContent = state.paused ? '▶' : '⏸';
      btnPause.title = state.paused ? 'Reprendre (Espace)' : 'Pause (Espace)';
    }
    if (btnQuit) btnQuit.disabled = !state.active;

    const chips = [];
    if (state.effects.widePaddle > 0) chips.push(`<span class="effect-chip bonus">Raquette XL ${Math.ceil(state.effects.widePaddle)}s</span>`);
    if (state.effects.pierceBall > 0) chips.push(`<span class="effect-chip bonus">Démolition ${Math.ceil(state.effects.pierceBall)}s</span>`);
    if (state.effects.doubleScore > 0) chips.push(`<span class="effect-chip bonus">Score x2 ${Math.ceil(state.effects.doubleScore)}s</span>`);
    if (state.effects.brokenKeys > 0) chips.push(`<span class="effect-chip hazard">Clavier inversé ${Math.ceil(state.effects.brokenKeys)}s</span>`);
    if (state.effects.hazardBoost > 0) chips.push(`<span class="effect-chip hazard">Surcharge ${Math.ceil(state.effects.hazardBoost)}s</span>`);
    hudEffects.innerHTML = chips.join('');
  }

  // ==================== MAIN LOOP ====================
  let lastTime = performance.now();
  let hudSyncAccum = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    const rawDt = Math.min(0.032, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (state.hitStop > 0) {
      state.hitStop = Math.max(0, state.hitStop - rawDt);
      render();
      return;
    }

    let dt = rawDt;
    if (state.slowMo > 0) {
      state.slowMo = Math.max(0, state.slowMo - rawDt);
      dt *= 0.35;
    }

    updatePhysics(dt);
    updateEffects(dt);
    render();

    hudSyncAccum += dt;
    if (hudSyncAccum >= 0.12) {
      hudSyncAccum = 0;
      if (state.active) updateHud();
    }
  }

  // ==================== INPUT & CONTROLS ====================
  window.addEventListener('pointermove', (e) => {
    if (!state.active) return;
    state.pointerX = e.clientX;
  });

  function triggerSurpriseTwist() {
    if (state.surpriseTriggered || state.over || !surpriseModal) return;
    state.surpriseTriggered = true;
    state.paused = true;
    triggerScreenShake();
    sound.play('hazard', state.combo);
    surpriseModal.hidden = false;
    updateHud();
  }

  window.addEventListener('pointerdown', (e) => {
    if (!state.active || state.paused || state.over) return;
    if (e.target.closest('#hudBar') || e.target.closest('#gameHud') || e.target.closest('#endBanner') || e.target.closest('#surpriseModal')) return;
    sound.init();
    launchAttachedBalls();
  });

  if (btnContinueBreaker && surpriseModal) {
    btnContinueBreaker.addEventListener('click', () => {
      surpriseModal.hidden = true;
      state.paused = false;
      updateHud();
      showToast('Très bien… finissez-le à la balle !', 'info');
    });
  }

  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    state.keys.add(e.code);

    if (e.code === 'Space') {
      if (state.active && !state.over) {
        e.preventDefault();
        sound.init();
        const hasStuck = state.balls.some((b) => b.stuck);
        if (hasStuck) {
          launchAttachedBalls();
        } else {
          state.paused = !state.paused;
          updateHud();
        }
      }
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      resetGame(state.active);
    } else if (e.code === 'F9' && state.active && !state.over) {
      e.preventDefault();
      state.surpriseTriggered = false;
      triggerSurpriseTwist();
    } else if (e.code === 'Escape' && state.active) {
      quitGameMode();
    }
  });

  window.addEventListener('keyup', (e) => {
    state.keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    state.keys.clear();
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    resizeCanvas();
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => scanner.remeasure(), 80);
  });

  window.addEventListener('scroll', () => {
    const hudRect = hudBar.getBoundingClientRect();
    state.hudBottom = Math.max(48, Math.round(hudRect.bottom));
  }, { passive: true });

  // ==================== BUTTONS & INTERACTIVE ROW ====================
  btnStart.addEventListener('click', () => { btnStart.blur(); startOrResumeGame(); });
  if (btnPause) btnPause.addEventListener('click', () => { btnPause.blur(); startOrResumeGame(); });
  btnReset.addEventListener('click', () => { btnReset.blur(); resetGame(state.active); });
  btnQuit.addEventListener('click', () => { btnQuit.blur(); quitGameMode(); });

  btnMute.addEventListener('click', () => {
    btnMute.blur();
    sound.init();
    const muted = sound.toggleMute();
    btnMute.textContent = muted ? '🔇' : '🔊';
    btnMute.setAttribute('aria-pressed', String(muted));
  });

  btnBannerReplay.addEventListener('click', () => resetGame(true));
  btnBannerQuit.addEventListener('click', quitGameMode);

  arenaPage.addEventListener('click', (e) => {
    if (state.active) return;
    const playTrigger = e.target.closest('[data-action="start-game"]');
    if (playTrigger) {
      playTrigger.blur();
      startOrResumeGame();
    }
  });

  // ==================== BOOTSTRAP ====================
  resizeCanvas();
  scanner.scan();
  updateHud();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => scanner.remeasure());
  }
  requestAnimationFrame(loop);
})();
