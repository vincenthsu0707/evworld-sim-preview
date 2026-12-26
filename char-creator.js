// ============================================================
// EvWorld Battle Sim — Zero-AI Character Creator, 26-Skin Picker,
// Live Hue Tinting & Browser 2x3 Chroma-Key Sprite Slicer
// ============================================================
(function () {
  'use strict';

  const POSES = ['idle', 'cast', 'attack', 'hit', 'ko', 'victory'];

  const SPRITE_TEMPLATES = [
    { id: 'humanoid_attack',        name: '烈焰劍士',     race: 'humanoid', elem: 'fire' },
    { id: 'humanoid_magic',         name: '聖光魔導士',   race: 'humanoid', elem: 'holy' },
    { id: 'humanoid_sustain',       name: '岩壁守護者',   race: 'humanoid', elem: 'earth' },
    { id: 'humanoid_female_magic',  name: '聖炎女魔導士', race: 'humanoid', elem: 'fire' },
    { id: 'humanoid_female_archer', name: '聖弓女獵手',   race: 'humanoid', elem: 'holy' },
    { id: 'humanoid_akuma',         name: '殺意豪鬼',     race: 'humanoid', elem: 'neutral' },
    { id: 'demon_attack',           name: '炎鬼武士',     race: 'demon',    elem: 'fire' },
    { id: 'demon_magic',            name: '暗影巫師',     race: 'demon',    elem: 'shadow' },
    { id: 'demon_sustain',          name: '虛空魔將',     race: 'demon',    elem: 'shadow' },
    { id: 'demon_female_magic',     name: '魅影女術士',   race: 'demon',    elem: 'shadow' },
    { id: 'demon_female_warrior',   name: '魔焰女戰士',   race: 'demon',    elem: 'fire' },
    { id: 'undead_attack',          name: '骸骨騎士',     race: 'undead',   elem: 'neutral' },
    { id: 'undead_magic',           name: '暗影死靈師',   race: 'undead',   elem: 'shadow' },
    { id: 'undead_sustain',         name: '腐土不滅者',   race: 'undead',   elem: 'earth' },
    { id: 'undead_female_archer',   name: '亡骨女弓手',   race: 'undead',   elem: 'shadow' },
    { id: 'undead_female_magic',    name: '冥骨女巫',     race: 'undead',   elem: 'shadow' },
    { id: 'plant_attack',           name: '疾風荊棘手',   race: 'plant',    elem: 'wind' },
    { id: 'plant_magic',            name: '水精靈師',     race: 'plant',    elem: 'water' },
    { id: 'plant_sustain',          name: '古樹靈',       race: 'plant',    elem: 'earth' },
    { id: 'plant_female_archer',    name: '疾風藤蔓弓手', race: 'plant',    elem: 'wind' },
    { id: 'plant_female_magic',     name: '翠葉精靈師',   race: 'plant',    elem: 'wind' },
    { id: 'dragon_attack',          name: '疾風龍牙士',   race: 'dragon',   elem: 'wind' },
    { id: 'dragon_magic',           name: '炎龍術士',     race: 'dragon',   elem: 'fire' },
    { id: 'dragon_sustain',         name: '冰龍護衛',     race: 'dragon',   elem: 'water' },
    { id: 'dragon_female_magic',    name: '冰龍女法師',   race: 'dragon',   elem: 'water' },
    { id: 'dragon_female_warrior',  name: '龍族女騎士',   race: 'dragon',   elem: 'fire' },
  ];

  // Approximate elemental hue targets for one-click auto-recolor
  const ELEM_TARGET_HUE = {
    fire: 12,
    holy: 48,
    earth: 95,
    wind: 145,
    water: 205,
    shadow: 278,
    neutral: 0,
  };

  const creatorState = {
    templateId: '',       // '' = none (avatar only), '__custom__' = sliced 2x3, or one of 26 IDs
    customSprites: null,  // { idle, cast, attack, hit, ko, victory } DataURLs
    previewPose: 'idle',
    tint: { hue: 0, saturate: 100, brightness: 100 },
  };

  function spritesForTemplate(id) {
    if (!id) return null;
    if (id === '__custom__') return creatorState.customSprites;
    const obj = {};
    POSES.forEach((p) => { obj[p] = `sprites/${id}/${p}.png`; });
    return obj;
  }

  function detectTemplateIdFromSprites(sprites) {
    if (!sprites || !sprites.idle) return '';
    const m = String(sprites.idle).match(/sprites\/([^/]+)\//);
    if (m && SPRITE_TEMPLATES.some((t) => t.id === m[1])) {
      return m[1];
    }
    return '__custom__';
  }

  window.buildSpriteTintFilter = function (tint) {
    if (!tint) return '';
    const h = Math.round(Number(tint.hue) || 0);
    const s = Math.round(Number(tint.saturate) || 100);
    const b = Math.round(Number(tint.brightness) || 100);
    if (h === 0 && s === 100 && b === 100) return '';
    return `hue-rotate(${h}deg) saturate(${(s / 100).toFixed(2)}) brightness(${(b / 100).toFixed(2)})`;
  };

  function populateTemplateSelect() {
    const sel = document.getElementById('edSpriteTemplate');
    if (!sel || sel.dataset.populated === '1') return;
    sel.dataset.populated = '1';
    const raceLabels = {
      humanoid: '人類 Humanoid',
      demon: '惡魔 Demon',
      undead: '不死 Undead',
      plant: '植物 Plant',
      dragon: '龍族 Dragon',
    };
    let html = '<option value="">不使用多幀骨架（僅用頭像／立繪）</option>';
    html += '<option value="__custom__" id="edCustomSpriteOpt" style="display:none">✂️ 自訂切幀 6 動作（已載入）</option>';
    Object.keys(raceLabels).forEach((race) => {
      html += `<optgroup label="${raceLabels[race]}">`;
      SPRITE_TEMPLATES.filter((t) => t.race === race).forEach((t) => {
        html += `<option value="${t.id}">🎬 ${t.name}（6 動作骨架）</option>`;
      });
      html += '</optgroup>';
    });
    sel.innerHTML = html;
  }

  function refreshPreview() {
    const img = document.getElementById('edSpritePreviewImg');
    const empty = document.getElementById('edSpritePreviewEmpty');
    const poseBtns = document.querySelectorAll('#edPoseBtns .ed-pose-btn');
    poseBtns.forEach((b) => {
      b.classList.toggle('active', b.dataset.pose === creatorState.previewPose);
    });

    const hVal = document.getElementById('edTintHueVal');
    const sVal = document.getElementById('edTintSatVal');
    const bVal = document.getElementById('edTintBriVal');
    if (hVal) hVal.textContent = `${creatorState.tint.hue}°`;
    if (sVal) sVal.textContent = `${creatorState.tint.saturate}%`;
    if (bVal) bVal.textContent = `${creatorState.tint.brightness}%`;

    const sprites = spritesForTemplate(creatorState.templateId);
    const filterCss = window.buildSpriteTintFilter(creatorState.tint);

    if (img && empty) {
      if (sprites && (sprites[creatorState.previewPose] || sprites.idle)) {
        img.src = sprites[creatorState.previewPose] || sprites.idle;
        img.style.filter = filterCss;
        img.style.display = 'block';
        empty.style.display = 'none';
      } else {
        const avatarUrl = document.getElementById('edImageUrl')?.value.trim();
        if (avatarUrl) {
          img.src = avatarUrl;
          img.style.filter = filterCss;
          img.style.display = 'block';
          empty.style.display = 'none';
        } else {
          img.style.display = 'none';
          empty.style.display = 'flex';
        }
      }
    }
  }

  window.edSyncAppearanceFromPrefill = function (meta) {
    populateTemplateSelect();
    meta = meta || {};
    creatorState.previewPose = 'idle';

    if (meta.sprites && meta.sprites.idle) {
      const detected = detectTemplateIdFromSprites(meta.sprites);
      creatorState.templateId = detected;
      if (detected === '__custom__') {
        creatorState.customSprites = Object.assign({}, meta.sprites);
      } else {
        creatorState.customSprites = null;
      }
    } else {
      creatorState.templateId = '';
      creatorState.customSprites = null;
    }

    const customOpt = document.getElementById('edCustomSpriteOpt');
    if (customOpt) customOpt.style.display = creatorState.customSprites ? '' : 'none';

    const sel = document.getElementById('edSpriteTemplate');
    if (sel) sel.value = creatorState.templateId;

    const t = meta.sprite_tint || { hue: 0, saturate: 100, brightness: 100 };
    creatorState.tint = {
      hue: Math.round(Number(t.hue) || 0),
      saturate: Math.round(Number(t.saturate) || 100),
      brightness: Math.round(Number(t.brightness) || 100),
    };
    const hEl = document.getElementById('edTintHue');
    const sEl = document.getElementById('edTintSat');
    const bEl = document.getElementById('edTintBri');
    if (hEl) hEl.value = String(creatorState.tint.hue);
    if (sEl) sEl.value = String(creatorState.tint.saturate);
    if (bEl) bEl.value = String(creatorState.tint.brightness);

    const statusEl = document.getElementById('edSliceStatus');
    if (statusEl) {
      statusEl.textContent = creatorState.customSprites ? '✅ 目前使用自訂 2×3 切幀外觀' : '';
    }
    refreshPreview();
  };

  window.edSelectSpriteTemplate = function (id) {
    creatorState.templateId = id || '';
    if (id && id !== '__custom__') {
      const imgInput = document.getElementById('edImageUrl');
      if (imgInput && (!imgInput.value.trim() || imgInput.value.startsWith('avatars/'))) {
        imgInput.value = `avatars/${id.replace('_female_', '_f_')}.png`;
      }
    }
    refreshPreview();
  };

  window.edSetPreviewPose = function (pose) {
    if (POSES.includes(pose)) {
      creatorState.previewPose = pose;
      refreshPreview();
    }
  };

  window.edOnTintInput = function () {
    creatorState.tint = {
      hue: parseInt(document.getElementById('edTintHue')?.value, 10) || 0,
      saturate: parseInt(document.getElementById('edTintSat')?.value, 10) || 100,
      brightness: parseInt(document.getElementById('edTintBri')?.value, 10) || 100,
    };
    refreshPreview();
  };

  window.edResetTint = function () {
    creatorState.tint = { hue: 0, saturate: 100, brightness: 100 };
    const hEl = document.getElementById('edTintHue');
    const sEl = document.getElementById('edTintSat');
    const bEl = document.getElementById('edTintBri');
    if (hEl) hEl.value = '0';
    if (sEl) sEl.value = '100';
    if (bEl) bEl.value = '100';
    refreshPreview();
  };

  window.edAutoElementTint = function () {
    const elem = document.getElementById('edElement')?.value || 'neutral';
    const tpl = SPRITE_TEMPLATES.find((t) => t.id === creatorState.templateId);
    const baseHue = tpl ? (ELEM_TARGET_HUE[tpl.elem] || 0) : 0;
    const dstHue = ELEM_TARGET_HUE[elem] || 0;
    let delta = ((dstHue - baseHue + 540) % 360) - 180;
    let sat = elem === 'neutral' ? 65 : 122;
    let bri = elem === 'shadow' ? 88 : (elem === 'holy' ? 112 : 102);
    if (elem === 'neutral') delta = 0;

    creatorState.tint = { hue: Math.round(delta), saturate: sat, brightness: bri };
    const hEl = document.getElementById('edTintHue');
    const sEl = document.getElementById('edTintSat');
    const bEl = document.getElementById('edTintBri');
    if (hEl) hEl.value = String(creatorState.tint.hue);
    if (sEl) sEl.value = String(creatorState.tint.saturate);
    if (bEl) bEl.value = String(creatorState.tint.brightness);
    refreshPreview();
  };

  window.edGetAppearanceMeta = function () {
    const out = {};
    const sprites = spritesForTemplate(creatorState.templateId);
    if (sprites) out.sprites = Object.assign({}, sprites);
    const t = creatorState.tint;
    if (t && (t.hue !== 0 || t.saturate !== 100 || t.brightness !== 100)) {
      out.sprite_tint = { hue: t.hue, saturate: t.saturate, brightness: t.brightness };
    }
    return out;
  };

  // ── Browser-Side 2x3 Chroma-Key Auto Slicer ──────────────────
  function detectChromaMode(data, w, h) {
    const samples = [
      [2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3],
      [Math.floor(w / 2), 2], [Math.floor(w / 2), h - 3],
    ];
    let rSum = 0, gSum = 0, bSum = 0, cnt = 0;
    samples.forEach(([x, y]) => {
      const idx = (Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))) * 4;
      if (data[idx + 3] > 200) {
        rSum += data[idx]; gSum += data[idx + 1]; bSum += data[idx + 2]; cnt++;
      }
    });
    if (cnt === 0) return { mode: 'alpha', r: 0, g: 0, b: 0 };
    const r = rSum / cnt, g = gSum / cnt, b = bSum / cnt;
    if (g > 150 && g - Math.max(r, b) > 55) return { mode: 'green', r, g, b };
    if (r > 150 && b > 150 && Math.min(r, b) - g > 55) return { mode: 'magenta', r, g, b };
    return { mode: 'solid', r, g, b };
  }

  function removeChromaFromCell(imgData, bg) {
    const { data, width: w, height: h } = imgData;
    if (bg.mode === 'alpha') return imgData;

    const isBgPixel = (idx) => {
      const r = data[idx], g = data[idx + 1], b = data[idx + 2], a = data[idx + 3];
      if (a < 16) return true;
      if (bg.mode === 'green') {
        const gDom = g - Math.max(r, b);
        const dist = Math.hypot(r - bg.r, g - bg.g, b - bg.b);
        return (g > 110 && gDom > 38) || dist < 72;
      }
      if (bg.mode === 'magenta') {
        const mDom = Math.min(r, b) - g;
        const dist = Math.hypot(r - bg.r, g - bg.g, b - bg.b);
        return (r > 110 && b > 110 && mDom > 38) || dist < 72;
      }
      return Math.hypot(r - bg.r, g - bg.g, b - bg.b) < 52;
    };

    // Perimeter flood fill so interior clothing matching bg color stays intact
    const visited = new Uint8Array(w * h);
    const stack = new Int32Array(w * h);
    let top = 0;

    const pushIfBg = (x, y) => {
      const p = y * w + x;
      if (visited[p]) return;
      if (isBgPixel(p * 4)) {
        visited[p] = 1;
        stack[top++] = p;
      }
    };

    for (let x = 0; x < w; x++) { pushIfBg(x, 0); pushIfBg(x, h - 1); }
    for (let y = 0; y < h; y++) { pushIfBg(0, y); pushIfBg(w - 1, y); }

    while (top > 0) {
      const p = stack[--top];
      data[p * 4 + 3] = 0;
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0)     pushIfBg(x - 1, y);
      if (x < w - 1) pushIfBg(x + 1, y);
      if (y > 0)     pushIfBg(x, y - 1);
      if (y < h - 1) pushIfBg(x, y + 1);
    }

    // Secondary pass: clear enclosed chroma pockets (e.g. between legs/arms) for pure green/magenta
    if (bg.mode === 'green' || bg.mode === 'magenta') {
      for (let p = 0; p < w * h; p++) {
        const idx = p * 4;
        if (data[idx + 3] === 0) continue;
        const r = data[idx], g = data[idx + 1], b = data[idx + 2];
        if (bg.mode === 'green') {
          if (g > 155 && g - Math.max(r, b) > 65) { data[idx + 3] = 0; continue; }
          // Despill green fringe
          if (g > Math.max(r, b) + 12) {
            data[idx + 1] = Math.round(Math.max(r, b) + (g - Math.max(r, b)) * 0.25);
          }
        } else {
          if (r > 155 && b > 155 && Math.min(r, b) - g > 65) { data[idx + 3] = 0; continue; }
          // Despill magenta fringe
          const maxGB = Math.max(g, Math.min(r, b) * 0.5);
          if (Math.min(r, b) > g + 20) {
            const cap = g + 16;
            if (r > cap && b > cap) {
              data[idx] = Math.round((r + maxGB) * 0.5);
              data[idx + 2] = Math.round((b + maxGB) * 0.5);
            }
          }
        }
      }
    }
    return imgData;
  }

  function sliceCellToDataUrl(srcImg, col, row, cellW, cellH, bg) {
    const tmp = document.createElement('canvas');
    tmp.width = cellW;
    tmp.height = cellH;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });
    tctx.drawImage(srcImg, col * cellW, row * cellH, cellW, cellH, 0, 0, cellW, cellH);

    const imgData = removeChromaFromCell(tctx.getImageData(0, 0, cellW, cellH), bg);
    tctx.putImageData(imgData, 0, 0);

    // Find tight bounding box
    const d = imgData.data;
    let minX = cellW, minY = cellH, maxX = -1, maxY = -1;
    for (let y = 0; y < cellH; y++) {
      for (let x = 0; x < cellW; x++) {
        if (d[(y * cellW + x) * 4 + 3] > 24) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const outSize = 320;
    const out = document.createElement('canvas');
    out.width = outSize;
    out.height = outSize;
    const octx = out.getContext('2d');
    if (maxX >= minX && maxY >= minY) {
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const pad = 10;
      const maxDim = outSize - pad * 2;
      const scale = Math.min(maxDim / bw, maxDim / bh);
      const dw = Math.round(bw * scale);
      const dh = Math.round(bh * scale);
      const dx = Math.round((outSize - dw) / 2);
      const dy = outSize - pad - dh; // Foot-aligned at bottom
      octx.drawImage(tmp, minX, minY, bw, bh, dx, dy, dw, dh);
    }
    return out.toDataURL('image/png');
  }

  window.edHandleSpriteSheetUpload = function (input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    const statusEl = document.getElementById('edSliceStatus');
    if (statusEl) statusEl.textContent = '⏳ 正在自動偵測底色、去背並切分 6 動作...';

    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          const cellW = Math.floor(w / 3);
          const cellH = Math.floor(h / 2);
          if (cellW < 32 || cellH < 32) {
            throw new Error('圖片解析度過小，請使用至少 600×400 以上的 2×3 橫圖。');
          }

          const probe = document.createElement('canvas');
          probe.width = w; probe.height = h;
          const pctx = probe.getContext('2d', { willReadFrequently: true });
          pctx.drawImage(img, 0, 0);
          const bg = detectChromaMode(pctx.getImageData(0, 0, w, h).data, w, h);

          const sliced = {};
          POSES.forEach((pose, idx) => {
            const col = idx % 3;
            const row = Math.floor(idx / 3);
            sliced[pose] = sliceCellToDataUrl(img, col, row, cellW, cellH, bg);
          });

          creatorState.customSprites = sliced;
          creatorState.templateId = '__custom__';
          creatorState.previewPose = 'idle';

          const customOpt = document.getElementById('edCustomSpriteOpt');
          if (customOpt) customOpt.style.display = '';
          const sel = document.getElementById('edSpriteTemplate');
          if (sel) sel.value = '__custom__';

          // Populate avatar URL with idle frame if empty
          const imgInput = document.getElementById('edImageUrl');
          if (imgInput && !imgInput.value.trim()) {
            imgInput.value = sliced.idle;
          }

          const bgLabel = { green: '純綠幕 #00FF00', magenta: '純洋紅 #FF00FF', alpha: '透明底圖', solid: '純色底' }[bg.mode];
          if (statusEl) {
            statusEl.textContent = `✅ 已完成去背並切出 6 動作（偵測底色：${bgLabel}），可點擊下方按鈕預覽各姿勢！`;
          }
          refreshPreview();
        } catch (err) {
          if (statusEl) statusEl.textContent = `❌ 切幀失敗：${err.message}`;
        }
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
    input.value = '';
  };

  // ── Pure-Code Procedural Character Generator (Zero AI!) ──────
  const NAME_PREFIX = {
    fire: ['烈焰', '赤蓮', '熔核', '焚天', '炎獄'],
    water: ['霜華', '寒潮', '極冰', '滄瀾', '凝霜'],
    wind: ['疾風', '蒼嵐', '裂空', '翠風', '御風'],
    earth: ['磐石', '裂岩', '古嶽', '玄土', '巨岩'],
    holy: ['聖輝', '晨曦', '耀光', '天啟', '淨光'],
    shadow: ['暗夜', '幽冥', '蝕影', '虛空', '冥淵'],
    neutral: ['無雙', '破軍', '蒼穹', '霸拳', '孤星'],
  };
  const NAME_ROLE = {
    burst: ['劍聖', '戰魂', '斬將', '狂刃', '武神'],
    mage: ['魔導', '秘法師', '星術師', '大賢者', '咒術師'],
    combo: ['元素使', '喚靈師', '雙律法師', '戰法師', '秘術士'],
    tank: ['守護者', '聖衛', '鐵壁', '先鋒', '不屈者'],
    speed: ['疾影', '獵手', '連刃客', '飛羽', '暗殺者'],
  };
  const RACE_LORE = {
    humanoid: '出身王國秘訓的精銳戰士，以百戰磨礪出的戰術意志突破極限。',
    demon: '承襲深淵魔血的強大契約者，在鮮血與烈戰中越戰越狂。',
    undead: '跨越生死的古老骸魂，傷勢越重反而喚醒越加恐怖的執念。',
    plant: '與世界樹共鳴的森林靈體，以綿延不絕的生機耗盡一切強敵。',
    dragon: '流淌太古龍血的傲然強者，鱗甲與龍息足以令整片戰場震顫。',
  };

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function allocateStats300(weights) {
    const keys = ['STR', 'AGI', 'VIT', 'INT', 'DEX', 'LUK'];
    const jittered = keys.map((k) => Math.max(0.15, (weights[k] || 1) * (0.85 + Math.random() * 0.3)));
    const sumW = jittered.reduce((a, b) => a + b, 0);
    const stats = {};
    let total = 0;
    keys.forEach((k, i) => {
      const v = Math.max(5, Math.min(95, Math.round((jittered[i] / sumW) * 300)));
      stats[k] = v;
      total += v;
    });
    // Adjust to exact 300
    let guard = 0;
    while (total !== 300 && guard++ < 200) {
      const k = keys[guard % 6];
      if (total < 300 && stats[k] < 95) { stats[k]++; total++; }
      else if (total > 300 && stats[k] > 5) { stats[k]--; total--; }
    }
    return stats;
  }

  window.edGenerateRandomChar = function () {
    populateTemplateSelect();
    const archSel = document.getElementById('edGenArchetype')?.value || 'random';
    const arch = archSel === 'random' ? pick(['burst', 'mage', 'combo', 'tank', 'speed']) : archSel;
    const race = pick(['humanoid', 'demon', 'undead', 'plant', 'dragon']);
    const elem = pick(['fire', 'water', 'wind', 'earth', 'holy', 'shadow', 'neutral']);

    const statWeights = {
      burst: { STR: 90, AGI: 60, VIT: 45, INT: 15, DEX: 45, LUK: 45 },
      mage:  { STR: 15, AGI: 40, VIT: 45, INT: 92, DEX: 65, LUK: 43 },
      combo: { STR: 35, AGI: 50, VIT: 48, INT: 82, DEX: 55, LUK: 30 },
      tank:  { STR: 45, AGI: 30, VIT: 92, INT: 65, DEX: 40, LUK: 28 },
      speed: { STR: 65, AGI: 88, VIT: 32, INT: 20, DEX: 50, LUK: 45 },
    }[arch];

    const stats = allocateStats300(statWeights);
    const name = `${pick(NAME_PREFIX[elem])}${pick(NAME_ROLE[arch])}`.slice(0, 12);
    const story = RACE_LORE[race];

    // Build synergistic, strictly legal skills (DPS <= 120, CD >= 500 & >= cast_time)
    let skills = [];
    let passive = { type: 'crit_bonus', value: 0.30, condition: 'always' };

    if (arch === 'burst') {
      skills = [
        { skill_id: 'gen_1', name: `${NAME_PREFIX[elem][0]}重斬`, element: elem, skill_type: 'damage', base_damage: 360, cast_time: 400, cooldown: 3500, condition: 'always' },
        { skill_id: 'gen_2', name: '破軍狂氣', element: 'neutral', skill_type: 'buff', buff_stat: 'atk', buff_value: 0.30, buff_duration: 6, cast_time: 0, cooldown: 9000, condition: 'always' },
        { skill_id: 'gen_3', name: '處決斷魂', element: elem, skill_type: 'damage', base_damage: 660, cast_time: 700, cooldown: 6000, condition: 'enemy_hp_pct < 50' },
      ];
      passive = { type: 'berserker', value: 0.35, condition: 'always' };
    } else if (arch === 'mage') {
      skills = [
        { skill_id: 'gen_1', name: `${NAME_PREFIX[elem][0]}秘彈`, element: elem, skill_type: 'damage', is_magic: true, base_damage: 320, cast_time: 450, cooldown: 3000, condition: 'always' },
        { skill_id: 'gen_2', name: '魔能屏障', element: elem, skill_type: 'shield', base_shield: 480, shield_duration: 8, cast_time: 200, cooldown: 9000, condition: 'self_no_shield' },
        { skill_id: 'gen_3', name: `${NAME_PREFIX[elem][1]}星隕`, element: elem, skill_type: 'damage', is_magic: true, base_damage: 720, cast_time: 1000, cooldown: 6500, condition: 'always' },
      ];
      passive = { type: 'crit_bonus', value: 0.40, condition: 'always' };
    } else if (arch === 'combo') {
      // Real 2-element reaction kit!
      const pair = pick([
        { prime: 'water', trigger: 'wind', cond: 'enemy_frozen', n1: '極凍冰錐', n2: '裂風碎冰斬' },
        { prime: 'fire',  trigger: 'water', cond: 'enemy_burning', n1: '業火燎原', n2: '蒼瀾蒸發爆' },
        { prime: 'wind',  trigger: 'water', cond: 'enemy_paralyzed', n1: '靜電狂嵐', n2: '雷水感電衝擊' },
      ]);
      skills = [
        { skill_id: 'gen_1', name: pair.n2, element: pair.trigger, skill_type: 'damage', is_magic: true, base_damage: 420, cast_time: 300, cooldown: 3800, condition: pair.cond },
        { skill_id: 'gen_2', name: pair.n1, element: pair.prime, skill_type: 'damage', is_magic: true, base_damage: 340, cast_time: 450, cooldown: 3200, condition: 'always' },
        { skill_id: 'gen_3', name: '星靈淨化', element: 'holy', skill_type: 'cleanse', base_heal: 160, cast_time: 0, cooldown: 7000, condition: 'self_debuffed' },
      ];
      passive = { type: 'crit_bonus', value: 0.45, condition: pair.cond };
    } else if (arch === 'tank') {
      skills = [
        { skill_id: 'gen_1', name: '堅盾壁壘', element: elem, skill_type: 'shield', base_shield: 650, shield_duration: 10, cast_time: 200, cooldown: 9500, condition: 'self_no_shield' },
        { skill_id: 'gen_2', name: '聖泉淨化', element: 'holy', skill_type: 'cleanse', base_heal: 220, cast_time: 0, cooldown: 7500, condition: 'self_debuffed' },
        { skill_id: 'gen_3', name: '大地回春', element: 'earth', skill_type: 'heal', base_heal: 420, cast_time: 500, cooldown: 8500, condition: 'self_hp_pct < 30' },
      ];
      passive = { type: pick(['thorns', 'regen']), value: 0.02, condition: 'always' };
      if (passive.type === 'thorns') passive.value = 0.25;
    } else {
      // speed: multi_hit + speed buff + cast interrupt!
      skills = [
        { skill_id: 'gen_1', name: '瞬步斷吟', element: elem, skill_type: 'damage', base_damage: 240, cast_time: 0, cooldown: 4000, condition: 'enemy_casting', interrupt: true },
        { skill_id: 'gen_2', name: `${NAME_PREFIX[elem][0]}四連斬`, element: elem, skill_type: 'multi_hit', hit_count: 4, base_damage: 380, cast_time: 200, cooldown: 3600, condition: 'always' },
        { skill_id: 'gen_3', name: '神速加速', element: 'wind', skill_type: 'buff', buff_stat: 'speed', buff_value: 0.35, buff_duration: 6, cast_time: 0, cooldown: 9500, condition: 'always' },
      ];
      passive = { type: 'lifedrain', value: 0.14, condition: 'always' };
    }

    // Pick a race-matched 6-pose sprite template + auto element tint!
    const raceTpls = SPRITE_TEMPLATES.filter((t) => t.race === race);
    const tpl = pick(raceTpls.length ? raceTpls : SPRITE_TEMPLATES);
    const avatarUrl = `avatars/${tpl.id.replace('_female_', '_f_')}.png`;

    // Populate editor fields directly
    document.getElementById('edName').value = name;
    document.getElementById('edRace').value = race;
    document.getElementById('edElement').value = elem;
    document.getElementById('edImageUrl').value = avatarUrl;
    document.getElementById('edStory').value = story;
    ['STR', 'AGI', 'VIT', 'INT', 'DEX', 'LUK'].forEach((k) => {
      document.getElementById('ed' + k).value = stats[k];
    });
    document.getElementById('edPassiveType').value = passive.type;
    document.getElementById('edPassiveValue').value = Math.round(passive.value * 100);
    document.getElementById('edPassiveCond').value = passive.condition;

    document.getElementById('edSkillsContainer').innerHTML = '';
    if (typeof _edSkillCount !== 'undefined') _edSkillCount = 0;
    skills.forEach((sk, idx) => {
      edAddSkill(sk);
      edUpdateSkillPower(idx + 1);
    });

    if (typeof renderPresetAvatars === 'function') renderPresetAvatars(race, avatarUrl);
    if (typeof togglePassiveValueInputs === 'function') togglePassiveValueInputs();
    if (typeof updateStatSum === 'function') updateStatSum();
    if (typeof radarDraw === 'function') radarDraw();

    creatorState.templateId = tpl.id;
    creatorState.customSprites = null;
    const sel = document.getElementById('edSpriteTemplate');
    if (sel) sel.value = tpl.id;
    window.edAutoElementTint();
  };
})();
