/**
 * @file
 * Utility functions to detect and persist the preferred locale across
 * URL query parameters, the shared `mc_remote_lang` Cookie, `localStorage`,
 * and browser language settings.
 */

import cookie from 'cookie';
import queryString from 'query-string';

const SHARED_LANG_KEY = 'mc_remote_lang';

const canonicalLocale = function (candidate, supportedLocales) {
    const normalizedCandidate = candidate.toLowerCase();
    for (const locale of supportedLocales) {
        if (locale.toLowerCase() === normalizedCandidate) return locale;
    }
    return null;
};

const toBcp47LocaleTag = function (locale) {
    if (typeof locale !== 'string') return '';
    const trimmed = locale.trim();
    if (!trimmed) return '';
    return trimmed
        .split(/[-_]/)
        .filter(Boolean)
        .map((segment, index) => {
            if (index === 0) return segment.toLowerCase();
            if (/^[a-z]{4}$/i.test(segment)) {
                return `${segment.charAt(0).toUpperCase()}${segment.slice(1).toLowerCase()}`;
            }
            if (/^[a-z]{2}$/i.test(segment)) {
                return segment.toUpperCase();
            }
            return segment.toLowerCase();
        })
        .join('-');
};

const resolveSupportedLocale = function (candidate, supportedLocales) {
    if (typeof candidate !== 'string') return null;
    const normalized = candidate.trim().replace(/_/g, '-');
    if (!normalized) return null;

    const exact = canonicalLocale(normalized, supportedLocales);
    if (exact) return exact;

    const lower = normalized.toLowerCase();
    if (
        lower === 'zh-tw' ||
        lower === 'zh-hk' ||
        lower === 'zh-mo' ||
        (lower.startsWith('zh-') && lower.includes('hant'))
    ) {
        return canonicalLocale('zh-tw', supportedLocales);
    }
    if (
        lower === 'zh' ||
        lower === 'zh-cn' ||
        lower === 'zh-sg' ||
        lower.startsWith('zh-')
    ) {
        return canonicalLocale('zh-cn', supportedLocales);
    }

    const base = lower.split('-')[0];
    if (base === 'pt') {
        return canonicalLocale('pt-br', supportedLocales) || canonicalLocale('pt', supportedLocales);
    }
    return canonicalLocale(base, supportedLocales);
};

const readCookieLocale = function () {
    try {
        if (typeof document === 'undefined' || typeof document.cookie !== 'string') return null;
        const parsed = cookie.parse(document.cookie) || {};
        const value = parsed[SHARED_LANG_KEY];
        return typeof value === 'string' && value.trim() ? value.trim() : null;
    } catch {
        return null;
    }
};

const readStoredLocale = function () {
    try {
        const storage = (typeof window !== 'undefined' && window.localStorage) || globalThis.localStorage;
        if (!storage || typeof storage.getItem !== 'function') return null;
        const value = storage.getItem(SHARED_LANG_KEY);
        return typeof value === 'string' && value.trim() ? value.trim() : null;
    } catch {
        return null;
    }
};

const formatMcRemoteLanguageCookie = function (bcp47Tag, locationLike) {
    if (!locationLike) return null;
    const protocol = locationLike.protocol;
    if (protocol !== 'http:' && protocol !== 'https:') return null;

    const host = locationLike.hostname || '';
    const attrs = [
        `${SHARED_LANG_KEY}=${encodeURIComponent(bcp47Tag)}`,
        'Path=/',
        'Max-Age=31536000',
        'SameSite=Lax'
    ];
    if (host === 'mc-remote.com' || host.endsWith('.mc-remote.com')) {
        attrs.push('Domain=.mc-remote.com', 'Secure');
    } else if (protocol === 'https:') {
        attrs.push('Secure');
    }
    return attrs.join('; ');
};

const persistMcRemoteLanguage = function (locale) {
    const tag = toBcp47LocaleTag(locale);
    if (!tag) return;

    try {
        const storage = (typeof window !== 'undefined' && window.localStorage) || globalThis.localStorage;
        if (storage && typeof storage.setItem === 'function') {
            storage.setItem(SHARED_LANG_KEY, tag);
        }
    } catch {
        // Ignore storage errors (private browsing / restricted iframe).
    }

    try {
        if (typeof document === 'undefined' || typeof window === 'undefined') return;
        const cookieString = formatMcRemoteLanguageCookie(tag, window.location);
        if (cookieString) {
            document.cookie = cookieString;
        }
    } catch {
        // Ignore cookie write errors in restricted environments.
    }
};

/**
 * Determine the initial locale using:
 * URL explicit query (?lang= / ?locale=) -> mc_remote_lang Cookie ->
 * localStorage -> navigator.language -> en.
 * @param {Array.string} supportedLocales An array of supported locale codes.
 * @returns {string} the preferred locale
 */
const detectLocale = function (supportedLocales) {
    const queryParams = queryString.parse(location.search);
    // Flatten potential arrays and remove falsy values
    const potentialLocales = [].concat(queryParams.lang, queryParams.locale).filter(Boolean);
    if (potentialLocales.length) {
        const queryLocale = String(potentialLocales[0]).trim();
        if (queryLocale) {
            return resolveSupportedLocale(queryLocale, supportedLocales) || 'en';
        }
    }

    const cookieLocale = readCookieLocale();
    if (cookieLocale) {
        return resolveSupportedLocale(cookieLocale, supportedLocales) || 'en';
    }

    const storedLocale = readStoredLocale();
    if (storedLocale) {
        return resolveSupportedLocale(storedLocale, supportedLocales) || 'en';
    }

    const browserLocale = window.navigator.userLanguage || window.navigator.language;
    if (browserLocale) {
        return resolveSupportedLocale(browserLocale, supportedLocales) || 'en';
    }

    return 'en';
};

export {
    SHARED_LANG_KEY,
    detectLocale,
    formatMcRemoteLanguageCookie,
    persistMcRemoteLanguage,
    toBcp47LocaleTag
};
