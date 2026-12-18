const nativePage=location.origin==='https://appassets.androidplatform.net';
const bridge=nativePage?window.NativeAccount:null;
const activeKey='revora.native.account';
const queueKey='revora.native.checkout';
const base='hardcoreRide';
const accountId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{43}$/.test(id);
const keys=['garage.v1','career.v1','workshop.v1','daily80.v1','ads.v1','controls.v1','gfx.v1','gfx75.v1',
 'mobileTouch.v2','mobileClutch.v1','view.v1','rider24','characters.v1','plates.v1','traffic','tyreSlide.v1'];

function read(key){try{return localStorage.getItem(key);}catch{return null;}}
function put(key,value){localStorage.setItem(key,value);}
function pendingProduct(){try{return sessionStorage.getItem(queueKey);}catch{return null;}}
function rememberProduct(id){try{if(id)sessionStorage.setItem(queueKey,id);else sessionStorage.removeItem(queueKey);}catch{}}
// An existing on-device profile can still be played when the account bridge is absent.
const cached=nativePage?read(activeKey):null;
const localId=accountId(cached)?cached:null;
export function accountNamespace(dev){return dev?'hardcoreRide.developer':localId?base+'.account.'+localId:base;}
const space=id=>id?base+'.account.'+id:base;
function snapshot(id){
 const values={};
 for(const key of keys){try{const raw=read(space(id)+'.'+key);if(raw!==null)values[key]=JSON.parse(raw);}catch{}}
 return values;
}
const metaKey=id=>space(id)+'.cloud-meta';
function meta(id){
 try{return JSON.parse(read(metaKey(id))||'{}');}catch{return {};}
}
function applyCloud(id,cloud){
 for(const key of keys){
  const target=space(id)+'.'+key;
  if(Object.hasOwn(cloud.save??{},key))put(target,JSON.stringify(cloud.save[key]));
  else localStorage.removeItem(target);
 }
 put(metaKey(id),JSON.stringify({revision:cloud.revision,base:JSON.stringify(snapshot(id))}));
}

const waits=new Map();
let sequence=0;
function rpc(action,data={}){
 if(!bridge)return Promise.reject(new Error('web_only'));
 const id='a'+Date.now().toString(36)+(++sequence).toString(36);
 return new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{waits.delete(id);reject(new Error('temporary_unavailable'));},action==='login'?180000:45000);
  waits.set(id,{resolve,reject,timeout});
  try{bridge.postMessage(JSON.stringify({action,id,...data}));}
  catch{clearTimeout(timeout);waits.delete(id);reject(new Error('temporary_unavailable'));}
 });
}

