const express=require("express"),cors=require("cors"),helmet=require("helmet"),rateLimit=require("express-rate-limit"),{MongoClient}=require("mongodb"),bcrypt=require("bcryptjs"),jwt=require("jsonwebtoken"),crypto=require("crypto");
const {JWT_SECRET,FRONTEND_URL,ADMIN_EMAIL,ADMIN_PASSWORD,PORT=3000,DB_NAME="fondly"}=process.env;
const MONGODB_URI=process.env.MONGODB_URI||process.env.DATABASE_URL;
if(!MONGODB_URI||!JWT_SECRET){console.error("MONGODB_URI and JWT_SECRET are required");process.exit(1)}
const client=new MongoClient(MONGODB_URI);
let db,Rewards,Coupons,Spins,Settings,Admins,Counters;
const app=express();app.set("trust proxy",1);app.use(helmet({contentSecurityPolicy:false}));
const CANON=process.env.CANONICAL_HOST===undefined?"www.fondly.in":process.env.CANONICAL_HOST;
/* the *.onrender.com address redirects to the real domain (set CANONICAL_HOST= to turn this off) */
if(CANON)app.use((q,s,n)=>{const h=(q.headers.host||"").toLowerCase().split(":")[0];if(h.endsWith(".onrender.com")&&q.path!=="/api/health")return s.redirect(308,"https://"+CANON+q.originalUrl);n()});
const origins=(FRONTEND_URL||"").split(",").map(s=>s.trim().replace(/\/$/,"")).filter(Boolean);
if(!origins.length)console.warn("FRONTEND_URL not set: allowing all origins");
app.use(cors({origin:origins.length?origins:true}));app.use(express.json({limit:"200kb"}));
const wrap=f=>(q,s,n)=>f(q,s,n).catch(n);
const lim=(max,win=60000)=>rateLimit({windowMs:win,max,standardHeaders:true,legacyHeaders:false,message:{error:"Too many requests. Please wait a minute."}});
const PH=/^[6-9]\d{9}$/,norm=c=>String(c||"").trim().toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,24);
const E={code:"Invalid code. Please enter it correctly.",used:"This code has already been used.",phone:"This phone number has already been used. One spin per number.",badphone:"Please enter a valid 10-digit number.",off:"This campaign is not available right now."};
const USED_EXPR={$and:[{$gt:["$max_uses",0]},{$gte:["$uses","$max_uses"]}]};
const parseMax=(mode,n)=>mode==="unlimited"?0:mode==="limited"?Math.max(1,Math.min(1000000,parseInt(n)||1)):1;
const noId={projection:{_id:0}};
const nextId=async name=>(await Counters.findOneAndUpdate({_id:name},{$inc:{seq:1}},{upsert:true,returnDocument:"after"})).seq;
const isActive=async()=>(await Settings.findOne({_id:"active"}))?.value==="true";
const newReward=async(o)=>({id:await nextId("rewards"),title:"New reward",description:"",prob:0,stock:0,enabled:false,main_text:"",sub_text:"",...o});

