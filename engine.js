// ============================================================
// Sword & Magic Sim Engine v1.0.0 — engine.js
// ============================================================

const PASSIVE_NAMES = {
  thorns: '反彈傷害',
  crit_bonus: '爆擊加成',
  lifedrain: '普攻吸血',
  berserker: '背水一戰',
  regen: '自動回復'
};

const STATUS_NAMES = {
  burning: '燃燒',
  frozen: '冰凍',
  petrified: '石化',
  paralyzed: '麻痺',
  cursed: '詛咒',
  blinded: '致盲',
  stunned: '暈眩'
};


// ── Runtime state ────────────────────────────────────────────
let logQueue = [];
let logEl;
let p1Fighter, p2Fighter;

let replayState = { P1: { statuses: {} }, P2: { statuses: {} } };
let _simRunId = 0;

// ── Multi-Pose Sprite Sheet Registry & Animation Controller ───────────────
const SPRITE_POSES = ['idle', 'cast', 'attack', 'hit', 'ko', 'victory'];

function makeSpriteSet(dir) {
  const out = {};
  SPRITE_POSES.forEach(p => { out[p] = `sprites/${dir}/${p}.png`; });
  return out;
}

const BUILTIN_SPRITES = {
  '殺意豪鬼':     makeSpriteSet('humanoid_akuma'),
  '骸骨騎士':     makeSpriteSet('undead_attack'),
  '聖光魔導士':   makeSpriteSet('humanoid_magic'),
  '龍族女騎士':   makeSpriteSet('dragon_female_warrior'),
  '魅影女術士':   makeSpriteSet('demon_female_magic'),
  '魔焰女戰士':   makeSpriteSet('demon_female_warrior'),
  '冰龍女法師':   makeSpriteSet('dragon_female_magic'),
  '聖弓女獵手':   makeSpriteSet('humanoid_female_archer'),
  '聖炎女魔導士': makeSpriteSet('humanoid_female_magic'),
  '岩壁守護者':   makeSpriteSet('humanoid_sustain'),
  '疾風荊棘手':   makeSpriteSet('plant_attack'),
  '疾風藤蔓弓手': makeSpriteSet('plant_female_archer'),
  '水精靈師':     makeSpriteSet('plant_magic'),
  '古樹靈':       makeSpriteSet('plant_sustain'),
  '亡骨女弓手':   makeSpriteSet('undead_female_archer'),
  '冥骨女巫':     makeSpriteSet('undead_female_magic'),
  '暗影死靈師':   makeSpriteSet('undead_magic'),
  '腐土不滅者':   makeSpriteSet('undead_sustain'),
  '炎鬼武士':     makeSpriteSet('demon_attack'),
  '暗影巫師':     makeSpriteSet('demon_magic'),
  '虛空魔將':     makeSpriteSet('demon_sustain'),
  '疾風龍牙士':   makeSpriteSet('dragon_attack'),
  '炎龍術士':     makeSpriteSet('dragon_magic'),
  '冰龍護衛':     makeSpriteSet('dragon_sustain'),
  '烈焰劍士':     makeSpriteSet('humanoid_attack'),
  '翠葉精靈師':   makeSpriteSet('plant_female_magic'),
};

const SPRITE_SHOWCASE_PAIRS = [
  ['humanoid_akuma', 'undead_attack'],
  ['humanoid_magic', 'dragon_female_warrior'],
  ['demon_female_warrior', 'dragon_female_magic'],
  ['humanoid_female_archer', 'demon_female_magic'],
  ['demon_attack', 'humanoid_attack'],
  ['dragon_attack', 'plant_attack'],
  ['dragon_magic', 'humanoid_female_magic'],
  ['dragon_sustain', 'demon_sustain'],
  ['plant_female_magic', 'undead_female_magic'],
  ['humanoid_sustain', 'undead_sustain'],
  ['plant_female_archer', 'undead_female_archer'],
  ['plant_magic', 'demon_magic'],
  ['plant_sustain', 'undead_magic'],
];
let _showcasePairIdx = 0;

const _charAnimState = {
  P1: { hasSprites: false, isFullBody: false, pose: 'idle', locked: false, timers: {} },
  P2: { hasSprites: false, isFullBody: false, pose: 'idle', locked: false, timers: {} },
};
const _lastAttackByTarget = { P1: null, P2: null };

function _normSide(side) {
  return (side === 'P1' || side === 'p1') ? 'P1' : 'P2';
}

function _getStageParts(side) {
  const S = _normSide(side);
  const node = document.getElementById(S === 'P1' ? 'p1-stage-node' : 'p2-stage-node');
  if (!node) return null;
  return {
    side: S,
    node,
    auraBack: node.querySelector('.char-aura-layer'),
    motion: node.querySelector('.char-motion-layer'),
    facing: node.querySelector('.char-facing-layer'),
    graphic: node.querySelector('.char-graphic-wrap'),
    auraFront: node.querySelector('.char-front-aura-layer'),
  };
}

function clearCharTimers(side) {
  const S = _normSide(side);
  const timers = _charAnimState[S].timers;
  Object.keys(timers).forEach(k => { clearTimeout(timers[k]); delete timers[k]; });
}

function resetAllCharAnims() {
  if (window.BattleVFX) window.BattleVFX.reset();
  ['P1', 'P2'].forEach(S => {
    clearCharTimers(S);
    _charAnimState[S].pose = 'idle';
    _charAnimState[S].locked = false;
    _lastAttackByTarget[S] = null;
    const parts = _getStageParts(S);
    if (!parts) return;
    parts.node.style.transform = S === 'P1' ? 'translate(140px, 160px)' : 'translate(540px, 160px)';
    if (parts.motion) {
      parts.motion.className.baseVal = 'char-motion-layer';
    }
    if (parts.graphic) {
      parts.graphic.className.baseVal = 'char-graphic-wrap';
    }
    if (parts.auraBack) parts.auraBack.innerHTML = '';
    if (parts.auraFront) parts.auraFront.innerHTML = '';
  });
}

function _isRangedArcher(fighter, skillName) {
  const name = fighter?.meta?.name || '';
  const sk = skillName || '';
  if (name.includes('弓手') || name.includes('獵手')) return true;
  if (sk.includes('箭') || sk.includes('矢') || sk.includes('狙擊') || sk.includes('連射')) return true;
  return false;
}

function _getMeleeStyle(fighter, skillName) {
  const name = fighter?.meta?.name || '';
  const sk = skillName || '';
  if (name.includes('龍牙') || name.includes('荊棘') || sk.includes('爪') || sk.includes('荊棘')) return 'claw';
  if (name.includes('豪鬼') || sk.includes('波動') || sk.includes('昇龍') || sk.includes('瞬獄') || sk.includes('樹幹') || sk.includes('地碎') || sk.includes('岩石')) return 'martial';
  return 'blade';
}

function _isUltimateSkill(fighter, skillName) {
  if (!skillName) return false;
  if (skillName === '瞬獄殺') return true;
  const skills = fighter?.skills || [];
  const idx = skills.findIndex(s => s.name === skillName);
  if (idx === -1) return false;
  const sk = skills[idx];
  if (sk.skill_type && sk.skill_type !== 'damage' && sk.skill_type !== 'lifesteal') return false;
  if ((sk.base_damage || 0) >= 680) return true;
  if (sk.condition && sk.condition !== 'always') return true;
  return idx === skills.length - 1 && (sk.base_damage || 0) >= 560;
}

function setCharPose(side, pose, revertMs = 0, forceLock = false) {
  const S = _normSide(side);
  const st = _charAnimState[S];
  if (st.locked && !forceLock) return;
  if (forceLock) st.locked = true;

  if (st.timers.poseRevert) {
    clearTimeout(st.timers.poseRevert);
    delete st.timers.poseRevert;
  }

  st.pose = pose;
  const parts = _getStageParts(S);
  if (!parts || !parts.graphic) return;

  if (st.hasSprites) {
    const frames = parts.graphic.querySelectorAll('.sprite-frame');
    let matched = false;
    frames.forEach(img => {
      const isTarget = img.getAttribute('data-pose') === pose;
      img.classList.toggle('is-active', isTarget);
      if (isTarget) matched = true;
    });
    if (!matched) {
      const fallback = parts.graphic.querySelector('.sprite-frame[data-pose="idle"]');
      if (fallback) fallback.classList.add('is-active');
    }
  }

  if (revertMs > 0 && !st.locked) {
    st.timers.poseRevert = setTimeout(() => {
      if (!st.locked) {
        const statuses = replayState[S]?.statuses || {};
        if (!statuses.frozen && !statuses.petrified) {
          setCharPose(S, 'idle', 0);
        }
      }
    }, revertMs);
  }
}

function triggerMotionClass(side, layer, cls, durationMs) {
  const S = _normSide(side);
  const st = _charAnimState[S];
  if (st.locked && !cls.startsWith('anim-ko') && cls !== 'anim-victory') return;
  const parts = _getStageParts(S);
  if (!parts) return;
  const el = layer === 'motion' ? parts.motion : parts.graphic;
  if (!el) return;

  const conflictMap = {
    motion: [
      'enter-p1', 'enter-p2',
      'anim-hit-p1', 'anim-hit-p2',
      'anim-crit-hit-p1', 'anim-crit-hit-p2',
      'dodge-p1', 'dodge-p2',
      'miss-evade-p1', 'miss-evade-p2',
      'anim-ko-sprite-p1', 'anim-ko-sprite-p2',
      'anim-ko-fallback-p1', 'anim-ko-fallback-p2',
    ],
    graphic: [
      'anim-casting', 'anim-windup', 'anim-strike',
      'anim-magic-release', 'anim-heal', 'anim-victory',
    ],
  };

  const timerKey = `cls_${layer}`;
  if (st.timers[timerKey]) {
    clearTimeout(st.timers[timerKey]);
    delete st.timers[timerKey];
  }

  (conflictMap[layer] || []).forEach(c => el.classList.remove(c));
  el.getBoundingClientRect(); // force SVG reflow to restart animation cleanly
  el.classList.add(cls);

  if (durationMs > 0) {
    st.timers[timerKey] = setTimeout(() => {
      el.classList.remove(cls);
      delete st.timers[timerKey];
    }, durationMs);
  }
}

function showCastCircle(side, element) {
  const S = _normSide(side);
  const parts = _getStageParts(S);
  if (!parts || !parts.auraBack) return;
  hideCastCircle(S);
  const color = ELEM_COLOR[element] || '#38bdf8';
  const glow  = ELEM_GLOW[element]  || '#3b82f6';
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'cast-circle-fx');
  g.setAttribute('data-fx', 'cast-circle');
  g.innerHTML = `
    <ellipse cx="60" cy="140" rx="68" ry="18" fill="${color}" fill-opacity="0.16" stroke="${color}" stroke-width="2" filter="drop-shadow(0 0 8px ${glow})" />
    <ellipse cx="60" cy="140" rx="52" ry="13" fill="none" stroke="${color}" stroke-width="1.8" stroke-dasharray="10 6" class="cast-ring-spin" />
    <circle cx="28" cy="132" r="3" fill="${color}" class="cast-mote" style="animation-delay:0s" />
    <circle cx="60" cy="138" r="2.5" fill="${color}" class="cast-mote" style="animation-delay:0.25s" />
    <circle cx="92" cy="132" r="3" fill="${color}" class="cast-mote" style="animation-delay:0.5s" />
  `;
  parts.auraBack.appendChild(g);
}

function hideCastCircle(side) {
  const S = _normSide(side);
  const parts = _getStageParts(S);
  if (!parts || !parts.auraBack) return;
  parts.auraBack.querySelectorAll('[data-fx="cast-circle"]').forEach(el => el.remove());
  if (parts.graphic) parts.graphic.classList.remove('anim-casting');
}

function showShieldDome(side, element) {
  const S = _normSide(side);
  const parts = _getStageParts(S);
  if (!parts || !parts.auraFront) return;
  hideShieldDome(S);
  const color = ELEM_COLOR[element] || '#38bdf8';
  const isTall = _charAnimState[S].hasSprites || _charAnimState[S].isFullBody;
  const cy = isTall ? 35 : 60;
  const rx = isTall ? 78 : 66;
  const ry = isTall ? 115 : 68;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'shield-dome-fx');
  g.setAttribute('data-fx', 'shield-dome');
  g.innerHTML = `
    <ellipse cx="60" cy="${cy}" rx="${rx}" ry="${ry}" fill="${color}" fill-opacity="0.10" stroke="${color}" stroke-width="2.5" stroke-dasharray="10 5" filter="drop-shadow(0 0 8px ${color})" />
  `;
  parts.auraFront.appendChild(g);
}

function hideShieldDome(side) {
  const S = _normSide(side);
  const parts = _getStageParts(S);
  if (!parts || !parts.auraFront) return;
  parts.auraFront.querySelectorAll('[data-fx="shield-dome"]').forEach(el => el.remove());
}

function showHealPillar(side, color, amount) {
  const S = _normSide(side);
  const parts = _getStageParts(S);
  if (parts && parts.auraBack) {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', '10');
    rect.setAttribute('y', '-120');
    rect.setAttribute('width', '100');
    rect.setAttribute('height', '265');
    rect.setAttribute('rx', '40');
    rect.setAttribute('fill', color);
    rect.setAttribute('opacity', '0.28');
    rect.setAttribute('class', 'heal-pillar-fx');
    parts.auraBack.appendChild(rect);
    setTimeout(() => rect.remove(), 680);
  }
  if (amount && amount > 0) {
    const tx = S === 'P1' ? 200 : 600;
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    t.setAttribute('x', tx);
    t.setAttribute('y', 165);
    t.setAttribute('fill', color);
    t.setAttribute('class', 'heal-num-text');
    t.textContent = `+${amount}`;
    document.getElementById('fx-fg-layer')?.appendChild(t);
    setTimeout(() => t.remove(), 880);
  }
}

function showVictoryEffect(side) {
  const S = _normSide(side);
  const parts = _getStageParts(S);
  if (!parts || !parts.auraBack) return;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('data-fx', 'victory-fx');
  g.innerHTML = `
    <rect x="-10" y="-170" width="140" height="320" rx="60" fill="#fde047" fill-opacity="0.16" class="victory-beam-fx" />
    <ellipse cx="60" cy="140" rx="76" ry="20" fill="#facc15" fill-opacity="0.28" stroke="#fde047" stroke-width="2" class="victory-beam-fx" />
  `;
  for (let i = 0; i < 6; i++) {
    const sp = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    sp.setAttribute('x', String(15 + i * 18));
    sp.setAttribute('y', String(130 - (i % 2) * 20));
    sp.setAttribute('font-size', i % 2 === 0 ? '14' : '11');
    sp.setAttribute('fill', '#fde047');
    sp.setAttribute('class', 'victory-sparkle');
    sp.style.animationDelay = `${(i * 0.22).toFixed(2)}s`;
    sp.textContent = '✦';
    g.appendChild(sp);
  }
  parts.auraBack.appendChild(g);
}

function playEntranceAnim() {
  triggerMotionClass('P1', 'motion', 'enter-p1', 580);
  triggerMotionClass('P2', 'motion', 'enter-p2', 580);
  // Subtle landing dust puffs
  const fxBg = document.getElementById('fx-bg-layer');
  if (!fxBg) return;
  setTimeout(() => {
    [200, 600].forEach(cx => {
      for (let i = 0; i < 5; i++) {
        const dust = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dust.setAttribute('cx', cx + (Math.random() - 0.5) * 60);
        dust.setAttribute('cy', 298 + (Math.random() - 0.5) * 8);
        dust.setAttribute('r', String(4 + Math.random() * 5));
        dust.setAttribute('fill', 'rgba(226,232,240,0.45)');
        dust.setAttribute('class', 'elem-particle');
        dust.style.setProperty('--dx', `${(Math.random() - 0.5) * 45}px`);
        dust.style.setProperty('--dy', `${-10 - Math.random() * 18}px`);
        dust.style.setProperty('--dur', '0.45s');
        fxBg.appendChild(dust);
        setTimeout(() => dust.remove(), 500);
      }
    });
  }, 320);
}

const REPLAY_STATUS_COLORS = {
  burning: '#f97316', frozen: '#3b82f6', petrified: '#6b7280',
  paralyzed: '#eab308', cursed: '#8b5cf6', blinded: '#1f2937', stunned: '#fbbf24'
};
const REPLAY_STATUS_EMOJIS = {
  burning: '🔥', frozen: '❄️', petrified: '🪨',
  paralyzed: '⚡', cursed: '💀', blinded: '🙈', stunned: '💫'
};

function updateBattleBanner(text, color = '#facc15') {
  const banner = document.getElementById('battleTextBanner');
  if (banner) {
    banner.style.display = 'flex';
    banner.style.color = color;
    banner.innerHTML = text;
  }
}

// ── Sound Engine ─────────────────────────────────────────────
const SOUND_MAP = {
  'sword-hit':    'sounds/sword-hit.wav',
  'sword-swing':  'sounds/sword-swing.wav',
  'critical-hit': 'sounds/critical-hit.ogg',
  'shield-block': 'sounds/shield-block.ogg',
  'heal-spell':   'sounds/heal-spell.wav',
  'fire':         'sounds/fire-spell.wav',
  'water':        'sounds/water-spell.wav',
  'earth':        'sounds/earth-spell.wav',
  'wind':         'sounds/wind-spell.wav',
  'holy':         'sounds/holy-spell.wav',
  'shadow':       'sounds/dark-spell.wav',
  'neutral':      'sounds/sword-swing.wav',
};

