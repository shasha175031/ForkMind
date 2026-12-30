// node server.js 启用本地网页与 API。node server.js --mcp 仅开启 stdio 工具，不监听端口。
'use strict';
const Food=require('./web/core.js');
const {readFile}=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const text={type:'string',minLength:1,maxLength:500};
const price={type:['number','null'],minimum:0,description:'人民币元，未知时留空'};
const sort={type:'string',enum:['total','minutes','rating']};
const quoteSchema={type:'object',properties:{
  source:{type:'string',enum:['xiaomei','qianwen','mcd','paotui']},shop:text,item:text,
  total:{...price,description:'实付元，含所有费用及优惠，未知时留空。跑腿不填'},
  goods:{...price,description:'跑腿商品费用（元）'},fee:{...price,description:'跑腿服务费（元）'},
  minutes:{type:['integer','null'],minimum:1,maximum:1440},rating:{type:['number','null'],minimum:0,maximum:5}
},required:['source','shop','item'],additionalProperties:false};
const tools=[
  ...require("./local_tools.js"),
  ['plan_inquiry','生成一条只询价、不下单的中文询价词和预算、时间、评分条件。不会发送任何消息。',{request:text},['request'],p=>Food.plan(p.request)],
  ['mock_quotes','仅限明确的模拟演示。返回虚构的多渠道外卖报价，严禁当作实时数据。',{request:text,sort},['request'],p=>Food.mock(p.request,p.sort)],
  ['compare_quotes','比较用户提供并核实的真实报价。不得混入模拟数据，未知费用留空。无任何下单操作。',{request:text,rows:{type:'array',maxItems:100,items:quoteSchema},sort},['request','rows'],p=>Food.compare(p.request,p.rows,p.sort)],
  ['extract_quote','按字段解析一条已脱敏的报价。仅供人工核实，不代表已确认。',{reply:{...text,maxLength:8000}},['reply'],p=>Food.extract(p.reply)]
].map(([name,description,properties,required,fn])=>({schema:{name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false}},fn}));
function run(name,p){
  const tool=tools.find(t=>t.schema.name===name);
  if(!tool||!p||Array.isArray(p)||typeof p!=='object'||!tool.schema.inputSchema.required.every(k=>Object.hasOwn(p,k)))throw Error('工具或参数不正确');
  return tool.fn(p);
}
function rpc(m){
  const id=m?.id??null,fail=(code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
  if(!m||m.jsonrpc!=='2.0'||typeof m.method!=='string')return fail(-32600,'Invalid Request');
  if(!Object.hasOwn(m,'id'))return;
  const p=m.params||{},answer=result=>({jsonrpc:'2.0',id,result});
  switch(m.method){
    case 'initialize':
      const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
      return answer({protocolVersion:versions.includes(p.protocolVersion)?p.protocolVersion:versions[0],
        capabilities:{tools:{listChanged:false}},serverInfo:{name:'forkmind',version:'0.1.0'}});
    case 'ping':return answer({});
    case 'tools/list':return answer({tools:tools.map(t=>t.schema)});
    case 'tools/call':
      if(!tools.some(t=>t.schema.name===p.name))return fail(-32602,'Unknown tool');
      try{return answer({content:[{type:'text',text:JSON.stringify(run(p.name,p.arguments))}]});}
      catch(err){return answer({isError:true,content:[{type:'text',text:err.message}]});}
    default:return fail(-32601,'Method not found');
  }
}
const files={'/web/criteria.js':'text/javascript','/web/evals.js':'text/javascript','/index.html':'text/html','/web/core.js':'text/javascript','/web/app.js':'text/javascript','/web/style.css':'text/css'};
function makeServer(){
  return http.createServer(async(req,res)=>{
    function send(status,data,mime='application/json'){
      res.writeHead(status,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
      res.end(mime==='application/json'?JSON.stringify(data):data);
    }
    const host='127.0.0.1:'+req.socket.localPort;
    if(req.headers.host!==host||(req.headers.origin&&req.headers.origin!=='http://'+host))return send(403,{error:'仅支持同源本机请求'});
    const url=req.url==='/'?'/index.html':req.url;
    if(req.method==='GET'&&Object.hasOwn(files,url)){
      try{return send(200,await readFile(path.join(__dirname,url)),files[url]);}
      catch{return send(404,{});}
    }
    if(req.method!=='POST'||!url.startsWith('/api/'))return send(404,{});
    if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415,{error:'需要 application/json'});
    let body='',size=0;
    req.setEncoding('utf8');
    try{
      for await(const part of req){size+=Buffer.byteLength(part);if(size>128*1024)return send(413,{});body+=part;}
      return send(200,run(url.slice(5),JSON.parse(body)));
    }catch(err){return send(400,{error:err instanceof SyntaxError?'JSON 格式错误':err.message});}
  });
}
if(require.main===module){
  if(process.argv.includes('--mcp')){
    require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
      let out;
      try{out=rpc(JSON.parse(line));}catch{out={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}};}
      if(out)process.stdout.write(JSON.stringify(out)+'\n');
    });
  }else{
    const server=makeServer();
    server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'端口被占用，可使用 PORT=8766 node server.js':e.message);process.exitCode=1;});
    server.listen(Number(process.env.PORT||8765),'127.0.0.1',()=>console.log('饭选   http://127.0.0.1:'+server.address().port));
  }
}
module.exports={rpc,makeServer};
