import { useLayoutEffect, useRef } from 'react'
import { EditorState, StateEffect, StateField, Compartment } from '@codemirror/state'
import {
  EditorView,
  Decoration,
  keymap,
  lineNumbers,
  highlightSpecialChars,
  drawSelection,
  highlightActiveLineGutter,
} from '@codemirror/view'
import {
  syntaxHighlighting,
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  indentUnit,
} from '@codemirror/language'
import { history, historyKeymap, defaultKeymap, indentWithTab } from '@codemirror/commands'
import {
  acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, closeCompletion,
} from '@codemirror/autocomplete'
import { suggestions } from './completions'
import { cpp } from '@codemirror/lang-cpp'
import { java } from '@codemirror/lang-java'
import { languages } from '../shared/languages.js'
import { tags } from '@lezer/highlight'

const colors = HighlightStyle.define([
  { tag: [tags.tagName, tags.angleBracket], color: 'var(--tan)' },
  { tag: [tags.attributeName, tags.propertyName], color: 'var(--accent)' },
  { tag: tags.attributeValue, color: 'var(--sage)' },
  { tag: [tags.keyword, tags.modifier, tags.controlKeyword], color: 'var(--lavender)', fontWeight: '600' },
  { tag: [tags.typeName, tags.className, tags.standard(tags.name)], color: 'var(--accent)' },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.propertyName),
      tags.definition(tags.propertyName),
    ],
    color: 'var(--cream)',
  },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--gold)' },
  { tag: [tags.string, tags.character], color: 'var(--sage)' },
  { tag: [tags.comment], color: 'var(--dim)', fontStyle: 'italic' },
  { tag: [tags.punctuation, tags.operator], color: 'var(--sub)' },
])
const mark = StateEffect.define()
const activeLine = StateField.define({
  create: () => Decoration.none,
  update(previous, tr) {
    for (const e of tr.effects)
      if (e.is(mark)) {
        return e.value
          ? Decoration.set([
              Decoration.line({ class: 'executed' }).range(tr.state.doc.line(e.value).from),
            ])
          : Decoration.none
      }
    return tr.docChanged ? Decoration.none : previous
  },
  provide: (f) => EditorView.decorations.from(f),
})
const editable = new Compartment()
export default function Editor({ language, source, onChange, line, busy, onJump, fontSize }) {
  const host = useRef(),
    view = useRef(),
    handles = useRef()
  handles.current = { onChange, onJump }
  useLayoutEffect(() => {
    const syntax = new Compartment()
    const cm = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: source,
        extensions: [
          lineNumbers({
            domEventHandlers: {
              mousedown(_, pos) {
                handles.current.onJump(cm.state.doc.lineAt(pos.from).number)
                return true
              },
            },
          }),
          history(),
          syntax.of(languages[language].web || language === 'python' ? [] : language === 'java' ? java() : cpp()),
          autocompletion({
            ...(languages[language].web ? {} : { override: [suggestions(language)] }),
            activateOnTypingDelay: 100,
            maxRenderedOptions: 24,
            interactionDelay: 40,
          }),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          highlightSpecialChars(),
          drawSelection(),
          EditorView.lineWrapping,
          highlightActiveLineGutter(),
          indentUnit.of('    '),
          activeLine,
          syntaxHighlighting(colors),
          EditorView.theme({}, { dark: true }),
          editable.of(EditorState.readOnly.of(false)),
          EditorView.contentAttributes.of({ 'aria-label': languages[language].name + ' source code', spellcheck: 'false' }),
          keymap.of([{ key: 'Tab', run: acceptCompletion }, ...closeBracketsKeymap,
            ...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.updateListener.of((u) => {
            if (!u.docChanged) return
            let replacing = false
            if (languages[language].web && u.startState.doc.length) {
              u.changes.iterChangedRanges((from, to) => {
                if (from === 0 && to === u.startState.doc.length) replacing = true
              })
            }
            handles.current.onChange(u.state.doc.toString(), replacing)
          }),
        ],
      }),
    })
    view.current = cm
    const modules = {
      python: () => import('@codemirror/lang-python'),
      html: () => import('@codemirror/lang-html'),
      css: () => import('@codemirror/lang-css'),
      javascript: () => import('@codemirror/lang-javascript'),
    }
    if (modules[language]) {
      modules[language]().then(module => {
        if (view.current === cm) cm.dispatch({ effects: syntax.reconfigure(module[language]()) })
      }).catch(() => { /* Editing and execution still work if highlighting is offline. */ })
    }
    return () => {
      view.current = null
      cm.destroy()
    }
  }, [])
  useLayoutEffect(() => {
    const cm = view.current
    if (busy) closeCompletion(cm)
    const valid = line > 0 && line <= cm.state.doc.lines
    const effects = [mark.of(valid ? line : 0), editable.reconfigure(EditorState.readOnly.of(busy))]
    const mobile = matchMedia('(max-width: 780px)').matches
    if (valid && !mobile)
      effects.push(
        EditorView.scrollIntoView(cm.state.doc.line(line).from, { y: 'nearest', yMargin: 40 }),
      )
    cm.dispatch({ effects })
    // CodeMirror's default scroll also moves scrollable ancestors. On phones
    // that pulls the diagram beneath the fixed playback bar on each step.
    if (valid && mobile) cm.requestMeasure({
      key: mark,
      read(view) {
        if (line > view.state.doc.lines) return 0
        const block = view.lineBlockAt(view.state.doc.line(line).from)
        const viewport = view.scrollDOM.getBoundingClientRect()
        const top = view.documentTop + block.top - viewport.top
        const bottom = view.documentTop + block.bottom - viewport.bottom
        return top < 16 ? top - 16 : bottom > -16 ? bottom + 16 : 0
      },
      write(delta, view) { if (delta) view.scrollDOM.scrollTop += delta },
    })
  }, [line, busy])
  return <div className="code" ref={host} style={{ '--font': fontSize + 'px' }} />
}
