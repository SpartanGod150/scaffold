// The event editor's small color grid: how many boxes per row: node tests/colorgrid.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const app = fs.readFileSync(path.join(__dirname, '../ui/app.js'), 'utf8'), a = app.indexOf('  function gridCols('), code = app.slice(a, app.indexOf('  function colorGrid('));
const gridCols = new Function(code + 'return gridCols;')(); let n = 0;
[[17, 9, 9], [17, 8, 6], [11, 9, 7], [24, 9, 9], [5, 9, 5], [16, 8, 8]].forEach(([c, max, want]) => { n++; assert.strictEqual(gridCols(c, max), want, c + ' in ' + max); });
for (let c = 1; c <= 60; c++) for (let max = 7; max <= 10; max++) { const k = gridCols(c, max), last = c % k || k; n++; assert(k <= max && (c <= max || last >= 2), c + ' colors, ' + max + ' fit: ' + last + ' alone'); }
console.log(n + ' color grid checks passed');
