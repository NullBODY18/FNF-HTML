const SoundManager = (() => {
    // Завантажуємо збережену гучність або ставимо 70% (0.7) за замовчуванням
    let savedVol = localStorage.getItem('fnf_volume');
    let volume = savedVol !== null ? parseFloat(savedVol) : 0.7;
    let isMuted = localStorage.getItem('fnf_muted') === 'true';

    let hideTimeout = null;
    const registeredAudios = []; // Усі звуки та музика з інших скриптів

    // Звук при зміні гучності (підхопиться автоматично, якщо додаси sounds/scrollMenu.ogg)
    const beepSound = new Audio('sounds/scrollMenu.ogg');

    // Створюємо HTML-елемент верхньої плашки гучності
    const tray = document.createElement('div');
    tray.id = 'sound-tray';

    const barsContainer = document.createElement('div');
    barsContainer.id = 'sound-tray-bars';

    const bars = [];
    for (let i = 1; i <= 10; i++) {
        const bar = document.createElement('div');
        bar.className = 'volume-bar';
        bar.style.height = `${i * 2 + 2}px`; // Сходинки як в FNF
        barsContainer.appendChild(bar);
        bars.push(bar);
    }

    const label = document.createElement('div');
    label.id = 'sound-tray-label';
    label.textContent = 'VOLUME';

    tray.appendChild(barsContainer);
    tray.appendChild(label);
    document.body.appendChild(tray);

    // Отримує реальну гучність від 0 до 1
    function getEffectiveVolume() {
        return isMuted ? 0 : Math.round(volume * 10) / 10;
    }

    // Реєструє будь-який Audio-об'єкт (музику чи ефект), щоб керувати його гучністю
    function register(audioObj, baseMultiplier = 1) {
        audioObj._baseMultiplier = baseMultiplier;
        audioObj.volume = getEffectiveVolume() * baseMultiplier;
        registeredAudios.push(audioObj);
        return audioObj;
    }

    // Програє короткий звуковий ефект з урахуванням поточної гучності
    function playSFX(audioObj, baseMultiplier = 1) {
        const clone = audioObj.cloneNode();
        clone.volume = getEffectiveVolume() * baseMultiplier;
        clone.play().catch(() => {});
    }

    // Оновлює гучність усіх звуків і вигляд смужок зверху
    function updateAll() {
        const effVol = getEffectiveVolume();
        const activeBarsCount = Math.round(effVol * 10);

        registeredAudios.forEach(audio => {
            audio.volume = effVol * (audio._baseMultiplier || 1);
        });

        bars.forEach((bar, idx) => {
            if (idx < activeBarsCount) {
                bar.classList.add('active');
            } else {
                bar.classList.remove('active');
            }
        });

        label.textContent = isMuted || activeBarsCount === 0 ? 'VOLUME MUTE' : `VOLUME ${activeBarsCount * 10}%`;

        localStorage.setItem('fnf_volume', volume.toFixed(1));
        localStorage.setItem('fnf_muted', isMuted);
    }

    // Показує плашку зверху на 1.5 секунди
    function showTray() {
        updateAll();
        tray.classList.add('visible');

        // Програємо сигнал зміни гучності, якщо файл існує
        const beepClone = beepSound.cloneNode();
        beepClone.volume = getEffectiveVolume() * 0.6;
        beepClone.play().catch(() => {});

        clearTimeout(hideTimeout);
        hideTimeout = setTimeout(() => {
            tray.classList.remove('visible');
        }, 1500);
    }

    // Слухаємо клавіші +, -, 0
    document.addEventListener('keydown', (e) => {
        if (e.key === '+' || e.key === '=') {
            isMuted = false;
            volume = Math.min(1, Math.round((volume + 0.1) * 10) / 10);
            showTray();
        } 
        else if (e.key === '-' || e.key === '_') {
            isMuted = false;
            volume = Math.max(0, Math.round((volume - 0.1) * 10) / 10);
            showTray();
        } 
        else if (e.key === '0') {
            isMuted = !isMuted;
            showTray();
        }
    });

    updateAll();

    return {
        register,
        playSFX,
        getEffectiveVolume
    };
})();