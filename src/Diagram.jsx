import React, { useId, useLayoutEffect, useRef } from 'react'
import { ArrowRight, ArrowLeft, Braces } from 'lucide-react'
import {
  activeIndex,
  changed,
  diagramKind,
  fields,
  chain,
  label,
  names,
  network,
  obj,
  pairs,
  summary,
} from './debug/model'

function Network({ frame, value, mode }) {
  const arrow = useId()
  const { nodes, edges } = network(frame, value, mode)
  if (!nodes.length) return <Empty text="No nodes yet" />
  const tree = mode === 'tree'
  const levels = Array.from({ length: 1 + Math.max(...nodes.map((n) => n.depth)) }, () => [])
  nodes.forEach((n) => levels[n.depth].push(n))
  const radius = Math.max(95, nodes.length * 12)
  const w = tree ? Math.max(320, ...levels.map((l) => l.length * 102)) : 2 * radius + 144
  const h = tree ? levels.length * 94 : 2 * radius + 96
  nodes.forEach((n, i) => {
    const row = levels[n.depth]
    const angle = i * ((Math.PI * 2) / nodes.length) - Math.PI / 2
    n.x = tree ? ((row.indexOf(n) + 0.5) * w) / row.length : w / 2 + Math.cos(angle) * radius
    n.y = tree ? n.depth * 94 + 47 : nodes.length === 1 ? h / 2 : h / 2 + Math.sin(angle) * radius
  })
  return (
    <svg
      role="img"
      aria-label={
        (tree ? 'Tree' : 'Graph') + ' with ' + nodes.length + ' nodes and ' + edges.length + ' edges'
      }
      className="network"
      viewBox={'0 0 ' + w + ' ' + h}
      width={w}
      height={h}
      style={{ minWidth: Math.round(w * 0.76), minHeight: Math.round(h * 0.76) }}
    >
      <defs>
        <marker
          id={arrow}
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="3.5"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M0 0L7 3.5L0 7Z" fill="#899b97" />
        </marker>
      </defs>
      {edges.map(({ a, b, tag }, i) => {
        const u = nodes[a],
          v = nodes[b]
        const d = Math.hypot(v.x - u.x, v.y - u.y) || 1
        const x = (v.x - u.x) / d,
          y = (v.y - u.y) / d
        const bend = !tree && edges.some((edge) => edge.b === a && edge.a === b) ? 20 : 0
        const cx = (u.x + v.x) / 2 - y * bend,
          cy = (u.y + v.y) / 2 + x * bend
        const path =
          a === b
            ? 'M' + (u.x + 16) + ' ' + (u.y - 15) + ' c50 -43 50 63 2 31'
            : 'M' +
              (u.x + 23 * x) +
              ' ' +
              (u.y + 23 * y) +
              ' Q' +
              cx +
              ' ' +
              cy +
              ' ' +
              (v.x - 26 * x) +
              ' ' +
              (v.y - 26 * y)
        return (
          <g key={i}>
            <path
              stroke="#72827f"
              d={path}
              strokeWidth={1.5}
              fill="none"
              markerEnd={'url(#' + arrow + ')'}
            />
            {tag !== '' && (
              <text className="edgeLabel" x={cx + 11} y={cy - 3}>
                {String(tag).slice(0, 5)}
              </text>
            )}
          </g>
        )
      })}
      {nodes.map(({ x, y, value }, i) => (
        <g key={i} transform={'translate(' + x + ',' + y + ')'}>
          <title>{value}</title>
          <circle
            r={23}
            strokeWidth={1.7}
            stroke={i === 0 ? '#9dcab5' : '#586965'}
            fill={i === 0 ? '#2b443a' : '#212928'}
          />
          <text textAnchor="middle" dy=".34em" fontSize={value.length > 3 ? 11 : 15} fill="#e1ece9">
            {value.length > 5 ? value.slice(0, 4) + '…' : value}
          </text>
        </g>
      ))}
    </svg>
  )
}
function Empty({ text }) {
  return (
    <div className="empty">
      <Braces size={23} />
      {text}
    </div>
  )
}
function Cell({ value, active = false, index, role }) {
  return (
    <div className="unit">
      {role && <span className="role">{role}</span>}
      <div className={'cell' + (active ? ' lit' : '')} title={value}>
        {value}
      </div>
      {index != null && <small>{index}</small>}
    </div>
  )
}
function Rows({ rows }) {
  return (
    <div className="pairs">
      {rows.map(([a, b], i) => (
        <div className="pair" key={i}>
          <span>{a}</span>
          <ArrowRight size={14} />
          <strong>{b}</strong>
        </div>
      ))}
    </div>
  )
}
function statusOf(frame, prior, item) {
  const prev = prior?.vars?.find((p) => p.name === item.name)
  if (!prev) return { state: 'created', badge: 'New', prevText: null }
  if (changed(frame, prior, item)) {
    return { state: 'updated', badge: 'Updated', prevText: summary(prior, prev.value) }
  }
  const escaped = item.name.replaceAll('$', '\\$')
  const used =
    frame?.code && new RegExp('(?:^|[^\\w$])' + escaped + '(?:$|[^\\w$])').test(frame.code)
  return used ? { state: 'used', badge: 'Read', prevText: null } : { state: 'idle', badge: '', prevText: null }
}

