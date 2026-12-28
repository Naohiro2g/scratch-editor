import {
    SHARED_LANG_KEY,
    detectLocale,
    formatMcRemoteLanguageCookie,
    persistMcRemoteLanguage,
    toBcp47LocaleTag
} from '../../../src/lib/detect-locale.js';

const supportedLocales = ['en', 'es', 'pt-br', 'de', 'it', 'ja-Hira', 'zh-tw', 'zh-cn'];

/**
 * @type {jest.SpyInstance}
 */
let windowSpy;

/**
 * @type {jest.SpyInstance}
 */
let locationSpy;

const mockWindowLocation = new URL('http://example.com/?name=val');
const mockWindowNavigator = {
    language: 'en-US'
};

const createMemoryStorage = function () {
    const data = new Map();
    return {
        getItem: function (key) {
            return data.has(key) ? data.get(key) : null;
        },
        setItem: function (key, value) {
            data.set(key, String(value));
        },
        removeItem: function (key) {
            data.delete(key);
        },
        clear: function () {
            data.clear();
        }
    };
};

let mockLocalStorage;

const clearSharedLangCookie = function () {
    document.cookie = `${SHARED_LANG_KEY}=; Path=/; Max-Age=0`;
};

beforeEach(() => {
    mockWindowLocation.href = 'http://example.com/?name=val';
    mockWindowNavigator.language = 'en-US';
    mockLocalStorage = createMemoryStorage();
    clearSharedLangCookie();

    windowSpy = jest.spyOn(global, 'window', 'get');
    locationSpy = jest.spyOn(global, 'location', 'get');

    windowSpy.mockImplementation(() => ({
        location: mockWindowLocation,
        navigator: mockWindowNavigator,
        localStorage: mockLocalStorage
    }));

    // `window.location` and `location` should point to the same object
    locationSpy.mockImplementation(() => mockWindowLocation);
});

afterEach(() => {
    clearSharedLangCookie();
    windowSpy.mockRestore();
    locationSpy.mockRestore();
});

describe('detectLocale', () => {
    test('uses locale from the URL when present', () => {
        mockWindowLocation.search = '?locale=pt-br';
        expect(detectLocale(supportedLocales)).toEqual('pt-br');
    });

    test('is case insensitive', () => {
        mockWindowLocation.search = '?locale=pt-BR';
        expect(detectLocale(supportedLocales)).toEqual('pt-br');
    });

    test('preserves the canonical case of a mixed-case locale id', () => {
        mockWindowLocation.search = '?locale=ja-Hira';
        expect(detectLocale(supportedLocales)).toEqual('ja-Hira');
    });

    test('also accepts lang from the URL when present', () => {
        mockWindowLocation.search = '?lang=it';
        expect(detectLocale(supportedLocales)).toEqual('it');
    });

    test('ignores unsupported locales', () => {
        mockWindowLocation.search = '?lang=sv';
        expect(detectLocale(supportedLocales)).toEqual('en');
    });

    test('ignores other parameters', () => {
        mockWindowLocation.search = '?enable=language';
        expect(detectLocale(supportedLocales)).toEqual('en');
    });

    test('uses navigator language property for default if supported', () => {
        mockWindowNavigator.language = 'pt-BR';
        expect(detectLocale(supportedLocales)).toEqual('pt-br');
    });

    test('preserves a mixed-case locale id from navigator language', () => {
        mockWindowLocation.search = '';
        mockWindowNavigator.language = 'ja-Hira';
        expect(detectLocale(supportedLocales)).toEqual('ja-Hira');
    });

    test('ignores navigator language property if unsupported', () => {
        mockWindowNavigator.language = 'da';
        expect(detectLocale(supportedLocales)).toEqual('en');
    });

    test('works with an empty locale', () => {
        mockWindowLocation.search = '?locale=';
        expect(detectLocale(supportedLocales)).toEqual('en');
    });

    test('if multiple, uses the first locale', () => {
        mockWindowLocation.search = '?locale=de&locale=en';
        expect(detectLocale(supportedLocales)).toEqual('de');
    });

    test('prioritizes URL over cookie, localStorage, and navigator.language', () => {
        mockWindowLocation.search = '?lang=es';
        document.cookie = `${SHARED_LANG_KEY}=de; Path=/`;
        mockLocalStorage.setItem(SHARED_LANG_KEY, 'it');
        mockWindowNavigator.language = 'pt-BR';
        expect(detectLocale(supportedLocales)).toEqual('es');
    });

    test('prefers mc_remote_lang cookie over localStorage and navigator.language', () => {
        mockWindowLocation.search = '';
        document.cookie = `${SHARED_LANG_KEY}=pt-BR; Path=/`;
        mockLocalStorage.setItem(SHARED_LANG_KEY, 'it');
        mockWindowNavigator.language = 'de';
        expect(detectLocale(supportedLocales)).toEqual('pt-br');
    });

    test('normalizes mixed-case BCP 47 values from cookie and localStorage', () => {
        mockWindowLocation.search = '';
        document.cookie = `${SHARED_LANG_KEY}=zh-TW; Path=/`;
        expect(detectLocale(supportedLocales)).toEqual('zh-tw');

        clearSharedLangCookie();
        mockLocalStorage.setItem(SHARED_LANG_KEY, 'zh-CN');
        expect(detectLocale(supportedLocales)).toEqual('zh-cn');

        mockLocalStorage.setItem(SHARED_LANG_KEY, 'ja-Hira');
        expect(detectLocale(supportedLocales)).toEqual('ja-Hira');
    });

    test('falls back to en when an explicit URL, cookie, or localStorage locale is unsupported', () => {
        mockWindowNavigator.language = 'de';

        mockWindowLocation.search = '?lang=hi';
        expect(detectLocale(supportedLocales)).toEqual('en');

        mockWindowLocation.search = '';
        document.cookie = `${SHARED_LANG_KEY}=hi; Path=/`;
        expect(detectLocale(supportedLocales)).toEqual('en');

        clearSharedLangCookie();
        mockLocalStorage.setItem(SHARED_LANG_KEY, 'hi');
        expect(detectLocale(supportedLocales)).toEqual('en');
    });

    test('does not write cookie or localStorage during initial detection', () => {
        const setItemSpy = jest.spyOn(mockLocalStorage, 'setItem');
        mockWindowLocation.search = '';
        mockWindowNavigator.language = 'de';

        expect(detectLocale(supportedLocales)).toEqual('de');
        expect(setItemSpy).not.toHaveBeenCalled();
        expect(document.cookie).not.toContain(`${SHARED_LANG_KEY}=`);
    });
});

