/**
 * Offscreen Document - Audio Capture & WebSocket Client
 * Handles the heavy lifting that can't run in service worker
 */

let audioContext = null;
let mediaStream = null;
let audioWorklet = null;
let websocket = null;
let currentTabId = null;
let isPaused = false;

const SAMPLE_RATE = 16000;
const CHANNELS = 1;

/**
 * Initialize audio capture from tab
 */
async function startCapture(streamId, tabId, token, serverUrl) {
    console.log('[Offscreen] Starting capture for tab:', tabId);

    currentTabId = tabId;
    isPaused = false;

    try {
        // Get media stream from tab audio
        mediaStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                mandatory: {
                    chromeMediaSource: 'tab',
                    chromeMediaSourceId: streamId,
                },
            },
        });

        // Create audio context
        audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });

        // Create source from media stream
        const source = audioContext.createMediaStreamSource(mediaStream);

        // Create destination to play audio back to user (so they can hear the video)
        const destination = audioContext.createMediaStreamDestination();

        // Connect source to destination (loopback audio to user)
        source.connect(audioContext.destination);

        // Load audio worklet for PCM extraction
        await audioContext.audioWorklet.addModule('audio-processor.js');
        audioWorklet = new AudioWorkletNode(audioContext, 'audio-processor');

        // Connect source to worklet for processing
        source.connect(audioWorklet);

        // Handle processed audio data
        audioWorklet.port.onmessage = (event) => {
            if (!isPaused && websocket?.readyState === WebSocket.OPEN) {
                // Send raw PCM data to server
                websocket.send(event.data);
            }
        };

        // Connect to WebSocket server
        await connectWebSocket(serverUrl, token);

        console.log('[Offscreen] Capture started successfully');
    } catch (error) {
        console.error('[Offscreen] Failed to start capture:', error);
        await chrome.runtime.sendMessage({
            type: 'ERROR',
            code: 'CAPTURE_FAILED',
            error: error.message,
        });
        throw error;
    }
}

/**
 * Connect to WebSocket server
 */
async function connectWebSocket(serverUrl, token) {
    return new Promise((resolve, reject) => {
        const wsUrl = serverUrl;  // No token in URL
        websocket = new WebSocket(wsUrl);

        websocket.onopen = () => {
            console.log('[Offscreen] WebSocket connected, readyState:', websocket.readyState);
            // Send auth token as first message after connect
            websocket.send(JSON.stringify({ type: 'auth', token }));
        };

        websocket.onmessage = async (event) => {
            try {
                const message = JSON.parse(event.data);

                // When server is ready, NOW send the start command
                if (message.type === 'ready') {
                    console.log('[Offscreen] Server ready, sending start command...');
                    websocket.send(JSON.stringify({ type: 'start' }));
                    console.log('[Offscreen] Start command sent');
                    resolve();
                    return;
                }

                await handleServerMessage(message);
            } catch (error) {
                console.error('[Offscreen] Failed to parse message:', error);
            }
        };

        websocket.onerror = (error) => {
            console.error('[Offscreen] WebSocket error:', error);
            reject(error);
        };

        websocket.onclose = (event) => {
            console.log('[Offscreen] WebSocket closed:', event.code, event.reason);
            if (event.code !== 1000) {
                chrome.runtime.sendMessage({
                    type: 'ERROR',
                    code: 'CONNECTION_CLOSED',
                    error: event.reason || 'Connection closed unexpectedly',
                });
            }
        };
    });
}

/**
 * Handle messages from server
 */
async function handleServerMessage(message) {
    switch (message.type) {
        case 'ready':
            console.log('[Offscreen] Server ready, target language:', message.targetLanguage);
            break;

        case 'error':
            console.error('[Offscreen] Server error:', message.code, message.message);
            if (message.code === 'INVALID_TOKEN' || message.code === 'MISSING_TOKEN') {
                await chrome.runtime.sendMessage({
                    type: 'ERROR',
                    code: 'AUTH_FAILED',
                    error: 'Authentication failed. Please log in again.',
                });
                await stopCapture();
            }
            await chrome.runtime.sendMessage({
                type: 'ERROR',
                code: message.code,
                error: message.message,
            });
            if (message.code === 'QUOTA_EXCEEDED') {
                await stopCapture();
            }
            break;

        case 'streaming':
            console.log('[Offscreen] Streaming started');
            await chrome.runtime.sendMessage({ type: 'CAPTURE_STARTED' });
            break;

        case 'subtitle':
            // Forward to background -> content script
            await chrome.runtime.sendMessage({
                type: 'SUBTITLE',
                tabId: currentTabId,
                text: message.text,
                isFinal: message.isFinal,
            });
            break;

        case 'usage':
            await chrome.runtime.sendMessage({
                type: 'USAGE_UPDATE',
                minutesUsed: message.minutesUsed,
                remaining: message.remaining,
            });
            break;

        case 'error':
            console.error('[Offscreen] Server error:', message.code, message.message);
            await chrome.runtime.sendMessage({
                type: 'ERROR',
                code: message.code,
                error: message.message,
            });
            if (message.code === 'QUOTA_EXCEEDED') {
                await stopCapture();
            }
            break;

        case 'stopped':
            console.log('[Offscreen] Server confirmed stop');
            break;

        default:
            console.warn('[Offscreen] Unknown server message:', message.type);
    }
}

/**
 * Stop audio capture and cleanup
 */
async function stopCapture() {
    console.log('[Offscreen] Stopping capture');

    // Send stop to server
    if (websocket?.readyState === WebSocket.OPEN) {
        websocket.send(JSON.stringify({ type: 'stop' }));
        websocket.close(1000, 'User stopped');
    }
    websocket = null;

    // Stop audio worklet
    if (audioWorklet) {
        audioWorklet.disconnect();
        audioWorklet = null;
    }

    // Close audio context
    if (audioContext) {
        await audioContext.close();
        audioContext = null;
    }

    // Stop media stream tracks
    if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop());
        mediaStream = null;
    }

    currentTabId = null;
    isPaused = false;

    await chrome.runtime.sendMessage({ type: 'CAPTURE_STOPPED' });
}

/**
 * Pause audio streaming (but keep connection alive)
 */
function pauseCapture() {
    isPaused = true;
    if (websocket?.readyState === WebSocket.OPEN) {
        websocket.send(JSON.stringify({ type: 'pause' }));
    }
    console.log('[Offscreen] Capture paused');
}

/**
 * Resume audio streaming
 */
function resumeCapture() {
    isPaused = false;
    if (websocket?.readyState === WebSocket.OPEN) {
        websocket.send(JSON.stringify({ type: 'resume' }));
    }
    console.log('[Offscreen] Capture resumed');
}

/**
 * Handle messages from background script
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('[Offscreen] Received message:', message.type);

    switch (message.type) {
        case 'OFFSCREEN_START_CAPTURE':
            startCapture(message.streamId, message.tabId, message.token, message.serverUrl)
                .then(() => sendResponse({ success: true }))
                .catch(error => sendResponse({ error: error.message }));
            return true; // Async response

        case 'OFFSCREEN_STOP_CAPTURE':
            stopCapture()
                .then(() => sendResponse({ success: true }))
                .catch(error => sendResponse({ error: error.message }));
            return true;

        case 'OFFSCREEN_PAUSE':
            pauseCapture();
            sendResponse({ success: true });
            break;

        case 'OFFSCREEN_RESUME':
            resumeCapture();
            sendResponse({ success: true });
            break;

        default:
            // Ignore messages not meant for offscreen
            break;
    }
});

console.log('[Offscreen] Document loaded');
