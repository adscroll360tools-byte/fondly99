var API=(window.FONDLY_API||"").replace(/\/+$/,""),$=function(i){return document.getElementById(i)},app=$("app"),TK=null;
var S={step:1,code:"",phone:"",res:null,err:"",wheel:[],active:true,tab:"dash"};
try{TK=sessionStorage.getItem("ftk")}catch(e){}
try{var qc=new URLSearchParams(location.search).get("code");if(qc)S.code=qc.toUpperCase().slice(0,24)}catch(e){}
var LOGO='<div style="text-align:center;padding:8px 0 14px"><img class="logo" src="assets/logo.png" alt="Fondly"><div class="m" style="margin-top:6px">Spin & Win · Scan, spin, enjoy!</div></div>';
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function api(p,o){o=o||{};var h={"Content-Type":"application/json"};if(TK&&p.indexOf("/admin/")===0)h.Authorization="Bearer "+TK;
 return fetch(API+"/api"+p,{method:o.method||"GET",headers:h,body:o.body?JSON.stringify(o.body):undefined}).then(function(r){
  return r.json().catch(function(){return{}}).then(function(j){if(!r.ok){var e=new Error(j.error||"Something went wrong");e.status=r.status;e.field=j.field;throw e}return j})},
  function(){throw new Error("Could not reach the server. Please try again.")})}
window.addEventListener("hashchange",route);
function route(){if(location.hash==="#admin")admin();else boot()}
function boot(){app.innerHTML=LOGO+'<div class="card m">Loading… (the first load may take a few seconds)</div>';
 api("/config").then(function(c){S.active=c.active;S.wheel=c.wheel;S.err=""}).catch(function(e){S.err=e.message}).then(user)}

/* ---------- customer ---------- */
function user(){var h=LOGO;app.className=S.still?"w still":"w";
 if(S.active&&S.step<4)h+='<div class="steps">'+[1,2,3].map(function(n){return'<i class="'+(S.step===n?"on":S.step>n?"done":"")+'"></i>'}).join("")+'</div>';
 if(!S.active){app.innerHTML=h+'<div class="card">This campaign is not available right now.</div>';return}
 if(S.step===1)h+='<div class="card"><h2>1. Coupon code</h2><input id="cd" class="caps" oninput="this.value=this.value.toUpperCase()" autofocus autocapitalize="characters" autocomplete="off" placeholder="Coupon code" value="'+esc(S.code)+'"><div class="err">'+esc(S.err)+'</div><button class="f" id="bt" onclick="s1()">Continue</button></div>';
 if(S.step===2)h+='<div class="card"><h2>2. Phone number</h2><input id="ph" type="tel" inputmode="numeric" maxlength="10" placeholder="10 digit mobile number" value="'+esc(S.phone)+'"><div class="err">'+esc(S.err)+'</div><button class="f" id="bt" onclick="s2()">Go to Spin</button></div>';
 if(S.step===3)h+='<div class="card"><h2>3. Spin the wheel!</h2><div class="wh" id="wh"><div class="ptr"></div><canvas id="cv" width="600" height="600"></canvas><div class="hub"></div></div><div class="err">'+esc(S.err)+'</div><button class="f" id="sp" onclick="spin()">SPIN</button></div>';
 if(S.step===4){var r=S.res,soft=/better luck|try again|no prize/i.test(r.title);h+='<div class="card win'+(soft?' soft':'')+'"><div class="rays"></div><div class="ico">'+(soft?"🍀":/500|mega|grand|jackpot/i.test(r.title)?"🏆":"🎉")+'</div><div class="m" style="margin-top:8px">'+(soft?"Almost there!":"Congratulations! You won")+'</div><div class="big">'+esc(r.title)+'</div><p>'+esc(r.main)+'</p><p class="m">'+esc(r.sub)+'</p></div>'+(S.named?'<div class="card win"><h2>Thank you, '+esc(S.named)+'!</h2><p class="m">Show this screen at the store to claim your reward.</p></div>':'<div class="card"><h2>Enter your name</h2><p class="m">So we can give your reward to the right person.</p><input id="nm" maxlength="60" autocomplete="name" placeholder="Your full name"><div class="err">'+esc(S.err)+'</div><button class="f" id="bt" onclick="saveName()">Save name</button></div>')}
 app.innerHTML=h+'<p class="m" style="text-align:center">Fondly by Foova Foods</p>';
 if(S.step===3)drawWheel($("cv"),S.wheel)}
