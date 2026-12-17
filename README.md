# Stepwise

A dark Java editor and visual debugger for learning data structures. Run a program to see its final state or replay it one statement at a time. Code, standard input, and traces stay in your browser.

![Stepwise showing the output of peek and a three-element stack](docs/workspace.png)

## Deploy to Vercel

1. In [New Project](https://vercel.com/new), import the private GitHub repository **stepwise-java**. If it is missing, grant the [Vercel GitHub app](https://vercel.com/docs/git/vercel-for-github) access to it.
2. Leave the root at the repository root. The [Vite preset](https://vercel.com/docs/frameworks/frontend/vite), `npm run build`, and `dist` are specified in `vercel.json`. Use Node.js 22.12 or newer. Keep the default install command. No environment variables or external compiler service are required.
3. Choose **Deploy**. Open **Stack** and click **Debug**, then move forward until `stack.peek()` returns 30. Try changing the last push to 42 and click **Run** to confirm the deployed compiler works.

## Use the debugger

- Choose an example from the book menu or use **Playground**. Each example has a separate local draft. Use the restore arrow to discard edits to that example.
- Write one source file, with a conventional `public static void main(String[] args)` entry point. Supply any `System.in` text in **Stdin** before starting.
- **Debug** starts at the first recorded step. **Run** jumps to the end. Both compile your current source. Move backward, play, change speed, drag the timeline, or click a line number to jump to its next recorded visit. Use Ctrl or Cmd + Enter to run and add Shift to debug.
- The highlighted line shows the statement that just executed. Conditions show their Boolean result. Return, break, continue and throw statements are marked before control transfers. Multiple statements on one line can create several steps.
- Click a row in **Variables** to inspect a value. Change its view with the adjacent diagram picker. **Call stack** shows active method names during recursion.
- Download a `.java` file with the down arrow. Standard input is saved separately in browser storage. Avoid entering credentials or sensitive data.

## Supported views

| Data | Visualization |
| --- | --- |
| Numbers, booleans, characters and strings | Value, name and type |
| Arrays, lists and sets | Cells, with indices where appropriate |
| 2D or ragged arrays | Rows of cells, optionally an edge list or adjacency matrix |
| Stack, queue, deque and LinkedList | Top, front and back, or connected nodes |
| Maps | Key and value pairs |
| Linked nodes | Follow `next`, `nextNode` or `link` and indicate cycles |
| Trees | Follow `left` and `right`, `leftChild` and `rightChild`, or `children`. Arrays also support heap order |
| Graphs | Use a map of lists, adjacency lists, edge pairs, an adjacency matrix, or node objects with `neighbors`, `neighbours` or `edges` |
| Other user classes | Inspect declared fields, including private fields, and references |

Graph views show arrows. For an undirected graph, include both directions in its adjacency list. Node labels use common fields such as `val`, `value`, `key`, `data`, `label`, or `id`. When an array has an ambiguous interpretation, choose the intended view manually.

## Run locally

Install Node.js 22.12+ and npm. Use a recent browser with WebAssembly GC support. Localhost and HTTPS provide the browser features used by the debugger.

```sh
npm ci
npm run dev
```

The predev and prebuild scripts copy the pinned [LiveCodes Java WASM](https://github.com/live-codes/java) distribution and notices into the ignored `public/java` directory. The production bundle serves the compiler and all fonts directly. A JDK is unnecessary on the host.

## Testing

```sh
npm test
npm run test:java
npm run test:browser
```

The last two commands need Chrome. Set `CHROME_PATH` to a compatible Chromium executable if Chrome is unavailable. `test:java` runs all 11 examples in a real browser with and without instrumentation, compares stdout, and checks the saved example traces. `test:browser` exercises the production UI under its deployment security policy. It checks edits, stepping, mobile widths, Java input, errors, cycle detection, cancellation and limits.

## How it works

- CodeMirror handles editing. The Lezer Java parser locates method scopes, declarations, condition checks and statements. `src/debug/instrument.js` inserts probes into a temporary copy without changing the visible editor or line numbering.
- OpenJDK javac compiles the instrumented source in a Web Worker. TeaVM compiles the result to WebAssembly. `Recorder.java` emits bounded snapshots of variables, method names and object references alongside stdout. Every snapshot has its own object table to preserve aliases and cycles.
- `src/debug/model.js` and `src/Diagram.jsx` interpret those snapshots. Playback reads immutable snapshots, so stepping backward does not re-execute code.
- `src/samples.json` contains compiler-generated traces to make unedited examples immediately explorable. To refresh after editing the examples or recorder, run `npm run samples`. The **Run** and **Debug** buttons always execute the current program again.

## Limits

This is a teaching tool with a subset of the Java class library. It targets small single-file programs. No Maven or Gradle dependencies, native libraries, interactive terminal, GUI, or full JVM debugging are provided. Source instrumentation can miss statements in constructors, lambdas, initializers, complex control flow or modern Java syntax. The runner retries the plain program and shows a warning if only the instrumented copy fails to compile.

A run has 20 seconds, including initial compiler loading. Source and input are each limited to 50,000 characters. The recorder keeps up to 800 steps or about 1.4 million serialized characters. Each step is bounded to 40 active calls, 100 references, about 400 values, 100 entries per sequence, 60 map pairs and 40 fields per object. Long strings and large structures are abbreviated. The final console displays up to 50,000 characters. The build script adds a 2 Mi-character cap per worker output channel. Avoid running untrusted or resource-intensive programs.

Runtime notices and source pointers ship at `/java/THIRD-PARTY-NOTICES.md` with the deployed site. The Java worker needs WebAssembly and dynamic JavaScript bindings, reflected in the project's security policy.
