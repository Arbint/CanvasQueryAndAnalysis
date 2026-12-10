import type { Edge, Node } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { canRedo, canUndo, recordGraph, restorableGraph, stepHistory } from '../../src/components/NodeGraph/graphHistory'

const node = (id: string, x = 0, data: Record<string, unknown> = {}): Node => ({ id, type: 'unionNode', position: { x, y: 0 }, data })
const edge = (source: string, target: string): Edge => ({ id: `${source}-${target}`, source, target })

describe('graphHistory', () => {
  it('starts with one entry and nothing to undo or redo', () => {
    const h = recordGraph(null, { nodes: [node('a')], edges: [] })
    expect(h.entries).toHaveLength(1)
    expect(canUndo(h)).toBe(false)
    expect(canRedo(h)).toBe(false)
  })

  it('pushes real edits and undoes / redoes through them', () => {
    let h = recordGraph(null, { nodes: [node('a')], edges: [] })
    h = recordGraph(h, { nodes: [node('a'), node('b')], edges: [] })
    h = recordGraph(h, { nodes: [node('a'), node('b')], edges: [edge('a', 'b')] })
    expect(h.index).toBe(2)

    const back = stepHistory(h, -1)!
    expect(restorableGraph(back).edges).toHaveLength(0)
    const forward = stepHistory(back, 1)!
    expect(restorableGraph(forward).edges).toHaveLength(1)
    expect(stepHistory(forward, 1)).toBeNull()
  })

  it('ignores selection and fetched students, keeping the newest data in place', () => {
    let h = recordGraph(null, { nodes: [node('a')], edges: [] })
    h = recordGraph(h, { nodes: [{ ...node('a'), selected: true }], edges: [] })
    h = recordGraph(h, { nodes: [node('a', 0, { students: [{ id: 1 }] })], edges: [] })
    expect(h.entries).toHaveLength(1)
    expect(h.entries[0].graph.nodes[0].data.students).toEqual([{ id: 1 }])
  })

  it('drops redo steps after a new edit', () => {
    let h = recordGraph(null, { nodes: [node('a')], edges: [] })
    h = recordGraph(h, { nodes: [node('a', 10)], edges: [] })
    h = stepHistory(h, -1)!
    h = recordGraph(h, { nodes: [node('a', 50)], edges: [] })
    expect(h.entries.map((e) => e.graph.nodes[0].position.x)).toEqual([0, 50])
    expect(canRedo(h)).toBe(false)
  })

  it('caps the history length', () => {
    let h = recordGraph(null, { nodes: [node('a', 0)], edges: [] }, 3)
    for (let x = 1; x <= 5; x++) h = recordGraph(h, { nodes: [node('a', x)], edges: [] }, 3)
    expect(h.entries.map((e) => e.graph.nodes[0].position.x)).toEqual([3, 4, 5])
    expect(h.index).toBe(2)
  })

  it('restores with nothing selected', () => {
    const h = recordGraph(null, { nodes: [{ ...node('a'), selected: true }], edges: [{ ...edge('a', 'b'), selected: true }] })
    const g = restorableGraph(h)
    expect(g.nodes[0].selected).toBe(false)
    expect(g.edges[0].selected).toBe(false)
  })
})
