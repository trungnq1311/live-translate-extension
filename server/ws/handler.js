import jwt from 'jsonwebtoken';
import { createLiveTranscription } from '../services/deepgram.js';
import { translateText } from '../services/translate.js';
import { hasQuota, incrementUsage, startSession, endSession } from '../services/usage.js';
import { query } from '../db/pool.js';

// Active sessions map: ws -> session state
const sessions = new Map();

/**
 * Verify JWT token from WebSocket connection
 * @param {string} token - JWT token
 * @returns {Promise<Object>} User data
 */
async function verifyToken(token) {
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Fetch user from database
        const result = await query('SELECT id, email, tier, target_language FROM users WHERE id = $1', [decoded.userId]);
        if (result.rows.length === 0) {
            throw new Error('User not found');
        }

        return result.rows[0];
    } catch (error) {
        throw new Error('Invalid token');
    }
}

/**
 * Handle WebSocket connection
 * @param {WebSocket} ws - WebSocket connection
 * @param {import('http').IncomingMessage} req - HTTP request
 */
export async function handleConnection(ws, req) {
    console.log('[WS] New connection attempt');

    // Initialize session state (without user until auth)
    const sessionState = {
        user: null,
        deepgramConnection: null,
        sessionId: null,
        startTime: null,
        minuteTracker: null,
        isPaused: false,
        detectedLanguage: null,
        awaitingAuth: true,
    };
    sessions.set(ws, sessionState);

    // Handle incoming messages
    ws.on('message', async (data, isBinary) => {
        console.log('[WS] Message received - isBinary:', isBinary, 'length:', data.length);
        const state = sessions.get(ws);
        if (!state) return;

        // Handle control messages (JSON)
        if (!isBinary) {
            try {
                const message = JSON.parse(data.toString());
                console.log('[WS] Control message received:', message.type);
                await handleControlMessage(ws, state, message);
            } catch (error) {
                console.error('[WS] Invalid message:', error);
            }
            return;
        }

        // Handle audio data (binary) - only if authenticated
        if (!state.awaitingAuth && state.deepgramConnection && !state.isPaused) {
            console.log('[WS] Sending audio data to Deepgram, bytes:', data.length);
            state.deepgramConnection.send(data);
        } else if (state.awaitingAuth) {
            console.log('[WS] Audio received but not authenticated yet');
        } else {
            console.log('[WS] Audio received but NOT sent - deepgramConnection:', !!state.deepgramConnection, 'isPaused:', state.isPaused);
        }
    });

    ws.on('close', () => {
        console.log('[WS] Connection closed');
        cleanupSession(ws);
    });

    ws.on('error', (error) => {
        console.error('[WS] Error:', error);
        cleanupSession(ws);
    });
}

/**
 * Handle control messages from client
 */
async function handleControlMessage(ws, state, message) {
    switch (message.type) {
        case 'auth':
            // Authenticate via token in first message (not URL)
            if (state.user) {
                console.log('[WS] Already authenticated');
                return;
            }
            if (!message.token) {
                ws.send(JSON.stringify({ type: 'error', code: 'MISSING_TOKEN', message: 'No token provided' }));
                ws.close(4001, 'Missing authentication token');
                return;
            }
            try {
                state.user = await verifyToken(message.token);
                console.log(`[WS] Authenticated user: ${state.user.email}`);
            } catch (error) {
                ws.send(JSON.stringify({ type: 'error', code: 'INVALID_TOKEN', message: 'Invalid token' }));
                ws.close(4002, 'Invalid authentication token');
                return;
            }
            // Check quota after authentication
            const hasRemainingQuota = await hasQuota(state.user.id);
            if (!hasRemainingQuota) {
                ws.send(JSON.stringify({ type: 'error', code: 'QUOTA_EXCEEDED', message: 'Monthly quota exceeded' }));
                ws.close(4003, 'Quota exceeded');
                return;
            }
            state.awaitingAuth = false;
            // Send ready confirmation
            ws.send(JSON.stringify({ type: 'ready', targetLanguage: state.user.target_language }));
            break;

        case 'start':
            await startStreaming(ws, state);
            break;

        case 'pause':
            state.isPaused = true;
            console.log('[WS] Stream paused');
            break;

        case 'resume':
            state.isPaused = false;
            console.log('[WS] Stream resumed');
            break;

        case 'stop':
            await stopStreaming(ws, state);
            break;

        case 'set_language':
            if (message.language) {
                state.user.target_language = message.language;
                await query('UPDATE users SET target_language = $1 WHERE id = $2', [message.language, state.user.id]);
            }
            break;

        default:
            console.warn('[WS] Unknown message type:', message.type);
    }
}

