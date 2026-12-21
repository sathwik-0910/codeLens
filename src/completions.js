import { syntaxTree } from '@codemirror/language'
import { snippetCompletion } from '@codemirror/autocomplete'

const words = (text, type = 'keyword') => text.split(' ').map(label => ({ label, type }))
const template = (label, detail, body, boost = 0) =>
  snippetCompletion(body, { label, detail, type: 'snippet', boost })
const methods = (names) => names.split(' ').map(name => {
  const noArgs = name.endsWith('()')
  const label = name.replace('()', '')
  return snippetCompletion(label + (noArgs ? '()' : '(#{})'), {
    label, type: 'method', detail: noArgs ? '()' : '(…)',
  })
})

const shared = [
  template('for', 'counted loop', 'for (int #{i} = 0; #{i} < #{n}; #{i}++) {\n\t#{0}\n}'),
  template('while', 'loop', 'while (#{condition}) {\n\t#{0}\n}'),
  template('if', 'condition', 'if (#{condition}) {\n\t#{0}\n}'),
  template('ifelse', 'two branches', 'if (#{condition}) {\n\t#{}\n} else {\n\t#{0}\n}'),
  ...words('boolean bool break case catch char class const continue default do double else enum false float int long new private protected public return short static switch this throw true try void'),
]
const output = methods('println print printf flush()')
const java = [
  template('sout', 'System.out.println', 'System.out.println(#{});'),
  template('System.out.println', 'print a line', 'System.out.println(#{});', -1),
  template('println', 'print a line', 'System.out.println(#{});'),
  template('main', 'Java entry point', 'public static void main(String[] args) {\n\t#{0}\n}'),
  template('scanner', 'read input', 'java.util.Scanner #{sc} = new java.util.Scanner(System.in);'),
  template('foreach', 'enhanced loop', 'for (#{int} #{item} : #{values}) {\n\t#{0}\n}'),
  ...words('abstract byte extends final finally implements import instanceof interface null package record super synchronized throws var'),
  ...words('System Math String StringBuilder Integer Double Character Boolean Object Scanner Arrays Collections List ArrayList LinkedList Stack Queue PriorityQueue ArrayDeque HashMap Map Set HashSet', 'class'),
]
const standard = [
  template('cout', 'print', 'cout << #{};'),
  template('cin', 'read input', 'cin >> #{};'),
  ...words('endl string vector array list pair queue deque stack set map unordered_map unordered_set priority_queue size_t', 'type'),
  ...methods('sort min max swap find getline reverse accumulate lower_bound upper_bound'),
]
const qualified = standard.map(option => {
  const { label } = option
  if (label === 'cout' || label === 'cin')
    return template(label, 'std::' + label, 'std::' + label + (label === 'cout' ? ' << #{};' : ' >> #{};'))
  if (option.type === 'method')
    return snippetCompletion('std::' + label + '(#{})', { label, type: 'function', detail: 'std::' })
  return { ...option, detail: 'std::', apply: 'std::' + label }
})
const cpp = [
  template('main', 'C++ entry point', 'int main() {\n\t#{0}\n\treturn 0;\n}'),
  template('foreach', 'range loop', 'for (const auto& #{item} : #{values}) {\n\t#{0}\n}'),
  ...words('auto constexpr delete namespace nullptr operator sizeof struct template typename using unsigned virtual std'),
]
const c = [
  ...shared.filter(o => o.type === 'snippet'),
  template('main', 'C entry point', 'int main(void) {\n\t#{0}\n\treturn 0;\n}'),
  template('printf', 'print', 'printf("#{%d}\\n", #{value});'),
  template('scanf', 'read input', 'scanf("#{%d}", &#{value});'),
  ...words('auto bool break case char const continue default do double else enum false float int long return short signed sizeof static struct switch true typedef union unsigned void volatile NULL size_t'),
  ...methods('malloc calloc realloc free strlen strcmp strcpy memcpy memset puts fgets getchar() sqrt pow'),
]
const python = [
  template('for', 'iterate', 'for #{item} in #{values}:\n\t#{0}'),
  template('while', 'loop', 'while #{condition}:\n\t#{0}'),
  template('if', 'condition', 'if #{condition}:\n\t#{0}'),
  template('def', 'function', 'def #{name}(#{args}):\n\t#{0}'),
  ...words('and as assert async await break class continue del elif else except False finally from global import in is lambda None nonlocal not or pass raise return True try with yield'),
  ...methods('print input() int float str bool list dict tuple set range len sum max min sorted zip map filter enumerate reversed abs round open isinstance'),
]
const pythonMethods = methods('append extend insert pop remove clear() sort() reverse() split() strip() join items() keys() values() get update add popleft()')
const members = {
  System: [...words('out in err', 'property'), ...methods('currentTimeMillis() nanoTime() exit')],
  'System.out': output, 'System.err': output,
  Math: methods('max min abs sqrt pow round floor ceil random()'),
  Arrays: methods('sort fill binarySearch copyOf toString deepToString asList'),
  Collections: methods('sort reverse max min shuffle'),
  Integer: methods('parseInt valueOf toString'),
  Scanner: methods('nextInt() next() nextLine() nextDouble() nextLong() hasNext() hasNextInt() close()'),
  String: methods('length() charAt substring equals equalsIgnoreCase contains indexOf split trim() replace toLowerCase() toUpperCase() isEmpty()'),
  StringBuilder: methods('append insert reverse() length() charAt toString()'),
  array: words('length', 'property'),
  list: methods('add get set size() remove contains clear() isEmpty()'),
  Map: methods('put get getOrDefault containsKey remove size() keySet() values() entrySet()'),
  Queue: methods('offer poll() peek() add remove() size() isEmpty()'),
  Stack: methods('push pop() peek() empty() size() isEmpty()'),
  Set: methods('add remove contains size() isEmpty()'),
  vector: methods('push_back pop_back() size() empty() front() back() begin() end() clear() at resize'),
  deque: methods('push_back push_front pop_back() pop_front() size() empty() front() back() begin() end() clear() resize'),
  string: methods('length() size() substr find append push_back empty() begin() end() clear()'),
  stack: methods('push pop() top() size() empty()'),
  queue: methods('push pop() front() back() size() empty()'),
  map: methods('insert find count erase size() empty() begin() end()'),
}

