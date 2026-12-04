
// =========================================================================
// REAL BATTERY STATUS API & CAMERA INDICATOR CONTROLLER
// =========================================================================
let activeExamCameraStream = null;
let batteryListenerAttached = false;
const API_URL = "https://bluebook-vmqh.onrender.com";
function apiEndpoint(path) {
    if (!API_URL) throw new Error('API_URL is not configured.');
    return `${API_URL}${path}`;
}

function updateAllBatteryDisplays(levelFraction) {
    const pct = Math.max(0, Math.min(100, Math.round(levelFraction * 100)));
    document.querySelectorAll('.real-battery-pct').forEach(el => {
        el.textContent = `${pct}%`;
    });
    document.querySelectorAll('.real-battery-fill').forEach(el => {
        const maxW = parseFloat(el.getAttribute('data-max-width') || '11');
        const fillW = Math.max(0.8, Math.round((pct / 100) * maxW * 100) / 100);
        el.setAttribute('width', String(fillW));
    });
}

async function initRealBatteryIndicator() {
    if (typeof navigator !== 'undefined' && typeof navigator.getBattery === 'function') {
        try {
            const battery = await navigator.getBattery();
            const syncBattery = () => {
                if (typeof battery.level === 'number' && !isNaN(battery.level)) {
                    updateAllBatteryDisplays(battery.level);
                }
            };
            syncBattery();
            if (!batteryListenerAttached) {
                batteryListenerAttached = true;
                battery.addEventListener('levelchange', syncBattery);
                battery.addEventListener('chargingchange', syncBattery);
            }
        } catch (err) {
            // Keep default fallback percentage if restricted by browser/iframe policy
        }
    }
}

initRealBatteryIndicator();

async function activateExamCameraIndicator() {
    try {
        if (activeExamCameraStream) {
            const tracks = activeExamCameraStream.getVideoTracks();
            if (tracks.length > 0 && tracks[0].readyState === 'live') {
                return;
            }
        }
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: false
            });
            activeExamCameraStream = stream;
            const videoEl = document.getElementById('bbHiddenCameraVideo');
            if (videoEl) {
                videoEl.srcObject = stream;
                videoEl.play().catch(() => { });
            }
        }
    } catch (err) {
        // Ignore if camera permission is declined or unavailable so the test still runs
    }
}

function stopExamCameraIndicator() {
    if (activeExamCameraStream) {
        activeExamCameraStream.getTracks().forEach(track => track.stop());
        activeExamCameraStream = null;
    }
    const videoEl = document.getElementById('bbHiddenCameraVideo');
    if (videoEl) {
        videoEl.srcObject = null;
    }
}

// Modal state & elements
const profileBtn = document.getElementById('profileBtn');
const editProfileModal = document.getElementById('editProfileModal');
const inputFullName = document.getElementById('inputFullName');
const inputTestCenter = document.getElementById('inputTestCenter');
const inputStreetAddress = document.getElementById('inputStreetAddress');
const inputCityCountry = document.getElementById('inputCityCountry');

const headerFullName = document.getElementById('headerFullName');
const welcomeFirstName = document.getElementById('welcomeFirstName');
const cardTestCenter = document.getElementById('cardTestCenter');
const cardStreetAddress = document.getElementById('cardStreetAddress');
const cardCityCountry = document.getElementById('cardCityCountry');
const savedToast = document.getElementById('savedToast');

let toastTimeout = null;

function closeProfileModal() {
    if (editProfileModal) editProfileModal.classList.remove('open');
}

// Close modal if clicking outside the box
if (editProfileModal) {
    editProfileModal.addEventListener('click', (e) => {
        if (e.target === editProfileModal) {
            closeProfileModal();
        }
    });
}

// Save Name and Test Center details
function saveProfileDetails(e) {
    e.preventDefault();
    const fullName = inputFullName.value.trim() || 'Shukhrat Jurakholov';
    const firstName = fullName.split(/\s+/)[0];
    const testCenter = inputTestCenter.value.trim() || 'ZAMIN XALQARO MAKTABI';
    const street = inputStreetAddress.value.trim() || 'YANGIHAYOT DISTRICT\nYANGIHAYOT MFY\n8-QURILISH HUDUDI DAHASI 71 -UY';
    const city = inputCityCountry.value.trim() || 'TASHKENT, UZ';

    headerFullName.textContent = fullName;
    welcomeFirstName.textContent = firstName;
    cardTestCenter.textContent = testCenter;
    cardStreetAddress.textContent = street;
    cardCityCountry.textContent = city;

    const confirmPersonalName = document.getElementById('confirmPersonalName');
    const examFooterUserName = document.getElementById('examFooterUserName');
    const breakFooterUserName = document.getElementById('breakFooterUserName');
    if (confirmPersonalName) confirmPersonalName.textContent = fullName;
    if (examFooterUserName) examFooterUserName.textContent = fullName;
    if (breakFooterUserName) breakFooterUserName.textContent = fullName;

    closeProfileModal();
    showToast('Name and test center saved on this device.');
}

function showToast(msg) {
    savedToast.textContent = msg;
    savedToast.classList.add('show');
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        savedToast.classList.remove('show');
    }, 3000);
}

const notificationEvents = new Set([
    'break_started',
    'break_ended',
    'module_started'
]);

