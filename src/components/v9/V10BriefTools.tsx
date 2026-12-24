import type { MarketRegion } from '@/lib/signal-config';
import type { BriefWorkspace } from './useBriefEvidence';
import type { V9QuoteBatchState } from './useV9QuoteBatch';
import styles from './v9-daily-brief.module.css';

export type BriefEnhancements = {
    quoteBatch: V9QuoteBatchState;
    isDark: boolean;
    otherSource: boolean;
};

export function SavedQuoteSummary({ records, market, batch }: {
    records: BriefWorkspace['records']; market: MarketRegion; batch: V9QuoteBatchState;
}) {
    const listings = records?.filter(record => record.market === market);
    if (!listings?.length) return null;
    const priced = listings.filter(({ symbol }) => batch.quotes.get(market + ':' + symbol)?.price != null);
    return <section className={styles.change}>
        <h3>Saved quotes · {market}</h3>
        {batch.status === 'error' ? <p role="alert">{batch.error} <button type="button" onClick={batch.retry}>Retry quotes</button></p>
            : batch.status !== 'ready' ? <p role="status">Checking saved quotes…</p> : <>
                <p>{priced.length} of {listings.length} priced · Observation dates</p>
                {listings.map(({ symbol }) => {
                    const quote = batch.quotes.get(market + ':' + symbol);
                    return <div key={symbol} className={styles.quote}>
                        <b>{symbol}</b>
                        <span>{quote?.price != null ? [quote.currency, quote.price.toFixed(2)].filter(Boolean).join(' ') : 'Unavailable'}</span>
                        <small>{quote?.observedAt ? <time dateTime={quote.observedAt}>{quote.observedAt.slice(0, 10)}</time> : 'Date unavailable'}</small>
                    </div>;
                })}
            </>}
    </section>;
}

// Export the displayed snapshot including coverage warnings, without another
// market read, hidden controls, account links or a source-health diagnostic dump.
export function saveBrief(body: HTMLElement, market: MarketRegion, day: string) {
    const lines = ['# Daily market brief · ' + market, day + ' · MYT'];
    for (const section of body.children) {
        if (!(section instanceof HTMLElement) || section.getAttribute('aria-label') === 'Source health') continue;
        const block = section.cloneNode(true) as HTMLElement;
        block.querySelectorAll('button, [hidden], [aria-hidden=true]').forEach(item => item.remove());
        const title = block.querySelector('h3');
        if (title && !title.classList.contains(styles.reading)) {
            lines.push('## ' + title.textContent.trim());
            title.remove();
        }
        // Preserve all visible text, including nested dates, and keep external
        // headlines inert inside indented Markdown blocks.
        block.querySelectorAll('span, small, b, strong, time, em').forEach(item => item.after(' '));
        block.querySelectorAll('li, p, article, a, div, h3').forEach(item => item.after('\n'));
        for (const value of block.textContent.split('\n')) {
            const line = value.replace(/\s+/g, ' ').trim();
            if (line) lines.push('    ' + line);
        }
    }
    const url = URL.createObjectURL(new Blob([lines.join('\n\n') + '\n'], { type: 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'signal-brief-' + market + '-' + day + '.md';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
