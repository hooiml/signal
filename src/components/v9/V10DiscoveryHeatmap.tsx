import { useState } from 'react';
import type { QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { hasDiscoveryTrend, signedPercent } from './discovery-evidence-text';
import ui from './v10-discovery-heatmap.module.css';

type Stock = QualityDiscoveryResult & { rank?: number };
type Props = {
    group: string;
    rows: readonly Stock[];
    date?: string;
    generatedAt: string;
    onPreview: (row: Stock) => void;
};

const eastern = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

function change(row: Stock, period: '3M' | '6M', date: string, generatedAt: string) {
    const observed = row.priceObservedAt;
    // The scan supplies UTC instants. A date alone cannot establish a US quote session.
    if (!observed || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(observed)
        || !(Date.parse(observed) <= Date.parse(generatedAt))
        || new Date(observed).toISOString().slice(0, 10) !== observed.slice(0, 10)
        || eastern.format(Date.parse(observed)) !== date) return null;
    const value = period === '3M' ? row.momentum3MonthPercent : row.momentum6MonthPercent;
    const available = period === '3M' ? row.momentum3MonthAvailable : row.momentum6MonthAvailable;
    return hasDiscoveryTrend(value, available) ? value : null;
}

function tint(value: number | null) {
    if (!value) return undefined;
    const colour = value > 0 ? 'var(--up)' : 'var(--down)';
    return { backgroundColor: `color-mix(in srgb, ${colour} ${6 + Math.min(30, Math.abs(value))}%, var(--surface))` };
}

function Tiles({ rows, date, generatedAt, onPreview, group }: Props & { date: string }) {
    const [period, setPeriod] = useState<'3M' | '6M'>('3M');
    const [sector, setSector] = useState<string | null>(null);
    const stocks = rows.map(row => ({ row, value: change(row, period, date, generatedAt) }));
    const sectors = [...new Set(rows.map(row => row.sector))];
    const covered = stocks.filter(stock => stock.value !== null).length;
    const visible = stocks.filter(({ row }) => !sector || row.sector === sector);
    return <div className={ui.body}>
        <div className={ui.line}>
            <span>US · <time dateTime={date}>{date}</time> · {group} · {covered}/{rows.length} measured</span>
            <div role="group" aria-label="Price change period">
                {(['3M', '6M'] as const).map(id => <button key={id} type="button" aria-pressed={id === period}
                    onClick={() => setPeriod(id)}>{id}</button>)}
            </div>
        </div>
        <p>{period} price change · Sector averages give each measured stock in this group equal weight. Chart dates can vary by stock. Colour intensity peaks at ±30%.</p>
        {covered < rows.length && <p>Stocks without a matching quote date or a measured change show as unavailable.</p>}
        <div className={ui.sectors} role="group" aria-label="Sector averages">
            {sectors.map(name => {
                const members = stocks.filter(({ row }) => row.sector === name);
                const values = members.flatMap(({ value }) => value === null ? [] : [value]);
                const mean = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
                return <button type="button" key={name} style={tint(mean)} aria-pressed={sector === name}
                    onClick={() => setSector(sector === name ? null : name)}>
                    <b>{name}</b>
                    <span>{mean === null ? 'Unavailable' : signedPercent(mean)} <small>{values.length}/{members.length}</small></span>
                </button>;
            })}
        </div>
        <div className={ui.line}>
            <b>{sector || 'All sectors'} · {visible.length} {visible.length === 1 ? 'stock' : 'stocks'}</b>
            {sector && <button type="button" onClick={() => setSector(null)}>Show all sectors</button>}
        </div>
        <div className={ui.stocks} role="group" aria-label="Preview stocks">
            {visible.map(({ row, value }) => <button key={row.symbol} type="button" style={tint(value)}
                onClick={() => onPreview(row)}>
                <b>{row.symbol} {row.rank !== undefined && <small>#{row.rank}</small>}</b>
                <span>{value === null ? 'Unavailable' : signedPercent(value)}</span>
            </button>)}
        </div>
    </div>;
}

export function V10DiscoveryHeatmap(props: Props) {
    const [open, setOpen] = useState(false);
    const { group, rows, date, generatedAt } = props;
    return <details className={ui.map} onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>Sector heatmap <span>{group} · {rows.length} {rows.length === 1 ? 'stock' : 'stocks'}</span></summary>
        {open && (date
            ? <Tiles key={JSON.stringify([group, generatedAt, rows.map(row => row.symbol)])} {...props} date={date} />
            : <p>Heatmap unavailable. This scan has no verified US quote session.</p>)}
    </details>;
}
