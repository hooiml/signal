export const discoveryUniverse = [
    'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'AVGO', 'TSLA', 'JPM', 'V',
    'MA', 'UNH', 'XOM', 'COST', 'HD', 'NFLX', 'AMD', 'CRM', 'ORCL', 'ADBE',
    'QCOM', 'TXN', 'AMAT', 'LRCX', 'MU', 'SNDK', 'WDC', 'KLAC', 'PANW', 'CRWD',
    'NOW', 'PLTR', 'UBER', 'INTC', 'IBM', 'GE', 'CAT', 'GS', 'BAC', 'WMT',
    'MCD', 'NKE', 'SBUX', 'PG', 'KO', 'PEP', 'TGT', 'LOW', 'JNJ', 'ABBV',
    'LLY', 'MRK', 'TMO', 'ISRG', 'WFC', 'MS', 'SCHW', 'C', 'CVX', 'COP',
    'SLB', 'RTX', 'HON', 'DE', 'UPS', 'DOW', 'FCX', 'NEE', 'DUK', 'PLD',
    'AMT', 'EQIX', 'DIS', 'TMUS',
] as const;

export type DiscoverySymbol = typeof discoveryUniverse[number];
