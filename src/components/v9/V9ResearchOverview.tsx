import { ActionIconButton } from '@/components/ActionIconButton';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ResearchEarningsTicketView } from '@/components/shared/ResearchEarningsTicket';
import { useResearchPhone } from '@/components/shared/use-research-phone';
import { researchInstrumentLabel, type ResearchInstrument } from '@/lib/research/instrument-classification';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import type { ListingEarnings } from '@/lib/research/use-listing-earnings';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { V9ResearchEvidenceSummary } from './V9ResearchEvidenceSummary';
import { V9ResearchKeyMetrics } from './V9ResearchKeyMetrics';
import { ResearchLoadingStatus, ResearchSkeletonLine } from './V9ResearchLoading';
import { V9ResearchPriceLadder } from './V9ResearchPriceLadder';
import { V9SinceReview } from './V9SinceReview';
import { V9BusinessQuality, V9ResearchProgress } from './V9ResearchDepth';
import { V9AnnualFinancialsCard, V9EntryGuardrailCard } from './V9ResearchOverviewCards';
import { fmtPrice } from './V9ResearchReview';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';

const fmtCompact = (value: number | null, currency?: string | null): string => {
    if (value === null || !Number.isFinite(value)) return 'Unavailable';
    const abs = Math.abs(value);
    const sign = value < 0 ? '−' : '';
    const prefix = currency ? `${currency} ` : '';
    if (abs >= 1e12) return `${sign}${prefix}${(abs / 1e12).toFixed(2)}T`;
    if (abs >= 1e9) return `${sign}${prefix}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}${prefix}${(abs / 1e6).toFixed(1)}M`;
    return `${sign}${prefix}${abs.toFixed(2)}`;
};

export function V9SecurityHeading({
    symbol, market, snapshot, instrument, sourcesHref, watchlistHref, tourSave, earnings, loading, refreshError, onRefresh,
}: {
    readonly symbol: string;
    readonly market: ResearchMarket;
    readonly snapshot: ResearchSnapshot | null;
    readonly instrument: ResearchInstrument;
    readonly sourcesHref: string;
    readonly watchlistHref: string;
    readonly tourSave: ReactNode;
    readonly earnings: ListingEarnings | null;
    readonly loading: boolean;
    readonly refreshError: string;
    readonly onRefresh?: () => void;
}) {
    const quote = snapshot?.quote;
    const equity = instrument === 'EQUITY';
    const dailyChange = quote?.dailyChangePercent;
    const cold = loading && !snapshot;
    const phone = useResearchPhone();
    const facts = equity && snapshot ? [quote?.classification?.sector, snapshot.valuation.marketCap
        ? `Mkt Cap ${fmtCompact(snapshot.valuation.marketCap, quote?.currency)}` : null].filter(Boolean).join(' · ') : '';
    const refresh = onRefresh && <ActionIconButton icon="refresh" label={loading && snapshot ? 'Refreshing…' : 'Refresh snapshot'}
        className={researchStyles.snapshotRefresh} disabled={loading || !snapshot} busy={loading && !!snapshot} onClick={onRefresh} />;
    const detail = equity && snapshot && <div id="v9-company-and-earnings" className={researchStyles.companyDetail}>
        {!phone && facts && <p>{facts}</p>}
        {earnings && (earnings.supported
            ? <ResearchEarningsTicketView symbol={snapshot.symbol} market={snapshot.market} earnings={earnings} />
            : <p data-testid="v9-earnings-coverage-note">Earnings · Unavailable for Malaysia listings (US calendar only)</p>)}
    </div>;

    return <header className={researchStyles.security}>
        <div className={researchStyles.identity}>
            <div className={researchStyles.listingRow}>
                <p className={researchStyles.listing}><span>{snapshot?.symbol ?? symbol}</span> {market === 'MY' ? 'Malaysia' : 'US'}
                    {snapshot && ` · ${researchInstrumentLabel[instrument]}`}
                </p>
                {phone && facts && <span>· {facts}</span>}
                {phone && refresh}
            </div>
            <h1>{cold ? <>
                <span className={researchStyles.loadingStatus}>{symbol}</span>
                <ResearchSkeletonLine className={researchStyles.skeletonTitle} />
            </> : quote?.name || symbol}</h1>
            {cold && <ResearchSkeletonLine className={researchStyles.skeletonIdentity} />}
            {!phone && detail}
        </div>
        {snapshot ? <div className={researchStyles.quote}>
            <div className={researchStyles.quoteValue}>
                <strong>{fmtPrice(snapshot.quote.price, snapshot.quote.currency)}</strong>
                {typeof dailyChange === 'number' && <span className={styles.toneBadge} data-tone={dailyChange >= 0 ? 'up' : 'down'}>
                    {dailyChange >= 0 ? '+' : ''}{dailyChange.toFixed(2)}% latest session
                </span>}
            </div>
            <div className={researchStyles.quoteTimes}>
                <span>Observed {formatResearchTimestamp(snapshot.quote.observedAt)}</span>
                <span>Retrieved {formatResearchTimestamp(snapshot.fetchedAt)}</span>
            </div>
        </div> : cold && <div className={researchStyles.quote} aria-hidden="true">
            <ResearchSkeletonLine className={researchStyles.skeletonQuote} />
            <ResearchSkeletonLine className={researchStyles.skeletonQuoteTime} />
            <ResearchSkeletonLine className={researchStyles.skeletonQuoteTime} />
        </div>}
        {phone && detail}
        <div className={researchStyles.securityActions}>
            {(snapshot || cold) && <Link className={styles.textLink} href={sourcesHref}>Sources &amp; coverage <span aria-hidden="true">↗</span></Link>}
            <Link className={styles.textLink} href={watchlistHref}>Full watchlist <span aria-hidden="true">↗</span></Link>
            {!phone && refresh}
            {tourSave}
        </div>
        {loading && snapshot && <ResearchLoadingStatus>Refreshing research. The previous snapshot is still shown.</ResearchLoadingStatus>}
        {refreshError && <p className={researchStyles.refreshNotice} role="alert">
            Could not refresh. Showing the previous snapshot. {refreshError}
        </p>}
    </header>;
}