async function init(){
 await client.connect();db=client.db(DB_NAME);
 Rewards=db.collection("rewards");Coupons=db.collection("coupons");Spins=db.collection("spins");Settings=db.collection("settings");Admins=db.collection("admins");Counters=db.collection("counters");
 await Spins.dropIndex("code_1").catch(()=>{}); /* old unique index would conflict with the new non-unique one */
 await Promise.all([Rewards.createIndex({id:1},{unique:true}),Spins.createIndex({phone:1},{unique:true}),Spins.createIndex({code:1}),Spins.createIndex({created_at:-1}),Admins.createIndex({email:1},{unique:true}),Coupons.createIndex({created_at:-1})]);
 await Coupons.updateMany({max_uses:{$exists:false}},[{$set:{max_uses:1,uses:{$cond:["$used",1,0]}}}]);
 await Settings.updateOne({_id:"active"},{$setOnInsert:{value:"true"}},{upsert:true});
 if(!(await Rewards.findOne({}))){
  const d=[["10% Discount","Next purchase",25,50],["Free Gift","Surprise gift",10,20],["₹100 Voucher","Shopping voucher",10,10],["Better Luck","Try again",30,999],["Free Delivery","On next order",15,50],["₹500 Voucher","Mega prize",2,3]];
  for(const r of d)await Rewards.insertOne(await newReward({title:r[0],description:r[1],prob:r[2],stock:r[3],enabled:true,main_text:"Congratulations! You won "+r[0]+".",sub_text:"Show this screen at the store. T&C apply."}));
 }
 if(!(await Admins.findOne({}))){
  if(ADMIN_EMAIL&&ADMIN_PASSWORD){await Admins.insertOne({id:await nextId("admins"),email:ADMIN_EMAIL.toLowerCase(),pass_hash:await bcrypt.hash(ADMIN_PASSWORD,12),created_at:new Date()});console.log("First admin created:",ADMIN_EMAIL)}
  else console.warn("No admin exists. Set ADMIN_EMAIL and ADMIN_PASSWORD and restart.");
 }
}

/* ---------- public ---------- */
app.get("/api/health",(q,s)=>s.json({ok:true}));
app.get("/api/config",wrap(async(q,s)=>{
 const r=await Rewards.find({enabled:true}).sort({id:1}).toArray();
 s.json({active:await isActive(),wheel:r.map(x=>x.title)})}));
app.post("/api/check",lim(40),wrap(async(q,s)=>{
 const code=norm(q.body.code),c=await Coupons.findOne({_id:code});
 if(!c)return s.status(404).json({error:E.code,field:"code"});
 if(c.used)return s.status(409).json({error:E.used,field:"code"});
 if(q.body.phone!==undefined){const p=String(q.body.phone);
  if(!PH.test(p))return s.status(400).json({error:E.badphone,field:"phone"});
  if(await Spins.findOne({phone:p}))return s.status(409).json({error:E.phone,field:"phone"})}
 s.json({ok:true})}));