function drawWheel(cv,rs){var x=cv.getContext("2d"),n=rs.length||1,a=2*Math.PI/n,C=300,cols=["#592a83","#4b8f2e","#231f20","#0a6535","#7a4aa8","#c98a12"];
 x.clearRect(0,0,600,600);
 for(var i=0;i<rs.length;i++){x.beginPath();x.moveTo(C,C);x.arc(C,C,290,i*a,(i+1)*a);x.fillStyle=cols[i%cols.length];x.fill();
  x.save();x.translate(C,C);x.rotate(i*a+a/2);x.fillStyle="#fff";x.font="bold 30px sans-serif";x.textAlign="right";x.fillText(rs[i].slice(0,14),270,10);x.restore()}
 x.beginPath();x.arc(C,C,30,0,7);x.fillStyle="#fff";x.fill()}
function s1(){S.code=$("cd").value.trim().toUpperCase();$("bt").disabled=true;
 api("/check",{method:"POST",body:{code:S.code}}).then(function(){S.err="";S.step=2}).catch(function(e){S.err=e.message}).then(user)}
function s2(){var p=$("ph").value.replace(/\D/g,"");S.phone=p;
 if(!/^[6-9]\d{9}$/.test(p)){S.err="Please enter a valid 10-digit number.";return user()}
 $("bt").disabled=true;
 api("/check",{method:"POST",body:{code:S.code,phone:p}}).then(function(){S.err="";S.step=3}).catch(function(e){S.err=e.message;if(e.field==="code")S.step=1}).then(user)}
function saveName(){var n=$("nm").value.trim();if(n.length<2){S.err="Please enter your name (at least 2 letters).";return user()}$("bt").disabled=true;
 api("/spin/name",{method:"POST",body:{code:S.code,claim:S.claim,name:n}}).then(function(r){S.err="";S.named=r.name}).catch(function(e){S.err=e.message}).then(function(){S.still=true;user()})}
function spin(){$("sp").disabled=true;$("wh").className="wh go";
 api("/spin",{method:"POST",body:{code:S.code,phone:S.phone}}).then(function(r){
  S.err="";S.wheel=r.wheel;var cv=$("cv");drawWheel(cv,r.wheel);
  var a=360/r.wheel.length,cen=(r.index+.5)*a,R=360*6+(((270-cen)%360)+360)%360+(Math.random()-.5)*a*.6;
  requestAnimationFrame(function(){cv.style.transform="rotate("+R+"deg)"});
  setTimeout(function(){S.still=false;S.res=r.reward;S.claim=r.claim;S.named=r.named||"";S.step=4;user();var soft=/better luck|try again|no prize/i.test(r.reward.title);if(!soft)confetti(/500|mega|grand|jackpot/i.test(r.reward.title))},5400)
 }).catch(function(e){S.err=e.message;S.step=e.field==="code"?1:e.field==="phone"?2:3;user()})}
function confetti(big){if(window.matchMedia&&matchMedia("(prefers-reduced-motion:reduce)").matches)return;var c=document.createElement("canvas");c.className="cf";document.body.appendChild(c);var x=c.getContext("2d"),W=c.width=innerWidth,H=c.height=innerHeight,cols=["#592a83","#c98a12","#4b8f2e","#e7c76a","#c0282d","#7a4aa8","#ffffff"],P=[],n=big?320:180,t0=Date.now();
 for(var k=0;k<n;k++){var side=k%3,a=(side===0?-Math.PI/2:side===1?-Math.PI/3:-2*Math.PI/3)+(Math.random()-.5)*1.1,v=(big?16:13)*(.5+Math.random());P.push({x:side===0?W/2:side===1?0:W,y:side===0?H*.45:H*.8,vx:Math.cos(a)*v,vy:Math.sin(a)*v,w:6+Math.random()*7,h:4+Math.random()*6,r:Math.random()*6,vr:(Math.random()-.5)*.4,c:cols[k%cols.length],round:Math.random()<.3})}
 (function f(){x.clearRect(0,0,W,H);var live=0;P.forEach(function(p){p.vy+=.32;p.vx*=.992;p.x+=p.vx;p.y+=p.vy;p.r+=p.vr;if(p.y<H+20){live++;x.save();x.translate(p.x,p.y);x.rotate(p.r);x.fillStyle=p.c;x.globalAlpha=Math.max(0,1-(Date.now()-t0)/5200);if(p.round){x.beginPath();x.arc(0,0,p.w/2,0,7);x.fill()}else x.fillRect(-p.w/2,-p.h/2,p.w,p.h);x.restore()}});
  if(live&&Date.now()-t0<5200)requestAnimationFrame(f);else c.remove()})()}

