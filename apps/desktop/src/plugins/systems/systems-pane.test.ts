import { describe, expect, it } from 'vitest'

import { skillListContains } from './systems-pane'

describe('skillListContains', () => {
  it('finds an installed skill in the gateway grouped response', () => {
    expect(skillListContains({ skills: { payments: ['mpp-agent'], general: ['other'] } }, 'mpp-agent')).toBe(true)
  })

  it('does not report setup ready for malformed or missing data', () => {
    expect(skillListContains({ skills: { payments: ['stripe-link-cli'] } }, 'mpp-agent')).toBe(false)
    expect(skillListContains({ skills: null }, 'mpp-agent')).toBe(false)
    expect(skillListContains(null, 'mpp-agent')).toBe(false)
  })
})
