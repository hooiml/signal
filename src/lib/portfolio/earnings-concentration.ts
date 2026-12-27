import { addUtcDays } from '../research/calendar-reviews';
import type { earningsExposure } from './earnings-exposure';

export type EarningsCurrency = ReturnType<typeof earningsExposure>['currencies'][number];
export type EarningsSpan = 1 | 3 | 7;

export function earningsWeight(value: number, denominator: number) {
    const percent = value / denominator * 100;
    return percent > 0 && percent < 0.1 ? '<0.1%' : `${percent.toFixed(1)}%`;
}

// The 30-day exposure already selects one estimate per listing and combines its accounts.
export function earningsConcentration(today: string, exposure: EarningsCurrency, span: EarningsSpan) {
    const days = Array.from({ length: 30 }, (_, index) => {
        const date = addUtcDays(today, index);
        const companies = exposure.reporting.flatMap(item =>
            item.event.sourceDate === date && item.value !== null ? [{ ...item, value: item.value }] : []);
        const cents = companies.reduce((sum, item) => sum + Math.round(item.value * 100), 0);
        return { date, companies, cents };
    });
    const peaks: { start: number; cents: number }[] = [];
    let maximum = 0;
    if (exposure.summary.knownMarketValue > 0) {
        // Compare complete windows in cents, before rounding any displayed percentages.
        for (let start = 0; start + span <= days.length; start++) {
            const cents = days.slice(start, start + span).reduce((sum, day) => sum + day.cents, 0);
            if (!cents || cents < maximum) continue;
            if (cents > maximum) {
                maximum = cents;
                peaks.length = 0;
            }
            peaks.push({ start, cents });
        }
    }
    return { days, peaks };
}
