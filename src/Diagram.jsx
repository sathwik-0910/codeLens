import React, { useId, useLayoutEffect, useRef } from 'react'
import { ArrowRight, ArrowLeft, Braces, GripVertical } from 'lucide-react'
import { useBoxLayout } from './useBoxLayout'
import './boxes.css'
import { treeLayout } from './debug/tree'
import {
  activeIndex,
  matrixWrite,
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

function Network({ frame, value, mode, treeData }) {
  const arrow = useId()
  const { nodes: raw, edges } = treeData || network(frame, value, mode)
  if (!raw.length) return <Empty text="No nodes yet" />
  const tree = mode === 'tree'
  const layout = tree && treeLayout(treeData)
  const radius = Math.max(95, raw.length * 12)
  const w = tree ? layout.width : 2 * radius + 144
  const h = tree ? layout.height : 2 * radius + 96
  const nodes = tree ? layout.nodes : raw.map((n, i) => {
    const angle = i * ((Math.PI * 2) / raw.length) - Math.PI / 2
    return { ...n, x: w / 2 + Math.cos(angle) * radius, y: raw.length === 1 ? h / 2 : h / 2 + Math.sin(angle) * radius }
  })
  return (
    <svg
      role="img"
      aria-label={
        (tree ? 'Tree' : 'Graph') + ' with ' + nodes.length + ' nodes and ' + edges.length + (edges.length === 1 ? ' edge' : ' edges')
      }
      className="network"
      style={tree ? { '--minTreeWidth': w * 0.72 + 'px', '--minTreeHeight': h * 0.72 + 'px' } : undefined}
      viewBox={'0 0 ' + w + ' ' + h}
      width={w}
      height={h}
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
          <path d="M0 0L7 3.5L0 7Z" fill="var(--focus)" />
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
              stroke="var(--steel)"
              d={path}
              strokeWidth={1.5}
              fill="none"
              markerEnd={'url(#' + arrow + ')'}
            />
            {tag !== '' && (
              <text className="edgeLabel" x={cx + (tag === 'L' ? -16 : 11)} y={cy - 3}>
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
            stroke={i === 0 ? 'var(--accent)' : 'var(--steel)'}
            fill={i === 0 ? 'var(--selected)' : 'var(--cell)'}
          />
          <text textAnchor="middle" dy=".34em" fontSize={value.length > 3 ? 11 : 15} fill="var(--cream)">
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
  if (matrixWrite(frame, item)) return { state: 'updated', badge: 'Written', prevText: null }
  const escaped = item.name.replaceAll('$', '\\$')
  const used = frame?.code && new RegExp('(?:^|[^\\w$])' + escaped + '(?:$|[^\\w$])').test(frame.code)
  return used
    ? { state: 'used', badge: 'Read', prevText: null }
    : { state: 'idle', badge: '', prevText: null }
}

export function StepCue({ frame, note, printed }) {
  const action = frame.action
  const condition = action === 'true' || action === 'false'
  const tag = condition
    ? action === 'true'
      ? 'Yes'
      : 'No'
    : printed
      ? 'Output'
      : ['call', 'return', 'break', 'throw', 'continue'].includes(action)
        ? action
        : ''
  return (
    <>
      {tag && <span className={'cueTag ' + (condition ? 'condition' : action)}>{tag}</span>}
      <span className="message" title={note}>
        {note}
      </span>
    </>
  )
}

const moveHint = 'Drag to move · Arrow keys to adjust · Shift for 1 px'
function BoxGrip({ item, mode }) {
  return (
    <button type="button" className="boxGrip"
      aria-label={'Resize ' + (names[mode] || 'variable').toLowerCase() + ' ' + item.name}
      title="Drag or use arrow keys to resize · Double-click or press Enter to reset">
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <path d="M2 12 12 2 M7 12 12 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </button>
  )
}

function ScalarBox({ frame, prior, item, focused, onSelect }) {
  const data = obj(frame, item.value)
  const val = data?.type === 'Scanner' ? 'Input' : data?.type || label(frame, item.value)
  const { state, badge, prevText } = statusOf(frame, prior, item)
  const was = prevText !== null && prevText !== val
  return (
    <section data-variable={item.name} className={'scalar ' + state + (focused ? ' focused' : '')}>
      <button type="button" className="boxMove scalarContent" aria-pressed={focused}
        onClick={() => onSelect(item.name)}
        title={item.name + ' (' + item.type + ') = ' + val + (was ? ' (previously ' + prevText + ')' : '') + ' · ' + moveHint}>
        <span className="scalarHead">
          <span className="scalarName">{item.name}</span>
          {badge && <em className={'varBadge ' + state}>{badge}</em>}
        </span>
        <strong>{val}</strong>
        <small className="scalarType">{was ? 'was ' + prevText : item.type}</small>
      </button>
      <BoxGrip item={item} mode="value" />
    </section>
  )
}

function TraceDiagram({ frame, prior, v, mode, treeData }) {
  const o = obj(frame, v.value)
  if (!o) return null
  if (['tree', 'nodes', 'edges', 'adjMatrix', 'graph'].includes(mode))
    return <Network frame={frame} value={v.value} mode={mode} treeData={treeData} />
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
    const write = matrixWrite(frame, v)
    return (
      <div className="matrix">
        {o.items.map((ref, i) => (
          <div className="sequence" key={i}>
            <small>{i}</small>
            {(obj(frame, ref)?.items || [ref]).map((r, j) => (
              <Cell
                key={j}
                value={label(frame, r)}
                active={(write?.row === i && write.col === j) ||
                  (!!before && r !== obj(prior, before.items[i])?.items[j])}
              />
            ))}
          </div>
        ))}
      </div>
    )
  }
  const { values, cycle } =
    mode === 'chain' ? chain(frame, v.value) : { values: o.items.map((r) => label(frame, r)) }
  const oldRef = prior?.vars.find((a) => a.name === v.name)?.value
  const old = obj(prior, oldRef)
  const oldNodes = mode === 'chain' && old ? chain(prior, oldRef).values : null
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
        const modified = old && val !== (oldNodes ? oldNodes[i] : label(prior, old.items[i]))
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
        const cell = <Cell key={i} value={val} role={role} active={!!(role || modified)}
          index={linked || queue || mode === 'set' ? null : i} />
        if (!linked) return cell
        return (
          <div className="linkNode" key={i}>
            {cell}
            <ArrowRight size={16} />
            {i === values.length - 1 && <small>{cycle == null ? 'null' : '↩ ' + values[cycle]}</small>}
          </div>
        )
      })}
    </div>
  )
}

