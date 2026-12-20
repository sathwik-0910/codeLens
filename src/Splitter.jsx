import { useLayoutEffect, useRef, useState } from 'react'
import './splitter.css'

const small = window.matchMedia('(max-width: 780px)')
const labels = {
  columns: 'Editor and visualizer',
  editor: 'Editor and output',
  visual: 'Visualizer and variables',
  input: 'Output and input',
}

// Keep pointer moves out of the React render path. CodeMirror observes its own
// size, so resizing a pane doesn't recreate the editor or reset trace playback.
export default function Splitter({ name }) {
  const handle = useRef(null)
  const [mobile, setMobile] = useState(small.matches)
  const vertical = name === 'input' || (name === 'columns' && !mobile)
  const label = mobile && name === 'columns' ? 'Output height' : labels[name]

  useLayoutEffect(() => {
    const onChange = () => setMobile(small.matches)
    small.addEventListener('change', onChange)
    return () => small.removeEventListener('change', onChange)
  }, [])

  useLayoutEffect(() => {
    const grip = handle.current
    const container = grip.parentElement
    const pixels = mobile && !vertical
    const property = '--split-' + name
    const key = 'cl1.layout.' + (mobile ? 'mobile.' : 'desktop.') + name
    // Mobile panels are stacked, so resize their individual heights. Desktop
    // percentages share the available width/height between adjacent panes.
    const before = name === 'input' ? container.querySelector('.output')
      : pixels && name === 'columns' ? container.querySelector('.consoleGrid')
      : grip.previousElementSibling
    const dimension = vertical ? 'width' : 'height'
    const client = vertical ? 'clientX' : 'clientY'
    const min = pixels ? (name === 'columns' ? 96 : 200) : name === 'input' ? 130 : vertical ? 340 : 88
    const extent = () => vertical ? container.clientWidth : container.clientHeight
    const max = () => pixels ? Math.max(760, window.innerHeight * 1.5)
      : extent() - (vertical ? min + grip.offsetWidth : 238)
    const measure = () => {
      if (!pixels && !vertical) return container.getBoundingClientRect().bottom -
        grip.getBoundingClientRect().bottom - 1
      return before.getBoundingClientRect()[dimension]
    }
    const sign = vertical || pixels ? 1 : -1
    const style = container.style
    let drag = null
    function apply(size) {
      const px = Math.max(min, Math.min(max(), size))
      if (pixels) style.setProperty(property, px + 'px')
      else if (extent()) style.setProperty(property, (100 * px / extent()) + '%')
    }
    function persist() {
      try {
        localStorage.setItem(key, style.getPropertyValue(property))
      } catch {}
    }
    function reset() {
      style.removeProperty(property)
      persist()
    }
    try {
      const saved = localStorage.getItem(key)
      if (saved && /^\d+(?:\.\d+)?(?:%|px)$/.test(saved)) style.setProperty(property, saved)
    } catch {}
    function start(e) {
      if (e.button !== 0 || !e.isPrimary) return
      e.preventDefault()
      grip.focus({ preventScroll: true })
      grip.setPointerCapture(e.pointerId)
      drag = { at: e[client], size: measure(), id: e.pointerId }
      grip.classList.add('dragging')
    }
    function move(e) {
      if (drag?.id === e.pointerId) apply(drag.size + sign * (e[client] - drag.at))
    }
    function finish() {
      if (!drag) return
      drag = null
      grip.classList.remove('dragging')
      persist()
    }
    function keyboard(e) {
      const keys = vertical ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
      if (keys.includes(e.key)) {
        apply(measure() + sign * (e.key === keys[0] ? -1 : 1) * (e.shiftKey ? 48 : 12))
        persist()
      } else if (e.key === 'Enter') reset()
      else return
      e.preventDefault()
    }
    const observer = new ResizeObserver(() => {
      if (!grip.getClientRects().length) return
      const size = measure()
      const value = sign < 0 ? max() - size : size - min
      grip.setAttribute('aria-valuenow', Math.max(0, Math.min(100, Math.round(100 * value / Math.max(1, max() - min)))))
      grip.setAttribute('aria-valuetext', Math.round(size) + ' pixels')
    })
    observer.observe(before)
    observer.observe(container)
    const events = { pointerdown: start, pointermove: move, lostpointercapture: finish,
      dblclick: reset, keydown: keyboard }
    for (const [type, fn] of Object.entries(events)) grip.addEventListener(type, fn)
    return () => {
      observer.disconnect()
      for (const [type, fn] of Object.entries(events)) grip.removeEventListener(type, fn)
      style.removeProperty(property)
      grip.classList.remove('dragging')
    }
  }, [mobile, vertical, name])

  return (
    <div ref={handle} role="separator" tabIndex={0} className={'splitter split-' + name}
      aria-label={label} aria-orientation={vertical ? 'vertical' : 'horizontal'}
      title={label + ' · Drag or use arrow keys to resize · Double-click to reset'} />
  )
}
