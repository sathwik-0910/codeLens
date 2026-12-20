import { useLayoutEffect, useRef } from 'react'
import { placeBoxes } from './debug/placement'

const clamp = (value, min, max) => Math.max(min, Math.min(value, max))

// Use the recording's slot objects, not the variable names. Two recursive
// calls can have identically named locals with independent layouts.
export function useBoxLayout(ref, memory, pause) {
  const positions = useRef(new WeakMap())
  const translations = useRef(new WeakMap())
  const order = useRef(0)
  useLayoutEffect(() => {
    const canvas = ref.current
    const tray = canvas.querySelector('.scopeTray')
    if (!tray) return
    const boxes = new Map()
    const saved = positions.current
    const offsets = translations.current
    memory.slots.forEach(({ slot, item }, i) => {
      if (item) boxes.set(tray.children[i], slot)
    })
    let drag
    let suppressClick = false
    function boardHeight() {
      const style = getComputedStyle(canvas)
      return canvas.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
    }
    function applySize(card, pos) {
      card.toggleAttribute('data-sized', !!pos?.width)
      if (pos?.width) {
        card.style.setProperty('--boxWidth', pos.width + 'px')
        card.style.setProperty('--boxHeight', pos.height + 'px')
        card.style.setProperty('--slotHeight', pos.slotHeight + 'px')
      } else {
        card.style.removeProperty('--boxWidth')
        card.style.removeProperty('--boxHeight')
        card.style.removeProperty('--slotHeight')
      }
    }
    function arrange() {
      if (![...boxes.values()].some(slot => saved.has(slot))) {
        for (const card of boxes.keys()) {
          card.style.translate = ''
          offsets.delete(card)
        }
        return
      }
      const bounds = tray.getBoundingClientRect()
      const width = bounds.width
      if (!width) return
      const list = Array.from(boxes, ([card, slot]) => {
        // Grid tracks can start at fractional pixels. Keep the same precision
        // for the origin and the grip so repeated resizes never move the box.
        const { x, y, width: w, height: h } = rect(card, bounds)
        const offset = offsets.get(card)
        const left = x - (offset?.dx ?? 0), top = y - (offset?.dy ?? 0)
        const pos = saved.get(slot)
        return { card, left, top, w, h, x: pos?.x ?? left, y: pos?.y ?? top, order: pos?.order || 0 }
      })
      const height = Math.max(boardHeight(), tray.offsetHeight, ...list.map(b => b.order ? b.y + b.h : 0))
      for (const b of placeBoxes(list, width, height)) {
        const dx = b.x - b.left, dy = b.y - b.top
        offsets.set(b.card, { dx, dy })
        b.card.style.translate = dx || dy ? dx + 'px ' + dy + 'px' : ''
      }
    }
    function rect(card, b = tray.getBoundingClientRect()) {
      const a = card.getBoundingClientRect()
      return { x: a.left - b.left, y: a.top - b.top, width: a.width, height: a.height }
    }
    function change(card, start, dx, dy, resizing) {
      const slot = boxes.get(card)
      const width = tray.getBoundingClientRect().width
      const state = { ...saved.get(slot), x: start.x, y: start.y, order: ++order.current }
      if (resizing) {
        const scalar = card.classList.contains('scalar')
        const compact = scalar && tray.classList.contains('compact')
        state.slotHeight ??= start.height
        state.width = clamp(start.width + dx, Math.min(start.width, scalar ? 100 : 166), width - start.x)
        const minHeight = Math.max(parseFloat(getComputedStyle(card).minHeight) || 0, compact ? 34 : 78)
        state.height = clamp(start.height + dy, minHeight,
          Math.max(start.height, boardHeight() + canvas.scrollTop - start.y))
        applySize(card, state)
      } else {
        state.x = clamp(start.x + dx, 0, width - start.width)
        state.y = clamp(start.y + dy, 0, Math.max(start.y,
          Math.max(tray.offsetHeight, boardHeight() + canvas.scrollTop) - start.height))
      }
      saved.set(slot, state)
      arrange()
    }
    function reset(card) {
      saved.delete(boxes.get(card))
      applySize(card)
      arrange()
    }
    function start(e) {
      if (drag || e.button !== 0 || !e.isPrimary) return
      suppressClick = false
      const handle = e.target.closest('.boxGrip,.boxMove')
      const card = handle?.closest('[data-variable]')
      if (!boxes.has(card)) return
      const resizing = handle.classList.contains('boxGrip')
      e.preventDefault()
      pause(false)
      handle.focus({ preventScroll: true })
      handle.setPointerCapture(e.pointerId)
      drag = { card, resizing, initial: rect(card), id: e.pointerId,
        x: e.clientX, y: e.clientY, scroll: canvas.scrollTop, previous: saved.get(boxes.get(card)) }
    }
    function move(e) {
      if (drag?.id !== e.pointerId) return
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y + canvas.scrollTop - drag.scroll
      if (!suppressClick && Math.hypot(dx, dy) < 3) return
      suppressClick = true
      drag.card.setAttribute('data-dragging', '')
      change(drag.card, drag.initial, dx, dy, drag.resizing)
    }
    function finish(e) {
      if (drag?.id !== e.pointerId) return
      if (e.type === 'pointerup') move(e)
      drag.card.removeAttribute('data-dragging')
      if (e.type === 'pointercancel') {
        const slot = boxes.get(drag.card)
        if (drag.previous) saved.set(slot, drag.previous)
        else saved.delete(slot)
        applySize(drag.card, drag.previous)
        arrange()
      }
      drag = null
    }
    function click(e) {
      if (suppressClick && e.detail) {
        e.stopPropagation()
        e.preventDefault()
      }
      suppressClick = false
    }
    function doubleClick(e) {
      if (e.target.closest('.boxGrip')) reset(e.target.closest('[data-variable]'))
    }
    function key(e) {
      const handle = e.target.closest('.boxGrip,.boxMove')
      if (!handle) return
      const card = handle.closest('[data-variable]')
      const resizing = handle.classList.contains('boxGrip')
      const step = e.shiftKey ? 1 : 12
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
      if (dx || dy) change(card, rect(card), dx, dy, resizing)
      else if (e.key === 'Home' || (resizing && (e.key === 'Enter' || e.key === ' '))) reset(card)
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    const observer = new ResizeObserver(arrange)
    for (const [card, slot] of boxes) {
      applySize(card, saved.get(slot))
      observer.observe(card)
    }
    observer.observe(tray)
    observer.observe(canvas)
    arrange()
    const events = { pointerdown: start, pointermove: move, pointerup: finish, pointercancel: finish,
      lostpointercapture: finish, click, dblclick: doubleClick, keydown: key }
    for (const [name, fn] of Object.entries(events)) tray.addEventListener(name, fn, true)
    return () => {
      observer.disconnect()
      drag?.card.removeAttribute('data-dragging')
      for (const [name, fn] of Object.entries(events)) tray.removeEventListener(name, fn, true)
    }
  }, [memory, pause, ref])
}