const _audioCache = {};
let _sfxEnabled = true;

function playSound(key, volume = 0.5) {
  if (!_sfxEnabled) return;
  const src = SOUND_MAP[key];
  if (!src) return;
  if (!_audioCache[key]) _audioCache[key] = new Audio(src);
  const a = _audioCache[key].cloneNode();
  a.volume = volume;
  a.play().catch(() => {});
}

function sfxForEntry(entry) {
  if (!entry || !entry.meta) return;
  const { type, isSkill, element, isCrit, isDodge, isMiss, amount } = entry.meta;
  if (type === 'attack_start') {
    if (isSkill) playSound(element || 'neutral', 0.55);
    else playSound('sword-swing', 0.4);
  } else if (type === 'hit') {
    if (isDodge || isMiss) return;
    if (isCrit) playSound('critical-hit', 0.7);
    else playSound('sword-hit', 0.45);
  } else if (type === 'heal') {
    playSound('heal-spell', 0.5);
  } else if (type === 'shield') {
    playSound('shield-block', 0.45);
  }
}

function refreshStatusVisuals(target) {
  const stageNode = document.getElementById(target === 'P1' ? 'p1-stage-node' : 'p2-stage-node');
  if (!stageNode) return;
  const statuses = replayState[target].statuses;
  const graphic = stageNode.querySelector('.char-graphic-wrap');
  if (graphic) {
    graphic.classList.remove(
      'freeze-effect', 'petrify-effect', 'anim-paused',
      'status-paralyzed-jitter', 'status-stunned-sway',
      'status-burning-glow', 'status-cursed-tint',
      'status-blinded-tint', 'status-paralyzed-glow'
    );
    if (statuses['frozen']) {
      graphic.classList.add('freeze-effect', 'anim-paused');
    } else if (statuses['petrified']) {
      graphic.classList.add('petrify-effect', 'anim-paused');
    } else if (statuses['cursed']) {
      graphic.classList.add('status-cursed-tint');
    } else if (statuses['burning']) {
      graphic.classList.add('status-burning-glow');
    } else if (statuses['blinded']) {
      graphic.classList.add('status-blinded-tint');
    }
    if (!statuses['frozen'] && !statuses['petrified']) {
      if (statuses['stunned']) graphic.classList.add('status-stunned-sway');
      else if (statuses['paralyzed']) graphic.classList.add('status-paralyzed-jitter', 'status-paralyzed-glow');
    }
  }
  const fxOverlay = stageNode.querySelector('.status-fx-overlay') || (() => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'status-fx-overlay');
    stageNode.appendChild(g);
    return g;
  })();
  fxOverlay.innerHTML = '';

  // When 60fps Canvas 2D BattleVFX is active, persistent status visuals (3D ice prism,
  // stone crust/cracks, flames, lightning, hex circle, eclipse blind, 3D stun stars)
  // are drawn smoothly on #vfxCanvas; only render minimal SVG fallback when VFX is off.
  if (!window.BattleVFX || !window.BattleVFX.enabled) {
    for (const status in statuses) {
      if (status === 'frozen') {
        const ice = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        ice.setAttribute('points', '15,140 28,-20 60,-42 92,-20 105,140');
        ice.setAttribute('fill', 'rgba(125,211,252,0.18)');
        ice.setAttribute('stroke', 'rgba(186,230,253,0.75)');
        ice.setAttribute('stroke-width', '2');
        fxOverlay.appendChild(ice);
      }
      if (status === 'burning') {
        for (let i = 0; i < 8; i++) {
          const p = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          p.setAttribute('cx', 20 + Math.random() * 80);
          p.setAttribute('cy', 80 + Math.random() * 40);
          p.setAttribute('r', 2 + Math.random() * 2.5);
          p.setAttribute('class', 'burn-particle');
          p.style.setProperty('--rx', `${(Math.random() * 40 - 20)}px`);
          p.style.animationDelay = `${Math.random() * 0.8}s`;
          p.style.setProperty('--dur', `${0.6 + Math.random() * 0.4}s`);
          fxOverlay.appendChild(p);
        }
      }
      if (status === 'paralyzed') {
        ['M 30,30 L 50,55 L 40,65 L 75,90','M 80,20 L 70,50 L 90,65 L 60,100','M 50,40 L 70,60 L 60,75 L 85,95'].forEach(d => {
          const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          p.setAttribute('d', d); p.setAttribute('class', 'thunderbolt'); fxOverlay.appendChild(p);
        });
      }
      if (status === 'cursed') {
        const h = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
        h.setAttribute('cx','60'); h.setAttribute('cy','-25'); h.setAttribute('rx','30'); h.setAttribute('ry','10');
        h.setAttribute('class','curse-halo'); fxOverlay.appendChild(h);
      }
      if (status === 'stunned') {
        const sg = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        sg.setAttribute('class','stun-group');
        [['42','-21'],['72','-21']].forEach(([x,y]) => {
          const s = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          s.setAttribute('x',x); s.setAttribute('y',y); s.setAttribute('font-size','14');
          s.setAttribute('class','stun-star'); s.textContent = '⭐'; sg.appendChild(s);
        });
        fxOverlay.appendChild(sg);
      }
    }
  }

  const iconsContainer = document.getElementById(target === 'P1' ? 'p1StageStatusIcons' : 'p2StageStatusIcons');
  if (iconsContainer) {
    iconsContainer.innerHTML = '';
    const keys = Object.keys(replayState[target].statuses);
    const totalW = Math.max(0, (keys.length - 1) * 26);
    keys.forEach((status, idx) => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      const ox = idx * 26 - totalW / 2;
      g.setAttribute('transform', `translate(${ox}, 0)`);
      g.innerHTML = `<circle cx="0" cy="0" r="11.5" fill="${REPLAY_STATUS_COLORS[status]||'#6b7280'}" stroke="#ffffff" stroke-width="1.5" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.75))"/>
        <text x="0" y="3.8" font-size="11" font-family="sans-serif" text-anchor="middle" fill="#ffffff">${REPLAY_STATUS_EMOJIS[status]||'❓'}</text>`;
      iconsContainer.appendChild(g);
    });
  }
  const svgListEl = document.getElementById(target === 'P1' ? 'p1StatusSvgList' : 'p2StatusSvgList');
  if (svgListEl) {
    const active = Object.keys(replayState[target].statuses);
    if (active.length === 0) {
      svgListEl.textContent = '無狀態';
      svgListEl.setAttribute('fill', 'rgba(255,255,255,0.35)');
    } else {
      svgListEl.textContent = active.map(s => `${REPLAY_STATUS_EMOJIS[s]||'❓'} ${STATUS_NAMES[s]||s}`).join('  ');
      svgListEl.setAttribute('fill', 'rgba(255,220,100,0.9)');
    }
  }
}

function msToTimestamp(ms) {
  const total = Math.floor(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const mm = Math.floor((total % 1000) / 10);
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(mm).padStart(2,'0')}`;
}

// ── Speed slider label ───────────────────────────────────────
const SPEED_LABELS = { 1:'最慢', 2:'慢', 3:'普通', 4:'快', 5:'極快' };
document.addEventListener('DOMContentLoaded', () => {
  const slider = document.getElementById('speedSlider');
  const label  = document.getElementById('speedLabel');
  const cbx    = document.getElementById('realtimeMode');
  const wrap   = document.getElementById('speedWrap');
  slider.addEventListener('input', () => { label.textContent = SPEED_LABELS[slider.value] || ''; });
  cbx.addEventListener('change', () => { wrap.classList.toggle('hidden', !cbx.checked); });
  wrap.classList.toggle('hidden', !cbx.checked);
});

window.startAnimShowcase = async function() {
  const pair = SPRITE_SHOWCASE_PAIRS[_showcasePairIdx % SPRITE_SHOWCASE_PAIRS.length];
  _showcasePairIdx++;
  const [f1, f2] = pair;
  const s1 = document.getElementById('p1PresetSelect');
  const s2 = document.getElementById('p2PresetSelect');
  if (s1) s1.value = f1;
  if (s2) s2.value = f2;
  const cbx = document.getElementById('realtimeMode');
  if (cbx && !cbx.checked) {
    cbx.checked = true;
    cbx.dispatchEvent(new Event('change'));
  }
  await Promise.all([
    loadPresetRoleHtml('p1', f1),
    loadPresetRoleHtml('p2', f2),
  ]);
  startSim();
};

function raceAvatar(race) {
  const n = Math.random() < 0.5 ? 1 : 2;
  return `avatars/${race}_${n}.png`;
}

const PROFILE_LIST = [
  'profiles/humanoid_magic.json',
  'profiles/humanoid_attack.json',
  'profiles/humanoid_sustain.json',
  'profiles/demon_magic.json',
  'profiles/demon_attack.json',
  'profiles/demon_sustain.json',
  'profiles/undead_magic.json',
  'profiles/undead_attack.json',
  'profiles/undead_sustain.json',
  'profiles/plant_magic.json',
  'profiles/plant_attack.json',
  'profiles/plant_sustain.json',
  'profiles/dragon_magic.json',
  'profiles/dragon_attack.json',
  'profiles/dragon_sustain.json',
  'profiles/humanoid_female_magic.json',
  'profiles/demon_female_magic.json',
  'profiles/undead_female_magic.json',
  'profiles/plant_female_magic.json',
  'profiles/dragon_female_magic.json',
  'profiles/humanoid_female_archer.json',
  'profiles/demon_female_warrior.json',
  'profiles/undead_female_archer.json',
  'profiles/plant_female_archer.json',
  'profiles/dragon_female_warrior.json',
  'profiles/humanoid_akuma.json',
];

const CHARACTER_FILENAME_MAP = {
  "烈焰劍士": "humanoid_attack",
  "聖光魔導士": "humanoid_magic",
  "岩壁守護者": "humanoid_sustain",
  "聖炎女魔導士": "humanoid_female_magic",
  "聖弓女獵手": "humanoid_female_archer",
  "殺意豪鬼": "humanoid_akuma",
  "炎鬼武士": "demon_attack",
  "暗影巫師": "demon_magic",
  "虛空魔將": "demon_sustain",
  "魅影女術士": "demon_female_magic",
  "魔焰女戰士": "demon_female_warrior",
  "骸骨騎士": "undead_attack",
  "暗影死靈師": "undead_magic",
  "腐土不滅者": "undead_sustain",
  "亡骨女弓手": "undead_female_archer",
  "冥骨女巫": "undead_female_magic",
  "疾風荊棘手": "plant_attack",
  "水精靈師": "plant_magic",
  "古樹靈": "plant_sustain",
  "疾風藤蔓弓手": "plant_female_archer",
  "翠葉精靈師": "plant_female_magic",
  "疾風龍牙士": "dragon_attack",
  "炎龍術士": "dragon_magic",
  "冰龍護衛": "dragon_sustain",
  "冰龍女法師": "dragon_female_magic",
  "龍族女騎士": "dragon_female_warrior"
};

window.copyPresetRoleUrl = function(filename, event) {
  event.stopPropagation();
  const url = new URL(`role/${filename}.html`, window.location.href).href;
  navigator.clipboard.writeText(url).then(() => {
    alert(`已複製角色網頁連結：\n${url}`);
  }).catch(err => {
    console.error('複製失敗:', err);
    alert(`角色網頁網址為：\n${url}`);
  });
};

window.loadPresetRoleHtml = async function(player, filename) {
  if (!filename) return;
  const urlInput = document.getElementById(player + 'url');
  const jsonInput = document.getElementById(player + 'json');
  
  const relativeUrl = `role/${filename}.html`;
  urlInput.value = relativeUrl;
  jsonInput.value = ''; // 清除 JSON 貼上欄位，使模擬器讀取自 URL
  
  try {
    const res = await fetch(relativeUrl);
    if (!res.ok) throw new Error(res.status);
    const text = await res.text();
    const data = extractFromHTML(text, player.toUpperCase());
    
    // 直接渲染角色卡
    renderCharCard(player + 'Card', data, null, player);
  } catch(e) {
    alert('載入預設角色網頁失敗：' + e.message);
  }
};

async function loadSample(player) {
  const path = PROFILE_LIST[Math.floor(Math.random() * PROFILE_LIST.length)];
  try {
    const res = await fetch(path);
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    if (!data.meta.image_url) data.meta.image_url = raceAvatar(data.meta.race);
    document.getElementById(player + 'json').value = JSON.stringify(data);
  } catch(e) {
    alert('載入範例失敗：' + e.message);
  }
}

// ── Render character card ─────────────────────────────────────
const ELEM_ICON = {
  neutral:'⬜', water:'💧', fire:'🔥', earth:'🌿', wind:'🌀', holy:'✨', shadow:'🌑'
};
const RACE_LABEL = {
  humanoid:'人類', demon:'惡魔', undead:'不死', plant:'植物', dragon:'龍族'
};

function renderCharCard(cardId, data, fighter, side) {
  const card = document.getElementById(cardId);
  if (!card) return;
  card.style.display = 'block';
  const m = data.meta, s = data.stats, skills = data.skills || [];
  const theme = side === 'p1' ? 'p1-theme' : 'p2-theme';

  // Apply element-based border color
  const elemBorder = getComputedStyle(document.documentElement).getPropertyValue(`--elem-${m.base_element}-border`).trim() || '#8899aa';
  const elemGlow   = getComputedStyle(document.documentElement).getPropertyValue(`--elem-${m.base_element}-glow`).trim()   || 'rgba(136,153,170,0.35)';
  card.style.border = `3px solid ${elemBorder}`;
  card.style.boxShadow = `0 10px 30px rgba(0,0,0,0.5), 0 0 20px ${elemGlow}, 0 0 40px ${elemGlow.replace('0.35','0.15').replace('0.40','0.18')}`;
  const hpPct = 100;

  // Avatar HTML — fallback to race avatar if no image_url
  const avatarSrc = m.image_url || raceAvatar(m.race);
  const avatarTint = (typeof window.buildSpriteTintFilter === 'function' && m.sprite_tint)
    ? window.buildSpriteTintFilter(m.sprite_tint)
    : '';
  const avatarFilterStyle = avatarTint ? ` style="filter:${avatarTint}"` : '';
  const avatarContent = `<img src="${avatarSrc}" alt="${m.name[0]}"${avatarFilterStyle} onerror="this.textContent='${m.name[0]}';this.style.fontSize='1.8rem'">`;

  // Skills HTML
  const skillsHTML = skills.map(sk => {
    const type = sk.skill_type || 'damage';
    let powerStr = '';
    if (type === 'damage')     powerStr = `⚔️ ${sk.base_damage} 傷害`;
    else if (type === 'multi_hit') powerStr = `⚡ ${sk.base_damage} 傷害 (${sk.hit_count || 3}連擊)`;
    else if (type === 'lifesteal') powerStr = `🩸 ${sk.base_damage} 傷害 · 吸血 ${Math.round((sk.lifesteal_pct||0)*100)}%`;
    else if (type === 'heal')  powerStr = `💚 ${sk.base_heal} 治癒`;
    else if (type === 'shield') powerStr = `🛡️ ${sk.base_shield} 護盾 · ${sk.shield_duration}s`;
    else if (type === 'cleanse') powerStr = `✨ 淨化解除${sk.base_heal ? ` · +${sk.base_heal} HP` : ''}`;
    else if (type === 'buff') {
      const bLbl = { atk: '攻擊', def: '防禦', speed: '神速' }[sk.buff_stat] || '強化';
      powerStr = `⬆️ ${bLbl} +${Math.round((sk.buff_value || 0.25) * 100)}% · ${sk.buff_duration || 6}s`;
    }
    else if (type === 'restore_sp') powerStr = `✨ ${sk.base_sp} SP`;
    return `
    <div class="skill-mini">
      <div class="skill-mini-name">${sk.name}</div>
      <div class="skill-mini-elem">${ELEM_ICON[sk.element]||''} ${sk.element}${sk.is_magic?' · 魔法':''}${sk.interrupt?' · 斷招':''} · CD ${sk.cooldown}ms</div>
      <div class="skill-mini-power">${powerStr}</div>
      <div class="skill-mini-cond">${condLabel(sk.condition)}</div>
    </div>`;
  }).join('');

  // Derived values
  const maxHP = 1000 + s.VIT * 20;
  const atkSpd = Math.max(400, 2000 - s.AGI * 15);
  const defPct = (s.VIT / (s.VIT + 100) * 100).toFixed(1);

  // Passive HTML
  let passiveHTML = '';
  if (data.passive) {
    const pas = data.passive;
    let effectStr = '';
    if (pas.type === 'thorns') effectStr = `🛡️ 受傷反彈 ${Math.round(pas.value * 100)}% 傷害`;
    else if (pas.type === 'crit_bonus') effectStr = `🎯 爆擊傷害加成 +${Math.round(pas.value * 100)}%`;
    else if (pas.type === 'lifedrain') effectStr = `🩸 普攻吸血 ${Math.round(pas.value * 100)}%`;
    else if (pas.type === 'berserker') effectStr = `💥 殘血增傷 (最大 +${Math.round(pas.value * 100)}%)`;
    else if (pas.type === 'regen') effectStr = `🌿 每秒回復 ${Math.round(pas.value * 100)}% HP`;
    
    passiveHTML = `
    <div class="card-section">
      <div class="section-title">被動技能</div>
      <div class="skill-mini" style="border-left: 3px solid #ffaa00;">
        <div class="skill-mini-name">${PASSIVE_NAMES[pas.type] || pas.type}</div>
        <div class="skill-mini-power">${effectStr}</div>
        <div class="skill-mini-cond">${condLabel(pas.condition || 'always')}</div>
      </div>
    </div>`;
  }

  const filename = CHARACTER_FILENAME_MAP[m.name];
  const linkBtnHTML = filename ? `
    <span onclick="copyPresetRoleUrl('${filename}', event)" title="複製角色專屬網頁連結" style="cursor: pointer; font-size: 0.9rem; margin-left: 6px; color: #60a5fa; transition: opacity 0.2s; display: inline-flex; align-items: center;" onmouseover="this.style.opacity=0.8" onmouseout="this.style.opacity=1">🔗</span>
    <a href="role/${filename}.html" target="_blank" title="在新分頁開啟角色專屬網頁" style="cursor: pointer; font-size: 0.9rem; margin-left: 6px; color: #60a5fa; transition: opacity 0.2s; display: inline-flex; align-items: center; text-decoration: none;" onmouseover="this.style.opacity=0.8" onmouseout="this.style.opacity=1">📖</a>
  ` : '';

  const fullPreviewHTML = '';

  const hasMultiPose = Boolean(m.sprites || BUILTIN_SPRITES[m.name]);
  const animBadgeHTML = hasMultiPose
    ? `<span class="badge" style="background:linear-gradient(135deg,#f59e0b,#d97706);color:#0f172a;border-color:#fde68a;font-weight:700;">🎬 多幀動畫</span>`
    : '';

  card.innerHTML = `
    <div class="card-header">
      <div class="card-avatar">${avatarContent}</div>
      <div class="card-name" style="display: flex; align-items: center; justify-content: center; gap: 4px;">${m.name}${linkBtnHTML}${fullPreviewHTML}</div>
      <div class="card-badges">
        <span class="badge badge-race ${m.race}">${RACE_LABEL[m.race]||m.race}</span>
        <span class="badge badge-element ${m.base_element}">${ELEM_ICON[m.base_element]||''} ${m.base_element}</span>
        ${animBadgeHTML}
      </div>
    </div>
    ${m.story ? `<div class="card-story-banner">${m.story}</div>` : ''}
    <div class="card-hp">
      <div class="card-hp-label">
        <span>HP</span>
        <span id="${cardId}HpLabel">${maxHP} / ${maxHP}</span>
      </div>
      <div class="hp-track"><div class="hp-fill" id="${cardId}HpBar" style="width:100%"></div></div>
    </div>
    <div class="card-section">
      <div class="section-title">素質</div>
      <div class="stats-mini">
        ${['STR','AGI','VIT','INT','DEX','LUK'].map(k => `
        <div class="stat-item">
          <div class="stat-key">${k}</div>
          <div class="stat-val">${s[k]}</div>
          <div class="stat-bar"><div class="stat-bar-fill" style="width:${s[k]}%"></div></div>
        </div>`).join('')}
      </div>
    </div>
    <div class="card-section">
      <div class="section-title">衍生值</div>
      <div class="derived-mini">
        <div class="derived-item"><div class="derived-key">MAX HP</div><div class="derived-val">${maxHP}</div></div>
        <div class="derived-item"><div class="derived-key">攻擊間隔</div><div class="derived-val">${atkSpd}ms</div></div>
        <div class="derived-item"><div class="derived-key">BaseATK</div><div class="derived-val">${s.STR*5}</div></div>
        <div class="derived-item"><div class="derived-key">物理減傷</div><div class="derived-val">${defPct}%</div></div>
      </div>
    </div>
    ${passiveHTML}
    <div class="card-section" style="border-bottom:none">
      <div class="section-title">技能</div>
      ${skillsHTML || '<div style="color:#334455;font-size:0.7em">無技能</div>'}
    </div>`;
}

function condLabel(c) {
  if (c === 'always') return '條件：隨時';
  if (c === 'enemy_hp_pct < 50') return '條件：敵方 HP < 50%';
  if (c === 'self_hp_pct < 30') return '條件：自身 HP < 30%';
  if (c === 'enemy_frozen') return '條件：敵方被冰凍';
  if (c === 'enemy_stunned') return '條件：敵方被暈眩';
  if (c === 'enemy_burning') return '條件：敵方被燃燒';
  return c;
}

// ── UI Logic ─────────────────────────────────────────────────
function clearLog() {
  _simRunId++;
  if (typeof _replayStopTimer === 'function') _replayStopTimer();
  const rb = document.getElementById('replayBar');
  if (rb) rb.style.display = 'none';
  const btn = document.getElementById('startBtn');
  if (btn) btn.disabled = false;
  document.getElementById('log').innerHTML = '<span class="log-system">⚔️ 戰報已清除。</span>';
  document.getElementById('vsBar').style.display = 'none';
  document.getElementById('p1Card').innerHTML = `<div class="char-placeholder"><div class="char-placeholder-icon">🛡️</div><div>等待 P1<br>角色卡載入</div></div>`;
  document.getElementById('p2Card').innerHTML = `<div class="char-placeholder"><div class="char-placeholder-icon">⚔️</div><div>等待 P2<br>角色卡載入</div></div>`;
  document.getElementById('p1Card').style.display = 'none';
  document.getElementById('p2Card').style.display = 'none';
}

async function loadCharacter(urlInput, jsonInput, label) {
  const raw = jsonInput.value.trim();
  if (raw) {
    // 支援直接貼 JSON 或 HTML 字串
    if (raw.trimStart().startsWith('{')) {
      try { return JSON.parse(raw); }
      catch(e) { throw new Error(`${label} JSON 解析失敗：${e.message}`); }
    } else {
      return extractFromHTML(raw, label);
    }
  }
  const url = urlInput.value.trim();
  if (!url) throw new Error(`請輸入 ${label} 的角色卡 URL`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${label} 無法載入 (HTTP ${res.status})`);
  const text = await res.text();
  // 判斷回應是 HTML 還是 JSON
  if (text.trimStart().startsWith('{')) {
    try { return JSON.parse(text); }
    catch(e) { throw new Error(`${label} JSON 解析失敗：${e.message}`); }
  }
  return extractFromHTML(text, label);
}

