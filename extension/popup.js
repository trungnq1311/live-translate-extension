/**
 * Popup Script - Iris Extension UI Logic
 */

// Configuration
const DASHBOARD_URL = 'https://iris-app-translate.vercel.app/';
const API_URL = 'https://iris-app.up.railway.app'; // Update after deployment
const WS_URL = 'wss://iris-app.up.railway.app/ws'; // Update after deployment

// Development URLs (uncomment for local testing)
// const DASHBOARD_URL = 'http://localhost:3000';
// const API_URL = 'http://localhost:3001';
// const WS_URL = 'ws://localhost:3001/ws';

// State
let isCapturing = false;
let currentUser = null;

// DOM Elements
const loginView = document.getElementById('login-view');
const mainView = document.getElementById('main-view');
const errorMessage = document.getElementById('error-message');

const dashboardLoginBtn = document.getElementById('dashboard-login');
const openSignupLink = document.getElementById('open-signup');
const openDashboardLink = document.getElementById('open-dashboard');

const userEmailSpan = document.getElementById('user-email');
const usageText = document.getElementById('usage-text');
const usageFill = document.getElementById('usage-fill');
const targetLanguageSelect = document.getElementById('target-language');
const toggleCaptureBtn = document.getElementById('toggle-capture');
const statusText = document.getElementById('status-text');

/**
 * Initialize popup
 */
async function init() {
    // Hide capture button until we know the status
    toggleCaptureBtn.style.visibility = 'hidden';

    // Check for stored auth
    const stored = await chrome.storage.local.get(['authToken', 'user']);

    if (stored.authToken && stored.user) {
        currentUser = stored.user;
        await showMainView();
    } else {
        showLoginView();
    }

    // Check capture status
    const response = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });
    isCapturing = response?.capturing || false;
    updateCaptureButton();
    toggleCaptureBtn.style.visibility = 'visible';

    // Listen for storage changes (usage updates, errors, auth updates)
    chrome.storage.onChanged.addListener(handleStorageChange);

    // Listen for auth updates from background
    chrome.runtime.onMessage.addListener((message) => {
        if (message.type === 'AUTH_UPDATED') {
            init(); // Reinitialize to pick up new auth
        }
    });
}

/**
 * Show/hide views
 */
function showLoginView() {
    loginView.classList.remove('hidden');
    mainView.classList.add('hidden');
}

async function showMainView() {
    loginView.classList.add('hidden');
    mainView.classList.remove('hidden');

    userEmailSpan.textContent = currentUser.email;

    // Load target language from storage or default
    const settings = await chrome.storage.local.get(['targetLanguage']);
    targetLanguageSelect.value = settings.targetLanguage || 'en';

    await fetchUsage();
}

/**
 * Show error message
 */
function showError(message) {
    errorMessage.textContent = message;
    errorMessage.classList.remove('hidden');
    setTimeout(() => {
        errorMessage.classList.add('hidden');
    }, 5000);
}

/**
 * Open dashboard in new tab
 */
function openDashboard(path = '') {
    chrome.tabs.create({ url: `${DASHBOARD_URL}${path}` });
}

/**
 * Fetch usage stats from API
 */
async function fetchUsage() {
    try {
        const stored = await chrome.storage.local.get(['authToken']);
        if (!stored.authToken) return;

        const response = await fetch(`${API_URL}/auth/usage`, {
            headers: {
                'Authorization': `Bearer ${stored.authToken}`,
            },
        });

        if (response.ok) {
            const usage = await response.json();
            updateUsageDisplay(usage);
        }
    } catch (error) {
        console.error('Failed to fetch usage:', error);
    }
}

/**
 * Update usage display
 */
function updateUsageDisplay(usage) {
    const limit = usage.limit === Infinity ? '∞' : usage.limit;
    usageText.textContent = `${usage.minutesUsed} / ${limit} min`;

    const percentage = usage.limit === Infinity
        ? 0
        : (usage.minutesUsed / usage.limit) * 100;
    usageFill.style.width = `${Math.min(100, percentage)}%`;

    if (percentage >= 90) {
        usageFill.classList.add('warning');
    } else {
        usageFill.classList.remove('warning');
    }
}