function Structure({ item, slot, frame, prior, focused, onSelect }) {
  const mode = item && diagramKind(frame, item)
  const o = obj(frame, item?.value)
  const treeData = mode === 'tree' ? network(frame, item.value, mode) : null
  const size = treeData ? treeData.nodes.length : mode === 'chain' ? chain(frame, item.value).values.length : o?.size
  const length = o ? o.items.length / (o.kind === 'map' || o.kind === 'object' ? 2 : 1) : 0
  const { state, badge } = item ? statusOf(frame, prior, item) : {}
  const scroll = useRef()
  useLayoutEffect(() => {
    const area = scroll.current
    const cell = area.querySelector('.lit')
    if (mode === 'stack' && state === 'updated') area.scrollTop = 0
    if (!cell || state === 'idle') return
    const bounds = area.getBoundingClientRect(),
      active = cell.getBoundingClientRect()
    if (active.left < bounds.left) area.scrollLeft += active.left - bounds.left - 8
    else if (active.right > bounds.right) area.scrollLeft += active.right - bounds.right + 8
    if (mode === 'matrix') {
      if (active.top < bounds.top) area.scrollTop += active.top - bounds.top - 8
      else if (active.bottom > bounds.bottom) area.scrollTop += active.bottom - bounds.bottom + 8
    }
  }, [frame, mode, state])
  // Keep cell widths consistent throughout the recording.
  const style = {
    '--cellText': slot.chars + 'ch',
    '--stackHeight': slot.stackRows ? (slot.stackRows * 51 + 10) + 'px' : undefined,
  }
  let dimensions
  if (mode === 'matrix' && o?.items.length) {
    const rows = o.items.length
    const rowData = o.items.map(ref => obj(frame, ref))
    const cols = Math.max(1, ...rowData.map(row => row?.items.length || 1))
    if (rows === size && rowData.every(row => row && row.size === rowData[0].size))
      dimensions = rows + ' × ' + rowData[0].size
    style['--rows'] = rows
    style['--cols'] = cols
    style['--digits'] = Math.max(2, slot.chars)
    style['--defaultWidth'] = Math.max(220, 54 + cols * Math.max(cols <= 4 ? 78 : 48, slot.chars * 9 + 18)) + 'px'
    style['--defaultHeight'] = Math.min(380, 56 + rows * (rows <= 4 ? 46 : 31)) + 'px'
  }
  if (!item)
    return (
      <div aria-hidden="true" className={'structure reserved ' + slot.shape} style={style}>
        <div className="structTitle" />
        <div className="structureBody" ref={scroll} />
      </div>
    )
  return (
    <section
      data-variable={item.name}
      data-kind={mode}
      style={style}
      className={'structure ' + slot.shape + ' ' + state + (focused ? ' focused' : '')}
    >
      <button
        type="button"
        className="structTitle boxMove"
        title={moveHint}
        onClick={() => onSelect(item.name)}
        aria-pressed={focused}
      >
        <GripVertical size={14} aria-hidden="true" />
        <span className="scalarName">{item.name}</span>
        <span className="kindTag">
          {names[mode]}
          {o && mode !== 'object' ? ' · ' + (dimensions || size) : ''}
        </span>
        {badge && <em className={'varBadge ' + state}>{badge}</em>}
        {!treeData && mode !== 'chain' && length < size && <small>First {length} shown</small>}
      </button>
      <div className="structureBody" ref={scroll}>
        {o ? (
          <TraceDiagram frame={frame} prior={prior} v={item} mode={mode} treeData={treeData} />
        ) : (
          <span>{label(frame, item.value)}</span>
        )}
      </div>
      <BoxGrip item={item} mode={mode} />
    </section>
  )
}

