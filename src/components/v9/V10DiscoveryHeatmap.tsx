import { useState } from 'react';
import type { DiscoveryDailyChanges, DiscoveryRankedList, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { hasDiscoveryTrend, signedPercent } from './discovery-evidence-text';
import ui from './v10-discovery-heatmap.module.css';

type Stock = QualityDiscoveryResult & { rank?: number };
type Props = {
    group: string;
    rows: readonly Stock[];
    dailyChanges?: DiscoveryDailyChanges;
    list?: DiscoveryRankedList;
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

// The session comparison carries checked, quote-aligned symbols on each side.
// Keep the published ranks even when the current screen hides other stocks.
function matchedRanks(stocks: readonly { row: Stock; value: number | null }[], daily: DiscoveryDailyChanges,
    list: DiscoveryRankedList | undefined, generatedAt: string) {
    const comparison = daily.comparison;
    const prior = list && comparison?.[list];
    if (!comparison || !prior || !(Date.parse(comparison.previousGeneratedAt) < Date.parse(generatedAt))
        || new Set(stocks.map(({ row }) => row.symbol)).size !== stocks.length) return [];
    return stocks.flatMap(({ row: { symbol, sector, rank }, value }) => {
        if (value === null || !sector.trim() || sector === 'Other' || rank === undefined || !Number.isSafeInteger(rank) || rank < 1
            || !comparison.currentScannedSymbols.includes(symbol) || !comparison.previousScannedSymbols.includes(symbol)) return [];
        const before = prior.find(row => row.symbol === symbol);
        if (!before || before.sector !== sector || !Number.isSafeInteger(before.rank) || before.rank < 1) return [];
        return [{ symbol, sector, before: before.rank, now: rank }];
    });
}

function SectorBreadth({ matches }: { matches: ReturnType<typeof matchedRanks> }) {
    const count = matches.length;
    if (!count) return null;
    const prior = matches.filter(row => row.before <= 5);
    const current = matches.filter(row => row.now <= 5);
    const entered = current.filter(row => row.before > 5).map(row => row.symbol);
    const left = prior.filter(row => row.now > 5).map(row => row.symbol);
    return <>
        <small>Top 5 · {prior.length}/{count} → {current.length}/{count}</small>
        {!!entered.length && <small>Entered {entered.join(', ')}</small>}
        {!!left.length && <small>Left {left.join(', ')}</small>}
    </>;
}

const minimumSample = 3;

function verifiedSector(name: string, members: { row: Stock; value: number | null }[], period: '3M' | '6M',
    aligned: DiscoveryDailyChanges['alignedSymbols']) {
    const excluded: string[] = [];
    const sample = members.flatMap(({ row, value }) => {
        const available = period === '3M' ? row.momentum3MonthAvailable : row.momentum6MonthAvailable;
        if (value !== null && available === true && aligned?.includes(row.symbol)) return [{ symbol: row.symbol, value }];
        excluded.push(row.symbol);
        return [];
    });
    if (!name.trim() || name === 'Other' || new Set(sample.map(stock => stock.symbol)).size !== sample.length) return null;
    const total = sample.reduce((sum, stock) => sum + stock.value, 0);
    const count = sample.length;
    const sorted = sample.sort((a, b) => b.value - a.value).map(({ symbol, value }) => ({
        symbol, value, contribution: value / count, without: count > 1 ? (total - value) / (count - 1) : null,
    }));
    return { sorted, average: count ? total / count : null, excluded };
}

type VerifiedSector = ReturnType<typeof verifiedSector>;

function SectorStrength({ reading, measured }: { reading: VerifiedSector; measured: number }) {
    if (!reading || reading.average === null || reading.sorted.length < minimumSample) return null;
    const { sorted, average } = reading;
    const count = sorted.length;
    const middle = Math.floor(count / 2);
    const median = count % 2 ? sorted[middle].value : (sorted[middle - 1].value + sorted[middle].value) / 2;
    const positive = sorted.filter(stock => stock.value > 0).length;
    return <small className={ui.strength}>
        <b>{positive}/{count} verified stocks up</b>
        {count !== measured && <span>Verified avg. {signedPercent(average)}</span>}
        <span>Median {signedPercent(median)}</span>
        {sorted[0].without !== null && <span>Avg. without {sorted[0].symbol} {signedPercent(sorted[0].without)}</span>}
    </small>;
}

const points = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)} pp`;

function SectorContributors({ reading, period }: { reading: VerifiedSector; period: string }) {
    if (!reading) return <p>Contributions unavailable. Each stock needs a distinct symbol and a known sector.</p>;
    const { sorted, excluded, average } = reading;
    const count = sorted.length;
    const gain = sorted[0];
    const loss = sorted[count - 1];
    return <section aria-label="Sector contributors" className={ui.contributors}>
        <div role="status">
            <b>{period} verified average {average === null ? 'unavailable' : signedPercent(average)}</b>
            <div>{count} of {count + excluded.length} verified · {excluded.length} excluded{excluded.length > 0 && ' (' + excluded.join(', ') + ')'}</div>
            {count === 1 && <div>Only contributor · {gain.symbol} {points(gain.contribution)}</div>}
            {count > 1 && gain.value > 0 && <div>Added most · {gain.symbol} {points(gain.contribution)}</div>}
            {count > 1 && loss.value < 0 && <div>Subtracted most · {loss.symbol} {points(loss.contribution)}</div>}
            {count > 1 && gain.value === 0 && loss.value === 0 && <div>All verified stocks were flat.</div>}
        </div>
        {average === null ? <p>No measured changes with verified quote and chart sessions.</p> : <details>
            <summary>Contributions by stock</summary>
            <p>Each stock’s {period} change divided by {count} gives its contribution in percentage points (pp).
                The contributions add up to the verified average before rounding.</p>
            <table aria-label="Contributions to the verified average">
                <thead><tr><th scope="col">Stock</th><th scope="col">Contribution</th><th scope="col">Avg. without stock</th></tr></thead>
                <tbody>{sorted.map(stock => <tr key={stock.symbol}>
                    <th scope="row">{stock.symbol}</th>
                    <td>{points(stock.contribution)}</td>
                    <td>{stock.without === null ? 'No stocks left' : signedPercent(stock.without)}</td>
                </tr>)}</tbody>
            </table>
        </details>}
    </section>;
}

function Tiles({ rows, dailyChanges, list, generatedAt, onPreview, group }: Props & { dailyChanges: DiscoveryDailyChanges }) {
    const [period, setPeriod] = useState<'3M' | '6M'>('3M');
    const [sector, setSector] = useState<string | null>(null);
    const { date, previousDate } = dailyChanges;
    const stocks = rows.map(row => ({ row, value: change(row, period, date, generatedAt) }));
    const matches = matchedRanks(stocks, dailyChanges, list, generatedAt);
    const sectors = [...new Set(rows.map(row => row.sector))].map(name => {
        const members = stocks.filter(({ row }) => row.sector === name);
        const values = members.flatMap(({ value }) => value === null ? [] : [value]);
        const mean = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
        return { name, members, values, mean, reading: verifiedSector(name, members, period, dailyChanges.alignedSymbols) };
    });
    const selected = sectors.find(item => item.name === sector);
    const covered = stocks.filter(stock => stock.value !== null).length;
    const visible = selected?.members ?? stocks;
    return <div className={ui.body}>
        <div className={ui.line}>
            <span>US · <time dateTime={date}>{date}</time> · {group} · {covered}/{rows.length} measured</span>
            <div role="group" aria-label="Price change period">
                {(['3M', '6M'] as const).map(id => <button key={id} type="button" aria-pressed={id === period}
                    onClick={() => setPeriod(id)}>{id}</button>)}
            </div>
        </div>
        <p>{period} price change · Averages give each measured stock in the returned group equal weight. Chart dates can vary by stock. Colour intensity peaks at ±30%.</p>
        <p>Select a sector to see contributions from stocks with matching quote and chart sessions. With {minimumSample} or more verified stocks, the tile also shows the average without the top performer.</p>
        {covered < rows.length && <p>Stocks without a matching quote date or a measured change show as unavailable.</p>}
        {!!matches.length && <p>
            <b>Top 5 in {list === 'candidates' ? 'Trending' : 'Early trends'}</b> · {previousDate} → {date}.
            {' '}Matched {matches.length} of {covered} measured stocks in this group by symbol and sector.
            Counts use the same stocks and their full-list ranks on both dates.
        </p>}
        <div className={ui.sectors} role="group" aria-label="Sector averages">
            {sectors.map(({ name, members, values, mean, reading }) =>
                <button type="button" key={name} style={tint(mean)} aria-pressed={sector === name}
                    onClick={() => setSector(sector === name ? null : name)}>
                    <b>{name}</b>
                    <span>{mean === null ? 'Unavailable' : signedPercent(mean)} <small>{values.length}/{members.length}</small></span>
                    <SectorStrength reading={reading} measured={values.length} />
                    <SectorBreadth matches={matches.filter(row => row.sector === name)} />
                </button>)}
        </div>
        <div className={ui.line}>
            <b>{sector || 'All sectors'} · {visible.length} {visible.length === 1 ? 'stock' : 'stocks'}</b>
            {sector && <button type="button" onClick={() => setSector(null)}>Show all sectors</button>}
        </div>
        {selected && <SectorContributors key={selected.name} reading={selected.reading} period={period} />}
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
    const { group, rows, dailyChanges, generatedAt } = props;
    return <details className={ui.map} open={open}>
        <summary onClick={event => {
            // Commit the disclosure and its contents together before another control measures the list.
            event.preventDefault();
            setOpen(value => !value);
        }}>Sector heatmap <span>{group} · {rows.length} {rows.length === 1 ? 'stock' : 'stocks'}</span></summary>
        {open && (dailyChanges
            ? <Tiles key={JSON.stringify([group, generatedAt, rows.map(row => row.symbol)])} {...props} dailyChanges={dailyChanges} />
            : <p>Heatmap unavailable. This scan has no verified US quote session.</p>)}
    </details>;
}