// Only offer a receiver's methods for recognizable declarations in this file.
// Unknown receivers still get identifiers from the source, without an API guess.
function receiverOptions(receiver, prefix, isCpp) {
  if (!isCpp && receiver === 'String') return methods('valueOf format join')
  if (!isCpp && ['System', 'System.out', 'System.err', 'Arrays', 'Math', 'Integer', 'Collections'].includes(receiver))
    return members[receiver]
  const name = receiver.replaceAll('$', '\\$')
  const declaration = new RegExp('\\b(\\w+)(?:\\s*<[^;{}]+>)?(?:\\s*(\\[\\s*\\]))?\\s+[&*]*' + name + '(?![\\w$])', 'g')
  const match = [...prefix.matchAll(declaration)].at(-1)
  if (!match) return
  if (!isCpp && match[2]) return members.array
  const type = match[1]
  if (isCpp) {
    if (type === 'unordered_map' || type === 'set' || type === 'unordered_set') return members.map
    if (type === 'list') return members.deque
    if (type === 'priority_queue') return members.stack
  } else {
    if (/^(?:ArrayList|LinkedList|List)$/.test(type)) return members.list
    if (/^(?:Hash|Tree)?Map$/.test(type)) return members.Map
    if (/^(?:Hash|Tree)?Set$/.test(type)) return members.Set
    if (type === 'PriorityQueue') return members.Queue
  }
  return Object.hasOwn(members, type) ? members[type] : undefined
}

export function suggestions(language) {
  const isCpp = language === 'cpp'
  const base = language === 'python' ? python : language === 'c' ? c
    : [...shared.filter(o => o.label !== (isCpp ? 'boolean' : 'bool')), ...(isCpp ? cpp : java)]
  return context => {
    const { state, pos, explicit } = context
    if (state.readOnly) return null
    const tree = syntaxTree(state)
    for (let node = tree.resolveInner(pos, -1); node; node = node.parent)
      if (/Comment|StringLiteral|CharLiteral|CharacterLiteral|TextBlock|RawString|^String$|^Char$/.test(node.name)) return null
    const word = context.matchBefore(/[\w$]*/)
    if (!word || /^\d/.test(word.text)) return null
    const prefix = state.sliceDoc(0, word.from)
    const receiver = prefix.match(/([\w$]+(?:\.(?:out|err))?)(\.|::|->)$/)
    if (!explicit && !word.text && !receiver) return null
    let options
    if (receiver) {
      options = language === 'python' ? pythonMethods : language === 'c' ? undefined
        : isCpp && receiver[1] === 'std' && receiver[2] === '::'
        ? standard : receiverOptions(receiver[1], prefix, isCpp)
    }
    if (!options) {
      if (receiver && !explicit && !word.text) return null
      options = receiver ? [] : [...base]
      if (!receiver && isCpp)
        options.push(...(/\busing\s+namespace\s+std\s*;/.test(prefix) ? standard : qualified))
      const seen = new Set(options.map(o => o.label))
      tree.iterate({
        enter(node) {
          if (node.from === word.from || !/^(Definition|Identifier|FieldIdentifier|TypeIdentifier|VariableName|PropertyName)$/.test(node.name)) return
          const label = state.sliceDoc(node.from, node.to)
          if (seen.has(label) || label.length > 70) return
          seen.add(label)
          const fn = /MethodDeclaration|FunctionDeclarator/.test(node.node.parent?.name)
          options.push({ label, type: fn ? 'function' : 'variable', detail: 'this file', boost: 2 })
        },
      })
    }
    return { from: word.from, options, validFor: /^[\w$]*$/ }
  }
}
