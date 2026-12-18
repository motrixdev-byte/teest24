import { pcRelease } from './pc-release.js';

export const PC_BETA = location.origin === 'https://revora-moto.test';
export const betaAllBikesUnlocked = PC_BETA && pcRelease.betaAllBikesUnlocked;

export const pcBetaNames = Object.freeze({
  r1000: 'KOR S1', r600: 'YEL S6', x636: 'KIRAN S6', n800: 'YANKI N8',
  r25: 'İVME S25', m125: 'MİRA N12', m25: 'KIVILCIM N25', m07: 'AKIN N7',
  mt9: 'BORAN N9', d1290: 'DEVİN V13', mt10: 'SARP N10', r6r: 'ÇEVİK S6R',
  s1k: 'KUTUP S10', r1n: 'FIRTINA S10R',
});

export function isLegacyBetaGarage(profile, owned) {
  return PC_BETA && !profile.pcOwnershipVersion &&
    Object.keys(pcBetaNames).every(id => owned.includes(id)) &&
    owned.length === Object.keys(pcBetaNames).length;
}

function compareVersions(left, right) {
  const match = version => /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(version);
  const a = match(left), b = match(right);
  if (!a || !b) return 0;
  for (let i = 1; i <= 3; i++) {
    const av = BigInt(a[i]), bv = BigInt(b[i]);
    if (av !== bv) return av > bv ? 1 : -1;
  }
  if (!a[4] || !b[4]) return Number(!a[4]) - Number(!b[4]);
  const prerelease = a[4].split('.'), other = b[4].split('.');
  for (let i = 0; i < Math.min(prerelease.length, other.length); i++) {
    const av = prerelease[i], bv = other[i];
    if (av === bv) continue;
    const an = /^\d+$/.test(av), bn = /^\d+$/.test(bv);
    if (an && bn) {
      if (BigInt(av) !== BigInt(bv)) return BigInt(av) > BigInt(bv) ? 1 : -1;
      continue;
    }
    if (an !== bn) return an ? -1 : 1;
    return av > bv ? 1 : -1;
  }
  return prerelease.length - other.length;
}

function installUpdateNotice(branding) {
  const bridge = window.chrome?.webview;
  if (!bridge || !branding) return;
  bridge.addEventListener('message', ({ data }) => {
    if (data?.type !== 'pc-update' || typeof data.version !== 'string' || data.version.length > 50 ||
        compareVersions(data.version, pcRelease.version) <= 0 || document.getElementById('pcUpdateButton')) return;
    const alert = document.createElement('button');
    alert.id = 'pcUpdateButton';
    alert.textContent = 'Yeni güncelleme mevcut';
    branding.append(alert);

    const panel = document.createElement('dialog');
    panel.className = 'rv-pc-dialog';
    panel.setAttribute('aria-labelledby', 'pcUpdateTitle');
    panel.innerHTML = `<form method="dialog">
      <h2 id="pcUpdateTitle">Yeni güncelleme mevcut</h2><p class="pc-update-version"></p>
      <p class="pc-update-notes"></p>
      <footer><button type="submit" class="pc-update-close">Daha sonra</button>
        <button type="button" class="pc-update-download">İndirme sayfasını aç</button></footer></form>`;
    panel.querySelector('.pc-update-version').textContent = 'Sürüm ' + data.version;
    panel.querySelector('.pc-update-notes').textContent = typeof data.notes === 'string' ? data.notes : '';
    panel.querySelector('.pc-update-download').onclick = () => {
      panel.close();
      bridge.postMessage('open-update');
    };
    alert.onclick = () => panel.showModal();
    document.body.append(panel);
  });
  setTimeout(() => bridge.postMessage('check-update'), 1600);
}

