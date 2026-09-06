import { Button, Codicon, ErrorState, host, Loader, useQuery, useValue } from '@hermes/plugin-sdk'

import { $boardSlug, boardKey, fetchBoard } from './api'
import { columnLabel, useKanban } from './i18n'
import { activeMissions } from './missions'
import { columnMeta } from './types'
import { $newTaskLane } from './ui'

function openBoard(): void {
  host.navigate('/kanban')
}

function createMission(): void {
  $newTaskLane.set('triage')
  openBoard()
}

export function MissionsPane() {
  const k = useKanban()
  const slug = useValue($boardSlug)

  const { data, error, isPending } = useQuery({
    queryFn: () => fetchBoard(false),
    queryKey: boardKey(slug, false),
    refetchInterval: 30_000
  })

  const missions = activeMissions(data)

  return (
    <section aria-label={k.missions} className="flex h-full min-h-0 flex-col bg-(--ui-bg-primary)">
      <header className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Codicon className="shrink-0 text-(--ui-text-tertiary)" name="rocket" />
          <span className="truncate text-xs font-semibold text-(--ui-text-primary)">{k.missions}</span>
          {missions.length > 0 ? (
            <span className="text-[0.6875rem] tabular-nums text-(--ui-text-tertiary)">{missions.length}</span>
          ) : null}
        </div>
        <Button aria-label={k.newTask} onClick={createMission} size="icon-xs" variant="ghost">
          <Codicon name="add" />
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {error ? <ErrorState title={error instanceof Error ? error.message : String(error)} /> : null}
        {isPending ? (
          <div className="flex h-full items-center justify-center">
            <Loader type="lemniscate-bloom" />
          </div>
        ) : null}
        {!isPending && !error && missions.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
            <Codicon className="text-(--ui-text-quaternary)" name="rocket" size="1.25rem" />
            <p className="text-xs text-(--ui-text-tertiary)">{k.noTasks}</p>
            <Button onClick={createMission} size="xs" variant="outline">
              {k.newTask}
            </Button>
          </div>
        ) : null}
        {!isPending && !error && missions.length > 0 ? (
          <div className="space-y-1">
            {missions.map(mission => {
              const meta = columnMeta(mission.status)

              return (
                <button
                  className="flex w-full items-start gap-2 px-2 py-2 text-left transition-colors hover:bg-(--chrome-action-hover)"
                  key={mission.id}
                  onClick={openBoard}
                  type="button"
                >
                  <Codicon className="mt-0.5 shrink-0" name={meta.codicon} style={{ color: meta.tone }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs text-(--ui-text-primary)">{mission.title}</span>
                    <span className="block truncate text-[0.6875rem] text-(--ui-text-tertiary)">
                      {columnLabel(k, mission.status)}
                      {mission.assignee ? ` · ${mission.assignee}` : ''}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        ) : null}
      </div>

      <footer className="shrink-0 border-t border-(--ui-stroke-tertiary) px-2 py-1.5">
        <Button onClick={openBoard} size="xs" variant="text">
          {k.openMissions}
        </Button>
      </footer>
    </section>
  )
}
