import loading from './v9-loading.module.css';
import portfolio from './v9-portfolio.module.css';

export function V9PortfolioLoading({ message, layout = 'cards' }: {
    readonly message: string;
    readonly layout?: 'cards' | 'matrix' | 'form' | 'metrics';
}) {
    return <div className={portfolio.pending} data-layout={layout}>
        <p className={portfolio.pendingStatus} role="status">{message}</p>
        <div className={portfolio.pendingContent} aria-hidden="true">
            {[0, 1, 2].map(index => <div key={index} className={portfolio.pendingCell}>
                <span className={loading.bone} />
                <span className={loading.bone} />
                <span className={loading.bone} />
            </div>)}
        </div>
    </div>;
}
