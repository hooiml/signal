import loading from './v9-loading.module.css';
import watchlist from './v9-watchlist.module.css';

export function V9WatchlistLoading({ message, layout = 'insights' }: {
    readonly message: string;
    readonly layout?: 'list' | 'insights';
}) {
    return <div className={watchlist.pending} data-layout={layout}>
        <p role="status">{message}</p>
        {layout === 'list' && <div aria-hidden="true" className={watchlist.pendingControls}>
            {[0, 1, 2].map(index => <span key={index} className={loading.bone} />)}
        </div>}
        <div aria-hidden="true" className={watchlist.pendingGrid}>
            {[0, 1, 2].map(index => <div key={index} className={watchlist.pendingCard}>
                <span className={loading.bone} />
                <span className={loading.bone} />
                <span className={loading.bone} />
            </div>)}
        </div>
    </div>;
}
