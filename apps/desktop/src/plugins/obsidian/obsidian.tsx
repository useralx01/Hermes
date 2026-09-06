import { Button, cn, Codicon, host, Input, Streamdown } from '@hermes/plugin-sdk'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { dismissTreePane } from '@/components/pane-shell/tree/store'
import { readDesktopDir, readDesktopFileText, writeDesktopFileText } from '@/lib/desktop-fs'
import { notifyError } from '@/store/notifications'

import {
  filterNotes,
  isInsideVault,
  joinFsPath,
  noteLabel,
  OBSIDIAN_NOTE_KEY,
  OBSIDIAN_VAULT_KEY,
  scanMarkdownNotes
} from './obsidian-utils'

interface VaultInfo {
  name: string
  open: boolean
  path: string
}

function stored(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function persist(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // The active component still owns the in-memory value.
  }
}

const OBSIDIAN_PANE_ID = 'obsidian:obsidian-pane'

function useVault() {
  const [vault, setVaultState] = useState(() => stored(OBSIDIAN_VAULT_KEY))
  const [knownVaults, setKnownVaults] = useState<VaultInfo[]>([])
  const [detecting, setDetecting] = useState(true)

  useEffect(() => {
    let active = true

    void (async () => {
      try {
        const found = (await window.hermesDesktop?.obsidian?.vaults?.()) ?? []

        if (!active) {return}

        setKnownVaults(found)
        const saved = stored(OBSIDIAN_VAULT_KEY)
        const detected = found.find(item => item.path === saved) ?? found.find(item => item.open) ?? found[0]

        if (!saved && detected) {
          persist(OBSIDIAN_VAULT_KEY, detected.path)
          setVaultState(detected.path)
        }
      } catch (error) {
        notifyError(error, 'Could not detect Obsidian vaults')
      } finally {
        if (active) {setDetecting(false)}
      }
    })()

    return () => {
      active = false
    }
  }, [])

  const setVault = useCallback((path: string) => {
    persist(OBSIDIAN_VAULT_KEY, path)
    persist(OBSIDIAN_NOTE_KEY, '')
    setVaultState(path)
  }, [])

  const pickVault = useCallback(async () => {
    const picked = await window.hermesDesktop?.selectPaths?.({
      defaultPath: vault || undefined,
      directories: true,
      multiple: false,
      title: 'Choose Obsidian vault'
    })

    if (picked?.[0]) {setVault(picked[0])}
  }, [setVault, vault])

  return { detecting, knownVaults, pickVault, setVault, vault }
}

function useVaultNotes(vault: string) {
  const [notes, setNotes] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [epoch, setEpoch] = useState(0)

  useEffect(() => {
    let active = true

    if (!vault) {
      setNotes([])

      return
    }

    setLoading(true)
    setError('')
    void scanMarkdownNotes(vault, readDesktopDir)
      .then(found => {
        if (active) {setNotes(found)}
      })
      .catch(cause => {
        if (active) {setError(cause instanceof Error ? cause.message : String(cause))}
      })
      .finally(() => {
        if (active) {setLoading(false)}
      })

    return () => {
      active = false
    }
  }, [epoch, vault])

  const addNote = useCallback((path: string) => {
    setNotes(current => (current.includes(path) ? current : [...current, path].sort((a, b) => a.localeCompare(b))))
  }, [])

  return { addNote, error, loading, notes, refresh: () => setEpoch(value => value + 1) }
}

function VaultEmpty({ detecting, onPick }: { detecting: boolean; onPick: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <Codicon className="text-(--ui-text-tertiary)" name="book" size="1.5rem" />
      <div>
        <p className="text-sm font-medium text-(--ui-text-primary)">
          {detecting ? 'Finding your Obsidian vault…' : 'Choose an Obsidian vault'}
        </p>
        <p className="mt-1 text-xs text-(--ui-text-tertiary)">Your Markdown files stay in their existing folder.</p>
      </div>
      {!detecting ? (
        <Button onClick={onPick} size="sm" variant="secondary">
          Choose vault
        </Button>
      ) : null}
    </div>
  )
}

function NoteRows({
  compact = false,
  notes,
  onSelect,
  query,
  selected,
  vault
}: {
  compact?: boolean
  notes: string[]
  onSelect: (path: string) => void
  query: string
  selected?: string
  vault: string
}) {
  const visible = useMemo(
    () => filterNotes(vault, notes, query).slice(0, compact ? 250 : 1000),
    [compact, notes, query, vault]
  )

  if (visible.length === 0) {
    return <p className="p-3 text-xs text-(--ui-text-tertiary)">No matching Markdown notes.</p>
  }

  return (
    <div className="space-y-px p-1.5">
      {visible.map(path => (
        <button
          className={cn(
            'flex w-full items-center gap-2 rounded-[3px] px-2 py-1.5 text-left text-xs hover:bg-(--chrome-action-hover)',
            selected === path && 'bg-(--chrome-action-hover) text-(--ui-text-primary)'
          )}
          key={path}
          onClick={() => onSelect(path)}
          title={path}
          type="button"
        >
          <Codicon className="shrink-0 text-(--ui-text-tertiary)" name="note" size="0.75rem" />
          <span className="truncate">{noteLabel(vault, path)}</span>
        </button>
      ))}
    </div>
  )
}