function createIdempotencyKey() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function notificationDelay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function sendNotificationRequest(endpoint, payload) {
    const userId = getAuthenticatedUserId();
    if (userId === null) {
        showToast('Notification failed: you are not signed in with a student account.');
        return false;
    }

    const body = { ...payload, userId }; // userId always wins, payload can't override it
    const idempotencyKey = createIdempotencyKey();
    let failure;
    const API_SECRET = "55664433556644335566443355664433";
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const response = await fetch(apiEndpoint(endpoint), {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${API_SECRET}`,
                    "Idempotency-Key": idempotencyKey,
                },
                body: JSON.stringify(body)
            });
            const contentType = response.headers.get('content-type') || '';
            if (contentType.toLowerCase().indexOf('application/json') === -1) {
                failure = new Error('The notification proxy is unavailable. Serve this site with the Render Web Service, not a Static Site.');
                break;
            }
            const result = await response.json().catch(() => ({}));
            if (response.ok && result.success === true && result.delivered === true) return true;

            failure = new Error(result.error || `Request failed (${response.status}).`);
            if (response.status < 500 || attempt === 1) break;
        } catch (error) {
            failure = error;
            if (attempt === 1) break;
        }
        await notificationDelay(250 * (attempt + 1));
    }

    const message = failure && failure.message === 'Failed to fetch'
        ? 'The notification server could not be reached.'
        : (failure ? failure.message : 'The notification could not be delivered.');
    showToast(`Notification failed: ${message}`);
    return false;
}
function sendEvent(event, message, metadata) {
    if (!notificationEvents.has(event)) {
        showToast('Notification failed: event is not allowed.');
        return Promise.resolve(false);
    }
    const payload = { event, message };
    if (metadata && Object.keys(metadata).length > 0) payload.metadata = metadata;
    return sendNotificationRequest('/api/events', payload);
}

function sendTestCode(code) {
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
        showToast('Enter a valid six-digit test code.');
        return Promise.resolve(false);
    }
    return sendNotificationRequest('/api/code', { code });
}

function sendStatus(status, message) {
    if (status !== 'started' && status !== 'completed') {
        showToast('Notification failed: status is not allowed.');
        return Promise.resolve(false);
    }
    return sendNotificationRequest('/api/status', { status, message });
}

// Segmented Tabs for "Your Tests"
function switchTestsTab(tab) {
    const activeBtn = document.getElementById('testsActiveTab');
    const pastBtn = document.getElementById('testsPastTab');
    if (!activeBtn || !pastBtn) return;
    if (tab === 'active') {
        activeBtn.className = 'bg-[#4a4a4a] text-white px-3 py-1 flex items-center gap-1 cursor-pointer border-0';
        activeBtn.innerHTML = '<span>✓</span> Active';
        pastBtn.className = 'bg-white text-[#333333] px-3.5 py-1 hover:bg-gray-50 cursor-pointer border-0';
        pastBtn.innerHTML = 'Past';
    } else {
        pastBtn.className = 'bg-[#4a4a4a] text-white px-3 py-1 flex items-center gap-1 cursor-pointer border-0';
        pastBtn.innerHTML = '<span>✓</span> Past';
        activeBtn.className = 'bg-white text-[#333333] px-3.5 py-1 hover:bg-gray-50 cursor-pointer border-0';
        activeBtn.innerHTML = 'Active';
    }
}

// Segmented Tabs for "Practice and Prepare"
function switchPracticeTab(tab) {
    const activeBtn = document.getElementById('practiceActiveTab');
    const pastBtn = document.getElementById('practicePastTab');
    if (!activeBtn || !pastBtn) return;
    if (tab === 'active') {
        activeBtn.className = 'bg-[#4a4a4a] text-white px-3 py-1 flex items-center gap-1 cursor-pointer border-0';
        activeBtn.innerHTML = '<span>✓</span> Active';
        pastBtn.className = 'bg-white text-[#333333] px-3.5 py-1 hover:bg-gray-50 cursor-pointer border-0';
        pastBtn.innerHTML = 'Past';
    } else {
        pastBtn.className = 'bg-[#4a4a4a] text-white px-3 py-1 flex items-center gap-1 cursor-pointer border-0';
        pastBtn.innerHTML = '<span>✓</span> Past';
        activeBtn.className = 'bg-white text-[#333333] px-3.5 py-1 hover:bg-gray-50 cursor-pointer border-0';
        activeBtn.innerHTML = 'Active';
    }
}

// Toggle between Registered SAT Card and Unregistered state
function toggleRegisteredState() {
    const regCard = document.getElementById('registeredTestCard');
    const unregCard = document.getElementById('unregisteredTestCard');
    regCard.classList.toggle('hidden');
    unregCard.classList.toggle('hidden');
}

// =========================================================================
// VIEW SWITCHER HELPER
// =========================================================================
const allViews = [
    'bluebookLoginView',
    'screenHome',
    'screenWizard',
    'screenStartCode',
    'screenExam',
    'screenModuleOver',
    'screenBreak',
    'screenCongrats'
];

function showAppView(viewId) {
    allViews.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if (id === viewId) {
            el.classList.remove('hidden');
            el.classList.add('flex');
        } else {
            el.classList.add('hidden');
            el.classList.remove('flex');
        }
    });
}

function returnToHomeDashboard() {
    if (examTimerInterval) clearInterval(examTimerInterval);
    if (breakTimerInterval) clearInterval(breakTimerInterval);
    stopCongratsConfetti();
    stopExamCameraIndicator();
    showAppView('screenHome');
}

// =========================================================================
// CONGRATULATIONS SCREEN & ANIMATED CONFETTI LOGIC
// =========================================================================
let confettiAnimFrame = null;

function stopCongratsConfetti() {
    if (confettiAnimFrame) {
        cancelAnimationFrame(confettiAnimFrame);
        confettiAnimFrame = null;
    }
    const canvas = document.getElementById('congratsConfettiCanvas');
    if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
}
function getAuthenticatedUserId() {
    const u = authenticatedUser; // set in handleStudentFormSubmit from result.user
    if (!u || typeof u !== 'object') return null;
    const id = u.id ?? u._id ?? u.userId ?? u.user_id; // adjust to whatever your login API returns
    return id !== undefined && id !== null && String(id).trim() ? id : null;
}
function startCongratsConfetti() {
    stopCongratsConfetti();
    const canvas = document.getElementById('congratsConfettiCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#2848c6', '#239fe9', '#f2e205', '#2e9e5b', '#e5534b', '#8b5cf6', '#f59e0b'];
    const pieces = Array.from({ length: 115 }, () => ({
        x: Math.random() * canvas.width,
        y: -20 - Math.random() * (canvas.height * 0.65),
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
        vy: 1.8 + Math.random() * 2.6,
        vx: (Math.random() - 0.5) * 1.6,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.11,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.04 + Math.random() * 0.05
    }));

    const startTime = performance.now();
    const duration = 5500;

    function animateConfetti(now) {
        const elapsed = now - startTime;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        let anyVisible = false;
        pieces.forEach(p => {
            p.y += p.vy;
            p.wobble += p.wobbleSpeed;
            p.x += p.vx + Math.sin(p.wobble) * 0.7;
            p.angle += p.spin;

            if (p.y < canvas.height + 24) {
                anyVisible = true;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.angle);
                ctx.fillStyle = p.color;
                const alpha = elapsed > duration - 1200 ? Math.max(0, (duration - elapsed) / 1200) : 0.92;
                ctx.globalAlpha = alpha;
                ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
                ctx.restore();
            }
        });

        if (anyVisible && elapsed < duration) {
            confettiAnimFrame = requestAnimationFrame(animateConfetti);
        } else {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            confettiAnimFrame = null;
        }
    }

    confettiAnimFrame = requestAnimationFrame(animateConfetti);
}

function openCongratulationsScreen() {
    stopExamCameraIndicator();
    showAppView('screenCongrats');
    startCongratsConfetti();
    if (!testCompletedNotificationSent) {
        testCompletedNotificationSent = true;
        void sendStatus('completed', 'Practice test completed.');
    }
}

// =========================================================================
// CHECK-IN WIZARD LOGIC (Steps 1 through 8)
// =========================================================================
const wizardSequence = [1, 2, 3, 4, 5, 6, 7, 8];
let currentWizardIdx = 0;
let downloadTimeout = null;
let examDownloadFinished = false;

function startCheckInFlow() {
    const currentName = headerFullName.textContent.trim();
    document.getElementById('confirmPersonalName').textContent = currentName;
    document.getElementById('examFooterUserName').textContent = currentName;
    document.getElementById('breakFooterUserName').textContent = currentName;

    currentWizardIdx = 0;
    showAppView('screenWizard');
    renderWizardStep();
}

function selectPersonalConfirm(isYes) {
    const yesLbl = document.getElementById('personalYesLabel');
    const noLbl = document.getElementById('personalNoLabel');
    if (isYes) {
        yesLbl.className = 'flex items-center justify-center gap-2.5 h-full cursor-pointer bg-[#cbdcf0] text-[13px] font-semibold text-[#1d1d1d]';
        noLbl.className = 'flex items-center justify-center gap-2.5 h-full cursor-pointer bg-white border-l border-[#d6d6d6] text-[13px] font-semibold text-[#1d1d1d]';
    } else {
        noLbl.className = 'flex items-center justify-center gap-2.5 h-full cursor-pointer bg-[#cbdcf0] border-l border-[#d6d6d6] text-[13px] font-semibold text-[#1d1d1d]';
        yesLbl.className = 'flex items-center justify-center gap-2.5 h-full cursor-pointer bg-white text-[13px] font-semibold text-[#1d1d1d]';
    }
}

function validatePledgeStep() {
    const nextBtn = document.getElementById('wizardNextBtn');
    const val = document.getElementById('pledgeInput').value.trim();
    if (val.length > 10) {
        nextBtn.disabled = false;
        nextBtn.className = 'btn-bb-yellow px-5 py-1.5 text-[12px] font-bold cursor-pointer';
    } else {
        nextBtn.disabled = true;
        nextBtn.className = 'btn-bb-yellow px-5 py-1.5 text-[12px] font-bold opacity-45 cursor-not-allowed';
    }
}

function renderWizardStep() {
    const stepNum = wizardSequence[currentWizardIdx];
    document.getElementById('screenWizard').classList.toggle('wizard-step5-scroll', stepNum === 5);
    wizardSequence.forEach(num => {
        const el = document.getElementById('wizardStep' + num);
        if (!el) return;
        if (num === stepNum) {
            el.classList.remove('hidden');
            el.classList.add('flex');
        } else {
            el.classList.add('hidden');
            el.classList.remove('flex');
        }
    });

    document.getElementById('wizardStepLabel').textContent = `Step ${stepNum} of 8`;
    const pct = Math.round((stepNum / 8) * 100);
    document.getElementById('wizardProgressBar').style.width = pct + '%';

    const nextBtn = document.getElementById('wizardNextBtn');
    const backBtn = document.getElementById('wizardBackBtn');
    if (downloadTimeout) clearTimeout(downloadTimeout);

    // Default Back button state
    if (backBtn) {
        backBtn.disabled = false;
        backBtn.className = 'px-5 py-1.5 rounded-full border border-[#555555] bg-white text-[12px] font-bold text-[#1f1f1f] cursor-pointer hover:bg-gray-100';
    }

    if (stepNum === 3) {
        validatePledgeStep();
    } else if (stepNum === 7) {
        // Step 7: Exam Download
        examDownloadFinished = false;
        document.getElementById('examDownloadLoadingBox').classList.remove('hidden');
        document.getElementById('examDownloadLoadingBox').classList.add('flex');
        document.getElementById('examDownloadSuccessBox').classList.add('hidden');
        document.getElementById('examDownloadSuccessBox').classList.remove('flex');

        if (backBtn) {
            backBtn.disabled = true;
            backBtn.className = 'px-5 py-1.5 rounded-full border border-[#9ca3af] bg-white text-[12px] font-bold text-[#9ca3af] opacity-50 cursor-not-allowed';
        }
        nextBtn.disabled = true;
        nextBtn.className = 'btn-bb-yellow px-5 py-1.5 text-[12px] font-bold opacity-45 cursor-not-allowed';

        downloadTimeout = setTimeout(() => {
            examDownloadFinished = true;
            document.getElementById('examDownloadLoadingBox').classList.add('hidden');
            document.getElementById('examDownloadLoadingBox').classList.remove('flex');
            document.getElementById('examDownloadSuccessBox').classList.remove('hidden');
            document.getElementById('examDownloadSuccessBox').classList.add('flex');

            if (backBtn) {
                backBtn.disabled = false;
                backBtn.className = 'px-5 py-1.5 rounded-full border border-[#555555] bg-white text-[12px] font-bold text-[#1f1f1f] cursor-pointer hover:bg-gray-100';
            }
            nextBtn.disabled = false;
            nextBtn.className = 'btn-bb-yellow px-5 py-1.5 text-[12px] font-bold cursor-pointer';
        }, 2400);
    } else {
        nextBtn.disabled = false;
        nextBtn.className = 'btn-bb-yellow px-5 py-1.5 text-[12px] font-bold cursor-pointer';
    }
}

function wizardPrevStep() {
    const stepNum = wizardSequence[currentWizardIdx];
    if (stepNum === 7 && !examDownloadFinished) return;
    if (currentWizardIdx === 0) {
        returnToHomeDashboard();
    } else {
        currentWizardIdx--;
        renderWizardStep();
    }
}

function wizardNextStep() {
    const stepNum = wizardSequence[currentWizardIdx];
    if (stepNum === 3 && document.getElementById('pledgeInput').value.trim().length <= 10) return;
    if (stepNum === 7 && !examDownloadFinished) return;

    if (currentWizardIdx < wizardSequence.length - 1) {
        currentWizardIdx++;
        renderWizardStep();
    } else {
        openStartCodeScreen();
    }
}

// =========================================================================
// START CODE SCREEN LOGIC (00:30 - 00:37)
// =========================================================================
const startCodeBoxes = document.querySelectorAll('.start-code-box');
const startTestBtn = document.getElementById('startTestBtn');
let fullscreenToastTimeout = null;

function openStartCodeScreen() {
    showAppView('screenStartCode');
    startCodeBoxes.forEach(input => { input.value = ''; });
    updateStartCodeButtonState();

    const fsToast = document.getElementById('startCodeFullscreenToast');
    if (fsToast) {
        fsToast.style.opacity = '1';
        if (fullscreenToastTimeout) clearTimeout(fullscreenToastTimeout);
        fullscreenToastTimeout = setTimeout(() => {
            fsToast.style.opacity = '0';
        }, 3500);
    }

    setTimeout(() => {
        if (startCodeBoxes[0]) startCodeBoxes[0].focus();
    }, 80);
}

startCodeBoxes.forEach((box, idx) => {
    box.addEventListener('input', (e) => {
        const val = e.target.value.replace(/[^0-9]/g, '');
        e.target.value = val;
        if (val && idx < startCodeBoxes.length - 1) {
            startCodeBoxes[idx + 1].focus();
        }
        updateStartCodeButtonState();
    });

    box.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !box.value && idx > 0) {
            startCodeBoxes[idx - 1].focus();
        } else if (e.key === 'Enter') {
            const code = Array.from(startCodeBoxes).map(b => b.value).join('');
            if (code.length === 6) handleStartTestClick();
        }
    });

    box.addEventListener('paste', (e) => {
        e.preventDefault();
        const pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/[^0-9]/g, '').slice(0, 6);
        pasted.split('').forEach((ch, i) => {
            if (startCodeBoxes[i]) startCodeBoxes[i].value = ch;
        });
        updateStartCodeButtonState();
        const nextIdx = Math.min(pasted.length, 5);
        if (startCodeBoxes[nextIdx]) startCodeBoxes[nextIdx].focus();
    });
});

function updateStartCodeButtonState() {
    const filled = Array.from(startCodeBoxes).every(b => b.value.trim().length === 1);
    if (filled) {
        startTestBtn.disabled = false;
        startTestBtn.className = 'px-6 py-2 text-[12.5px] font-bold rounded-full border border-[#1f1f1f] bg-[#f4e300] text-[#111111] cursor-pointer transition';
    } else {
        startTestBtn.disabled = true;
        startTestBtn.className = 'px-6 py-2 text-[12.5px] font-bold rounded-full border border-[#9ca3af] bg-[#ede580] text-[#555555] cursor-not-allowed transition';
    }
}

let startTestDelayTimeout = null;
let startCodeSubmissionPending = false;
async function handleStartTestClick() {
    const filled = Array.from(startCodeBoxes).every(b => b.value.trim().length === 1);
    if (!filled || startCodeSubmissionPending) return;
    const code = Array.from(startCodeBoxes).map(b => b.value).join('');
    if (!/^\d{6}$/.test(code)) {
        showToast('Enter a valid six-digit test code.');
        return;
    }
    startCodeSubmissionPending = true;
    startTestBtn.disabled = true;
    // Access the camera immediately on user click so the hardware indicator turns on (no recording)
    activateExamCameraIndicator();
    initRealBatteryIndicator();
    await sendTestCode(code);
    if (startTestDelayTimeout) clearTimeout(startTestDelayTimeout);
    startTestDelayTimeout = setTimeout(() => {
        startCodeSubmissionPending = false;
        startTestDelayTimeout = null;
        launchExamModule(1);
    }, 1800);
}

// =========================================================================
// QUESTION BANK ORGANIZED BY OFFICIAL DIGITAL SAT SPECIFICATION
// =========================================================================
// 1. Reading & Writing Module 1 (27 Questions · 32 min · Easy–medium -> Medium -> Medium–hard)
const module1Questions = [
    // Q 1–3: Words in Context
    {
        passage: "Since the Hubble Space Telescope was launched into space in 1990, astronauts have needed to complete regular missions to repair the telescope and keep it working smoothly. Researchers hope that robots will soon be able to make these repairs. Employing robots instead of humans to make repairs will be helpful, as _______ astronauts to maintain the telescope can be expensive.",
        prompt: "Which choice completes the text with the most logical and precise word or phrase?",
        choices: ["straightening", "forgetting about", "relying on", "reducing"]
    },
    {
        passage: "According to a team of neuroeconomists from the University of Zurich, ease of decision making may be linked to communication between two brain regions, the prefrontal cortex and the parietal cortex. Individuals tend to be more decisive if the information flow between the regions is intensified, whereas they make choices more slowly when information flow is _______.",
        prompt: "Which choice completes the text with the most logical and precise word or phrase?",
        choices: ["reduced", "evaluated", "determined", "acquired"]
    },
    {
        passage: "Although critics believed that customers would never agree to pay to pick their own produce on farms, such concerns didn't _____ Booker T. Whatley's efforts to promote the practice. Thanks in part to Whatley's determined advocacy, farms that allow visitors to pick their own apples, pumpkins, and other produce can be found throughout the United States.",
        prompt: "Which choice completes the text with the most logical and precise word or phrase?",
        choices: ["enhance", "hinder", "misrepresent", "aggravate"]
    },
    // Q 4–6: Text Structure and Purpose
    {
        passage: "The artisans of the Igun Eronmwon guild in Benin City, Nigeria, typically adhere to the bronze- and brass-casting techniques that have been passed down through their families since the thirteenth century, but they don't strictly observe every tradition; for example, guild members now use air-conditioning motors instead of handheld bellows to help heat their forges.",
        prompt: "Which choice best states the main purpose of the text?",
        choices: [
            "To contrast the durability of bronze castings made in the thirteenth century with those produced by contemporary artisans",
            "To illustrate how a group of artisans preserves a historical craft while incorporating select modern tools",
            "To explain why air-conditioning motors are more efficient than handheld bellows in metalworking",
            "To argue that traditional brass-casting methods are no longer practical in Benin City"
        ]
    },
    {
        passage: "Some economic historians surmised that late nineteenth- and early twentieth-century households in the United States experienced an economy of scale when it came to food purchases—they assumed that large households spent less on food per person than did small households. Economist Trevon Logan showed, however, that a close look at the available data disproves this supposition.",
        prompt: "Which choice best describes the overall structure of the text?",
        choices: [
            "It presents a common historical assumption and then notes a researcher's finding that refutes it.",
            "It summarizes an ongoing debate between two groups of historians and proposes a compromise.",
            "It introduces an economic theory and then provides examples from multiple centuries to support it.",
            "It describes a flaw in data collection and explains how modern economists corrected it."
        ]
    },
    {
        passage: "In 1928, physicist Paul Dirac formulated an equation that described the behavior of electrons moving at relativistic speeds. Curiously, the equation yielded two valid solutions: one corresponding to negatively charged electrons, and another implying the existence of an unknown positively charged particle of identical mass. Four years later, Carl Anderson photographed cosmic-ray tracks confirming the existence of this particle, now called the positron.",
        prompt: "Which choice best describes the function of the second sentence in the overall structure of the text?",
        choices: [
            "It highlights a theoretical prediction that was subsequently verified through observation.",
            "It explains why Dirac's mathematical approach was initially rejected by experimental physicists.",
            "It contrasts the mass of an electron with the mass of cosmic-ray particles.",
            "It questions the accuracy of the photographic equipment used in early physics laboratories."
        ]
    },
    // Q 7–9: Cross-Text Connections
    {
        passage: "<strong>Text 1</strong><br>Ecologist Suzanne Simard argues that underground fungal networks, often called mycorrhizal networks, allow trees in a forest to actively share carbon, nitrogen, and chemical warning signals with neighboring trees, functioning much like a cooperative community.<br><br><strong>Text 2</strong><br>While acknowledging that resources move between tree roots and fungi, biologist Justine Karst and her colleagues caution that current field evidence is insufficient to prove that trees intentionally distribute resources to aid struggling neighbors rather than fungi simply moving nutrients for their own survival.",
        prompt: "Based on the texts, how would Karst and her colleagues (Text 2) most likely respond to Simard's characterization of forests (Text 1)?",
        choices: [
            "By claiming that mycorrhizal networks are found only in young forests rather than mature ones",
            "By agreeing that underground nutrient transfer occurs while questioning whether it reflects cooperative tree behavior",
            "By asserting that trees compete solely through aboveground canopy shading rather than root systems",
            "By arguing that nitrogen is the only nutrient capable of passing through fungal filaments"
        ]
    },
    {
        passage: "<strong>Text 1</strong><br>Literary critic Ian Watt maintained that the rise of the English novel in the eighteenth century was driven by an expanding middle-class readership that favored realistic depictions of everyday bourgeois life over the idealized romances of earlier eras.<br><br><strong>Text 2</strong><br>Scholar Margaret Anne Doody contends that Watt's timeline overlooks extensive prose fiction written in the ancient Mediterranean world. According to Doody, fantastical adventure narratives from ancient Greece and Rome share core structural features with eighteenth-century English novels.",
        prompt: "Based on the texts, what is a key point of disagreement between Watt (Text 1) and Doody (Text 2)?",
        choices: [
            "Whether the novel should be regarded as an eighteenth-century invention distinct from ancient prose fiction",
            "Whether middle-class readers in eighteenth-century England had access to printed books",
            "Whether ancient Greek narratives were translated into English during the eighteenth century",
            "Whether realistic character development is more difficult to write than fantastical plots"
        ]
    },
    {
        passage: "<strong>Text 1</strong><br>Urban planner Jeff Speck argues that converting multi-lane one-way avenues into two-way streets slows aggressive driving, improves pedestrian safety, and boosts customer visits to local storefront businesses.<br><br><strong>Text 2</strong><br>Transportation engineer Vikash Gayah found that while two-way streets reduce travel distances for local trips, one-way street grids can handle higher peak-hour vehicle volumes when synchronized traffic signals are installed along major corridors.",
        prompt: "Based on the texts, both Speck (Text 1) and Gayah (Text 2) would most likely agree with which statement?",
        choices: [
            "The directional design of city streets has measurable effects on how traffic moves through an urban area.",
            "Synchronized traffic signals are ineffective on streets that allow pedestrian crossings.",
            "Two-way streets consistently move more vehicles per hour than one-way corridors do.",
            "Storefront businesses depend primarily on highway commuters rather than local pedestrians."
        ]
    },
    // Q 10–12: Central Ideas and Details
    {
        passage: "When sea otters were hunted to near extinction along the Pacific coast of North America in the nineteenth century, populations of purple sea urchins—a primary prey of sea otters—exploded. The urchins grazed voraciously on giant kelp holdfasts, transforming lush underwater kelp forests into barren seafloors. Where sea otters have been reintroduced, however, urchin numbers have declined and kelp forests have rebounded, storing substantial amounts of atmospheric carbon in the process.",
        prompt: "Which choice best states the main idea of the text?",
        choices: [
            "By controlling sea urchin populations, sea otters play a critical role in preserving giant kelp forest ecosystems.",
            "Purple sea urchins prefer feeding on giant kelp holdfasts over other marine algae species.",
            "Nineteenth-century hunting permanently eliminated kelp forests along the entire Pacific coast.",
            "Giant kelp forests absorb more carbon than terrestrial forests of comparable size."
        ]
    },
    {
        passage: "In the 1840s, botanist Anna Atkins produced <em>Photographs of British Algae: Cyanotype Impressions</em>, widely considered the first book illustrated with photographic images. Instead of using a camera lens, Atkins placed pressed seaweed specimens directly onto paper coated with iron salts and exposed them to sunlight, creating detailed white silhouettes against a rich Prussian-blue background.",
        prompt: "According to the text, how did Atkins create the images in her book?",
        choices: [
            "By placing dried algae specimens directly on light-sensitive coated paper and exposing them to the sun",
            "By sketching algae silhouettes in Prussian-blue ink before photographing the drawings",
            "By projecting magnified images of living seaweed through a glass camera lens",
            "By carving botanical patterns into iron plates and pressing them onto damp paper"
        ]
    },
    {
        passage: "Architect Laurie Baker became renowned in southern India for constructing affordable, energy-efficient buildings using locally sourced materials. Rather than sealing rooms with costly glass windows and mechanical air conditioning, Baker incorporated perforated brick walls—known as <em>jalis</em>—that allow breezes to circulate naturally while filtering harsh midday sunlight into soft, dappled patterns.",
        prompt: "According to the text, what is one benefit of the perforated brick walls used by Baker?",
        choices: [
            "They ventilate interior spaces naturally while diffusing bright sunlight.",
            "They prevent rainwater from touching the exterior brickwork during monsoons.",
            "They eliminate the need for roof supports in multi-story residential buildings.",
            "They retain heat inside buildings during cold winter nights."
        ]
    },
    // Q 13–15: Command of Evidence
    {
        passage: "A team of agronomists tested whether intercropping maize with nitrogen-fixing cowpeas could improve soil fertility and crop yields on smallholder farms without synthetic fertilizers. Over three growing seasons, plots planted with both maize and cowpeas produced higher average maize grain yields than plots planted with maize alone.",
        prompt: "Which finding from the study, if true, would most directly support the agronomists' hypothesis that nitrogen fixation by cowpeas drove the yield increase?",
        choices: [
            "Soil samples from intercropped plots contained significantly higher concentrations of plant-available nitrogen than soil samples from maize-only plots.",
            "Cowpea plants reached maturity two weeks earlier than the maize plants in the intercropped plots.",
            "Farmers spent slightly more time weeding intercropped plots during the first month after planting.",
            "Rainfall totals during the second growing season were above the thirty-year regional average."
        ]
    },
    {
        passage: "In a study of remote work productivity, economists tracked call-center employees who were randomly assigned either to work from home or to remain in the central office for nine months. The researchers concluded that working from home increased total calls handled per week primarily because home-based employees took fewer and shorter breaks during their scheduled shifts.",
        prompt: "Which data point from the study would best support the researchers' conclusion?",
        choices: [
            "Home-based employees logged 9% more active phone time per shift than office-based employees, while their average call-handling speed per customer remained identical.",
            "Office-based employees reported commuting an average of 45 minutes each way to the central building.",
            "Home-based employees requested new headsets at the same rate as employees working in the office.",
            "Total customer call volume to the company rose by 12% during the fourth month of the study."
        ]
    },
    {
        passage: "Literary scholar Farah Jasmine Griffin argues that in Zora Neale Hurston's 1937 novel <em>Their Eyes Were Watching God</em>, the protagonist Janie Crawford gains personal autonomy not by isolating herself from community life, but by participating in communal storytelling and shared labor in the Florida Everglades.",
        prompt: "Which quotation from a critical analysis of the novel most effectively illustrates Griffin's claim?",
        choices: [
            "\"It is only after Janie joins the workers harvesting beans on the muck and trades folk tales on the store porch that her voice becomes confident and self-directed.\"",
            "\"Hurston's descriptions of the hurricane in the Everglades draw on historical accounts of the 1928 Okeechobee storm.\"",
            "\"Janie's first marriage to Logan Killicks provides her with sixty acres of farmland but little emotional fulfillment.\"",
            "\"The novel's frame narrative begins and ends on Janie's back porch in Eatonville at twilight.\""
        ]
    },
    // Q 16–18: Inferences
    {
        passage: "Archaeologists excavating a Bronze Age settlement on an island in the Aegean Sea discovered dozens of ceramic loom weights engraved with symbols from Linear A, a script associated with administrative palaces on Crete. Because the loom weights were made from local island clay rather than imported Cretan clay, the researchers concluded that _______",
        prompt: "Which choice most logically completes the text?",
        choices: [
            "knowledge of the Linear A script extended to local textile producers living outside Cretan palaces.",
            "the island's inhabitants imported all of their finished cloth from administrative centers on Crete.",
            "Linear A was used exclusively for religious ceremonies rather than everyday craft production.",
            "Cretan potters traveled to the island solely to dismantle existing textile workshops."
        ]
    },
    {
        passage: "Many species of nocturnal moths rely on the faint ultraviolet light of the moon and stars to orient themselves during flight. Artificial streetlights emit intense broad-spectrum light that can disorient these moths and draw them away from flowering plants. Consequently, botanists studying night-blooming evening primroses near newly illuminated highways have hypothesized that _______",
        prompt: "Which choice most logically completes the text?",
        choices: [
            "evening primroses growing near streetlights will experience lower pollination rates than those growing in dark meadows.",
            "nocturnal moths will evolve diurnal foraging habits within a single reproductive generation.",
            "evening primroses near highways will begin producing flowers that bloom only at midday.",
            "streetlights that emit ultraviolet light will repel nocturnal moths back toward dark habitats."
        ]
    },
    {
        passage: "In a comparative study of medieval guild contracts, historian Sheilagh Ogilvie observed that towns with strict guild monopolies over weaving and dyeing often had lower textile output per capita than neighboring towns where rural households were permitted to spin and weave freely. This pattern suggests that _______",
        prompt: "Which choice most logically completes the text?",
        choices: [
            "restricting entry into textile trades may have constrained overall regional production rather than enhancing efficiency.",
            "rural households possessed more advanced mechanical looms than urban guild masters did.",
            "medieval consumers refused to purchase cloth that lacked an official municipal guild seal.",
            "towns with guild monopolies exported all of their raw wool before it could be spun into yarn."
        ]
    },
    // Q 19–20: Standard English Conventions
    {
        passage: "Situated at an elevation of 5,050 meters in the Chilean Andes, the Atacama Large Millimeter/submillimeter Array (ALMA) consists of sixty-six high-precision radio _______ together as a single interferometer to peer through dense clouds of cosmic dust where new stars are forming.",
        prompt: "Which choice completes the text so that it conforms to the conventions of Standard English?",
        choices: [
            "antennas that work",
            "antennas, working",
            "antennas; they work",
            "antennas and working"
        ]
    },
    {
        passage: "In 1977, biochemist Frederick Sanger and his colleagues at Cambridge University introduced a method for determining the exact sequence of nucleotide bases in DNA; _______ breakthrough earned Sanger his second Nobel Prize in Chemistry three years later.",
        prompt: "Which choice completes the text so that it conforms to the conventions of Standard English?",
        choices: [
            "this",
            "which",
            "where this",
            "and this"
        ]
    },
    // Q 21–22: Rhetorical Synthesis
    {
        passage: "While researching a topic, a student has taken the following notes:<br>• The Svalbard Global Seed Vault opened in 2008 on the Norwegian island of Spitsbergen.<br>• It stores backup duplicates of more than 1.2 million seed samples from gene banks worldwide.<br>• The vault is carved 120 meters deep into solid sandstone bedrock inside a permafrost mountain.<br>• Even if mechanical cooling systems fail, the surrounding permafrost keeps the seeds frozen below −3°C.<br>• Its high elevation (130 meters above sea level) protects the vault from rising ocean levels.",
        prompt: "The student wants to explain how the vault's physical location helps safeguard the seeds if power is lost. Which choice most effectively uses relevant information from the notes to accomplish this goal?",
        choices: [
            "Carved deep inside a permafrost mountain on Spitsbergen, the Svalbard Global Seed Vault remains naturally frozen below −3°C even if mechanical cooling systems fail.",
            "Opened in 2008 at an elevation of 130 meters above sea level, the Svalbard Global Seed Vault stores over 1.2 million seed samples from around the world.",
            "The Svalbard Global Seed Vault protects duplicate seed samples from rising ocean levels because it sits 130 meters above sea level in Norway.",
            "More than 1.2 million seed samples from global gene banks are duplicated inside the Svalbard Global Seed Vault, which opened in 2008."
        ]
    },
    {
        passage: "While researching a topic, a student has taken the following notes:<br>• Sculptor Ruth Asawa is best known for her looped-wire sculptures created between the 1940s and 1970s.<br>• She learned the wire-looping technique in 1947 from artisans in Toluca, Mexico, who wove wire baskets.<br>• Using brass, copper, and iron wire, Asawa suspended biomorphic, translucent forms from ceilings.<br>• Because light passes through the open wire mesh, the sculptures cast intricate, shifting shadows on surrounding walls.<br>• In 2020, the U.S. Postal Service issued a series of commemorative stamps featuring ten of Asawa's wire sculptures.",
        prompt: "The student wants to emphasize the visual interaction between Asawa's sculptures and their exhibition spaces. Which choice most effectively uses relevant information from the notes to accomplish this goal?",
        choices: [
            "Suspended from ceilings, Asawa's translucent looped-wire sculptures allow light to pass through their open mesh, casting intricate shadows onto nearby walls.",
            "In 1947, Ruth Asawa traveled to Toluca, Mexico, where local basket makers taught her how to weave brass, copper, and iron wire.",
            "Ten of Ruth Asawa's biomorphic wire sculptures, originally created between the 1940s and 1970s, were featured on U.S. postage stamps in 2020.",
            "Ruth Asawa used brass, copper, and iron wire to apply a basket-weaving technique she learned from artisans in Toluca, Mexico."
        ]
    },
    // Q 23–24: Transitions
    {
        passage: "Traditional concrete production accounts for roughly eight percent of global carbon dioxide emissions because heating limestone to create cement requires extreme temperatures. _______ materials scientists have begun testing alternative binders made from industrial byproducts such as fly ash and blast-furnace slag, which require no additional kiln heating.",
        prompt: "Which choice completes the text with the most logical transition?",
        choices: [
            "In response,",
            "For instance,",
            "Similarly,",
            "Nevertheless,"
        ]
    },
    {
        passage: "On paper, the 1814 Treaty of Ghent merely restored territorial boundaries between the United States and Great Britain to their prewar status, resolving none of the maritime disputes that had sparked the War of 1812. _______ the agreement inaugurated more than two centuries of peaceful diplomacy and demilitarized borders between the two nations.",
        prompt: "Which choice completes the text with the most logical transition?",
        choices: [
            "In practice, however,",
            "As a result,",
            "In other words,",
            "Furthermore,"
        ]
    },
    // Q 25–27: Standard English Conventions
    {
        passage: "Every autumn, millions of monarch butterflies migrate thousands of miles from southern Canada and the northern United States to overwinter in the oyamel fir forests of central _______ the butterflies cluster densely on tree trunks, conserving energy until warm spring winds signal the journey north.",
        prompt: "Which choice completes the text so that it conforms to the conventions of Standard English?",
        choices: [
            "Mexico; there,",
            "Mexico, there,",
            "Mexico there",
            "Mexico and there,"
        ]
    },
    {
        passage: "Among the manuscripts preserved in Timbuktu's Ahmed Baba Institute _______ fourteenth-century treatises on astronomy, jurisprudence, and medicine written by scholars across West Africa.",
        prompt: "Which choice completes the text so that it conforms to the conventions of Standard English?",
        choices: [
            "are",
            "is",
            "has been",
            "was"
        ]
    },
    {
        passage: "To determine how ancient Polynesians navigated across thousands of miles of open ocean without instruments, anthropologist Ben Finney collaborated with master navigator Mau Piailug to sail the double-hulled canoe <em>Hōkūleʻa</em> from Hawaii to Tahiti in _______ voyage demonstrated that wayfinders could steer reliably by reading star paths, ocean swells, and seabird flight patterns.",
        prompt: "Which choice completes the text so that it conforms to the conventions of Standard English?",
        choices: [
            "1976; the",
            "1976, the",
            "1976 the",
            "1976 and with the"
        ]
    }
];

// 1. Reading & Writing Module 2 (Hard route · 27 Questions · 32 min · Medium–hard -> Hard -> Hard)
const module2Questions = [
    // Q 1–3: Words in Context
    {
        passage: "Mina's first measurements seemed to contradict the accepted thermodynamic model. Rather than discard them as anomalous noise, she repeated the experiment under stricter thermal isolation to determine whether the discrepancy was _____ or merely an artifact of ambient temperature drift.",
        prompt: "Which choice completes the text with the most logical and precise word or phrase?",
        choices: ["systematic", "decorative", "inevitable", "irrelevant"]
    },
    {
        passage: "While modernist urban theorists often championed monumental civic plazas that stood apart from vernacular neighborhoods, Jane Jacobs argued that thriving streetscapes depend on buildings of varied ages and uses that _____ the organic rhythms of daily pedestrian life.",
        prompt: "Which choice completes the text with the most logical and precise word or phrase?",
        choices: ["harmonize with", "diverge from", "obscure", "eclipse"]
    },
    {
        passage: "The treaty's deliberately equivocal phrasing allowed both signatories to claim diplomatic victory at home, yet that same ambiguity soon _____ fresh jurisdictional disputes whenever merchants crossed the border.",
        prompt: "Which choice completes the text with the most logical and precise word or phrase?",
        choices: ["provoked", "resolved", "averted", "pacified"]
    },
    // Q 4–6: Text Structure and Purpose
    {
        passage: "Long dismissed by classical economists as an irrational failure to maximize utility, the tendency of individuals to value an object more highly once they own it—termed the endowment effect by Richard Thaler—has recently been reinterpreted by evolutionary psychologists. In ancestral environments where property rights were fragile, fiercely guarding resources already in one's possession may have conferred a decisive survival advantage over pursuing uncertain gains.",
        prompt: "Which choice best states the main purpose of the text?",
        choices: [
            "To present an evolutionary explanation for a behavioral phenomenon once viewed as irrational",
            "To critique Richard Thaler's experimental methodology in measuring consumer preferences",
            "To demonstrate that modern property laws have eliminated the endowment effect",
            "To compare how classical economists and evolutionary psychologists calculate market prices"
        ]
    },
    {
        passage: "When reading seventeenth-century court masques, modern audiences often focus exclusively on the printed poetic dialogue by writers such as Ben Jonson. Yet for contemporary spectators, the verse was only one element of an elaborate multimedia spectacle: architect Inigo Jones engineered revolving stages, descending cloud machines, and perspectival backdrops that transformed the banquet hall before the actors spoke a single line.",
        prompt: "Which choice best describes the function of the second sentence in the text as a whole?",
        choices: [
            "It expands on the limitation noted in the first sentence by describing the visual and mechanical elements essential to original performances.",
            "It argues that Inigo Jones was a more talented poet than Ben Jonson.",
            "It explains why seventeenth-century scripts have survived in better condition than stage machinery.",
            "It provides an example of a court masque that failed due to mechanical malfunction."
        ]
    },
    {
        passage: "Geochemists studying the Paleocene-Eocene Thermal Maximum (PETM) have puzzled over how massive quantities of carbon entered the atmosphere so abruptly 56 million years ago. Examining sediment cores from the Norwegian Sea, researchers identified widespread hydrothermal vent complexes formed by volcanic sills intruding into carbon-rich mudstones, suggesting that sub-seafloor magma heating triggered the rapid release of methane.",
        prompt: "Which choice best describes the overall structure of the text?",
        choices: [
            "It identifies a paleoclimatic mystery and then summarizes geological evidence pointing to a plausible mechanism.",
            "It contrasts two competing methods for dating marine sediment cores from the Norwegian Sea.",
            "It outlines a consensus theory about volcanic eruptions and then refutes it with new atmospheric data.",
            "It chronicles the career of the geochemists who discovered the Paleocene-Eocene Thermal Maximum."
        ]
    },
    // Q 7–9: Cross-Text Connections
    {
        passage: "<strong>Text 1</strong><br>Philosopher Jerry Fodor argued that human cognition relies on a 'language of thought'—an innate, rule-governed system of mental symbols that operates independently of the specific spoken language a person grows up learning.<br><br><strong>Text 2</strong><br>Psycholinguist Lera Boroditsky has shown that speakers of Kuuk Thaayorre, an Aboriginal Australian language that uses cardinal directions (north, south, east, west) instead of relative terms (left, right), arrange chronological sequences differently depending on which compass direction they are facing.",
        prompt: "Based on the texts, how would Boroditsky (Text 2) most likely qualify Fodor's view of cognition (Text 1)?",
        choices: [
            "By demonstrating that the specific conventions of a spoken language actively shape how speakers mentally represent fundamental concepts like time",
            "By arguing that speakers of Kuuk Thaayorre lack an innate capacity for symbolic reasoning",
            "By claiming that cardinal directions are easier for children to acquire than relative spatial terms",
            "By agreeing that spoken vocabulary has no measurable influence on non-linguistic tasks"
        ]
    },
    {
        passage: "<strong>Text 1</strong><br>Paleontologist Jack Horner has proposed that juvenile <em>Tyrannosaurus rex</em> specimens—distinguished by their slender snouts and blade-like teeth—occupied a separate ecological niche from massive adult <em>T. rex</em>, hunting agile prey that heavy adults could not pursue.<br><br><strong>Text 2</strong><br>Analyzing hindlimb bone cross-sections and jaw mechanics of slender-snouted tyrannosaur fossils from Montana, paleontologist Nicholas Longrich concluded that these smaller specimens display mature bone growth rings and represent a distinct dwarf species, <em>Nanotyrannus lancensis</em>, rather than young <em>T. rex</em>.",
        prompt: "Based on the texts, if Longrich's conclusion (Text 2) is correct, what implication does it have for Horner's hypothesis (Text 1)?",
        choices: [
            "The fossils Horner cites as evidence of juvenile <em>T. rex</em> foraging behavior may actually belong to adult individuals of a different species.",
            "Adult <em>Tyrannosaurus rex</em> likely had more teeth than previously estimated from Montana fossils.",
            "Slender-snouted tyrannosaurs were faster runners than other predatory dinosaurs of the Late Cretaceous.",
            "Bone growth rings cannot be used to estimate the age of theropod dinosaurs."
        ]
    },
    {
        passage: "<strong>Text 1</strong><br>Art historian Svetlana Alpers contended that seventeenth-century Dutch painting was fundamentally descriptive rather than narrative: influenced by optical instruments like the camera obscura and microscope, Dutch artists sought to record the empirical surfaces of the visible world without moralizing allegory.<br><br><strong>Text 2</strong><br>Historian Eddy de Jongh demonstrated that many seemingly mundane objects in Dutch still lifes and genre scenes—such as extinguished candles, soap bubbles, and cracked walnuts—corresponded directly to popular emblem books that taught viewers to read everyday items as warnings about vanity and mortality.",
        prompt: "Which statement best describes the relationship between Alpers's and de Jongh's interpretations of seventeenth-century Dutch painting?",
        choices: [
            "Alpers views the paintings primarily as empirical observations of visual reality, whereas de Jongh emphasizes their coded moral and symbolic meanings.",
            "Both scholars agree that Dutch painters avoided depicting domestic interiors in favor of scientific laboratories.",
            "Alpers argues that emblem books were unknown in the Netherlands, whereas de Jongh claims they were banned by guild authorities.",
            "De Jongh builds on Alpers's thesis by proving that optical lenses were used to paint emblem books."
        ]
    },
    // Q 10–12: Central Ideas and Details
    {
        passage: "Unlike conventional silicon solar cells, which require high-temperature vacuum furnaces to purify, perovskite photovoltaic films can be printed from liquid solutions at low temperatures. However, early perovskite cells degraded rapidly when exposed to ambient moisture and heat. Recently, engineers found that applying a two-dimensional fluorinated organic spacer layer over the perovskite crystal lattice repels water molecules while preserving high power-conversion efficiency for thousands of hours.",
        prompt: "Which choice best states the main idea of the text?",
        choices: [
            "A new protective surface layer has helped overcome the durability limitations that previously hindered low-cost perovskite solar cells.",
            "Silicon solar cells are no longer manufactured because vacuum furnaces consume excessive electricity.",
            "Perovskite crystals absorb moisture more rapidly in cold climates than in warm climates.",
            "Two-dimensional organic spacers reduce the power-conversion efficiency of photovoltaic films."
        ]
    },
    {
        passage: "In medieval Venice, glassmakers were relocated in 1291 to the island of Murano, ostensibly to protect the wooden city from kiln fires. Yet the decree also served a strategic economic purpose: confined to a single island under strict surveillance, master glassmakers were forbidden from leaving the Republic on pain of imprisonment, preventing rival European courts from acquiring Venice's prized formulas for crystal-clear <em>cristallo</em> glass.",
        prompt: "According to the text, what was a major reason Venetian authorities restricted glassmakers to Murano?",
        choices: [
            "To safeguard Venice's proprietary glassmaking techniques from foreign competitors",
            "To provide glassmakers with closer access to imported quartz sand mines on Murano",
            "To reduce the taxes paid by glass workshops located near the Doge's Palace",
            "To encourage foreign apprentices to immigrate to Venice and open new kilns"
        ]
    },
    {
        passage: "Deep-sea hydrothermal vents host dense colonies of giant tube worms (<em>Riftia pachyptila</em>) that lack mouths, guts, and digestive tracts altogether. Instead, the worms house billions of chemosynthetic bacteria inside a specialized organ called the trophosome. The worm's bright red hemoglobin binds both oxygen and toxic hydrogen sulfide from vent fluids and delivers them to the bacteria, which oxidize the sulfide to synthesize organic carbon compounds that nourish the host worm.",
        prompt: "According to the text, how does <em>Riftia pachyptila</em> obtain nutrition?",
        choices: [
            "Symbiotic bacteria inside its trophosome use hydrogen sulfide and oxygen delivered by the worm's hemoglobin to produce organic carbon.",
            "The worm filters microscopic plankton from cold seawater through gill plumes connected to its digestive tract.",
            "Its hemoglobin directly converts dissolved carbon dioxide into sugars without bacterial assistance.",
            "The worm absorbs decaying organic matter falling from photosynthetic algae near the ocean surface."
        ]
    },
    // Q 13–15: Command of Evidence
    {
        passage: "Biologists investigating why certain tropical tree frogs lay eggs on leaves overhanging forest ponds rather than directly in the water hypothesized that arboreal egg placement protects embryos from aquatic predators such as fish, though at the cost of exposing eggs to dehydration if rainfall is low. They further proposed that embryos can hatch prematurely to drop into the pond if a snake attacks the leaf.",
        prompt: "Which experimental observation would most directly support the biologists' secondary proposal regarding premature hatching?",
        choices: [
            "Clutches of tree frog eggs subjected to mechanical vibrations mimicking a snake's bite hatched up to 30% earlier than undisturbed clutches of the same age.",
            "Tree frog eggs submerged in oxygenated pond water in a laboratory developed at the same rate as eggs kept on humid leaves.",
            "Ponds containing predatory fish had fewer adult tree frogs on surrounding vegetation than fishless ponds.",
            "Clutches laid during dry weeks exhibited higher mortality than clutches laid during weeks with daily rainfall."
        ]
    },
    {
        passage: "Economists studying the adoption of mechanical reapers in the nineteenth-century American Midwest argued that farm size was the decisive threshold: because a horse-drawn reaper represented a substantial fixed capital cost, only farmers cultivating more than a critical acreage of wheat saved enough in harvest wages to justify purchasing the machine.",
        prompt: "Which finding from historical agricultural census records, if true, would most strongly support the economists' argument?",
        choices: [
            "During the 1850s, reaper ownership rose sharply among farms with over 45 acres of wheat while remaining near zero on profitable farms with fewer than 30 acres of wheat, regardless of the farmer's cash savings.",
            "The retail price of mechanical reapers declined by 15% between 1850 and 1870 as competing manufacturers entered the market.",
            "Midwestern farmers planted more corn than wheat on plots adjacent to navigable rivers.",
            "Agricultural laborers in the Midwest earned higher daily wages during the two-week wheat harvest than during winter months."
        ]
    },
    {
        passage: "In a study of how readers process ironic statements, psycholinguists measured eye-movement fixations while participants read short stories ending with either a literal remark or a sarcastic remark. The researchers concluded that comprehending sarcasm requires integrating contextual cues after initial literal parsing, rather than bypassing literal meaning altogether.",
        prompt: "Which finding from the eye-tracking data would best support the researchers' conclusion?",
        choices: [
            "Participants spent the same amount of time during their first pass over the target phrase in both conditions, but made significantly more backward eye movements to the preceding context sentence when the remark was sarcastic.",
            "Participants read stories containing familiar vocabulary faster than stories containing technical jargon.",
            "Participants accurately identified sarcastic remarks 94% of the time on a post-reading comprehension quiz.",
            "Pupil dilation remained constant when participants read literal statements at the beginning of a paragraph."
        ]
    },
    // Q 16–18: Inferences
    {
        passage: "In mammalianhibernators such as thirteen-lined ground squirrels, core body temperature drops to near freezing for weeks at a time, causing synapses in the cerebral cortex to retract partially. Yet when the squirrels arouse briefly every two weeks during winter, they synthesize new synaptic proteins and restore neural connectivity without losing spatial memories formed the previous autumn. This finding implies that _______",
        prompt: "Which choice most logically completes the text?",
        choices: [
            "long-term spatial memories in ground squirrels can persist despite temporary structural retraction of cortical synapses.",
            "hibernating ground squirrels must relearn the locations of their food caches each spring.",
            "periodic winter arousals prevent ground squirrels from surviving temperatures below freezing.",
            "synaptic protein synthesis occurs only when a mammal's core body temperature is near freezing."
        ]
    },
    {
        passage: "When the Clean Air Act Amendments of 1990 established a cap-and-trade system for sulfur dioxide (SO₂) emissions from coal-fired power plants, critics predicted that trading pollution allowances would concentrate emissions in low-income regions where older plants were located. Subsequent atmospheric monitoring revealed, however, that total SO₂ emissions fell faster than mandated and that the largest absolute reductions occurred at the oldest, highest-emitting plants in the Ohio River Valley, suggesting that _______",
        prompt: "Which choice most logically completes the text?",
        choices: [
            "the financial incentive to sell surplus allowances motivated operators of the dirtiest plants to install scrubbers or switch to low-sulfur coal.",
            "older power plants in the Ohio River Valley were exempt from purchasing sulfur dioxide allowances.",
            "cap-and-trade systems are effective only when total electricity demand declines nationwide.",
            "low-sulfur coal was more expensive to transport to the Ohio River Valley than high-sulfur coal."
        ]
    },
    {
        passage: "Astronomers measuring the radial velocities of stars in ultra-faint dwarf galaxies orbiting the Milky Way found that the stars move far too rapidly to be held together solely by the gravitational pull of the galaxies' visible stellar mass. Moreover, unlike larger spiral galaxies, these dwarf galaxies show almost no history of tidal disruption from close encounters with the Milky Way. Together, these observations strongly indicate that _______",
        prompt: "Which choice most logically completes the text?",
        choices: [
            "ultra-faint dwarf galaxies are dominated by massive halos of unseen dark matter that bind their rapidly moving stars.",
            "the stars in ultra-faint dwarf galaxies will disperse into intergalactic space within a few million years.",
            "visible stellar mass accounts for a higher fraction of total mass in dwarf galaxies than in spiral galaxies.",
            "radial velocity measurements systematically underestimate the orbital speeds of distant stars."
        ]
    },
    // Q 19–20: Standard English Conventions
    {
        passage: "In 1912, geophysicist Alfred Wegener proposed that Earth's continents had once been joined in a single supercontinent, Pangaea; _______ inability to identify a physically plausible force capable of propelling continental plates across the mantle led most geologists to reject the theory until seafloor spreading was discovered in the 1960s.",
        prompt: "Which choice completes the text so that it conforms to the conventions of Standard English?",
        choices: [
            "however, his",
            "however; his",
            "however, widget's",
            "however his"
        ]
    },
    {
        passage: "Neither the intricate polyrhythms of West African talking drums nor the harmonic progressions of European impressionist piano music _______ lost on jazz pianist and composer Mary Lou Williams, whose arrangements seamlessly synthesized both traditions.",
        prompt: "Which choice completes the text so that it conforms to the conventions of Standard English?",
        choices: [
            "were",
            "was",
            "has been",
            "is being"
        ]
    },
    // Q 21–22: Rhetorical Synthesis
    {
        passage: "While researching a topic, a student has taken the following notes:<br>• In 1854, a severe cholera outbreak struck the Soho neighborhood of London.<br>• At the time, most medical authorities attributed cholera to 'miasma' (foul air).<br>• Physician John Snow hypothesized that cholera was transmitted through contaminated drinking water.<br>• Snow plotted every fatal case on a street map and found that cases clustered tightly around the public water pump on Broad Street.<br>• He also noted that workers at a nearby brewery who drank only malt liquor—and no water from the Broad Street pump—suffered zero cholera fatalities.",
        prompt: "The student wants to explain how Snow used a control group to strengthen his waterborne-transmission hypothesis. Which choice most effectively uses relevant information from the notes to accomplish this goal?",
        choices: [
            "To bolster his map showing cholera cases clustered around the Broad Street water pump, Snow pointed out that workers at a nearby brewery who didn't drink the pump's water had no cholera deaths.",
            "In 1854, while most medical authorities blamed foul air for London's cholera outbreak, physician John Snow argued that the disease spread through drinking water.",
            "John Snow created a street map of Soho in 1854 that plotted every fatal cholera case near the public water pump on Broad Street.",
            "Medical authorities in 1854 believed cholera was caused by miasma, even after an outbreak struck the Soho neighborhood of London."
        ]
    },
    {
        passage: "While researching a topic, a student has taken the following notes:<br>• High-altitude Andean farmers have cultivated thousands of native potato varieties (<em>Solanum tuberosum</em>) for over 7,000 years.<br>• Bitter potato varieties such as <em>Solanum juzepczukii</em> can withstand frosts as cold as −5°C but contain toxic glycoalkaloids.<br>• To detoxify bitter potatoes, farmers freeze them overnight on open plains and trample them by foot during the day to squeeze out bitter liquid.<br>• After several days of sun-drying, the resulting product, called <em>chuño</em>, is safe to eat and can be stored for up to a decade without spoiling.",
        prompt: "The student wants to emphasize how an agricultural processing technique solves a biological limitation of frost-hardy potatoes. Which choice most effectively uses relevant information from the notes to accomplish this goal?",
        choices: [
            "Although frost-hardy bitter potatoes contain toxic glycoalkaloids, Andean farmers render them safe—and storable for years as <em>chuño</em>—by repeatedly freezing, trampling, and sun-drying them.",
            "Andean farmers have cultivated thousands of potato varieties, including <em>Solanum tuberosum</em> and <em>Solanum juzepczukii</em>, for more than 7,000 years.",
            "<em>Chuño</em> is a sun-dried potato product made in the high Andes that can be stored for up to ten years without spoiling.",
            "Unlike common potatoes, <em>Solanum juzepczukii</em> can survive temperatures as low as −5°C in the high Andes."
        ]
    },
    // Q 23–24: Transitions
    {
        passage: "In quantum computing, superconducting qubits can execute logic gates in mere nanoseconds, far faster than trapped-ion qubits. _______ trapped-ion qubits maintain their quantum coherence for several seconds—thousands of times longer than superconducting qubits—making them less prone to cumulative calculation errors during deep circuits.",
        prompt: "Which choice completes the text with the most logical transition?",
        choices: [
            "Conversely,",
            "Consequently,",
            "For example,",
            "In other words,"
        ]
    },
    {
        passage: "Early translations of the Epic of Gilgamesh relied exclusively on seventh-century BCE Neo-Assyrian tablets excavated from the library of Ashurbanipal at Nineveh. _______ Assyriologists have pieced together older Babylonian fragments from the second millennium BCE, revealing how scribes expanded and reshaped the poem over a thousand years.",
        prompt: "Which choice completes the text with the most logical transition?",
        choices: [
            "In recent decades, though,",
            "For this reason,",
            "Specifically,",
            "Accordingly,"
        ]
    },
    // Q 25–27: Standard English Conventions
    {
        passage: "Having analyzed isotope ratios in fossilized tooth enamel from <em>Australopithecus africanus</em>, paleoanthropologists concluded that the hominin's diet consisted not only of soft forest fruits and leaves _______ of C4 savanna grasses, sedges, and the insects that fed on them.",
        prompt: "Which choice completes the text so that it conforms to the conventions of Standard English?",
        choices: [
            "but also",
            "and also",
            "but, also,",
            "yet also"
        ]
    },
    {
        passage: "Designed by structural engineer Fazlur Rahman Khan in 1969, Chicago's 100-story John Hancock Center pioneered the braced-tube structural system—an exterior steel frame with diagonal cross-bracing that resists lateral wind loads so efficiently that _______ required significantly less structural steel per square foot than conventional skyscrapers of comparable height.",
        prompt: "Which choice completes the text so that it conforms to the conventions of Standard English?",
        choices: [
            "it",
            "they",
            "these",
            "some"
        ]
    },
    {
        passage: "When theJames Webb Space Telescope's primary mirror segments—each coated in a microscopic layer of pure gold to maximize infrared reflectivity—were deployed at the Sun-Earth L2 Lagrange point, _______ aligned to within nanometers by high-precision cryogenic actuators.",
        prompt: "Which choice completes the text so that it conforms to the conventions of Standard English?",
        choices: [
            "they were",
            "it was",
            "which were",
            "being"
        ]
    }
];

// SVG scatterplot for Math Data Analysis question
const suvScatterplotSvg = `
      <div class="mb-4 flex justify-center">
        <svg width="360" height="230" viewBox="0 0 360 230" class="bg-white border border-[#999999]" xmlns="http://www.w3.org/2000/svg">
          <g stroke="#d4d4d4" stroke-width="1">
            <line x1="65" y1="25" x2="325" y2="25"/>
            <line x1="65" y1="53" x2="325" y2="53"/>
            <line x1="65" y1="81" x2="325" y2="81"/>
            <line x1="65" y1="109" x2="325" y2="109"/>
            <line x1="65" y1="137" x2="325" y2="137"/>
            <line x1="65" y1="165" x2="325" y2="165"/>
            <line x1="113" y1="20" x2="113" y2="180"/>
            <line x1="161" y1="20" x2="161" y2="180"/>
            <line x1="209" y1="20" x2="209" y2="180"/>
            <line x1="257" y1="20" x2="257" y2="180"/>
            <line x1="305" y1="20" x2="305" y2="180"/>
          </g>
          <line x1="65" y1="180" x2="332" y2="180" stroke="#111" stroke-width="1.6"/>
          <line x1="65" y1="180" x2="65" y2="15" stroke="#111" stroke-width="1.6"/>
          <path d="M 65 38 Q 165 96 305 142" fill="none" stroke="#222" stroke-width="1.6"/>
          <circle cx="65" cy="38" r="3" fill="#111"/>
          <circle cx="113" cy="68" r="3" fill="#111"/>
          <circle cx="161" cy="91" r="3" fill="#111"/>
          <circle cx="209" cy="112" r="3" fill="#111"/>
          <circle cx="257" cy="127" r="3" fill="#111"/>
          <circle cx="305" cy="143" r="3" fill="#111"/>
          <text x="55" y="193" font-family="KaTeX_Math, Georgia, serif" font-style="italic" font-size="13" fill="#111">O</text>
          <text x="110" y="195" font-family="KaTeX_Main, Georgia, serif" font-size="13" fill="#111">1</text>
          <text x="158" y="195" font-family="KaTeX_Main, Georgia, serif" font-size="13" fill="#111">2</text>
          <text x="206" y="195" font-family="KaTeX_Main, Georgia, serif" font-size="13" fill="#111">3</text>
          <text x="254" y="195" font-family="KaTeX_Main, Georgia, serif" font-size="13" fill="#111">4</text>
          <text x="302" y="195" font-family="KaTeX_Main, Georgia, serif" font-size="13" fill="#111">5</text>
          <text x="335" y="184" font-family="KaTeX_Math, Georgia, serif" font-style="italic" font-size="13" fill="#111">x</text>
          <text x="185" y="215" text-anchor="middle" font-family="KaTeX_Main, Georgia, serif" font-size="13.5" fill="#111">Years after purchase</text>
          <text x="59" y="169" text-anchor="end" font-family="KaTeX_Main, Georgia, serif" font-size="11.5" fill="#111">$5,000</text>
          <text x="59" y="141" text-anchor="end" font-family="KaTeX_Main, Georgia, serif" font-size="11.5" fill="#111">$10,000</text>
          <text x="59" y="113" text-anchor="end" font-family="KaTeX_Main, Georgia, serif" font-size="11.5" fill="#111">$15,000</text>
          <text x="59" y="85" text-anchor="end" font-family="KaTeX_Main, Georgia, serif" font-size="11.5" fill="#111">$20,000</text>
          <text x="59" y="57" text-anchor="end" font-family="KaTeX_Main, Georgia, serif" font-size="11.5" fill="#111">$25,000</text>
        </svg>
      </div>
    `;

// 2. Math Module 1 (22 Questions · 35 min · Easy–medium -> Medium -> Medium–hard)
const mathModule1Questions = [
    // Q 1–3: Algebra: Linear equations
    {
        passage: "",
        prompt: "Lorenzo purchased a box of cereal and some strawberries at the grocery store. Lorenzo paid \\(\\$2\\) for the box of cereal and \\(\\$1.90\\) per pound for the strawberries. If Lorenzo paid a total of \\(\\$9.60\\) for the box of cereal and the strawberries, which of the following equations can be used to find \\(p\\), the number of pounds of strawberries Lorenzo purchased? (Assume there is no sales tax.)",
        choices: [
            "\\(1.90p + 2 = 9.60\\)",
            "\\(1.90p - 2 = 9.60\\)",
            "\\(1.90 + 2p = 9.60\\)",
            "\\(1.90 - 2p = 9.60\\)"
        ]
    },
    {
        passage: "",
        prompt: "If \\(x = 7\\), what is the value of \\(x + 20\\)?",
        choices: ["\\(13\\)", "\\(20\\)", "\\(27\\)", "\\(34\\)"]
    },
    {
        passage: "",
        prompt: "A veterinarian recommends that each day a certain rabbit should eat \\(25\\) calories per pound of the rabbit's weight, plus an additional \\(11\\) calories. Which equation represents this situation, where \\(c\\) is the total number of calories the veterinarian recommends the rabbit should eat each day if the rabbit's weight is \\(x\\) pounds?",
        choices: ["\\(c = 25x\\)", "\\(c = 36x\\)", "\\(c = 11x + 25\\)", "\\(c = 25x + 11\\)"]
    },
    // Q 4–5: Problem-Solving: Ratios, percentages
    {
        passage: "",
        prompt: "Out of \\(300\\) seeds that were planted, \\(80\\%\\) sprouted. How many of these seeds sprouted?",
        choices: ["\\(220\\)", "\\(240\\)", "\\(260\\)", "\\(280\\)"]
    },
    {
        passage: "",
        prompt: "The ratio of green tiles to blue tiles in a mosaic is \\(5\\) to \\(3\\). If there are \\(45\\) blue tiles in the mosaic, how many green tiles are there?",
        choices: ["\\(27\\)", "\\(60\\)", "\\(75\\)", "\\(120\\)"]
    },
    // Q 6–8: Advanced Math: Quadratics
    {
        passage: "",
        prompt: "What are the solutions to the equation \\(x^2 - 8x + 15 = 0\\)?",
        choices: [
            "\\(x = -5\\) and \\(x = -3\\)",
            "\\(x = -5\\) and \\(x = 3\\)",
            "\\(x = 5\\) and \\(x = -3\\)",
            "\\(x = 5\\) and \\(x = 3\\)"
        ]
    },
    {
        passage: "",
        prompt: "In the \\(xy\\)-plane, the graph of the quadratic function \\(f(x) = (x - 4)^2 + 7\\) has its vertex at \\((h, k)\\). What is the value of \\(k\\)?",
        choices: ["\\(-4\\)", "\\(4\\)", "\\(7\\)", "\\(16\\)"]
    },
    {
        passage: "",
        prompt: "Which expression is equivalent to \\(2x^2 + 7x - 15\\)?",
        choices: [
            "\\((2x - 3)(x + 5)\\)",
            "\\((2x + 3)(x - 5)\\)",
            "\\((2x - 5)(x + 3)\\)",
            "\\((2x + 5)(x - 3)\\)"
        ]
    },
    // Q 9–10: Geometry: Angles, triangles
    {
        passage: "",
        prompt: "In right triangle \\(ABC\\), angle \\(C\\) is a right angle and the measure of angle \\(A\\) is \\(38^\\circ\\). What is the measure, in degrees, of angle \\(B\\)?",
        choices: ["\\(42^\\circ\\)", "\\(52^\\circ\\)", "\\(62^\\circ\\)", "\\(142^\\circ\\)"]
    },
    {
        passage: "",
        prompt: "A right triangle has legs of length \\(9\\) centimeters and \\(12\\) centimeters. What is the length, in centimeters, of the hypotenuse?",
        choices: ["\\(13\\)", "\\(15\\)", "\\(18\\)", "\\(21\\)"]
    },
    // Q 11–12: Algebra: Systems of equations
    {
        passage: "",
        prompt: "Which system of linear equations has the solution \\((0, 6)\\)?",
        choices: [
            "\\(\\begin{aligned} y &= 6x \\\\ y &= 5 \\end{aligned}\\)",
            "\\(\\begin{aligned} y &= 6x + 6 \\\\ y &= 5x + 6 \\end{aligned}\\)",
            "\\(\\begin{aligned} y &= 16x + 3 \\\\ y &= 16x + 19 \\end{aligned}\\)",
            "\\(\\begin{aligned} y &= 5 \\\\ y &= 5x + 5 \\end{aligned}\\)"
        ]
    },
    {
        passage: "",
        prompt: "\\[\\begin{aligned} 3x + 2y &= 19 \\\\ x - y &= 3 \\end{aligned}\\]<br>If \\((x, y)\\) is the solution to the given system of equations, what is the value of \\(x\\)?",
        choices: ["\\(2\\)", "\\(4\\)", "\\(5\\)", "\\(7\\)"]
    },
    // Q 13–14: Advanced Math: Functions
    {
        passage: "",
        prompt: "The function \\(g\\) is defined by \\(g(x) = 3x^2 - 5\\). What is the value of \\(g(4)\\)?",
        choices: ["\\(19\\)", "\\(43\\)", "\\(48\\)", "\\(139\\)"]
    },
    {
        passage: "",
        prompt: "The function \\(p(t) = 450(1.04)^t\\) models the population of a certain species of lizard \\(t\\) years after a conservation program began. Which of the following is the best interpretation of \\(450\\) in this context?",
        choices: [
            "The annual percent increase in the lizard population",
            "The estimated lizard population when the conservation program began",
            "The maximum lizard population the habitat can support",
            "The number of lizards added to the population each year"
        ]
    },
    // Q 15–16: Data Analysis: Statistics
    {
        passage: "",
        prompt: suvScatterplotSvg + "Which of the following is closest to the predicted value of the sport utility vehicle \\(3\\) years after it is first purchased?",
        choices: ["\\(\\$9,619\\)", "\\(\\$13,632\\)", "\\(\\$19,320\\)", "\\(\\$23,000\\)"]
    },
    {
        passage: "",
        prompt: "The data set \\(12, 15, 15, 18, 21, 24, 35\\) represents the number of books read by \\(7\\) students during the summer. What is the median number of books read?",
        choices: ["\\(15\\)", "\\(18\\)", "\\(20\\)", "\\(21\\)"]
    },
    // Q 17–18: Geometry: Circles, area, volume
    {
        passage: "",
        prompt: "A circle in the \\(xy\\)-plane has equation \\((x - 3)^2 + (y + 5)^2 = 36\\). What is the radius of the circle?",
        choices: ["\\(3\\)", "\\(5\\)", "\\(6\\)", "\\(36\\)"]
    },
    {
        passage: "",
        prompt: "A right circular cylinder has a radius of \\(4\\) inches and a height of \\(10\\) inches. What is the volume, in cubic inches, of the cylinder?",
        choices: ["\\(40\\pi\\)", "\\(80\\pi\\)", "\\(160\\pi\\)", "\\(400\\pi\\)"]
    },
    // Q 19–20: Advanced Math: Nonlinear equations
    {
        passage: "",
        prompt: "Which expression is equivalent to \\(\\sqrt[7]{x^9 y^9}\\), where \\(x\\) and \\(y\\) are positive?",
        choices: [
            "\\((xy)^{\\frac{7}{9}}\\)",
            "\\((xy)^{\\frac{9}{7}}\\)",
            "\\((xy)^{16}\\)",
            "\\((xy)^{63}\\)"
        ]
    },
    {
        passage: "",
        prompt: "If \\(\\sqrt{2x + 7} = x - 4\\), what is the solution to the equation?",
        choices: ["\\(x = 1\\)", "\\(x = 5\\)", "\\(x = 9\\)", "\\(x = 1 and x = 9\\)"]
    },
    // Q 21–22: Mixed application problems
    {
        passage: "",
        prompt: "A landscaping company charges a fixed delivery fee of \\(\\$45\\) plus \\(\\$32\\) per cubic yard of mulch. If a customer's total bill before tax was \\(\\$269\\) and the mulch was spread evenly over a rectangular garden bed measuring \\(14\\) feet by \\(12\\) feet, how many cubic yards of mulch did the customer purchase?",
        choices: ["\\(6\\)", "\\(7\\)", "\\(8\\)", "\\(9\\)"]
    },
    {
        passage: "",
        prompt: "A projectile is launched upward from a platform. Its height \\(h\\), in meters above the ground, \\(t\\) seconds after launch is given by \\(h(t) = -4.9t^2 + 19.6t + 24.5\\). How many seconds after launch does the projectile hit the ground?",
        choices: ["\\(2\\)", "\\(4\\)", "\\(5\\)", "\\(7\\)"]
    }
];

// 2. Math Module 2 (Hard route · 22 Questions · 35 min · Medium–hard -> Hard -> Very hard)
const mathModule2Questions = [
    // Q 1–2: Algebra: Linear equations and inequalities
    {
        passage: "",
        prompt: "A total of \\(165\\) people contributed to a charity event as either a donor or a volunteer. \\(130\\) people contributed as a donor. How many people contributed as a volunteer?",
        choices: ["\\(35\\)", "\\(130\\)", "\\(165\\)", "\\(330\\)"]
    },
    {
        passage: "",
        prompt: "What value of \\(p\\) satisfies the equation \\(2p + 275 = 325\\)?",
        choices: ["\\(5\\)", "\\(25\\)", "\\(48\\)", "\\(300\\)"]
    },
    // Q 3–4: Problem-Solving: Percentages, ratios, statistics
    {
        passage: "",
        prompt: "The number of raccoons in a \\(131\\)-square-mile area is estimated to be \\(2,358\\). What is the estimated population density, in raccoons per square mile, of this area?",
        choices: ["\\(18\\)", "\\(131\\)", "\\(149\\)", "\\(2,376\\)"]
    },
    {
        passage: "",
        prompt: "A scientist studying the life cycle of dragonflies counted the number of dragonflies in a certain habitat each day for \\(46\\) days. On February \\(15\\), there were \\(99\\) dragonflies in the habitat. The percent increase in the number of dragonflies in the habitat from January \\(1\\) to February \\(15\\) was \\(12.50\\%\\). How many dragonflies were in the habitat on January \\(1\\)?",
        choices: ["\\(88\\)", "\\(87\\)", "\\(12\\)", "\\(8\\)"]
    },
    // Q 5–7: Advanced Math: Quadratics and nonlinear equations
    {
        passage: "",
        prompt: "Rectangle \\(P\\) has an area of \\(72\\) square inches. If a rectangle with an area of \\(20\\) square inches is removed from rectangle \\(P\\), what is the area, in square inches, of the resulting figure?",
        choices: ["\\(92\\)", "\\(84\\)", "\\(80\\)", "\\(52\\)"]
    },
    {
        passage: "",
        prompt: "Which expression is equivalent to \\(23x^3 + 2x^2 + 9x\\)?",
        choices: [
            "\\(23x(x^2 + 2x + 9)\\)",
            "\\(9x(23x^3 + 2x^2 + 1)\\)",
            "\\(x(23x^2 + 2x + 9)\\)",
            "\\(34(x^3 + x^2 + x)\\)"
        ]
    },
    {
        passage: "",
        prompt: "Which expression is equivalent to \\((9x^3 + 5x^2 + 7) + (6x^3 + 5x^2 - 5)\\)?",
        choices: [
            "\\(15x^6 + 5x^2 - 5x - 35\\)",
            "\\(15x^3 + 10x^2 + 2\\)",
            "\\(15x^6 + 5x^2 + 5x + 2\\)",
            "\\(15x^3 + 5x^2 + 5x + 2\\)"
        ]
    },
    // Q 8–9: Geometry: Triangles and circles
    {
        passage: "",
        prompt: "In the \\(xy\\)-plane, the graph of \\(x^2 + y^2 - 10x + 14y + 25 = 0\\) is a circle. What is the length of the diameter of this circle?",
        choices: ["\\(7\\)", "\\(10\\)", "\\(14\\)", "\\(49\\)"]
    },
    {
        passage: "",
        prompt: "In triangle \\(ABC\\), point \\(D\\) lies on side \\(AB\\) and point \\(E\\) lies on side \\(AC\\) such that segment \\(DE\\) is parallel to side \\(BC\\). If \\(AD = 6\\), \\(DB = 9\\), and the area of triangle \\(ADE\\) is \\(24\\), what is the area of trapezoid \\(DBCE\\)?",
        choices: ["\\(36\\)", "\\(60\\)", "\\(126\\)", "\\(150\\)"]
    },
    // Q 10–11: Algebra: Systems of equations
    {
        passage: "",
        prompt: "If \\(8x = 6\\), what is the value of \\(72x\\)?",
        choices: ["\\(3\\)", "\\(15\\)", "\\(54\\)", "\\(57\\)"]
    },
    {
        passage: "",
        prompt: "\\[\\begin{aligned} ax + 6y &= 15 \\\\ 4x - 9y &= -22.5 \\end{aligned}\\]<br>In the given system of equations, \\(a\\) is a constant. If the system has infinitely many solutions, what is the value of \\(a\\)?",
        choices: ["\\(-\\frac{8}{3}\\)", "\\(-\\frac{3}{2}\\)", "\\(\\frac{8}{3}\\)", "\\(6\\)"]
    },
    // Q 12–13: Advanced Math: Functions and exponentials
    {
        passage: "",
        prompt: "An investment account was opened with an initial value of \\(\\$890\\). The value of the account doubled every \\(10\\) years. Which equation represents the value of the account \\(M(t)\\), in dollars, \\(t\\) years after the account was opened?",
        choices: [
            "\\(M(t) = 890\\left(\\frac{1}{2}\\right)^{\\frac{t}{10}}\\)",
            "\\(M(t) = 890\\left(\\frac{1}{10}\\right)^{\\frac{t}{2}}\\)",
            "\\(M(t) = 890(2)^{\\frac{t}{10}}\\)",
            "\\(M(t) = 890(10)^{\\frac{t}{2}}\\)"
        ]
    },
    {
        passage: "",
        prompt: "A radioactive isotope decays exponentially such that its mass is halved every \\(12\\) days. If a sample initially has a mass of \\(320\\) milligrams, which function \\(M(t)\\) gives the remaining mass, in milligrams, after \\(t\\) hours?",
        choices: [
            "\\(M(t) = 320\\left(\\frac{1}{2}\\right)^{\\frac{t}{288}}\\)",
            "\\(M(t) = 320\\left(\\frac{1}{2}\\right)^{\\frac{t}{12}}\\)",
            "\\(M(t) = 320\\left(\\frac{1}{2}\\right)^{24t}\\)",
            "\\(M(t) = 160\\left(\\frac{1}{2}\\right)^{\\frac{t}{288}}\\)"
        ]
    },
    // Q 14–15: Data Analysis: Probability and data interpretation
    {
        passage: "",
        prompt: "\\[-11, -9, 26\\]A data set of three numbers is shown. If a number from this data set is selected at random, what is the probability of selecting a positive number?",
        choices: [
            "\\(0\\)",
            "\\(\\frac{1}{3}\\)",
            "\\(\\frac{2}{3}\\)",
            "\\(1\\)"
        ]
    },
    {
        passage: "",
        prompt: "A random sample of \\(400\\) registered voters in a city showed that \\(232\\) favor Proposition M, with a margin of error of \\(4.5\\%\\) at the \\(95\\%\\) confidence level. If the city has \\(80,000\\) registered voters, which interval is the most reasonable estimate for the total number of registered voters in the city who favor Proposition M?",
        choices: [
            "\\(42,800\\) to \\(50,000\\)",
            "\\(44,600\\) to \\(48,200\\)",
            "\\(36,400\\) to \\(56,400\\)",
            "\\(46,168\\) to \\(46,632\\)"
        ]
    },
    // Q 16–17: Geometry: Volume, area, trigonometry
    {
        passage: "",
        prompt: "In right triangle \\(RST\\), angle \\(S\\) is a right angle and \\(\\cos(R) = \\frac{8}{17}\\). What is the value of \\(\\tan(T)\\)?",
        choices: [
            "\\(\\frac{8}{15}\\)",
            "\\(\\frac{15}{17}\\)",
            "\\(\\frac{15}{8}\\)",
            "\\(\\frac{17}{8}\\)"
        ]
    },
    {
        passage: "",
        prompt: "A solid metal sphere of radius \\(6\\) centimeters is melted down and recast into a right circular cone with a base radius of \\(9\\) centimeters. Assuming no metal is lost, what is the height, in centimeters, of the cone?",
        choices: ["\\(8\\)", "\\(10.67\\)", "\\(12\\)", "\\(16\\)"]
    },
    // Q 18–19: Advanced Math: Complex equations and functions
    {
        passage: "",
        prompt: "For all \\(x > 3\\), the equation \\(\\frac{4x + 5}{x^2 - x - 6} = \\frac{A}{x - 3} + \\frac{B}{x + 2}\\) holds, where \\(A\\) and \\(B\\) are constants. What is the value of \\(A - B\\)?",
        choices: ["\\(2\\)", "\\(4\\)", "\\(5\\)", "\\(6\\)"]
    },
    {
        passage: "",
        prompt: "The polynomial \\(P(x) = x^3 - 7x^2 + kx - 12\\), where \\(k\\) is a constant, is divisible by \\(x - 4\\). What is the remainder when \\(P(x)\\) is divided by \\(x - 2\\)?",
        choices: ["\\(-12\\)", "\\(-6\\)", "\\(0\\)", "\\(4\\)"]
    },
    // Q 20: Algebra / Advanced Math: Applications
    {
        passage: "",
        prompt: "A theater sells tickets at \\(\\$24\\) each and averages \\(300\\) patrons per performance. Market research indicates that for every \\(\\$1.50\\) increase in the ticket price, average attendance decreases by \\(12\\) patrons. What ticket price maximizes the theater's total ticket revenue per performance?",
        choices: ["\\(\\$28.50\\)", "\\(\\$30.00\\)", "\\(\\$30.75\\)", "\\(\\$33.00\\)"]
    },
    // Q 21–22: Mixed advanced problems
    {
        passage: "",
        prompt: "In the \\(xy\\)-plane, a circle with center \\((5, 2)\\) has radius \\(5\\). A line with slope \\(\\frac{3}{4}\\) is tangent to the circle at point \\(Q\\), which has a \\(y\\)-coordinate greater than \\(2\\). What is the \\(x\\)-coordinate of point \\(Q\\)?",
        choices: ["\\(1\\)", "\\(2\\)", "\\(5\\)", "\\(8\\)"]
    },
    {
        passage: "",
        prompt: "Let \\(f(x) = 2x^2 - 12x + 23\\) for all real numbers \\(x\\). If the graph of \\(y = f(x + c)\\) is symmetric with respect to the line \\(x = -2\\), where \\(c\\) is a constant, what is the value of \\(c\\)?",
        choices: ["\\(-5\\)", "\\(-1\\)", "\\(1\\)", "\\(5\\)"]
    }
];

// Helper to render KaTeX inline \(...\) and display \[...\] expressions inside HTML strings
function renderKaTeXInString(str) {
    if (!str || typeof window.katex === 'undefined') return str;
    let out = str.replace(/\\\[([\s\S]*?)\\\]/g, (_, tex) => {
        try {
            return window.katex.renderToString(tex, { throwOnError: false, displayMode: true });
        } catch (e) {
            return tex;
        }
    });
    return out.replace(/\\\(([\s\S]*?)\\\)/g, (_, tex) => {
        try {
            return window.katex.renderToString(tex, { throwOnError: false, displayMode: false });
        } catch (e) {
            return tex;
        }
    });
}

function renderReferenceSheetFormulas() {
    if (typeof window.katex === 'undefined') return;
    document.querySelectorAll('.math-ref-formula').forEach(el => {
        const raw = el.getAttribute('data-latex') || '';
        const lines = raw.split('\\\\');
        el.innerHTML = lines.map(l => {
            try {
                return `<div>${window.katex.renderToString(l.trim(), { throwOnError: false, displayMode: false })}</div>`;
            } catch (e) {
                return `<div>${l}</div>`;
            }
        }).join('');
    });
    document.querySelectorAll('.math-ref-inline').forEach(el => {
        const raw = el.getAttribute('data-latex') || '';
        try {
            el.innerHTML = window.katex.renderToString(raw, { throwOnError: false, displayMode: false });
        } catch (e) { }
    });
}

// =========================================================================
// DESMOS CALCULATOR & REFERENCE SHEET LOGIC (SECTION 2: MATH ONLY)
// =========================================================================
let desmosGraphingInstance = null;
let desmosScientificInstance = null;
let activeDesmosMode = 'graphing';
let mathCalculatorOpen = false;
let mathReferenceOpen = false;
let referenceExpanded = false;

function ensureDesmosInitialized() {
    if (typeof window.Desmos === 'undefined') return;
    const graphEl = document.getElementById('desmosGraphingContainer');
    const sciEl = document.getElementById('desmosScientificContainer');

    if (!desmosGraphingInstance && graphEl) {
        desmosGraphingInstance = window.Desmos.GraphingCalculator(graphEl, {
            keypad: true,
            expressions: true,
            settingsMenu: true,
            zoomButtons: true,
            expressionsTopbar: true,
            border: false,
            fontSize: 13
        });
    }
    if (!desmosScientificInstance && sciEl) {
        desmosScientificInstance = window.Desmos.ScientificCalculator(sciEl, {
            fontSize: 13
        });
    }
}

// Center the Math question column in the space to the right of the calculator.
function syncMathQuestionWorkspaceLayout() {
    const rightPane = document.getElementById('rightQuestionPane');
    const rightInner = document.getElementById('rightQuestionInnerContainer');
    if (!rightPane || !rightInner) return;

    const resetInnerStyles = () => {
        rightInner.style.width = '';
        rightInner.style.maxWidth = '';
        rightInner.style.marginLeft = '';
        rightInner.style.marginRight = '';
        rightInner.style.paddingLeft = '';
        rightInner.style.paddingRight = '';
    };

    if (currentSectionNum !== 2) {
        rightPane.style.paddingLeft = '52px';
        rightPane.style.paddingRight = '56px';
        rightInner.className = 'w-full max-w-[740px]';
        resetInnerStyles();
        return;
    }

    if (mathCalculatorOpen) {
        const calculator = document.getElementById('mathCalculatorModal');
        const paneRect = rightPane.getBoundingClientRect();
        const calculatorRect = calculator?.getBoundingClientRect();
        const calculatorRight = calculatorRect && !calculator.classList.contains('hidden')
            ? Math.max(0, Math.min(paneRect.width, calculatorRect.right - paneRect.left))
            : 0;

        rightPane.style.paddingLeft = `${calculatorRight}px`;
        rightPane.style.paddingRight = '0px';
        rightInner.className = 'w-full pt-2';
        rightInner.style.width = '100%';
        rightInner.style.maxWidth = '656px';
        rightInner.style.marginLeft = 'auto';
        rightInner.style.marginRight = 'auto';
        rightInner.style.paddingLeft = '0px';
        rightInner.style.paddingRight = '0px';
    } else {
        // Calculator closed: centered single-pane Math layout
        rightPane.style.paddingLeft = '28px';
        rightPane.style.paddingRight = '44px';
        rightInner.className = 'w-full max-w-[650px] mx-auto pt-2';
        resetInnerStyles();
    }
}

window.addEventListener('resize', syncMathQuestionWorkspaceLayout);

function switchDesmosMode(mode) {
    activeDesmosMode = mode;
    const gTab = document.getElementById('desmosGraphingTab');
    const sTab = document.getElementById('desmosScientificTab');
    const gCont = document.getElementById('desmosGraphingContainer');
    const sCont = document.getElementById('desmosScientificContainer');

    if (mode === 'graphing') {
        gTab.className = 'px-2.5 py-1 rounded-[3.5px] bg-[#f3f4f6] text-[#111111] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer border-0';
        sTab.className = 'px-2.5 py-1 rounded-[3.5px] bg-transparent text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer border-0 hover:bg-white/10';
        gCont.classList.remove('hidden');
        sCont.classList.add('hidden');
        if (desmosGraphingInstance) desmosGraphingInstance.resize();
    } else {
        sTab.className = 'px-2.5 py-1 rounded-[3.5px] bg-[#f3f4f6] text-[#111111] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer border-0';
        gTab.className = 'px-2.5 py-1 rounded-[3.5px] bg-transparent text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer border-0 hover:bg-white/10';
        sCont.classList.remove('hidden');
        gCont.classList.add('hidden');
        if (desmosScientificInstance) desmosScientificInstance.resize();
    }
}

function toggleMathCalculator(forceState) {
    if (currentSectionNum !== 2) return;
    mathCalculatorOpen = typeof forceState === 'boolean' ? forceState : !mathCalculatorOpen;
    const modal = document.getElementById('mathCalculatorModal');
    const btn = document.getElementById('mathCalculatorBtn');

    if (mathCalculatorOpen) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        btn.className = 'flex flex-col items-center justify-center px-2.5 py-1 rounded-t-[3px] text-[10.5px] font-medium text-[#1d1d1d] bg-[#d8dce6] border-0 border-b-[2.5px] border-[#1d1d1d] cursor-pointer transition-colors';
        ensureDesmosInitialized();
        syncMathQuestionWorkspaceLayout();
        setTimeout(() => {
            if (desmosGraphingInstance) desmosGraphingInstance.resize();
            if (desmosScientificInstance) desmosScientificInstance.resize();
        }, 50);
    } else {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        btn.className = `${currentSectionNum === 2 ? 'flex' : 'hidden'} flex-col items-center justify-center px-2.5 py-1 rounded-t-[3px] text-[10.5px] font-medium text-[#1d1d1d] bg-transparent border-0 border-b-[2.5px] border-transparent cursor-pointer hover:bg-black/5 transition-colors`;
        syncMathQuestionWorkspaceLayout();
    }
}

function toggleMathReference(forceState) {
    if (currentSectionNum !== 2) return;
    mathReferenceOpen = typeof forceState === 'boolean' ? forceState : !mathReferenceOpen;
    const modal = document.getElementById('mathReferenceModal');
    const btn = document.getElementById('mathReferenceBtn');

    if (mathReferenceOpen) {
        renderReferenceSheetFormulas();
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        btn.className = 'flex flex-col items-center justify-center px-2.5 py-1 rounded-t-[3px] text-[10.5px] font-medium text-[#1d1d1d] bg-[#d8dce6] border-0 border-b-[2.5px] border-[#1d1d1d] cursor-pointer transition-colors';
        syncMathQuestionWorkspaceLayout();
    } else {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        btn.className = `${currentSectionNum === 2 ? 'flex' : 'hidden'} flex-col items-center justify-center px-2.5 py-1 rounded-t-[3px] text-[10.5px] font-medium text-[#1d1d1d] bg-transparent border-0 border-b-[2.5px] border-transparent cursor-pointer hover:bg-black/5 transition-colors`;
        syncMathQuestionWorkspaceLayout();
    }
}

function toggleReferenceWidth() {
    const modal = document.getElementById('mathReferenceModal');
    if (!modal) return;
    referenceExpanded = !referenceExpanded;
    modal.style.width = referenceExpanded ? '560px' : '350px';
    syncMathQuestionWorkspaceLayout();
}

// Make Calculator & Reference modals draggable by their dark top header bars
function setupDraggableWindow(modalId, handleId) {
    const modal = document.getElementById(modalId);
    const handle = document.getElementById(handleId);
    if (!modal || !handle) return;
    let dragging = false;
    let startX = 0, startY = 0, origLeft = 0, origTop = 0;

    handle.addEventListener('mousedown', (e) => {
        if (e.target.closest('button')) return;
        dragging = true;
        const rect = modal.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        origLeft = rect.left;
        origTop = rect.top;
        modal.style.right = 'auto';
        modal.style.bottom = 'auto';
        modal.style.left = origLeft + 'px';
        modal.style.top = origTop + 'px';
        modal.style.height = rect.height + 'px';
    });

    window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const newLeft = Math.max(0, Math.min(window.innerWidth - 180, origLeft + dx));
        const newTop = Math.max(56, Math.min(window.innerHeight - 120, origTop + dy));
        modal.style.left = newLeft + 'px';
        modal.style.top = newTop + 'px';
        if (modalId === 'mathCalculatorModal') syncMathQuestionWorkspaceLayout();
    });

    window.addEventListener('mouseup', () => {
        dragging = false;
    });
}

