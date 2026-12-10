import type { Edge, Node } from '@xyflow/react'
import { cleanGraphSnapshot } from '../../lib/sessionPersistence'

export interface GraphState {
  nodes: Node[]
  edges: Edge[]
}

interface HistoryEntry {
  /** The graph in saved form: two states with the same key are the same edit. */
  key: string
  graph: GraphState
}

export interface GraphHistory {
  entries: HistoryEntry[]
  /** The entry the canvas currently shows. */
  index: number
}

export const HISTORY_LIMIT = 100

/**
 * Comparable form of a graph. Selection, dragging, measured sizes and fetched
 * students are left out, so only real edits (nodes, positions, sizes, settings,
 * connections) count as a new undo step.
 */
export const graphHistoryKey = (graph: GraphState) => JSON.stringify(cleanGraphSnapshot(graph))

/**
 * Records the canvas's current graph. A new edit drops any redo steps and is
 * pushed; a graph that differs only in runtime data (e.g. students that just
 * arrived) replaces the current entry, so undoing back to it keeps that data.
 */
export function recordGraph(history: GraphHistory | null, graph: GraphState, limit = HISTORY_LIMIT): GraphHistory {
  const entry = { key: graphHistoryKey(graph), graph }
  if (!history) return { entries: [entry], index: 0 }
  const current = history.entries[history.index]
  if (current.key === entry.key) {
    const entries = history.entries.slice()
    entries[history.index] = entry
    return { entries, index: history.index }
  }
  const entries = [...history.entries.slice(0, history.index + 1), entry].slice(-limit)
  return { entries, index: entries.length - 1 }
}

export const canUndo = (history: GraphHistory | null) => !!history && history.index > 0
export const canRedo = (history: GraphHistory | null) => !!history && history.index < history.entries.length - 1

/** Moves through the history; null when there is nowhere to go. */
export function stepHistory(history: GraphHistory | null, direction: -1 | 1): GraphHistory | null {
  if (!history) return null
  const index = history.index + direction
  if (index < 0 || index >= history.entries.length) return null
  return { entries: history.entries, index }
}

/** A history entry ready to put back on the canvas: nothing selected or mid-drag. */
export function restorableGraph(history: GraphHistory): GraphState {
  const { graph } = history.entries[history.index]
  return {
    nodes: graph.nodes.map((node) => ({ ...node, selected: false, dragging: false })),
    edges: graph.edges.map((edge) => ({ ...edge, selected: false })),
  }
}
