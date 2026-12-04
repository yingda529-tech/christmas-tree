/* 极光圣诞 · 离线分享贺卡
 * 把当前填写的祝福语、相册照片、背景音乐打包成一个可直接双击打开的独立 HTML 文件。
 * 纯浏览器端完成，不依赖任何服务器。 */
(function () {
  'use strict';

  var DB_NAME = 'christmas-tree';
  var STORE = 'gallery';
  var KEY_NAME = 'aurora-noel:name';
  var KEY_MSG = 'aurora-noel:message';

  var MAX_PHOTOS = 8;
  var PHOTO_MAX = 900;   // 单张照片导出的最长边
  var PHOTO_Q = 0.82;

  /* ---------------- 读取数据 ---------------- */

  function readGallery() {
    return new Promise(function (resolve) {
      var req;
      try { req = indexedDB.open(DB_NAME, 1); } catch (e) { resolve([]); return; }
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      req.onerror = function () { resolve([]); };
      req.onsuccess = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) { db.close(); resolve([]); return; }
        var out = [];
        var tx = db.transaction(STORE, 'readonly');
        var all = tx.objectStore(STORE).getAll();
        all.onsuccess = function () { out = all.result || []; };
        tx.oncomplete = function () { db.close(); resolve(out); };
        tx.onerror = function () { db.close(); resolve([]); };
      };
    });
  }

  function readName() {
    try { return (localStorage.getItem(KEY_NAME) || '').trim(); } catch (e) { return ''; }
  }
  function readMessage() {
    try { return (localStorage.getItem(KEY_MSG) || '').trim(); } catch (e) { return ''; }
  }

  /* ---------------- 图片处理 ---------------- */

  function blobToImage(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }

  function blobToJpegDataUrl(blob) {
    return blobToImage(blob).then(function (img) {
      var w = img.naturalWidth || img.width;
      var h = img.naturalHeight || img.height;
      var scale = Math.min(1, PHOTO_MAX / Math.max(w, h));
      var cw = Math.max(1, Math.round(w * scale));
      var ch = Math.max(1, Math.round(h * scale));
      var cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#0b1a24';
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);
      return cv.toDataURL('image/jpeg', PHOTO_Q);
    });
  }

  // 相册记录可能是 Blob、File 或已经是 dataURL
  function recordToDataUrl(rec) {
    var blob = rec.blob || rec.file || rec.data && rec.data.blob || null;
    if (blob instanceof Blob) return blobToJpegDataUrl(blob);
    if (typeof rec.data === 'string' && rec.data.indexOf('data:') === 0) return Promise.resolve(rec.data);
    if (typeof rec.url === 'string' && rec.url.indexOf('data:') === 0) return Promise.resolve(rec.url);
    if (typeof rec.src === 'string' && rec.src.indexOf('data:') === 0) return Promise.resolve(rec.src);
    return Promise.resolve(null);
  }

  function fetchAsDataUrl(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('fetch ' + url);
      return r.blob();
    }).then(function (blob) {
      return new Promise(function (resolve, reject) {
        var fr = new FileReader();
        fr.onload = function () { resolve(fr.result); };
        fr.onerror = reject;
        fr.readAsDataURL(blob);
      });
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------------- 贺卡模板 ---------------- */

  // 照片在树周围的位置（百分比），数组按顺序取用
  var SLOTS = [
    [27, 47], [73, 45], [20, 61], [80, 59],
    [31, 71], [69, 73], [24, 34], [76, 32]
  ];

  function buildCardHTML(data) {
    var name = data.name || '';
    var message = data.message || '愿今夜的星光，落在你身旁。';
    var photos = data.photos || [];
    var scene = data.scene || '';
    var music = data.music || '';

    var medals = photos.map(function (src, i) {
      var p = SLOTS[i % SLOTS.length];
      var delay = (i * 0.7).toFixed(1);
      return '<button class="medal" style="--x:' + p[0] + '%;--y:' + p[1] + '%;--d:-' + delay + 's" type="button" data-full="' + src + '">' +
        '<img src="' + src + '" alt="回忆照片">' +
        '</button>';
    }).join('\n      ');

    var title = name ? '致 ' + escapeHtml(name) : '致 你';
    var musicBtn = music
      ? '<button id="music" class="music" type="button" title="背景音乐">♪</button><audio id="bgm" loop preload="auto" src="' + music + '"></audio>'
      : '';

    return [
      '<!doctype html>',
      '<html lang="zh-CN">',
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
      '<title>' + (name ? escapeHtml(name) + ' 的圣诞贺卡' : '圣诞贺卡') + '</title>',
      '<style>',
      CARD_CSS,
      '</style>',
      '</head>',
      '<body>',
      '<div class="scene"' + (scene ? ' style="background-image:url(' + scene + ')"' : '') + '></div>',
      '<div class="veil"></div>',
      '<div class="snow" id="snow" aria-hidden="true"></div>',
      '<main class="card">',
      '  <header>',
      '    <p class="eyebrow">MERRY CHRISTMAS</p>',
      '    <h1>' + title + '</h1>',
      '    <p class="msg">' + escapeHtml(message) + '</p>',
      '  </header>',
      '  <div class="tree" aria-hidden="true">',
      '      ' + medals,
      '  </div>',
      '  <footer>',
      '    <div class="countdown" id="cd"></div>',
      '    <p class="hint">点击照片可以放大看 · 愿这棵树替我把话说给你听</p>',
      '  </footer>',
      '</main>',
      musicBtn,
      '<div class="lightbox" id="lb"><img alt=""><span class="close">×</span></div>',
      '<script>',
      CARD_JS,
      '<' + '/script>',
      '</body>',
      '</html>'
    ].join('\n');
  }

  var CARD_CSS = [
    '*{box-sizing:border-box;margin:0;padding:0}',
    'html,body{height:100%}',
    'body{background:#050d14;color:#f4ece0;font-family:"Songti SC","Noto Serif CJK SC",Georgia,"Microsoft YaHei",serif;overflow-x:hidden}',
    '.scene{position:fixed;inset:0;background:#071019 center/cover no-repeat;z-index:0}',
    '.veil{position:fixed;inset:0;z-index:1;background:radial-gradient(120% 80% at 50% 0%,rgba(4,12,20,.15) 0%,rgba(4,12,20,.55) 55%,rgba(4,12,20,.88) 100%)}',
    '.snow{position:fixed;inset:0;z-index:2;pointer-events:none;overflow:hidden}',
    '.flk{position:absolute;top:-10px;border-radius:50%;background:#fff;opacity:.75;animation:fall linear infinite}',
    '@keyframes fall{0%{transform:translateY(-10vh) translateX(0)}100%{transform:translateY(112vh) translateX(6vw)}}',
    '.card{position:relative;z-index:3;min-height:100vh;max-width:760px;margin:0 auto;padding:clamp(28px,7vh,64px) clamp(20px,6vw,48px) clamp(24px,5vh,44px);display:flex;flex-direction:column}',
    'header{text-align:center;text-shadow:0 2px 24px rgba(0,0,0,.65)}',
    '.eyebrow{font-family:Georgia,serif;letter-spacing:.42em;font-size:11px;color:#e2bd7d;opacity:.9;margin-bottom:14px}',
    'h1{font-size:clamp(26px,6.2vw,40px);font-weight:400;letter-spacing:.06em;color:#fdf6e8}',
    '.msg{margin-top:14px;font-size:clamp(14px,3.6vw,17px);line-height:2;color:#e8dcc8;letter-spacing:.08em;max-width:30em;margin-left:auto;margin-right:auto}',
    '.tree{position:relative;flex:1;min-height:46vh;margin:clamp(10px,2vh,24px) 0}',
    '.medal{position:absolute;left:var(--x);top:var(--y);width:clamp(54px,13vw,84px);height:clamp(54px,13vw,84px);transform:translate(-50%,-50%);border:0;padding:0;border-radius:50%;cursor:pointer;background:#0b1a24;box-shadow:0 0 0 2px #ecd19b,0 0 0 7px rgba(236,209,155,.13),0 0 30px rgba(255,206,124,.5);animation:sway 6.5s ease-in-out infinite;animation-delay:var(--d)}',
    '.medal img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}',
    '.medal::after{content:"";position:absolute;left:50%;top:-30px;width:1px;height:30px;background:linear-gradient(rgba(236,209,155,0),#ecd19b);transform:translateX(-.5px)}',
    '.medal:hover{box-shadow:0 0 0 2px #ffe6bb,0 0 0 9px rgba(255,230,187,.18),0 0 42px rgba(255,214,138,.75)}',
    '@keyframes sway{0%,100%{transform:translate(-50%,-50%) rotate(-2.2deg)}50%{transform:translate(-50%,-50%) rotate(2.2deg)}}',
    'footer{text-align:center;text-shadow:0 2px 18px rgba(0,0,0,.7)}',
    '.countdown{font-size:12.5px;letter-spacing:.18em;color:#d9c7a5;margin-bottom:12px}',
    '.countdown b{color:#f3d9a2;font-weight:400;font-size:15px;margin:0 3px}',
    '.hint{font-size:11.5px;color:#9fb0bd;letter-spacing:.1em}',
    '.music{position:fixed;right:18px;bottom:18px;z-index:5;width:42px;height:42px;border-radius:50%;border:1px solid rgba(236,209,155,.45);background:rgba(8,18,26,.6);color:#ecd19b;font-size:17px;cursor:pointer;backdrop-filter:blur(6px)}',
    '.music.on{background:rgba(236,209,155,.9);color:#16232d;border-color:transparent}',
    '.lightbox{position:fixed;inset:0;z-index:20;background:rgba(3,8,12,.94);display:none;align-items:center;justify-content:center;padding:6vw}',
    '.lightbox.open{display:flex}',
    '.lightbox img{max-width:100%;max-height:84vh;border-radius:4px;box-shadow:0 0 0 1px rgba(236,209,155,.5),0 20px 60px rgba(0,0,0,.8)}',
    '.lightbox .close{position:absolute;top:18px;right:24px;font-size:30px;color:#ecd19b;line-height:1}',
    '@media (max-width:520px){.tree{min-height:42vh}.medal::after{top:-20px;height:20px}}',
    '@media (prefers-reduced-motion:reduce){.medal{animation:none}.flk{display:none}}'
  ].join('\n');

  var CARD_JS = [
    '(function(){',
    'var snow=document.getElementById("snow");',
    'for(var i=0;i<54;i++){var s=document.createElement("span");var size=1+Math.random()*2.6;',
    's.className="flk";s.style.left=(Math.random()*100)+"%";s.style.width=size+"px";s.style.height=size+"px";',
    's.style.opacity=(0.25+Math.random()*0.6).toFixed(2);',
    's.style.animationDuration=(7+Math.random()*11).toFixed(1)+"s";',
    's.style.animationDelay=(-Math.random()*16).toFixed(1)+"s";snow.appendChild(s);}',
    'var cd=document.getElementById("cd");',
    'function tick(){var now=new Date();var y=now.getFullYear();',
    'var t=new Date(y,11,25,0,0,0);if(now>t){t=new Date(y+1,11,25,0,0,0);}',
    'var diff=t-now;if(diff<=0){cd.innerHTML="圣诞快乐";return;}',
    'var d=Math.floor(diff/864e5),h=Math.floor(diff%864e5/36e5),m=Math.floor(diff%36e5/6e4),sec=Math.floor(diff%6e4/1e3);',
    'cd.innerHTML="距离圣诞节 <b>"+d+"</b> 天 <b>"+h+"</b> 时 <b>"+m+"</b> 分 <b>"+sec+"</b> 秒";}',
    'tick();setInterval(tick,1000);',
    'var lb=document.getElementById("lb"),lbImg=lb.querySelector("img");',
    'document.querySelectorAll(".medal").forEach(function(b){b.addEventListener("click",function(){lbImg.src=b.dataset.full;lb.classList.add("open");});});',
    'lb.addEventListener("click",function(){lb.classList.remove("open");lbImg.src="";});',
    'var btn=document.getElementById("music"),au=document.getElementById("bgm");',
    'if(btn&&au){var tryPlay=function(){au.play().then(function(){btn.classList.add("on");}).catch(function(){});};',
    'tryPlay();document.addEventListener("click",function once(){tryPlay();document.removeEventListener("click",once);},{once:true});',
    'btn.addEventListener("click",function(e){e.stopPropagation();if(au.paused){au.play().then(function(){btn.classList.add("on");}).catch(function(){});}else{au.pause();btn.classList.remove("on");}});}',
    '})();'
  ].join('\n');

  /* ---------------- 导出 ---------------- */

  function toast(text, ms) {
    var el = document.getElementById('__export_toast');
    if (!el) return;
    el.textContent = text;
    el.style.opacity = '1';
    el.style.transform = 'translateY(0)';
    clearTimeout(el.__t);
    if (ms !== 0) {
      el.__t = setTimeout(function () {
        el.style.opacity = '0';
        el.style.transform = 'translateY(6px)';
      }, ms || 2400);
    }
  }

  function download(html, filename) {
    var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }

  // 返回生成的 HTML 字符串（便于自测），完成后会触发下载
  function buildAndExport(options) {
    options = options || {};
    var withMusic = options.music !== false;

    toast('正在读取相册…', 0);
    return Promise.all([
      readGallery(),
      fetchAsDataUrl('./share/scene.jpg').catch(function () { return ''; }),
      withMusic ? fetchAsDataUrl('./audio/silent-night-music-box.mp3').catch(function () { return ''; }) : Promise.resolve('')
    ]).then(function (res) {
      var gallery = res[0] || [];
      var scene = res[1] || '';
      var music = res[2] || '';

      var usable = gallery.slice(0, MAX_PHOTOS);
      var done = 0;
      return Promise.all(usable.map(function (rec) {
        return recordToDataUrl(rec).then(function (u) {
          done++;
          toast('正在压缩照片 ' + done + '/' + usable.length + '…', 0);
          return u;
        }).catch(function () { return null; });
      })).then(function (photos) {
        photos = photos.filter(Boolean);
        var html = buildCardHTML({
          name: readName(),
          message: readMessage(),
          photos: photos,
          scene: scene,
          music: music
        });
        var sizeMB = (new Blob([html]).size / 1048576).toFixed(1);
        if (!options.dryRun) {
          var nm = readName();
          download(html, (nm ? nm + '的' : '') + '圣诞贺卡.html');
          toast('已生成 ' + sizeMB + 'MB 贺卡，检查浏览器下载栏', 4200);
        } else {
          toast('（自测模式）' + sizeMB + 'MB', 0);
        }
        return html;
      });
    }).catch(function (e) {
      toast('导出失败：' + (e && e.message ? e.message : e), 4000);
      throw e;
    });
  }

  /* ---------------- 按钮注入 ---------------- */

  function mount() {
    if (document.getElementById('__export_btn')) return;

    // 只在本地版显示：公网分享页上不该出现这个按钮
    var host = location.hostname;
    var isLocal = location.protocol === 'file:' || host === '127.0.0.1' || host === 'localhost' || host === '';
    if (!isLocal) return;

    var style = document.createElement('style');
    style.textContent = [
      '#__export_btn{position:fixed;left:32px;top:250px;z-index:60;',
      'display:inline-flex;align-items:center;gap:8px;padding:9px 16px;border-radius:999px;',
      'border:1px solid rgba(226,189,125,.5);background:rgba(8,20,28,.55);color:#efd9ad;',
      'font:13px/1 -apple-system,"Microsoft YaHei",sans-serif;letter-spacing:.06em;cursor:pointer;',
      'backdrop-filter:blur(8px);transition:all .22s;box-shadow:0 6px 22px rgba(0,0,0,.28)}',
      '#__export_btn:hover{border-color:#efd9ad;background:rgba(226,189,125,.16);box-shadow:0 8px 28px rgba(226,189,125,.22)}',
      '#__export_btn[disabled]{opacity:.55;cursor:default}',
      '#__export_toast{position:fixed;left:32px;top:300px;z-index:60;max-width:260px;',
      'padding:10px 14px;border-radius:10px;background:rgba(8,20,28,.9);color:#e8d6b4;',
      'font:12.5px/1.6 -apple-system,"Microsoft YaHei",sans-serif;border:1px solid rgba(226,189,125,.28);',
      'opacity:0;transform:translateY(6px);transition:all .25s;pointer-events:none}'
    ].join('');
    document.head.appendChild(style);

    var btn = document.createElement('button');
    btn.id = '__export_btn';
    btn.type = 'button';
    btn.innerHTML = '<span>⤓</span><span>导出分享贺卡</span>';
    btn.title = '把祝福语和照片打包成一个文件，发给朋友双击即可打开';
    document.body.appendChild(btn);

    var tip = document.createElement('div');
    tip.id = '__export_toast';
    document.body.appendChild(tip);

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (btn.disabled) return;
      btn.disabled = true;
      var label = btn.querySelector('span:last-child');
      label.textContent = '正在打包…';
      buildAndExport({}).catch(function () {}).then(function () {
        btn.disabled = false;
        label.textContent = '导出分享贺卡';
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }

  // 自测接口
  window.__exportCard = function (opts) { return buildAndExport(Object.assign({ dryRun: true }, opts || {})); };
  window.__buildCardHTML = buildCardHTML;
})();