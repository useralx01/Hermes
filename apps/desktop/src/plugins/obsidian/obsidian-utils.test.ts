import { describe, expect, it } from 'vitest'

import { filterNotes, isInsideVault, noteLabel, scanMarkdownNotes } from './obsidian-utils'

describe('Obsidian vault helpers', () => {
  it('keeps note writes inside the selected vault', () => {
    expect(isInsideVault('C:\\Vault', 'C:\\Vault\\Daily\\Today.md')).toBe(true)
    expect(isInsideVault('C:\\Vault', 'C:\\Vault-Evil\\Today.md')).toBe(false)
  })

  it('scans markdown recursively while skipping Obsidian internals', async () => {
    const dirs = new Map([
      [
        'C:\\Vault',
        {
          entries: [
            { isDirectory: true, name: '.obsidian', path: 'C:\\Vault\\.obsidian' },
            { isDirectory: true, name: 'Daily', path: 'C:\\Vault\\Daily' },
            { isDirectory: false, name: 'Home.md', path: 'C:\\Vault\\Home.md' },
            { isDirectory: false, name: 'image.png', path: 'C:\\Vault\\image.png' }
          ]
        }
      ],
      ['C:\\Vault\\Daily', { entries: [{ isDirectory: false, name: 'Today.md', path: 'C:\\Vault\\Daily\\Today.md' }] }]
    ])

    await expect(scanMarkdownNotes('C:\\Vault', async path => dirs.get(path) ?? { entries: [] })).resolves.toEqual([
      'C:\\Vault\\Daily\\Today.md',
      'C:\\Vault\\Home.md'
    ])
  })

  it('labels and searches notes by vault-relative path', () => {
    const notes = ['C:\\Vault\\Daily\\Today.md', 'C:\\Vault\\Projects\\Hermes.md']

    expect(noteLabel('C:\\Vault', notes[0])).toBe('Daily/Today')
    expect(filterNotes('C:\\Vault', notes, 'hermes')).toEqual([notes[1]])
  })
})
