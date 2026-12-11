// Zero-dependency Node.js server: serves the website, saves admin changes, stores uploads.
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=__dirname,DATA=path.join(ROOT,'data'),UP=path.join(ROOT,'uploads'),PORT=process.env.PORT||3000;
const CONTENT=path.join(DATA,'content.json'),ADMIN=path.join(DATA,'admin.json');
const MIME={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',json:'application/json',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',pdf:'application/pdf',mp4:'video/mp4',webm:'video/webm',ico:'image/x-icon'};
const UPEXT=['png','jpg','jpeg','webp','gif','pdf','mp4','webm'];
const sessions=new Map(),fails=new Map();
fs.mkdirSync(UP,{recursive:true});
const hash=(p,s)=>crypto.scryptSync(p,s,64).toString('hex');
if(!fs.existsSync(ADMIN)){const s=crypto.randomBytes(16).toString('hex');fs.writeFileSync(ADMIN,JSON.stringify({username:'admin',salt:s,hash:hash('Admin@123',s),isDefault:true}))}
const admin=()=>JSON.parse(fs.readFileSync(ADMIN,'utf8'));
const same=(a,b)=>{a=Buffer.from(a);b=Buffer.from(b);return a.length===b.length&&crypto.timingSafeEqual(a,b)};
const check=(u,p)=>{const a=admin();return same(String(u),a.username)&&same(hash(String(p),a.salt),a.hash)};
const send=(res,code,obj,h)=>{res.writeHead(code,Object.assign({'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},h));res.end(JSON.stringify(obj))};
const body=(req,max)=>new Promise((ok,no)=>{const c=[];let n=0;req.on('data',d=>{n+=d.length;if(n>max){no(new Error('Too large'));req.destroy()}else c.push(d)});req.on('end',()=>ok(Buffer.concat(c)));req.on('error',no)});
const authed=req=>{const t=(req.headers['x-auth']||'');const s=sessions.get(t);if(s&&s>Date.now())return t;sessions.delete(t);return null};
const writeAtomic=(f,d)=>{fs.writeFileSync(f+'.tmp',d);fs.renameSync(f+'.tmp',f)};

http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://x'),p=decodeURIComponent(u.pathname);
  if(p==='/api.php'||p.startsWith('/api/')){const R=p==='/api.php'?(u.searchParams.get('r')||''):p.slice(5);
   if(R==='content'&&req.method==='GET')return send(res,200,JSON.parse(fs.readFileSync(CONTENT,'utf8')));
   if(R==='login'&&req.method==='POST'){
    const ip=req.socket.remoteAddress,f=fails.get(ip)||{n:0,t:Date.now()};
    if(Date.now()-f.t>9e5){f.n=0;f.t=Date.now()}
    if(f.n>=8)return send(res,429,{error:'Too many attempts. Try again in 15 minutes.'});
    let b={};try{b=JSON.parse((await body(req,1e4)).toString())}catch(e){}
    if(check(b.username||'',b.password||'')){fails.delete(ip);const t=crypto.randomBytes(32).toString('hex');sessions.set(t,Date.now()+8*36e5);return send(res,200,{token:t})}
    f.n++;fails.set(ip,f);return send(res,401,{error:'Wrong username or password.'});
   }
   const tok=authed(req);if(!tok)return send(res,401,{error:'Please log in.'});
   if(R==='me')return send(res,200,{isDefault:!!admin().isDefault});
   if(R==='logout'){sessions.delete(tok);return send(res,200,{ok:1})}
   if(R==='content'&&req.method==='POST'){
    const o=JSON.parse((await body(req,3e6)).toString());
    if(!o||typeof o!=='object'||Array.isArray(o))return send(res,400,{error:'Bad data'});
    writeAtomic(CONTENT,JSON.stringify(o,null,1));return send(res,200,{ok:1});
   }
   if(R==='upload'&&req.method==='POST'){
    const ext=path.extname(u.searchParams.get('name')||'').slice(1).toLowerCase();
    if(!UPEXT.includes(ext))return send(res,400,{error:'Only PNG, JPG, WEBP, GIF, PDF, MP4 or WEBM files are allowed.'});
    const d=await body(req,60e6);if(!d.length)return send(res,400,{error:'Empty file'});
    const name=crypto.randomBytes(8).toString('hex')+'.'+ext;fs.writeFileSync(path.join(UP,name),d);
    return send(res,200,{url:'uploads/'+name});
   }
   if(R==='account'&&req.method==='POST'){
    const b=JSON.parse((await body(req,1e4)).toString()),a=admin();
    if(!check(a.username,b.current||''))return send(res,400,{error:'Current password is wrong.'});
    if(!b.username||String(b.username).length<3)return send(res,400,{error:'Username must be at least 3 characters.'});
    if(!b.password||String(b.password).length<8)return send(res,400,{error:'New password must be at least 8 characters.'});
    if(b.password==='Admin@123')return send(res,400,{error:'Please choose a different password from the default one.'});
    const s=crypto.randomBytes(16).toString('hex');
    writeAtomic(ADMIN,JSON.stringify({username:String(b.username),salt:s,hash:hash(String(b.password),s),isDefault:false}));
    sessions.forEach((v,k)=>{if(k!==tok)sessions.delete(k)});return send(res,200,{ok:1,token:tok});
   }
   return send(res,404,{error:'Not found'});
  }
  // static files
  let rel=p==='/'?'index.html':p.slice(1);
  const abs=path.resolve(ROOT,rel),ext=path.extname(abs).slice(1).toLowerCase();
  const blocked=!abs.startsWith(ROOT+path.sep)||rel.split('/').some(s=>s.startsWith('.'))||(rel.startsWith('data/')&&rel!=='data/content.json')||['server.js','package.json','README.txt'].includes(rel)||!MIME[ext];
  if(blocked||!fs.existsSync(abs)||fs.statSync(abs).isDirectory()){res.writeHead(404,{'Content-Type':'text/plain'});return res.end('Not found')}
  const hd={'Content-Type':MIME[ext],'X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Cache-Control':rel.startsWith('uploads/')||rel.startsWith('assets/')?'public, max-age=3600':'no-cache'},size=fs.statSync(abs).size,rg=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
  if(rg&&(rg[1]||rg[2])){let a=rg[1]===''?Math.max(0,size-+rg[2]):+rg[1],b=rg[1]===''||rg[2]===''?size-1:Math.min(+rg[2],size-1);
   if(a>b||a>=size){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
   res.writeHead(206,Object.assign(hd,{'Content-Range':'bytes '+a+'-'+b+'/'+size,'Content-Length':b-a+1}));return fs.createReadStream(abs,{start:a,end:b}).pipe(res)}
  res.writeHead(200,Object.assign(hd,{'Content-Length':size}));
  fs.createReadStream(abs).pipe(res);
 }catch(e){send(res,500,{error:'Server error'})}
}).listen(PORT,()=>console.log('\nWebsite running at http://localhost:'+PORT+'\nAdmin panel:    http://localhost:'+PORT+'/admin.html\n'));