export default function Diagram({ frame, memory, selected, onSelect, printed, setPlaying, emptyText }) {
  const ref = useRef()
  useBoxLayout(ref, memory, setPlaying)
  // Scroll only enough to reveal an off-screen matrix write. Never recenter
  // the board on every step or override an explicit variable selection.
  useLayoutEffect(() => {
    const board = ref.current
    if (selected || !memory?.layout.compact) return
    const cell = board.querySelector('.matrix .cell.lit')
    if (!cell) return
    const active = cell.getBoundingClientRect(), bounds = board.getBoundingClientRect()
    if (active.top < bounds.top) board.scrollTop += active.top - bounds.top - 6
    else if (active.bottom > bounds.bottom) board.scrollTop += active.bottom - bounds.bottom + 6
  }, [memory, selected])
  useLayoutEffect(() => {
    const board = ref.current
    if (!selected) return
    const item = Array.from(board.querySelectorAll('[data-variable]')).find(
      (el) => el.dataset.variable === selected,
    )
    if (item) {
      const { top, bottom } = item.getBoundingClientRect(),
        bounds = board.getBoundingClientRect()
      if (top < bounds.top || bottom > bounds.bottom) board.scrollTop += top - bounds.top - 10
    }
  }, [selected])
  return (
    <div className="canvas" ref={ref}>
      {!memory?.slots.length ? (
        <Empty
          text={
            !frame
              ? emptyText || 'Press Debug to begin at step 1.'
              : printed
                ? 'This line writes to Output.'
                : 'No variables on this step.'
          }
        />
      ) : (
        <div className={memory.layout.compact ? 'scopeTray compact' : 'scopeTray'} role="group" aria-label="Variables in memory">
          {memory.slots.map(({ item, slot }) => {
            if (!item && slot.shape === 'box')
              return <div key={slot.name} className="scalar reserved" aria-hidden="true" />
            const Component = slot.shape === 'box' ? ScalarBox : Structure
            return (
              <Component
                key={slot.name}
                item={item}
                slot={slot}
                frame={frame}
                prior={memory.previous}
                focused={selected === slot.name}
                onSelect={onSelect}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
