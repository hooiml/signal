import { pixelTools, dark, shade, wood, honey, light, cream, pine, mint, red } from "./artPixels";
export function drawOffice(context: CanvasRenderingContext2D, happy: boolean, game: 0 | 1 | 2, tick: number) {
    const { box, ellipse, frame, panel, dotStar, plant, cat } = pixelTools(context);
    const colors = [
        ['#89cdd9', '#ffdeb1', '#74a6b3', '#477482', '#fff0b0'],
        ['#87bfea', '#e6f4fa', '#718ab1', '#425986', '#fff5b7'],
        ['#988ebe', '#ffc18e', '#846e95', '#49476b', '#ffdc90']
    ][game], [sky, haze, far, near, sun] = colors;
    box(0, 0, 232, 130, sky);
    for (let i = 0; i < 8; i++) {
        context.globalAlpha = (i + 1) / 9;
        box(0, 22 + i * 7, 232, 7, haze);
    }
    context.globalAlpha = 1;
    ellipse(70, game === 2 ? 43 : 24, 13, 13, sun);
    for (let i = 0; i < 4; i++) {
        const x = (23 + i * 63 + Math.floor(tick / 4)) % 268 - 23, y = [23, 36, 14, 26][i];
        ellipse(x, y, 10, 3, cream);
        ellipse(x + 7, y - 4, 8, 6, cream);
        box(x - 13, y, 36, 4, cream);
    }
    for (let layer = 0; layer < 2; layer++)
        for (let i = 0; i < 16; i++) {
            const x = i * 17 - 8 + layer * 5, y = layer ? 55 + (i * 13) % 21 : 33 + (i * 7) % 26, c = layer ? near : far;
            box(x, y, 16, 96 - y, c);
            box(x + 3, y - 4, 9, 5, c);
            box(x + 8, y - 9, 1, 9, c);
            box(x + 12, y, 4, 96 - y, layer ? '#354c64' : '#597895');
            for (let j = 0; y + 4 + j * 6 < 90; j++)
                for (let k = 0; k < 2; k++)
                    box(x + 2 + k * 5, y + 3 + j * 6, 3, 3, (j + i + k) % 4 ? sky : sun);
        }
    // Wide windows and overhead blinds
    for (const x of [6, 50, 145, 219]) {
        frame(x, 0, 6, 90, '#32605e');
        box(x + 1, 0, 1, 90, '#72948b');
    }
    frame(-1, 84, 235, 6, wood);
    box(0, 85, 232, 2, light);
    for (let j = 0; j < 3; j++) {
        box(0, j * 4, 232, 4, shade);
        box(0, j * 4, 232, 2, '#dfa46a');
    }
    for (const x of [19, 213]) {
        box(x, 0, 1, 26, shade);
        box(x - 1, 24, 3, 5, wood);
    }
    // Wall clock
    ellipse(113, 23, 13, 13, dark);
    ellipse(113, 23, 11, 11, cream);
    for (let i = 0; i < 4; i++)
        box(113 + 9 * Math.sin(i * Math.PI / 2), 23 + 9 * Math.cos(i * Math.PI / 2), 2, 2, shade);
    box(113, game === 0 ? 23 : 15, 1, 9, dark);
    for (let i = 0; i < 7; i++)
        box(113 + [-i, 0, i][game], 23 + [-i * .25, -i, i * .6][game], 2, 2, dark);
    cat(happy, tick, false);
    // The desk overlaps the chair, with the paws resting on the desktop.
    frame(-2, 102, 237, 31, wood);
    box(0, 103, 232, 10, '#ebac69');
    box(0, 114, 232, 2, light);
    box(0, 117, 232, 3, shade);
    for (let i = 0; i < 8; i++) {
        box(i * 34, 121 + i % 4, 24, 1, '#a45535');
        box(i * 34 + 8, 127 - i % 3, 17, 1, '#d98647');
    }
    for (const x of [93, 131]) {
        ellipse(x, 102, 8, 6, dark);
        ellipse(x, 101, 7, 5, cream);
        box(x - 2, 103, 1, 3, '#ce8a5a');
        box(x + 2, 103, 1, 3, '#ce8a5a');
    }
    // Research terminal
    frame(39, 90, 11, 16, '#547384');
    panel(27, 104, 36, 5, '#889aad');
    panel(10, 43, 68, 53, '#5c7782');
    panel(12, 45, 64, 46, '#253e46');
    box(16, 49, 56, 2, '#406572');
    for (let j = 0; j < 3; j++)
        box(17 + j * 4, 49, 2, 2, [red, honey, mint][j]);
    for (let i = 0; i < 5; i++)
        box(16, 55 + i * 7, 56, 1, '#35585c');
    const bars = [65, 61, 62, 57, 66, 68, 65, 74, 70, 67, 58, 60, 56];
    for (let i = 0; i < 12; i++) {
        const a = bars[(i + game) % 12], b = bars[(i + game + 1) % 12], c = a > b ? '#70d4a4' : '#ff9473', x = 17 + i * 5;
        box(x + 1, Math.min(a, b) - 2, 1, Math.abs(b - a) + 5, c);
        box(x, Math.min(a, b), 3, Math.max(2, Math.abs(a - b)), c);
        const h = 2 + (i * 13) % 6;
        box(x, 87 - h, 3, h, '#5f9396');
    }
    box(65, 92, 6, 1, mint);
    // Bulletin board and clipped notes
    frame(155, 16, 61, 49, wood);
    frame(157, 18, 57, 45, '#d5995a', shade);
    for (let i = 0; i < 3; i++) {
        const x = 161 + i * 17, y = 23 + (i % 2) * 9;
        frame(x, y, 15, 22, [cream, '#ffd287', '#b5d9d0'][i], shade);
        box(x + 6, y - 1, 3, 3, red);
        for (let j = 0; j < 3; j++)
            box(x + 3, y + 5 + 4 * j, 9 - j, 1, '#87644d');
    }
    for (let j = 0; j < 4; j++) {
        const x = 169 + j % 2 * 3, y = 99 - j * 7;
        frame(x, y, 40, 8, [pine, red, '#38547a', honey][j]);
        box(x + 6, y + 2, 33, 4, cream);
        box(x + 11, y + 3, 25, 1, '#d4b998');
    }
    plant(187, 77);
    plant(222, 105);
    // A mug and a stack of notes
    ellipse(147, 97, 5, 5, dark);
    ellipse(147, 97, 3, 3, cream);
    panel(147, 89, 16, 17, '#ffbc5a');
    box(149, 90, 12, 2, cream);
    box(151, 96, 7, 4, red);
    for (let k = 0; k < 2; k++)
        for (let i = 0; i < 9; i++)
            box(151 + k * 6 + Math.round(Math.sin(i * .65 + tick * .26)), 86 - i, 2, 1, cream);
    frame(72, 105, 50, 8, cream);
    box(83, 109, 20, 1, wood);
    box(107, 107, 12, 2, pine);
    if (happy) {
        for (let i = 0; i < 18; i++)
            dotStar((i * 77) % 232, (i * 17 + tick * 2) % 102, i % 2 ? cream : light);
    }
}
