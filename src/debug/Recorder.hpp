// Inserted only in the temporary, traced version of a C++ program.
#include <iostream>
#include <sstream>
#include <iterator>
#include <vector>
#include <string>
#include <type_traits>
#include <memory>

namespace cl_trace {
using namespace std;
inline vector<const char*> calls;
struct Frame {
  Frame(const char* name) { calls.push_back(name); }
  ~Frame() { calls.pop_back(); }
};

inline void quote(ostream& out, const string& s) {
  out << '"';
  size_t i = 0;
  for (unsigned char c : s) {
    if (++i > 240) { out << "..."; break; }
    if (c == '"' || c == '\\') out << '\\';
    if (c < 32) out << "\\u00" << "0123456789abcdef"[c >> 4] << "0123456789abcdef"[c & 15];
    else out << c;
  }
  out << '"';
}
// Only expand pointers returned by known scalar new expressions. Local
// objects are captured directly and aliases resolve by address in the decoder.
template<class T> inline T* live[256] = {};
template<class T> T* track(T* p) {
  for (auto& slot : live<T>) if (!slot) { slot = p; break; }
  return p;
}
template<class T> T* forget(T* p) {
  for (auto& slot : live<remove_cv_t<T>>) if (slot == p) slot = nullptr;
  return p;
}
inline const void* seen[100];
inline int used;
inline void address(ostream& out, const void* p) {
  out << '"' << p << '"';
}
template<class T> constexpr bool treeNode = requires(const T& t) { t.left; t.right; } ||
    requires(const T& t) { t.leftChild; t.rightChild; } ||
    requires(const T& t) { t.left_child; t.right_child; } ||
    requires(const T& t) { t.lchild; t.rchild; } ||
    requires(const T& t) { t.leftNode; t.rightNode; } ||
    requires(const T& t) { t.leftPtr; t.rightPtr; } ||
    requires(const T& t) { t.root->left; t.root->right; };
inline int budget;
template<class T> void value(ostream& out, const T& item, int depth = 0) {
  if (--budget < 0 || depth > 5) { out << "\"...\""; return; }
  if constexpr (is_pointer_v<T> && treeNode<remove_pointer_t<T>> && !is_volatile_v<remove_pointer_t<T>>) {
    if (!item) { out << "\"nullptr\""; return; }
    for (auto p : live<remove_cv_t<remove_pointer_t<T>>>) if (item == p) {
      value(out, *p, depth);
      return;
    }
    address(out, item);
  } else if constexpr (treeNode<T> && !is_volatile_v<T>) {
    const void* addr = addressof(item);
    for (int i = 0; i < used; i++) if (seen[i] == addr) { address(out, addr); return; }
    if (used >= 100) { out << "\"...\""; return; }
    seen[used++] = addr;
    out << "{\"addr\":";
    address(out, addr);
    out << ",\"fields\":{";
    bool first = true;
    auto field = [&](const char* key, const auto& v) {
      if (!first) out << ',';
      first = false;
      quote(out, key);
      out << ':';
      value(out, v, depth);
    };
    #define CL_FIELD(key) if constexpr (requires { item.key; }) field(#key, item.key)
    CL_FIELD(val); CL_FIELD(data); CL_FIELD(value); CL_FIELD(key); CL_FIELD(x); CL_FIELD(label);
    CL_FIELD(left); CL_FIELD(right); CL_FIELD(leftChild); CL_FIELD(rightChild);
    CL_FIELD(left_child); CL_FIELD(right_child); CL_FIELD(lchild); CL_FIELD(rchild);
    CL_FIELD(leftNode); CL_FIELD(rightNode); CL_FIELD(leftPtr); CL_FIELD(rightPtr); CL_FIELD(root);
    #undef CL_FIELD
    out << "}}";
  } else if constexpr (is_same_v<T, string>) quote(out, item);
  else if constexpr (is_same_v<T, char>) quote(out, string(1, item));
  else if constexpr (is_same_v<T, unsigned char> || is_same_v<T, signed char>) quote(out, to_string(+item));
  else if constexpr (is_arithmetic_v<T>) {
    ostringstream number;
    number << boolalpha << item;
    quote(out, number.str());
  } else if constexpr (requires { begin(item); end(item); size(item); }) {
    out << '[' << size(item);
    int n = 0;
    for (const auto& element : item) {
      if (++n > 100 || budget <= 0) break;
      out << ',';
      if constexpr (requires { typename T::mapped_type; }) {
        value(out, element.first, depth + 1);
        out << ',';
        value(out, element.second, depth + 1);
      } else value(out, element, depth + 1);
    }
    out << ']';
  } else if constexpr (requires(T t) { typename T::value_type; t.pop(); t.size(); }) {
    if constexpr (is_arithmetic_v<typename T::value_type> || is_same_v<typename T::value_type, string>) {
      if (item.size() > 100) { out << "\"large container\""; return; }
      auto copy = item;
      out << '[' << copy.size();
      while (!copy.empty() && budget > 0) {
        out << ',';
        if constexpr (requires { copy.top(); }) value(out, copy.top(), depth+1);
        else value(out, copy.front(), depth+1);
        copy.pop();
      }
      out << ']';
    } else out << "\"container\"";
  } else if constexpr (is_pointer_v<T>) out << (item ? "\"pointer\"" : "\"nullptr\"");
  else out << "\"object\"";
}

inline size_t events, bytes;
template<class... Args> bool step(int id, const char* action, const Args&... args) {
  if (events >= 800 || bytes >= 1500000) {
    if (events++ <= 800) { cout << "__SW_TOKEN__limit\n"; events = 801; }
    return false;
  }
  ++events;
  budget = 300;
  used = 0;
  ostringstream out;
  out << "__SW_TOKEN__[" << id << ",\"" << action << "\",[";
  size_t first = calls.size() > 40 ? calls.size()-40 : 0;
  for (size_t i=first; i<calls.size(); ++i) {
    if (i != first) out << ',';
    quote(out, calls[i]);
  }
  out << "],[";
  int n=0;
  auto add = [&](const auto& v) {
    if (n++) out << ',';
    value(out, v);
  };
  (add(args), ...);
  out << "]]\n";
  string record = out.str();
  bytes += record.size();
  cout.write(record.data(), record.size());
  return true;
}
template<class... Args> bool test(bool result, int id, const Args&... args) {
  step(id, result ? "true" : "false", args...);
  return result;
}
}