function extractFromHTML(html, label) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const el  = doc.getElementById('character-data');
  if (!el) throw new Error(`${label} HTML 中找不到 #character-data，請確認角色卡格式正確`);
  try { return JSON.parse(el.textContent); }
  catch(e) { throw new Error(`${label} #character-data 內容解析失敗：${e.message}`); }
}

function appendLog(entry) {
  const el = document.getElementById('log');
  const span = document.createElement('span');
  span.className = entry.cls || '';
  span.textContent = (entry.ms !== undefined ? msToTimestamp(entry.ms) + ' ' : '') + entry.msg + '\n';
  el.appendChild(span);
  el.scrollTop = el.scrollHeight;
}

async function loadAvatarSVG(side, imageUrl, name, color, fullUrl, sprites, spriteTint) {
  const S = _normSide(side);
  const parts = _getStageParts(S);
  if (!parts || !parts.graphic) return;
  const container = parts.graphic;
  const facing = parts.facing;

  const normalize = url => (url && url.startsWith('/')) ? url.substring(1) : url;
  const fixSvg = url => (url && (url === 'p1_avatar.svg' || url === 'p2_avatar.svg')) ? url.replace('.svg', '.png') : url;

  const resolvedSprites = sprites || BUILTIN_SPRITES[name] || null;
  const full = normalize(fullUrl);
  const avatar = fixSvg(normalize(imageUrl));
  const tintCss = (typeof window.buildSpriteTintFilter === 'function' && spriteTint)
    ? window.buildSpriteTintFilter(spriteTint)
    : '';
  const tintOpen = tintCss ? `<g class="char-tint-layer" style="filter:${tintCss}">` : '<g class="char-tint-layer">';

  _charAnimState[S].hasSprites = Boolean(resolvedSprites);
  _charAnimState[S].isFullBody = Boolean(resolvedSprites || full);
  _charAnimState[S].pose = 'idle';
  _charAnimState[S].locked = false;

  if (resolvedSprites) {
    // Multi-pose Sprite Sheet Mode: all 6 poses preloaded & foot-aligned at y=140 local (= 300 SVG)
    // Flip P2 horizontally so P1 (left) faces right and P2 (right) faces left toward each other
    if (facing) {
      facing.setAttribute('transform', S === 'P2' ? 'translate(120, 0) scale(-1, 1)' : '');
    }
    const framesHtml = SPRITE_POSES.map(pose => {
      const src = normalize(resolvedSprites[pose] || resolvedSprites.idle);
      const activeCls = pose === 'idle' ? ' is-active' : '';
      return `<image href="${src}" data-pose="${pose}" class="sprite-frame${activeCls}" x="-72" y="-110" width="265" height="265" preserveAspectRatio="xMidYMax meet" />`;
    }).join('\n');
    container.innerHTML = `${tintOpen}${framesHtml}</g>`;
  } else if (full) {
    // Full-body mode: tall standing image, feet land on platform (y=140 local = 300 SVG)
    if (facing) {
      facing.setAttribute('transform', S === 'P2' ? 'translate(120, 0) scale(-1, 1)' : '');
    }
    container.innerHTML = `${tintOpen}
      <image href="${full}" x="-10" y="-100" width="140" height="240"
             preserveAspectRatio="xMidYMax meet" />
    </g>`;
  } else if (avatar) {
    if (facing) facing.setAttribute('transform', '');
    container.innerHTML = `
      <g clip-path="url(#avatar-clip-circle)">${tintOpen}
        <image href="${avatar}" x="0" y="0" width="120" height="120" />
      </g></g>
      <circle cx="60" cy="60" r="55" fill="none" stroke="${color}" stroke-width="4" />
    `;
  } else {
    if (facing) facing.setAttribute('transform', '');
    container.innerHTML = `
      <circle cx="60" cy="60" r="55" fill="rgba(0,0,0,0.6)" stroke="${color}" stroke-width="4" />
      <text x="60" y="68" font-family="var(--font-game)" font-size="24" fill="${color}" text-anchor="middle">${name[0]}</text>
    `;
  }
}

const ELEM_COLOR = { fire:'#f97316', water:'#38bdf8', wind:'#4ade80', earth:'#84cc16', holy:'#fde047', shadow:'#a855f7', neutral:'#e2e8f0' };
const ELEM_GLOW  = { fire:'#ef4444', water:'#3b82f6', wind:'#10b981', earth:'#4d7c0f', holy:'#a16207', shadow:'#6d28d9', neutral:'#94a3b8' };

// ── Scene interaction helpers ──────────────────────────────────────────────

const ELEM_SCENE = {
  fire:    'rgba(249,115,22,IDX)',
  water:   'rgba(56,189,248,IDX)',
  wind:    'rgba(74,222,128,IDX)',
  earth:   'rgba(132,204,22,IDX)',
  holy:    'rgba(253,224,71,IDX)',
  shadow:  'rgba(168,85,247,IDX)',
  neutral: 'rgba(226,232,240,IDX)',
};

function sceneGlow(side, element, intensity = 0.55, duration = 600) {
  const color = (ELEM_SCENE[element] || ELEM_SCENE.neutral).replace('IDX', intensity);
  const stopEl = document.getElementById(side === 'P1' ? 'sceneGlowP1Color' : 'sceneGlowP2Color');
  const rectEl = document.getElementById(side === 'P1' ? 'sceneGlowRectP1' : 'sceneGlowRectP2');
  if (!stopEl || !rectEl) return;
  stopEl.setAttribute('stop-color', color);
  rectEl.style.transition = 'none';
  rectEl.setAttribute('opacity', '1');
  setTimeout(() => {
    rectEl.style.transition = `opacity ${duration}ms ease-out`;
    rectEl.setAttribute('opacity', '0');
  }, 80);
}

function floorFlash(element, duration = 400) {
  const el = document.getElementById('floorReflect');
  if (!el) return;
  const color = (ELEM_SCENE[element] || ELEM_SCENE.neutral).replace('IDX', '0.35');
  el.setAttribute('fill', color);
  el.style.transition = 'none';
  el.setAttribute('opacity', '1');
  setTimeout(() => {
    el.style.transition = `opacity ${duration}ms ease-out`;
    el.setAttribute('opacity', '0');
  }, 60);
}

let _shakeActive = false;
function stageShake(intensity = 5, count = 4) {
  if (_shakeActive) return;
  const svg = document.getElementById('battleStage');
  if (!svg) return;
  _shakeActive = true;
  let i = 0;
  const tick = () => {
    if (i >= count * 2) {
      svg.style.transform = '';
      _shakeActive = false;
      return;
    }
    const dx = (i % 2 === 0 ? 1 : -1) * (intensity * (1 - i / (count * 2)));
    const dy = (Math.random() - 0.5) * intensity * 0.5;
    svg.style.transform = `translate(${dx}px, ${dy}px)`;
    i++;
    setTimeout(tick, 40);
  };
  tick();
}

// ── End scene helpers ──────────────────────────────────────────────────────