export function ObsidianPane() {
  const { detecting, pickVault, setVault, knownVaults, vault } = useVault()
  const { error, loading, notes, refresh } = useVaultNotes(vault)
  const [query, setQuery] = useState('')

  const openNote = (path: string) => {
    persist(OBSIDIAN_NOTE_KEY, path)
    host.navigate('/obsidian')
  }

  return (
    <section aria-label="Obsidian" className="flex h-full min-h-0 flex-col bg-(--ui-bg-primary)">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-border/60 px-2.5">
        <Codicon className="text-[#7c3aed]" name="book" size="0.8rem" />
        <span className="min-w-0 flex-1 truncate text-xs font-semibold">Obsidian</span>
        <button
          aria-label="Refresh notes"
          className="text-(--ui-text-tertiary) hover:text-foreground"
          onClick={refresh}
          type="button"
        >
          <Codicon name="refresh" size="0.75rem" />
        </button>
        <button
          aria-label="Close Obsidian"
          className="grid size-6 place-items-center rounded-[3px] text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground"
          onClick={() => dismissTreePane(OBSIDIAN_PANE_ID)}
          title="Close Obsidian"
          type="button"
        >
          <Codicon name="close" size="0.75rem" />
        </button>
      </header>

      {!vault ? (
        <VaultEmpty detecting={detecting} onPick={() => void pickVault()} />
      ) : (
        <>
          <div className="space-y-2 border-b border-border/60 p-2.5">
            {knownVaults.length > 1 ? (
              <select
                className="h-7 w-full rounded-[3px] border border-border bg-(--ui-bg-secondary) px-2 text-xs"
                onChange={event => setVault(event.target.value)}
                value={vault}
              >
                {knownVaults.map(item => (
                  <option key={item.path} value={item.path}>
                    {item.name}
                  </option>
                ))}
              </select>
            ) : (
              <button
                className="w-full truncate text-left text-xs text-(--ui-text-secondary) hover:text-foreground"
                onClick={() => void pickVault()}
                title={vault}
                type="button"
              >
                {knownVaults.find(item => item.path === vault)?.name ?? vault}
              </button>
            )}
            <Input
              aria-label="Search Obsidian notes"
              onChange={event => setQuery(event.target.value)}
              placeholder="Search notes…"
              size="sm"
              value={query}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {loading ? <p className="p-3 text-xs text-(--ui-text-tertiary)">Loading notes…</p> : null}
            {error ? <p className="p-3 text-xs text-destructive">{error}</p> : null}
            {!loading && !error ? (
              <NoteRows compact notes={notes} onSelect={openNote} query={query} vault={vault} />
            ) : null}
          </div>
          <div className="border-t border-border/60 p-2">
            <Button className="w-full" onClick={() => host.navigate('/obsidian')} size="sm" variant="secondary">
              Open vault workspace
            </Button>
          </div>
        </>
      )}
    </section>
  )
}