const inflight=new Set(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
app.post("/api/spin",lim(15),wrap(async(q,s)=>{
 const key=String(q.body.phone||"");let n=0;
 while(inflight.has(key)&&n++<75)await sleep(200);
 inflight.add(key);
 try{await spinHandler(q,s)}finally{inflight.delete(key)}}));
const spinHandler=async(q,s)=>{
 const code=norm(q.body.code),phone=String(q.body.phone||"");
 if(!(await isActive()))return s.status(403).json({error:E.off});
 if(!PH.test(phone))return s.status(400).json({error:E.badphone,field:"phone"});
 const prev=await Spins.findOne({phone});
 if(prev&&prev.code===code){/* same person, same coupon: repeat of the same spin, return the same result */
  const rw0=await Rewards.find({enabled:true}).sort({id:1}).toArray(),r0=await Rewards.findOne({id:prev.reward_id});
  return s.json({wheel:rw0.map(r=>r.title),index:Math.max(0,rw0.findIndex(r=>r.id===prev.reward_id)),claim:prev.name?undefined:prev.claim,named:prev.name||"",reward:{title:prev.reward_title,main:r0?.main_text||"",sub:r0?.sub_text||""}})}
 const c=await Coupons.findOne({_id:code});
 if(!c)return s.status(404).json({error:E.code,field:"code"});
 if(c.used)return s.status(409).json({error:E.used,field:"code"});
 if(prev)return s.status(409).json({error:E.phone,field:"phone"});
 const rw=await Rewards.find({enabled:true}).sort({id:1}).toArray();
 /* reserve a reward: atomic stock decrement, retry if someone else took the last one */
 let w=null;
 for(let t=0;t<5&&!w;t++){
  const cur=t?await Rewards.find({enabled:true}).sort({id:1}).toArray():rw;
  const ok=cur.filter(r=>r.stock>0&&Number(r.prob)>0);
  if(!ok.length)return s.status(503).json({error:"Rewards are not available right now."});
  const tot=ok.reduce((a,r)=>a+Number(r.prob),0);let v=crypto.randomInt(0,1000000)/1000000*tot,pick=ok[ok.length-1];
  for(const r of ok){v-=Number(r.prob);if(v<=0){pick=r;break}}
  if((await Rewards.updateOne({id:pick.id,stock:{$gt:0}},{$inc:{stock:-1}})).modifiedCount)w=pick;
 }
 if(!w)return s.status(503).json({error:"Rewards are not available right now."});
 const undo=async(coupon)=>{await Rewards.updateOne({id:w.id},{$inc:{stock:1}});if(coupon)await Coupons.updateOne({_id:code},[{$set:{uses:{$max:[0,{$subtract:["$uses",1]}]}}},{$set:{used:USED_EXPR}}])};
 /* claim coupon atomically */
 const claimed=await Coupons.findOneAndUpdate({_id:code,used:false,$or:[{max_uses:0},{$expr:{$lt:["$uses","$max_uses"]}}]},[{$set:{uses:{$add:["$uses",1]},used_at:"$$NOW"}},{$set:{used:USED_EXPR}}]);
 if(!claimed){await undo(false);return s.status(409).json({error:E.used,field:"code"})}
 const claim=crypto.randomBytes(16).toString("hex");
 try{await Spins.insertOne({phone,code,reward_id:w.id,reward_title:w.title,claim,created_at:new Date()})}
 catch(e){await undo(true);if(e.code===11000&&(e.keyPattern?.phone||/phone/.test(e.message||"")))return s.status(409).json({error:E.phone,field:"phone"});throw e}
 s.json({wheel:rw.map(r=>r.title),index:rw.findIndex(r=>r.id===w.id),claim,reward:{title:w.title,main:w.main_text,sub:w.sub_text}});
};

app.post("/api/spin/name",lim(20),wrap(async(q,s)=>{
 const name=String(q.body.name||"").replace(/\s+/g," ").trim().slice(0,60);
 if(name.length<2)return s.status(400).json({error:"Please enter your name (at least 2 letters)."});
 const r=await Spins.updateOne({code:norm(q.body.code),claim:String(q.body.claim||""),name:{$exists:false}},{$set:{name,named_at:new Date()}});
 if(!r.matchedCount)return s.status(409).json({error:"Name already saved or request invalid."});
 s.json({ok:true,name})}));

/* ---------- admin ---------- */
app.post("/api/admin/login",lim(10,15*60000),wrap(async(q,s)=>{
 const r=await Admins.findOne({email:String(q.body.email||"").trim().toLowerCase()});
 const ok=r&&await bcrypt.compare(String(q.body.password||""),r.pass_hash);
 if(!ok)return s.status(401).json({error:"Wrong email or password"});
 s.json({token:jwt.sign({id:r.id,email:r.email},JWT_SECRET,{expiresIn:"12h"})})}));
const A=express.Router();
A.use((q,s,n)=>{try{q.admin=jwt.verify((q.headers.authorization||"").replace("Bearer ",""),JWT_SECRET);n()}catch(e){s.status(401).json({error:"Unauthorized"})}});
A.get("/stats",wrap(async(q,s)=>{
 const [spins,used,coupons,rewards,active]=await Promise.all([Spins.countDocuments(),Coupons.countDocuments({used:true}),Coupons.countDocuments(),Rewards.countDocuments({enabled:true}),isActive()]);
 s.json({spins,used,coupons,rewards,active})}));
A.get("/rewards",wrap(async(q,s)=>s.json(await Rewards.find({},noId).sort({id:1}).toArray())));
A.post("/rewards",wrap(async(q,s)=>{const r=await newReward();await Rewards.insertOne(r);delete r._id;s.json(r)}));
A.put("/rewards/:id",wrap(async(q,s)=>{
 const b=q.body,prob=Math.max(0,Math.min(100,Number(b.prob)||0)),stock=Math.max(0,parseInt(b.stock)||0);
 const r=await Rewards.findOneAndUpdate({id:parseInt(q.params.id)},{$set:{title:String(b.title||"Reward").slice(0,60),description:String(b.description||"").slice(0,200),prob,stock,enabled:!!b.enabled,main_text:String(b.main_text||"").slice(0,1000),sub_text:String(b.sub_text||"").slice(0,1000)}},{returnDocument:"after",projection:{_id:0}});
 if(!r)return s.status(404).json({error:"Not found"});s.json(r)}));
const esc_=t=>t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
const cFilter=q=>{const f={},st=String(q.status||"all"),t=norm(q.q),bt=String(q.batch||"").trim();
 if(st==="used")f.used=true;else if(st==="unused")f.used=false;
 if(t)f._id={$regex:esc_(t)};if(bt)f.batch=bt;return f};
A.get("/coupons",wrap(async(q,s)=>{
 const size=Math.max(10,Math.min(200,parseInt(q.query.size)||50)),f=cFilter(q.query);
 const [total,used,matched,batches]=await Promise.all([Coupons.countDocuments(),Coupons.countDocuments({used:true}),Coupons.countDocuments(f),Coupons.distinct("batch")]);
 const pages=Math.max(1,Math.ceil(matched/size)),page=Math.max(1,Math.min(pages,parseInt(q.query.page)||1));
 const list=await Coupons.find(f).sort({created_at:-1,_id:1}).skip((page-1)*size).limit(size).toArray();
 s.json({total,used,unused:total-used,matched,page,pages,size,batches:batches.filter(Boolean),list:list.map(c=>({code:c._id,used:c.used,used_at:c.used_at||null,created_at:c.created_at||null,batch:c.batch||"",uses:c.uses||0,max_uses:c.max_uses===undefined?1:c.max_uses}))})}));
const AL="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const addCodes=async(codes,batch,max=1)=>{
 if(!codes.length)return 0;
 try{return (await Coupons.insertMany(codes.map(c=>({_id:c,used:false,uses:0,max_uses:max,created_at:new Date(),batch:batch||""})),{ordered:false})).insertedCount}
 catch(e){if(e.code===11000||e.writeErrors)return e.result?.insertedCount??e.insertedCount??0;throw e}};
