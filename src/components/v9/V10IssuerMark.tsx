import type { ReactNode } from 'react';
import styles from './issuer-mark.module.css';

export const listingMarks: Record<string, ReactNode> = {
    AAPL:<svg viewBox="0 0 24 24" fill="#16191d"><path d="M17.4 12.7c0-2 1-3.5 2.9-4.6-1.2-1.7-2.9-2.6-5-2.4-1.3.1-2.7 1-3.5 1-1 0-2.2-1-3.8-.9C5 6 2.5 8.5 2.6 12.5c0 4.6 3.4 10.2 5.8 10.2 1.3 0 2.1-.9 3.8-.9 1.9 0 2.4.9 3.9.9 1.8 0 4.1-3.4 5-6-2.3-.9-3.7-2.4-3.7-4zM16.4.5c-2.5.3-4.8 2.5-4.7 5 2.7 0 4.9-2.5 4.7-5z"/></svg>,
    MSFT:<svg viewBox="0 0 21 21"><path fill="#ed5630" d="M0 0h10v10H0z"/><path fill="#80b91b" d="M11 0h10v10H11z"/><path fill="#06a5ef" d="M0 11h10v10H0z"/><path fill="#fbbc09" d="M11 11h10v10H11z"/></svg>,
    'CSPX.L': 'iS','VWRA.L': 'V',VOO: 'V',
    NET:<svg viewBox="0 0 26 18"><path fill="#ed7822" d="M0 15h25a6 6 0 0 0-6-6A7.1 7.1 0 0 0 5 9a4 4 0 0 0-4 4Z"/><path d="M2 12h16m-6-3 6 3-5 3" stroke="white" fill="none"/></svg>,
    NVDA:<svg viewBox="0 0 25 20"><path fill="#68a40c" d="M9 1h16v18H9V1ZM0 10Q4 4 9 4v2q-4 0-6 4 3 4 6 4v2q-5 0-9-6Z"/><path fill="none" stroke="white" strokeWidth="1.9" d="M9 5q8-1 13 5-6 7-13 5m0-7q5-1 8 2-4 4-8 2"/></svg>
};

export function V10IssuerMark({ symbol, size = 28 }: { symbol: string; size?: number }) {
    const mark = Object.hasOwn(listingMarks, symbol) ? listingMarks[symbol] : symbol.slice(0, 2);
    return <span className={styles.issuer} aria-hidden="true" style={{ width: size, height: size, fontSize: Math.max(10, size * .36) }}>{mark}</span>;
}