function replayVisuals(entry, opts = {}) {
  if (!entry) return;
  const instant = Boolean(opts.instant);

  // Detect shield break / expire & thorns counter from text log lines without meta
  if (!entry.meta) {
    if (entry.msg && (entry.msg.includes('護盾吸收了') || entry.msg.includes('護盾時間到'))) {
      if (p1Fighter && entry.msg.includes(p1Fighter.meta.name)) hideShieldDome('P1');
      if (p2Fighter && entry.msg.includes(p2Fighter.meta.name)) hideShieldDome('P2');
    }
    if (!instant && window.BattleVFX?.enabled && entry.msg && entry.msg.includes('反彈')) {
      const fromP1 = p1Fighter && entry.msg.indexOf(p1Fighter.meta.name) < entry.msg.indexOf('反彈');
      const fromSide = fromP1 ? 'P1' : 'P2';
      const toSide = fromP1 ? 'P2' : 'P1';
      const srcFighter = fromP1 ? p1Fighter : p2Fighter;
      window.BattleVFX.playThornsCounter(fromSide, toSide, srcFighter?.meta?.base_element || 'earth');
    }
    return;
  }

  const meta = entry.meta;

  // In instant mode, skip transient mid-battle effects and only apply final end pose + banner
  if (instant && meta.type !== 'end') {
    if (meta.type === 'status_apply') replayState[meta.target].statuses[meta.status] = true;
    if (meta.type === 'status_expire') delete replayState[meta.target].statuses[meta.status];
    return;
  }

  if (!instant) sfxForEntry(entry);

  // Scene interaction
  if (meta.type === 'attack_start') {
    const defender = meta.attacker === 'P1' ? 'P2' : 'P1';
    const attackerFighter = meta.attacker === 'P1' ? p1Fighter : p2Fighter;
    const isUlt = Boolean(meta.isSkill && _isUltimateSkill(attackerFighter, meta.skillName));
    const isArcher = _isRangedArcher(attackerFighter, meta.skillName);
    const meleeStyle = _getMeleeStyle(attackerFighter, meta.skillName);
    _lastAttackByTarget[defender] = {
      attacker: meta.attacker,
      element: meta.element || 'neutral',
      isMagic: Boolean(meta.isMagic),
      isSkill: Boolean(meta.isSkill),
      skillName: meta.skillName || '',
      isUlt,
      isArcher,
      meleeStyle,
    };
    replayVisuals._lastElem = meta.element || 'neutral';
    sceneGlow(meta.attacker, meta.element, meta.isSkill ? 0.6 : 0.3, meta.isSkill ? 700 : 400);
  }
  if (meta.type === 'hit') {
    const lastAtk = _lastAttackByTarget[meta.defender] || {};
    const elem = meta.element || lastAtk.element || replayVisuals._lastElem || 'neutral';
    floorFlash(elem, 350);
    sceneGlow(meta.defender, elem, 0.45, 500);
    if (meta.isCrit) stageShake(6, 5);
  }

  if (meta.type === 'attack_start') {
    const attacker = meta.attacker;
    const defender = attacker === 'P1' ? 'P2' : 'P1';
    const attackerFighter = attacker === 'P1' ? p1Fighter : p2Fighter;
    const attackerName = attackerFighter.meta.name;
    const lastAtk = _lastAttackByTarget[defender] || {};
    const isUlt = Boolean(lastAtk.isUlt);
    const isArcher = Boolean(lastAtk.isArcher);
    const verb = meta.isSkill ? `施放技能 【${meta.skillName}】` : `發動 【普通攻擊】`;
    updateBattleBanner(`🗡️ ${meta.attacker} [${attackerName}] ${verb}！`, isUlt ? '#f43f5e' : '#facc15');

    const stageNode = document.getElementById(attacker === 'P1' ? 'p1-stage-node' : 'p2-stage-node');
    if (!stageNode) return;

    const castGroup = document.getElementById(attacker === 'P1' ? 'p1StageCastGroup' : 'p2StageCastGroup');
    if (castGroup) castGroup.style.display = 'none';
    hideCastCircle(attacker);

    const vfxOn = Boolean(window.BattleVFX && window.BattleVFX.enabled);
    const element = meta.element || attackerFighter.meta.base_element || 'neutral';

    // Ultimate Cut-In Banner + Special Akuma 瞬獄殺 Finisher
    if (vfxOn && isUlt) {
      window.BattleVFX.playUltimateCutIn(
        attacker,
        attackerName,
        meta.skillName,
        element,
        attackerFighter.meta.image_url
      );
      if (meta.skillName === '瞬獄殺') {
        setTimeout(() => window.BattleVFX.playAkumaShunGokuSatsu(defender), 210);
      }
    }

    // Floating skill label above attacker avatar
    {
      const ax = attacker === 'P1' ? 200 : 600;
      const label = meta.isSkill ? `【${meta.skillName}】` : `普通攻擊`;
      const skillLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      skillLabel.setAttribute('x', ax);
      skillLabel.setAttribute('y', 82);
      skillLabel.setAttribute('text-anchor', 'middle');
      skillLabel.setAttribute('class', 'skill-label-pop');
      skillLabel.setAttribute('fill', isUlt ? '#fde047' : (meta.isSkill ? '#c4b5fd' : '#fcd34d'));
      skillLabel.setAttribute('stroke', isUlt ? '#991b1b' : (meta.isSkill ? '#4c1d95' : '#78350f'));
      skillLabel.textContent = label;
      document.getElementById('fx-fg-layer').appendChild(skillLabel);
      setTimeout(() => skillLabel.remove(), 900);
    }

    const isHadouken = meta.isSkill && meta.skillName === '波動拳';

    if ((meta.isMagic && meta.isSkill) || isHadouken) {
      const color = ELEM_COLOR[element] || '#e2e8f0';
      const glow  = ELEM_GLOW[element]  || '#94a3b8';
      const fromX = attacker === 'P1' ? 235 : 565;
      const toX   = attacker === 'P1' ? 600 : 200;
      const midY  = 210;
      const fgLayer = document.getElementById('fx-fg-layer');

      // Multi-pose magic release choreography: brief cast gather -> attack thrust -> idle
      setCharPose(attacker, 'cast', 0);
      setTimeout(() => {
        setCharPose(attacker, 'attack', 380);
        triggerMotionClass(attacker, 'graphic', 'anim-magic-release', 380);
        if (vfxOn) {
          window.BattleVFX.playMagicProjectile(attacker, defender, isHadouken ? 'shadow' : element, isUlt);
        }
      }, 65);

      if (!vfxOn) {
        // Legacy SVG fallback when Rich VFX is toggled off
        const chargeRing = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        chargeRing.setAttribute('cx', fromX); chargeRing.setAttribute('cy', midY);
        chargeRing.setAttribute('r', '4'); chargeRing.setAttribute('fill', 'none');
        chargeRing.setAttribute('stroke', color); chargeRing.setAttribute('stroke-width', '3');
        chargeRing.setAttribute('opacity', '0.9');
        chargeRing.style.transition = 'r 0.15s ease, opacity 0.15s';
        fgLayer.appendChild(chargeRing);
        requestAnimationFrame(() => { chargeRing.setAttribute('r','30'); chargeRing.setAttribute('opacity','0'); });
        setTimeout(() => chargeRing.remove(), 200);

        const proj = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        proj.setAttribute('cx', fromX); proj.setAttribute('cy', midY);
        proj.setAttribute('r', '13'); proj.setAttribute('fill', color); proj.setAttribute('opacity', '0.92');
        proj.setAttribute('filter', `drop-shadow(0 0 8px ${glow})`);
        proj.setAttribute('class', 'magic-orb');
        proj.style.setProperty('--travel', `${toX - fromX}px`);
        fgLayer.appendChild(proj);
        setTimeout(() => proj.remove(), 460);
      }

    } else if (isArcher && vfxOn) {
      // Ranged Archer choreography: draw bow (cast) -> loose luminous arrow/volley/rain (attack) without melee dash
      setCharPose(attacker, 'cast', 0);
      triggerMotionClass(attacker, 'graphic', 'anim-windup', 100);
      setTimeout(() => {
        setCharPose(attacker, 'attack', 390);
        triggerMotionClass(attacker, 'graphic', 'anim-magic-release', 360);
        window.BattleVFX.playArcherAttack(attacker, defender, element, meta.skillName || '', isUlt);
      }, 80);

    } else {
      // Physical melee choreography:
      // 1) Brief wind-up anticipation (cast pose + lean back)
      // 2) Dash across arena in attack pose + strike stretch + afterimages
      // 3) Smooth return to home position & idle pose
      const st = _charAnimState[attacker];
      if (st.timers.dashBack) { clearTimeout(st.timers.dashBack); delete st.timers.dashBack; }
      if (st.timers.dashGo)   { clearTimeout(st.timers.dashGo);   delete st.timers.dashGo; }

      setCharPose(attacker, 'cast', 0);
      triggerMotionClass(attacker, 'graphic', 'anim-windup', 110);

      st.timers.dashGo = setTimeout(() => {
        setCharPose(attacker, 'attack', 340);
        triggerMotionClass(attacker, 'graphic', 'anim-strike', 290);
        stageNode.style.transform = attacker === 'P1' ? 'translate(415px, 160px)' : 'translate(265px, 160px)';

        // Motion afterimages using facing + active attack frame
        const facingWrap = stageNode.querySelector('.char-facing-layer');
        if (facingWrap) {
          for (let d = 1; d <= 3; d++) {
            const fraction = d / 4;
            const startX = attacker === 'P1' ? 140 : 540;
            const endX   = attacker === 'P1' ? 415 : 265;
            const x = startX + (endX - startX) * fraction;
            setTimeout(() => {
              const clone = facingWrap.cloneNode(true);
              clone.classList.add('afterimage');
              clone.style.opacity = String(0.38 - d * 0.09);
              const cloneG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
              cloneG.setAttribute('transform', `translate(${x}, 160)`);
              cloneG.appendChild(clone);
              document.getElementById('fx-bg-layer').appendChild(cloneG);
              setTimeout(() => cloneG.remove(), 220);
            }, d * 28);
          }
        }
      }, 70);

      st.timers.dashBack = setTimeout(() => {
        stageNode.style.transform = attacker === 'P1' ? 'translate(140px, 160px)' : 'translate(540px, 160px)';
      }, 330);
    }
  }
  
  if (meta.type === 'hit') {
    const defender = meta.defender;
    const lastAtk = _lastAttackByTarget[defender] || {};
    const attacker = meta.attacker || lastAtk.attacker || (defender === 'P1' ? 'P2' : 'P1');
    const dmg = meta.dmg;
    const defenderName = defender === 'P1' ? p1Fighter.meta.name : p2Fighter.meta.name;
    const isMagicHit = meta.isMagic !== undefined ? meta.isMagic : Boolean(lastAtk.isMagic);
    const isSkillHit = meta.isSkill !== undefined ? meta.isSkill : Boolean(lastAtk.isSkill);

    if (meta.isDodge) {
      updateBattleBanner(`💥 ${defender} [${defenderName}] 成功 【完全迴避】！`, '#10b981');
    } else if (meta.isMiss) {
      updateBattleBanner(`💨 攻擊未能命中，MISS！`, '#9ca3af');
    } else if (meta.isBlock) {
      updateBattleBanner(`🛡️ ${defender} [${defenderName}] 發動 【防禦擋格】！受到傷害 ${dmg} 點。`, '#60a5fa');
    } else if (meta.isCrit) {
      updateBattleBanner(`⚡ [CRITICAL] 造成極致爆擊！對 ${defender} [${defenderName}] 造成 ${dmg} 點致命傷害！`, '#ef4444');
    } else {
      const verb = isSkillHit ? `技能擊中` : `普攻擊中`;
      updateBattleBanner(`💥 ${verb}！對 ${defender} [${defenderName}] 造成 ${dmg} 點傷害！`, '#f97316');
    }
    const isCrit = meta.isCrit;
    const isDodge = meta.isDodge;
    const isMiss = meta.isMiss;
    const isBlock = meta.isBlock;
    const elemMult = meta.elemMult;
    const element = meta.element || lastAtk.element || 'neutral';
    
    const TargetX = defender === 'P1' ? 200 : 600;
    const TargetY = 220;
    
    if (isDodge) {
      const dodgeClass = defender === 'P1' ? 'dodge-p1' : 'dodge-p2';
      triggerMotionClass(defender, 'motion', dodgeClass, 430);
      // Spawn quick ghost afterimage on dodge
      const defParts = _getStageParts(defender);
      if (defParts && defParts.facing) {
        const ghost = defParts.facing.cloneNode(true);
        ghost.classList.add('afterimage');
        ghost.style.opacity = '0.45';
        const ghostG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        ghostG.setAttribute('transform', `translate(${defender === 'P1' ? 140 : 540}, 160)`);
        ghostG.appendChild(ghost);
        document.getElementById('fx-bg-layer').appendChild(ghostG);
        setTimeout(() => ghostG.remove(), 280);
      }

      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', TargetX);
      text.setAttribute('y', TargetY - 55);
      text.setAttribute('class', 'dodge-text');
      text.textContent = 'LUCKY DODGE!';
      document.getElementById('fx-fg-layer').appendChild(text);
      setTimeout(() => text.remove(), 800);
      return;
    }
    
    if (isMiss) {
      const missClass = defender === 'P1' ? 'miss-evade-p1' : 'miss-evade-p2';
      triggerMotionClass(defender, 'motion', missClass, 340);

      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', TargetX);
      text.setAttribute('y', TargetY - 55);
      text.setAttribute('class', 'miss-text');
      text.textContent = 'MISS';
      document.getElementById('fx-fg-layer').appendChild(text);
      setTimeout(() => text.remove(), 800);
      return;
    }
    
    // Hit pose + knockback motion + white flash
    setCharPose(defender, 'hit', isCrit ? 480 : 350);
    const knockCls = isCrit
      ? (defender === 'P1' ? 'anim-crit-hit-p1' : 'anim-crit-hit-p2')
      : (defender === 'P1' ? 'anim-hit-p1' : 'anim-hit-p2');
    triggerMotionClass(defender, 'motion', knockCls, isCrit ? 490 : 370);

    const defenderNode = document.getElementById(defender === 'P1' ? 'p1-stage-node' : 'p2-stage-node');
    if (defenderNode) {
      const graphic = defenderNode.querySelector('.char-graphic-wrap');
      if (graphic) {
        graphic.classList.add('hit-flash-effect');
        setTimeout(() => graphic.classList.remove('hit-flash-effect'), 110);
      }
    }
    
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', TargetX);
    text.setAttribute('y', TargetY - 45);
    text.textContent = dmg;
    
    if (isCrit) {
      text.setAttribute('class', 'crit-text');
      text.setAttribute('fill', '#facc15');
      text.style.setProperty('--ty', `${TargetY - 45}px`);
    } else {
      text.setAttribute('class', 'dmg-text');
      const elementColors = {
        water: '#60a5fa',
        fire: '#f97316',
        wind: '#34d399',
        earth: '#a3e635',
        holy: '#fde047',
        shadow: '#a855f7',
        neutral: '#ffffff'
      };
      text.setAttribute('fill', elementColors[element] || '#ffffff');
    }
    document.getElementById('fx-fg-layer').appendChild(text);
    setTimeout(() => text.remove(), 950);

    // ── 命中特效（按屬性與物理/魔法）──
    const hitColor = ELEM_COLOR[element] || '#ffffff';
    const hitGlow  = ELEM_GLOW[element]  || '#888888';
    const fgLayer  = document.getElementById('fx-fg-layer');
    const bgLayer  = document.getElementById('fx-bg-layer');
    const vfxOn    = Boolean(window.BattleVFX && window.BattleVFX.enabled);

    if (vfxOn) {
      window.BattleVFX.playElementImpact(
        defender,
        element,
        isMagicHit,
        isCrit,
        Boolean(lastAtk.isUlt),
        elemMult >= 1.99
      );
      if (!isMagicHit && !lastAtk.isArcher) {
        window.BattleVFX.playMeleeSlash(
          defender,
          attacker,
          element,
          lastAtk.meleeStyle || 'blade',
          isCrit,
          Boolean(lastAtk.isUlt)
        );
      }
      if (isBlock) {
        window.BattleVFX.playBlockSparks(defender);
      }
    } else if (!isMagicHit) {
      // 物理（基本特效備援）：多道斜線交叉斬
      const slashAngles = isCrit ? [-40,-15,10,35] : [-30, 10];
      slashAngles.forEach((angle, si) => {
        setTimeout(() => {
          const slash = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          const rad = angle * Math.PI / 180;
          const len = isCrit ? 55 : 42;
          const dx = Math.cos(rad) * len, dy = Math.sin(rad) * len;
          slash.setAttribute('d', `M ${TargetX - dx} ${TargetY - dy} L ${TargetX + dx} ${TargetY + dy}`);
          slash.setAttribute('class', 'sword-slash');
          slash.setAttribute('stroke', hitColor);
          slash.setAttribute('stroke-width', isCrit ? '4' : '2.5');
          slash.setAttribute('filter', `drop-shadow(0 0 6px ${hitGlow})`);
          fgLayer.appendChild(slash);
          setTimeout(() => slash.remove(), 220);
        }, si * 30);
      });
    } else {
      // 魔法（基本特效備援）：屬性爆炸環
      const wave = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      wave.setAttribute('cx', TargetX); wave.setAttribute('cy', TargetY);
      wave.setAttribute('class', 'magic-wave');
      wave.setAttribute('stroke', hitColor);
      wave.setAttribute('stroke-width', '3');
      wave.setAttribute('filter', `drop-shadow(0 0 8px ${hitGlow})`);
      fgLayer.appendChild(wave);
      setTimeout(() => wave.remove(), 400);
    }

    // 爆擊：全螢幕閃白
    if (isCrit) {
      const flash = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      flash.setAttribute('x','-10'); flash.setAttribute('y','-10');
      flash.setAttribute('width','820'); flash.setAttribute('height','530');
      flash.setAttribute('fill', hitColor); flash.setAttribute('opacity', '0.18');
      flash.setAttribute('class', 'crit-flash');
      bgLayer.appendChild(flash);
      setTimeout(() => flash.remove(), 180);
    }
    
    if (isBlock && !vfxOn) {
      for (let i = 0; i < 7; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 35 + Math.random() * 45;
        const dx = Math.cos(angle) * speed;
        const dy = Math.sin(angle) * speed;
        
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', TargetX);
        line.setAttribute('y1', TargetY);
        line.setAttribute('x2', TargetX + dx);
        line.setAttribute('y2', TargetY + dy);
        line.setAttribute('class', 'block-spark');
        line.style.setProperty('--dx', `${dx}px`);
        line.style.setProperty('--dy', `${dy}px`);
        
        document.getElementById('fx-fg-layer').appendChild(line);
        setTimeout(() => line.remove(), 350);
      }
    }
    
    if (elemMult >= 1.99) {
      const fxBg = document.getElementById('fx-bg-layer');
      if (element === 'holy') {
        const cross = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        cross.setAttribute('transform', `translate(${TargetX}, ${TargetY})`);
        cross.setAttribute('class', 'cross-vfx');

        const hLine = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        hLine.setAttribute('x', '-60'); hLine.setAttribute('y', '-8'); hLine.setAttribute('width', '120'); hLine.setAttribute('height', '16');
        hLine.setAttribute('fill', '#ffd700'); hLine.setAttribute('opacity', '0.8'); hLine.setAttribute('rx', '4');

        const vLine = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        vLine.setAttribute('x', '-8'); vLine.setAttribute('y', '-60'); vLine.setAttribute('width', '16'); vLine.setAttribute('height', '120');
        vLine.setAttribute('fill', '#ffd700'); vLine.setAttribute('opacity', '0.8'); vLine.setAttribute('rx', '4');

        cross.appendChild(hLine);
        cross.appendChild(vLine);
        fxBg.appendChild(cross);
        setTimeout(() => cross.remove(), 600);
      } else {
        const wave = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        wave.setAttribute('cx', TargetX);
        wave.setAttribute('cy', TargetY);
        wave.setAttribute('class', 'shockwave');
        const elementColors = {
          water: '#3b82f6',
          fire: '#ef4444',
          wind: '#10b981',
          shadow: '#8b5cf6',
          earth: '#84cc16',
          neutral: '#ffffff'
        };
        wave.setAttribute('stroke', elementColors[element] || '#ffffff');
        fxBg.appendChild(wave);
        setTimeout(() => wave.remove(), 550);
      }

      // "SUPER!" floating label for super-effective hits
      const superColors = {
        fire: { fill: '#fbbf24', stroke: '#c2410c' },
        water: { fill: '#7dd3fc', stroke: '#1d4ed8' },
        wind: { fill: '#86efac', stroke: '#15803d' },
        earth: { fill: '#bef264', stroke: '#4d7c0f' },
        holy: { fill: '#fef08a', stroke: '#a16207' },
        shadow: { fill: '#d8b4fe', stroke: '#6b21a8' },
        neutral: { fill: '#f1f5f9', stroke: '#475569' },
      };
      const sc = superColors[element] || superColors.neutral;
      const superText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      superText.setAttribute('x', TargetX);
      superText.setAttribute('y', TargetY - 60);
      superText.setAttribute('text-anchor', 'middle');
      superText.setAttribute('class', 'super-text');
      superText.setAttribute('fill', sc.fill);
      superText.setAttribute('stroke', sc.stroke);
      superText.textContent = '超有效！';
      document.getElementById('fx-fg-layer').appendChild(superText);
      setTimeout(() => superText.remove(), 850);
    }

    // ── Legacy SVG Element Impact Particles & Crit Rays (fallback when Rich VFX is off) ──
    if (!vfxOn) {
      const elemParticleConfig = {
        fire:    { color: '#f97316', altColor: '#fbbf24', count: 8, shape: 'circle', rise: true },
        water:   { color: '#38bdf8', altColor: '#93c5fd', count: 7, shape: 'circle', rise: false },
        wind:    { color: '#4ade80', altColor: '#a3e635', count: 6, shape: 'line',   rise: true },
        earth:   { color: '#84cc16', altColor: '#a16207', count: 5, shape: 'rect',   rise: false },
        holy:    { color: '#fde047', altColor: '#fbbf24', count: 8, shape: 'star',   rise: true },
        shadow:  { color: '#a855f7', altColor: '#6d28d9', count: 6, shape: 'circle', rise: false },
        neutral: { color: '#e2e8f0', altColor: '#94a3b8', count: 5, shape: 'circle', rise: false },
      };
      const cfg = elemParticleConfig[element] || elemParticleConfig.neutral;
      const fxFg = document.getElementById('fx-fg-layer');
      for (let i = 0; i < cfg.count; i++) {
        setTimeout(() => {
          const angle = -Math.PI / 2 + (Math.random() - 0.5) * (cfg.rise ? Math.PI * 0.7 : Math.PI * 2);
          const speed = 25 + Math.random() * 45;
          const dx = Math.cos(angle) * speed;
          const dy = cfg.rise ? -(20 + Math.random() * 50) : Math.sin(angle) * speed;
          const dur = 0.55 + Math.random() * 0.3;
          const sz = 3 + Math.random() * 5;
          const color = Math.random() > 0.4 ? cfg.color : cfg.altColor;

          let p;
          if (cfg.shape === 'rect') {
            p = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            p.setAttribute('x', TargetX + (Math.random() - 0.5) * 20);
            p.setAttribute('y', TargetY + (Math.random() - 0.5) * 20);
            p.setAttribute('width', sz); p.setAttribute('height', sz);
            p.setAttribute('fill', color);
          } else if (cfg.shape === 'line') {
            p = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            p.setAttribute('x1', TargetX); p.setAttribute('y1', TargetY);
            p.setAttribute('x2', TargetX + dx * 0.3); p.setAttribute('y2', TargetY + dy * 0.3);
            p.setAttribute('stroke', color); p.setAttribute('stroke-width', '2.5');
          } else {
            p = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            p.setAttribute('cx', TargetX + (Math.random() - 0.5) * 16);
            p.setAttribute('cy', TargetY + (Math.random() - 0.5) * 16);
            p.setAttribute('r', sz / 2);
            p.setAttribute('fill', color);
          }
          p.setAttribute('class', 'elem-particle');
          p.style.setProperty('--dx', `${dx}px`);
          p.style.setProperty('--dy', `${dy}px`);
          p.style.setProperty('--dur', `${dur}s`);
          fxFg.appendChild(p);
          setTimeout(() => p.remove(), dur * 1000 + 100);
        }, i * 40);
      }

      if (isCrit) {
        const rayCount = 10;
        for (let i = 0; i < rayCount; i++) {
          const angle = (i / rayCount) * Math.PI * 2;
          const len = 35 + Math.random() * 30;
          const x2 = TargetX + Math.cos(angle) * len;
          const y2 = TargetY + Math.sin(angle) * len;
          const ray = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          ray.setAttribute('x1', TargetX); ray.setAttribute('y1', TargetY);
          ray.setAttribute('x2', x2);      ray.setAttribute('y2', y2);
          ray.setAttribute('class', 'crit-ray');
          ray.setAttribute('stroke', '#facc15');
          ray.setAttribute('stroke-dasharray', `${len} ${len}`);
          ray.setAttribute('stroke-dashoffset', `${len}`);
          fxFg.appendChild(ray);
          setTimeout(() => ray.remove(), 450);
        }
      }
    }

    const defenderFighter = defender === 'P1' ? p1Fighter : p2Fighter;
    if (defenderFighter && dmg >= defenderFighter.maxHP * 0.25) {
      const stage = document.getElementById('battleStage');
      if (stage) {
        stage.classList.add('screen-shake');
        setTimeout(() => stage.classList.remove('screen-shake'), 180);
      }
    }
  }

  if (meta.type === 'shield') {
    const target = meta.target;
    const stageX = target === 'P1' ? 140 : 540;
    const TargetX = stageX + 60;
    const TargetY = 220;

    const targetFighter = target === 'P1' ? p1Fighter : p2Fighter;
    const element = targetFighter.meta.base_element || 'neutral';

    // Character cast pose + persistent shield dome + hexagonal rune pulse
    setCharPose(target, 'cast', 360);
    showShieldDome(target, element);
    if (window.BattleVFX?.enabled) {
      window.BattleVFX.playShieldActivate(target, element);
    }
    
    const shieldCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    shieldCircle.setAttribute('cx', TargetX);
    shieldCircle.setAttribute('cy', TargetY);
    shieldCircle.setAttribute('class', 'shield-vfx');
    shieldCircle.setAttribute('stroke', ELEM_COLOR[element] || '#ffffff');
    document.getElementById('fx-bg-layer').appendChild(shieldCircle);
    setTimeout(() => shieldCircle.remove(), 750);
  }
  
  if (meta.type === 'heal' || meta.type === 'lifesteal') {
    const target = meta.target;
    const stageX = target === 'P1' ? 140 : 540;
    const startX = stageX + 60;
    const startY = 220;
    
    const isLifesteal = meta.type === 'lifesteal';
    const color = isLifesteal ? '#ef4444' : '#10b981';

    // Character lift + glowing heal pillar + floating +amount
    if (!isLifesteal) setCharPose(target, 'cast', 360);
    triggerMotionClass(target, 'graphic', 'anim-heal', 480);
    showHealPillar(target, color, meta.amount);

    if (window.BattleVFX?.enabled) {
      if (isLifesteal) {
        const victim = target === 'P1' ? 'P2' : 'P1';
        window.BattleVFX.playLifestealDrain(victim, target);
      } else {
        window.BattleVFX.playHealBurst(target, color);
      }
    }
    
    for (let i = 0; i < 6; i++) {
      setTimeout(() => {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        p.setAttribute('x', startX + Math.random() * 60 - 30);
        p.setAttribute('y', startY + 30);
        p.setAttribute('class', 'lifesteal-particle');
        p.style.fill = color;
        p.textContent = '+';
        document.getElementById('fx-fg-layer').appendChild(p);
        setTimeout(() => p.remove(), 700);
      }, i * 80);
    }
  }
  
  if (meta.type === 'cast_start') {
    const attacker = meta.attacker;
    const castTime = meta.castTime;
    const attackerFighter = attacker === 'P1' ? p1Fighter : p2Fighter;
    const attackerName = attackerFighter.meta.name;
    const skillMatch = entry.msg ? entry.msg.match(/開始吟唱 \[([^\]]+)\]\(([^)]+)\)/) : null;
    const skillLabel = meta.skillName || (skillMatch ? skillMatch[1] : '技能');
    const castElem = (skillMatch ? skillMatch[2] : null) || attackerFighter.meta.base_element || 'neutral';

    updateBattleBanner(`🔮 ${attacker} [${attackerName}] 開始吟唱 【${skillLabel}】... (預估: ${Math.round(castTime)}ms)`, '#38bdf8');

    // Character switches to cast pose + casting tremor + rotating elemental magic circle
    setCharPose(attacker, 'cast', 0);
    triggerMotionClass(attacker, 'graphic', 'anim-casting', Math.max(450, Math.min(castTime, 2500)));
    showCastCircle(attacker, castElem);

    const castGroup = document.getElementById(attacker === 'P1' ? 'p1StageCastGroup' : 'p2StageCastGroup');
    const castFill = document.getElementById(attacker === 'P1' ? 'p1StageCastFill' : 'p2StageCastFill');
    if (castGroup && castFill) {
      castGroup.style.display = 'block';
      castFill.style.transition = 'none';
      castFill.setAttribute('width', '0');
      castFill.style.width = '0px';
      castFill.style.fill = ELEM_COLOR[castElem] || '#3b82f6';
      castFill.getBoundingClientRect();
      const visualDur = Math.max(180, Math.min(castTime, 1400));
      castFill.style.transition = `width ${visualDur}ms linear`;
      castFill.style.width = '300px';
    }
  }
  
  if (meta.type === 'interrupt') {
    const target = meta.target;
    const targetName = target === 'P1' ? p1Fighter.meta.name : p2Fighter.meta.name;
    updateBattleBanner(`💥 ${target} [${targetName}] 的吟唱被 【強行中斷】 了！`, '#f43f5e');

    hideCastCircle(target);
    setCharPose(target, 'hit', 340);
    triggerMotionClass(target, 'motion', target === 'P1' ? 'anim-hit-p1' : 'anim-hit-p2', 360);

    const castGroup = document.getElementById(target === 'P1' ? 'p1StageCastGroup' : 'p2StageCastGroup');
    const castFill = document.getElementById(target === 'P1' ? 'p1StageCastFill' : 'p2StageCastFill');
    if (castGroup && castFill) {
      castFill.style.transition = 'none';
      castFill.style.fill = '#f43f5e';
      
      const stageX = target === 'P1' ? 140 : 540;
      const stageY = 160 - 22;
      for (let i = 0; i < 12; i++) {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        p.setAttribute('cx', stageX + 50 + Math.random() * 20 - 10);
        p.setAttribute('cy', stageY + 3);
        p.setAttribute('r', 2 + Math.random() * 2.5);
        p.setAttribute('class', 'cast-interrupt-particle');
        const angle = Math.random() * Math.PI * 2;
        const speed = 25 + Math.random() * 35;
        p.style.setProperty('--dx', `${Math.cos(angle) * speed}px`);
        p.style.setProperty('--dy', `${Math.sin(angle) * speed}px`);
        document.getElementById('fx-fg-layer').appendChild(p);
        setTimeout(() => p.remove(), 450);
      }
      
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', target === 'P1' ? 200 : 600);
      text.setAttribute('y', 130);
      text.setAttribute('class', 'miss-text');
      text.style.fill = '#9ca3af';
      text.style.fontWeight = '800';
      text.textContent = 'INTERRUPTED!';
      document.getElementById('fx-fg-layer').appendChild(text);
      setTimeout(() => text.remove(), 800);
      setTimeout(() => { castGroup.style.display = 'none'; }, 300);
    }
  }
  
  if (meta.type === 'status_apply') {
    const target = meta.target;
    const status = meta.status;
    const targetName = target === 'P1' ? p1Fighter.meta.name : p2Fighter.meta.name;
    const emoji = REPLAY_STATUS_EMOJIS[status] || '';
    updateBattleBanner(`💫 ${target} [${targetName}] 陷入了 【${emoji} ${STATUS_NAMES[status]}】 狀態！`, '#c084fc');
    
    replayState[target].statuses[status] = true;
    
    const castGroup = document.getElementById(target === 'P1' ? 'p1StageCastGroup' : 'p2StageCastGroup');
    if (castGroup && (status === 'frozen' || status === 'petrified' || status === 'stunned')) {
      castGroup.style.display = 'none';
      hideCastCircle(target);
    }
    
    refreshStatusVisuals(target);
    if (window.BattleVFX) {
      window.BattleVFX.setStatuses(target, replayState[target].statuses);
      if (!instant && window.BattleVFX.enabled) {
        window.BattleVFX.playStatusApply(target, status);
      }
    }
  }
  
  if (meta.type === 'status_expire') {
    const target = meta.target;
    const status = meta.status;
    const targetName = target === 'P1' ? p1Fighter.meta.name : p2Fighter.meta.name;
    const emoji = REPLAY_STATUS_EMOJIS[status] || '';
    updateBattleBanner(`✨ ${target} [${targetName}] 的 【${emoji} ${STATUS_NAMES[status]}】 狀態解除了。`, '#38bdf8');
    
    delete replayState[target].statuses[status];
    refreshStatusVisuals(target);
    if (window.BattleVFX) {
      window.BattleVFX.setStatuses(target, replayState[target].statuses);
      if (!instant && window.BattleVFX.enabled) {
        window.BattleVFX.playStatusExpire(target, status);
      }
    }
  }

  if (meta.type === 'combo_reaction') {
    const target = meta.target;
    updateBattleBanner(`💥 【元素連擊反應】 ${meta.label}！`, '#facc15');
    if (!instant && window.BattleVFX?.enabled) {
      window.BattleVFX.playComboReaction(target, meta.reaction, meta.label, meta.element);
    }
  }

  if (meta.type === 'cleanse') {
    const target = meta.target;
    const targetName = target === 'P1' ? p1Fighter.meta.name : p2Fighter.meta.name;
    updateBattleBanner(`✨ ${target} [${targetName}] 發動 【淨化】 解除所有負面狀態！`, '#67e8f9');
    replayState[target].statuses = {};
    refreshStatusVisuals(target);
    if (window.BattleVFX) {
      window.BattleVFX.setStatuses(target, {});
      if (!instant && window.BattleVFX.enabled) {
        window.BattleVFX.playCleanse(target);
      }
    }
  }

  if (meta.type === 'buff_apply') {
    const target = meta.target;
    const targetName = target === 'P1' ? p1Fighter.meta.name : p2Fighter.meta.name;
    const statLabel = { atk: '攻擊', def: '防禦', speed: '神速' }[meta.stat] || meta.stat;
    updateBattleBanner(`⬆️ ${target} [${targetName}] 獲得 【${statLabel}強化 +${Math.round((meta.value || 0) * 100)}%】！`, '#34d399');
    if (!instant && window.BattleVFX?.enabled) {
      window.BattleVFX.playBuffApply(target, meta.stat);
    }
  }

  if (meta.type === 'buff_expire') {
    const target = meta.target;
    const targetName = target === 'P1' ? p1Fighter.meta.name : p2Fighter.meta.name;
    const statLabel = { atk: '攻擊', def: '防禦', speed: '神速' }[meta.stat] || meta.stat;
    updateBattleBanner(`⬇️ ${target} [${targetName}] 的 【${statLabel}強化】 結束。`, '#94a3b8');
  }
  
  if (meta.type === 'end') {
    hideCastCircle('P1');
    hideCastCircle('P2');
    hideShieldDome('P1');
    hideShieldDome('P2');
    if (window.BattleVFX) {
      window.BattleVFX.setStatuses('P1', {});
      window.BattleVFX.setStatuses('P2', {});
    }
    const cg1 = document.getElementById('p1StageCastGroup');
    const cg2 = document.getElementById('p2StageCastGroup');
    if (cg1) cg1.style.display = 'none';
    if (cg2) cg2.style.display = 'none';

    const applyKO = (side) => {
      const S = _normSide(side);
      const parts = _getStageParts(S);
      setCharPose(S, 'ko', 0, true);
      if (parts && parts.graphic) {
        parts.graphic.classList.add('anim-no-breath');
      }
      const cls = _charAnimState[S].hasSprites
        ? (S === 'P1' ? 'anim-ko-sprite-p1' : 'anim-ko-sprite-p2')
        : (S === 'P1' ? 'anim-ko-fallback-p1' : 'anim-ko-fallback-p2');
      triggerMotionClass(S, 'motion', cls, 0);
      if (!instant && window.BattleVFX?.enabled) window.BattleVFX.playKOImpact(S);
    };

    const applyVictory = (side) => {
      const S = _normSide(side);
      setCharPose(S, 'victory', 0, true);
      triggerMotionClass(S, 'graphic', 'anim-victory', 0);
      showVictoryEffect(S);
      if (!instant && window.BattleVFX?.enabled) window.BattleVFX.playVictoryCelebration(S);
    };

    if (meta.draw) {
      updateBattleBanner(`💀 戰鬥結束！雙方同歸於盡，此戰無勝者。`, '#e2e8f0');
      applyKO('P1');
      applyKO('P2');
    } else if (meta.timeout) {
      updateBattleBanner(`⏱️ 時間超限，對決平手結束。`, '#9ca3af');
    } else {
      const winner = meta.winner;
      const loser = winner === 'P1' ? 'P2' : 'P1';
      const winnerName = winner === 'P1' ? p1Fighter.meta.name : p2Fighter.meta.name;
      const winnerLabel = winner === 'P1' ? '艾倫陣營' : '米森陣營';
      updateBattleBanner(`🏆 戰鬥結束！勝者為 ${winnerLabel} [${winnerName}]！`, '#facc15');
      applyKO(loser);
      applyVictory(winner);
    }
  }
}

