// Inserted only in the temporary, traced version of a C++ program.
#include <iostream>
#include <sstream>
#include <iterator>
#include <vector>
#include <string>
#include <type_traits>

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
inline int budget;
template<class T> void value(ostream& out, const T& item, int depth = 0) {
  if (--budget < 0 || depth > 5) { out << "\"...\""; return; }
  if constexpr (is_same_v<T, string>) quote(out, item);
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
    if constexpr (is_copy_constructible_v<typename T::value_type> && is_arithmetic_v<typename T::value_type>) {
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
