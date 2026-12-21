const $ = id => document.getElementById(id)
const puzzles = [
  {
    topic: 'JAVA ARRAYS', hint: $('hint').textContent,
    code: $('code').textContent, choices: [4, 6, 8], output: 6,
    steps: [
      ['a →', [2,4,6], -1, 'Java creates one array. Its positions start at 0, so a[1] is 4.'],
      ['a, b →', [2,4,6], -1, 'b gets a reference to the same array. No cells are copied.'],
      ['a, b →', [2,6,6], 1, 'Add a[0] to b[1]. The middle cell changes from 4 to 4 + 2 = 6.'],
      ['a, b →', [2,6,6], 1, 'a[1] reads that same middle cell. The output is 6.'],
    ],
  },
  {
    topic: 'C++ STACKS', hint: 'Which number stays on top after the pop?',
    code: 'std::stack<int> s;\ns.push(5);\ns.push(8);\ns.pop();\nstd::cout << s.top();',
    choices: [8, 0, 5], output: 5,
    steps: [
      ['Empty stack', [], -1, 'The stack starts empty.'],
      ['', [5], 0, 'Push 5 onto the empty stack.'],
      ['', [5,8], 1, 'Push 8 above 5. The newest item is on top.'],
      ['', [5], 0, 'pop() removes the top item, 8. That leaves 5.'],
      ['', [5], 0, 'top() reads 5 without removing it. The output is 5.'],
    ],
  },
  {
    topic: 'JAVA LOOPS', hint: 'Keep an eye on the last value of i.',
    code: 'int sum = 0;\nfor (int i=1; i<5; i+=2) {\n    sum += i;\n}\nSystem.out.println(sum);',
    choices: [4, 6, 9], output: 4,
    steps: [
      ['sum →', [0], 0, 'Start with a total of 0.',0],
      ['i →', [1], 0, '1 is less than 5. Enter the loop.',1],
      ['sum →', [1], 0, 'Add 1 to 0. The new total is 1.',2],
      ['i →', [3], 0, 'Increase i by 2. Now 3 is still less than 5.',1],
      ['sum →', [4], 0, 'Add 3 to 1. Now the total is 4.',2],
      ['i →', [5], 0, '5 is not less than 5. The loop stops before adding 5.',1],
      ['sum →', [4], 0, 'Only 1 and 3 were added. The output is 4.',4],
    ],
  },
]
let index = 0, score = 0, step = 0
const heading = document.querySelector('h1')
function loadPuzzle() {
  const p = puzzles[index]
  heading.textContent = 'What prints?'
  $('topic').textContent = '0' + (index + 1) + ' / 03 · ' + p.topic
  $('score').textContent = score + ' correct'
  $('hint').textContent = p.hint
  $('answer').hidden = true
  $('code').replaceChildren(...p.code.split('\n').map((line, i) => {
    const el = document.createElement('span')
    el.dataset.line = i + 1
    el.textContent = line
    return el
  }))
  $('choices').replaceChildren(...p.choices.map(value => {
    const el = document.createElement('button')
    el.className = 'choice'
    el.textContent = value
    el.onclick = () => {
      const correct = value === p.output
      if (correct) score++
      $('score').textContent = score + ' correct'
      for (const btn of $('choices').children) {
        btn.disabled = true
        if (Number(btn.textContent) === p.output) btn.classList.add('correct')
      }
      if (!correct) el.classList.add('wrong')
      $('answer').hidden = false
      $('feedback').textContent = (correct ? 'Correct! ' : 'You picked ' + value + '. ') + 'It prints ' + p.output + '.'
      if (index === puzzles.length - 1) heading.textContent = score + ' out of 3 correct'
      show(0)
      $('next').focus({preventScroll:true})
      $('next').scrollIntoView({block:'nearest'})
    }
    return el
  }))
}
function show(n) {
  step = n
  const p = puzzles[index]
  const [caption, values, active, reason, line = step] = p.steps[n]
  Array.from($('code').children).forEach((el,i) => el.classList.toggle('on',i === line))
  $('diagram').className = index === 1 ? 'stack' : ''
  $('diagram').replaceChildren(caption, ...values.map((v,i) => {
    const el = document.createElement('b')
    if (i === active) el.className = 'active'
    el.textContent = v
    return el
  }))
  $('explain').textContent = reason
  $('prev').disabled = step === 0
  $('step').textContent = 'Step ' + (n + 1) + ' / ' + p.steps.length
  $('next').textContent = n + 1 < p.steps.length ? 'Next step →' : index === 2 ? 'Try again' : 'Next puzzle →'
}
$('prev').onclick = () => show(step - 1)
$('next').onclick = () => {
  if (step + 1 < puzzles[index].steps.length) return show(step + 1)
  index = (index + 1) % puzzles.length
  if (!index) score = 0
  loadPuzzle()
  heading.focus()
}
$('share').onclick = async () => {
  const url = location.origin + '/challenge.html?utm_source=friend&utm_medium=share'
  const text = 'Can you get 3/3 on these Java and C++ output puzzles?'
  try {
    if (navigator.share) return await navigator.share({ title: 'CodeLens', text, url })
    await navigator.clipboard.writeText(url)
    $('notice').textContent = 'Challenge link copied'
  } catch (e) {
    if (e.name !== 'AbortError') $('notice').textContent = url
  }
}
loadPuzzle()
