export const economy=Object.freeze({
 bikePrices:Object.freeze({
  m125:10000,r25:12500,m25:15000,m07:20000,n800:25000,mt9:29000,
  r600:34000,x636:39500,r6r:45000,mt10:50000,d1290:57500,s1k:66500,r1000:73500,pcx:10000,r1n:80000,
 }),
 startingCoins:99999999999999999,
 bikeGemPrice:80,
 partGemPrice:15,
 coinBoostGems:50,
 coinBoostDays:7,
 dailyRideMeters:1500,
 dailyRideCoins:800,
 dailyCoinStreak:Object.freeze([500,750,1000,1500,2000,2500,3500]),
 bikeAdCount:8,
 rewardedCoins:600,
 baseReward:2050,
 stageGrowth:145,
 chapterBonus:500,
 chapterFinishBonus:900,
 cleanBonus:.20,
 roadPerKm:250,
 nearPassRate:.15,
 freeDeathsPerAd:3,
 interstitialCooldownMs:120000,
});

export function careerReward(index){
 const raw=economy.baseReward+index*economy.stageGrowth+Math.floor(index/10)*economy.chapterBonus
  +(index%10===9?economy.chapterFinishBonus:0);
 return Math.round(raw/50)*50;
}

export function bikeAdsRequired(id){
 return Object.hasOwn(economy.bikePrices,id)?economy.bikeAdCount:0;
}

export function partAdsRequired(category,value){
 if(category==='mirrors')return value===false?2:0;
 if(category==='tail')return value==='short'||value==='off'?2:0;
 if(category==='exhaust'||category==='paint'||category==='rim')return typeof value==='string'&&value!=='stock'?1:0;
 return 0;
}

export function partAdKey(bike,category,value){
 return bike+':'+category+(['mirrors','tail'].includes(category)?'':':'+value);
}

export const stunts=Object.freeze({
 stand:Object.freeze({name:'Ayakta Wheelie',ads:2,gems:20,key:'KeyX'}),
 onehand:Object.freeze({name:'Tek Elle Wheelie',ads:3,gems:30,key:'KeyV'}),
 seat:Object.freeze({name:'Selede Ayakta Wheelie',ads:4,gems:40,key:'KeyB'}),
});

export const premiumProducts=Object.freeze([
 {id:'no_ads',name:'Reklamları Kaldır',preview:'49,99 TL',desc:'Zorunlu geçiş reklamları kapanır. Ödüllü reklamlar kullanılabilir.'},
 {id:'all_bikes',name:'Tüm Motorları Aç',preview:'149,99 TL',desc:'Mevcut standart motorlara erişim sağlar.'},
 {id:'ultimate_unlock_all',name:'Ultimate Unlock All',preview:'179,99 TL',desc:'Mevcut motorlar, egzozlar, standart modifiyeler ve akrobasi hareketleri. Zorunlu reklamları kaldırır. Elmas ayrı satılır. Gelecekteki içerikler ayrıca duyurulur.'},
 {id:'gems_50',name:'50 Elmas',preview:'29,99 TL',gems:50},
 {id:'gems_150',name:'150 Elmas',preview:'69,99 TL',gems:150},
 {id:'gems_350',name:'350 Elmas',preview:'129,99 TL',gems:350},
 {id:'gems_800',name:'800 Elmas',preview:'249,99 TL',gems:800},
]);
