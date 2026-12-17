function example(id, title, body, options = {}) {
  const { imports = '', helpers = '', input = '', preview } = options
  const main = body
    .split('\n')
    .map((l) => (l ? '        ' + l : ''))
    .join('\n')
  const source =
    (imports ? 'import java.util.' + imports + ';\n\n' : '') +
    'public class Main {\n' +
    (helpers ? helpers + '\n\n' : '') +
    '    public static void main(String[] args) {\n' +
    main +
    '\n    }\n}'
  return { id, title, source, input, preview }
}

export const examples = [
  example(
    'stack',
    'Stack',
    `Stack<Integer> stack = new Stack<>();
stack.push(10);
stack.push(20);
stack.push(30);

int top = stack.peek();
System.out.println("Top: " + top);

int removed = stack.pop();
System.out.println("Popped: " + removed);
System.out.println(stack);`,
    { imports: 'Stack', preview: 6 },
  ),
  example(
    'array',
    'Array',
    `int[] nums = {4, 7, 2, 9, 5};
int sum = 0;

for (int i = 0; i < nums.length; i++) {
    sum += nums[i];
    System.out.println(sum);
}`,
    { preview: 8 },
  ),
  example(
    'tree',
    'Binary tree',
    `Node root = new Node(8);
root.left = new Node(3);
root.right = new Node(10);
root.left.left = new Node(1);
root.left.right = new Node(6);
root.right.right = new Node(14);

System.out.println(root.left.right.val);
root.left.right.val = 7;
System.out.println(root.left.right.val);`,
    {
      preview: 7,
      helpers: `    static class Node {
        int val;
        Node left, right;
        Node(int val) { this.val = val; }
    }`,
    },
  ),
  example(
    'graph',
    'Graph',
    `Map<String, List<String>> graph = new LinkedHashMap<>();
graph.put("A", List.of("B", "C"));
graph.put("B", List.of("D"));
graph.put("C", List.of("D", "E"));
graph.put("D", List.of("E"));
graph.put("E", List.of());

System.out.println(graph.get("A"));
graph.put("E", List.of("A"));
System.out.println(graph);`,
    { preview: 7, imports: '*' },
  ),
  example(
    'linked',
    'Linked list',
    `LinkedList<Integer> list = new LinkedList<>();
list.add(12);
list.add(24);
list.addFirst(6);
list.addLast(36);

System.out.println(list);
int first = list.removeFirst();
System.out.println(first);
System.out.println(list);`,
    { imports: 'LinkedList', preview: 6 },
  ),
  example(
    'queue',
    'Queue',
    `Queue<Integer> queue = new ArrayDeque<>();
queue.offer(5);
queue.offer(10);
queue.offer(15);

System.out.println(queue.peek());
int item = queue.poll();
System.out.println(item);
System.out.println(queue);`,
    { imports: '*', preview: 5 },
  ),
  example(
    'matrix',
    '2D array',
    `int[][] grid = {{1, 2, 3}, {4, 5, 6}, {7, 8, 9}};
for (int row = 0; row < grid.length; row++) {
    grid[row][row] *= 10;
    System.out.println(grid[row][row]);
}`,
    { preview: 7 },
  ),
  example(
    'map',
    'Map & set',
    `Map<String, Integer> scores = new LinkedHashMap<>();
scores.put("Ada", 8);
scores.put("Sam", 6);
scores.put("Kim", 9);

Set<String> players = new LinkedHashSet<>(scores.keySet());
System.out.println(players);
scores.put("Sam", 10);
System.out.println(scores);`,
    { imports: '*', preview: 6 },
  ),
  example(
    'variables',
    'Variables & input',
    `Scanner in = new Scanner(System.in);
String name = in.nextLine();
int age = in.nextInt();
boolean adult = age >= 18;
System.out.println(name + " is " + age);
if (adult) {
    System.out.println("Adult");
}`,
    { imports: 'Scanner', input: 'Alex\n21\n', preview: 5 },
  ),
  example(
    'recursion',
    'Recursion',
    `int answer = factorial(5);
System.out.println(answer);`,
    {
      preview: 10,
      helpers: `    static int factorial(int n) {
        if (n <= 1) return 1;
        int smaller = factorial(n - 1);
        return n * smaller;
    }`,
    },
  ),
  example('scratch', 'Playground', 'System.out.println("Hello, Java!");'),
]
