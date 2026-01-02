/**
 * Background Service Worker - Orchestrator
 * Manages offscreen document lifecycle and message routing
 */

const OFFSCREEN_DOCUMENT_PATH = 'offscreen.html';
let creatingOffscreen = false;
let isCapturing = false;  // Track actual capture state

/**
 * Check if offscreen document exists
 */
async function hasOffscreenDocument() {
    const contexts = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH)],
    });
    return contexts.length > 0;
}

/**
 * Create offscreen document if it doesn't exist
 */
async function ensureOffscreenDocument() {
    if (await hasOffscreenDocument()) {
        return;
    }

    if (creatingOffscreen) {
        // Wait for creation to complete
        while (creatingOffscreen) {
            await new Promise(r => setTimeout(r, 100));
        }
        return;
    }

    creatingOffscreen = true;
    try {
        await chrome.offscreen.createDocument({
            url: OFFSCREEN_DOCUMENT_PATH,
            reasons: ['USER_MEDIA'],
            justification: 'Audio capture and WebSocket streaming for real-time translation',
        });
        console.log('[Background] Offscreen document created');
    } catch (error) {
        console.error('[Background] Failed to create offscreen document:', error);
    } finally {
        creatingOffscreen = false;
    }
}

/**
 * Get tab media stream ID for audio capture
 */
async function getTabMediaStreamId(tabId) {
    return new Promise((resolve, reject) => {
        chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (streamId) => {
            if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
            } else {
                resolve(streamId);
            }
        });
    });
}

/**
 * Handle messages from popup and content scripts
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handleMessage(message, sender).then(sendResponse).catch(error => {
        console.error('[Background] Message handling error:', error);
        sendResponse({ error: error.message });
    });
    return true; // Keep channel open for async response
});

async function handleMessage(message, sender) {
    console.log('[Background] Received message:', message.type);

    switch (message.type) {
        case 'START_CAPTURE': {
            // Get the active tab
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (!tab) {
                throw new Error('No active tab');
            }

            // Ensure offscreen document exists
            await ensureOffscreenDocument();

            // Get stream ID for tab audio capture
            const streamId = await getTabMediaStreamId(tab.id);

            // Send to offscreen document to start capture
            await chrome.runtime.sendMessage({
                type: 'OFFSCREEN_START_CAPTURE',
                streamId,
                tabId: tab.id,
                token: message.token,
                serverUrl: message.serverUrl,
            });

            isCapturing = true;
            return { success: true, tabId: tab.id };
        }

        case 'STOP_CAPTURE': {
            if (await hasOffscreenDocument()) {
                await chrome.runtime.sendMessage({ type: 'OFFSCREEN_STOP_CAPTURE' });
            }
            isCapturing = false;
            return { success: true };
        }

        case 'PAUSE_CAPTURE': {
            if (await hasOffscreenDocument()) {
                await chrome.runtime.sendMessage({ type: 'OFFSCREEN_PAUSE' });
            }
            return { success: true };
        }

        case 'RESUME_CAPTURE': {
            if (await hasOffscreenDocument()) {
                await chrome.runtime.sendMessage({ type: 'OFFSCREEN_RESUME' });
            }
            return { success: true };
        }

        case 'SUBTITLE': {
            // Forward subtitle to content script
            if (message.tabId) {
                await chrome.tabs.sendMessage(message.tabId, {
                    type: 'RENDER_SUBTITLE',
                    text: message.text,
                    isFinal: message.isFinal,
                });
            }
            return { success: true };
        }

        case 'USAGE_UPDATE': {
            // Forward usage update to popup if open
            // Popup will listen via storage change
            await chrome.storage.local.set({
                usage: {
                    minutesUsed: message.minutesUsed,
                    remaining: message.remaining,
                    updatedAt: Date.now(),
                },
            });
            return { success: true };
        }

        case 'ERROR': {
            console.error('[Background] Error from offscreen:', message.error);
            // Forward to popup
            await chrome.storage.local.set({
                lastError: {
                    code: message.code,
                    message: message.error,
                    timestamp: Date.now(),
                },
            });
            return { success: true };
        }

        case 'GET_STATUS': {
            return { capturing: isCapturing };
        }

        default:
            console.warn('[Background] Unknown message type:', message.type);
            return { error: 'Unknown message type' };
    }
}

/**
 * Handle extension install/update
 */
chrome.runtime.onInstalled.addListener((details) => {
    console.log('[Background] Extension installed:', details.reason);

    // Initialize storage with defaults
    chrome.storage.local.set({
        isCapturing: false,
        usage: null,
        lastError: null,
    });
});

/**
 * Handle external messages from dashboard (auth handshake)
 */
chrome.runtime.onMessageExternal.addListener(
    (message, sender, sendResponse) => {
        // Verify sender is from our dashboard
        const allowedOrigins = [
            'https://iris-translate.vercel.app',
            'http://localhost:3000',
        ];

        const senderOrigin = sender.url ? new URL(sender.url).origin : null;

        if (!senderOrigin || !allowedOrigins.includes(senderOrigin)) {
            console.warn('[Background] Rejected external message from:', senderOrigin);
            sendResponse({ success: false, error: 'Unauthorized origin' });
            return true;
        }

        console.log('[Background] External message:', message.type);

        switch (message.type) {
            case 'PING':
                // Simple ping to check if extension is installed
                sendResponse({ success: true, version: chrome.runtime.getManifest().version });
                break;

            case 'AUTH_HANDSHAKE':
                // Save auth token from dashboard
                chrome.storage.local.set({
                    authToken: message.token,
                    user: { email: message.email },
                }, () => {
                    console.log('[Background] Auth token saved from dashboard');
                    sendResponse({ success: true });

                    // Notify popup if open
                    chrome.runtime.sendMessage({ type: 'AUTH_UPDATED' }).catch(() => {
                        // Popup not open, ignore
                    });
                });
                break;

            case 'LOGOUT':
                // Clear auth data when user logs out from dashboard
                chrome.storage.local.remove(['authToken', 'user'], () => {
                    console.log('[Background] Auth cleared from dashboard logout');
                    sendResponse({ success: true });

                    // Notify popup if open
                    chrome.runtime.sendMessage({ type: 'AUTH_UPDATED' }).catch(() => {
                        // Popup not open, ignore
                    });
                });
                break;

            default:
                sendResponse({ success: false, error: 'Unknown message type' });
        }

        return true; // Keep channel open for async response
    }
);

/**
 * Cleanup on suspension (MV3 service worker can be suspended)
 */
self.addEventListener('beforeunload', () => {
    console.log('[Background] Service worker suspending');
});

