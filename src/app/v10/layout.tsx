'use client';

import { V10Context } from '@/components/v9/v9-navigation';
import type { ReactNode } from 'react';

export default function V10Layout({ children }: { children: ReactNode }) {
    return <V10Context.Provider value={true}>{children}</V10Context.Provider>;
}