/* ---------- admin ---------- */
function loginView(){app.innerHTML=LOGO+'<div class="card"><h2>Admin Login</h2><label>Email</label><input id="em" type="email" autocomplete="username"><label>Password</label><input id="pw" type="password" autocomplete="current-password"><div class="err">'+esc(S.err)+'</div><button class="f" onclick="login()">Login</button></div><p class="m" style="text-align:center"><a href="#">← Back</a></p>'}
function login(){api("/admin/login",{method:"POST",body:{email:$("em").value.trim(),password:$("pw").value}}).then(function(r){TK=r.token;try{sessionStorage.setItem("ftk",TK)}catch(e){}S.err="";admin()}).catch(function(e){S.err=e.message;loginView()})}
function logout(){TK=null;try{sessionStorage.removeItem("ftk")}catch(e){}loginView()}
function admin(){if(!TK)return loginView();
 var T=[["dash","Dashboard"],["rw","Rewards"],["cp","Coupons"],["us","Users"],["st","Settings"]];
 app.innerHTML=LOGO+'<div class="row"><h2 style="margin:0">Admin</h2><button class="s sm" style="flex:0" onclick="logout()">Logout</button></div><div class="tabs" style="margin-top:10px">'+T.map(function(t){return'<button class="'+(S.tab===t[0]?"a":"")+'" onclick="tab(\''+t[0]+'\')">'+t[1]+'</button>'}).join("")+'</div><div class="err" id="msg"></div><div id="pn"><div class="card m">Loading…</div></div><p class="m" style="text-align:center"><a href="#">← User page</a></p>';
 load()}
function tab(t){S.tab=t;admin()}
function msg(t){var m=$("msg");if(m)m.textContent=t||""}
function fail(e){if(e.status===401)return logout();msg(e.message)}
function pn(h){$("pn").innerHTML=h}
function dl(blob,name){var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click()}
function dt(x){return x?new Date(x).toLocaleString():""}
function load(){var t=S.tab;
 if(t==="dash")api("/admin/stats").then(function(s){pn('<div class="card st"><div><b>'+s.spins+'</b><span class="m">Total spins</span></div><div><b>'+s.used+'/'+s.coupons+'</b><span class="m">Coupons used</span></div><div><b>'+s.rewards+'</b><span class="m">Active rewards</span></div></div><div class="card"><span class="m">Spin status: </span><b>'+(s.active?"Active":"Paused")+'</b></div>')}).catch(fail);
 if(t==="rw")api("/admin/rewards").then(function(rs){pn(rs.map(function(r){var i=r.id;return'<div class="card"><h2>'+esc(r.title)+'</h2><label>Title</label><input id="t'+i+'" value="'+esc(r.title)+'"><label>Short description</label><input id="d'+i+'" value="'+esc(r.description)+'"><div class="row"><div><label>Possibility %</label><input id="p'+i+'" type="number" step="0.01" value="'+r.prob+'"></div><div><label>Stock</label><input id="k'+i+'" type="number" value="'+r.stock+'"></div></div><label>Main reward text</label><textarea id="m'+i+'" rows="2">'+esc(r.main_text)+'</textarea><label>Sub text / fine print</label><textarea id="u'+i+'" rows="2">'+esc(r.sub_text)+'</textarea><label><input type="checkbox" id="o'+i+'" '+(r.enabled?"checked":"")+' style="width:auto"> Enabled</label><br><br><button class="f" onclick="saveR('+i+')">Save reward</button></div>'}).join("")+'<button class="s f" onclick="addR()">+ Add reward</button>')}).catch(fail);
 if(t==="cp")cpLoad();
 if(t==="us")api("/admin/users").then(function(u){pn('<div class="card"><button class="sm" onclick="csv()">Download CSV (all)</button></div><div class="card tw"><table><tr><th>Name</th><th>Phone</th><th>Code</th><th>Reward</th><th>Time</th><th></th></tr>'+u.map(function(x){return'<tr><td>'+esc(x.name)+'</td><td>'+esc(x.phone)+'</td><td>'+esc(x.code)+'</td><td>'+esc(x.reward_title)+'</td><td>'+dt(x.created_at)+'</td><td><button class="sm s" onclick="delU(\''+esc(x.phone)+'\')">Delete</button></td></tr>'}).join("")+'</table></div>')}).catch(fail);
 if(t==="st")Promise.all([api("/admin/settings"),api("/admin/admins")]).then(function(v){pn('<div class="card"><h2>Spin status</h2><p>Currently: <b>'+(v[0].active?"Active":"Paused")+'</b></p><button onclick="tog('+(!v[0].active)+')">'+(v[0].active?"Pause spin":"Activate spin")+'</button></div><div class="card"><h2>Admins</h2><p class="m">'+v[1].map(function(a){return esc(a.email)}).join("<br>")+'</p><label>New admin email</label><input id="ae" type="email"><label>Password (8+ characters)</label><input id="ap" type="password" autocomplete="new-password"><button class="f" onclick="addA()">Add admin</button></div>')}).catch(fail)}
