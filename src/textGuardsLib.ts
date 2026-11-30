/**
 * Helpers for textGuards.test.ts: walk text files and report whole-word
 * pattern hits with file, line and the offending word.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

export const ROOT = join(import.meta.dirname, '..')

const TEXT_EXT = /\.(ts|tsx|js|jsx|css|html|md|json)$/

/** Repo-relative paths (forward slashes) of text files under `paths` (files or directories). */
export function listFiles(paths: string[]): string[] {
  const out: string[] = []
  const visit = (abs: string) => {
    const st = statSync(abs)
    if (st.isDirectory()) {
      for (const name of readdirSync(abs).sort()) {
        if (name === 'node_modules' || name.startsWith('.')) continue
        visit(join(abs, name))
      }
    } else if (TEXT_EXT.test(abs)) {
      out.push(relative(ROOT, abs).split(sep).join('/'))
    }
  }
  for (const p of paths) visit(join(ROOT, p))
  return out
}

/** Build a case-insensitive regex from alternatives; `whole` ones must match as whole words, the rest as word prefixes. */
export function wordPattern(whole: string[], stems: string[] = []): RegExp {
  const parts = [...whole.map((w) => `${w}\\b`), ...stems]
  return new RegExp(`\\b(?:${parts.join('|')})`, 'gi')
}

/** Every line of every file in `files` (minus `exclude`) that matches `pattern`, as readable messages. */
export function findHits(files: string[], pattern: RegExp, exclude: string[] = []): string[] {
  const hits: string[] = []
  for (const file of files) {
    if (exclude.includes(file)) continue
    const lines = readFileSync(join(ROOT, file), 'utf8').split('\n')
    lines.forEach((line, i) => {
      for (const m of line.matchAll(pattern)) hits.push(`${file}:${i + 1}: "${m[0]}"`)
    })
  }
  return hits
}
