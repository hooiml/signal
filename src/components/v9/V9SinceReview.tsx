import { useState } from 'react';
import { researchFactorDirectionLabels, researchFactorTaxonomy } from '@/lib/research/factor-exposure';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { formatResearchPrice } from '@/lib/research/price-format';
import { sinceReview } from '@/lib/research/since-review';
import type { financialChanges } from '@/lib/research/financial-changes';
import type { ResearchFactorAssumption, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-workspace.module.css';
import css from './v9-since-review.module.css';

function assumptionText(item?: ResearchFactorAssumption) {
    if (!item) return 'None recorded';
    return [researchFactorDirectionLabels[item.direction], item.materiality, item.evidenceDate, item.evidenceNote]
        .filter(Boolean).join(' · ');
}

const signed = (value: number, places: number) =>
    `${value > 0 ? '+' : ''}${value.toFixed(places)}`;

function FinancialChanges({ result }: { result: ReturnType<typeof financialChanges> }) {
    if (result.reason !== null) return <div><h3>Financial changes</h3><p>{result.reason}</p></div>;
    const { saved, current, same, metrics } = result;
    const format = (value: number | null, unit: string) => value === null ? 'Unavailable'
        : unit === '×' ? `${value.toFixed(2)}×` : unit === '%' ? `${value.toFixed(1)}%`
            : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return <div>
        <h3>Financial changes</h3>
        <p>{saved.source} · {saved.currency} · {saved.period} → {current.period}</p>
        <small>At review → now · {same ? 'Same fiscal year. Changes in reported figures may reflect revisions.' : 'Consecutive fiscal years.'}</small>
        {metrics.map(({ label, before, after, unit, delta, reason }) => <div key={label} className={css.row}>
            <div><strong>{label}</strong>{!(reason && before !== null && after !== null)
                && <p>{format(before, unit)} → {format(after, unit)}</p>}</div>
            <strong>{delta === null ? reason ?? 'Unavailable' : unit === '%' ? `${signed(delta, 1)} pp`
                : `${delta > 0 ? '+' : ''}${format(delta, unit)}`}</strong>
        </div>)}
        <small>Retrieved {formatResearchTimestamp(saved.retrieved)} → {formatResearchTimestamp(current.retrieved)}</small>
        <small>Debt · {saved.debtBasis} → {current.debtBasis}. Cash includes {saved.source === 'Yahoo Finance'
            ? 'equivalents and short-term investments' : 'equivalents'}.</small>
        {saved.shares && current.shares && <small>Annual share change · {saved.shares.basis} since {saved.shares.previous} → {current.shares.basis} since {current.shares.previous}.</small>}
        {saved.valuation && current.valuation && <small>P/E uses annual net income and Yahoo quotes observed {formatResearchTimestamp(saved.valuation.observedAt)} → {formatResearchTimestamp(current.valuation.observedAt)}.
            {' '}{saved.valuation.basis} ({saved.valuation.shareDate}) → {current.valuation.basis} ({current.valuation.shareDate}).</small>}
        {saved.source === 'SEC EDGAR' && <details>
            <summary>SEC filing numbers</summary>
            <small>Annual cash flow and net income have reporting dates only. The snapshot does not identify their filings.</small>
            {[saved, current].map(item => <div key={item.retrieved}>
                <p>{item === saved ? 'At review' : 'Now'} · Year ended {item.period}</p>
                <small>Debt {item.debtFiling ?? 'unavailable'} · Cash {item.cashFiling ?? 'unavailable'}</small>
                {item.shares && <small>Share change {item.shares.previousFiling} → {item.shares.filing}</small>}
                {item.valuation && <small>Shares for P/E {item.valuation.filing}</small>}
            </div>)}
        </details>}
    </div>;
}

export function V9SinceReview({ record, snapshot, now, equity, splitChart }: {
    readonly record: ResearchRecord;
    readonly snapshot: ResearchSnapshot;
    readonly now: number;
    readonly equity: boolean;
    readonly splitChart: ResearchSnapshot['chart'];
}) {
    // Returning from a just-saved review can reopen Overview with an older snapshot.
    const [openedAt] = useState(() => Date.now());
    const comparison = sinceReview(record, snapshot, Math.max(now, openedAt), equity, splitChart);
    if (!comparison) return null;
    const { review, price, anchor, facts, conditions, assumptions } = comparison;
    const journal = review?.decisionJournal;
    const quote = snapshot.quote;
    return <section className={`${styles.card} ${css.panel}`} aria-label="Since your review">
        <div className={styles.sectionHead}>
            <h2>Since your review</h2>
            {review && <p>Reviewed {formatResearchTimestamp(review.reviewedAt)}</p>}
            {comparison.gap && <p>{comparison.gap}</p>}
        </div>
        {review && journal && <>
            <div className={css.prices}>
                <div>
                    <span>Review journal</span>
                    <strong>{formatResearchPrice(journal.observedPrice, journal.observedCurrency)}</strong>
                    <small>{journal.decision === 'Not recorded' ? 'Decision not recorded' : journal.decision}</small>
                </div>
                <div>
                    <span>Yahoo Finance</span>
                    <strong>{formatResearchPrice(quote.price, quote.currency)}</strong>
                    <small>Observed {formatResearchTimestamp(quote.observedAt)}</small>
                </div>
                <div>
                    <span>Price change</span>
                    <strong>{price.change === null ? 'Unavailable' : `${signed(price.change, 2)}%`}</strong>
                    <small>{price.reason ?? 'No split reported over this interval'}</small>
                </div>
            </div>
            <details key={review.id}>
                <summary>Review evidence</summary>
                <div className={css.evidence}>
                    <div>
                        <h3>Thesis at review</h3>
                        <p>{review.whyInterested.trim() || review.notes.trim() || 'No thesis recorded.'}</p>
                        {review.thesisBreak.trim() && <p>Reconsider if · {review.thesisBreak} (manual review)</p>}
                        <small>Yahoo Finance chart anchor · {anchor?.reviewClose
                            ? `First chart date on or after review ${anchor.reviewClose.time}`
                            : anchor?.reason ?? 'Unavailable'}</small>
                    </div>
                    {comparison.financials && <FinancialChanges result={comparison.financials} />}
                    {conditions.length > 0 && <div>
                        <h3>Invalidation conditions at review</h3>
                        {conditions.map(item => <div className={css.row} key={item.id}>
                            <span>{item.label}</span><strong>{item.result}</strong>
                        </div>)}
                    </div>}
                    <div>
                        <h3>Accepted evidence</h3>
                        <small>Snapshot retrieved {formatResearchTimestamp(snapshot.fetchedAt)} · Changes in percentage points (pp) use displayed precision.</small>
                        {!facts.length && <p>No accepted evidence in this review.</p>}
                        {facts.map(({ source, acceptedAt, current, change, reason }, index) => <div className={css.row} key={index}>
                            <div>
                                <strong>{source.label}</strong>
                                <p>{source.value} · {source.reportingPeriod ?? 'Period unavailable'}
                                    {current !== null && <> → {current.toFixed(1)}% · {snapshot.fundamentals.reportingPeriod}</>}</p>
                                <small><a href={source.sourceUrl} target="_blank" rel="noreferrer">{source.source} ↗</a> · Accepted {formatResearchTimestamp(acceptedAt)}</small>
                            </div>
                            <strong>{change === null ? reason : `${signed(change, 1)} pp`}</strong>
                        </div>)}
                    </div>
                    {assumptions === null && (record.factorAssumptions.assumptions.length > 0 || review.factorAssumptions.assumptions.length > 0)
                        && <p>Saved factor assumptions unavailable for comparison.</p>}
                    {assumptions && assumptions.length > 0 && <div>
                        <h3>Saved factor assumptions</h3>
                        <small>Journal edits only · Current record updated {formatResearchTimestamp(record.updatedAt)}</small>
                        {assumptions.map(item => <div className={css.row} key={item.factor}>
                            <div>
                                <strong>{researchFactorTaxonomy[item.factor].label}</strong>
                                <p>At review · {assumptionText(item.saved)}</p>
                                {item.status !== 'Same assumption' && <p>Now · {assumptionText(item.current)}</p>}
                            </div>
                            <strong>{item.status}</strong>
                        </div>)}
                    </div>}
                </div>
            </details>
        </>}
    </section>;
}
