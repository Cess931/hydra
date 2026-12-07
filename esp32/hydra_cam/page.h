// HydroSense camera page served at http://<camera-ip>/
#pragma once

const char PAGE_HTML[] = R"HTML(<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>HydroSense Camera</title>
<style>
:root{--forest:#1f3324;--leaf:#7cb342;--leafd:#4f7f25;--cream:#f6f4ec;--sage:#c9d6b5;--line:#e4e0d3}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:var(--cream);color:var(--forest)}
header{background:var(--forest);color:#fff;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:14px 22px}
header .brand{font-weight:700;font-size:18px}header .brand b{color:#a8d46f}header .brand small{display:block;font-size:10px;letter-spacing:.18em;color:var(--sage);font-weight:400}
header .l{font-size:13px;color:var(--sage)}header .r{justify-self:end;font-size:13px;display:flex;align-items:center;gap:8px}
.dot{width:8px;height:8px;border-radius:50%;background:#a8d46f;box-shadow:0 0 0 4px #a8d46f33}
main{max-width:1100px;margin:0 auto;padding:22px;display:grid;gap:18px;grid-template-columns:1fr 300px}
@media(max-width:820px){main{grid-template-columns:1fr}}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;box-shadow:0 1px 2px #0000000a}
.view{position:relative;overflow:hidden;background:#111;aspect-ratio:4/3;display:flex;align-items:center;justify-content:center}
.view img{width:100%;height:100%;object-fit:contain}
.tag{position:absolute;top:12px;left:12px;background:#000a;color:#fff;font:11px monospace;padding:4px 8px;border-radius:6px}
.live{position:absolute;top:12px;right:12px;background:#dc2626;color:#fff;font-size:10px;font-weight:700;padding:3px 7px;border-radius:5px}
.off{color:#bbb;font-size:14px}
.bar{display:flex;gap:10px;padding:12px;flex-wrap:wrap}
button{font:inherit;font-size:14px;font-weight:600;border-radius:10px;padding:10px 14px;cursor:pointer;border:1px solid var(--line);background:#fff;color:var(--forest)}
button.p{background:var(--leaf);border-color:var(--leaf);color:#fff}button:hover{filter:brightness(.96)}
h3{margin:0;padding:14px 16px;font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:var(--leafd);border-bottom:1px solid var(--line)}
.row{padding:12px 16px;border-bottom:1px solid #f1efe7;display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:14px}
.row:last-child{border:0}.row span{color:#6b7a5e}
input[type=range]{width:140px;accent-color:var(--leaf)}select{font:inherit;padding:6px;border-radius:8px;border:1px solid var(--line)}
.sw{width:42px;height:24px;accent-color:var(--leaf)}
.side{display:flex;flex-direction:column;gap:18px}
.ok{color:var(--leafd);font-weight:600}.bad{color:#dc2626;font-weight:600}
</style></head><body>
<header>
  <div class="l" id="date"></div>
  <div class="brand">Hydro<b>Sense</b><small>SMART HYDROPONICS</small></div>
  <div class="r"><span class="dot"></span><span id="time"></span></div>
</header>
<main>
  <section class="card">
    <div class="view" id="view">
      <img id="img" alt="Live plant camera">
      <div class="tag">CAM 01 · ESP32-CAM</div>
      <div class="live" id="live">LIVE</div>
    </div>
    <div class="bar">
      <button class="p" id="toggle">Pause</button>
      <button id="snap">Save photo</button>
      <button id="full">Full screen</button>
    </div>
  </section>
  <div class="side">
    <section class="card">
      <h3>Picture</h3>
      <div class="row"><span>Size</span><select id="framesize">
        <option value="13">UXGA 1600x1200</option><option value="9">SVGA 800x600</option>
        <option value="8">VGA 640x480</option><option value="5">QVGA 320x240</option></select></div>
      <div class="row"><span>Quality</span><input type="range" id="quality" min="10" max="40"></div>
      <div class="row"><span>Brightness</span><input type="range" id="brightness" min="-2" max="2"></div>
      <div class="row"><span>Contrast</span><input type="range" id="contrast" min="-2" max="2"></div>
      <div class="row"><span>Colour</span><input type="range" id="saturation" min="-2" max="2"></div>
      <div class="row"><span>Mirror</span><input type="checkbox" class="sw" id="hmirror"></div>
      <div class="row"><span>Flip</span><input type="checkbox" class="sw" id="vflip"></div>
      <div class="row"><span>Flash light</span><input type="range" id="flash" min="0" max="255"></div>
    </section>
    <section class="card">
      <h3>Status</h3>
      <div class="row"><span>System</span><b id="sys">-</b></div>
      <div class="row"><span>Website upload</span><b id="up">-</b></div>
      <div class="row"><span>Wi-Fi signal</span><b id="rssi">-</b></div>
      <div class="row"><span>Address</span><b id="ip">-</b></div>
    </section>
  </div>
</main>
<script>
const $=id=>document.getElementById(id);
const streamUrl=location.protocol+'//'+location.hostname+':81/stream';
let playing=false;
function play(){ $('img').src=streamUrl+'?t='+Date.now(); playing=true; $('toggle').textContent='Pause'; $('live').style.display=''; }
function pause(){ $('img').src='/capture?t='+Date.now(); playing=false; $('toggle').textContent='Play'; $('live').style.display='none'; }
$('toggle').onclick=()=>playing?pause():play();
$('snap').onclick=()=>{const a=document.createElement('a');a.href='/capture?t='+Date.now();a.download='hydrasense-'+Date.now()+'.jpg';a.click();};
$('full').onclick=()=>$('view').requestFullscreen&&$('view').requestFullscreen();
$('img').onerror=()=>{ if(playing) setTimeout(play,2000); };
function clock(){const d=new Date();$('date').textContent=d.toLocaleDateString([], {weekday:'short',month:'short',day:'numeric',year:'numeric'});$('time').textContent=d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});}
setInterval(clock,1000);clock();
function set(v,val){fetch('/control?var='+v+'&val='+val);}
['framesize','quality','brightness','contrast','saturation','flash'].forEach(id=>$(id).onchange=e=>set(id,e.target.value));
['hmirror','vflip'].forEach(id=>$(id).onchange=e=>set(id,e.target.checked?1:0));
let first=true;
async function status(){
  try{
    const s=await (await fetch('/status')).json();
    if(first){['framesize','quality','brightness','contrast','saturation','flash'].forEach(k=>$(k).value=s[k]);$('hmirror').checked=!!s.hmirror;$('vflip').checked=!!s.vflip;first=false;}
    $('sys').textContent=s.system; $('ip').textContent=s.ip;
    $('rssi').textContent=s.rssi>-60?'Strong':s.rssi>-75?'Good':'Weak';
    const up=$('up');
    if(!s.uploading){up.textContent='Off (no key)';up.className='bad';}
    else if(s.uploadCode===200&&s.lastUpload<10){up.textContent='Working';up.className='ok';}
    else{up.textContent='Failing ('+s.uploadCode+')';up.className='bad';}
  }catch(e){}
}
setInterval(status,3000);status();
play();
</script>
</body></html>
)HTML";
