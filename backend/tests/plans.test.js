import { describe, expect, it } from 'vitest'
import { PLANS } from '../src/constants/plans.js'

describe('authoritative subscription capabilities', () => {
  it('defines FREE capabilities', () => {
    expect(PLANS.FREE).toEqual({ maxWebsites: 1, minAuditIntervalMinutes: 1440, aiEnabled: false, jobPriority: 'normal' })
  })
  it('defines PRO capabilities', () => {
    expect(PLANS.PRO).toEqual({ maxWebsites: 10, minAuditIntervalMinutes: 60, aiEnabled: true, jobPriority: 'normal' })
  })
  it('defines BUSINESS capabilities with explicit unlimited websites', () => {
    expect(PLANS.BUSINESS).toEqual({ maxWebsites: null, minAuditIntervalMinutes: 15, aiEnabled: true, jobPriority: 'high' })
  })
  it('keeps plan definitions immutable and contains no invented prices', () => {
    expect(Object.isFrozen(PLANS)).toBe(true)
    for (const plan of Object.values(PLANS)) {
      expect(Object.isFrozen(plan)).toBe(true)
      expect(plan).not.toHaveProperty('price')
    }
  })
})
