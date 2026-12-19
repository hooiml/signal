import type { ComponentPropsWithRef } from 'react';
import styles from './action-icon-button.module.css';

const paths = {
    refresh: 'M20 11a8 8 0 0 0-15.5-2M4 5v4h4m-4 4a8 8 0 0 0 15.5 2m.5 4v-4h-4',
    close: 'm6 6 12 12M18 6 6 18',
    copy: 'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1ZM16 6V4a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1',
};

type ActionIconButtonProps = Omit<ComponentPropsWithRef<'button'>, 'children' | 'type' | 'aria-label'> & {
    readonly icon: keyof typeof paths;
    readonly label: string;
    readonly busy?: boolean;
};

export function ActionIconButton({ icon, label, busy, title = label, className = '', ...props }: ActionIconButtonProps) {
    return (
        <button {...props} type="button" className={`${styles.button} ${className}`} aria-label={label} title={title} aria-busy={busy || undefined}>
            <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                <path d={paths[icon]} />
            </svg>
        </button>
    );
}
