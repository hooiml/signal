import type { ReactNode } from 'react';
import styles from './v9-workspace.module.css';

export function V10DataNotice({ title, children, action, onAction, empty }: {
    title: string;
    children?: ReactNode;
    action?: string;
    onAction?: () => void;
    empty?: boolean;
}) {
    return <div className={styles.dataNotice} role={empty ? 'status' : 'alert'}>
        <div><strong>{title}</strong>{children && <p>{children}</p>}</div>
        {onAction && action && <button type="button" className={styles.ghostBtn} onClick={onAction}>{action}</button>}
    </div>;
}
