import { calendarDownloadEvents, serializeResearchCalendar } from '@/lib/research/calendar-export';
import type { EarningsCalendarTarget } from '@/lib/research/earnings-ticket';
import { researchSavedListingLimit } from '@/lib/research/listing-identity';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchCalendarEvent, ResearchCalendarRange } from '@/lib/types/research-calendar';
import styles from '../shared/research-discover.module.css';
import exportStyles from './v9-calendar-download.module.css';

export function V9CalendarDownload({ events, generatedAt, warnings, today, end, range, target, scopeLabel, checkedCount, savedCount, scopedRecords, hasPortfolioOnlyListings, expandedScope = false }: {
    events: readonly ResearchCalendarEvent[];
    generatedAt: string;
    warnings: readonly string[];
    today: string;
    end: string;
    range: ResearchCalendarRange;
    target?: EarningsCalendarTarget;
    scopeLabel: string;
    checkedCount: number;
    savedCount: number;
    scopedRecords: readonly ResearchRecord[];
    hasPortfolioOnlyListings: boolean;
    expandedScope?: boolean;
}) {
    const dates = calendarDownloadEvents(events, today, end);
    const earnings = new Set(dates.filter(event => event.type === 'earnings').map(event => event.symbol));
    const eligible = scopedRecords.filter(record => record.market === 'US' && record.monitoringRules.earningsWithinDays !== null).length;
    const scope = target ? `${target.symbol} (${target.market}).`
        : `${scopeLabel} · ${scopedRecords.length} of ${checkedCount} checked saved listings in scope.`;
    const earningsCoverage = target || eligible ? warnings.filter(warning => /earnings|nasdaq/i.test(warning)) : [];
    const supplied = target ? (earnings.size ? 'Estimated earnings date supplied.' : earningsCoverage.length ? '' : 'No upcoming earnings date supplied.')
        : eligible && (!earningsCoverage.length || earnings.size)
            ? `Earnings dates supplied for ${earnings.size} of ${eligible} US listings with earnings monitoring enabled.` : '';
    const omitted = savedCount - checkedCount;
    const beyondLimit = !target && omitted > 0 ? `${omitted} saved ${omitted === 1 ? 'listing' : 'listings'} beyond the check limit.` : '';
    const missingMalaysia = !target && scopedRecords.some(record => record.market === 'MY') ? 'Malaysia earnings coverage is unavailable.' : '';
    const coverage = [
        scope,
        beyondLimit,
        supplied,
        missingMalaysia,
        ...earningsCoverage,
    ].filter(Boolean).join(' ');
    const missingEstimates = target ? !earnings.size : earnings.size < eligible;
    const visibleCoverage = [
        beyondLimit,
        hasPortfolioOnlyListings && 'Portfolio-only listings are excluded.',
        missingMalaysia,
        ...earningsCoverage,
        missingEstimates && supplied,
    ].filter(Boolean).join(' ');
    const eventsLabel = `${dates.length} ${dates.length === 1 ? 'event' : 'events'}`;
    const summary = target ? `${target.symbol} (${target.market}) earnings only` : expandedScope ? 'Saved earnings and reviews' : 'Saved earnings and reviews only';
    const scopeCount = scopedRecords.length === checkedCount
        ? `${checkedCount} ${checkedCount === 1 ? 'listing' : 'listings'} checked`
        : `${scopedRecords.length} of ${checkedCount} checked ${checkedCount === 1 ? 'listing' : 'listings'} in scope`;

    function download() {
        const fileCoverage = [`${today} to ${end} (UTC). ${coverage}`,
            target ? '' : `Calendar checks the first ${researchSavedListingLimit} distinct saved listings. Portfolio-only listings are outside this check.`].filter(Boolean).join(' ');
        const text = serializeResearchCalendar(dates, fileCoverage, generatedAt);
        const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `signal-calendar-${today}-${range}d.ics`;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }

    return <div className={exportStyles.download} data-testid="calendar-export">
        <p className={exportStyles.title}>{summary}</p>
        {expandedScope && <p className={styles.meta}>{eventsLabel} · <time dateTime={today}>{today}</time> to <time dateTime={end}>{end}</time> (UTC)</p>}
        {!target && <p className={styles.meta}>{scopeLabel} · {scopeCount}</p>}
        {visibleCoverage && <p className={styles.meta} data-testid="calendar-export-coverage">{visibleCoverage}</p>}
        {dates.length > 0
            ? <button type="button" className={`${styles.secondary} ${exportStyles.button}`} onClick={download}>Download {eventsLabel} (.ics)</button>
            : <p className={styles.meta}>No events to download.</p>}
        <details className={exportStyles.details}>
            <summary>Export details</summary>
            {target ? <p>Includes estimated earnings for {target.symbol} ({target.market}) in this range.</p>
                : <>
                    <p>Includes estimated earnings and scheduled reviews in the selected saved listing scope and date range. {expandedScope
                        ? 'The selected day and event type only change the calendar view. Macro releases, Trending, Tracked and local dividends are outside this download.'
                        : 'Event type filters only change the calendar view.'}</p>
                    <p>Checks the first {researchSavedListingLimit} distinct saved listings. Portfolio-only listings are excluded.</p>
                </>}
            {supplied && !missingEstimates && <p>{supplied}</p>}
        </details>
    </div>;
}