setupDraggableWindow('mathCalculatorModal', 'calcDragHandle');
setupDraggableWindow('mathReferenceModal', 'refDragHandle');

// Bottom-right resize handle for Desmos Calculator
(function setupCalculatorResize() {
    const modal = document.getElementById('mathCalculatorModal');
    const handle = document.getElementById('calcResizeHandle');
    if (!modal || !handle) return;
    let resizing = false;
    let startX = 0, startY = 0, startW = 0, startH = 0;

    handle.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        resizing = true;
        const rect = modal.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        startW = rect.width;
        startH = rect.height;
        modal.style.bottom = 'auto';
        modal.style.height = startH + 'px';
    });

    window.addEventListener('mousemove', (e) => {
        if (!resizing) return;
        const newW = Math.max(260, Math.min(window.innerWidth - 20, startW + (e.clientX - startX)));
        const newH = Math.max(240, Math.min(window.innerHeight - 70, startH + (e.clientY - startY)));
        modal.style.width = newW + 'px';
        modal.style.height = newH + 'px';
        syncMathQuestionWorkspaceLayout();
        if (desmosGraphingInstance) desmosGraphingInstance.resize();
        if (desmosScientificInstance) desmosScientificInstance.resize();
    });

    window.addEventListener('mouseup', () => {
        resizing = false;
    });
})();

