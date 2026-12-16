/**
 * 기기 수리 요청 — 공통 도구 (선생님·처리자·설정 화면이 함께 쓴다)
 *
 *  - 시작 신호(fbReady), 연결 표시, 알림(toast), 저장(store), 글자 안전하게(esc), 창(openModal), 확인창(ask)
 *  - 상태(STATUS)와 흐름: 접수 → 처리중 → 완료 → 종결 (보류·반려·취소는 옆길)
 *  - 기본 장소·기기·증상 목록 (처리자가 ⚙️ 설정에서 바꾸면 config 값을 쓴다)
 *  - 날짜 글자, 경과일 배지, 사진 줄이기(shrinkPhoto), 텔레그램 알림 부르기(notify)
 *
 * 일반 스크립트(모듈 아님). node 시험용으로 맨 아래에서 module.exports 도 내보낸다.
 */
'use strict';

/* ── 시작 신호: fb.js(모듈)가 연결을 마치면 풀린다 ── */
var fbReady = (typeof window !== 'undefined')
  ? new Promise(function (res, rej) { window.__fbResolve = res; window.__fbReject = rej; })
  : null;
function setConn(ok) { var c = document.getElementById('conn'); if (c) c.classList.toggle('bad', !ok); }
if (typeof window !== 'undefined') window.setConn = setConn;

function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function store(k, v) {
  try {
    if (v === undefined) { var s = localStorage.getItem(k); return s == null ? null : JSON.parse(s); }
    if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
  } catch (e) { return null; }
}
function toast(msg, ms) {
  var t = $('toast'); if (!t) return;
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(t._h); t._h = setTimeout(function () { t.classList.add('hidden'); }, ms || 3200);
}
function baseURL() { return location.origin + location.pathname.replace(/[^/]*$/, ''); }
/** 다른 화면 주소: 기본 Firebase가 아니면 ?fb= 를 붙여 준다 */
function pageURL(page, params) {
  var p = new URLSearchParams(params || {});
  if (window.FB && window.FB.fbParam) p.set('fb', window.FB.fbParam);
  var s = p.toString();
  return baseURL() + page + (s ? '?' + s : '');
}
function pad2(n) { n = String(n); return n.length < 2 ? '0' + n : n; }

/** 창 열기: 내용 HTML → .modal 덮개. {el, close} 를 돌려준다 */
function openModal(html, opt) {
  opt = opt || {};
  var m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = '<div class="sheet' + (opt.wide ? ' wide' : '') + '">' + (opt.noClose ? '' : '<button class="x" type="button" aria-label="닫기">✕</button>') + html + '</div>';
  document.body.appendChild(m);
  document.body.classList.add('noscroll');
  function close() {
    if (m.parentNode) m.parentNode.removeChild(m);
    if (!document.querySelector('.modal')) document.body.classList.remove('noscroll');
    if (opt.onClose) opt.onClose();
  }
  var x = m.querySelector('.x'); if (x) x.onclick = close;
  if (!opt.noClose) m.addEventListener('click', function (e) { if (e.target === m) close(); });
  return { el: m, close: close };
}
/**
 * 확인창. opt.input 이 있으면 글 칸을 보여 주고 적은 글을 돌려준다(필수면 opt.need).
 * 돌려주는 값: 취소 → null, 확인 → true 또는 적은 글
 */
