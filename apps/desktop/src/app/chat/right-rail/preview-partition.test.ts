import { describe, expect, it } from 'vitest'

import { previewPartition } from './preview-partition'

describe('previewPartition', () => {
  it('keeps browser login state isolated by Hermes profile', () => {
    expect(previewPartition('work-profile')).toBe('persist:hermes-preview:work-profile')
    expect(previewPartition('default')).not.toBe(previewPartition('work-profile'))
  })

  it('creates a valid stable key for profile names with spaces', () => {
    expect(previewPartition('Work Agent')).toBe('persist:hermes-preview:Work%20Agent')
  })

  it('falls back to the default profile for an empty key', () => {
    expect(previewPartition('  ')).toBe('persist:hermes-preview:default')
  })
})
