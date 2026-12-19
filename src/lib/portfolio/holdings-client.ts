'use client';

import { buildCanonicalPortfolioCsvTemplate, parsePortfolioHoldingsSnapshot } from './holdings';
import type { PortfolioHoldingsSnapshot } from '../types/portfolio-holdings';

export const PORTFOLIO_HOLDINGS_STORAGE_KEY = 'signal-portfolio-holdings-v1';
export const PORTFOLIO_HOLDINGS_CHANGE_EVENT = 'signal:portfolio-holdings-change';

export function downloadPortfolioTemplate() {
    const url = URL.createObjectURL(new Blob([buildCanonicalPortfolioCsvTemplate()], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'signal-portfolio-template.csv';
    anchor.click();
    URL.revokeObjectURL(url);
}

export type PortfolioHoldingsLoadResult =
    | { readonly status: 'empty'; readonly snapshot: null }
    | { readonly status: 'ready'; readonly snapshot: PortfolioHoldingsSnapshot; readonly previous?: PortfolioHoldingsSnapshot; readonly invalidPrevious?: boolean }
    | { readonly status: 'invalid' | 'unavailable'; readonly snapshot: null; readonly message: string };

export const readPortfolioHoldingsStorage = (): { readonly raw: string | null; readonly result: PortfolioHoldingsLoadResult } => {
    let stored: string | null;
    try {
        stored = window.localStorage.getItem(PORTFOLIO_HOLDINGS_STORAGE_KEY);
    } catch {
        return { raw: null, result: {
            status: 'unavailable',
            snapshot: null,
            message: 'Browser storage is unavailable. You can preview a CSV, but it cannot be saved in this browser.',
        } };
    }
    if (stored === null) return { raw: null, result: { status: 'empty', snapshot: null } };
    try {
        const data = JSON.parse(stored);
        const snapshot = parsePortfolioHoldingsSnapshot(data);
        // An older client ignores this optional field. A damaged baseline must never hide current holdings.
        if ('previous' in data) {
            try {
                const previous = parsePortfolioHoldingsSnapshot(data.previous);
                if (previous.updatedAt < snapshot.updatedAt) return { raw: stored, result: { status: 'ready', snapshot, previous } };
            } catch { /* Report a malformed baseline like an out-of-order import. */ }
            return { raw: stored, result: { status: 'ready', snapshot, invalidPrevious: true } };
        }
        return { raw: stored, result: { status: 'ready', snapshot } };
    } catch (error) {
        return { raw: stored, result: {
            status: 'invalid',
            snapshot: null,
            message: error instanceof Error
                ? `Saved portfolio data is invalid: ${error.message}`
                : 'Saved portfolio data is invalid.',
        } };
    }
};

export const loadPortfolioHoldingsSnapshot = (): PortfolioHoldingsLoadResult => readPortfolioHoldingsStorage().result;

export const savePortfolioHoldingsSnapshot = (snapshot: PortfolioHoldingsSnapshot, prior?: PortfolioHoldingsSnapshot | null): void => {
    const validated = parsePortfolioHoldingsSnapshot(snapshot);
    // One atomic write and one clear. Parsing strips any earlier history.
    const previous = prior && prior.updatedAt < validated.updatedAt ? parsePortfolioHoldingsSnapshot(prior) : undefined;
    try {
        window.localStorage.setItem(PORTFOLIO_HOLDINGS_STORAGE_KEY, JSON.stringify({ ...validated, previous }));
        window.dispatchEvent(new CustomEvent(PORTFOLIO_HOLDINGS_CHANGE_EVENT));
    } catch {
        throw new Error('Browser storage is unavailable. The portfolio snapshot was not saved.');
    }
};

export const clearPortfolioHoldingsSnapshot = (): void => {
    window.localStorage.removeItem(PORTFOLIO_HOLDINGS_STORAGE_KEY);
    window.dispatchEvent(new Event(PORTFOLIO_HOLDINGS_CHANGE_EVENT));
};