var CP={status:"all",q:"",page:1,batch:""};
function qs(){return"status="+CP.status+"&q="+encodeURIComponent(CP.q)+"&batch="+encodeURIComponent(CP.batch)}
function cpLoad(){api("/admin/coupons?"+qs()+"&page="+CP.page+"&size=50").then(function(r){CP.page=r.page;
 var o=function(v,l){return'<option value="'+v+'"'+(CP.status===v?" selected":"")+'>'+l+'</option>'};
 var bo='<option value="">All batches</option>'+r.batches.map(function(b){return'<option value="'+esc(b)+'"'+(CP.batch===b?" selected":"")+'>'+esc(b)+'</option>'}).join("");
 pn('<div class="card st"><div><b>'+r.total+'</b><span class="m">Total</span></div><div><b>'+r.used+'</b><span class="m">Used</span></div><div><b>'+r.unused+'</b><span class="m">Available</span></div></div>'+
 '<div class="card"><h2>Generate coupons</h2><div class="row"><div><label>How many (max 5000)</label><input id="gn" type="number" min="1" max="5000" value="5000"></div><div><label>Prefix</label><input id="gp" class="caps" oninput="this.value=this.value.toUpperCase()" value="FOND" maxlength="8"></div></div><div class="row"><div><label>Users per coupon</label><select id="gm"><option value="single">Single use (1 user)</option><option value="limited">Limited (set number)</option><option value="unlimited">Unlimited</option></select></div><div><label>Limit (if Limited)</label><input id="gx" type="number" min="1" value="10"></div></div><div class="row"><div><label>Random length (4-12)</label><input id="gl" type="number" min="4" max="12" value="6"></div><div><label>Batch name (optional)</label><input id="gb" placeholder="e.g. Diwali-1"></div></div><button class="f" onclick="gen()">Generate &amp; download</button><p class="m">Codes are unique and saved instantly. A .txt file downloads for printing / QR.</p></div>'+
 '<div class="card"><h2>Import your own codes</h2><div class="row"><select id="im_m"><option value="single">Single use</option><option value="limited">Limited</option><option value="unlimited">Unlimited</option></select><input id="im_x" type="number" min="1" value="10" title="Limit"></div><textarea id="im" class="caps" oninput="this.value=this.value.toUpperCase()" rows="3" placeholder="One code per line"></textarea><button class="s f" onclick="imp()">Import</button></div>'+
 '<div class="card"><h2>Search &amp; filter</h2><input id="sq" class="caps" oninput="this.value=this.value.toUpperCase()" placeholder="Search code" value="'+esc(CP.q)+'" onkeydown="if(event.key===\'Enter\')cpF()"><div class="row"><select id="ss" onchange="cpF()">'+o("all","All")+o("unused","Available")+o("used","Used")+'</select><select id="sb" onchange="cpF()">'+bo+'</select></div><div class="row"><button class="sm" onclick="cpF()">Search</button><button class="sm s" onclick="cpX()">Export CSV (filtered)</button></div><button class="sm s" style="margin-top:8px" onclick="cpDU()">Delete all available (unused) coupons'+(CP.batch?" in this batch":"")+'</button></div>'+
 '<div class="card"><button class="sm s" style="margin-bottom:8px" onclick="cpL()">Change users limit for selected batch</button><br><span class="m">Showing '+r.list.length+' of '+r.matched+' matching - page '+r.page+'/'+r.pages+'</span><div class="row" style="margin-top:8px"><button class="sm" '+(r.page<=1?"disabled":"")+' onclick="cpP(-1)">Prev</button><button class="sm" '+(r.page>=r.pages?"disabled":"")+' onclick="cpP(1)">Next</button></div></div>'+
 '<div class="card tw"><table><tr><th>Code</th><th>Status</th><th>Uses</th><th>Used at</th><th>Batch</th><th></th></tr>'+r.list.map(function(c){return'<tr><td>'+esc(c.code)+'</td><td>'+(c.used?"Used":"Available")+'</td><td>'+c.uses+' / '+(c.max_uses===0?"∞":c.max_uses)+'</td><td>'+dt(c.used_at)+'</td><td>'+esc(c.batch)+'</td><td>'+(c.uses>0?"":'<button class="sm s" onclick="cpD(\''+esc(c.code)+'\')">Delete</button>')+'</td></tr>'}).join("")+'</table></div>')}).catch(fail)}