function StepCue({ frame, note, printed }) {
  if (!frame) return null
  if (frame.action === 'true' || frame.action === 'false') {
    const pass = frame.action === 'true'
    const outcome = frame.phase
      ? pass
        ? 'Loop runs'
        : 'Loop ends'
      : pass
        ? 'Takes if-branch'
        : 'Skips if-block'
    return (
      <div className={'stepCue ' + (pass ? 'cuePass' : 'cueFail')}>
        <span className="cueTag">{pass ? 'TRUE' : 'FALSE'}</span>
        <span className="cueText">{note}</span>
        <small className="cueHint">{outcome}</small>
      </div>
    )
  }
  if (printed) {
    return (
      <div className="stepCue cuePrint">
        <span className="cueTag">Printed</span>
        <span className="cueText">{printed.slice(0, 80)}</span>
      </div>
    )
  }
  if (frame.action === 'call' || frame.action === 'return') {
    const enter = frame.action === 'call'
    return (
      <div className={'stepCue ' + (enter ? 'cueCall' : 'cueReturn')}>
        <span className="cueTag">{enter ? 'Call' : 'Return'}</span>
        <span className="cueText">{note}</span>
        <small className="cueHint">Depth {frame.calls.length}</small>
      </div>
    )
  }
  if (frame.action === 'break' || frame.action === 'continue' || frame.action === 'throw') {
    return (
      <div className="stepCue cueWarn">
        <span className="cueTag">{frame.action}</span>
        <span className="cueText">{note}</span>
      </div>
    )
  }
  return null
}

function ScalarBox({ frame, prior, item, focused, onSelect }) {
  const val = label(frame, item.value)
  const { state, badge, prevText } = statusOf(frame, prior, item)
  return (
    <button
      type="button"
      className={'scalar ' + state + (focused ? ' focused' : '')}
      onClick={() => onSelect?.(item.name)}
      title={item.name + ' (' + item.type + ') = ' + val}
    >
      <span className="scalarHead">
        <span className="scalarName">{item.name}</span>
        {badge && <em className={'varBadge ' + state}>{badge}</em>}
      </span>
      <strong>{val}</strong>
      {prevText !== null && prevText !== val && (
        <span className="was">
          <small>was</small> {prevText}
        </span>
      )}
      <small className="scalarType">{item.type}</small>
    </button>
  )
}

function StructChip({ frame, prior, item, onSelect }) {
  const kind = diagramKind(frame, item)
  const o = obj(frame, item.value)
  const tag = kind === 'object' && !o?.items?.length ? o?.type || 'Object' : names[kind]
  const { state, badge } = statusOf(frame, prior, item)
  const preview = summary(frame, item.value)
  return (
    <button
      type="button"
      className={'structChip ' + state}
      onClick={() => onSelect?.(item.name)}
      title={'Inspect ' + item.name + ' (' + tag + ')'}
    >
      <span className="scalarHead">
        <span className="scalarName">{item.name}</span>
        <em className="kindTag">{tag}</em>
        {badge && <em className={'varBadge ' + state}>{badge}</em>}
      </span>
      <span className="chipPreview">{preview}</span>
    </button>
  )
}

