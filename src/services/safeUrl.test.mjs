import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('./safeUrl.ts', import.meta.url), 'utf8');
const script = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const exports = {};
runInNewContext(script, { exports, URL });
const { safeHttpUrl } = exports;

test('allows plain http(s) links', () => {
  assert.equal(safeHttpUrl('https://autobusi.org/forum?topic=1'), 'https://autobusi.org/forum?topic=1');
  assert.equal(safeHttpUrl('http://example.com/a'), 'http://example.com/a');
});

test('rejects script, data and other schemes, credentials and garbage', () => {
  for (const value of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,<script>1</script>',
    'vbscript:x', 'file:///etc/passwd', 'https://user:pass@example.com/', 'not a url', '', null, undefined]) {
    assert.equal(safeHttpUrl(value), undefined, String(value));
  }
});
