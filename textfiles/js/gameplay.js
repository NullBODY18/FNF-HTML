const GameplayScreen = (() => {
    const NOTE_DIR = 'images/game ui/NOTE_assets';
    const ATLAS_PNG_URL = `${NOTE_DIR}/NOTE_assets.png`;
    const ATLAS_XML_URL = `${NOTE_DIR}/NOTE_assets.xml`;
    const CLOCK_IMG_URL = 'images/freeplay/time.png';
    const OFFSET_STORAGE_KEY = 'fnf_web_offset_ms';

    const LANES = [
        {
            index: 0,
            dir: 'left',
            bindKey: 'left',
            arrowPrefix: 'arrowLEFT',
            pressPrefix: 'left press',
            confirmPrefix: 'left confirm',
            notePrefix: 'purple',
            color: '#c24b99',
            glowColor: '#f38ed4',
            fallbackKeys: ['ArrowLeft', 'KeyA']
        },
        {
            index: 1,
            dir: 'down',
            bindKey: 'down',
            arrowPrefix: 'arrowDOWN',
            pressPrefix: 'down press',
            confirmPrefix: 'down confirm',
            notePrefix: 'blue',
            color: '#00ffff',
            glowColor: '#88ffff',
            fallbackKeys: ['ArrowDown', 'KeyS']
        },
        {
            index: 2,
            dir: 'up',
            bindKey: 'up',
            arrowPrefix: 'arrowUP',
            pressPrefix: 'up press',
            confirmPrefix: 'up confirm',
            notePrefix: 'green',
            color: '#12fa05',
            glowColor: '#8bff85',
            fallbackKeys: ['ArrowUp', 'KeyW']
        },
        {
            index: 3,
            dir: 'right',
            bindKey: 'right',
            arrowPrefix: 'arrowRIGHT',
            pressPrefix: 'right press',
            confirmPrefix: 'right confirm',
            notePrefix: 'red',
            color: '#f9393f',
            glowColor: '#ff9094',
            fallbackKeys: ['ArrowRight', 'KeyD']
        }
    ];

    const DIFF_CONFIG = {
        easy: { speedMult: 0.85, stepBeats: 1.0 },
        normal: { speedMult: 1.0, stepBeats: 0.5 },
        hard: { speedMult: 1.25, stepBeats: 0.25 }
    };

    const HIT_WINDOW_MS = 165;
    const RECEPTOR_Y = 145;
    const NOTE_SIZE = 104;
    const LANE_GAP = 126;
    const SYNC_DRIFT_SEC = 0.03;
    const AUDIO_CORRECTION_THRESHOLD_SEC = 0.08;

    let isOpen = false;
    let isPaused = false;
    let onCloseCallback = null;

    let currentSong = null;
    let currentDiff = 'normal';
    let bpm = 120;
    let chartSpeed = 1.8;
    let loadedFromChart = false;
    let notes = [];
    let laneStates = [
        { mode: 'idle', timerMs: 0, animTick: 0 },
        { mode: 'idle', timerMs: 0, animTick: 0 },
        { mode: 'idle', timerMs: 0, animTick: 0 },
        { mode: 'idle', timerMs: 0, animTick: 0 }
    ];

    // Єдиний основний таймер пісні (мс)
    let songTimeMs = 0;
    let lastFrameTimeMs = 0;
    let instAudio = null;
    let voicesAudio = null;
    let playbackToken = 0;
    let rafId = null;
    let sessionId = 0;
    let lastAudioSyncAt = 0;

    let atlasImage = null;
    let atlasFrames = new Map();
    const cutPngCache = new Map();
    let clockImage = null;


    const overlay = document.createElement('div');
    overlay.id = 'gameplay-overlay';
    overlay.className = 'hidden';

    const topHud = document.createElement('div');
    topHud.id = 'gameplay-top-hud';

    const timerBox = document.createElement('div');
    timerBox.id = 'gameplay-timer-box';

    const clockIconImg = document.createElement('img');
    clockIconImg.id = 'gameplay-clock-icon';
    clockIconImg.src = encodeURI(CLOCK_IMG_URL);
    clockIconImg.alt = 'Timer';
    clockIconImg.draggable = false;

    const timerTextEl = document.createElement('span');
    timerTextEl.id = 'gameplay-timer-text';
    timerTextEl.textContent = '00:00';

    timerBox.appendChild(clockIconImg);
    timerBox.appendChild(timerTextEl);
    topHud.appendChild(timerBox);

    const canvas = document.createElement('canvas');
    canvas.id = 'gameplay-canvas';
    const ctx = canvas.getContext('2d');

    overlay.appendChild(topHud);
    overlay.appendChild(canvas);
    document.body.appendChild(overlay);

    function getOffsetMs() {
        if (typeof SettingsMenu !== 'undefined' && typeof SettingsMenu.getOffsetMs === 'function') {
            const val = Number(SettingsMenu.getOffsetMs());
            return Number.isFinite(val) ? val : 0;
        }
        const saved = Number(localStorage.getItem(OFFSET_STORAGE_KEY) || 0);
        return Number.isFinite(saved) ? saved : 0;
    }

    function formatTimeMMSS(ms) {
        if (!Number.isFinite(ms) || ms < 0) return '00:00';
        const totalSec = Math.floor(ms / 1000);
        const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
        const secs = String(totalSec % 60).padStart(2, '0');
        return `${mins}:${secs}`;
    }

    function updateHudTimer(ms) {
        const durationMs = (instAudio && Number.isFinite(instAudio.duration) && instAudio.duration > 0)
            ? instAudio.duration * 1000
            : 0;

        if (durationMs > 0) {
            timerTextEl.textContent = formatTimeMMSS(Math.max(0, durationMs - ms));
        } else {
            timerTextEl.textContent = formatTimeMMSS(ms);
        }
    }

    function resizeCanvas() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }

    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    function loadImageElement(url) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = encodeURI(url);
        });
    }

    async function loadClockSprite() {
        if (clockImage) return clockImage;
        const img = await loadImageElement(CLOCK_IMG_URL);
        if (img) {
            clockImage = img;
            clockIconImg.src = img.src;
        }
        return clockImage;
    }

    async function loadAtlas() {
        if (atlasImage && atlasFrames.size > 0) return;

        const [img, xmlText] = await Promise.all([
            loadImageElement(ATLAS_PNG_URL),
            fetch(`${encodeURI(ATLAS_XML_URL)}?t=${Date.now()}`, { cache: 'no-store' })
                .then((r) => (r.ok ? r.text() : ''))
                .catch(() => '')
        ]);

        atlasImage = img;
        atlasFrames.clear();

        if (xmlText && atlasImage) {
            const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
            const nodes = Array.from(doc.querySelectorAll('SubTexture'));
            for (const node of nodes) {
                const name = node.getAttribute('name') || '';
                const x = Number(node.getAttribute('x') || 0);
                const y = Number(node.getAttribute('y') || 0);
                const width = Number(node.getAttribute('width') || 0);
                const height = Number(node.getAttribute('height') || 0);
                const frameX = Number(node.getAttribute('frameX') || 0);
                const frameY = Number(node.getAttribute('frameY') || 0);
                const frameWidth = Number(node.getAttribute('frameWidth') || width);
                const frameHeight = Number(node.getAttribute('frameHeight') || height);

                if (name && width > 0 && height > 0) {
                    atlasFrames.set(name, {
                        x, y, width, height,
                        frameX, frameY, frameWidth, frameHeight
                    });
                }
            }
        }
    }

    async function getCutSpriteSequence(prefix, maxFrames = 6) {
        if (cutPngCache.has(prefix)) {
            return cutPngCache.get(prefix);
        }

        const frames = [];
        for (let i = 0; i < maxFrames; i++) {
            const num = String(i).padStart(4, '0');
            const img = await loadImageElement(`${NOTE_DIR}/${prefix}${num}.png`);
            if (!img) break;
            frames.push(img);
        }

        cutPngCache.set(prefix, frames);
        return frames;
    }

    function getAtlasFrameList(prefix) {
        const matched = [];
        for (const [name, rect] of atlasFrames.entries()) {
            if (name.startsWith(prefix)) {
                matched.push({ name, rect });
            }
        }
        matched.sort((a, b) => a.name.localeCompare(b.name));
        return matched;
    }

    async function preloadNoteAssets() {
        await Promise.all([loadAtlas(), loadClockSprite()]);
        for (const lane of LANES) {
            await Promise.all([
                getCutSpriteSequence(lane.arrowPrefix, 2),
                getCutSpriteSequence(lane.pressPrefix, 6),
                getCutSpriteSequence(lane.confirmPrefix, 6),
                getCutSpriteSequence(lane.notePrefix, 2)
            ]);
        }
    }

    function drawFallbackArrow(lane, mode, centerX, centerY, targetSize) {
        const radius = targetSize * 0.42;
        let angle = 0;
        if (lane.dir === 'right') angle = 0;
        else if (lane.dir === 'down') angle = Math.PI / 2;
        else if (lane.dir === 'left') angle = Math.PI;
        else if (lane.dir === 'up') angle = -Math.PI / 2;

        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.rotate(angle);

        const isReceptor = mode === 'receptor';
        const fillColor = isReceptor ? '#252525' : lane.color;
        const strokeColor = mode === 'confirm' ? '#ffffff' : (mode === 'press' ? lane.glowColor : lane.color);

        if (mode === 'confirm' || mode === 'press') {
            ctx.shadowColor = lane.glowColor;
            ctx.shadowBlur = mode === 'confirm' ? 18 : 10;
        }

        ctx.beginPath();
        ctx.roundRect(-radius, -radius, radius * 2, radius * 2, radius * 0.35);
        ctx.fillStyle = fillColor;
        ctx.fill();
        ctx.lineWidth = isReceptor ? 4 : 3.5;
        ctx.strokeStyle = strokeColor;
        ctx.stroke();

        const s = radius * 0.52;
        ctx.beginPath();
        ctx.moveTo(-s * 0.65, -s * 0.75);
        ctx.lineTo(s * 0.85, 0);
        ctx.lineTo(-s * 0.65, s * 0.75);
        ctx.lineTo(-s * 0.25, 0);
        ctx.closePath();
        ctx.fillStyle = isReceptor ? lane.color : '#ffffff';
        ctx.fill();

        ctx.restore();
    }

    function drawSpriteFrame(lane, mode, prefix, tick, centerX, centerY, targetSize) {
        const cutSeq = cutPngCache.get(prefix);
        if (cutSeq && cutSeq.length > 0) {
            const img = cutSeq[tick % cutSeq.length];
            const aspect = img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
            const drawH = targetSize;
            const drawW = drawH * aspect;
            ctx.drawImage(img, centerX - drawW / 2, centerY - drawH / 2, drawW, drawH);
            return;
        }

        if (atlasImage && atlasFrames.size > 0) {
            const list = getAtlasFrameList(prefix);
            if (list.length > 0) {
                const { rect } = list[tick % list.length];
                const fw = rect.frameWidth || rect.width;
                const fh = rect.frameHeight || rect.height;
                const scale = targetSize / Math.max(fw, fh);

                const drawW = rect.width * scale;
                const drawH = rect.height * scale;
                const offsetX = (rect.frameX || 0) * scale;
                const offsetY = (rect.frameY || 0) * scale;

                const baseLeft = centerX - (fw * scale) / 2;
                const baseTop = centerY - (fh * scale) / 2;

                ctx.drawImage(
                    atlasImage,
                    rect.x, rect.y, rect.width, rect.height,
                    baseLeft + offsetX, baseTop + offsetY, drawW, drawH
                );
                return;
            }
        }

        drawFallbackArrow(lane, mode, centerX, centerY, targetSize);
    }

    async function fetchJsonSafe(url) {
        try {
            const res = await fetch(`${encodeURI(url)}?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) return null;
            const text = (await res.text()).replace(/\u0000+$/g, '').trim();
            if (!text) return null;
            return JSON.parse(text);
        } catch (_) {
            return null;
        }
    }

    function getDiffSuffix(diffId) {
        if (diffId === 'easy') return '-easy';
        if (diffId === 'hard') return '-hard';
        return '';
    }

    function loadAudioBufferElement(url, volume, onMeta) {
        return new Promise((resolve) => {
            const audio = SoundManager.register(new Audio(encodeURI(url)), volume);
            audio.preload = 'auto';
            let settled = false;
            let timeoutId = null;
            const cleanupListeners = () => {
                audio.removeEventListener('loadedmetadata', handleReady);
                audio.removeEventListener('canplay', handleReady);
                audio.removeEventListener('error', handleError);
            };
            const finish = (ok) => {
                if (settled) return;
                settled = true;
                if (timeoutId !== null) clearTimeout(timeoutId);
                cleanupListeners();
                if (!ok) SoundManager.unregister(audio);
                resolve(ok ? audio : null);
            };
            const handleReady = () => {
                if (audio.readyState >= 1) {
                    if (onMeta) onMeta(audio);
                    finish(true);
                }
            };
            const handleError = () => finish(false);
            audio.addEventListener('loadedmetadata', handleReady);
            audio.addEventListener('canplay', handleReady);
            audio.addEventListener('error', handleError, { once: true });
            timeoutId = setTimeout(() => finish(audio.readyState >= 1), 10000);
            audio.load();
            // Some browsers fire loadedmetadata before handlers attach or only after load().
            if (audio.readyState >= 1) handleReady();
        });
    }

    async function resolveAudioTracks(songSlug, diffId) {
        const instCandidates = [];
        if (diffId === 'hard') {
            instCandidates.push(`songs/${songSlug}/music/Inst-erect.ogg`);
            instCandidates.push(`songs/${songSlug}/music/Inst-pico.ogg`);
        }
        instCandidates.push(`songs/${songSlug}/music/Inst.ogg`);

        let chosenInst = null;
        for (const candidate of instCandidates) {
            chosenInst = await loadAudioBufferElement(candidate, 0.85);
            if (chosenInst) break;
        }

        const voicesCandidates = [
            `songs/${songSlug}/music/Voices.ogg`,
            `songs/${songSlug}/music/Voices-bf.ogg`,
            `songs/${songSlug}/music/Voices-dad.ogg`
        ];
        let chosenVoices = null;
        for (const candidate of voicesCandidates) {
            chosenVoices = await loadAudioBufferElement(candidate, 0.85);
            if (chosenVoices) break;
        }
        return { inst: chosenInst, voices: chosenVoices };
    }

    function extractNotesFromChartJson(chartJson) {
        if (!chartJson || typeof chartJson !== 'object') return null;
        const songObj = chartJson.song && typeof chartJson.song === 'object' ? chartJson.song : chartJson;
        const rawNotes = Array.isArray(songObj.notes)
            ? songObj.notes
            : (Array.isArray(chartJson.notes) ? chartJson.notes : null);
        if (!rawNotes || rawNotes.length === 0) return null;

        if (rawNotes.some((section) => section && Array.isArray(section.sectionNotes))) {
            const playerNotes = [];
            const allNotesFallback = [];
            for (const section of rawNotes) {
                if (!section || !Array.isArray(section.sectionNotes)) continue;
                const mustHit = section.mustHitSection !== false;
                for (const raw of section.sectionNotes) {
                    if (!Array.isArray(raw) || raw.length < 2) continue;
                    const timeMs = Number(raw[0]);
                    const rawData = Number(raw[1]);
                    if (!Number.isFinite(timeMs) || timeMs < 0 || !Number.isFinite(rawData) || rawData < 0) continue;
                    const lane = ((Math.floor(rawData) % 4) + 4) % 4;
                    const note = { timeMs, lane, hit: false, missed: false };
                    allNotesFallback.push(note);
                    if (mustHit ? rawData < 4 : rawData >= 4) playerNotes.push(note);
                }
            }
            const selected = playerNotes.length ? playerNotes : allNotesFallback;
            selected.sort((a, b) => a.timeMs - b.timeMs);
            return selected.length ? selected : null;
        }

        const flat = [];
        for (const note of rawNotes) {
            let timeMs;
            let direction;
            if (Array.isArray(note)) {
                [timeMs, direction] = note;
            } else if (note && typeof note === 'object') {
                timeMs = note.t ?? note.time ?? note.timeMs;
                direction = note.d ?? note.data ?? note.lane ?? note.noteData ?? note.direction ?? note.dir;
            } else {
                continue;
            }
            timeMs = Number(timeMs);
            direction = Number(direction);
            if (!Number.isFinite(timeMs) || timeMs < 0 || !Number.isFinite(direction) || direction < 0) continue;
            flat.push({ timeMs, lane: ((Math.floor(direction) % 4) + 4) % 4, hit: false, missed: false });
        }
        flat.sort((a, b) => a.timeMs - b.timeMs);
        return flat.length ? flat : null;
    }

    function generatePatternNotes(songBpm, diffId, durationSec) {
        const cfg = DIFF_CONFIG[diffId] || DIFF_CONFIG.normal;
        const beatMs = 60000 / Math.max(60, songBpm || 120);
        const stepMs = beatMs * cfg.stepBeats;
        const totalMs = Math.max(45000, Math.min(180000, (durationSec || 75) * 1000));

        const generated = [];
        let stepIdx = 0;

        for (let t = 1200; t < totalMs; t += stepMs) {
            const lane = (stepIdx * 3 + Math.floor(Math.sin(stepIdx * 1.4) * 1.5 + 1.5)) % 4;
            generated.push({ timeMs: t, lane, hit: false, missed: false });
            stepIdx++;
        }

        generated.sort((a, b) => a.timeMs - b.timeMs);
        return generated;
    }

    async function loadSongAndChart(song, diffId) {
        const slug = song.slug;
        const diffSuffix = getDiffSuffix(diffId);

        const chartJson =
            (await fetchJsonSafe(`songs/${slug}/json/${slug}${diffSuffix}.json`)) ||
            (await fetchJsonSafe(`songs/${slug}/json/${slug}.json`)) ||
            (await fetchJsonSafe(`songs/${slug}/json/${slug}-chart${diffSuffix}.json`)) ||
            (await fetchJsonSafe(`songs/${slug}/json/${slug}-chart.json`)) ||
            (await fetchJsonSafe(`data/${slug}/${slug}${diffSuffix}.json`)) ||
            (await fetchJsonSafe(`data/${slug}/${slug}.json`));

        const songObj = (chartJson && chartJson.song && typeof chartJson.song === 'object')
            ? chartJson.song
            : chartJson;

        const foundBpm =
            (songObj && Number(songObj.bpm)) ||
            (chartJson && chartJson.timeChanges && chartJson.timeChanges[0] && Number(chartJson.timeChanges[0].bpm)) ||
            120;

        const foundSpeed =
            (songObj && Number(songObj.speed)) ||
            (chartJson && Number(chartJson.speed)) ||
            1.8;

        const parsedChartNotes = extractNotesFromChartJson(chartJson);

        return {
            bpm: Number.isFinite(foundBpm) && foundBpm > 0 ? foundBpm : 120,
            speed: Number.isFinite(foundSpeed) && foundSpeed > 0 ? foundSpeed : 1.8,
            parsedChartNotes,
            loadedFromChart: Boolean(parsedChartNotes && parsedChartNotes.length > 0)
        };
    }

    function setTrackTime(track, seconds) {
        if (!track || track.readyState < 1 || !Number.isFinite(seconds)) return false;
        const safeSeconds = Number.isFinite(track.duration) && track.duration > 0
            ? Math.min(Math.max(0, seconds), Math.max(0, track.duration - 0.02))
            : Math.max(0, seconds);
        try {
            // currentTime is more precise than fastSeek, which may snap to a keyframe.
            track.currentTime = safeSeconds;
            return true;
        } catch (_) {
            try { track.currentTime = safeSeconds; return true; } catch (__) { return false; }
        }
    }

    function pauseTracks() {
        playbackToken++;
        [instAudio, voicesAudio].forEach((track) => {
            if (!track) return;
            try { track.pause(); } catch (_) {}
        });
    }

    function stopMusic() {
        pauseTracks();
        [instAudio, voicesAudio].forEach((track) => {
            if (!track) return;
            SoundManager.unregister(track);
        });
        instAudio = null;
        voicesAudio = null;
    }

    async function startTracksAtTimer(ms) {
        const token = ++playbackToken;
        const session = sessionId;
        const targetSec = Math.max(0, ms / 1000);
        const tracks = [instAudio, voicesAudio].filter(Boolean);

        tracks.forEach((track) => { try { track.pause(); } catch (_) {} });
        if (tracks.some((track) => track.readyState < 1)) return;
        tracks.forEach((track) => setTrackTime(track, targetSec));
        if (token !== playbackToken || !isOpen || session !== sessionId || isPaused) return;

        const results = await Promise.allSettled(tracks.map((track) => track.play()));
        if (token !== playbackToken || !isOpen || session !== sessionId || isPaused) {
            // Never let a stale play() completion resurrect music after pause or exit.
            if (!isOpen || isPaused || session !== sessionId) {
                tracks.forEach((track) => { try { track.pause(); } catch (_) {} });
            }
            return;
        }
        results.forEach((result) => {
            if (result.status === 'rejected') console.warn('Audio playback was blocked or failed.', result.reason);
        });
        if (instAudio && voicesAudio && instAudio.readyState >= 1 && voicesAudio.readyState >= 1) {
            setTrackTime(voicesAudio, instAudio.currentTime);
        }
        lastAudioSyncAt = performance.now();
    }

    function syncTracksToSongTime(nowMs) {
        if (isPaused || !isOpen || !instAudio || instAudio.paused || instAudio.readyState < 1) return;
        if (nowMs - lastAudioSyncAt < 250) return;
        lastAudioSyncAt = nowMs;
        const targetSec = songTimeMs / 1000;
        if (Math.abs(instAudio.currentTime - targetSec) > AUDIO_CORRECTION_THRESHOLD_SEC) {
            setTrackTime(instAudio, targetSec);
        }
        if (voicesAudio && voicesAudio.readyState >= 1) {
            const voiceTarget = instAudio.currentTime;
            if (voicesAudio.paused || Math.abs(voicesAudio.currentTime - voiceTarget) > SYNC_DRIFT_SEC) {
                setTrackTime(voicesAudio, voiceTarget);
                if (!voicesAudio.paused) return;
                const token = playbackToken;
                const session = sessionId;
                const voicesTrack = voicesAudio;
                voicesTrack.play().then(() => {
                    if ((isPaused || !isOpen || session !== sessionId) && token !== playbackToken) {
                        try { voicesTrack.pause(); } catch (_) {}
                    }
                }).catch(() => {});
            }
        }
    }

    function enterPause() {
        if (!isOpen || isPaused) return;
        isPaused = true;
        pauseTracks();

        if (typeof PauseMenu !== 'undefined') {
            PauseMenu.show({
                onResume: () => resumeFromPause(),
                onRestart: () => restartFromZero(),
                onExit: () => close()
            });
        }
    }

    function resumeFromPause() {
        if (!isOpen || !isPaused) return;
        isPaused = false;
        lastFrameTimeMs = performance.now();
        startTracksAtTimer(songTimeMs);
    }

    function restartFromZero() {
        if (!isOpen) return;
        isPaused = false;
        songTimeMs = 0;
        lastFrameTimeMs = performance.now();
        notes = notes.map((n) => ({ ...n, hit: false, missed: false }));
        laneStates = [
            { mode: 'idle', timerMs: 0, animTick: 0 },
            { mode: 'idle', timerMs: 0, animTick: 0 },
            { mode: 'idle', timerMs: 0, animTick: 0 },
            { mode: 'idle', timerMs: 0, animTick: 0 }
        ];
        updateHudTimer(0);
        startTracksAtTimer(0);
    }

    function scanAndDrawNotes(effectiveTimeMs, startX, receptorY, scrollSpeedPxPerMs) {
        for (let i = 0; i < notes.length; i++) {
            const note = notes[i];
            if (note.hit) continue;

            const deltaMs = note.timeMs - effectiveTimeMs;
            if (!isPaused && deltaMs < -HIT_WINDOW_MS) {
                note.missed = true;
            }

            const y = receptorY + deltaMs * scrollSpeedPxPerMs;
            if (y < -NOTE_SIZE * 1.5 || y > canvas.height + NOTE_SIZE * 1.5) {
                continue;
            }

            const lane = LANES[note.lane];
            const x = startX + note.lane * LANE_GAP;
            ctx.save();
            if (note.missed) {
                ctx.globalAlpha = 0.4;
            }
            drawSpriteFrame(lane, 'note', lane.notePrefix, 0, x, y, NOTE_SIZE);
            ctx.restore();
        }
    }

    function drawFrame(nowMs) {
        if (!isOpen) return;

        const dtMs = Math.max(0, nowMs - lastFrameTimeMs);
        lastFrameTimeMs = nowMs;

        ctx.fillStyle = '#3a3a3a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (!isPaused) {
            songTimeMs += dtMs;
            syncTracksToSongTime(nowMs);

            for (let i = 0; i < 4; i++) {
                const st = laneStates[i];
                if (st.timerMs > 0) {
                    st.timerMs = Math.max(0, st.timerMs - dtMs);
                    st.animTick = Math.floor((160 - st.timerMs) / 40);
                    if (st.timerMs === 0) {
                        st.mode = 'idle';
                        st.animTick = 0;
                    }
                }
            }
        }

        updateHudTimer(songTimeMs);

        const effectiveTimeMs = songTimeMs + getOffsetMs();
        const totalWidth = LANE_GAP * 3;
        const startX = canvas.width / 2 - totalWidth / 2;
        const receptorY = RECEPTOR_Y;

        const diffCfg = DIFF_CONFIG[currentDiff] || DIFF_CONFIG.normal;
        const scrollSpeedPxPerMs = chartSpeed * 0.28 * diffCfg.speedMult;

        for (let i = 0; i < 4; i++) {
            const lane = LANES[i];
            const x = startX + i * LANE_GAP;
            const st = laneStates[i];

            let prefix = lane.arrowPrefix;
            let tick = 0;
            let mode = 'receptor';

            if (st.mode === 'confirm') {
                prefix = lane.confirmPrefix;
                tick = st.animTick;
                mode = 'confirm';
            } else if (st.mode === 'press') {
                prefix = lane.pressPrefix;
                tick = st.animTick;
                mode = 'press';
            }

            drawSpriteFrame(lane, mode, prefix, tick, x, receptorY, NOTE_SIZE);
        }

        scanAndDrawNotes(effectiveTimeMs, startX, receptorY, scrollSpeedPxPerMs);

        rafId = requestAnimationFrame(drawFrame);
    }

    function findLaneByEvent(e) {
        const binds = (typeof SettingsMenu !== 'undefined' && SettingsMenu.getBinds)
            ? SettingsMenu.getBinds()
            : {};

        for (let i = 0; i < LANES.length; i++) {
            const lane = LANES[i];
            if (typeof SettingsMenu !== 'undefined' && SettingsMenu.isActionPressed) {
                if (SettingsMenu.isActionPressed(lane.bindKey, e)) {
                    return i;
                }
            }
            const boundVal = binds[lane.bindKey];
            if (boundVal && (e.key.toUpperCase() === String(boundVal).toUpperCase() || e.code === boundVal)) {
                return i;
            }
            if (lane.fallbackKeys.includes(e.key) || lane.fallbackKeys.includes(e.code)) {
                return i;
            }
        }
        return -1;
    }

    function triggerLaneHit(laneIndex) {
        const effectiveTimeMs = songTimeMs + getOffsetMs();
        let bestNote = null;
        let bestDiff = Infinity;

        for (let i = 0; i < notes.length; i++) {
            const n = notes[i];
            if (n.hit || n.missed || n.lane !== laneIndex) continue;
            const diff = Math.abs(n.timeMs - effectiveTimeMs);
            if (diff <= HIT_WINDOW_MS && diff < bestDiff) {
                bestDiff = diff;
                bestNote = n;
            }
        }

        if (bestNote) {
            bestNote.hit = true;
            laneStates[laneIndex] = { mode: 'confirm', timerMs: 160, animTick: 0 };
        } else {
            laneStates[laneIndex] = { mode: 'press', timerMs: 130, animTick: 0 };
        }
    }

    async function handleKeyDown(e) {
        if (!isOpen) return;

        if (typeof PauseMenu !== 'undefined' && PauseMenu.isOpen()) {
            await PauseMenu.handleKeyDown(e);
            return;
        }

        const k = (e.key || '').toLowerCase();
        if (e.key === 'Escape' || SettingsMenu.isActionPressed('back', e) || k === 'p' || k === 'з' || e.code === 'KeyP') {
            e.preventDefault();
            e.stopPropagation();
            enterPause();
            return;
        }

        if (isPaused) return;
        const laneIdx = findLaneByEvent(e);
        if (laneIdx !== -1) {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) {
                triggerLaneHit(laneIdx);
            }
        }
    }

    document.addEventListener('keydown', handleKeyDown, true);

    async function open(song, diffId = 'normal', onClose = null) {
        if (isOpen) return;
        const mySession = ++sessionId;
        isOpen = true;
        isPaused = false;
        songTimeMs = 0;
        onCloseCallback = typeof onClose === 'function' ? onClose : null;
        currentSong = song || { slug: 'bopeebo', title: 'Bopeebo' };
        currentDiff = DIFF_CONFIG[diffId] ? diffId : 'normal';

        if (typeof PauseMenu !== 'undefined') {
            await PauseMenu.hide();
        }
        timerTextEl.textContent = '00:00';
        resizeCanvas();
        overlay.classList.remove('hidden');

        await preloadNoteAssets();
        if (!isOpen || mySession !== sessionId) return;

        const loaded = await loadSongAndChart(currentSong, currentDiff);
        if (!isOpen || mySession !== sessionId) return;

        bpm = loaded.bpm;
        chartSpeed = loaded.speed;
        loadedFromChart = loaded.loadedFromChart;

        notes = loadedFromChart
            ? loaded.parsedChartNotes.map((n) => ({ ...n, hit: false, missed: false }))
            : generatePatternNotes(bpm, currentDiff, 75);

        laneStates = [
            { mode: 'idle', timerMs: 0, animTick: 0 },
            { mode: 'idle', timerMs: 0, animTick: 0 },
            { mode: 'idle', timerMs: 0, animTick: 0 },
            { mode: 'idle', timerMs: 0, animTick: 0 }
        ];

        stopMusic();
        const tracks = await resolveAudioTracks(currentSong.slug, currentDiff);
        if (!isOpen || mySession !== sessionId) {
            if (tracks.inst) SoundManager.unregister(tracks.inst);
            if (tracks.voices) SoundManager.unregister(tracks.voices);
            return;
        }

        instAudio = tracks.inst;
        voicesAudio = tracks.voices;

        if (!loadedFromChart && !notes.length) {
            const dur = (instAudio && Number.isFinite(instAudio.duration)) ? instAudio.duration : 75;
            notes = generatePatternNotes(bpm, currentDiff, dur);
        }

        songTimeMs = 0;
        lastFrameTimeMs = performance.now();
        await startTracksAtTimer(0);
        if (!isOpen || mySession !== sessionId) return;
        rafId = requestAnimationFrame(drawFrame);
    }

    async function close() {
        if (!isOpen) return;
        isOpen = false;
        isPaused = false;
        sessionId++;
        pauseTracks();
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        stopMusic();
        overlay.classList.add('hidden');
        if (typeof PauseMenu !== 'undefined') await PauseMenu.hide();

        if (onCloseCallback) {
            const cb = onCloseCallback;
            onCloseCallback = null;
            cb();
        }
    }

    function seek(milliseconds) {
        if (!Number.isFinite(Number(milliseconds))) return false;
        songTimeMs = Math.max(0, Number(milliseconds));
        const effectiveTimeMs = songTimeMs + getOffsetMs();
        notes.forEach((note) => {
            note.hit = false;
            note.missed = note.timeMs < effectiveTimeMs - HIT_WINDOW_MS;
        });
        lastFrameTimeMs = performance.now();
        updateHudTimer(songTimeMs);
        if (instAudio && instAudio.readyState >= 1) {
            if (isPaused) {
                setTrackTime(instAudio, songTimeMs / 1000);
                if (voicesAudio) setTrackTime(voicesAudio, songTimeMs / 1000);
            } else {
                startTracksAtTimer(songTimeMs);
            }
        }
        return true;
    }

    return {
        open,
        close,
        seek,
        isOpen: () => isOpen,
        getOffsetMs,
        getSongTimeMs: () => songTimeMs
    };
})();
