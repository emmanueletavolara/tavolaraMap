const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const pubDir = path.join(root, 'public');
const distDir = path.join(root, 'dist');

const rawChannel = (process.env.EXPO_PUBLIC_APP_CHANNEL || '').trim().toLowerCase();
const gitBranch = (process.env.VERCEL_GIT_COMMIT_REF || '').trim().toLowerCase();
const channel = rawChannel === 'v2' || (!rawChannel && gitBranch === 'v2') ? 'v2' : 'v1';

const copies = [
  [path.join(pubDir, `manifest-${channel}.json`), path.join(distDir, 'manifest.json')],
  [path.join(pubDir, `favicon-${channel}.ico`), path.join(distDir, 'favicon.ico')],
  [path.join(pubDir, 'icons', `${channel}-192.png`), path.join(distDir, 'icons', 'icon-192.png')],
  [path.join(pubDir, 'icons', `${channel}-512.png`), path.join(distDir, 'icons', 'icon-512.png')],
  [
    path.join(pubDir, 'icons', `${channel}-maskable-512.png`),
    path.join(distDir, 'icons', 'icon-maskable-512.png'),
  ],
  [
    path.join(pubDir, 'icons', `${channel}-apple-touch-icon.png`),
    path.join(distDir, 'icons', 'apple-touch-icon.png'),
  ],
];

fs.mkdirSync(path.join(distDir, 'icons'), { recursive: true });
for (const [src, dst] of copies) {
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dst);
  }
}

const indexPath = path.join(distDir, 'index.html');
if (fs.existsSync(indexPath)) {
  const title = channel === 'v2' ? 'TavolaraMap V2' : 'TavolaraMap';
  const shortTitle = channel === 'v2' ? 'Tavolara V2' : 'TavolaraMap';
  let html = fs.readFileSync(indexPath, 'utf8');
  html = html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`);
  html = html.replace(
    /<meta name="apple-mobile-web-app-title" content="[^"]*"\s*\/>/,
    `<meta name="apple-mobile-web-app-title" content="${shortTitle}" />`
  );
  fs.writeFileSync(indexPath, html, 'utf8');
}

console.log(`[apply-channel-dist] Applied web channel: ${channel}`);