// =========================================================================
// EXAM ENGINE STATE & FUNCTIONS (00:38 - 00:56)
// =========================================================================
let currentSectionNum = 1; // 1 = Reading and Writing (27 Qs), 2 = Math (22 Qs)
let currentModuleNum = 1;  // 1 or 2
let currentQuestionIdx = 0;
let inCheckYourWorkView = false;
let testStartedNotificationSent = false;
let testCompletedNotificationSent = false;
const notifiedModuleStarts = new Set();
let eliminatorModeActive = false;
let examTimerSeconds = 32 * 60;
let examTimerInterval = null;
let timerVisible = true;
let highlightModeActive = false;
let highlightTooltipTimer = null;
let activeHighlightEl = null;
let pendingSelectionRange = null;
let pendingSelectionContainer = null;
let lastUsedHighlightColor = 'yellow';
let justCreatedHighlight = false;

function getDropletSvgIcon(color) {
    const fillMap = {
        yellow: '#e3be24',
        blue: '#67c1f0',
        pink: '#ec93c8'
    };
    const fillColor = fillMap[color] || '#e3be24';
    return `<svg width="13" height="15" viewBox="0 0 14 16" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M7 2.1C7 2.1 11.0 7.0 11.0 10.1C11.0 12.35 9.25 14.1 7 14.1C4.75 14.1 3.0 12.35 3.0 10.1C3.0 7.0 7 2.1 7 2.1Z" fill="${fillColor}" stroke="#1a1a1a" stroke-width="0.95" stroke-linejoin="round"/>
        <path d="M7.2 12.15C8.15 12.05 8.85 11.25 8.95 10.15" stroke="#1a1a1a" stroke-width="0.9" stroke-linecap="round" fill="none"/>
      </svg>`;
}

