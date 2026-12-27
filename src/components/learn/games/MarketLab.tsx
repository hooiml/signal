import { PracticePanel } from './FoundationLab';
import { marketPractices } from './marketLabModels';

export function MarketLab({ topic }: { topic: string }) {
    const practice = Object.hasOwn(marketPractices, topic) ? marketPractices[topic as keyof typeof marketPractices] : undefined;
    return practice ? <PracticePanel key={topic} topic={topic} practice={practice} market /> : null;
}
