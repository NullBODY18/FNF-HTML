const bgLayer = document.getElementById('bg-layer');
const bgFlashLayer = document.getElementById('bg-flash-layer');
const menuContainer = document.querySelector('.menu-container');
const menuItems = document.querySelectorAll('.menu-item');

const FPS = 24;
const FRAME_TIME = 1000 / FPS;

const menuMusic = SoundManager.register(new Audio('music/freakyMenu.ogg'), 0.8);
menuMusic.loop = true;

const scrollSound = new Audio('sounds/scrollMenu.ogg');
const confirmSound = new Audio('sounds/confirmMenu.ogg');
const cancelSound = new Audio('sounds/cancelMenu.ogg');

let musicStarted = false;
let menuMusicWanted = false;
let menuMusicToken = 0;

function setMenuMusicPlaying(shouldPlay) {
    menuMusicWanted = shouldPlay;
    const token = ++menuMusicToken;
    if (!shouldPlay) {
        menuMusic.pause();
        return;
    }
    menuMusic.play().then(() => {
        if (token !== menuMusicToken && !menuMusicWanted) menuMusic.pause();
        else musicStarted = true;
    }).catch(() => {});
}

function tryStartMusic() {
    if (musicStarted || menuMusicWanted) return;
    setMenuMusicPlaying(true);
}

const buttonsConfig = [
    {
        id: 'freeplay',
        folder: 'images/mainmenu/freeplay',
        idlePrefix: 'freeplay idle',
        selectedPrefix: 'freeplay selected',
        element: document.getElementById('sprite-0'),
        localeKey: 'main.freeplay',
        idleFrames: [],
        selectedFrames: []
    },
    {
        id: 'options',
        folder: 'images/mainmenu/options',
        idlePrefix: 'options idle',
        selectedPrefix: 'options selected',
        element: document.getElementById('sprite-1'),
        localeKey: 'main.options',
        idleFrames: [],
        selectedFrames: []
    },
    {
        id: 'mods',
        folder: 'images/mainmenu/menu_mods',
        idlePrefix: 'mods basic',
        selectedPrefix: 'mods white',
        element: document.getElementById('sprite-2'),
        localeKey: 'main.mods',
        idleFrames: [],
        selectedFrames: []
    }
];

let currentIndex = 0;
let isConfirming = false;
let currentFrameTick = 0;
let languageBuildToken = 0;
const localizedMenuSprites = new Map();

async function loadAnimationSequence(folder, prefix) {
    const frames = [];
    let index = 0;

    while (true) {
        const frameNumber = String(index).padStart(4, '0');
        const path = `${folder}/${prefix}${frameNumber}.png`;

        const exists = await checkImageExists(path);
        if (!exists) break;

        frames.push(path);
        index++;
    }

    return frames;
}

function checkImageExists(url) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = url;
    });
}

async function refreshLanguage() {
    const token = ++languageBuildToken;
    const isUkrainian = AlphabetRenderer.getLanguage() === 'UKR';
    localizedMenuSprites.forEach((sprite) => { sprite.destroy(); sprite.element.remove(); });
    localizedMenuSprites.clear();
    if (!isUkrainian) {
        buttonsConfig.forEach((button) => { button.element.style.display = ''; });
        return;
    }
    for (const button of buttonsConfig) {
        button.element.style.display = 'none';
        const sprite = await AlphabetRenderer.createLocalizedSprite(
            button.localeKey,
            button.id === 'freeplay' ? 'FREEPLAY' : button.id === 'options' ? 'OPTIONS' : 'MODS',
            { style: 'bold', scale: 1.18, letterSpacing: 4 }
        );
        if (token !== languageBuildToken) {
            sprite.destroy();
            return;
        }
        sprite.element.classList.add('menu-locale-label');
        const parent = button.element.parentElement;
        parent.appendChild(sprite.element);
        localizedMenuSprites.set(button.id, sprite);
    }
}

AlphabetRenderer.onLanguageChange(() => refreshLanguage());

