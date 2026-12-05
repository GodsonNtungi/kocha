import { describe, expect, it } from 'vitest'
import { parsePatch } from '@/lib/memory-api'

describe('memory patch validation', () => {
  it('accepts valid edits', () => {
    expect(parsePatch({ content: ' New text ', state: 'done', due_date: '2026-12-31', approve: true }, 'commitment')).toEqual({
      content: 'New text', state: 'done', due_date: '2026-12-31', status: 'active',
    })
  })
  it('rejects bad states, dates on the wrong kind, oversize and empty content', () => {
    expect(parsePatch({ state: 'done' }, 'assumption')).toBeNull()
    expect(parsePatch({ due_date: '2026-12-31' }, 'profile')).toBeNull()
    expect(parsePatch({ due_date: 'soon' }, 'commitment')).toBeNull()
    expect(parsePatch({ content: 'x'.repeat(501) }, 'note')).toBeNull()
    expect(parsePatch({ content: '   ' }, 'note')).toBeNull()
    expect(parsePatch({ content: 5 }, 'note')).toBeNull()
  })
  it('ignores fields it does not know, like user_id', () => {
    expect(parsePatch({ user_id: 'someone-else', status: 'active' }, 'note')).toEqual({})
  })
})
