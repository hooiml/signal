import { useSyncExternalStore } from 'react';

const phoneQuery = '(max-width: 600px)';

function subscribe(onChange: () => void) {
    const media = window.matchMedia(phoneQuery);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
}

export function useResearchPhone() {
    return useSyncExternalStore(subscribe, () => window.matchMedia(phoneQuery).matches, () => false);
}
