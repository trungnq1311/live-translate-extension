/**
 * Content Script - Subtitle Overlay & Video Monitoring
 * Injected into all pages to render subtitles and detect video state
 */

let subtitleContainer = null;
let currentSubtitleElement = null;
let hideTimeout = null;
let isActive = false;

// Subtitle accumulation for smooth display
let finalizedText = '';  // Text that's been finalized (won't change)
let currentInterimText = '';  // Current interim text (may change)

const SUBTITLE_HIDE_DELAY = 5000; // Hide subtitle after 5s of no new text
const MAX_ACCUMULATED_LENGTH = 100; // Max chars to keep (prevents endless growth)

/**
 * Create subtitle overlay container
 */
function createSubtitleContainer() {
    if (subtitleContainer) return;

    // Find the primary video element
    const video = findPrimaryVideo();
    if (!video) {
        console.log('[Content] No video element found for subtitle positioning');
        return;
    }

    // Find the appropriate video container (handles YouTube's complex DOM)
    const videoContainer = findVideoContainer(video);
    if (!videoContainer) {
        console.log('[Content] No suitable video container found');
        return;
    }

    // Ensure the container has relative positioning for absolute child
    const containerStyle = getComputedStyle(videoContainer);
    if (containerStyle.position === 'static') {
        videoContainer.style.position = 'relative';
    }

    subtitleContainer = document.createElement('div');
    subtitleContainer.id = 'live-translate-container';
    subtitleContainer.innerHTML = `
        <div id="live-translate-subtitle"></div>
    `;

    // Insert into video container
    videoContainer.appendChild(subtitleContainer);

    currentSubtitleElement = document.getElementById('live-translate-subtitle');
    console.log('[Content] Subtitle container created inside video container');
}

/**
 * Find the primary (largest/most visible) video element
 */
function findPrimaryVideo() {
    const videos = Array.from(document.querySelectorAll('video'));
    if (videos.length === 0) return null;
    if (videos.length === 1) return videos[0];

    // Find the largest visible video
    return videos.reduce((largest, video) => {
        const rect = video.getBoundingClientRect();
        const area = rect.width * rect.height;
        const largestRect = largest.getBoundingClientRect();
        const largestArea = largestRect.width * largestRect.height;
        return area > largestArea ? video : largest;
    }, videos[0]);
}

/**
 * Find the appropriate container for the video (handles YouTube's complex DOM)
 */
function findVideoContainer(video) {
    // YouTube-specific: look for the player container
    const ytPlayer = document.querySelector('#movie_player, .html5-video-player');
    if (ytPlayer && ytPlayer.contains(video)) {
        return ytPlayer;
    }

    // Generic: walk up the DOM to find a container with reasonable dimensions
    let container = video.parentElement;
    const videoRect = video.getBoundingClientRect();

    while (container && container !== document.body) {
        const rect = container.getBoundingClientRect();
        // Found a container that matches the video dimensions
        if (rect.width >= videoRect.width * 0.9 && rect.height >= videoRect.height * 0.9) {
            return container;
        }
        container = container.parentElement;
    }

    // Fallback to immediate parent
    return video.parentElement;
}

/**
 * Remove subtitle overlay
 */
function removeSubtitleContainer() {
    if (subtitleContainer) {
        subtitleContainer.remove();
        subtitleContainer = null;
        currentSubtitleElement = null;
    }
}

/**
 * Render subtitle text
 * Shows interim results immediately for low latency, accumulates final text
 */
function renderSubtitle(text, isFinal) {
    if (!currentSubtitleElement) {
        createSubtitleContainer();
    }

    if (!currentSubtitleElement) return;

    if (isFinal) {
        // Append this final text to accumulated text
        if (finalizedText) {
            finalizedText += ' ' + text;
        } else {
            finalizedText = text;
        }
        currentInterimText = '';

        // Trim if too long (keep recent text only)
        if (finalizedText.length > MAX_ACCUMULATED_LENGTH) {
            // Find a space near the trim point to avoid cutting words
            const trimPoint = finalizedText.length - MAX_ACCUMULATED_LENGTH;
            const spaceIndex = finalizedText.indexOf(' ', trimPoint);
            if (spaceIndex > 0) {
                finalizedText = finalizedText.substring(spaceIndex + 1);
            }
        }

        // Display full accumulated text
        currentSubtitleElement.textContent = finalizedText;
        currentSubtitleElement.classList.remove('interim');
    } else {
        // Show interim immediately - finalized text + current interim
        currentInterimText = text;
        const displayText = finalizedText ? finalizedText + ' ' + text : text;
        currentSubtitleElement.textContent = displayText;
        currentSubtitleElement.classList.add('interim');
    }

    currentSubtitleElement.classList.add('visible');

    // Reset hide timeout
    if (hideTimeout) {
        clearTimeout(hideTimeout);
    }

    hideTimeout = setTimeout(() => {
        if (currentSubtitleElement) {
            currentSubtitleElement.classList.remove('visible');
            // Clear accumulated text when hidden
            finalizedText = '';
            currentInterimText = '';
        }
    }, SUBTITLE_HIDE_DELAY);
}

/**
 * Find all video elements on page
 */
function findVideoElements() {
    return Array.from(document.querySelectorAll('video'));
}

/**
 * Monitor video element for play/pause events
 */
function monitorVideo(video) {
    video.addEventListener('play', () => {
        if (isActive) {
            chrome.runtime.sendMessage({ type: 'RESUME_CAPTURE' });
            console.log('[Content] Video playing - resumed capture');
        }
    });

    video.addEventListener('pause', () => {
        if (isActive) {
            chrome.runtime.sendMessage({ type: 'PAUSE_CAPTURE' });
            console.log('[Content] Video paused - paused capture');
        }
    });

    console.log('[Content] Monitoring video element');
}

/**
 * Initialize video monitoring
 */
function initVideoMonitoring() {
    // Monitor existing videos
    findVideoElements().forEach(monitorVideo);

    // Watch for new video elements (for SPAs like YouTube)
    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node.nodeName === 'VIDEO') {
                    monitorVideo(node);
                } else if (node.querySelectorAll) {
                    node.querySelectorAll('video').forEach(monitorVideo);
                }
            }
        }
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true,
    });
}

/**
 * Handle messages from background script
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.type) {
        case 'RENDER_SUBTITLE':
            renderSubtitle(message.text, message.isFinal);
            sendResponse({ success: true });
            break;

        case 'ACTIVATE':
            isActive = true;
            createSubtitleContainer();
            initVideoMonitoring();
            sendResponse({ success: true });
            break;

        case 'DEACTIVATE':
            isActive = false;
            // Clear subtitle text
            finalizedText = '';
            currentInterimText = '';
            if (hideTimeout) {
                clearTimeout(hideTimeout);
                hideTimeout = null;
            }
            removeSubtitleContainer();
            sendResponse({ success: true });
            break;

        default:
            break;
    }
});

// Initialize on load
console.log('[Content] Live Translate content script loaded');