A.post("/coupons/generate",wrap(async(q,s)=>{
 const n=Math.max(1,Math.min(5000,parseInt(q.body.count)||0)),len=Math.max(4,Math.min(12,parseInt(q.body.length)||6));
 const prefix=norm(q.body.prefix===undefined?"FOND":q.body.prefix).slice(0,8),batch=String(q.body.batch||"").trim().slice(0,40)||new Date().toISOString().slice(0,16).replace("T"," ");
 const max=parseMax(q.body.mode,q.body.limit),made=[];let tries=0;
 while(made.length<n&&tries++<8){
  const set=new Set();while(set.size<n-made.length)set.add(prefix+Array.from({length:len},()=>AL[crypto.randomInt(AL.length)]).join(""));
  const arr=[...set],have=new Set((await Coupons.find({_id:{$in:arr}},{projection:{_id:1}}).toArray()).map(x=>x._id)),fresh=arr.filter(c=>!have.has(c));
  await addCodes(fresh,batch,max);made.push(...fresh)}
 s.json({codes:made,batch,max_uses:max})}));
A.post("/coupons/import",wrap(async(q,s)=>{
 const codes=[...new Set((Array.isArray(q.body.codes)?q.body.codes:[]).map(norm).filter(c=>c.length>=3))].slice(0,5000);
 if(!codes.length)return s.status(400).json({error:"No valid codes"});
 s.json({added:await addCodes(codes,String(q.body.batch||"imported").slice(0,40),parseMax(q.body.mode,q.body.limit)),submitted:codes.length})}));
A.delete("/coupons/unused",wrap(async(q,s)=>s.json({deleted:(await Coupons.deleteMany({uses:{$not:{$gt:0}},...(q.query.batch?{batch:String(q.query.batch)}:{})})).deletedCount})));
A.delete("/coupons/:code",wrap(async(q,s)=>{
 const r=await Coupons.deleteOne({_id:norm(q.params.code),uses:{$not:{$gt:0}}});
 if(!r.deletedCount)return s.status(409).json({error:"Coupon not found, or already used (used coupons cannot be deleted)"});s.json({ok:true})}));
