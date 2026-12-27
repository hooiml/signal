// Pixel coordinates and palette from the original Learn game prototypes.
export const dark = '#492e2a';
export const shade = '#79412d';
export const wood = '#bd693a';
export const honey = '#eea44e';
export const light = '#ffdb86';
export const cream = '#fff4d5';
export const white = '#fffcef';
export const sage = '#568362';
export const pine = '#25584c';
export const mint = '#abd493';
export const red = '#c55639';

export function pixelTools(context: CanvasRenderingContext2D) {
    function box(x: number, y: number, w: number, h: number, color: string) {
        context.fillStyle = color;
        context.fillRect(Math.round(x), Math.round(y), w, h);
    }
    function ellipse(x: number, y: number, rx: number, ry: number, c: string) {
        for (let i = -ry; i <= ry; i++) {
            const span = Math.round(rx * Math.sqrt(1 - i * i / (ry + .28) ** 2));
            box(x - span, y + i, span * 2 + 1, 1, c);
        }
    }
    function frame(x: number, y: number, w: number, h: number, color: string, edge = dark) {
        box(x, y, w, h, edge);
        box(x + 1, y + 1, w - 2, h - 2, color);
    }
    function panel(x: number, y: number, w: number, h: number, c: string, edge = dark) {
        box(x + 2, y, w - 4, h, edge);
        box(x, y + 2, w, h - 4, edge);
        box(x + 1, y + 1, w - 2, h - 2, edge);
        box(x + 2, y + 1, w - 4, h - 2, c);
        box(x + 1, y + 2, w - 2, h - 4, c);
    }
    function dotStar(x: number, y: number, color: string) {
        box(x - 2, y, 5, 1, color);
        box(x, y - 2, 1, 5, color);
    }
    function plant(x: number, y: number) {
        for (let j = -2; j <= 2; j++) {
            for (let k = 0; k < 7; k++) {
                const a = x + Math.round(j * k * .75), b = y - 10 - k + Math.abs(j) * 2;
                box(a - 2, b, 5, 4, pine);
                box(a - 1, b, 3, 3, j % 2 ? sage : '#81ad57');
                box(a, b, 1, 1, mint);
            }
        }
        panel(x - 6, y - 8, 13, 10, red);
        frame(x - 7, y - 9, 15, 4, '#ea8852');
        box(x - 4, y - 5, 2, 5, '#f1a35b');
    }
    function cat(happy: boolean, tick: number, bakery: boolean) {
        const orange = '#eb8942', ginger = '#d96d36', fur = '#fff2ce', blush = '#f49773';
        // Dress the cat for the counter or the research desk.
        ellipse(112, 104, 31, 20, dark);
        ellipse(112, 104, 29, 18, fur);
        if (bakery) {
            frame(92, 89, 41, 21, pine);
            box(94, 91, 36, 18, '#588e74');
            box(100, 96, 24, 11, '#add6a7');
        }
        else {
            frame(92, 89, 41, 21, '#3c6373');
            box(100, 90, 24, 16, white);
        }
        // Ears
        for (let i = 0; i < 26; i++)
            for (const side of [-1, 1]) {
                const x = 112 + side * (23 - Math.floor(i * .24));
                const w = Math.floor(i * .59);
                box(x - w, 41 + i, w * 2 + 1, 1, dark);
                if (i > 3)
                    box(x - w + 2, 41 + i, w * 2 - 3, 1, orange);
                if (i > 9 && i < 21)
                    box(x - w + 5, 41 + i, Math.max(1, w * 2 - 10), 1, blush);
            }
        ellipse(112, 70, 32, 24, dark);
        ellipse(112, 70, 30, 22, orange);
        ellipse(112, 76, 29, 16, fur);
        ellipse(112, 69, 9, 17, fur);
        for (const x of [89, 131]) {
            box(x, 58, 5, 2, ginger);
            box(x - 1, 62, 6, 2, ginger);
        }
        if (bakery) {
            // Toque
            panel(91, 36, 43, 17, '#efd9b9');
            panel(92, 36, 41, 15, white, '#a05e3e');
            for (const [x, y, r] of [[94, 34, 11], [108, 28, 14], [124, 30, 12], [132, 36, 10]]) {
                ellipse(x, y, r, r - 1, dark);
            }
            for (const [x, y, r] of [[94, 34, 11], [108, 28, 14], [124, 30, 12], [132, 36, 10]]) {
                ellipse(x, y, r - 2, r - 3, '#edd5b3');
                ellipse(x, y - 2, r - 2, r - 4, white);
            }
            box(93, 35, 38, 9, white);
            box(93, 45, 38, 2, '#e8c8a1');
            box(102, 40, 2, 5, '#efddba');
            box(122, 38, 2, 7, '#efddba');
        }
        // Eyes, cheeks and whiskers
        for (const s of [-1, 1]) {
            const x = 112 + 13 * s;
            if (happy || tick % 42 > 39) {
                box(x - 3, 68, 7, 2, dark);
                box(x - 2, 67, 5, 1, dark);
                if (happy) {
                    box(x - 4, 69, 2, 2, dark);
                    box(x + 3, 69, 2, 2, dark);
                }
            }
            else {
                ellipse(x, 68, 3, 4, dark);
                box(x - 1, 65, 2, 2, white);
            }
            ellipse(112 + s * 20, 74, 5, 2, blush);
            for (let j = 0; j < 2; j++) {
                box(109 + s * 31, 73 + j * 5, 7, 1, dark);
                box(109 + s * 36, 72 + j * 7, 5, 1, dark);
            }
        }
        box(110, 72, 5, 2, dark);
        box(111, 74, 3, 1, dark);
        box(112, 75, 1, 2, dark);
        for (const i of [-1, 1]) {
            box(110 + i * 3, 77, 5, 1, dark);
            box(112 + i * 5, 75, 1, 2, dark);
        }
        if (happy) {
            box(109, 78, 7, 3, dark);
            box(110, 79, 5, 2, blush);
        }
        if (bakery) {
            for (const x of [104, 119])
                ellipse(x, 93, 7, 4, '#a14434');
            ellipse(112, 93, 4, 3, red);
        }
        else {
            // Glasses, collar and tie
            for (const x of [99, 125]) {
                for (let k = 0; k < 2; k++)
                    for (let a = 0; a < 52; a++) {
                        const angle = a * Math.PI / 26;
                        box(x + (9 + k) * Math.cos(angle), 68 + (8 + k) * Math.sin(angle), 1, 1, '#293d42');
                    }
                box(x - 6, 63, 2, 2, white);
            }
            box(109, 67, 7, 2, '#293d42');
            box(82, 65, 8, 2, '#293d42');
            box(135, 65, 8, 2, '#293d42');
            frame(108, 93, 9, 5, '#b7433b');
            frame(109, 98, 7, 8, '#d55540');
        }
    }
    return { box, ellipse, frame, panel, dotStar, plant, cat };
}
export function drawBakeryToken(context: CanvasRenderingContext2D, type: 'cash' | 'profit' | 'debt') {
    const { box, ellipse, frame } = pixelTools(context);
    if (type === 'cash') {
        frame(1, 5, 14, 10, '#5a9167');
        frame(1, 3, 14, 10, '#a7d879');
        frame(3, 5, 10, 6, '#77b77e', pine);
        ellipse(8, 8, 2, 3, pine);
        box(7, 7, 2, 2, light);
    }
    else if (type === 'debt') {
        for (let i = 0; i < 5; i++)
            box(7 - i, 1 + i, 2 + i * 2, 1, '#493d6c');
        frame(1, 5, 14, 3, '#c2ace3', '#493d6c');
        for (let x = 2; x < 14; x += 5)
            frame(x, 7, 3, 7, '#d6c7fd', '#493d6c');
        frame(1, 13, 14, 3, '#bca7e2', '#493d6c');
    }
    else {
        ellipse(8, 8, 7, 7, dark);
        ellipse(8, 8, 6, 6, honey);
        ellipse(8, 7, 5, 5, light);
        box(7, 3, 2, 10, '#b96529');
        box(5, 5, 6, 1, shade);
        box(5, 6, 2, 2, shade);
        box(5, 8, 6, 1, shade);
        box(9, 9, 2, 2, shade);
        box(5, 11, 6, 1, shade);
    }
}