function TraceDiagram({ frame, prior, v, mode }) {
  if (!v)
    return (
      <Empty
        text={
          frame
            ? 'No variables created yet on this step'
            : 'Press Debug to start at Step 1 and watch each variable box'
        }
      />
    )
  const o = obj(frame, v.value)
  if (!o) return null
  if (['tree', 'nodes', 'edges', 'adjMatrix', 'graph'].includes(mode))
    return <Network frame={frame} value={v.value} mode={mode} />
  if (mode === 'object') {
    const props = fields(frame, v.value)
    return props.length ? (
      <Rows rows={props.map(([k, r]) => [k, summary(frame, r)])} />
    ) : (
      <Empty text={o.type + ' · No visible fields'} />
    )
  }
  if (!o.items.length) return <Empty text={v.name + ' is empty'} />
  if (mode === 'map') return <Rows rows={pairs(o.items).map((p) => p.map((r) => summary(frame, r)))} />
  if (mode === 'matrix') {
    const before = obj(prior, prior?.vars.find((a) => a.name === v.name)?.value)
    return (
      <div className="matrix">
        {o.items.map((ref, i) => (
          <div className="sequence" key={i}>
            <small>{i}</small>
            {(obj(frame, ref)?.items || [ref]).map((r, j) => (
              <Cell
                key={j}
                value={label(frame, r)}
                active={!!before && r !== obj(prior, before.items[i])?.items[j]}
              />
            ))}
          </div>
        ))}
      </div>
    )
  }
  const { values, cycle } =
    mode === 'chain' ? chain(frame, v.value) : { values: o.items.map((r) => label(frame, r)) }
  const old = obj(prior, prior?.vars.find((a) => a.name === v.name)?.value)
  if (mode === 'stack')
    return (
      <div className="tower">
        {values.map((val, i) => (
          <div key={i + ':' + val} className={'slab' + (i === values.length - 1 ? ' top' : '')}>
            <small>{i}</small>
            <b title={val}>{val}</b>
            {i === values.length - 1 && (
              <span>
                <ArrowLeft size={16} /> top
              </span>
            )}
          </div>
        ))}
      </div>
    )
  const linked = mode === 'linked' || mode === 'chain'
  const queue = mode === 'queue'
  const pointer = activeIndex(frame, v, prior)
  return (
    <div className="sequence">
      {values.map((val, i) => {
        const modified = old && val !== label(prior, old.items[i])
        const role =
          linked && i === 0
            ? 'head'
            : queue
              ? i === 0
                ? 'front'
                : i === values.length - 1
                  ? 'back'
                  : ''
              : mode === 'array' && i === pointer?.index
                ? pointer.name
                  ? pointer.name + ' = ' + i
                  : '↓'
                : ''
        return (
          <React.Fragment key={i}>
            <Cell
              value={val}
              role={role}
              active={!!(role || modified)}
              index={linked || queue || mode === 'set' ? null : i}
            />
            {linked && <ArrowRight size={19} />}
          </React.Fragment>
        )
      })}
      {linked && <small>{cycle == null ? 'null' : '↩ ' + values[cycle]}</small>}
    </div>
  )
}

export default function Diagram({ frame, prior, v, mode, onSelect, note, printed }) {
  const ref = useRef()
  const o = obj(frame, v?.value)
  const length = o?.items.length / (o?.kind === 'map' || o?.kind === 'object' ? 2 : 1)
  const vars = frame?.vars ?? []
  const scalars = vars.filter((item) => diagramKind(frame, item) === 'value')
  const otherStructs = vars.filter(
    (item) => diagramKind(frame, item) !== 'value' && item.name !== v?.name,
  )
  const showStructured = !!o && mode !== 'value'
  useLayoutEffect(() => {
    const e = ref.current
    if (!e) return
    if (mode === 'stack') e.scrollTop = 0
    if (mode === 'array' || mode === 'linked' || mode === 'queue') {
      const cell = e.querySelector('.lit')
      if (cell && e.scrollWidth > e.clientWidth) e.scrollLeft = cell.offsetLeft - e.clientWidth / 2
    }
  }, [frame, mode])
  return (
    <div className="canvas" ref={ref}>
      <div className="figure">
        <StepCue frame={frame} note={note} printed={printed} />
        {!vars.length ? (
          <TraceDiagram frame={frame} prior={prior} v={null} mode={null} />
        ) : (
          <>
            {showStructured && (
              <>
                <TraceDiagram frame={frame} prior={prior} v={v} mode={mode} />
                {length < o?.size && (
                  <small className="cutoff">
                    Showing the first {length} of {o.size}
                  </small>
                )}
              </>
            )}
            {(scalars.length > 0 || otherStructs.length > 0) && (
              <div
                className={'scopeTray' + (showStructured ? ' secondary' : '')}
                role="group"
                aria-label="Variables in memory"
              >
                {scalars.map((item) => (
                  <ScalarBox
                    key={item.name}
                    frame={frame}
                    prior={prior}
                    item={item}
                    focused={v?.name === item.name}
                    onSelect={onSelect}
                  />
                ))}
                {otherStructs.map((item) => (
                  <StructChip
                    key={item.name}
                    frame={frame}
                    prior={prior}
                    item={item}
                    onSelect={onSelect}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
