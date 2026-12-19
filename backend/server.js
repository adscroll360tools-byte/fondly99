const express=require("express"),cors=require("cors"),helmet=require("helmet"),rateLimit=require("express-rate-limit"),{Pool}=require("pg"),bcrypt=require("bcryptjs"),jwt=require("jsonwebtoken"),crypto=require("crypto");
const {DATABASE_URL,JWT_SECRET,FRONTEND_URL,ADMIN_EMAIL,ADMIN_PASSWORD,PORT=3000}=process.env;
if(!DATABASE_URL||!JWT_SECRET){console.error("DATABASE_URL and JWT_SECRET are required");process.exit(1)}
const pool=new Pool({connectionString:DATABASE_URL,ssl:process.env.PG_SSL==="false"?false:{rejectUnauthorized:false}});
const app=express();app.set("trust proxy",1);app.use(helmet());
const origins=(FRONTEND_URL||"").split(",").map(s=>s.trim().replace(/\/$/,"")).filter(Boolean);
if(!origins.length)console.warn("FRONTEND_URL not set: allowing all origins");
app.use(cors({origin:origins.length?origins:true}));app.use(express.json({limit:"200kb"}));
const wrap=f=>(q,s,n)=>f(q,s,n).catch(n);
const lim=(max,win=60000)=>rateLimit({windowMs:win,max,standardHeaders:true,legacyHeaders:false,message:{error:"Too many requests. Please wait a minute."}});
const PH=/^[6-9]\d{9}$/,norm=c=>String(c||"").trim().toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,24);
const E={code:"തെറ്റായ കോഡ്. ശരിയായി നൽകുക.",used:"ഈ കോഡ് ഇതിനകം ഉപയോഗിച്ചു.",phone:"ഈ ഫോൺ നമ്പർ ഇതിനകം ഉപയോഗിച്ചു. ഒരു നമ്പറിന് ഒരു തവണ മാത്രം.",badphone:"ശരിയായ 10 അക്ക നമ്പർ നൽകുക."};

async function init(){
 await pool.query(`create table if not exists rewards(id serial primary key,title text not null,description text default '',prob numeric(7,2) not null default 0,stock int not null default 0,enabled boolean not null default true,main_text text default '',sub_text text default '');
 create table if not exists coupons(code text primary key,used boolean not null default false,used_at timestamptz,created_at timestamptz not null default now());
 create table if not exists spins(id serial primary key,phone text not null unique,code text not null unique references coupons(code),reward_id int,reward_title text,created_at timestamptz not null default now());
 create table if not exists settings(key text primary key,value text not null);
 create table if not exists admins(id serial primary key,email text not null unique,pass_hash text not null,created_at timestamptz not null default now());`);
 await pool.query("insert into settings(key,value) values('active','true') on conflict do nothing");
 if(!(await pool.query("select 1 from rewards limit 1")).rowCount){
  const d=[["10% Discount","Next purchase",25,50],["Free Gift","Surprise gift",10,20],["₹100 Voucher","Shopping voucher",10,10],["Better Luck","Try again",30,999],["Free Delivery","On next order",15,50],["₹500 Voucher","Mega prize",2,3]];
  for(const r of d)await pool.query("insert into rewards(title,description,prob,stock,main_text,sub_text) values($1,$2,$3,$4,$5,$6)",[r[0],r[1],r[2],r[3],"അഭിനന്ദനങ്ങൾ! നിങ്ങൾ "+r[0]+" നേടി.","Show this screen at the store. T&C apply."]);
 }
 if(!(await pool.query("select 1 from admins limit 1")).rowCount){
  if(ADMIN_EMAIL&&ADMIN_PASSWORD){await pool.query("insert into admins(email,pass_hash) values($1,$2)",[ADMIN_EMAIL.toLowerCase(),await bcrypt.hash(ADMIN_PASSWORD,12)]);console.log("First admin created:",ADMIN_EMAIL)}
  else console.warn("No admin exists. Set ADMIN_EMAIL and ADMIN_PASSWORD and restart.");
 }
}

/* ---------- public ---------- */
app.get("/api/health",(q,s)=>s.json({ok:true}));
app.get("/api/config",wrap(async(q,s)=>{
 const a=await pool.query("select value from settings where key='active'"),r=await pool.query("select title from rewards where enabled order by id");
 s.json({active:a.rows[0]?.value==="true",wheel:r.rows.map(x=>x.title)})}));
