'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { MarketUnscored } from '@/components/shared/Primitives';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FearGreedHistoryPoint, FearGreedPayload } from '@/app/api/signals/fear-greed/route';
import { marketTimestampLabel } from '@/lib/market-display';
import { fullDate } from '../shared/MarketConnectedData';
import { V9MarketDivergence } from './V9MarketDivergence';
import { smoothSplinePath } from './V9Primitives';
import styles from './v9-workspace.module.css';
import pulse from './v9-market-pulse.module.css';

type Tone = 'up' | 'neutral' | 'down';
type FngState =
    | { readonly status: 'loading' }
    | { readonly status: 'ready'; readonly payload: FearGreedPayload };

const formatRating = (rating: string): string =>
    rating
        .trim()
        .split(/\s+/)
        .map(word => (word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : ''))
        .join(' ') || 'Neutral';

function toneForRating(rating: string): Tone {
    switch (formatRating(rating)) {
        case 'Fear':
        case 'Extreme Fear': return 'down';
        case 'Greed':
        case 'Extreme Greed': return 'up';
        default: return 'neutral';
    }
}

const toneColorVar = (tone: Tone): string =>
    tone === 'up' ? 'var(--chart-line)' : tone === 'down' ? 'var(--down-mark)' : 'var(--subtle)';

const chartWidth = 760;
const chartHeight = 220;
const chartLevels = [100, 75, 50, 25, 0];
const ratingLegend = [
    { tone: 'down', label: 'Fear' },
    { tone: 'neutral', label: 'Neutral' },
    { tone: 'up', label: 'Greed' },
] as const;
const shortDayMonthFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortMonthYearFmt = new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit', timeZone: 'UTC' });

const yFor = (score: number) => (1 - score / 100) * chartHeight;

function buildMonthTicks(firstMs: number, lastMs: number, width: number) {
    const start = new Date(firstMs);
    const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 3, 1));
    const duration = lastMs - firstMs || 1;
    if (shortMonthYearFmt.format(firstMs) === shortMonthYearFmt.format(lastMs)) {
        return [{ x: 0, label: shortDayMonthFmt.format(firstMs) }, { x: width, label: shortDayMonthFmt.format(lastMs) }];
    }
    const ticks = [{ x: 0, label: shortMonthYearFmt.format(firstMs) }];
    while (cursor.getTime() < lastMs) {
        const x = ((cursor.getTime() - firstMs) / duration) * width;
        if (x > width * .15 && x < width * .85) {
            ticks.push({ x, label: shortMonthYearFmt.format(cursor) });
        }
        cursor.setUTCMonth(cursor.getUTCMonth() + 3);
    }
    ticks.push({ x: width, label: shortMonthYearFmt.format(lastMs) });
    return ticks;
}