function ask(title, msg, opt) {
  opt = opt || {};
  return new Promise(function (res) {
    var done = false;
    var md = openModal('<h3>' + esc(title) + '</h3>' + (msg ? '<p class="ask-msg">' + msg + '</p>' : '') +
      (opt.input ? '<textarea class="ask-in" rows="3" maxlength="' + (opt.max || 300) + '" placeholder="' + esc(opt.input) + '"></textarea>' +
        (opt.chips ? '<div class="chips sm ask-chips">' + opt.chips.map(function (c) { return '<button type="button" class="chip">' + esc(c) + '</button>'; }).join('') + '</div>' : '') : '') +
      '<div class="row end"><button type="button" class="btn ghost" data-a="no">취소</button>' +
      '<button type="button" class="btn ' + (opt.danger ? 'danger' : 'main') + '" data-a="ok">' + esc(opt.ok || '확인') + '</button></div>',
      { onClose: function () { if (!done) res(null); } });
    var ta = md.el.querySelector('.ask-in');
    if (ta) {
      if (opt.value) ta.value = opt.value;
      setTimeout(function () { ta.focus(); }, 50);
      md.el.querySelectorAll('.ask-chips .chip').forEach(function (b) {
        b.onclick = function () { ta.value = (ta.value ? ta.value.replace(/\s+$/, '') + ', ' : '') + b.textContent; ta.focus(); };
      });
    }
    md.el.querySelector('[data-a=no]').onclick = function () { md.close(); };
    md.el.querySelector('[data-a=ok]').onclick = function () {
      var v = true;
      if (ta) {
        v = ta.value.trim();
        if (opt.need && !v) { ta.classList.add('shake'); setTimeout(function () { ta.classList.remove('shake'); }, 500); ta.focus(); return; }
      }
      done = true; md.close(); res(v);
    };
  });
}

/** Firebase 연결 실패 화면 */
function fbFail(err) {
  var code = String(err && (err.code || err.message) || err);
  var msg = code === 'NO_CONFIG'
    ? '이 주소에는 Firebase 연결 정보가 없어요. 담당 선생님이 알려 준 주소로 다시 들어와 주세요. (담당자라면 setup.html에서 연결부터 해 주세요)'
    : /operation-not-allowed|admin-restricted/.test(code)
      ? 'Firebase에서 "익명 로그인"이 꺼져 있어요. 설정 안내 2단계를 확인해 주세요.'
      : '연결하지 못했어요 (' + code + '). 인터넷을 확인하고 새로고침해 주세요.';
  document.body.innerHTML = '<div class="fail"><div class="fail-ico">🔧</div><h2>연결할 수 없어요</h2><p>' + esc(msg) + '</p>' +
    '<button class="btn main" onclick="location.reload()">새로고침</button></div>';
}

/* ────────────────────────────────────────────────────────────
   상태
   new 접수 → prog 처리중 → done 완료 → closed 종결(선생님 확인 또는 N일 지나 자동)
   hold 보류(사유 필수) · rej 반려(사유 필수) · cancel 선생님이 취소
   '열린 건' = new·prog·hold  → 처리 대기판에 남는다(누락 방지의 중심)
   ──────────────────────────────────────────────────────────── */
var STATUS = {
  'new':    { l: '접수',   ico: '📥', c: 'new' },
  'prog':   { l: '처리중', ico: '🔧', c: 'prog' },
  'hold':   { l: '보류',   ico: '⏸️', c: 'hold' },
  'done':   { l: '완료',   ico: '✅', c: 'done' },
  'closed': { l: '종결',   ico: '🔒', c: 'closed' },
  'rej':    { l: '반려',   ico: '↩️', c: 'rej' },
  'cancel': { l: '취소',   ico: '🚫', c: 'cancel' }
};
var OPEN_ST = ['new', 'prog', 'hold'];
function isOpen(st) { return OPEN_ST.indexOf(st) >= 0; }
function stPill(st, extra) {
  var s = STATUS[st] || { l: st, ico: '', c: 'hold' };
  return '<span class="st st-' + s.c + '">' + s.ico + ' ' + esc(s.l) + (extra ? ' ' + esc(extra) : '') + '</span>';
}
/** 기록(log) 종류 → 글자 */
var ACT = {
  'new': '요청 접수', seen: '처리자 확인', prog: '처리 시작', hold: '보류', done: '조치 완료', closed: '종결',
  rej: '반려', cancel: '요청 취소', reopen: '재요청', memo: '메모', plan: '방문 예정일', mig: '이관', edit: '고침'
};

