import type { Edge, Node } from '@xyflow/react'
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { canRedo, canUndo, recordGraph, restorableGraph, stepHistory, type GraphHistory } from './graphHistory'

/** Changes this close together (a drag, typing a label) become one undo step. */
const SETTLE_MS = 300

interface UseGraphHistoryArgs {
  nodes: Node[]
  edges: Edge[]
  setNodes: Dispatch<SetStateAction<Node[]>>
  setEdges: Dispatch<SetStateAction<Edge[]>>
}

/** Undo / redo for a node graph, recorded from the graph's state as it changes. */
export function useGraphHistory({ nodes, edges, setNodes, setEdges }: UseGraphHistoryArgs) {
  const historyRef = useRef<GraphHistory | null>(null)
  const latestRef = useRef({ nodes, edges })
  const pendingRef = useRef<number | null>(null)
  // Bumped whenever the history changes, so the Undo / Redo buttons update.
  const [, setRevision] = useState(0)

  latestRef.current = { nodes, edges }

  const record = useCallback(() => {
    if (pendingRef.current != null) {
      window.clearTimeout(pendingRef.current)
      pendingRef.current = null
    }
    const before = historyRef.current
    historyRef.current = recordGraph(before, latestRef.current)
    if (!before || before.index !== historyRef.current.index || before.entries.length !== historyRef.current.entries.length) {
      setRevision((r) => r + 1)
    }
  }, [])

  useEffect(() => {
    if (!historyRef.current) {
      record()
      return
    }
    if (pendingRef.current != null) window.clearTimeout(pendingRef.current)
    pendingRef.current = null
    // Wait for a drag or resize to finish: it is recorded once, where it ends.
    if (nodes.some((node) => node.dragging || node.resizing)) return
    pendingRef.current = window.setTimeout(record, SETTLE_MS)
  }, [nodes, edges, record])

  useEffect(() => () => {
    if (pendingRef.current != null) window.clearTimeout(pendingRef.current)
  }, [])

  const step = useCallback((direction: -1 | 1) => {
    // An edit still settling is recorded first, so undo takes it back.
    if (pendingRef.current != null) record()
    const next = stepHistory(historyRef.current, direction)
    if (!next) return
    historyRef.current = next
    const graph = restorableGraph(next)
    setNodes(graph.nodes)
    setEdges(graph.edges)
    setRevision((r) => r + 1)
  }, [record, setNodes, setEdges])

  const undo = useCallback(() => step(-1), [step])
  const redo = useCallback(() => step(1), [step])

  return {
    undo,
    redo,
    canUndo: canUndo(historyRef.current),
    canRedo: canRedo(historyRef.current),
  }
}