function cpL(){if(!CP.batch)return msg("Pick a batch in the filter first");var m=prompt("Users per coupon for batch '"+CP.batch+"'?\nType: single, unlimited, or a number (e.g. 10)","single");if(!m)return;m=m.trim().toLowerCase();var b={batch:CP.batch,mode:m==="single"||m==="1"?"single":m==="unlimited"||m==="0"?"unlimited":"limited",limit:parseInt(m)||1};api("/admin/coupons/limit",{method:"PUT",body:b}).then(function(r){msg(r.updated+" coupons updated");cpLoad()}).catch(fail)}
function cpF(){CP.q=$("sq").value.trim();CP.status=$("ss").value;CP.batch=$("sb").value;CP.page=1;cpLoad()}
function cpP(d){CP.page+=d;cpLoad()}
function cpD(c){if(confirm("Delete coupon "+c+"?"))api("/admin/coupons/"+encodeURIComponent(c),{method:"DELETE"}).then(function(){msg("Deleted");cpLoad()}).catch(fail)}
function cpDU(){if(confirm("Delete ALL available (unused) coupons"+(CP.batch?" in batch "+CP.batch:"")+"? Used coupons are kept. This cannot be undone."))api("/admin/coupons/unused?batch="+encodeURIComponent(CP.batch),{method:"DELETE"}).then(function(r){msg(r.deleted+" coupons deleted");cpLoad()}).catch(fail)}
function cpX(){fetch(API+"/api/admin/coupons.csv?"+qs(),{headers:{Authorization:"Bearer "+TK}}).then(function(r){if(!r.ok)throw 0;return r.blob()}).then(function(b){dl(b,"fondly-coupons.csv")}).catch(function(){msg("Download failed")})}
function delU(p){if(confirm("Delete the spin for "+p+"? The coupon use and reward stock are restored, and this number can spin again."))api("/admin/users/"+encodeURIComponent(p),{method:"DELETE"}).then(function(){msg("Deleted");load()}).catch(fail)}
function saveR(i){api("/admin/rewards/"+i,{method:"PUT",body:{title:$("t"+i).value,description:$("d"+i).value,prob:$("p"+i).value,stock:$("k"+i).value,main_text:$("m"+i).value,sub_text:$("u"+i).value,enabled:$("o"+i).checked}}).then(function(){load();msg("Saved ✓")}).catch(fail)}
function addR(){api("/admin/rewards",{method:"POST",body:{}}).then(load).catch(fail)}
function gen(){var n=parseInt($("gn").value)||0;if(n<1||n>5000)return msg("Enter a number from 1 to 5000");msg("Generating...");api("/admin/coupons/generate",{method:"POST",body:{count:n,prefix:$("gp").value,length:$("gl").value,batch:$("gb").value,mode:$("gm").value,limit:$("gx").value}}).then(function(r){dl(new Blob([r.codes.join("\n")],{type:"text/plain"}),"coupons-"+r.codes.length+".txt");CP.batch="";CP.page=1;cpLoad();msg(r.codes.length+" coupons generated ✓")}).catch(fail)}
function imp(){api("/admin/coupons/import",{method:"POST",body:{codes:$("im").value.split(/\s+/),mode:$("im_m").value,limit:$("im_x").value}}).then(function(r){cpLoad();msg(r.added+" of "+r.submitted+" codes added (duplicates skipped)")}).catch(fail)}
function csv(){fetch(API+"/api/admin/users.csv",{headers:{Authorization:"Bearer "+TK}}).then(function(r){if(!r.ok)throw 0;return r.blob()}).then(function(b){dl(b,"fondly-users.csv")}).catch(function(){msg("Download failed")})}
function tog(v){api("/admin/settings",{method:"PUT",body:{active:v}}).then(load).catch(fail)}
function addA(){api("/admin/admins",{method:"POST",body:{email:$("ae").value,password:$("ap").value}}).then(function(){load();msg("Admin added ✓")}).catch(fail)}
route();
