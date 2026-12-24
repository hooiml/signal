'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useCallback, useEffect, useId, useImperativeHandle, useRef, type Ref } from 'react';
import { useCharacterShortcuts } from './V9ShortcutPreference';
import type { V9View } from './v9-navigation';
import modal from '@/components/shared/settings.module.css';
import styles from './v9-workspace.module.css';
import guide from './v9-keyboard-shortcuts.module.css';

const destinations = [
    { key: 'm', view: 'market', label: 'Market Pulse' },
    { key: 'p', view: 'portfolio', label: 'Portfolio' },
    { key: 'd', view: 'discover', label: 'Discover' },
    { key: 'r', view: 'research', label: 'Stock Research' },
    { key: 'w', view: 'watchlist', label: 'Watchlist' },
    { key: 'l', view: 'learn', label: 'Learn & Glossary' },
] as const;

function ownsKeyboard(target: EventTarget) {
    return target instanceof Element && (
        (target instanceof HTMLElement && target.isContentEditable)
        || !!target.closest('input, textarea, select, [role="textbox"], [role="combobox"], [role="listbox"], [role="dialog"], [role="alertdialog"]')
    );
}

export function V9KeyboardShortcuts({ navigate, openRef }: {
    navigate: (view: V9View | 'watchlist') => void;
    openRef?: Ref<(source: Element | null) => void>;
}) {
    const enabled = useCharacterShortcuts();
    const dialog = useRef<HTMLDialogElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const opener = useRef<HTMLElement | null>(null);
    const title = useId();
    const show = useCallback((source: Element | null) => {
        if (!dialog.current || dialog.current.open) return;
        opener.current = source instanceof HTMLElement && source !== document.body ? source : trigger.current;
        dialog.current.showModal();
    }, []);
    useImperativeHandle(openRef, () => show, [show]);

    useEffect(() => {
        if (!enabled) return;
        let deadline = 0;
        const reset = () => { deadline = 0; };
        function onKeyDown(event: KeyboardEvent) {
            const pending = deadline > performance.now();
            reset();
            if (!pending && event.key !== 'g' && event.key !== '?') return;
            if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229
                || event.ctrlKey || event.metaKey || event.altKey || event.getModifierState('AltGraph')
                || (event.shiftKey && event.key !== '?')) return;
            if (event.composedPath().some(ownsKeyboard) || window.getSelection()?.isCollapsed === false
                || document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])')) return;

            if (event.key === '?') {
                event.preventDefault();
                show(document.activeElement);
            } else if (event.key === 'g') {
                event.preventDefault();
                deadline = performance.now() + 1500;
            } else if (pending) {
                const destination = destinations.find(item => item.key === event.key);
                if (destination) {
                    event.preventDefault();
                    navigate(destination.view);
                }
            }
        }
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('blur', reset);
        window.addEventListener('popstate', reset);
        document.addEventListener('focusin', reset);
        document.addEventListener('pointerdown', reset);
        document.addEventListener('visibilitychange', reset);
        document.addEventListener('compositionstart', reset);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('blur', reset);
            window.removeEventListener('popstate', reset);
            document.removeEventListener('focusin', reset);
            document.removeEventListener('pointerdown', reset);
            document.removeEventListener('visibilitychange', reset);
            document.removeEventListener('compositionstart', reset);
        };
    }, [enabled, navigate, show]);

    return <>
        <button type="button" ref={trigger} className={styles.themeToggle} aria-label="Keyboard shortcuts"
            aria-haspopup="dialog" title="Keyboard shortcuts" onClick={event => show(event.currentTarget)}>?</button>
        <dialog ref={dialog} className={`${modal.dialog} ${guide.dialog}`} aria-labelledby={title} onClose={() => {
            const target = opener.current?.isConnected ? opener.current : trigger.current;
            target?.focus({ preventScroll: true });
        }}>
            <div className={modal.heading}>
                <h2 id={title}>Keyboard shortcuts</h2>
                <ActionIconButton icon="close" label="Close" title="Close keyboard shortcuts" onClick={() => dialog.current?.close()} />
            </div>
            <dl className={guide.list}>
                <div><dt>Search stocks or pages</dt><dd><kbd>Ctrl</kbd> or <kbd>Cmd</kbd> + <kbd>K</kbd></dd></div>
            </dl>
            <h3 className={guide.subheading}>Navigation and help</h3>
            <p>{enabled ? <>Press <kbd>g</kbd>, then the second key.</> : 'To use these shortcuts, turn on character shortcuts in Settings.'}</p>
            <dl className={guide.list}>
                {destinations.map(item => <div key={item.key}>
                    <dt>{item.label}</dt><dd><kbd>g</kbd> then <kbd>{item.key}</kbd></dd>
                </div>)}
                <div><dt>Open this guide</dt><dd><kbd>?</kbd></dd></div>
            </dl>
        </dialog>
    </>;
}
