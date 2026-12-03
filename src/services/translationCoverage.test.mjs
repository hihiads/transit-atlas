import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import ts from 'typescript';

const root = fileURLToPath(new URL('../..', import.meta.url));
const english = JSON.parse(readFileSync(new URL('./en.json', import.meta.url), 'utf8'));

function sourceFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' || name === 'dist' ? [] : sourceFiles(path);
    return /\.(tsx?|jsx?)$/.test(name) && !/\.test\./.test(name) && !name.endsWith('.d.ts') ? [path] : [];
  });
}

// The text t() can translate: a literal, or either branch of a ternary (conditions are not text)
function translatedStrings(path) {
  const file = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const collect = node => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) found.push(node.text);
    else if (ts.isConditionalExpression(node)) { collect(node.whenTrue); collect(node.whenFalse); }
    else if (ts.isParenthesizedExpression(node)) collect(node.expression);
  };
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't' && node.arguments.length) {
      collect(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

test('every t() string in the app and the HŽPP page has an English translation', () => {
  const missing = new Set();
  for (const dir of [join(root, 'src'), join(root, 'Transitly Hzpp', 'src')]) {
    for (const path of sourceFiles(dir)) {
      for (const text of translatedStrings(path)) {
        if (!Object.hasOwn(english, text)) missing.add(`${relative(root, path)}: ${text}`);
      }
    }
  }
  assert.deepEqual([...missing], []);
});
