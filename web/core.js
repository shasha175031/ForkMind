/* 饭选：浏览器、模拟 API 和 MCP 共用同一个无副作用的比价核心。 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.Food = factory();
})(globalThis, function () {
  'use strict';
  const sources = {
    xiaomei: ['美团小美','美','Android · GUI'],
    qianwen: ['千问 · 淘宝闪购','千','App / 网页'],
    mcd: ['麦当劳','麦','官方 MCP'],
    paotui: ['美团跑腿','跑','帮买 Skill'],
    mock: ['模拟外卖平台','试','本地 API']
  };
  function numeric(v, max=100000, integer=false) {
    if (v == null || (typeof v==='string' && v.trim()==='')) return null;
    if (!['string','number'].includes(typeof v) || !/^\d+(?:\.\d{1,2})?$/.test(String(v).trim())
        || +v>max || (integer && !Number.isInteger(+v))) throw Error('数值超出范围或格式不正确');
    return +v;
  }
  const cents = x=> Math.round(x*100);
  const money = x=> '¥'+Number(x).toFixed(2);
  function parse(text) {
    if (typeof text !=='string' || !text.trim() || text.length>500) throw Error('请填写 1–500 字的点餐需求');
    const s=text.normalize('NFKC').replace(/\s/g,'');
    function find(patterns) {
      for (const pattern of patterns) {const m=s.match(pattern); if(m) return m[1];}
      return null;
    }
    const price=find([/(?:预算|实付|总价|到手|价格|不超过|不高于|最多|限价)(?:含配送费?|在|为|不超过|不高于|最多|≤|<=|约|:)?[¥￥]?(\d+(?:\.\d+)?)(?![\d.分星])/,
      /(?:¥|￥)(\d+(?:\.\d+)?)/,/(\d+(?:\.\d+)?)(?:元|块)/]);
    const minutes=find([/(\d+)分钟/,/(\d+)分(?:内|送|钟)/]);
    const score=find([/(?:评分|星级)(?:不低于|至少|大于等于|≥|>=|在|为|:)?(\d(?:\.\d+)?)/,/(\d(?:\.\d+)?)(?:星|分以上|分及以上)/]);
    return {budget:numeric(price),minutes:numeric(minutes || (s.includes('半小时')?30:null),1440,true),rating:numeric(score,5)};
  }
  function plan(text) {
    const limits=parse(text);
    const prompt='请仅询价，按当前已选收货地址查询，不要加购、创建订单、支付或更改地址。我的需求：'+text.trim()+
      '。请给出至多 3 个候选，每个用单独一行，按此格式：门店：…｜商品：名称、份量及规格｜实付总价：…元｜送达：…分钟｜评分：…。实付须已包含打包、配送及实际可用优惠。不能确定的字段写未知，不要估算或把商品标价当成实付。不要输出地址、姓名、电话。';
    return {request:text.trim(),limits,prompt};
  }
  function quote(row,demo=false) {
    if (!row || typeof row.source!=='string' || !Object.hasOwn(sources,row.source) || (!demo&&row.source==='mock')) throw Error('请选择允许的报价来源');
    const clean=s=>typeof s==='string'?s.trim().slice(0,140):'';
    const shop=clean(row.shop),item=clean(row.item);
    if (!shop||!item) throw Error('请填写门店、商品及规格');
    const buy=row.source==='paotui';
    const goods=buy?numeric(row.goods):null, fee=buy?numeric(row.fee):null;
    const total=buy?(goods===null||fee===null?null:(cents(goods)+cents(fee))/100):numeric(row.total);
    const minutes=numeric(row.minutes,1440,true), rating=numeric(row.rating,5);
    if(total===0||minutes===0||goods===0) throw Error('零元商品或零分钟送达请留空核实');
    return {source:row.source,shop,item,goods,fee,total,minutes,rating};
  }
  function grade(row,limits) {
    const missing=[],fail=[];
    if(row.total==null) {
      if(row.source==='paotui'){
        if(row.goods==null) missing.push('缺商品费用');
        if(row.fee==null) missing.push('缺跑腿费');
      } else missing.push('缺实付总价');
    } else if(limits.budget!=null&&row.total>limits.budget) fail.push('超预算 '+money((cents(row.total)-cents(limits.budget))/100));
    if(limits.minutes!=null){
      if(row.minutes==null) missing.push('缺送达时间');
      else if(row.minutes>limits.minutes) fail.push('超时 '+(row.minutes-limits.minutes)+' 分钟');
    }
    if(limits.rating!=null) {
      if(row.rating==null) missing.push('缺评分');
      else if(row.rating<limits.rating) fail.push('评分偏低');
    }
    return {...row,status:fail.length?'over':missing.length?'unknown':'ok',reasons:[...fail,...missing]};
  }
  function compare(request,rows,sort='total',demo=false,limits=parse(request)) {
    if(!Array.isArray(rows)||rows.length>100) throw Error('一次最多比较 100 份报价');
    if(!['total','minutes','rating'].includes(sort)) throw Error('无效排序方式');
    const score=r=>r[sort]==null?Infinity:(sort==='rating'?-r[sort]:r[sort]);
    const rank={ok:0,unknown:1,over:2};
    const items=rows.map((r,id)=>({...grade(quote(r,demo),limits),id}))
      .sort((a,b)=>rank[a.status]-rank[b.status]||score(a)-score(b)||(a.total??Infinity)-(b.total??Infinity));
    return {request,limits,sort,demo,items,matchCount:items.filter(x=>x.status==='ok').length,
      note:'仅按已提供的总价、时长和评分筛选。规格、口味、数量、过敏原及优惠资格请人工核对。'};
  }
  // 各个演示平台使用固定的虚构快照，避免每次刷新导致排序不同。
  const menus=[
    [/黄焖鸡/,'黄焖鸡米饭 · 小份','巷里黄焖鸡','老灶焖鸡',0],
    [/鸡腿饭|鸡肉饭|照烧鸡/,'照烧鸡腿饭 · 单人份','稻香小馆','一碗食堂',0],
    [/美式|咖啡|拿铁/, '冰美式 · 中杯','松果咖啡','漫晴咖啡',-6],
    [/汉堡|鸡腿堡|巨无霸|麦当劳/,'香辣鸡腿堡 · 单个','街角汉堡','汉堡厨房',1],
    [/奶茶|珍珠|乌龙/,'珍珠奶茶 · 中杯','半日茶铺','山间茶事',-5],
    [/沙拉|轻食/,'鸡胸肉沙拉 · 标准份','一叶轻食','青柠厨房',3],
    [/面条|牛肉面|拌面|拉面/,'招牌牛肉面 · 单人份','东街面馆','秦记面铺',-1]
  ];
  function mock(request,sort='total') {
    const hit=menus.find(x=>x[0].test(request));
    if(!hit) return compare(request,[],sort,true);
    let [,item,shop,other,d]=hit;
    if(/拿铁/.test(request)) item='拿铁 · 中杯';
    if(/巨无霸/.test(request)) item='巨无霸 · 单个';
    const menu=[
      ['xiaomei',shop,item,(2190+d*100)/100,19,4.8],
      ['qianwen',shop,item,(1880+d*100)/100,26,4.8],
      ['mock',other,item,(2350+d*100)/100,22,4.9],
      ['paotui',shop,item,null,35,null,18+d,9]
    ];
    if(/咖啡|美式|拿铁|堡|巨无霸|麦当劳/.test(request))menu.push(['mcd','麦当劳 · 示例店',item,20+d,24,null]);
    return compare(request,menu.map(([source,shop,item,total,minutes,rating,goods,fee])=>({source,shop,item,total,minutes,rating,goods,fee})),sort,true);
  }
  // 只识别带标签、单值的字段。不能从商品标价、折扣、区间推断到手价。
  function extract(raw) {
    if(!raw||typeof raw!=='string'||raw.length>8000) throw Error('请粘贴一条带字段名的报价');
    const out={}; const seen=new Set();
    const fields={'门店':'shop','店名':'shop','商家':'shop','商品':'item','菜品':'item','实付总价':'total','实付':'total','到手价':'total','送达':'minutes','预计送达':'minutes','评分':'rating','商品费用':'goods','跑腿费':'fee'};
    for(const part of raw.normalize('NFKC').split(/[|;\n]/)){
      const m=part.trim().match(/^([^:]{1,8}):\s*(.+)$/);
      if(!m||!Object.hasOwn(fields,m[1].trim())) continue;
      const key=fields[m[1].trim()];
      if(seen.has(key)) throw Error('每次只解析一家门店的一条报价'); seen.add(key);
      if(/^(?:未知|不详|无|暂无|待定|-)$/u.test(m[2])) continue;
      if(['shop','item'].includes(key)) {out[key]=m[2]; continue;}
      const rx=key==='minutes'?/^(\d+)\s*(?:分钟|分)?$/:key==='rating'?/^(\d(?:\.\d+)?)\s*(?:星|分)?$/:/^[¥￥]?\s*(\d+(?:\.\d{1,2})?)\s*元?$/;
      const v=m[2].match(rx);if(v) out[key]=v[1];
    }
    if(!Object.keys(out).length) throw Error('没有找到标准字段，请按示例粘贴或手动填写');
    return out;
  }
  return {sources,parse,plan,quote,compare,mock,extract,money};
});
