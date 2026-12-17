import { useLayoutEffect, useRef } from 'react'
import { Repeat2 } from 'lucide-react'

export default function Loops({ timeline, index, jump, limited }) {
  const { byStep, groups } = timeline
  const visit = byStep[index]
  const nav = useRef()
  useLayoutEffect(() => {
    const strip = nav.current
    if (!strip) return
    const child = strip.querySelector('[aria-current="step"]')
    if (child) strip.scrollLeft = child.offsetLeft - strip.clientWidth / 2 + child.offsetWidth / 2
  }, [index])
  if (!groups.length) return null
  if (!visit)
    return (
      <div className="loops summary" aria-label="Recorded loops">
        <Repeat2 />
        {groups.map(({ line, starts, end }, i) => (
          <button key={i} className="group" onClick={() => jump(starts[0] ?? end)}>
            Line {line}{' '}
            <span>
              {starts.length}
              {limited && end === null ? '+' : ''} {starts.length === 1 ? 'pass' : 'passes'}
            </span>
          </button>
        ))}
      </div>
    )
  const { group, iteration, exit } = visit
  const total = group.starts.length
  const active = exit ? total : iteration
  const indices = []
  if (total <= 60) {
    for (let i = 0; i < total; i++) indices.push(i)
  } else {
    const start = Math.max(1, Math.min(total - 14, active - 7))
    const end = Math.min(total - 2, start + 12)
    indices.push(0)
    if (start > 1) indices.push('left')
    for (let i = start; i <= end; i++) indices.push(i)
    if (end < total - 2) indices.push('right')
    indices.push(total - 1)
  }
  return (
    <div className="loops">
      <span className="iterLabel">
        <Repeat2 /> {exit ? 'Completed ' : 'Iteration '}
        {exit ? '' : iteration + ' / '}
        {total}
        {limited && group.end === null ? '+' : ''}
        {exit ? (total === 1 ? ' pass' : ' passes') : ''}
      </span>
      <div ref={nav} className="passes" role="group" aria-label={'Loop on line ' + group.line}>
        {indices.map((i) =>
          typeof i === 'string' ? (
            <span key={i} className="loopGap" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={i}
              aria-label={'Iteration ' + (i + 1) + ' of loop on line ' + group.line}
              aria-current={!exit && iteration === i + 1 ? 'step' : undefined}
              onClick={() => jump(group.starts[i])}
            >
              {i + 1}
            </button>
          ),
        )}
      </div>
    </div>
  )
}
