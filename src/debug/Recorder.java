// Appended to a user's source in memory. No reflection or filesystem access.
interface __SWView {
    Object[] __swRead();
}

final class __SW {
    private static int steps, spent;
    private static final java.util.ArrayList<String> calls = new java.util.ArrayList<>();
    private static final java.util.ArrayList<Object> heap = new java.util.ArrayList<>();
    private static StringBuilder b;
    private static int budget;

    static void enter(String method) { calls.add(method); }
    static void exit() { calls.remove(calls.size()-1); }

    static boolean test(boolean result, int line, Object[] vars) {
        hit(line, result ? "true" : "false", vars);
        return result;
    }

    static void hit(int line, String action, Object[] vars) {
        if (steps >= 800 || spent >= 1400000) {
            if (steps != -1) {
                System.out.println("__SW_TOKEN__limit");
                steps = -1;
            }
            return;
        }
        if (steps < 0) return;
        steps++;
        heap.clear();
        budget = 400;
        b = new StringBuilder();
        b.append('[').append(line).append(',');
        quote(action);
        b.append(",[");
        for (int i = Math.max(0, calls.size()-40); i < calls.size(); i++) {
            quote(calls.get(i));
            if(i+1<calls.size()) b.append(',');
        }
        b.append("],[");
        for(int i=0;i<vars.length;i+=3) {
            if(i!=0) b.append(',');
            b.append('[');
            quote((String)vars[i]);
            b.append(',');
            quote((String)vars[i+1]);
            b.append(',');
            value(vars[i+2]);
            b.append(']');
        }
        b.append("],[");
        for(int i=0; i<heap.size(); i++) {
            if(i>0) b.append(',');
            Object obj = heap.get(i);
            int start = b.length();
            try {
                describe(obj);
            } catch (Throwable ignored) {
                String msg = ignored.toString();
                b.setLength(start);
                b.append("[\"object\",\"Unavailable\",[]]");
                if (msg == null) b.append("");
            }
        }
        b.append("]]");
        spent += b.length();
        System.out.println("__SW_TOKEN__" + b.toString());
        heap.clear();
    }

    private static void quote(String text) {
        b.append('"');
        int n = Math.min(text.length(), 240);
        for(int i=0;i<n;i++) {
            char c=text.charAt(i);
            if(c=='"' || c=='\\') b.append('\\').append(c);
            else if(c<32 || c>=127) {
                String h = Integer.toHexString(c);
                b.append("\\u").append("0000".substring(h.length())).append(h);
            }
            else b.append(c);
        }
        if(n<text.length()) b.append("...");
        b.append('"');
    }
    private static void value(Object obj) {
        if (--budget < 0) { quote("…"); return; }
        if (obj == null) {b.append("null");return;}
        if (obj instanceof String) {quote("\""+obj+"\"");return;}
        if (obj instanceof Character) {quote("'"+obj+"'");return;}
        if (obj instanceof Number || obj instanceof Boolean || obj instanceof StringBuilder ||
            obj instanceof StringBuffer || obj instanceof Enum) {
            quote(String.valueOf(obj));return;
        }
        for(int i=0;i<heap.size();i++) {
            if(heap.get(i)==obj){ b.append(i);return; }
        }
        if (heap.size()>=100) {quote("…");return;}
        b.append(heap.size());
        heap.add(obj);
    }

    private static void begin(String kind, String name) {
        b.append('[');
        quote(kind);
        b.append(',');
        quote(name);
        b.append(",[");
    }
    private static void describe(Object obj) {
        String name = obj.getClass().getSimpleName();
        int size = 0;
        if(obj instanceof __SWView) {
            begin("object",name);
            Object[] pairs = ((__SWView)obj).__swRead();
            for(int i=0;i<pairs.length && i<80;i+=2) {
                if(i>0)b.append(',');
                quote((String)pairs[i]);
                b.append(',');
                value(pairs[i+1]);
            }
            size=pairs.length/2;
        } else if(obj instanceof java.util.Map) {
            begin("map",name);
            java.util.Map<?,?> map=(java.util.Map<?,?>)obj;
            size=map.size();
            int i=0;
            for(java.util.Map.Entry<?,?> item : map.entrySet()){
                if(i>=60 || budget<=0)break;
                if(i++>0)b.append(',');
                value(item.getKey()); b.append(','); value(item.getValue());
            }
        } else if(obj instanceof java.util.Collection) {
            String kind = obj instanceof java.util.Stack ? "stack" :
                obj instanceof java.util.LinkedList ? "linked" :
                obj instanceof java.util.Queue ? "queue" :
                obj instanceof java.util.Set ? "set" : "list";
            begin(kind,name);
            java.util.Collection<?> c=(java.util.Collection<?>)obj;
            size=c.size();
            int i=0;
            for(Object item:c){
                if(i>=100 || budget<=0)break;
                if(i++>0)b.append(',');
                value(item);
            }
        } else if (obj instanceof Object[]) {
            begin("array",name);
            Object[] a=(Object[])obj;
            size=a.length;
            for(int i=0;i<size && i<100 && budget>0;i++) {
                if(i>0)b.append(',');
                value(a[i]);
            }
        }
        /* PRIMITIVE_ARRAYS */
        else {begin("object",name);}
        b.append("],").append(size).append(']');
    }
}
