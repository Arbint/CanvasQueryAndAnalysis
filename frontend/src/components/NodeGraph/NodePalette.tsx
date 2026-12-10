import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { Course } from '../../api/types'
import { matchesKeywords } from '../../lib/keywordSearch'
import { useScopedCourses } from './graphScope'
import './NodeGraph.css'

interface NodePaletteProps {
  position: { x: number; y: number }
  /** Creates a node of this type; `data` starts it with settings (e.g. a chosen course). */
  onSelect: (type: string, data?: Record<string, unknown>) => void
  /** `refocus`: give the keyboard back to the canvas (Tab / Escape). */
  onClose: (refocus: boolean) => void
}

const NODE_TYPES = [
  { type: 'commentBoxNode', label: 'Comment Box' },
  { type: 'courseNode', label: 'Course' },
  { type: 'courseCollectionNode', label: 'Course Collection' },
  { type: 'unionNode', label: 'Union' },
  { type: 'intersectNode', label: 'Intersect' },
  { type: 'subtractNode', label: 'Subtract' },
  { type: 'diffNode', label: 'Diff' },
]

/** Most courses listed at once; typing more narrows the list. */
const MAX_COURSE_RESULTS = 50

type PaletteItem =
  | { kind: 'node'; key: string; type: string; label: string }
  | { kind: 'course'; key: string; course: Course }

/**
 * The Tab search: node types, plus (once something is typed) courses from the
 * course list, which become a Course node with that course already chosen.
 */
export function NodePalette({ position, onSelect, onClose }: NodePaletteProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const courses = useScopedCourses()

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // A left click anywhere outside the palette closes it.
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (e.button > 0) return // right-drag pans; only a left click closes
      if (!rootRef.current?.contains(e.target as globalThis.Node)) onClose(false)
    }
    document.addEventListener('pointerdown', close, true)
    return () => document.removeEventListener('pointerdown', close, true)
  }, [onClose])

  const nodeItems = NODE_TYPES.filter((n) => n.label.toLowerCase().includes(query.trim().toLowerCase()))
  const matchedCourses = useMemo(
    () => (query.trim()
      ? courses.filter((c) => matchesKeywords(query, c.name, c.course_code, c.instructor, c.term_name))
      : []),
    [courses, query],
  )
  const shownCourses = matchedCourses.slice(0, MAX_COURSE_RESULTS)
  const items: PaletteItem[] = [
    ...nodeItems.map((n) => ({ kind: 'node' as const, key: n.type, ...n })),
    ...shownCourses.map((course) => ({ kind: 'course' as const, key: `course-${course.id}`, course })),
  ]
  const active = Math.min(activeIndex, Math.max(items.length - 1, 0))

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [active, query])

  const choose = (item: PaletteItem) => {
    if (item.kind === 'node') onSelect(item.type)
    else onSelect('courseNode', { selectedCourseId: item.course.id })
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      e.stopPropagation()
      onClose(true)
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (items.length === 0) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((active + step + items.length) % items.length)
      return
    }
    if (e.key === 'Enter' && items.length > 0) {
      e.preventDefault()
      choose(items[active])
    }
  }

  const renderItem = (item: PaletteItem, index: number) => (
    <li key={item.key}>
      <button
        className={`node-palette__item${item.kind === 'course' ? ' node-palette__item--course' : ''}`}
        data-active={index === active}
        onMouseEnter={() => setActiveIndex(index)}
        onClick={() => choose(item)}
      >
        {item.kind === 'node' ? item.label : (
          <>
            <span className="node-palette__course-name">
              {item.course.course_code ? `${item.course.course_code} · ` : ''}{item.course.name}
            </span>
            <span className="node-palette__course-meta">
              {[item.course.instructor, item.course.term_name].filter(Boolean).join(' · ')}
            </span>
          </>
        )}
      </button>
    </li>
  )

  return (
    <div
      ref={rootRef}
      className="node-palette"
      style={{ left: position.x, top: position.y }}
      onKeyDown={handleKeyDown}
    >
      <input
        ref={inputRef}
        className="node-palette__search"
        placeholder="Search node or course…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActiveIndex(0)
        }}
      />
      <ul className="node-palette__list" ref={listRef}>
        {nodeItems.map((_, i) => renderItem(items[i], i))}
        {shownCourses.length > 0 && (
          <li className="node-palette__heading" aria-hidden="true">
            Courses{matchedCourses.length > shownCourses.length
              ? ` (first ${shownCourses.length} of ${matchedCourses.length})`
              : ''}
          </li>
        )}
        {shownCourses.map((_, i) => renderItem(items[nodeItems.length + i], nodeItems.length + i))}
        {items.length === 0 && (
          <li className="node-palette__empty">
            {courses.length === 0 ? 'No matching nodes. Search for courses to find them here too.' : 'No matching nodes or courses'}
          </li>
        )}
      </ul>
    </div>
  )
}
