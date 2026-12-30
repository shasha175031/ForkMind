// Only re-filter the available quotes. The original inquiry and prices never change.
(function(root, factory){
  if(typeof module!=='undefined' && module.exports) module.exports=factory(require('./core.js'));
  else root.Criteria=factory(root.Food);
})(globalThis, function(Food){
  'use strict';
  const fields=['budget','minutes','rating'];
  const yuan=x=>String(Number(x.toFixed(2)))+' 元';
  function sanitize(values){
    const result={};
    for(const key of fields){
      const raw=values[key];
      if(raw==null || (typeof raw==='string'&&!raw.trim())){result[key]=null;continue;}
      const n=Number(raw);
      const cap={minutes:1440,rating:5,budget:100000}[key];
      if(!['string','number'].includes(typeof raw)||!/^\d+(?:\.\d{1,2})?$/.test(String(raw).trim())||
          n>cap||(key==='minutes'&&(!Number.isInteger(n)||n<1)))throw Error('请检查金额、送达分钟数或评分范围');
      result[key]=n;
    }
    return result;
  }
  function apply(base, values){
    const limits=sanitize(values);
    // Preserve IDs for edit and delete by restoring the original array order.
    const rows=base.items.slice().sort((a,b)=>a.id-b.id);
    return Food.compare(base.request,rows,base.sort,base.demo,limits);
  }
  function describe(limits){
    const {budget:b,minutes:m,rating:r}=limits;
    return [b!=null?'总价 ≤ '+yuan(b):'',m!=null?'送达 ≤ '+m+' 分钟':'',r!=null?'评分 ≥ '+r:'']
      .filter(Boolean).join(' · ') || '不限制总价、时间和评分';
  }
  // Keep two hard constraints fixed. Only suggest a change when it yields a verifiable quote.
  function suggestions(result){
    if(result.matchCount) return [];
    const options=[];
    for(const key of fields){
      const old=result.limits[key];
      if(old==null)continue;
      const alt=apply(result,{...result.limits,[key]:null});
      const col=key==='budget'?'total':key;
      const valid=alt.items.filter(r=>r.status==='ok'&&r[col]!=null);
      const dir=key==='rating'?-1:1;
      valid.sort((a,b)=>dir*(a[col]-b[col])||a.total-b.total);
      if(!valid.length)continue;
      const r=valid[0], next=r[col];
      if((next-old)*dir<=0)continue;
      const label=key==='budget'?'预算增加 '+yuan(next-old):key==='minutes'?'多等 '+(next-old)+' 分钟':'评分门槛降至 '+next;
      options.push({key,label,row:r,limits:{...result.limits,[key]:next}});
    }
    return options;
  }
  return {apply,describe,suggestions,sanitize};
});
