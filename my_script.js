
// =========================================================================
// LOGIN SCREEN (from original project) + sign-in / sign-out wiring
// =========================================================================
// =========================================================================
// BLUEBOOK LOGIN SCREEN LOGIC (Image 1 & Image 3)
// =========================================================================
let authenticatedUser = null;
let studentLoginPending = false;
const deviceCheckTimeouts = new Set();
const defaultCardStreetAddress = document.getElementById('cardStreetAddress')?.textContent
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .join('\n') || '';
const defaultCardCityCountry = document.getElementById('cardCityCountry')?.textContent.trim() || '';
const defaultCardTestCenter = document.getElementById('cardTestCenter')?.textContent.trim() || '';

function scheduleDeviceCheckTimeout(callback, delay) {
    const timeout = setTimeout(() => {
        deviceCheckTimeouts.delete(timeout);
        callback();
    }, delay);
    deviceCheckTimeouts.add(timeout);
}

function clearDeviceCheckTimeouts() {
    deviceCheckTimeouts.forEach(timeout => clearTimeout(timeout));
    deviceCheckTimeouts.clear();
}

function clearDeviceCheckFade(element) {
    element.classList.remove(
        'device-check-fade-out-200',
        'device-check-fade-out-220',
        'device-check-fade-out-150',
        'device-check-fade-in-250',
        'device-check-fade-in-220',
        'device-check-fade-in-180',
        'device-check-fade-in-active'
    );
}

function fadeInDeviceCheckElement(element, duration) {
    const className = `device-check-fade-in-${duration}`;
    clearDeviceCheckFade(element);
    element.classList.add(className);
    requestAnimationFrame(() => requestAnimationFrame(() => {
        if (element.classList.contains(className)) {
            element.classList.add('device-check-fade-in-active');
        }
    }));
}

function showLoginCard(cardType) {
    const selectCard = document.getElementById('loginCardSelect');
    const studentCard = document.getElementById('loginCardStudent');
    const ticketCard = document.getElementById('loginCardTicket');

    if (selectCard) selectCard.classList.add('hidden');
    if (studentCard) studentCard.classList.add('hidden');
    if (ticketCard) ticketCard.classList.add('hidden');

    if (cardType === 'student') {
        if (studentCard) studentCard.classList.remove('hidden');
        validateStudentLoginForm();
        setTimeout(() => {
            const emailInput = document.getElementById('studentLoginEmail');
            if (emailInput) emailInput.focus();
        }, 60);
    } else if (cardType === 'ticket') {
        if (ticketCard) ticketCard.classList.remove('hidden');
        setTimeout(() => {
            const tName = document.getElementById('ticketFirstName');
            if (tName) tName.focus();
        }, 60);
    } else {
        if (selectCard) selectCard.classList.remove('hidden');
    }
}

function togglePasswordVisibility() {
    const pwdInput = document.getElementById('studentLoginPassword');
    const eyeIcon = document.getElementById('passwordEyeIcon');
    if (!pwdInput || !eyeIcon) return;

    if (pwdInput.type === 'password') {
        pwdInput.type = 'text';
        eyeIcon.innerHTML = '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>';
    } else {
        pwdInput.type = 'password';
        eyeIcon.innerHTML = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
    }
}

function validateStudentLoginForm(clearError = true) {
    const email = document.getElementById('studentLoginEmail');
    const pass = document.getElementById('studentLoginPassword');
    const btn = document.getElementById('studentSubmitBtn');
    if (!email || !pass || !btn) return;

    const error = document.getElementById('studentLoginError');
    if (clearError && error) {
        error.textContent = '';
        error.classList.add('hidden');
    }

    if (studentLoginPending) return;
    const isValid = email.value.trim().length > 3 && pass.value.length > 0;
    if (isValid) {
        btn.disabled = false;
        btn.className = 'w-full h-[48px] mt-6 rounded-full border border-[#111111] bg-[#fedb00] hover:bg-[#ebd200] text-[#111111] font-bold text-[14px] flex items-center justify-center cursor-pointer transition shadow-sm';
    } else {
        btn.disabled = true;
        btn.className = 'w-full h-[48px] mt-6 rounded-full border border-[#111111] bg-[#fedb00] text-[#111111] font-bold text-[14px] flex items-center justify-center cursor-not-allowed transition shadow-sm';
    }
}

function getAuthenticatedUserName(user) {
    const fullName = user.fullName || user.full_name || user.name;
    if (typeof fullName === 'string' && fullName.trim()) return fullName.trim();
    const firstName = user.firstName || user.first_name;
    const lastName = user.lastName || user.last_name;
    const name = [firstName, lastName].filter(value => typeof value === 'string' && value.trim()).join(' ');
    return name || (typeof user.email === 'string' && user.email.trim() ? user.email.trim() : 'Student');
}

