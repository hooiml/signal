'use client';

import { useEffect, useRef, useState } from 'react';
import type { DiscoveryFilterState } from '@/lib/research/discover-v9';
import { readScanFilters, writeScanFilters, type ScanList, type ScanParams } from './discover-scan-navigation';

export function useDiscoverScanList(list: ScanList, params: ScanParams | undefined, sectors: readonly string[], focusOnReturn: boolean) {
    const requested = readScanFilters(params, list);
    // A newer scan may no longer contain a sector from the originating scan.
    const filters = sectors.includes(requested.sector) ? requested : { ...requested, sector: 'all' };
    const [localContenders, setLocalContenders] = useState(false);
    const showContenders = params ? params.get('contenders') === '1' : localContenders;
    const selected = params?.get('scanRow');
    const selectedRef = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (focusOnReturn && selected) {
            const target = selectedRef.current ?? document.getElementById(`discover-tab-${list}`);
            target?.focus();
        }
    }, [focusOnReturn, list, selected]);

    function setFilters(next: DiscoveryFilterState) {
        const url = new URL(window.location.href);
        writeScanFilters(url.searchParams, list, next);
        url.searchParams.delete('scanRow');
        window.history.replaceState(null, '', url);
    }

    function toggleContenders() {
        if (!params) {
            setLocalContenders(value => !value);
            return;
        }
        const url = new URL(window.location.href);
        if (showContenders) url.searchParams.delete('contenders');
        else url.searchParams.set('contenders', '1');
        url.searchParams.delete('scanRow');
        window.history.replaceState(null, '', url);
    }

    return { filters, setFilters, showContenders, toggleContenders, selected, selectedRef };
}