export function V9ResearchOverview({
    snapshot, instrument, assessmentTime, earnings, ownerRecord, panelHref, chart, children, splitChart, workspace,
}: {
    readonly snapshot: ResearchSnapshot;
    readonly splitChart: ResearchSnapshot['chart'];
    readonly workspace: 'checking' | 'owner' | 'guest';
    readonly instrument: ResearchInstrument;
    readonly assessmentTime: number;
    readonly earnings: ListingEarnings;
    readonly ownerRecord: ResearchRecord | null;
    readonly panelHref: (tab: 'sources' | 'financials' | 'technicals' | 'valuation' | 'filings' | 'review') => string;
    readonly chart: ReactNode;
    readonly children: ReactNode;
}) {
    const equity = instrument === 'EQUITY';

    return (
        <div className={researchStyles.overview}>
            <div className={researchStyles.assessmentColumn}>
                <V9ResearchEvidenceSummary
                    key={snapshot.fetchedAt}
                    snapshot={snapshot}
                    instrument={instrument}
                    now={assessmentTime}
                    earnings={earnings}
                    technicalsHref={panelHref('technicals')}
                    financialsHref={panelHref('financials')}
                    valuationHref={panelHref('valuation')}
                    sourcesHref={panelHref('sources')}
                    filingsHref={panelHref('filings')}
                />
                <V9ResearchPriceLadder snapshot={snapshot} technicalsHref={panelHref('technicals')} />
            </div>
            <section className={`${styles.card} ${researchStyles.chartPanel}`} aria-label="Security price and key metrics">
                <div className={researchStyles.chartContent}>
                    <div className={researchStyles.panelHeading}>
                        <h2>Share Price</h2>
                        <span>Daily prices</span>
                    </div>
                    {chart}
                </div>
                <V9ResearchKeyMetrics snapshot={snapshot} instrument={instrument} />
            </section>
            {equity && <V9AnnualFinancialsCard
                snapshot={snapshot}
                financialsHref={panelHref('financials')}
                fmtCompact={fmtCompact}
            />}
            {(equity || workspace !== 'checking') && <div className={researchStyles.planning}>
                {equity && <V9BusinessQuality snapshot={snapshot} now={assessmentTime} chart={splitChart} />}
                {workspace !== 'checking' && <V9ResearchProgress key={`${workspace}:${snapshot.market}:${snapshot.symbol}`}
                    snapshot={snapshot} equity={equity} record={ownerRecord} />}
            </div>}
            {ownerRecord && <V9SinceReview record={ownerRecord} snapshot={snapshot} now={assessmentTime} equity={equity} splitChart={splitChart} />}
            <div className={researchStyles.planning}>
                <V9EntryGuardrailCard snapshot={snapshot} ownerRecord={ownerRecord} reviewHref={panelHref('review')} fmtPrice={fmtPrice} />
                {children}
            </div>
        </div>
    );
}
