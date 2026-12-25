import { useEffect, useState } from 'react';

export const timeZone = 'Asia/Kuala_Lumpur';
export const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });

// Keep the MYT rollover active even before the user opens the daily brief.
export function useBriefDay(viewingPulse: boolean, online: boolean, onRetryPulse: () => void) {
    const [day, setDay] = useState('');
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        let timer: number;
        function checkDay() {
            window.clearTimeout(timer);
            if (document.visibilityState !== 'visible') return;
            const today = dayKey.format(new Date());
            if (day !== today) {
                if (day) {
                    if (viewingPulse && online) onRetryPulse();
                    setRevision(value => value + 1);
                }
                setDay(today);
            }
            const midnight = Date.parse(today + 'T00:00:00+08:00') + 86_400_000;
            timer = window.setTimeout(checkDay, Math.max(1, midnight - Date.now()));
        }
        timer = window.setTimeout(checkDay, 0);
        document.addEventListener('visibilitychange', checkDay);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', checkDay);
        };
    }, [day, viewingPulse, online, onRetryPulse]);

    return { day, revision, retryBrief: () => setRevision(value => value + 1) };
}