const messages={
 auth_unconfigured:'Google giriş bağlantısı henüz ayarlanmadı. Misafir olarak oynayabilirsin.',
 invalid_google:'Google hesabı doğrulanamadı. Lütfen yeniden dene.',
 google_unavailable:'Google hesap seçicisi kullanılamıyor. Google Play Hizmetlerini kontrol et.',
 expired_nonce:'Giriş isteğinin süresi doldu. Yeniden dene.',
 sign_in_required:'Devam etmek için Google hesabınla giriş yap.',
 sign_out_first:'Hesap değiştirmek için önce oturumu kapat.',
 wrong_account:'Bu satın alma başka bir MOTRIX hesabına bağlı. Satın alırken kullandığın hesapla giriş yap.',
 pending:'Ödeme onayı bekleniyor.',
 verifying:'Satın alma doğrulanıyor…',
 delivered:'Satın alma başarılı! Ürünün hesabına eklendi.',
 revoked:'Google Play bu satın alımı iptal etti veya iade etti.',
 cancelled:'İşlem iptal edildi.',
 already_owned:'Bu ürüne zaten sahipsin. Haklar kontrol ediliyor.',
 owned_or_pending:'Bu ürün hesabında olabilir veya bekleyen bir işlem var. Satın almaları geri yüklemeyi dene.',
 retry_purchase:'Bağlantı sorunu oluştu. Satın alma tekrar kontrol edilecek.',
 play_unavailable:'Google Play ürünü şu anda kullanılamıyor.',
 license_test_required:'Bu işlem lisans testi olarak doğrulanmadı. Destek için Google Play siparişini kontrol et.',
 sales_off:'Bu sürümde satış henüz açılmadı.',
 busy:'Bir işlem devam ediyor. Lütfen bekle.',
 web_only:'Satın alma ve Google girişi Android uygulamasında kullanılabilir.',
 save_unavailable:'Bu cihazda hesap kaydedilemedi.',
};
const message=(code)=>messages[code]||'Bağlantı veya doğrulama tamamlanamadı. Tekrar dene.';
let profile=null,wallet=null,options,dialog,cloudStatus='Çevrimdışı kayıt',syncPromise=null,busy=false,choicePending=false;
let acceptedRevision=null;
let pauseSync=false;
function active(){return !!profile&&profile.id===localId;}
function applyWallet(next){
 if(!active()||!next||!Number.isSafeInteger(next.revision)||wallet&&next.revision<=wallet.revision)return;
 wallet=next;options?.changed();
}
function report(text){
 if(dialog?.open)dialog.querySelector('[role=status]').textContent=text;
 options?.notice(text);
}
function show(title,description,actions){
 if(!dialog)return;
 dialog.querySelector('h2').textContent=title;
 dialog.querySelector('[data-description]').textContent=description;
 dialog.querySelector('[role=status]').textContent='';
 const box=dialog.querySelector('[data-actions]');box.replaceChildren();
 for(const [label,action] of actions){
  const button=document.createElement('button');
  button.type='button';button.textContent=label;
  button.onclick=()=>{if(!busy)void action();};
  box.append(button);
 }
 if(!dialog.open)dialog.showModal();
}

async function work(operation){
 if(busy)return;
 busy=true;
 try{await operation();}
 catch(error){report(message(error.message));}
 finally{busy=false;}
}

