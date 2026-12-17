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
  return (
    <div className="loops">
      <span className="iterLabel">
        <Repeat2 /> {exit ? 'Completed ' : 'Iteration '}
        {exit ? '' : iteration + ' / '}
        {group.starts.length}
        {limited && group.end === null ? '+' : ''}
        {exit ? (group.starts.length === 1 ? ' pass' : ' passes') : ''}
      </span>
      <div ref={nav} className="passes" role="group" aria-label={'Loop on line ' + group.line}>
        {group.starts.map((step, i) => (
          <button
            key={i}
            aria-label={'Iteration ' + (i + 1) + ' of loop on line ' + group.line}
            aria-current={!exit && iteration === i + 1 ? 'step' : undefined}
            onClick={() => jump(step)}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  )
}
