'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=s=>fs.readFileSync(path.join(__dirname,s),'utf8');
const html=read('index.html').replace('<link rel="stylesheet" href="web/style.css">',()=>'<style>'+read('web/style.css')+'</style>')
  .replace(/<script src="(web\/\w+.js)"><\/script>/g,(_,p)=>'<script>'+read(p)+'</script>');
fs.writeFileSync(path.join(__dirname,'..','饭选增强版.html'),html);
