import {createServer,request} from 'node:http'
import {readFileSync} from 'node:fs'
import './api/server.mjs'
const files=new Map([['/','index.html'],['/app.js','app.js'],['/style.css','style.css'],['/favicon.svg','favicon.svg'],['/favicon.ico','favicon.svg']].map(([url,file],i)=>[url,[readFileSync('web/'+file),['text/html','text/javascript','text/css','image/svg+xml','image/svg+xml'][i]]]))
createServer({requestTimeout:12000},(req,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
 res.setHeader('X-Content-Type-Options','nosniff')
 const pathname=new URL(req.url,'http://127.0.0.1').pathname
 if(pathname.startsWith('/api/')){
 const p=request({hostname:'127.0.0.1',port:Number(process.env.PORT||8787),path:req.url,method:req.method,headers:{authorization:req.headers.authorization||'','content-type':req.headers['content-type']||'','x-forwarded-for':req.headers['x-forwarded-for']||''}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)})
 p.on('error',()=>{res.statusCode=502;res.end()})
 req.pipe(p)
 }else if(files.has(pathname)){
 const [body,type]=files.get(pathname)
 res.setHeader('Content-Type',type+'; charset=utf-8');res.end(body)
 }else{res.statusCode=404;res.end()}
}).listen(5173,'127.0.0.1',()=>console.log('http://127.0.0.1:5173'))
