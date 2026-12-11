const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const W = 800, H = 500;

// scale canvas to fit the window, keeping 16:10
function fit() {
  const k = Math.min(window.innerWidth / W, window.innerHeight / H);
  cv.style.width = (W * k) + 'px';
  cv.style.height = (H * k) + 'px';
}
window.addEventListener('resize', fit); fit();

const keys = {};
let pointer = null;
window.addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'Space') e.preventDefault(); });
window.addEventListener('keyup', e => { keys[e.code] = false; });
function ppos(ev) {
  const rc = cv.getBoundingClientRect();
  const t = ev.touches ? (ev.touches[0] || ev.changedTouches[0]) : ev;
  return { x: (t.clientX - rc.left) * (W / rc.width), y: (t.clientY - rc.top) * (H / rc.height) };
}
cv.addEventListener('mousedown', e => { pointer = ppos(e); click(pointer); });
cv.addEventListener('mousemove', e => { if (pointer) pointer = ppos(e); });
window.addEventListener('mouseup', () => { pointer = null; });
cv.addEventListener('touchstart', e => { pointer = ppos(e); click(pointer); e.preventDefault(); }, { passive: false });
cv.addEventListener('touchmove', e => { pointer = ppos(e); e.preventDefault(); }, { passive: false });
cv.addEventListener('touchend', e => { pointer = null; e.preventDefault(); }, { passive: false });

// tiny sound engine, no audio files
let ac;
function beep(f, d, type, vol) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(vol || 0.06, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + d);
    o.connect(g); g.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + d);
  } catch (e) {}
}

const UPGRADES = [
  { n: 'Sharper Knives', d: '+30% damage', f: p => p.dmg *= 1.3 },
  { n: 'Quick Hands', d: '+25% fire rate', f: p => p.rate *= 0.8 },
  { n: 'Double Throw', d: '+1 knife per volley', f: p => p.count += 1 },
  { n: 'Running Shoes', d: '+15% move speed', f: p => p.speed *= 1.15 },
  { n: 'Big Apron', d: '+25 max HP and heal', f: p => { p.max += 25; p.hp = p.max; } },
  { n: 'Magnet Spoon', d: '+50% pickup range', f: p => p.magnet *= 1.5 },
  { n: 'Piercing Blades', d: 'Knives pass through +1 enemy', f: p => p.pierce += 1 },
  { n: 'Fast Knives', d: '+30% knife speed', f: p => p.kspeed *= 1.3 }
];

let P, enemies, shots, gems, parts, time, kills, state, choices, spawnT, shake, best;
best = +localStorage.getItem('hc_best') || 0;

function reset() {
  P = { x: W / 2, y: H / 2, r: 12, hp: 100, max: 100, speed: 2.4, dmg: 10, rate: 40, count: 1, pierce: 0, kspeed: 7, magnet: 70, cd: 0, xp: 0, need: 5, lvl: 1, hurt: 0 };
  enemies = []; shots = []; gems = []; parts = [];
  time = 0; kills = 0; spawnT = 0; shake = 0; choices = []; state = 'play';
}

function click(p) {
  if (state === 'dead') { reset(); return; }
  if (state === 'pick') {
    for (let i = 0; i < choices.length; i++) {
      const bx = 80 + i * 230;
      if (p.x > bx && p.x < bx + 210 && p.y > 160 && p.y < 360) { choose(i); return; }
    }
  }
}
window.addEventListener('keydown', e => {
  if (state === 'pick') {
    if (e.code === 'Digit1') choose(0);
    if (e.code === 'Digit2') choose(1);
    if (e.code === 'Digit3') choose(2);
  }
  if (state === 'dead' && e.code === 'Space') reset();
});

function choose(i) {
  if (!choices[i]) return;
  choices[i].f(P);
  state = 'play';
  beep(660, 0.15, 'triangle', 0.1);
}

function levelUp() {
  P.lvl++; P.xp -= P.need; P.need = Math.floor(P.need * 1.35 + 2);
  const pool = UPGRADES.slice(); choices = [];
  while (choices.length < 3) choices.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  state = 'pick';
  beep(880, 0.25, 'triangle', 0.1);
}

function spawn() {
  // enemies appear on a ring just outside the screen
  const a = Math.random() * 6.283, d = 460;
  const mins = time / 3600;
  const roll = Math.random();
  let t = { hp: 20 + mins * 10, sp: 0.8 + mins * 0.05, r: 11, c: '#8ecae6', dmg: 8, xp: 1 };
  if (roll > 0.85 && mins > 1) t = { hp: 70 + mins * 25, sp: 0.6 + mins * 0.03, r: 18, c: '#e63946', dmg: 15, xp: 4 };
  else if (roll > 0.65 && mins > 0.5) t = { hp: 12 + mins * 6, sp: 1.4 + mins * 0.06, r: 9, c: '#ffd166', dmg: 6, xp: 2 };
  enemies.push({ x: P.x + Math.cos(a) * d, y: P.y + Math.sin(a) * d, hp: t.hp, sp: t.sp, r: t.r, c: t.c, dmg: t.dmg, xp: t.xp, hit: 0 });
}

