'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {spawnSync}=require('node:child_process');
const {run}=require('../web/evals.js');
const script=require.resolve('../web/evals.js');

test('固定的 20 条本地比价规则各自验证，结果可复现',()=>{
  const rows=run();
  assert.equal(rows.length,20);
  assert.equal(new Set(rows.map(r=>r.id)).size,20);
  assert.deepEqual(rows,run());
  for(const r of rows) {
    assert.ok(r.pass,JSON.stringify(r));
    assert.equal(r.actual,r.expected);
    assert.doesNotMatch(r.actual,/[<>]/);
  }
});
test('独立网页运行时，某条规则异常不会阻断后续评测',()=>{
  const mockFood={...require('../web/core.js'),mock(){throw Error('模拟查询失败');}};
  const context={Food:mockFood};
  runInNewContext(readFileSync(script,'utf8'),context);
  const rows=context.FoodEvals.run();
  assert.equal(rows[0].pass,false);
  assert.match(rows[0].actual,/模拟查询失败/);
  assert.equal(rows.at(-1).pass,true);
});
test('评测命令行返回与页面相同的报告',()=>{
  const cli=spawnSync(process.execPath,[script],{encoding:'utf8',timeout:5000});
  assert.equal(cli.status,0);
  assert.deepEqual(JSON.parse(cli.stdout),run());
});
