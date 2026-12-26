import mongoose from 'mongoose'
import { vi } from 'vitest'

// In-memory adapter for the missing website module; no replacement database entity is created.
export function websiteFixture(userId, overrides = {}) {
  return { _id: new mongoose.Types.ObjectId(), userId, status: 'ACTIVE', url: 'https://audit.example/',
    nextAuditAt: new Date(0), createdAt: new Date(), ...overrides }
}
export function websiteAdapter(sites) {
  function matches(site, filter) {
    return Object.entries(filter).every(([key, value]) => {
      if (value?.$lte !== undefined) return new Date(site[key]) <= value.$lte
      if (value === null) return site[key] == null
      if (value instanceof Date) return new Date(site[key]).getTime() === value.getTime()
      return String(site[key]) === String(value)
    })
  }
  function query(filter, single) {
    let limit = Infinity
    const value = {
      select() { return value }, session() { return value }, sort() { return value },
      limit(count) { limit = count; return value },
      async lean() {
        const result = sites.filter((site) => matches(site, filter)).slice(0, limit).map((site) => ({ ...site }))
        return single ? result[0] || null : result
      },
    }
    return value
  }
  return {
    schema: { path: () => true, indexes: () => [[{ status: 1, nextAuditAt: 1 }, {}]] },
    createIndexes: vi.fn().mockResolvedValue(undefined),
    findOne: vi.fn((filter) => query(filter, true)),
    find: vi.fn((filter) => query(filter, false)),
    updateOne: vi.fn(async (filter, update) => {
      const site = sites.find((candidate) => matches(candidate, filter))
      if (!site) return { matchedCount: 0, modifiedCount: 0 }
      Object.assign(site, update.$set)
      for (const [key, value] of Object.entries(update.$max || {})) {
        if (!site[key] || new Date(site[key]) < value) site[key] = value
      }
      return { matchedCount: 1, modifiedCount: 1 }
    }),
  }
}
