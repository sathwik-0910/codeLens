# Loaded only for entitled sessions. Insert statements at AST boundaries so a
# condition, function argument or iterator is never evaluated a second time.
import ast
import collections
import itertools
import json
import sys
import types

_probe_name = "_cl_" + token.replace("@", "").replace("-", "")
_sites = []
_lines = source.splitlines()
_limit = 800
_bytes = 0


class Recorder(ast.NodeTransformer):
    scope = ()

    def probe(self, node, action, phase=None, code=None):
        site = dict(line=node.lineno, action=action, scope=self.scope,
                    code=(code or _lines[node.lineno - 1].strip())[:300])
        if phase:
            site["phase"] = phase
        index = len(_sites)
        _sites.append(site)
        return ast.copy_location(ast.Expr(ast.Call(ast.Name(_probe_name, ast.Load()),
                                                   [ast.Constant(index)], [])), node)

    def visit_FunctionDef(self, node):
        outer, self.scope = self.scope, ()
        self.generic_visit(node)
        node.body.insert(int(ast.get_docstring(node) is not None), self.probe(node, "call"))
        self.scope = outer
        return node

    visit_AsyncFunctionDef = visit_FunctionDef

    def visit_For(self, node):
        outer = self.scope
        self.scope += (len(_sites),)
        check = ast.unparse(node.test) if isinstance(node, ast.While) else None
        passed = self.probe(node, "true" if check else "loop", "test" if check else "begin", check)
        ended = self.probe(node, "false", "test", check or "More items")
        self.generic_visit(node)
        node.body.insert(0, passed)
        # Python skips the else suite on break, even for one-line loops.
        node.orelse.insert(0, ended)
        self.scope = outer
        return node

    visit_AsyncFor = visit_While = visit_For

    def visit_If(self, node):
        self.generic_visit(node)
        for suite, action in [(node.body, "true"), (node.orelse, "false")]:
            suite.insert(0, self.probe(node, action, code=ast.unparse(node.test)))
        return node

    def visit(self, node):
        if isinstance(node, (ast.Return, ast.Continue, ast.Break, ast.Raise)):
            action = "throw" if isinstance(node, ast.Raise) else type(node).__name__.lower()
            return [self.probe(node, action), node]
        if isinstance(node, (ast.Assign, ast.AnnAssign, ast.AugAssign, ast.Expr, ast.Delete, ast.Assert)):
            if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant):
                return node  # Keep docstrings and future imports in their original positions.
            action = "declare" if isinstance(node, (ast.Assign, ast.AnnAssign)) else "step"
            return [node, self.probe(node, action)]
        return super().visit(node)


def snapshot(frame):
    heap, seen, variables = [], {}, []
    budget = 300

    def capture(v, key="", depth=0):
        nonlocal budget
        if budget <= 0 or depth > 80:
            return "…"
        budget -= 1
        t = type(v)
        if v is None:
            return None
        if t is str:
            return repr(v[:200]) + ("…" if len(v) > 200 else "")
        if t in (bool, float, complex, int):
            return str(v)[:240]
        if t is bytes:
            return repr(v[:100])
        if id(v) in seen:
            return seen[id(v)]
        if t in (dict, collections.defaultdict, collections.Counter, collections.OrderedDict):
            kind, items, size = "map", v.items(), len(v)
        elif t in (list, tuple, range, set, frozenset, collections.deque):
            kind = "set" if t in (set, frozenset) else "array"
            if t is collections.deque or key.lower() in ("queue", "fifo"):
                kind = "queue"
            if key.lower() in ("stack", "stk", "lifo"):
                kind = "stack"
            items, size = v, len(v)
        else:
            if type(t) is not type or t.__module__ != "__main__":
                return "<" + t.__name__ + ">"
            try:
                fields = object.__getattribute__(v, "__dict__")
            except AttributeError:
                # Slot-only nodes have no __dict__. Read actual storage slots,
                # without invoking properties or user-defined getters.
                fields = {}
                for cls in t.__mro__:
                    for name, slot in vars(cls).items():
                        if type(slot) is types.MemberDescriptorType:
                            try:
                                fields[name] = slot.__get__(v, t)
                            except AttributeError:
                                pass
                if not fields:
                    return "<" + t.__name__ + ">"
            kind, items, size = "object", fields.items(), len(fields)
        index = seen[id(v)] = len(heap)
        values = []
        heap.append([kind, t.__name__, values, size])
        for item in itertools.islice(items, 100):
            if budget <= 0:
                break
            if kind in ("map", "object"):
                k, item = item
                values.append(k if kind == "object" else capture(k, depth=depth + 1))
            values.append(capture(item, depth=depth + 1))
        return index

    for key, item in frame.f_locals.items():
        if (type(key) is not str or key.startswith("__") or key == _probe_name or
                isinstance(item, (types.ModuleType, type, types.FunctionType, types.BuiltinFunctionType))):
            continue
        try:
            variables.append(dict(name=key, type=type(item).__name__, value=capture(item, key)))
        except Exception:
            continue
        if len(variables) == 40:
            break
    calls = []
    while frame and frame.f_code.co_filename == "main.py" and len(calls) < 40:
        calls.append(frame.f_code.co_name)
        frame = frame.f_back
    return dict(vars=variables, heap=heap, calls=calls[::-1])


def step(index):
    global _limit, _bytes
    if _limit < 0:
        return
    if not _limit or _bytes >= 1500000:
        _limit = -1
        emit("limit")
        return
    try:
        data = json.dumps({**_sites[index], **snapshot(sys._getframe(1))}, separators=(",", ":"))
    except Exception:
        return
    _bytes += len(data)
    _limit -= 1
    emit(data)


def prepare():
    tree = Recorder().visit(ast.parse(source, filename="main.py"))
    program = compile(ast.fix_missing_locations(tree), "main.py", "exec")
    namespace[_probe_name] = step
    return program
