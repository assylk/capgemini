# Casse-site — Nuit de l'Info

An interactive **Brick Breaker** landing page built for the **Capgemini "Casse-site"** challenge, featuring a hidden **7-weapon Stickman Destruction Mode** that triggers mid-game.

## Run

```bash
npm start
# Open http://localhost:3000
```

Zero npm dependencies (Node 18+).

## Modes & Controls

### 1. Brick Breaker (`/`)
Every card, sticker, and headline on the page is a destructible DOM target (`data-brick-id`, `data-brick-hp`, `data-brick-type`).
- **Move paddle:** Mouse / Touch or `A` `D` / `←` `→`
- **Launch / Pause:** `Space` (or click)
- **Repair page (Reset):** `R`
- **Power-ups & Hazards:** Wide Paddle, Multi-Ball, Wrecking Ball (piercing), Score x2, and Broken Keyboard (inverted controls).

### 2. Surprise Mode (`/shooter.html`)
Unlocked mid-game (or via `F9`) — control a stickman with 7 weapons + grenades, jetpack, and WebSocket multiplayer (up to 6 players) to blow up the landing page and reveal a pixel-art world underneath.

## Project Structure

- `server.js` — Zero-dependency static server + `/ws` multiplayer rooms
- `public/index.html`, `public/landing.css` — Sticker-book landing page & HUD
- `public/brick-scanner.js`, `public/brick-breaker.js`, `public/sound-fx.js` — DOM hitbox scanner, Brick Breaker engine & Web Audio synth
- `public/shooter.html`, `public/game.js`, `public/style.css` — Stickman Destruction Mode
- `src/worker.js` — Optional Cloudflare Worker + Durable Object hub
