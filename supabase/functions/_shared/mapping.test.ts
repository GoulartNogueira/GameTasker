import { describe, expect, it } from 'vitest'
import type { Task } from '../../../src/game/types.ts'
import { diff, dueChange, fromItem, type Item, type LinkedTask, parentsFirst, pushCommands, snapshotOf } from './mapping.ts'

const T = '2026-12-10'
const item = (extra: Partial<Item> = {}): Item => ({
  id: 'i1',
  content: 'Pay bill',
  description: '',
  project_id: 'p1',
  parent_id: null,
  labels: [],
  priority: 1,
  due: null,
  checked: false,
  completed_at: null,
  is_deleted: false,
  child_order: 1,
  ...extra,
})
const task = (extra: Partial<LinkedTask> = {}): LinkedTask => ({
  id: 't1',
  parent_id: null,
  title: 'Pay bill',
  size: null,
  position: 0,
  done_at: null,
  done_day: null,
  notes: null,
  project: null,
  tags: [],
  priority: 4,
  todoist_id: null,
  todoist: null,
  ...extra,
})
const ctx = { parentId: null, projectId: 'inbox', plannedDay: null, committed: false, today: T }
let n = 0
const uuid = () => `u${++n}`

describe('Todoist -> QuestGuide', () => {
  it('maps labels to size and tags, p1 to p1', () => {
    const f = fromItem(item({ labels: ['home', 'M', 'commit'], priority: 4, description: 'details' }), 'Finance')
    expect(f).toEqual({ title: 'Pay bill', notes: 'details', project: 'Finance', tags: ['home'], priority: 1, size: 'M' })
  })

  it('diff ignores tag order and reports only changes', () => {
    const t: Task = task({ tags: ['a', 'b'], priority: 2 })
    expect(diff(t, { ...t, tags: ['b', 'a'] })).toEqual({})
    expect(diff(t, { ...t, title: 'New', priority: 1 })).toEqual({ title: 'New', priority: 1 })
  })

  it('orders parents before children', () => {
    const xs = [item({ id: 'c', parent_id: 'b' }), item({ id: 'a' }), item({ id: 'b', parent_id: 'a' })]
    expect(parentsFirst(xs, (i) => i.id, (i) => i.parent_id).map((i) => i.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('due date', () => {
  it('sends only real plan changes', () => {
    expect(dueChange('2026-12-11', null, T)).toEqual({ date: '2026-12-11' })
    expect(dueChange(null, { date: '2026-12-11' }, T)).toBeNull()
    expect(dueChange('2026-12-11', { date: '2026-12-11T09:00:00' }, T)).toBeUndefined() // keeps the time
    expect(dueChange(null, { date: '2026-12-01' }, T)).toBeUndefined() // overdue stays
    expect(dueChange(null, { date: '2026-12-01' }, T, true)).toBeNull() // …unless sent to Someday in Loose ends
    expect(dueChange('2026-12-12', { date: '2026-12-11', is_recurring: true }, T)).toBeUndefined()
  })
})

describe('QuestGuide -> Todoist', () => {
  it('new task: item_add keyed by the task id, plus close when done', () => {
    const t = task({ size: 'S', tags: ['home'], priority: 1, done_at: '2026-12-10T12:00:00Z' })
    const { commands, next } = pushCommands(t, { ...ctx, plannedDay: T, committed: true }, uuid)
    expect(commands[0]).toEqual({
      type: 'item_add',
      uuid: 't1',
      temp_id: 't1',
      args: { content: 'Pay bill', description: '', labels: ['home', 'S', 'commit'], priority: 4, project_id: 'inbox', due: { date: T } },
    })
    expect(commands[1]).toMatchObject({ type: 'item_close', args: { id: 't1' } })
    expect(next.checked).toBe(true)
  })

  it('linked task in sync with its snapshot: no commands', () => {
    const snap = snapshotOf(item({ project_id: 'inbox', priority: 1 }))
    expect(pushCommands(task({ todoist_id: 'i1', todoist: snap }), ctx, uuid).commands).toEqual([])
  })

  it('sends only what changed: update, move, close', () => {
    const snap = snapshotOf(item({ project_id: 'inbox', priority: 1 }))
    const t = task({ todoist_id: 'i1', todoist: snap, title: 'Pay water bill', done_at: '2026-12-10T12:00:00Z' })
    const { commands, next } = pushCommands(t, { ...ctx, projectId: 'p2' }, uuid)
    expect(commands.map((c) => [c.type, c.args])).toEqual([
      ['item_update', { id: 'i1', content: 'Pay water bill' }],
      ['item_move', { id: 'i1', project_id: 'p2' }],
      ['item_close', { id: 'i1' }],
    ])
    expect(next).toMatchObject({ content: 'Pay water bill', project_id: 'p2', checked: true })
  })

  it('recurring item: closed once per completion, date never sent', () => {
    const snap = snapshotOf(item({ project_id: 'inbox', priority: 1, due: { date: '2026-12-10', is_recurring: true } }))
    const t = task({ todoist_id: 'i1', todoist: snap, done_at: '2026-12-10T12:00:00Z' })
    const first = pushCommands(t, { ...ctx, plannedDay: '2026-12-11' }, uuid)
    expect(first.commands.map((c) => c.type)).toEqual(['item_close'])
    expect(pushCommands({ ...t, todoist: first.next }, ctx, uuid).commands).toEqual([])
  })
})