function FearGreedHistoryChart({ history, interactive = false }: {
    readonly history: readonly FearGreedHistoryPoint[];
    readonly interactive?: boolean;
}) {
    const ratingGradientId = useId();
    const areaGradientId = useId();
    const [cursor, setCursor] = useState(history.length - 1);
    const [hoverIndex, setHoverIndex] = useState<number | null>(null);

    const W = chartWidth;
    const H = chartHeight;
    const firstMs = Date.parse(history[0].date);
    const lastMs = Date.parse(history.at(-1)!.date);
    const duration = lastMs - firstMs || 1;

    const coords = useMemo(() => history.map(item => ({
        x: (Date.parse(item.date) - firstMs) / duration * chartWidth,
        y: yFor(item.score),
        tone: toneForRating(item.rating),
    })), [duration, firstMs, history]);

    const monthTicks = useMemo(() => buildMonthTicks(firstMs, lastMs, chartWidth), [firstMs, lastMs]);
    const at = Math.max(0, Math.min(hoverIndex ?? cursor, history.length - 1));
    const active = history[at];
    const activeCoord = coords[at];
    const lineD = smoothSplinePath(coords);
    const areaD = `${lineD} L${coords.at(-1)!.x},${H} L${coords[0].x},${H} Z`;
    const activeColor = toneColorVar(activeCoord.tone);
    const range = history.map(item => item.score);
    const ratingStops = [{ offset: 0, tone: coords[0].tone }];
    for (let index = 1; index < coords.length; index += 1) {
        const previous = coords[index - 1];
        const next = coords[index];
        if (previous.tone !== next.tone) {
            // Change color between readings so each recorded point keeps its reported rating.
            const offset = (previous.x + next.x) / (2 * W);
            ratingStops.push({ offset, tone: previous.tone }, { offset, tone: next.tone });
        }
    }

    function nearestIndex(clientX: number, svg: SVGSVGElement) {
        const box = svg.getBoundingClientRect();
        const x = ((clientX - box.left) / (box.width || 1)) * (W + 16) - 8;
        return coords.reduce((best, pt, idx) => (Math.abs(pt.x - x) < Math.abs(coords[best].x - x) ? idx : best), 0);
    }

    return (
        <div className={styles.v9FngModalChartWrap} data-preview={!interactive || undefined}>
            {interactive && <div className={styles.v9FngModalReadout}>
                <span>{fullDate(active.date)}</span>
                <b>{active.score.toFixed(0)} / 100</b>
                <strong style={{ color: activeColor }}>{formatRating(active.rating)}</strong>
            </div>}

            <div className={styles.v9FngModalPlot}>
                <div className={styles.v9FngModalSvgWrap}>
                    <svg
                        viewBox={`-8 -8 ${W + 16} ${H + 16}`}
                        preserveAspectRatio="none"
                        role={interactive ? 'slider' : 'img'}
                        tabIndex={interactive ? 0 : undefined}
                        aria-label={interactive ? 'CNN Fear & Greed 1-year history' : `CNN Fear & Greed history from ${fullDate(history[0].date)} to ${fullDate(history.at(-1)!.date)}, range ${Math.round(Math.min(...range))} to ${Math.round(Math.max(...range))} out of 100`}
                        aria-valuemin={interactive ? 0 : undefined}
                        aria-valuemax={interactive ? history.length - 1 : undefined}
                        aria-valuenow={interactive ? at : undefined}
                        aria-valuetext={interactive ? `${fullDate(active.date)}, ${active.score} out of 100, ${formatRating(active.rating)}` : undefined}
                        onKeyDown={interactive ? event => {
                            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
                            event.preventDefault();
                            setHoverIndex(null);
                            const step = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : -1;
                            const next = event.key === 'Home' ? 0 : event.key === 'End' ? history.length - 1 : Math.max(0, Math.min(history.length - 1, cursor + step));
                            setCursor(next);
                        } : undefined}
                        onPointerMove={interactive ? event => {
                            if (event.pointerType === 'mouse') setHoverIndex(nearestIndex(event.clientX, event.currentTarget));
                        } : undefined}
                        onPointerLeave={interactive ? () => setHoverIndex(null) : undefined}
                        onClick={interactive ? event => {
                            const nearest = nearestIndex(event.clientX, event.currentTarget);
                            setHoverIndex(null);
                            setCursor(nearest);
                        } : undefined}
                    >
                        <defs>
                            <linearGradient id={ratingGradientId} gradientUnits="userSpaceOnUse" x1="0" x2={W} y1="0" y2="0">
                                {ratingStops.map(({ offset, tone }) => <stop key={`${offset}-${tone}`} offset={offset} stopColor={toneColorVar(tone)} />)}
                            </linearGradient>
                            <linearGradient id={areaGradientId} x1="0" x2="0" y1="0" y2="1">
                                <stop stopColor="var(--subtle)" stopOpacity="0.24" />
                                <stop offset="1" stopColor="var(--subtle)" stopOpacity="0.03" />
                            </linearGradient>
                        </defs>
                        <rect x="0" y="0" width={W} height={yFor(75)} fill="var(--up)" fillOpacity=".065" />
                        <rect x="0" y={yFor(25)} width={W} height={H - yFor(25)} fill="var(--down)" fillOpacity=".065" />
                        {chartLevels.map(val => (
                            <line
                                key={val}
                                x1={0}
                                x2={W}
                                y1={yFor(val)}
                                y2={yFor(val)}
                                stroke={val === 0 ? 'var(--line-strong)' : 'var(--line)'}
                                strokeWidth="1"
                                strokeDasharray={val === 0 ? undefined : '3 4'}
                            />
                        ))}
                        <path d={areaD} fill={`url(#${areaGradientId})`} />
                        <path d={lineD} fill="none" stroke={`url(#${ratingGradientId})`} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                        {interactive && <line x1={activeCoord.x} x2={activeCoord.x} y1={0} y2={H} stroke={activeColor} strokeDasharray="4 4" opacity="0.55" />}
                    </svg>

                    <span className={styles.v9FngZoneTop} aria-hidden="true">Extreme greed ≥75</span>
                    <span className={styles.v9FngZoneBottom} aria-hidden="true">Extreme fear &lt;25</span>

                    <span
                        className={styles.v9FngModalDot}
                        style={{
                            left: `${((activeCoord.x + 8) / (W + 16)) * 100}%`,
                            top: `${((activeCoord.y + 8) / (H + 16)) * 100}%`,
                            borderColor: activeColor,
                            boxShadow: `0 0 0 5px color-mix(in srgb, ${activeColor} 22%, transparent)`,
                        }}
                        aria-hidden="true"
                    />

                    {hoverIndex !== null && (
                        <div
                            className={styles.v9FngModalTooltip}
                            data-flip={activeCoord.x > W * 0.62 ? 'true' : 'false'}
                            style={{ left: `${((activeCoord.x + 8) / (W + 16)) * 100}%` }}
                            aria-hidden="true"
                        >
                            <b>{fullDate(active.date)}</b>
                            <span>{active.score.toFixed(0)} / 100 · {formatRating(active.rating)}</span>
                        </div>
                    )}
                </div>

                <div className={styles.v9FngModalAxis} aria-hidden="true">
                    {chartLevels.map(val => <span key={val}>{val}</span>)}
                </div>
            </div>

            <div className={styles.v9FngModalMonths} aria-hidden="true">
                {monthTicks.map((tick, index) => (
                    <span key={tick.label} data-position={index === 0 ? 'start' : index === monthTicks.length - 1 ? 'end' : 'middle'}
                        style={{ left: `${((tick.x + 8) / (W + 16)) * 100}%` }}>{tick.label}</span>
                ))}
            </div>
            <ul className={styles.v9FngLegend} aria-label="CNN rating colors">
                {ratingLegend.map(({ tone, label }) => (
                    <li key={tone}><i style={{ backgroundColor: toneColorVar(tone) }} aria-hidden="true" />{label}</li>
                ))}
            </ul>
        </div>
    );
}

