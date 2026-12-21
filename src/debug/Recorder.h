// Clang C probes. The output protocol shares line sites with the C++ decoder.
#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <errno.h>
#include <stdarg.h>

static const char *__cl_calls[64];
static int __cl_depth, __cl_events, __cl_bytes, __cl_budget, __cl_errno;
static char __cl_record[32768];
static size_t __cl_used;
static int __cl_enter(const char *name) {
    if (__cl_depth < 64) __cl_calls[__cl_depth] = name;
    return ++__cl_depth;
}
static void __cl_leave(int *guard) { __cl_depth = *guard - 1; }
static void __cl_write(const char *fmt, ...) {
    if (__cl_used >= sizeof __cl_record) return;
    va_list ap;
    va_start(ap, fmt);
    int n = vsnprintf(__cl_record + __cl_used, sizeof __cl_record - __cl_used, fmt, ap);
    va_end(ap);
    if (n > 0) __cl_used += n;
}
static int __cl_begin(int site, const char *action) {
    if (__cl_events < 0) return 0;
    __cl_errno = errno;
    if (__cl_events++ >= 800 || __cl_bytes >= 1500000) {
        puts("__SW_TOKEN__limit");
        __cl_events = -1;
        errno = __cl_errno;
        return 0;
    }
    __cl_used = 0;
    __cl_budget = 300;
    __cl_write("__SW_TOKEN__[%d,\"%s\",[", site, action);
    for (int i=0; i<__cl_depth && i<64; ++i)
        __cl_write("%s\"%s\"", i ? "," : "", __cl_calls[i]);
    __cl_write("],[");
    return 1;
}
static void __cl_end(void) {
    __cl_write("]]\n");
    if (__cl_used < sizeof __cl_record) {
        fwrite(__cl_record, 1, __cl_used, stdout);
        __cl_bytes += __cl_used;
    } else {
        puts("__SW_TOKEN__limit");
        __cl_events = -1;
    }
    errno = __cl_errno;
}

// Dispatch by actual C type. Never follow a user's pointer to read memory.
#define __cl_number(name, type, fmt) static void name(const void *p) { \
    __cl_write("\"" fmt "\"", *(const type *)p); \
}
__cl_number(__cl_i, int, "%d")
__cl_number(__cl_ui, unsigned int, "%u")
__cl_number(__cl_s, short, "%d")
__cl_number(__cl_us, unsigned short, "%u")
__cl_number(__cl_l, long, "%ld")
__cl_number(__cl_ul, unsigned long, "%lu")
__cl_number(__cl_ll, long long, "%lld")
__cl_number(__cl_ull, unsigned long long, "%llu")
__cl_number(__cl_f, float, "%.7g")
__cl_number(__cl_d, double, "%.15g")
__cl_number(__cl_ld, long double, "%.18Lg")
__cl_number(__cl_sc, signed char, "%d")
__cl_number(__cl_uc, unsigned char, "%u")
static void __cl_b(const void *p) { __cl_write(*(const _Bool *)p ? "\"true\"" : "\"false\""); }
static void __cl_ch(const void *p) {
    unsigned c = *(const unsigned char *)p;
    if (c >= 32 && c < 127 && c != '"' && c != '\\') __cl_write("\"%c\"", c);
    else if (!c) __cl_write("\"\\\\0\"");
    else __cl_write("\"\\u%04x\"", c);
}
static void __cl_unknown(const void *p) { __cl_write("\"object\""); }
static void __cl_pointer(const void *p) {
    uintptr_t bits;
    memcpy(&bits, p, sizeof bits);
    if (bits) __cl_write("\"0x%lx\"", (unsigned long)bits);
    else __cl_write("\"NULL\"");
}
#define __cl_scalar(x) do { \
    __cl_budget--; \
    _Generic((x), int:__cl_i, unsigned:__cl_ui, short:__cl_s, unsigned short:__cl_us, \
        long:__cl_l, unsigned long:__cl_ul, long long:__cl_ll, unsigned long long:__cl_ull, \
        float:__cl_f, double:__cl_d, long double:__cl_ld, _Bool:__cl_b, char:__cl_ch, \
        signed char:__cl_sc, unsigned char:__cl_uc, \
        default:__builtin_classify_type(x)==5 ? __cl_pointer : __cl_unknown)((const void *)&(x)); \
} while(0)