function activate(id,cloud,replace){
 if(replace)applyCloud(id,cloud);
 put(activeKey,id);location.reload();
}
function acceptProfile(next,{checkCloud=false}={}){
 if(!accountId(next?.id))return;
 if(next.id!==localId){
  profile=null;wallet=null;options?.changed();
  chooseCloud(next);
  return;
 }
 const salesChanged=profile?.sales!==next.sales;
 profile=next;
 applyWallet(next.wallet);
 if(salesChanged)options?.changed();
 if(checkCloud&&!pauseSync)inspectCloud(next.cloud);
}
function chooseCloud(next){
 if(choicePending)return;
 choicePending=true;
 const remote=next.cloud;
 const local=snapshot(next.id);
 const guest=snapshot(null);
 const hasLocal=Object.hasOwn(local,'garage.v1');
 const actions=[];
 if(remote?.save)actions.push(['Bulut kaydını kullan',()=>work(()=>activate(next.id,remote,true))]);
 else actions.push(['Hesaba geç',()=>work(()=>activate(next.id,remote,!hasLocal))]);
 if(!remote?.guestImported&&Object.hasOwn(guest,'garage.v1'))actions.push(['Misafir ilerlemesini birleştir',()=>work(async()=>{
  const result=await rpc('cloud',{data:{revision:remote?.revision??0,mode:'merge',save:guest}});
  if(result.conflict){choicePending=false;chooseCloud({...next,cloud:result.cloud});return;}
  activate(next.id,result.cloud,true);
 })]);
 actions.push(['Misafir olarak kal',()=>work(async()=>{await rpc('logout');if(localId){clearAccount();return;}choicePending=false;rememberProduct(null);dialog.close();})]);
 show('Oyun kaydını seç',remote?.save?'Bu hesabın bir bulut kaydı var. Satın alma hakların hesabında kalır.':'Misafir kaydın cihazda durur. İstersen ilerlemeyi bu hesaba bir kez aktar.',actions);
}
function inspectCloud(remote){
 if(!active()||!remote||choicePending)return;
 const old=meta(localId);
 const raw=JSON.stringify(snapshot(localId));
 const previous=acceptedRevision??old.revision;
 if(remote.revision===previous||!remote.save){
  acceptedRevision=remote.revision;cloudStatus='Bulut kaydı bağlı';return;
 }
 if(raw===old.base) {
  applyCloud(localId,remote);location.reload();return;
 }
 choicePending=true;
 cloudStatus='Bulut kayıt seçimi bekleniyor';
 const dismiss=()=>{choicePending=false;dialog.close();};
 show('İki farklı kayıt var','Bu cihazdaki kayıt ile bulut kaydı farklı. Hangisinin kullanılacağını seç.',[
  ['Bulut kaydını kullan',()=>work(()=>activate(localId,remote,true))],
  ['Bu cihazdaki kaydı kullan',()=>{acceptedRevision=remote.revision;dismiss();void sync();}],
  ['Sonra karar ver',()=>{pauseSync=true;dismiss();}],
 ]);
}
function sync(){
 if(!active()||pauseSync||choicePending||acceptedRevision===null)return Promise.resolve();
 if(syncPromise)return syncPromise;
 const data=snapshot(localId), raw=JSON.stringify(data);
 if(raw===meta(localId).base)return Promise.resolve();
 if(new TextEncoder().encode(raw).length>42000){cloudStatus='Kayıt boyutu sınırı';return Promise.resolve();}
 const revision=acceptedRevision;
 syncPromise=(async()=>{
  try{
   const result=await rpc('cloud',{data:{revision,mode:'sync',save:data}});
   if(result.conflict){inspectCloud(result.cloud);return;}
   acceptedRevision=result.cloud.revision;
   put(metaKey(localId),JSON.stringify({revision:acceptedRevision,base:raw}));
   cloudStatus='Bulut kaydı güncel';
  }catch{cloudStatus='Bağlantı bekleniyor';}
 })().finally(()=>{syncPromise=null;});
 return syncPromise;
}
async function login(){
 return work(async()=>{
  const next=await rpc('login');
  acceptProfile(next,{checkCloud:true});
 });
}
function clearAccount(){
 localStorage.removeItem(activeKey);rememberProduct(null);location.reload();
}
function showAccount(){
 if(!bridge)return;
 if(!active()){
  show('Hesabım',localId?'Hesap doğrulaması bekleniyor. Yerel kayıt bu cihazda kalır.':'Misafir olarak oynuyorsun.',[
   ...(localId?[['Yenile',()=>work(refresh)],['Misafire geç',()=>work(async()=>{await rpc('logout');clearAccount();})]]:[['Google hesabını bağla',login]]),
   ['Kapat',()=>dialog.close()],
  ]);
  return;
 }
 show('Hesabım',profile.name+' · '+cloudStatus+' · '+(wallet?.gems??0)+' hesap Elması',[
  ['Satın almaları geri yükle',()=>work(async()=>{
   const restored=await rpc('restore');
   if(restored.id)acceptProfile(restored);
   showAccount();report(restored.checking?'Google Play’e bağlanılıyor…':restored.restoreNotice?message(restored.restoreNotice):'Satın alma hakları kontrol edildi.');
  })],
  ['Bulut kaydını kontrol et',()=>work(async()=>{pauseSync=false;await refresh();if(!choicePending){await sync();showAccount();}})],
  ['Hesaptan çıkış',()=>work(async()=>{await sync();await rpc('logout');clearAccount();})],
  ['Kapat',()=>dialog.close()],
 ]);
}
async function refresh(){
 const next=await rpc('state');
 if(next.id)acceptProfile(next,{checkCloud:true});
 else if(localId){
  profile=null;wallet=null;options?.changed();showAccount();
 }
 resumeCheckout();
}
function resumeCheckout(requestPrice=true){
 const product=pendingProduct();
 if(!active()||choicePending||!product)return;
 if(requestPrice&&profile.sales&&!options.product(product)?.price){options.catalog();return;}
 rememberProduct(null);purchase(product);
}
function purchase(id){
 if(!bridge)return;
 if(!active()){
  rememberProduct(id);
  show('Satın alma için giriş gerekli','Satın aldığınız içerikleri güvenle saklayabilmek için lütfen Google hesabınızla giriş yapın.',[
   ['Google ile giriş yap',login],['İptal',()=>{rememberProduct(null);dialog.close();}],
  ]);
  return;
 }
 if(premium(id)){report(message('already_owned'));return;}
 const product=options.product(id);
 if(!profile.sales){report(message('sales_off'));return;}
 if(!product?.price){
  options.catalog();show('Google Play’e bağlanılıyor…','Ürün fiyatı hazır olduğunda mağazadan tekrar seçebilirsin.',[['Kapat',()=>dialog.close()]]);
  return;
 }
 show('Satın almayı onayla',product.name+' · '+product.price,[
  ['Google Play’de devam et',()=>work(async()=>{
   const result=await rpc('prepare',{product:id});
   if(result.started){dialog.close();report('Ödeme onayı bekleniyor…');}
  })],['İptal',()=>dialog.close()],
 ]);
}

