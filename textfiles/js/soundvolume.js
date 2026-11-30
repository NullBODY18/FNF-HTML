const SoundManager = (() => {
    let volume = 0.7;
    let isMuted = false;
    try {
        const storedVol = localStorage.getItem('fnf_volume');
        const savedVol = storedVol === null ? NaN : Number(storedVol);
        if (Number.isFinite(savedVol)) volume = Math.max(0, Math.min(1, savedVol));
        isMuted = localStorage.getItem('fnf_muted') === 'true';
    } catch (_) {}

    let hideTimeout = null;
    const registeredAudios = new Set();
    const audioMultipliers = new WeakMap();
    const beepSound = new Audio('sounds/scrollMenu.ogg');

    const tray = document.createElement('div');
    tray.id = 'sound-tray';
    const barsContainer = document.createElement('div');
    barsContainer.id = 'sound-tray-bars';
    const bars = [];
    for (let i = 1; i <= 10; i++) {
        const bar = document.createElement('div');
        bar.className = 'volume-bar';
        bar.style.height = `${i * 2 + 2}px`;
        barsContainer.appendChild(bar);
        bars.push(bar);
    }
    const label = document.createElement('div');
    label.id = 'sound-tray-label';
    label.textContent = 'VOLUME';
    tray.append(barsContainer, label);
    document.body.appendChild(tray);

    function getEffectiveVolume() {
        return isMuted ? 0 : Math.round(volume * 10) / 10;
    }

    function register(audioObj, baseMultiplier = 1) {
        if (!audioObj) return audioObj;
        const multiplier = Number.isFinite(baseMultiplier) ? baseMultiplier : 1;
        audioMultipliers.set(audioObj, multiplier);
        registeredAudios.add(audioObj);
        audioObj.volume = getEffectiveVolume() * multiplier;
        return audioObj;
    }

    function unregister(audioObj) {
        if (!audioObj) return;
        registeredAudios.delete(audioObj);
        try {
            audioObj.pause();
            audioObj.removeAttribute('src');
            audioObj.load();
        } catch (_) {}
    }

    function playSFX(audioObj, baseMultiplier = 1) {
        if (!audioObj) return;
        const clone = audioObj.cloneNode();
        clone.volume = getEffectiveVolume() * baseMultiplier;
        const dispose = () => {
            clone.removeEventListener('ended', dispose);
            clone.removeEventListener('error', dispose);
            try {
                clone.pause();
                clone.removeAttribute('src');
                clone.load();
            } catch (_) {}
        };
        clone.addEventListener('ended', dispose, { once: true });
        clone.addEventListener('error', dispose, { once: true });
        clone.play().catch(dispose);
    }

    function updateAll() {
        const effective = getEffectiveVolume();
        const activeBarsCount = Math.round(effective * 10);
        registeredAudios.forEach((audio) => {
            audio.volume = effective * (audioMultipliers.get(audio) ?? 1);
        });
        bars.forEach((bar, idx) => bar.classList.toggle('active', idx < activeBarsCount));
        label.textContent = isMuted || activeBarsCount === 0 ? 'VOLUME MUTE' : `VOLUME ${activeBarsCount * 10}%`;
        try {
            localStorage.setItem('fnf_volume', volume.toFixed(1));
            localStorage.setItem('fnf_muted', String(isMuted));
        } catch (_) {}
    }

    function playVolumeBeep() {
        const clone = beepSound.cloneNode();
        clone.volume = getEffectiveVolume() * 0.6;
        const cleanup = () => {
            clone.removeEventListener('ended', cleanup);
            try { clone.pause(); clone.removeAttribute('src'); clone.load(); } catch (_) {}
        };
        clone.addEventListener('ended', cleanup, { once: true });
        clone.play().catch(cleanup);
    }

    function showTray() {
        updateAll();
        tray.classList.add('visible');
        playVolumeBeep();
        clearTimeout(hideTimeout);
        hideTimeout = setTimeout(() => tray.classList.remove('visible'), 1500);
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === '+' || e.key === '=') {
            isMuted = false;
            volume = Math.min(1, Math.round((volume + 0.1) * 10) / 10);
            showTray();
        } else if (e.key === '-' || e.key === '_') {
            isMuted = false;
            volume = Math.max(0, Math.round((volume - 0.1) * 10) / 10);
            showTray();
        } else if (e.key === '0') {
            isMuted = !isMuted;
            showTray();
        }
    });

    updateAll();
    return { register, unregister, playSFX, getEffectiveVolume };
})();
