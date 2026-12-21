export const languages = {
  java: { name: 'Java', recorder: 'java' },
  cpp: { name: 'C++', file: 'main.cpp', recorder: 'hpp' },
  c: { name: 'C', file: 'main.c', recorder: 'h' },
  python: { name: 'Python', file: 'main.py', recorder: 'py' },
}

export const languageId = value =>
  typeof value === 'string' && Object.hasOwn(languages, value) ? value : 'java'
