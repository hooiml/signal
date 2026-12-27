import { useEffect, useRef, useState } from 'react';
import { signedPercent } from './discovery-evidence-text';
import { rankLabels, stockMap, type RankedStock } from './v10109-stock-map';
import ui from './v10-stock-map.module.css';

type Props = {
    rows: readonly RankedStock[];
    group: string;
    picks: readonly RankedStock[];
    onPreview: (row: RankedStock) => void;
    onToggle: (symbol: string) => void;
};

type Data = ReturnType<typeof stockMap>;

function horizontal(value: number, percent: boolean) {
    return percent ? signedPercent(value) : String(value);
}

function Plot({ data, onPreview }: { data: Data; onPreview: Props['onPreview'] }) {
    const plane = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
        observer.observe(plane.current!);
        return () => observer.disconnect();
    }, []);
    const labels = width >= 48 ? rankLabels(data, width) : [];
    const { horizontal: [left, right], vertical: [bottom, top], percent } = data;
    const axis = percent ? 'Price vs 50-day average' : 'Trend';
    return <div className={ui.chart} role="group" aria-label={axis + ' vs Quality'}>
        <b>Quality</b>
        <div className={ui.plane} ref={plane}>
            <div className={ui.vertical}><span>{top}</span><span>{(top + bottom) / 2}</span><span>{bottom}</span></div>
            <div className={ui.horizontal}>{[left, (left + right) / 2, right].map(value =>
                <span key={value}>{horizontal(value, percent)}</span>)}</div>
            <svg width="100%" height="100%" aria-hidden="true">
                {labels.map(({ x, y, left, top, point }) => <g key={point.row.symbol}>
                    <line x1={x} y1={y} x2={left} y2={top} stroke="currentColor" />
                    <circle cx={x} cy={y} r="4" fill="currentColor" />
                </g>)}
            </svg>
            {labels.map(({ left, top, point: { row, x, y, coverage } }) => {
                const name = `#${row.rank} ${row.symbol} · ${axis} ${horizontal(x, percent)} · Quality ${y} · ${coverage}`;
                return <button type="button" key={row.symbol} style={{ left, top }} title={name}
                    aria-label={'Preview ' + name} aria-haspopup="dialog" onClick={event => {
                        event.currentTarget.focus({ preventScroll: true });
                        onPreview(row);
                    }}><b>{row.rank}</b></button>;
            })}
        </div>
        <b>{axis}</b>
    </div>;
}

function StockReadings({ data, picks, onToggle, onPreview }: Pick<Props, 'picks' | 'onToggle' | 'onPreview'> & { data: Data }) {
    function reading({ row, x, y, coverage }: Data['missing'][number]) {
        const picked = picks.some(stock => stock.symbol === row.symbol);
        return <tr key={row.symbol}>
            <th scope="row"><button type="button" aria-haspopup="dialog" aria-label={`Preview #${row.rank} ${row.symbol}`}
                onClick={event => {
                    event.currentTarget.focus({ preventScroll: true });
                    onPreview(row);
                }}>#{row.rank} {row.symbol}</button></th>
            <td>{x === null ? 'Missing' : horizontal(x, data.percent)}</td>
            <td>{y ?? 'Missing'}<small>{coverage}</small></td>
            <td><label><input type="checkbox" aria-label={'Add ' + row.symbol + ' to comparison'} checked={picked}
                disabled={!picked && picks.length === 2} onChange={() => onToggle(row.symbol)} /></label></td>
        </tr>;
    }
    return <table className={ui.readings} aria-label="Stock map values">
        <thead><tr><th scope="col">Stock</th><th scope="col">{data.percent ? 'vs 50D' : 'Trend'}</th>
            <th scope="col">Quality</th><th scope="col">Pick</th></tr></thead>
        <tbody>{data.points.map(reading)}
            {!!data.missing.length && <tr><th colSpan={4}>Missing values · Off the map</th></tr>}
            {data.missing.map(reading)}
        </tbody>
    </table>;
}

export function V10StockMap(props: Props) {
    const [open, setOpen] = useState(false);
    const [distance, setDistance] = useState(false);
    const [tableOnly, setTableOnly] = useState(false);
    const { rows, group } = props;
    const data = stockMap(rows, distance);
    return <details className={ui.map} onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>Stock map <span>{group} · {rows.length} {rows.length === 1 ? 'stock' : 'stocks'}</span></summary>
        {open && <>
            <div className={ui.controls}>
                {data.supported && <div role="group" aria-label="Horizontal axis">
                    <button type="button" aria-pressed={!data.percent} onClick={() => setDistance(false)}>Trend</button>
                    <button type="button" aria-pressed={data.percent} onClick={() => setDistance(true)}>vs 50D</button>
                </div>}
                {!!data.points.length && <button type="button" aria-pressed={tableOnly} onClick={() => setTableOnly(!tableOnly)}>Table only</button>}
            </div>
            <p role="status">{data.points.length} of {rows.length} filtered {group} with both readings · {data.percent ? 'Price vs 50-day average' : 'Trend'} vs Quality</p>
            <p>{!tableOnly && !!data.points.length && 'Lines connect nearby ranks to their values. '}Select a stock for Preview. Pick two to compare.</p>
            <div className={ui.body}>
                {!tableOnly && !!data.points.length && <Plot data={data} onPreview={props.onPreview} />}
                <StockReadings {...props} data={data} />
            </div>
        </>}
    </details>;
}
