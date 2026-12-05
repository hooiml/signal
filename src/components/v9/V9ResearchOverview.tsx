import type { ReactNode } from 'react';
import Link from 'next/link';
import { ResearchEarningsTicket } from '@/components/v8/ResearchEarningsTicket';
import { researchInstrumentLabel, type ResearchInstrument } from '@/lib/research/instrument-classification';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { researchPanelCoverage } from '@/lib/research/reading-display';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { V9ResearchEvidenceSummary } from './V9ResearchEvidenceSummary';
import { V9ResearchKeyMetrics } from './V9ResearchKeyMetrics';
import { V9AnnualFinancialsCard, V9EntryGuardrailCard } from './V9ResearchOverviewCards';
import { fmtPrice } from './V9ResearchReview';
import styles from './v9-workspace.module.css';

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

export function V9ResearchOverview({
    snapshot, instrument, assessmentTime, ownerRecord, panelHref, tourSave, chart, children,
}: {
    readonly snapshot: ResearchSnapshot;
    readonly instrument: ResearchInstrument;
    readonly assessmentTime: number;
    readonly ownerRecord: ResearchRecord | null;
    readonly panelHref: (tab: 'sources' | 'financials' | 'technicals' | 'valuation' | 'filings' | 'review') => string;
    readonly tourSave: ReactNode;
    readonly chart: ReactNode;
    readonly children: ReactNode;
}) {
    const equity = instrument === 'EQUITY';

    return (
        <div className={styles.researchLayout}>
            <div className={styles.researchStack}>
                <section className={styles.card} aria-label="Security price and key metrics">
                    <div className={styles.quoteHead}>
                        <div className={styles.quoteTitle}>
                            <h1>{snapshot.quote.name || snapshot.symbol}</h1>
                            <p>
                                {snapshot.market} · {snapshot.symbol} · <span>{researchInstrumentLabel[instrument]}</span>
                                {equity && snapshot.quote.classification?.sector ? ` · ${snapshot.quote.classification.sector}` : ''}
                                {equity && snapshot.valuation.marketCap ? ` · Mkt Cap ${fmtCompact(snapshot.valuation.marketCap, snapshot.quote.currency)}` : ''}
                            </p>
                            {equity && (researchPanelCoverage(snapshot.market).earningsDates
                                ? <ResearchEarningsTicket symbol={snapshot.symbol} market={snapshot.market} />
                                : <p className={styles.quoteCoverageNote} data-testid="v9-earnings-coverage-note">Earnings · Unavailable for Malaysia listings (US Nasdaq calendar only)</p>)}
                        </div>
                        <div className={styles.quotePrice}>
                            <strong>{fmtPrice(snapshot.quote.price, snapshot.quote.currency)}</strong>
                            {typeof snapshot.quote.dailyChangePercent === 'number' && (
                                <span
                                    className={styles.toneBadge}
                                    data-tone={snapshot.quote.dailyChangePercent >= 0 ? 'up' : 'down'}
                                >
                                    {snapshot.quote.dailyChangePercent >= 0 ? '+' : ''}
                                    {snapshot.quote.dailyChangePercent.toFixed(2)}% latest session
                                </span>
                            )}
                            <div style={{ marginTop: 6, fontSize: 13, color: 'var(--muted)' }}>
                                Observed {formatResearchTimestamp(snapshot.quote.observedAt)} · Retrieved {formatResearchTimestamp(snapshot.fetchedAt)} · <Link className={styles.textLink} href={panelHref('sources')}>Sources &amp; coverage →</Link>
                            </div>
                            {tourSave}
                        </div>
                    </div>

                    {chart}

                    <V9ResearchKeyMetrics snapshot={snapshot} instrument={instrument} />
                </section>

                {equity && <V9AnnualFinancialsCard
                    snapshot={snapshot}
                    financialsHref={panelHref('financials')}
                    fmtCompact={fmtCompact}
                />}
            </div>

            <div className={styles.researchStack}>
                <V9ResearchEvidenceSummary
                    key={snapshot.fetchedAt}
                    snapshot={snapshot}
                    instrument={instrument}
                    now={assessmentTime}
                    technicalsHref={panelHref('technicals')}
                    financialsHref={panelHref('financials')}
                    valuationHref={panelHref('valuation')}
                    sourcesHref={panelHref('sources')}
                    filingsHref={panelHref('filings')}
                />

                <V9EntryGuardrailCard
                    snapshot={snapshot}
                    ownerRecord={ownerRecord}
                    reviewHref={panelHref('review')}
                    fmtPrice={fmtPrice}
                />

                {children}
            </div>
        </div>
    );
}