function createModuleState(qCount) {
    return {
        totalQuestions: qCount,
        answers: Array(qCount).fill(null),
        flagged: Array(qCount).fill(false),
        eliminated: Array.from({ length: qCount }, () => [false, false, false, false]),
        passageHTML: Array(qCount).fill(null),
        promptHTML: Array(qCount).fill(null),
        choicesHTML: Array.from({ length: qCount }, () => [null, null, null, null])
    };
}

const moduleState = {
    '1_1': createModuleState(27),
    '1_2': createModuleState(27),
    '2_1': createModuleState(22),
    '2_2': createModuleState(22)
};

function getActiveStateKey() {
    return `${currentSectionNum}_${currentModuleNum}`;
}

function getActiveModuleState() {
    return moduleState[getActiveStateKey()];
}

function getActiveQuestionCount() {
    return currentSectionNum === 1 ? 27 : 22;
}

function getActiveSectionTitle() {
    return currentSectionNum === 1
        ? `Section 1, Module ${currentModuleNum}: Reading and Writing`
        : `Section 2, Module ${currentModuleNum}: Math`;
}

function toggleHighlightMode(forceState) {
    highlightModeActive = typeof forceState === 'boolean' ? forceState : !highlightModeActive;
    const btn = document.getElementById('highlightsNotesBtn');
    const tooltip = document.getElementById('highlightModeTooltip');
    const examWorkspace = document.getElementById('examQuestionSplitWorkspace');

    if (highlightModeActive) {
        if (btn) {
            btn.className = 'flex flex-col items-center justify-center px-2.5 py-1 rounded-t-[3px] text-[10.5px] font-medium text-[#1d1d1d] bg-[#e6e7e9] border-0 border-b-[2.5px] border-[#1d1d1d] cursor-pointer transition-colors';
        }
        if (examWorkspace) {
            examWorkspace.classList.add('highlight-mode-on', 'highlight-mode-active');
        }
        if (tooltip) {
            tooltip.classList.remove('hidden');
            if (highlightTooltipTimer) clearTimeout(highlightTooltipTimer);
            highlightTooltipTimer = setTimeout(() => {
                tooltip.classList.add('hidden');
            }, 4200);
        }
    } else {
        if (btn) {
            btn.className = 'flex flex-col items-center justify-center px-2.5 py-1 rounded-t-[3px] text-[10.5px] font-medium text-[#1d1d1d] bg-transparent border-0 border-b-[2.5px] border-transparent cursor-pointer hover:bg-[#ebebeb] transition-colors';
        }
        if (examWorkspace) {
            examWorkspace.classList.remove('highlight-mode-on', 'highlight-mode-active');
        }
        if (tooltip) {
            tooltip.classList.add('hidden');
        }
        closeHighlightEditor();
    }
}
// Global mouseup handler inside the exam workspace for both Highlight Mode ON and OFF (SECTION 1 ONLY)
document.addEventListener('mouseup', (e) => {
    if (currentSectionNum !== 1) return; // Math section has NO highlighting
    const pop = document.getElementById('highlightEditorPopover');
    if (pop && pop.contains(e.target)) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;

    const rawRange = sel.getRangeAt(0);
    const selectedText = rawRange.toString();
    if (!selectedText || !selectedText.trim()) return;

    const passageEl = document.getElementById('passageTextContainer');
    const promptEl = document.getElementById('questionPromptText');
    const choicesEl = document.getElementById('choicesListContainer');

    let targetContainer = null;
    if (passageEl && (passageEl.contains(rawRange.commonAncestorContainer) || rawRange.intersectsNode(passageEl))) {
        targetContainer = passageEl.querySelector('.exam-text-target') || passageEl;
    } else if (promptEl && (promptEl.contains(rawRange.commonAncestorContainer) || rawRange.intersectsNode(promptEl))) {
        targetContainer = promptEl.querySelector('.exam-text-target') || promptEl;
    } else if (choicesEl && (choicesEl.contains(rawRange.commonAncestorContainer) || rawRange.intersectsNode(choicesEl))) {
        const startEl = rawRange.startContainer.nodeType === 1 ? rawRange.startContainer : rawRange.startContainer.parentElement;
        const endEl = rawRange.endContainer.nodeType === 1 ? rawRange.endContainer : rawRange.endContainer.parentElement;
        const choiceSpan = startEl?.closest('.choice-text-span') || endEl?.closest('.choice-text-span');
        if (choiceSpan) targetContainer = choiceSpan;
    }

    if (!targetContainer) return;

    // Clamp selection range boundaries inside targetContainer if drag started/ended slightly outside
    const range = rawRange.cloneRange();
    if (!targetContainer.contains(range.startContainer)) {
        range.setStart(targetContainer, 0);
    }
    if (!targetContainer.contains(range.endContainer)) {
        range.setEnd(targetContainer, targetContainer.childNodes.length);
    }
    if (range.collapsed || !range.toString().trim()) return;

    justCreatedHighlight = true;
    setTimeout(() => { justCreatedHighlight = false; }, 260);

    if (highlightModeActive) {
        // When Highlights & Notes is ON: automatically create the highlight and open the pill toolbar with the active color droplet
        applySelectionHighlight(range, targetContainer, lastUsedHighlightColor);
    } else {
        // When Highlights & Notes is OFF: keep the light-blue text selection and pop up the pill toolbar with no color circle selected
        pendingSelectionRange = range.cloneRange();
        pendingSelectionContainer = targetContainer;
        activeHighlightEl = null;
        openPillToolbarForRange(pendingSelectionRange);
    }
});

