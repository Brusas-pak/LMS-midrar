// Fails the build when a server file imports a plain function (not a component) from a 'use client'
// file. Such a call compiles fine but crashes the page at runtime ("Attempted to call X() from the server").
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';

const root = resolve('src');
const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f)) files.push(p);
  }
})(root);

const isClient = (s) => /^\s*['"]use client['"]/.test(s);
const exportsOf = new Map();
for (const p of files) {
  const s = readFileSync(p, 'utf8');
  // Lower-case exports are plain functions or values; components start with a capital letter.
  if (isClient(s)) exportsOf.set(p, new Set([...s.matchAll(/export (?:const|function|async function|let) ([a-z]\w*)/g)].map((m) => m[1])));
}

const problems = [];
for (const p of files) {
  const s = readFileSync(p, 'utf8');
  if (isClient(s)) continue;
  for (const m of s.matchAll(/import\s*\{([^}]*)\}\s*from\s*'([^']+)'/g)) {
    const src = m[2];
    const base = src.startsWith('@/') ? join(root, src.slice(2)) : src.startsWith('.') ? resolve(dirname(p), src) : null;
    if (!base) continue;
    const target = [base + '.tsx', base + '.ts'].find((t) => exportsOf.has(t));
    if (!target) continue;
    for (const raw of m[1].split(',')) {
      const name = raw.trim().split(/\s+/)[0];
      if (name && name !== 'type' && exportsOf.get(target).has(name))
        problems.push(`${relative('.', p)} uses ${name}() from client file ${relative('.', target)}`);
    }
  }
}

if (problems.length) {
  console.error('Server code calls functions that live in client files (move them to src/lib):\n' + problems.join('\n'));
  process.exit(1);
}
console.log('client-import check: ok');