function updateUserAddress(user) {
    const testCenter = document.getElementById('cardTestCenter');
    const streetAddress = document.getElementById('cardStreetAddress');
    const cityCountry = document.getElementById('cardCityCountry');
    if (!streetAddress || !cityCountry) return;

    const addressLines = [];
    for (let lineNumber = 1; lineNumber <= 5; lineNumber += 1) {
        const line = user[`addressLine${lineNumber}`];
        addressLines.push(typeof line === 'string' ? line.trim() : '');
    }

    if (!addressLines.some(Boolean)) return;
    if (testCenter && addressLines[0]) testCenter.textContent = addressLines[0];
    streetAddress.textContent = addressLines.slice(1).filter(Boolean).join('\n');
    cityCountry.textContent = '';
}

function resetUserAddress() {
    const testCenter = document.getElementById('cardTestCenter');
    const streetAddress = document.getElementById('cardStreetAddress');
    const cityCountry = document.getElementById('cardCityCountry');
    if (testCenter) testCenter.textContent = defaultCardTestCenter;
    if (streetAddress) streetAddress.textContent = defaultCardStreetAddress;
    if (cityCountry) cityCountry.textContent = defaultCardCityCountry;
}

async function handleStudentFormSubmit(e) {
    e.preventDefault();
    const btn = document.getElementById('studentSubmitBtn');
    const error = document.getElementById('studentLoginError');
    const email = document.getElementById('studentLoginEmail').value.trim();
    const password = document.getElementById('studentLoginPassword').value;
    if (studentLoginPending) return;

    studentLoginPending = true;
    if (error) {
        error.textContent = '';
        error.classList.add('hidden');
    }
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="inline-block animate-spin mr-2">&#9696;</span> Signing in...';
    }

    try {
        const response = await fetch(apiEndpoint('/api/auth/login'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const result = await response.json().catch(() => null);

        if (!response.ok) {
            if ([400, 401, 403].includes(response.status)) {
                throw new Error('Email or password is incorrect. Check your credentials and try again.');
            }
            if (response.status >= 500) {
                throw new Error('The login service is temporarily unavailable. Please try again shortly.');
            }
            const serverMessage = result && (result.message || result.error);
            throw new Error(typeof serverMessage === 'string' ? serverMessage : `Unable to sign in (HTTP ${response.status}).`);
        }

        if (!result || result.success !== true || !result.user || typeof result.user !== 'object'
            || typeof result.token !== 'string' || !result.token) {
            throw new Error('The login service returned an unexpected response. Please try again later.');
        }

        authenticatedUser = result.user;
        updateUserAddress(authenticatedUser);
        updateUserIdentity(getAuthenticatedUserName(authenticatedUser));
        showAppView('screenHome');
    } catch (loginError) {
        if (error) {
            error.textContent = loginError instanceof TypeError
                ? 'Could not connect to the login service. Check your internet connection and try again.'
                : loginError.message || 'Unable to sign in right now. Please try again.';
            error.classList.remove('hidden');
        }
    } finally {
        studentLoginPending = false;
        if (btn) {
            btn.innerHTML = '<span>Submit</span>';
            validateStudentLoginForm(false);
        }
    }
}

function handleTicketFormSubmit(e) {
    e.preventDefault();
    const first = document.getElementById('ticketFirstName').value.trim() || 'Abdurahmon';
    const last = document.getElementById('ticketLastName').value.trim() || 'Mahmudov';
    const fullName = first + ' ' + last;
    const btn = document.querySelector('#ticketLoginForm button[type="submit"]');
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Signing in...';
    }

    updateUserIdentity(fullName);
    showAppView('screenHome');
    if (btn) {
        btn.disabled = false;
        btn.textContent = 'Sign In';
    }
}

function updateUserIdentity(fullName) {
    const firstName = fullName.split(/\s+/)[0];
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('headerFullName', fullName);
    set('welcomeFirstName', firstName);
    set('confirmPersonalName', fullName);
    set('examFooterUserName', fullName);
    set('breakFooterUserName', fullName);
    const inp = document.getElementById('inputFullName');
    if (inp) inp.value = fullName;
}

function toggleProfileMenu(e) {
    if (e) e.stopPropagation();
    const m = document.getElementById('profileMenu');
    if (m) m.classList.toggle('hidden');
}
document.addEventListener('click', () => {
    const m = document.getElementById('profileMenu');
    if (m) m.classList.add('hidden');
});