function applySelectionHighlight(range, container, colorToUse, underlineStyle = 'none', openNote = false) {
    const selectedText = range.toString();
    if (!selectedText || !selectedText.trim()) return null;

    const tooltip = document.getElementById('highlightModeTooltip');
    if (tooltip) tooltip.classList.add('hidden');

    const span = document.createElement('span');
    span.className = 'bb-highlightSpan';
    span.setAttribute('data-color', colorToUse || lastUsedHighlightColor);
    span.setAttribute('data-underline', underlineStyle);
    span.setAttribute('data-note', '');

    try {
        range.surroundContents(span);
    } catch (err) {
        const fragment = range.extractContents();
        fragment.querySelectorAll('.bb-highlightSpan').forEach(nested => {
            const parent = nested.parentNode;
            while (nested.firstChild) parent.insertBefore(nested.firstChild, nested);
            parent.removeChild(nested);
        });
        span.appendChild(fragment);
        range.insertNode(span);
    }

    const sel = window.getSelection();
    if (sel) sel.removeAllRanges();

    pendingSelectionRange = null;
    pendingSelectionContainer = null;

    bindHighlightEvents(container);
    persistQuestionHighlights();
    openHighlightEditor(span, openNote);
    return span;
}

function bindHighlightEvents(container) {
    if (!container) return;
    const spans = container.querySelectorAll('.bb-highlightSpan');
    spans.forEach(sp => {
        sp.onclick = (e) => {
            e.stopPropagation();
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed) return;
            pendingSelectionRange = null;
            pendingSelectionContainer = null;
            openHighlightEditor(sp, false);
        };
    });
}

function persistQuestionHighlights() {
    if (currentSectionNum !== 1) return;
    const state = getActiveModuleState();
    const passageEl = document.getElementById('passageTextContainer');
    const promptEl = document.getElementById('questionPromptText');
    if (passageEl) state.passageHTML[currentQuestionIdx] = passageEl.innerHTML;
    if (promptEl) state.promptHTML[currentQuestionIdx] = promptEl.innerHTML;
    document.querySelectorAll('#choicesListContainer .choice-text-span').forEach((span, idx) => {
        state.choicesHTML[currentQuestionIdx][idx] = span.innerHTML;
    });
}

function updateHighlightToolbarUI(spanEl) {
    const color = spanEl ? (spanEl.getAttribute('data-color') || '') : '';
    const underlineVal = spanEl ? (spanEl.getAttribute('data-underline') || 'none') : 'none';

    const yBtn = document.getElementById('hlSwatchYellow');
    const bBtn = document.getElementById('hlSwatchBlue');
    const pBtn = document.getElementById('hlSwatchPink');
    const uBtn = document.getElementById('hlUnderlineBtn');

    if (yBtn) {
        yBtn.className = `w-[29px] h-[29px] rounded-full bg-[#efe19c] cursor-pointer flex items-center justify-center p-0 transition-transform hover:scale-105 ${color === 'yellow' ? 'border-[2px] border-[#333333]' : 'border border-[#666666]'}`;
        yBtn.innerHTML = color === 'yellow' ? getDropletSvgIcon('yellow') : '';
    }
    if (bBtn) {
        bBtn.className = `w-[29px] h-[29px] rounded-full bg-[#cce3f0] cursor-pointer flex items-center justify-center p-0 transition-transform hover:scale-105 ${color === 'blue' ? 'border-[2px] border-[#333333]' : 'border border-[#666666]'}`;
        bBtn.innerHTML = color === 'blue' ? getDropletSvgIcon('blue') : '';
    }
    if (pBtn) {
        pBtn.className = `w-[29px] h-[29px] rounded-full bg-[#f2d5e5] cursor-pointer flex items-center justify-center p-0 transition-transform hover:scale-105 ${color === 'pink' ? 'border-[2px] border-[#333333]' : 'border border-[#666666]'}`;
        pBtn.innerHTML = color === 'pink' ? getDropletSvgIcon('pink') : '';
    }
    if (uBtn) {
        uBtn.className = `h-[29px] px-1.5 rounded-[5px] text-[#1d1d1d] flex items-center justify-center gap-0.5 cursor-pointer border-0 ${underlineVal !== 'none' && underlineVal !== 'false' ? 'bg-gray-200' : 'bg-transparent hover:bg-gray-100'}`;
    }
}

function positionPillToolbarAboveRect(rect) {
    const pop = document.getElementById('highlightEditorPopover');
    if (!pop) return;
    const popRect = pop.getBoundingClientRect();
    let topPos = rect.top - popRect.height - 8;
    if (topPos < 58) {
        topPos = rect.bottom + 8;
    }
    const leftPos = Math.max(16, Math.min(window.innerWidth - popRect.width - 16, rect.left + (rect.width / 2) - (popRect.width / 2)));
    pop.style.top = topPos + 'px';
    pop.style.left = leftPos + 'px';
}

function openPillToolbarForRange(range) {
    const pop = document.getElementById('highlightEditorPopover');
    const noteDrawer = document.getElementById('highlightNoteDrawer');
    if (!pop) return;
    noteDrawer.classList.add('hidden');
    updateHighlightToolbarUI(null);
    pop.classList.remove('hidden');
    pop.classList.add('flex');
    const rect = range.getBoundingClientRect();
    positionPillToolbarAboveRect(rect);
}

function openHighlightEditor(spanEl, showNoteImmediately) {
    document.querySelectorAll('.bb-highlightSpan.active-editing').forEach(el => el.classList.remove('active-editing'));
    activeHighlightEl = spanEl;
    spanEl.classList.add('active-editing');

    const pop = document.getElementById('highlightEditorPopover');
    const noteInput = document.getElementById('highlightNoteInput');
    const noteDrawer = document.getElementById('highlightNoteDrawer');
    const existingNote = spanEl.getAttribute('data-note') || '';
    noteInput.value = existingNote;

    if (showNoteImmediately || existingNote.trim().length > 0) {
        noteDrawer.classList.remove('hidden');
    } else {
        noteDrawer.classList.add('hidden');
    }

    updateHighlightToolbarUI(spanEl);
    pop.classList.remove('hidden');
    pop.classList.add('flex');

    const rect = spanEl.getBoundingClientRect();
    positionPillToolbarAboveRect(rect);
}

