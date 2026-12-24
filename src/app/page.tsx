import { redirect } from 'next/navigation';
import { defaultWorkspacePath } from '@/lib/legacy-routes';

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) {
        for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
    }
    redirect(`${defaultWorkspacePath}${query.size ? `?${query}` : ''}`);
}
