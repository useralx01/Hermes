import { describe, expect, it } from 'vitest'

import { activeMissions } from './missions'
import type { KanbanBoard } from './types'

describe('activeMissions', () => {
  it('returns actionable work in execution order and omits finished work', () => {
    const board: KanbanBoard = {
      assignees: [],
      columns: [
        { name: 'done', tasks: [{ id: 'done', status: 'done', title: 'Finished' }] },
        { name: 'triage', tasks: [{ id: 'idea', status: 'triage', title: 'Rough idea' }] },
        { name: 'running', tasks: [{ id: 'live', status: 'running', title: 'Live mission' }] },
        { name: 'blocked', tasks: [{ id: 'blocked', status: 'blocked', title: 'Needs help' }] },
        { name: 'archived', tasks: [{ id: 'old', status: 'archived', title: 'Old' }] }
      ],
      latest_event_id: 0,
      now: 0,
      tenants: []
    }

    expect(activeMissions(board).map(task => task.id)).toEqual(['live', 'blocked', 'idea'])
  })

  it('is empty before board data arrives', () => {
    expect(activeMissions(undefined)).toEqual([])
  })
})
