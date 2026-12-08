/* --- SOUND EFFECTS --- */
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playSound(freq, type, duration) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
}

/* --- GAME LOGIC --- */
const SYMBOLS = [
    { id: 'jackpot', char: '💎', value: 100, weight: 2 },
    { id: 'seven', char: '7️⃣', value: 50, weight: 5 },
    { id: 'star', char: '⭐', value: 20, weight: 10 },
    { id: 'bell', char: '🔔', value: 10, weight: 15 },
    { id: 'cherry', char: '🍒', value: 5, weight: 25 },
    { id: 'lemon', char: '🍋', value: 2, weight: 43 },
];

let balance = 5000;
let bet = 10;
let isSpinning = false;
let turboMode = false;
let autoSpin = false;
let currentReels = [[], [], []];

const displayBalance = document.getElementById('balance');
const displayBet = document.getElementById('bet-display');
const displayWin = document.getElementById('win-display');
const spinBtn = document.getElementById('spin-btn');

function getRandomSymbol() {
    const totalWeight = SYMBOLS.reduce((acc, s) => acc + s.weight, 0);
    let random = Math.random() * totalWeight;
    for (const s of SYMBOLS) {
        if (random < s.weight) return s;
        random -= s.weight;
    }
    return SYMBOLS[SYMBOLS.length - 1];
}

function initGame() {
    for (let i = 0; i < 3; i++) {
        currentReels[i] = [getRandomSymbol(), getRandomSymbol(), getRandomSymbol()];
        renderReel(i);
    }
}

function renderReel(reelIdx) {
    const reelEl = document.getElementById(`reel-${reelIdx}`);
    reelEl.innerHTML = currentReels[reelIdx].map(sym => `
        <div class="symbol">${sym.char}</div>
    `).join('');
}

function changeBet(val) {
    if (isSpinning) return;
    bet = Math.max(10, Math.min(balance, bet + val));
    displayBet.innerText = `$${bet}`;
    playSound(300, 'sine', 0.1);
}

async function handleSpin() {
    if (isSpinning || balance < bet) {
        if (autoSpin) toggleAuto();
        return;
    }

    isSpinning = true;
    balance -= bet;
    updateUI();

    displayWin.style.opacity = '0';
    document.querySelectorAll('.symbol').forEach(s => s.classList.remove('winning-symbol'));
    document.getElementById('slot-reels').classList.add('spinning');

    const spinDuration = turboMode ? 300 : 1000;
    const delays = turboMode ? [0, 40, 80] : [0, 200, 400];

    const spinPromises = delays.map((delay, i) => {
        return new Promise(resolve => {
            setTimeout(() => {
                const interval = setInterval(() => {
                    currentReels[i] = [getRandomSymbol(), getRandomSymbol(), getRandomSymbol()];
                    renderReel(i);
                    playSound(120 + (i * 40), 'square', 0.04);
                }, 70);

                setTimeout(() => {
                    clearInterval(interval);
                    currentReels[i] = [getRandomSymbol(), getRandomSymbol(), getRandomSymbol()];
                    renderReel(i);
                    playSound(250, 'sine', 0.15);
                    resolve();
                }, spinDuration);
            }, delay);
        });
    });

    await Promise.all(spinPromises);
    document.getElementById('slot-reels').classList.remove('spinning');
    checkWins();
}

function checkWins() {
    let winTotal = 0;
    const winningIndices = [];

    for (let r = 0; r < 3; r++) {
        if (currentReels[0][r].id === currentReels[1][r].id && currentReels[1][r].id === currentReels[2][r].id) {
            winTotal += currentReels[0][r].value * bet;
            winningIndices.push({ reel: 0, row: r }, { reel: 1, row: r }, { reel: 2, row: r });
        }
    }
    if (currentReels[0][0].id === currentReels[1][1].id && currentReels[1][1].id === currentReels[2][2].id) {
        winTotal += currentReels[1][1].value * bet;
        winningIndices.push({ reel: 0, row: 0 }, { reel: 1, row: 1 }, { reel: 2, row: 2 });
    }
    if (currentReels[0][2].id === currentReels[1][1].id && currentReels[1][1].id === currentReels[2][0].id) {
        winTotal += currentReels[1][1].value * bet;
        winningIndices.push({ reel: 0, row: 2 }, { reel: 1, row: 1 }, { reel: 2, row: 0 });
    }

    if (winTotal > 0) {
        balance += winTotal;
        displayWin.innerText = `WIN +$${winTotal.toLocaleString()}`;
        displayWin.style.opacity = '1';
        playSound(600, 'triangle', 0.4);

        winningIndices.forEach(pos => {
            const reelEl = document.getElementById(`reel-${pos.reel}`);
            if (reelEl && reelEl.children[pos.row]) reelEl.children[pos.row].classList.add('winning-symbol');
        });
    }

    isSpinning = false;
    updateUI();

    if (autoSpin && balance >= bet) {
        setTimeout(handleSpin, 800);
    }
}