app.post("/api/check",lim(40),wrap(async(q,s)=>{
 const code=norm(q.body.code),c=await pool.query("select used from coupons where code=$1",[code]);
 if(!c.rowCount)return s.status(404).json({error:E.code,field:"code"});
 if(c.rows[0].used)return s.status(409).json({error:E.used,field:"code"});
 if(q.body.phone!==undefined){const p=String(q.body.phone);
  if(!PH.test(p))return s.status(400).json({error:E.badphone,field:"phone"});
  if((await pool.query("select 1 from spins where phone=$1",[p])).rowCount)return s.status(409).json({error:E.phone,field:"phone"})}
 s.json({ok:true})}));
app.post("/api/spin",lim(15),wrap(async(q,s)=>{
 const code=norm(q.body.code),phone=String(q.body.phone||""),cl=await pool.connect();
 const fail=async(st,error,field)=>{await cl.query("rollback");return s.status(st).json({error,field})};
 try{
  await cl.query("begin");
  if((await cl.query("select value from settings where key='active'")).rows[0]?.value!=="true")return await fail(403,"ഈ കാമ്പെയ്ൻ ഇപ്പോൾ ലഭ്യമല്ല.");
  if(!PH.test(phone))return await fail(400,E.badphone,"phone");
  const c=await cl.query("select used from coupons where code=$1 for update",[code]);
  if(!c.rowCount)return await fail(404,E.code,"code");
  if(c.rows[0].used)return await fail(409,E.used,"code");
  if((await cl.query("select 1 from spins where phone=$1",[phone])).rowCount)return await fail(409,E.phone,"phone");
  const rw=(await cl.query("select * from rewards where enabled order by id for update")).rows,ok=rw.filter(r=>r.stock>0&&Number(r.prob)>0);
  if(!ok.length)return await fail(503,"Rewards are not available right now.");
  const tot=ok.reduce((a,r)=>a+Number(r.prob),0);let v=crypto.randomInt(0,1000000)/1000000*tot,w=ok[ok.length-1];
  for(const r of ok){v-=Number(r.prob);if(v<=0){w=r;break}}
  await cl.query("update rewards set stock=stock-1 where id=$1",[w.id]);
  await cl.query("update coupons set used=true,used_at=now() where code=$1",[code]);
  await cl.query("insert into spins(phone,code,reward_id,reward_title) values($1,$2,$3,$4)",[phone,code,w.id,w.title]);
  await cl.query("commit");
  s.json({wheel:rw.map(r=>r.title),index:rw.findIndex(r=>r.id===w.id),reward:{title:w.title,main:w.main_text,sub:w.sub_text}});
 }catch(e){await cl.query("rollback").catch(()=>{});if(e.code==="23505")return s.status(409).json({error:E.phone,field:"phone"});throw e}
 finally{cl.release()}}));

/* ---------- admin ---------- */
app.post("/api/admin/login",lim(10,15*60000),wrap(async(q,s)=>{
 const r=await pool.query("select * from admins where email=$1",[String(q.body.email||"").trim().toLowerCase()]);
 const ok=r.rowCount&&await bcrypt.compare(String(q.body.password||""),r.rows[0].pass_hash);
 if(!ok)return s.status(401).json({error:"Wrong email or password"});
 s.json({token:jwt.sign({id:r.rows[0].id,email:r.rows[0].email},JWT_SECRET,{expiresIn:"12h"})})}));
const A=express.Router();
A.use((q,s,n)=>{try{q.admin=jwt.verify((q.headers.authorization||"").replace("Bearer ",""),JWT_SECRET);n()}catch(e){s.status(401).json({error:"Unauthorized"})}});
A.get("/stats",wrap(async(q,s)=>{
 const [a,b,c,d]=await Promise.all([pool.query("select count(*)::int n from spins"),pool.query("select count(*) filter(where used)::int u,count(*)::int t from coupons"),pool.query("select count(*)::int n from rewards where enabled"),pool.query("select value from settings where key='active'")]);
 s.json({spins:a.rows[0].n,used:b.rows[0].u,coupons:b.rows[0].t,rewards:c.rows[0].n,active:d.rows[0]?.value==="true"})}));
