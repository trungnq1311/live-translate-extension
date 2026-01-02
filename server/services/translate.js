/**
 * Translation Service - DeepL Primary, Google NMT Fallback
 *
 * Uses DeepL API for best quality, falls back to Google Cloud Translation
 * for languages not supported by DeepL (100+ languages)
 */

import { TranslationServiceClient } from '@google-cloud/translate';
import { translateWithDeepL, isDeepLSupported, batchTranslateWithDeepL } from './deepl.js';
import { writeFileSync, existsSync } from 'fs';
import { join } from 'path';

// Handle base64-encoded Google credentials for Railway deployment
if (process.env.GOOGLE_CREDENTIALS_BASE64 && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const credentialsPath = join(process.cwd(), 'google-credentials.json');
    if (!existsSync(credentialsPath)) {
        const credentials = Buffer.from(process.env.GOOGLE_CREDENTIALS_BASE64, 'base64').toString('utf-8');
        writeFileSync(credentialsPath, credentials);
        console.log('[Translate] Google credentials decoded from GOOGLE_CREDENTIALS_BASE64');
    }
    process.env.GOOGLE_APPLICATION_CREDENTIALS = credentialsPath;
}

let googleClient = null;

/**
 * Get or create the Google translation client (singleton)
 */
function getGoogleClient() {
    if (!googleClient) {
        googleClient = new TranslationServiceClient();
    }
    return googleClient;
}

/**
 * Translate text using Google Cloud Translation NMT (fallback)
 */
async function translateWithGoogle(text, targetLanguage, sourceLanguage = null) {
    const client = getGoogleClient();
    const projectId = process.env.GOOGLE_PROJECT_ID;
    const location = 'global';

    const request = {
        parent: `projects/${projectId}/locations/${location}`,
        contents: [text],
        mimeType: 'text/plain',
        targetLanguageCode: targetLanguage,
    };

    if (sourceLanguage) {
        request.sourceLanguageCode = sourceLanguage;
    }

    const [response] = await client.translateText(request);
    const translation = response.translations[0];

    return {
        translatedText: translation.translatedText,
        detectedLanguage: translation.detectedLanguageCode || sourceLanguage,
    };
}

/**
 * Translate text - uses DeepL for supported languages, Google for others
 *
 * @param {string} text - Text to translate
 * @param {string} targetLanguage - Target language code (e.g., 'en', 'es', 'ja')
 * @param {string} [sourceLanguage] - Source language code (optional, auto-detect if not provided)
 * @returns {Promise<{translatedText: string, detectedLanguage: string, provider: string}>}
 */
export async function translateText(text, targetLanguage, sourceLanguage = null) {
    if (!text || !text.trim()) {
        return { translatedText: '', detectedLanguage: null, provider: null };
    }

    // Check if DeepL supports the target language
    const useDeepL = process.env.DEEPL_API_KEY && isDeepLSupported(targetLanguage);

    try {
        if (useDeepL) {
            const result = await translateWithDeepL(text, targetLanguage, sourceLanguage);
            return { ...result, provider: 'deepl' };
        }
    } catch (error) {
        console.warn('[Translate] DeepL failed, falling back to Google:', error.message);
        // Fall through to Google
    }

    // Fallback to Google NMT
    try {
        const result = await translateWithGoogle(text, targetLanguage, sourceLanguage);
        return { ...result, provider: 'google' };
    } catch (error) {
        console.error('[Translate] Google translation failed:', error.message);
        throw error;
    }
}

/**
 * Batch translate multiple texts
 *
 * @param {string[]} texts - Array of texts to translate
 * @param {string} targetLanguage - Target language code
 * @param {string} [sourceLanguage] - Source language code (optional)
 * @returns {Promise<Array<{translatedText: string, detectedLanguage: string, provider: string}>>}
 */
export async function translateBatch(texts, targetLanguage, sourceLanguage = null) {
    const validTexts = texts.filter(t => t && t.trim());
    if (validTexts.length === 0) {
        return [];
    }

    const useDeepL = process.env.DEEPL_API_KEY && isDeepLSupported(targetLanguage);

    try {
        if (useDeepL) {
            const results = await batchTranslateWithDeepL(validTexts, targetLanguage, sourceLanguage);
            return results.map(r => ({ ...r, provider: 'deepl' }));
        }
    } catch (error) {
        console.warn('[Translate] DeepL batch failed, falling back to Google:', error.message);
    }

    // Fallback to Google batch
    const client = getGoogleClient();
    const projectId = process.env.GOOGLE_PROJECT_ID;
    const location = 'global';

    const request = {
        parent: `projects/${projectId}/locations/${location}`,
        contents: validTexts,
        mimeType: 'text/plain',
        targetLanguageCode: targetLanguage,
    };

    if (sourceLanguage) {
        request.sourceLanguageCode = sourceLanguage;
    }

    try {
        const [response] = await client.translateText(request);
        return response.translations.map(t => ({
            translatedText: t.translatedText,
            detectedLanguage: t.detectedLanguageCode || sourceLanguage,
            provider: 'google',
        }));
    } catch (error) {
        console.error('[Translate] Google batch translation failed:', error.message);
        throw error;
    }
}

/**
 * Get available translation providers status
 */
export function getProvidersStatus() {
    return {
        deepl: !!process.env.DEEPL_API_KEY,
        google: !!process.env.GOOGLE_PROJECT_ID,
    };
}
