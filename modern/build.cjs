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
    IMAGES: JSON.stringify(
      [0, 1, 2, 3].map((i) => 'data:image/webp;base64,' + fs.readFileSync('assets/' + i + '.webp').toString('base64')),
    ),
    'process.env.NODE_ENV': '"production"',
  },
})
const read = (ext) => result.outputFiles.find((file) => file.path.endsWith(ext)).text
const script = read('.js').replaceAll('</script', '<\\/script')
fs.mkdirSync('../public/slop-modern', { recursive: true })
fs.writeFileSync(
  '../public/slop-modern/index.html',
  `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Slop 3D • Modern Edition</title><style>${read('.css')}</style><body><script>${script}</script></body></html>`,
)
