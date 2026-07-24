# RoadFkinRash

A gloriously stupid **Road Rash** parody — a pseudo-3D motorcycle brawler that
runs entirely in the browser. Race down an endless road, catch up to rival
riders, and knock them off their bikes with a roster of intentionally juvenile
"attacks."

> **Tone / content note:** this is crude cartoon humor, kept **SFW on purpose**.
> Every attack is an abstract colored blob + a goofy popup — no anatomy, nothing
> explicit, nothing rendered. It's the *joke* of the attack, not the thing.

## Play

No build step, no dependencies. Just open `index.html` in any modern browser
(or serve the folder):

```bash
# from the repo root
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Controls

| Key | Action |
| --- | --- |
| `←` / `→` or `A` / `D` | Steer across the road |
| `↑` / `W` | Throttle |
| `↓` / `S` | Brake |
| `1` | **Cum Shot** — rapid white blobs, low damage, briefly slows a rider (sticky) |
| `2` | **Chimp Attack** — scoop-and-lob brown splat, heavy AoE damage, short windup |
| `3` | **Piss Attack** — hold for a short-range yellow cone that damages + shoves |
| `4` | **Dildo Attack** — purple boomerang, big hit + knockback, long cooldown |
| `Space` | Melee kick — close-range shove |
| `P` | Pause |
| `M` | Mute / unmute |

On phones/tablets an on-screen control pad appears automatically (steer, gas,
brake, and the attack buttons), so it's fully playable by touch.

Each attack has its own meter/cooldown shown along the bottom of the HUD:

- **Cum** — refills over time, spends a chunk per volley.
- **Chimp** — up to 3 charges, regenerate slowly (you have to "scoop" first).
- **Piss** — a bladder meter that drains while held and refills over time.
- **Dildo** — a flat cooldown after each throw.

## Goal

Survive. Enemy riders wobble around the lane and chuck junk back at you.
Your speed drives everything — go faster to close on riders and rack up
distance/score, but faster also means their hazards reach you quicker.
Rack up **distance + kills** before your HP hits zero.

Every few hundred metres a **boss rider** shows up — crowned, fat health bar,
throws a fan of junk, and worth a big score chunk when you finally knock them
off. Names like *Roadkill Rita* and *The Crack Baron*. Take 'em down.

Sound is a tiny built-in WebAudio synth (no audio files) — engine hum, splats,
boings, and all. Hit `M` to mute.

## Deploy (Vercel)

It's a fully static site, so there's nothing to build. Easiest path:

1. Push this repo to GitHub (already done for the working branch).
2. On [vercel.com](https://vercel.com) → **Add New… → Project** → import the repo.
3. Framework preset: **Other**. Build command: *(none)*. Output dir: *(root)*.
4. Deploy. Vercel serves `index.html` from the root; `vercel.json` is included.

To land on **roadfkinrash.vercel.app**, just name the Vercel project
`roadfkinrash` (Project → Settings → General → Project Name), or add it under
Settings → Domains — the `<project>.vercel.app` subdomain is assigned from the
project name if it's still free.

Prefer the CLI?

```bash
npm i -g vercel
vercel        # first run links/creates the project
vercel --prod # production deploy
```

### Auto-deploy via GitHub Actions

`.github/workflows/deploy.yml` deploys to Vercel on every push to `main`. It's
pinned to the project ID; you only need to add two repo secrets under
**Settings → Secrets and variables → Actions**:

- `VERCEL_TOKEN` — a token from Vercel → Account Settings → Tokens
- `VERCEL_ORG_ID` — your Vercel team/org ID (Vercel → Settings → General)

> If the Vercel project is already imported from GitHub (Git-connected), it
> auto-deploys on its own and this workflow is redundant — delete it to avoid
> double deploys.

## How it works

Pure HTML5 Canvas + vanilla JS, one file of game logic:

- `index.html` — canvas + title/gameover/pause overlays
- `css/style.css` — chrome, overlays, HUD styling
- `js/game.js` — projection, input, physics, attacks, enemies, particles, HUD, loop

The road is a fake-3D projection: everything lives in a single `z`
("distance ahead of the player") coordinate, projected to screen with a simple
`CAMERA / (CAMERA + z)` scale. Riders, projectiles, hazards, and particles all
share that space and are painted far-to-near each frame.

## License

MIT — see [LICENSE](LICENSE).