function signOutToLogin() {
    if (examTimerInterval) clearInterval(examTimerInterval);
    if (breakTimerInterval) clearInterval(breakTimerInterval);
    stopCongratsConfetti();
    stopExamCameraIndicator();
    closeProfileModal();
    const m = document.getElementById('profileMenu');
    if (m) m.classList.add('hidden');
    authenticatedUser = null;
    resetUserAddress();
    showLoginCard('select');
    showAppView('bluebookLoginView');
}

function openTestDeviceModal() {
    const buttonContainer = document.getElementById('testDeviceButtonContainer');
    const notice = document.getElementById('serviceDisruptionNotice');
    const selectCard = document.getElementById('loginCardSelect');
    const deviceCheck = document.getElementById('deviceCheckContainer');
    const loadingCard = document.getElementById('deviceCheckLoading');
    const resultsCard = document.getElementById('deviceCheckResults');

    if (!buttonContainer || !notice || !selectCard || !deviceCheck || !loadingCard || !resultsCard) {
        throw new Error('Device check screen is missing required elements.');
    }

    clearDeviceCheckTimeouts();
    showLoginCard('select');
    const signInElements = [buttonContainer, notice, selectCard];
    signInElements.forEach(element => {
        clearDeviceCheckFade(element);
        element.classList.remove('device-check-hidden', 'hidden');
        element.classList.add('device-check-fade-out-200');
    });

    deviceCheck.classList.remove('hidden');
    clearDeviceCheckFade(loadingCard);
    clearDeviceCheckFade(resultsCard);
    loadingCard.classList.remove('hidden');
    resultsCard.classList.add('hidden');
    fadeInDeviceCheckElement(loadingCard, 250);

    scheduleDeviceCheckTimeout(() => {
        buttonContainer.classList.add('device-check-hidden');
        notice.classList.add('hidden');
        selectCard.classList.add('hidden');
        signInElements.forEach(clearDeviceCheckFade);
    }, 200);
    scheduleDeviceCheckTimeout(() => clearDeviceCheckFade(loadingCard), 250);
    scheduleDeviceCheckTimeout(() => {
        clearDeviceCheckFade(loadingCard);
        loadingCard.classList.add('device-check-fade-out-220');
        resultsCard.classList.remove('hidden');
        fadeInDeviceCheckElement(resultsCard, 220);
        scheduleDeviceCheckTimeout(() => {
            loadingCard.classList.add('hidden');
            clearDeviceCheckFade(loadingCard);
            clearDeviceCheckFade(resultsCard);
        }, 250);
    }, 750);
}

function closeTestDeviceModal() {
    const buttonContainer = document.getElementById('testDeviceButtonContainer');
    const notice = document.getElementById('serviceDisruptionNotice');
    const selectCard = document.getElementById('loginCardSelect');
    const deviceCheck = document.getElementById('deviceCheckContainer');
    const loadingCard = document.getElementById('deviceCheckLoading');
    const resultsCard = document.getElementById('deviceCheckResults');

    if (!buttonContainer || !notice || !selectCard || !deviceCheck || !loadingCard || !resultsCard) {
        throw new Error('Device check screen is missing required elements.');
    }

    clearDeviceCheckTimeouts();
    showLoginCard('select');
    clearDeviceCheckFade(loadingCard);
    clearDeviceCheckFade(resultsCard);
    loadingCard.classList.add('hidden');
    resultsCard.classList.remove('hidden');
    resultsCard.classList.add('device-check-fade-out-150');
    buttonContainer.classList.remove('device-check-hidden');
    notice.classList.remove('hidden');
    [buttonContainer, notice, selectCard].forEach(element => fadeInDeviceCheckElement(element, 180));

    scheduleDeviceCheckTimeout(() => {
        deviceCheck.classList.add('hidden');
        resultsCard.classList.add('hidden');
        clearDeviceCheckFade(resultsCard);
    }, 150);
    scheduleDeviceCheckTimeout(() => {
        [buttonContainer, notice, selectCard].forEach(clearDeviceCheckFade);
    }, 220);
}

function openHelpModal() {
    const modal = document.getElementById('helpModal');
    if (modal) modal.classList.add('open');
}

function closeHelpModal() {
    const modal = document.getElementById('helpModal');
    if (modal) modal.classList.remove('open');
}

// Modal background click handlers
window.addEventListener('click', (e) => {
    const helpModal = document.getElementById('helpModal');
    if (e.target === helpModal) closeHelpModal();
});
