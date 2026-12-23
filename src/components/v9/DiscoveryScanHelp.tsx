import { MetricGlossary } from '@/components/shared/MetricGlossary';
import { tradingRiskRules, type discoveryTechnicalRiskEvidence } from '@/lib/research/discovery-score';
import { stockProfiles } from './discovery-evidence-text';
import styles from '@/components/shared/research-discover.module.css';

const inlineRule = (rule: string) => rule.charAt(0).toLowerCase() + rule.slice(1);

const definitions = {
    rank: ['Scan rank', 'Position before filters. Trending sorts by score. Early trends puts Early uptrend first, then sorts each stage by score. Equal rounded scores keep the original trend order. Equal trend scores keep universe order.'],
    stage: ['Trend stage', 'Early uptrend requires a 5–35% three-month gain and a price up to 6% above the 50-day average. Uptrend requires an 8–35% gain and a price more than 6% through 12% above that average. Both require a positive six-month return and a price above both the 50- and 200-day averages. Larger moves are excluded.'],
    score: ['Discovery score', 'Trend contributes 65% and business quality 35%. Missing quality adds no points. Ranking uses the rounded score. Ties keep trend order within each list or stage. The score does not predict a return.'],
    trend: ['Trend score', 'Three- and six-month price gains, price above the 50- and 200-day averages and trading volume add points. The scan subtracts 35% of the trading risk score.'],
    quality: ['Quality score', 'The US Securities and Exchange Commission (SEC) publishes company filings. Seven inputs cover revenue growth, two profit margins, free cash flow, cash, debt and share count changes. Cash and debt are compared together. Missing inputs earn no points.'],
    short: ['Three-month price change', 'Percentage change from the price about three months ago. A dash means the earlier price was unavailable.'],
    long: ['Six-month price change', 'Percentage change from the price about six months ago. A dash means the earlier price was unavailable.'],
    risk: ['Trading risk checks', <>
        A warning appears when a value crosses its threshold.
        <span role="list" className={styles.riskRules}>
            {tradingRiskRules.map(check => <span role="listitem" key={check.key}>{check.label} <strong>{inlineRule(check.rule)}</strong></span>)}
        </span>
        Only completed checks count. Missing data can still affect the score.
    </>],
    profile: ['Stock profile', 'A description of the current mix of price trend and financial results. Open Preview for the rule behind this stock’s profile and the financial data that was available.'],
} as const;

export function ScanProfileHelp({ symbol, category }: { symbol: string; category: keyof typeof stockProfiles }) {
    const [profile, definition] = stockProfiles[category];
    return <MetricGlossary explanation={{ id: 'discover-profile-' + symbol, label: `${symbol} · ${profile}`, definition }}
        buttonProps={{ className: styles.cellHelp, 'aria-label': `${symbol} · ${profile}` }}>{profile}</MetricGlossary>;
}

export function ScanRiskHelp({ symbol, evidence }: {
    symbol: string;
    evidence: ReturnType<typeof discoveryTechnicalRiskEvidence>;
}) {
    const warnings = evidence.checks.filter(check => check.status === 'flagged');
    const missing = evidence.checks.filter(check => check.status === 'missing');
    const completed = evidence.checks.length - missing.length;
    const outcome = !completed ? 'No data' : warnings.length
        ? `${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : 'No warnings';
    const coverage = missing.length && completed
        ? `${missing.length} check${missing.length === 1 ? '' : 's'} missing` : `${completed} checks run`;
    const detail = evidence.coverageRecorded ? coverage : `${coverage} (estimated)`;
    const result = <span className={styles.riskResult}><span>{outcome}</span><span>{detail}</span></span>;
    if (!warnings.length && !missing.length) return result;
    const definition = <>
        {completed} of {evidence.checks.length} checks completed.
        {warnings.length > 0 && <span role="list" className={styles.riskRules}>
            {warnings.map(check => <span role="listitem" key={check.key}>
                {check.label} <strong>{check.value}</strong>, {inlineRule(check.rule)}.
            </span>)}
        </span>}
        {missing.length > 0 && <> Missing data
            <span role="list" className={styles.riskRules}>{missing.map(check => <span role="listitem" key={check.key}>
                {check.label}{check.countedAsFlag && ' (included in the risk score)'}
            </span>)}</span>
        </>}
        {!evidence.coverageRecorded && 'Check coverage is estimated for this scan.'}
    </>;
    return <MetricGlossary explanation={{ id: 'discover-risk-' + symbol, label: `${symbol} · Trading risk checks`, definition }}
        buttonProps={{ className: styles.cellHelp, 'aria-label': `${symbol} · ${outcome} · ${detail}` }}>{result}</MetricGlossary>;
}

export function ScanHelp({ term, children }: { term: keyof typeof definitions; children: string }) {
    const [label, definition] = definitions[term];
    return <MetricGlossary explanation={{ id: `discover-${term}`, label, definition }}>{children}</MetricGlossary>;
}

export function DiscoveryScanHeader({ early = false, mobile = false }: { early?: boolean; mobile?: boolean }) {
    const terms = <>
        <span><ScanHelp term="rank">Rank</ScanHelp></span><span>Stock</span>
        {early && <span><ScanHelp term="stage">Stage</ScanHelp></span>}
        <span><ScanHelp term="score">Score</ScanHelp></span>
        <span className={styles.num}><ScanHelp term="short">3M</ScanHelp></span>
        <span className={styles.num}><ScanHelp term="long">6M</ScanHelp></span>
        <span><ScanHelp term="risk">Trading risk checks</ScanHelp></span>
        {!early && <span><ScanHelp term="profile">Stock profile</ScanHelp></span>}
        <span />
    </>;
    return mobile ? <details className={styles.method}>
        <summary>How scores work</summary>
        <div data-scan-header="">{terms}</div>
    </details> : <li data-scan-header="" className={`${styles.head} ${early ? styles.earlyRow : ''}`}>{terms}</li>;
}
