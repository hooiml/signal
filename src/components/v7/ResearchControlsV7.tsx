'use client';

import type { ResearchMarket } from '@/lib/types/research';
import type { ResearchActionV6 } from '@/components/v6/research-v6';
import styles from './v7-live.module.css';

export type ResearchMarketFilterV6 = 'ALL' | ResearchMarket;
export type ResearchActionFilterV6 = 'ALL' | ResearchActionV6;

const actionOptions: ReadonlyArray<{ readonly value: ResearchActionFilterV6; readonly label: string }> = [
    { value: 'ALL', label: 'All checklist statuses' },
    { value: 'Ready', label: 'Ready' },
    { value: 'DCA', label: 'DCA' },
    { value: 'Wait for price', label: 'Wait for price' },
    { value: 'Watch', label: 'Watch' },
    { value: 'Avoid', label: 'Avoid' },
];

export const ResearchControlsV7 = ({ query, market, action, reviewedLabel, resultCount, onQueryChange, onMarketChange, onActionChange }: {
    readonly query: string;
    readonly market: ResearchMarketFilterV6;
    readonly action: ResearchActionFilterV6;
    readonly reviewedLabel: string | null;
    readonly resultCount: number;
    readonly onQueryChange: (query: string) => void;
    readonly onMarketChange: (market: ResearchMarketFilterV6) => void;
    readonly onActionChange: (action: ResearchActionFilterV6) => void;
}) => {
    return (
        <div className={styles.researchControls}>
            <label className={styles.researchSearch}>
                <span>Ticker search</span>
                <input type="search" maxLength={80} value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Symbol or company" />
            </label>
            <fieldset className={styles.regionControl}>
                <legend>Region</legend>
                <div>
                    {(['ALL', 'US', 'MY'] as const).map((option) => (
                        <button key={option} type="button" aria-pressed={market === option} onClick={() => onMarketChange(option)}>{option === 'ALL' ? 'All' : option}</button>
                    ))}
                </div>
            </fieldset>
            <label className={styles.decisionControl}>
                <span>Checklist status</span>
                <select value={action} onChange={(event) => onActionChange(event.target.value as ResearchActionFilterV6)}>
                    {actionOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
            </label>
            <p className={styles.researchControlMeta}>{resultCount} ticker{resultCount === 1 ? '' : 's'} · {reviewedLabel ? `Latest personal review: ${reviewedLabel}` : 'No personal reviews recorded'}</p>
        </div>
    );
};