function updateHPBars(snap, spSnap) {
  if (!p1Fighter || !p2Fighter) return;
  const hp1 = snap ? Math.max(0, snap.p1) : Math.max(0, p1Fighter.hp);
  const hp2 = snap ? Math.max(0, snap.p2) : Math.max(0, p2Fighter.hp);
  const p1pct = Math.min(100, Math.max(0, (hp1 / p1Fighter.maxHP) * 100));
  const p2pct = Math.min(100, Math.max(0, (hp2 / p2Fighter.maxHP) * 100));
  const b1 = document.getElementById('p1CardHpBar');
  const b2 = document.getElementById('p2CardHpBar');
  const l1 = document.getElementById('p1CardHpLabel');
  const l2 = document.getElementById('p2CardHpLabel');
  if (b1) b1.style.width = p1pct + '%';
  if (b2) b2.style.width = p2pct + '%';
  if (l1) l1.textContent = `${Math.round(hp1)} / ${Math.round(p1Fighter.maxHP)}`;
  if (l2) l2.textContent = `${Math.round(hp2)} / ${Math.round(p2Fighter.maxHP)}`;

  // Update stage HP bars (3px per 1% HP, total width = 300px)
  const sb1 = document.getElementById('p1StageHpFill');
  const sbuf1 = document.getElementById('p1StageHpBuffer');
  const sb2 = document.getElementById('p2StageHpFill');
  const sbuf2 = document.getElementById('p2StageHpBuffer');
  if (sb1) sb1.setAttribute('width', (p1pct * 3).toFixed(1));
  if (sbuf1) sbuf1.setAttribute('width', (p1pct * 3).toFixed(1));
  if (sb2) sb2.setAttribute('width', (p2pct * 3).toFixed(1));
  if (sbuf2) sbuf2.setAttribute('width', (p2pct * 3).toFixed(1));

  // Update stage SP bars
  const sp1 = spSnap ? Math.max(0, spSnap.p1) : (p1Fighter.maxSP || 300);
  const sp2 = spSnap ? Math.max(0, spSnap.p2) : (p2Fighter.maxSP || 300);
  const sp1Pct = p1Fighter.maxSP ? Math.min(100, (sp1 / p1Fighter.maxSP) * 100) : 100;
  const sp2Pct = p2Fighter.maxSP ? Math.min(100, (sp2 / p2Fighter.maxSP) * 100) : 100;
  const spEl1 = document.getElementById('p1StageSpFill');
  const spEl2 = document.getElementById('p2StageSpFill');
  if (spEl1) spEl1.setAttribute('width', (sp1Pct * 3).toFixed(1));
  if (spEl2) spEl2.setAttribute('width', (sp2Pct * 3).toFixed(1));
}

