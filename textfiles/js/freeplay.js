const FreeplayMenu = (() => {
    const SONGS_DIR = 'songs';
    const FREEPLAY_IMG_DIR = 'images/freeplay';
    const FREEPLAY_SONGLIST_TXT = 'data/freeplaySonglist.txt';
    const SONGS_MANIFEST_URL = 'textfiles/songs-list.json';
    const IGNORED_FOLDERS = new Set(['characters-icons']);
    const FALLBACK_SONGS = [
        'ballistic',
        'ballistic-old',
        'blammed',
        'bopeebo',
        'cocoa',
        'dadbattle',
        'eggnog',
        'fresh',
        'high',
        'lo-fight',
        'milf',
        'monster',
        'offsettest',
        'overhead',
        'philly',
        'pico',
        'remorse',
        'ridge',
        'roses',
        'satin-panties',
        'senpai',
        'smash',
        'south',
        'spookeez',
        'test',
        'thorns',
        'tutorial',
        'winter-horrorland'
    ];
    const VISIBLE_WINDOW = 5;

    const DIFFICULTIES = [
        { id: 'easy', labelKey: 'freeplay.diff.easy', fallback: 'EASY', img: `${FREEPLAY_IMG_DIR}/freeplayeasy.png` },
        { id: 'normal', labelKey: 'freeplay.diff.normal', fallback: 'NORMAL', img: `${FREEPLAY_IMG_DIR}/freeplaynormal.png` },
        { id: 'hard', labelKey: 'freeplay.diff.hard', fallback: 'HARD', img: `${FREEPLAY_IMG_DIR}/freeplayhard.png` }
    ];

    let isOpen = false;
    let launchingGameplay = false;
    let onCloseCallback = null;
    let buildVersion = 0;

    let songsList = [];
    let selectedSongIndex = 0;
    let selectedDiffIndex = 1;
    let previewAudio = null;
    let playingSlug = null;
    let previewPlaybackToken = 0;

    const sprites = [];
    const rowElements = [];

    const scrollSound = new Audio('sounds/scrollMenu.ogg');
    const confirmSound = new Audio('sounds/confirmMenu.ogg');
    const cancelSound = new Audio('sounds/cancelMenu.ogg');

    const overlay = document.createElement('div');
    overlay.id = 'freeplay-overlay';
    overlay.className = 'hidden';

    const topPanel = document.createElement('div');
    topPanel.id = 'freeplay-top-panel';

    const diffBar = document.createElement('div');
    diffBar.id = 'freeplay-diff-bar';

    const leftArrowImg = document.createElement('img');
    leftArrowImg.src = `${FREEPLAY_IMG_DIR}/miniArrow.png`;
    leftArrowImg.alt = 'Prev';
    leftArrowImg.draggable = false;
    leftArrowImg.className = 'freeplay-arrow left';

    const diffBadgeImg = document.createElement('img');
    diffBadgeImg.alt = 'Difficulty';
    diffBadgeImg.draggable = false;
    diffBadgeImg.className = 'freeplay-diff-img';

    const diffLabelEl = document.createElement('div');
    diffLabelEl.id = 'freeplay-diff-label';
    diffLabelEl.setAttribute('aria-live', 'polite');

    const rightArrowImg = document.createElement('img');
    rightArrowImg.src = `${FREEPLAY_IMG_DIR}/miniArrow.png`;
    rightArrowImg.alt = 'Next';
    rightArrowImg.draggable = false;
    rightArrowImg.className = 'freeplay-arrow right';

    diffBar.appendChild(leftArrowImg);
    diffBar.appendChild(diffBadgeImg);
    diffBar.appendChild(diffLabelEl);
    diffBar.appendChild(rightArrowImg);

    const songMetaBar = document.createElement('div');
    songMetaBar.id = 'freeplay-song-meta';

    const songTitleBox = document.createElement('div');
    songTitleBox.id = 'freeplay-song-title';

    const timeRow = document.createElement('div');
    timeRow.id = 'freeplay-time-row';

    const timeIconImg = document.createElement('img');
    timeIconImg.src = `${FREEPLAY_IMG_DIR}/time.png`;
    timeIconImg.alt = 'Time';
    timeIconImg.draggable = false;
    timeIconImg.className = 'freeplay-time-icon';

    const timeTextEl = document.createElement('span');
    timeTextEl.id = 'freeplay-time-text';
    timeTextEl.textContent = '00:00';

    timeRow.appendChild(timeIconImg);
    timeRow.appendChild(timeTextEl);

    songMetaBar.appendChild(songTitleBox);
    songMetaBar.appendChild(timeRow);

    topPanel.appendChild(diffBar);
    topPanel.appendChild(songMetaBar);

    const songListEl = document.createElement('div');
    songListEl.id = 'freeplay-song-list';

    const bottomBar = document.createElement('div');
    bottomBar.id = 'freeplay-bottom-bar';

    const modsCountBox = document.createElement('div');
    modsCountBox.id = 'freeplay-mods-count';

    const hintBox = document.createElement('div');
    hintBox.id = 'freeplay-hint';

    bottomBar.appendChild(modsCountBox);
    bottomBar.appendChild(hintBox);

    overlay.appendChild(topPanel);
    overlay.appendChild(songListEl);
    overlay.appendChild(bottomBar);
    document.body.appendChild(overlay);

    function formatSlugToTitle(slug) {
        return String(slug || '')
            .replace(/[-_]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/\b\w/g, (c) => c.toUpperCase());
    }

    function formatSeconds(sec) {
        if (!Number.isFinite(sec) || sec < 0) return '00:00';
        const total = Math.floor(sec);
        const mins = String(Math.floor(total / 60)).padStart(2, '0');
        const secs = String(total % 60).padStart(2, '0');
        return `${mins}:${secs}`;
    }

    async function fetchJsonSafe(url) {
        try {
            const res = await fetch(`${encodeURI(url)}?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) return null;
            const text = await res.text();
            if (!text || !text.trim()) return null;
            return JSON.parse(text);
        } catch (_) {
            return null;
        }
    }

    async function tryLoadFreeplaySonglistTxt() {
        try {
            const res = await fetch(`${encodeURI(FREEPLAY_SONGLIST_TXT)}?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) return null;
            const text = await res.text();
            if (!text || !text.trim()) return null;

            const lines = text
                .split(/\r?\n/)
                .map((line) => line.split(':')[0].trim())
                .filter((name) => name.length > 0 && !IGNORED_FOLDERS.has(name));

            return lines.length > 0 ? lines : null;
        } catch (_) {
            return null;
        }
    }

    async function tryDiscoverSongsFromServerIndex() {
        try {
            const res = await fetch(`${SONGS_DIR}/?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) return null;
            const contentType = (res.headers.get('content-type') || '').toLowerCase();
            if (!contentType.includes('text/html')) return null;

            const html = await res.text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const anchors = Array.from(doc.querySelectorAll('a[href]'));

            const folders = [];
            for (const a of anchors) {
                const rawHref = (a.getAttribute('href') || '').trim();
                if (!rawHref || rawHref === '../' || rawHref === './' || rawHref.startsWith('?')) continue;

                const cleaned = decodeURIComponent(rawHref)
                    .replace(/\\/g, '/')
                    .replace(/^\/+/, '')
                    .replace(/^songs\//i, '');

                if (!cleaned.endsWith('/')) continue;
                const folderName = cleaned.replace(/\/+$/, '').split('/').pop();
                if (!folderName || IGNORED_FOLDERS.has(folderName)) continue;
                if (!folders.includes(folderName)) {
                    folders.push(folderName);
                }
            }

            return folders.length > 0 ? folders : null;
        } catch (_) {
            return null;
        }
    }

    function getBaseSlug(folderSlug) {
        return String(folderSlug || '').replace(/-erect$/i, '');
    }

    async function loadSongEntry(folderSlug) {
        const baseSlug = getBaseSlug(folderSlug);

        const legacyMeta =
            (await fetchJsonSafe(`data/${folderSlug}/${folderSlug}.json`)) ||
            (await fetchJsonSafe(`data/${baseSlug}/${baseSlug}.json`));

        const newMeta =
            (await fetchJsonSafe(`${SONGS_DIR}/${folderSlug}/json/${folderSlug}-metadata.json`)) ||
            (await fetchJsonSafe(`${SONGS_DIR}/${folderSlug}/json/${baseSlug}-metadata.json`));

        const legacySongObj = legacyMeta && legacyMeta.song ? legacyMeta.song : legacyMeta;
        const songName =
            (legacySongObj && (legacySongObj.song || legacySongObj.songName)) ||
            (newMeta && (newMeta.songName || newMeta.name || newMeta.title)) ||
            formatSlugToTitle(folderSlug);

        const instPath = `${SONGS_DIR}/${folderSlug}/music/Inst.ogg`;

        return {
            slug: folderSlug,
            title: String(songName),
            instPath
        };
    }

    async function loadSongs() {
        let rawSlugs =
            (await tryDiscoverSongsFromServerIndex()) ||
            (await tryLoadFreeplaySonglistTxt());

        if (!rawSlugs) {
            const manifest = await fetchJsonSafe(SONGS_MANIFEST_URL);
            rawSlugs = Array.isArray(manifest)
                ? manifest.filter((item) => typeof item === 'string' && item.trim().length > 0).map((s) => s.trim())
                : [...FALLBACK_SONGS];
        }

        rawSlugs = rawSlugs.filter((s) => !IGNORED_FOLDERS.has(s));
        if (!rawSlugs.length) {
            rawSlugs = [...FALLBACK_SONGS];
        }

        songsList = await Promise.all(rawSlugs.map((s) => loadSongEntry(s)));
        if (selectedSongIndex >= songsList.length) {
            selectedSongIndex = 0;
        }
    }

    function stopPreviewAudio() {
        previewPlaybackToken++;
        if (previewAudio) {
            const oldAudio = previewAudio;
            oldAudio.onloadedmetadata = null;
            oldAudio.ontimeupdate = null;
            if (oldAudio.readyState >= 1) {
                try { oldAudio.currentTime = 0; } catch (_) {}
            }
            SoundManager.unregister(oldAudio);
            previewAudio = null;
        }
        playingSlug = null;
        timeTextEl.textContent = '00:00';
    }

    function startPreviewAudio(song) {
        if (!song || !song.instPath || launchingGameplay) return;
        if (playingSlug === song.slug && previewAudio && !previewAudio.paused) return;

        stopPreviewAudio();
        playingSlug = song.slug;
        timeTextEl.textContent = '00:00';

        const token = previewPlaybackToken;
        const audio = SoundManager.register(new Audio(encodeURI(song.instPath)), 0.75);
        audio.preload = 'auto';
        audio.loop = true;
        previewAudio = audio;

        audio.onloadedmetadata = () => {
            if (previewAudio === audio && Number.isFinite(audio.duration)) {
                timeTextEl.textContent = formatSeconds(audio.duration);
            }
        };

        audio.ontimeupdate = () => {
            if (previewAudio === audio && Number.isFinite(audio.duration) && audio.duration > 0) {
                timeTextEl.textContent = formatSeconds(audio.duration);
            }
        };

        audio.play().then(() => {
            if (token !== previewPlaybackToken || previewAudio !== audio || !isOpen || launchingGameplay) {
                audio.pause();
            }
        }).catch(() => {});
    }

    function clearSprites() {
        sprites.forEach((sp) => {
            if (sp && sp.destroy) sp.destroy();
        });
        sprites.length = 0;
        rowElements.length = 0;
    }

    function updateDifficultyVisual() {
        const diff = DIFFICULTIES[selectedDiffIndex] || DIFFICULTIES[1];
        const isUkrainian = AlphabetRenderer.getLanguage() === 'UKR';
        diffBadgeImg.src = diff.img;
        diffBadgeImg.alt = diff.fallback;
        diffBadgeImg.style.display = isUkrainian ? 'none' : '';
        diffLabelEl.style.display = isUkrainian ? 'block' : 'none';
        diffLabelEl.textContent = isUkrainian
            ? AlphabetRenderer.getPhrase(diff.labelKey, diff.fallback)
            : '';
    }

    function getVisibleWindowIndices() {
        const total = songsList.length;
        if (!total) return [];
        const half = Math.floor(VISIBLE_WINDOW / 2);
        const indices = [];

        if (total <= VISIBLE_WINDOW) {
            for (let i = 0; i < total; i++) {
                indices.push({ idx: i, offset: i - selectedSongIndex });
            }
            return indices;
        }

        for (let offset = -half; offset <= half; offset++) {
            const idx = (selectedSongIndex + offset + total) % total;
            indices.push({ idx, offset });
        }
        return indices;
    }

    async function rebuildSongRows(version) {
        songListEl.innerHTML = '';
        rowElements.length = 0;

        const items = getVisibleWindowIndices();
        for (const item of items) {
            const song = songsList[item.idx];
            if (!song) continue;

            const row = document.createElement('div');
            row.className = 'freeplay-row';
            const isSelected = item.offset === 0;
            row.classList.toggle('selected', isSelected);

            const dist = Math.abs(item.offset);
            row.style.opacity = isSelected ? '1' : dist === 1 ? '0.68' : '0.35';
            row.style.transform = isSelected ? 'scale(1.06)' : `scale(${Math.max(0.86, 1 - dist * 0.06)})`;

            const rowSp = await AlphabetRenderer.createTextSprite(song.title.toUpperCase(), {
                style: 'bold',
                scale: 0.88,
                letterSpacing: 4
            });
            if (version !== buildVersion) {
                rowSp.destroy();
                return;
            }
            sprites.push(rowSp);
            row.appendChild(rowSp.element);
            songListEl.appendChild(row);
            rowElements.push(row);
        }
    }

    async function rebuildTopSongInfo(version) {
        const currentSong = songsList[selectedSongIndex];
        if (!currentSong) return;

        songTitleBox.innerHTML = '';
        const titleSp = await AlphabetRenderer.createTextSprite(currentSong.title.toUpperCase(), {
            style: 'bold',
            scale: 0.72,
            letterSpacing: 3
        });
        if (version !== buildVersion) {
            titleSp.destroy();
            return;
        }
        sprites.push(titleSp);
        songTitleBox.appendChild(titleSp.element);

        startPreviewAudio(currentSong);
    }

    async function buildUI() {
        const version = ++buildVersion;
        clearSprites();

        songTitleBox.innerHTML = '';
        songListEl.innerHTML = '';
        modsCountBox.innerHTML = '';
        hintBox.innerHTML = '';

        await AlphabetRenderer.loadDictionaries(false);
        await loadSongs();
        if (version !== buildVersion) return;

        updateDifficultyVisual();
        await rebuildTopSongInfo(version);
        if (version !== buildVersion) return;

        await rebuildSongRows(version);
        if (version !== buildVersion) return;

        const modsSp = await AlphabetRenderer.createLocalizedSprite(
            'freeplay.mods_loaded',
            'MODS LOADED: 0',
            { style: 'capital', scale: 0.52, letterSpacing: 2 }
        );
        if (version !== buildVersion) {
            modsSp.destroy();
            return;
        }
        sprites.push(modsSp);
        modsCountBox.appendChild(modsSp.element);

        const hintSp = await AlphabetRenderer.createLocalizedSprite(
            'freeplay.hint',
            'LEFT/RIGHT DIFFICULTY   ENTER PLAY   ESC BACK',
            { style: 'capital', scale: 0.48, letterSpacing: 2 }
        );
        if (version !== buildVersion) {
            hintSp.destroy();
            return;
        }
        sprites.push(hintSp);
        hintBox.appendChild(hintSp.element);
    }

    AlphabetRenderer.onLanguageChange(() => {
        if (isOpen && !launchingGameplay) buildUI();
    });

    async function open(onClose) {
        if (isOpen) return;
        isOpen = true;
        launchingGameplay = false;
        onCloseCallback = typeof onClose === 'function' ? onClose : null;

        overlay.classList.remove('hidden');
        await buildUI();
    }

    function close() {
        if (!isOpen) return;
        isOpen = false;
        launchingGameplay = false;
        buildVersion++;
        stopPreviewAudio();
        clearSprites();
        songTitleBox.replaceChildren();
        songListEl.replaceChildren();
        modsCountBox.replaceChildren();
        hintBox.replaceChildren();
        overlay.classList.add('hidden');
        SoundManager.playSFX(cancelSound);

        if (onCloseCallback) {
            const cb = onCloseCallback;
            onCloseCallback = null;
            cb();
        }
    }

    async function launchSelectedSong() {
        const song = songsList[selectedSongIndex];
        const diff = DIFFICULTIES[selectedDiffIndex] || DIFFICULTIES[1];
        if (!song || launchingGameplay) return;

        launchingGameplay = true;
        buildVersion++;
        stopPreviewAudio();
        clearSprites();
        overlay.classList.add('hidden');
        SoundManager.playSFX(confirmSound);

        if (typeof GameplayScreen !== 'undefined' && GameplayScreen.open) {
            await GameplayScreen.open(song, diff.id, async () => {
                launchingGameplay = false;
                if (isOpen) {
                    overlay.classList.remove('hidden');
                    await buildUI();
                }
            });
        } else {
            launchingGameplay = false;
            overlay.classList.remove('hidden');
            await buildUI();
        }
    }

    async function changeSong(delta) {
        if (!songsList.length) return;
        selectedSongIndex = (selectedSongIndex + delta + songsList.length) % songsList.length;
        SoundManager.playSFX(scrollSound);

        const version = ++buildVersion;
        clearSprites();
        await rebuildTopSongInfo(version);
        if (version !== buildVersion) return;
        await rebuildSongRows(version);
    }

    function changeDifficulty(delta) {
        selectedDiffIndex = (selectedDiffIndex + delta + DIFFICULTIES.length) % DIFFICULTIES.length;
        SoundManager.playSFX(scrollSound);
        updateDifficultyVisual();
    }

    async function handleKeyDown(e) {
        if (!isOpen || launchingGameplay) return;
        if (typeof GameplayScreen !== 'undefined' && GameplayScreen.isOpen && GameplayScreen.isOpen()) return;

        const key = e.key.toLowerCase();

        if (key === 'w' || key === 'ц' || e.code === 'KeyW' || e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            await changeSong(-1);
        } else if (key === 's' || key === 'і' || e.code === 'KeyS' || e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            await changeSong(1);
        } else if (key === 'a' || key === 'ф' || e.code === 'KeyA' || e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopPropagation();
            changeDifficulty(-1);
        } else if (key === 'd' || key === 'в' || e.code === 'KeyD' || e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            changeDifficulty(1);
        } else if (e.key === 'Enter' || e.key === ' ' || SettingsMenu.isActionPressed('accept', e)) {
            e.preventDefault();
            e.stopPropagation();
            await launchSelectedSong();
        } else if (e.key === 'Escape' || e.key === 'Backspace' || SettingsMenu.isActionPressed('back', e)) {
            e.preventDefault();
            e.stopPropagation();
            close();
        }
    }

    document.addEventListener('keydown', handleKeyDown, true);

    return {
        open,
        close,
        isOpen: () => isOpen
    };
})();
