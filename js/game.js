/* =========================================================================
 * RoadFkinRash  —  a deliberately dumb Road Rash parody.
 * Pseudo-3D motorcycle brawler. All "attacks" are cartoon particle gags,
 * kept SFW: colored blobs + goofy popups, no anatomy, nothing explicit.
 * ========================================================================= */

(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  // ---- Pseudo-3D projection constants -----------------------------------
  const HORIZON_Y = H * 0.34;
  const PLAYER_Y  = H * 0.80;
  const CAMERA    = 6;      // smaller = stronger perspective
  const ROAD_HALF = W * 0.46; // half road width at z = 0 (nearest)

  // World is measured in "z" = distance ahead of the player.
  function project(worldX, z) {
    const s = CAMERA / (CAMERA + Math.max(z, -CAMERA * 0.9));
    const screenY = HORIZON_Y + s * (PLAYER_Y - HORIZON_Y);
    const roadHalf = ROAD_HALF * s;
    const screenX = W / 2 + worldX * roadHalf;
    return { x: screenX, y: screenY, s, roadHalf };
  }

  // ---- Input ------------------------------------------------------------
  const keys = {};
  const pressed = {}; // edge-triggered this frame
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
    const k = e.key.toLowerCase();
    if (!keys[k]) pressed[k] = true;
    keys[k] = true;
    if (k === 'p' && G.state === 'play') togglePause();
    else if (k === 'p' && G.state === 'pause') togglePause();
  });
  window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

  // ---- Sound (tiny WebAudio synth, no assets) ---------------------------
  const Sound = {
    ctx: null, master: null, muted: false, _noise: null,
    pissNode: null, engineOsc: null, engineGain: null,
    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
    },
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
    toggleMute() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : 0.32; },
    noiseBuffer() {
      if (this._noise) return this._noise;
      const n = this.ctx.sampleRate * 1;
      const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;
      return buf;
    },
    blip(freq, dur, type = 'square', vol = 0.3, slideTo = null) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur);
    },
    noise(dur, vol = 0.4, filterFreq = 800, type = 'lowpass') {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer();
      const f = this.ctx.createBiquadFilter();
      f.type = type; f.frequency.value = filterFreq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + dur);
    },
    // named effects
    cum() { this.blip(720, 0.09, 'square', 0.16, 1500); },
    scoop() { this.blip(150, 0.18, 'sawtooth', 0.22, 80); },
    chimpThrow() { this.noise(0.22, 0.4, 900, 'bandpass'); this.blip(300, 0.15, 'sawtooth', 0.12, 120); },
    splat() { this.noise(0.24, 0.5, 500); },
    dildo() { this.blip(240, 0.25, 'sine', 0.3, 900); },
    hit() { this.blip(320, 0.05, 'square', 0.14, 140); },
    kick() { this.blip(180, 0.07, 'square', 0.28, 70); },
    kill() { this.noise(0.4, 0.5, 1400); this.blip(120, 0.3, 'sawtooth', 0.25, 50); },
    hurt() { this.blip(130, 0.22, 'sawtooth', 0.3, 60); },
    boss() { this.blip(90, 0.6, 'sawtooth', 0.3, 200); this.blip(180, 0.6, 'square', 0.15, 90); },
    ui() { this.blip(880, 0.05, 'square', 0.18); this.blip(1320, 0.06, 'square', 0.12); },
    pissStart() {
      if (!this.ctx || this.muted || this.pissNode) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer(); src.loop = true;
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 0.7;
      const g = this.ctx.createGain(); g.gain.value = 0.18;
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start();
      this.pissNode = { src, g };
    },
    pissStop() {
      if (!this.pissNode) return;
      try { this.pissNode.src.stop(); } catch (e) { /* already stopped */ }
      this.pissNode = null;
    },
    engineStart() {
      if (!this.ctx || this.engineOsc) return;
      const o = this.ctx.createOscillator(); o.type = 'sawtooth';
      const g = this.ctx.createGain(); g.gain.value = 0.05;
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
      o.connect(f); f.connect(g); g.connect(this.master);
      o.start();
      this.engineOsc = o; this.engineGain = g;
    },
    engineStop() {
      if (!this.engineOsc) return;
      try { this.engineOsc.stop(); } catch (e) { /* already stopped */ }
      this.engineOsc = null; this.engineGain = null;
    },
    engineUpdate(speed) {
      if (this.engineOsc) this.engineOsc.frequency.value = 45 + speed * 0.9;
    },
  };
  window.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'm') Sound.toggleMute(); });

  // ---- Global game state ------------------------------------------------
  const G = {
    state: 'title', // title | play | pause | over
    t: 0,
    scroll: 0,
    distance: 0,
    score: 0,
    kills: 0,
    shake: 0,
    slowmo: 0,
    bossActive: false,
    nextBoss: 320,
  };

  const BOSS_NAMES = ['GNARLY GARY', 'ROADKILL RITA', 'STANK DADDY', 'THE CRACK BARON', 'FILTHY PHIL'];

  const player = {
    x: 0,            // -1 .. 1 across road
    lean: 0,
    speed: 55,       // world units / sec
    maxSpeed: 130,
    hp: 100,
    maxHp: 100,
    // Attack resources
    load: 100,       // cum shot meter
    poop: 3,         // chimp charges (max 3)
    poopMax: 3,
    bladder: 100,    // piss meter
    dildoCd: 0,      // dildo cooldown timer
    meleeCd: 0,
    chimpWind: 0,    // chimp windup timer
    cumCd: 0,
    flash: 0,        // hit flash
  };

  let enemies = [];
  let shots = [];      // player projectiles
  let hazards = [];    // enemy projectiles
  let particles = [];
  let popups = [];
  let spawnTimer = 0;

  // ---- Helpers ----------------------------------------------------------
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function popup(text, color, wx, z, size = 20) {
    const p = project(wx, z);
    popups.push({ text, color, x: p.x, y: p.y - 40 * p.s - 20, life: 0.9, size: size * clamp(p.s, 0.5, 1) });
  }

  function burst(wx, z, color, n, spread = 1) {
    for (let i = 0; i < n; i++) {
      particles.push({
        wx, z,
        vx: rnd(-spread, spread),
        vz: rnd(-spread, spread),
        vy: rnd(-2.4, 0.4),
        y: 0,
        life: rnd(0.4, 0.9),
        max: 0.9,
        color,
        r: rnd(3, 7),
      });
    }
  }

  function screenShake(amt) { G.shake = Math.min(G.shake + amt, 18); }

  // ---- Attacks ----------------------------------------------------------
  function fireCumShot() {
    if (player.cumCd > 0 || player.load < 12) return;
    player.cumCd = 0.22;
    player.load -= 12;
    for (let i = -1; i <= 1; i++) {
      shots.push({
        type: 'cum', x: player.x + i * 0.06, z: 1.2, vz: 34, vx: i * 0.35,
        r: 6, dmg: 7, slow: true, color: '#f4f4ea', life: 2.2,
      });
    }
    popup('splrt!', '#ffffff', player.x, 2, 16);
    Sound.cum();
  }

  function startChimp() {
    if (player.chimpWind > 0 || player.poop < 1) return;
    player.poop -= 1;
    player.chimpWind = 0.35; // "prepping" in hand
    popup('*scoops*', '#9c6b2e', player.x, 2, 15);
    Sound.scoop();
  }
  function releaseChimp() {
    shots.push({
      type: 'chimp', x: player.x, z: 1.2, vz: 22, vx: rnd(-0.1, 0.1),
      r: 12, dmg: 26, splash: true, bob: 0, color: '#7a4a1c', life: 2.6,
    });
    popup('YEET!', '#b57b34', player.x, 2, 22);
    burst(player.x, 1.4, '#7a4a1c', 6, 0.8);
    Sound.chimpThrow();
  }

  function pissTick(dt) {
    if (player.bladder <= 0) return;
    player.bladder = Math.max(0, player.bladder - 42 * dt);
    // spray droplets
    for (let i = 0; i < 2; i++) {
      shots.push({
        type: 'piss', x: player.x + rnd(-0.05, 0.05), z: 1.1, vz: rnd(16, 24),
        vx: rnd(-0.5, 0.5), r: rnd(3, 5), dmg: 22 * dt, stream: true,
        color: Math.random() < 0.5 ? '#f2e14a' : '#e6c93a', life: 0.7,
      });
    }
    // cone damage on enemies directly ahead
    for (const e of enemies) {
      if (e.dead) continue;
      const coneW = 0.18 + e.z * 0.02;
      if (e.z > 0.5 && e.z < 9 && Math.abs(e.x - player.x) < coneW) {
        damageEnemy(e, 30 * dt, 'piss');
        e.x += Math.sign(e.x - player.x || 1) * 0.25 * dt; // shove aside
      }
    }
  }

  function fireDildo() {
    if (player.dildoCd > 0) return;
    player.dildoCd = 3.2;
    shots.push({
      type: 'dildo', x: player.x, z: 1.2, vz: 40, vx: 0, r: 10, dmg: 45,
      out: true, maxZ: 26, color: '#c05bd6', spin: 0, life: 4,
    });
    popup('BONK inbound', '#e59bf0', player.x, 2, 18);
    Sound.dildo();
  }

  function melee() {
    if (player.meleeCd > 0) return;
    player.meleeCd = 0.5;
    let hit = false;
    for (const e of enemies) {
      if (e.dead) continue;
      if (e.z < 3.5 && Math.abs(e.x - player.x) < 0.45) {
        damageEnemy(e, 18, 'kick');
        e.x += Math.sign(e.x - player.x || 1) * 0.5;
        e.z += 2.5; // knock forward
        hit = true;
      }
    }
    popup(hit ? 'THWACK!' : 'whiff', hit ? '#7ee0ff' : '#999', player.x, 2, 16);
    if (hit) Sound.kick();
  }

  function damageEnemy(e, dmg, kind) {
    e.hp -= dmg;
    e.flash = 0.12;
    if (kind === 'cum') e.slow = 0.6;
    if (Math.random() < 0.25) Sound.hit();
    if (e.hp <= 0 && !e.dead) killEnemy(e, kind);
  }

  function killEnemy(e, kind) {
    e.dead = true;
    e.crash = 1.0;
    G.kills++;
    Sound.kill();
    if (e.boss) {
      G.score += 800;
      G.bossActive = false;
      popup('BOSS DOWN!', '#ffcf3b', e.x, e.z, 34);
      burst(e.x, e.z, '#ffcf3b', 34, 2.0);
      screenShake(14);
      G.slowmo = 0.28;
      return;
    }
    G.score += 150;
    const msg = ({
      cum: 'GLAZED!', chimp: 'STANKED!', piss: 'SOAKED!',
      dildo: 'DEMOLISHED!', kick: 'KICKED OFF!',
    })[kind] || 'RASHED!';
    popup(msg, '#ffd23b', e.x, e.z, 24);
    burst(e.x, e.z, '#ff5a3b', 18, 1.4);
    screenShake(6);
    G.slowmo = 0.12;
  }

  // ---- Enemies ----------------------------------------------------------
  const ENEMY_COLORS = ['#3b6cff', '#ff8f2e', '#9b3bff', '#2ec4b6', '#e63b7a'];
  function spawnEnemy() {
    enemies.push({
      x: rnd(-0.7, 0.7),
      z: rnd(30, 44),
      hp: 60, maxHp: 60,
      speed: rnd(74, 104),
      color: ENEMY_COLORS[(Math.random() * ENEMY_COLORS.length) | 0],
      throwCd: rnd(1.5, 3.5),
      wobble: rnd(0, 6.28),
      dead: false, crash: 0, flash: 0, slow: 0,
    });
  }

  function spawnBoss() {
    G.bossActive = true;
    enemies.push({
      x: rnd(-0.3, 0.3),
      z: rnd(26, 34),
      hp: 320, maxHp: 320,
      speed: rnd(96, 118),
      color: '#ffcf3b',
      throwCd: 1.2,
      wobble: rnd(0, 6.28),
      dead: false, crash: 0, flash: 0, slow: 0,
      boss: true, scale: 1.7,
      name: BOSS_NAMES[(Math.random() * BOSS_NAMES.length) | 0],
    });
    popup('BOSS RIDER!', '#ffcf3b', 0, 20, 30);
    Sound.boss();
    screenShake(8);
  }

  function enemyThrow(e) {
    if (e.boss) {
      // spray a fan of junk
      for (let i = -1; i <= 1; i++) {
        hazards.push({
          x: e.x, z: e.z, vz: -(player.speed * 0.06 + 18), vx: (player.x - e.x) * 0.15 + i * 0.25,
          r: 8, dmg: 14, color: '#5a5a5a', life: 3,
        });
      }
      return;
    }
    hazards.push({
      x: e.x, z: e.z, vz: -(player.speed * 0.06 + 16), vx: (player.x - e.x) * 0.15,
      r: 7, dmg: 12, color: '#6b6b6b', life: 3,
    });
  }

  // ---- Update loop ------------------------------------------------------
  function update(dt) {
    G.t += dt;

    // ---- steering & throttle ----
    const steer = (keys['arrowleft'] || keys['a'] ? -1 : 0) + (keys['arrowright'] || keys['d'] ? 1 : 0);
    player.x = clamp(player.x + steer * 1.6 * dt, -0.95, 0.95);
    player.lean += ((steer * 0.5) - player.lean) * Math.min(1, dt * 8);

    const throttle = (keys['arrowup'] || keys['w'] ? 1 : 0) - (keys['arrowdown'] || keys['s'] ? 1 : 0);
    player.speed = clamp(player.speed + throttle * 60 * dt, 20, player.maxSpeed);
    if (throttle === 0) player.speed = clamp(player.speed - 8 * dt, 20, player.maxSpeed);

    G.scroll += player.speed * dt * 0.35;
    G.distance += player.speed * dt * 0.05;
    G.score += player.speed * dt * 0.15;

    // ---- resource regen ----
    player.load = Math.min(100, player.load + 16 * dt);
    player.bladder = Math.min(100, player.bladder + 9 * dt);
    if (player.poop < player.poopMax) { player._poopT = (player._poopT || 0) + dt; if (player._poopT > 4) { player.poop++; player._poopT = 0; } }
    player.cumCd = Math.max(0, player.cumCd - dt);
    player.dildoCd = Math.max(0, player.dildoCd - dt);
    player.meleeCd = Math.max(0, player.meleeCd - dt);
    player.flash = Math.max(0, player.flash - dt);
    if (player.chimpWind > 0) { player.chimpWind -= dt; if (player.chimpWind <= 0) releaseChimp(); }

    // ---- attack inputs ----
    if (keys['1']) fireCumShot();
    if (pressed['2']) startChimp();
    if (keys['3'] && player.bladder > 0) { pissTick(dt); Sound.pissStart(); } else Sound.pissStop();
    if (pressed['4']) fireDildo();
    if (pressed[' ']) melee();
    Sound.engineUpdate(player.speed);

    // ---- spawn ----
    if (!G.bossActive && G.distance >= G.nextBoss) {
      spawnBoss();
      G.nextBoss += rnd(520, 680);
    }
    spawnTimer -= dt;
    const targetCount = 3 + Math.floor(G.distance / 400);
    if (spawnTimer <= 0 && enemies.filter(e => !e.dead).length < targetCount) {
      spawnEnemy();
      spawnTimer = rnd(0.8, 2.0);
    }

    // ---- enemies ----
    for (const e of enemies) {
      if (e.dead) { e.crash -= dt; continue; }
      const closing = player.speed - e.speed * (e.slow > 0 ? 0.4 : 1);
      e.z -= closing * dt * 0.16;
      e.wobble += dt * 3;
      e.x += Math.sin(e.wobble) * 0.15 * dt;
      e.x = clamp(e.x, -0.85, 0.85);
      if (e.slow > 0) e.slow -= dt;
      if (e.flash > 0) e.flash -= dt;

      // throw junk at player
      e.throwCd -= dt;
      if (e.throwCd <= 0 && e.z > 4 && e.z < 26) { enemyThrow(e); e.throwCd = rnd(2, 4); }

      // collision with player
      if (e.z < 1.6 && e.z > -1 && Math.abs(e.x - player.x) < (e.boss ? 0.4 : 0.28)) {
        hurtPlayer(e.boss ? 20 : 10);
        e.z += 4; e.x += Math.sign(e.x - player.x || 1) * 0.3;
        screenShake(5);
      }
      if (e.z < -2) { e.dead = true; if (e.boss) G.bossActive = false; } // slipped behind, gone
    }
    enemies = enemies.filter(e => !e.dead || e.crash > 0);

    // ---- player shots ----
    for (const s of shots) {
      s.z += s.vz * dt;
      s.x += (s.vx || 0) * dt;
      s.life -= dt;
      if (s.type === 'chimp') s.bob = Math.sin(s.z * 0.5) * 0.3;
      if (s.type === 'dildo') {
        s.spin += dt * 18;
        if (s.out && s.z >= s.maxZ) s.out = false;
        if (!s.out) { s.vz = -40; if (s.z <= 1) s.life = 0; }
      }
      // hit test
      if (s.type !== 'piss' || true) {
        for (const e of enemies) {
          if (e.dead) continue;
          if (Math.abs(e.z - s.z) < (s.splash ? 2.2 : 1.3) && Math.abs(e.x - s.x) < (s.splash ? 0.32 : 0.2)) {
            damageEnemy(e, s.dmg, s.type);
            burst(s.x, s.z, s.color, s.type === 'chimp' ? 12 : 5, s.splash ? 1.2 : 0.6);
            if (s.type === 'dildo') { e.x += Math.sign(e.x - s.x || 1) * 0.6; e.slow = 0.8; screenShake(4); }
            if (!s.stream && !(s.type === 'dildo')) s.life = 0;
            if (s.type === 'cum' || s.type === 'chimp') s.life = 0;
            break;
          }
        }
      }
    }
    shots = shots.filter(s => s.life > 0 && s.z < 60);

    // ---- hazards (enemy projectiles) ----
    for (const h of hazards) {
      h.z += h.vz * dt;
      h.x += h.vx * dt;
      h.life -= dt;
      if (h.z < 1.4 && h.z > -0.5 && Math.abs(h.x - player.x) < 0.22) {
        hurtPlayer(h.dmg); h.life = 0;
        burst(player.x, 1.2, '#6b6b6b', 6, 0.6);
      }
    }
    hazards = hazards.filter(h => h.life > 0 && h.z > -2);

    // ---- particles ----
    for (const p of particles) {
      p.z += p.vz * dt;
      p.wx += p.vx * dt * 0.15;
      p.vy += 6 * dt;
      p.y += p.vy * dt * 40;
      p.life -= dt;
    }
    particles = particles.filter(p => p.life > 0);

    for (const p of popups) { p.life -= dt; p.y -= 30 * dt; }
    popups = popups.filter(p => p.life > 0);

    G.shake *= Math.pow(0.001, dt);
    if (G.slowmo > 0) G.slowmo -= dt;

    if (player.hp <= 0) gameOver();

    for (const k in pressed) delete pressed[k];
  }

  function hurtPlayer(dmg) {
    player.hp = Math.max(0, player.hp - dmg);
    player.flash = 0.2;
    screenShake(4);
    Sound.hurt();
  }

  // ---- Rendering --------------------------------------------------------
  function draw() {
    ctx.save();
    if (G.shake > 0.3) ctx.translate(rnd(-G.shake, G.shake), rnd(-G.shake, G.shake));

    drawSky();
    drawRoad();

    // draw world objects sorted far -> near
    const world = [];
    for (const e of enemies) world.push({ z: e.z, kind: 'enemy', ref: e });
    for (const s of shots) world.push({ z: s.z, kind: 'shot', ref: s });
    for (const h of hazards) world.push({ z: h.z, kind: 'hazard', ref: h });
    for (const p of particles) world.push({ z: p.z, kind: 'particle', ref: p });
    world.sort((a, b) => b.z - a.z);
    for (const o of world) {
      if (o.kind === 'enemy') drawEnemy(o.ref);
      else if (o.kind === 'shot') drawShot(o.ref);
      else if (o.kind === 'hazard') drawHazard(o.ref);
      else drawParticle(o.ref);
    }

    drawPlayer();
    drawPopups();
    ctx.restore();

    drawHUD();
  }

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
    g.addColorStop(0, '#2a3a6b');
    g.addColorStop(1, '#e8946b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, HORIZON_Y + 2);
    // sun
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.arc(W * 0.5, HORIZON_Y - 10, 34, 0, 6.29);
    ctx.fill();
    // distant hills
    ctx.fillStyle = '#4a6b3a';
    ctx.beginPath();
    ctx.moveTo(0, HORIZON_Y);
    for (let x = 0; x <= W; x += 60) ctx.lineTo(x, HORIZON_Y - 18 - 14 * Math.sin(x * 0.01 + 1));
    ctx.lineTo(W, HORIZON_Y);
    ctx.fill();
  }

  function drawRoad() {
    // grass base
    ctx.fillStyle = '#5f8a34';
    ctx.fillRect(0, HORIZON_Y, W, H - HORIZON_Y);

    const step = 0.6;
    let z = 55;
    let prev = project(0, z);
    while (z > 0) {
      z -= step;
      const cur = project(0, z);
      const band = Math.floor((z + G.scroll) / 2.4) % 2 === 0;
      // grass stripes
      ctx.fillStyle = band ? '#5f8a34' : '#557d2e';
      ctx.fillRect(0, cur.y, W, prev.y - cur.y + 1);
      // road trapezoid slab
      ctx.fillStyle = band ? '#3a3a40' : '#33333a';
      ctx.beginPath();
      ctx.moveTo(W / 2 - prev.roadHalf, prev.y);
      ctx.lineTo(W / 2 + prev.roadHalf, prev.y);
      ctx.lineTo(W / 2 + cur.roadHalf, cur.y);
      ctx.lineTo(W / 2 - cur.roadHalf, cur.y);
      ctx.closePath();
      ctx.fill();
      // rumble edges
      ctx.fillStyle = band ? '#d23b2e' : '#eeeeee';
      const eW = 0.06;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(W / 2 + side * prev.roadHalf, prev.y);
        ctx.lineTo(W / 2 + side * prev.roadHalf * (1 - eW * 0.7), prev.y);
        ctx.lineTo(W / 2 + side * cur.roadHalf * (1 - eW * 0.7), cur.y);
        ctx.lineTo(W / 2 + side * cur.roadHalf, cur.y);
        ctx.closePath();
        ctx.fill();
      }
      // center dashes
      if (band) {
        ctx.fillStyle = '#f2d54a';
        ctx.beginPath();
        ctx.moveTo(W / 2 - prev.roadHalf * 0.03, prev.y);
        ctx.lineTo(W / 2 + prev.roadHalf * 0.03, prev.y);
        ctx.lineTo(W / 2 + cur.roadHalf * 0.03, cur.y);
        ctx.lineTo(W / 2 - cur.roadHalf * 0.03, cur.y);
        ctx.closePath();
        ctx.fill();
      }
      prev = cur;
    }
  }

  function drawBike(cx, cy, scale, color, lean, rider) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.rotate(lean * 0.25);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(0, 34, 34, 9, 0, 0, 6.29); ctx.fill();
    // wheels
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.ellipse(-16, 26, 9, 12, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(16, 26, 9, 12, 0, 0, 6.29); ctx.fill();
    // frame
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-18, 20); ctx.lineTo(18, 20); ctx.lineTo(12, 2); ctx.lineTo(-12, 2); ctx.closePath();
    ctx.fill();
    // rider body
    ctx.fillStyle = rider;
    ctx.beginPath(); ctx.roundRect(-11, -22, 22, 30, 8); ctx.fill();
    // arms
    ctx.strokeStyle = rider; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(-18, 8); ctx.moveTo(9, -8); ctx.lineTo(18, 8); ctx.stroke();
    // helmet
    ctx.fillStyle = '#e9e9e9';
    ctx.beginPath(); ctx.arc(0, -30, 11, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(0, -30, 11, 0.2, Math.PI - 0.2); ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    const p = project(player.x, 0);
    const flick = player.flash > 0 && Math.floor(G.t * 30) % 2 === 0;
    drawBike(p.x, PLAYER_Y, 1.05, flick ? '#ffffff' : '#d0231a', player.lean, '#1a1a22');
    // charging chimp glow
    if (player.chimpWind > 0) {
      ctx.fillStyle = 'rgba(122,74,28,0.7)';
      ctx.beginPath(); ctx.arc(p.x + 18, PLAYER_Y - 6, 6 + Math.sin(G.t * 30) * 2, 0, 6.29); ctx.fill();
    }
  }

  function drawEnemy(e) {
    const p = project(e.x, e.z);
    if (p.s <= 0.02) return;
    if (e.dead && e.crash > 0) {
      // crash tumble
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((1 - e.crash) * 8);
      ctx.scale(p.s, p.s);
      ctx.globalAlpha = clamp(e.crash, 0, 1);
      ctx.fillStyle = e.color;
      ctx.fillRect(-16, -16, 32, 32);
      ctx.restore();
      ctx.globalAlpha = 1;
      return;
    }
    const flick = e.flash > 0 && Math.floor(G.t * 40) % 2 === 0;
    const drawScale = p.s * (e.scale || 1);
    drawBike(p.x, p.y, drawScale, flick ? '#fff' : e.color, Math.sin(e.wobble) * 0.4, '#20202a');
    if (e.boss) {
      // crown
      ctx.fillStyle = '#ffe23b';
      const cy = p.y - 44 * drawScale, cw = 20 * drawScale;
      ctx.beginPath();
      ctx.moveTo(p.x - cw, cy);
      ctx.lineTo(p.x - cw, cy - 12 * drawScale);
      ctx.lineTo(p.x - cw * 0.5, cy - 4 * drawScale);
      ctx.lineTo(p.x, cy - 14 * drawScale);
      ctx.lineTo(p.x + cw * 0.5, cy - 4 * drawScale);
      ctx.lineTo(p.x + cw, cy - 12 * drawScale);
      ctx.lineTo(p.x + cw, cy);
      ctx.closePath();
      ctx.fill();
    }
    // health bar
    if (e.z < 30 && !e.boss) {
      const bw = 46 * p.s;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(p.x - bw / 2, p.y - 58 * p.s, bw, 6 * p.s + 2);
      ctx.fillStyle = e.hp > e.maxHp * 0.4 ? '#4ade4a' : '#e0402a';
      ctx.fillRect(p.x - bw / 2 + 1, p.y - 58 * p.s + 1, (bw - 2) * (e.hp / e.maxHp), 6 * p.s);
    }
  }

  function drawShot(s) {
    const zb = s.z + (s.bob || 0);
    const p = project(s.x, Math.max(zb, 0.1));
    if (p.s <= 0.02) return;
    const r = s.r * p.s;
    ctx.save();
    if (s.type === 'dildo') {
      ctx.translate(p.x, p.y - 20 * p.s);
      ctx.rotate(s.spin);
      ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.roundRect(-r * 0.5, -r * 1.4, r, r * 2.8, r * 0.5); ctx.fill();
      ctx.fillStyle = '#8e33a3';
      ctx.beginPath(); ctx.arc(0, -r * 1.4, r * 0.5, 0, 6.29); ctx.fill();
    } else {
      ctx.fillStyle = s.color;
      ctx.globalAlpha = s.type === 'piss' ? 0.85 : 1;
      ctx.beginPath(); ctx.arc(p.x, p.y - 18 * p.s, r, 0, 6.29); ctx.fill();
      if (s.type === 'chimp') { // little stink lines
        ctx.strokeStyle = 'rgba(120,80,40,0.7)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y - 18 * p.s, r + 3, 0, 6.29); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawHazard(h) {
    const p = project(h.x, Math.max(h.z, 0.1));
    const r = h.r * p.s;
    ctx.fillStyle = h.color;
    ctx.beginPath(); ctx.arc(p.x, p.y - 16 * p.s, r, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#444'; ctx.lineWidth = 1; ctx.stroke();
  }

  function drawParticle(p) {
    const pr = project(p.wx, Math.max(p.z, 0.1));
    const r = p.r * pr.s;
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(pr.x, pr.y + p.y * pr.s - 18 * pr.s, r, 0, 6.29); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawPopups() {
    ctx.textAlign = 'center';
    for (const p of popups) {
      ctx.globalAlpha = clamp(p.life / 0.9, 0, 1);
      ctx.font = `bold ${Math.max(12, p.size)}px "Trebuchet MS", sans-serif`;
      ctx.fillStyle = '#000';
      ctx.fillText(p.text, p.x + 2, p.y + 2);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  // ---- HUD --------------------------------------------------------------
  function bar(x, y, w, h, val, max, col, label) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = '#222';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w * clamp(val / max, 0, 1), h);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
    ctx.fillText(label, x + 4, y + h - 3);
  }

  function drawHUD() {
    // health
    bar(16, 16, 220, 20, player.hp, player.maxHp, player.hp > 30 ? '#e0402a' : '#ff2a2a', 'HP');
    // speed
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(player.speed * 1.6)} km/h`, W - 16, 26);
    ctx.fillText(`${Math.floor(G.distance)} m`, W - 16, 46);
    ctx.fillText(`SCORE ${Math.floor(G.score)}`, W - 16, 66);
    ctx.fillText(`KILLS ${G.kills}`, W - 16, 86);
    ctx.textAlign = 'left';

    // attack meters (bottom)
    const y = H - 30;
    bar(16, y, 120, 16, player.load, 100, '#e6e6dc', '1 CUM');
    bar(146, y, 120, 16, player.poop, player.poopMax, '#7a4a1c', `2 CHIMP ${player.poop}/${player.poopMax}`);
    bar(276, y, 120, 16, player.bladder, 100, '#e6c93a', '3 PISS');
    bar(406, y, 120, 16, (3.2 - player.dildoCd), 3.2, '#c05bd6', player.dildoCd > 0 ? '4 DILDO…' : '4 DILDO');

    // boss bar
    const boss = enemies.find(e => e.boss && !e.dead);
    if (boss) {
      const bw = W * 0.5, bx = (W - bw) / 2, by = 46;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(bx - 3, by - 3, bw + 6, 22);
      ctx.fillStyle = '#3a2a10';
      ctx.fillRect(bx, by, bw, 16);
      ctx.fillStyle = '#ffcf3b';
      ctx.fillRect(bx, by, bw * clamp(boss.hp / boss.maxHp, 0, 1), 16);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('☠ ' + boss.name + ' ☠', W / 2, by - 6);
      ctx.textAlign = 'left';
    }
  }

  // ---- Screen / loop management -----------------------------------------
  const titleEl = document.getElementById('title');
  const overEl = document.getElementById('gameover');
  const pauseEl = document.getElementById('pauseMsg');
  const finalScoreEl = document.getElementById('finalScore');

  function resetGame() {
    Object.assign(player, {
      x: 0, lean: 0, speed: 55, hp: 100, load: 100, poop: 3, bladder: 100,
      dildoCd: 0, meleeCd: 0, chimpWind: 0, cumCd: 0, flash: 0, _poopT: 0,
    });
    enemies = []; shots = []; hazards = []; particles = []; popups = [];
    spawnTimer = 0;
    G.t = 0; G.scroll = 0; G.distance = 0; G.score = 0; G.kills = 0; G.shake = 0; G.slowmo = 0;
    G.bossActive = false; G.nextBoss = 320;
  }

  function startGame() {
    Sound.init(); Sound.resume(); Sound.ui();
    resetGame();
    G.state = 'play';
    Sound.engineStart();
    titleEl.classList.add('hidden');
    overEl.classList.add('hidden');
    pauseEl.classList.add('hidden');
  }

  function gameOver() {
    G.state = 'over';
    Sound.pissStop(); Sound.engineStop();
    finalScoreEl.innerHTML = `Distance ${Math.floor(G.distance)} m &middot; ${G.kills} riders rashed &middot; Score ${Math.floor(G.score)}`;
    overEl.classList.remove('hidden');
  }

  function togglePause() {
    if (G.state === 'play') {
      G.state = 'pause'; pauseEl.classList.remove('hidden');
      Sound.pissStop(); Sound.engineStop();
    } else if (G.state === 'pause') {
      G.state = 'play'; pauseEl.classList.add('hidden');
      Sound.engineStart();
    }
  }

  document.getElementById('startBtn').addEventListener('click', startGame);
  document.getElementById('retryBtn').addEventListener('click', startGame);

  // ---- Touch controls ----
  (function setupTouch() {
    const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    const touchEl = document.getElementById('touch');
    if (!isTouch || !touchEl) return;
    touchEl.classList.remove('hidden');
    const setKey = (k, down, edge) => {
      if (k === 'p') { if (down) togglePause(); return; }
      if (down && !keys[k] && edge) pressed[k] = true;
      keys[k] = down;
    };
    touchEl.querySelectorAll('.tbtn').forEach((btn) => {
      const k = btn.getAttribute('data-key');
      const on = (e) => { e.preventDefault(); Sound.init(); Sound.resume(); setKey(k, true, true); };
      const off = (e) => { e.preventDefault(); setKey(k, false, false); };
      btn.addEventListener('touchstart', on, { passive: false });
      btn.addEventListener('touchend', off, { passive: false });
      btn.addEventListener('touchcancel', off, { passive: false });
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointerleave', off);
    });
  })();

  let last = performance.now();
  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    dt = Math.min(dt, 0.05);
    if (G.state === 'play') {
      const scaled = G.slowmo > 0 ? dt * 0.35 : dt;
      update(scaled);
      draw();
    } else if (G.state === 'pause' || G.state === 'over') {
      draw();
    } else {
      // idle title backdrop
      drawSky();
      drawRoad();
      G.scroll += dt * 12;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