// ============================================================
// Arena Selector & Replay Timeline Controller
// ============================================================
function onArenaChange() {
  const sel = document.getElementById('arenaSelect');
  const arenaId = sel ? sel.value : 'colosseum';
  if (window.BattleVFX) {
    window.BattleVFX.setArena(arenaId);
  }
}

const _replayCtrl = {
  runId: 0,
  timer: null,
  idx: 0,
  paused: false,
  lastHpSnap: null,
  lastSpSnap: null,
  arena: 'colosseum',
};

function _replayStopTimer() {
  if (_replayCtrl.timer) {
    clearTimeout(_replayCtrl.timer);
    _replayCtrl.timer = null;
  }
}

function _formatReplayMs(ms) {
  const s = Math.max(0, (ms || 0) / 1000);
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = (s % 60).toFixed(1).padStart(4, '0');
  return `${mm}:${ss}`;
}

function _updateReplayHUD() {
  const scrubber = document.getElementById('replayScrubber');
  const timeEl = document.getElementById('replayTimeLabel');
  const stepEl = document.getElementById('replayStepLabel');
  const pauseBtn = document.getElementById('replayPauseBtn');
  const total = logQueue.length;
  const shownIdx = Math.min(Math.max(0, _replayCtrl.idx - 1), Math.max(0, total - 1));
  const curMs = total > 0 ? (logQueue[shownIdx]?.ms || 0) : 0;
  const endMs = total > 0 ? (logQueue[total - 1]?.ms || 0) : 0;

  if (scrubber) {
    scrubber.max = String(Math.max(0, total - 1));
    scrubber.value = String(shownIdx);
  }
  if (timeEl) timeEl.textContent = `${_formatReplayMs(curMs)} / ${_formatReplayMs(endMs)}`;
  if (stepEl) stepEl.textContent = `${Math.min(_replayCtrl.idx, total)}/${total}`;
  if (pauseBtn) pauseBtn.textContent = (_replayCtrl.paused || _replayCtrl.idx >= total) ? '▶' : '⏸';
}

function _buildReplayMarkers() {
  const container = document.getElementById('replayMarkers');
  if (!container) return;
  container.innerHTML = '';
  const total = logQueue.length;
  if (total <= 1) return;

  const maxIdx = total - 1;
  logQueue.forEach((entry, i) => {
    const m = entry.meta;
    if (!m) return;
    let color = null;
    let tip = '';
    if (m.type === 'combo_reaction') {
      color = '#e879f9';
      tip = `${_formatReplayMs(entry.ms)} 💥 ${m.label}`;
    } else if (m.type === 'status_apply') {
      color = '#38bdf8';
      tip = `${_formatReplayMs(entry.ms)} ${REPLAY_STATUS_EMOJIS[m.status] || '✨'} ${STATUS_NAMES[m.status] || m.status}`;
    } else if (m.type === 'hit' && m.isCrit) {
      color = '#facc15';
      tip = `${_formatReplayMs(entry.ms)} 💥 暴擊 ${m.dmg}`;
    } else if (m.type === 'end') {
      color = '#f43f5e';
      tip = `${_formatReplayMs(entry.ms)} 🏆 戰鬥結束`;
    }
    if (!color) return;

    const dot = document.createElement('span');
    dot.className = 'replay-marker';
    dot.style.left = `${(i / maxIdx) * 100}%`;
    dot.style.background = color;
    dot.style.color = color;
    dot.title = tip;
    dot.onclick = (ev) => {
      ev.stopPropagation();
      replaySeekTo(i);
    };
    container.appendChild(dot);
  });
}

function _getLiveMsPerLine() {
  const speedMap = { 1: 1200, 2: 600, 3: 240, 4: 80, 5: 20 };
  const speed = parseInt(document.getElementById('speedSlider')?.value, 10) || 3;
  return { speed, msPerLine: speedMap[speed] || 240 };
}

function _replayStepTick() {
  if (_replayCtrl.runId !== _simRunId || _replayCtrl.paused) return;
  if (_replayCtrl.idx >= logQueue.length) {
    updateHPBars(_replayCtrl.lastHpSnap, _replayCtrl.lastSpSnap);
    _updateReplayHUD();
    const btn = document.getElementById('startBtn');
    if (btn) btn.disabled = false;
    return;
  }

  const entry = logQueue[_replayCtrl.idx++];
  appendLog(entry);
  replayVisuals(entry, { instant: false });
  if (entry.hpSnap) _replayCtrl.lastHpSnap = entry.hpSnap;
  if (entry.spSnap) _replayCtrl.lastSpSnap = entry.spSnap;
  updateHPBars(_replayCtrl.lastHpSnap, _replayCtrl.lastSpSnap);
  _updateReplayHUD();

  const { speed, msPerLine } = _getLiveMsPerLine();
  let delay = msPerLine;
  if (entry.meta && entry.meta.type === 'attack_start' && entry.meta.isSkill && speed <= 3) {
    const atkF = entry.meta.attacker === 'P1' ? p1Fighter : p2Fighter;
    if (_isUltimateSkill(atkF, entry.meta.skillName)) delay += 220;
  }
  if (entry.meta && entry.meta.type === 'combo_reaction' && speed <= 3) {
    delay += 180;
  }
  if (entry.meta && entry.meta.type === 'hit' && (entry.meta.isCrit || entry.meta.dmg >= 350)) {
    delay += 75;
  }
  _replayCtrl.timer = setTimeout(_replayStepTick, delay);
}

function replaySeekTo(targetIdx, keepPaused = true) {
  if (!logQueue || !logQueue.length) return;
  _replayStopTimer();
  const clamped = Math.max(0, Math.min(logQueue.length - 1, parseInt(targetIdx, 10) || 0));

  // Reset stage state cleanly
  resetAllCharAnims();
  document.getElementById('p1StageStatusIcons').innerHTML = '';
  document.getElementById('p2StageStatusIcons').innerHTML = '';
  document.getElementById('p1StageCastGroup').style.display = 'none';
  document.getElementById('p2StageCastGroup').style.display = 'none';
  document.getElementById('fx-bg-layer').innerHTML = '';
  document.getElementById('fx-fg-layer').innerHTML = '';
  hideShieldDome('P1');
  hideShieldDome('P2');
  hideCastCircle('P1');
  hideCastCircle('P2');
  replayState = { P1: { statuses: {} }, P2: { statuses: {} } };
  if (window.BattleVFX) {
    window.BattleVFX.reset();
    window.BattleVFX.setArena(_replayCtrl.arena);
    if (p1Fighter && p2Fighter) {
      window.BattleVFX.setAmbient(p1Fighter.meta.base_element, p2Fighter.meta.base_element);
    }
  }

  logEl = document.getElementById('log');
  logEl.innerHTML = '';

  let hpSnap = p1Fighter && p2Fighter ? { p1: p1Fighter.maxHP, p2: p2Fighter.maxHP } : null;
  let spSnap = p1Fighter && p2Fighter ? { p1: p1Fighter.maxSP, p2: p2Fighter.maxSP } : null;
  let lastBannerMsg = '⚔️ 模擬開始！';

  for (let i = 0; i <= clamped; i++) {
    const entry = logQueue[i];
    appendLog(entry);
    if (entry.hpSnap) hpSnap = entry.hpSnap;
    if (entry.spSnap) spSnap = entry.spSnap;
    if (entry.msg) lastBannerMsg = entry.msg;

    if (entry.meta) {
      const m = entry.meta;
      if (m.type === 'status_apply') replayState[m.target].statuses[m.status] = true;
      else if (m.type === 'status_expire') delete replayState[m.target].statuses[m.status];
      else if (m.type === 'cleanse') replayState[m.target].statuses = {};
      else if (m.type === 'shield') showShieldDome(m.target);
      else if (m.type === 'end') replayVisuals(entry, { instant: true });
    } else if (entry.msg && (entry.msg.includes('護盾吸收了') || entry.msg.includes('護盾時間到'))) {
      if (p1Fighter && entry.msg.includes(p1Fighter.meta.name)) hideShieldDome('P1');
      if (p2Fighter && entry.msg.includes(p2Fighter.meta.name)) hideShieldDome('P2');
    }
  }

  refreshStatusVisuals('P1');
  refreshStatusVisuals('P2');
  if (window.BattleVFX) {
    window.BattleVFX.setStatuses('P1', replayState.P1.statuses);
    window.BattleVFX.setStatuses('P2', replayState.P2.statuses);
  }
  updateHPBars(hpSnap, spSnap);
  updateBattleBanner(lastBannerMsg, '#93c5fd');

  _replayCtrl.idx = clamped + 1;
  _replayCtrl.lastHpSnap = hpSnap;
  _replayCtrl.lastSpSnap = spSnap;
  _replayCtrl.paused = keepPaused;
  _updateReplayHUD();

  if (!keepPaused && _replayCtrl.idx < logQueue.length) {
    _replayCtrl.timer = setTimeout(_replayStepTick, 120);
  }
}

function replayOnScrub(val) {
  replaySeekTo(parseInt(val, 10) || 0, true);
}

function replayTogglePause() {
  if (!logQueue || !logQueue.length) return;
  if (_replayCtrl.idx >= logQueue.length) {
    replayRestart();
    return;
  }
  _replayCtrl.paused = !_replayCtrl.paused;
  if (_replayCtrl.paused) {
    _replayStopTimer();
  } else {
    _replayCtrl.timer = setTimeout(_replayStepTick, 60);
  }
  _updateReplayHUD();
}

function replayStepForward() {
  if (!logQueue || !logQueue.length) return;
  _replayStopTimer();
  _replayCtrl.paused = true;
  if (_replayCtrl.idx < logQueue.length) {
    const entry = logQueue[_replayCtrl.idx++];
    appendLog(entry);
    replayVisuals(entry, { instant: false });
    if (entry.hpSnap) _replayCtrl.lastHpSnap = entry.hpSnap;
    if (entry.spSnap) _replayCtrl.lastSpSnap = entry.spSnap;
    updateHPBars(_replayCtrl.lastHpSnap, _replayCtrl.lastSpSnap);
  }
  _updateReplayHUD();
}

function replayRestart() {
  if (!logQueue || !logQueue.length) return;
  replaySeekTo(0, false);
}

async function launchBattleReplay(p1raw, p2raw, logs, arenaId, realtime) {
  const runId = ++_simRunId;
  _replayStopTimer();
  _replayCtrl.runId = runId;
  _replayCtrl.arena = arenaId || 'colosseum';
  _replayCtrl.idx = 0;
  _replayCtrl.paused = false;

  const btn = document.getElementById('startBtn');
  logEl = document.getElementById('log');
  logEl.innerHTML = '';

  // Collapse settings panel
  const panel = document.getElementById('top-panel');
  if (panel) panel.classList.add('collapsed');
  const toggleBtn = document.getElementById('togglePanelBtn');
  if (toggleBtn) {
    toggleBtn.textContent = '⚙️ 展開設定';
    toggleBtn.style.borderColor = '#10b981';
    toggleBtn.style.color = '#34d399';
  }

  // Render character cards & VS bar
  renderCharCard('p1Card', p1raw, null, 'p1');
  renderCharCard('p2Card', p2raw, null, 'p2');
  const vsBar = document.getElementById('vsBar');
  vsBar.style.display = 'flex';
  document.getElementById('vsNameP1').textContent = p1raw.meta.name;
  document.getElementById('vsNameP2').textContent = p2raw.meta.name;

  // Show SVG Stage & Reset all stage visuals + character animations
  const stageContainer = document.getElementById('stageContainer');
  if (stageContainer) stageContainer.style.display = 'block';
  resetAllCharAnims();

  document.getElementById('p1StageStatusIcons').innerHTML = '';
  document.getElementById('p2StageStatusIcons').innerHTML = '';
  document.getElementById('p1StageCastGroup').style.display = 'none';
  document.getElementById('p2StageCastGroup').style.display = 'none';
  document.getElementById('fx-bg-layer').innerHTML = '';
  document.getElementById('fx-fg-layer').innerHTML = '';

  replayState = { P1: { statuses: {} }, P2: { statuses: {} } };
  const p1Overlay = document.querySelector('#p1-stage-node .status-fx-overlay');
  const p2Overlay = document.querySelector('#p2-stage-node .status-fx-overlay');
  if (p1Overlay) p1Overlay.innerHTML = '';
  if (p2Overlay) p2Overlay.innerHTML = '';

  const banner = document.getElementById('battleTextBanner');
  if (banner) {
    banner.style.display = 'flex';
    banner.style.color = '#e2e8f0';
    banner.innerHTML = '⚔️ 準備對決...';
  }
  const statusBar = document.getElementById('stageStatusBar');
  if (statusBar) statusBar.style.display = 'flex';
  const p1Label = document.getElementById('p1StatusLabelName');
  const p2Label = document.getElementById('p2StatusLabelName');
  if (p1Label) p1Label.textContent = p1raw.meta.name + ' :';
  if (p2Label) p2Label.textContent = ': ' + p2raw.meta.name;
  const p1SvgList = document.getElementById('p1StatusSvgList');
  const p2SvgList = document.getElementById('p2StatusSvgList');
  if (p1SvgList) { p1SvgList.textContent = '無狀態'; p1SvgList.setAttribute('fill', 'rgba(255,255,255,0.35)'); }
  if (p2SvgList) { p2SvgList.textContent = '無狀態'; p2SvgList.setAttribute('fill', 'rgba(255,255,255,0.35)'); }

  await Promise.all([
    loadAvatarSVG('p1', p1raw.meta.image_url || 'p1_avatar.svg', p1raw.meta.name, '#ff6600', p1raw.meta.image_url_full, p1raw.meta.sprites, p1raw.meta.sprite_tint),
    loadAvatarSVG('p2', p2raw.meta.image_url || 'p2_avatar.svg', p2raw.meta.name, '#a855f7', p2raw.meta.image_url_full, p2raw.meta.sprites, p2raw.meta.sprite_tint),
  ]);

  logQueue = logs;
  const initEntry = logQueue.find(e => e.meta && e.meta.type === 'init');
  if (initEntry) {
    const makeUiFighter = (ui, raw) => ({
      label: ui.label,
      meta: {
        name: ui.name,
        race: ui.race,
        base_element: ui.baseElement,
        image_url: (raw && raw.meta && raw.meta.image_url) || ui.imageUrl,
      },
      skills: (raw && raw.skills) || [],
      passive: (raw && raw.passive) || null,
      maxHP: ui.maxHP,
      hp: ui.maxHP,
      maxSP: ui.maxSP || 300,
      sp: ui.maxSP || 300,
    });
    p1Fighter = makeUiFighter(initEntry.meta.p1, p1raw);
    p2Fighter = makeUiFighter(initEntry.meta.p2, p2raw);
    _replayCtrl.lastHpSnap = { p1: p1Fighter.maxHP, p2: p2Fighter.maxHP };
    _replayCtrl.lastSpSnap = { p1: p1Fighter.maxSP, p2: p2Fighter.maxSP };
    updateHPBars(_replayCtrl.lastHpSnap, _replayCtrl.lastSpSnap);
  }

  if (window.BattleVFX) {
    window.BattleVFX.setArena(_replayCtrl.arena);
  }

  // Show & initialize replay timeline scrubber
  const replayBar = document.getElementById('replayBar');
  if (replayBar) replayBar.style.display = 'flex';
  _buildReplayMarkers();
  _updateReplayHUD();

  if (realtime) {
    playEntranceAnim();
    if (window.BattleVFX?.enabled && p1Fighter && p2Fighter) {
      window.BattleVFX.setAmbient(p1Fighter.meta.base_element, p2Fighter.meta.base_element);
    }
    if (btn) btn.disabled = false;
    _replayCtrl.timer = setTimeout(_replayStepTick, 520);
  } else {
    replaySeekTo(logQueue.length - 1, true);
    if (btn) btn.disabled = false;
  }
}

