import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdvancedResearchDashboard } from '@/components/v6/ResearchDashboardV6';
import { ResearchLoadingV6 } from '@/components/v6/ThemeProviderV6';

export const metadata: Metadata = {
    title: 'Research | Signal',
    description: 'A focused investment research notebook for thesis, decision memory, and valuation review.',
};

export default function ResearchPage() {
    // The shared route boundary sends ordinary reading to V8 before rendering.
    // Advanced jobs remain owned by this controller until their explicit migration.
    return <Suspense fallback={<ResearchLoadingV6 />}><AdvancedResearchDashboard /></Suspense>;
}
