// Renders icon.svg / icon-transparent.svg to the PNG sizes the site and the extension use.
// Run `node branding/render.mjs`, open the printed address in any browser,
// and the page draws each size on a canvas and sends it back; the script then exits.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

// Sizes up to 32px (tabs, the toolbar) use the drawing without a tile: browser chrome can be dark or light,
// and a dark tile there reads as a black square. Larger sizes keep the tile.
const targets = [
  ['site/public/icons/icon-16.png', 16],
  ['site/public/icons/icon-32.png', 32],
  ['site/public/icons/icon-180.png', 180],
  ['extension/public/icon/16.png', 16],
  ['extension/public/icon/32.png', 32],
  ['extension/public/icon/48.png', 48],
  ['extension/public/icon/96.png', 96],
  ['extension/public/icon/128.png', 128],
];
const svg = {
  big: readFileSync(join(here, 'icon.svg'), 'utf8'),
  small: readFileSync(join(here, 'icon-transparent.svg'), 'utf8'),
};

const page = `<!doctype html><meta charset="utf-8"><title>Rendering icons</title>
<body style="font:14px sans-serif;background:#141414;color:#eee"><p id="s">Rendering…</p><script>
const svg = ${JSON.stringify(svg)}, targets = ${JSON.stringify(targets)};
(async () => {
  for (const [path, n] of targets) {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(n <= 32 ? svg.small : svg.big);
    await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, n, n);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    await fetch('/save?path=' + encodeURIComponent(path), { method: 'POST', body: blob });
  }
  await fetch('/done', { method: 'POST' });
  document.getElementById('s').textContent = 'Done, you can close this tab.';
})();
</script>`;

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  } else if (req.method === 'POST' && url.pathname === '/save') {
    const path = url.searchParams.get('path');
    if (!targets.some(([p]) => p === path)) return res.writeHead(400).end();
    const chunks = [];
    req.on('data', c => chunks.push(c)).on('end', () => {
      const file = join(root, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.concat(chunks));
      console.log('wrote', path);
      res.writeHead(204).end();
    });
  } else if (req.method === 'POST' && url.pathname === '/done') {
    res.writeHead(204).end();
    server.close();
    server.closeAllConnections();
  } else {
    res.writeHead(404).end();
  }
});
server.listen(5311, '127.0.0.1', () => console.log('Open http://localhost:5311 in a browser'));
