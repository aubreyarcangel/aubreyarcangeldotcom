const fs = require('node:fs')
const { buildSync } = require('esbuild')

// Combine the shared gameplay and modern overrides in an ignored staging directory.
const stage = 'dist/src/apps/slop'
fs.mkdirSync(stage, { recursive: true })
for (const source of ['../src/apps/slop', 'slop']) {
  fs.cpSync(source, stage, { recursive: true })
}
fs.copyFileSync('../src/textGuardsLib.ts', 'dist/src/textGuardsLib.ts')
const result = buildSync({
  entryPoints: ['main.tsx'],
  bundle: true,
  minify: true,
  jsx: 'automatic',
  outdir: 'dist',
  write: false,
  define: {
    RADIO: JSON.stringify(
      ['harness', 'factory', 'production', 'unlisted', 'granted'].map((name) => fs.readFileSync('assets/' + name + '.mp3').toString('base64')),
    ),
    IMAGES: JSON.stringify(
      [0, 1, 2, 3, 4].map(
        (i) => 'data:image/webp;base64,' + fs.readFileSync('assets/' + i + '.webp').toString('base64'),
      ),
    ),
    'process.env.NODE_ENV': '"production"',
  },
})
const read = (ext) => result.outputFiles.find((file) => file.path.endsWith(ext)).text
const licenses = ['three','react','react-dom','scheduler'].map(pkg =>
  fs.readFileSync('node_modules/' + pkg + '/LICENSE','utf8').trim()
).join('\n')
const script = read('.js').replace(/[ \t]+$/gm, '').replaceAll('</script', '<\\/script')
// This standalone page bypasses the site shell. Keep its GA4 tag and hostname guard in sync.
const site = fs.readFileSync('../index.html', 'utf8')
const analytics = site.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi)
  ?.find(tag => tag.includes('www.googletagmanager.com/gtag/js'))
if (!analytics) throw new Error('Missing GA4 tag in site index.html')

fs.mkdirSync('../public/slop-modern', { recursive: true })
fs.writeFileSync(
  '../public/slop-modern/index.html',
  `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Slop 3D • Modern Edition</title>
${analytics}
<style>${read('.css')}</style><body><script>${script}</script></body><!--\n${licenses}\n--></html>`,
)
