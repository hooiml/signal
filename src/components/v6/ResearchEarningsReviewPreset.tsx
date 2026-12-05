'use client';

import { reviewDateAfterEarnings } from '@/lib/research/earnings-ticket';
import { useListingEarnings } from '@/lib/research/use-listing-earnings';
import { useReviewDay } from '@/lib/research/use-review-day';
import type { ResearchMarket } from '@/lib/types/research';
import type { ResearchThemeClassesV6 } from './research-v6';

export function ResearchEarningsReviewPreset({ symbol, market, styles, onApply }: {
    symbol: string;
    market: ResearchMarket;
    styles: ResearchThemeClassesV6;
    onApply: (date: string) => void;
}) {
    const today = useReviewDay();
    const { supported, current, retry } = useListingEarnings(symbol, market, today);
    const earningsDate = current?.event?.displayDate;
    const reviewDate = earningsDate ? reviewDateAfterEarnings(earningsDate) : null;
    const button = 'min-h-10 rounded-md border px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-emerald-500 ' + styles.row;
    return <div data-testid="earnings-review-preset" className={'mt-2 text-xs leading-5 ' + styles.textMuted}>
        {!supported ? <p>Calendar earnings dates are unavailable for {market} listings.</p>
            : !current ? <p role="status">Checking Calendar earnings dates…</p>
            : current.failed ? <>
                <p role="status">Calendar earnings dates could not be loaded.</p>
                <button type="button" className={button} onClick={retry}>Retry earnings</button>
            </> : earningsDate && reviewDate ? <>
                <p>Estimated earnings: <time dateTime={earningsDate}>{earningsDate}</time> UTC</p>
                <p>Review date: <time dateTime={reviewDate}>{reviewDate}</time> UTC</p>
                <button type="button" className={button} onClick={() => onApply(reviewDate)}>Use day after earnings</button>
            </> : <p>No earnings date in Calendar for the next 30 days.</p>}
    </div>;
}
