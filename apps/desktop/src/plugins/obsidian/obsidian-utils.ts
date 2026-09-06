import type { HermesReadDirResult } from '@/global'

export const OBSIDIAN_VAULT_KEY = 'hermes.desktop.obsidian.vault'
export const OBSIDIAN_NOTE_KEY = 'hermes.desktop.obsidian.note'

const HIDDEN_DIRS = new Set(['.obsidian', '.trash', '.git', 'node_modules'])

export function normalizeFsPath(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '')
}

export function isMarkdownNote(path: string): boolean {
  return /\.md$/i.test(path)
}

export function isInsideVault(vault: string, target: string): boolean {
  const root = normalizeFsPath(vault).toLocaleLowerCase()
  const child = normalizeFsPath(target).toLocaleLowerCase()

  return child === root || child.startsWith(`${root}/`)
}

export function noteLabel(vault: string, path: string): string {
  const root = normalizeFsPath(vault)
  const note = normalizeFsPath(path)
  const relative = note.startsWith(`${root}/`) ? note.slice(root.length + 1) : note

  return relative.replace(/\.md$/i, '')
}

export function joinFsPath(parent: string, child: string): string {
  const separator = parent.includes('\\') ? '\\' : '/'

  return `${parent.replace(/[\\/]+$/, '')}${separator}${child}`
}

export async function scanMarkdownNotes(
  vault: string,
  readDir: (path: string) => Promise<HermesReadDirResult>,
  maxNotes = 5000
): Promise<string[]> {
  const pending = [vault]
  const notes: string[] = []

  while (pending.length > 0 && notes.length < maxNotes) {
    const dir = pending.shift()

    if (!dir) {break}

    const result = await readDir(dir)

    for (const entry of result.entries ?? []) {
      if (entry.isDirectory) {
        if (!HIDDEN_DIRS.has(entry.name) && !entry.name.startsWith('.')) {pending.push(entry.path)}
      } else if (isMarkdownNote(entry.path)) {
        notes.push(entry.path)
      }

      if (notes.length >= maxNotes) {break}
    }
  }

  return notes.sort((a, b) => noteLabel(vault, a).localeCompare(noteLabel(vault, b)))
}

export function filterNotes(vault: string, notes: string[], query: string): string[] {
  const needle = query.trim().toLocaleLowerCase()

  if (!needle) {return notes}

  return notes.filter(path => noteLabel(vault, path).toLocaleLowerCase().includes(needle))
}
