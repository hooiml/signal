import type { ResearchChartProvenance } from '@/lib/types/research-snapshot';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';

export function ChartProvenance({ provenance, label = 'Chart data source', className }: {
    provenance: ResearchChartProvenance | undefined;
    label?: string;
    className?: string;
}) {
    if (!provenance) return null;
    const { source, currency, exchangeTimezone, regularSession, splits } = provenance;
    const coverage = splits.coverage;
    const coveredSplits = coverage && splits.dates.some(date => date >= coverage.startDate && date <= coverage.endDate);
    return <details className={className}>
        <summary>{label}</summary>
        <p>{source} · {currency ?? 'Currency unavailable'} · {exchangeTimezone ?? 'Exchange time zone unavailable'}</p>
        <p>{regularSession?.confirmedAt
            ? <>Regular-session close for {regularSession.date} confirmed at <time dateTime={regularSession.confirmedAt}>{formatResearchTimestamp(regularSession.confirmedAt)}</time>.</>
            : `Regular-session close unconfirmed${regularSession ? ` for ${regularSession.date}` : ''}.`}</p>
        <p>{splits.source && <>{splits.source} · </>}{coverage
            ? <>Split coverage from {coverage.startDate} to {coverage.endDate}.{!coveredSplits && ' No splits reported in this interval.'}</>
            : 'Split coverage unknown.'}</p>
        {splits.dates.length > 0 && <p>Reported splits · {splits.dates.join(', ')}</p>}
    </details>;
}
