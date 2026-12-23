// Cases exercised against the shipped Java compiler, outside the UI.
export const substring = {
  title: 'Longest common substring using a dynamically sized matrix',
  source: `import java.util.*;

class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);

        String s1 = sc.next();
        String s2 = sc.next();

        int n = s1.length();
        int m = s2.length();

        int[][] dp = new int[n + 1][m + 1];

        int max = 0;
        int end = 0;

        for (int i = 1; i <= n; i++) {
            for (int j = 1; j <= m; j++) {

                if (s1.charAt(i - 1) == s2.charAt(j - 1)) {
                    dp[i][j] = 1 + dp[i - 1][j - 1];

                    if (dp[i][j] > max) {
                        max = dp[i][j];
                        end = i;
                    }
                } else {
                    dp[i][j] = 0;
                }
            }
        }

        System.out.println("Length: " + max);
        System.out.println("Substring: " + s1.substring(end - max, end));
    }
}`,
  input: 'abcde abfce',
  output: 'Length: 2\nSubstring: ab',
  passes: [5, 5, 5, 5, 5, 5],
}

export const programs = [
  {
    title: 'Right-first binary tree with sparse branches and recursive traversal',
    source: `class Node { int data; Node right,left; Node(int x){ data=x; } }
class Main {
  static void visit(Node p) {
    if (p == null) return;
    visit(p.left);
    System.out.print(p.data + " ");
    visit(p.right);
  }
  public static void main(String[] args) {
    Node root=new Node(8);
    root.right=new Node(10);
    root.left=new Node(3);
    root.left.right=new Node(6);
    visit(root);
  }
}`,
    input: '', output: '3 6 8 10',
  },
  substring,
  {
    title: 'Nested and skipped loops',
    source: `int total = 0;
for (int row=0;row<3;row++) {
    for (int col=0;col<row;col++) {
        total += col + 1;
    }
}
System.out.println(total);`,
    output: '4',
    passes: [3, 0, 1, 2],
  },
  {
    title: 'Early loop exit, continue, and postcondition',
    source: `int n=0;
while(true) {
    n++;
    if(n==2)continue;
    if(n==4)break;
}
do { n--; } while(n>1);
System.out.println(n);`,
    output: '1',
    passes: [4, 3],
  },
  {
    title: 'Generics, inheritance, interfaces, and method dispatch',
    source: `interface Printable {String describe();}
class Box<T> implements Printable {
    private final T value;
    Box(T value) { this.value=value; }
    public String describe(){ return "Value " + value; }
}
class NumericBox extends Box<Integer>{
    NumericBox(int n){ super(n); }
}
public class Demo {
    public static void main(String[] args) {
        Printable box = new NumericBox(7);
        System.out.println(box.describe());
    }
}`,
    output: 'Value 7',
  },
  {
    title: 'Nested arrays, sort, binary search, and string formatting',
    source: `import java.util.*;
int[][] table = {{9, 1, 5}, {8, 2}};
Arrays.sort(table[0]);
int p = Arrays.binarySearch(table[0],5);
System.out.println("position=" + p);`,
    output: 'position=1',
  },
  {
    title: 'Deliberately thrown and caught exception',
    source: `try {
    throw new IllegalArgumentException("bad value");
} catch(IllegalArgumentException ex) {
    System.out.println(ex.getMessage());
} finally {
    System.out.println("done");
}`,
    output: 'bad value\ndone',
  },
  {
    title: 'Streams and block lambdas',
    source: `import java.util.*;
List<Integer> numbers = Arrays.asList(1,2,3);
numbers.stream().filter(x -> x>1).forEach(x -> {
    int twice = 2*x;
    System.out.println(twice);
});`,
    output: '4\n6',
  },
  {
    title: 'Multiple data structures auto-follow',
    source: `import java.util.*;
int[] data = {4,5};
Stack<Integer> st = new Stack<>();
st.push(data[0]);
LinkedList<Integer> queue = new LinkedList<>();
queue.add(st.pop());
data[1] = 8;
System.out.println(Arrays.toString(data));`,
    output: '[4, 8]',
    views: ['array', 'stack', 'stack', 'linked', 'linked', 'array', 'array'],
  },
  {
    title: 'Input-dependent loop count',
    source: `import java.util.*;
Scanner scanner = new Scanner(System.in);
int count = scanner.nextInt();
int[] data = new int[count];
for (int pos=0;pos<count;pos++) data[pos]=scanner.nextInt();
System.out.println(Arrays.toString(data));`,
    input: '3 8 6 4',
    output: '[8, 6, 4]',
    passes: [3],
  },
]
