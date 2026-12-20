import { useLayoutEffect, useRef } from 'react'

// Slots survive stepping back before a declaration and returning from a call.
// A new recording gets fresh slots, so dimensions never leak between programs.
const sizes = new WeakMap()

export default function MatrixGrip({ slot }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const grip = ref.current
    const card = grip.parentElement
    const tray = card.parentElement
    const canvas = card.closest('.canvas')
    let drag
    function resize(width, height) {
      const w = Math.max(180, Math.min(tray.clientWidth, Math.round(width)))
      const h = Math.max(108, Math.min(Math.max(canvas.clientHeight - 20, card.offsetHeight), Math.round(height)))
      card.style.setProperty('--matrixWidth', w + 'px')
      card.style.setProperty('--matrixHeight', h + 'px')
      sizes.set(slot, [w, h])
    }
    function clear() {
      card.style.removeProperty('--matrixWidth')
      card.style.removeProperty('--matrixHeight')
    }
    function reset() {
      sizes.delete(slot)
      clear()
    }
    function start(e) {
      if (!e.isPrimary || e.button !== 0) return
      e.preventDefault()
      grip.focus({ preventScroll: true })
      grip.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, w: card.offsetWidth, h: card.offsetHeight }
    }
    function move(e) {
      if (drag?.id !== e.pointerId) return
      resize(drag.w + e.clientX - drag.x, drag.h + e.clientY - drag.y)
    }
    function finish() { drag = null }
    function key(e) {
      const step = e.shiftKey ? 40 : 12
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
      if (dx || dy) resize(card.offsetWidth + dx, card.offsetHeight + dy)
      else if (e.key === 'Enter' || e.key === 'Home' || e.key === ' ') reset()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    const saved = sizes.get(slot)
    if (saved) resize(...saved)
    const events = { pointerdown: start, pointermove: move, lostpointercapture: finish,
      dblclick: reset, keydown: key }
    for (const [name, handler] of Object.entries(events)) grip.addEventListener(name, handler)
    return () => {
      for (const [name, handler] of Object.entries(events)) grip.removeEventListener(name, handler)
      clear()
    }
  }, [slot])
  return (
    <button ref={ref} type="button" className="matrixGrip" aria-label={'Resize matrix ' + slot.name}
      title="Drag or use arrow keys to resize. Double-click or press Enter to reset.">
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <path d="M2 12 12 2 M7 12 12 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </button>
  )
}
