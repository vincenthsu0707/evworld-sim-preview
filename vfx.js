// ============================================================
// Sword & Magic Sim — Rich 60fps Canvas 2D VFX Engine (vfx.js)
// Logical stage space: 800 x 400 (aligned 1:1 with #battleStage)
// ============================================================
(function () {
  'use strict';

  const STAGE_W = 800;
  const STAGE_H = 400;
  const FLOOR_Y = 304;

  const PALETTES = {
    fire:    { core: '#fff7ed', main: '#fb923c', deep: '#ef4444', dark: '#7c2d12', rgb: '251,146,60' },
    water:   { core: '#f0f9ff', main: '#38bdf8', deep: '#2563eb', dark: '#1e3a8a', rgb: '56,189,248' },
    wind:    { core: '#ecfdf5', main: '#34d399', deep: '#10b981', dark: '#065f46', rgb: '52,211,153' },
    earth:   { core: '#fefce8', main: '#a3e635', deep: '#ca8a04', dark: '#422006', rgb: '163,230,53' },
    holy:    { core: '#ffffff', main: '#fde047', deep: '#f59e0b', dark: '#78350f', rgb: '253,224,71' },
    shadow:  { core: '#faf5ff', main: '#c084fc', deep: '#7e22ce', dark: '#2e1065', rgb: '192,132,252' },
    neutral: { core: '#ffffff', main: '#e2e8f0', deep: '#64748b', dark: '#1e293b', rgb: '226,232,240' },
  };

  function pal(elem) {
    return PALETTES[elem] || PALETTES.neutral;
  }

  function sideCenter(side) {
    return (side === 'P1' || side === 'p1') ? { x: 200, y: 215 } : { x: 600, y: 215 };
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  const state = {
    enabled: true,
    canvas: null,
    ctx: null,
    dpr: 1,
    rafId: null,
    lastTs: 0,
    hitstopMs: 0,
    particles: [],
    effects: [],
    ambientElems: [],
    ambientAccum: 0,
    arena: 'colosseum',
    statuses: { P1: {}, P2: {} },
    statusAccum: 0,
    activeBattle: false,
    lastCutInAt: 0,
    cutInTimer: null,
    dimTimer: null,
    zoomTimer: null,
    kanjiTimer: null,
  };

  function ensureCanvas() {
    if (!state.canvas) {
      state.canvas = document.getElementById('vfxCanvas');
      if (!state.canvas) return false;
      state.dpr = Math.min(window.devicePixelRatio || 1, 2);
      state.canvas.width = STAGE_W * state.dpr;
      state.canvas.height = STAGE_H * state.dpr;
      state.ctx = state.canvas.getContext('2d');
    }
    return Boolean(state.ctx);
  }

  function wakeLoop() {
    if (!state.enabled) return;
    if (!ensureCanvas()) return;
    if (!state.rafId) {
      state.lastTs = performance.now();
      state.rafId = requestAnimationFrame(tick);
    }
  }

  function addParticle(p) {
    if (!state.enabled) return;
    if (state.particles.length > 340) state.particles.shift();
    state.particles.push(Object.assign({
      age: 0,
      life: 0.5,
      x: 400, y: 200,
      vx: 0, vy: 0,
      ax: 0, ay: 0,
      drag: 0.96,
      size: 4,
      endSize: 0.5,
      alpha: 1,
      rot: 0,
      vrot: 0,
      swayAmp: 0,
      swayFreq: 0,
      phase: Math.random() * Math.PI * 2,
      bounce: false,
      color: '#ffffff',
      glow: '#ffffff',
      kind: 'orb', // orb | spark | shard | leaf | smoke
      layer: 'add', // add | normal
    }, p));
    wakeLoop();
  }

  function addEffect(fx) {
    if (!state.enabled) return;
    if (state.effects.length > 70) state.effects.shift();
    state.effects.push(Object.assign({ age: 0, dur: 0.4 }, fx));
    wakeLoop();
  }

  // ── Dramatic Camera, Dimming, Hitstop & Cut-In ───────────────────────────
  function triggerHitstop(ms) {
    if (!state.enabled) return;
    state.hitstopMs = Math.max(state.hitstopMs, ms);
    const stage = document.getElementById('battleStage');
    if (stage) {
      stage.classList.add('vfx-hitstop');
      setTimeout(() => stage.classList.remove('vfx-hitstop'), ms);
    }
  }

  function triggerCameraZoom(side, scale = 1.055, holdMs = 340) {
    if (!state.enabled) return;
    const cam = document.getElementById('stageCamera');
    if (!cam) return;
    if (state.zoomTimer) clearTimeout(state.zoomTimer);
    const originX = (side === 'P1' || side === 'p1') ? '28%' : (side === 'P2' || side === 'p2') ? '72%' : '50%';
    cam.style.transformOrigin = `${originX} 55%`;
    cam.style.transform = `scale(${scale})`;
    state.zoomTimer = setTimeout(() => {
      cam.style.transform = '';
      state.zoomTimer = null;
    }, holdMs);
  }

  function triggerDimSpotlight(durationMs = 460, opacity = 0.45) {
    if (!state.enabled) return;
    const dim = document.getElementById('vfxDimOverlay');
    if (!dim) return;
    if (state.dimTimer) clearTimeout(state.dimTimer);
    dim.style.opacity = String(opacity);
    state.dimTimer = setTimeout(() => {
      dim.style.opacity = '0';
      state.dimTimer = null;
    }, durationMs);
  }

  function playUltimateCutIn(side, fighterName, skillName, element, avatarUrl) {
    if (!state.enabled) return;
    const now = performance.now();
    // Throttle rapid cut-ins so back-to-back ultimates stay snappy
    if (now - state.lastCutInAt < 650) return;
    state.lastCutInAt = now;

    const cutIn = document.getElementById('ultCutIn');
    if (!cutIn) return;
    const p = pal(element);
    const isP1 = side === 'P1' || side === 'p1';

    const imgEl = document.getElementById('ultCutInAvatar');
    const nameEl = document.getElementById('ultCutInSkill');
    const charEl = document.getElementById('ultCutInChar');
    if (imgEl && avatarUrl) imgEl.src = avatarUrl;
    if (nameEl) nameEl.textContent = skillName || '奧義發動';
    if (charEl) charEl.textContent = fighterName || '';

    cutIn.style.setProperty('--cutin-accent', p.main);
    cutIn.style.setProperty('--cutin-deep', p.deep);
    cutIn.style.setProperty('--cutin-rgb', p.rgb);
    cutIn.classList.remove('active', 'from-left', 'from-right');
    void cutIn.offsetWidth;
    cutIn.classList.add('active', isP1 ? 'from-left' : 'from-right');

    triggerDimSpotlight(540, 0.48);
    triggerCameraZoom(side, 1.06, 480);

    // Burst diagonal speedlines on canvas
    for (let i = 0; i < 16; i++) {
      const y = rand(30, 340);
      addParticle({
        kind: 'spark',
        x: isP1 ? rand(-30, 120) : rand(680, 830),
        y,
        vx: (isP1 ? 1 : -1) * rand(900, 1500),
        vy: rand(-25, 25),
        drag: 0.99,
        size: rand(2.5, 5),
        life: rand(0.22, 0.36),
        color: p.core,
        glow: p.main,
      });
    }

    if (state.cutInTimer) clearTimeout(state.cutInTimer);
    state.cutInTimer = setTimeout(() => {
      cutIn.classList.remove('active');
      state.cutInTimer = null;
    }, 560);
  }

  function playAkumaShunGokuSatsu(defenderSide) {
    if (!state.enabled) return;
    const kanji = document.getElementById('akumaKanjiOverlay');
    triggerDimSpotlight(780, 0.72);
    triggerCameraZoom(defenderSide, 1.09, 620);
    triggerHitstop(85);

    const tgt = sideCenter(defenderSide);
    // Multi-angle crimson-white lethal slash streaks across target
    for (let i = 0; i < 9; i++) {
      const a = rand(-Math.PI, Math.PI);
      setTimeout(() => {
        addEffect({
          kind: 'crescent',
          x: tgt.x + rand(-35, 35),
          y: tgt.y + rand(-40, 40),
          radius: rand(65, 110),
          startAngle: a - 1.2,
          endAngle: a + 1.2,
          thickness: rand(8, 15),
          color: '#ef4444',
          core: '#ffffff',
          dur: 0.24,
        });
      }, i * 32);
    }

    if (kanji) {
      if (state.kanjiTimer) clearTimeout(state.kanjiTimer);
      kanji.classList.remove('active');
      void kanji.offsetWidth;
      kanji.classList.add('active');
      state.kanjiTimer = setTimeout(() => {
        kanji.classList.remove('active');
        state.kanjiTimer = null;
      }, 760);
    }
  }

  // ── Weapon / Class Attack Effects ────────────────────────────────────────
  function playArcherAttack(attackerSide, defenderSide, element, skillName, isUltimate) {
    if (!state.enabled) return;
    const from = sideCenter(attackerSide);
    const to = sideCenter(defenderSide);
    const p = pal(element);
    const dir = to.x > from.x ? 1 : -1;
    const bowX = from.x + dir * 48;
    const bowY = from.y - 12;

    const isRain = skillName && (skillName.includes('箭雨') || skillName.includes('雨'));
    const isVolley = skillName && (skillName.includes('連射') || skillName.includes('連'));

    // Muzzle energy ring at bow
    addEffect({
      kind: 'ring',
      x: bowX, y: bowY,
      r0: 6, r1: isUltimate ? 48 : 30,
      color: p.main, core: p.core,
      lineWidth: isUltimate ? 4 : 2.5,
      dur: 0.22,
    });

    if (isRain) {
      // Launch 4 arrows skyward, then rain 9 glowing arrows onto target!
      for (let i = 0; i < 4; i++) {
        setTimeout(() => {
          addEffect({
            kind: 'arrow',
            x0: bowX, y0: bowY,
            x1: bowX + dir * rand(90, 160), y1: -30,
            color: p.main, core: p.core,
            width: 3.5, dur: 0.18,
          });
        }, i * 35);
      }
      const rainCount = isUltimate ? 11 : 8;
      for (let i = 0; i < rainCount; i++) {
        setTimeout(() => {
          const tx = to.x + rand(-78, 78);
          const ty = rand(FLOOR_Y - 12, FLOOR_Y + 6);
          addEffect({
            kind: 'arrow',
            x0: tx - dir * rand(90, 130), y0: -25,
            x1: tx, y1: ty,
            color: p.main, core: p.core,
            width: isUltimate ? 4.5 : 3.2,
            dur: 0.20,
          });
          setTimeout(() => {
            addEffect({
              kind: 'ring',
              x: tx, y: ty,
              r0: 4, r1: 24, ellipseY: 0.34,
              color: p.main, core: p.core, lineWidth: 2, dur: 0.25,
            });
            for (let k = 0; k < 4; k++) {
              addParticle({
                kind: 'spark', x: tx, y: ty,
                vx: rand(-140, 140), vy: rand(-170, -50), ay: 420,
                size: rand(2, 3.8), life: rand(0.22, 0.38),
                color: p.core, glow: p.main,
              });
            }
          }, 185);
        }, 120 + i * 38);
      }
      return;
    }

    const shots = isVolley ? 3 : (isUltimate ? 2 : 1);
    for (let s = 0; s < shots; s++) {
      setTimeout(() => {
        const yOff = shots > 1 ? (s - (shots - 1) / 2) * 16 : 0;
        addEffect({
          kind: 'arrow',
          x0: bowX, y0: bowY + yOff * 0.4,
          x1: to.x, y1: to.y - 8 + yOff,
          color: p.main, core: p.core,
          width: isUltimate ? 6.5 : 4.2,
          dur: isUltimate ? 0.24 : 0.21,
          pierce: isUltimate,
        });
        for (let k = 0; k < (isUltimate ? 14 : 7); k++) {
          const frac = k / (isUltimate ? 14 : 7);
          addParticle({
            kind: element === 'wind' ? 'leaf' : 'spark',
            x: bowX + (to.x - bowX) * frac * 0.4,
            y: bowY + rand(-10, 10),
            vx: dir * rand(120, 320), vy: rand(-60, 60),
            size: rand(2.5, 4.5), life: rand(0.25, 0.42),
            color: p.core, glow: p.main,
          });
        }
      }, s * 75);
    }
  }

  function playMagicProjectile(attackerSide, defenderSide, element, isUltimate) {
    if (!state.enabled) return;
    const from = sideCenter(attackerSide);
    const to = sideCenter(defenderSide);
    const p = pal(element);
    const dir = to.x > from.x ? 1 : -1;
    const startX = from.x + dir * 44;
    const startY = from.y - 10;

    // Charge flash at caster hands
    addEffect({
      kind: 'ring',
      x: startX, y: startY,
      r0: 6, r1: isUltimate ? 58 : 36,
      color: p.main, core: p.core,
      lineWidth: isUltimate ? 4.5 : 3,
      dur: 0.26,
    });

    // Main elemental projectile
    addEffect({
      kind: 'projectile',
      element,
      x0: startX, y0: startY,
      x1: to.x, y1: to.y - 6,
      size: isUltimate ? 24 : 16,
      color: p.main, deep: p.deep, core: p.core,
      dur: isUltimate ? 0.34 : 0.30,
    });

    // If ultimate, launch 2 flanking secondary orbs/blades
    if (isUltimate) {
      [-1, 1].forEach((sgn) => {
        setTimeout(() => {
          addEffect({
            kind: 'projectile',
            element,
            x0: startX - dir * 10, y0: startY + sgn * 36,
            x1: to.x, y1: to.y + sgn * 14,
            arcY: sgn * 48,
            size: 13,
            color: p.main, deep: p.deep, core: p.core,
            dur: 0.36,
          });
        }, 55);
      });
    }
  }

  function playMeleeSlash(defenderSide, attackerSide, element, style, isCrit, isUltimate) {
    if (!state.enabled) return;
    const tgt = sideCenter(defenderSide);
    const p = pal(element);
    const dir = (attackerSide === 'P1' || attackerSide === 'p1') ? 1 : -1;

    if (style === 'claw') {
      addEffect({
        kind: 'claw',
        x: tgt.x, y: tgt.y - 8,
        dir,
        scale: isUltimate ? 1.35 : (isCrit ? 1.2 : 1.0),
        color: p.main, core: p.core,
        dur: 0.30,
      });
    } else if (style === 'martial') {
      // High-speed sonic fist impact rings + shock cone
      addEffect({
        kind: 'ring',
        x: tgt.x, y: tgt.y - 6,
        r0: 10, r1: isUltimate ? 115 : (isCrit ? 90 : 62),
        color: p.main, core: p.core,
        lineWidth: isUltimate ? 6 : 4,
        dur: 0.30,
      });
      for (let i = 0; i < (isCrit ? 3 : 2); i++) {
        setTimeout(() => {
          addEffect({
            kind: 'crescent',
            x: tgt.x + rand(-18, 18), y: tgt.y + rand(-22, 16),
            radius: rand(46, 74),
            startAngle: dir > 0 ? -1.1 : Math.PI - 1.1,
            endAngle: dir > 0 ? 1.1 : Math.PI + 1.1,
            thickness: isCrit ? 12 : 8,
            color: p.main, core: p.core,
            dur: 0.22,
          });
        }, i * 45);
      }
    } else {
      // Curved anime sword crescent slash(es)
      const count = isUltimate ? 3 : (isCrit ? 2 : 1);
      for (let i = 0; i < count; i++) {
        setTimeout(() => {
          const base = dir > 0 ? (-0.75 + i * 0.55) : (Math.PI + 0.75 - i * 0.55);
          addEffect({
            kind: 'crescent',
            x: tgt.x + rand(-14, 14),
            y: tgt.y - 10 + rand(-18, 18),
            radius: isUltimate ? rand(76, 98) : (isCrit ? rand(64, 82) : rand(52, 66)),
            startAngle: base - 1.15,
            endAngle: base + 1.15,
            thickness: isUltimate ? 16 : (isCrit ? 12 : 9),
            color: p.main, core: p.core,
            dur: 0.26,
          });
        }, i * 55);
      }
    }

    // Directional bouncing impact sparks
    const sparkCount = isUltimate ? 26 : (isCrit ? 18 : 11);
    for (let i = 0; i < sparkCount; i++) {
      const ang = (dir > 0 ? 0 : Math.PI) + rand(-1.35, 1.35);
      const spd = rand(180, isCrit ? 520 : 360);
      addParticle({
        kind: 'spark',
        x: tgt.x + rand(-12, 12),
        y: tgt.y - 10 + rand(-20, 20),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - rand(40, 120),
        ay: 620,
        drag: 0.97,
        bounce: true,
        size: rand(2.2, isCrit ? 5.2 : 3.8),
        life: rand(0.28, 0.55),
        color: i % 3 === 0 ? p.core : p.main,
        glow: p.deep,
      });
    }
  }

  // ── Signature Elemental Impact Suites ────────────────────────────────────
  function playElementImpact(defenderSide, element, isMagic, isCrit, isUltimate, isSuper) {
    if (!state.enabled) return;
    const tgt = sideCenter(defenderSide);
    const p = pal(element);
    const power = (isUltimate ? 1.5 : 1.0) * (isCrit ? 1.25 : 1.0) * (isSuper ? 1.15 : 1.0);

    // Ground shockwave ellipse on strong hits
    if (isMagic || isCrit || isUltimate || isSuper) {
      addEffect({
        kind: 'ring',
        x: tgt.x, y: FLOOR_Y - 2,
        r0: 12, r1: Math.min(145, 78 * power),
        ellipseY: 0.28,
        color: p.main, core: p.core,
        lineWidth: isUltimate ? 5 : 3,
        dur: 0.42,
      });
    }

    // Core impact flash burst
    addEffect({
      kind: 'ring',
      x: tgt.x, y: tgt.y - 8,
      r0: 6, r1: Math.min(125, 58 * power),
      color: p.main, core: p.core,
      lineWidth: isCrit ? 5 : 3,
      dur: 0.30,
    });

    // Element-specific centerpiece choreography
    if (element === 'fire') {
      if (isMagic || isUltimate || isCrit) {
        addEffect({
          kind: 'pillar', style: 'fire',
          x: tgt.x, y: FLOOR_Y,
          width: 48 * power, height: 220 * Math.min(1.25, power),
          color: p.main, deep: p.deep, core: p.core,
          dur: isUltimate ? 0.56 : 0.40,
        });
      }
      const n = Math.round(16 * power);
      for (let i = 0; i < n; i++) {
        addParticle({
          kind: i % 2 === 0 ? 'ember' : 'spark',
          x: tgt.x + rand(-36, 36),
          y: tgt.y + rand(-20, 65),
          vx: rand(-140, 140),
          vy: rand(-280, -70),
          ay: -60,
          swayAmp: rand(12, 34), swayFreq: rand(7, 14),
          size: rand(3, 6.5), life: rand(0.45, 0.85),
          color: i % 3 === 0 ? p.core : p.main, glow: p.deep,
        });
      }
    } else if (element === 'water') {
      if (isMagic || isUltimate || isCrit) {
        addEffect({
          kind: 'spikes', style: 'ice',
          x: tgt.x, y: FLOOR_Y,
          count: isUltimate ? 7 : 5,
          spread: 76 * Math.min(1.25, power),
          maxHeight: 135 * Math.min(1.3, power),
          color: p.main, deep: p.deep, core: p.core,
          dur: isUltimate ? 0.62 : 0.46,
        });
      }
      const n = Math.round(16 * power);
      for (let i = 0; i < n; i++) {
        const ang = rand(0, Math.PI * 2);
        const spd = rand(90, 290);
        addParticle({
          kind: 'shard',
          x: tgt.x + rand(-22, 22), y: tgt.y + rand(-35, 35),
          vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 70,
          ay: 460, bounce: true,
          rot: rand(0, Math.PI * 2), vrot: rand(-9, 9),
          size: rand(4, 8), life: rand(0.4, 0.72),
          color: i % 2 === 0 ? p.core : p.main, glow: p.deep,
        });
      }
    } else if (element === 'wind') {
      if (isMagic || isUltimate || isCrit) {
        addEffect({
          kind: 'pillar', style: 'wind',
          x: tgt.x, y: FLOOR_Y,
          width: 62 * Math.min(1.25, power), height: 230,
          color: p.main, deep: p.deep, core: p.core,
          dur: isUltimate ? 0.56 : 0.42,
        });
      }
      for (let i = 0; i < (isUltimate ? 4 : 2); i++) {
        const a = rand(-0.9, 0.9);
        addEffect({
          kind: 'crescent',
          x: tgt.x + rand(-24, 24), y: tgt.y + rand(-38, 22),
          radius: rand(48, 78),
          startAngle: a - 1.2, endAngle: a + 1.2,
          thickness: 7, color: p.main, core: p.core, dur: 0.28,
        });
      }
      const n = Math.round(14 * power);
      for (let i = 0; i < n; i++) {
        addParticle({
          kind: i % 2 === 0 ? 'leaf' : 'spark',
          x: tgt.x + rand(-40, 40), y: tgt.y + rand(-45, 55),
          vx: rand(-220, 220), vy: rand(-220, -40),
          swayAmp: rand(22, 48), swayFreq: rand(8, 15),
          rot: rand(0, Math.PI * 2), vrot: rand(-10, 10),
          size: rand(4, 7.5), life: rand(0.45, 0.8),
          color: i % 3 === 0 ? p.core : p.main, glow: p.deep,
        });
      }
    } else if (element === 'earth') {
      if (isMagic || isUltimate || isCrit) {
        addEffect({
          kind: 'spikes', style: 'rock',
          x: tgt.x, y: FLOOR_Y,
          count: isUltimate ? 6 : 4,
          spread: 84 * Math.min(1.25, power),
          maxHeight: 118 * Math.min(1.3, power),
          color: p.main, deep: p.deep, core: p.core,
          dur: isUltimate ? 0.62 : 0.48,
        });
      }
      const n = Math.round(15 * power);
      for (let i = 0; i < n; i++) {
        addParticle({
          kind: i % 3 === 0 ? 'smoke' : 'shard',
          layer: i % 3 === 0 ? 'normal' : 'add',
          x: tgt.x + rand(-38, 38), y: FLOOR_Y - rand(6, 45),
          vx: rand(-200, 200), vy: rand(-310, -100),
          ay: 740, bounce: true,
          rot: rand(0, Math.PI * 2), vrot: rand(-10, 10),
          size: rand(5, 10), life: rand(0.45, 0.78),
          color: i % 3 === 0 ? 'rgba(180,165,120,0.45)' : (i % 2 === 0 ? p.main : p.deep),
          glow: p.main,
        });
      }
    } else if (element === 'holy') {
      if (isMagic || isUltimate || isCrit || isSuper) {
        addEffect({
          kind: 'pillar', style: 'holy',
          x: tgt.x, y: FLOOR_Y,
          width: 58 * Math.min(1.35, power), height: 320,
          color: p.main, deep: p.deep, core: p.core,
          dur: isUltimate ? 0.62 : 0.46,
        });
      }
      const n = Math.round(18 * power);
      for (let i = 0; i < n; i++) {
        const ang = rand(0, Math.PI * 2);
        const spd = rand(60, 240);
        addParticle({
          kind: i % 3 === 0 ? 'leaf' : 'ember',
          x: tgt.x + rand(-32, 32), y: tgt.y + rand(-60, 50),
          vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 65,
          swayAmp: 14, swayFreq: 6,
          size: rand(3.5, 7), life: rand(0.45, 0.85),
          color: i % 2 === 0 ? p.core : p.main, glow: p.deep,
        });
      }
    } else if (element === 'shadow') {
      if (isMagic || isUltimate || isCrit) {
        addEffect({
          kind: 'vortex',
          x: tgt.x, y: tgt.y - 6,
          radius: 72 * Math.min(1.35, power),
          color: p.main, deep: p.deep, core: p.core,
          dur: isUltimate ? 0.60 : 0.44,
        });
        addEffect({
          kind: 'lightning',
          x0: tgt.x + rand(-55, 55), y0: 40,
          x1: tgt.x, y1: tgt.y,
          color: p.main, core: p.core,
          dur: 0.24,
        });
      }
      const n = Math.round(16 * power);
      for (let i = 0; i < n; i++) {
        const ang = rand(0, Math.PI * 2);
        const spd = rand(80, 250);
        addParticle({
          kind: 'orb',
          x: tgt.x + rand(-24, 24), y: tgt.y + rand(-30, 30),
          vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 20,
          drag: 0.94,
          size: rand(4, 9), life: rand(0.4, 0.72),
          color: i % 2 === 0 ? p.main : p.deep, glow: p.main,
        });
      }
    } else {
      // Neutral / Martial burst
      const n = Math.round(12 * power);
      for (let i = 0; i < n; i++) {
        const ang = rand(0, Math.PI * 2);
        const spd = rand(120, 320);
        addParticle({
          kind: 'spark',
          x: tgt.x, y: tgt.y - 8,
          vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          drag: 0.93,
          size: rand(2.5, 5), life: rand(0.25, 0.45),
          color: p.core, glow: p.main,
        });
      }
    }

    // Extra crit starburst + hitstop + camera punch
    if (isCrit || isUltimate) {
      triggerHitstop(isUltimate ? 75 : 55);
      triggerCameraZoom(defenderSide, isUltimate ? 1.06 : 1.035, isUltimate ? 340 : 220);
      addEffect({
        kind: 'lightning',
        x0: tgt.x + rand(-65, 65), y0: tgt.y - 95,
        x1: tgt.x + rand(-18, 18), y1: tgt.y + 35,
        color: isCrit ? '#fde047' : p.main, core: '#ffffff',
        dur: 0.22,
      });
    }
  }

  // ── Shield, Block, Thorns, Heal, Lifesteal, KO, Victory ──────────────────
  function playShieldActivate(side, element) {
    if (!state.enabled) return;
    const c = sideCenter(side);
    const p = pal(element);
    addEffect({
      kind: 'hexShield',
      x: c.x, y: c.y,
      r0: 24, r1: 86,
      color: p.main, core: p.core,
      dur: 0.55,
    });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      addParticle({
        kind: 'shard',
        x: c.x + Math.cos(a) * 44, y: c.y + Math.sin(a) * 56,
        vx: Math.cos(a) * 90, vy: Math.sin(a) * 90,
        drag: 0.92, rot: a, vrot: 4,
        size: 5, life: 0.48,
        color: p.core, glow: p.main,
      });
    }
  }

  function playBlockSparks(side) {
    if (!state.enabled) return;
    const c = sideCenter(side);
    const dir = (side === 'P1' || side === 'p1') ? 1 : -1;
    const bx = c.x + dir * 32;
    addEffect({
      kind: 'ring',
      x: bx, y: c.y - 6,
      r0: 8, r1: 52,
      color: '#60a5fa', core: '#ffffff',
      lineWidth: 3.5, dur: 0.24,
    });
    for (let i = 0; i < 14; i++) {
      const a = (dir > 0 ? 0 : Math.PI) + rand(-1.3, 1.3);
      const spd = rand(180, 420);
      addParticle({
        kind: 'spark',
        x: bx, y: c.y - 6,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 60,
        ay: 580, bounce: true,
        size: rand(2.2, 4.2), life: rand(0.24, 0.45),
        color: '#e0f2fe', glow: '#60a5fa',
      });
    }
  }

  function playThornsCounter(fromSide, toSide, element) {
    if (!state.enabled) return;
    const from = sideCenter(fromSide);
    const to = sideCenter(toSide);
    const p = pal(element || 'earth');
    for (let i = 0; i < 5; i++) {
      setTimeout(() => {
        const yOff = (i - 2) * 14;
        addEffect({
          kind: 'arrow',
          x0: from.x, y0: from.y + yOff,
          x1: to.x, y1: to.y + yOff * 0.6,
          color: p.main, core: p.core,
          width: 3.6, dur: 0.20,
        });
      }, i * 32);
    }
  }

  function playHealBurst(side, color = '#34d399') {
    if (!state.enabled) return;
    const c = sideCenter(side);
    addEffect({
      kind: 'ring',
      x: c.x, y: FLOOR_Y - 2,
      r0: 14, r1: 72, ellipseY: 0.28,
      color, core: '#ffffff', lineWidth: 3, dur: 0.46,
    });
    for (let i = 0; i < 16; i++) {
      addParticle({
        kind: 'ember',
        x: c.x + rand(-42, 42),
        y: FLOOR_Y - rand(0, 45),
        vx: rand(-25, 25),
        vy: rand(-190, -85),
        swayAmp: rand(12, 26), swayFreq: rand(5, 9),
        size: rand(3.5, 6.5), life: rand(0.55, 0.9),
        color: i % 3 === 0 ? '#ffffff' : color, glow: color,
      });
    }
  }

  function playLifestealDrain(fromSide, toSide) {
    if (!state.enabled) return;
    const from = sideCenter(fromSide);
    const to = sideCenter(toSide);
    for (let i = 0; i < 6; i++) {
      setTimeout(() => {
        addEffect({
          kind: 'homingOrb',
          x0: from.x + rand(-22, 22), y0: from.y + rand(-30, 20),
          x1: to.x + rand(-14, 14), y1: to.y + rand(-20, 15),
          ctrlY: rand(70, 165),
          color: i % 2 === 0 ? '#f43f5e' : '#c084fc',
          core: '#ffe4e6',
          dur: 0.42,
        });
      }, i * 42);
    }
    setTimeout(() => playHealBurst(toSide, '#f43f5e'), 340);
  }

  function playKOImpact(side) {
    if (!state.enabled) return;
    const c = sideCenter(side);
    triggerHitstop(90);
    triggerCameraZoom(side, 1.07, 420);
    addEffect({
      kind: 'ring',
      x: c.x, y: FLOOR_Y - 2,
      r0: 14, r1: 140, ellipseY: 0.26,
      color: '#ef4444', core: '#ffffff',
      lineWidth: 5, dur: 0.55,
    });
    for (let i = 0; i < 18; i++) {
      addParticle({
        kind: i % 2 === 0 ? 'smoke' : 'spark',
        layer: i % 2 === 0 ? 'normal' : 'add',
        x: c.x + rand(-48, 48), y: FLOOR_Y - rand(0, 16),
        vx: rand(-160, 160), vy: rand(-140, -30),
        ay: 260, size: rand(6, 14), life: rand(0.5, 0.85),
        color: i % 2 === 0 ? 'rgba(200,195,210,0.4)' : '#fca5a5',
        glow: '#ef4444',
      });
    }
  }

  function playVictoryCelebration(side) {
    if (!state.enabled) return;
    const c = sideCenter(side);
    for (let burst = 0; burst < 3; burst++) {
      setTimeout(() => {
        const bx = c.x + rand(-70, 70);
        const by = rand(85, 165);
        const col = ['#fde047', '#38bdf8', '#f472b6'][burst % 3];
        addEffect({
          kind: 'ring',
          x: bx, y: by, r0: 6, r1: 58,
          color: col, core: '#ffffff', lineWidth: 2.5, dur: 0.42,
        });
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2 + rand(-0.15, 0.15);
          const spd = rand(70, 190);
          addParticle({
            kind: 'ember',
            x: bx, y: by,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            ay: 140, drag: 0.95,
            size: rand(3, 5.5), life: rand(0.65, 1.05),
            color: i % 2 === 0 ? '#ffffff' : col, glow: col,
          });
        }
      }, burst * 240);
    }
  }

  // ── Ambient Arena & Persistent Status Emitters ───────────────────────────
  function setAmbient(elem1, elem2) {
    state.ambientElems = [elem1 || 'neutral', elem2 || 'neutral'];
    state.activeBattle = true;
    wakeLoop();
  }

  function setStatuses(side, statusObj) {
    const S = (side === 'P1' || side === 'p1') ? 'P1' : 'P2';
    state.statuses[S] = Object.assign({}, statusObj || {});
    wakeLoop();
  }

  function reset() {
    state.particles = [];
    state.effects = [];
    state.hitstopMs = 0;
    state.statuses = { P1: {}, P2: {} };
    state.activeBattle = false;
    state.ambientElems = [];
    const cutIn = document.getElementById('ultCutIn');
    if (cutIn) cutIn.classList.remove('active', 'from-left', 'from-right');
    const dim = document.getElementById('vfxDimOverlay');
    if (dim) dim.style.opacity = '0';
    const cam = document.getElementById('stageCamera');
    if (cam) cam.style.transform = '';
    const kanji = document.getElementById('akumaKanjiOverlay');
    if (kanji) kanji.classList.remove('active');
    if (state.ctx) {
      state.ctx.setTransform(1, 0, 0, 1, 0, 0);
      state.ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);
    }
  }

  function setEnabled(flag) {
    state.enabled = Boolean(flag);
    if (!state.enabled) reset();
    else wakeLoop();
  }

  const ARENA_BACKGROUNDS = {
    colosseum: 'battle-bg.jpeg',
    glacier:   'arenas/glacier.jpg',
    volcano:   'arenas/volcano.jpg',
    graveyard: 'arenas/graveyard.jpg',
    sanctuary: 'arenas/sanctuary.jpg',
  };

  const ARENA_TINTS = {
    colosseum: 'rgba(0, 0, 0, 0.42)',
    glacier:   'rgba(8, 28, 52, 0.24)',
    volcano:   'rgba(24, 8, 4, 0.24)',
    graveyard: 'rgba(12, 6, 24, 0.24)',
    sanctuary: 'rgba(6, 24, 16, 0.24)',
  };

  // Preload themed arena backgrounds quietly for instant switching
  let _arenasPreloaded = false;
  function preloadArenas() {
    if (_arenasPreloaded || typeof Image === 'undefined') return;
    _arenasPreloaded = true;
    Object.values(ARENA_BACKGROUNDS).forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('load', preloadArenas, { once: true });
  }

  function setArena(arenaId) {
    state.arena = ARENA_TINTS[arenaId] ? arenaId : 'colosseum';
    preloadArenas();
    const bgImg = document.getElementById('stageBgImage');
    if (bgImg) {
      const src = ARENA_BACKGROUNDS[state.arena] || 'battle-bg.jpeg';
      bgImg.setAttribute('href', src);
      bgImg.setAttributeNS('http://www.w3.org/1999/xlink', 'href', src);
    }
    const overlay = document.getElementById('stageArenaTint');
    if (overlay) {
      overlay.setAttribute('fill', ARENA_TINTS[state.arena]);
    }
    if (state.enabled) wakeLoop();
  }

  function emitAmbient(dt) {
    if (!state.activeBattle && state.arena === 'colosseum') return;
    state.ambientAccum += dt;
    const interval = state.arena === 'colosseum' ? 0.22 : 0.12;
    if (state.ambientAccum < interval) return;
    state.ambientAccum = 0;

    if (state.arena === 'glacier') {
      addParticle({
        kind: Math.random() < 0.28 ? 'shard' : 'orb',
        x: rand(10, 790), y: rand(-6, 25),
        vx: rand(-26, -8), vy: rand(32, 68),
        drag: 0.996, rot: rand(0, 6.28), vrot: rand(-2, 2),
        swayAmp: rand(16, 34), swayFreq: rand(1.8, 3.6),
        size: rand(2.4, 5.0), endSize: 1.5,
        alpha: 0.68, life: rand(2.6, 4.2),
        color: '#f0f9ff', glow: '#38bdf8',
      });
      if (Math.random() < 0.25) {
        addParticle({
          kind: 'smoke', layer: 'normal',
          x: rand(40, 760), y: rand(FLOOR_Y - 12, FLOOR_Y + 6),
          vx: rand(-24, 24), vy: rand(-8, -2),
          size: rand(18, 30), endSize: 36,
          alpha: 0.22, life: rand(1.8, 2.8),
          color: 'rgba(186,230,253,0.35)', glow: '#38bdf8',
        });
      }
      return;
    }

    if (state.arena === 'volcano') {
      addParticle({
        kind: Math.random() < 0.22 ? 'smoke' : 'ember',
        layer: Math.random() < 0.22 ? 'normal' : 'add',
        x: rand(10, 790), y: rand(FLOOR_Y - 10, 355),
        vx: rand(-20, 20), vy: rand(-85, -32),
        drag: 0.995, swayAmp: rand(16, 32), swayFreq: rand(3.5, 6.5),
        size: rand(2.4, 5.2), endSize: 0.8,
        alpha: 0.78, life: rand(1.6, 2.8),
        color: Math.random() < 0.4 ? '#fef08a' : '#fb923c', glow: '#ef4444',
      });
      return;
    }

    if (state.arena === 'graveyard') {
      if (Math.random() < 0.45) {
        addParticle({
          kind: 'orb',
          x: rand(20, 780), y: rand(140, FLOOR_Y),
          vx: rand(-14, 14), vy: rand(-24, -8),
          swayAmp: rand(14, 26), swayFreq: rand(2.2, 4.0),
          size: rand(3.5, 6.5), endSize: 1.2,
          alpha: 0.58, life: rand(2.2, 3.6),
          color: Math.random() < 0.5 ? '#c084fc' : '#67e8f9', glow: '#7e22ce',
        });
      } else {
        addParticle({
          kind: 'smoke', layer: 'normal',
          x: rand(20, 780), y: rand(FLOOR_Y - 14, FLOOR_Y + 12),
          vx: rand(-18, 18), vy: rand(-6, 0),
          size: rand(22, 36), endSize: 42,
          alpha: 0.24, life: rand(2.2, 3.4),
          color: 'rgba(88,28,135,0.45)', glow: '#581c87',
        });
      }
      return;
    }

    if (state.arena === 'sanctuary') {
      addParticle({
        kind: Math.random() < 0.55 ? 'leaf' : 'orb',
        x: rand(20, 780), y: Math.random() < 0.5 ? rand(10, 70) : rand(200, 320),
        vx: rand(-18, 22), vy: Math.random() < 0.5 ? rand(14, 34) : rand(-26, -10),
        drag: 0.996, rot: rand(0, 6.28), vrot: rand(-2.5, 2.5),
        swayAmp: rand(18, 34), swayFreq: rand(2.2, 4.2),
        size: rand(2.6, 5.2), endSize: 1.2,
        alpha: 0.62, life: rand(2.4, 3.8),
        color: Math.random() < 0.45 ? '#fde047' : '#34d399', glow: '#10b981',
      });
      return;
    }

    if (!state.ambientElems.length) return;
    const elem = state.ambientElems[Math.random() < 0.5 ? 0 : 1];
    const p = pal(elem);
    const isSnow = elem === 'water';
    const isLeaf = elem === 'wind' || elem === 'earth';
    addParticle({
      kind: isLeaf ? 'leaf' : 'ember',
      x: rand(30, 770),
      y: isSnow ? rand(10, 40) : rand(260, 340),
      vx: isLeaf ? rand(-35, 35) : rand(-14, 14),
      vy: isSnow ? rand(25, 55) : rand(-38, -14),
      drag: 0.995,
      swayAmp: rand(12, 28), swayFreq: rand(2.5, 5),
      size: rand(2.2, 4.2), endSize: 1,
      alpha: 0.45,
      life: rand(2.0, 3.2),
      color: p.main, glow: p.deep,
    });
  }

  function playComboReaction(side, reaction, label, element) {
    if (!state.enabled) return;
    const c = sideCenter(side);
    const p = pal(element || 'neutral');
    const accentMap = {
      shatter: '#7dd3fc',
      magma_burst: '#fb923c',
      vaporize: '#38bdf8',
      firestorm: '#f97316',
      electro_shock: '#facc15',
      purify_smite: '#fde047',
    };
    const accent = accentMap[reaction] || p.main;

    triggerHitstop(70);
    triggerCameraZoom(side, 1.07, 360);
    addEffect({ kind: 'ring', x: c.x, y: c.y, r0: 14, r1: 142, color: accent, core: '#ffffff', lineWidth: 5.5, dur: 0.46 });
    addEffect({ kind: 'ring', x: c.x, y: FLOOR_Y - 2, r0: 16, r1: 128, ellipseY: 0.28, color: p.deep, core: accent, lineWidth: 4, dur: 0.42 });
    addEffect({
      kind: 'callout',
      x: c.x,
      y: 78,
      text: label || reaction.toUpperCase(),
      color: accent,
      glow: p.deep,
      dur: 1.15,
    });

    for (let i = 0; i < 28; i++) {
      const a = rand(0, Math.PI * 2);
      const spd = rand(120, 380);
      addParticle({
        kind: i % 3 === 0 ? 'shard' : 'spark',
        x: c.x + rand(-24, 24), y: c.y + rand(-36, 36),
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 40,
        ay: 240, drag: 0.94, rot: rand(0, 6.28), vrot: rand(-10, 10),
        size: rand(3.5, 7.5), life: rand(0.42, 0.78),
        color: i % 2 === 0 ? '#ffffff' : accent, glow: p.deep,
      });
    }
  }

  function playCleanse(side) {
    if (!state.enabled) return;
    const c = sideCenter(side);
    addEffect({ kind: 'ring', x: c.x, y: FLOOR_Y - 2, r0: 14, r1: 112, ellipseY: 0.28, color: '#67e8f9', core: '#ffffff', lineWidth: 4.5, dur: 0.46 });
    addEffect({ kind: 'callout', x: c.x, y: 86, text: '✨ 淨化 CLEANSE!', color: '#67e8f9', glow: '#0284c7', dur: 0.9 });
    for (let i = 0; i < 24; i++) {
      addParticle({
        kind: i % 2 === 0 ? 'orb' : 'spark',
        x: c.x + rand(-46, 46), y: FLOOR_Y - rand(0, 40),
        vx: rand(-24, 24), vy: rand(-220, -110),
        swayAmp: 14, swayFreq: 6,
        size: rand(3.2, 6.5), life: rand(0.55, 0.95),
        color: i % 3 === 0 ? '#fde047' : '#cffafe', glow: '#38bdf8',
      });
    }
  }

  function playBuffApply(side, stat) {
    if (!state.enabled) return;
    const c = sideCenter(side);
    const cfg = {
      atk:   { color: '#fb7185', glow: '#e11d48', text: '⚔️ ATK UP!' },
      def:   { color: '#34d399', glow: '#059669', text: '🛡️ DEF UP!' },
      speed: { color: '#38bdf8', glow: '#0284c7', text: '⚡ SPEED UP!' },
    }[stat] || { color: '#facc15', glow: '#ca8a04', text: '⬆️ BUFF!' };

    addEffect({ kind: 'ring', x: c.x, y: FLOOR_Y - 2, r0: 16, r1: 96, ellipseY: 0.28, color: cfg.color, core: '#ffffff', lineWidth: 4, dur: 0.44 });
    addEffect({ kind: 'callout', x: c.x, y: 92, text: cfg.text, color: cfg.color, glow: cfg.glow, dur: 0.9 });
    for (let i = 0; i < 18; i++) {
      addParticle({
        kind: 'spark',
        x: c.x + rand(-42, 42), y: FLOOR_Y - rand(0, 50),
        vx: rand(-18, 18), vy: rand(-200, -100),
        size: rand(2.5, 5.5), life: rand(0.45, 0.8),
        color: '#ffffff', glow: cfg.glow,
      });
    }
  }

  function drawStar4(ctx, x, y, rOuter, rInner) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? rOuter : rInner;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  function playStatusApply(side, status) {
    if (!state.enabled) return;
    const c = sideCenter(side);
    if (status === 'frozen') {
      addEffect({ kind: 'ring', x: c.x, y: FLOOR_Y - 2, r0: 14, r1: 112, ellipseY: 0.30, color: '#38bdf8', core: '#ffffff', lineWidth: 5, dur: 0.42 });
      addEffect({ kind: 'spikes', style: 'ice', x: c.x, y: FLOOR_Y, count: 6, spread: 64, maxHeight: 96, color: '#7dd3fc', deep: '#0284c7', core: '#f0f9ff', dur: 0.36 });
      for (let i = 0; i < 18; i++) {
        const a = rand(0, Math.PI * 2);
        const spd = rand(50, 210);
        addParticle({
          kind: i % 3 === 0 ? 'smoke' : 'shard',
          layer: i % 3 === 0 ? 'normal' : 'add',
          x: c.x + rand(-40, 40), y: c.y + rand(-65, 65),
          vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 35,
          drag: 0.94, rot: rand(0, 6.28), vrot: rand(-7, 7),
          size: i % 3 === 0 ? rand(10, 18) : rand(3.5, 7),
          life: rand(0.4, 0.72),
          color: i % 3 === 0 ? 'rgba(186,230,253,0.34)' : (i % 2 === 0 ? '#f0f9ff' : '#38bdf8'),
          glow: '#0284c7',
        });
      }
    } else if (status === 'petrified') {
      addEffect({ kind: 'ring', x: c.x, y: FLOOR_Y - 2, r0: 14, r1: 105, ellipseY: 0.28, color: '#a8a29e', core: '#f5f5f4', lineWidth: 4.5, dur: 0.45 });
      for (let i = 0; i < 18; i++) {
        addParticle({
          kind: i % 2 === 0 ? 'smoke' : 'shard',
          layer: 'normal',
          x: c.x + rand(-46, 46), y: FLOOR_Y - rand(0, 70),
          vx: rand(-90, 90), vy: rand(-140, -30), ay: 220,
          rot: rand(0, 6.28), vrot: rand(-6, 6),
          size: i % 2 === 0 ? rand(11, 18) : rand(4, 7.5),
          life: rand(0.45, 0.8),
          color: i % 2 === 0 ? 'rgba(168,162,158,0.42)' : '#78716c',
          glow: '#57534e',
        });
      }
    } else if (status === 'burning') {
      addEffect({ kind: 'ring', x: c.x, y: FLOOR_Y - 2, r0: 12, r1: 95, ellipseY: 0.28, color: '#f97316', core: '#fff7ed', lineWidth: 4, dur: 0.36 });
      for (let i = 0; i < 16; i++) {
        addParticle({
          kind: 'ember', x: c.x + rand(-42, 42), y: c.y + rand(-20, 75),
          vx: rand(-90, 90), vy: rand(-240, -80), swayAmp: 20, swayFreq: 10,
          size: rand(3.5, 7), life: rand(0.45, 0.8),
          color: i % 2 === 0 ? '#fef08a' : '#f97316', glow: '#ef4444',
        });
      }
    } else if (status === 'paralyzed') {
      addEffect({ kind: 'lightning', x0: c.x + rand(-25, 25), y0: 0, x1: c.x, y1: c.y + 40, color: '#facc15', core: '#ffffff', dur: 0.26 });
      addEffect({ kind: 'ring', x: c.x, y: c.y, r0: 10, r1: 84, color: '#facc15', core: '#ffffff', lineWidth: 3.5, dur: 0.28 });
      for (let i = 0; i < 14; i++) {
        const a = rand(0, Math.PI * 2);
        addParticle({
          kind: 'spark', x: c.x + rand(-25, 25), y: c.y + rand(-40, 40),
          vx: Math.cos(a) * rand(140, 320), vy: Math.sin(a) * rand(140, 320),
          drag: 0.92, size: rand(2, 4), life: rand(0.22, 0.38),
          color: '#fef9c3', glow: '#facc15',
        });
      }
    } else if (status === 'cursed') {
      addEffect({ kind: 'vortex', x: c.x, y: c.y, radius: 74, color: '#a855f7', deep: '#581c87', core: '#f3e8ff', dur: 0.48 });
      addEffect({ kind: 'ring', x: c.x, y: FLOOR_Y - 2, r0: 14, r1: 96, ellipseY: 0.28, color: '#a855f7', core: '#e9d5ff', lineWidth: 3.5, dur: 0.42 });
    } else if (status === 'blinded') {
      addEffect({ kind: 'ring', x: c.x, y: 138, r0: 8, r1: 68, color: '#e2e8f0', core: '#ffffff', lineWidth: 4, dur: 0.30 });
      for (let i = 0; i < 12; i++) {
        const a = rand(0, Math.PI * 2);
        addParticle({
          kind: 'smoke', layer: 'normal',
          x: c.x + rand(-20, 20), y: 138 + rand(-14, 14),
          vx: Math.cos(a) * rand(40, 110), vy: Math.sin(a) * rand(30, 80),
          size: rand(8, 15), life: rand(0.4, 0.65),
          color: 'rgba(15, 23, 42, 0.55)', glow: '#0f172a',
        });
      }
    } else if (status === 'stunned') {
      addEffect({ kind: 'ring', x: c.x, y: 102, r0: 8, r1: 64, color: '#fde047', core: '#ffffff', lineWidth: 3.5, dur: 0.32 });
    }
  }

  function playStatusExpire(side, status) {
    if (!state.enabled) return;
    const c = sideCenter(side);
    if (status === 'frozen') {
      // Dramatic ice block shatter explosion!
      addEffect({ kind: 'ring', x: c.x, y: c.y, r0: 16, r1: 115, color: '#7dd3fc', core: '#ffffff', lineWidth: 4.5, dur: 0.36 });
      for (let i = 0; i < 24; i++) {
        const a = rand(-Math.PI, Math.PI);
        const spd = rand(110, 340);
        addParticle({
          kind: 'shard',
          x: c.x + rand(-34, 34), y: c.y + rand(-75, 55),
          vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - rand(60, 140),
          ay: 560, bounce: true,
          rot: rand(0, 6.28), vrot: rand(-12, 12),
          size: rand(4.5, 9.5), life: rand(0.48, 0.85),
          color: i % 2 === 0 ? '#ffffff' : '#7dd3fc', glow: '#0284c7',
        });
      }
      for (let i = 0; i < 8; i++) {
        addParticle({
          kind: 'smoke', layer: 'normal',
          x: c.x + rand(-35, 35), y: c.y + rand(-40, 60),
          vx: rand(-60, 60), vy: rand(-50, 20),
          size: rand(12, 20), life: rand(0.45, 0.7),
          color: 'rgba(224,242,254,0.34)', glow: '#38bdf8',
        });
      }
    } else if (status === 'petrified') {
      // Stone statue crumble breakout!
      addEffect({ kind: 'ring', x: c.x, y: FLOOR_Y - 4, r0: 14, r1: 108, ellipseY: 0.28, color: '#d6d3d1', core: '#ffffff', lineWidth: 4, dur: 0.38 });
      for (let i = 0; i < 22; i++) {
        const a = rand(-Math.PI, 0.2);
        const spd = rand(100, 310);
        addParticle({
          kind: i % 3 === 0 ? 'smoke' : 'shard',
          layer: 'normal',
          x: c.x + rand(-36, 36), y: c.y + rand(-55, 65),
          vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 90,
          ay: 680, bounce: true,
          rot: rand(0, 6.28), vrot: rand(-11, 11),
          size: i % 3 === 0 ? rand(12, 20) : rand(4.5, 9),
          life: rand(0.48, 0.85),
          color: i % 3 === 0 ? 'rgba(168,162,158,0.45)' : (i % 2 === 0 ? '#a8a29e' : '#57534e'),
          glow: '#78716c',
        });
      }
    } else {
      addEffect({ kind: 'ring', x: c.x, y: c.y, r0: 18, r1: 68, color: '#94a3b8', core: '#ffffff', lineWidth: 2, dur: 0.28 });
    }
  }

  function emitStatuses(dt) {
    state.statusAccum += dt;
    if (state.statusAccum < 0.11) return;
    state.statusAccum = 0;

    ['P1', 'P2'].forEach((S) => {
      const st = state.statuses[S];
      if (!st) return;
      const c = sideCenter(S);
      if (st.burning) {
        addParticle({
          kind: Math.random() < 0.4 ? 'spark' : 'ember',
          x: c.x + rand(-42, 42), y: c.y + rand(-15, 82),
          vx: rand(-28, 28), vy: rand(-170, -70),
          swayAmp: rand(14, 28), swayFreq: rand(8, 14),
          size: rand(3, 6.5), life: rand(0.42, 0.78),
          color: Math.random() < 0.35 ? '#fef08a' : '#fb923c', glow: '#ef4444',
        });
      }
      if (st.frozen) {
        addParticle({
          kind: Math.random() < 0.35 ? 'smoke' : 'shard',
          layer: Math.random() < 0.35 ? 'normal' : 'add',
          x: c.x + rand(-48, 48), y: rand(95, FLOOR_Y - 8),
          vx: rand(-14, 14), vy: rand(10, 38),
          rot: rand(0, 6.28), vrot: rand(-3, 3),
          size: rand(3, 6), life: rand(0.55, 0.95),
          color: '#e0f2fe', glow: '#38bdf8',
        });
      }
      if (st.petrified && Math.random() < 0.55) {
        addParticle({
          kind: 'shard', layer: 'normal',
          x: c.x + rand(-40, 40), y: c.y + rand(-60, 50),
          vx: rand(-18, 18), vy: rand(20, 65), ay: 280, bounce: true,
          rot: rand(0, 6.28), vrot: rand(-5, 5),
          size: rand(2.5, 4.5), life: rand(0.45, 0.75),
          color: '#a8a29e', glow: '#57534e',
        });
      }
      if (st.paralyzed && Math.random() < 0.78) {
        const yA = c.y + rand(-85, 35);
        const yB = yA + rand(28, 82);
        addEffect({
          kind: 'lightning',
          x0: c.x + rand(-48, 48), y0: yA,
          x1: c.x + rand(-48, 48), y1: Math.min(FLOOR_Y - 4, yB),
          color: Math.random() < 0.3 ? '#38bdf8' : '#facc15',
          core: '#ffffff',
          dur: 0.13,
        });
        addParticle({
          kind: 'spark',
          x: c.x + rand(-40, 40), y: c.y + rand(-55, 55),
          vx: rand(-160, 160), vy: rand(-160, 60), ay: 340,
          size: rand(1.8, 3.2), life: 0.22,
          color: '#ffffff', glow: '#facc15',
        });
      }
      if (st.cursed) {
        addParticle({
          kind: 'orb',
          x: c.x + rand(-44, 44), y: FLOOR_Y - rand(0, 50),
          vx: rand(-18, 18), vy: rand(-95, -40),
          swayAmp: 18, swayFreq: 6,
          size: rand(4, 7.5), life: rand(0.65, 1.05),
          color: '#c084fc', glow: '#581c87',
        });
      }
      if (st.blinded && Math.random() < 0.7) {
        addParticle({
          kind: 'smoke', layer: 'normal',
          x: c.x + rand(-28, 28), y: 136 + rand(-14, 14),
          vx: rand(-22, 22), vy: rand(-26, -6),
          size: rand(7, 13), life: rand(0.45, 0.75),
          color: 'rgba(15, 23, 42, 0.42)', glow: '#334155',
        });
      }
    });
  }

  function drawPersistentStatuses(ctx, tSec) {
    ['P1', 'P2'].forEach((S) => {
      const st = state.statuses[S];
      if (!st) return;
      const c = sideCenter(S);
      const cx = c.x;

      // ── 1. FROZEN: Sculpted 3D Multi-Faceted Translucent Ice Prism ──
      if (st.frozen) {
        ctx.save();
        // Cold icy ground mist pool
        const mistG = ctx.createRadialGradient(cx, FLOOR_Y, 6, cx, FLOOR_Y, 82);
        mistG.addColorStop(0, 'rgba(186, 230, 253, 0.42)');
        mistG.addColorStop(0.6, 'rgba(56, 189, 248, 0.18)');
        mistG.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = mistG;
        ctx.beginPath();
        ctx.ellipse(cx, FLOOR_Y + 2, 82, 20, 0, 0, Math.PI * 2);
        ctx.fill();

        // Main outer crystal silhouette (asymmetric sculpted ice block)
        const topY = 86;
        const botY = FLOOR_Y + 4;
        const bodyG = ctx.createLinearGradient(cx - 64, topY, cx + 64, botY);
        bodyG.addColorStop(0, 'rgba(224, 242, 254, 0.34)');
        bodyG.addColorStop(0.35, 'rgba(125, 211, 252, 0.20)');
        bodyG.addColorStop(0.7, 'rgba(56, 189, 248, 0.28)');
        bodyG.addColorStop(1, 'rgba(14, 116, 144, 0.36)');

        ctx.beginPath();
        ctx.moveTo(cx - 56, botY);
        ctx.lineTo(cx - 64, 210);
        ctx.lineTo(cx - 42, 118);
        ctx.lineTo(cx - 8, topY);
        ctx.lineTo(cx + 38, 108);
        ctx.lineTo(cx + 62, 198);
        ctx.lineTo(cx + 54, botY);
        ctx.closePath();
        ctx.fillStyle = bodyG;
        ctx.fill();

        // Left bright crystal bevel facet
        ctx.beginPath();
        ctx.moveTo(cx - 56, botY);
        ctx.lineTo(cx - 64, 210);
        ctx.lineTo(cx - 42, 118);
        ctx.lineTo(cx - 8, topY);
        ctx.lineTo(cx - 18, 185);
        ctx.lineTo(cx - 28, botY);
        ctx.closePath();
        ctx.fillStyle = 'rgba(240, 249, 255, 0.20)';
        ctx.fill();

        // Right deeper cyan bevel facet
        ctx.beginPath();
        ctx.moveTo(cx + 38, 108);
        ctx.lineTo(cx + 62, 198);
        ctx.lineTo(cx + 54, botY);
        ctx.lineTo(cx + 22, botY);
        ctx.lineTo(cx + 28, 190);
        ctx.closePath();
        ctx.fillStyle = 'rgba(2, 132, 199, 0.18)';
        ctx.fill();

        // Diagonal glossy specular glass sheen streaks
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.beginPath();
        ctx.moveTo(cx - 34, 128);
        ctx.lineTo(cx - 12, 112);
        ctx.lineTo(cx + 30, 216);
        ctx.lineTo(cx + 12, 232);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.beginPath();
        ctx.moveTo(cx - 44, 186);
        ctx.lineTo(cx - 32, 174);
        ctx.lineTo(cx - 2, 252);
        ctx.lineTo(cx - 14, 264);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Internal crystalline fracture veins & crisp rim light
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 12;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 56, botY);
        ctx.lineTo(cx - 64, 210);
        ctx.lineTo(cx - 42, 118);
        ctx.lineTo(cx - 8, topY);
        ctx.lineTo(cx + 38, 108);
        ctx.lineTo(cx + 62, 198);
        ctx.lineTo(cx + 54, botY);
        ctx.closePath();
        ctx.stroke();

        // Subtle inner facet ridge lines
        ctx.shadowBlur = 4;
        ctx.strokeStyle = 'rgba(240, 249, 255, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx - 8, topY); ctx.lineTo(cx - 18, 185); ctx.lineTo(cx - 28, botY);
        ctx.moveTo(cx - 18, 185); ctx.lineTo(cx + 28, 190); ctx.lineTo(cx + 38, 108);
        ctx.moveTo(cx + 28, 190); ctx.lineTo(cx + 22, botY);
        ctx.moveTo(cx - 42, 118); ctx.lineTo(cx - 18, 185);
        ctx.stroke();

        // Jagged frozen base ice spikes anchoring the prism to the ground
        const baseSpikes = [
          [-68, 34, -14], [-42, 52, -6], [-12, 38, -2],
          [16, 42, 4], [46, 56, 8], [70, 32, 16],
        ];
        baseSpikes.forEach(([ox, h, lean]) => {
          ctx.beginPath();
          ctx.moveTo(cx + ox - 11, botY + 2);
          ctx.lineTo(cx + ox + lean, botY - h);
          ctx.lineTo(cx + ox + 11, botY + 2);
          ctx.closePath();
          ctx.fillStyle = 'rgba(186, 230, 253, 0.58)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(240, 249, 255, 0.85)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        });

        // Twinkling 4-point frost glints along facets
        ctx.globalCompositeOperation = 'lighter';
        const glints = [
          [cx - 42, 122, 0.0],
          [cx + 36, 112, 1.5],
          [cx - 54, 212, 3.1],
          [cx + 52, 200, 4.4],
        ];
        glints.forEach(([gx, gy, ph]) => {
          const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(tSec * 4.5 + ph), 2);
          ctx.globalAlpha = pulse;
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = '#7dd3fc';
          ctx.shadowBlur = 10;
          drawStar4(ctx, gx, gy, 8 * pulse + 3, 2 * pulse + 1);
        });
        ctx.restore();
      }

      // ── 2. PETRIFIED: Cracked Stone Base & Chiseled Fracture Veins ──
      if (st.petrified) {
        ctx.save();
        const botY = FLOOR_Y + 4;
        // Rocky crust chunks clamping the feet
        const rocks = [
          [-58, 34, 16], [-32, 46, 20], [0, 32, 22], [32, 48, 19], [56, 30, 15],
        ];
        rocks.forEach(([ox, h, w]) => {
          ctx.beginPath();
          ctx.moveTo(cx + ox - w, botY + 2);
          ctx.lineTo(cx + ox - w * 0.55, botY - h * 0.72);
          ctx.lineTo(cx + ox + w * 0.1, botY - h);
          ctx.lineTo(cx + ox + w * 0.7, botY - h * 0.6);
          ctx.lineTo(cx + ox + w, botY + 2);
          ctx.closePath();
          ctx.fillStyle = 'rgba(87, 83, 78, 0.78)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(214, 211, 209, 0.45)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        });

        // Chiseled dark fracture cracks creeping across torso
        const cracks = [
          [[cx - 18, 255], [cx - 6, 225], [cx - 16, 196], [cx + 4, 168]],
          [[cx - 6, 225], [cx + 14, 210], [cx + 26, 192]],
          [[cx + 18, 268], [cx + 6, 240], [cx + 22, 222]],
        ];
        cracks.forEach((pts) => {
          ctx.strokeStyle = 'rgba(28, 25, 23, 0.78)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
          ctx.stroke();

          ctx.strokeStyle = 'rgba(231, 229, 228, 0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x + 1.5, y) : ctx.lineTo(x + 1.5, y)));
          ctx.stroke();
        });
        ctx.restore();
      }

      // ── 3. BURNING: Volumetric Animated Flame Tongues Wrapping Fighter ──
      if (st.burning) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Warm scorching floor pool
        const fg = ctx.createRadialGradient(cx, FLOOR_Y, 6, cx, FLOOR_Y, 68);
        fg.addColorStop(0, 'rgba(251, 146, 60, 0.45)');
        fg.addColorStop(0.6, 'rgba(239, 68, 68, 0.22)');
        fg.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.ellipse(cx, FLOOR_Y + 2, 68, 16, 0, 0, Math.PI * 2);
        ctx.fill();

        const tongues = [
          { ox: -42, base: FLOOR_Y - 2, h: 68, w: 16, ph: 0.4 },
          { ox: -22, base: FLOOR_Y - 6, h: 95, w: 20, ph: 1.7 },
          { ox: 0,   base: FLOOR_Y - 4, h: 82, w: 22, ph: 3.1 },
          { ox: 24,  base: FLOOR_Y - 6, h: 98, w: 19, ph: 4.6 },
          { ox: 44,  base: FLOOR_Y - 2, h: 64, w: 15, ph: 5.9 },
          { ox: -30, base: 225,         h: 58, w: 14, ph: 2.3 },
          { ox: 30,  base: 220,         h: 54, w: 14, ph: 5.1 },
        ];
        tongues.forEach((f) => {
          const sway = Math.sin(tSec * 9.5 + f.ph) * 9 + Math.cos(tSec * 14 + f.ph) * 4;
          const h = f.h * (0.82 + 0.24 * Math.sin(tSec * 11 + f.ph * 2));
          const x0 = cx + f.ox;
          const y0 = f.base;
          const tipX = x0 + sway;
          const tipY = y0 - h;

          const grad = ctx.createLinearGradient(x0, y0, tipX, tipY);
          grad.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
          grad.addColorStop(0.45, 'rgba(249, 115, 22, 0.56)');
          grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(x0 - f.w, y0);
          ctx.quadraticCurveTo(x0 - f.w * 0.7, y0 - h * 0.52, tipX, tipY);
          ctx.quadraticCurveTo(x0 + f.w * 0.7, y0 - h * 0.52, x0 + f.w, y0);
          ctx.closePath();
          ctx.fill();
        });
        ctx.restore();
      }

      // ── 4. CURSED: Rotating Floor Arcane Hex Circle + Spiraling Wraith Ribbons ──
      if (st.cursed) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Perspective-tilted arcane hex circle beneath feet
        ctx.save();
        ctx.translate(cx, FLOOR_Y);
        ctx.scale(1, 0.28);
        ctx.rotate(tSec * 1.1);

        ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
        ctx.shadowColor = '#a855f7';
        ctx.shadowBlur = 14;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 68, 0, Math.PI * 2);
        ctx.stroke();

        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(233, 213, 255, 0.75)';
        ctx.beginPath();
        ctx.arc(0, 0, 52, 0, Math.PI * 2);
        ctx.stroke();

        // Dual overlapping hexagram triangles
        for (let tri = 0; tri < 2; tri++) {
          ctx.beginPath();
          for (let k = 0; k <= 3; k++) {
            const a = (k * Math.PI * 2) / 3 + (tri * Math.PI) / 3;
            const px = Math.cos(a) * 52;
            const py = Math.sin(a) * 52;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.restore();

        // Dual spiraling purple curse ribbons rising around fighter
        for (let r = 0; r < 2; r++) {
          ctx.strokeStyle = r === 0 ? 'rgba(192, 132, 252, 0.65)' : 'rgba(147, 51, 234, 0.55)';
          ctx.shadowColor = '#a855f7';
          ctx.shadowBlur = 10;
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (let i = 0; i <= 20; i++) {
            const u = i / 20;
            const ang = tSec * 3.8 + r * Math.PI + u * Math.PI * 2.4;
            const px = cx + Math.cos(ang) * (46 - u * 10);
            const py = FLOOR_Y - 12 - u * 155;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // ── 5. BLINDED: Dark Eclipse Mist + Glowing Shadow Blindfold Over Eyes ──
      if (st.blinded) {
        ctx.save();
        const eyeY = 136;
        // Dark swirling eclipse veil over head/eyes
        const dg = ctx.createRadialGradient(cx, eyeY, 4, cx, eyeY, 46);
        dg.addColorStop(0, 'rgba(15, 23, 42, 0.78)');
        dg.addColorStop(0.55, 'rgba(30, 41, 59, 0.42)');
        dg.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.ellipse(cx, eyeY, 46, 22, 0, 0, Math.PI * 2);
        ctx.fill();

        // Sleek pulsing eclipse eye-slash arc
        const pulse = 0.65 + 0.35 * Math.sin(tSec * 6);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(226, 232, 240, ${0.75 * pulse})`;
        ctx.shadowColor = '#94a3b8';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(cx - 32, eyeY + 8);
        ctx.quadraticCurveTo(cx, eyeY - 12, cx + 32, eyeY - 6);
        ctx.stroke();

        ctx.strokeStyle = `rgba(148, 163, 184, ${0.55 * pulse})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx - 28, eyeY - 8);
        ctx.quadraticCurveTo(cx, eyeY + 10, cx + 28, eyeY + 6);
        ctx.stroke();
        ctx.restore();
      }

      // ── 6. STUNNED: 3D Perspective Orbiting Halo + 4 Crisp 4-Point Anime Stars ──
      if (st.stunned) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const haloY = 94;
        // Orbit track glow
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.48)';
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cx, haloY, 42, 11, 0, 0, Math.PI * 2);
        ctx.stroke();

        // 4 anime stars orbiting with 3D front/back depth scaling
        const stars = [];
        for (let i = 0; i < 4; i++) {
          const a = tSec * 3.8 + (i * Math.PI) / 2;
          const depth = Math.sin(a); // -1 back .. +1 front
          stars.push({
            x: cx + Math.cos(a) * 42,
            y: haloY + depth * 11,
            depth,
            col: i % 2 === 0 ? '#fde047' : '#7dd3fc',
          });
        }
        stars.sort((a, b) => a.depth - b.depth);
        stars.forEach((s) => {
          const sc = 0.72 + (s.depth + 1) * 0.28;
          ctx.globalAlpha = 0.55 + (s.depth + 1) * 0.22;
          ctx.fillStyle = s.col;
          ctx.shadowColor = s.col;
          ctx.shadowBlur = 10;
          drawStar4(ctx, s.x, s.y, 9.5 * sc, 3.2 * sc);
          ctx.fillStyle = '#ffffff';
          drawStar4(ctx, s.x, s.y, 4.5 * sc, 1.5 * sc);
        });
        ctx.restore();
      }

      // ── 7. PARALYZED: Pulsing Static Field Ring ──
      if (st.paralyzed) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const flick = 0.45 + 0.55 * Math.abs(Math.sin(tSec * 22));
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.42 * flick})`;
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 12;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.ellipse(cx, FLOOR_Y, 56, 14, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    });
  }

  // ── Render Primitives ────────────────────────────────────────────────────
  function drawEffect(ctx, fx) {
    const t = Math.min(1, fx.age / fx.dur);
    const inv = 1 - t;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (fx.kind === 'ring') {
      const ease = 1 - Math.pow(1 - t, 3);
      const r = fx.r0 + (fx.r1 - fx.r0) * ease;
      const ey = fx.ellipseY || 1;
      ctx.globalAlpha = inv * 0.9;
      ctx.strokeStyle = fx.color;
      ctx.shadowColor = fx.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = (fx.lineWidth || 3) * (1 - t * 0.6);
      ctx.beginPath();
      ctx.ellipse(fx.x, fx.y, r, r * ey, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = fx.core || '#ffffff';
      ctx.lineWidth = Math.max(1, (fx.lineWidth || 3) * 0.4 * inv);
      ctx.beginPath();
      ctx.ellipse(fx.x, fx.y, r * 0.94, r * 0.94 * ey, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'crescent') {
      const sweep = Math.min(1, t * 2.2);
      const fade = t < 0.35 ? 1 : Math.max(0, 1 - (t - 0.35) / 0.65);
      const curEnd = fx.startAngle + (fx.endAngle - fx.startAngle) * sweep;
      const segs = 18;
      ctx.globalAlpha = fade;
      ctx.shadowColor = fx.color;
      ctx.shadowBlur = 18;

      const drawArcRibbon = (thick, col) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const a = fx.startAngle + (curEnd - fx.startAngle) * u;
          const w = Math.sin(u * Math.PI) * thick * (0.4 + 0.6 * fade);
          const x = fx.x + Math.cos(a) * (fx.radius + w);
          const y = fx.y + Math.sin(a) * (fx.radius + w);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        for (let i = segs; i >= 0; i--) {
          const u = i / segs;
          const a = fx.startAngle + (curEnd - fx.startAngle) * u;
          const w = Math.sin(u * Math.PI) * thick * 0.35;
          const x = fx.x + Math.cos(a) * (fx.radius - w);
          const y = fx.y + Math.sin(a) * (fx.radius - w);
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      };

      drawArcRibbon(fx.thickness || 10, fx.color);
      drawArcRibbon((fx.thickness || 10) * 0.45, fx.core || '#ffffff');
    } else if (fx.kind === 'claw') {
      const fade = t < 0.3 ? 1 : 1 - (t - 0.3) / 0.7;
      const prog = Math.min(1, t * 2.8);
      const s = fx.scale || 1;
      ctx.globalAlpha = fade;
      ctx.shadowColor = fx.color;
      ctx.shadowBlur = 14;
      [-1, 0, 1].forEach((lane) => {
        const ox = fx.x + lane * 16 * s;
        const oy = fx.y + lane * 14 * s;
        const dx = fx.dir * 58 * s;
        const dy = 48 * s;
        const x0 = ox - dx * 0.55;
        const y0 = oy - dy * 0.55;
        const x1 = x0 + dx * prog;
        const y1 = y0 + dy * prog;
        const cx = (x0 + x1) * 0.5 + fx.dir * 16 * s;
        const cy = (y0 + y1) * 0.5 - 12 * s;

        ctx.strokeStyle = fx.color;
        ctx.lineWidth = (7 - Math.abs(lane) * 1.5) * s * fade;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.stroke();

        ctx.strokeStyle = fx.core || '#ffffff';
        ctx.lineWidth = Math.max(1.2, 2.5 * s * fade);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cx, cy, x1, y1);
        ctx.stroke();
      });
    } else if (fx.kind === 'arrow') {
      const ease = t;
      const headX = fx.x0 + (fx.x1 - fx.x0) * ease;
      const headY = fx.y0 + (fx.y1 - fx.y0) * ease;
      const tailT = Math.max(0, ease - 0.38);
      const tailX = fx.x0 + (fx.x1 - fx.x0) * tailT;
      const tailY = fx.y0 + (fx.y1 - fx.y0) * tailT;
      const ang = Math.atan2(fx.y1 - fx.y0, fx.x1 - fx.x0);
      const fade = t > 0.85 ? (1 - t) / 0.15 : 1;

      ctx.globalAlpha = fade;
      const grad = ctx.createLinearGradient(tailX, tailY, headX, headY);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.65, fx.color);
      grad.addColorStop(1, fx.core || '#ffffff');
      ctx.strokeStyle = grad;
      ctx.shadowColor = fx.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = fx.width || 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(headX, headY);
      ctx.stroke();

      // Glowing arrowhead diamond
      ctx.save();
      ctx.translate(headX, headY);
      ctx.rotate(ang);
      ctx.fillStyle = fx.core || '#ffffff';
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-4, -5);
      ctx.lineTo(0, 0);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (fx.kind === 'projectile') {
      const ease = t;
      const arc = fx.arcY !== undefined ? fx.arcY : -32;
      const x = fx.x0 + (fx.x1 - fx.x0) * ease;
      const y = fx.y0 + (fx.y1 - fx.y0) * ease + Math.sin(ease * Math.PI) * arc;
      const prevT = Math.max(0, ease - 0.18);
      const px = fx.x0 + (fx.x1 - fx.x0) * prevT;
      const py = fx.y0 + (fx.y1 - fx.y0) * prevT + Math.sin(prevT * Math.PI) * arc;
      const sz = fx.size || 16;

      // Glowing wake ribbon
      const grad = ctx.createLinearGradient(px, py, x, y);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.55, fx.deep);
      grad.addColorStop(1, fx.color);
      ctx.strokeStyle = grad;
      ctx.lineWidth = sz * 1.15;
      ctx.lineCap = 'round';
      ctx.shadowColor = fx.color;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(x, y);
      ctx.stroke();

      // Core orb + star flare
      const rg = ctx.createRadialGradient(x, y, 1, x, y, sz * 1.35);
      rg.addColorStop(0, fx.core);
      rg.addColorStop(0.45, fx.color);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, sz * 1.35, 0, Math.PI * 2);
      ctx.fill();

      // Emit trailing particles smoothly during flight
      if (Math.random() < 0.72) {
        addParticle({
          kind: fx.element === 'wind' ? 'leaf' : (fx.element === 'water' || fx.element === 'earth' ? 'shard' : 'ember'),
          x: x + rand(-6, 6), y: y + rand(-6, 6),
          vx: (px - x) * 2 + rand(-30, 30), vy: rand(-45, 45),
          size: rand(2.5, 5.5), life: rand(0.22, 0.38),
          color: Math.random() < 0.4 ? fx.core : fx.color, glow: fx.deep,
        });
      }
    } else if (fx.kind === 'pillar') {
      const grow = Math.min(1, t * 4.5);
      const fade = t < 0.35 ? 1 : Math.max(0, 1 - (t - 0.35) / 0.65);
      const w = fx.width * (0.65 + 0.35 * Math.sin(t * Math.PI)) * (0.4 + 0.6 * fade);
      const h = fx.height * grow;
      const topY = fx.style === 'holy' ? Math.max(0, fx.y - fx.height) : fx.y - h;
      const botY = fx.style === 'holy' ? topY + h : fx.y;

      ctx.globalAlpha = fade * 0.9;
      const g = ctx.createLinearGradient(fx.x - w, 0, fx.x + w, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.25, fx.deep);
      g.addColorStop(0.5, fx.core);
      g.addColorStop(0.75, fx.deep);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(fx.x - w, topY, w * 2, botY - topY);

      // Swirling helical bands for wind / fire / holy
      ctx.strokeStyle = fx.core;
      ctx.shadowColor = fx.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = fx.style === 'wind' ? 3.5 : 2.5;
      const bands = fx.style === 'wind' ? 4 : 3;
      for (let b = 0; b < bands; b++) {
        const yBand = botY - ((t * 1.6 + b / bands) % 1) * (botY - topY);
        const rw = w * (0.8 + 0.35 * Math.sin(b + t * 8));
        ctx.beginPath();
        ctx.ellipse(fx.x, yBand, rw, rw * 0.24, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (fx.kind === 'spikes') {
      const grow = Math.min(1, t * 5);
      const fade = t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.45);
      ctx.globalAlpha = fade;
      ctx.shadowColor = fx.color;
      ctx.shadowBlur = 12;
      for (let i = 0; i < fx.count; i++) {
        const u = fx.count === 1 ? 0 : (i / (fx.count - 1)) * 2 - 1;
        const sx = fx.x + u * fx.spread;
        const sh = fx.maxHeight * (1 - Math.abs(u) * 0.35) * grow;
        const sw = (fx.style === 'ice' ? 14 : 18) * (1 - Math.abs(u) * 0.2);
        const lean = u * 18;
        ctx.fillStyle = fx.deep;
        ctx.beginPath();
        ctx.moveTo(sx - sw, fx.y + 4);
        ctx.lineTo(sx + lean, fx.y - sh);
        ctx.lineTo(sx + sw, fx.y + 4);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = fx.core;
        ctx.beginPath();
        ctx.moveTo(sx - sw * 0.35, fx.y + 4);
        ctx.lineTo(sx + lean, fx.y - sh);
        ctx.lineTo(sx + sw * 0.15, fx.y + 4);
        ctx.closePath();
        ctx.fill();
      }
    } else if (fx.kind === 'vortex') {
      const fade = t < 0.4 ? t / 0.4 : 1 - (t - 0.4) / 0.6;
      const r = fx.radius * (0.5 + 0.5 * Math.sin(t * Math.PI));
      ctx.globalAlpha = fade;
      // Dark singularity core (normal composite briefly)
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      const dg = ctx.createRadialGradient(fx.x, fx.y, 2, fx.x, fx.y, r * 0.72);
      dg.addColorStop(0, 'rgba(15, 5, 35, 0.88)');
      dg.addColorStop(0.65, 'rgba(88, 28, 135, 0.45)');
      dg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = fx.color;
      ctx.shadowColor = fx.color;
      ctx.shadowBlur = 16;
      ctx.lineWidth = 3;
      for (let arm = 0; arm < 5; arm++) {
        const baseA = (arm / 5) * Math.PI * 2 + t * 9;
        ctx.beginPath();
        for (let s = 0; s <= 12; s++) {
          const u = s / 12;
          const a = baseA + u * 2.2;
          const rr = r * (0.15 + u * 0.85);
          const x = fx.x + Math.cos(a) * rr;
          const y = fx.y + Math.sin(a) * rr;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (fx.kind === 'lightning') {
      const fade = 1 - t;
      ctx.globalAlpha = fade;
      ctx.shadowColor = fx.color;
      ctx.shadowBlur = 14;
      const segs = 7;
      const pts = [{ x: fx.x0, y: fx.y0 }];
      for (let i = 1; i < segs; i++) {
        const u = i / segs;
        pts.push({
          x: fx.x0 + (fx.x1 - fx.x0) * u + rand(-18, 18),
          y: fx.y0 + (fx.y1 - fx.y0) * u + rand(-12, 12),
        });
      }
      pts.push({ x: fx.x1, y: fx.y1 });

      const strokePts = (lw, col) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();
      };
      strokePts(5 * fade, fx.color);
      strokePts(2 * fade, fx.core || '#ffffff');
    } else if (fx.kind === 'hexShield') {
      const ease = 1 - Math.pow(1 - t, 3);
      const r = fx.r0 + (fx.r1 - fx.r0) * ease;
      const fade = 1 - t;
      ctx.globalAlpha = fade * 0.9;
      ctx.strokeStyle = fx.color;
      ctx.shadowColor = fx.color;
      ctx.shadowBlur = 16;
      ctx.lineWidth = 3 * fade;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * Math.PI * 2 + t * 0.8;
        const x = fx.x + Math.cos(a) * r;
        const y = fx.y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = fx.core;
      ctx.lineWidth = 1.5 * fade;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, r * 0.82, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'homingOrb') {
      const u = t;
      const mu = 1 - u;
      const ctrlX = (fx.x0 + fx.x1) * 0.5;
      const x = mu * mu * fx.x0 + 2 * mu * u * ctrlX + u * u * fx.x1;
      const y = mu * mu * fx.y0 + 2 * mu * u * fx.ctrlY + u * u * fx.y1;
      const rg = ctx.createRadialGradient(x, y, 1, x, y, 11);
      rg.addColorStop(0, fx.core);
      rg.addColorStop(0.5, fx.color);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fill();
      if (Math.random() < 0.65) {
        addParticle({
          kind: 'orb', x, y, vx: rand(-20, 20), vy: rand(-20, 20),
          size: 4, life: 0.22, color: fx.color, glow: fx.color,
        });
      }
    } else if (fx.kind === 'callout') {
      const pop = t < 0.18 ? (0.55 + (t / 0.18) * 0.6) : (t < 0.30 ? (1.15 - ((t - 0.18) / 0.12) * 0.15) : 1.0);
      const fade = t < 0.68 ? 1.0 : Math.max(0, 1 - (t - 0.68) / 0.32);
      const rise = t * 24;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = fade;
      ctx.translate(fx.x, fx.y - rise);
      ctx.scale(pop, pop);
      ctx.font = '900 18px "Outfit", "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.shadowColor = fx.glow || fx.color;
      ctx.shadowBlur = 16;
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(8, 12, 24, 0.92)';
      ctx.strokeText(fx.text || '', 0, 0);
      ctx.fillStyle = fx.color || '#ffffff';
      ctx.fillText(fx.text || '', 0, 0);
    }

    ctx.restore();
  }

  function drawParticle(ctx, pt) {
    const t = pt.age / pt.life;
    const inv = Math.max(0, 1 - t);
    const sz = pt.size + (pt.endSize - pt.size) * t;
    if (sz <= 0.1 || inv <= 0.01) return;

    ctx.save();
    ctx.globalCompositeOperation = pt.layer === 'normal' ? 'source-over' : 'lighter';
    ctx.globalAlpha = pt.alpha * inv;

    if (pt.kind === 'spark') {
      const tailX = pt.x - pt.vx * 0.032;
      const tailY = pt.y - pt.vy * 0.032;
      ctx.strokeStyle = pt.color;
      ctx.shadowColor = pt.glow;
      ctx.shadowBlur = 8;
      ctx.lineWidth = sz;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    } else if (pt.kind === 'shard') {
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.fillStyle = pt.color;
      ctx.shadowColor = pt.glow;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(0, -sz * 1.4);
      ctx.lineTo(sz * 0.75, 0);
      ctx.lineTo(0, sz * 1.4);
      ctx.lineTo(-sz * 0.75, 0);
      ctx.closePath();
      ctx.fill();
    } else if (pt.kind === 'leaf') {
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.fillStyle = pt.color;
      ctx.shadowColor = pt.glow;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.ellipse(0, 0, sz * 1.4, sz * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.kind === 'smoke') {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, sz * (1 + t * 0.9), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // orb / ember
      const rg = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, sz * 1.7);
      rg.addColorStop(0, pt.color);
      rg.addColorStop(0.55, pt.glow);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, sz * 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function tick(ts) {
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - state.lastTs) / 1000));
    state.lastTs = ts;

    if (state.hitstopMs > 0) {
      state.hitstopMs -= rawDt * 1000;
      state.rafId = requestAnimationFrame(tick);
      return;
    }

    const dt = rawDt;
    emitAmbient(dt);
    emitStatuses(dt);

    // Update particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.age += dt;
      if (pt.age >= pt.life) {
        state.particles.splice(i, 1);
        continue;
      }
      pt.vx = (pt.vx + pt.ax * dt) * Math.pow(pt.drag, dt * 60);
      pt.vy = (pt.vy + pt.ay * dt) * Math.pow(pt.drag, dt * 60);
      pt.x += pt.vx * dt + (pt.swayAmp ? Math.sin(pt.age * pt.swayFreq + pt.phase) * pt.swayAmp * dt : 0);
      pt.y += pt.vy * dt;
      pt.rot += pt.vrot * dt;
      if (pt.bounce && pt.y > FLOOR_Y) {
        pt.y = FLOOR_Y;
        pt.vy = -Math.abs(pt.vy) * 0.42;
        pt.vx *= 0.72;
      }
    }

    // Update effects
    for (let i = state.effects.length - 1; i >= 0; i--) {
      const fx = state.effects[i];
      fx.age += dt;
      if (fx.age >= fx.dur) {
        state.effects.splice(i, 1);
      }
    }

    // Draw frame
    const ctx = state.ctx;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.clearRect(0, 0, STAGE_W, STAGE_H);

    // Normal-layer particles (dust/smoke) first
    for (let i = 0; i < state.particles.length; i++) {
      if (state.particles[i].layer === 'normal') drawParticle(ctx, state.particles[i]);
    }
    // Persistent status overlays (3D ice prism, cracked stone, flames, curse circle, blind veil, stun stars)
    drawPersistentStatuses(ctx, ts * 0.001);
    // Procedural effects
    for (let i = 0; i < state.effects.length; i++) {
      drawEffect(ctx, state.effects[i]);
    }
    // Additive-layer particles
    for (let i = 0; i < state.particles.length; i++) {
      if (state.particles[i].layer !== 'normal') drawParticle(ctx, state.particles[i]);
    }

    const hasStatuses = Object.keys(state.statuses.P1).length > 0 || Object.keys(state.statuses.P2).length > 0;
    const hasArenaWeather = state.arena && state.arena !== 'colosseum';
    if (state.particles.length > 0 || state.effects.length > 0 || state.activeBattle || hasStatuses || hasArenaWeather) {
      state.rafId = requestAnimationFrame(tick);
    } else {
      state.rafId = null;
    }
  }

  window.BattleVFX = {
    get enabled() { return state.enabled; },
    setEnabled,
    reset,
    setAmbient,
    setArena,
    setStatuses,
    playStatusApply,
    playStatusExpire,
    playComboReaction,
    playCleanse,
    playBuffApply,
    triggerHitstop,
    triggerCameraZoom,
    triggerDimSpotlight,
    playUltimateCutIn,
    playAkumaShunGokuSatsu,
    playArcherAttack,
    playMagicProjectile,
    playMeleeSlash,
    playElementImpact,
    playShieldActivate,
    playBlockSparks,
    playThornsCounter,
    playHealBurst,
    playLifestealDrain,
    playKOImpact,
    playVictoryCelebration,
  };
})();
