const ModsMenu = (() => {
    let isOpen = false;
    let onCloseCallback = null;
    let buildVersion = 0;
    const sprites = [];

    const cancelSound = new Audio('sounds/cancelMenu.ogg');

    const overlay = document.createElement('div');
    overlay.id = 'mods-overlay';
    overlay.className = 'hidden';

    const titleBox = document.createElement('div');
    titleBox.id = 'mods-title';

    const statusBox = document.createElement('div');
    statusBox.id = 'mods-status';

    const hintBox = document.createElement('div');
    hintBox.id = 'mods-hint';

    overlay.appendChild(titleBox);
    overlay.appendChild(statusBox);
    overlay.appendChild(hintBox);
    document.body.appendChild(overlay);

    function clearSprites() {
        sprites.forEach((sp) => {
            if (sp && sp.destroy) sp.destroy();
        });
        sprites.length = 0;
    }

    async function buildUI() {
        const version = ++buildVersion;
        clearSprites();

        titleBox.innerHTML = '';
        statusBox.innerHTML = '';
        hintBox.innerHTML = '';

        await AlphabetRenderer.loadDictionaries(false);
        if (version !== buildVersion) return;

        const titleSp = await AlphabetRenderer.createLocalizedSprite(
            'mods.title',
            'MODS',
            { style: 'bold', scale: 1.05, letterSpacing: 4 }
        );
        if (version !== buildVersion) {
            titleSp.destroy();
            return;
        }
        sprites.push(titleSp);
        titleBox.appendChild(titleSp.element);

        const statusSp = await AlphabetRenderer.createLocalizedSprite(
            'mods.status',
            'COMING SOON  NOT WORKING YET',
            { style: 'capital', scale: 0.78, letterSpacing: 3 }
        );
        if (version !== buildVersion) {
            statusSp.destroy();
            return;
        }
        sprites.push(statusSp);
        statusBox.appendChild(statusSp.element);

        const hintSp = await AlphabetRenderer.createLocalizedSprite(
            'mods.hint',
            'ESC OR BACKSPACE TO GO BACK',
            { style: 'capital', scale: 0.52, letterSpacing: 2 }
        );
        if (version !== buildVersion) {
            hintSp.destroy();
            return;
        }
        sprites.push(hintSp);
        hintBox.appendChild(hintSp.element);
    }

    async function open(onClose) {
        if (isOpen) return;
        isOpen = true;
        onCloseCallback = typeof onClose === 'function' ? onClose : null;

        overlay.classList.remove('hidden');
        await buildUI();
    }

    function close() {
        if (!isOpen) return;
        isOpen = false;
        buildVersion++;
        clearSprites();
        titleBox.replaceChildren();
        statusBox.replaceChildren();
        hintBox.replaceChildren();
        overlay.classList.add('hidden');
        SoundManager.playSFX(cancelSound);

        if (onCloseCallback) {
            const cb = onCloseCallback;
            onCloseCallback = null;
            cb();
        }
    }

    document.addEventListener('keydown', (e) => {
        if (!isOpen) return;

        if (e.key === 'Escape' || e.key === 'Backspace' || SettingsMenu.isActionPressed('back', e)) {
            e.preventDefault();
            e.stopPropagation();
            close();
        }
    }, true);

    return {
        open,
        close,
        isOpen: () => isOpen
    };
})();
