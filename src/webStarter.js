export const blankWeb = { html: '', css: '', javascript: '' }

const keys = Object.keys(blankWeb)

export function loadWebProject(project, legacy) {
  if (project && keys.every(key => typeof project[key] === 'string')) return project
  // Older versions saved only the edited tabs. An empty saved draft is a
  // deliberate edit too. Do not refill missing tabs with the study tracker.
  const saved = keys.filter(key => typeof legacy[key]?.source === 'string' && legacy[key].source !== webStarter[key])
  if (!saved.length) return webStarter
  return { ...blankWeb, ...Object.fromEntries(saved.map(key => [key, legacy[key].source])) }
}

export function editWebProject(files, key, source, replacing) {
  const next = { ...files, [key]: source }
  if ((!source.trim() || replacing) && source !== files[key]) {
    for (const other of keys) {
      if (other !== key && files[other] === webStarter[other]) next[other] = ''
    }
  }
  return next
}

export const webStarter = {
  html: `<main class="card">
  <span>WEEKLY GOAL</span>
  <h1>Study tracker</h1>
  <p><strong id="total">0</strong> / 12 hours</p>
  <progress max="12" value="0"></progress>
  <button id="add">+ Add an hour</button>
</main>`,
  css: `body {
  display: grid;
  place-items: center;
  margin: 0;
  min-height: 100vh;
  background: #e6efe9;
  color: #1e3930;
  font: 16px system-ui, sans-serif;
}
.card {
  width: min(300px, 72vw);
  padding: 32px;
  background: white;
  border-radius: 20px;
  box-shadow: 0 12px 40px #153a2814;
}
span { letter-spacing: 2px; font-size: 11px; font-weight: 700; }
h1 { margin: 8px 0 24px; letter-spacing: -1px; }
strong { font-size: 32px; }
progress, button { width: 100%; accent-color: #22755d; }
button {
  margin-top: 24px;
  padding: 13px;
  background: #195a47;
  color: white;
  border: none;
  border-radius: 10px;
  font: inherit;
  cursor: pointer;
}
button:hover { background: #13765a; }`,
  javascript: `const hours = [2, 1, 3];
let total = 0;

for (const value of hours) {
  total += value;
  console.log("Hours so far:", total);
}

function render() {
  document.querySelector("#total").textContent = total;
  document.querySelector("progress").value = total;
}

if (document.querySelector("#add")) {
  render();
  document.querySelector("#add").onclick = () => {
    if (total < 12) {
      total++;
      render();
      console.log("New total:", total);
    }
  };
}`,
}
