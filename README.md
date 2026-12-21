# CodeLens

A dark Java, C++, C and Python editor and visual debugger for learning data structures. Run a program to see its full output, then step through each statement at your own pace. Code, standard input, and traces stay in your browser unless you choose to share them in a report.

![CodeLens showing the third pass through a loop and the full console output](docs/workspace.png)

The screenshot uses a simulated account. [See the checkout screen with test data](docs/plans.png).

## Plans and setup

Everyone can run Java, C++, C and Python for free. **Pro** costs ₹9 for 2 calendar months and **Max** costs ₹49 for 12 calendar months. Both enable the full visual debugger. Access ends automatically without recurring charges. The owner also has debugger access.

[Set up Firebase and payments](SETUP.md) for sign-in, the owner directory and optional checkout. Manual UPI is off by default. With manual checkout enabled, a first reference unlocks full debugging while the owner verifies the credit under **My account → Payment approvals**. Approval starts the paid term. Rejection ends this access and corrections require approval. Cashfree remains available as an alternative with its own private sandbox.

## Use the debugger

- Drag the dividers to resize the editor, visualizer, output, input and variables panels. On smaller screens, drag the horizontal handles to adjust the stacked panels. Double-click a handle to restore its default, or focus it with Tab and use the arrow keys to resize and Enter to reset. Desktop and mobile sizes are saved separately in this browser.
- Type to see language-specific suggestions, or press **Ctrl + Space**. Select with the arrows and accept with Tab or Enter. Escape closes the list. Try `sout`, `System.out.`, `std::` or a vector variable followed by a dot. Suggestions come from built-in snippets and identifiers in the current file. They run locally and do not perform full type checking.

- Pick **Java**, **C++**, **C** or **Python** next to the file name. Each language keeps its own draft, input, and history. For C and C++, use one source file with `int main()`. Enter standard input before pressing Run. Give each Python `input()` call its own line.
- CodeLens starts loading the selected engine while you edit. C and C++ share Clang (about 29 MB). Python uses a separate runtime (about 12 MB). These engines download in parallel parts with individual retries. Browsers reporting data saver or a 2G connection defer these downloads until Run or Debug. C++ can start compiling locally after a pause in editing. Code only executes on demand. Java, C and C++ can reuse the last build for new input, and every new debug run still requires server authorization.
- Paste Java statements or one complete source file with a conventional `public static void main(String[] args)` method. The active draft and input are saved locally. Restore resets the workspace to the sample array after confirmation.
- Open **History** in the editor toolbar to search previous runs by source code or file name. Preview a version, then restore it to the editor with its input. The last 30 distinct programs and inputs are stored in this browser, separately for guests and each signed-in account. Code history is local to the browser profile, so avoid entering secrets on a shared device. Delete individual versions or clear history from the dialog.
- When the program uses `System.in`, **Input** appears beside **Output** below the editor. Enter data before running. Fixed-count scanner loops can display an input hint. The Java program decides how many values it actually consumes.
- **Run** displays the complete output. On a paid account it also records the program and pauses at step 1. **Debug** starts the visualizer at step 1, reusing a successful recording when possible. Each print step highlights the matching text. Use Ctrl or Cmd + Enter to run and add Shift to debug.
- Click a loop summary to jump to its first pass. Numbered buttons jump to individual iterations. A failing condition appears as a separate line step and adds no extra pass. Use the arrows, slider, or automatic playback for individual statements, or click a line number to jump to its next recorded visit.
- The highlighted line shows the statement that just executed. Conditions show their Boolean result. Return, break, continue and throw statements are marked before control transfers. Multiple statements on one line can create several steps.
- Each variable in the current method has its own box or diagram. Drag a box or its title to move it, or drag its bottom-right corner grip to resize it. Focused handles also accept arrow keys (**Shift** for 1 px). Double-click a resize grip, press **Enter** or **Space** on it, or press **Home** on a focused box to reset that box. Nearby boxes shift automatically to avoid overlap. Use **Reset box layout** in the visualizer toolbar to restore all boxes at once. New values fill free space while earlier boxes keep their positions. Labels mark newly created, changed and read values. Click a **Variables** row to find a box, or expand the visualizer to see more at once. **Call stack** shows active method names during recursion.
- **Report** keeps your description in this tab while you work. **Send by email** asks your default email app to open a draft. Gmail and Outlook links are available if no app opens. Check the box to include your code, input, step, output and errors. For long reports use **Copy report** to paste the complete text. Review your email before sending.
- Download a `.java`, `.cpp`, `.c` or `.py` file with the down arrow. Standard input is saved separately in browser storage. Avoid entering credentials or sensitive data.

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