export function ObsidianPage() {
  const { detecting, pickVault, setVault, knownVaults, vault } = useVault()
  const { addNote, error, loading, notes, refresh } = useVaultNotes(vault)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(() => stored(OBSIDIAN_NOTE_KEY))
  const [savedText, setSavedText] = useState('')
  const [draft, setDraft] = useState('')
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  const [saving, setSaving] = useState(false)
  const dirty = draft !== savedText

  const selectNote = useCallback(
    (path: string) => {
      if (!isInsideVault(vault, path)) {return}

      if (dirty && !window.confirm('Discard unsaved changes?')) {return}

      persist(OBSIDIAN_NOTE_KEY, path)
      setSelected(path)
    },
    [dirty, vault]
  )

  useEffect(() => {
    if (!vault || notes.length === 0) {return}

    if (!selected || !isInsideVault(vault, selected) || !notes.includes(selected)) {
      selectNote(notes[0])
    }
  }, [notes, selectNote, selected, vault])

  useEffect(() => {
    let active = true

    if (!selected || !isInsideVault(vault, selected) || loading || !notes.includes(selected)) {
      setDraft('')
      setSavedText('')

      return
    }

    void readDesktopFileText(selected)
      .then(result => {
        if (!active) {return}
        setDraft(result.text)
        setSavedText(result.text)
      })
      .catch(cause => notifyError(cause, 'Could not read Obsidian note'))

    return () => {
      active = false
    }
  }, [loading, notes, selected, vault])

  const save = useCallback(async () => {
    if (!selected || !isInsideVault(vault, selected)) {return}

    setSaving(true)

    try {
      await writeDesktopFileText(selected, draft)
      setSavedText(draft)
    } catch (cause) {
      notifyError(cause, 'Could not save Obsidian note')
    } finally {
      setSaving(false)
    }
  }, [draft, selected, vault])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }

    window.addEventListener('keydown', onKeyDown)

    return () => window.removeEventListener('keydown', onKeyDown)
  }, [save])

  const createNote = async () => {
    if (!vault) {return}

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const path = joinFsPath(vault, `Untitled ${stamp}.md`)

    try {
      await writeDesktopFileText(path, '# Untitled\n\n')
      addNote(path)
      persist(OBSIDIAN_NOTE_KEY, path)
      setSelected(path)
      refresh()
    } catch (cause) {
      notifyError(cause, 'Could not create Obsidian note')
    }
  }

  const openNative = () => {
    if (selected) {void window.hermesDesktop?.openExternal?.(`obsidian://open?path=${encodeURIComponent(selected)}`)}
  }

  if (!vault) {
    return (
      <main className="flex h-full min-h-0 bg-(--ui-bg-primary)">
        <VaultEmpty detecting={detecting} onPick={() => void pickVault()} />
      </main>
    )
  }

  return (
    <main aria-label="Obsidian vault workspace" className="flex h-full min-h-0 flex-col bg-(--ui-bg-primary)">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3">
        <Codicon className="text-[#7c3aed]" name="book" size="0.95rem" />
        <strong className="text-sm">Obsidian</strong>
        <span className="min-w-0 flex-1 truncate text-xs text-(--ui-text-tertiary)" title={vault}>
          {knownVaults.find(item => item.path === vault)?.name ?? vault}
        </span>
        {knownVaults.length > 1 ? (
          <select
            className="h-7 max-w-48 rounded-[3px] border border-border bg-(--ui-bg-secondary) px-2 text-xs"
            onChange={event => setVault(event.target.value)}
            value={vault}
          >
            {knownVaults.map(item => (
              <option key={item.path} value={item.path}>
                {item.name}
              </option>
            ))}
          </select>
        ) : null}
        <Button onClick={() => void pickVault()} size="xs" variant="ghost">
          Change vault
        </Button>
        <Button onClick={() => void createNote()} size="xs" variant="secondary">
          <Codicon name="new-file" />
          New note
        </Button>
        <Button aria-label="Close Obsidian" onClick={() => host.navigate('/')} size="xs" title="Close Obsidian" variant="ghost">
          <Codicon name="close" />
        </Button>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-(--ui-bg-secondary)">
          <div className="border-b border-border p-2">
            <Input
              aria-label="Search Obsidian notes"
              onChange={event => setQuery(event.target.value)}
              placeholder={`Search ${notes.length} notes…`}
              size="sm"
              value={query}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {loading ? <p className="p-3 text-xs text-(--ui-text-tertiary)">Loading notes…</p> : null}
            {error ? <p className="p-3 text-xs text-destructive">{error}</p> : null}
            {!loading && !error ? (
              <NoteRows notes={notes} onSelect={selectNote} query={query} selected={selected} vault={vault} />
            ) : null}
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3">
            <span className="min-w-0 flex-1 truncate text-xs font-medium" title={selected}>
              {selected ? noteLabel(vault, selected) : 'Select a note'}
              {dirty ? ' •' : ''}
            </span>
            <div className="flex rounded-[3px] bg-(--ui-bg-quaternary) p-0.5">
              <button
                className={cn('rounded-[2px] px-2 py-1 text-[0.6875rem]', mode === 'edit' && 'bg-(--ui-bg-primary)')}
                onClick={() => setMode('edit')}
                type="button"
              >
                Edit
              </button>
              <button
                className={cn('rounded-[2px] px-2 py-1 text-[0.6875rem]', mode === 'preview' && 'bg-(--ui-bg-primary)')}
                onClick={() => setMode('preview')}
                type="button"
              >
                Preview
              </button>
            </div>
            <Button disabled={!selected} onClick={openNative} size="xs" variant="ghost">
              Open in Obsidian
            </Button>
            <Button disabled={!dirty || saving} onClick={() => void save()} size="xs">
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </div>

          {!selected ? (
            <div className="grid flex-1 place-items-center text-sm text-(--ui-text-tertiary)">
              Choose a note from the vault.
            </div>
          ) : mode === 'edit' ? (
            <textarea
              aria-label="Obsidian note editor"
              className="min-h-0 flex-1 resize-none bg-(--ui-bg-primary) p-6 font-mono text-sm leading-6 text-(--ui-text-primary) outline-none"
              onChange={event => setDraft(event.target.value)}
              spellCheck
              value={draft}
            />
          ) : (
            <article className="min-h-0 flex-1 overflow-y-auto p-6 text-sm">
              <Streamdown controls={false} mode="static" parseIncompleteMarkdown={false}>
                {draft}
              </Streamdown>
            </article>
          )}
        </section>
      </div>
    </main>
  )
}