function handleToolbarColorClick(color) {
    lastUsedHighlightColor = color;
    if (!activeHighlightEl && pendingSelectionRange && pendingSelectionContainer) {
        applySelectionHighlight(pendingSelectionRange, pendingSelectionContainer, color, 'none', false);
        return;
    }
    setActiveHighlightColor(color);
}

function handleToolbarUnderlineClick() {
    if (!activeHighlightEl && pendingSelectionRange && pendingSelectionContainer) {
        applySelectionHighlight(pendingSelectionRange, pendingSelectionContainer, lastUsedHighlightColor, 'solid', false);
        return;
    }
    toggleActiveHighlightUnderline();
}

function handleToolbarNoteClick() {
    if (!activeHighlightEl && pendingSelectionRange && pendingSelectionContainer) {
        applySelectionHighlight(pendingSelectionRange, pendingSelectionContainer, lastUsedHighlightColor, 'none', true);
        return;
    }
    toggleHighlightNoteBox();
}

function toggleHighlightNoteBox() {
    const noteDrawer = document.getElementById('highlightNoteDrawer');
    const noteInput = document.getElementById('highlightNoteInput');
    if (!noteDrawer) return;
    noteDrawer.classList.toggle('hidden');
    if (!noteDrawer.classList.contains('hidden') && noteInput) {
        setTimeout(() => noteInput.focus(), 30);
    }
}

function closeHighlightEditor() {
    document.querySelectorAll('.bb-highlightSpan.active-editing').forEach(el => el.classList.remove('active-editing'));
    activeHighlightEl = null;
    pendingSelectionRange = null;
    pendingSelectionContainer = null;
    const pop = document.getElementById('highlightEditorPopover');
    if (pop) {
        pop.classList.add('hidden');
        pop.classList.remove('flex');
    }
}

function setActiveHighlightColor(color) {
    if (!activeHighlightEl) return;
    lastUsedHighlightColor = color;
    activeHighlightEl.setAttribute('data-color', color);
    updateHighlightToolbarUI(activeHighlightEl);
    persistQuestionHighlights();
}

function toggleActiveHighlightUnderline() {
    if (!activeHighlightEl) return;
    const order = ['none', 'solid', 'dashed', 'dotted'];
    const current = activeHighlightEl.getAttribute('data-underline') || 'none';
    const idx = order.indexOf(current === 'false' ? 'none' : current);
    const next = order[(idx + 1) % order.length];
    activeHighlightEl.setAttribute('data-underline', next);
    updateHighlightToolbarUI(activeHighlightEl);
    persistQuestionHighlights();
}

function saveActiveHighlightNote() {
    if (!activeHighlightEl) return;
    const val = document.getElementById('highlightNoteInput').value;
    activeHighlightEl.setAttribute('data-note', val);
    activeHighlightEl.title = val;
    if (val.trim()) {
        activeHighlightEl.classList.add('has-note');
    } else {
        activeHighlightEl.classList.remove('has-note');
    }
    persistQuestionHighlights();
}

function deleteActiveHighlight() {
    if (!activeHighlightEl) {
        const sel = window.getSelection();
        if (sel) sel.removeAllRanges();
        closeHighlightEditor();
        return;
    }
    const parent = activeHighlightEl.parentNode;
    while (activeHighlightEl.firstChild) {
        parent.insertBefore(activeHighlightEl.firstChild, activeHighlightEl);
    }
    parent.removeChild(activeHighlightEl);
    parent.normalize();
    closeHighlightEditor();
    persistQuestionHighlights();
}

// Close highlight editor when clicking outside of it or a highlight
document.addEventListener('mousedown', (e) => {
    const pop = document.getElementById('highlightEditorPopover');
    if (!pop || pop.classList.contains('hidden')) return;
    if (!pop.contains(e.target) && !e.target.closest('.bb-highlightSpan')) {
        closeHighlightEditor();
    }
});

function launchExamModule(modNum, secNum = 1) {
    activateExamCameraIndicator();
    initRealBatteryIndicator();
    currentSectionNum = secNum;
    currentModuleNum = modNum;
    currentQuestionIdx = 0;
    inCheckYourWorkView = false;
    examTimerSeconds = (secNum === 1 ? 32 : 35) * 60;
    timerVisible = true;

    if (!testStartedNotificationSent) {
        testStartedNotificationSent = true;
        void sendStatus('started', 'Practice test started.');
    }
    const moduleKey = `${secNum}_${modNum}`;
    if (!notifiedModuleStarts.has(moduleKey)) {
        notifiedModuleStarts.add(moduleKey);
        const event = 'module_started';
        const sectionName = secNum === 1 ? 'Reading & Writing' : 'Math';
        void sendEvent(event, `${sectionName} module ${modNum} started.`);
    }

    const secTitle = getActiveSectionTitle();
    document.getElementById('examHeaderTitle').textContent = secTitle;
    document.getElementById('reviewCardTitle').textContent = `${secTitle} Questions`;

    // Section 1 (Reading & Writing) vs Section 2 (Math) Toolbar, Directions & Layout
    const leftPane = document.getElementById('leftPassagePane');
    const resizer = document.getElementById('splitResizer');
    const rightInner = document.getElementById('rightQuestionInnerContainer');
    const hlWrapper = document.getElementById('highlightsNotesWrapper');
    const calcBtn = document.getElementById('mathCalculatorBtn');
    const refBtn = document.getElementById('mathReferenceBtn');
    const dirBody = document.getElementById('directionsModalBody');

    if (secNum === 2) {
        // Math Section: Hide Highlights & Notes, Show Calculator & Reference, Centered Single-Pane Layout
        toggleHighlightMode(false);
        if (hlWrapper) hlWrapper.classList.add('hidden');
        if (calcBtn) {
            calcBtn.classList.remove('hidden');
            calcBtn.classList.add('flex');
        }
        if (refBtn) {
            refBtn.classList.remove('hidden');
            refBtn.classList.add('flex');
        }
        if (leftPane) leftPane.classList.add('hidden');
        if (resizer) resizer.classList.add('hidden');
        syncMathQuestionWorkspaceLayout();
        if (dirBody) {
            dirBody.innerHTML = `
            <p class="m-0">The questions in this section address a number of important math skills.</p>
            <p class="m-0">Use of a calculator is permitted for all questions. A reference sheet, calculator, and these directions can be accessed throughout the test.</p>
            <p class="m-0">Unless otherwise indicated:</p>
            <ul class="list-disc pl-6 space-y-1 m-0">
              <li>All variables and expressions represent real numbers.</li>
              <li>Figures provided are drawn to scale.</li>
              <li>All figures lie in a plane.</li>
              <li>The domain of a given function <i>f</i> is the set of all real numbers <i>x</i> for which <i>f</i>(<i>x</i>) is a real number.</li>
            </ul>
          `;
        }
    } else {
        // Reading & Writing Section: Show Highlights & Notes, Hide Calculator & Reference, Split-Pane Layout
        toggleMathCalculator(false);
        toggleMathReference(false);
        if (hlWrapper) hlWrapper.classList.remove('hidden');
        if (calcBtn) {
            calcBtn.classList.add('hidden');
            calcBtn.classList.remove('flex');
        }
        if (refBtn) {
            refBtn.classList.add('hidden');
            refBtn.classList.remove('flex');
        }
        if (leftPane) leftPane.classList.remove('hidden');
        if (resizer) resizer.classList.remove('hidden');
        syncMathQuestionWorkspaceLayout();
        if (dirBody) {
            dirBody.innerHTML = `
            <p class="m-0">The questions in this section address a number of important reading and writing skills. Each question includes one or more passages, which may include a table or graph. Read each passage and question carefully, and then choose the best answer to the question based on the passage(s).</p>
            <p class="m-0">All questions in this section are multiple-choice with four answer choices. Each question has a single best answer.</p>
          `;
        }
    }

    showAppView('screenExam');
    showQuestionWorkspace();
    renderCurrentQuestion();
    startExamCountdown();

    // Render closed first, then pop open Directions modal after 180ms on Section 1 Module 1
    toggleDirectionsModal(false);
    if (secNum === 1 && modNum === 1) {
        setTimeout(() => {
            toggleDirectionsModal(true);
        }, 180);
    }
}

function startExamCountdown() {
    if (examTimerInterval) clearInterval(examTimerInterval);
    updateExamTimerUI();
    examTimerInterval = setInterval(() => {
        if (examTimerSeconds > 0) {
            examTimerSeconds--;
            updateExamTimerUI();
            if (examTimerSeconds === 0) {
                clearInterval(examTimerInterval);
                examTimerInterval = null;
                toggleDirectionsModal(false);
                toggleQuestionNavPopover(false);
                closeHighlightEditor();
                toggleMathCalculator(false);
                toggleMathReference(false);
                triggerModuleOverTransition();
            }
        }
    }, 1000);
}

function updateExamTimerUI() {
    const mins = Math.floor(examTimerSeconds / 60);
    const secs = examTimerSeconds % 60;
    const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    const timerEl = document.getElementById('examTimerDisplay');
    if (timerVisible) {
        timerEl.textContent = formatted;
    }
}

function toggleExamTimerVisibility() {
    timerVisible = !timerVisible;
    const timerEl = document.getElementById('examTimerDisplay');
    const btn = document.getElementById('toggleTimerBtn');
    if (timerVisible) {
        btn.textContent = 'Hide';
        updateExamTimerUI();
    } else {
        timerEl.innerHTML = '<svg class="w-4 h-4 my-0.5 text-[#4b5563]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>';
        btn.textContent = 'Show';
    }
}

function toggleDirectionsModal(forceState) {
    const pop = document.getElementById('directionsModal');
    const backdrop = document.getElementById('directionsBackdrop');
    const caret = document.getElementById('directionsCaret');
    const isHidden = pop.classList.contains('hidden');
    const shouldOpen = typeof forceState === 'boolean' ? forceState : isHidden;

    if (shouldOpen) {
        pop.classList.remove('hidden');
        pop.classList.add('flex');
        if (backdrop) backdrop.classList.remove('hidden');
        caret.style.transform = 'rotate(180deg)';
    } else {
        pop.classList.add('hidden');
        pop.classList.remove('flex');
        if (backdrop) backdrop.classList.add('hidden');
        caret.style.transform = 'rotate(0deg)';
    }
}

function showQuestionWorkspace() {
    inCheckYourWorkView = false;
    document.getElementById('examQuestionSplitWorkspace').classList.remove('hidden');
    document.getElementById('examQuestionSplitWorkspace').classList.add('flex');
    document.getElementById('examReviewView').classList.add('hidden');
    document.getElementById('examReviewView').classList.remove('flex');
    document.getElementById('footerQuestionPillWrapper').classList.remove('hidden');
}

function openCheckYourWorkScreen() {
    inCheckYourWorkView = true;
    toggleDirectionsModal(false);
    toggleQuestionNavPopover(false);
    document.getElementById('examQuestionSplitWorkspace').classList.add('hidden');
    document.getElementById('examQuestionSplitWorkspace').classList.remove('flex');
    document.getElementById('examReviewView').classList.remove('hidden');
    document.getElementById('examReviewView').classList.add('flex');
    document.getElementById('footerQuestionPillWrapper').classList.add('hidden');
    document.getElementById('examBackBtn').classList.remove('hidden');

    renderCheckYourWorkGrid();
}

function toggleQuestionNavPopover(forceState) {
    const pop = document.getElementById('questionNavPopover');
    const caret = document.getElementById('footerQuestionPillCaret');
    if (!pop) return;
    const isHidden = pop.classList.contains('hidden');
    const shouldOpen = typeof forceState === 'boolean' ? forceState : isHidden;

    if (shouldOpen) {
        pop.classList.remove('hidden');
        updateUnansweredLegendIcons();
        renderQuestionNavPopoverGrid();
        if (caret) caret.style.transform = 'rotate(180deg)';
    } else {
        pop.classList.add('hidden');
        if (caret) caret.style.transform = 'rotate(0deg)';
    }
}

// Exact 1-physical-pixel bitmap generator for unanswered dashed squares so all 4 sides and all boxes have 2 L-shaped corners + 5 evenly spaced inner dashes
const dashedBoxUrlCache = {};

function getExactDashedBoxDataUrl(boxSize = 32, dashCount = 5) {
    const dpr = window.devicePixelRatio || 1;
    const key = `${boxSize}_${dashCount}_${dpr}_v2`;
    if (dashedBoxUrlCache[key]) return dashedBoxUrlCache[key];

    const W = Math.round(boxSize * dpr);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = W;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#222222';

    // Exact Bluebook 32px grid ratio:
    // 2 corner legs (2.5u each) + 5 inner dashes (3.0u each) + 6 gaps (2.0u each) = 32.0u
    // For legend (dashCount === 3 on 16px): 2 corner legs (2u) + 3 dashes (2.4u) + 4 gaps (1.2u) = 16.0u
    const totalUnits = dashCount === 5 ? 32 : 16;
    const cornerUnit = dashCount === 5 ? 2.5 : 2.0;
    const dashUnit = dashCount === 5 ? 3.0 : 2.4;
    const gapUnit = dashCount === 5 ? 2.0 : 1.2;

    const scale = W / totalUnits;
    const c = Math.max(2, Math.round(cornerUnit * scale));
    const dashLenPx = Math.max(2, Math.round(dashUnit * scale));

    // 4 symmetrical L-shaped corners (each 1 physical pixel thick)
    // Top-left
    ctx.fillRect(0, 0, c, 1);
    ctx.fillRect(0, 0, 1, c);
    // Top-right
    ctx.fillRect(W - c, 0, c, 1);
    ctx.fillRect(W - 1, 0, 1, c);
    // Bottom-right
    ctx.fillRect(W - c, W - 1, c, 1);
    ctx.fillRect(W - 1, W - c, 1, c);
    // Bottom-left
    ctx.fillRect(0, W - 1, c, 1);
    ctx.fillRect(0, W - c, 1, c);

    // Draw exactly dashCount (5) inner dashes on all 4 sides
    for (let i = 0; i < dashCount; i++) {
        const startUnit = cornerUnit + gapUnit + i * (dashUnit + gapUnit);
        const pos = Math.round(startUnit * scale);
        // Top edge
        ctx.fillRect(pos, 0, dashLenPx, 1);
        // Bottom edge
        ctx.fillRect(pos, W - 1, dashLenPx, 1);
        // Left edge
        ctx.fillRect(0, pos, 1, dashLenPx);
        // Right edge
        ctx.fillRect(W - 1, pos, 1, dashLenPx);
    }

    const url = canvas.toDataURL('image/png');
    dashedBoxUrlCache[key] = url;
    return url;
}

function getExactDashedBoxSvg(boxSize = 32) {
    const url = getExactDashedBoxDataUrl(boxSize, 5);
    return `<img src="${url}" alt="" class="dashed-box-bitmap absolute inset-0 w-full h-full pointer-events-none select-none block" style="image-rendering: pixelated; image-rendering: crisp-edges;" />`;
}

function getExactLegendDashedBoxSvg() {
    const url = getExactDashedBoxDataUrl(16, 3);
    return `<img src="${url}" alt="" class="dashed-box-bitmap w-full h-full pointer-events-none select-none block" style="image-rendering: pixelated; image-rendering: crisp-edges;" />`;
}

// Snap grid container and every box bitmap to exact integer physical device pixels
function snapContainerToDevicePixels(container) {
    if (!container) return;
    const dpr = window.devicePixelRatio || 1;
    container.style.transform = 'none';
    const rect = container.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    const subX = (Math.round(rect.left * dpr) - rect.left * dpr) / dpr;
    const subY = (Math.round(rect.top * dpr) - rect.top * dpr) / dpr;
    container.style.transform = `translate(${subX.toFixed(4)}px, ${subY.toFixed(4)}px)`;

    container.querySelectorAll('.dashed-box-bitmap').forEach(img => {
        img.style.transform = 'none';
        const r = img.getBoundingClientRect();
        const ix = (Math.round(r.left * dpr) - r.left * dpr) / dpr;
        const iy = (Math.round(r.top * dpr) - r.top * dpr) / dpr;
        if (Math.abs(ix) > 0.001 || Math.abs(iy) > 0.001) {
            img.style.transform = `translate(${ix.toFixed(4)}px, ${iy.toFixed(4)}px)`;
        }
    });
}

function updateUnansweredLegendIcons() {
    document.querySelectorAll('.unanswered-legend-icon').forEach(el => {
        el.innerHTML = getExactLegendDashedBoxSvg();
        snapContainerToDevicePixels(el);
    });
}

