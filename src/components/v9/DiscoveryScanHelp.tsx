import { MetricGlossary } from '@/components/v8/MetricGlossary';
import styles from '@/components/v8/research-discover-v8.module.css';

const definitions = {
    rank: ['Scan rank', 'Position before filters. Trending sorts by score. Early trends puts Early uptrend first, then sorts each stage by score. A stock can move when other stocks change.'],
    stage: ['Trend stage', 'Early uptrend means the price is up at least 5% in three months and within 6% above its 50-day average. Uptrend requires a gain of at least 8% and a price more than 6% to 12% above that average. Neither predicts the next move.'],
    score: ['Discovery score', 'Trend contributes 65% and business quality 35%. Missing quality adds no points. The rounded score ranks stocks for research. It does not predict a return.'],
    trend: ['Trend score', 'Three- and six-month price gains, price above the 50- and 200-day averages and trading volume add points. The scan subtracts 35% of the trading risk score.'],
    quality: ['Quality score', 'The US Securities and Exchange Commission (SEC) publishes company filings. Seven inputs cover revenue growth, two profit margins, free cash flow, cash, debt and share count changes. Cash and debt are compared together. Missing inputs earn no points.'],
    short: ['Three-month price change', 'Percentage change from the price about three months ago. A dash means the earlier price was unavailable.'],
    long: ['Six-month price change', 'Percentage change from the price about six months ago. A dash means the earlier price was unavailable.'],
    risk: ['Trading risk checks', 'Five checks look for thin trading, large daily moves, volume spikes, a price far above its 50-day average and high volatility. Counts cover available evidence. Missing data can still affect the score. Zero warnings does not mean a stock is safe.'],
    profile: ['Stock profile', 'A description of the current mix of price trend and financial results. Open Peek for the rule behind this stock’s profile and the financial data that was available.'],
} as const;

export function ScanHelp({ term, children }: { term: keyof typeof definitions; children: string }) {
    const [label, definition] = definitions[term];
    return <MetricGlossary explanation={{ id: `discover-${term}`, label, definition }}>{children}</MetricGlossary>;
}

export function DiscoveryScanHeader({ early = false }: { early?: boolean }) {
    return <li data-scan-header="" className={`${styles.head} ${early ? styles.earlyRow : ''}`}>
        <span><ScanHelp term="rank">Rank</ScanHelp></span><span>Stock</span>
        {early && <span><ScanHelp term="stage">Stage</ScanHelp></span>}
        <span><ScanHelp term="score">Score</ScanHelp></span>
        <span className={styles.num}><ScanHelp term="short">3M</ScanHelp></span>
        <span className={styles.num}><ScanHelp term="long">6M</ScanHelp></span>
        <span><ScanHelp term="risk">Trading risk checks</ScanHelp></span>
        {!early && <span><ScanHelp term="profile">Stock profile</ScanHelp></span>}
        <span />
    </li>;
}
