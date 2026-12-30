(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = 960, H = 540, TAU = Math.PI * 2;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const levels = {
    1: {
      title: 'THE FIRST IMPRESSION', subtitle: 'Aperture calibration · no resin activity', duration: 100,
      targets: [
        { name: 'Moth', kind: 'moth', ideal: 34, x: 292, y: 306, mirror: null },
        { name: 'Fern', kind: 'fern', ideal: 44, x: 668, y: 306, mirror: null }
      ], nodes: 2, hints: true
    },
    2: {
      title: 'THE RESIN FINALE', subtitle: 'Align three mirrors · watch for hardening drips', duration: 105,
      targets: [
        { name: 'Moth', kind: 'moth', ideal: 32, x: 245, y: 306, mirror: 0, angle: 45 },
        { name: 'Fern', kind: 'fern', ideal: 42, x: 480, y: 306, mirror: 1, angle: 90 },
        { name: 'Trilobite', kind: 'trilo', ideal: 36, x: 715, y: 306, mirror: 2, angle: 135 }
      ], nodes: 3, hints: false
    }
  };
  let state, lastTime = 0, rafStarted = false, held = new Set(), pointer = { x: 0, y: 0, inside: false }, audio = null;

  function fresh(level) {
    const cfg = levels[level];
    state = {
      screen: 'title', level, score: 0, captured: new Set(), selected: 0,
      radius: cfg.targets.map(t => t.ideal + 13), blades: cfg.targets.map(() => cfg.targets[0].ideal + 13),
      mirrors: cfg.targets.map(() => 0), elapsed: 0, remaining: cfg.duration,
      message: '', messageType: '', messageUntil: 0, introHint: cfg.hints,
      hintGone: false, hazardTime: 0, flash: 0, celebration: 0, mute: false,
      buttons: [], stars: Array.from({ length: 48 }, (_, i) => ({ x: (i * 137 + 31) % W, y: 105 + (i * 71) % 375, r: .4 + (i % 4) * .3, p: i * 1.7 }))
    };
  }
  fresh(1);
  function ensureAudio() {
    if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { audio = null; } }
    if (audio && audio.state === 'suspended') audio.resume();
  }
  function tone(freq, duration, type = 'sine', volume = .045, endFreq = freq) {
    if (state.mute) return; ensureAudio(); if (!audio) return;
    const o = audio.createOscillator(), g = audio.createGain(), now = audio.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, now); o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    g.gain.setValueAtTime(volume, now); g.gain.exponentialRampToValueAtTime(.001, now + duration);
    o.connect(g); g.connect(audio.destination); o.start(now); o.stop(now + duration);
  }
  const sound = { tap: () => tone(420, .09, 'triangle'), warning: () => tone(190, .22, 'sawtooth', .035, 130), win: () => { tone(520, .2, 'sine'); setTimeout(() => tone(780, .32, 'sine'), 140); }, bad: () => tone(145, .16, 'triangle', .035, 90) };
  function say(text, type = 'info', secs = 1.5) { state.message = text; state.messageType = type; state.messageUntil = state.elapsed + secs; }
  function target() { return levels[state.level].targets[state.selected]; }
  function capturedAll() { return state.captured.size === levels[state.level].targets.length; }
  function centerText(text, x, y, size, color, font = 'Manrope') { ctx.font = `700 ${size}px ${font}`; ctx.textAlign = 'center'; ctx.fillStyle = color; ctx.fillText(text, x, y); }
  function rounded(x, y, w, h, r, fill, stroke) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); } }
  function button(label, x, y, w, action, secondary = false) {
    const h = 42, hot = pointer.inside && pointer.x >= x && pointer.x <= x + w && pointer.y >= y && pointer.y <= y + h;
    rounded(x, y, w, h, 8, secondary ? (hot ? '#3b2a1e' : '#271c15') : (hot ? '#ffbd56' : '#ef9c36'), secondary ? '#89623d' : '#ffc76a');
    centerText(label, x + w / 2, y + 27, 13, secondary ? '#f5d9ae' : '#28170a');
    state.buttons.push({ x, y, w, h, action });
  }
  function startLevel(n) { fresh(n); state.screen = 'play'; say(n === 1 ? 'Select the left aperture node to begin.' : 'Set each mirror, then capture during a safe window.', 'good', 3); }
  function reset() { const n = state.level; startLevel(n); }
  function next() { startLevel(2); }
  function playAgain() { startLevel(1); }
  function win() { state.screen = 'win'; state.celebration = 1; sound.win(); }
  function lose(why) { state.screen = 'loss'; state.lossReason = why; sound.bad(); }
  function inActiveHazard(t) {
    if (state.level !== 2 || hazardPhase() !== 'active') return false;
    const hx = hazardX();
    const aperture = { left: t.x - 60, right: t.x + 60, top: t.y - 60, bottom: t.y + 60 };
    for (let k = 0; k < 3; k++) {
      const x = hx + k * 34 - 34, y = 299 + Math.sin(state.hazardTime * 2 + k) * 14;
      const drip = { left: x - 9, right: x + 9, top: y - 33, bottom: y + 26 };
      if (drip.left < aperture.right && drip.right > aperture.left && drip.top < aperture.bottom && drip.bottom > aperture.top) return true;
    }
    return false;
  }
  function hazardPhase() {
    const q = state.hazardTime % 20;
    if (q < 8) return 'safe';
    if (q < 11) return 'warning';
    if (q < 15) return 'active';
    return 'recovery';
  }
  function hazardX() { return 210 + (state.hazardTime * 76) % 545; }
  function adjust(delta) {
    if (state.screen !== 'play') return;
    const i = state.selected, old = state.radius[i]; state.radius[i] = clamp(old + delta, 20, 60);
    if (old !== state.radius[i]) { if (!state.mute && Math.abs(state.radius[i] - old) >= 2) sound.tap(); }
  }
  function toggleMirror(i) {
    if (state.screen !== 'play' || state.level !== 2 || i < 0 || i > 2) return;
    state.mirrors[i] = (state.mirrors[i] + 45) % 360; state.hintGone = true; sound.tap();
    say(`Mirror ${i + 1} rotated to ${state.mirrors[i]}°`, 'good', 1.1);
  }
  function capture() {
    if (state.screen !== 'play') return;
    const t = target(), i = state.selected;
    if (state.captured.has(i)) { say(`${t.name} is already recorded. Choose another aperture.`, 'info'); return; }
    if (inActiveHazard(t)) { say('Resin drip crossing the aperture! Wait for the recovery window.', 'bad', 1.6); sound.warning(); return; }
    if (state.level === 2 && state.mirrors[i] !== t.angle) { say(`Mirror ${i + 1} is at ${state.mirrors[i]}°. Align it to ${t.angle}° first.`, 'bad', 1.7); sound.bad(); return; }
    const diff = Math.abs(state.radius[i] - t.ideal);
    if (diff > 5) { say(diff <= 10 ? 'Close, but the silhouette edge is still soft. Refine the iris.' : 'Out of focus. Adjust the iris radius and try again.', 'bad', 1.5); sound.bad(); return; }
    const pts = Math.max(500, Math.round(1000 - diff * 75));
    state.hintGone = true; state.score += pts; state.captured.add(i); state.flash = 1; sound.win();
    say(`${t.name} captured · ${pts} points · edge ${diff === 0 ? 'razor sharp' : 'sharp'}`, 'good', 2.2);
    if (capturedAll()) win();
    else { const nextIndex = levels[state.level].targets.findIndex((_, n) => !state.captured.has(n)); state.selected = nextIndex; }
  }
  function clickAction(x, y) {
    if (x > 884 && y < 53) { state.mute = !state.mute; if (!state.mute) sound.tap(); return; }
    for (const b of state.buttons) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { b.action(); return; }
    if (state.screen !== 'play') return;
    if (y > 204 && y < 414) {
      const cfg = levels[state.level];
      for (let i = 0; i < cfg.targets.length; i++) { const t = cfg.targets[i]; if ((x - t.x) ** 2 + (y - t.y) ** 2 < 65 ** 2) { if (state.selected === i) capture(); else { state.selected = i; sound.tap(); } return; } }
      if (state.level === 2) for (let i = 0; i < 3; i++) if (x > 170 + i * 230 && x < 250 + i * 230 && y > 426 && y < 475) { toggleMirror(i); return; }
      if (x < 130) adjust(-2); if (x > 830) adjust(2);
    }
    if (y > 417 && y < 486 && state.level === 2) {
      for (let i = 0; i < 3; i++) if (Math.abs(x - levels[2].targets[i].x) < 42) toggleMirror(i);
    }
  }
  function pointerPos(e) {
    const r = canvas.getBoundingClientRect(); pointer.x = (e.clientX - r.left) * W / r.width; pointer.y = (e.clientY - r.top) * H / r.height; pointer.inside = true;
  }
  canvas.addEventListener('pointermove', pointerPos);
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; });
  canvas.addEventListener('pointerdown', e => { e.preventDefault(); pointerPos(e); clickAction(pointer.x, pointer.y); });
  canvas.addEventListener('wheel', e => { e.preventDefault(); pointerPos(e); adjust(e.deltaY > 0 ? 1 : -1); }, { passive: false });
  window.addEventListener('keydown', e => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Enter'].includes(e.key)) e.preventDefault();
    held.add(e.key.toLowerCase());
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'r') reset(); else if (k === 'm') state.mute = !state.mute;
    else if (k === ' ' || k === 'enter') { if (state.screen === 'title') startLevel(1); else if (state.screen === 'play') capture(); }
    else if (k === '1' || k === '2' || k === '3') { const idx = Number(k) - 1; if (idx < levels[state.level].targets.length) state.selected = idx; }
    else if (k === 'a' || k === 'arrowleft' || k === 'arrowdown') adjust(-2);
    else if (k === 'd' || k === 'arrowright' || k === 'arrowup') adjust(2);
    else if (k === 'q' || k === 'e') toggleMirror(state.selected);
  });
  window.addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());

  function cave() {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#28170f'); g.addColorStop(.48, '#20130e'); g.addColorStop(1, '#100d0b'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Layered fossil walls and warm mineral seams.
    ctx.fillStyle = '#352016'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(235, 0); ctx.quadraticCurveTo(185, 78, 205, 142); ctx.quadraticCurveTo(115, 104, 0, 168); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(730, 0); ctx.quadraticCurveTo(780, 74, 753, 145); ctx.quadraticCurveTo(855, 103, W, 171); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2a1a12'; ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, 440); ctx.quadraticCurveTo(180, 405, 300, 450); ctx.quadraticCurveTo(500, 485, 660, 439); ctx.quadraticCurveTo(817, 400, W, 448); ctx.lineTo(W, H); ctx.fill();
    for (let i = 0; i < 7; i++) { ctx.strokeStyle = `rgba(209,128,47,${.07 + i * .008})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(36 + i * 21, 8); ctx.bezierCurveTo(88 + i * 9, 61, 24 + i * 24, 108, 91 + i * 18, 163); ctx.stroke(); }
    ctx.strokeStyle = '#774626'; ctx.lineWidth = 1; ctx.globalAlpha = .45;
    for (let i = 0; i < 9; i++) { const x = 32 + i * 111; ctx.beginPath(); ctx.ellipse(x, 82 + (i % 3) * 23, 18, 8, -.4, 0, TAU); ctx.stroke(); }
    ctx.globalAlpha = 1;
    state.stars.forEach(s => { const a = reducedMotion ? .23 : .16 + (Math.sin(state.elapsed * 1.5 + s.p) + 1) * .16; ctx.fillStyle = `rgba(255,190,94,${a})`; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill(); });
    // Central fossil arch.
    ctx.strokeStyle = '#58351f'; ctx.lineWidth = 8; ctx.beginPath(); ctx.ellipse(480, 316, 412, 199, 0, Math.PI, TAU); ctx.stroke();
    ctx.strokeStyle = '#b17638'; ctx.lineWidth = 1; ctx.globalAlpha = .55; ctx.beginPath(); ctx.ellipse(480, 316, 400, 190, 0, Math.PI, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  }
  function hud() {
    rounded(14, 12, 932, 73, 9, 'rgba(17,12,9,.82)', 'rgba(198,137,66,.36)');
    ctx.textAlign = 'left'; ctx.fillStyle = '#eaa84e'; ctx.font = '500 9px DM Mono,monospace'; ctx.fillText(`G1567  /  LEVEL 0${state.level}`, 30, 31);
    ctx.fillStyle = '#f5e2bf'; ctx.font = '700 15px Manrope'; ctx.fillText(levels[state.level].title, 30, 54);
    ctx.fillStyle = '#b89b75'; ctx.font = '10px Manrope'; ctx.fillText(levels[state.level].subtitle, 30, 72);
    const remaining = Math.max(0, state.remaining), barX = 458, barY = 30, barW = 215;
    ctx.fillStyle = '#997550'; ctx.font = '10px DM Mono,monospace'; ctx.fillText('LUMEN RESERVE', barX, 28);
    rounded(barX, 36, barW, 8, 4, '#33241a'); rounded(barX, 36, barW * remaining / levels[state.level].duration, 8, 4, remaining < 20 ? '#e46745' : '#efa83f');
    ctx.fillStyle = '#eed5ad'; ctx.font = '11px DM Mono,monospace'; ctx.fillText(`${Math.ceil(remaining)}s`, barX, 62);
    ctx.fillStyle = '#b89b75'; ctx.fillText(`SCORE  ${String(state.score).padStart(4, '0')}`, 574, 62);
    ctx.fillText(`OUTLINES  ${state.captured.size}/${levels[state.level].targets.length}`, 720, 34);
    rounded(887, 22, 42, 32, 7, '#302117', '#775232'); centerText(state.mute ? '×' : '♫', 908, 44, 17, '#f3bb68');
  }
  function shape(kind, x, y, scale, color, glow = false) {
    ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 2.2;
    if (glow) { ctx.shadowColor = '#ffc260'; ctx.shadowBlur = 15; }
    if (kind === 'moth') {
      ctx.beginPath(); ctx.ellipse(-14, -5, 14, 18, -.55, 0, TAU); ctx.ellipse(14, -5, 14, 18, .55, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 1, 3.4, 22, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-2, -18); ctx.quadraticCurveTo(-12, -29, -13, -34); ctx.moveTo(2, -18); ctx.quadraticCurveTo(12, -29, 13, -34); ctx.stroke();
      ctx.globalAlpha = .38; ctx.beginPath(); ctx.ellipse(-16, -6, 6, 9, -.5, 0, TAU); ctx.ellipse(16, -6, 6, 9, .5, 0, TAU); ctx.fill();
    } else if (kind === 'fern') {
      ctx.beginPath(); ctx.moveTo(0, 30); ctx.quadraticCurveTo(-3, 0, 1, -27); ctx.stroke();
      for (let j = 0; j < 6; j++) { const yy = 19 - j * 8, len = 7 + j * 1.1, side = j % 2 ? 1 : -1; ctx.beginPath(); ctx.moveTo(0, yy); ctx.quadraticCurveTo(side * len * .5, yy - 4, side * len, yy - 9); ctx.quadraticCurveTo(side * len * .55, yy - 2, 0, yy); ctx.fill(); }
      ctx.beginPath(); ctx.ellipse(0, -28, 4, 6, 0, 0, TAU); ctx.fill();
    } else {
      ctx.beginPath(); ctx.ellipse(0, 1, 25, 17, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-21, -9); for (let i = 0; i <= 8; i++) { const a = Math.PI + i * Math.PI / 8; ctx.lineTo(Math.cos(a) * 25, Math.sin(a) * 16); } ctx.closePath(); ctx.fill();
      ctx.strokeStyle = color; for (let x0 = -18; x0 <= 18; x0 += 9) { ctx.beginPath(); ctx.moveTo(x0, 1); ctx.lineTo(x0 * .8, 14); ctx.stroke(); }
      ctx.fillStyle = '#17100c'; for (let x0 = -14; x0 <= 14; x0 += 9) { ctx.beginPath(); ctx.arc(x0, -5, 2, 0, TAU); ctx.fill(); }
    }
    ctx.restore();
  }
  function iris(t, i) {
    const selected = i === state.selected, r = state.blades[i] + 27, phase = reducedMotion ? 0 : state.elapsed * .45;
    ctx.save(); ctx.translate(t.x, t.y);
    const grd = ctx.createRadialGradient(0, 0, 8, 0, 0, 100); grd.addColorStop(0, selected ? 'rgba(255,178,67,.17)' : 'rgba(255,165,54,.09)'); grd.addColorStop(1, 'rgba(255,153,42,0)'); ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(0, 0, 100, 0, TAU); ctx.fill();
    ctx.strokeStyle = selected ? '#f6b451' : '#89603a'; ctx.lineWidth = selected ? 2 : 1; ctx.setLineDash(selected ? [] : [3, 5]); ctx.beginPath(); ctx.arc(0, 0, 60, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(252,198,116,.48)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    for (let b = 0; b < 8; b++) {
      const a = b * TAU / 8 + phase, inner = state.blades[i], outer = 59;
      ctx.save(); ctx.rotate(a); ctx.fillStyle = selected ? '#9b6230' : '#67452b'; ctx.strokeStyle = selected ? '#dc9948' : '#9d7146'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(inner, -5); ctx.quadraticCurveTo((inner + outer) / 2, -10, outer, -4); ctx.lineTo(outer, 4); ctx.quadraticCurveTo((inner + outer) / 2, 10, inner, 5); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    ctx.strokeStyle = selected ? '#ffd784' : '#a67a4b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke();
    ctx.restore();
    if (state.captured.has(i)) { ctx.globalAlpha = .75; shape(t.kind, t.x, t.y, 1, '#eeb35c', true); ctx.globalAlpha = 1; }
    else { ctx.globalAlpha = selected ? .95 : .68; shape(t.kind, t.x, t.y, 1, '#f2c272', selected); ctx.globalAlpha = 1; }
    ctx.textAlign = 'center'; ctx.font = '10px DM Mono,monospace'; ctx.fillStyle = selected ? '#f8d39a' : '#ad8c63'; ctx.fillText(`${String(i + 1).padStart(2, '0')} · ${t.name.toUpperCase()}`, t.x, t.y + 79);
    if (state.captured.has(i)) { ctx.fillStyle = '#9ce1aa'; ctx.fillText('✓ RECORDED', t.x, t.y + 94); }
    else if (selected) { ctx.fillStyle = '#d9b782'; ctx.fillText(`IRIS  ${Math.round(state.radius[i])}  /  ${t.ideal}`, t.x, t.y + 94); }
    if (state.level === 2 && !state.captured.has(i)) {
      const aligned = state.mirrors[i] === t.angle; ctx.fillStyle = aligned ? '#9ce1aa' : '#dc9661'; ctx.fillText(`MIRROR ${state.mirrors[i]}°  ${aligned ? 'ALIGNED' : `→ ${t.angle}°`}`, t.x, t.y + 108);
    }
  }
  function mirrorPanel(t, i) {
    if (state.level !== 2) return;
    const x = t.x, y = 448, a = state.mirrors[i] * Math.PI / 180;
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = '#c78b45'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(30, 0); ctx.stroke();
    ctx.save(); ctx.rotate(a); rounded(-22, -5, 44, 10, 2, '#a9c0b1', '#e0e5c8'); ctx.restore();
    ctx.fillStyle = '#7e5b36'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
    ctx.font = '9px DM Mono,monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#d4ad76'; ctx.fillText(`SWITCH ${i + 1}  ·  ${state.mirrors[i]}°`, 0, 23); ctx.restore();
  }
  function hazards() {
    if (state.level !== 2) return;
    const phase = hazardPhase(), x = hazardX();
    if (phase === 'warning') {
      ctx.fillStyle = 'rgba(237,91,48,.12)'; ctx.fillRect(120, 255, 720, 110);
      ctx.strokeStyle = '#ef714c'; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(x, 244); ctx.lineTo(x, 380); ctx.stroke(); ctx.setLineDash([]);
    }
    if (phase === 'active') {
      ctx.shadowColor = '#ff743d'; ctx.shadowBlur = 17; ctx.fillStyle = '#e27d34';
      for (let k = 0; k < 3; k++) { const dx = x + k * 34 - 34; const yy = 299 + Math.sin(state.hazardTime * 2 + k) * 14; ctx.beginPath(); ctx.moveTo(dx - 9, yy - 28); ctx.quadraticCurveTo(dx, yy - 33, dx + 9, yy - 28); ctx.lineTo(dx + 5, yy + 13); ctx.quadraticCurveTo(dx, yy + 26, dx - 5, yy + 13); ctx.closePath(); ctx.fill(); }
      ctx.shadowBlur = 0;
    }
    const label = phase === 'safe' ? 'DRIPS QUIET · SAFE WINDOW' : phase === 'warning' ? 'WARNING · RESIN FALL INCOMING' : phase === 'active' ? 'ACTIVE DRIPS · KEEP CLEAR' : 'RECOVERY WINDOW · SAFE';
    const color = phase === 'active' || phase === 'warning' ? '#f08a62' : '#9dd2a3';
    ctx.textAlign = 'center'; ctx.font = '9px DM Mono,monospace'; ctx.fillStyle = color; ctx.fillText(label, 480, 477);
    const p = phase === 'safe' ? 8 - state.hazardTime % 20 : phase === 'warning' ? 11 - state.hazardTime % 20 : phase === 'active' ? 15 - state.hazardTime % 20 : 20 - state.hazardTime % 20;
    ctx.fillStyle = '#503323'; rounded(383, 484, 194, 3, 2, '#38271c'); rounded(383, 484, 194 * clamp(1 - p / (phase === 'safe' ? 8 : phase === 'warning' ? 3 : phase === 'active' ? 4 : 5), 0, 1), 3, 2, color);
  }
  function playScene() {
    cave(); hud(); const cfg = levels[state.level];
    // A quiet instruction rail makes every action discoverable.
    rounded(20, 104, 920, 30, 7, 'rgba(16,11,8,.72)', 'rgba(164,112,56,.22)');
    ctx.textAlign = 'left'; ctx.font = '10px Manrope'; ctx.fillStyle = '#d7bd94';
    ctx.fillText(state.level === 1 ? 'SELECT A NODE  →  TUNE IRIS WITH ← →  →  PRESS SPACE WHEN THE EDGE IS SHARP' : 'SELECT NODE · SET IRIS · CLICK MIRROR SWITCH (45° PER PRESS) · CAPTURE IN A SAFE WINDOW', 34, 123);
    if (state.level === 1 && state.introHint && !state.hintGone) {
      rounded(357, 151, 246, 29, 7, 'rgba(234,162,67,.14)', 'rgba(245,181,85,.55)'); centerText('FIRST: choose either glowing node', 480, 170, 10, '#f3ca89');
    }
    cfg.targets.forEach((t, i) => { iris(t, i); mirrorPanel(t, i); }); hazards();
    // Live objective and feedback strip.
    rounded(21, 500, 918, 26, 6, 'rgba(14,10,8,.86)', 'rgba(161,112,60,.25)');
    ctx.textAlign = 'left'; ctx.font = '10px Manrope'; ctx.fillStyle = '#ead4af';
    const pending = cfg.targets.filter((_, i) => !state.captured.has(i)).map(t => t.name).join(' + ') || 'All outlines recorded';
    ctx.fillText(`OBJECTIVE  ${pending}  ·  Focus within ±5 radius`, 34, 517);
    if (state.message && state.elapsed < state.messageUntil) { ctx.textAlign = 'right'; ctx.fillStyle = state.messageType === 'bad' ? '#ff9c76' : state.messageType === 'good' ? '#aee5b3' : '#f0cf91'; ctx.font = '10px Manrope'; ctx.fillText(state.message, 925, 517); }
  }
  function overlay(title, subtitle, kind) {
    cave(); hud(); ctx.fillStyle = 'rgba(9,7,6,.72)'; ctx.fillRect(0, 0, W, H);
    rounded(237, 128, 486, 300, 16, 'rgba(35,23,15,.97)', '#b1793d');
    ctx.textAlign = 'center'; ctx.fillStyle = '#f2b650'; ctx.font = '500 10px DM Mono,monospace'; ctx.fillText(kind === 'title' ? 'LUMEN ARCHIVE  /  FIELD EXPERIMENT' : kind === 'win' ? 'SPECIMEN PLATE COMPLETE' : 'LIGHT RESERVE EXHAUSTED', 480, 177);
    centerText(title, 480, 220, 30, '#fff0d1');
    ctx.fillStyle = '#cdb38d'; ctx.font = '13px Manrope'; ctx.fillText(subtitle, 480, 251);
    if (kind === 'title') {
      ctx.font = '12px Manrope'; ctx.fillStyle = '#d8c09b';
      ctx.fillText('Tune the iris until each fossil edge resolves into a crisp outline.', 480, 292);
      ctx.fillText('Level 2 adds switchable mirrors, moving resin, and a fading light reserve.', 480, 314);
      button('Begin study', 393, 350, 174, () => startLevel(1));
    } else if (kind === 'win') {
      ctx.font = '12px Manrope'; ctx.fillStyle = '#d8c09b'; ctx.fillText(`${state.captured.size} outlines catalogued  ·  final score ${state.score}`, 480, 287);
      if (state.level === 1) { button('Retry level', 287, 344, 130, reset, true); button('Next · Level 2', 436, 344, 190, next); }
      else { button('Retry level', 325, 344, 130, reset, true); button('Play again', 475, 344, 160, playAgain); }
    } else {
      ctx.font = '12px Manrope'; ctx.fillStyle = '#e2c29b'; ctx.fillText(state.lossReason || 'The last amber glow has faded before the plate was complete.', 480, 284);
      ctx.fillText(`${state.captured.size} of ${levels[state.level].targets.length} outlines secured  ·  score ${state.score}`, 480, 307);
      button('Retry level', 337, 347, 130, reset, true); button('Play again', 486, 347, 160, playAgain);
    }
    state.buttons.push({ x: 0, y: 0, w: 0, h: 0, action: () => {} });
  }
  function update(dt) {
    if (state.screen !== 'play') return;
    state.elapsed += dt; state.remaining -= dt;
    if (state.level === 2) {
      const before = hazardPhase(); state.hazardTime += dt;
      if (before !== hazardPhase() && hazardPhase() === 'warning') { sound.warning(); say('Warning: resin drips are about to harden.', 'bad', 2.8); }
    }
    if (held.has('arrowleft') || held.has('a') || held.has('arrowdown')) adjust(-24 * dt);
    if (held.has('arrowright') || held.has('d') || held.has('arrowup')) adjust(24 * dt);
    for (let i = 0; i < state.radius.length; i++) state.blades[i] += (state.radius[i] - state.blades[i]) * Math.min(1, dt * (reducedMotion ? 5 : 10));
    if (!reducedMotion) state.flash = Math.max(0, state.flash - dt * 1.7);
    if (state.remaining <= 0 && !capturedAll()) lose('The amber light faded before every silhouette was captured.');
  }
  function frame(now) {
    if (!lastTime) lastTime = now; const dt = Math.min(.05, (now - lastTime) / 1000); lastTime = now;
    update(dt); state.buttons = [];
    if (state.screen === 'play') playScene(); else overlay(state.screen === 'title' ? 'G1567: Amber Aperture' : state.screen === 'win' ? 'A perfect impression.' : 'The light has gone.', state.screen === 'title' ? 'A two-part fossil optics expedition' : state.screen === 'win' ? 'Every required edge is safely recorded.' : 'Let the amber charge again and try a new approach.', state.screen);
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,203,116,${state.flash * .1})`; ctx.fillRect(0, 85, W, 455); }
    requestAnimationFrame(frame);
  }
  if (!rafStarted) { rafStarted = true; requestAnimationFrame(frame); }
})();
