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
/** 오류를 사람 말로 — 원래 코드는 콘솔에만 남긴다 (2026-12-20 디자인 검토) */
function errWhy(e) {
  try { console.warn(e); } catch (x) {}
  var c = String((e && (e.code || e.message)) || e || '');
  if (/permission/i.test(c)) return '권한이 없어요. 다시 로그인하거나 관리자에게 알려 주세요';
  if (/network|unavailable|offline|failed to fetch|timeout/i.test(c)) return '인터넷 연결을 확인하고 다시 시도해 주세요';
  return '잠시 뒤 다시 시도해 주세요';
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
/* 장소 목록: 한 줄에 하나. '# 이름' 줄은 묶음 제목(학급·특별실·일반실) */
var DEF_LOCS = [
  '# 학급',
  '1학년 1반', '1학년 2반', '2학년 1반', '2학년 2반', '3학년 1반', '3학년 2반',
  '4학년 1반', '4학년 2반', '5학년 1반', '5학년 2반', '6학년 1반', '6학년 2반',
  '도움반(동백 / 1층)', '도움반(느티나무 / 2층)',
  '# 특별실',
  'AI실', '과학실', '도서관', '교과전담실', 'Wee클래스(3층)', '강당', '방송실',
  '# 일반실',
  '교무실', '교장실', '행정실', '보건실'
].join('\n');
var LOC_GROUPS = ['학급', '특별실', '일반실'];
/** 묶음 제목이 없는 예전 목록을 이름으로 나누기 */
function guessLocGroup(l) {
  if (/학년|[0-9]+-[0-9]+|반\s*$|도움반|유치원/.test(l)) return '학급';
  if (/교무|교장|교감|행정|보건|상담실|숙직|당직|급식|조리|기사|주무관|회의실|연구실|현관|복도/.test(l)) return '일반실';
  return '특별실';
}
/** locs 글 → [{g:'학급', items:[…]}, …] (빈 묶음은 뺌) */
function locGroupsOf(text) {
  var lines = String(text || DEF_LOCS).split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
  var hasHead = lines.some(function (l) { return l.charAt(0) === '#'; });
  var out = [], cur = null, find = function (g) { for (var i = 0; i < out.length; i++) if (out[i].g === g) return out[i]; return null; };
  lines.forEach(function (l) {
    if (l.charAt(0) === '#') { var g = l.replace(/^#+\s*/, '') || '기타'; cur = find(g) || (out.push({ g: g, items: [] }), out[out.length - 1]); return; }
    if (hasHead) { if (!cur) { cur = { g: '기타', items: [] }; out.push(cur); } cur.items.push(l); return; }
    var gg = guessLocGroup(l), box = find(gg);
    if (!box) { box = { g: gg, items: [] }; out.push(box); }
    box.items.push(l);
  });
  if (!hasHead) out.sort(function (a, b) { return LOC_GROUPS.indexOf(a.g) - LOC_GROUPS.indexOf(b.g); });
  return out.filter(function (x) { return x.items.length; });
}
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
/* ── 증상별 '먼저 해 볼 것' (선생님이 증상을 고르면 바로 보여 주고, 보낸 뒤에도 다시 보여 준다)
   키: 기기 → 증상 이름(DEF_DEVS 의 증상과 같은 글자). 설정에서 새로 만든 증상은 다른 기기의 같은 이름 → 기기 기본(_) 순으로 찾는다 */
var TIPS = {
  pc: {
    _: ['전원을 완전히 끄고 1분 뒤 다시 켜 봐요', '본체 뒤 케이블이 헐겁지 않은지 꾹 눌러 봐요'],
    '전원 안 켜짐': ['멀티탭 스위치와 본체 전원 케이블을 확인해요', '본체 뒤 파워 스위치(I/O)가 켜져 있는지 봐요', '전원 버튼을 5초 길게 눌렀다가 다시 눌러요'],
    '부팅 안 됨(검은 화면)': ['모니터가 켜져 있고 입력(HDMI·DP)이 맞는지 확인해요', '꽂혀 있는 USB 메모리를 모두 빼고 다시 켜요', '전원을 완전히 끄고 1분 뒤 다시 켜요'],
    '느림·멈춤': ['다시 시작(재부팅)해요', '안 쓰는 프로그램과 인터넷 탭을 닫아요', '윈도우 업데이트 중이면 끝날 때까지 기다려요'],
    '소리 안 남': ['작업표시줄 🔊에서 음소거와 출력 장치를 확인해요', '스피커 전원과 볼륨 다이얼을 확인해요', 'TV로 소리를 내면 TV 볼륨도 확인해요'],
    '윈도우 비밀번호 초기화': ['Caps Lock과 한/영 상태를 확인하고 다시 넣어 봐요'],
    '교체·설치 요청': ['설치할 위치와 필요한 케이블(HDMI 등)을 자세히 적어 주세요']
  },
  monitor: {
    _: ['모니터 전원 불빛을 확인해요', '영상 케이블을 뺐다가 꾹 다시 꽂아요'],
    '화면 안 나옴': ['모니터 전원 불빛(초록·주황)을 확인해요', '모니터 메뉴에서 입력 소스(HDMI·DP)를 바꿔 봐요', '본체 뒤 영상 케이블을 뺐다가 꾹 다시 꽂아요'],
    '액정 깨짐': ['더 쓰지 말고 전원을 꺼 두세요', '깨진 부분 사진을 넣어 주시면 부품 준비가 빨라요'],
    '해상도·화면 크기 이상': ['바탕화면 오른쪽 클릭 → 디스플레이 설정 → "권장" 해상도를 골라요', '배율(%)을 100%나 125%로 바꿔 봐요'],
    '듀얼모니터 연결': ['윈도우키 + P → "확장"을 골라요', '두 번째 모니터의 전원과 케이블을 확인해요'],
    '전원 안 들어옴': ['모니터 전원 케이블과 멀티탭 스위치를 확인해요', '모니터 아래·뒤쪽 전원 버튼을 눌러 봐요'],
    '설치·이동 요청': ['옮길 위치와 원하는 날짜를 적어 주세요']
  },
  tv: {
    _: ['리모컨 "외부입력"으로 HDMI 번호를 바꿔 봐요', 'TV 전원을 껐다 켜요'],
    '컴퓨터 화면이 TV에 안 나옴': ['TV 리모컨 "외부입력"에서 HDMI 번호를 바꿔 봐요', '컴퓨터에서 윈도우키 + P → "복제"를 골라요', 'HDMI 케이블을 양쪽 다 뺐다가 다시 꽂아요'],
    '화면 깨짐·깜박임': ['HDMI 케이블을 꾹 다시 꽂아요', '컴퓨터 해상도를 1920×1080으로 맞춰 봐요'],
    '소리 안 남': ['TV 볼륨과 음소거를 확인해요', '컴퓨터 🔊 출력 장치를 TV로 골라요'],
    '리모컨 안 됨': ['리모컨 건전지를 바꿔 봐요', 'TV 본체 버튼으로 켜지는지 확인해요'],
    '연결선 점검': ['어느 선이 문제인지 사진을 넣어 주세요']
  },
  board: {
    _: ['전원을 끄고 1분 뒤 다시 켜요', '입력 소스(내장 PC·HDMI)를 확인해요'],
    '화면 안 나옴': ['입력 소스(내장 PC·HDMI)를 확인해요', '전원을 끄고 1분 뒤 다시 켜요'],
    '터치 안 됨·위치 어긋남': ['화면에 붙은 먼지·이물질을 닦아요', '설정에서 터치 보정(캘리브레이션)을 해 봐요', '외부 PC를 쓰면 USB 터치 케이블을 확인해요'],
    '전원 안 켜짐': ['옆·뒤쪽 메인 전원 스위치를 확인해요', '멀티탭 스위치를 확인해요'],
    '펜 인식 불량': ['다른 펜으로 써 봐요(펜 끝이 닳았을 수 있어요)', '펜 충전·건전지를 확인해요'],
    '소리 안 남': ['전자칠판 볼륨과 음소거를 확인해요', 'PC 🔊 출력 장치를 전자칠판으로 골라요']
  },
  tab: {
    _: ['기기를 다시 시작해 봐요'],
    '충전 안 됨': ['다른 충전기·케이블로 꽂아 봐요', '충전 단자 먼지를 살살 털어요'],
    '화면 파손': ['더 쓰지 말고 기기 번호와 사진을 넣어 주세요'],
    '와이파이 연결 안 됨': ['와이파이를 껐다 켜요', '기기를 다시 시작해요', '다른 기기는 잡히는지 확인해요'],
    '앱 설치·업데이트': ['필요한 앱 이름과 기기 대수를 적어 주세요'],
    '전원 안 켜짐': ['30분 넘게 충전한 뒤 전원 버튼을 길게 눌러요']
  },
  print: {
    _: ['프린터 전원을 껐다 켜요', '용지와 오류 불빛을 확인해요'],
    '출력 안 됨': ['프린터 전원·용지·오류 불빛을 확인해요', '설정 → 프린터에서 걸린 인쇄 문서를 지우고 다시 인쇄해요', '프린터를 껐다 켜요'],
    '줄 어긋남·번짐': ['프린터 메뉴의 "헤드 청소"·"정렬"을 해 봐요', '토너·잉크가 부족한지 확인해요'],
    '용지 걸림': ['전원을 끄고 걸린 종이를 천천히 당겨 빼요', '종이를 가지런히 다시 넣어요'],
    '스캔 설정': ['어느 PC에서 어디로(메일·폴더) 스캔할지 적어 주세요'],
    'PC 연결 요청': ['연결할 PC 위치와 프린터 이름을 적어 주세요'],
    '토너·잉크 교체': ['프린터 모델명이 보이게 사진을 넣어 주시면 빨라요']
  },
  net: {
    _: ['랜선을 뺐다가 다시 꽂아요', '기기를 다시 시작해요'],
    '인터넷 안 됨': ['다른 사이트도 안 열리는지 확인해요', '랜선을 뺐다가 다시 꽂아요', '옆 교실도 안 되면 함께 적어 주세요(학교 전체 문제일 수 있어요)'],
    '와이파이 안 잡힘': ['기기 와이파이를 껐다 켜요', '다른 기기는 잡히는지 확인해요'],
    '너무 느림': ['다시 시작해 봐요', '느린 시간대(예: 3교시)를 적어 주시면 원인 찾기에 좋아요'],
    '랜선·포트 추가': ['필요한 위치와 개수를 적어 주세요'],
    '장비 고정·이동': ['장비 사진을 넣어 주세요', '떨어질 위험이 있으면 그 아래로 학생이 지나가지 않게 해 주세요']
  },
  phone: {
    _: ['전화선을 뺐다가 다시 꽂아요'],
    '전화 안 됨': ['전화선을 뺐다가 다시 꽂아요', '전원 어댑터가 있는 전화기면 전원을 확인해요'],
    '잡음': ['수화기 선이 꼬였거나 헐거운지 확인해요'],
    '설치·이동 요청': ['옮길 위치를 적어 주세요']
  },
  sw: {
    _: ['다시 시작한 뒤 다시 해 봐요', '오류 화면을 사진으로 넣어 주세요'],
    '프로그램 설치': ['프로그램 이름과 받는 곳(사이트)을 적어 주세요'],
    '정품인증·실행 오류': ['다시 시작한 뒤 다시 실행해 봐요', '오류 화면을 사진으로 넣어 주세요'],
    '업무포털·사이트 오류': ['다른 브라우저(엣지·크롬·웨일)로 열어 봐요', '인터넷 사용 기록(캐시)을 지우고 다시 해 봐요', '오류 화면 사진을 넣어 주세요'],
    '내PC지킴이·보안점검': ['윈도우 업데이트를 먼저 끝내고 다시 점검해요', '안 되는 항목이 보이게 사진을 넣어 주세요'],
    '바이러스 의심': ['USB 메모리를 바로 빼고 다른 PC에 꽂지 마세요', '로그인·결제를 멈춰 주세요'],
    '메신저 설치': ['쓰는 메신저 이름을 적어 주세요']
  },
  etc: {
    _: ['자세히 칸에 위치·물품·날짜를 적어 주세요'],
    '물품 구입 요청': ['품목·수량·필요한 날짜를 적어 주세요(예산은 행정실 확인이 필요할 수 있어요)']
  }
};
/** 고른 기기·증상 → 해 볼 것 목록(겹치는 것 빼고 최대 6개) */
function tipsFor(dev, syms) {
  var out = [], add = function (a) { (a || []).forEach(function (t) { if (out.indexOf(t) < 0) out.push(t); }); };
  var D = TIPS[dev] || {};
  (syms || []).forEach(function (s) {
    if (D[s]) return add(D[s]);
    for (var k in TIPS) if (TIPS[k][s]) return add(TIPS[k][s]);   // 설정에서 다른 기기로 옮긴 증상
  });
  if (!out.length) add(D._ || ['전원을 껐다 켜 봐요', '케이블이 헐겁지 않은지 확인해요', '오류 화면을 사진으로 넣어 주세요']);
  return out.slice(0, 6);
}

var DEF_NAMES = '정보담당,기사님';
var DEF_AUTO = 3;     // 완료 뒤 선생님이 확인하지 않으면 며칠 뒤 자동 종결할지

/** config → 쓰기 좋은 모양. 빈 값은 기본값 */
function cfgOf(c) {
  c = c || {};
  var locGroups = locGroupsOf(c.locs || DEF_LOCS);
  var locs = []; locGroups.forEach(function (g) { locs = locs.concat(g.items); });
  var src = c.devs && Object.keys(c.devs).length ? c.devs : DEF_DEVS;
  var devs = Object.keys(src).map(function (k) {
    var d = src[k] || {};
    return { k: k, l: d.l || k, i: d.i || '🔧', o: Number(d.o) || 99, s: String(d.s || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean) };
  }).sort(function (a, b) { return a.o - b.o; });
  var names = String(c.names || DEF_NAMES).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  return {
    locsRaw: c.locs || '', locs: locs, locGroups: locGroups, devs: devs, names: names,
    auto: c.auto == null ? DEF_AUTO : Number(c.auto),
    gas: c.gas || '', tg: c.tg || '', school: c.school || '', migAt: c.migAt || 0
  };
}
function devOf(cfg, k) {
  for (var i = 0; i < cfg.devs.length; i++) if (cfg.devs[i].k === k) return cfg.devs[i];
  var d = DEF_DEVS[k];
  return d ? { k: k, l: d.l, i: d.i } : { k: k, l: k, i: '🔧' };
}

/* ── 장부(ldg/devs)의 기기 종류. rep = 수리 요청에서 고르는 기기(DEF_DEVS) 키 ── */
var TYPES = {
  pc:      { l: '컴퓨터',   i: '💻', rep: 'pc' },
  nb:      { l: '노트북',   i: '💼', rep: 'tab' },
  monitor: { l: '모니터',   i: '🖥️', rep: 'monitor' },
  tv:      { l: 'TV',       i: '📺', rep: 'tv' },
  board:   { l: '전자칠판', i: '🧑‍🏫', rep: 'board' },
  proj:    { l: '빔프로젝터', i: '📽️', rep: 'tv' },
  print:   { l: '프린터',   i: '🖨️', rep: 'print' },
  copier:  { l: '복사기',   i: '📠', rep: 'print' },
  etc:     { l: '기타',     i: '🧰', rep: 'etc' }
};
function devName(d) {
  var T = TYPES[d.t] || TYPES.etc;
  return T.l + (d.no ? ' ' + d.no + '번' : '') + ((d.mk || d.md) ? ' · ' + [d.mk, d.md].filter(Boolean).join(' ') : '');
}
function natCmp(a, b) { return String(a).localeCompare(String(b), 'ko', { numeric: true }); }
/** 장소 이름 견주기용: 띄어쓰기·괄호·기호를 뺀 글자 ('5학년1반' = '5학년 1반') */
function locKey(l) { return String(l || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, ''); }
/** 장부의 실 목록(ldg/places) → config.locs 글. 장소 목록의 원본은 장부이고 config.locs 는 그 사본이다 */
function locsText(places) {
  return LOC_GROUPS.map(function (g) {
    var it = (places || []).filter(function (p) { return p && p.n && (p.g || '특별실') === g; }).map(function (p) { return p.n; }).sort(natCmp);
    return it.length ? '# ' + g + '\n' + it.join('\n') : '';
  }).filter(Boolean).join('\n');
}

/* ── 노트북·토너 신청(ldg/ureqs)의 단계와 이름: 글자, 장부 알약 색(ledger.css .dp-*) ── */
var RST = { 'new': ['승인 대기', 'sub'], ok: ['서명 대기', 'late'], sg: ['서명 완료', 'ok'], done: ['완료', 'ok'], no: ['반려', 'unk'], cancel: ['취소', 'unk'] };
var RQ_OPEN = ['new', 'ok', 'sg'];
var RKIND = { toner: ['🖨️', '토너 신청'], loan: ['💼', '노트북 대여 신청'], back: ['↩️', '노트북 반납 신청'], keep: ['🔁', '노트북 계속 대여 신청'] };

/* ── 선생님 화면의 탭: 수리 요청·내 신청은 index.html, 내 교실·노트북은 ledger.html 이 그린다.
   선생님에게는 한 앱으로 보이게 두 화면이 같은 탭 줄을 쓴다(파일을 나눈 까닭: 급한 수리 요청이 장부 없이도 바로 떠야 해서) ── */
var T_TABS = [['write', '🔧', '수리 요청', 'index.html'], ['reqs', '📋', '내 신청', 'index.html', 'mine'], ['room', '🏠', '내 교실', 'ledger.html', 'mine'], ['nb', '💼', '노트북', 'ledger.html', 'nb']];
/** here = 지금 파일, on = 켜진 탭 키, n = {탭 키: 할 일 숫자}. 같은 파일 탭은 단추(data-tab), 다른 파일 탭은 링크 */
function tabsHtml(here, on, n) {
  return T_TABS.map(function (t) {
    var inn = '<i aria-hidden="true">' + t[1] + '</i>' + t[2] + (n && n[t[0]] ? '<span class="n">' + n[t[0]] + '</span>' : ''), cls = ' class="' + (t[0] === on ? 'on' : '') + '"';
    return t[3] === here ? '<button type="button" data-tab="' + (t[4] || t[0]) + '"' + cls + '>' + inn + '</button>' : '<a href="' + esc(pageURL(t[3], t[4] ? { tab: t[4] } : {})) + '"' + cls + '>' + inn + '</a>';
  }).join('');
}
/** 이름은 두 화면이 같이 쓴다(rp_name = 수리 요청, lg_me.name = 내 교실·노트북) */
function saveName(n) { store('rp_name', n); var me = store('lg_me'); if (n && me && me.name && me.name !== n) { me.name = n; store('lg_me', me); } }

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
 * ev: new(새 요청) · re(재요청) · done(완료) · closed(종결) · test(시험)
 * done·closed 는 GAS 가 관리자(정보담당)에게만, 본인이 한 것은 빼고 보낸다
 */
function notify(gas, id, ev, to) {
  if (!gas) return Promise.resolve(false);
  var body = { id: id || '', ev: ev || 'new' };
  if (to) body.to = to;                                       // 시험 알림: 받는 사람 이름
  return fetch(gas, {
    method: 'POST', mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  }).then(function () { return true; }, function (e) { console.warn('[notify]', e); return false; });
}

/**
 * 텔레그램 받는 사람 글 → [{name, id}] (GAS chatList 와 같은 규칙)
 * 한 줄에 하나 또는 쉼표로: '정보담당:5847009088' / 이름 없이 '5847009088' / 단톡방 '-100…'
 * bad: 모양이 틀린 줄들 (저장 전에 막는다)
 */
function parseTg(text) {
  var list = [], bad = [];
  String(text || '').split(/[\n,]/).forEach(function (c) {
    c = c.trim(); if (!c) return;
    var m = c.match(/^(.+?)\s*:\s*(-?\d{4,20})$/);
    if (m) { if (m[1].trim().length > 20) bad.push(c); else list.push({ name: m[1].trim(), id: m[2] }); }
    else if (/^-?\d{4,20}$/.test(c)) list.push({ name: '', id: c });
    else bad.push(c);
  });
  return { list: list, bad: bad };
}

/** 📨 다시 알림: 고른 열린 요청을 텔레그램으로 다시 보낸다. to = TG_CHAT 의 이름(빈칸이면 모두) */
function notifyResend(gas, ids, to) {
  if (!gas) return Promise.resolve(false);
  return fetch(gas, {
    method: 'POST', mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ev: 'resend', ids: ids, to: to || '' })
  }).then(function () { return true; }, function (e) { console.warn('[notifyResend]', e); return false; });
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
