'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {Readable}=require('node:stream');
const f=require('../web/core.js');
const {makeServer,rpc}=require('../server.js');
const q='帮我点一个鸡腿堡，预算25元，半小时内，评分不低于4.5';
const base={shop:'测试门店',item:'鸡腿堡',source:'xiaomei',total:20,minutes:20,rating:4.5};
test('识别预算、时效和评分，避免把 30 分钟读成 30 元',()=>{
  assert.deepEqual(f.plan(q).limits,{budget:25,minutes:30,rating:4.5});
  assert.deepEqual(f.parse('最多30分钟，评分4.5，鸡腿饭'),{budget:null,minutes:30,rating:4.5});
  assert.equal(f.parse('午饭，限价￥18.50').budget,18.5);
  assert.throws(()=>f.parse('  '));
});
test('模拟场景与真实报价隔离，无匹配不编新菜单',()=>{
  assert.equal(f.mock('巧克力牛角包').items.length,0);
  assert.equal(f.mock(q).items.length,5);
  assert.throws(()=>f.compare(q,[{...base,source:'mock'}]));
  assert.throws(()=>f.compare(q,[{...base,source:'constructor'}]));
});
test('跑腿费不能当总价，0元配送不当成缺失项',()=>{
  const buy={...base,source:'paotui',fee:2.2};
  assert.equal(f.compare(q,[buy]).items[0].status,'unknown');
  assert.equal(f.quote({...buy,goods:12.1}).total,14.3);
  assert.equal(f.quote({...buy,goods:12.1,fee:0}).total,12.1);
  assert.throws(()=>f.quote({...buy,goods:-1}));
});
test('门槛边界和未知数据不混排',()=>{
  const r=f.compare(q,[{...base,total:25,minutes:30},{...base,total:25.01},{...base,total:null},{...base,total:10,rating:null},{...base,minutes:31}]);
  assert.equal(r.matchCount,1);assert.deepEqual(r.items.map(x=>x.status),['ok','unknown','unknown','over','over']);
  assert.equal(f.compare('一份鸡腿饭',[{...base,minutes:null,rating:null}]).matchCount,1);
  assert.throws(()=>f.quote({...base,rating:10}));
});
test('按价格、时效和评分切换，缺失排在最后',()=>{
  const rows=[{...base,minutes:null},{...base,total:23,minutes:14},{...base,total:21,minutes:18,rating:5}];
  assert.deepEqual(['total','minutes','rating'].map(s=>f.compare('汉堡',rows,s).items[0].id),[0,1,2]);
});
test('中文字段，拒绝把标价、区间、重复商品或未含配送的报价当作实付',()=>{
  assert.deepEqual(f.extract('门店：东门｜商品：鸡腿堡｜实付总价：￥19.5元｜送达：19分钟｜评分：4.6'),{shop:'东门',item:'鸡腿堡',total:'19.5',minutes:'19',rating:'4.6'});
  assert.deepEqual(f.extract('门店：东门｜实付：12.8元（不含配送费）｜商品价：8元｜送达：15-25分钟'),{shop:'东门'});
  assert.throws(()=>f.extract('门店：南门\n门店：东门'));
});
test('MCP 拒绝下单、拒绝缺参数',()=>{
  assert.equal(rpc({jsonrpc:'2.0',method:'tools/call',id:1,params:{name:'create-order'}}).error.code,-32602);
  assert.equal(rpc({jsonrpc:'2.0',method:'tools/call',id:1,params:{name:'plan_inquiry'}}).result.isError,true);
});
test('stdio 子进程完成 MCP 初始化、枚举和模拟调用',()=>{
  const msgs=[['initialize',{protocolVersion:'2025-06-18'}],['notifications/initialized'],['tools/list'],['tools/call',{name:'mock_quotes',arguments:{request:q}}]];
  const input=msgs.map(([method,params],i)=>JSON.stringify({jsonrpc:'2.0',id:i===1?undefined:i,method,params})).join('\n')+'\n';
  const run=spawnSync(process.execPath,[require.resolve('../server.js'),'--mcp'],{input,encoding:'utf8',timeout:5000});
  assert.equal(run.status,0);
  const [hello,list,answer]=run.stdout.trim().split('\n').map(s=>JSON.parse(s).result);
  assert.equal(hello.protocolVersion,'2025-06-18');
  assert.equal(list.tools.length,7);assert.equal(JSON.parse(answer.content[0].text).demo,true);
});
async function call(url,payload,host='127.0.0.1:8765'){
  const srv=makeServer(),handler=srv.listeners('request')[0],out={};
  const req=Object.assign(Readable.from([JSON.stringify(payload)]),{socket:{localPort:8765},method:'POST',url,headers:{host,'content-type':'application/json'}});
  await handler(req,{writeHead(s){out.code=s;},end(s){out.data=JSON.parse(s);}});return out;
}
test('HTTP 处理器离线测试：比价、模拟、来源和路径检查',async()=>{
  assert.equal((await call('/api/compare_quotes',{request:q,rows:[base]})).data.matchCount,1);
  assert.equal((await call('/api/mock_quotes',{request:q})).data.demo,true);
  assert.equal((await call('/api/mock_quotes',{request:q},'untrusted.example')).code,403);
  assert.equal((await call('/api/not_a_tool',{})).code,400);
  assert.equal((await call('/connectors/paotui.py',{})).code,404);
});
test('所有示例菜单和金额都能比较',()=>{
  for (const menu of ['鸡腿饭','美式','黄焖鸡','汉堡','拿铁','奶茶','沙拉','牛肉面']) {
    const result=f.mock(menu);
    assert.ok(result.items.length>=4);
    assert.ok(result.items.every(r=>r.total===Number(r.total.toFixed(2))));
  }
});
