import {
  Background,
  Controls,
  Panel,
  ReactFlow,
  SelectionMode,
  addEdge,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type OnEdgesChange,
  type OnNodeDrag,
  type OnNodesChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useCallback, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import type { Student } from '../../api/types'
import { uniqueId } from '../../lib/ids'
import { OUTPUT_NODE_TYPE, evaluateGraph, isSourceNodeType } from './graphEngine'
import { CommentBoxNode } from './nodes/CommentBoxNode'
import { CourseCollectionNode } from './nodes/CourseCollectionNode'
import { CourseNode } from './nodes/CourseNode'
import { DiffNode } from './nodes/DiffNode'
import { IntersectNode } from './nodes/IntersectNode'
import { OutputNode } from './nodes/OutputNode'
import { SubtractNode } from './nodes/SubtractNode'
import { UnionNode } from './nodes/UnionNode'
import { NodePalette } from './NodePalette'
import { copySelection, pasteClipboard, readGraphClipboard, writeGraphClipboard } from './graphClipboard'
import { useGraphHistory } from './useGraphHistory'
import './NodeGraph.css'

const NODE_TYPE_MAP = {
  commentBoxNode: CommentBoxNode,
  courseNode: CourseNode,
  courseCollectionNode: CourseCollectionNode,
  unionNode: UnionNode,
  intersectNode: IntersectNode,
  subtractNode: SubtractNode,
  diffNode: DiffNode,
  outputNode: OutputNode,
}

const nextId = () => uniqueId('node')

const COMMENT_BOX_WIDTH = 420
const COMMENT_BOX_HEIGHT = 260

type CommentBoxData = Record<string, unknown> & {
  childIds?: string[]
}

/** How a finished marquee combines with the selection that existed before it. */
type MarqueeMode = 'replace' | 'add' | 'remove'

type MarqueeSnapshot = {
  mode: MarqueeMode
  selectedIds: Set<string>
}

/**
 * Left-drag on empty canvas draws the marquee; the middle and right buttons
 * pan, as in Unreal's blueprint editor.
 */
const PAN_BUTTONS = [1, 2]

/** How far the canvas zooms out (React Flow's default stops at 0.5). */
const MIN_ZOOM = 0.1

/** A right-button press that moves further than this is a pan, not a click. */
const RIGHT_CLICK_SLOP = 4

/** Room the Tab search needs (search box plus a full list). */
const PALETTE_SIZE = { width: 300, height: 360 }

/** Room the right-click menu needs, to keep it inside the canvas. */
const CONTEXT_MENU_SIZE = { width: 170, height: 80 }

/** Text fields keep their own keyboard shortcuts and context menu. */
const isTextTarget = (target: EventTarget | null) =>
  !!(target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')

type DragGroup = {
  commentId: string
  origin: { x: number; y: number }
  children: { id: string; position: { x: number; y: number } }[]
}

function getNodeSize(node: Node) {
  return {
    width: node.measured?.width ?? node.width ?? (node.type === 'commentBoxNode' ? COMMENT_BOX_WIDTH : 180),
    height: node.measured?.height ?? node.height ?? (node.type === 'commentBoxNode' ? COMMENT_BOX_HEIGHT : 96),
  }
}

function nodeCenterIsInsideComment(node: Node, comment: Node) {
  if (node.id === comment.id || node.type === 'commentBoxNode') return false
  const nodeSize = getNodeSize(node)
  const commentSize = getNodeSize(comment)
  const center = {
    x: node.position.x + nodeSize.width / 2,
    y: node.position.y + nodeSize.height / 2,
  }
  return (
    center.x >= comment.position.x &&
    center.x <= comment.position.x + commentSize.width &&
    center.y >= comment.position.y &&
    center.y <= comment.position.y + commentSize.height
  )
}

function getContainedNodeIds(nodes: Node[], comment: Node) {
  return nodes
    .filter((node) => nodeCenterIsInsideComment(node, comment))
    .map((node) => node.id)
}

function refreshCommentMembership(nodes: Node[]) {
  return nodes.map((node) => {
    if (node.type !== 'commentBoxNode') return node
    return {
      ...node,
      data: {
        ...node.data,
        childIds: getContainedNodeIds(nodes, node),
      } satisfies CommentBoxData,
    }
  })
}

export interface GraphCanvasProps {
  nodes: Node[]
  edges: Edge[]
  setNodes: Dispatch<SetStateAction<Node[]>>
  setEdges: Dispatch<SetStateAction<Edge[]>>
  onNodesChange: OnNodesChange<Node>
  onEdgesChange: OnEdgesChange<Edge>
  /** Double-clicking a node hands its students here. */
  onShowStudents: (students: Student[]) => void
  /**
   * Whether this canvas takes the Delete key. React Flow listens on the whole
   * document, so a hidden canvas must not, or it would delete its selection.
   */
  keyboardActive: boolean
  /** Extra React Flow children (panels). */
  children?: ReactNode
}

/**
 * The node editor: nodes, connections, Tab palette, comment boxes, marquee
 * selection, undo / redo and double-click to show a node's students. Used by the
 * Aggregation Graph tab and the Trend Analysis graph editor; it must be
 * rendered inside its own ReactFlowProvider.
 */
export function GraphCanvas({
  nodes,
  edges,
  setNodes,
  setEdges,
  onNodesChange,
  onEdgesChange,
  onShowStudents,
  keyboardActive,
  children,
}: GraphCanvasProps) {
  const [palette, setPalette] = useState<{ screenPos: { x: number; y: number }; flowPos: { x: number; y: number } } | null>(null)
  const flowRef = useRef<HTMLDivElement>(null)
  const dragGroupRef = useRef<DragGroup | null>(null)
  const marqueeRef = useRef<MarqueeSnapshot | null>(null)
  const rightDownRef = useRef<{ x: number; y: number } | null>(null)
  const [contextMenu, setContextMenu] = useState<{
    screenPos: { x: number; y: number }
    flowPos: { x: number; y: number }
  } | null>(null)
  const { screenToFlowPosition } = useReactFlow()
  const history = useGraphHistory({ nodes, edges, setNodes, setEdges })
  const { undo, redo } = history

  // Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z). Listened for on the document, like
  // React Flow's Delete, and only by the visible canvas. Text fields keep
  // their own undo.
  useEffect(() => {
    if (!keyboardActive) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      if (isTextTarget(e.target)) return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault()
        redo()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [keyboardActive, undo, redo])

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) => {
        const filtered = eds.filter(
          (e) => !(e.target === connection.target && e.targetHandle === connection.targetHandle)
        )
        return addEdge(connection, filtered)
      })
    },
    [setEdges]
  )

  type FlowDiv = HTMLDivElement & {
    _lastFlowPos?: { x: number; y: number }
    _lastScreenPos?: { x: number; y: number }
  }

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const rect = flowRef.current?.getBoundingClientRect()
    if (!rect) return
    const el = flowRef.current as FlowDiv
    el._lastFlowPos = screenToFlowPosition({ x: e.clientX, y: e.clientY })
    el._lastScreenPos = { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }, [screenToFlowPosition])

  // --- Copy / paste ---

  const copy = useCallback(() => {
    const copied = copySelection(nodes, edges)
    if (copied) writeGraphClipboard(copied)
  }, [nodes, edges])

  /** Pastes at a flow position, or at the cursor (or the view's middle). */
  const paste = useCallback((at?: { x: number; y: number }) => {
    const copied = readGraphClipboard()
    if (!copied) return
    let position = at ?? (flowRef.current as FlowDiv | null)?._lastFlowPos
    if (!position) {
      const rect = flowRef.current?.getBoundingClientRect()
      position = screenToFlowPosition(rect
        ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        : { x: window.innerWidth / 2, y: window.innerHeight / 2 })
    }
    const pasted = pasteClipboard(copied, position)
    setNodes((current) => refreshCommentMembership([
      ...current.map((n) => (n.selected ? { ...n, selected: false } : n)),
      ...pasted.nodes,
    ]))
    setEdges((current) => [
      ...current.map((e) => (e.selected ? { ...e, selected: false } : e)),
      ...pasted.edges,
    ])
  }, [screenToFlowPosition, setNodes, setEdges])

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    if (isTextTarget(e.target)) return
    e.preventDefault()
    const down = rightDownRef.current
    rightDownRef.current = null
    // A right-drag pans the canvas; only a right-click opens the menu.
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > RIGHT_CLICK_SLOP) return
    const rect = flowRef.current?.getBoundingClientRect()
    if (!rect) return
    // Right-clicking a node outside the selection copies just that node.
    const nodeId = (e.target as HTMLElement).closest?.('.react-flow__node')?.getAttribute('data-id')
    if (nodeId && !nodes.find((n) => n.id === nodeId)?.selected) {
      setNodes((current) => current.map((n) => {
        const selected = n.id === nodeId
        return !!n.selected === selected ? n : { ...n, selected }
      }))
    }
    setPalette(null)
    setContextMenu({
      // Kept inside the canvas so the menu is never cut off at an edge.
      screenPos: {
        x: Math.max(0, Math.min(e.clientX - rect.left, rect.width - CONTEXT_MENU_SIZE.width)),
        y: Math.max(0, Math.min(e.clientY - rect.top, rect.height - CONTEXT_MENU_SIZE.height)),
      },
      flowPos: screenToFlowPosition({ x: e.clientX, y: e.clientY }),
    })
  }, [nodes, setNodes, screenToFlowPosition])

  // The menu closes on any press outside it, anywhere on the page.
  useEffect(() => {
    if (!contextMenu) return
    const close = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.('.graph-context-menu')) setContextMenu(null)
    }
    document.addEventListener('pointerdown', close, true)
    return () => document.removeEventListener('pointerdown', close, true)
  }, [contextMenu])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !isTextTarget(e.target)) {
        const key = e.key.toLowerCase()
        if (key === 'c') {
          e.preventDefault()
          copy()
          return
        }
        if (key === 'v') {
          e.preventDefault()
          paste()
          return
        }
      }
      if (e.key === 'Tab' && !palette) {
        e.preventDefault()
        const el = flowRef.current as FlowDiv
        const cursor = el._lastScreenPos ?? { x: 100, y: 100 }
        // Kept inside the canvas so the search box and its list stay visible.
        const screenPos = {
          x: Math.max(0, Math.min(cursor.x, el.clientWidth - PALETTE_SIZE.width)),
          y: Math.max(0, Math.min(cursor.y, el.clientHeight - PALETTE_SIZE.height)),
        }
        const flowPos = el._lastFlowPos ?? screenToFlowPosition({ x: screenPos.x, y: screenPos.y })
        setPalette({ screenPos, flowPos })
      }
      if (e.key === 'Escape') {
        setPalette(null)
        setContextMenu(null)
      }
    },
    [palette, screenToFlowPosition, copy, paste]
  )

  const handlePaletteSelect = useCallback(
    (type: string, initialData?: Record<string, unknown>) => {
      if (!palette) return
      const newNode: Node = {
        id: nextId(),
        type,
        position: palette.flowPos,
        data: type === 'commentBoxNode'
          ? { label: 'Comment', color: 'amber', childIds: [] } satisfies CommentBoxData
          : { ...initialData },
        style: type === 'commentBoxNode'
          ? { width: COMMENT_BOX_WIDTH, height: COMMENT_BOX_HEIGHT }
          : undefined,
        zIndex: type === 'commentBoxNode' ? 0 : 1,
      }
      setNodes((ns) => [...ns, newNode])
      setPalette(null)
      flowRef.current?.focus()
    },
    [palette, setNodes]
  )

  const handlePaletteClose = useCallback((refocus: boolean) => {
    setPalette(null)
    // Tab / Escape hand the keyboard back to the canvas, so Tab reopens it.
    if (refocus) flowRef.current?.focus()
  }, [])

  const handleNodeDragStart: OnNodeDrag<Node> = useCallback(
    (_, node) => {
      if (node.type !== 'commentBoxNode') {
        dragGroupRef.current = null
        return
      }
      const childIds = getContainedNodeIds(nodes, node)
      dragGroupRef.current = {
        commentId: node.id,
        origin: node.position,
        children: nodes
          .filter((candidate) => childIds.includes(candidate.id))
          .map((candidate) => ({ id: candidate.id, position: candidate.position })),
      }
    },
    [nodes]
  )

  const handleNodeDrag: OnNodeDrag<Node> = useCallback(
    (_, node) => {
      const dragGroup = dragGroupRef.current
      if (!dragGroup || dragGroup.commentId !== node.id) return
      const delta = {
        x: node.position.x - dragGroup.origin.x,
        y: node.position.y - dragGroup.origin.y,
      }
      setNodes((currentNodes) => currentNodes.map((currentNode) => {
        const child = dragGroup.children.find((candidate) => candidate.id === currentNode.id)
        if (!child) return currentNode
        return {
          ...currentNode,
          position: {
            x: child.position.x + delta.x,
            y: child.position.y + delta.y,
          },
        }
      }))
    },
    [setNodes]
  )

  const handleNodeDragStop: OnNodeDrag<Node> = useCallback(
    () => {
      dragGroupRef.current = null
      setNodes((currentNodes) => refreshCommentMembership(currentNodes))
    },
    [setNodes]
  )

  // React Flow clears the selection as soon as a marquee starts, so remember
  // the selection and the modifier at pointer-down (before React Flow sees it)
  // and merge them back in when the marquee ends.
  const handlePointerDownCapture = useCallback(
    (e: React.PointerEvent) => {
      if (e.button === 2) rightDownRef.current = { x: e.clientX, y: e.clientY }
      if (e.button !== 0) return
      const mode: MarqueeMode = e.ctrlKey || e.metaKey ? 'remove' : e.shiftKey ? 'add' : 'replace'
      marqueeRef.current = {
        mode,
        selectedIds: new Set(nodes.filter((n) => n.selected).map((n) => n.id)),
      }
    },
    [nodes]
  )

  const handleSelectionEnd = useCallback(() => {
    const snapshot = marqueeRef.current
    marqueeRef.current = null
    if (!snapshot || snapshot.mode === 'replace') return
    setNodes((currentNodes) => currentNodes.map((node) => {
      const boxed = !!node.selected
      const before = snapshot.selectedIds.has(node.id)
      const selected = snapshot.mode === 'add' ? before || boxed : before && !boxed
      return selected === boxed ? node : { ...node, selected }
    }))
    if (snapshot.mode === 'remove') {
      // Drop edge highlights the marquee added; edges are re-selected by
      // clicking them, not by box.
      setEdges((currentEdges) => currentEdges.map((edge) => (edge.selected ? { ...edge, selected: false } : edge)))
    }
  }, [setNodes, setEdges])

  const handleNodeDoubleClick: NodeMouseHandler = useCallback(
    (_, node) => {
      if (node.type === 'commentBoxNode') return
      const sourceStudents: Record<string, Student[]> = {}
      for (const n of nodes) {
        if (isSourceNodeType(n.type)) {
          sourceStudents[n.id] = ((n.data as Record<string, unknown>).students as Student[] | undefined) ?? []
        }
      }
      try {
        const results = evaluateGraph(nodes, edges, sourceStudents)
        onShowStudents(results[node.id] ?? [])
      } catch {
        onShowStudents([])
      }
    },
    [nodes, edges, onShowStudents]
  )

  return (
    <div
      ref={flowRef}
      className="node-graph"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseMove={handleMouseMove}
      onPointerDownCapture={handlePointerDownCapture}
      onContextMenu={handleContextMenu}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStart={handleNodeDragStart}
        onNodeDrag={handleNodeDrag}
        onNodeDragStop={handleNodeDragStop}
        onNodeDoubleClick={handleNodeDoubleClick}
        nodeTypes={NODE_TYPE_MAP}
        selectionOnDrag
        panOnDrag={PAN_BUTTONS}
        selectionMode={SelectionMode.Full}
        onSelectionEnd={handleSelectionEnd}
        multiSelectionKeyCode={['Shift', 'Control', 'Meta']}
        deleteKeyCode={keyboardActive ? 'Delete' : null}
        minZoom={MIN_ZOOM}
        fitView
      >
        <Background />
        <Controls />
        <Panel position="top-left" className="node-graph__config">
          <button
            className="node-graph__config-btn"
            title="Undo (Ctrl+Z)"
            onClick={undo}
            disabled={!history.canUndo}
          >
            Undo
          </button>
          <button
            className="node-graph__config-btn"
            title="Redo (Ctrl+Y or Ctrl+Shift+Z)"
            onClick={redo}
            disabled={!history.canRedo}
          >
            Redo
          </button>
        </Panel>
        {children}
      </ReactFlow>
      {palette && (
        <NodePalette
          position={palette.screenPos}
          onSelect={handlePaletteSelect}
          onClose={handlePaletteClose}
        />
      )}
      {contextMenu && (
        <div
          className="graph-context-menu"
          role="menu"
          style={{ left: contextMenu.screenPos.x, top: contextMenu.screenPos.y }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            className="graph-context-menu__item"
            role="menuitem"
            disabled={!nodes.some((n) => n.selected && n.type !== OUTPUT_NODE_TYPE)}
            onClick={() => {
              copy()
              setContextMenu(null)
            }}
          >
            Copy<span className="graph-context-menu__key">Ctrl+C</span>
          </button>
          <button
            className="graph-context-menu__item"
            role="menuitem"
            disabled={!readGraphClipboard()}
            onClick={() => {
              paste(contextMenu.flowPos)
              setContextMenu(null)
            }}
          >
            Paste<span className="graph-context-menu__key">Ctrl+V</span>
          </button>
        </div>
      )}
    </div>
  )
}