/* ── 기본 목록 (⚙️ 설정에서 바꾸면 config 값이 이긴다) ── */
var DEF_LOCS = [
  '1학년 1반', '1학년 2반', '2학년 1반', '2학년 2반', '3학년 1반', '3학년 2반',
  '4학년 1반', '4학년 2반', '5학년 1반', '5학년 2반', '6학년 1반', '6학년 2반',
  '도움반(동백 / 1층)', '도움반(느티나무 / 2층)',
  '교무실', '교장실', '행정실', '보건실', '도서관', 'AI실', 'Wee클래스(3층)', '교과전담실', '과학실', '강당', '방송실'
].join('\n');
var DEF_DEVS = {
  pc:      { l: '컴퓨터',        i: '💻', o: 1,  s: '전원 안 켜짐|부팅 안 됨(검은 화면)|느림·멈춤|소리 안 남|윈도우 비밀번호 초기화|교체·설치 요청' },
  monitor: { l: '모니터',        i: '🖥️', o: 2,  s: '화면 안 나옴|액정 깨짐|해상도·화면 크기 이상|듀얼모니터 연결|전원 안 들어옴|설치·이동 요청' },
  tv:      { l: 'TV',            i: '📺', o: 3,  s: '컴퓨터 화면이 TV에 안 나옴|화면 깨짐·깜박임|소리 안 남|리모컨 안 됨|연결선 점검' },
  board:   { l: '전자칠판',      i: '🧑‍🏫', o: 4,  s: '화면 안 나옴|터치 안 됨·위치 어긋남|전원 안 켜짐|펜 인식 불량|소리 안 남' },
  tab:     { l: '노트북·태블릿', i: '📱', o: 5,  s: '충전 안 됨|화면 파손|와이파이 연결 안 됨|앱 설치·업데이트|전원 안 켜짐' },
  print:   { l: '프린터·복사기', i: '🖨️', o: 6,  s: '출력 안 됨|줄 어긋남·번짐|용지 걸림|스캔 설정|PC 연결 요청|토너·잉크 교체' },
  net:     { l: '인터넷·와이파이', i: '🌐', o: 7,  s: '인터넷 안 됨|와이파이 안 잡힘|너무 느림|랜선·포트 추가|장비 고정·이동' },
  phone:   { l: '내선전화',      i: '☎️', o: 8,  s: '전화 안 됨|잡음|설치·이동 요청' },
  sw:      { l: '프로그램·설정', i: '⚙️', o: 9,  s: '프로그램 설치|정품인증·실행 오류|업무포털·사이트 오류|내PC지킴이·보안점검|바이러스 의심|메신저 설치' },
  etc:     { l: '기타',          i: '🧰', o: 10, s: '물품 구입 요청|설치 요청|이동 요청' }
};
var DEF_NAMES = '정보담당,기사님';
var DEF_AUTO = 3;     // 완료 뒤 선생님이 확인하지 않으면 며칠 뒤 자동 종결할지

/** config → 쓰기 좋은 모양. 빈 값은 기본값 */
function cfgOf(c) {
  c = c || {};
  var locs = String(c.locs || DEF_LOCS).split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
  var src = c.devs && Object.keys(c.devs).length ? c.devs : DEF_DEVS;
  var devs = Object.keys(src).map(function (k) {
    var d = src[k] || {};
    return { k: k, l: d.l || k, i: d.i || '🔧', o: Number(d.o) || 99, s: String(d.s || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean) };
  }).sort(function (a, b) { return a.o - b.o; });
  var names = String(c.names || DEF_NAMES).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  return {
    locs: locs, devs: devs, names: names,
    auto: c.auto == null ? DEF_AUTO : Number(c.auto),
    gas: c.gas || '', school: c.school || '', migAt: c.migAt || 0
  };
}
function devOf(cfg, k) {
  for (var i = 0; i < cfg.devs.length; i++) if (cfg.devs[i].k === k) return cfg.devs[i];
  var d = DEF_DEVS[k];
  return d ? { k: k, l: d.l, i: d.i } : { k: k, l: k, i: '🔧' };
}

