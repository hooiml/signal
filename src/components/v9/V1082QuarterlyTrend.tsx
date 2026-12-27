import type { ResearchQuarterlyTrend } from '@/lib/types/research-snapshot';
import { quarterlyChanges } from '@/lib/research/v1082-quarterly-trend';
import styles from './v9-workspace.module.css';
import local from './v1082-quarterly-trend.module.css';

const signed = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

function TrendRow({ label, values, unit }: {
    readonly label: string;
    readonly values: readonly (number | null)[];
    readonly unit: '%' | ' pp';
}) {
    const peak = Math.max(...values.map(value => Math.abs(value ?? 0)));
    return <tbody>
        <tr><th colSpan={4} scope="rowgroup">{label}</th></tr>
        <tr>{values.map((value, i) => <td key={i}>
            <div className={local.track} aria-hidden="true">
                {value !== null && <span data-direction={value > 0 ? 'up' : value < 0 ? 'down' : 'flat'}
                    style={{ height: value === 0 ? '2px' : `${Math.abs(value) / peak * 50}%` }} />}
            </div>
            {value === null ? <span aria-label="Unavailable">—</span> : signed.format(value) + unit}
        </td>)}</tr>
    </tbody>;
}

export function V1082QuarterlyTrend({ trend }: { readonly trend?: ResearchQuarterlyTrend }) {
    const changes = trend?.quarters.map(slot => quarterlyChanges(slot.comparison));
    return <section className={`${styles.card} ${local.panel}`} aria-label="Quarterly trend">
        <h2>Quarterly trend</h2>
        {trend && changes ? <>
            <p>Each quarter compared with a year earlier · SEC reporting period ended {trend.through}</p>
            <table aria-label="Year-over-year changes by fiscal quarter">
                <thead><tr>{trend.quarters.map(slot => <th key={slot.fiscalPeriod} scope="col">
                    {slot.fiscalPeriod} <span>FY{slot.fiscalYear}</span>
                </th>)}</tr></thead>
                <TrendRow label="Sales growth" values={changes.map(change => change.sales)} unit="%" />
                <TrendRow label="Operating margin change" values={changes.map(change => change.margin)} unit=" pp" />
            </table>
            <p>pp = percentage points · Each row has its own scale. A dash means no comparable figure.</p>
        </> : <p>Quarterly trend unavailable for this snapshot.</p>}
    </section>;
}
