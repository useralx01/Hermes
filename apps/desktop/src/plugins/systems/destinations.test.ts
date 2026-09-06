import { describe, expect, it } from 'vitest'

import { SYSTEM_DESTINATIONS } from './destinations'

describe('system destinations', () => {
  it('keeps every control inside a Hermes route', () => {
    expect(Object.values(SYSTEM_DESTINATIONS).every(path => path.startsWith('/'))).toBe(true)
    expect(SYSTEM_DESTINATIONS.tools).toContain('toolsets')
    expect(SYSTEM_DESTINATIONS.health).toContain('section=system')
    expect(SYSTEM_DESTINATIONS.wallet).toContain('skill=mpp-agent')
  })
})
