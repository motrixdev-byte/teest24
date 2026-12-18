
const controls = {
 left: ['[data-key=KeyA]', 'Sol', 'sol.png', .075, .83, 62],
 right: ['[data-key=KeyD]', 'Sağ', 'sag.png', .19, .83, 62],
 gas: ['[data-key=KeyW]', 'Gaz', 'gaz.png', .93, .64, 68],
 brake: ['[data-key=KeyS]', 'Fren', 'fren.png', .82, .88, 60],
 gearUp: ['#touchGearUp', 'Vites yükselt', 'vites_artirma.png', .93, .26, 48],
 gearDown: ['#touchGearDown', 'Vites düşür', 'vites_dusurme.png', .82, .46, 48],
 horn: ['#horn72', 'Korna', 'korna.png', .19, .43, 48],
 wheelie: ['[data-key=Space]', 'Wheelie', 'tek_teker.png', .71, .87, 56],
 stunt: ['#stuntButton', 'Akrobasi', null, .71, .46, 48],
 clutch: ['#touchClutch80', 'Debriyaj', 'debriyaj.png', .075, .45, 52],
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const unit = (value, fallback) => Number.isFinite(value) ? clamp(value, 0, 1) : fallback;
const iconDirectory = './mobile/controls/';

function defaults(){
 return Object.fromEntries(Object.entries(controls).map(([id,[,,,x,y,size]])=>[id,{x,y,size,opacity:.86}]));
}
function loadLayout(key,legacyKey){
 const layout=defaults();
 try{
  const saved=JSON.parse(localStorage.getItem(key)||'null');
  const legacy=saved?null:JSON.parse(localStorage.getItem(legacyKey)||'null');
  for(const [id,base] of Object.entries(layout)){
   const old=legacy?.pos?.[id];
   const row=saved?.[id]??(legacy?{x:old?.[0],y:old?.[1],size:(old?.[2]??base.size)*(legacy.k||1),opacity:legacy.o}:null);
   if(!row)continue;
   base.x=unit(row.x,base.x);
   base.y=unit(row.y,base.y);
   if(Number.isFinite(row.size))base.size=clamp(row.size,44,96);
   if(Number.isFinite(row.opacity))base.opacity=clamp(row.opacity,.3,1);
  }
 }catch{}
 return layout;
}
function fit(row,width,height){
 const size=Math.min(row.size,Math.max(44,height*.30),width*.25);
 const half=size*.5;
 return {x:clamp(row.x*width,half,width-half),y:clamp(row.y*height,half,height-half),size};
}
function blocked(point,others){
 return others.some(q=>Math.hypot(point.x-q.x,point.y-q.y)<(point.size+q.size)/2+4);
}
export function resolveMobileLayout(layout,width,height){
 const positions={};
 for(const [id,row] of Object.entries(layout)){
  const point=fit(row,width,height),others=Object.values(positions);
  if(blocked(point,others)){
   const half=point.size*.5;
   let best=null,bestDistance=Infinity;
   for(let y=half;y<=height-half;y+=8)for(let x=half;x<=width-half;x+=8){
    const distance=(x-point.x)**2+(y-point.y)**2;
    const candidate={x,y,size:point.size};
    if(distance<bestDistance&&!blocked(candidate,others)){best=candidate;bestDistance=distance;}
   }
   if(best){positions[id]=best;continue;}
   const fallback=fit({...row,size:44},width,height);
   if(!blocked(fallback,others)){positions[id]=fallback;continue;}
  }
  positions[id]=point;
 }
 return positions;
}
function renderIcon(button,name,icon,fallback){
 const iconBox=document.createElement('span');
 iconBox.className='rvTouchArt';
 iconBox.setAttribute('aria-hidden','true');
 if(icon){
  const image=document.createElement('img');
  image.src=iconDirectory+icon;image.alt='';image.draggable=false;
  iconBox.append(image);
 }else iconBox.innerHTML=fallback||'<span>★</span>';
 button.replaceChildren(iconBox);
 button.setAttribute('aria-label',name);
 button.title=name;
}
function place(button,point,opacity,x=0,y=0){
 button.style.setProperty('--rv-x',x+point.x+'px');
 button.style.setProperty('--rv-y',y+point.y+'px');
 button.style.setProperty('--rv-size',point.size+'px');
 button.style.setProperty('--rv-opacity',opacity);
}

export function installMobileTouchLayout({touch,pane,namespace,manual,setManual}){
 const key=namespace+'.mobileTouch.v2',live={};
 let layout=loadLayout(key,namespace+'.ctl80.v1');
 const guide=document.createElement('div');guide.className='rvTouchBounds';touch.append(guide);
 for(const [id,[query,label,icon]] of Object.entries(controls)){
  const button=touch.querySelector(query);
  if(!button)continue;
  renderIcon(button,label,icon,button.innerHTML);
  button.classList.add('rvTouch');
  const contacts=new Set();
  button.addEventListener('pointerdown',event=>{
   contacts.add(event.pointerId);
   button.classList.add('rvHeld');
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture','pointerleave']){
   button.addEventListener(name,event=>{
    if(name==='pointerleave'&&button.hasPointerCapture(event.pointerId))return;
    contacts.delete(event.pointerId);
    if(!contacts.size)button.classList.remove('rvHeld');
   });
  }
  button.addEventListener('rvRelease',()=>{contacts.clear();button.classList.remove('rvHeld');});
  live[id]=button;
 }
 function refresh(){
  live.clutch.hidden=!manual();
  const area=guide.getBoundingClientRect();
  if(area.width<100||area.height<90)return;
  const origin=touch.getBoundingClientRect();
  const shown=Object.fromEntries(Object.entries(layout).filter(([id])=>live[id]&&!live[id].hidden));
  const positions=resolveMobileLayout(shown,area.width,area.height);
  for(const id in positions)place(live[id],positions[id],layout[id].opacity,area.left-origin.left,area.top-origin.top);
 }
 new ResizeObserver(refresh).observe(guide);
 refresh();

 const row=document.createElement('label');
 row.className='controlRow26';
 row.innerHTML='<span>Debriyaj modu</span><select aria-label="Debriyaj modu"><option value="auto">Otomatik</option><option value="manual">Manuel</option></select>';
 const select=row.querySelector('select');select.id='rvClutchMode';select.value=manual()?'manual':'auto';
 select.onchange=()=>{setManual(select.value==='manual');refresh();};
 const edit=document.createElement('button');
 edit.type='button';edit.id='rvEditTouch';edit.className='rvEditTouch';
 edit.textContent='Mobil kontrolleri özelleştir';
 pane.append(row,edit);

 edit.onclick=()=>{
  let draft=Object.fromEntries(Object.entries(layout).map(([id,value])=>[id,{...value}])),selected='gas',drag=null;
  const dialog=document.createElement('dialog');
  dialog.id='rvTouchEditor';
  dialog.setAttribute('aria-label','Mobil kontrolleri özelleştir');
  dialog.innerHTML='<header><strong>Mobil kontrolleri özelleştir</strong><small>Sürükleyerek taşı</small></header>'
   +'<div class="rvTouchArena"></div><footer><div class="rvTouchSliders"><label>Kontrol <select aria-label="Kontrol"></select></label>'
   +'<label>Boyut <input type="range" min="44" max="96" aria-label="Boyut"></label>'
   +'<label>Şeffaflık <input type="range" min="30" max="100" aria-label="Şeffaflık"></label></div>'
   +'<div class="rvEditorActions"><span role="status"></span><button data-action="reset">Varsayılana dön</button>'
   +'<button data-action="cancel">İptal</button><button data-action="save">Kaydet</button></div></footer>';
  document.body.append(dialog);
  const arena=dialog.querySelector('.rvTouchArena'),tiles={};
  const [sizes,opacity]=dialog.querySelectorAll('input');
  const picker=dialog.querySelector('select'),status=dialog.querySelector('[role=status]');
  const buttons=Object.keys(live).filter(id=>id!=='clutch'||manual());
  const getVisible=()=>Object.fromEntries(buttons.map(id=>[id,draft[id]]));
  const dimensions=()=>arena.getBoundingClientRect();
  function draw(){
   const area=dimensions();
   if(!area.width||!area.height)return;
   const positions=resolveMobileLayout(getVisible(),area.width,area.height);
   for(const id of buttons){
    place(tiles[id],positions[id],draft[id].opacity);
    tiles[id].setAttribute('aria-pressed',String(id===selected));
   }
   picker.value=selected;sizes.value=draft[selected].size;opacity.value=Math.round(draft[selected].opacity*100);
  }
  function move(id,change){
   const {width,height}=dimensions(),candidate={...draft[id],...change};
   const point=fit(candidate,width,height);
   const others=Object.entries(resolveMobileLayout(getVisible(),width,height)).filter(([other])=>other!==id).map(([,p])=>p);
   if(blocked(point,others)){status.textContent='Bu alanda başka bir kontrol var.';return false;}
   draft[id]={...candidate,x:point.x/width,y:point.y/height};
   status.textContent='';draw();return true;
  }
  for(const id of buttons){
   const [,label,icon]=controls[id];
   picker.add(new Option(label,id));
   const button=document.createElement('button');
   button.type='button';button.className='rvTouch';tiles[id]=button;
   renderIcon(button,label,icon,live[id]?.querySelector('.rvTouchArt')?.innerHTML);
   arena.append(button);
   button.onclick=()=>{selected=id;draw();};
   button.onpointerdown=event=>{
    if(drag)return;
    event.preventDefault();selected=id;draw();
    const box=button.getBoundingClientRect();
    drag={id,pointer:event.pointerId,dx:event.clientX-(box.left+box.width/2),dy:event.clientY-(box.top+box.height/2)};
    button.setPointerCapture(event.pointerId);
   };
   button.onpointermove=event=>{
    if(drag?.id!==id||event.pointerId!==drag.pointer)return;
    const area=dimensions();
    move(id,{x:(event.clientX-area.left-drag.dx)/area.width,y:(event.clientY-area.top-drag.dy)/area.height});
   };
   button.onpointerup=button.onpointercancel=button.onlostpointercapture=event=>{if(event.pointerId===drag?.pointer)drag=null;};
  }
  picker.onchange=()=>{selected=picker.value;status.textContent='';draw();};
  sizes.oninput=()=>{if(!move(selected,{size:+sizes.value}))sizes.value=draft[selected].size;};
  opacity.oninput=()=>{draft[selected].opacity=+opacity.value/100;draw();};
  dialog.addEventListener('click',event=>{
   const action=event.target.closest('[data-action]')?.dataset.action;
   if(action==='reset'){draft=defaults();status.textContent='Varsayılan düzen hazır.';draw();}
   if(action==='cancel')dialog.close();
   if(action==='save'){
    try{localStorage.setItem(key,JSON.stringify(draft));}
    catch{status.textContent='Düzen kaydedilemedi.';return;}
    layout=draft;refresh();dialog.close();
   }
  });
  const observer=new ResizeObserver(draw);
  dialog.addEventListener('close',()=>{observer.disconnect();dialog.remove();edit.focus();},{once:true});
  dialog.showModal();observer.observe(arena);draw();
 };
 return {release(){for(const button of Object.values(live))button.dispatchEvent(new Event('rvRelease'));}};
}

