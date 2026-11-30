const SettingsMenu = (() => {
    const STORAGE_KEY = 'fnf_web_keybinds_v1';
    const OFFSET_STORAGE_KEY = 'fnf_web_offset_ms';

    const DEFAULT_BINDS = {
        left: 'A',
        down: 'S',
        up: 'W',
        right: 'D',
        accept: 'Enter',
        back: 'Escape'
    };

    const BIND_ITEMS = [
        { action: 'left', key: 'settings.bind.left', fallback: 'LEFT' },
        { action: 'down', key: 'settings.bind.down', fallback: 'DOWN' },
        { action: 'up', key: 'settings.bind.up', fallback: 'UP' },
        { action: 'right', key: 'settings.bind.right', fallback: 'RIGHT' },
        { action: 'accept', key: 'settings.bind.accept', fallback: 'ACCEPT' },
        { action: 'back', key: 'settings.bind.back', fallback: 'BACK' }
    ];

    let binds = loadBinds();
    let offsetMs = loadOffsetMs();
    let isOpen = false;
    let listeningAction = null;
    let selectedIndex = 0;
    let onCloseCallback = null;
    let buildVersion = 0;

    const sprites = [];
    const navEntries = [];
    let offsetValueSprite = null;
    let offsetValueBox = null;

    const scrollSound = new Audio('sounds/scrollMenu.ogg');
    const confirmSound = new Audio('sounds/confirmMenu.ogg');
    const cancelSound = new Audio('sounds/cancelMenu.ogg');

    const overlay = document.createElement('div');
    overlay.id = 'settings-overlay';
    overlay.className = 'hidden';

    const titleBox = document.createElement('div');
    titleBox.id = 'settings-title';

    const listContainer = document.createElement('div');
    listContainer.id = 'settings-list';

    const hintBox = document.createElement('div');
    hintBox.id = 'settings-hint';

    overlay.appendChild(titleBox);
    overlay.appendChild(listContainer);
    overlay.appendChild(hintBox);
    document.body.appendChild(overlay);

    function loadBinds() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return { ...DEFAULT_BINDS };
            const parsed = JSON.parse(raw);
            const result = { ...DEFAULT_BINDS };
            if (parsed && typeof parsed === 'object') {
                Object.keys(DEFAULT_BINDS).forEach((action) => {
                    if (typeof parsed[action] === 'string' && parsed[action]) result[action] = parsed[action];
                });
            }
            return result;
        } catch (_) {
            return { ...DEFAULT_BINDS };
        }
    }

    function saveBinds() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(binds));
        } catch (_) {}
    }

    function loadOffsetMs() {
        try {
            const raw = Number(localStorage.getItem(OFFSET_STORAGE_KEY) || 0);
            if (!Number.isFinite(raw)) return 0;
            return Math.max(-500, Math.min(500, Math.round(raw)));
        } catch (_) {
            return 0;
        }
    }

    function saveOffsetMs() {
        try {
            localStorage.setItem(OFFSET_STORAGE_KEY, String(offsetMs));
        } catch (_) {}
    }

    function formatKeyLabel(codeOrKey) {
        if (!codeOrKey) return 'NONE';
        if (codeOrKey === ' ') return 'SPACE';
        if (codeOrKey.length === 1) return codeOrKey.toUpperCase();
        return codeOrKey.replace(/^Key/, '').replace(/^Digit/, '').toUpperCase();
    }

    function formatOffsetText(val) {
        const sign = val > 0 ? '+' : '';
        return `${sign}${val} MS`;
    }

    function clearSprites() {
        sprites.forEach((sp) => {
            if (sp && sp.destroy) sp.destroy();
        });
        sprites.length = 0;
        navEntries.length = 0;
        offsetValueSprite = null;
        offsetValueBox = null;
    }

    function createSectionHeader(spriteObj) {
        const header = document.createElement('div');
        header.className = 'settings-section';

        const leftLine = document.createElement('span');
        leftLine.className = 'section-divider';

        const rightLine = document.createElement('span');
        rightLine.className = 'section-divider';

        header.appendChild(leftLine);
        header.appendChild(spriteObj.element);
        header.appendChild(rightLine);
        return header;
    }

    async function refreshOffsetSprite() {
        if (!offsetValueBox) return;
        const version = buildVersion;
        if (offsetValueSprite && offsetValueSprite.destroy) {
            const idx = sprites.indexOf(offsetValueSprite);
            if (idx !== -1) sprites.splice(idx, 1);
            offsetValueSprite.destroy();
            offsetValueSprite = null;
        }
        offsetValueBox.innerHTML = '';

        const sp = await AlphabetRenderer.createTextSprite(formatOffsetText(offsetMs), {
            style: 'bold',
            scale: 0.72,
            letterSpacing: 3
        });
        if (version !== buildVersion) {
            sp.destroy();
            return;
        }
        sprites.push(sp);
        offsetValueSprite = sp;
        offsetValueBox.appendChild(sp.element);
    }

    function getCurrentLangCode() {
        return typeof AlphabetRenderer !== 'undefined' && AlphabetRenderer.getLanguage
            ? AlphabetRenderer.getLanguage()
            : 'ENG';
    }

    async function applyLanguageSwitch(targetLang) {
        if (typeof AlphabetRenderer !== 'undefined' && AlphabetRenderer.setLanguage) {
            await AlphabetRenderer.setLanguage(targetLang);
        }
    }

    async function buildUI() {
        const version = ++buildVersion;
        clearSprites();
        titleBox.innerHTML = '';
        listContainer.innerHTML = '';
        hintBox.innerHTML = '';

        if (typeof AlphabetRenderer !== 'undefined' && typeof AlphabetRenderer.loadDictionaries === 'function') {
            await AlphabetRenderer.loadDictionaries(false);
        }
        if (version !== buildVersion) return;

        const titleSprite = await AlphabetRenderer.createLocalizedSprite(
            'settings.title',
            'OPTIONS',
            { style: 'bold', scale: 0.95, letterSpacing: 4 }
        );
        if (version !== buildVersion) {
            titleSprite.destroy();
            return;
        }
        sprites.push(titleSprite);
        titleBox.appendChild(titleSprite.element);

        const controlsHeaderSprite = await AlphabetRenderer.createLocalizedSprite(
            'settings.controls',
            'CONTROLS',
            { style: 'bold', scale: 0.65, letterSpacing: 3 }
        );
        if (version !== buildVersion) {
            controlsHeaderSprite.destroy();
            return;
        }
        sprites.push(controlsHeaderSprite);
        listContainer.appendChild(createSectionHeader(controlsHeaderSprite));

        for (let i = 0; i < BIND_ITEMS.length; i++) {
            const item = BIND_ITEMS[i];
            const row = document.createElement('div');
            row.className = 'bind-row';

            const labelSprite = await AlphabetRenderer.createLocalizedSprite(
                item.key,
                item.fallback,
                { style: 'bold', scale: 0.72, letterSpacing: 3 }
            );
            if (version !== buildVersion) {
                labelSprite.destroy();
                return;
            }
            sprites.push(labelSprite);

            const isListening = listeningAction === item.action;
            const valueText = isListening ? 'PRESS KEY' : formatKeyLabel(binds[item.action]);

            const valSprite = isListening
                ? await AlphabetRenderer.createLocalizedSprite(
                    'settings.press_key',
                    'PRESS KEY',
                    { style: 'bold', scale: 0.72, letterSpacing: 3 }
                )
                : await AlphabetRenderer.createTextSprite(valueText, {
                    style: 'bold',
                    scale: 0.72,
                    letterSpacing: 3
                });

            if (version !== buildVersion) {
                valSprite.destroy();
                return;
            }
            sprites.push(valSprite);

            row.appendChild(labelSprite.element);
            row.appendChild(valSprite.element);
            listContainer.appendChild(row);

            navEntries.push({ type: 'bind', action: item.action, rowEl: row });
        }

        const prefHeaderSprite = await AlphabetRenderer.createLocalizedSprite(
            'settings.preference',
            'PREFERENCE',
            { style: 'bold', scale: 0.65, letterSpacing: 3 }
        );
        if (version !== buildVersion) {
            prefHeaderSprite.destroy();
            return;
        }
        sprites.push(prefHeaderSprite);
        listContainer.appendChild(createSectionHeader(prefHeaderSprite));

        const offsetRow = document.createElement('div');
        offsetRow.className = 'bind-row';

        const offsetLabelSprite = await AlphabetRenderer.createLocalizedSprite(
            'settings.offset',
            'OFFSET',
            { style: 'bold', scale: 0.72, letterSpacing: 3 }
        );
        if (version !== buildVersion) {
            offsetLabelSprite.destroy();
            return;
        }
        sprites.push(offsetLabelSprite);

        offsetValueBox = document.createElement('div');
        offsetValueBox.className = 'offset-value-box';

        const initialOffsetSprite = await AlphabetRenderer.createTextSprite(formatOffsetText(offsetMs), {
            style: 'bold',
            scale: 0.72,
            letterSpacing: 3
        });
        if (version !== buildVersion) {
            initialOffsetSprite.destroy();
            return;
        }
        sprites.push(initialOffsetSprite);
        offsetValueSprite = initialOffsetSprite;
        offsetValueBox.appendChild(initialOffsetSprite.element);

        offsetRow.appendChild(offsetLabelSprite.element);
        offsetRow.appendChild(offsetValueBox);
        listContainer.appendChild(offsetRow);
        navEntries.push({ type: 'offset', rowEl: offsetRow });

        const langRow = document.createElement('div');
        langRow.className = 'bind-row';

        const langLabelSprite = await AlphabetRenderer.createLocalizedSprite(
            'settings.language',
            'LANGUAGE',
            { style: 'bold', scale: 0.72, letterSpacing: 3 }
        );
        if (version !== buildVersion) {
            langLabelSprite.destroy();
            return;
        }
        sprites.push(langLabelSprite);

        const currentLang = getCurrentLangCode();
        const langValSprite = await AlphabetRenderer.createTextSprite(
            currentLang === 'UKR' ? 'УКРАЇНСЬКА' : 'ENGLISH',
            { style: 'bold', scale: 0.72, letterSpacing: 3 }
        );
        if (version !== buildVersion) {
            langValSprite.destroy();
            return;
        }
        sprites.push(langValSprite);

        langRow.appendChild(langLabelSprite.element);
        langRow.appendChild(langValSprite.element);
        listContainer.appendChild(langRow);
        navEntries.push({ type: 'language', rowEl: langRow });

        const hintSprite = await AlphabetRenderer.createLocalizedSprite(
            listeningAction ? 'settings.listening_hint' : 'settings.hint',
            listeningAction
                ? 'PRESS ANY KEY   ESC CANCEL'
                : 'LEFT/RIGHT ADJUST   ENTER SELECT   ESC BACK',
            { style: 'capital', scale: 0.52, letterSpacing: 2 }
        );
        if (version !== buildVersion) {
            hintSprite.destroy();
            return;
        }
        sprites.push(hintSprite);
        hintBox.appendChild(hintSprite.element);

        updateSelectionVisual();
    }

    function updateSelectionVisual() {
        navEntries.forEach((entry, idx) => {
            const isSel = idx === selectedIndex;
            entry.rowEl.classList.toggle('selected', isSel);
            entry.rowEl.classList.toggle('listening', entry.type === 'bind' && listeningAction === entry.action);
            if (isSel) {
                entry.rowEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        });
    }

    async function adjustOffset(deltaMs) {
        offsetMs = Math.max(-500, Math.min(500, offsetMs + deltaMs));
        saveOffsetMs();
        SoundManager.playSFX(scrollSound);
        await refreshOffsetSprite();
    }

    async function toggleLanguage() {
        const nextLang = getCurrentLangCode() === 'UKR' ? 'ENG' : 'UKR';
        await applyLanguageSwitch(nextLang);
        SoundManager.playSFX(confirmSound);
        await buildUI();
    }

    async function open(onClose) {
        if (isOpen) return;
        isOpen = true;
        listeningAction = null;
        selectedIndex = 0;
        onCloseCallback = typeof onClose === 'function' ? onClose : null;

        overlay.classList.remove('hidden');
        await buildUI();
    }

    function close() {
        if (!isOpen) return;
        isOpen = false;
        listeningAction = null;
        buildVersion++;
        clearSprites();
        titleBox.replaceChildren();
        listContainer.replaceChildren();
        hintBox.replaceChildren();
        overlay.classList.add('hidden');
        SoundManager.playSFX(cancelSound);

        if (onCloseCallback) {
            const cb = onCloseCallback;
            onCloseCallback = null;
            cb();
        }
    }

    async function handleKeyDown(e) {
        if (!isOpen) return;

        e.preventDefault();
        e.stopPropagation();

        if (listeningAction) {
            if (e.key === 'Escape' || SettingsMenu.isActionPressed('back', e)) {
                listeningAction = null;
                SoundManager.playSFX(cancelSound);
                await buildUI();
                return;
            }

            const chosenKey = e.code || ((e.key && e.key.length === 1) ? e.key.toUpperCase() : e.key);
            binds[listeningAction] = chosenKey;
            saveBinds();
            listeningAction = null;
            SoundManager.playSFX(confirmSound);
            await buildUI();
            return;
        }

        const key = (e.key || '').toLowerCase();
        const currentEntry = navEntries[selectedIndex];

        if (key === 'w' || key === 'ц' || e.code === 'KeyW' || e.key === 'ArrowUp') {
            if (navEntries.length > 0) {
                selectedIndex = (selectedIndex - 1 + navEntries.length) % navEntries.length;
                SoundManager.playSFX(scrollSound);
                updateSelectionVisual();
            }
        } else if (key === 's' || key === 'і' || e.code === 'KeyS' || e.key === 'ArrowDown') {
            if (navEntries.length > 0) {
                selectedIndex = (selectedIndex + 1) % navEntries.length;
                SoundManager.playSFX(scrollSound);
                updateSelectionVisual();
            }
        } else if (key === 'a' || key === 'ф' || e.code === 'KeyA' || e.key === 'ArrowLeft') {
            if (currentEntry && currentEntry.type === 'offset') {
                const step = e.shiftKey ? 25 : 5;
                await adjustOffset(-step);
            } else if (currentEntry && currentEntry.type === 'language') {
                await toggleLanguage();
            }
        } else if (key === 'd' || key === 'в' || e.code === 'KeyD' || e.key === 'ArrowRight') {
            if (currentEntry && currentEntry.type === 'offset') {
                const step = e.shiftKey ? 25 : 5;
                await adjustOffset(step);
            } else if (currentEntry && currentEntry.type === 'language') {
                await toggleLanguage();
            }
        } else if (e.key === 'Enter' || e.key === ' ' || SettingsMenu.isActionPressed('accept', e)) {
            if (!currentEntry) return;
            if (currentEntry.type === 'bind') {
                listeningAction = currentEntry.action;
                SoundManager.playSFX(confirmSound);
                await buildUI();
            } else if (currentEntry.type === 'offset') {
                await adjustOffset(5);
            } else if (currentEntry.type === 'language') {
                await toggleLanguage();
            }
        } else if (e.key === 'Escape' || e.key === 'Backspace' || SettingsMenu.isActionPressed('back', e)) {
            close();
        }
    }

    document.addEventListener('keydown', handleKeyDown, true);

    function getBinds() {
        return { ...binds };
    }

    function getOffsetMs() {
        return offsetMs;
    }

    function isActionPressed(action, event) {
        const bound = binds[action];
        if (!bound) return false;
        if (event.code === bound) return true;
        if (event.key && event.key.length === 1 && event.key.toUpperCase() === bound.toUpperCase()) return true;
        // Legacy binds stored as characters remain layout-independent.
        if (bound.length === 1 && event.code === `Key${bound.toUpperCase()}`) return true;
        return false;
    }

    return {
        open,
        close,
        isOpen: () => isOpen,
        getBinds,
        getOffsetMs,
        isActionPressed
    };
})();