/* ── 날짜 ── */
var DAY = 86400000;
function fmtDate(ms) { var d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate(); }
function fmtDT(ms) {
  var d = new Date(ms), h = d.getHours();
  return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + (h < 12 ? '오전 ' : '오후 ') + ((h % 12) || 12) + ':' + pad2(d.getMinutes());
}
function fmtFull(ms) {
  var d = new Date(ms);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
/** 달력 날짜로 센 경과일 (어제 오후 = 1일) */
function daysSince(ms, now) {
  var a = new Date(ms), b = new Date(now || Date.now());
  a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0);
  return Math.round((b - a) / DAY);
}
function ago(ms, now) {
  var n = (now || Date.now()) - ms;
  if (n < 60000) return '방금';
  if (n < 3600000) return Math.floor(n / 60000) + '분 전';
  var d = daysSince(ms, now);
  if (d === 0) return Math.floor(n / 3600000) + '시간 전';
  if (d === 1) return '어제';
  return d + '일 전';
}
/** 열린 건의 경과일 배지: 3일↑ 노랑, 7일↑ 빨강 */
function ageBadge(ms, now) {
  var d = daysSince(ms, now);
  var c = d >= 7 ? 'age-red' : d >= 3 ? 'age-yel' : 'age-ok';
  return '<span class="age ' + c + '">' + (d === 0 ? '오늘' : d + '일째') + '</span>';
}

/** 화면에 보일 상태: 완료 뒤 auto일이 지나면 종결로 본다(처리자 화면이 실제로도 종결 처리함) */
function viewSt(q, cfg, now) {
  if (q.st === 'done' && cfg && cfg.auto > 0 && q.resAt && daysSince(q.resAt, now) >= cfg.auto) return 'closed';
  return q.st;
}

/** 요청 한 줄 요약: '💻 컴퓨터 · 부팅 안 됨' */
function reqLine(q, cfg) {
  var d = devOf(cfg, q.dev);
  return d.i + ' ' + esc(d.l) + ' · ' + esc(q.sym === '구글설문 이관' ? (q.txt || '').slice(0, 60) : q.sym);
}

/* ────────────────────────────────────────────────────────────
   사진 줄이기: 긴 변 1280px JPEG. 70만 자(약 50만 바이트)를 넘으면 더 줄인다.
   아이폰 HEIC 도 사파리가 열어 준다. 실패하면 null.
   ──────────────────────────────────────────────────────────── */
function loadImg(file) {
  if (window.createImageBitmap) {
    return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return loadImgEl(file); });
  }
  return loadImgEl(file);
}
function loadImgEl(file) {
  return new Promise(function (res, rej) {
    var u = URL.createObjectURL(file), im = new Image();
    im.onload = function () { URL.revokeObjectURL(u); res(im); };
    im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('그림을 열 수 없어요')); };
    im.src = u;
  });
}
function shrinkPhoto(file) {
  return loadImg(file).then(function (im) {
    var W = im.width, H = im.height, tries = [[1280, 0.72], [1024, 0.68], [800, 0.62], [640, 0.6]];
    for (var i = 0; i < tries.length; i++) {
      var s = Math.min(1, tries[i][0] / Math.max(W, H));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(W * s)); c.height = Math.max(1, Math.round(H * s));
      var g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // 투명 PNG 는 흰 바탕
      g.drawImage(im, 0, 0, c.width, c.height);
      var d = c.toDataURL('image/jpeg', tries[i][1]);
      if (d.indexOf('data:image/jpeg;base64,') === 0 && d.length <= 690000) return d;
    }
    return null;
  }).catch(function (e) { console.warn('[shrinkPhoto]', e); return null; });
}

/**
 * 텔레그램 알림: 처리자가 ⚙️ 설정에 넣은 GAS 주소로 '어떤 요청인지'만 보낸다.
 * 봇 토큰은 GAS에만 있다(공개 저장소에 두지 않음). GAS가 Firebase에서 요청을 직접 읽고 확인한 뒤 보낸다.
 * ev: new(새 요청) · re(재요청) · test(시험)
 */
function notify(gas, id, ev) {
  if (!gas) return Promise.resolve(false);
  return fetch(gas, {
    method: 'POST', mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ id: id || '', ev: ev || 'new' })
  }).then(function () { return true; }, function (e) { console.warn('[notify]', e); return false; });
}

/** CSV 한 칸 */
function csvCell(v) { v = String(v == null ? '' : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function downloadText(name, text, type) {
  var b = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
  var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

if (typeof module !== 'undefined') {
  module.exports = { STATUS: STATUS, isOpen: isOpen, cfgOf: cfgOf, devOf: devOf, daysSince: daysSince, viewSt: viewSt, DEF_DEVS: DEF_DEVS, DEF_LOCS: DEF_LOCS };
}
