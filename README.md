[![Senja Drift](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/gshop0164-commits/sweep3decmorn-racing-a/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/gshop0164-commits/sweep3decmorn-racing-a/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# Senja Drift — Top-Down Drift Racer

A complete top-down drift racing game for the [Best Racing Game](https://make.fun/bounty/best-racing-game-20261202-2000) bounty on make.fun. Race the Sunset Circuit against three rivals over 3 laps: brake early into the hairpins, slide the tail to charge your drift meter, and burn the nitro you earn on the long straight.

## How to play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and visit http://localhost:8080). No network, no build step — just static files.

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake / reverse |
| A D / ← → | Steer |
| SPACE | Drift (handbrake — cuts grip, tail slides, charges the drift meter) |
| SHIFT | Nitro boost (spend the meter you charged or the cans you collected) |
| P | Pause |
| R | Restart |

## Features

- **Sunset Circuit** — a closed loop with hairpins, S-bends and a long straight, drawn with kerbs, a checkered start/finish line and a live minimap
- **Real drift physics** — velocity vs. heading slip, handbrake slides, tyre smoke and skid marks; chaining drifts banks nitro
- **Nitro pickups** — glowing N2O cans on the racing line, +50% nitro each
- **Three AI rivals** (Mira, Kento, Luna) with their own pace and rubber-banding, so the field stays close for the whole race
- **Race HUD** — lap counter (3 laps), live position, race timer, best time (saved locally), speedometer, nitro and drift bars
- **Synthesized sound** — engine hum and drift noise generated with WebAudio, no audio files
- **Countdown start, lap chimes, results screen** with per-lap times

## Structure

- `game/index.html` — page, HUD and menus
- `game/src/main.js` — game loop, camera, input, screens
- `game/src/track.js` — circuit definition (Catmull-Rom centerline) and rendering
- `game/src/car.js` — car physics and drawing (drift, nitro, smoke)
- `game/src/rivals.js` — AI drivers with rubber-banding
- `game/src/race.js` — laps, timing, positions, pickups, HUD, minimap
- `game/src/audio.js` — WebAudio engine and drift sounds
- `main.ts` — the make.fun entry program (copies `game/` + `screenshots/` to `/output` and writes `dossier.json`)

## License

MIT — see [LICENSE](LICENSE).
