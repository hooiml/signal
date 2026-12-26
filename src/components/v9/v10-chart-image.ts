// Keep a phone plot legible when shared and bound canvas memory on wide displays.
export function chartImageSize(width: number, height: number) {
    const scale = Math.min(Math.max(2, 1600 / width), 4096 / width, 4096 / height);
    return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

function snapshotPlot(svg: SVGSVGElement, width: number, height: number) {
    const copy = svg.cloneNode(true) as SVGSVGElement;
    copy.setAttribute('width', String(width));
    copy.setAttribute('height', String(height));
    // The image decoder has no access to the workspace stylesheet or theme.
    const originals = svg.querySelectorAll('*');
    copy.querySelectorAll('*').forEach((node, index) => {
        const style = getComputedStyle(originals[index]);
        for (const property of ['fill', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stop-color', 'font-size', 'font-weight']) {
            if (property === 'fill' && node.getAttribute('fill')?.startsWith('url(#')) continue;
            node.setAttribute(property, style.getPropertyValue(property));
        }
    });
    copy.querySelectorAll('[data-chart-private]').forEach(node => node.remove());
    copy.setAttribute('font-family', 'sans-serif');
    return new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml;charset=utf-8' });
}

export async function downloadChartImage(svg: SVGSVGElement, symbol: string, heading: string, dates: string) {
    const { width, height } = svg.viewBox.baseVal;
    const peers = svg.querySelectorAll<SVGPathElement>('[data-chart-peer]');
    const top = peers.length ? 80 : 56;
    const size = chartImageSize(width + 32, height + top + 20);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    const theme = getComputedStyle(svg);
    context.scale(size.width / (width + 32), size.height / (height + top + 20));
    context.fillStyle = theme.getPropertyValue('--surface').trim() || 'white';
    context.fillRect(0, 0, width + 32, height + top + 20);
    context.fillStyle = theme.getPropertyValue('--ink').trim() || 'black';
    context.font = 'bold 16px sans-serif';
    context.fillText(heading, 16, 26, width);
    context.font = '12px sans-serif';
    context.fillText(dates, 16, 46, width);
    if (peers.length) {
        const slot = width / (1 + peers.length);
        const legend = (index: number, label: string, color: string, dash: number[]) => {
            const left = 16 + index * slot;
            context.strokeStyle = color;
            context.lineWidth = 2;
            context.setLineDash(dash);
            context.beginPath();
            context.moveTo(left, 64);
            context.lineTo(left + 16, 64);
            context.stroke();
            context.fillText(label, left + 20, 68, slot - 24);
        };
        legend(0, symbol, theme.getPropertyValue('--chart-line').trim(), []);
        peers.forEach((peer, index) => legend(index + 1, peer.dataset.chartPeer ?? '', getComputedStyle(peer).stroke,
            peer.getAttribute('stroke-dasharray')?.split(' ').map(Number) ?? []));
    }
    const source = URL.createObjectURL(snapshotPlot(svg, size.width, Math.round(height * size.width / width)));
    try {
        const image = new Image();
        image.src = source;
        await image.decode();
        context.drawImage(image, 16, top, width, height);
    } finally {
        URL.revokeObjectURL(source);
    }
    const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('PNG unavailable');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(png);
    link.download = `${symbol.replace(/[^A-Za-z0-9.-]/g, '')}-price-chart.png`;
    try {
        link.click();
    } finally {
        window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
}