A.get("/rewards",wrap(async(q,s)=>s.json((await pool.query("select * from rewards order by id")).rows)));
A.post("/rewards",wrap(async(q,s)=>s.json((await pool.query("insert into rewards(title,enabled) values('New reward',false) returning *")).rows[0])));
A.put("/rewards/:id",wrap(async(q,s)=>{
 const b=q.body,prob=Math.max(0,Math.min(100,Number(b.prob)||0)),stock=Math.max(0,parseInt(b.stock)||0);
 const r=await pool.query("update rewards set title=$1,description=$2,prob=$3,stock=$4,enabled=$5,main_text=$6,sub_text=$7 where id=$8 returning *",[String(b.title||"Reward").slice(0,60),String(b.description||"").slice(0,200),prob,stock,!!b.enabled,String(b.main_text||"").slice(0,1000),String(b.sub_text||"").slice(0,1000),parseInt(q.params.id)]);
 if(!r.rowCount)return s.status(404).json({error:"Not found"});s.json(r.rows[0])}));
A.get("/coupons",wrap(async(q,s)=>{
 const t=(await pool.query("select count(*)::int total,count(*) filter(where used)::int used from coupons")).rows[0];
 s.json({...t,list:(await pool.query("select code,used,used_at from coupons order by created_at desc,code limit 300")).rows})}));
const AL="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
A.post("/coupons/generate",wrap(async(q,s)=>{
 const n=Math.max(1,Math.min(5000,parseInt(q.body.count)||0)),set=new Set();
 while(set.size<n)set.add("FOND"+Array.from({length:6},()=>AL[crypto.randomInt(AL.length)]).join(""));
 const codes=[...set];await pool.query("insert into coupons(code) select unnest($1::text[]) on conflict do nothing",[codes]);s.json({codes})}));
A.post("/coupons/import",wrap(async(q,s)=>{
 const codes=[...new Set((Array.isArray(q.body.codes)?q.body.codes:[]).map(norm).filter(c=>c.length>=3))].slice(0,5000);
 if(!codes.length)return s.status(400).json({error:"No valid codes"});
 const r=await pool.query("insert into coupons(code) select unnest($1::text[]) on conflict do nothing",[codes]);s.json({added:r.rowCount})}));
A.get("/users",wrap(async(q,s)=>s.json((await pool.query("select phone,code,reward_title,created_at from spins order by created_at desc limit 2000")).rows)));
const cs=v=>{v=String(v??"");if(/^[=+\-@\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
A.get("/users.csv",wrap(async(q,s)=>{
 const r=(await pool.query("select phone,code,reward_title,created_at from spins order by created_at desc")).rows;
 s.type("text/csv").send("Phone,Coupon,Reward,Time\n"+r.map(x=>[x.phone,x.code,x.reward_title,x.created_at.toISOString()].map(cs).join(",")).join("\n"))}));
A.get("/settings",wrap(async(q,s)=>s.json({active:(await pool.query("select value from settings where key='active'")).rows[0]?.value==="true"})));
A.put("/settings",wrap(async(q,s)=>{await pool.query("insert into settings(key,value) values('active',$1) on conflict(key) do update set value=excluded.value",[q.body.active?"true":"false"]);s.json({ok:true})}));
A.get("/admins",wrap(async(q,s)=>s.json((await pool.query("select id,email from admins order by id")).rows)));
A.post("/admins",wrap(async(q,s)=>{
 const e=String(q.body.email||"").trim().toLowerCase(),p=String(q.body.password||"");
 if(!/^\S+@\S+\.\S+$/.test(e)||p.length<8)return s.status(400).json({error:"Valid email and password (8+ characters) required"});
 try{await pool.query("insert into admins(email,pass_hash) values($1,$2)",[e,await bcrypt.hash(p,12)]);s.json({ok:true})}
 catch(x){if(x.code==="23505")return s.status(409).json({error:"Admin already exists"});throw x}}));
app.use("/api/admin",A);
app.use((e,q,s,n)=>{console.error(e);s.status(500).json({error:"Server error"})});
init().then(()=>app.listen(PORT,()=>console.log("Fondly API on "+PORT))).catch(e=>{console.error(e);process.exit(1)});