window.replayPrecomputedBattle = async function (p1raw, p2raw, logs, arenaId) {
  const arenaSel = document.getElementById('arenaSelect');
  if (arenaSel && arenaId) arenaSel.value = arenaId;
  await launchBattleReplay(p1raw, p2raw, logs, arenaId || 'colosseum', true);
  const stage = document.getElementById('stageContainer');
  if (stage) stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

async function startSim() {
  const btn = document.getElementById('startBtn');
  btn.disabled = true;
  logEl = document.getElementById('log');
  logEl.innerHTML = '';

  try {
    const [p1raw, p2raw] = await Promise.all([
      loadCharacter(document.getElementById('p1url'), document.getElementById('p1json'), 'P1'),
      loadCharacter(document.getElementById('p2url'), document.getElementById('p2json'), 'P2'),
    ]);

    if (!window.__wasm || !window.__wasm.isReady()) {
      throw new Error('⚠️ 戰鬥引擎尚未載入，請重新整理頁面後再試。');
    }
    try { window.__wasm.validate(JSON.stringify(p1raw)); } catch(e) { throw new Error('P1 驗證失敗：' + e.toString()); }
    try { window.__wasm.validate(JSON.stringify(p2raw)); } catch(e) { throw new Error('P2 驗證失敗：' + e.toString()); }

    const arenaId = document.getElementById('arenaSelect')?.value || 'colosseum';
    const arenaEffects = document.getElementById('arenaEffectsToggle')?.checked ?? true;
    const optsJson = JSON.stringify({ arena: arenaId, arena_effects: arenaEffects });
    const logJson = window.__wasm.runBattle(JSON.stringify(p1raw), JSON.stringify(p2raw), optsJson);
    const logs = JSON.parse(logJson);

    const realtime = document.getElementById('realtimeMode').checked;
    await launchBattleReplay(p1raw, p2raw, logs, arenaId, realtime);
  } catch(e) {
    logEl.innerHTML = `<span class="log-error">❌ 錯誤：${e.message}</span>`;
    btn.disabled = false;
  }
}

// ============================================================
// Character Editor
// ============================================================
let _edTarget = 'p1'; // 'p1' or 'p2'
let _edSkillCount = 0;

const PRESET_AVATARS = {
  humanoid: ['avatars/humanoid_1.png','avatars/humanoid_2.png','avatars/humanoid_attack.png','avatars/humanoid_magic.png','avatars/humanoid_sustain.png','avatars/humanoid_f_magic.png','avatars/humanoid_f_archer.png'],
  demon:    ['avatars/demon_1.png',   'avatars/demon_2.png',   'avatars/demon_attack.png',   'avatars/demon_magic.png',   'avatars/demon_sustain.png',   'avatars/demon_f_magic.png',   'avatars/demon_f_warrior.png'],
  undead:   ['avatars/undead_1.png',  'avatars/undead_2.png',  'avatars/undead_attack.png',  'avatars/undead_magic.png',  'avatars/undead_sustain.png',  'avatars/undead_f_magic.png',  'avatars/undead_f_archer.png'],
  plant:    ['avatars/plant_1.png',   'avatars/plant_2.png',   'avatars/plant_attack.png',   'avatars/plant_magic.png',   'avatars/plant_sustain.png',   'avatars/plant_f_magic.png',   'avatars/plant_f_archer.png'],
  dragon:   ['avatars/dragon_1.png',  'avatars/dragon_2.png',  'avatars/dragon_attack.png',  'avatars/dragon_magic.png',  'avatars/dragon_sustain.png',  'avatars/dragon_f_magic.png',  'avatars/dragon_f_warrior.png'],
};

function renderPresetAvatars(race, currentUrl) {
  const container = document.getElementById('edPresetAvatars');
  if (!container) return;
  container.innerHTML = '';
  const list = PRESET_AVATARS[race] || [];
  list.forEach(url => {
    const item = document.createElement('div');
    item.className = 'preset-avatar-item';
    if (currentUrl === url) {
      item.classList.add('selected');
    }
    item.innerHTML = `<img src="${url}" alt="${race}">`;
    item.addEventListener('click', () => {
      document.querySelectorAll('.preset-avatar-item').forEach(el => el.classList.remove('selected'));
      item.classList.add('selected');
      document.getElementById('edImageUrl').value = url;
    });
    container.appendChild(item);
  });
}

// Attach event listeners for preset avatar inputs
document.getElementById('edRace').addEventListener('change', (e) => {
  const race = e.target.value;
  const currentUrl = document.getElementById('edImageUrl').value.trim();
  renderPresetAvatars(race, currentUrl);
});

document.getElementById('edImageUrl').addEventListener('input', (e) => {
  const val = e.target.value.trim();
  document.querySelectorAll('.preset-avatar-item').forEach(item => {
    const img = item.querySelector('img');
    if (img && img.getAttribute('src') === val) {
      item.classList.add('selected');
    } else {
      item.classList.remove('selected');
    }
  });
});

function togglePassiveValueInputs() {
  const type = document.getElementById('edPassiveType').value;
  const valInput = document.getElementById('edPassiveValue');
  const condInput = document.getElementById('edPassiveCond');
  if (type === 'none') {
    valInput.disabled = true;
    condInput.disabled = true;
  } else {
    valInput.disabled = false;
    condInput.disabled = false;
  }
}

function openEditor(target) {
  _edTarget = target;
  _edSkillCount = 0;
  document.getElementById('edSkillsContainer').innerHTML = '';

  // Try to pre-fill from existing JSON string
  const jsonStr = document.getElementById(target + 'json').value.trim();
  let prefill = null;
  if (jsonStr.startsWith('{')) {
    try { prefill = JSON.parse(jsonStr); } catch(e) {}
  }

  if (prefill) {
    const m = prefill.meta || {};
    const s = prefill.stats || {};
    const p = prefill.passive || null;
    document.getElementById('edName').value     = m.name || '';
    document.getElementById('edRace').value     = m.race || 'humanoid';
    document.getElementById('edElement').value  = m.base_element || 'neutral';
    document.getElementById('edImageUrl').value = m.image_url || '';
    document.getElementById('edStory').value    = m.story || '';
    document.getElementById('edSTR').value = s.STR || 50;
    document.getElementById('edAGI').value = s.AGI || 50;
    document.getElementById('edVIT').value = s.VIT || 50;
    document.getElementById('edINT').value = s.INT || 50;
    document.getElementById('edDEX').value = s.DEX || 25;
    document.getElementById('edLUK').value = s.LUK || 25;
    
    // Passive Prefill
    if (p) {
      document.getElementById('edPassiveType').value = p.type || 'none';
      document.getElementById('edPassiveValue').value = Math.round((p.value || 0) * 100);
      document.getElementById('edPassiveCond').value = p.condition || 'always';
    } else {
      document.getElementById('edPassiveType').value = 'none';
      document.getElementById('edPassiveValue').value = 15;
      document.getElementById('edPassiveCond').value = 'always';
    }

    (prefill.skills || []).forEach((sk, idx) => { edAddSkill(sk); edUpdateSkillPower(idx + 1); });
    renderPresetAvatars(m.race || 'humanoid', m.image_url || '');
  } else {
    document.getElementById('edName').value     = '';
    document.getElementById('edRace').value     = 'humanoid';
    document.getElementById('edElement').value  = 'neutral';
    document.getElementById('edImageUrl').value = '';
    document.getElementById('edStory').value    = '';
    document.getElementById('edSTR').value = 50;
    document.getElementById('edAGI').value = 50;
    document.getElementById('edVIT').value = 50;
    document.getElementById('edINT').value = 50;
    document.getElementById('edDEX').value = 25;
    document.getElementById('edLUK').value = 25;
    
    // Default Passive
    document.getElementById('edPassiveType').value = 'none';
    document.getElementById('edPassiveValue').value = 15;
    document.getElementById('edPassiveCond').value = 'always';

    renderPresetAvatars('humanoid', '');
  }

  togglePassiveValueInputs();
  if (typeof window.edSyncAppearanceFromPrefill === 'function') {
    window.edSyncAppearanceFromPrefill(prefill ? prefill.meta : null);
  }

  const label = target === 'p1' ? 'P1' : 'P2';
  document.getElementById('edModalTitle').textContent = `⚔️ 角色編輯器 — ${label}`;
  updateStatSum();
  document.getElementById('charEditorModal').classList.add('open');
  // RAF ensures SVG is visible before measuring
  requestAnimationFrame(() => radarBuild());
}

function closeEditor() {
  document.getElementById('charEditorModal').classList.remove('open');
}

function updateStatSum() {
  const keys = ['STR','AGI','VIT','INT','DEX','LUK'];
  const total = keys.reduce((s, k) => s + (parseInt(document.getElementById('ed'+k).value) || 0), 0);
  const el = document.getElementById('edStatSum');
  const fill = document.getElementById('edStatFill');
  el.textContent = total;
  const pct = Math.min(100, total / 300 * 100);
  fill.style.width = pct + '%';
  if (total > 300) { el.className = 'stat-sum-val over'; fill.style.background = '#ff4444'; }
  else if (total > 270) { el.className = 'stat-sum-val warn'; fill.style.background = '#ffaa00'; }
  else { el.className = 'stat-sum-val ok'; fill.style.background = '#44bb66'; }
}

// ── Radar Chart ──────────────────────────────────────────────
const RADAR_KEYS   = ['STR','AGI','VIT','INT','DEX','LUK'];
const RADAR_LABELS = ['STR\n力量','AGI\n敏捷','VIT\n體質','INT\n智力','DEX\n靈巧','LUK\n幸運'];
const RADAR_CX = 130, RADAR_CY = 130, RADAR_R = 90;
const RADAR_RINGS = 4;

function radarAngle(i) {
  return (Math.PI / 180) * (i * 60 - 90);
}
function radarPoint(i, val) {
  const r = (val / 99) * RADAR_R;
  const a = radarAngle(i);
  return { x: RADAR_CX + r * Math.cos(a), y: RADAR_CY + r * Math.sin(a) };
}
function radarAxisEnd(i) {
  const a = radarAngle(i);
  return { x: RADAR_CX + RADAR_R * Math.cos(a), y: RADAR_CY + RADAR_R * Math.sin(a) };
}
function radarLabelPos(i) {
  const a = radarAngle(i);
  const r = RADAR_R + 20;
  return { x: RADAR_CX + r * Math.cos(a), y: RADAR_CY + r * Math.sin(a) };
}

function radarBuild() {
  const svg = document.getElementById('edRadarSvg');
  if (!svg) return;
  const NS = 'http://www.w3.org/2000/svg';

  // Grid rings
  const gridG = document.getElementById('edRadarGrid');
  gridG.innerHTML = '';
  for (let ring = 1; ring <= RADAR_RINGS; ring++) {
    const r = (ring / RADAR_RINGS) * RADAR_R;
    const pts = RADAR_KEYS.map((_, i) => {
      const a = radarAngle(i);
      return `${RADAR_CX + r * Math.cos(a)},${RADAR_CY + r * Math.sin(a)}`;
    }).join(' ');
    const poly = document.createElementNS(NS, 'polygon');
    poly.setAttribute('points', pts);
    poly.setAttribute('fill', 'none');
    poly.setAttribute('stroke', ring === RADAR_RINGS ? 'rgba(59,130,246,0.25)' : 'rgba(255,255,255,0.07)');
    poly.setAttribute('stroke-width', ring === RADAR_RINGS ? '1.5' : '1');
    gridG.appendChild(poly);
  }

  // Axis lines
  const axesG = document.getElementById('edRadarAxes');
  axesG.innerHTML = '';
  RADAR_KEYS.forEach((_, i) => {
    const end = radarAxisEnd(i);
    const line = document.createElementNS(NS, 'line');
    line.setAttribute('x1', RADAR_CX); line.setAttribute('y1', RADAR_CY);
    line.setAttribute('x2', end.x);    line.setAttribute('y2', end.y);
    line.setAttribute('stroke', 'rgba(255,255,255,0.12)');
    line.setAttribute('stroke-width', '1');
    axesG.appendChild(line);
  });

  // Labels
  const labG = document.getElementById('edRadarLabels');
  labG.innerHTML = '';
  RADAR_LABELS.forEach((lab, i) => {
    const pos = radarLabelPos(i);
    const lines = lab.split('\n');
    const text = document.createElementNS(NS, 'text');
    text.setAttribute('x', pos.x);
    text.setAttribute('y', pos.y - (lines.length > 1 ? 7 : 0));
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'middle');
    text.setAttribute('fill', '#94a3b8');
    text.setAttribute('font-size', '9');
    text.setAttribute('font-family', 'Outfit, sans-serif');
    text.setAttribute('font-weight', '600');
    lines.forEach((ln, li) => {
      const tspan = document.createElementNS(NS, 'tspan');
      tspan.setAttribute('x', pos.x);
      tspan.setAttribute('dy', li === 0 ? '0' : '11');
      tspan.textContent = ln;
      if (li === 0) tspan.setAttribute('fill', '#60a5fa');
      text.appendChild(tspan);
    });
    labG.appendChild(text);
  });

  radarDraw();
  radarInitDrag();
}

function radarDraw() {
  const vals = RADAR_KEYS.map(k => Math.max(1, Math.min(99, parseInt(document.getElementById('ed'+k)?.value) || 1)));
  const pts = vals.map((v, i) => { const p = radarPoint(i, v); return `${p.x},${p.y}`; }).join(' ');
  document.getElementById('edRadarPoly').setAttribute('points', pts);

  const NS = 'http://www.w3.org/2000/svg';
  const handlesG = document.getElementById('edRadarHandles');
  handlesG.innerHTML = '';
  vals.forEach((v, i) => {
    const p = radarPoint(i, v);
    const circle = document.createElementNS(NS, 'circle');
    circle.setAttribute('cx', p.x); circle.setAttribute('cy', p.y);
    circle.setAttribute('r', '7');
    circle.setAttribute('fill', '#3b82f6');
    circle.setAttribute('stroke', '#93c5fd');
    circle.setAttribute('stroke-width', '2');
    circle.setAttribute('style', 'cursor:grab;filter:drop-shadow(0 0 4px #3b82f6aa)');
    circle.setAttribute('data-idx', i);
    handlesG.appendChild(circle);

    // Value label near handle
    const valLab = document.createElementNS(NS, 'text');
    valLab.setAttribute('x', p.x);
    valLab.setAttribute('y', p.y - 11);
    valLab.setAttribute('text-anchor', 'middle');
    valLab.setAttribute('fill', '#e2e8f0');
    valLab.setAttribute('font-size', '9');
    valLab.setAttribute('font-weight', 'bold');
    valLab.setAttribute('font-family', 'Share Tech Mono, monospace');
    valLab.textContent = v;
    handlesG.appendChild(valLab);
  });
}

function radarInitDrag() {
  const svg = document.getElementById('edRadarSvg');
  if (!svg || svg._radarDragInit) return;
  svg._radarDragInit = true;

  let dragging = null;

  function getVal(e, idx) {
    const rect = svg.getBoundingClientRect();
    const scaleX = 260 / rect.width;
    const scaleY = 260 / rect.height;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const mx = (clientX - rect.left) * scaleX - RADAR_CX;
    const my = (clientY - rect.top)  * scaleY - RADAR_CY;
    const a = radarAngle(idx);
    // Project (mx,my) onto axis unit vector
    const proj = mx * Math.cos(a) + my * Math.sin(a);
    return Math.max(1, Math.min(99, Math.round((proj / RADAR_R) * 99)));
  }

  svg.addEventListener('mousedown', e => {
    const handle = e.target.closest('circle[data-idx]');
    if (!handle) return;
    dragging = parseInt(handle.getAttribute('data-idx'));
    svg.style.cursor = 'grabbing';
    e.preventDefault();
  });
  window.addEventListener('mousemove', e => {
    if (dragging === null) return;
    const v = getVal(e, dragging);
    document.getElementById('ed' + RADAR_KEYS[dragging]).value = v;
    updateStatSum();
    radarDraw();
  });
  window.addEventListener('mouseup', () => {
    dragging = null;
    svg.style.cursor = 'default';
  });

  // Touch support
  svg.addEventListener('touchstart', e => {
    const handle = e.target.closest('circle[data-idx]');
    if (!handle) return;
    dragging = parseInt(handle.getAttribute('data-idx'));
    e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchmove', e => {
    if (dragging === null) return;
    const v = getVal(e, dragging);
    document.getElementById('ed' + RADAR_KEYS[dragging]).value = v;
    updateStatSum();
    radarDraw();
  }, { passive: false });
  window.addEventListener('touchend', () => { dragging = null; });
}

