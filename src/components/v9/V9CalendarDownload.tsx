import { calendarDownloadEvents, serializeResearchCalendar } from '@/lib/research/calendar-export';
import type { EarningsCalendarTarget } from '@/lib/research/earnings-ticket';
import { researchSavedListingLimit } from '@/lib/research/listing-identity';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchCalendarEvent, ResearchCalendarRange } from '@/lib/types/research-calendar';
import styles from '../v8/research-discover-v8.module.css';

export function V9CalendarDownload({ events, generatedAt, warnings, today, end, range, target, scopeLabel, checkedCount, savedCount, scopedRecords }: {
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
}) {
    const dates = calendarDownloadEvents(events, today, end);
    const earnings = new Set(dates.filter(event => event.type === 'earnings').map(event => event.symbol));
    const eligible = scopedRecords.filter(record => record.market === 'US' && record.monitoringRules.earningsWithinDays !== null).length;
    const scope = target ? `${target.symbol} (${target.market}).`
        : `${scopeLabel} · ${scopedRecords.length} of ${checkedCount} checked saved listings in scope.`;
    const earningsCoverage = target || eligible ? warnings.filter(warning => /earnings|nasdaq/i.test(warning)) : [];
    const supplied = target ? (earnings.size ? 'Nasdaq supplied an estimated earnings date.' : earningsCoverage.length ? '' : 'Nasdaq supplied no upcoming earnings date.')
        : eligible && (!earningsCoverage.length || earnings.size)
            ? `Earnings dates supplied for ${earnings.size} of ${eligible} US listings with earnings monitoring enabled.` : '';
    const omitted = savedCount - checkedCount;
    const coverage = [
        scope,
        !target && omitted > 0 && `${omitted} saved ${omitted === 1 ? 'listing' : 'listings'} beyond the check limit.`,
        supplied,
        !target && scopedRecords.some(record => record.market === 'MY') && 'Malaysia earnings coverage is unavailable.',
        ...earningsCoverage,
    ].filter(Boolean).join(' ');
    const contents = target ? 'upcoming earnings' : 'scheduled reviews and upcoming earnings';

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

    if (!dates.length) return <details className={styles.meta}>
        <summary>Calendar download scope</summary>
        <p>Downloads include {contents}. {coverage}</p>
    </details>;
    return <div className={styles.calendarDownload}>
        <p className={styles.meta}>{dates.length} {dates.length === 1 ? 'event' : 'events'} to download for {contents}. {coverage}</p>
        <button type="button" className={styles.secondary} onClick={download}>Download calendar (.ics)</button>
    </div>;
}
