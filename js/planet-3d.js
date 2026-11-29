import { supabase } from './supabase.js';
import { compat, PLANETS } from './soul.js';
import { createAvatarSvg, createAvatarForProfile } from './avatar-data.js';
import { initSoulConnections, createSoulLikeButton, sharedInterests } from './soul-connection.js';

const canvas = document.getElementById('connectPlanetCanvas');
if (canvas) {
  const ctx = canvas.getContext('2d');
  const wrap = document.getElementById('planet3dWrap');
  const layer = document.getElementById('planet3dAvatarLayer');
  const status = document.getElementById('planet3dStatus');
  const count = document.getElementById('planet3dCount');
  const radarText = document.getElementById('planet3dRadarText');
  const quizLink = document.getElementById('planet3dQuizLink');
  // Nút Soul Quiz: người đã đăng nhập nhưng chưa có hành tinh -> làm quiz; chưa đăng nhập -> đăng nhập trước.
  function updateQuizCta(){
    if(!quizLink)return;
    if(me?.planet){quizLink.hidden=true;return;}
    quizLink.hidden=false;
    if(user){quizLink.href='quiz.html';quizLink.textContent='✦ Làm Soul Quiz ngay ↗';}
    else{quizLink.href='login.html';quizLink.textContent='✦ Đăng nhập để làm Soul Quiz ↗';}
  }
  // Gợi ý lần đầu: chỉ hiện một lần, tự tắt sau khi người dùng chạm hành tinh hoặc sau 12 giây.
  function showFirstHint(){
    const el=document.getElementById('planet3dFirstHint');if(!el)return;
    const KEY='connect_planet_hint_seen';
    try{if(localStorage.getItem(KEY))return;}catch(e){}
    const close=()=>{el.hidden=true;try{localStorage.setItem(KEY,'1');}catch(e){}};
    el.hidden=false;
    document.getElementById('planet3dFirstHintClose')?.addEventListener('click',close);
    layer.addEventListener('click',close,{once:true});
    setTimeout(close,12000);
  }
  const card = document.getElementById('planet3dMemberCard');
  const cardAvatar = document.getElementById('planet3dCardAvatar');
  const cardName = document.getElementById('planet3dCardName');
  const cardScore = document.getElementById('planet3dCardScore');
  const cardTags = document.getElementById('planet3dCardTags');
  const cardActions = document.getElementById('planet3dCardActions');
  let w=0,h=0,dpr=1,rotY=.25,rotX=-.12,zoom=1,drag=null,points=[],me=null,user=null,raf=0,selected=null,scanTimer=0,autoRotate=!reducedMotion(),searchTerm='',interestFilter='',playerNode=null,playerLat=.12,playerLon=.25;
  const remotePlayers=new Map();
  let proximityNotice=null,nearbyMemberId=null,proximityRefreshAt=0;
  let planetDmChannel=null,planetDmPeer=null,planetDmIds=new Set(),planetChatPanel=null,planetChatMessages=null,planetChatForm=null,planetChatInput=null,planetChatStatus=null;
  let planetChannel=null,presenceHeartbeat=null,presenceWriteTimer=null,presenceWriteBusy=false,presenceWritePending=false;
  function reducedMotion(){return matchMedia('(prefers-reduced-motion: reduce)').matches;}
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const searchInput=document.getElementById('planet3dSearch');
  const interestSelect=document.getElementById('planet3dInterestFilter');
  const filterCount=document.getElementById('planet3dFilterCount');
  let profileOffset=0, hasMoreProfiles=false, loadingMoreProfiles=false;
  const profilePageSize=60;
  const loadMoreButton=document.createElement('button');
  loadMoreButton.type='button';loadMoreButton.className='planet3d-utility-btn planet3d-load-more';
  loadMoreButton.textContent='Tải thêm hồ sơ';loadMoreButton.hidden=true;
  loadMoreButton.setAttribute('aria-label','Tải thêm hồ sơ công khai trên Tinh cầu');
  filterCount?.parentElement?.appendChild(loadMoreButton);
  const rotateToggle=document.getElementById('planet3dRotateToggle');
  if(reduced&&rotateToggle){rotateToggle.textContent='▶ Tiếp tục xoay';rotateToggle.setAttribute('aria-pressed','false');}
  const palette=['#9d7bff','#51d9ff','#ff83d0','#ffc46b'];
  // SVG overlay giữ các đường liên kết nhìn thấy được cả khi WebGL thay Canvas 2D.
  const connectionSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  connectionSvg.classList.add('planet3d-connection-lines');
  connectionSvg.setAttribute('aria-hidden','true');
  connectionSvg.setAttribute('preserveAspectRatio','none');
  wrap.insertBefore(connectionSvg,layer);
  const randSphere=n=>Array.from({length:n},(_,i)=>{const y=1-2*(i+.5)/n,r=Math.sqrt(1-y*y),a=Math.PI*(3-Math.sqrt(5))*i;return{x:Math.cos(a)*r,y,z:Math.sin(a)*r};});
  const stars=randSphere(220);
  const svgUrl=data=>{const svg=createAvatarSvg(data,'Avatar thành viên Connect');const raw=new XMLSerializer().serializeToString(svg);return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;};
  // Hồ sơ chưa có avatar_data vẫn được hiển thị bằng Avatar mặc định ổn định theo ID.
  const avatarForProfile = profile => createAvatarForProfile(profile);
  function resize(){const r=wrap.getBoundingClientRect();w=r.width;h=Math.max(320,Math.min(460,w*.62));dpr=Math.min(devicePixelRatio||1,2);canvas.width=w*dpr;canvas.height=h*dpr;canvas.style.height=h+'px';ctx.setTransform(dpr,0,0,dpr,0,0);}
  new ResizeObserver(resize).observe(wrap);resize();
  function project(p){let x=p.x*Math.cos(rotY)-p.z*Math.sin(rotY),z=p.x*Math.sin(rotY)+p.z*Math.cos(rotY),y=p.y*Math.cos(rotX)-z*Math.sin(rotX);z=p.y*Math.sin(rotX)+z*Math.cos(rotX);const R=Math.min(w*.37,h*.39)*zoom,k=R/(1.75-z*.38);return{x:w/2+x*k,y:h/2+y*k,z,R,k};}
  // ===== Hành tinh bay quanh tinh cầu: mỗi thành viên hiện TÊN + HÀNH TINH (thay cho avatar) =====
  const GLOBE_R=1.32,FOV_TAN=Math.tan(18*Math.PI/180); // trùng thông số camera trong planet-three.js
  const RING_ROLL=[-.42,.3,-.18,.5,-.32,.14,-.5,.38],RING_COLOR={aurora:'#62f0d0',terra:'#6fe08f',nova:'#ffa14d',luna:'#c3cffa',unknown:'#a99be0'};
  const PLANET_ORDER=['aurora','terra','nova','luna','unknown'],MAX_PER_RING=8,SVG_NS='http://www.w3.org/2000/svg';
  let camZ=5.6,orbitTime=0,lastTick=performance.now(),orbiters=[],ringDefs=[],orbitSvg=null,ringEls=[],maskRect=null,maskCircle=null,meEntry=null;
  const view={cy:1,sy:0,cx:1,sx:0},tmpPoint={x:0,y:0,z:0};
  const planetInfo=profile=>{const key=PLANETS[profile?.planet]?profile.planet:'unknown';const info=PLANETS[key]||{name:'Chưa khám phá',icon:'✦',desc:'Chưa làm Soul Quiz.'};return{key,name:info.name,icon:info.icon,desc:info.desc};};
  // Hành tinh chưa khám phá: mỗi thành viên một màu ổn định (theo ID) thay vì cùng một màu xám.
  const TINT_COUNT=8;
  const tintIndex=(profile,name)=>{const str=String(profile?.id||name||'x');let h=0;for(let i=0;i<str.length;i++)h=(h*31+str.charCodeAt(i))>>>0;return h%TINT_COUNT;};
  function createOrbitNode(profile,isMe){
    const info=planetInfo(profile),name=profile.display_name||(isMe?'Bạn':'Thành viên Connect');
    const node=document.createElement('button');node.type='button';node.className=`planet3d-orbit-node planet-${info.key}${info.key==='unknown'?' tint-'+tintIndex(profile,name):''}${isMe?' is-me':''}`;
    node.setAttribute('aria-label',isMe?`Hành tinh ${info.name} của bạn`:`Xem hồ sơ ${name} · hành tinh ${info.name}`);
    const orb=document.createElement('span');orb.className='p3-orb';orb.setAttribute('aria-hidden','true');
    const label=document.createElement('span');label.className='p3-label';
    const strong=document.createElement('strong');strong.className='p3-name';strong.textContent=isMe?`${name} (Bạn)`:name;
    const world=document.createElement('small');world.className='p3-world';world.textContent=`${info.icon} ${info.name}`;
    label.append(strong,world);
    const dot=document.createElement('i');dot.className='planet3d-presence-dot';dot.hidden=true;dot.title='Đang trực tuyến';
    node.append(orb,label,dot);return node;
  }
  function makeNodes(){
    layer.replaceChildren();
    meEntry=(user&&me)?{profile:me,isMe:true,score:null,filtered:false}:null;
    orbiters=[...(meEntry?[meEntry]:[]),...points];
    orbiters.forEach(p=>{
      const node=createOrbitNode(p.profile,Boolean(p.isMe));
      node.addEventListener('click',()=>selectMember(p));
      layer.appendChild(node);p.node=node;p.dot=node.querySelector('.planet3d-presence-dot');p.info=planetInfo(p.profile);
    });
    // Mỗi họ hành tinh có quỹ đạo riêng; họ đông người được tách thành nhiều vòng để không chen nhau.
    const groups=new Map(PLANET_ORDER.map(key=>[key,[]]));
    orbiters.forEach(p=>groups.get(p.info.key).push(p));
    ringDefs=[];
    groups.forEach((members,key)=>{
      for(let start=0;start<members.length;start+=MAX_PER_RING){
        const chunk=members.slice(start,start+MAX_PER_RING),r=ringDefs.length;
        const tilt=(.34+.05*(r%3))*(r%2?-1:1),roll=RING_ROLL[r%RING_ROLL.length];
        const ring={key,index:r,tilt,sinT:Math.sin(tilt),cosT:Math.cos(tilt),sinR:Math.sin(roll),cosR:Math.cos(roll),dir:r%3===2?-1:1,a:1.6,omega:0,members:chunk};
        ringDefs.push(ring);
        chunk.forEach((p,k)=>{p.ring=ring;p.phase=(k/chunk.length)*Math.PI*2+r*.9;});
      }
    });
    buildOrbitSvg();
  }
  function buildOrbitSvg(){
    orbitSvg?.remove();ringEls=[];
    orbitSvg=document.createElementNS(SVG_NS,'svg');orbitSvg.classList.add('planet3d-orbit-lines');orbitSvg.setAttribute('aria-hidden','true');orbitSvg.setAttribute('preserveAspectRatio','none');
    const defs=document.createElementNS(SVG_NS,'defs'),mask=document.createElementNS(SVG_NS,'mask');
    mask.id='p3GlobeMask';mask.setAttribute('maskUnits','userSpaceOnUse');
    maskRect=document.createElementNS(SVG_NS,'rect');maskRect.setAttribute('fill','#fff');maskRect.setAttribute('x','0');maskRect.setAttribute('y','0');
    maskCircle=document.createElementNS(SVG_NS,'circle');maskCircle.setAttribute('fill','#000');
    mask.append(maskRect,maskCircle);defs.appendChild(mask);
    const back=document.createElementNS(SVG_NS,'g');back.setAttribute('mask','url(#p3GlobeMask)');
    const front=document.createElementNS(SVG_NS,'g');
    ringDefs.forEach(ring=>{
      const color=RING_COLOR[ring.key]||RING_COLOR.unknown;
      const b=document.createElementNS(SVG_NS,'path');b.setAttribute('class','p3-ring-back');b.setAttribute('stroke',color);
      const f=document.createElementNS(SVG_NS,'path');f.setAttribute('class','p3-ring-front');f.setAttribute('stroke',color);
      back.appendChild(b);front.appendChild(f);ringEls.push({back:b,front:f});
    });
    orbitSvg.append(defs,back,front);wrap.insertBefore(orbitSvg,connectionSvg);
  }
  // Xoay theo đúng quy ước của planet-three.js: Ry rồi Rx.
  function orbitPoint(ring,theta,out){
    const c=Math.cos(theta)*ring.a,n=Math.sin(theta)*ring.a;
    let x=c,y=-n*ring.sinT,z=n*ring.cosT;
    const x2=x*ring.cosR-y*ring.sinR,y2=x*ring.sinR+y*ring.cosR;x=x2;y=y2;
    const x1=x*view.cy+z*view.sy,z1=-x*view.sy+z*view.cy;
    out.x=x1;out.y=y*view.cx-z1*view.sx;out.z=y*view.sx+z1*view.cx;return out;
  }
  // Điểm P có bị chính tinh cầu che khỏi camera không (giao tia–cầu).
  function hiddenByGlobe(P){
    const dx=P.x,dy=P.y,dz=P.z-camZ,a=dx*dx+dy*dy+dz*dz,b=2*camZ*dz,c=camZ*camZ-GLOBE_R*GLOBE_R,disc=b*b-4*a*c;
    if(disc<=0)return false;const t=(-b-Math.sqrt(disc))/(2*a);return t>0&&t<1;
  }
  function placeOrbiters(){
    const now=performance.now(),dt=Math.min(.05,(now-lastTick)/1000);lastTick=now;
    if(!reduced&&!document.hidden)orbitTime+=dt;
    if(!wrap.classList.contains('has-webgl'))camZ=5.6/zoom;
    view.cy=Math.cos(rotY);view.sy=Math.sin(rotY);view.cx=Math.cos(rotX);view.sx=Math.sin(rotX);
    const f=(h/2)/FOV_TAN,fit=Math.min(1,camZ*FOV_TAN*(w/h)*.9/(1.72+Math.max(0,ringDefs.length-1)*.17));
    ringDefs.forEach(ring=>{ring.a=Math.max(1.52,fit*(1.72+ring.index*.17));ring.omega=ring.dir*.62/Math.pow(ring.a,1.5);});
    const silhouette=f*GLOBE_R/Math.sqrt(camZ*camZ-GLOBE_R*GLOBE_R);
    orbitSvg.setAttribute('viewBox',`0 0 ${Math.max(1,w)} ${Math.max(1,h)}`);
    maskRect.setAttribute('width',w);maskRect.setAttribute('height',h);
    maskCircle.setAttribute('cx',w/2);maskCircle.setAttribute('cy',h/2);maskCircle.setAttribute('r',silhouette*.995);
    // Vẽ quỹ đạo: nửa trước nằm trên tinh cầu, nửa sau bị tinh cầu che.
    const STEPS=72;
    ringDefs.forEach((ring,i)=>{
      let df='',db='',last='',px=0,py=0;
      for(let k=0;k<=STEPS;k++){
        orbitPoint(ring,k/STEPS*Math.PI*2,tmpPoint);
        const depth=camZ-tmpPoint.z,sx=w/2+tmpPoint.x*f/depth,sy=h/2-tmpPoint.y*f/depth,type=tmpPoint.z>=0?'f':'b';
        if(k>0){const seg=type==='f'?'df':'db';const text=type!==last?`M${px.toFixed(1)} ${py.toFixed(1)}L${sx.toFixed(1)} ${sy.toFixed(1)}`:`L${sx.toFixed(1)} ${sy.toFixed(1)}`;if(type==='f')df+=text;else db+=text;last=type;}
        px=sx;py=sy;
      }
      ringEls[i].front.setAttribute('d',df);ringEls[i].back.setAttribute('d',db);
    });
    const online=Date.now()-90000;
    orbiters.forEach(p=>{
      const node=p.node;if(!node||!p.ring)return;
      node.hidden=Boolean(p.filtered);if(p.filtered)return;
      orbitPoint(p.ring,p.phase+orbitTime*p.ring.omega,tmpPoint);
      const depth=camZ-tmpPoint.z,sc=Math.max(.72,Math.min(1.45,camZ/depth));
      p.sx=w/2+tmpPoint.x*f/depth;p.sy=h/2-tmpPoint.y*f/depth;p.occluded=hiddenByGlobe(tmpPoint);
      const size=(p===selected?40:32)*sc*(p.isMe?1.12:1);
      node.style.width=`${size}px`;node.style.height=`${size}px`;node.style.left=`${p.sx}px`;node.style.top=`${p.sy}px`;
      node.style.zIndex=String(100+Math.round((tmpPoint.z+3)*40));node.style.setProperty('--ls',String(.88+.12*sc));
      node.classList.toggle('is-occluded',p.occluded);node.classList.toggle('is-far',tmpPoint.z<-.35);node.classList.toggle('is-selected',p===selected);
      if(p.dot){const seen=p.isMe?Boolean(user):(remotePlayers.get(p.profile.id)?.updatedAt||0)>online;p.dot.hidden=!seen;}
    });
  }
  const normalizeLongitude=value=>{const circle=Math.PI*2;return ((value+Math.PI)%circle+circle)%circle-Math.PI;};
  function updateWalkStatus(message){const el=document.getElementById('planetWalkStatus');if(el)el.textContent=message;}
  function findProfilePoint(userId){return points.find(point=>point.profile.id===userId)||null;}
  function removeRemotePlayer(userId){remotePlayers.delete(userId);}
  async function sendPlanetFriendRequest(profile,button){
    if(!user||!profile?.id||profile.id===user.id)return;
    button.disabled=true;button.textContent='Đang gửi…';
    try{
      const {data:rows,error:readError}=await supabase.from('friend_requests').select('id,requester_id,recipient_id,status').or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`);
      if(readError)throw readError;
      const previous=(rows||[]).find(row=>(row.requester_id===user.id&&row.recipient_id===profile.id)||(row.requester_id===profile.id&&row.recipient_id===user.id));
      if(previous?.status==='accepted'){button.textContent='✓ Đã là bạn bè';return;}
      if(previous?.status==='pending'){button.textContent=previous.requester_id===user.id?'Đã gửi lời mời':'Có lời mời đang chờ';return;}
      if(previous?.status==='declined'){
        const {error}=await supabase.from('friend_requests').delete().eq('id',previous.id);if(error)throw error;
      }
      const {error}=await supabase.from('friend_requests').insert({requester_id:user.id,recipient_id:profile.id,status:'pending'});
      if(error)throw error;button.textContent='✓ Đã gửi lời mời';
    }catch(error){console.warn('Planet friend request:',error);button.textContent=error.code==='23505'?'Đã có lời mời':'Thử lại';button.title=error.message||'Không gửi được lời mời';button.disabled=false;}
  }
  function upsertRemotePlayer(row){
    if(!row?.user_id||row.user_id===user?.id)return;
    const updated=Date.parse(row.updated_at||'');
    if(!Number.isFinite(updated)||Date.now()-updated>90000){removeRemotePlayer(row.user_id);return;}
    // Vị trí không còn dùng để vẽ avatar; chỉ ghi nhận thời điểm hoạt động để hiện chấm "trực tuyến" trên hành tinh.
    remotePlayers.set(row.user_id,{updatedAt:updated});
  }
  async function writePlanetPresence(){
    if(!user)return;
    if(presenceWriteBusy){presenceWritePending=true;return;}
    presenceWriteBusy=true;
    try{
      const {error}=await supabase.from('planet_presence').upsert({user_id:user.id,latitude:playerLat,longitude:playerLon,updated_at:new Date().toISOString()},{onConflict:'user_id'});
      if(error){console.warn('Planet presence write:',error.message);updateWalkStatus('Chưa đồng bộ được vị trí · kiểm tra migration 016_planet_presence.sql');}
      else updateWalkStatus(`${remotePlayers.size+1} hành tinh đang trực tuyến · WASD / mũi tên để xoay góc nhìn`);
    }catch(error){console.warn('Planet presence unavailable:',error);updateWalkStatus('Không thể kết nối đồng bộ vị trí.');}
    finally{presenceWriteBusy=false;if(presenceWritePending){presenceWritePending=false;setTimeout(writePlanetPresence,80);}}
  }
  function schedulePresenceWrite(){
    if(!user)return;
    clearTimeout(presenceWriteTimer);
    presenceWriteTimer=setTimeout(writePlanetPresence,350);
  }
  async function initPlanetPresence(){
    if(!user)return;
    const {data,error}=await supabase.from('planet_presence').select('user_id,latitude,longitude,updated_at');
    if(error){console.warn('Planet presence load:',error.message);updateWalkStatus('Chưa thấy ai trực tuyến · chạy migration 016_planet_presence.sql để bật chấm trực tuyến');}
    else (data||[]).forEach(upsertRemotePlayer);
    planetChannel=supabase.channel('connect-planet-presence',{config:{broadcast:{self:false},presence:{key:user.id}}});
    planetChannel.on('postgres_changes',{event:'*',schema:'public',table:'planet_presence'},payload=>{
      if(payload.eventType==='DELETE')removeRemotePlayer(payload.old?.user_id);
      else upsertRemotePlayer(payload.new);
    }).subscribe(channelStatus=>{
      if(channelStatus==='CHANNEL_ERROR'||channelStatus==='TIMED_OUT'){
        updateWalkStatus('Đồng bộ nhiều người chưa sẵn sàng · kiểm tra Supabase Realtime');
      }
    });
    // Vẫn lưu heartbeat nếu Realtime đang tạm lỗi; giao diện sẽ tự cập nhật khi kết nối lại.
    void writePlanetPresence();
    if(presenceHeartbeat)clearInterval(presenceHeartbeat);
    presenceHeartbeat=setInterval(writePlanetPresence,30000);
  }
  function setupPlayerAvatar(){
    const walkStatus=document.getElementById('planetWalkStatus');
    if(walkStatus)walkStatus.textContent=user?'Hành tinh của bạn đang bay quanh tinh cầu · WASD / mũi tên để xoay góc nhìn':'Đăng nhập để hành tinh của bạn xuất hiện · WASD / mũi tên để xoay góc nhìn';
  }
  function movePlayer(direction){
    // WASD / mũi tên / nút trên điện thoại: xoay tinh cầu cùng các hành tinh quanh nó.
    const step=.22,delta={up:[-step,0],down:[step,0],left:[0,-step],right:[0,step]}[direction];
    if(!delta)return;
    autoRotate=false;
    wrap.dispatchEvent(new CustomEvent('connect:planet-auto-rotate',{detail:{enabled:false}}));
    if(rotateToggle){rotateToggle.setAttribute('aria-pressed','false');rotateToggle.textContent='▶ Tiếp tục xoay';}
    wrap.dispatchEvent(new CustomEvent('connect:planet-nudge',{detail:{dRotX:delta[0],dRotY:delta[1]}}));
  }
  function draw(){ctx.clearRect(0,0,w,h);const cx=w/2,cy=h/2,R=Math.min(w*.37,h*.39)*zoom;const glow=ctx.createRadialGradient(cx,cy,8,cx,cy,R*1.9);glow.addColorStop(0,'rgba(79,105,255,.25)');glow.addColorStop(1,'rgba(25,12,68,0)');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    stars.forEach((p,i)=>{const q=project(p);ctx.globalAlpha=.18+(i%5)*.09;ctx.fillStyle=i%7===0?'#6beaff':'#d9d0ff';ctx.beginPath();ctx.arc(q.x,q.y,(i%3)*.35+.45,0,Math.PI*2);ctx.fill();});ctx.globalAlpha=1;
    // Quỹ đạo hologram
    for(let j=0;j<3;j++){ctx.strokeStyle=`rgba(${j===1?'70,205,255':'157,103,255'},${.24-j*.045})`;ctx.lineWidth=1.2;ctx.beginPath();ctx.ellipse(cx,cy,R*(1.22+j*.12),R*(.35+j*.045),-.22+j*.2,0,Math.PI*2);ctx.stroke();}
    const sphere=ctx.createRadialGradient(cx-R*.35,cy-R*.4,R*.04,cx,cy,R);sphere.addColorStop(0,'rgba(92,126,255,.82)');sphere.addColorStop(.42,'rgba(38,58,166,.94)');sphere.addColorStop(.82,'rgba(17,24,83,.98)');sphere.addColorStop(1,'rgba(8,12,46,1)');ctx.fillStyle=sphere;ctx.beginPath();ctx.arc(cx,cy,R,0,Math.PI*2);ctx.fill();ctx.save();ctx.beginPath();ctx.arc(cx,cy,R,0,Math.PI*2);ctx.clip();
    // Các mảng lục địa được chiếu theo tọa độ cầu, xoay cùng tinh cầu.
    const spherePoint=(lat,lon)=>{const a=lat*Math.PI/180,b=lon*Math.PI/180;return{x:Math.cos(a)*Math.sin(b),y:Math.sin(a),z:Math.cos(a)*Math.cos(b)};};
    const landShapes=[
      [[68,-150],[58,-125],[48,-130],[38,-118],[25,-108],[18,-96],[8,-82],[18,-72],[32,-78],[42,-64],[53,-70],[62,-88]],
      [[12,-80],[4,-74],[-8,-76],[-20,-68],[-34,-62],[-52,-70],[-45,-54],[-25,-48],[-8,-60]],
      [[58,-10],[68,12],[60,42],[48,55],[38,38],[32,18],[42,-4]],
      [[35,8],[28,28],[12,42],[-5,38],[-20,30],[-34,18],[-28,4],[-8,-2],[12,8]],
      [[55,60],[66,95],[58,130],[48,150],[35,138],[22,118],[8,105],[5,82],[22,68],[38,78]],
      [[-10,112],[-18,132],[-30,150],[-42,145],[-38,120],[-24,112]],
      [[72,-45],[80,-25],[76,-5],[65,-18]]
    ];
    landShapes.forEach((shape,index)=>{
      const projected=shape.map(([lat,lon])=>project(spherePoint(lat,lon)));
      if(projected.every(point=>point.z<-.18))return;
      ctx.beginPath();projected.forEach((point,i)=>i?ctx.lineTo(point.x,point.y):ctx.moveTo(point.x,point.y));ctx.closePath();
      ctx.fillStyle=index%2?'rgba(65,190,160,.72)':'rgba(70,205,174,.78)';
      ctx.strokeStyle='rgba(128,255,232,.66)';ctx.lineWidth=1.3;ctx.shadowColor='#4cebdc';ctx.shadowBlur=9;ctx.fill();ctx.stroke();ctx.shadowBlur=0;
    });
    // Lưới kinh tuyến và vĩ tuyến phủ nhẹ trên bề mặt.
    ctx.strokeStyle='rgba(130,222,255,.19)';ctx.lineWidth=1;for(let i=-2;i<=2;i++){ctx.beginPath();ctx.ellipse(cx,cy,R*Math.max(.12,Math.cos(i*.38)),R,i*.22,0,Math.PI*2);ctx.stroke();}for(let i=-2;i<=2;i++){ctx.beginPath();ctx.ellipse(cx,cy,R,R*Math.max(.12,Math.cos(i*.38)),0,0,Math.PI*2);ctx.stroke();}
    const land=ctx.createRadialGradient(cx-R*.2,cy-R*.15,0,cx,cy,R);land.addColorStop(0,'rgba(68,174,255,.18)');land.addColorStop(1,'rgba(38,73,190,0)');ctx.fillStyle=land;ctx.fillRect(cx-R,cy-R,R*2,R*2);ctx.restore();ctx.globalAlpha=1;
    ctx.strokeStyle='rgba(103,221,255,.9)';ctx.shadowBlur=22;ctx.shadowColor='#4abfff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,cy,R,0,Math.PI*2);ctx.stroke();ctx.shadowBlur=0;
    placeOrbiters();
    // Vẽ liên kết sở thích trên SVG độc lập để không bị lớp WebGL che mất.
    connectionSvg.setAttribute('viewBox',`0 0 ${Math.max(1,w)} ${Math.max(1,h)}`);
    connectionSvg.replaceChildren();
    if(selected&&!selected.occluded&&!selected.filtered){
      const origin={x:selected.sx,y:selected.sy};
      points.forEach(other=>{
        if(other===selected||other.filtered||other.occluded||other.sx==null)return;
        const common=sharedInterests(selected.profile.interests,other.profile.interests);
        if(!common.length)return;
        const target={x:other.sx,y:other.sy};
        const glow=document.createElementNS('http://www.w3.org/2000/svg','line');
        glow.setAttribute('x1',origin.x);glow.setAttribute('y1',origin.y);glow.setAttribute('x2',target.x);glow.setAttribute('y2',target.y);
        glow.setAttribute('stroke','#42dfff');glow.setAttribute('stroke-width',String(3+Math.min(common.length,3)));glow.setAttribute('stroke-opacity','.13');glow.setAttribute('stroke-linecap','round');
        const line=document.createElementNS('http://www.w3.org/2000/svg','line');
        line.setAttribute('x1',origin.x);line.setAttribute('y1',origin.y);line.setAttribute('x2',target.x);line.setAttribute('y2',target.y);
        line.setAttribute('stroke','#8beaff');line.setAttribute('stroke-width',String(1+Math.min(common.length,3)*.45));line.setAttribute('stroke-opacity','.72');line.setAttribute('stroke-dasharray','4 7');
        connectionSvg.append(glow,line);
      });
    }
    // WebGL owns rotation when available and publishes its exact transform each frame.
    // Keep this Canvas-only rotation as a fallback when WebGL/CDN is unavailable.
    if(autoRotate&&!reduced&&!drag&&!document.hidden&&!wrap.classList.contains('has-webgl'))rotY+=.0017;
    if(!document.hidden)raf=requestAnimationFrame(draw);
  }
  function ensurePlanetChatPanel(){
    if(planetChatPanel)return planetChatPanel;
    planetChatPanel=document.createElement('section');planetChatPanel.className='planet3d-chat-panel';planetChatPanel.hidden=true;planetChatPanel.setAttribute('aria-label','Trò chuyện riêng');
    const heading=document.createElement('div');heading.className='planet3d-chat-heading';
    const title=document.createElement('strong');title.textContent='Trò chuyện riêng';
    const close=document.createElement('button');close.type='button';close.className='planet3d-chat-close';close.textContent='Thu gọn';close.addEventListener('click',()=>{planetChatPanel.hidden=true;});heading.append(title,close);
    planetChatMessages=document.createElement('div');planetChatMessages.className='planet3d-chat-messages';planetChatMessages.setAttribute('role','log');planetChatMessages.setAttribute('aria-live','polite');
    planetChatStatus=document.createElement('p');planetChatStatus.className='planet3d-chat-status';planetChatStatus.textContent='Tin nhắn riêng tư chỉ dành cho bạn bè đã xác nhận.';
    planetChatForm=document.createElement('form');planetChatForm.className='planet3d-chat-form';
    planetChatInput=document.createElement('input');planetChatInput.type='text';planetChatInput.maxLength=2000;planetChatInput.placeholder='Viết lời nhắn…';planetChatInput.setAttribute('aria-label','Nội dung tin nhắn');
    const send=document.createElement('button');send.type='submit';send.textContent='Gửi';planetChatForm.append(planetChatInput,send);
    planetChatForm.addEventListener('submit',sendPlanetDirectMessage);
    planetChatPanel.append(heading,planetChatMessages,planetChatStatus,planetChatForm);card.appendChild(planetChatPanel);return planetChatPanel;
  }
  function appendPlanetMessage(message){
    if(!message?.id||planetDmIds.has(message.id))return;planetDmIds.add(message.id);
    const empty=planetChatMessages.querySelector('.planet3d-chat-empty');if(empty)empty.remove();
    const item=document.createElement('div');item.className=`planet3d-chat-message${message.sender_id===user.id?' is-mine':''}`;
    const body=document.createElement('p');body.textContent=message.body;
    const time=document.createElement('time');const date=new Date(message.created_at);time.dateTime=date.toISOString();time.textContent=date.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
    item.append(body,time);planetChatMessages.appendChild(item);planetChatMessages.scrollTop=planetChatMessages.scrollHeight;
  }
  async function openPlanetConversation(profile){
    if(!user||!profile?.id||profile.id===user.id)return;
    const panel=ensurePlanetChatPanel();panel.hidden=false;planetDmPeer=null;planetChatStatus.textContent='Đang kiểm tra kết nối…';planetChatMessages.replaceChildren();planetDmIds=new Set();
    if(planetDmChannel){await supabase.removeChannel(planetDmChannel);planetDmChannel=null;}
    const {data:relations,error:relationError}=await supabase.from('friend_requests').select('status,requester_id,recipient_id').or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`);
    if(relationError){planetChatStatus.textContent='Không kiểm tra được trạng thái bạn bè. Vui lòng thử lại.';return;}
    const relation=(relations||[]).find(row=>(row.requester_id===user.id&&row.recipient_id===profile.id)||(row.requester_id===profile.id&&row.recipient_id===user.id));
    if(relation?.status!=='accepted'){
      planetChatStatus.textContent=relation?.status==='pending'?'Lời mời kết bạn đang chờ phản hồi.':'Hai bạn cần xác nhận kết bạn trước khi nhắn tin riêng.';
      const empty=document.createElement('p');empty.className='planet3d-chat-empty';empty.textContent='Khung chat sẽ mở sau khi hai bạn trở thành bạn bè.';planetChatMessages.appendChild(empty);planetChatForm.hidden=true;return;
    }
    planetDmPeer=profile;planetChatForm.hidden=false;planetChatStatus.textContent='Đang tải tin nhắn…';
    const {data,error}=await supabase.from('direct_messages').select('id,sender_id,recipient_id,body,created_at').or(`and(sender_id.eq.${user.id},recipient_id.eq.${profile.id}),and(sender_id.eq.${profile.id},recipient_id.eq.${user.id})`).order('created_at',{ascending:true}).limit(60);
    if(error){planetChatStatus.textContent='Không tải được tin nhắn. Hãy kiểm tra 003_friend_system.sql và quyền RLS.';console.warn('Planet direct messages:',error);return;}
    (data||[]).forEach(appendPlanetMessage);
    if(!data?.length){const empty=document.createElement('p');empty.className='planet3d-chat-empty';empty.textContent='Hãy gửi lời chào đầu tiên!';planetChatMessages.appendChild(empty);}
    planetChatStatus.textContent=`Đang trò chuyện với ${profile.display_name||'bạn bè'} · Đồng bộ realtime`;
    planetDmChannel=supabase.channel(`planet-dm-${[user.id,profile.id].sort().join('-')}`).on('postgres_changes',{event:'INSERT',schema:'public',table:'direct_messages'},payload=>{const m=payload.new;if((m.sender_id===user.id&&m.recipient_id===profile.id)||(m.sender_id===profile.id&&m.recipient_id===user.id))appendPlanetMessage(m);}).subscribe(state=>{if(state==='CHANNEL_ERROR'||state==='TIMED_OUT')planetChatStatus.textContent='Realtime tạm gián đoạn. Bạn vẫn có thể gửi tin nhắn.';});
    planetChatInput.focus();
  }
  async function sendPlanetDirectMessage(event){
    event.preventDefault();const body=planetChatInput.value.trim();if(!body||!planetDmPeer||!user)return;
    const send=planetChatForm.querySelector('button[type="submit"]');send.disabled=true;
    const {data,error}=await supabase.from('direct_messages').insert({sender_id:user.id,recipient_id:planetDmPeer.id,body}).select('id,sender_id,recipient_id,body,created_at').single();
    send.disabled=false;if(error){planetChatStatus.textContent=`Gửi tin nhắn thất bại: ${error.message}`;console.warn('Planet send message:',error);return;}
    appendPlanetMessage(data);planetChatInput.value='';planetChatInput.focus();
  }
  function setCardWorld(profile){
    let el=card.querySelector('.planet3d-card-world');
    if(!el){el=document.createElement('p');cardName.after(el);}
    const info=planetInfo(profile);
    el.className=`planet3d-card-world planet-${info.key}`;el.title=info.desc||'';el.replaceChildren();
    const orb=document.createElement('span');orb.className='p3-orb p3-orb-inline';orb.setAttribute('aria-hidden','true');
    const text=document.createElement('span');text.textContent=`Hành tinh ${info.name}`;
    el.append(orb,text);
  }
  async function selectMember(p){if(!p||p.filtered)return;selected=p;const profile=p.profile;card.hidden=false;cardAvatar.replaceChildren();cardAvatar.appendChild(createAvatarSvg(avatarForProfile(profile),`Avatar của ${profile.display_name||'thành viên'}`));cardName.textContent=profile.display_name||'Thành viên Connect';setCardWorld(profile);cardScore.textContent=p.score==null?'✦ Hoàn thành Soul Quiz để xem tương hợp':`✦ ${p.score}% tương hợp`;cardTags.replaceChildren();(profile.interests||[]).slice(0,4).forEach(tag=>{const el=document.createElement('span');el.textContent=tag;cardTags.appendChild(el);});cardActions.replaceChildren();if(planetDmChannel){supabase.removeChannel(planetDmChannel);planetDmChannel=null;}planetDmPeer=null;const chat=ensurePlanetChatPanel();chat.hidden=true;planetChatForm.hidden=false;if(user&&profile.id!==user.id){const common=sharedInterests(me?.interests,profile.interests);createSoulLikeButton(profile.id,p.score||0,common,cardActions);const friend=document.createElement('button');friend.type='button';friend.className='planet3d-friend-request';friend.textContent='＋ Kết bạn';friend.addEventListener('click',()=>sendPlanetFriendRequest(profile,friend));cardActions.appendChild(friend);const message=document.createElement('button');message.type='button';message.className='planet3d-message-button';message.textContent='✉ Nhắn tin';message.addEventListener('click',()=>openPlanetConversation(profile));cardActions.appendChild(message);const connect=document.createElement('a');connect.className='planet3d-connect-link';connect.href='match.html';connect.textContent='Soul Match ↗';cardActions.appendChild(connect);}else if(!user){const login=document.createElement('a');login.className='planet3d-connect-link';login.href='login.html';login.textContent='Đăng nhập để kết nối';cardActions.appendChild(login);}wrap.classList.add('has-selection');}
  async function load(){status.textContent='Đang đồng bộ hồ sơ công khai…';const {data:auth,error:authError}=await supabase.auth.getUser();if(authError)console.warn('Auth status:',authError.message);user=auth?.user||null;if(user){const seed=Array.from(user.id).reduce((value,char)=>((value*31+char.charCodeAt(0))>>>0),7);playerLat=((seed%1200)/1000)-.6;playerLon=normalizeLongitude((((seed>>>8)%6283)/1000)-Math.PI);const {data:mine}=await supabase.from('profiles').select('id,display_name,planet,soul_scores,interests,zodiac,avatar_data').eq('id',user.id).maybeSingle();me=mine;if(me)initSoulConnections(user.id,me);}
    let query=supabase.from('profiles').select('id,display_name,city,planet,soul_scores,interests,zodiac,avatar_data').eq('is_visible',true).order('display_name',{ascending:true}).order('id',{ascending:true}).range(0,profilePageSize-1);if(user)query=query.neq('id',user.id);const {data,error}=await query;if(error){console.error('Planet profiles:',error);status.textContent='Không thể tải hồ sơ công khai. Hãy kiểm tra chính sách RLS Supabase.';return;}const rows=data||[];profileOffset=rows.length;hasMoreProfiles=rows.length===profilePageSize;points=rows.map((profile,i)=>({...randSphere(1)[0],profile,color:palette[i%palette.length],score:me?.planet&&profile.planet?compat(me,profile):null}));count.textContent=String(points.length);status.textContent=`${points.length} hồ sơ công khai trong vũ trụ Connect`;radarText.textContent=me?.planet?'Sẵn sàng quét các hồ sơ có độ tương hợp cao.':'Đăng nhập và hoàn thành Soul Quiz để cá nhân hóa Soul Match.';updateQuizCta();if(!points.length){status.textContent='Chưa có hồ sơ công khai khác để hiển thị.';radarText.textContent='Hãy hoàn thiện hồ sơ và bật Chia sẻ hồ sơ công khai trong trang Hồ sơ, hoặc mời bạn bè tham gia Connect.';}distribute();makeNodes();setupPlayerAvatar();populateInterests();applyFilters();loadMoreButton.hidden=!hasMoreProfiles;if(user)await initPlanetPresence();}
  function distribute(){const vectors=randSphere(Math.max(points.length,1));points=points.map((p,i)=>({...p,...vectors[i]}));}
  function normalize(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('vi-VN').trim();}
  function applyFilters(){const q=normalize(searchTerm);let shown=0;points.forEach(p=>{const profile=p.profile;const haystack=normalize([profile.display_name,profile.city,...(profile.interests||[])].join(' '));const matchesText=!q||haystack.includes(q);const matchesInterest=!interestFilter||(profile.interests||[]).some(tag=>normalize(tag)===normalize(interestFilter));p.filtered=!(matchesText&&matchesInterest);if(!p.filtered)shown++;if(p.node)p.node.hidden=p.filtered;});if(selected?.filtered){selected=null;card.hidden=true;wrap.classList.remove('has-selection');}if(filterCount)filterCount.textContent=`Đang hiển thị ${shown}/${points.length} hồ sơ`;}
  function populateInterests(){if(!interestSelect)return;const current=new Set([...interestSelect.options].map(option=>option.value));const tags=[...new Set(points.flatMap(p=>p.profile.interests||[]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'vi'));tags.forEach(tag=>{if(current.has(tag))return;const option=document.createElement('option');option.value=tag;option.textContent=tag;interestSelect.appendChild(option);});}
  async function loadMoreProfiles(){if(!hasMoreProfiles||loadingMoreProfiles)return;loadingMoreProfiles=true;loadMoreButton.disabled=true;loadMoreButton.textContent='Đang tải…';try{let query=supabase.from('profiles').select('id,display_name,city,planet,soul_scores,interests,zodiac,avatar_data').eq('is_visible',true).order('display_name',{ascending:true}).order('id',{ascending:true}).range(profileOffset,profileOffset+profilePageSize-1);if(user)query=query.neq('id',user.id);const {data,error}=await query;if(error)throw error;const rows=data||[];profileOffset+=rows.length;hasMoreProfiles=rows.length===profilePageSize;const existing=new Set(points.map(point=>point.profile.id));const fresh=rows.filter(profile=>!existing.has(profile.id));points.push(...fresh.map(profile=>({...randSphere(1)[0],profile,color:palette[(points.length)%palette.length],score:me?.planet&&profile.planet?compat(me,profile):null})));distribute();makeNodes();populateInterests();applyFilters();count.textContent=String(points.length);status.textContent=`${points.length} hồ sơ công khai trong vũ trụ Connect`;loadMoreButton.hidden=!hasMoreProfiles;loadMoreButton.textContent='Tải thêm hồ sơ';}catch(error){console.error('Load more planet profiles:',error);status.textContent='Không thể tải thêm hồ sơ. Vui lòng thử lại.';loadMoreButton.textContent='Thử tải lại';}finally{loadingMoreProfiles=false;loadMoreButton.disabled=false;}}
  loadMoreButton.addEventListener('click',loadMoreProfiles);

  wrap.addEventListener('connect:planet-transform', event => {
    if (!event.detail) return;
    rotY = Number(event.detail.rotationY) || 0;
    rotX = Number(event.detail.rotationX) || 0;
    zoom = Number(event.detail.zoom) || 1;
    camZ = Number(event.detail.camZ) || 5.6 / zoom;
  });
  wrap.addEventListener('connect:planet-nudge', event => {
    rotY += Number(event.detail?.dRotY) || 0;
    rotX = Math.max(-1.15, Math.min(1.15, rotX + (Number(event.detail?.dRotX) || 0)));
  });
  wrap.addEventListener('connect:planet-auto-rotate', event => {
    autoRotate = Boolean(event.detail?.enabled);
    if (rotateToggle) {
      rotateToggle.setAttribute('aria-pressed', String(autoRotate));
      rotateToggle.textContent = autoRotate ? '⏸ Tạm dừng xoay' : '▶ Tiếp tục xoay';
    }
  });
  canvas.addEventListener('pointerdown',e=>{drag={...pos(e),x0:rotY,y0:rotX,moved:false};canvas.setPointerCapture(e.pointerId);});
  function pos(e){const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
  canvas.addEventListener('pointermove',e=>{if(!drag)return;const p=pos(e),dx=p.x-drag.x,dy=p.y-drag.y;if(Math.abs(dx)+Math.abs(dy)>3)drag.moved=true;rotY=drag.x0+dx*.008;rotX=Math.max(-1.15,Math.min(1.15,drag.y0+dy*.008));});
  canvas.addEventListener('pointerup',()=>{drag=null;});canvas.addEventListener('pointercancel',()=>{drag=null;});
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.72,Math.min(1.5,zoom+(e.deltaY<0?.08:-.08)));},{passive:false});
  searchInput?.addEventListener('input',()=>{searchTerm=searchInput.value;applyFilters();});
  interestSelect?.addEventListener('change',()=>{interestFilter=interestSelect.value;applyFilters();});
  rotateToggle?.addEventListener('click',()=>{autoRotate=!autoRotate;rotateToggle.setAttribute('aria-pressed',String(autoRotate));rotateToggle.textContent=autoRotate?'⏸ Tạm dừng xoay':'▶ Tiếp tục xoay';wrap.dispatchEvent(new CustomEvent('connect:planet-auto-rotate',{detail:{enabled:autoRotate}}));});
  document.getElementById('planet3dResetView')?.addEventListener('click',()=>{rotY=.25;rotX=-.12;zoom=1;autoRotate=true;wrap.dispatchEvent(new CustomEvent('connect:planet-reset'));if(rotateToggle){rotateToggle.setAttribute('aria-pressed','true');rotateToggle.textContent='⏸ Tạm dừng xoay';}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!raf)draw();else if(document.hidden&&raf){cancelAnimationFrame(raf);raf=0;}});
  document.querySelectorAll('[data-planet-zoom]').forEach(btn=>btn.addEventListener('click',()=>{const direction=btn.dataset.planetZoom;zoom=Math.max(.72,Math.min(1.5,zoom+(direction==='in'?.12:-.12)));wrap.dispatchEvent(new CustomEvent('connect:planet-zoom',{detail:{direction}}));}));
  document.getElementById('planet3dCardClose')?.addEventListener('click',()=>{card.hidden=true;selected=null;connectionSvg.replaceChildren();wrap.classList.remove('has-selection');if(planetDmChannel){supabase.removeChannel(planetDmChannel);planetDmChannel=null;}if(planetChatPanel)planetChatPanel.hidden=true;});
  document.querySelectorAll('[data-player-move]').forEach(button=>button.addEventListener('click',()=>movePlayer(button.dataset.playerMove)));
  document.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey)return;
    const target=event.target;
    if(target instanceof HTMLElement&&(/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)||target.isContentEditable))return;
    const key=event.key.toLowerCase();const direction=({arrowup:'up',w:'up',arrowdown:'down',s:'down',arrowleft:'left',a:'left',arrowright:'right',d:'right'})[key];
    if(!direction||(!wrap.matches(':hover')&&!wrap.contains(document.activeElement)))return;
    event.preventDefault();movePlayer(direction);
  });
  document.querySelectorAll('[data-planet-scan]').forEach(btn=>btn.addEventListener('click',()=>{wrap.classList.remove('is-scanning');void wrap.offsetWidth;wrap.classList.add('is-scanning');const mode=btn.dataset.planetScan;radarText.textContent=mode==='audio'?'Đang tìm thành viên có thể cùng bạn trò chuyện…':'Đang quét các hồ sơ có độ tương hợp cao…';if(mode==='audio')status.textContent='Khám phá phòng Audio Chat của Connect.';else{const ranked=[...points].filter(p=>p.score!=null).sort((a,b)=>b.score-a.score);if(ranked[0])selectMember(ranked[0]);}clearTimeout(scanTimer);scanTimer=setTimeout(()=>{wrap.classList.remove('is-scanning');radarText.textContent=mode==='audio'?'Mở Audio Chat để tham gia phòng trò chuyện theo sở thích.':(points.length?`Đã quét ${points.length} hồ sơ. Chọn Avatar để xem chi tiết.`:'Chưa có hồ sơ để quét.');},2200);}));
  window.addEventListener('pagehide',()=>{clearInterval(presenceHeartbeat);clearTimeout(presenceWriteTimer);if(planetChannel)supabase.removeChannel(planetChannel);if(planetDmChannel)supabase.removeChannel(planetDmChannel);});
  load().then(()=>{if(!document.hidden)draw();showFirstHint();}).catch(error=>{console.error('Connect Planet init:',error);status.textContent='Có lỗi khi khởi tạo tinh cầu. Vui lòng tải lại trang.';});
}
