'use strict';
const $=id=>document.getElementById(id);
const {sources,plan,compare,mock,quote,extract,money}=Food;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=name=>'<svg aria-hidden="true" class="ic"><use href="#'+name+'"/></svg>';
const badge=k=>'<span class="badge '+k+'">'+sources[k][1]+'</span>';
const presets=[
  ['鸡腿饭 · 25 元','一份鸡腿饭，含配送费 25 元以内，30 分钟内送达'],
  ['冰美式 · 最快送达','一杯冰美式，20 元以内，最快送达'],
  ['汉堡 · 4.5 星以上','香辣鸡腿堡，预算 28 元，评分 4.5 星以上'],
  ['奶茶 · 18 元','一杯珍珠奶茶，18 元以内，半小时送到']
];
const sorts={total:'价格最低',minutes:'送达最快',rating:'评分最高'};
let demo=true,rows=[],sort='total',current,picked=null,request=presets[0][1],timer;
const saved={demo:{request,sort,picked},real:{request,sort,picked}};
function button(label,act,extra='',cls='flat'){
  return '<button type="button" class="'+cls+'" data-act="'+act+'" '+extra+'>'+label+'</button>';
}
function message(s){$('message').textContent=s;}
function toast(s){ clearTimeout(timer); $('toast').textContent=s; $('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,2500); }
function card(r,index) {
  const first=index===0 && r.status==='ok' && r[sort]!=null;
  const prop='data-id="'+r.id+'"';
  const alt=current.items[1];
  const diff=sort==='total'&&alt?.status==='ok'&&alt.total>r.total?'比下一份低 '+money(alt.total-r.total):'';
  const tag=picked===r.id?'我的选择':first?sorts[sort]:'';
  return '<article class="card '+(tag?'best':'')+'">'+
    (tag?'<div class="ribbon">'+icon(picked===r.id?'check':'spark')+'<b>'+tag+'</b><span>'+(first?diff:'')+'</span></div>':'')+
    '<div class="row">'+badge(r.source)+'<div class="info"><h3>'+esc(r.item)+'</h3><div class="meta">'+esc(r.shop)+' · '+sources[r.source][0]+'</div></div>'+
    '<div class="stats">'+icon('clock')+(r.minutes==null?'时间未知':r.minutes+' 分钟')+'<div class="meta"><span class="star">★</span> '+(r.rating==null?'暂无评分':String(r.rating))+'</div></div>'+
    '<div class="total">'+(r.total===null?'待核实':'<span>¥</span>'+r.total.toFixed(2))+'<div class="meta">'+(demo?'模拟总价':'录入总价')+'</div></div>'+
    button('详情'+icon('chev'),'details',prop)+'</div>'+
    (r.reasons.length?'<p class="issue">'+r.reasons.join(' · ')+'</p>':'')+'</article>';
}
const changes={demo:[],real:[]};
const historyForView=()=>demo?changes.demo:changes.real;
const same=(a,b)=>['budget','minutes','rating'].every(key=>a[key]===b[key]);
function refine(base){
  const history=historyForView();
  const active=history.length?Criteria.apply(base,history[history.length-1]):base;
  $('undoBar').innerHTML=history.length?button('撤销上次','undo','','link')+
    (history.length>1?button('恢复原条件','reset','','link'):''):'';
  const tips=Criteria.suggestions(active);
  $('advice').innerHTML=tips.length?
    '<section class="tips"><h3>只改一个条件，就有符合的报价</h3><p>选一项重新筛选，其他要求保持不变。</p>'+
    tips.map(({row,label},i)=>button('<b>'+esc(label)+'</b><span>'+esc(row.item)+' · '+money(row.total)+' · '+(row.minutes==null?'用时未知':row.minutes+' 分钟')+'</span>'+icon('chev'),'relax','data-id="'+i+'"','suggestion')).join('')+'</section>':'';
  return active;
}
function applyLimits(limits){
  if(!same(limits,current.limits)){
    historyForView().push(limits);
    picked=null;
    update();
  }
}
function adjust(){
  const field=(label,key,step,min,max)=>'<label>'+label+'<input type="number" name="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" placeholder="不限" value="'+(current.limits[key]??'')+'"></label>';
  show('调整条件','<p>仅重新筛选已有报价，留空代表不限。原始询价词、商品与金额保持不变。</p>'+
    '<form id="adjustForm">'+field('总价上限（元）','budget',0.01,0,100000)+field('最迟送达（分钟）','minutes',1,1,1440)+field('最低评分（0–5）','rating',0.01,0,5)+
    '<p id="preview" aria-live="polite"></p><div class="actions">'+button('取消','close')+'<button type="submit" class="primary">应用条件</button></div></form>');
  const f=$('adjustForm');
  const read=()=>Criteria.apply(current,Object.fromEntries(new FormData(f)));
  f.oninput=()=>{
    try{
      const r=read();
      $('preview').textContent='应用后 '+r.matchCount+' / '+r.items.length+' 份符合'+(r.matchCount?'，当前排序首选 '+money(r.items[0].total):'');
    }catch(e){$('preview').textContent=e.message;}
  };
  f.onsubmit=e=>{e.preventDefault();try{const r=read(); close();applyLimits(r.limits);}catch(err){$('preview').textContent=err.message;}};
  f.oninput();
}
function explain(){
  const h=historyForView();
  const audit=current.items.map(r=>{
    const price=r.total==null?'总价未知':money(r.total);
    const part=r.source==='paotui'&&r.total!=null?'（货款 '+money(r.goods)+' + 跑腿费 '+money(r.fee)+'）':'';
    return '<li><strong>'+sources[r.source][0]+' · '+esc(r.shop)+'</strong><br>'+esc(r.item)+' · '+price+part+'<br>'+
      (r.status==='ok'?'通过':esc(r.reasons.join('，')))+'</li>';
  }).join('');
  show('筛选过程','<h3>1 · 读取要求</h3><p>'+esc(request)+'</p><p>'+Criteria.describe(Food.parse(request))+'</p>'+
    (h.length?'<ol>'+h.map(v=>'<li>'+Criteria.describe(v)+'</li>').join('')+'</ol>':'')+
    '<h3>2 · 核实报价</h3><p>'+(demo?'本次使用固定模拟数据。':'本次仅使用你已录入的报价。')+'缺少实付或必需字段的选项不参与排序。</p>'+
    (audit?'<ul class="audit">'+audit+'</ul>':'<p>暂无报价。</p>')+
    '<h3>3 · 按「'+sorts[sort]+'」排序</h3><p>'+current.matchCount+' 份通过。'+
    (current.matchCount?'首选为 '+esc(current.items[0].shop)+' · '+money(current.items[0].total)+'。同一排序值优先选总价更低的一份，缺失值排在最后。':'没有自动修改你的要求。')+'</p>'+
    '<div class="actions">'+button('返回','close')+button('调整条件','adjust','','primary')+'</div>');
}
function evaluateRules(){
  const results=FoodEvals.run();
  const groups=[...new Set(results.map(row=>row.group))];
  const total=results.filter(r=>r.pass).length+' / '+results.length+' 通过';
  $('evalInfo').textContent=total+' · 仅测试固定样例';
  show('规则评测 · '+total,'<p>每次都用相同样例运行本地规则，不调用模型、不读取你的真实报价。展开分组可核对预期和结果。</p>'+
    groups.map(g=>{
      const group=results.filter(r=>r.group===g);
      const n=group.filter(r=>r.pass).length;
      return '<details class="cases" '+(n<group.length?'open':'')+'><summary>'+esc(g)+'　'+n+' / '+group.length+'</summary>'+
        group.map(t=>'<div class="'+(t.pass?'pass':'fail')+'"><b>'+(t.pass?'✓ ':'✗ ')+esc(t.title)+'</b><br>预期 '+esc(t.expected)+'<br>实际 '+esc(t.actual)+'</div>').join('')+'</details>';
    }).join('')+'<div class="actions">'+button('再跑一次','eval')+button('返回','close','','primary')+'</div>');
}

function update() {
  current=refine(demo?mock(request,sort):compare(request,rows,sort));
  const {items,limits,matchCount:n}=current;
  document.body.classList.toggle('real',!demo);
  for(const b of $('tabs').children) {const active=b.dataset.act===(demo?'demo':'real');b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);}
  $('request').value=request;
  $('tagline').textContent=demo?'比较各家到手价和送达时间。以下均为模拟数据。':'复制需求去询价，再录入各平台的回复。';
  $('go').textContent=demo?'开始比价':'生成询价';
  $('count').textContent=n+' 份符合';
  $('sort').innerHTML=Object.entries(sorts).map(([key,text])=>button(text,'sort','aria-pressed="'+(sort===key)+'" data-key="'+key+'"',sort===key?'active':'')).join('');
  const filters=[limits.budget!=null?'总价 ≤ '+limits.budget+' 元':'',limits.minutes!=null?'送达 ≤ '+limits.minutes+' 分钟':'',limits.rating!=null?'评分 ≥ '+limits.rating:''].filter(Boolean);
  $('filters').textContent=(historyForView().length?'调整后 · ':'')+(filters.join('　·　')||'未设置预算、时间或评分门槛')+'　 ·　 '+(demo?'示例菜单':'人工核对规格和口味');
  let emptyTitle='暂无符合条件的报价',hint='查看下方原因，试试调整预算、送达时间或评分要求。';
  if(!items.length){
    emptyTitle=demo?'示例菜单中没有这道菜':'等待第一份报价';
    hint=demo?'可试试鸡腿饭、美式、汉堡、奶茶、黄焖鸡、沙拉或牛肉面。其他菜品请切换到真实比价。':'在询价渠道中选择平台，粘贴一条回复或手动录入报价。数据只保留在当前页面，刷新后清空。';
  }
  $('cards').innerHTML=(n?items.slice(0,n).map(card).join(''):'<div class="empty"><h3>'+emptyTitle+'</h3><p>'+hint+'</p>'+(!demo?button(icon('plus')+'录入报价','new','','soft'):(items.length?button('调整条件','adjust','','soft'):button('修改需求','focus','','soft')))+'</div>')+
    (items.length>n?'<details '+(!n?'open':'')+'><summary>未入选或待核实 · '+(items.length-n)+' 份</summary>'+items.slice(n).map((r,i)=>card(r,n+i)).join('')+'</details>':'');
  $('sourceTag').textContent=demo?'全部模拟':'手动导入';
  $('sources').innerHTML=Object.entries(sources).filter(([k])=>demo||k!=='mock').map(([k,v])=>{
    const hits=items.filter(r=>r.source===k).length;
    return '<div class="supplier">'+badge(k)+'<div class="info">'+v[0]+'<div class="meta">'+(demo?v[2]:(hits?'已录 '+hits+' 份':v[2]))+'</div></div>'+
    (demo?'<span class="num">'+(hits?hits+' 份报价':'未匹配')+'</span>':button('录入报价','add','data-key="'+k+'"','link'))+'</div>';
  }).join('');
  $('sideAction').innerHTML=demo?button('切换到真实比价'+icon('arrow'),'real','','soft'):button(icon('copy')+'查看并复制询价词','prompt','','soft')+
    button('导入已核实的报价文件','import','','link');
  $('hint').textContent=demo?'这里用虚构的门店和价格演示五种渠道。真实比价不使用模拟数据。':'网页不会代发消息。只比较同一地址、相同份量和规格的结果。刷新前可复制所选方案。';
}
function show(title,html){
  $('sheet').innerHTML='<div class="detailTop"><h2>'+title+'</h2>'+button(icon('close'),'close','aria-label="关闭"','')+'</div>'+html;
  if(!$('modal').open)$('modal').showModal();
  $('modal').scrollTop=0;
}
function close(){ $('modal').close(); }
function askPrompt(){
  show('向平台 AI 询价','<p>使用原始询价词，不含本地二次筛选。复制后发给小美或千问，确认配送地点一致。核对回复后，每次导入一个候选。</p><textarea readonly rows="8" id="toCopy"></textarea><p>不会自动发送。请勿在询价词中附带姓名、手机号、门牌号或登录凭据。</p><div class="actions">'+button('返回','close')+button(icon('copy')+'复制询价词','copy','','primary')+'</div>');
  $('toCopy').value=plan(request).prompt;
}
async function copyText(){
  const el=$('toCopy');
  el.focus();el.select();
  try{await navigator.clipboard.writeText(el.value);}catch(e){if(!document.execCommand('copy')){el.insertAdjacentHTML('afterend','<p>内容已选中，请按 ⌘C 或 Ctrl+C 复制。</p>');return;}}
  close();toast('已复制');
}
function detail(id){
  const r=current.items.find(x=>x.id===id);if(!r) return;
  const kv=(k,v)=>'<div class="kv"><span>'+k+'</span><b>'+esc(v)+'</b></div>';
  const amount=x=>x==null?'待核实':money(x);
  show(demo?'方案详情 · 模拟':'方案详情',
    '<section>'+kv('来源',sources[r.source][0])+kv('门店',r.shop)+kv('商品及规格',r.item)+
    (r.source==='paotui'?kv('商品费用',amount(r.goods))+kv('跑腿费',amount(r.fee)):'')+
    kv('总价',amount(r.total))+kv('预计送达',r.minutes==null?'未知':r.minutes+' 分钟')+kv('评分',r.rating??'未知')+'</section>'+
    '<p>'+(r.reasons.length?r.reasons.join(' · '):'符合已识别的数值条件。')+'</p>'+
    '<p>'+current.note+(demo?' 这份报价仅用于演示。':' 请在原平台确认最新价格。')+'</p>'+
    (picked===id?'<textarea readonly id="toCopy" rows="3"></textarea>':'')+
    '<div class="actions">'+(demo?'':button('删除','remove','data-id="'+id+'"','danger')+button('编辑','edit','data-id="'+id+'"'))+
    (picked===id?button('取消选择','unpick')+button('复制方案','copy','','primary'):r.status==='ok'?button('选这份','pick','data-id="'+id+'"','primary'):button('返回','close'))+'</div>');
  if(picked===id)$('toCopy').value=(demo?'【模拟报价】':'【待我复核】')+sources[r.source][0]+' · '+r.shop+'｜'+r.item+'｜总价 '+amount(r.total)+(r.minutes?'｜约 '+r.minutes+' 分钟':'')+'。仅记录选择，未下单。';
}
function edit(k,id){
  const r=rows[id]||{},buy=k==='paotui';
  const input=(label,name,type='number',max=100000)=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(r[name]??'')+'" '+(type==='number'?'min="0" step="'+(name==='minutes'?1:.01)+'" max="'+max+'" inputmode="decimal"':'required maxlength="140"')+'></label>';
  show(sources[k][0]+' · 录入报价',
    '<p>'+esc(request)+'</p><form id="edit"><label>粘贴单条平台回复（可选）<textarea id="paste" rows="3" maxlength="8000" placeholder="门店：示例店｜商品：鸡腿饭 · 小份｜'+(buy?'商品费用：15元｜跑腿费：6元':'实付总价：21元')+'｜送达：25分钟｜评分：4.8"></textarea></label>'+
    button('解析并填入表单','parse','','soft')+
    '<div class="grid">'+input('门店','shop','text')+input('商品及规格','item','text')+
    (buy?input('商品费用（元）','goods')+input('跑腿费（元）','fee'):input('实付总价（元）','total'))+input('预计送达（分钟）','minutes','number',1440)+input('评分（0–5）','rating','number',5)+'</div>'+
    '<p>'+(buy?'商品费用和跑腿费相加才是总价。':'请填写含配送费、打包费和已确认优惠的最终总价。')+'未知数字留空。请核实商品、规格与需求相符，勿填个人信息。</p><div role="status" id="formError"></div>'+
    '<div class="actions">'+button('取消','close')+'<button class="primary" type="submit">核对并保存</button></div></form>');
  $('edit').onsubmit=e=>{
    e.preventDefault();
    try{
      const row=quote({...Object.fromEntries(new FormData(e.target)),source:k});
      if(id===undefined){if(rows.length>=100)throw Error('已达到 100 份报价上限');rows.push(row);} else rows[id]=row;
      picked=null;close();update();toast('报价已保存到本页');
    }catch(err){$('formError').textContent=err.message;}
  };
}
function importFile(){
  const file=document.createElement('input');
  file.type='file';file.accept='.json,application/json';
  file.onchange=async()=>{
    if(!file.files.length||demo)return;
    try{
      if(file.files[0].size>128*1024) throw Error('文件超过 128 KB');
      const data=JSON.parse(await file.files[0].text());
      if(!data||data.demo||!Array.isArray(data.rows)||!data.rows.length)throw Error('请选择辅助工具导出的真实报价文件');
      const approved=compare(data.request,data.rows);
      const incoming=data.rows.map(r=>quote(r));
      if(demo)return;
      if(!confirm('载入「'+approved.request+'」的 '+incoming.length+' 份报价？'+(rows.length?'这会替换当前报价。':'')))return;
      changes.real.length=0;request=approved.request;rows=incoming;picked=null;sort='total';update();message('');toast('已载入核实过的报价');
    }catch(err){message(err instanceof SyntaxError?'文件需要是 JSON 格式':err.message);}
  };
  file.click();
}
function guide(){
  show('接入指南','<p>页面可离线运行，不连接账号。模拟体验用固定样例；真实比价只处理你确认录入的报价。</p>'+
    '<h3>01　小美与千问</h3><p>在真实比价里生成询价词，复制到对应 App。把每个候选单独粘贴到「录入报价」。如果有安卓设备，可从项目根目录运行只读辅助命令。</p><code>python3 connectors/android.py --source xiaomei</code><p>千问使用 qianwen。需 ADB 和已授权的安卓设备。也可用 connectors/inquire.py 收集两边已核实的报价后导入 JSON 文件。卡片不可读时请手动填价。</p>'+
    '<h3>02　麦当劳官方 MCP</h3><p>按项目内的 connectors/MCD.md 配置凭证，选地址、门店、商品和已有优惠券，通过 calculate-price 试算后，填入含配送费的总价。</p>'+
    '<h3>03　美团跑腿</h3><p>在官方帮买预览页核对配送费，商品费用单独向门店确认。可选的本地预览工具见 connectors/PAOTUI.md。</p>'+
    '<h3>04　模拟外卖平台</h3><p>本地模拟价只用于测试。输入鸡腿饭、汉堡、美式、奶茶等示例，调整预算、评分或时间后查看排序变化。</p>'+
    '<p>修改预算、时间和评分时请用「调整条件」，无需清空原有报价。输入时使用阿拉伯数字并标明单位。自动筛选只覆盖总价、时长与评分，其他偏好请自行核对。报价只在当前页面有效。</p>'+
    '<div class="actions">'+button('知道了','close','','primary')+'</div>');
}
function search(s,nextSort=sort){
  try {plan(s);}catch(e){message(e.message);return;}
  if(!demo&&s.trim()!==request&&rows.length){
    if(!confirm('重新询价将清空本次报价。只改预算、时间或评分可取消后点「调整条件」。继续重新询价吗？')){$('request').value=request;return;}
    rows=[];picked=null;
  }
  message('');if(request!==s.trim()){picked=null;historyForView().length=0;}
  request=s.trim();sort=nextSort;update();
  if(!demo) askPrompt();
  return true;
}
$('ask').onsubmit=e=>{e.preventDefault();search($('request').value);};
$('presets').innerHTML=presets.map(([label],i)=>button(label,'preset','data-id="'+i+'"','')).join('');
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;
  const {act,key}=b.dataset,id=Number(b.dataset.id);
  switch(act){
    case 'guide': guide();break;
    case 'adjust': adjust();break;
    case 'relax':{
      const change=Criteria.suggestions(current)[id];
      if(change)applyLimits(change.limits);break;
    }
    case 'explain':explain();break;
    case 'undo':historyForView().pop();picked=null;update();break;
    case 'reset':historyForView().length=0;picked=null;update();break;
    case 'eval':evaluateRules();break;
    case 'demo':case 'real':
      if(demo===(act==='demo'))break;
      const draft=$('request').value.trim();if(demo&&act==='real'&&!rows.length&&draft) {try{plan(draft);if(saved.real.request!==draft)changes.real.length=0;saved.real.request=draft;}catch{}}
      saved[demo?'demo':'real']={request,sort,picked};demo=act==='demo';
      ({request,sort,picked}=saved[act]);message('');update();break;
    case 'preset':search(presets[id][1],id===1?'minutes':id===2?'rating':'total');break;
    case 'sort':{const draft=$('request').value;sort=key;update();$('request').value=draft;break;}
    case 'import':importFile();break;
    case 'prompt':search($('request').value);break;
    case 'copy':copyText();break;
    case 'focus':$('request').focus();$('request').select();break;
    case 'details':detail(id);break;
    case 'pick':picked=id;detail(id);update();break;
    case 'unpick':picked=null;close();update();break;
    case 'add':case 'new':
      if($('request').value.trim()!==request){search($('request').value);break;}
      edit(key||'xiaomei');break;
    case 'edit':edit(rows[id].source,id);break;
    case 'remove':rows.splice(id,1);picked=null;close();update();break;
    case 'parse':
      try{
        const values=extract($('paste').value);
        for(const f of $('edit').querySelectorAll('input'))f.value=values[f.name]??'';
        $('formError').textContent='请核对已填字段，未识别的内容需手填。';
      }catch(err){$('formError').textContent=err.message;}break;
    case 'close':close();break;
  }
});
update();

