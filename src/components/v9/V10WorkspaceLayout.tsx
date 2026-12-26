'use client';

import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import settings from '@/components/shared/settings.module.css';
import styles from './v10-workspace-layout.module.css';

export const workspaceSections = {
    market: { label: 'Market Pulse', shortLabel: 'Market' },
    portfolio: { label: 'Portfolio', shortLabel: 'Portfolio' },
    discover: { label: 'Discover', shortLabel: 'Discover' },
    research: { label: 'Stock Research', shortLabel: 'Research' },
};

type Section = keyof typeof workspaceSections;
type Order = readonly Section[];
const widgets = { events: 'Next big events', checks: 'Cross-market checks' };
type Widget = keyof typeof widgets;
const widgetIds = Object.keys(widgets) as Widget[];
type Layouts = { active: 0 | 1; orders: [Order, Order]; hidden?: [Widget[], Widget[]] };
const defaultOrder = Object.keys(workspaceSections) as Section[];
const defaults: Layouts = { active: 0, orders: [defaultOrder, defaultOrder] };
const key = 'signal-v10-workspace-layouts-v1';
let tabChoice: Layouts | null = null;

function validOrder(value: unknown): value is Order {
    return Array.isArray(value) && value.length === defaultOrder.length && defaultOrder.every(id => value.includes(id));
}

function validHidden(value: unknown): value is Widget[] {
    return Array.isArray(value) && new Set(value).size === value.length && value.every(id => widgetIds.includes(id));
}

function parseLayouts(raw: string | null): Layouts {
    if (!raw || raw.length > 512) return defaults;
    try {
        const { active, orders, hidden } = JSON.parse(raw);
        if ((active === 0 || active === 1) && Array.isArray(orders) && orders.length === 2 &&
            validOrder(orders[0]) && validOrder(orders[1])) {
            const layouts: Layouts = { active, orders: [orders[0], orders[1]] };
            if (Array.isArray(hidden) && hidden.length === 2 && validHidden(hidden[0]) && validHidden(hidden[1])) {
                layouts.hidden = [hidden[0], hidden[1]];
            }
            return layouts;
        }
    } catch { /* Leave invalid storage untouched until the next explicit change. */ }
    return defaults;
}

function subscribe(notify: () => void) {
    function onStorage(event: StorageEvent) {
        if (event.key !== key && event.key !== null) return;
        try { if (event.storageArea !== window.localStorage) return; }
        catch { return; }
        tabChoice = null;
        notify();
    }
    window.addEventListener(key, notify);
    window.addEventListener('storage', onStorage);
    return () => {
        window.removeEventListener(key, notify);
        window.removeEventListener('storage', onStorage);
    };
}

function readLayouts() {
    if (tabChoice) return tabChoice;
    try { return window.localStorage.getItem(key); }
    catch { return null; }
}

function saveLayouts(next: Layouts) {
    try {
        const value = JSON.stringify(next);
        if (value === JSON.stringify(defaults)) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, value);
        tabChoice = null;
    } catch {
        tabChoice = next;
    }
    window.dispatchEvent(new Event(key));
}

const skip = () => () => {};
const empty = () => null;

function useLayouts(enabled: boolean) {
    const snapshot = useSyncExternalStore(enabled ? subscribe : skip, enabled ? readLayouts : empty, empty);
    const temporary = snapshot !== null && typeof snapshot === 'object';
    const layouts = useMemo(() => temporary ? snapshot : parseLayouts(snapshot), [snapshot, temporary]);
    return { layouts, order: layouts.orders[layouts.active], hidden: layouts.hidden?.[layouts.active] ?? [], temporary };
}

export function useWorkspaceOrder(enabled: boolean) {
    return useLayouts(enabled).order;
}

export function useHiddenMarketWidgets(enabled: boolean) {
    return useLayouts(enabled).hidden;
}

export function V10WorkspaceLayout() {
    const { layouts, order, hidden, temporary } = useLayouts(true);
    const { active, orders } = layouts;
    const movedButton = useRef<HTMLButtonElement | null>(null);
    useLayoutEffect(() => {
        movedButton.current?.focus();
        movedButton.current = null;
    }, [order]);

    function updateLayout(next: Order, hide = hidden) {
        const nextOrders: Layouts['orders'] = [...orders];
        const nextHidden: [Widget[], Widget[]] = layouts.hidden ? [...layouts.hidden] : [[], []];
        nextOrders[active] = next;
        nextHidden[active] = hide;
        saveLayouts({ active, orders: nextOrders, hidden: nextHidden.some(slot => slot.length) ? nextHidden : undefined });
    }

    return <section className={settings.section} aria-label="Workspace layout">
        <details className={styles.layout}>
            <summary>Workspace layout</summary>
            <p>Reorder navigation and choose which Market Pulse widgets to show. Each layout saves automatically in this browser.</p>
            <div className={settings.actions}>
                {([0, 1] as const).map(slot => <button type="button" key={slot} aria-pressed={active === slot}
                    className={active === slot ? settings.primary : undefined}
                    onClick={() => saveLayouts({ ...layouts, active: slot })}>Layout {slot + 1}</button>)}
            </div>
            <ol>
                {order.map((id, index) => <li key={id}>
                    <span>{workspaceSections[id].label}</span>
                    {([-1, 1] as const).map(step => {
                        const target = index + step;
                        const blocked = target < 0 || target >= order.length;
                        return <button type="button" key={step} aria-disabled={blocked}
                            aria-label={`Move ${workspaceSections[id].label} ${step < 0 ? 'up' : 'down'}`}
                            onClick={event => {
                                if (blocked) return;
                                const next = [...order];
                                [next[index], next[target]] = [next[target], next[index]];
                                movedButton.current = event.currentTarget;
                                updateLayout(next);
                            }}>
                            <span aria-hidden="true">{step < 0 ? '↑' : '↓'}</span>
                        </button>;
                    })}
                </li>)}
            </ol>
            <div role="group" aria-label="Market Pulse widgets">
                <h3>Market Pulse widgets</h3>
                {widgetIds.map(id => <label key={id} className={settings.check}>
                    <input type="checkbox" checked={!hidden.includes(id)}
                        onChange={event => updateLayout(order, event.target.checked
                            ? hidden.filter(item => item !== id) : [...hidden, id])} />
                    {widgets[id]}
                </label>)}
            </div>
            <div className={settings.actions}>
                <button type="button" onClick={() => updateLayout(order, [])}>Show all widgets</button>
                <button type="button" onClick={() => updateLayout(defaultOrder, [])}>Reset layout {active + 1}</button>
            </div>
            <span className={styles.announcement} role="status">
                Layout {active + 1}. {order.map(id => workspaceSections[id].label).join(', ')}
            </span>
            {temporary && <p role="alert">Layout applied in this tab. Your browser couldn’t save it for next time.</p>}
        </details>
    </section>;
}
