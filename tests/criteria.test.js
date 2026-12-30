const {test}=require('node:test'),a=require('node:assert/strict');
const f=require('../web/core'),c=require('../web/criteria');
test('同一份报价可以从价格或时效两个方向调整',()=>{
 const base=f.mock('鸡腿饭，25元以内，30分钟内送到');
 const strict=c.apply(base,{budget:20,minutes:20});
 a.equal(strict.matchCount,0);
 const options=c.suggestions(strict);
 a.deepEqual(options.map(x=>x.label),['预算增加 1.9 元','多等 6 分钟']);
 for(const opt of options)a.equal(c.apply(strict,opt.limits).matchCount,1);
 a.equal(base.matchCount,3);
});
test('已录入的报价顺序改变后仍能按原始编号编辑',()=>{
 const r=f.compare('鸡腿饭',[25,18].map(total=>({source:'xiaomei',shop:'示例',item:'鸡腿饭',total})));
 const out=c.apply(r,{budget:19});
 a.equal(out.items[0].id,1);
 a.equal(out.items.length,2);
 a.equal(out.matchCount,1);
});
test('缺价格或时间时不建议放宽条件掩盖缺失字段',()=>{
 const row={source:'xiaomei',shop:'示例',item:'鸡腿饭',total:20};
 a.deepEqual(c.suggestions(f.compare('鸡腿饭，20分钟到',[row])),[]);
 a.deepEqual(c.suggestions(f.compare('鸡腿饭，15元以内',[{...row,total:null}])),[]);
 a.throws(()=>c.apply(f.mock('鸡腿饭'),{rating:6}));
});
