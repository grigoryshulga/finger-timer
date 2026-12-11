(() => {
  'use strict';

  // Timeline constants (Reset #1): 11 Dec 2026 18:00 +05:00 -> 22 Jan 2027 18:00 +05:00 (6 weeks)
  const START_TS = Date.parse('2026-12-11T18:00:00+05:00');
  const TARGET_TS = Date.parse('2027-01-22T18:00:00+05:00');
  const TOTAL_MS = TARGET_TS - START_TS;
  const UTC5_OFFSET_MS = 5 * 60 * 60 * 1000;

  // X-ray plate metadata (4 left-hand views)
  const PLATES = [
    {
      code: 'EXP 01/04 · PA-L',
      kv: '52 kVp · 2.5 mAs',
      caption: 'ПРЯМАЯ ПРОЕКЦИЯ · ЛЕВАЯ КИСТЬ · НАКЛОН DIP IV',
      reticle: { x: 32, y: 24, label: 'L-IV · DIP' },
      crimson: false,
    },
    {
      code: 'EXP 02/04 · OBL-45°',
      kv: '54 kVp · 3.1 mAs',
      caption: 'КОСАЯ ПРОЕКЦИЯ 45° · ДЕФОРМАЦИЯ «ПАЛЕЦ-МОЛОТ»',
      reticle: { x: 49, y: 24, label: 'L-IV · 45°' },
      crimson: false,
    },
    {
      code: 'EXP 03/04 · SPLINT',
      kv: '50 kVp · 2.2 mAs',
      caption: 'КОНТРОЛЬ ИММОБИЛИЗАЦИИ · ОРТЕЗ (ШИНА) IV ПАЛЬЦА',
      reticle: { x: 34, y: 24, label: 'ШИНА · FIX' },
      crimson: false,
    },
    {
      code: 'EXP 04/04 · RUPTURE',
      kv: '64 kVp · OVEREXP',
      caption: 'АНОМАЛИЯ СУХОЖИЛИЯ РАЗГИБАТЕЛЯ · ЗОНА РАЗРЫВА',
      reticle: { x: 35, y: 23, label: 'РАЗРЫВ DIP' },
      crimson: true,
    },
  ];

  // DOM refs
  const elDays = document.getElementById('cd-days');
  const elHours = document.getElementById('cd-hours');
  const elMinutes = document.getElementById('cd-minutes');
  const elSeconds = document.getElementById('cd-seconds');
  const elLblDays = document.getElementById('lbl-days');
  const elLblHours = document.getElementById('lbl-hours');
  const elLblMinutes = document.getElementById('lbl-minutes');
  const elLblSeconds = document.getElementById('lbl-seconds');

  const elClock = document.getElementById('utc5-clock');
  const elWeek = document.getElementById('week-readout');
  const elMainTitle = document.getElementById('main-title');
  const elCountdownPanel = document.getElementById('countdown-panel');
  const elStatusBadge = document.getElementById('status-badge');
  const elStatusBadgeText = document.getElementById('status-badge-text');
  const elHazardBar = document.getElementById('hazard-bar');
  const elHazardText = document.getElementById('hazard-text');
  const elEcgMeta = document.getElementById('ecg-meta');

  const elProgressFill = document.getElementById('progress-fill');
  const elProgressPercent = document.getElementById('progress-percent');
  const elProgressDaysStat = document.getElementById('progress-days-stat');
  const elProgressRole = document.getElementById('progress-bar-role');
  const elProgressMarkers = document.getElementById('progress-markers');
  const scaleMarks = Array.from(document.querySelectorAll('.scale-mark[data-date]'));

  const elNegatoscope = document.getElementById('negatoscope-frame');
  const elXrayScreen = document.getElementById('xray-screen');
  const elLightboxFlash = document.getElementById('lightbox-flash');
  const elRoomFlash = document.getElementById('room-flash');
  const elPlateCode = document.getElementById('plate-code');
  const elPlateKv = document.getElementById('plate-kv');
  const elPlateCaption = document.getElementById('plate-caption');
  const elReticle = document.getElementById('dip-reticle');
  const elReticleTag = document.getElementById('reticle-tag');

  const plateImgs = Array.from(document.querySelectorAll('.xray-plate'));
  const plateTabs = Array.from(document.querySelectorAll('.plate-tab'));

  const btnFlash = document.getElementById('btn-flash');
  const btnSound = document.getElementById('btn-sound');
  const btnFullscreen = document.getElementById('btn-fullscreen');

  // Russian plural helper
  function pluralRu(n, one, few, many) {
    const abs = Math.abs(n) % 100;
    const rem = abs % 10;
    if (abs >= 11 && abs <= 19) return many;
    if (rem === 1) return one;
    if (rem >= 2 && rem <= 4) return few;
    return many;
  }

  function pad2(num) {
    return String(Math.floor(num)).padStart(2, '0');
  }

  function formatUtc5Clock(nowMs) {
    const d = new Date(nowMs + UTC5_OFFSET_MS);
    const dd = pad2(d.getUTCDate());
    const mm = pad2(d.getUTCMonth() + 1);
    const yyyy = d.getUTCFullYear();
    const hh = pad2(d.getUTCHours());
    const min = pad2(d.getUTCMinutes());
    const ss = pad2(d.getUTCSeconds());
    return `${dd}.${mm}.${yyyy} ${hh}:${min}:${ss} +05`;
  }

  // Build weekly marker lines inside the giant progress track and align scale labels
  function initProgressMarkers() {
    elProgressMarkers.innerHTML = '';
    scaleMarks.forEach((mark) => {
      const ts = Date.parse(mark.dataset.date);
      if (Number.isNaN(ts)) return;
      const pct = ((ts - START_TS) / TOTAL_MS) * 100;
      if (pct > 0 && pct < 100) {
        const pctStr = `${pct.toFixed(3)}%`;
        const line = document.createElement('span');
        line.className = 'progress-marker-line';
        line.style.left = pctStr;
        elProgressMarkers.appendChild(line);
        mark.style.left = pctStr;
      }
    });
  }

  // Optional query params: ?now=ISO and ?plate=0..3 for testing/previews
  const params = new URLSearchParams(window.location.search);
  const mockNowParam = params.get('now');
  const mockStartOffset = mockNowParam && !Number.isNaN(Date.parse(mockNowParam))
    ? Date.parse(mockNowParam) - Date.now()
    : 0;
  const initialPlateParam = Number(params.get('plate'));
  const initialPlate = Number.isInteger(initialPlateParam) && initialPlateParam >= 0 && initialPlateParam < PLATES.length
    ? initialPlateParam
    : 0;

  function getNowMs() {
    return Date.now() + mockStartOffset;
  }

  // Main timer & progress update loop
  let healedState = false;
  function updateCountdown() {
    const now = getNowMs();
    elClock.textContent = formatUtc5Clock(now);

    const remainingMs = Math.max(0, TARGET_TS - now);
    const elapsedMs = Math.max(0, Math.min(TOTAL_MS, now - START_TS));
    const progressPct = Math.max(0, Math.min(100, (elapsedMs / TOTAL_MS) * 100));

    const totalSec = Math.floor(remainingMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;

    elDays.textContent = pad2(days);
    elHours.textContent = pad2(hours);
    elMinutes.textContent = pad2(minutes);
    elSeconds.textContent = pad2(seconds);

    elLblDays.textContent = pluralRu(days, 'ДЕНЬ', 'ДНЯ', 'ДНЕЙ');
    elLblHours.textContent = pluralRu(hours, 'ЧАС', 'ЧАСА', 'ЧАСОВ');
    elLblMinutes.textContent = pluralRu(minutes, 'МИНУТА', 'МИНУТЫ', 'МИНУТ');
    elLblSeconds.textContent = pluralRu(seconds, 'СЕКУНДА', 'СЕКУНДЫ', 'СЕКУНД');

    // Progress bar
    elProgressFill.style.width = `${progressPct.toFixed(4)}%`;
    elProgressPercent.textContent = `${progressPct.toFixed(2)}%`;
    elProgressRole.setAttribute('aria-valuenow', progressPct.toFixed(1));

    const elapsedDays = elapsedMs / 86400000;
    const totalDays = TOTAL_MS / 86400000;
    if (now < START_TS) {
      elProgressDaysStat.textContent = `СТАРТ 11.12 18:00 · 0.0 / ${totalDays.toFixed(1)} ДН.`;
    } else {
      elProgressDaysStat.textContent = `ПРОШЛО ${elapsedDays.toFixed(1)} ДН. / ИЗ ${totalDays.toFixed(1)} ДН.`;
    }

    const currentWeek = Math.min(6, Math.max(1, Math.floor(elapsedDays / 7) + 1));
    if (remainingMs === 0) {
      elWeek.textContent = 'КУРС 6 НЕДЕЛЬ ЗАВЕРШЁН';
    } else if (now < START_TS) {
      elWeek.textContent = 'ПОПЫТКА №2 · СТАРТ В 18:00';
    } else {
      elWeek.textContent = `ПОПЫТКА №2 · НЕДЕЛЯ ${currentWeek} ИЗ 6`;
    }

    scaleMarks.forEach((mark) => {
      const ts = Date.parse(mark.dataset.date);
      mark.classList.toggle('is-passed', now >= ts);
    });

    if (remainingMs === 0 && !healedState) {
      healedState = true;
      elMainTitle.textContent = 'ШИНА СНЯТА · СУХОЖИЛИЕ СРОСЛОСЬ';
      elCountdownPanel.classList.add('is-healed');
      elProgressFill.classList.add('is-healed');
      elStatusBadge.classList.add('is-healed');
      elStatusBadgeText.textContent = 'ИММОБИЛИЗАЦИЯ ЗАВЕРШЕНА';
      elHazardBar.classList.add('is-healed');
      elHazardText.innerHTML = '<strong>ПРОТОКОЛ ЗАКРЫТ:</strong> 22.01.2027 18:00 (+05) ДОСТИГНУТО — НОСКИ МОЖНО СНИМАТЬ ОСТОРОЖНО';
      elEcgMeta.textContent = 'DIP-IV: OK';
    }
  }

  // ---------- OPTIONAL WEB AUDIO FLUORESCENT BUZZ / FLASH CRACKLE ----------
  let audioCtx = null;
  let humGain = null;
  let soundEnabled = false;

  function ensureAudio() {
    if (!audioCtx) {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      audioCtx = new AudioContextCtor();

      // Subtle 50Hz hospital fluorescent ballast hum
      const osc1 = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 50;
      osc2.type = 'sine';
      osc2.frequency.value = 100;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 220;

      humGain = audioCtx.createGain();
      humGain.gain.value = 0;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(humGain);
      humGain.connect(audioCtx.destination);

      osc1.start();
      osc2.start();
    }
  }

  function playFlashSnap(isCrimson) {
    if (!soundEnabled || !audioCtx) return;
    const now = audioCtx.currentTime;
    const bufferSize = Math.floor(audioCtx.sampleRate * 0.09);
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.exp(-i / (bufferSize * 0.25));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;

    const bp = audioCtx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = isCrimson ? 780 : 1900;
    bp.Q.value = 1.4;

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(audioCtx.destination);
    noise.start(now);
  }

  function toggleSound() {
    ensureAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    soundEnabled = !soundEnabled;
    btnSound.setAttribute('aria-pressed', String(soundEnabled));
    btnSound.textContent = soundEnabled ? 'ЗВУК: ВКЛ' : 'ЗВУК: ВЫКЛ';
    if (humGain) {
      humGain.gain.setTargetAtTime(soundEnabled ? 0.022 : 0, audioCtx.currentTime, 0.15);
    }
  }

  // ---------- FLUORESCENT LIGHT FLASH & X-RAY PLATE ENGINE ----------
  let activePlate = 0;
  let flashTimer = null;
  let isFlashing = false;
  let ecgSpikeBoost = 0;

  function applyPlate(index) {
    activePlate = index;
    const meta = PLATES[index];
    plateImgs.forEach((img, idx) => {
      img.classList.toggle('is-active', idx === index);
    });
    plateTabs.forEach((tab, idx) => {
      const active = idx === index;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    elPlateCode.textContent = meta.code;
    elPlateKv.textContent = meta.kv;
    elPlateCaption.textContent = meta.caption;
    elReticle.style.left = `${meta.reticle.x}%`;
    elReticle.style.top = `${meta.reticle.y}%`;
    elReticleTag.textContent = meta.reticle.label;
  }

  function pickNextPlate() {
    // Weighted cycle so rupture plate feels ominous and fresh
    const next = (activePlate + 1) % PLATES.length;
    return next;
  }

  function triggerFlashSequence(targetIndex = null) {
    if (isFlashing) return;
    isFlashing = true;

    const nextIdx = targetIndex !== null ? targetIndex : pickNextPlate();
    const isCrimson = PLATES[nextIdx].crimson;

    elLightboxFlash.classList.toggle('is-crimson', isCrimson);
    elRoomFlash.classList.toggle('is-crimson', isCrimson);
    elNegatoscope.classList.toggle('is-crimson', isCrimson);

    const setFlashLevel = (boxAlpha, roomAlpha, glitch) => {
      elLightboxFlash.style.opacity = String(boxAlpha);
      elRoomFlash.style.opacity = String(roomAlpha);
      elNegatoscope.classList.toggle('is-flashing', boxAlpha > 0.25);
      elXrayScreen.classList.toggle('is-glitched', Boolean(glitch));
    };

    // Realistic fluorescent starter stutter -> blinding discharge -> plate swap -> afterglow
    setFlashLevel(0.28, 0.14, true);
    playFlashSnap(isCrimson);
    ecgSpikeBoost = isCrimson ? 1.8 : 1.15;

    setTimeout(() => setFlashLevel(0.04, 0.02, false), 55);
    setTimeout(() => {
      setFlashLevel(0.95, isCrimson ? 0.56 : 0.44, true);
      applyPlate(nextIdx);
    }, 115);
    setTimeout(() => setFlashLevel(0.18, 0.1, false), 215);
    setTimeout(() => setFlashLevel(0.55, 0.24, true), 275);
    setTimeout(() => {
      setFlashLevel(0, 0, false);
      isFlashing = false;
    }, 390);
  }

  function scheduleNextFlash() {
    clearTimeout(flashTimer);
    // Randomized atmospheric cadence: 4.2s to 7.8s (rupture stays slightly shorter for horror snap)
    const minDelay = activePlate === 3 ? 2800 : 4200;
    const maxDelay = activePlate === 3 ? 4600 : 7800;
    const delay = minDelay + Math.random() * (maxDelay - minDelay);
    flashTimer = setTimeout(() => {
      triggerFlashSequence();
      scheduleNextFlash();
    }, delay);
  }

  // ---------- LIVE MINI ECG OSCILLOSCOPE + FULL-PAGE BLURRED BACKGROUND ECG ----------
  const ecgCanvas = document.getElementById('ecg-canvas');
  const ecgCtx = ecgCanvas ? ecgCanvas.getContext('2d') : null;
  const bgEcgCanvas = document.getElementById('bg-ecg-canvas');
  const bgEcgCtx = bgEcgCanvas ? bgEcgCanvas.getContext('2d') : null;
  let ecgPhase = 0;
  const ecgPoints = new Array(130).fill(0);
  const bgEcgPoints = new Array(240).fill(0);

  // Pre-seed waveform so full heartbeat is visible immediately on load
  for (let i = 0; i < bgEcgPoints.length; i++) {
    ecgPhase += 0.018;
    const s = sampleEcgWave(ecgPhase);
    bgEcgPoints[i] = s;
    if (i >= bgEcgPoints.length - ecgPoints.length) {
      ecgPoints[i - (bgEcgPoints.length - ecgPoints.length)] = s;
    }
  }

  function resizeBgEcg() {
    if (!bgEcgCanvas) return;
    // Half-res internal buffer is plenty because CSS blur softens it smoothly
    bgEcgCanvas.width = Math.max(480, Math.round(window.innerWidth * 0.5));
    bgEcgCanvas.height = Math.max(270, Math.round(window.innerHeight * 0.5));
  }
  resizeBgEcg();
  window.addEventListener('resize', resizeBgEcg);

  function sampleEcgWave(t) {
    // Realistic P-QRS-T heartbeat waveform in [0, 1)
    const p = t % 1;
    if (p > 0.12 && p < 0.20) return Math.sin(((p - 0.12) / 0.08) * Math.PI) * 0.18;
    if (p > 0.26 && p < 0.29) return -0.22;
    if (p >= 0.29 && p < 0.33) return Math.sin(((p - 0.29) / 0.04) * Math.PI) * (0.95 + ecgSpikeBoost * 0.15);
    if (p >= 0.33 && p < 0.36) return -0.34;
    if (p > 0.48 && p < 0.62) return Math.sin(((p - 0.48) / 0.14) * Math.PI) * 0.26;
    return (Math.random() - 0.5) * 0.04;
  }

  function animateEcg() {
    ecgPhase += 0.018;
    ecgSpikeBoost *= 0.94;
    const sample = sampleEcgWave(ecgPhase);

    ecgPoints.shift();
    ecgPoints.push(sample);

    bgEcgPoints.shift();
    bgEcgPoints.push(sample);

    const isCrimson = PLATES[activePlate].crimson;
    const strokeColor = healedState
      ? '#4de69b'
      : isCrimson
        ? '#ff384c'
        : '#72c8e6';

    if (ecgCtx && ecgCanvas) {
      const w = ecgCanvas.width;
      const h = ecgCanvas.height;
      const mid = h * 0.56;

      ecgCtx.clearRect(0, 0, w, h);

      // Baseline
      ecgCtx.strokeStyle = 'rgba(114, 200, 230, 0.14)';
      ecgCtx.lineWidth = 1;
      ecgCtx.beginPath();
      ecgCtx.moveTo(0, mid);
      ecgCtx.lineTo(w, mid);
      ecgCtx.stroke();

      // Waveform
      ecgCtx.strokeStyle = strokeColor;
      ecgCtx.lineWidth = 1.7;
      ecgCtx.shadowColor = strokeColor;
      ecgCtx.shadowBlur = 6;
      ecgCtx.beginPath();
      for (let i = 0; i < ecgPoints.length; i++) {
        const x = (i / (ecgPoints.length - 1)) * w;
        const y = mid - ecgPoints[i] * (h * 0.44);
        if (i === 0) ecgCtx.moveTo(x, y);
        else ecgCtx.lineTo(x, y);
      }
      ecgCtx.stroke();
      ecgCtx.shadowBlur = 0;
    }

    if (bgEcgCtx && bgEcgCanvas) {
      const bw = bgEcgCanvas.width;
      const bh = bgEcgCanvas.height;
      const bmid = bh * 0.48;
      const amp = bh * 0.26;

      bgEcgCtx.clearRect(0, 0, bw, bh);

      // Subtle full-width horizon baseline
      bgEcgCtx.strokeStyle = isCrimson
        ? 'rgba(255, 56, 76, 0.12)'
        : healedState
          ? 'rgba(77, 230, 155, 0.12)'
          : 'rgba(114, 200, 230, 0.12)';
      bgEcgCtx.lineWidth = 1.5;
      bgEcgCtx.beginPath();
      bgEcgCtx.moveTo(0, bmid);
      bgEcgCtx.lineTo(bw, bmid);
      bgEcgCtx.stroke();

      // Horizontal fade-in gradient from left tail to glowing right head
      const grad = bgEcgCtx.createLinearGradient(0, 0, bw, 0);
      if (healedState) {
        grad.addColorStop(0, 'rgba(77, 230, 155, 0.08)');
        grad.addColorStop(0.55, 'rgba(77, 230, 155, 0.48)');
        grad.addColorStop(1, 'rgba(180, 255, 220, 0.95)');
      } else if (isCrimson) {
        grad.addColorStop(0, 'rgba(255, 56, 76, 0.08)');
        grad.addColorStop(0.55, 'rgba(255, 56, 76, 0.5)');
        grad.addColorStop(1, 'rgba(255, 160, 170, 0.95)');
      } else {
        grad.addColorStop(0, 'rgba(114, 200, 230, 0.08)');
        grad.addColorStop(0.55, 'rgba(114, 200, 230, 0.48)');
        grad.addColorStop(1, 'rgba(217, 244, 255, 0.95)');
      }

      bgEcgCtx.strokeStyle = grad;
      bgEcgCtx.lineWidth = 4;
      bgEcgCtx.lineJoin = 'round';
      bgEcgCtx.lineCap = 'round';
      bgEcgCtx.shadowColor = strokeColor;
      bgEcgCtx.shadowBlur = 18;
      bgEcgCtx.beginPath();
      for (let i = 0; i < bgEcgPoints.length; i++) {
        const x = (i / (bgEcgPoints.length - 1)) * bw;
        const y = bmid - bgEcgPoints[i] * amp;
        if (i === 0) bgEcgCtx.moveTo(x, y);
        else bgEcgCtx.lineTo(x, y);
      }
      bgEcgCtx.stroke();

      // Glowing pulse head at right edge
      const lastY = bmid - bgEcgPoints[bgEcgPoints.length - 1] * amp;
      bgEcgCtx.fillStyle = '#ffffff';
      bgEcgCtx.shadowBlur = 24;
      bgEcgCtx.beginPath();
      bgEcgCtx.arc(bw - 4, lastY, 5, 0, Math.PI * 2);
      bgEcgCtx.fill();
      bgEcgCtx.shadowBlur = 0;
    }

    requestAnimationFrame(animateEcg);
  }

  // ---------- INTERACTIONS & KEYBOARD SHORTCUTS ----------
  plateTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const idx = Number(tab.dataset.plate);
      triggerFlashSequence(idx);
      scheduleNextFlash();
    });
  });

  elXrayScreen.addEventListener('click', () => {
    triggerFlashSequence();
    scheduleNextFlash();
  });

  btnFlash.addEventListener('click', () => {
    triggerFlashSequence();
    scheduleNextFlash();
  });

  btnSound.addEventListener('click', toggleSound);

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  btnFullscreen.addEventListener('click', toggleFullscreen);

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      triggerFlashSequence();
      scheduleNextFlash();
    } else if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') {
      toggleFullscreen();
    } else if (e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') {
      toggleSound();
    } else if (['1', '2', '3', '4'].includes(e.key)) {
      triggerFlashSequence(Number(e.key) - 1);
      scheduleNextFlash();
    }
  });

  // Boot
  initProgressMarkers();
  applyPlate(initialPlate);
  updateCountdown();
  setInterval(updateCountdown, 250);
  scheduleNextFlash();
  requestAnimationFrame(animateEcg);
})();
