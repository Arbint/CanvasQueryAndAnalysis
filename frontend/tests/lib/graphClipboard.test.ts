import type { Edge, Node } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { copySelection, pasteClipboard } from '../../src/components/NodeGraph/graphClipboard'

const node = (id: string, x: number, y: number, extra: Partial<Node> = {}): Node => ({
  id, type: 'unionNode', position: { x, y }, data: { inputCount: 3 }, ...extra,
})
const edge = (source: string, target: string): Edge => ({ id: `${source}-${target}`, source, target, targetHandle: 'in-0' })

describe('graphClipboard', () => {
  const nodes = [
    node('a', 100, 50, { selected: true }),
    node('b', 300, 80, { selected: true }),
    node('c', 500, 0),
    node('out', 700, 0, { type: 'outputNode', selected: true }),
  ]
  const edges = [edge('a', 'b'), edge('b', 'c'), edge('b', 'out')]

  it('copies the selected nodes (not Output) and only the connections between them', () => {
    const copied = copySelection(nodes, edges)!
    expect(copied.nodes.map((n) => n.id)).toEqual(['a', 'b'])
    expect(copied.edges.map((e) => e.id)).toEqual(['a-b'])
    expect(copied.nodes[0].selected).toBeUndefined()
  })

  it('copies nothing when nothing (or only Output) is selected', () => {
    expect(copySelection(nodes.map((n) => ({ ...n, selected: n.type === 'outputNode' })), edges)).toBeNull()
  })

  it('pastes with new ids, reconnected, with the group top-left at the paste point', () => {
    const pasted = pasteClipboard(copySelection(nodes, edges)!, { x: 1000, y: 1000 })
    const [a, b] = pasted.nodes
    expect(a.id).not.toBe('a')
    expect(b.id).not.toBe('b')
    expect(a.position).toEqual({ x: 1000, y: 1000 })
    expect(b.position).toEqual({ x: 1200, y: 1030 })
    expect(a.data).toEqual({ inputCount: 3 })
    expect(pasted.nodes.every((n) => n.selected)).toBe(true)
    expect(pasted.edges).toHaveLength(1)
    expect(pasted.edges[0]).toMatchObject({ source: a.id, target: b.id, targetHandle: 'in-0' })
    expect(pasted.edges[0].id).not.toBe('a-b')
  })

  it('gives each paste its own ids', () => {
    const copied = copySelection(nodes, edges)!
    const first = pasteClipboard(copied, { x: 0, y: 0 })
    const second = pasteClipboard(copied, { x: 0, y: 0 })
    expect(first.nodes[0].id).not.toBe(second.nodes[0].id)
  })
})