A.put("/coupons/limit",wrap(async(q,s)=>{
 const max=parseMax(q.body.mode,q.body.limit),f={};if(q.body.batch)f.batch=String(q.body.batch);if(Array.isArray(q.body.codes)&&q.body.codes.length)f._id={$in:q.body.codes.map(norm)};
 if(!Object.keys(f).length)return s.status(400).json({error:"Choose a batch or codes"});
 const r=await Coupons.updateMany(f,[{$set:{max_uses:max}},{$set:{used:USED_EXPR}}]);s.json({updated:r.modifiedCount,max_uses:max})}));
A.get("/coupons.csv",wrap(async(q,s)=>{
 const r=await Coupons.find(cFilter(q.query)).sort({created_at:-1,_id:1}).toArray();
 s.type("text/csv").send("Code,Status,Uses,Max uses,Used at,Created,Batch\n"+r.map(c=>[c._id,c.used?"Used":"Available",c.uses||0,c.max_uses===0?"Unlimited":(c.max_uses===undefined?1:c.max_uses),c.used_at?c.used_at.toISOString():"",c.created_at?c.created_at.toISOString():"",c.batch||""].map(cs).join(",")).join("\n"))}));
A.get("/users",wrap(async(q,s)=>s.json(await Spins.find({},{projection:{_id:0,phone:1,name:1,code:1,reward_title:1,created_at:1}}).sort({created_at:-1}).limit(2000).toArray())));
A.delete("/users/:phone",wrap(async(q,s)=>{
 const sp=await Spins.findOneAndDelete({phone:String(q.params.phone)});
 if(!sp)return s.status(404).json({error:"Not found"});
 await Coupons.updateOne({_id:sp.code},[{$set:{uses:{$max:[0,{$subtract:["$uses",1]}]}}},{$set:{used:USED_EXPR}}]);
 await Rewards.updateOne({id:sp.reward_id},{$inc:{stock:1}});
 s.json({ok:true})}));
const cs=v=>{v=String(v??"");if(/^[=+\-@\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
A.get("/users.csv",wrap(async(q,s)=>{
 const r=await Spins.find({}).sort({created_at:-1}).toArray();
 s.type("text/csv").send("Name,Phone,Coupon,Reward,Time\n"+r.map(x=>[x.name||"",x.phone,x.code,x.reward_title,x.created_at.toISOString()].map(cs).join(",")).join("\n"))}));
A.get("/settings",wrap(async(q,s)=>s.json({active:await isActive()})));
A.put("/settings",wrap(async(q,s)=>{await Settings.updateOne({_id:"active"},{$set:{value:q.body.active?"true":"false"}},{upsert:true});s.json({ok:true})}));
A.get("/admins",wrap(async(q,s)=>s.json(await Admins.find({},{projection:{_id:0,id:1,email:1}}).sort({id:1}).toArray())));
A.post("/admins",wrap(async(q,s)=>{
 const e=String(q.body.email||"").trim().toLowerCase(),p=String(q.body.password||"");
 if(!/^\S+@\S+\.\S+$/.test(e)||p.length<8)return s.status(400).json({error:"Valid email and password (8+ characters) required"});
 try{await Admins.insertOne({id:await nextId("admins"),email:e,pass_hash:await bcrypt.hash(p,12),created_at:new Date()});s.json({ok:true})}
 catch(x){if(x.code===11000)return s.status(409).json({error:"Admin already exists"});throw x}}));
app.use("/api/admin",A);
app.get(["/admin","/admin/"],(q,s)=>s.redirect("/#admin"));
app.use(express.static(require("path").join(__dirname,"..","frontend")));
app.use((e,q,s,n)=>{console.error(e);s.status(500).json({error:"Server error"})});
init().then(()=>app.listen(PORT,()=>console.log("Fondly API on "+PORT))).catch(e=>{console.error(e);process.exit(1)});
// deploy 2026-12-19T14:37Z: frontend polish release