/**
 * Start audio streaming and transcription
 */
async function startStreaming(ws, state) {
    if (!state.user) {
        ws.send(JSON.stringify({ type: 'error', code: 'NOT_AUTHENTICATED', message: 'Not authenticated' }));
        return;
    }
    if (state.deepgramConnection) {
        console.log('[WS] Already streaming');
        return;
    }

    console.log('[WS] Starting stream');

    // Create session record
    state.sessionId = await startSession(state.user.id, state.user.target_language);
    state.startTime = Date.now();

    // Start minute tracking (increment usage every minute)
    state.minuteTracker = setInterval(async () => {
        const usage = await incrementUsage(state.user.id, 1);
        ws.send(JSON.stringify({ type: 'usage', ...usage }));

        if (usage.remaining <= 0) {
            ws.send(JSON.stringify({ type: 'error', code: 'QUOTA_EXCEEDED', message: 'Monthly quota exceeded' }));
            await stopStreaming(ws, state);
            ws.close(4003, 'Quota exceeded');
        }
    }, 60000);  // Every minute

    // Create Deepgram connection
    console.log('[WS] Creating Deepgram connection...');
    state.deepgramConnection = await createLiveTranscription({
        onTranscript: async (result) => {
            state.detectedLanguage = result.language || state.detectedLanguage;

            // Skip translation if already in target language
            if (result.language === state.user.target_language) {
                ws.send(JSON.stringify({
                    type: 'subtitle',
                    text: result.text,
                    isFinal: result.isFinal,
                    sourceLanguage: result.language,
                }));
                return;
            }

            try {
                // Translate the text
                const { translatedText } = await translateText(
                    result.text,
                    state.user.target_language,
                    result.language
                );

                ws.send(JSON.stringify({
                    type: 'subtitle',
                    text: translatedText,
                    original: result.text,
                    isFinal: result.isFinal,
                    sourceLanguage: result.language,
                }));
            } catch (error) {
                console.error('[WS] Translation error:', error);
                // Send original text if translation fails
                ws.send(JSON.stringify({
                    type: 'subtitle',
                    text: result.text,
                    isFinal: result.isFinal,
                    sourceLanguage: result.language,
                    translationError: true,
                }));
            }
        },
        onError: (error) => {
            ws.send(JSON.stringify({ type: 'error', code: 'TRANSCRIPTION_ERROR', message: error.message }));
        },
        onClose: () => {
            console.log('[WS] Deepgram connection closed');
        },
    });

    ws.send(JSON.stringify({ type: 'streaming' }));
}

/**
 * Stop audio streaming
 */
async function stopStreaming(ws, state) {
    if (!state.deepgramConnection) return;

    console.log('[WS] Stopping stream');

    // Clear minute tracker
    if (state.minuteTracker) {
        clearInterval(state.minuteTracker);
        state.minuteTracker = null;
    }

    // Close Deepgram connection
    state.deepgramConnection.finish();
    state.deepgramConnection = null;

    // Calculate total minutes
    const totalMs = Date.now() - state.startTime;
    const totalMinutes = Math.ceil(totalMs / 60000);

    // End session record
    if (state.sessionId) {
        await endSession(state.sessionId, totalMinutes, state.detectedLanguage);
        state.sessionId = null;
    }

    ws.send(JSON.stringify({ type: 'stopped' }));
}

/**
 * Cleanup session on disconnect
 */
function cleanupSession(ws) {
    const state = sessions.get(ws);
    if (!state) return;

    if (state.minuteTracker) {
        clearInterval(state.minuteTracker);
    }

    if (state.deepgramConnection) {
        state.deepgramConnection.finish();
    }

    if (state.sessionId) {
        const totalMs = Date.now() - state.startTime;
        const totalMinutes = Math.ceil(totalMs / 60000);
        endSession(state.sessionId, totalMinutes, state.detectedLanguage).catch(console.error);
    }

    sessions.delete(ws);
}
