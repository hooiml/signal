import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatResearchPrice, researchPriceCurrency } from '@/lib/research/price-format';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import workspace from './v9-workspace.module.css';
import styles from './v9-research.module.css';

const relativePrice = new Intl.NumberFormat('en', { style: 'percent', signDisplay: 'exceptZero', minimumFractionDigits: 1, maximumFractionDigits: 1 });
const availablePrice = (value: number | null): value is number => value !== null && Number.isFinite(value) && value > 0;

const priceLevels = [
    ['52-week high', 'high52Week'],
    ['Recent high', 'resistance'],
    ['50-session average', 'ma50'],
    ['200-session average', 'ma200'],
    ['Recent low', 'support'],
    ['52-week low', 'low52Week'],
] as const;

export function hasOverviewPriceLevels(technicals: ResearchSnapshot['technicals']) {
    return priceLevels.some(([, key]) => availablePrice(technicals[key]));
}

export function V9ResearchPriceLadder({ snapshot, technicalsHref, backToSummary }: {
    readonly snapshot: ResearchSnapshot;
    readonly technicalsHref: string;
    readonly backToSummary?: ReactNode;
}) {
    const { quote, technicals, chart } = snapshot;
    const quoteCurrency = researchPriceCurrency(quote.currency);
    const seriesCurrency = chart.provenance ? researchPriceCurrency(chart.provenance.currency) : quoteCurrency;
    const now = availablePrice(quote.price) && quoteCurrency !== null && quoteCurrency === seriesCurrency ? quote.price : null;
    const levels = priceLevels.flatMap(([label, key]) => {
        const price = technicals[key];
        return availablePrice(price) ? [{ label, price, current: false }] : [];
    });
    const entries = [
        ...levels,
        ...(availablePrice(quote.price) ? [{ label: 'Latest quote', price: quote.price, current: true }] : []),
    ];
    if (now !== null) entries.sort((a, b) => b.price - a.price);
    const comparisons = entries.map(entry => {
        const distance = now === null ? null : entry.price / now - 1;
        return { ...entry, delta: Number.isFinite(distance) ? distance : null };
    });
    const maxDistance = Math.max(0, ...comparisons.map(({ delta }) => Math.abs(delta ?? 0)));

    return <section className={`${workspace.card} ${styles.ladder}`} aria-labelledby="key-price-ladder">
        <div className={styles.panelHeading}>
            <h2 id="key-price-ladder" tabIndex={backToSummary ? -1 : undefined}>Key Price Ladder</h2>
            <Link className={workspace.textLink} href={technicalsHref}>Technicals <span aria-hidden="true">↗</span></Link>
        </div>
        {backToSummary}
        {entries.length ? <table aria-label="Key price levels">
            <thead><tr><th scope="col">Level</th><th scope="col">Price</th><th scope="col">% vs Now</th></tr></thead>
            <tbody>{comparisons.map(({ label, price, current, delta }) =>
                <tr key={label} data-current={current ? 'true' : undefined}>
                    <th scope="row">{label}</th>
                    <td>{formatResearchPrice(price, current ? quoteCurrency : seriesCurrency)}</td>
                    <td>
                        {delta === null ? '—' : relativePrice.format(delta)}
                        {delta !== null && maxDistance > 0 && (
                            <span className={styles.ladderTrack} aria-hidden="true">
                                <i data-side={delta >= 0 ? 'above' : 'below'} style={{ width: `${Math.abs(delta) / maxDistance * 50}%` }} />
                            </span>
                        )}
                    </td>
                </tr>)}</tbody>
        </table> : null}
        {!levels.length ? <p>Technical price levels are unavailable for this security.</p>
            : <p>Highs and lows use closing prices over up to 20 or 252 sessions. During trading, the latest price and derived levels are provisional.</p>}
        {!!levels.length && now === null && <p>Distances require a current quote and closing prices in the same known currency.</p>}
    </section>;
}