function updateUI() {
    displayBalance.innerText = `$${balance.toLocaleString()}`;
    spinBtn.disabled = isSpinning || balance < bet;
    spinBtn.style.opacity = (isSpinning || balance < bet) ? '0.4' : '1';
}

function toggleTurbo() {
    turboMode = !turboMode;
    document.getElementById('turbo-btn').classList.toggle('toggle-active');
    playSound(400, 'sine', 0.1);
}

function toggleAuto() {
    autoSpin = !autoSpin;
    document.getElementById('auto-btn').classList.toggle('toggle-active');
    playSound(400, 'sine', 0.1);
    if (autoSpin && !isSpinning) handleSpin();
}

/* --- HUB DATA & RENDER --- */
let spokeData = [];

const FILTER_THEMES = {
    ai: { type: 'circle', color: '#FFB703' },
    data_dynamic: { type: 'triangle', color: '#1D3557' },
    data_static: { type: 'square', color: '#E63946' }
};

async function fetchData() {
    try {
        const response = await fetch('spoke.json');
        spokeData = await response.json();
        renderCards();
    } catch (error) {
        console.error('Error loading spoke data:', error);
    }
}

function renderCards(filter = 'all') {
    const grid = document.getElementById('card-grid');
    grid.innerHTML = '';
    const filteredData = filter === 'all' ? spokeData : spokeData.filter(item => item.filter === filter);

    filteredData.forEach((item, index) => {
        const card = document.createElement('div');
        card.className = 'bauhaus-card bauhaus-border h-full flex flex-col bg-white group';

        const theme = FILTER_THEMES[item.filter] || { type: 'square', color: '#111111' };
        const shapeType = item.type || theme.type;
        const shapeColor = item.color || theme.color;

        let shapeHtml = '';
        const shapeSize = 'w-7 h-7 sm:w-8 h-8';
        if (shapeType === 'circle') shapeHtml = `<div class="${shapeSize} rounded-full circle bauhaus-border" style="background-color: ${shapeColor}"></div>`;
        else if (shapeType === 'square') shapeHtml = `<div class="${shapeSize} square" style="background-color: ${shapeColor}"></div>`;
        else shapeHtml = `<div class="w-0 h-0 border-l-[14px] border-l-transparent border-r-[14px] border-r-transparent border-b-[24px]" style="border-bottom-color: ${shapeColor}"></div>`;

        card.innerHTML = `
            <div class="aspect-square w-full bauhaus-border border-t-0 border-l-0 border-r-0 bg-[#F5F5F5] relative overflow-hidden">
                ${item.image ? `<img src="${item.image}" class="absolute inset-0 w-full h-full object-cover grayscale opacity-80 group-hover:grayscale-0 group-hover:opacity-100 transition-all duration-500" alt="${item.title}">` : ''}
                <div class="absolute inset-0 thumb-grid"></div>
                <div class="absolute top-4 left-4 font-black text-[8px] bg-white px-1 py-0.5 border border-black z-10 uppercase tracking-tighter">0${index + 1} // ${item.repo}</div>
            </div>
            <div class="p-6 sm:p-8 flex flex-col flex-grow">
                <h3 class="text-lg sm:text-[16px] font-black mb-3 leading-[1.1] tracking-tighter">${item.title}</h3>
                <p class="text-[11px] mb-8 flex-grow leading-relaxed font-medium opacity-60">${item.description}</p>
                <div class="mt-auto pt-6 border-t-[2px] border-black border-opacity-10 flex items-center justify-between">
                    <a href="${item.url}" target="_blank" class="inline-flex items-center gap-2 group text-[10px] font-black uppercase tracking-widest hover:text-[var(--bauhaus-red)] transition-colors">
                        > VIEW PROJECT 
                    </a>
                    <div class="flex-shrink-0">${shapeHtml}</div>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
}

// Event Listeners for Filters
document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const category = btn.dataset.category;
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        // Sync mobile dropdown
        document.getElementById('mobile-filter').value = category;

        renderCards(category);
        playSound(300, 'sine', 0.05);
    });
});

document.getElementById('mobile-filter').addEventListener('change', (e) => {
    const category = e.target.value;

    // Sync desktop buttons
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.category === category);
    });

    renderCards(category);
    playSound(300, 'sine', 0.05);
});

function toggleTheme() {
    const isDark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    playSound(isDark ? 400 : 500, 'sine', 0.05);
}

window.onload = () => {
    initGame();
    fetchData();
};
