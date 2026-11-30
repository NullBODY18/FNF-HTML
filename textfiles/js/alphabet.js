const AlphabetRenderer = (() => {
    const SPRITES_DIR = 'images/ui/alphabet';
    const TEXTFILES_DIR = 'textfiles';
    const FPS = 24;
    const FRAME_MS = 1000 / FPS;
    const MAX_FRAMES_PER_CHAR = 4;
    const LANG_KEY = 'fnf_language_v1';

    const LANG_FILES = {
        ENG: `${TEXTFILES_DIR}/launguane-eng.json`,
        UKR: `${TEXTFILES_DIR}/launguane-ua.json`
    };

    const SPECIAL_MAP = {
        '#': 'hashtag',
        '$': 'dollarsign',
        '&': 'amp',
        '*': 'multiply x',
        "'": 'apostraphie',
        ',': 'comma',
        '.': 'period',
        '?': 'question mark',
        '!': 'exclamation point',
        '/': 'forward slash',
        ' ': null
    };

    const sequenceCache = new Map();
    const dictionaries = {
        ENG: {},
        UKR: {}
    };
    const langListeners = new Set();

    let currentLang = loadLanguage();
    document.documentElement.lang = currentLang === 'UKR' ? 'uk' : 'en';
    let dictsLoadedPromise = null;
    let globalTick = 0;
    const animatedSprites = new Set();

    setInterval(() => {
        globalTick++;
        animatedSprites.forEach(({ glyphEntries, scale }) => {
            glyphEntries.forEach((entry) => {
                if (entry.isSans || !entry.frames || !entry.frames.length) return;
                const frame = entry.frames[globalTick % entry.frames.length];
                if (entry.img.src !== frame.src) {
                    entry.img.src = frame.src;
                    if (frame.naturalHeight > 0) {
                        entry.img.style.height = `${frame.naturalHeight * scale}px`;
                        entry.img.style.width = 'auto';
                    }
                }
            });
        });
    }, FRAME_MS);

    function loadLanguage() {
        try {
            const saved = localStorage.getItem(LANG_KEY);
            return saved === 'UKR' ? 'UKR' : 'ENG';
        } catch (_) {
            return 'ENG';
        }
    }

    async function loadSingleJson(url) {
        try {
            const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) return {};
            const rawText = await res.text();
            if (!rawText || !rawText.trim()) return {};
            const parsed = JSON.parse(rawText);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (_) {
            return {};
        }
    }

    async function loadDictionaries(forceReload = false) {
        if (dictsLoadedPromise && !forceReload) {
            return dictsLoadedPromise;
        }

        dictsLoadedPromise = (async () => {
            const [engData, ukrData] = await Promise.all([
                loadSingleJson(LANG_FILES.ENG),
                loadSingleJson(LANG_FILES.UKR)
            ]);
            dictionaries.ENG = engData;
            dictionaries.UKR = ukrData;
            return dictionaries;
        })();

        return dictsLoadedPromise;
    }

    function getPhrase(key, fallbackText = '') {
        const dict = dictionaries[currentLang] || {};
        if (Object.prototype.hasOwnProperty.call(dict, key)) {
            const val = dict[key];
            if (typeof val === 'string' && val.trim().length > 0) {
                return val;
            }
        }
        return fallbackText;
    }

    async function setLanguage(lang) {
        currentLang = lang === 'UKR' ? 'UKR' : 'ENG';
        document.documentElement.lang = currentLang === 'UKR' ? 'uk' : 'en';
        try {
            localStorage.setItem(LANG_KEY, currentLang);
        } catch (_) {}

        await loadDictionaries(true);

        langListeners.forEach((cb) => {
            try {
                cb(currentLang);
            } catch (_) {}
        });
    }

    function getLanguage() {
        return currentLang;
    }

    function onLanguageChange(callback) {
        if (typeof callback !== 'function') return () => {};
        langListeners.add(callback);
        return () => langListeners.delete(callback);
    }

    function isCyrillicChar(ch) {
        return /[\u0400-\u04FF]/.test(ch);
    }

    function loadSingleImage(url) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = url;
        });
    }

    async function loadSequence(animName) {
        if (!animName) return [];
        if (sequenceCache.has(animName)) {
            return sequenceCache.get(animName);
        }

        const urls = [];
        for (let i = 0; i < MAX_FRAMES_PER_CHAR; i++) {
            const frameNum = String(i).padStart(4, '0');
            urls.push(`${SPRITES_DIR}/${animName}${frameNum}.png`);
        }

        const results = await Promise.all(urls.map(loadSingleImage));
        const frames = results.filter(Boolean);

        sequenceCache.set(animName, frames);
        return frames;
    }

    function getCandidateNames(ch, style = 'bold') {
        if (ch === ' ') return [];

        if (Object.prototype.hasOwnProperty.call(SPECIAL_MAP, ch)) {
            const mapped = SPECIAL_MAP[ch];
            return mapped ? [mapped] : [];
        }

        const isAlpha = (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z');
        if (!isAlpha) {
            return [ch];
        }

        const upper = ch.toUpperCase();
        const lower = ch.toLowerCase();

        if (style === 'bold') {
            return [`${upper} bold`, `${upper} capital`, `${lower} lowercase`];
        }
        if (style === 'capital') {
            return [`${upper} capital`, `${upper} bold`, `${lower} lowercase`];
        }
        return [`${lower} lowercase`, `${upper} capital`, `${upper} bold`];
    }

    function createSansGlyph(ch, style = 'bold', scale = 1) {
        const span = document.createElement('span');
        span.className = 'alphabet-sans-glyph';
        span.textContent = ch;
        span.style.display = 'inline-block';
        span.style.color = '#ffffff';
        span.style.fontFamily = 'sans-serif';
        span.style.fontWeight = style === 'bold' ? '900' : '700';
        span.style.fontSize = `${Math.round(44 * scale)}px`;
        span.style.lineHeight = '1';
        span.style.textShadow = '0 3px 0 #000000';
        return span;
    }

    async function resolveFramesForChar(ch, style = 'bold') {
        if (currentLang === 'UKR' && isCyrillicChar(ch)) {
            return null;
        }

        const candidates = getCandidateNames(ch, style);
        for (const name of candidates) {
            const frames = await loadSequence(name);
            if (frames.length > 0) {
                return frames;
            }
        }
        return [];
    }

    async function createTextSprite(text, options = {}) {
        await loadDictionaries(false);

        const {
            style = 'bold',
            scale = 1,
            letterSpacing = 6,
            spaceWidth = 26
        } = options;

        const container = document.createElement('div');
        container.className = 'alphabet-line';
        container.style.display = 'inline-flex';
        container.style.alignItems = 'flex-end';
        container.style.minHeight = `${Math.round(44 * scale)}px`;
        container.style.gap = `${letterSpacing * scale}px`;

        const glyphEntries = [];
        const animationTarget = { glyphEntries, scale };
        let renderToken = 0;
        let currentText = text;

        async function rebuild(nextText) {
            currentText = nextText;
            const token = ++renderToken;
            const chars = Array.from(nextText);

            const resolvedList = await Promise.all(
                chars.map((ch) =>
                    ch === ' '
                        ? Promise.resolve({ ch, frames: [] })
                        : resolveFramesForChar(ch, style).then((frames) => ({ ch, frames }))
                )
            );

            if (token !== renderToken) return;

            container.innerHTML = '';
            glyphEntries.length = 0;

            for (const item of resolvedList) {
                if (item.ch === ' ') {
                    const spacer = document.createElement('span');
                    spacer.style.display = 'inline-block';
                    spacer.style.width = `${spaceWidth * scale}px`;
                    spacer.style.height = '1px';
                    spacer.style.flexShrink = '0';
                    container.appendChild(spacer);
                    continue;
                }

                if (item.frames === null) {
                    const sansEl = createSansGlyph(item.ch, style, scale);
                    container.appendChild(sansEl);
                    glyphEntries.push({ el: sansEl, frames: null, isSans: true });
                    continue;
                }

                if (!item.frames || item.frames.length === 0) {
                    const fallback = document.createElement('span');
                    fallback.textContent = item.ch;
                    fallback.style.color = '#fff';
                    fallback.style.fontFamily = 'sans-serif';
                    fallback.style.fontSize = `${Math.round(36 * scale)}px`;
                    fallback.style.lineHeight = '1';
                    container.appendChild(fallback);
                    continue;
                }

                const img = document.createElement('img');
                img.draggable = false;
                img.alt = item.ch;
                img.style.display = 'block';
                img.style.flexShrink = '0';
                img.style.imageRendering = 'pixelated';

                const firstFrame = item.frames[0];
                img.src = firstFrame.src;
                if (firstFrame.naturalHeight > 0) {
                    img.style.height = `${firstFrame.naturalHeight * scale}px`;
                    img.style.width = 'auto';
                }

                container.appendChild(img);
                glyphEntries.push({ img, frames: item.frames, isSans: false });
            }
        }

        await rebuild(text);

        animatedSprites.add(animationTarget);

        return {
            element: container,
            setText: (newText) => rebuild(newText),
            refreshLang: () => rebuild(currentText),
            destroy: () => {
                renderToken++;
                animatedSprites.delete(animationTarget);
                container.remove();
            }
        };
    }

    async function createLocalizedSprite(key, fallbackText = '', options = {}) {
        await loadDictionaries(false);

        let currentKey = key;
        let currentFallback = fallbackText;
        const sprite = await createTextSprite(getPhrase(currentKey, currentFallback), options);

        const unsubscribe = onLanguageChange(async () => {
            await sprite.setText(getPhrase(currentKey, currentFallback));
        });

        return {
            element: sprite.element,
            setText: (newText) => sprite.setText(newText),
            setPhrase: async (newKey, newFallback = currentFallback) => {
                currentKey = newKey;
                currentFallback = newFallback;
                await sprite.setText(getPhrase(currentKey, currentFallback));
            },
            destroy: () => {
                unsubscribe();
                sprite.destroy();
            }
        };
    }

    loadDictionaries(false);

    return {
        createTextSprite,
        createLocalizedSprite,
        getPhrase,
        loadDictionaries,
        setLanguage,
        getLanguage,
        onLanguageChange
    };
})();