function renderQuestionNavPopoverGrid() {
    const grid = document.getElementById('navPopoverGrid');
    const title = document.getElementById('navPopoverTitle');
    if (!grid) return;
    const totalQ = getActiveQuestionCount();
    if (title) title.textContent = `${getActiveSectionTitle()} Questions`;
    grid.innerHTML = '';
    const state = getActiveModuleState();

    for (let i = 0; i < totalQ; i++) {
        const isAnswered = state.answers[i] !== null;
        const isFlagged = state.flagged[i];
        const isCurrent = i === currentQuestionIdx;

        const btn = document.createElement('button');
        btn.type = 'button';
        if (isAnswered) {
            btn.className = 'w-[26px] h-[26px] bg-[#2848c6] text-white font-bold text-[17px] tracking-[-0.03em] flex items-center justify-center cursor-pointer border-0 relative select-none hover:bg-[#1f39a3] p-0';
            btn.innerHTML = `<span class="leading-none ${isCurrent ? '-translate-y-[1.5px]' : ''}">${i + 1}</span>${isCurrent ? `<span class="absolute bottom-[2.5px] left-1/2 -translate-x-1/2 ${i + 1 >= 10 ? 'w-[17px]' : 'w-[11px]'} h-[1.8px] bg-white"></span>` : ''}`;
        } else {
            btn.className = 'w-[26px] h-[26px] bg-transparent text-[#2848c6] font-bold text-[17px] tracking-[-0.03em] flex items-center justify-center cursor-pointer border-0 relative select-none p-0';
            btn.innerHTML = `${getExactDashedBoxSvg(26)}<span class="relative z-10 leading-none ${isCurrent ? '-translate-y-[1.5px]' : ''}">${i + 1}</span>${isCurrent ? `<span class="absolute bottom-[2.5px] left-1/2 -translate-x-1/2 ${i + 1 >= 10 ? 'w-[17px]' : 'w-[11px]'} h-[1.8px] bg-[#2848c6] z-10"></span>` : ''}`;
        }

        if (isCurrent && isFlagged) {
            // Both Current pin and For Review red bookmark side-by-side above the top border
            const dualBadge = document.createElement('span');
            dualBadge.className = 'absolute -top-[14px] left-0 right-0 flex items-center justify-between px-[0.5px] pointer-events-none z-20';
            dualBadge.innerHTML = `
            <svg class="w-[12.5px] h-[13.5px] text-[#1d1d1d]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
              <path d="M12 21s-7-5.8-7-11.5A7 7 0 0 1 19 9.5C19 15.2 12 21 12 21z"/>
              <circle cx="12" cy="9.5" r="2.4" fill="currentColor" stroke="none"/>
            </svg>
            <svg class="w-[10.5px] h-[11.5px] text-[#c41e24]" viewBox="0 0 16 18" fill="currentColor">
              <path d="M2 1.5C2 0.95 2.45 0.5 3 0.5H13C13.55 0.5 14 0.95 14 1.5V17L8 13.2L2 17V1.5Z"/>
            </svg>
          `;
            btn.appendChild(dualBadge);
        } else if (isCurrent) {
            const pinBadge = document.createElement('span');
            pinBadge.className = 'absolute -top-[15px] left-1/2 -translate-x-1/2 text-[#1d1d1d] pointer-events-none';
            pinBadge.innerHTML = `<svg class="w-[13.5px] h-[14.5px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
            <path d="M12 21s-7-5.8-7-11.5A7 7 0 0 1 19 9.5C19 15.2 12 21 12 21z"/>
            <circle cx="12" cy="9.5" r="2.4" fill="currentColor" stroke="none"/>
          </svg>`;
            btn.appendChild(pinBadge);
        } else if (isFlagged) {
            const flagBadge = document.createElement('span');
            flagBadge.className = 'absolute -top-[13px] right-[0.5px] text-[#c41e24] z-20 pointer-events-none';
            flagBadge.innerHTML = '<svg class="w-[10.5px] h-[11.5px]" viewBox="0 0 16 18" fill="currentColor"><path d="M2 1.5C2 0.95 2.45 0.5 3 0.5H13C13.55 0.5 14 0.95 14 1.5V17L8 13.2L2 17V1.5Z"/></svg>';
            btn.appendChild(flagBadge);
        }

        btn.onclick = () => {
            currentQuestionIdx = i;
            toggleQuestionNavPopover(false);
            showQuestionWorkspace();
            renderCurrentQuestion();
        };

        grid.appendChild(btn);
    }

    requestAnimationFrame(() => snapContainerToDevicePixels(grid));
}

function renderCurrentQuestion() {
    toggleQuestionNavPopover(false);
    closeHighlightEditor();
    let questions;
    if (currentSectionNum === 1) {
        questions = currentModuleNum === 1 ? module1Questions : module2Questions;
    } else {
        questions = currentModuleNum === 1 ? mathModule1Questions : mathModule2Questions;
    }
    const totalQ = getActiveQuestionCount();
    const qData = questions[currentQuestionIdx];
    const state = getActiveModuleState();

    const passageEl = document.getElementById('passageTextContainer');
    const promptEl = document.getElementById('questionPromptText');
    const defaultPrompt = qData.prompt || 'Which choice completes the text with the most logical and precise word or phrase?';

    if (currentSectionNum === 1) {
        promptEl.className = 'selectable-exam-text rw-serif-text text-[14.2px] leading-[1.52] text-[#1a1a1a] mb-4';
        promptEl.style.fontFamily = "'Noto Serif', 'Source Serif 4', Georgia, 'Times New Roman', serif";
        if (state.passageHTML[currentQuestionIdx]) {
            passageEl.innerHTML = state.passageHTML[currentQuestionIdx];
            bindHighlightEvents(passageEl);
        } else {
            passageEl.innerHTML = `<span class="exam-text-target">${qData.passage || ''}</span>`;
        }

        if (state.promptHTML[currentQuestionIdx]) {
            promptEl.innerHTML = state.promptHTML[currentQuestionIdx];
            bindHighlightEvents(promptEl);
        } else {
            promptEl.innerHTML = `<span class="exam-text-target">${defaultPrompt}</span>`;
        }
    } else {
        // Section 2 (Math): Noto Serif prose words + KaTeX_Main numbers/equations
        promptEl.className = 'math-serif-text leading-[1.58] text-[#1a1a1a] mb-4';
        promptEl.style.fontFamily = "'Noto Serif', 'Source Serif 4', Georgia, 'Times New Roman', serif";
        promptEl.innerHTML = renderKaTeXInString(defaultPrompt);
    }

    const qNumBox = document.getElementById('questionNumberBox');
    if (qNumBox) qNumBox.textContent = currentQuestionIdx + 1;
    document.getElementById('footerQuestionCounterText').textContent = `Question ${currentQuestionIdx + 1} of ${totalQ}`;

    // Back button completely hidden on Question 1, visible on Question 2+
    const backBtn = document.getElementById('examBackBtn');
    if (currentQuestionIdx === 0) {
        backBtn.classList.add('hidden');
    } else {
        backBtn.classList.remove('hidden');
    }

    // Mark for Review UI: Red filled bookmark with black border + bold black underlined text when active
    const isFlagged = state.flagged[currentQuestionIdx];
    const flagIcon = document.getElementById('markForReviewIcon');
    const flagText = document.getElementById('markForReviewText');
    if (flagIcon && flagText) {
        if (isFlagged) {
            flagIcon.setAttribute('fill', '#c41e24');
            flagIcon.setAttribute('stroke', '#1d1d1d');
            flagIcon.setAttribute('stroke-width', '1.4');
            flagText.className = 'font-bold text-[#1d1d1d] underline decoration-[#1d1d1d] decoration-[1.4px] underline-offset-[2.5px]';
        } else {
            flagIcon.setAttribute('fill', 'none');
            flagIcon.setAttribute('stroke', '#1d1d1d');
            flagIcon.setAttribute('stroke-width', '1.5');
            flagText.className = 'font-normal text-[#1d1d1d] group-hover:underline decoration-[#1d1d1d] underline-offset-[2.5px]';
        }
    }

    // Choices List UI
    const letters = ['A', 'B', 'C', 'D'];
    const choicesContainer = document.getElementById('choicesListContainer');
    choicesContainer.innerHTML = '';

    qData.choices.forEach((choiceText, cIdx) => {
        const isSelected = state.answers[currentQuestionIdx] === cIdx;
        const isEliminated = state.eliminated[currentQuestionIdx][cIdx];

        const row = document.createElement('div');
        row.className = 'flex items-center gap-3';

        const card = document.createElement('div');
        card.className = `choice-card flex-1 ${isSelected ? 'selected' : ''} ${isEliminated ? 'eliminated' : ''}`;
        card.onclick = () => selectAnswerChoice(cIdx);

        const badge = document.createElement('span');
        badge.className = 'choice-badge';
        badge.textContent = letters[cIdx];

        const label = document.createElement('span');
        if (currentSectionNum === 1) {
            label.className = 'choice-text-span exam-text-target rw-serif-text';
            label.style.fontFamily = "'Noto Serif', 'Source Serif 4', Georgia, 'Times New Roman', serif";
            if (state.choicesHTML[currentQuestionIdx] && state.choicesHTML[currentQuestionIdx][cIdx]) {
                label.innerHTML = state.choicesHTML[currentQuestionIdx][cIdx];
                bindHighlightEvents(label);
            } else {
                label.textContent = choiceText;
            }
        } else {
            label.className = 'choice-text-span math-serif-text text-[#111111]';
            label.innerHTML = renderKaTeXInString(choiceText);
        }

        card.appendChild(badge);
        card.appendChild(label);
        row.appendChild(card);

        if (eliminatorModeActive) {
            const elimBtn = document.createElement('button');
            elimBtn.type = 'button';
            elimBtn.className = 'w-[19px] h-[19px] rounded-full border border-[#4b5563] bg-white text-[9.5px] font-bold text-[#374151] flex items-center justify-center cursor-pointer hover:bg-gray-100 flex-shrink-0 relative';
            elimBtn.innerHTML = `<span>${letters[cIdx]}</span><span class="w-[25px] h-[1.4px] bg-[#374151] absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"></span>`;
            elimBtn.onclick = (e) => {
                e.stopPropagation();
                toggleEliminateChoice(cIdx);
            };
            row.appendChild(elimBtn);
        }

        choicesContainer.appendChild(row);
    });
}

function selectAnswerChoice(cIdx) {
    if (justCreatedHighlight) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
    persistQuestionHighlights();
    const state = getActiveModuleState();
    if (state.eliminated[currentQuestionIdx][cIdx]) {
        state.eliminated[currentQuestionIdx][cIdx] = false;
    }
    state.answers[currentQuestionIdx] = cIdx;
    renderCurrentQuestion();
}

function toggleEliminateChoice(cIdx) {
    persistQuestionHighlights();
    const state = getActiveModuleState();
    const nextVal = !state.eliminated[currentQuestionIdx][cIdx];
    state.eliminated[currentQuestionIdx][cIdx] = nextVal;
    if (nextVal && state.answers[currentQuestionIdx] === cIdx) {
        state.answers[currentQuestionIdx] = null;
    }
    renderCurrentQuestion();
}

function toggleMarkForReview() {
    persistQuestionHighlights();
    const state = getActiveModuleState();
    state.flagged[currentQuestionIdx] = !state.flagged[currentQuestionIdx];
    renderCurrentQuestion();
}

function toggleEliminatorMode() {
    eliminatorModeActive = !eliminatorModeActive;
    const btn = document.getElementById('abcToggleBtn');
    const slash = document.getElementById('abcSlashSvg');
    if (eliminatorModeActive) {
        btn.className = 'w-[28px] h-[21px] rounded-[4px] border border-[#1d1d1d] bg-[#2848c6] text-white text-[9.5px] font-bold cursor-pointer relative flex items-center justify-center p-0 overflow-hidden';
        if (slash) slash.innerHTML = '<line x1="3" y1="18" x2="25" y2="3" stroke="#ffffff" stroke-width="1.6"/>';
    } else {
        btn.className = 'w-[28px] h-[21px] rounded-[4px] border border-[#4b5563] bg-white text-[#1d1d1d] text-[9.5px] font-bold cursor-pointer relative flex items-center justify-center p-0 overflow-hidden';
        if (slash) slash.innerHTML = '<line x1="3" y1="18" x2="25" y2="3" stroke="#1d1d1d" stroke-width="1.4"/>';
    }
    renderCurrentQuestion();
}

function examPrevStep() {
    const totalQ = getActiveQuestionCount();
    if (inCheckYourWorkView) {
        showQuestionWorkspace();
        currentQuestionIdx = totalQ - 1;
        renderCurrentQuestion();
    } else if (currentQuestionIdx > 0) {
        currentQuestionIdx--;
        renderCurrentQuestion();
    }
}

function examNextStep() {
    const totalQ = getActiveQuestionCount();
    if (inCheckYourWorkView) {
        triggerModuleOverTransition();
    } else if (currentQuestionIdx < totalQ - 1) {
        currentQuestionIdx++;
        renderCurrentQuestion();
    } else {
        openCheckYourWorkScreen();
    }
}

function renderCheckYourWorkGrid() {
    const grid = document.getElementById('reviewGridContainer');
    grid.innerHTML = '';
    const totalQ = getActiveQuestionCount();
    const state = getActiveModuleState();

    for (let i = 0; i < totalQ; i++) {
        const isAnswered = state.answers[i] !== null;
        const isFlagged = state.flagged[i];

        const btn = document.createElement('button');
        btn.type = 'button';
        if (isAnswered) {
            btn.className = 'w-[40px] h-[40px] bg-[#2848c6] text-white font-bold text-[20px] tracking-[-0.03em] flex items-center justify-center cursor-pointer border-0 relative select-none hover:bg-[#1f39a3]';
            btn.innerHTML = `<span class="leading-none">${i + 1}</span>`;
        } else {
            btn.className = 'w-[40px] h-[40px] bg-transparent text-[#2848c6] font-bold text-[20px] tracking-[-0.03em] flex items-center justify-center cursor-pointer border-0 relative select-none';
            btn.innerHTML = `${getExactDashedBoxSvg(40)}<span class="relative z-10 leading-none">${i + 1}</span>`;
        }

        if (isFlagged) {
            const flagBadge = document.createElement('span');
            flagBadge.className = 'absolute -top-[5px] -right-[5px] text-[#c43440] z-20 pointer-events-none';
            flagBadge.innerHTML = '<svg class="w-[13px] h-[14px]" viewBox="0 0 16 18" fill="currentColor"><path d="M2 1.5C2 0.95 2.45 0.5 3 0.5H13C13.55 0.5 14 0.95 14 1.5V17L8 13.2L2 17V1.5Z"/></svg>';
            btn.appendChild(flagBadge);
        }

        btn.onclick = () => {
            currentQuestionIdx = i;
            showQuestionWorkspace();
            renderCurrentQuestion();
        };

        grid.appendChild(btn);
    }

    requestAnimationFrame(() => snapContainerToDevicePixels(grid));
}

// =========================================================================
// MODULE OVER & PRACTICE BREAK LOGIC (00:47 & 00:55 - 00:58)
// =========================================================================
let breakTimerSeconds = 10 * 60;
let breakTimerInterval = null;
let breakNotificationActive = false;

function triggerModuleOverTransition() {
    if (examTimerInterval) clearInterval(examTimerInterval);
    showAppView('screenModuleOver');

    setTimeout(() => {
        if (currentSectionNum === 1 && currentModuleNum === 1) {
            launchExamModule(2, 1);
        } else if (currentSectionNum === 1 && currentModuleNum === 2) {
            startPracticeBreakScreen();
        } else if (currentSectionNum === 2 && currentModuleNum === 1) {
            launchExamModule(2, 2);
        } else {
            openCongratulationsScreen();
        }
    }, 2400);
}

function startPracticeBreakScreen() {
    showAppView('screenBreak');
    if (!breakNotificationActive) {
        breakNotificationActive = true;
        void sendEvent('break_started', 'The practice break started.');
    }
    const countdownEl = document.getElementById('breakCountdownContent');
    const resumeEl = document.getElementById('breakResumeContent');
    const badgeEl = document.getElementById('breakBatteryBadge');
    const svgEl = document.getElementById('breakBatterySvg');

    if (countdownEl) {
        countdownEl.classList.remove('hidden');
        countdownEl.classList.add('flex');
    }
    if (resumeEl) {
        resumeEl.classList.add('hidden');
        resumeEl.classList.remove('flex');
    }
    if (badgeEl) {
        badgeEl.className = 'inline-flex items-center justify-center gap-1.5 text-[12px] font-medium text-white/95';
    }
    if (svgEl) {
        svgEl.className = 'w-[22px] h-[12px] text-white/95';
    }

    breakTimerSeconds = 10 * 60;
    updateBreakTimerUI();

    if (breakTimerInterval) clearInterval(breakTimerInterval);
    breakTimerInterval = setInterval(() => {
        if (breakTimerSeconds > 0) {
            breakTimerSeconds--;
            updateBreakTimerUI();
        } else {
            showResumeTestingPrompt();
        }
    }, 1000);
}

function showResumeTestingPrompt() {
    if (breakNotificationActive) {
        breakNotificationActive = false;
        void sendEvent('break_ended', 'The practice break ended.');
    }
    if (breakTimerInterval) {
        clearInterval(breakTimerInterval);
        breakTimerInterval = null;
    }
    const countdownEl = document.getElementById('breakCountdownContent');
    const resumeEl = document.getElementById('breakResumeContent');
    const badgeEl = document.getElementById('breakBatteryBadge');
    const svgEl = document.getElementById('breakBatterySvg');

    if (countdownEl) {
        countdownEl.classList.add('hidden');
        countdownEl.classList.remove('flex');
    }
    if (resumeEl) {
        resumeEl.classList.remove('hidden');
        resumeEl.classList.add('flex');
    }
    if (badgeEl) {
        badgeEl.className = 'inline-flex items-center justify-center gap-1.5 text-[12px] font-medium text-white/95';
    }
    if (svgEl) {
        svgEl.className = 'w-[22px] h-[12px] text-white/95';
    }
}

function resumeTestingAfterBreak() {
    if (breakTimerInterval) {
        clearInterval(breakTimerInterval);
        breakTimerInterval = null;
    }
    launchExamModule(1, 2);
}

function skipPracticeBreak() {
    showResumeTestingPrompt();
}

function updateBreakTimerUI() {
    const mins = Math.floor(breakTimerSeconds / 60);
    const secs = breakTimerSeconds % 60;
    const breakDisplayEl = document.getElementById('breakTimerDisplay');
    if (breakDisplayEl) {
        breakDisplayEl.textContent = `${mins}:${String(secs).padStart(2, '0')}`;
    }
}

// =========================================================================
// SPLIT-PANE RESIZER LOGIC
// =========================================================================
const splitResizer = document.getElementById('splitResizer');
const leftPassagePane = document.getElementById('leftPassagePane');
const examWorkspace = document.getElementById('examQuestionSplitWorkspace');
let isResizingSplit = false;

if (splitResizer && leftPassagePane && examWorkspace) {
    splitResizer.addEventListener('mousedown', () => {
        isResizingSplit = true;
        document.body.style.cursor = 'col-resize';
    });

    window.addEventListener('mousemove', (e) => {
        if (!isResizingSplit) return;
        const rect = examWorkspace.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const pct = Math.min(Math.max((offsetX / rect.width) * 100, 22), 78);
        leftPassagePane.style.width = pct + '%';
    });

    window.addEventListener('mouseup', () => {
        if (isResizingSplit) {
            isResizingSplit = false;
            document.body.style.cursor = '';
        }
    });
}

// Re-sync physical 1px dashed borders on window zoom/DPI changes
updateUnansweredLegendIcons();
window.addEventListener('resize', () => {
    updateUnansweredLegendIcons();
    const pop = document.getElementById('questionNavPopover');
    if (pop && !pop.classList.contains('hidden')) {
        renderQuestionNavPopoverGrid();
    }
    if (inCheckYourWorkView) {
        renderCheckYourWorkGrid();
    }
});