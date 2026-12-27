'use client';

import { createContext, useContext } from 'react';
import packs from '@/lib/learn/games/packs.json';
import styles from './links.module.css';

export const LaunchGame = createContext<(id: string) => void>(() => {});
export const groups = {
    'v0.1': 'Valuation', 'v0.2': 'Business', 'v0.3': 'Investing', 'v0.4': 'Trading',
    metrics: 'Market metrics', signal: 'Inside Signal',
};

export function PlayIcon() {
    return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.8a.9.9 0 0 1 1.4-.75l8 5.2a.9.9 0 0 1 0 1.5l-8 5.2A.9.9 0 0 1 4 13.2z" /></svg>;
}

export function GameLinks({ course, topic }: { course: keyof typeof groups; topic: string }) {
    const launch = useContext(LaunchGame);
    const pack = packs.find(item => item.course === course && item.topic === topic);
    if (!pack) return null;
    const extra = course === 'v0.1' && topic === 'pe' ? 'metrics-pe'
        : course === 'v0.4' && topic === 'momentum' ? 'metrics-rsi' : null;
    const metric = extra && packs.find(item => item.id === extra);
    const feature = course === 'v0.2' && ['cash-flow', 'statement-connections'].includes(topic) ? ['bakery', 'Friday at the Bakery']
        : course === 'v0.1' && ['growth', 'pe', 'expectations'].includes(topic) ? ['morning', 'Market Morning']
        : course === 'v0.3' && ['narrative-evidence', 'investment-thesis'].includes(topic) ? ['research', 'The Research Desk']
        : course === 'metrics' ? ['score', 'Inside the Score'] : null;
    return <div className={styles.links} data-testid="lesson-games">
        <span>Play a game</span>
        <button type="button" onClick={() => launch(pack.id)}><PlayIcon />{pack.title}</button>
        {metric && <button type="button" onClick={() => launch(metric.id)}><PlayIcon />{metric.title}</button>}
        {feature && <button type="button" onClick={() => launch(feature[0])}><PlayIcon />{feature[1]}</button>}
    </div>;
}
