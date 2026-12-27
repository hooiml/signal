type RangeControl = {
    readonly kind: 'range';
    readonly label: string;
    readonly min: number;
    readonly max: number;
    readonly step: number;
    readonly initial: number;
    readonly format: (value: number) => string;
};

type ChoiceControl = {
    readonly kind: 'choice';
    readonly label: string;
    readonly options: readonly string[];
    readonly initial: number;
};

export type PracticeControl = RangeControl | ChoiceControl;

export type PracticeReading = {
    readonly metrics?: readonly (readonly [label: string, value: string])[];
    readonly note?: string;
};

export type Practice = {
    readonly intro: string;
    readonly controls: readonly [PracticeControl, ...PracticeControl[]];
    readonly read: (values: readonly number[]) => PracticeReading;
    readonly reveal?: {
        readonly action: string;
        readonly retry: string;
        readonly preview?: (values: readonly number[]) => PracticeReading;
    };
};

const decimals = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export const number = (value: number) => decimals.format(value);
export const dollars = (value: number) => `${value < 0 ? '−' : ''}$${number(Math.abs(value))}`;
export const millions = (value: number) => `${dollars(value)}m`;
export const thousands = (value: number) => `${dollars(value)}k`;
export const percent = (value: number) => `${number(value)}%`;
export const multiple = (value: number | null) => value === null ? 'Unavailable' : `${number(value)}×`;
export const signed = (value: number) => `${value > 0 ? '+' : ''}${number(value)}`;

export const slider = (
    label: string,
    min: number,
    max: number,
    initial: number,
    format: RangeControl['format'] = number,
    step = 1,
): RangeControl => ({ kind: 'range', label, min, max, initial, format, step });

export const select = (label: string, options: readonly string[], initial = 0): ChoiceControl => ({
    kind: 'choice', label, options, initial,
});
