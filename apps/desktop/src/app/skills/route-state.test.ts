import { describe, expect, it } from 'vitest'

import { requestedSkillFromHash } from './route-state'

describe('requestedSkillFromHash', () => {
  it('selects a directly linked installed skill', () => {
    expect(requestedSkillFromHash('#/skills?tab=skills&skill=mpp-agent')).toBe('mpp-agent')
  })

  it('returns null when no skill was requested', () => {
    expect(requestedSkillFromHash('#/skills?tab=toolsets')).toBeNull()
  })
})