function radarSyncFromInputs() {
  updateStatSum();
  radarDraw();
}

function edSkillTypeFields(i, stype, sk) {
  sk = sk || {};
  if (stype === 'damage') {
    return `<div class="ed-row"><span class="ed-label">傷害值</span><input class="ed-input" id="edSk${i}Dmg" type="number" min="0" max="999" value="${sk.base_damage||300}" style="max-width:80px" oninput="edUpdateSkillPower(${i})"><span style="font-size:0.7em;color:#557799;margin-left:6px">上限 999</span></div>
    <div class="skill-power-row" id="edSk${i}PowerRow"></div>`;
  }
  if (stype === 'multi_hit') {
    return `<div class="ed-row"><span class="ed-label">總傷害</span><input class="ed-input" id="edSk${i}Dmg" type="number" min="0" max="999" value="${sk.base_damage||300}" style="max-width:80px" oninput="edUpdateSkillPower(${i})"><span class="ed-label" style="margin-left:8px">連擊段數</span><input class="ed-input" id="edSk${i}Hits" type="number" min="2" max="5" value="${sk.hit_count||3}" style="max-width:60px"><span style="font-size:0.7em;color:#557799;margin-left:4px">段 (2~5)</span></div>
    <div class="skill-power-row" id="edSk${i}PowerRow"></div>`;
  }
  if (stype === 'heal') {
    return `<div class="ed-row"><span class="ed-label">回復量</span><input class="ed-input" id="edSk${i}Heal" type="number" min="1" max="800" value="${sk.base_heal||300}" style="max-width:80px"><span style="font-size:0.7em;color:#557799;margin-left:6px">上限 800</span></div>`;
  }
  if (stype === 'lifesteal') {
    return `<div class="ed-row"><span class="ed-label">傷害值</span><input class="ed-input" id="edSk${i}Dmg" type="number" min="0" max="999" value="${sk.base_damage||300}" style="max-width:80px" oninput="edUpdateSkillPower(${i})"><span class="ed-label" style="margin-left:8px">吸血%</span><input class="ed-input" id="edSk${i}LsPct" type="number" min="5" max="50" value="${Math.round((sk.lifesteal_pct||0.15)*100)}" style="max-width:60px"><span style="font-size:0.7em;color:#557799;margin-left:4px">%（上限50%）</span></div>
    <div class="skill-power-row" id="edSk${i}PowerRow"></div>`;
  }
  if (stype === 'shield') {
    return `<div class="ed-row"><span class="ed-label">護盾值</span><input class="ed-input" id="edSk${i}Shield" type="number" min="1" max="1200" value="${sk.base_shield||400}" style="max-width:80px"><span class="ed-label" style="margin-left:8px">持續(秒)</span><input class="ed-input" id="edSk${i}ShDur" type="number" min="1" max="30" value="${sk.shield_duration||10}" style="max-width:60px"></div>`;
  }
  if (stype === 'restore_sp') {
    return `<div class="ed-row"><span class="ed-label">回復SP</span><input class="ed-input" id="edSk${i}SP" type="number" min="1" max="300" value="${sk.base_sp||100}" style="max-width:80px"><span style="font-size:0.7em;color:#557799;margin-left:6px">上限 300</span></div>`;
  }
  if (stype === 'cleanse') {
    return `<div class="ed-row"><span class="ed-label">附帶回血</span><input class="ed-input" id="edSk${i}Heal" type="number" min="0" max="300" value="${sk.base_heal||100}" style="max-width:80px"><span style="font-size:0.7em;color:#557799;margin-left:6px">解除所有負面狀態，附帶回血 0~300</span></div>`;
  }
  if (stype === 'buff') {
    const bstat = sk.buff_stat || 'atk';
    return `<div class="ed-row">
      <span class="ed-label">強化項目</span>
      <select class="ed-input" id="edSk${i}BuffStat" style="max-width:95px">
        <option value="atk" ${bstat==='atk'?'selected':''}>⚔️ 攻擊</option>
        <option value="def" ${bstat==='def'?'selected':''}>🛡️ 防禦</option>
        <option value="speed" ${bstat==='speed'?'selected':''}>⚡ 神速</option>
      </select>
      <span class="ed-label" style="margin-left:6px">幅度%</span>
      <input class="ed-input" id="edSk${i}BuffVal" type="number" min="10" max="50" value="${Math.round((sk.buff_value||0.25)*100)}" style="max-width:58px">
      <span class="ed-label" style="margin-left:6px">秒數</span>
      <input class="ed-input" id="edSk${i}BuffDur" type="number" min="2" max="15" value="${sk.buff_duration||6}" style="max-width:54px">
    </div>`;
  }
  return '';
}

function edSkillTypeChange(i) {
  const stype = document.getElementById(`edSk${i}Type`).value;
  document.getElementById(`edSk${i}Fields`).innerHTML = edSkillTypeFields(i, stype, {});
  edUpdateSkillPower(i);
}

function edUpdateSkillPower(i) {
  const row = document.getElementById(`edSk${i}PowerRow`);
  if (!row) return;
  const dmg = parseInt(document.getElementById(`edSk${i}Dmg`)?.value) || 0;
  const cd  = parseInt(document.getElementById(`edSk${i}CD`)?.value)  || 5000;
  if (cd <= 0 || dmg <= 0) { row.innerHTML = ''; return; }
  const elem = document.getElementById(`edSk${i}Elem`)?.value || '';
  const cap = elem === 'neutral' ? 140 : 120;
  const dps = dmg / (cd / 1000);
  const pct = Math.min(100, (dps / cap) * 100);
  const over = dps > cap;
  const warn = dps > cap * 0.85;
  const color = over ? '#ef4444' : warn ? '#f59e0b' : '#10b981';
  const neutralTag = elem === 'neutral' ? ' (無屬性上限 140)' : '';
  const label = over ? `⚠️ 超出上限！${dps.toFixed(0)} / ${cap} DPS` : `技能強度 ${dps.toFixed(0)} / ${cap} DPS${neutralTag}`;
  row.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
      <span style="font-size:0.7em;color:${color};font-family:var(--font-mono);white-space:nowrap">${label}</span>
      <div style="flex:1;height:5px;background:rgba(255,255,255,0.08);border-radius:3px;overflow:hidden">
        <div style="width:${pct}%;height:100%;background:${color};border-radius:3px;transition:width 0.15s,background 0.15s"></div>
      </div>
    </div>`;
}

function edAddSkill(prefill) {
  if (_edSkillCount >= 3) return;
  _edSkillCount++;
  const i = _edSkillCount;
  const sk = prefill || {};
  const container = document.getElementById('edSkillsContainer');

  const div = document.createElement('div');
  div.className = 'skill-editor';
  div.id = `edSkill${i}`;
  const stype = sk.skill_type || 'damage';
  const condOpts = [
    ['always', '隨時 always'],
    ['enemy_hp_pct < 50', '敵方 HP < 50%'],
    ['self_hp_pct < 30', '自身 HP < 30%'],
    ['enemy_frozen', '敵方被冰凍 (配風觸發冰裂)'],
    ['enemy_burning', '敵方被燃燒 (配水/風連擊)'],
    ['enemy_petrified', '敵方被石化 (配火觸發爆岩)'],
    ['enemy_paralyzed', '敵方被麻痺 (配水觸發感電)'],
    ['enemy_stunned', '敵方被暈眩'],
    ['enemy_casting', '敵方吟唱中 (可觸發斷招)'],
    ['self_no_shield', '自身無護盾時'],
    ['self_debuffed', '自身有負面狀態時'],
  ];
  div.innerHTML = `
    <div class="skill-editor-header">
      <span class="skill-num">技能 ${i}</span>
      <button class="skill-del-btn" onclick="edRemoveSkill(${i})">✕ 移除</button>
    </div>
    <div class="ed-row">
      <span class="ed-label">名稱</span>
      <input class="ed-input" id="edSk${i}Name" type="text" placeholder="技能名稱" value="${sk.name||''}">
      <span class="ed-label" style="min-width:44px;margin-left:8px">屬性</span>
      <select class="ed-input" id="edSk${i}Elem" onchange="edUpdateSkillPower(${i})">
        ${['neutral','water','fire','earth','wind','holy','shadow'].map(e =>
          `<option value="${e}" ${(sk.element||'neutral')===e?'selected':''}>${e}</option>`).join('')}
      </select>
    </div>
    <div class="ed-row">
      <span class="ed-label">類型</span>
      <select class="ed-input" id="edSk${i}Type" onchange="edSkillTypeChange(${i})" style="max-width:130px">
        <option value="damage" ${stype==='damage'?'selected':''}>⚔️ 傷害</option>
        <option value="multi_hit" ${stype==='multi_hit'?'selected':''}>⚡ 多段連擊</option>
        <option value="heal" ${stype==='heal'?'selected':''}>💚 回復HP</option>
        <option value="lifesteal" ${stype==='lifesteal'?'selected':''}>🩸 吸血</option>
        <option value="shield" ${stype==='shield'?'selected':''}>🛡️ 護盾</option>
        <option value="cleanse" ${stype==='cleanse'?'selected':''}>✨ 淨化解除</option>
        <option value="buff" ${stype==='buff'?'selected':''}>⬆️ 自身強化</option>
        <option value="restore_sp" ${stype==='restore_sp'?'selected':''}>💎 回復SP</option>
      </select>
      <span class="ed-label" style="min-width:52px;margin-left:8px">SP消耗</span>
      <input class="ed-input" id="edSk${i}SpCost" type="number" min="0" max="300" value="${sk.sp_cost||0}" style="max-width:66px">
    </div>
    <div id="edSk${i}Fields">
      ${edSkillTypeFields(i, stype, sk)}
    </div>
    <div class="ed-row">
      <span class="ed-label">吟唱(ms)</span>
      <input class="ed-input" id="edSk${i}Cast" type="number" min="0" value="${sk.cast_time||500}" style="max-width:80px">
      <span class="ed-label" style="min-width:54px;margin-left:8px">冷卻(ms)</span>
      <input class="ed-input" id="edSk${i}CD" type="number" min="500" value="${sk.cooldown||5000}" style="max-width:80px" oninput="edUpdateSkillPower(${i})">
    </div>
    <div class="ed-row">
      <span class="ed-label">條件</span>
      <select class="ed-input" id="edSk${i}Cond">
        ${condOpts.map(([v, lbl]) => `<option value="${v}" ${(sk.condition||'always')===v?'selected':''}>${lbl}</option>`).join('')}
      </select>
      <label style="display:flex;align-items:center;gap:5px;font-size:0.72em;color:#557799;margin-left:10px;cursor:pointer;white-space:nowrap">
        <input type="checkbox" id="edSk${i}Magic" ${sk.is_magic?'checked':''} style="accent-color:#9944cc">
        魔法
      </label>
      <label style="display:flex;align-items:center;gap:5px;font-size:0.72em;color:#f59e0b;margin-left:8px;cursor:pointer;white-space:nowrap" title="命中吟唱中的敵人時強行打斷吟唱">
        <input type="checkbox" id="edSk${i}Interrupt" ${sk.interrupt?'checked':''} style="accent-color:#f59e0b">
        斷招
      </label>
    </div>`;
  container.appendChild(div);
  document.getElementById('edAddSkillBtn').style.display = _edSkillCount >= 3 ? 'none' : '';
}

function edRemoveSkill(i) {
  const el = document.getElementById(`edSkill${i}`);
  if (el) el.remove();
  _edSkillCount = document.querySelectorAll('.skill-editor').length;
  // renumber display
  document.querySelectorAll('.skill-editor').forEach((el, idx) => {
    el.querySelector('.skill-num').textContent = `技能 ${idx+1}`;
  });
  document.getElementById('edAddSkillBtn').style.display = _edSkillCount >= 3 ? 'none' : '';
}

function edImport() {
  const name = document.getElementById('edName').value.trim();
  if (!name) { alert('請輸入角色名稱'); return; }

  const stats = {};
  let total = 0;
  for (const k of ['STR','AGI','VIT','INT','DEX','LUK']) {
    const v = parseInt(document.getElementById('ed'+k).value) || 0;
    stats[k] = v;
    total += v;
  }
  // 素質總和驗證交給 Wasm

  const skills = [];
  document.querySelectorAll('.skill-editor').forEach((el, idx) => {
    const n = el.id.replace('edSkill','');
    const skName = document.getElementById(`edSk${n}Name`).value.trim();
    if (!skName) return;
    const stype = document.getElementById(`edSk${n}Type`)?.value || 'damage';
    const spCost = parseInt(document.getElementById(`edSk${n}SpCost`)?.value) || 0;
    const skill = {
      skill_id: skName.toLowerCase().replace(/\s+/g,'_') + '_' + (idx+1),
      name: skName,
      element: document.getElementById(`edSk${n}Elem`).value,
      skill_type: stype,
      cast_time: parseInt(document.getElementById(`edSk${n}Cast`).value) || 0,
      cooldown: parseInt(document.getElementById(`edSk${n}CD`).value) || 5000,
      condition: document.getElementById(`edSk${n}Cond`).value,
    };
    if (spCost > 0) skill.sp_cost = spCost;
    if (stype === 'damage' || stype === 'lifesteal' || stype === 'multi_hit') {
      skill.base_damage = parseInt(document.getElementById(`edSk${n}Dmg`)?.value) || 0;
    }
    if (stype === 'multi_hit') {
      skill.hit_count = parseInt(document.getElementById(`edSk${n}Hits`)?.value) || 3;
    }
    if (stype === 'lifesteal') {
      skill.lifesteal_pct = (parseInt(document.getElementById(`edSk${n}LsPct`)?.value) || 15) / 100;
    }
    if (stype === 'heal' || stype === 'cleanse') {
      skill.base_heal = parseInt(document.getElementById(`edSk${n}Heal`)?.value) || 0;
    }
    if (stype === 'shield') {
      skill.base_shield = parseInt(document.getElementById(`edSk${n}Shield`)?.value) || 400;
      skill.shield_duration = parseInt(document.getElementById(`edSk${n}ShDur`)?.value) || 10;
    }
    if (stype === 'restore_sp') {
      skill.base_sp = parseInt(document.getElementById(`edSk${n}SP`)?.value) || 100;
    }
    if (stype === 'buff') {
      skill.buff_stat = document.getElementById(`edSk${n}BuffStat`)?.value || 'atk';
      skill.buff_value = (parseInt(document.getElementById(`edSk${n}BuffVal`)?.value) || 25) / 100;
      skill.buff_duration = parseInt(document.getElementById(`edSk${n}BuffDur`)?.value) || 6;
    }
    if (document.getElementById(`edSk${n}Magic`)?.checked) skill.is_magic = true;
    if (document.getElementById(`edSk${n}Interrupt`)?.checked) skill.interrupt = true;
    skills.push(skill);
  });

  const imageUrl = document.getElementById('edImageUrl').value.trim();
  const story    = document.getElementById('edStory').value.trim();

  let passive = null;
  const pType = document.getElementById('edPassiveType').value;
  if (pType !== 'none') {
    const pValRaw = parseInt(document.getElementById('edPassiveValue').value) || 15;
    passive = {
      type: pType,
      value: pValRaw / 100,
      condition: document.getElementById('edPassiveCond').value || 'always'
    };
  }

  const appearanceMeta = (typeof window.edGetAppearanceMeta === 'function') ? window.edGetAppearanceMeta() : {};
  const data = {
    meta: {
      name,
      race: document.getElementById('edRace').value,
      base_element: document.getElementById('edElement').value,
      ...(imageUrl ? { image_url: imageUrl } : {}),
      ...(story    ? { story }               : {}),
      ...appearanceMeta,
    },
    stats,
    skills,
    ...(passive ? { passive } : {})
  };

  try {
    window.__wasm.validate(JSON.stringify(data));
  } catch(e) {
    alert('驗證失敗：' + e.toString());
    return;
  }
  document.getElementById(_edTarget + 'json').value = JSON.stringify(data);
  closeEditor();
}

// ── Toggle settings panel collapse ──────────────────────────
function toggleTopPanel() {
  const panel = document.getElementById('top-panel');
  const btn   = document.getElementById('togglePanelBtn');
  if (!panel || !btn) return;
  const collapsed = panel.classList.toggle('collapsed');
  if (collapsed) {
    btn.textContent = '⚙️ 展開設定';
    btn.style.borderColor = '#10b981';
    btn.style.color = '#34d399';
  } else {
    btn.textContent = '⚙️ 收起設定';
    btn.style.borderColor = '#3b82f6';
    btn.style.color = '#60a5fa';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