export function V9FearGreedCard({ showDivergence = false }: { readonly showDivergence?: boolean }) {
    const [fngState, setFngState] = useState<FngState>({ status: 'loading' });
    const [modalOpen, setModalOpen] = useState(false);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        const controller = new AbortController();
        void (async () => {
            try {
                const res = await fetch('/api/signals/fear-greed', { signal: controller.signal });
                if (!res.ok) throw new Error('Request failed');
                const body = (await res.json()) as { success?: boolean; data?: FearGreedPayload };
                if (!controller.signal.aborted) {
                    setFngState({
                        status: 'ready',
                        payload: body?.data ?? { available: false, reason: 'CNN Fear & Greed feed is currently unavailable.' },
                    });
                }
            } catch {
                if (!controller.signal.aborted) {
                    setFngState({
                        status: 'ready',
                        payload: { available: false, reason: 'CNN Fear & Greed feed is currently unavailable.' },
                    });
                }
            }
        })();
        return () => controller.abort();
    }, []);

    function openModal() {
        setModalOpen(true);
        requestAnimationFrame(() => {
            if (!dialogRef.current?.open) dialogRef.current?.showModal();
        });
    }

    function closeModal() {
        dialogRef.current?.close();
        setModalOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
    }

    const fng = fngState.status === 'ready' ? fngState.payload : null;
    const tone = fng && fng.available ? toneForRating(fng.rating) : 'neutral';
    const history = fng && fng.available && Array.isArray(fng.history) ? fng.history : [];
    const hasHistory = history.length >= 2;
    const historyScores = history.map(point => point.score);
    const updatedDay = fng?.available && fng.updatedAt && Number.isFinite(Date.parse(fng.updatedAt)) ? fng.updatedAt.slice(0, 10) : null;

    return (
        <>
            <section className={`${styles.card} ${styles.v9FngCard} ${pulse.fearGreed}`} data-tone={tone} aria-label="CNN Fear & Greed" aria-busy={fngState.status === 'loading'}>
                <div className={styles.v9FngHead}>
                    <h2>CNN Fear &amp; Greed</h2>
                    <p className={styles.v9FngSub}>{hasHistory && '52 weeks · '}<MarketUnscored /></p>
                </div>

                {fngState.status === 'loading' ? (
                    <p className={`${styles.v9FngNote} ${pulse.trustNotice}`} data-state="loading" role="status">Loading CNN Fear &amp; Greed index…</p>
                ) : fng && fng.available ? (
                    <>
                        <div className={styles.v9FngScoreRow}>
                            <div role="img" aria-label={`CNN Fear and Greed score ${fng.score} out of 100`}>
                                <strong className={styles.v9FngScoreNum}>{fng.score}</strong>
                                <span className={styles.v9FngScoreDenom}> / 100</span>
                            </div>
                            <strong style={{ color: toneColorVar(tone) }}>{formatRating(fng.rating)}</strong>
                            {updatedDay ? <time dateTime={updatedDay}>{marketTimestampLabel(updatedDay)}</time> : <span>Reading date unavailable</span>}
                        </div>
                        {hasHistory ? <FearGreedHistoryChart history={history} /> : <p className={styles.v9FngNote}>52-week history is unavailable.</p>}

                        {(fng.previousClose !== null || fng.oneWeekAgo !== null || fng.oneMonthAgo !== null) && (
                            <dl className={`${styles.v9FngRefRow} ${pulse.evidenceWells}`}>
                                {fng.previousClose !== null && <div><dt>Prev</dt><dd>{fng.previousClose}</dd></div>}
                                {fng.oneWeekAgo !== null && <div><dt>1W ago</dt><dd>{fng.oneWeekAgo}</dd></div>}
                                {fng.oneMonthAgo !== null && <div><dt>1M ago</dt><dd>{fng.oneMonthAgo}</dd></div>}
                            </dl>
                        )}

                        <div className={styles.v9FngFooter}>
                            <span className={styles.v9FngSub}>External · <span>US context</span></span>
                            {hasHistory && <button ref={triggerRef} type="button" className={styles.textLink} onClick={openModal}>
                                See 1Y chart →
                            </button>}
                        </div>
                    </>
                ) : (
                    <p className={`${styles.v9FngNote} ${pulse.trustNotice}`} role="status">{fng?.reason ?? 'CNN Fear & Greed feed is currently unavailable.'}</p>
                )}
                {showDivergence && fngState.status === 'ready' && <V9MarketDivergence history={history} />}
            </section>

            <dialog
                ref={dialogRef}
                className={`${styles.v9FngModal} ${pulse.fearGreedModal}`}
                aria-labelledby="v9-fng-modal-title"
                onCancel={event => { event.preventDefault(); closeModal(); }}
                onClick={event => { if (event.target === event.currentTarget) closeModal(); }}
            >
                {modalOpen && fng && fng.available && hasHistory && (
                    <div className={styles.v9FngModalBody}>
                        <div className={styles.v9FngModalHead}>
                            <div>
                                <h2 id="v9-fng-modal-title">CNN Fear &amp; Greed · 1-year record</h2>
                                <p className={styles.v9FngSub}>US sentiment context · External history</p>
                            </div>
                            <ActionIconButton icon="close" label="Close Fear & Greed chart" className={styles.v9FngModalClose} onClick={closeModal} />
                        </div>

                        <FearGreedHistoryChart history={history} interactive />

                        <dl className={`${styles.v9FngModalStats} ${pulse.evidenceWells}`}>
                            <div>
                                <dt>Current</dt>
                                <dd>{fng.score} / 100 · {formatRating(fng.rating)}</dd>
                            </div>
                            <div>
                                <dt>Previous close</dt>
                                <dd>{fng.previousClose !== null ? `${fng.previousClose} / 100` : 'Unavailable'}</dd>
                            </div>
                            <div>
                                <dt>1 week ago</dt>
                                <dd>{fng.oneWeekAgo !== null ? `${fng.oneWeekAgo} / 100` : 'Unavailable'}</dd>
                            </div>
                            <div>
                                <dt>1 month ago</dt>
                                <dd>{fng.oneMonthAgo !== null ? `${fng.oneMonthAgo} / 100` : 'Unavailable'}</dd>
                            </div>
                            <div>
                                <dt>52W range</dt>
                                <dd>{Math.round(Math.min(...historyScores))}–{Math.round(Math.max(...historyScores))}</dd>
                            </div>
                        </dl>

                        <p className={styles.v9FngNote}>
                            CNN Fear &amp; Greed is shown for broader US sentiment context only and does not affect Signal’s composite score or recommendations.
                        </p>
                    </div>
                )}
            </dialog>
        </>
    );
}