export function installPcDisplaySettings(pane) {
  const bridge = window.chrome?.webview;
  if (!PC_BETA || !bridge) return;
  const row = document.createElement('div');
  row.className = 'g75row';
  row.innerHTML = `<span>Ekran modu <small>F11 ile geçiş</small></span>
    <div class="g75seg" role="group" aria-label="Ekran modu">
      <button type="button" data-pc-display="fullscreen" aria-pressed="false" disabled>TAM EKRAN</button>
      <button type="button" data-pc-display="windowed" aria-pressed="false" disabled>PENCERE</button>
    </div>`;
  pane.prepend(row);
  const buttons = [...row.querySelectorAll('button')];
  buttons.forEach(button => {
    button.onclick = () => bridge.postMessage('display-' + button.dataset.pcDisplay);
  });
  bridge.addEventListener('message', ({ data }) => {
    if (data?.type !== 'pc-display-mode' || typeof data.fullscreen !== 'boolean') return;
    buttons.forEach(button => {
      const selected = (button.dataset.pcDisplay === 'fullscreen') === data.fullscreen;
      button.disabled = false;
      button.classList.toggle('on', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  });
  window.addEventListener('keydown', event => {
    if (event.code !== 'F11') return;
    event.preventDefault();
    if (!event.repeat) bridge.postMessage('toggle-fullscreen');
  }, true);
  bridge.postMessage('get-display-mode');
}

export function installPcExit(pane, saveProgress) {
  const bridge = window.chrome?.webview;
  if (!PC_BETA || !bridge || !pane) return;
  const row = document.createElement('div');
  row.className = 'setting-row pc-exit-row';
  row.innerHTML = '<button type="button" id="pcExitGame" class="hr-secondary">Oyundan Çık</button>';
  pane.append(row);

  const confirm = document.createElement('dialog');
  confirm.id = 'pcExitConfirm';
  confirm.className = 'rv-pc-dialog';
  confirm.setAttribute('aria-labelledby', 'pcExitTitle');
  confirm.innerHTML = `<form method="dialog">
    <h2 id="pcExitTitle">Oyundan çıkılsın mı?</h2>
    <footer>
      <button type="submit" class="pc-dialog-secondary" autofocus>Vazgeç</button>
      <button type="button" id="pcExitAccept">Oyundan Çık</button>
    </footer>
  </form>`;
  document.body.append(confirm);
  row.firstElementChild.onclick = () => confirm.showModal();
  confirm.querySelector('#pcExitAccept').onclick = () => {
    saveProgress();
    bridge.postMessage('quit-game');
  };
}

export function showPcBetaNotice() {
  if (!PC_BETA) return;

  document.documentElement.classList.add('rv-pc-beta');
  const style = document.createElement('style');
  style.textContent = `
    body>.rv-pc-surface{position:fixed;inset:0;width:100%;height:100%;display:block}
    .rv-pc-dialog{color:#f3f5f7;background:#161d24;border:1px solid #44515d;border-top:3px solid #d84d3e;
      border-radius:12px;max-width:min(440px,calc(100vw - 36px));box-sizing:border-box;padding:30px;
      font:500 16px/1.48 Barlow,Arial,sans-serif}
    .rv-pc-dialog::backdrop{background:#090e14bd}
    .rv-pc-dialog header{display:flex;align-items:center;gap:14px}
    .rv-pc-dialog img{width:48px;height:48px;border-radius:9px}
    .rv-pc-dialog h2{margin:0;font:700 29px/1.05 'Barlow Condensed',Barlow,Arial,sans-serif;letter-spacing:.03em}
    .rv-pc-dialog p{margin:18px 0 24px;color:#c6d0da}
    .rv-pc-dialog footer{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px}
    .rv-pc-dialog button{padding:11px 18px;border:1px solid #e77060;background:#be3c2c;color:white;font:700 16px Barlow,Arial,sans-serif}
    .rv-pc-dialog button:focus-visible,#pcUpdateButton:focus-visible{outline:2px solid #f6a25f;outline-offset:3px}
    .rv-pc-dialog .pc-update-close{background:#29333e;border-color:#657482}
    .rv-pc-dialog .pc-dialog-secondary{background:#29333e;border-color:#657482}
    #pcExitConfirm h2{margin-bottom:22px}
    .pc-exit-row{justify-content:flex-end}
    .pc-update-notes{white-space:pre-line;overflow-wrap:anywhere;max-height:35dvh;overflow:auto}
    #pcBetaTag{margin-top:6px;color:#e6a46d;font:700 11px Barlow,Arial,sans-serif;letter-spacing:.15em}
    #pcUpdateButton{display:block;margin-top:9px;padding:6px 10px;color:#ffe0c3;background:#3a2622;
      border:1px solid #b66f52;font:700 13px Barlow,Arial,sans-serif;text-transform:uppercase;letter-spacing:.035em}
    .rv-pc-beta #coinAd,.rv-pc-beta #pm74ad,.rv-pc-beta #nativeAdStatus,.rv-pc-beta #nativePrivacy,
    .rv-pc-beta #careerDoubleReward,.rv-pc-beta #bikeAdUnlock{display:none!important}
    .rv-pc-beta body.pc-route #load{background:linear-gradient(180deg,#11161b91,#131a21df 72%,#11161bf5)!important;
      scrollbar-width:thin;scrollbar-color:#3d4750 #151a1f}
    .rv-pc-beta body.pc-route #load .garage-main{min-height:0!important;padding-block:clamp(12px,2.2vh,28px)!important}
    .rv-pc-beta body.pc-route #load #mapStage{width:100%;max-width:1530px;margin-inline:auto}
    .rv-pc-beta body.pc-route #mapStage .garage-title{font-size:clamp(38px,6vh,67px)}
    .rv-pc-beta body.pc-route #mapStage .world-cards{margin-top:clamp(11px,2.4vh,28px);gap:clamp(9px,1vw,19px)}
    .rv-pc-beta body.pc-route #mapStage .world-art{height:clamp(72px,16vh,174px)}
    @media(max-height:800px){
      .rv-pc-beta body.pc-route #mapStage .garage-kicker{margin-top:12px!important}
      .rv-pc-beta body.pc-route #mapStage .garage-description{margin-block:0 13px}
      .rv-pc-beta body.pc-route #mapStage .world-art{height:clamp(52px,11vh,88px)}
    }
  `;
  document.head.append(style);

  const tag = document.createElement('div');
  tag.id = 'pcBetaTag';
  tag.textContent = (betaAllBikesUnlocked ? 'PC BETA · ' : 'PC · ') + pcRelease.version;
  const branding = document.querySelector('#pm74 .brand') ?? document.querySelector('.garage-brand');
  branding?.append(tag);
  installUpdateNotice(branding);
  if (!betaAllBikesUnlocked) return;

  const modal = document.createElement('dialog');
  modal.id = 'pcBetaNotice';
  modal.className = 'rv-pc-dialog';
  modal.setAttribute('aria-labelledby', 'pcBetaTitle');
  modal.setAttribute('aria-describedby', 'pcBetaText');
  modal.innerHTML = `<form method="dialog">
    <header><img src="./mobile/oyunlogosu.png" alt=""><h2 id="pcBetaTitle">MOTRIX · PC Beta</h2></header>
    <p id="pcBetaText">Beta boyunca tüm motorlarla ücretsiz sürüş yapabilirsin. Bu erişim beta sürümü için geçerlidir. Geri bildirimlerini bekliyoruz. İyi sürüşler!</p>
    <footer><button type="submit" autofocus>Oyuna geç</button></footer>
  </form>`;
  document.body.append(modal);
  modal.showModal();
}
