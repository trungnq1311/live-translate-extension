import { createClient, LiveTranscriptionEvents } from '@deepgram/sdk';

/**
 * Create a Deepgram live transcription connection
 * @param {Object} options
 * @param {string} options.language - Source language hint (optional, auto-detect if not provided)
 * @param {Function} options.onTranscript - Callback for transcription results
 * @param {Function} options.onError - Callback for errors
 * @param {Function} options.onClose - Callback for connection close
 * @returns {Promise<Object>} Deepgram live connection
 */
export async function createLiveTranscription({ language, onTranscript, onError, onClose }) {
    const deepgram = createClient(process.env.DEEPGRAM_API_KEY);

    const connection = deepgram.listen.live({
        model: 'nova-3',
        language: language || 'multi',  // Multi-language auto-detection
        smart_format: true,
        punctuate: true,
        interim_results: true,  // Get partial results for lower latency
        utterance_end_ms: 1000,  // Detect end of speech
        vad_events: true,  // Voice activity detection
        encoding: 'linear16',
        sample_rate: 16000,
        channels: 1,
    });

    connection.on(LiveTranscriptionEvents.Open, () => {
        console.log('[Deepgram] Connection opened');
    });

    connection.on(LiveTranscriptionEvents.Transcript, (data) => {
        const transcript = data.channel?.alternatives?.[0]?.transcript;
        if (transcript && transcript.trim()) {
            const isFinal = data.is_final;
            const detectedLanguage = data.channel?.detected_language;
            onTranscript({
                text: transcript,
                isFinal,
                language: detectedLanguage,
                confidence: data.channel?.alternatives?.[0]?.confidence,
            });
        }
    });

    connection.on(LiveTranscriptionEvents.Error, (err) => {
        console.error('[Deepgram] Error:', err);
        onError?.(err);
    });

    connection.on(LiveTranscriptionEvents.Close, () => {
        console.log('[Deepgram] Connection closed');
        onClose?.();
    });

    return connection;
}
