import type { KanbanBoard, KanbanTask } from './types'

const ACTIVE_COLUMNS = ['running', 'ready', 'review', 'blocked', 'scheduled', 'todo', 'triage']

export function activeMissions(board: KanbanBoard | undefined): KanbanTask[] {
  if (!board) {
    return []
  }

  const byName = new Map(board.columns.map(column => [column.name, column.tasks]))

  return ACTIVE_COLUMNS.flatMap(name => byName.get(name) ?? [])
}
