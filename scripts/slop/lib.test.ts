import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { inflateSync, crc32 } from 'node:zlib'
import { surface } from '../../src/apps/slop/art.ts'
import { runInNewContext } from 'node:vm'
import { parseArgs, parseSeed, positiveInt, PREVIEW_PORT, ROOT, seededRandomScript, writePng } from './lib.ts'

describe('parseArgs', () => {
  it('reads --name=value, bare --name and positional arguments', () => {
    const { flags, positional } = parseArgs(['--size=phone', '--page', '30', '--url=http://x/?a=b'], ['size', 'page', 'url'], 1)
    assert.equal(flags.get('size'), 'phone')
    assert.equal(flags.get('page'), 'true')
    assert.equal(flags.get('url'), 'http://x/?a=b')
    assert.deepEqual(positional, ['30'])
  })

  it('rejects an unknown or misspelled flag and lists the valid ones', () => {
    assert.throws(() => parseArgs(['--chek=pause'], ['check', 'size']), /unknown flag --chek; valid flags: --check, --size/)
    assert.throws(() => parseArgs(['--toString'], ['check']), /unknown flag --toString/)
  })

  it('rejects more positional arguments than the script takes', () => {
    assert.throws(() => parseArgs(['pause'], ['check']), /unexpected argument pause/)
    assert.throws(() => parseArgs(['1', '2'], [], 1), /unexpected argument 2/)
  })
})

describe('positiveInt', () => {
  it('takes whole numbers of at least 1', () => {
    assert.equal(positiveInt('3', '--scale'), 3)
    assert.equal(positiveInt('50', 'seeds'), 50)
  })
  it('rejects fractions, zero, negatives and text', () => {
    for (const bad of ['1.5', '0', '-2', 'abc', '', '1e3']) assert.throws(() => positiveInt(bad, '--scale'), /--scale must be a whole number/, bad)
  })
})

/** Decode an 8-bit RGBA, non-interlaced PNG as writePng writes it: width, height and RGBA bytes. */
function decodePng(buf: Buffer): { w: number; h: number; rgba: Buffer } {
  assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'signature')
  let at = 8
  let w = 0
  let h = 0
  const idat: Buffer[] = []
  while (at < buf.length) {
    const len = buf.readUInt32BE(at)
    const type = buf.toString('latin1', at + 4, at + 8)
    const body = buf.subarray(at + 4, at + 8 + len)
    assert.equal(buf.readUInt32BE(at + 8 + len), crc32(body) >>> 0, `${type} CRC`)
    const data = body.subarray(4)
    if (type === 'IHDR') {
      w = data.readUInt32BE(0)
      h = data.readUInt32BE(4)
      assert.deepEqual([...data.subarray(8)], [8, 6, 0, 0, 0], 'bit depth 8, RGBA, no interlace')
    } else if (type === 'IDAT') idat.push(data)
    at += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  assert.equal(raw.length, h * (w * 4 + 1))
  const rgba = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) {
    assert.equal(raw[y * (w * 4 + 1)], 0, `row ${y} filter`)
    raw.copy(rgba, y * w * 4, y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1))
  }
  return { w, h, rgba }
}

describe('writePng', () => {
  const s = surface(2, 2)
  s.px.set([0xff0000ff, 0xff00ff00, 0xffff0000, 0x00000000]) // red, green, blue, clear (0xAABBGGRR)

  it('writes a PNG that decodes back to the surface', () => {
    const dir = mkdtempSync(join(tmpdir(), 'slop-png-'))
    try {
      const { w, h, rgba } = decodePng(readFileSync(writePng(s, join(dir, 'a.png'))))
      assert.deepEqual([w, h], [2, 2])
      assert.deepEqual([...rgba], [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('scales up by a whole number, nearest neighbor', () => {
    const dir = mkdtempSync(join(tmpdir(), 'slop-png-'))
    try {
      const { w, h, rgba } = decodePng(readFileSync(writePng(s, join(dir, 'b.png'), 3)))
      assert.deepEqual([w, h], [6, 6])
      const px = (x: number, y: number) => [...rgba.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)]
      assert.deepEqual(px(2, 2), [255, 0, 0, 255])
      assert.deepEqual(px(3, 0), [0, 255, 0, 255])
      assert.deepEqual(px(0, 5), [0, 0, 255, 255])
      assert.deepEqual(px(5, 5), [0, 0, 0, 0])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('refuses a scale that is not a whole number of at least 1', () => {
    for (const k of [1.5, 0, -1]) assert.throws(() => writePng(s, join(tmpdir(), 'never.png'), k), /scale must be a whole number/)
  })
})

describe('preview port', () => {
  it('matches the site-production launch config, and the PR check serves through slop:smoke', () => {
    const launch = JSON.parse(readFileSync(join(ROOT, '.claude/launch.json'), 'utf8')) as { configurations: { name: string; runtimeArgs: string[] }[] }
    const prod = launch.configurations.find((c) => c.name === 'site-production')
    assert.ok(prod, 'no site-production config')
    assert.equal(prod.runtimeArgs[prod.runtimeArgs.indexOf('--port') + 1], String(PREVIEW_PORT))
    const check = readFileSync(join(ROOT, '.github/workflows/check.yml'), 'utf8')
    assert.match(check, /npm run slop:smoke/)
    assert.doesNotMatch(check, /--port |localhost:\d/, 'check.yml should leave serving to slop:smoke --serve')
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    assert.match(pkg.scripts['slop:smoke'], /--serve/)
  })
})

describe('parseSeed', () => {
  it('takes a whole number, or "random" for none', () => {
    assert.equal(parseSeed('1'), 1)
    assert.equal(parseSeed('0'), 0)
    assert.equal(parseSeed('4294967295'), 4294967295)
    assert.equal(parseSeed('random'), null)
  })
  it('rejects anything else', () => {
    for (const bad of ['', '-1', '1.5', 'abc', '4294967296', '99999999999']) assert.throws(() => parseSeed(bad), /--seed must be/, bad)
  })
})

describe('seededRandomScript', () => {
  const draw = (seed: number, n: number) => [...(runInNewContext(`${seededRandomScript(seed)}; Array.from({ length: ${n} }, () => Math.random())`) as number[])]
  it('makes Math.random repeat for a seed, in [0, 1), and differ between seeds', () => {
    const a = draw(1, 50)
    assert.deepEqual(a, draw(1, 50))
    assert.ok(a.every((v) => v >= 0 && v < 1))
    assert.notDeepEqual(a, draw(2, 50))
    assert.equal(new Set(a).size, 50)
  })
})
