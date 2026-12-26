// ============================================================
// EvWorld Battle Sim — 8-Fighter Tournament Mode (tournament.js)
// Uses Rust Wasm engine for instant bracket simulation + exact
// precomputed log replay on the main 60fps battle stage.
// ============================================================
(function () {
  'use strict';

  const ROSTER_IDS = [
    'humanoid_attack', 'humanoid_magic', 'humanoid_sustain',
    'humanoid_female_magic', 'humanoid_female_archer', 'humanoid_akuma',
    'demon_attack', 'demon_magic', 'demon_sustain',
    'demon_female_magic', 'demon_female_warrior',
    'undead_attack', 'undead_magic', 'undead_sustain',
    'undead_female_archer', 'undead_female_magic',
    'plant_attack', 'plant_magic', 'plant_sustain',
    'plant_female_archer', 'plant_female_magic',
    'dragon_attack', 'dragon_magic', 'dragon_sustain',
    'dragon_female_magic', 'dragon_female_warrior',
  ];

  const profileCache = {};
  const tourneyState = {
    slots: [], // 8 role IDs
    qf: [null, null, null, null], // 4 matches
    sf: [null, null],             // 2 matches
    final: null,                  // 1 match
    champion: null,
    loading: false,
  };

  function getFriendlyNameMap() {
    const map = {};
    const sel = document.getElementById('p1PresetSelect');
    if (sel) {
      sel.querySelectorAll('option[value]').forEach((opt) => {
        if (opt.value) {
          map[opt.value] = opt.textContent.replace(/^🎬\s*/, '').replace(/（多幀動畫）$/, '').trim();
        }
      });
    }
    return map;
  }

  async function fetchProfile(roleId) {
    if (profileCache[roleId]) return profileCache[roleId];
    const resp = await fetch(`profiles/${roleId}.json`);
    if (!resp.ok) throw new Error(`無法載入角色 profiles/${roleId}.json`);
    const data = await resp.json();
    // Ensure built-in sprites are hydrated if needed
    if ((!data.meta.sprites || !Object.keys(data.meta.sprites).length) && typeof BUILTIN_SPRITES !== 'undefined' && BUILTIN_SPRITES[roleId]) {
      data.meta.sprites = BUILTIN_SPRITES[roleId];
    }
    data._roleId = roleId;
    profileCache[roleId] = data;
    return data;
  }

  function makeEmptyMatch(p1Id, p2Id) {
    return {
      p1Id: p1Id || null,
      p2Id: p2Id || null,
      p1Raw: null,
      p2Raw: null,
      winnerSide: null, // 'P1' | 'P2'
      winnerId: null,
      remainHp: 0,
      durationMs: 0,
      arena: 'colosseum',
      logs: null,
    };
  }

  function buildInitialBracket(slots) {
    tourneyState.slots = slots.slice(0, 8);
    tourneyState.qf = [
      makeEmptyMatch(slots[0], slots[1]),
      makeEmptyMatch(slots[2], slots[3]),
      makeEmptyMatch(slots[4], slots[5]),
      makeEmptyMatch(slots[6], slots[7]),
    ];
    tourneyState.sf = [makeEmptyMatch(null, null), makeEmptyMatch(null, null)];
    tourneyState.final = makeEmptyMatch(null, null);
    tourneyState.champion = null;
  }

  function shuffleIds() {
    const arr = ROSTER_IDS.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr.slice(0, 8);
  }

  function getMatchRef(round, idx) {
    if (round === 'qf') return tourneyState.qf[idx];
    if (round === 'sf') return tourneyState.sf[idx];
    if (round === 'final') return tourneyState.final;
    return null;
  }

  function getArenaOptions() {
    const arenaSel = document.getElementById('arenaSelect');
    const fxToggle = document.getElementById('arenaEffectsToggle');
    return {
      arena: arenaSel ? arenaSel.value : 'colosseum',
      arena_effects: fxToggle ? fxToggle.checked : true,
    };
  }

  async function runSingleMatch(round, idx) {
    const m = getMatchRef(round, idx);
    if (!m || !m.p1Id || !m.p2Id) return false;
    if (!window.__wasm || !window.__wasm.isReady()) {
      alert('⚠️ 戰鬥引擎尚未載入完成，請稍候再試。');
      return false;
    }

    const [p1Raw, p2Raw] = await Promise.all([fetchProfile(m.p1Id), fetchProfile(m.p2Id)]);
    const opts = getArenaOptions();
    const logJson = window.__wasm.runBattle(
      JSON.stringify(p1Raw),
      JSON.stringify(p2Raw),
      JSON.stringify(opts)
    );
    const logs = JSON.parse(logJson);
    const endEntry = logs.slice().reverse().find((e) => e.meta && e.meta.type === 'end');

    let winnerSide = endEntry && endEntry.meta.winner ? endEntry.meta.winner : null;
    if (!winnerSide) {
      // Tie-breaker by remaining HP% so bracket always advances cleanly
      const snap = endEntry && endEntry.hpSnap ? endEntry.hpSnap : { p1: 1, p2: 0 };
      winnerSide = snap.p1 >= snap.p2 ? 'P1' : 'P2';
    }
    const snap = endEntry && endEntry.hpSnap ? endEntry.hpSnap : { p1: 0, p2: 0 };
    m.p1Raw = p1Raw;
    m.p2Raw = p2Raw;
    m.winnerSide = winnerSide;
    m.winnerId = winnerSide === 'P1' ? m.p1Id : m.p2Id;
    m.remainHp = Math.round(winnerSide === 'P1' ? snap.p1 : snap.p2);
    m.durationMs = endEntry ? endEntry.ms : 0;
    m.arena = opts.arena;
    m.logs = logs;

    // Advance winner into next round
    if (round === 'qf') {
      const sfIdx = Math.floor(idx / 2);
      if (idx % 2 === 0) tourneyState.sf[sfIdx].p1Id = m.winnerId;
      else tourneyState.sf[sfIdx].p2Id = m.winnerId;
      // Clear downstream match if re-run
      tourneyState.sf[sfIdx].logs = null;
      tourneyState.sf[sfIdx].winnerSide = null;
      tourneyState.sf[sfIdx].winnerId = null;
      tourneyState.final = makeEmptyMatch(
        tourneyState.sf[0].winnerId,
        tourneyState.sf[1].winnerId
      );
      tourneyState.champion = null;
    } else if (round === 'sf') {
      if (idx === 0) tourneyState.final.p1Id = m.winnerId;
      else tourneyState.final.p2Id = m.winnerId;
      tourneyState.final.logs = null;
      tourneyState.final.winnerSide = null;
      tourneyState.final.winnerId = null;
      tourneyState.champion = null;
    } else if (round === 'final') {
      tourneyState.champion = winnerSide === 'P1' ? p1Raw : p2Raw;
    }
    return true;
  }

  function renderFighterRow(roleId, side, match, nameMap) {
    if (!roleId) {
      return `<div class="tourney-fighter"><span style="color:#475569">待晉級...</span></div>`;
    }
    const cached = profileCache[roleId];
    const name = cached ? cached.meta.name : (nameMap[roleId] || roleId);
    const avatar = cached && cached.meta.image_url ? cached.meta.image_url : `avatars/${roleId.replace('_female_', '_f_')}.png`;
    const isWin = match.winnerSide === side;
    const isLose = match.winnerSide && match.winnerSide !== side;
    const cls = isWin ? 'winner' : (isLose ? 'loser' : '');
    const hpText = isWin ? `剩 ${match.remainHp} HP` : (isLose ? 'KO' : '');
    return `<div class="tourney-fighter ${cls}">
      <img src="${avatar}" onerror="this.style.visibility='hidden'" alt="">
      <span>${isWin ? '👑 ' : ''}${name}</span>
      <span class="tf-hp">${hpText}</span>
    </div>`;
  }

  function renderMatchCard(round, idx, title, nameMap) {
    const m = getMatchRef(round, idx);
    const ready = Boolean(m.p1Id && m.p2Id);
    const done = Boolean(m.logs);
    const durStr = done ? `${(m.durationMs / 1000).toFixed(1)}s` : '';
    return `<div class="tourney-match ${done ? 'done' : ''}">
      <div style="display:flex;justify-content:space-between;font-size:0.68rem;color:#64748b;font-family:var(--font-mono)">
        <span>${title}</span>
        <span>${durStr}</span>
      </div>
      ${renderFighterRow(m.p1Id, 'P1', m, nameMap)}
      ${renderFighterRow(m.p2Id, 'P2', m, nameMap)}
      <div class="tourney-match-actions">
        ${ready && !done ? `<button class="tourney-mini-btn run" onclick="tourneyRunMatch('${round}', ${idx})">⚔️ 開打</button>` : '<span></span>'}
        ${done ? `<button class="tourney-mini-btn" onclick="tourneyWatchMatch('${round}', ${idx})">🎬 實況重播</button>` : ''}
      </div>
    </div>`;
  }

  function renderTournamentUI() {
    const nameMap = getFriendlyNameMap();
    const strip = document.getElementById('tourneyRosterStrip');
    if (strip) {
      strip.innerHTML = tourneyState.slots.map((rid, idx) => {
        const cached = profileCache[rid];
        const avatar = cached && cached.meta.image_url ? cached.meta.image_url : `avatars/${rid.replace('_female_', '_f_')}.png`;
        const options = ROSTER_IDS.map((id) =>
          `<option value="${id}" ${id === rid ? 'selected' : ''}>${nameMap[id] || id}</option>`
        ).join('');
        return `<div class="tourney-slot-chip">
          <img src="${avatar}" onerror="this.style.visibility='hidden'" alt="">
          <select onchange="tourneySwapFighter(${idx}, this.value)" title="更換第 ${idx + 1} 號參賽者">${options}</select>
        </div>`;
      }).join('');
    }

    const bracket = document.getElementById('tourneyBracket');
    if (!bracket) return;

    const champ = tourneyState.champion;
    const champHtml = champ
      ? `<div class="tourney-champion-card">
          <div style="font-size:1.5rem">🏆</div>
          <img src="${champ.meta.image_url || ''}" alt="">
          <div style="font-family:var(--font-game);font-size:1.05rem;font-weight:800;color:#fde047">${champ.meta.name}</div>
          <div style="font-size:0.74rem;color:#94a3b8">${champ.meta.race.toUpperCase()} / ${champ.meta.base_element.toUpperCase()}</div>
          <button class="tourney-mini-btn" style="margin-top:4px" onclick="tourneyWatchMatch('final', 0)">🎬 重播冠軍戰</button>
        </div>`
      : `<div class="tourney-champion-card">
          <div style="font-size:2rem;opacity:0.45">🏆</div>
          <div style="font-size:0.8rem;color:#64748b">等待冠軍誕生</div>
          <div style="font-size:0.7rem;color:#475569">點擊「⚡ 全部瞬算」或逐場開打</div>
        </div>`;

    bracket.innerHTML = `
      <div class="tourney-col">
        <div class="tourney-col-title">八強賽 QUARTERFINALS</div>
        ${renderMatchCard('qf', 0, 'QF #1', nameMap)}
        ${renderMatchCard('qf', 1, 'QF #2', nameMap)}
        ${renderMatchCard('qf', 2, 'QF #3', nameMap)}
        ${renderMatchCard('qf', 3, 'QF #4', nameMap)}
      </div>
      <div class="tourney-col">
        <div class="tourney-col-title">四強賽 SEMIFINALS</div>
        ${renderMatchCard('sf', 0, 'SF #1', nameMap)}
        ${renderMatchCard('sf', 1, 'SF #2', nameMap)}
      </div>
      <div class="tourney-col">
        <div class="tourney-col-title">總決賽 GRAND FINAL</div>
        ${renderMatchCard('final', 0, 'FINAL', nameMap)}
      </div>
      <div class="tourney-col">
        <div class="tourney-col-title">🏆 總冠軍</div>
        ${champHtml}
      </div>`;
  }

  async function prefetchSlots() {
    await Promise.all(tourneyState.slots.map((id) => fetchProfile(id).catch(() => null)));
  }

  window.openTournamentModal = async function () {
    const modal = document.getElementById('tournamentModal');
    if (!modal) return;
    if (!tourneyState.slots.length) {
      buildInitialBracket(shuffleIds());
    }
    modal.classList.add('open');
    renderTournamentUI();
    await prefetchSlots();
    renderTournamentUI();
  };

  window.closeTournamentModal = function () {
    const modal = document.getElementById('tournamentModal');
    if (modal) modal.classList.remove('open');
  };

  window.tourneyRandomize8 = async function () {
    buildInitialBracket(shuffleIds());
    renderTournamentUI();
    await prefetchSlots();
    renderTournamentUI();
  };

  window.tourneyResetBracket = function () {
    buildInitialBracket(tourneyState.slots.length ? tourneyState.slots : shuffleIds());
    renderTournamentUI();
  };

  window.tourneySwapFighter = async function (slotIdx, newRoleId) {
    const next = tourneyState.slots.slice();
    next[slotIdx] = newRoleId;
    buildInitialBracket(next);
    await fetchProfile(newRoleId).catch(() => null);
    renderTournamentUI();
  };

  window.tourneyRunMatch = async function (round, idx) {
    await runSingleMatch(round, idx);
    renderTournamentUI();
  };

  window.tourneyStepRound = async function () {
    // Find earliest round with unfinished ready matches
    const qfPending = tourneyState.qf.map((m, i) => (!m.logs ? i : -1)).filter((i) => i >= 0);
    if (qfPending.length) {
      for (const i of qfPending) await runSingleMatch('qf', i);
      renderTournamentUI();
      return;
    }
    const sfPending = tourneyState.sf.map((m, i) => (!m.logs && m.p1Id && m.p2Id ? i : -1)).filter((i) => i >= 0);
    if (sfPending.length) {
      for (const i of sfPending) await runSingleMatch('sf', i);
      renderTournamentUI();
      return;
    }
    if (tourneyState.final && !tourneyState.final.logs && tourneyState.final.p1Id && tourneyState.final.p2Id) {
      await runSingleMatch('final', 0);
      renderTournamentUI();
    }
  };

  window.tourneyRunAll = async function () {
    for (let i = 0; i < 4; i++) {
      if (!tourneyState.qf[i].logs) await runSingleMatch('qf', i);
    }
    for (let i = 0; i < 2; i++) {
      if (!tourneyState.sf[i].logs) await runSingleMatch('sf', i);
    }
    if (!tourneyState.final.logs) await runSingleMatch('final', 0);
    renderTournamentUI();
  };

  window.tourneyWatchMatch = function (round, idx) {
    const m = getMatchRef(round, idx);
    if (!m || !m.logs || !m.p1Raw || !m.p2Raw) return;
    window.closeTournamentModal();
    if (typeof window.replayPrecomputedBattle === 'function') {
      window.replayPrecomputedBattle(m.p1Raw, m.p2Raw, m.logs, m.arena);
    }
  };
})();
