const PauseMenu = (() => {
    let isOpen = false;
    let selectedIndex = 0;
    let busy = false;
    let buildVersion = 0;
    let handlers = {
        onResume: null,
        onRestart: null,
        onExit: null
    };

    const sprites = [];
    const rowEls = [];

    const scrollSound = new Audio('sounds/scrollMenu.ogg');
    const confirmSound = new Audio('sounds/confirmMenu.ogg');
    const cancelSound = new Audio('sounds/cancelMenu.ogg');

    const box = document.createElement('div');
    box.id = 'pause-overlay';
    box.className = 'hidden';

    const titleBox = document.createElement('div');
    titleBox.id = 'pause-title';

    const listEl = document.createElement('div');
    listEl.id = 'pause-list';

    const hintBox = document.createElement('div');
    hintBox.id = 'pause-hint';

    box.appendChild(titleBox);
    box.appendChild(listEl);
    box.appendChild(hintBox);

    function ensureMounted() {
        const parent = document.getElementById('gameplay-overlay') || document.body;
        if (box.parentElement !== parent) {
            parent.appendChild(box);
        }
    }

    function clearSprites() {
        sprites.forEach((sp) => {
            if (sp && sp.destroy) sp.destroy();
        });
        sprites.length = 0;
        rowEls.length = 0;
    }

    function updateVisual() {
        rowEls.forEach((el, idx) => {
            el.classList.toggle('selected', idx === selectedIndex);
            el.style.opacity = idx === selectedIndex ? '1' : '0.55';
        });
    }

    async function rebuildUI() {
        const ver = ++buildVersion;
        clearSprites();
        titleBox.innerHTML = '';
        listEl.innerHTML = '';
        hintBox.innerHTML = '';

        if (typeof AlphabetRenderer !== 'undefined') {
            await AlphabetRenderer.loadDictionaries(false);
        }
        if (!isOpen || ver !== buildVersion) return;

        const titleSp = await AlphabetRenderer.createLocalizedSprite(
            'pause.title',
            'PAUSED',
            { style: 'bold', scale: 1.0, letterSpacing: 4 }
        );
        if (!isOpen || ver !== buildVersion) {
            if (titleSp && titleSp.destroy) titleSp.destroy();
            return;
        }
        sprites.push(titleSp);
        titleBox.appendChild(titleSp.element);

        const items = [
            { id: 'resume', key: 'pause.resume', fallback: 'RESUME' },
            { id: 'restart', key: 'pause.restart', fallback: 'RESTART' },
            { id: 'exit', key: 'pause.exit', fallback: 'EXIT TO FREEPLAY' }
        ];

        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            const row = document.createElement('div');
            row.className = 'pause-row';
            row.dataset.action = item.id;

            const sp = await AlphabetRenderer.createLocalizedSprite(
                item.key,
                item.fallback,
                { style: 'bold', scale: 0.78, letterSpacing: 3 }
            );
            if (!isOpen || ver !== buildVersion) {
                if (sp && sp.destroy) sp.destroy();
                return;
            }
            sprites.push(sp);
            row.appendChild(sp.element);
            listEl.appendChild(row);
            rowEls.push(row);
        }

        const hintSp = await AlphabetRenderer.createLocalizedSprite(
            'pause.hint',
            'W/S OR UP/DOWN   ENTER SELECT',
            { style: 'capital', scale: 0.5, letterSpacing: 2 }
        );
        if (!isOpen || ver !== buildVersion) {
            if (hintSp && hintSp.destroy) hintSp.destroy();
            return;
        }
        sprites.push(hintSp);
        hintBox.appendChild(hintSp.element);

        updateVisual();
    }

    async function selectAction(actionId) {
        if (busy || !isOpen) return;
        busy = true;
        try {
            if (actionId === 'resume') {
                // Без звуку при продовженні пісні
                await hide();
                if (handlers.onResume) await handlers.onResume();
            } else if (actionId === 'restart') {
                if (typeof SoundManager !== 'undefined') SoundManager.playSFX(confirmSound);
                await hide();
                if (handlers.onRestart) await handlers.onRestart();
            } else if (actionId === 'exit') {
                if (typeof SoundManager !== 'undefined') SoundManager.playSFX(cancelSound);
                await hide();
                if (handlers.onExit) await handlers.onExit();
            }
        } finally {
            busy = false;
        }
    }

    async function show(callbacks = {}) {
        ensureMounted();
        handlers = {
            onResume: callbacks.onResume || null,
            onRestart: callbacks.onRestart || null,
            onExit: callbacks.onExit || null
        };
        selectedIndex = 0;
        isOpen = true;
        box.classList.remove('hidden');
        await rebuildUI();
    }

    async function hide() {
        buildVersion++;
        isOpen = false;
        box.classList.add('hidden');
        clearSprites();
        titleBox.replaceChildren();
        listEl.replaceChildren();
        hintBox.replaceChildren();
    }

    async function handleKeyDown(e) {
        if (!isOpen) return false;
        e.preventDefault();
        e.stopPropagation();

        if (busy) return true;

        const key = (e.key || '').toLowerCase();
        if (key === 'w' || key === 'ц' || e.code === 'KeyW' || e.key === 'ArrowUp') {
            if (rowEls.length > 0) {
                selectedIndex = (selectedIndex - 1 + rowEls.length) % rowEls.length;
                if (typeof SoundManager !== 'undefined') SoundManager.playSFX(scrollSound);
                updateVisual();
            }
        } else if (key === 's' || key === 'і' || e.code === 'KeyS' || e.key === 'ArrowDown') {
            if (rowEls.length > 0) {
                selectedIndex = (selectedIndex + 1) % rowEls.length;
                if (typeof SoundManager !== 'undefined') SoundManager.playSFX(scrollSound);
                updateVisual();
            }
        } else if (e.key === 'Enter' || e.key === ' ' || SettingsMenu.isActionPressed('accept', e)) {
            const chosen = rowEls[selectedIndex];
            const actionId = chosen ? chosen.dataset.action : 'resume';
            await selectAction(actionId);
        } else if (e.key === 'Escape' || e.key === 'Backspace' || SettingsMenu.isActionPressed('back', e) || key === 'p' || key === 'з') {
            // Без звуку при продовженні пісні
            await selectAction('resume');
        }
        return true;
    }

    return {
        show,
        hide,
        handleKeyDown,
        isOpen: () => isOpen
    };
})();
