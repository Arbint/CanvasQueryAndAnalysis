import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NodePalette } from '../../src/components/NodeGraph/NodePalette'
import { useAppStore } from '../../src/store/appStore'
import type { Course } from '../../src/api/types'

const course = (id: number, name: string, code: string): Course => ({
  id, name, course_code: code, instructor: 'Dr. Smith', term_name: 'Fall 2026', student_count: null,
})

describe('NodePalette', () => {
  beforeEach(() => {
    useAppStore.setState({
      courses: [course(1, 'Intro to Game Design', 'ANGD-1315'), course(2, 'Calculus I', 'MATH-2413')],
    })
  })

  it('lists matching courses and creates a Course node with that course chosen', () => {
    const onSelect = vi.fn()
    render(<NodePalette position={{ x: 0, y: 0 }} onSelect={onSelect} onClose={vi.fn()} />)
    fireEvent.change(screen.getByPlaceholderText(/search node or course/i), { target: { value: 'angd' } })
    expect(screen.queryByText(/Calculus/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByText(/Intro to Game Design/))
    expect(onSelect).toHaveBeenCalledWith('courseNode', { selectedCourseId: 1 })
  })

  it('Enter picks the first item; node types come before courses', () => {
    const onSelect = vi.fn()
    render(<NodePalette position={{ x: 0, y: 0 }} onSelect={onSelect} onClose={vi.fn()} />)
    const input = screen.getByPlaceholderText(/search node or course/i)
    fireEvent.change(input, { target: { value: 'union' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenLastCalledWith('unionNode')

    fireEvent.change(input, { target: { value: 'calc' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenLastCalledWith('courseNode', { selectedCourseId: 2 })
  })

  it('arrow keys move the highlighted item', () => {
    const onSelect = vi.fn()
    render(<NodePalette position={{ x: 0, y: 0 }} onSelect={onSelect} onClose={vi.fn()} />)
    const input = screen.getByPlaceholderText(/search node or course/i)
    fireEvent.change(input, { target: { value: 'i' } })
    fireEvent.keyDown(input, { key: 'ArrowUp' }) // wraps to the last item: a course
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenLastCalledWith('courseNode', expect.objectContaining({ selectedCourseId: expect.any(Number) }))
  })

  it('Tab closes it and gives the keyboard back to the canvas', () => {
    const onClose = vi.fn()
    render(<NodePalette position={{ x: 0, y: 0 }} onSelect={vi.fn()} onClose={onClose} />)
    fireEvent.keyDown(screen.getByPlaceholderText(/search node or course/i), { key: 'Tab' })
    expect(onClose).toHaveBeenCalledWith(true)
  })

  it('a left click outside closes it; a click inside does not', () => {
    const onClose = vi.fn()
    render(<NodePalette position={{ x: 0, y: 0 }} onSelect={vi.fn()} onClose={onClose} />)
    fireEvent.pointerDown(screen.getByPlaceholderText(/search node or course/i), { button: 0 })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.pointerDown(document.body, { button: 0 })
    expect(onClose).toHaveBeenCalledWith(false)
  })
})
