/**
 * DeepL Translation Service
 * Primary translator with Google NMT fallback for unsupported languages
 */

// DeepL supported languages (as of 2024)
const DEEPL_LANGUAGES = new Set([
    'bg', 'cs', 'da', 'de', 'el', 'en', 'es', 'et', 'fi', 'fr',
    'hu', 'id', 'it', 'ja', 'ko', 'lt', 'lv', 'nb', 'nl', 'pl',
    'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'tr', 'uk', 'zh',
]);

// Map some language codes to DeepL format
const DEEPL_LANG_MAP = {
    'zh': 'ZH',           // Chinese (simplified)
    'zh-cn': 'ZH',        // Chinese (simplified)
    'zh-tw': 'ZH',        // Chinese (traditional) - DeepL handles both
    'pt': 'PT-BR',        // Default to Brazilian Portuguese
    'pt-br': 'PT-BR',
    'pt-pt': 'PT-PT',
    'en': 'EN-US',        // Default to American English
    'en-us': 'EN-US',
    'en-gb': 'EN-GB',
};

/**
 * Check if DeepL supports a language
 */
export function isDeepLSupported(langCode) {
    const normalized = langCode?.toLowerCase().split('-')[0];
    return DEEPL_LANGUAGES.has(normalized);
}

/**
 * Translate text using DeepL API
 * @param {string} text - Text to translate
 * @param {string} targetLanguage - Target language code
 * @param {string} [sourceLanguage] - Source language (optional, auto-detect if not provided)
 * @returns {Promise<{translatedText: string, detectedLanguage: string}>}
 */
export async function translateWithDeepL(text, targetLanguage, sourceLanguage = null) {
    if (!text || !text.trim()) {
        return { translatedText: '', detectedLanguage: null };
    }

    const apiKey = process.env.DEEPL_API_KEY;
    if (!apiKey) {
        throw new Error('DEEPL_API_KEY not configured');
    }

    // Determine API endpoint (free vs pro)
    const isFreeKey = apiKey.endsWith(':fx');
    const baseUrl = isFreeKey
        ? 'https://api-free.deepl.com/v2/translate'
        : 'https://api.deepl.com/v2/translate';

    // Map target language to DeepL format
    const targetLang = DEEPL_LANG_MAP[targetLanguage.toLowerCase()]
        || targetLanguage.toUpperCase();

    const params = new URLSearchParams({
        text,
        target_lang: targetLang,
    });

    // Only set source language if provided
    if (sourceLanguage) {
        const sourceLang = DEEPL_LANG_MAP[sourceLanguage.toLowerCase()]
            || sourceLanguage.toUpperCase().split('-')[0];  // DeepL source langs are 2-char
        params.append('source_lang', sourceLang);
    }

    try {
        const response = await fetch(baseUrl, {
            method: 'POST',
            headers: {
                'Authorization': `DeepL-Auth-Key ${apiKey}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: params,
        });

        if (!response.ok) {
            const error = await response.text();
            console.error('[DeepL] API error:', response.status, error);
            throw new Error(`DeepL API error: ${response.status}`);
        }

        const data = await response.json();
        const translation = data.translations?.[0];

        return {
            translatedText: translation?.text || '',
            detectedLanguage: translation?.detected_source_language?.toLowerCase() || sourceLanguage,
        };
    } catch (error) {
        console.error('[DeepL] Translation error:', error.message);
        throw error;
    }
}

/**
 * Batch translate multiple texts using DeepL
 * @param {string[]} texts - Array of texts to translate
 * @param {string} targetLanguage - Target language code
 * @param {string} [sourceLanguage] - Source language (optional)
 * @returns {Promise<Array<{translatedText: string, detectedLanguage: string}>>}
 */
export async function batchTranslateWithDeepL(texts, targetLanguage, sourceLanguage = null) {
    const validTexts = texts.filter(t => t && t.trim());
    if (validTexts.length === 0) {
        return [];
    }

    const apiKey = process.env.DEEPL_API_KEY;
    if (!apiKey) {
        throw new Error('DEEPL_API_KEY not configured');
    }

    const isFreeKey = apiKey.endsWith(':fx');
    const baseUrl = isFreeKey
        ? 'https://api-free.deepl.com/v2/translate'
        : 'https://api.deepl.com/v2/translate';

    const targetLang = DEEPL_LANG_MAP[targetLanguage.toLowerCase()]
        || targetLanguage.toUpperCase();

    const params = new URLSearchParams({
        target_lang: targetLang,
    });

    // Add each text as a separate 'text' parameter
    validTexts.forEach(t => params.append('text', t));

    if (sourceLanguage) {
        const sourceLang = DEEPL_LANG_MAP[sourceLanguage.toLowerCase()]
            || sourceLanguage.toUpperCase().split('-')[0];
        params.append('source_lang', sourceLang);
    }

    try {
        const response = await fetch(baseUrl, {
            method: 'POST',
            headers: {
                'Authorization': `DeepL-Auth-Key ${apiKey}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: params,
        });

        if (!response.ok) {
            throw new Error(`DeepL API error: ${response.status}`);
        }

        const data = await response.json();

        return data.translations.map(t => ({
            translatedText: t.text || '',
            detectedLanguage: t.detected_source_language?.toLowerCase() || sourceLanguage,
        }));
    } catch (error) {
        console.error('[DeepL] Batch translation error:', error.message);
        throw error;
    }
}
