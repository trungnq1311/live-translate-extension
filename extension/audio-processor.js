/**
 * AudioWorklet Processor for PCM extraction
 * Runs in audio worklet thread, converts audio to 16-bit PCM at 16kHz
 */

class AudioProcessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.bufferSize = 4096; // Process in chunks
        this.buffer = new Float32Array(this.bufferSize);
        this.bufferIndex = 0;
    }

    /**
     * Process audio frames
     * @param {Float32Array[][]} inputs - Input audio channels
     * @param {Float32Array[][]} outputs - Output audio channels (unused)
     * @returns {boolean} - Keep processor alive
     */
    process(inputs) {
        const input = inputs[0];
        if (!input || input.length === 0) {
            return true;
        }

        const channelData = input[0]; // Mono, first channel
        if (!channelData) {
            return true;
        }

        // Accumulate samples
        for (let i = 0; i < channelData.length; i++) {
            this.buffer[this.bufferIndex++] = channelData[i];

            if (this.bufferIndex >= this.bufferSize) {
                // Convert to 16-bit PCM and send
                this.sendBuffer();
                this.bufferIndex = 0;
            }
        }

        return true;
    }

    /**
     * Convert float32 buffer to 16-bit PCM and send to main thread
     */
    sendBuffer() {
        // Convert to 16-bit PCM (linear16)
        const pcmBuffer = new Int16Array(this.bufferSize);

        for (let i = 0; i < this.bufferSize; i++) {
            // Clamp to [-1, 1] and convert to 16-bit
            const sample = Math.max(-1, Math.min(1, this.buffer[i]));
            pcmBuffer[i] = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
        }

        // Send as ArrayBuffer
        this.port.postMessage(pcmBuffer.buffer, [pcmBuffer.buffer]);

        // Reallocate buffer (transferred to main thread)
        this.buffer = new Float32Array(this.bufferSize);
    }
}

registerProcessor('audio-processor', AudioProcessor);