The predev and prebuild scripts copy the pinned [LiveCodes Java WASM](https://github.com/live-codes/java) distribution and notices into the ignored `public/java` directory. They also copy Clang and its notices into `public/cpp`. The production bundle serves both compilers and all fonts directly. A JDK is unnecessary on the host.

## Testing

```sh
npm test
npm run test:java
npm run test:browser
npm run test:workspace
```

The last three commands need Chrome. Set `CHROME_PATH` to a compatible Chromium executable if Chrome is unavailable. `test:java` checks 9 additional programs and 11 example recordings. `test:browser` runs a separate test build with a simulated Google account and checkout, while exercising the real Java, C++, C and Python compilers and UI. `test:workspace` checks panel resizing, saved sizes, responsive layouts and code suggestions. With Firebase CLI and its required Java runtime installed, run `npm run test:firebase` to exercise real local Auth and Firestore emulators with a simulated Cashfree API. No real charges are made.

## How it works

- CodeMirror handles editing. The Lezer Java parser locates method scopes, declarations, condition checks and statements. `src/debug/instrument.js` inserts probes into a temporary copy without changing the visible editor or line numbering.
- OpenJDK javac compiles the instrumented source in a Web Worker. TeaVM compiles the result to WebAssembly. `Recorder.java` emits bounded snapshots of variables, method names and object references alongside stdout. Every snapshot has its own object table to preserve aliases and cycles.
- `src/debug/model.js` and `src/Diagram.jsx` interpret those snapshots. `src/debug/layout.js` reserves space for each variable across snapshots in a method call. Playback reads immutable snapshots, so stepping backward does not re-execute code.
- `src/samples.json` stores regression fixtures and a ready-to-play recording of the initial array program. Use `npm run samples` to update fixtures after editing the recorder. `src/debug/timeline.js` counts actual loop entries within each invocation.

## Limits

Python uses CPython 3.12 in a fresh WebAssembly instance for every run, with no host folders mounted. It supports single-file scripts and the bundled standard library. Package installation, native extensions, GUIs and network access are unavailable. The recorder follows statements, branches, function calls and loop passes. A comprehension runs as part of its enclosing statement. Snapshots abbreviate large values. Use a list named `stack` or a `collections.deque` for stack or queue diagrams.

C supports scalar variables, array and matrix snapshots, calls, branches and loops. Struct links between recognized local objects can be followed. Other pointers display as addresses. Initialize variables before reading them. The C debug build zero-initializes automatic storage for snapshots, so code with uninitialized reads may behave differently. Macros, complex declarations and indirect memory writes may not have complete traces.

C++ runs inside a browser worker using Clang and WebAssembly. The step recorder handles common local variables, initialized arrays, vectors, numeric stacks and queues, maps, functions and loops. Some C++ features, including custom object layouts, pointers, macros and complex control flow, have limited or no visualization. If the instrumented version fails to compile, CodeLens retries the original source and reports that the trace is unavailable. Use small single-file console programs without system dependencies.

This is a teaching tool with a subset of the Java class library. It targets small single-file programs. No Maven or Gradle dependencies, native libraries, interactive terminal, GUI, or full JVM debugging are provided. Source instrumentation can miss statements in initializers, expression lambdas, complex control flow or newer syntax. The runner retries the plain program and shows a warning if only the instrumented copy fails to compile.

Java has 20 seconds including initialization. C, C++ and Python allow up to 120 seconds for startup and 60 seconds to compile and run. Source and input are each limited to 50,000 characters. The Java recorder keeps up to 800 steps or about 1.4 million serialized characters. Each step is bounded to 40 active calls, 100 references, about 400 values, 100 entries per sequence, 60 map pairs and 40 fields per object. Long strings and large structures are abbreviated. The final console displays up to 50,000 characters. The Java build limits each output channel to 2 Mi characters. C, C++ and Python each record up to 800 steps and limits combined output in the production worker. Avoid running untrusted or resource-intensive programs.

Runtime notices and source pointers ship at `/java/THIRD-PARTY-NOTICES.md`, `/cpp/THIRD-PARTY-NOTICES.md` and `/python/README.md` with the deployed site. The Java worker needs WebAssembly and dynamic JavaScript bindings, reflected in the project's security policy.
