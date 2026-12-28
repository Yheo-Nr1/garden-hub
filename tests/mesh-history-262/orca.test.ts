import { test, expect } from 'vitest';
import { runNodeCase } from '../support/node-case.mjs';

test('History after restart', () => {
  expect(() => runNodeCase('tools/ghub-mesh-history.test.mjs', 'HISTORY-262-1: Mesh history is reconstructed after restart with one reply, no local message text')).not.toThrow();
});
test('Unavailable history', () => {
  expect(() => runNodeCase('tools/ghub-mesh-history.test.mjs', 'HISTORY-262-2: unavailable history and send fail visibly')).not.toThrow();
});
test('Send and retry', () => {
  expect(() => runNodeCase('tools/ghub-mesh-history.test.mjs', 'HISTORY-262-3: accepted send is metadata only and reload reuses receipt')).not.toThrow();
});
test('Failed send', () => {
  expect(() => runNodeCase('tools/ghub-mesh-history.test.mjs', 'HISTORY-262-2: unavailable history and send fail visibly')).not.toThrow();
});
