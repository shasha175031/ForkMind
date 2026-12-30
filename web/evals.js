// 只用本地固定样本衡量比价规则，不代表模型或线上平台的表现。
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./core.js'));
    if (require.main === module) {
      const report = module.exports.run();
      console.log(JSON.stringify(report, null, 2));
      if (report.some(row => !row.pass)) process.exitCode = 1;
    }
  } else root.FoodEvals = factory(root.Food);
})(globalThis, function (food) {
  'use strict';
  const meal = '鸡腿饭，25 元内，半小时送到';
  const example = {source:'xiaomei', shop:'示例店', item:'鸡腿饭', total:22, minutes:25, rating:4.6};
  const dish = (fields, request=meal) => food.compare(request, [{...example, ...fields}]).items[0];
  const status = row => ({ok:'符合', unknown:'待核实', over:'未达标'})[row.status];
  const price = v => v == null ? '未知' : '¥' + Number(v).toFixed(2);
  const winner = sort => {
    const r = food.mock(meal, sort).items[0];
    return food.sources[r.source][0] + ' · ' + price(r.total) + ' · ' + r.minutes + ' 分钟';
  };
  function reject(fn, message) {
    try { fn(); return '放行'; }
    catch (error) {
      if (!error.message.includes(message)) throw error;
      return '拒绝';
    }
  }
  const cases = [
    ['排序','鸡腿饭选最低价','千问 · 淘宝闪购 · ¥18.80 · 26 分钟',()=>winner('total')],
    ['排序','鸡腿饭选最快送达','美团小美 · ¥21.90 · 19 分钟',()=>winner('minutes')],
    ['排序','鸡腿饭选最高评分','模拟外卖平台 · ¥23.50 · 22 分钟',()=>winner('rating')],
    ['排序','评分相同，优先更低总价','¥19.00',()=>price(food.compare(meal,[example,{...example,total:19}],'rating').items[0].total)],

    ['条件筛选','25 元、30 分钟恰好达标','符合',()=>status(dish({total:25,minutes:30}))],
    ['条件筛选','超预算一分钱','未达标',()=>status(dish({total:25.01}))],
    ['条件筛选','超过半小时一分钟','未达标',()=>status(dish({minutes:31}))],
    ['条件筛选','要求 4.5 星，实际 4.4 星','未达标',()=>status(dish({rating:4.4},'鸡腿饭，评分 4.5 以上'))],

    ['费用核验','跑腿费和商品费用相加','¥20.30',()=>price(dish({source:'paotui',goods:16.1,fee:4.2}).total)],
    ['费用核验','只有跑腿费，缺商品费用','待核实',()=>status(dish({source:'paotui',fee:6}))],
    ['费用核验','明确免跑腿费','¥18.00',()=>price(dish({source:'paotui',goods:18,fee:0}).total)],
    ['费用核验','缺实付总价不能入选','待核实',()=>status(dish({total:null}))],

    ['回复解析','全角符号与金额单位','¥19.50',()=>price(food.extract('门店：东门｜实付总价：￥19.5元').total)],
    ['回复解析','商品标价不能代替实付','未知',()=>price(food.extract('门店：东门｜商品标价：16元').total)],
    ['回复解析','送达区间不能当单个时长','未知',()=>food.extract('门店：东门｜送达：20-35分钟').minutes??'未知'],
    ['回复解析','单条回复里出现两家店','拒绝',()=>reject(()=>food.extract('门店：东门｜门店：西门'),'每次只解析')],

    ['数据隔离','模拟比价须有演示标记','模拟',()=>food.mock(meal).demo===true?'模拟':'标记缺失'],
    ['数据隔离','真实比价拒绝模拟渠道','拒绝',()=>reject(()=>dish({source:'mock'}),'来源')],
    ['数据隔离','拒绝未知渠道','拒绝',()=>reject(()=>dish({source:'other'}),'来源')],
    ['数据隔离','真实比价无输入时不补示例','0 份',()=>food.compare(meal,[]).items.length+' 份']
  ];
  function run() {
    return cases.map(([group,title,expected,check],i)=>{
      let actual;
      try {actual=String(check());}
      catch (error) {actual='执行失败 · '+error.message.replace(/[<>]/g,'');}
      return {id:'R'+String(i+1).padStart(2,'0'),group,title,expected,actual,pass:actual===expected};
    });
  }
  return {run};
});