describe('mc_remote_lang persistence helpers', () => {
    test('formats Scratch locale ids into canonical BCP 47 tags', () => {
        expect(toBcp47LocaleTag('pt-br')).toEqual('pt-BR');
        expect(toBcp47LocaleTag('zh-tw')).toEqual('zh-TW');
        expect(toBcp47LocaleTag('zh-cn')).toEqual('zh-CN');
        expect(toBcp47LocaleTag('ja-Hira')).toEqual('ja-Hira');
        expect(toBcp47LocaleTag('ja-hira')).toEqual('ja-Hira');
        expect(toBcp47LocaleTag('es-419')).toEqual('es-419');
        expect(toBcp47LocaleTag('ja')).toEqual('ja');
    });

    test('formats cookie attributes for public mc-remote.com and LAN/local origins', () => {
        expect(formatMcRemoteLanguageCookie('pt-BR', {
            protocol: 'https:',
            hostname: 'scratch.mc-remote.com'
        })).toEqual('mc_remote_lang=pt-BR; Path=/; Max-Age=31536000; SameSite=Lax; Domain=.mc-remote.com; Secure');

        expect(formatMcRemoteLanguageCookie('ja-Hira', {
            protocol: 'http:',
            hostname: '192.168.1.26'
        })).toEqual('mc_remote_lang=ja-Hira; Path=/; Max-Age=31536000; SameSite=Lax');

        expect(formatMcRemoteLanguageCookie('zh-TW', {
            protocol: 'https:',
            hostname: 'localhost'
        })).toEqual('mc_remote_lang=zh-TW; Path=/; Max-Age=31536000; SameSite=Lax; Secure');

        expect(formatMcRemoteLanguageCookie('ja', {
            protocol: 'file:',
            hostname: ''
        })).toBeNull();
    });

    test('persists BCP 47 value to both localStorage and document.cookie on user action', () => {
        persistMcRemoteLanguage('pt-br');
        expect(mockLocalStorage.getItem(SHARED_LANG_KEY)).toEqual('pt-BR');
        expect(document.cookie).toContain('mc_remote_lang=pt-BR');
    });
});
