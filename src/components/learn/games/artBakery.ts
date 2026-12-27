import { pixelTools, dark, shade, wood, honey, light, cream, white, sage, pine, mint, red } from "./artPixels";
export function drawBakery(context: CanvasRenderingContext2D, happy: boolean, step: number, tick: number) {
    const { box, ellipse, frame, panel, dotStar, plant, cat } = pixelTools(context);
    function loaf(x: number, y: number, size = 10) {
        ellipse(x, y, size, 5, dark);
        ellipse(x, y - 1, size - 1, 4, wood);
        ellipse(x, y - 2, size - 2, 3, honey);
        for (let i = -size + 4; i < size - 2; i += 5) {
            box(x + i, y - 4, 2, 2, light);
            box(x + i - 1, y - 2, 2, 1, '#df8043');
        }
        box(x - size + 3, y + 2, size * 2 - 6, 1, '#a3522b');
    }
    function baguette(x: number, y: number, slope: number) {
        for (let i = 0; i < 23; i++) {
            const a = x + Math.round(i * slope), w = i === 22 ? 1 : i === 21 ? 2 : 3;
            box(a - w, y - i, w * 2 + 1, 1, dark);
            if (i < 22)
                box(a - w + 1, y - i, w * 2 - 1, 1, honey);
            if (i < 21)
                box(a - 2, y - i, i % 5 < 2 ? 3 : 1, 1, light);
        }
    }
    const evening = step >= 4;
    box(0, 0, 232, 130, '#ecc68a');
    // Golden tile wall and an open window onto the village.
    for (let i = 0; i < 10; i++) {
        box(0, i * 10, 232, 1, '#d9a56e');
        for (let j = 0; j < 13; j++)
            box(j * 21 + (i % 2) * 10, i * 10, 1, 10, '#dfae71');
    }
    frame(4, 6, 70, 84, wood);
    frame(8, 8, 62, 77, evening ? '#ef9680' : step === 3 ? '#ffcf87' : '#92d5dd');
    for (const i of [0, 27, 49]) {
        const x = 10 + (i + Math.floor(tick * .2)) % 40;
        const y = 24 + i % 26;
        ellipse(x + 6, y, 6, 3, cream);
        ellipse(x + 12, y - 2, 5, 4, cream);
        box(x, y, 18, 3, cream);
    }
    ellipse(50, 35, 7, 7, evening ? '#ffdb93' : '#fff5aa');
    for (let x = 9; x < 69; x += 15) {
        const y = 55 + (x % 12);
        box(x, y, 14, 22, cream);
        box(x, y, 14, 3, red);
        for (let j = 0; j < 5; j++)
            box(x + j, y - 1 - j, 14 - j * 2, 1, '#cf6941');
        for (let k = 0; k < 2; k++)
            box(x + 2 + 6 * k, y + 5, 3, 6, '#528485');
    }
    for (let x = 11; x < 68; x += 8) {
        ellipse(x, 77 - x % 7, 6, 6, sage);
        ellipse(x, 75 - x % 7, 6, 4, '#9ec865');
    }
    frame(35, 11, 5, 74, wood);
    frame(7, 45, 64, 5, wood);
    frame(1, 82, 76, 6, honey);
    box(2, 83, 74, 1, light);
    // Shelves of loaves and jars
    frame(153, 11, 80, 84, shade);
    box(156, 13, 74, 78, '#9e5333');
    for (let x = 159; x < 231; x += 12)
        box(x, 15, 1, 78, '#844126');
    for (const [x, w, c] of [[161, 11, '#e8b361'], [176, 13, '#f0e7b6'], [194, 10, '#d67749'], [210, 13, '#9ac098']] as const) {
        panel(x, 27, w, 15, c);
        frame(x, 25, w, 4, '#663d2a');
        box(x + 2, 31, 2, 6, white);
        box(x + 4, 34, w - 5, 4, cream);
    }
    for (const y of [41, 64, 87]) {
        if (y > 42)
            for (let x = 167; x < 232; x += 23) {
                loaf(x, y - 6, 10);
                if (y === 87)
                    loaf(x + 3, y - 13, 8);
            }
        frame(150, y, 83, 6, wood);
        box(151, y + 1, 81, 2, light);
        box(155, y + 6, 77, 2, '#773b2d');
    }
    plant(21, 81);
    // Striped canvas valance
    for (let i = 0; i < 15; i++) {
        const x = i * 16 - 4, c = i % 2 ? '#fff0c9' : '#e66846';
        box(x, 0, 16, 10, c);
        for (let j = 0; j < 4; j++) {
            const cut = [0, 1, 2, 4][j];
            box(x + cut, 10 + j, 16 - 2 * cut, 3, shade);
            box(x + cut, 9 + j, 16 - 2 * cut, 2, i % 2 ? '#f3d49b' : '#c64834');
        }
        box(x + 1, 0, 2, 9, i % 2 ? '#fff9db' : '#f78159');
    }
    for (const [x, y] of [[69, 29], [148, 23]]) {
        box(x - 1, 0, 2, y, dark);
        ellipse(x, y + 7, 5, 5, '#fff4a5');
        ellipse(x, y + 7, 3, 4, white);
        frame(x - 3, y - 5, 7, 6, dark);
        for (let j = 0; j < 8; j++) {
            box(x - 4 - j, y + j, 9 + j * 2, 2, dark);
            box(x - 2 - j, y + j, 5 + j * 2, 1, '#326452');
        }
        box(x - 10, y + 8, 21, 1, honey);
    }
    cat(happy, tick, true);
    // The counter
    frame(-1, 103, 234, 28, '#b76037');
    for (let x = 1; x < 232; x += 18) {
        box(x, 110, 1, 21, '#88402a');
        box(x + 2, 110, 2, 21, '#d27b41');
    }
    frame(-1, 102, 234, 10, honey);
    box(0, 103, 232, 2, light);
    box(0, 109, 232, 2, shade);
    box(0, 112, 232, 3, '#8e442b');
    // Basket, loaves, paws and till
    for (const [x, s] of [[14, -.4], [20, -.12], [27, .12], [33, .38]])
        baguette(x, 94, s);
    panel(5, 89, 37, 18, wood);
    for (let j = 0; j < 3; j++)
        for (let x = 8; x < 37; x += 8)
            box(x + j % 2 * 3, 92 + j * 5, 5, 3, honey);
    frame(3, 88, 41, 5, honey);
    box(5, 89, 37, 1, light);
    frame(44, 103, 43, 5, shade);
    loaf(56, 98, 11);
    loaf(75, 99, 11);
    for (const x of [94, 130]) {
        ellipse(x, 102, 8, 6, dark);
        ellipse(x, 101, 7, 5, cream);
        box(x - 2, 103, 1, 3, '#ce8a5a');
        box(x + 2, 103, 1, 3, '#ce8a5a');
    }
    // Mug with steam
    ellipse(149, 97, 5, 5, dark);
    ellipse(149, 97, 3, 3, cream);
    panel(149, 89, 16, 17, red);
    box(151, 90, 12, 2, cream);
    box(153, 96, 7, 4, cream);
    for (let k = 0; k < 2; k++)
        for (let i = 0; i < 9; i++)
            box(153 + k * 6 + Math.round(Math.sin(i * .65 + tick * .26)), 86 - i, 2, 1, cream);
    panel(173, 78, 43, 29, pine);
    panel(177, 72, 31, 15, '#40836d');
    frame(181, 75, 23, 8, '#263d35');
    for (let i = 0; i < 3; i++)
        frame(186 + i * 6, 76, 4, 6, '#263d35', mint);
    panel(169, 88, 50, 14, '#72ab87');
    for (let j = 0; j < 2; j++)
        for (let i = 0; i < 6; i++)
            frame(173 + i * 7, 90 + j * 5, 6, 5, i === 5 ? '#e99a61' : cream);
    frame(168, 102, 52, 6, '#356558');
    box(187, 103, 14, 2, light);
    plant(228, 105);
    for (let i = 0; i < 3; i++)
        if (happy || tick % 30 < 9)
            dotStar([48, 80, 147][i], [61, 41, 55][i], white);
    if (happy)
        for (let i = 0; i < 24; i++) {
            const x = (17 + i * 47) % 232, y = (i * 19 + tick * 2) % 115;
            if (x < 79 || x > 145 || y < 29)
                box(x, y, 2, 3, [light, cream, '#ff8550', mint][i % 4]);
        }
}