async function initSprites() {
    for (const btn of buttonsConfig) {
        btn.idleFrames = await loadAnimationSequence(btn.folder, btn.idlePrefix);
        btn.selectedFrames = await loadAnimationSequence(btn.folder, btn.selectedPrefix);
    }

    updateParallax();
    startAnimationLoop();
    refreshLanguage();
    tryStartMusic();
}

function startAnimationLoop() {
    setInterval(() => {
        buttonsConfig.forEach((btn, idx) => {
            const isSelected = (idx === currentIndex);
            const activeFrames = isSelected ? btn.selectedFrames : btn.idleFrames;

            if (activeFrames.length > 0) {
                const frameToShow = activeFrames[currentFrameTick % activeFrames.length];
                if (!btn.element.src.endsWith(encodeURI(frameToShow))) {
                    btn.element.src = frameToShow;
                }
            }
        });

        currentFrameTick++;
    }, FRAME_TIME);
}

function updateParallax() {
    const offset = (1 - currentIndex) * 25;
    bgLayer.style.transform = `translateY(${offset}px)`;
    bgFlashLayer.style.transform = `translateY(${offset}px)`;
}

function onActionConfirmed(actionId) {
    if (actionId === 'freeplay') {
        menuContainer.classList.add('hidden');
        setMenuMusicPlaying(false);
        FreeplayMenu.open(() => {
            menuContainer.classList.remove('hidden');
            if (musicStarted) setMenuMusicPlaying(true);
        });
    } else if (actionId === 'options') {
        menuContainer.classList.add('hidden');
        SettingsMenu.open(() => {
            menuContainer.classList.remove('hidden');
        });
    } else if (actionId === 'mods') {
        menuContainer.classList.add('hidden');
        ModsMenu.open(() => {
            menuContainer.classList.remove('hidden');
        });
    } else {
        console.log(`Підтверджено вибір: ${actionId}`);
    }
}

function triggerConfirmEffect() {
    if (isConfirming) return;
    isConfirming = true;

    SoundManager.playSFX(confirmSound);

    const selectedContainer = menuItems[currentIndex];
    selectedContainer.classList.add('selected-flicker');

    let isMagenta = false;
    let flashes = 0;
    const maxFlashes = 6;

    const flashInterval = setInterval(() => {
        isMagenta = !isMagenta;
        bgFlashLayer.style.opacity = isMagenta ? '1' : '0';
        flashes++;

        if (flashes >= maxFlashes) {
            clearInterval(flashInterval);
            bgFlashLayer.style.opacity = '0';
            selectedContainer.classList.remove('selected-flicker');
            isConfirming = false;

            onActionConfirmed(buttonsConfig[currentIndex].id);
        }
    }, 180);
}

document.addEventListener('pointerdown', tryStartMusic, { once: true });

document.addEventListener('keydown', (e) => {
    tryStartMusic();

    if (
        SettingsMenu.isOpen() ||
        ModsMenu.isOpen() ||
        FreeplayMenu.isOpen() ||
        (typeof GameplayScreen !== 'undefined' && GameplayScreen.isOpen && GameplayScreen.isOpen()) ||
        isConfirming
    ) return;

    const key = e.key.toLowerCase();

    if (key === 'w' || key === 'ц' || e.code === 'KeyW' || e.key === 'ArrowUp') {
        currentIndex = (currentIndex - 1 + buttonsConfig.length) % buttonsConfig.length;
        currentFrameTick = 0;
        SoundManager.playSFX(scrollSound);
        updateParallax();
    } 
    else if (key === 's' || key === 'і' || e.code === 'KeyS' || e.key === 'ArrowDown') {
        currentIndex = (currentIndex + 1) % buttonsConfig.length;
        currentFrameTick = 0;
        SoundManager.playSFX(scrollSound);
        updateParallax();
    } 
    else if (e.key === 'Enter' || e.key === ' ' || SettingsMenu.isActionPressed('accept', e)) {
        e.preventDefault();
        triggerConfirmEffect();
    }
    else if (e.key === 'Escape' || e.key === 'Backspace' || SettingsMenu.isActionPressed('back', e)) {
        SoundManager.playSFX(cancelSound);
    }
});

const MainMenu = { refreshLanguage };
initSprites();
