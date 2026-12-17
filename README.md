# Stepwise

A dark Java editor and visual debugger for learning data structures. Run a program to see its full output, then step through each statement at your own pace. Code, standard input, and traces stay in your browser unless you choose to share them in a report.

![Stepwise showing the third pass through a loop and the full console output](docs/workspace.png)

## Deploy to Vercel

1. In [New Project](https://vercel.com/new), import the private GitHub repository **stepwise-java**. If it is missing, grant the [Vercel GitHub app](https://vercel.com/docs/git/vercel-for-github) access to it.
2. Leave the root at the repository root. The [Vite preset](https://vercel.com/docs/frameworks/frontend/vite), `npm run build`, and `dist` are specified in `vercel.json`. Use Node.js 22.12 or newer. Keep the default install command. No environment variables or external compiler service are required.
3. Choose **Deploy**. In the array starter, edit a number, click **Run**, then click **Debug**. The full sum history should stay visible as you step through the loop.

## Use the debugger

- Paste Java statements or one complete source file with a conventional `public static void main(String[] args)` method. The active draft and input are saved locally. Restore resets the workspace to the sample array after confirmation.
- When the program uses `System.in`, **Input** appears beside **Output** below the editor. Enter data before running. Fixed-count scanner loops can display an input hint. The Java program decides how many values it actually consumes.
- **Run** compiles and records the current program. **Debug** reuses the last successful recording when code and input are unchanged. Both show the full output and pause at **Step 1**. Each print step highlights the matching text. Use Ctrl or Cmd + Enter to run and add Shift to debug.
- Click a loop summary to jump to its first pass. Numbered buttons jump to individual iterations. A failing condition appears as a separate line step and adds no extra pass. Use the arrows, slider, or automatic playback for individual statements, or click a line number to jump to its next recorded visit.
- The highlighted line shows the statement that just executed. Conditions show their Boolean result. Return, break, continue and throw statements are marked before control transfers. Multiple statements on one line can create several steps.
- Each variable in the current method has its own box or diagram. New values fill free space while earlier boxes keep their positions. Labels mark newly created, changed and read values. Click a **Variables** row to find a box, or expand the visualizer to see more at once. **Call stack** shows active method names during recursion.
- **Report** keeps your description in this tab while you work. **Send by email** asks your default email app to open a draft. Gmail and Outlook links are available if no app opens. Check the box to include your Java code, input, step, output and errors. For long reports use **Copy report** to paste the complete text. Review your email before sending.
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
| Trees | Follow `left` and `right`, `leftChild` and `rightChild`, or `children`. Node labels come from the object fields |
| Graphs | Use a map of lists, adjacency lists, edge pairs, an adjacency matrix, or node objects with `neighbors`, `neighbours` or `edges` |
| Other user classes | Inspect declared fields, including private fields, and references |

Graph views show arrows. For an undirected graph, include both directions in its adjacency list. Node labels use common fields such as `val`, `value`, `key`, `data`, `label`, or `id`. For ambiguous 2D arrays, use `edges` for edge pairs, `adj` or `adjList` for adjacency lists, and `adjMatrix` for an adjacency matrix. Ordinary 2D arrays appear as grids. Common names and runtime structure guide the visualization, so unusual representations can be misclassified.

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

The last two commands need Chrome. Set `CHROME_PATH` to a compatible Chromium executable if Chrome is unavailable. `test:java` checks eight additional programs including nested loops, input, streams and inheritance. It runs all 11 fixtures in a real browser with and without instrumentation, compares stdout, and checks the saved example traces. `test:browser` exercises the production UI under its deployment security policy. It checks edits, stepping, mobile widths, Java input, errors, cycle detection, cancellation and limits.

## How it works

- CodeMirror handles editing. The Lezer Java parser locates method scopes, declarations, condition checks and statements. `src/debug/instrument.js` inserts probes into a temporary copy without changing the visible editor or line numbering.
- OpenJDK javac compiles the instrumented source in a Web Worker. TeaVM compiles the result to WebAssembly. `Recorder.java` emits bounded snapshots of variables, method names and object references alongside stdout. Every snapshot has its own object table to preserve aliases and cycles.
- `src/debug/model.js` and `src/Diagram.jsx` interpret those snapshots. `src/debug/layout.js` reserves space for each variable across snapshots in a method call. Playback reads immutable snapshots, so stepping backward does not re-execute code.
- `src/samples.json` stores regression fixtures and a ready-to-play recording of the initial array program. Use `npm run samples` to update fixtures after editing the recorder. `src/debug/timeline.js` counts actual loop entries within each invocation.

## Limits

This is a teaching tool with a subset of the Java class library. It targets small single-file programs. No Maven or Gradle dependencies, native libraries, interactive terminal, GUI, or full JVM debugging are provided. Source instrumentation can miss statements in initializers, expression lambdas, complex control flow or newer syntax. The runner retries the plain program and shows a warning if only the instrumented copy fails to compile.

A run has 20 seconds, including initial compiler loading. Source and input are each limited to 50,000 characters. The recorder keeps up to 800 steps or about 1.4 million serialized characters. Each step is bounded to 40 active calls, 100 references, about 400 values, 100 entries per sequence, 60 map pairs and 40 fields per object. Long strings and large structures are abbreviated. The final console displays up to 50,000 characters. The build script adds a 2 Mi-character cap per worker output channel. Avoid running untrusted or resource-intensive programs.

Runtime notices and source pointers ship at `/java/THIRD-PARTY-NOTICES.md` with the deployed site. The Java worker needs WebAssembly and dynamic JavaScript bindings, reflected in the project's security policy.
