'use client';

import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import type { PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import type { PortfolioImportedHolding } from '@/lib/types/portfolio-holdings';
import styles from './v10-portfolio.module.css';

export type HoldingDetailsMode = 'details' | 'match' | 'edit';
export type SaveHolding = (holding: PortfolioImportedHolding, quantity: string, averageCost: string) => void;
export type MatchHolding = (holding: PortfolioImportedHolding) => Promise<{ ok: boolean; error?: string }>;

export function V10HoldingDetails({ dialog, row, initialMode, evidence, onSave, onMatch, onOpen, onClose, onDone }: {
    readonly dialog: RefObject<HTMLDialogElement | null>;
    readonly row: PortfolioReconciledHolding;
    readonly initialMode: HoldingDetailsMode;
    readonly evidence: ReactNode;
    readonly onSave?: SaveHolding;
    readonly onMatch?: MatchHolding;
    readonly onOpen: () => void;
    readonly onClose: () => void;
    readonly onDone: (message: string) => void;
}) {
    const { holding } = row;
    const [mode, setMode] = useState<HoldingDetailsMode>(initialMode);
    const [quantity, setQuantity] = useState(String(holding.quantity));
    const [averageCost, setAverageCost] = useState(String(holding.averageCost));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        if (dialog.current && !dialog.current.open) dialog.current.showModal();
    }, [dialog]);
    const title = mode === 'match' ? 'Match listing for quotes' : mode === 'edit' ? 'Edit holding' : 'Position details';
    const switchMode = (next: typeof mode) => { setMode(next); setError(''); };
    return <dialog ref={dialog} className={styles.sheet} aria-labelledby="v10-position-dialog-title" onClose={onClose}
        onClick={event => { if (event.target === event.currentTarget && !busy) event.currentTarget.close(); }}
        onCancel={event => { if (busy) event.preventDefault(); }}>
        <div className={styles.sheetBody}>
            <header><h2 id="v10-position-dialog-title">{title}</h2>
                <button type="button" onClick={() => dialog.current?.close()} disabled={busy}>Close</button></header>
            <p><strong>{holding.symbol} ({holding.market})</strong> · {holding.currency}</p>
            <p className={styles.sheetAccount}>{holding.accountLabel}</p>
            {mode === 'edit' ? <form onSubmit={event => {
                event.preventDefault();
                if (!onSave) return;
                try {
                    onSave(holding, quantity, averageCost);
                    onDone(`${holding.symbol} in ${holding.accountLabel} was updated.`);
                } catch (cause) {
                    setError(cause instanceof Error ? cause.message : 'This holding could not be saved.');
                }
            }}>
                <p>Correct this position in the current import. The import date and previous snapshot stay the same.</p>
                <label>Shares<input type="number" min="0" step="any" value={quantity} required onChange={event => setQuantity(event.target.value)} /></label>
                <label>Average cost ({holding.currency})<input type="number" min="0" step="any" value={averageCost} required
                    onChange={event => setAverageCost(event.target.value)} /></label>
                <div className={styles.sheetActions}>
                    <button type="submit" data-primary>Save holding</button>
                    <button type="button" onClick={() => switchMode('details')}>Back to details</button>
                </div>
            </form> : mode === 'match' ? <>
                <p>Add this exact listing to your Watchlist to look up its quote. Portfolio pricing requires a quote in {holding.currency}.</p>
                <div className={styles.sheetActions}>
                    <button type="button" data-primary disabled={busy || !onMatch} onClick={async () => {
                        if (!onMatch || busy) return;
                        setBusy(true); setError('');
                        try {
                            const result = await onMatch(holding);
                            if (result.ok) onDone(`${holding.symbol} (${holding.market}) was added to Watchlist for quote lookup.`);
                            else setError(result.error ?? 'The listing could not be saved.');
                        } catch (cause) {
                            setError(cause instanceof Error ? cause.message : 'The listing could not be saved.');
                        } finally {
                            setBusy(false);
                        }
                    }}>{busy ? 'Saving…' : 'Add to Watchlist'}</button>
                    <button type="button" onClick={onOpen} disabled={busy}>Open research</button>
                </div>
            </> : <>
                <dl className={styles.sheetFacts}>
                    <div><dt>Shares</dt><dd>{holding.quantity.toLocaleString(undefined, { maximumSignificantDigits: 16 })}</dd></div>
                    <div><dt>Average cost</dt><dd>{holding.currency} {holding.averageCost.toLocaleString(undefined, { maximumFractionDigits: 8 })}</dd></div>
                    <div><dt>Quote evidence</dt><dd>{evidence}</dd></div>
                    <div><dt>Source</dt><dd>{holding.provenanceLabel}</dd></div>
                </dl>
                <div className={styles.sheetActions}>
                    {onSave && <button type="button" onClick={() => switchMode('edit')}>Edit holding</button>}
                    {onMatch && row.unpricedReason === 'unmatched-listing' && <button type="button" onClick={() => switchMode('match')}>Match quote</button>}
                    <button type="button" onClick={onOpen}>Open research</button>
                </div>
                {!onSave && <p>Device holdings can be edited in the guest workspace.</p>}
            </>}
            {error && <p role="alert">{error}</p>}
        </div>
    </dialog>;
}
