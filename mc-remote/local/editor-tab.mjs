const randomId = crypto => {
    if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    if (crypto && typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }
    return `editor-${Date.now()}-${Math.random().toString(36)
        .slice(2)}`;
};

export const trackEditor = window => {
    if (!window.BroadcastChannel) return;
    const channel = new window.BroadcastChannel('mc-remote-scratch-local-editor');
    const id = randomId(window.crypto);
    const announce = () => channel.postMessage({type: 'opened', id});
    channel.onmessage = ({data}) => {
        if (data.type === 'check') announce();
        else if (data.type === 'focus') window.focus();
    };
    window.addEventListener('pageshow', announce);
    window.addEventListener('pagehide', () => channel.postMessage({type: 'closed', id}));
    announce();
};

if (typeof window !== 'undefined') trackEditor(window);
