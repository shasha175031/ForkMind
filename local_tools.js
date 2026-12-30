'use strict';
const Food=require('./web/core.js'), Criteria=require('./web/criteria.js');
const numeric={type:['number','null'],minimum:0};
const fields=props=>({type:'object',properties:props,required:Object.keys(props),additionalProperties:false});
const schema={
  rows:{type:'array',maxItems:100,items:fields({total:numeric,minutes:numeric,rating:numeric})},
  limits:fields({budget:numeric,minutes:numeric,rating:numeric})
};
function analyze(p,mode){
  if(!Array.isArray(p.rows)||p.rows.length>100)throw Error('无效报价');
  const rows=p.rows.map(r=>({source:'mock',shop:'-',item:'-',total:r.total,minutes:r.minutes,rating:r.rating}));
  const base=Food.compare('本地数字快照',rows,mode==='rank'?p.sort:'total',true,Criteria.sanitize(p.limits));
  if(mode==='missing')return base.items.filter(r=>r.status==='unknown').map(r=>r.id);
  if(mode==='relax')return base.matchCount?[]:Criteria.suggestions(base).map(t=>({id:t.row.id,label:t.label}));
  const best=base.items.find(r=>r.status==='ok'&&r[p.sort]!=null);
  return {id:best?.id??null};
}
module.exports=[
  ['rank_local','按指定维度筛选匿名数字快照，返回原行号。',{...schema,sort:{type:'string',enum:['total','minutes','rating']}},['rows','limits','sort'],p=>analyze(p,'rank')],
  ['check_local','返回待核实的报价行号。',schema,['rows','limits'],p=>analyze(p,'missing')],
  ['relax_local','试算单项条件的最小调整。',schema,['rows','limits'],p=>analyze(p,'relax')]
];