function premium(id){return active()&&(wallet?.premium?.includes(id)??false);}
function canSpend(amount){return active()&&(wallet?.gems??0)>=amount;}
const spends=new Map();
async function spend(item){
 if(!active()||spends.has(item))return false;
 const key=space(localId)+'.spend.'+item;
 let id=read(key);
 if(!accountId(id)){
  id=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  try{put(key,id);}catch{return false;}
 }
 spends.set(item,id);
 try{
  const result=await rpc('spend',{data:{id,item}});
  applyWallet(result.wallet);
  localStorage.removeItem(key);
  return result.ok===true;
 }catch(error){report(message(error.message));return false;}
 finally{spends.delete(item);}
}

export const commerce={
 get native(){return !!bridge;},get signedIn(){return active();},get sales(){return active()&&profile.sales===true;},
 get gems(){return active()?wallet?.gems??0:0;},get boostUntil(){return active()?(wallet?.boostUntil??0)*1000:0;},
 owns:key=>active()&&(wallet?.unlocks?.includes(key)??false),
 premium, canSpend, spend, purchase, showAccount, resumeCheckout, sync,
 install(config){
  if(!bridge)return;
  options=config;
  dialog=document.createElement('dialog');dialog.id='revoraAccount';dialog.className='eco80';
  dialog.innerHTML='<img src="./mobile/oyunlogosu.png" alt="MOTRIX"><h2></h2><p data-description></p><p role="status"></p><div data-actions></div>';
  document.body.append(dialog);
  dialog.addEventListener('cancel',event=>{if(busy||choicePending||!read('revora.guest.started'))event.preventDefault();});
  const open=document.createElement('button');
  open.type='button';open.className='hr-secondary';open.textContent='HESABIM';open.onclick=showAccount;
  config.settings.append(open);
  if(!localId&&!read('revora.guest.started'))show('MOTRIX','Motorunu seç, sürüşe başla.',[
   ['Google ile giriş yap',login],
   ['Misafir olarak devam et',()=>{try{put('revora.guest.started','1');}catch{}dialog.close();}],
  ]);
  const reconnect=()=>{void refresh().then(sync).catch(()=>{cloudStatus='Bağlantı bekleniyor';});};
  reconnect();
  setInterval(()=>{if(!document.hidden)void sync();},60000);
  window.addEventListener('online',reconnect);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&localId)reconnect();});
 },
};

if(bridge)window.RevoraNativeAccount=Object.freeze({receive(event){
 if(!event||typeof event!=='object')return;
 if(event.event==='reply'){
  const item=waits.get(event.id);if(!item)return;
  waits.delete(event.id);clearTimeout(item.timeout);
  if(event.error)item.reject(new Error(event.error));else item.resolve(event.data??{});
 }else if(event.event==='purchase'){
  applyWallet(event.wallet);report(message(event.code));
 }else if(event.event==='profile'&&event.data?.id===localId){
  acceptProfile(event.data);
 }
}});