// The local model only proposes filters. Never send quotes or apply silently.
if(location.protocol==='http:' && location.hostname==='127.0.0.1'){
  fetch('/api/status').then(r=>r.json()).then(({model})=>{
    if(!model)return;
    $('aiPanel').hidden=false;
    $('agentPanel').hidden=false;
    const btn=$('aiParse'),state=$('aiState');
    const idle=model+' · 仅在点击时发送输入框文字到本机';
    state.textContent=idle;
    btn.onclick=async()=>{
      const text=$('request').value.trim(),mode=demo;
      if(!text){$('request').focus();return;}
      btn.disabled=true;
      state.textContent='正在提取预算、送达时间和评分…';
      try{
        const res=await fetch('/api/intent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});
        const result=await res.json();
        if(!res.ok)throw Error(result.error||'解析失败');
        state.textContent=idle;
        if(mode!==demo||text!==$('request').value.trim()||$('modal').open){
          toast('页面已变化，请重新解析');return;
        }
        const a=result.intent;
        const input=(key,label,max,step,min=0)=>'<label>'+label+'<input type="number" name="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" placeholder="不限" value="'+esc(a[key]??'')+'"></label>';
        show('核对 AI 理解的条件','<p>'+esc(text)+'</p><p>'+esc(result.model)+(result.raw_sort!==a.sort?' · 已按明确偏好修正排序':'')+' · '+result.elapsed_ms+' ms · 可能误读，请核对。留空代表不限，询价保留原文。</p>'+
          '<form id="aiForm">'+input('budget','总价上限（元）',100000,.01)+input('minutes','最迟送达（分钟）',1440,1,1)+input('rating','最低评分',5,.01)+
          '<label>优先考虑<select name="sort">'+Object.entries(sorts).map(([k,v])=>'<option value="'+k+'" '+(a.sort===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
          '<div class="actions">'+button('取消','close')+'<button class="primary" type="submit">确认并筛选</button></div></form>');
        $('aiForm').onsubmit=e=>{
          e.preventDefault();
          const {sort:order,...filters}=Object.fromEntries(new FormData(e.target));
          const limits=Criteria.apply(current,filters).limits;
          close();
          if(search(text,order))applyLimits(limits);
        };
      }catch(err){state.textContent=(err.message||'本地服务不可用')+'。仍可直接比价。';}
      finally{btn.disabled=false;}
    };
  }).catch(()=>{ /* Offline and Node-only versions keep their original UI. */ });
}

const toolNames={total:'比较总价',minutes:'比较时长',rating:'比较评分',relax:'试算放宽条件',missing:'检查缺项',inquiry:'准备询价词',finish:'结束分析'};
function inspectTool(name,base,value){
  if(name==='inquiry')return [value.prompt,'询价词已生成，未发送'];
  if(name==='missing'){
    const unknown=value.map(id=>base.items[id]);
    return [unknown.map(r=>r.shop+' · '+r.reasons.join('、')).join('；')||'没有待核实的报价',unknown.length+' 份待核实'];
  }
  if(name==='relax'){
    const tips=value.map(t=>({...t,row:base.items[t.id]}));
    return [tips.map(t=>t.label+' → '+t.row.shop+' '+money(t.row.total)).join('；')||'没有只改一个条件就能满足的方案',tips.length+' 个放宽方案'];
  }
  const r=base.items[value.id];
  if(!r)return ['没有可核实的数据','无数据'];
  const summary=[money(r.total),r.minutes==null?'时间未知':r.minutes+' 分钟',r.rating==null?'评分未知':r.rating+' 星'].join(' · ');
  return [sources[r.source][0]+' / '+r.shop+' / '+r.item+' · '+summary,summary];
}
$('agentRun').onclick=async()=>{
  const base=current;
  if($('request').value.trim()!==base.request){toast('请先提交新需求，再分析比价结果');return;}
  const controller=new AbortController();
  show('比价助手','<p>'+(base.demo?'模拟报价':'手动录入报价')+' · '+esc(Criteria.describe(base.limits))+'</p><ol id="agentLog" aria-live="polite"></ol><p id="agentStatus"></p>'+button('关闭','close'));
  const log=$('agentLog'),status=$('agentStatus');
  $('modal').addEventListener('close',()=>controller.abort(),{once:true});
  function line(title,detail){
    const li=document.createElement('li'),b=document.createElement('b'),p=document.createElement('p');
    b.textContent=title;p.textContent=detail;li.append(b,p);log.append(li);
  }
  try{
    status.textContent='模型正在选择工具…';
    await runAgent(base,line,controller.signal);
    status.textContent='分析结束。未修改条件、发送询价或提交订单。';
  }catch(e){if(!controller.signal.aborted)status.textContent='分析已停止。'+e.message+'，可继续手动比价。';}
};

async function runAgent(base,line,signal){
  const history=[base.items.length+' 份报价，'+base.matchCount+' 份符合'];
  line(base.demo?'读取模拟报价':'读取已录入报价',history[0]);
  const required=base.matchCount?base.sort:base.items.some(r=>r.status==='unknown')?'missing':'relax';
  let options=base.matchCount?[base.sort,...Object.keys(sorts).filter(k=>k!==base.sort)]:base.items.some(r=>r.status==='over')?['relax']:[];
  if(base.items.some(r=>r.status==='unknown'))options.push('missing');
  if(!base.demo)options.push('inquiry');
  if(!base.items.length){
    if(base.demo){line('模拟菜单没有该商品','请换个需求');return [];}
    options=['inquiry'];
  }
  const trace=[];
  for(let i=0;i<4&&options.length;i++){
      if(i===3&&options.includes(required))options=[required];
      const res=await fetch('/api/step',{method:'POST',signal:signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify({text:base.request,priority:base.sort,options,history,limits:base.limits,rows:base.items.map(({total,minutes,rating})=>({total,minutes,rating}))})});
      const {action,elapsed_ms,error,mcp}=await res.json();
      if(!res.ok||!options.includes(action))throw Error(error||'工具选择无效');
      if(action==='finish'){line('结束分析',elapsed_ms+' ms');break;}
      const [detail,summary]=inspectTool(action,base,mcp.value);
      trace.push({action,...mcp});
      line(toolNames[action]+' · '+mcp.tool+' · 模型 '+elapsed_ms+' ms / MCP '+mcp.ms+' ms',detail);
      history.push(action+' → '+summary);
      options=options.filter(k=>k!==action&&k!=='finish');
      if(options.length&&!options.includes(required))options.push('finish');
    }
  return trace;
}

$('agentEval').onclick=async()=>{
  show('Agent 评测','<p>使用固定测试数据，逐例调用本机模型和 MCP。关闭停止后续评测。</p><ol id="evalTrace"></ol><p id="evalProgress" role="status"></p>'+button('关闭','close'));
  const controller=new AbortController(),progress=$('evalProgress'),list=$('evalTrace');
  $('modal').addEventListener('close',()=>controller.abort(),{once:true});
  const q='鸡腿饭，预算25元，30分钟内送到';
  const unknown={source:'mcd',shop:'示例',item:'鸡腿饭',total:null,minutes:15,rating:4.6};
  const cases=[
    ['最低价',mock(q),'total','rank_local',(v,b)=>b.items[v.id]?.total===18.8],
    ['最快送达',mock(q,'minutes'),'minutes','rank_local',(v,b)=>b.items[v.id]?.minutes===19],
    ['最高评分',mock(q,'rating'),'rating','rank_local',(v,b)=>b.items[v.id]?.rating===4.9],
    ['双重限制',mock('鸡腿饭20元以内20分钟内'),'relax','relax_local',v=>v.length===2&&v.some(t=>t.label.includes('1.9'))&&v.some(t=>t.label.includes('6 分钟'))],
    ['缺少实付',compare(q,[unknown]),'missing','check_local',v=>v.length===1&&v[0]===0],
    ['空报价询价',compare(q,[]),'inquiry','plan_inquiry',v=>v.prompt.includes(q)&&v.prompt.includes('不要加购')]
  ];
  let passed=0,first=0;
  for(const [label,base,want,tool,check] of cases){
    const li=document.createElement('li');list.append(li);
    li.textContent=label+' · 运行中';
    try{
      const trace=await runAgent(base,()=>{},controller.signal);
      const hit=trace.find(t=>t.action===want&&t.tool===tool);
      const ok=hit&&check(hit.value,base)&&trace.length<=4&&new Set(trace.map(t=>t.action)).size===trace.length;
      if(ok)passed++;
      if(trace[0]?.action===want)first++;
      li.textContent=label+(ok?' ✓ ':' × ') + trace.map(t=>t.action).join(' → ');
    }catch(e){
      if(controller.signal.aborted)return;
      li.textContent=label+' × '+e.message;
    }
    progress.textContent='任务通过 '+passed+'/'+cases.length+' · 首步命中 '+first+'/'+cases.length;
  }
  progress.textContent+=' · 完成';
};