/**
 * Toggle capture
 */
async function toggleCapture() {
    const stored = await chrome.storage.local.get(['authToken']);

    if (!stored.authToken) {
        showError('Please login first');
        return;
    }

    try {
        if (isCapturing) {
            // Stop capture
            await chrome.runtime.sendMessage({ type: 'STOP_CAPTURE' });

            // Deactivate content script (hide subtitles)
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (tab) {
                await chrome.tabs.sendMessage(tab.id, { type: 'DEACTIVATE' });
            }

            isCapturing = false;
            statusText.textContent = 'Translation stopped';
        } else {
            // Start capture
            statusText.textContent = 'Starting...';

            const response = await chrome.runtime.sendMessage({
                type: 'START_CAPTURE',
                token: stored.authToken,
                serverUrl: WS_URL,
            });

            if (response.error) {
                throw new Error(response.error);
            }

            isCapturing = true;
            statusText.textContent = 'Translating audio...';

            // Activate content script
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (tab) {
                await chrome.tabs.sendMessage(tab.id, { type: 'ACTIVATE' });
            }
        }

        updateCaptureButton();
    } catch (error) {
        showError(error.message);
        statusText.textContent = '';
    }
}

/**
 * Update capture button state
 */
function updateCaptureButton() {
    const icon = toggleCaptureBtn.querySelector('.btn-icon');
    const text = toggleCaptureBtn.querySelector('.btn-text');

    if (isCapturing) {
        icon.textContent = '⏹';
        text.textContent = 'Stop Translation';
        toggleCaptureBtn.classList.add('capturing');
    } else {
        icon.textContent = '▶';
        text.textContent = 'Start Translation';
        toggleCaptureBtn.classList.remove('capturing');
    }
}

/**
 * Handle language change
 */
async function handleLanguageChange(e) {
    const language = e.target.value;

    // Save to local storage
    await chrome.storage.local.set({ targetLanguage: language });

    // Also update on server if logged in
    try {
        const stored = await chrome.storage.local.get(['authToken']);
        if (stored.authToken) {
            await fetch(`${API_URL}/auth/settings`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${stored.authToken}`,
                },
                body: JSON.stringify({ targetLanguage: language }),
            });
        }
    } catch (error) {
        console.error('Failed to update language on server:', error);
    }
}

/**
 * Handle storage changes (usage updates, errors from background)
 */
function handleStorageChange(changes) {
    if (changes.usage?.newValue) {
        updateUsageDisplay(changes.usage.newValue);
    }

    if (changes.lastError?.newValue) {
        const error = changes.lastError.newValue;
        showError(error.message);

        if (error.code === 'QUOTA_EXCEEDED') {
            isCapturing = false;
            updateCaptureButton();
            statusText.textContent = 'Monthly quota exceeded';
        }
    }

    // Handle auth updates
    if (changes.authToken?.newValue || changes.user?.newValue) {
        init(); // Reinitialize
    }
}

/**
 * Handle logout
 */
async function handleLogout() {
    // Stop capture if active
    if (isCapturing) {
        await toggleCapture();
    }

    await chrome.storage.local.remove(['authToken', 'user']);
    currentUser = null;
    showLoginView();
}

// Event Listeners
dashboardLoginBtn.addEventListener('click', () => openDashboard('/api/auth/login'));
openSignupLink.addEventListener('click', (e) => { e.preventDefault(); openDashboard('/api/auth/login'); });
openDashboardLink.addEventListener('click', (e) => { e.preventDefault(); openDashboard('/dashboard'); });
document.getElementById('logout-btn').addEventListener('click', (e) => { e.preventDefault(); handleLogout(); });
toggleCaptureBtn.addEventListener('click', toggleCapture);
targetLanguageSelect.addEventListener('change', handleLanguageChange);

// Initialize
init();
