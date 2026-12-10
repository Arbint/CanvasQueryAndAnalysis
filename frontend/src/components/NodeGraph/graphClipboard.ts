import type { Edge, Node } from '@xyflow/react'
import { uniqueId } from '../../lib/ids'
import { OUTPUT_NODE_TYPE } from './graphEngine'

/** Copied nodes and the connections among them, in flow coordinates. */
export interface GraphClipboard {
  nodes: Node[]
  edges: Edge[]
}

/**
 * One clipboard for the page, shared by the Aggregation Graph and the Trend
 * Analysis graph editor, so nodes can be copied from one into the other.
 */
let clipboard: GraphClipboard | null = null

export const readGraphClipboard = () => clipboard
export const writeGraphClipboard = (value: GraphClipboard | null) => {
  clipboard = value
}

/**
 * The selected nodes and the connections between them. The Output node is
 * left out: a graph has exactly one. Null when there is nothing to copy.
 */
export function copySelection(nodes: Node[], edges: Edge[]): GraphClipboard | null {
  const copied = nodes.filter((n) => n.selected && n.type !== OUTPUT_NODE_TYPE)
  if (copied.length === 0) return null
  const ids = new Set(copied.map((n) => n.id))
  return {
    nodes: copied.map(({ id, type, position, data, style, width, height, zIndex }) => ({
      id,
      type,
      position: { ...position },
      data: { ...data },
      style: style ? { ...style } : undefined,
      width,
      height,
      zIndex,
    })),
    edges: edges
      .filter((e) => ids.has(e.source) && ids.has(e.target))
      .map(({ id, source, sourceHandle, target, targetHandle, type, data }) => ({
        id, source, sourceHandle, target, targetHandle, type, data,
      })),
  }
}

/**
 * Fresh copies of the clipboard, with new ids, placed so the copied group's
 * top-left corner lands on `at`. The pasted nodes come selected.
 */
export function pasteClipboard(copied: GraphClipboard, at: { x: number; y: number }): GraphClipboard {
  const left = Math.min(...copied.nodes.map((n) => n.position.x))
  const top = Math.min(...copied.nodes.map((n) => n.position.y))
  const idMap = new Map(copied.nodes.map((n) => [n.id, uniqueId('node')]))
  return {
    nodes: copied.nodes.map((n) => ({
      ...n,
      id: idMap.get(n.id)!,
      position: { x: n.position.x - left + at.x, y: n.position.y - top + at.y },
      data: { ...n.data },
      selected: true,
    })),
    edges: copied.edges.map((e) => ({
      ...e,
      id: uniqueId('edge'),
      source: idMap.get(e.source)!,
      target: idMap.get(e.target)!,
    })),
  }
}