function burst(x, y, col, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, s = 1 + Math.random() * 3;
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 22, c: col });
  }
}

function step() {
  if (state !== 'play') return;
  time++;
  // movement: keyboard or pointer
  let dx = 0, dy = 0;
  if (keys.KeyA || keys.ArrowLeft) dx -= 1;
  if (keys.KeyD || keys.ArrowRight) dx += 1;
  if (keys.KeyW || keys.ArrowUp) dy -= 1;
  if (keys.KeyS || keys.ArrowDown) dy += 1;
  if (pointer) {
    const vx = pointer.x - P.x, vy = pointer.y - P.y, d = Math.hypot(vx, vy);
    if (d > 8) { dx = vx / d; dy = vy / d; }
  }
  const m = Math.hypot(dx, dy) || 1;
  P.x = Math.max(P.r, Math.min(W - P.r, P.x + dx / m * P.speed * (dx || dy ? 1 : 0)));
  P.y = Math.max(P.r, Math.min(H - P.r, P.y + dy / m * P.speed * (dx || dy ? 1 : 0)));
  if (P.hurt > 0) P.hurt--;

  // spawning ramps up with time
  spawnT--;
  if (spawnT <= 0) {
    spawn();
    spawnT = Math.max(6, 40 - time / 120);
    if (time > 1800 && Math.random() < 0.3) spawn();
  }

  // auto-fire at the nearest enemy
  P.cd--;
  if (P.cd <= 0 && enemies.length) {
    let near = null, nd = 1e9;
    for (const e of enemies) { const d = Math.hypot(e.x - P.x, e.y - P.y); if (d < nd) { nd = d; near = e; } }
    if (near && nd < 420) {
      const base = Math.atan2(near.y - P.y, near.x - P.x);
      for (let i = 0; i < P.count; i++) {
        const off = (i - (P.count - 1) / 2) * 0.18;
        shots.push({ x: P.x, y: P.y, vx: Math.cos(base + off) * P.kspeed, vy: Math.sin(base + off) * P.kspeed, l: 70, pierce: P.pierce, hitSet: [] });
      }
      P.cd = P.rate;
      beep(520 + Math.random() * 60, 0.04, 'square', 0.03);
    }
  }

  // shots
  for (const s of shots) {
    s.x += s.vx; s.y += s.vy; s.l--;
    for (const e of enemies) {
      if (e.hp <= 0 || s.hitSet.includes(e)) continue;
      if (Math.hypot(e.x - s.x, e.y - s.y) < e.r + 5) {
        e.hp -= P.dmg; e.hit = 6; s.hitSet.push(e);
        burst(s.x, s.y, '#ffffff', 3);
        if (s.pierce-- <= 0) { s.l = 0; break; }
      }
    }
  }
  shots = shots.filter(s => s.l > 0);

  // enemies chase the player
  for (const e of enemies) {
    const vx = P.x - e.x, vy = P.y - e.y, d = Math.hypot(vx, vy) || 1;
    e.x += vx / d * e.sp; e.y += vy / d * e.sp;
    if (e.hit > 0) e.hit--;
    if (d < e.r + P.r && P.hurt === 0) {
      P.hp -= e.dmg; P.hurt = 30; shake = 8;
      beep(140, 0.15, 'sawtooth', 0.1);
      if (P.hp <= 0) {
        state = 'dead';
        if (time > best) { best = time; localStorage.setItem('hc_best', best); }
        beep(90, 0.6, 'sawtooth', 0.12);
      }
    }
  }
  // separate overlapping enemies slightly so they form a swarm, not a stack
  for (let i = 0; i < enemies.length; i++) {
    for (let j = i + 1; j < enemies.length; j++) {
      const a = enemies[i], b = enemies[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
      if (d < min && d > 0.01) { const o = (min - d) / 2; a.x -= dx / d * o * 0.3; a.y -= dy / d * o * 0.3; b.x += dx / d * o * 0.3; b.y += dy / d * o * 0.3; }
    }
  }
  // deaths drop XP gems
  for (const e of enemies) {
    if (e.hp <= 0) { gems.push({ x: e.x, y: e.y, v: e.xp }); kills++; burst(e.x, e.y, e.c, 8); }
  }
  enemies = enemies.filter(e => e.hp > 0);

  // gems fly to the player when close
  for (const g of gems) {
    const vx = P.x - g.x, vy = P.y - g.y, d = Math.hypot(vx, vy) || 1;
    if (d < P.magnet) { g.x += vx / d * 4.5; g.y += vy / d * 4.5; }
    if (d < P.r + 6) { P.xp += g.v; g.v = 0; beep(900, 0.04, 'sine', 0.04); }
  }
  gems = gems.filter(g => g.v > 0);
  if (P.xp >= P.need) levelUp();

  for (const p of parts) { p.x += p.vx; p.y += p.vy; p.l--; }
  parts = parts.filter(p => p.l > 0);
  if (shake > 0) shake *= 0.85;
}

function clock(t) {
  const s = Math.floor(t / 60);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function draw() {
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (shake > 0.3) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  ctx.fillStyle = '#1d2b1f'; ctx.fillRect(0, 0, W, H);
  // faint grid so movement is visible
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  for (let x = 0; x < W; x += 50) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 50) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // gems
  ctx.fillStyle = '#4cc9f0';
  for (const g of gems) { ctx.beginPath(); ctx.arc(g.x, g.y, 4, 0, 6.283); ctx.fill(); }
  // enemies
  for (const e of enemies) {
    ctx.fillStyle = e.hit > 0 ? '#ffffff' : e.c;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#000'; ctx.fillRect(e.x - 4, e.y - 3, 3, 3); ctx.fillRect(e.x + 2, e.y - 3, 3, 3);
  }
  // knives
  ctx.fillStyle = '#f1faee';
  for (const s of shots) { ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, 6.283); ctx.fill(); }
  // player (flashes when hurt)
  if (!(P.hurt > 0 && Math.floor(P.hurt / 3) % 2)) {
    ctx.fillStyle = '#f4a261'; ctx.beginPath(); ctx.arc(P.x, P.y, P.r, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(P.x - 8, P.y - 20, 16, 8); // chef hat
    ctx.fillRect(P.x - 5, P.y - 24, 10, 6);
  }
  for (const p of parts) { ctx.globalAlpha = p.l / 22; ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, 3, 3); }
  ctx.globalAlpha = 1;
  // HUD: health bar, xp bar, time, kills
  ctx.fillStyle = '#000'; ctx.fillRect(10, 10, 204, 16);
  ctx.fillStyle = '#e63946'; ctx.fillRect(12, 12, 200 * Math.max(0, P.hp) / P.max, 12);
  ctx.fillStyle = '#000'; ctx.fillRect(10, 30, 204, 10);
  ctx.fillStyle = '#4cc9f0'; ctx.fillRect(12, 32, 200 * P.xp / P.need, 6);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('Lv ' + P.lvl, 222, 24);
  ctx.textAlign = 'center'; ctx.font = 'bold 24px sans-serif';
  ctx.fillText(clock(time), W / 2, 30);
  ctx.textAlign = 'right'; ctx.font = '16px sans-serif';
  ctx.fillText('Kills ' + kills, W - 12, 24);
  ctx.fillText('Best ' + clock(best), W - 12, 46);

  if (state === 'pick') {
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 34px sans-serif';
    ctx.fillText('Level Up! Pick one', W / 2, 110);
    for (let i = 0; i < choices.length; i++) {
      const bx = 80 + i * 230;
      ctx.fillStyle = '#264653'; ctx.fillRect(bx, 160, 210, 200);
      ctx.strokeStyle = '#2a9d8f'; ctx.lineWidth = 3; ctx.strokeRect(bx, 160, 210, 200);
      ctx.fillStyle = '#ffd166'; ctx.font = 'bold 22px sans-serif';
      ctx.fillText(choices[i].n, bx + 105, 215);
      ctx.fillStyle = '#fff'; ctx.font = '16px sans-serif';
      ctx.fillText(choices[i].d, bx + 105, 265);
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillText('Press ' + (i + 1), bx + 105, 335);
    }
  }
  if (state === 'dead') {
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.font = 'bold 44px sans-serif'; ctx.fillText('The Kitchen Fell!', W / 2, 190);
    ctx.font = '24px sans-serif';
    ctx.fillText('Survived ' + clock(time) + '  |  Kills ' + kills + '  |  Level ' + P.lvl, W / 2, 245);
    ctx.fillText('Tap or press Space to try again', W / 2, 300);
  }
  ctx.restore();
}

let last = 0, acc = 0;
function loop(ts) {
  acc += Math.min(50, ts - last); last = ts;
  while (acc >= 16.67) { step(); acc -= 16.67; }
  draw();
  requestAnimationFrame(loop);
}
reset();
requestAnimationFrame(loop);
