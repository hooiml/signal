import type { ReactNode } from 'react';
import loading from './v9-loading.module.css';
import research from './v9-research.module.css';
import styles from './v9-workspace.module.css';
import { useV10 } from './v9-navigation';

export function ResearchLoadingStatus({ children }: { readonly children: ReactNode }) {
    return <span className={research.loadingStatus} role="status">{children}</span>;
}

export function ResearchSkeletonLine({ className = '' }: { readonly className?: string }) {
    return <span className={`${loading.bone} ${research.skeletonLine} ${className}`} aria-hidden="true" />;
}

export function ResearchSkeletonRows() {
    return <div className={research.skeletonRows} aria-hidden="true">
        {[0, 1, 2, 3].map(row => <div key={row}>
            <ResearchSkeletonLine />
            <ResearchSkeletonLine />
            <ResearchSkeletonLine />
        </div>)}
    </div>;
}

export function ResearchChartSkeleton() {
    return <div className={research.chartSkeleton} aria-hidden="true">
        <div className={research.chartSkeletonGrid}>
            <ResearchSkeletonLine className={research.chartSkeletonFill} />
        </div>
        <div className={research.chartSkeletonAxis}>
            <ResearchSkeletonLine /><ResearchSkeletonLine /><ResearchSkeletonLine />
        </div>
    </div>;
}

export function ResearchLoadingBody({ label = 'Loading research…', chart = false }: {
    readonly label?: string;
    readonly chart?: boolean;
}) {
    return <>
        <ResearchLoadingStatus>{label}</ResearchLoadingStatus>
        {chart ? <ResearchChartSkeleton /> : <ResearchSkeletonRows />}
    </>;
}

export function ResearchLoadingPanel({ title, label }: { readonly title?: string; readonly label: string }) {
    return <section className={`${styles.card} ${research.detail}`}>
        {title && <div className={research.detailHeader}><h2>{title}</h2></div>}
        <ResearchLoadingBody label={label} />
    </section>;
}

export function V9ResearchOverviewLoading() {
    const v10 = useV10();
    return <>
        <ResearchLoadingStatus>Loading quote and research data…</ResearchLoadingStatus>
        <div className={`${research.overview} ${v10 ? research.v10Overview : ''}`} aria-busy="true" data-testid="v9-research-overview-loading">
            <div className={research.assessmentColumn}>
                <section className={`${styles.card} ${research.assessment}`}>
                    {v10 ? <>
                        <h2>Research summary</h2>
                        <ResearchSkeletonLine className={research.skeletonIdentity} />
                        <div className={research.summaryRows} aria-hidden="true">
                            {[0, 1, 2, 3, 4].map(row => <div key={row}>
                                <ResearchSkeletonLine />
                                <ResearchSkeletonLine />
                            </div>)}
                        </div>
                    </> : <>
                        <div className={research.panelHeading}><h2>Research Assessment</h2></div>
                        <ResearchSkeletonRows />
                    </>}
                </section>
                {!v10 && <section className={`${styles.card} ${research.ladder}`}>
                    <div className={research.panelHeading}><h2>Key Price Ladder</h2></div>
                    <ResearchSkeletonRows />
                </section>}
            </div>
            <section className={`${styles.card} ${research.chartPanel}`}>
                <div className={research.chartContent}>
                    {v10 ? <div className={research.chartTitle}><h2>Share price</h2></div>
                        : <div className={research.panelHeading}><h2>Share Price</h2><span>Daily prices</span></div>}
                    <div className={research.chartSkeletonTools} aria-hidden="true">
                        <ResearchSkeletonLine /><ResearchSkeletonLine />
                    </div>
                    <ResearchChartSkeleton />
                    <div className={research.chartSkeletonFooter} aria-hidden="true">
                        <ResearchSkeletonLine />
                        <ResearchSkeletonLine />
                    </div>
                </div>
                {!v10 && <div className={research.metrics} aria-hidden="true">
                    {[0, 1, 2, 3].map(metric => <div key={metric} className={research.skeletonMetric}>
                        <ResearchSkeletonLine /><ResearchSkeletonLine /><ResearchSkeletonLine />
                    </div>)}
                </div>}
            </section>
            {v10 && <>
                <section className={`${styles.card} ${research.pendingChanges}`} aria-hidden="true">
                    <h2>Since your last visit</h2>
                    <ResearchSkeletonLine className={research.skeletonIdentity} />
                </section>
                <section className={`${styles.card} ${research.thesis}`} aria-hidden="true">
                    <h2>My research</h2>
                    <ResearchSkeletonRows />
                </section>
                <section className={`${styles.card} ${research.activity}`} aria-hidden="true">
                    <h2>Activity</h2>
                    <ResearchSkeletonRows />
                </section>
            </>}
        </div>
    </>;
}
