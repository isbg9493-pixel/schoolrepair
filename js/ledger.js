/**
 * 기기 장부 (ledger.html) — 정보화기기 위치·연식·내용연수를 기기 한 대씩 관리한다
 *
 *  - 선생님: 처음 한 번 성함·우리 반·맡은 실(직책) → 🏠 내 교실(기기 확인·수리 신청·토너 신청) · 💼 노트북(대여 신청 → 서명 / 반납·계속 대여 신청 → 서명)
 *  - 👑 관리자(정보담당, 수리 처리판과 같은 관리자 PIN): 📊 현황 · 🗂️ 목록(실별·종류별) · 📷 촬영 · 💼 노트북 · ⚙️ 관리
 *  - 기기 상태: unk 미확인(조사 자료에서 옮김) → ok 확인됨 / keep 보관 / cand 불용 검토 / gone 불용 완료
 *    '수리 중'은 따로 저장하지 않고, 수리요청(reqs)에 이 기기 번호(did)로 열린 건이 있으면 화면에서 붙여 보여 준다
 *  - 내용연수: 취득일이 있으면 날짜까지, 없으면 연식으로 '추정'이라고 표시한다 (기준은 취득일)
 *
 * 이 파일은 화면과 '이 기기 안의 값(S)'만 다룬다. 저장은 DB.R(ledger-db.js = Firebase)이 맡는다.
 *   선생님이 하는 일(제출·신청)은 DB.R 의 함수가 바로 쓰고,
 *   관리자가 고친 것은 화면을 그릴 때마다 DB.commit() 이 '바뀐 것만' 찾아 한 번에 쓴다.
 */
'use strict';

/* 기기 종류(TYPES)·기기 이름(devName)·natCmp 는 common.js 에 있다 — 수리 요청 화면도 같은 이름을 쓴다 */
var TYPE_ORDER = ['pc', 'nb', 'monitor', 'tv', 'board', 'proj', 'print', 'copier', 'etc'];

/* ── 내용연수 표 ──
   출처: 조달청 고시 「내용연수」 [별표 1] 내용연수표(차량 제외) — 국가법령정보센터(law.go.kr)에 실린 별표에서 2026-12-29 에 옮김
        (시행 2025.1.1., 조달청고시 제2024-30호). 경남 학교업무 도움자료 「물품 업무 유의 사항 안내(재정과-30315, 2025.12.8.)」는
        품목별 표를 싣지 않고 "불용 결정 전에 조달청 고시를 직접 확인"하라고 안내한다(공문 예시의 LCD패널또는모니터 5년은 별표와 같다).
   ok=false 는 품목 분류에 따라 달라질 수 있어 물품대장(K-에듀파인)의 내용연수로 확인이 필요한 것.
   관리 탭에서 고칠 수 있다. 고시는 3년마다 다시 검토되므로 불용 결정 전에는 반드시 현행 고시·물품대장을 다시 본다 */
/* src = 근거(서버에 80자까지 저장), note = 물품대장으로 확인할 점(코드에만 있고 저장하지 않는다) */
var LIFE_SRC = '조달청 고시 내용연수 별표 1(2025.1.1. 시행) ';
var DEF_LIFE = {
  pc:      { y: 5, ok: true,  src: LIFE_SRC + '데스크톱컴퓨터 5년', note: '일체형컴퓨터로 올라 있는 것은 6년이에요.' },
  nb:      { y: 6, ok: true,  src: LIFE_SRC + '노트북컴퓨터 6년' },
  monitor: { y: 5, ok: true,  src: LIFE_SRC + 'LCD패널또는모니터 5년' },
  tv:      { y: 9, ok: true,  src: LIFE_SRC + '텔레비전 9년' },
  board:   { y: 8, ok: false, src: LIFE_SRC + '인터랙티브화이트보드 8년', note: '물품대장에 터치스크린모니터·영상정보디스플레이장치로 올라 있으면 7년이에요. 물품대장의 품명을 확인해 주세요.' },
  proj:    { y: 9, ok: true,  src: LIFE_SRC + '비디오프로젝터 9년' },
  print:   { y: 6, ok: false, src: LIFE_SRC + '레이저·다기능프린터 6년', note: '잉크젯프린터는 5년이에요. 잉크젯이 있으면 물품대장을 확인해 주세요.' },
  copier:  { y: 6, ok: true,  src: LIFE_SRC + '복사기·다기능복사기 6년' },
  etc:     { y: 0, ok: false, src: '' }
};

var DSTAT = {
  unk:  { l: '미확인',    c: 'unk' },
  ok:   { l: '확인됨',    c: 'ok' },
  keep: { l: '보관',      c: 'keep' },
  cand: { l: '불용 검토', c: 'cand' },
  gone: { l: '불용 완료', c: 'gone' }
};
var LOG_ACT = { seed: '조사 자료에서 옮김', sub: '촬영 제출', ok: '확인', edit: '고침', move: '위치 옮김', st: '상태 바꿈', loan: '대여', back: '반납', keep: '계속 대여', add: '새로 등록', rep: '수리 신청', fix: '수리 완료', toner: '토너' };

/* ────────────── 계산 (화면과 떨어져 있어서 node 로 시험할 수 있다) ────────────── */
function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function parseYmd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
/** 취득일 + n년. 2월 29일처럼 없는 날은 그 달 마지막 날로 */
function addYears(d, n) {
  var r = new Date(d.getFullYear() + n, d.getMonth(), d.getDate());
  if (r.getMonth() !== d.getMonth()) r = new Date(d.getFullYear() + n, d.getMonth() + 1, 0);
  return r;
}
/**
 * 내용연수 상태
 *  k: rent(임대) | nolife(표에 연수 없음) | nodate(취득일·연식 없음) | exact(취득일 기준) | est(연식 기준 추정)
 *  s: over 경과 | soon 1년 안 도래 | ok 여유 | '' 알 수 없음
 */
function lifeOf(d, life, now) {
  now = now || new Date();
  if (d.rent) return { k: 'rent', s: '', t: '임대 — 학교 물품 아님' };
  var L = (life || DEF_LIFE)[d.t] || {}, y = Number(L.y) || 0;
  if (!y) return { k: 'nolife', s: '', t: '내용연수 표에 아직 없음' };
  var a = parseYmd(d.acq);
  if (a) {
    var due = addYears(a, y), days = Math.ceil((due - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    return { k: 'exact', y: y, due: ymd(due), days: days, s: days <= 0 ? 'over' : days <= 365 ? 'soon' : 'ok',
      t: ymd(due) + (days <= 0 ? ' 도래 — ' + (-days) + '일 지남' : ' 도래 — ' + days + '일 남음') };
  }
  if (d.yr) {
    var dy = Number(d.yr) + y, cy = now.getFullYear();
    return { k: 'est', y: y, dueY: dy, s: dy < cy ? 'over' : dy <= cy + 1 ? 'soon' : 'ok',
      t: dy + '년 중 도래' + (dy < cy ? ' — 지남' : dy === cy ? ' — 올해' : dy === cy + 1 ? ' — 내년' : '') + ' (연식 기준 추정)' };
  }
  return { k: 'nodate', y: y, s: '', t: '취득일·연식을 몰라요' };
}
/** 경제적 수리한계 = {70/100 − 사용기간/(내용연수×2)} × 취득가격 (경남 학교업무 도움자료 물품·불용 항목) */
function repairLimit(d, life, now) {
  var L = (life || DEF_LIFE)[d.t] || {}, y = Number(L.y) || 0, a = parseYmd(d.acq), p = Number(d.price) || 0;
  if (!y || !a || !p) return null;
  var used = Math.max(0, ((now || new Date()) - a) / (365.25 * 86400000));
  return Math.max(0, Math.round((0.7 - used / (y * 2)) * p));
}

if (typeof module !== 'undefined') module.exports = { lifeOf: lifeOf, addYears: addYears, repairLimit: repairLimit, DEF_LIFE: DEF_LIFE };

/* ────────────── 이 기기 안의 값 ────────────── */
var S = {
  devs: {}, places: [], loans: {}, subs: {}, reqs: {}, reps: [], logs: {}, life: JSON.parse(JSON.stringify(DEF_LIFE)),
  apv: { ap: {}, pv: {} },            // 관리자만 받는 값: 실별 AP 번호, PC별 프라이버시아이
  prep: null,                        // 새 학년도 준비 중 {y} — 학급 이름을 바꾸는 동안. 이때 round 는 지난 조사 그대로
  round: null,                       // 학년도 조사 {y: 2027, at} — 없으면 처음 조사(조사 자료 확인)
  photos: { dev: {}, sub: {} },      // 한 번 받은 사진은 여기 둔다
  sigs: {},                           // 한 번 받은 서명(신청 id → PNG data URL). 서버에서는 본인과 관리자만 읽는다
  cfg: null,                          // 수리요청 앱 설정(config) — 텔레그램 알림 주소
  state: 'load',                      // load 불러오는 중 | rules 규칙 미게시 | ok
  isAdmin: false, admin: false,       // isAdmin = 관리자 PIN 통과, admin = 지금 관리자 화면을 보고 있음
  me: null, draft: null, editMe: false,
  tab: 'mine', room: '', lf: 'over', q: '', ht: '', view: 'room', back: null
};

/**
 * 저장 창구. 먼저 S 를 고치고(화면이 바로 바뀜) DB.R 이 있으면 서버에도 쓴다.
 * DB.R(원격)이 없으면 이 기기 안에서만 도는 연습 화면이 된다.
 */
var DB = {
  R: null, uid: 'me', canFix: true,
  newId: function (kind) { return DB.R ? DB.R.newId(kind) : kind.charAt(0) + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); },
  log: function (id, a, t) {
    var e = { at: nowMs(), who: who(), a: a }; if (t) e.t = String(t).slice(0, 300);
    (S.logs[id] = S.logs[id] || []).push(e);
    if (DB.R) DB.R.log(id, e);
  },
  /** 기기 고치기(관리자). 빈 값은 그 칸을 지운다 */
  saveDev: function (id, patch, a, t) {
    var d = S.devs[id]; Object.keys(patch).forEach(function (k) { if (patch[k] === '' || patch[k] == null) delete d[k]; else d[k] = patch[k]; });
    d.up = nowMs(); DB.log(id, a, t); return Promise.resolve();
  },
  addDev: function (d) { var id = DB.newId('dev'); d.id = id; d.at = d.up = nowMs(); S.devs[id] = d; DB.log(id, 'add'); return Promise.resolve(id); },
  /** 선생님 제출. photos 는 data URL 배열(최대 4장, 없으면 []). 첫 장이 대표 사진 */
  addSub: function (s, photos) {
    photos = (Array.isArray(photos) ? photos : photos ? [photos] : []).slice(0, MAX_SHOTS);
    s.id = DB.newId('sub'); s.at = nowMs(); s.by = DB.uid;
    if (photos.length) { s.ph = true; if (photos.length > 1) s.pn = photos.length; S.photos.sub[s.id] = photos; }
    S.subs[s.id] = s;
    if (s.dev) (S.logs[s.dev] = S.logs[s.dev] || []).push({ at: s.at, who: s.who, a: 'sub' });
    return DB.R ? DB.R.addSub(s, photos) : Promise.resolve();
  },
  /** 새 학년도 준비 시작·그만두기(관리자): 학급 이름을 바꾸는 동안 선생님 🏠 내 교실에는 '작업 중' 안내만 보인다.
      기기 상태는 아직 그대로라 그만두면 원래대로 돌아간다 */
  startPrep: function (y) { return DB.putRound({ y: y, at: -(S.round ? S.round.y : 0) }); },
  stopPrep: function () { return DB.putRound(S.round ? { y: S.round.y, at: 1 } : null); },
  /** 조사 열기(관리자): 기기 정보는 그대로 두고 '확인됨'만 '미확인'으로 돌린다 → 각 실에서 올해도 있는지 다시 확인.
      보관·불용 검토·불용 완료는 건드리지 않는다. 돌려놓은 대수를 돌려준다 */
  openRound: function (y) {
    var at = nowMs();
    return DB.putRound({ y: y, at: at }).then(function () { var n = 0; all().forEach(function (d) { if (d.st === 'ok') { d.st = 'unk'; d.up = at; n++; } }); return n; });
  },
  putRound: function (r) { return (DB.R ? DB.R.setRound(r) : Promise.resolve()).then(function () { setRoundState(r); }); },
  /** '여기 있어요'만 확인(선생님): 바로 확인됨. 예전 규칙이라 거절되면 빈 제출로 바꿔 보낸다 */
  confirmDev: function (id, who) {
    var d = S.devs[id], at = nowMs(), old = d.st; d.st = 'ok';
    (S.logs[id] = S.logs[id] || []).push({ at: at, who: who, a: 'sub', t: '여기 있어요 확인' });
    return (DB.R ? DB.R.confirmDev(id, who, at) : Promise.resolve()).then(null, function () {
      d.st = old; S.logs[id].pop();
      return DB.addSub({ loc: d.loc, t: d.t, v: {}, who: who, dev: id }, []);
    });
  },
  /** 내가 낸 제출 고치기·취소(선생님) */
  editSub: function (s, t, v) { var o = { t: s.t, v: s.v }; s.t = t; s.v = v; return (DB.R ? DB.R.editSub(s) : Promise.resolve()).then(null, function (e) { s.t = o.t; s.v = o.v; throw e; }); },
  cancelSub: function (id) { var o = S.subs[id]; delete S.subs[id]; delete S.photos.sub[id]; return (DB.R ? DB.R.cancelSub(id) : Promise.resolve()).then(null, function (e) { S.subs[id] = o; throw e; }); },
  /** 기기 지우기(관리자): 잘못 넣은 중복 기기를 장부에서 없앤다. 사진·이력도 함께 지워진다(commit 이 처리).
      수리 요청 기록(reqs)은 수리 요청 쪽 자료라 그대로 남고, 반납이 끝난 대여 기록도 남는다 */
  delDev: function (id) {
    delete S.devs[id]; delete S.logs[id]; delete S.photos.dev[id]; if (S.apv.pv) delete S.apv.pv[id];
  },
  dropSub: function (id) { delete S.subs[id]; delete S.photos.sub[id]; return Promise.resolve(); },
  saveLoan: function (id, patch) { var l = S.loans[id] || (S.loans[id] = { id: id, at: nowMs() }); Object.keys(patch).forEach(function (k) { if (patch[k] === '' || patch[k] == null) delete l[k]; else l[k] = patch[k]; }); return Promise.resolve(); },
  /** 토너·노트북 신청(선생님). 서명은 신청 때가 아니라 관리자가 승인한 뒤에 한다(signReq) */
  addReq: function (r) {
    r.id = DB.newId('req'); r.at = nowMs(); r.st = 'new'; r.who = meLabel(); r.by = DB.uid; S.reqs[r.id] = r;
    return DB.R ? DB.R.addReq(r) : Promise.resolve(r.id);
  },
  /** 승인된 내 신청에 서명(선생님): 서명 그림을 저장하고 신청을 '서명 완료(sg)'로 넘긴다 — 둘을 한 번에 */
  signReq: function (id, sig) {
    var r = S.reqs[id], old = r.st; r.st = 'sg'; S.sigs[id] = sig;
    return (DB.R ? DB.R.signReq(id, sig) : Promise.resolve()).then(null, function (e) { r.st = old; delete S.sigs[id]; throw e; });
  },
  /** 서명 받아 오기(본인·관리자만 읽힌다) → data URL 또는 null */
  sig: function (id) { return S.sigs[id] ? Promise.resolve(S.sigs[id]) : DB.R ? DB.R.sig(id) : Promise.resolve(null); },
  /** 관리자 화면에서 바로 받은 서명 저장 → 새 서명 id */
  putSig: function (d) { var id = DB.newId('req'); S.sigs[id] = d; return (DB.R ? DB.R.putSig(id, d) : Promise.resolve()).then(function () { return id; }, function (e) { delete S.sigs[id]; throw e; }); },
  /** 신청 상태 바꾸기: 선생님은 자기 신청 취소만, 관리자는 처리(완료·반려) */
  saveReq: function (id, patch) {
    Object.keys(patch).forEach(function (k) { S.reqs[id][k] = patch[k]; });
    return (DB.R && !S.isAdmin) ? DB.R.cancelReq(id) : Promise.resolve();
  },
  /** 수리 신청: 수리요청 앱(reqs)에 기기 번호(did)를 달아 접수한다 → {id, no} */
  addRep: function (q) {
    if (DB.R) return DB.R.addRep(q);
    var r = { id: DB.newId('rep'), no: S.reps.length + 1, loc: q.loc, dev: q.dev, did: q.did, sym: q.sym, txt: q.txt, urg: q.urg, at: nowMs(), st: 'new', by: DB.uid, name: S.me.name };
    S.reps.push(r); (S.logs[q.did] = S.logs[q.did] || []).push({ at: r.at, who: r.name, a: 'rep', t: q.sym });
    return Promise.resolve(r);
  },
  /* 사진은 S.photos[종류][id] 에 배열로 둔다. photo = 대표(첫 장)만, photosAll = n장 전부 */
  photo: function (kind, id) { var c = S.photos[kind][id]; return c && c.length ? Promise.resolve(c[0]) : DB.R ? DB.R.photo(kind, id) : Promise.resolve(null); },
  photosAll: function (kind, id, n) { var c = S.photos[kind][id]; return c && c.length >= (n || 1) ? Promise.resolve(c) : DB.R ? DB.R.photosAll(kind, id, n || 1) : Promise.resolve(c || []); },
  setPhoto: function (kind, id, data) { var a = (Array.isArray(data) ? data : [data]).slice(0, MAX_SHOTS); S.photos[kind][id] = a; return DB.R ? DB.R.setPhoto(kind, id, a) : Promise.resolve(); },
  /** 기기 카드를 열기 전에 이력을 받아 온다 */
  loadDev: function (id) { return DB.R ? DB.R.loadDev(id) : Promise.resolve(); },
  /** 라벨 사진 글자 읽기 → {mk, md, sn, yr} 또는 null(못 읽음·아직 연결 안 함) */
  readLabel: function (data, d) { return DB.R ? DB.R.readLabel(data, d) : Promise.resolve(null); },
  login: function () { return DB.R ? DB.R.login() : Promise.resolve(true); },
  saveLocs: function (t) { return DB.R ? DB.R.saveLocs(t) : Promise.resolve(); },
  commit: function () { return DB.R ? DB.R.commit() : Promise.resolve(); }
};
function nowMs() { return (typeof window !== 'undefined' && window.FB && window.FB.now) ? window.FB.now() : Date.now(); }
function who() { return S.admin ? '정보담당' : (S.me ? S.me.name : '선생님'); }
function isMine(x) { return !!x && x.by === DB.uid; }

/* ────────────── 화면 공통 ────────────── */
function all() { return Object.keys(S.devs).map(function (k) { return S.devs[k]; }); }
function alive(d) { return d.st !== 'gone'; }
var REP_OPEN = ['new', 'prog', 'hold'];
var REPST = { 'new': ['접수', 'sub'], prog: ['처리 중', 'rep'], hold: ['보류', 'unk'], done: ['완료', 'ok'], closed: ['완료', 'ok'], rej: ['반려', 'unk'], cancel: ['취소', 'unk'] };
/** 이 기기 번호(did)로 접수된 수리요청 */
function repsOf(id) { return S.reps.filter(function (r) { return r.did === id; }).sort(function (a, b) { return b.at - a.at; }); }
function repOpenFor(id) { return repsOf(id).filter(function (r) { return REP_OPEN.indexOf(r.st) >= 0; }); }
/** 기기 번호가 없던 예전 요청: 같은 실·같은 종류로 잇는다(참고용) */
function oldReps(d) {
  var k = (TYPES[d.t] || {}).rep;
  return S.reps.filter(function (r) { return !r.did && r.loc === d.loc && r.dev === k; }).sort(function (a, b) { return b.at - a.at; });
}
function pill(d) {
  var s = DSTAT[d.st] || DSTAT.unk, h = '<span class="dp dp-' + s.c + '">' + s.l + '</span>';
  if (repOpenFor(d.id).length) h += ' <span class="dp dp-rep">수리 중</span>';
  if (d.rent) h += ' <span class="dp dp-keep">임대</span>';
  return h;
}
function lifeTag(d) {
  var L = lifeOf(d, S.life);
  if (L.s === 'over') return '<span class="lt lt-over">내용연수 지남' + (L.k === 'est' ? '(추정)' : '') + '</span>';
  if (L.s === 'soon') return '<span class="lt lt-soon">' + (L.k === 'exact' ? L.days + '일 남음' : L.dueY + '년 도래(추정)') + '</span>';
  return '';
}
function devRow(d, opt) {
  opt = opt || {};
  var T = TYPES[d.t] || TYPES.etc, sub = [];
  if (opt.loc && d.loc) sub.push(d.loc);
  if (d.seat) sub.push(d.seat);
  if (d.yr) sub.push(d.yr + '년식');
  if (d.sn) sub.push('S/N ' + d.sn);
  return '<button type="button" class="dv" data-dev="' + d.id + '"><span class="dv-i" aria-hidden="true">' + T.i + '</span>' +
    '<span class="dv-m"><b>' + esc(devName(d)) + '</b><small>' + esc(sub.join(' · ')) + '</small></span>' +
    '<span class="dv-r">' + lifeTag(d) + pill(d) + '</span></button>';
}
function bindDevs(root) { root.querySelectorAll('[data-dev]').forEach(function (b) { b.onclick = function () { openDev(b.dataset.dev); }; }); }
/** <img data-ph="dev:아이디"> 를 찾아 사진을 받아 넣는다(목록은 가볍게, 사진은 보일 때만) */
function loadPhotos(root) {
  root.querySelectorAll('img[data-ph]').forEach(function (im) {
    var p = im.dataset.ph.split(':'); DB.photo(p[0], p[1]).then(function (d) { if (d) im.src = d; else im.alt = '사진을 불러오지 못했어요'; });
  });
  loadShots(root);
}
/** <div data-phs="dev:아이디:장수"> 에 사진 여러 장을 받아 넣는다 */
function loadShots(root) {
  root.querySelectorAll('[data-phs]').forEach(function (box) {
    var p = box.dataset.phs.split(':');
    DB.photosAll(p[0], p[1], Number(p[2]) || 1).then(function (a) {
      box.innerHTML = a.length ? a.map(function (d, i) { return '<img class="shot-img" src="' + d + '" alt="사진 ' + (i + 1) + '">'; }).join('') : '<p class="hint">사진을 불러오지 못했어요</p>';
    });
  });
}
var MAX_SHOTS = 4;   // 기기 한 대에 붙이는 사진 장수(라벨·앞모습·뒷면 등)
var BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

var TABS_T = [['mine', '🏠 내 교실'], ['nb', '💼 노트북']];   // 선생님: 이 파일이 그리는 탭. 탭 줄 전체는 common.js tabsHtml(수리 요청·내 신청은 index.html)
/* 📷 촬영 탭은 2026-12-30 뺌 — 목록 → 실 → [이 교실 기기 확인하기]와 같은 화면이라. 그 화면(shoot)은 탭 없이 그대로 쓴다 */
var TABS_A = [['home', '📊 현황'], ['rooms', '🗂️ 목록'], ['nb', '💼 노트북'], ['admin', '⚙️ 관리']];

function render() {
  var m = $('main'), nav = $('tabs');
  $('btnRole').textContent = S.admin ? '선생님 화면' : '👑 관리자';
  document.querySelector('.top-t b').textContent = S.admin ? '기기 장부' : '기기 수리·대여'; document.querySelector('.top-ico').textContent = S.admin ? '📒' : '🔧'; $('lnkRep').classList.toggle('hidden', !S.admin);   // 선생님은 탭으로 오간다
  $('who').textContent = S.admin ? '👑 관리자 — 고치기·반영·신청 처리' : S.me ? S.me.name + ' 선생님' : '정보화기기';
  if (S.state !== 'ok') { nav.classList.add('hidden'); drawState(m); return; }
  if (S.isAdmin) { settleKeeps(); DB.commit(); }   // 관리자가 고친 것을 서버에 쓴다(바뀐 것만). 서명이 끝난 계속 대여는 그 전에 마무리한다
  /* 학년도가 바뀌면 반·맡은 실도 바뀌므로 설정을 한 번 다시 확인받는다(예전 값은 채워 둔다) */
  var newYear = !!(S.me && S.round && S.me.ry !== S.round.y);
  var prep = !S.admin && S.prep && (S.tab !== 'nb' || !S.me);   // 학급 이름이 바뀌는 중이라 반을 고르거나 기기를 확인하면 안 된다
  var setup = !S.admin && !prep && (!S.me || S.editMe || newYear), tabs = S.admin ? TABS_A : TABS_T;
  if (!tabs.some(function (t) { return t[0] === S.tab; }) && !(S.admin && S.tab === 'shoot' && S.room)) S.tab = S.admin && S.tab === 'shoot' ? 'rooms' : tabs[0][0];
  /* 관리자가 할 일 = 승인 대기(new) + 서명이 끝나 건네주기·받기를 기다리는 것(sg). 서명 대기(ok)는 선생님 차례라 세지 않는다 */
  var mineTodo = function (r) { return r.st === 'new' || r.st === 'sg'; };
  var nA = Object.keys(S.subs).length + reqList(mineTodo).length, nNb = reqList(function (r) { return r.k !== 'toner' && mineTodo(r); }).length;
  var nSign = S.admin || !S.me ? 0 : reqList(function (r) { return isMine(r) && r.st === 'ok'; }).length;   // 선생님: 승인돼서 서명할 것
  var nDone = S.admin ? 0 : S.reps.filter(function (r) { return isMine(r) && viewSt(r, S.cfg, nowMs()) === 'done'; }).length;   // 수리가 끝나 '해결됐어요'를 기다리는 것
  nav.classList.remove('hidden'); nav.classList.toggle('adm', S.admin);
  $('tabsIn').innerHTML = !S.admin ? tabsHtml('ledger.html', S.tab === 'nb' ? 'nb' : 'room', { reqs: nDone, nb: nSign }) : tabs.map(function (t) {
    var n = t[0] === 'admin' ? nA : t[0] === 'nb' ? (S.admin ? nNb : nSign) : 0;
    return '<button type="button" data-tab="' + t[0] + '" class="' + (t[0] === S.tab ? 'on' : '') + '">' + t[1] + (n ? '<span class="n">' + n + '</span>' : '') + '</button>';
  }).join('');
  nav.querySelectorAll('button').forEach(function (b) { b.onclick = function () { go(b.dataset.tab); }; });
  if (!S.admin && !S.places.length) { nav.classList.add('hidden'); m.innerHTML = '<div class="empty"><b>🧰</b>아직 준비 중이에요.<br>정보담당 선생님이 기기 목록을 넣으면 쓸 수 있어요.</div>'; return; }
  if (prep) { S.draft = null; S.editMe = false; drawPrep(m); return; }
  if (setup) { drawSetup(m); return; }
  ({ mine: drawMine, home: drawHome, rooms: drawRooms, shoot: drawShoot, nb: drawNb, admin: drawAdmin })[S.tab](m);
  if (S.tab !== 'mine') bindDevs(m); else m.querySelectorAll('.dv-open[data-dev]').forEach(function (b) { b.onclick = function () { openDev(b.dataset.dev); }; });
  loadPhotos(m);
  if (S.admin && S.prep && S.tab !== 'admin') {   // 준비해 놓고 잊으면 선생님 화면이 계속 닫혀 있다 → 어느 탭에서든 알린다
    m.insertAdjacentHTML('afterbegin', '<button type="button" class="sg-alert" id="prepAlert">🛠️ ' + S.prep.y + '학년도 준비 중 — 선생님 내 교실이 닫혀 있어요<small>눌러서 이어 하기</small></button>');
    $('prepAlert').onclick = function () { go('admin'); $('roundCard').scrollIntoView({ block: 'start' }); };
  }
  /* ✍️ 서명 알림: 승인된 신청이 있으면 어느 탭에서든 맨 위에 띠를 보여 준다(휴대폰 알림은 보낼 수 없어서 화면을 열었을 때 눈에 띄게) */
  if (nSign && S.tab !== 'nb') {
    m.insertAdjacentHTML('afterbegin', '<button type="button" class="sg-alert" id="sgAlert">✍️ 서명할 것이 ' + nSign + '건 있어요<small>눌러서 서명하기</small></button>');
    $('sgAlert').onclick = function () { go('nb'); };
  }
}
/** 서버 값이 바뀌어서 다시 그릴 때: 무언가 적고 있으면 끝날 때까지 기다린다(적던 글·커서 보호) */
var _rt = 0;
function dataChanged() {
  clearTimeout(_rt);
  _rt = setTimeout(function tick() {
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && $('main').contains(a)) { _rt = setTimeout(tick, 1200); return; }
    render();
  }, 60);
}
function go(tab) { S.tab = tab; S.back = null; render(); window.scrollTo(0, 0); }
function drawState(m) {
  m.innerHTML = S.state === 'load' ? '<div class="loading">불러오는 중…</div>' :
    '<section class="card"><h2 class="h2">🛡️ 보안 규칙을 새로 게시해야 해요</h2><p>기기 장부는 새 저장 칸(<code>ldg</code>)을 써요. Firebase에 게시된 규칙이 예전 것이라 아직 읽을 수 없어요.</p>' +
    '<ol class="steps-ol"><li>수리 처리판 → ⚙️ 설정 → <b>🛡️ 규칙 확인</b>에서 [규칙 복사]를 눌러요. (또는 저장소의 <code>database.rules.json</code> 내용을 복사)</li><li>Firebase 콘솔 → Realtime Database → <b>규칙</b> 탭에 붙여 넣고 <b>게시</b>를 눌러요.</li><li>이 화면을 새로고침해요.</li></ol>' +
    '<div class="row end"><button type="button" class="btn main" onclick="location.reload()">새로고침</button></div></section>';
}

/* ────────────── 📊 현황 ────────────── */
function drawHome(m) {
  var every = all().filter(alive), has = TYPE_ORDER.filter(function (t) { return every.some(function (d) { return d.t === t; }); });
  if (S.ht && has.indexOf(S.ht) < 0) S.ht = '';
  var ds = S.ht ? every.filter(function (d) { return d.t === S.ht; }) : every, own = ds.filter(function (d) { return !d.rent; });
  var LS = S.ht ? (S.life[S.ht] || {}) : null;
  var conf = ds.filter(function (d) { return d.st !== 'unk'; }).length;
  var over = own.filter(function (d) { return lifeOf(d, S.life).s === 'over'; });
  var soon = own.filter(function (d) { return lifeOf(d, S.life).s === 'soon'; });
  var noDate = own.filter(function (d) { var k = lifeOf(d, S.life).k; return k === 'est' || k === 'nodate'; }).length;
  var pct = ds.length ? Math.round(conf / ds.length * 100) : 0;
  var byT = TYPE_ORDER.map(function (t) {
    var a = every.filter(function (d) { return d.t === t; }); if (!a.length) return '';
    var o = a.filter(function (d) { return lifeOf(d, S.life).s === 'over'; }).length, L = S.life[t] || {};
    return '<tr class="pick' + (S.ht === t ? ' on' : '') + '" data-ht="' + t + '" tabindex="0" role="button" aria-label="' + TYPES[t].l + '만 보기"><td>' + TYPES[t].i + ' ' + TYPES[t].l + '</td><td class="num">' + a.length + '</td><td class="num">' +
      a.filter(function (d) { return d.st !== 'unk'; }).length + '</td><td class="num">' + (L.y ? L.y + '년' + (L.ok ? '' : ' <span class="tag">확인 전</span>') : '<span class="tag">미입력</span>') +
      '</td><td class="num">' + (L.y ? (o || '–') : '–') + '</td></tr>';
  }).join('');
  var list = S.lf === 'over' ? over : soon;
  list = list.slice().sort(function (a, b) { return (a.yr || 9999) - (b.yr || 9999) || natCmp(a.loc, b.loc); });
  m.innerHTML =
    '<div class="chips sm types" role="group" aria-label="기기 종류 고르기"><button type="button" class="chip' + (S.ht ? '' : ' on') + '" data-ht="">전체 ' + every.length + '</button>' +
      has.map(function (t) { return '<button type="button" class="chip' + (S.ht === t ? ' on' : '') + '" data-ht="' + t + '">' + TYPES[t].i + ' ' + TYPES[t].l + ' ' + every.filter(function (d) { return d.t === t; }).length + '</button>'; }).join('') + '</div>' +
    '<div class="sum">' +
      '<div class="sum-b"><span>' + (S.ht ? TYPES[S.ht].l : '전체 기기') + '</span><b>' + ds.length + '</b><small class="muted">임대 ' + (ds.length - own.length) + '대 포함</small></div>' +
      '<div class="sum-b"><span>확인 끝남</span><b>' + pct + '<i>%</i></b><div class="bar"><u style="width:' + pct + '%"></u></div><small class="muted">' + conf + ' / ' + ds.length + '대</small></div>' +
      '<button type="button" class="sum-b' + (S.lf === 'over' ? ' on' : '') + '" data-lf="over"><span>내용연수 지남</span><b>' + over.length + '</b><small class="muted">불용 검토 가능</small></button>' +
      '<button type="button" class="sum-b' + (S.lf === 'soon' ? ' on' : '') + '" data-lf="soon"><span>1년 안 도래</span><b>' + soon.length + '</b><small class="muted">내년 예산에 참고</small></button>' +
    '</div>' +
    (LS && !LS.y ? '<div class="note warn">' + TYPES[S.ht].l + '은(는) 내용연수 표에 아직 숫자가 없어서 지남·도래를 계산하지 못해요. 관리 탭의 내용연수 표에 넣으면 바로 계산돼요.</div>' : '') +
    (noDate ? '<div class="note soft">취득일이 없는 기기 <b>' + noDate + '대</b>는 연식으로 <b>추정</b>했어요. 물품대장의 취득일을 넣으면 날짜까지 정확해져요. 내용연수가 지나도 쓸 수 있으면 계속 쓰는 것이 원칙이에요.</div>' : '') +
    '<section class="card"><h2 class="h2">' + (S.lf === 'over' ? '내용연수가 지난 ' : '1년 안에 도래하는 ') + (S.ht ? TYPES[S.ht].l : '기기') + ' <small>' + list.length + '대</small></h2>' +
      (list.length ? '<div class="dvs">' + list.map(function (d) { return devRow(d, { loc: 1 }); }).join('') + '</div>' : '<div class="empty"><b>👍</b>해당하는 기기가 없어요</div>') + '</section>' +
    '<section class="card"><h2 class="h2">종류별 <small>줄을 누르면 그 종류만 봐요</small></h2><div class="tb-wrap"><table class="tb"><thead><tr><th>종류</th><th class="num">대수</th><th class="num">확인</th><th class="num">내용연수</th><th class="num">지남</th></tr></thead><tbody>' + byT + '</tbody></table></div></section>';
  m.querySelectorAll('[data-lf]').forEach(function (b) { b.onclick = function () { S.lf = b.dataset.lf; render(); }; });
  m.querySelectorAll('[data-ht]').forEach(function (b) {
    var pick = function () { S.ht = (S.ht === b.dataset.ht && b.tagName === 'TR') ? '' : b.dataset.ht; render(); window.scrollTo(0, 0); };
    b.onclick = pick; b.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
  });
}

/* ────────────── 🏫 교실별 ────────────── */
function roomDevs(n) { return all().filter(function (d) { return alive(d) && d.loc === n; }).sort(function (a, b) { return TYPE_ORDER.indexOf(a.t) - TYPE_ORDER.indexOf(b.t) || natCmp(a.seat || '', b.seat || ''); }); }
function drawRooms(m) {
  var q = S.q.trim(), h = '<div class="find-row"><input id="q" type="search" placeholder="교실·모델·시리얼로 찾기" value="' + esc(S.q) + '" aria-label="찾기"></div>' +
    (q ? '' : '<div class="seg view"><button type="button" data-view="room" class="' + (S.view === 'room' ? 'on' : '') + '">🏫 실별</button><button type="button" data-view="type" class="' + (S.view === 'type' ? 'on' : '') + '">🧩 기기 종류별</button></div>');
  if (q) {
    var hit = all().filter(function (d) { return [d.loc, d.seat, d.mk, d.md, d.sn, TYPES[d.t].l, d.memo].join(' ').toLowerCase().indexOf(q.toLowerCase()) >= 0; });
    h += '<section class="card"><h2 class="h2">찾은 기기 <small>' + hit.length + '대</small></h2>' + (hit.length ? '<div class="dvs">' + hit.slice(0, 80).map(function (d) { return devRow(d, { loc: 1 }); }).join('') + '</div>' + (hit.length > 80 ? '<p class="hint">80대까지만 보여요. 낱말을 더 적어 주세요.</p>' : '') : '<div class="empty"><b>🔎</b>찾는 기기가 없어요</div>') + '</section>';
  } else if (S.view === 'type') {
    h += '<div class="rooms">' + TYPE_ORDER.map(function (t) {
      var ds = typeDevs(t); if (!ds.length) return '';
      var c = ds.filter(function (d) { return d.st !== 'unk'; }).length, o = ds.filter(function (d) { return lifeOf(d, S.life).s === 'over'; }).length, pc = Math.round(c / ds.length * 100);
      var nr = {}; ds.forEach(function (d) { if (d.loc) nr[d.loc] = 1; });
      return '<button type="button" class="room" data-type="' + t + '"><b>' + TYPES[t].i + ' ' + TYPES[t].l + '</b><span>' + ds.length + '대 · ' + Object.keys(nr).length + '곳' + (o ? ' · <em>지남 ' + o + '</em>' : '') + '</span>' +
        '<div class="bar"><u style="width:' + pc + '%"></u></div><small>확인 ' + c + ' / ' + ds.length + '</small></button>';
    }).join('') + '</div>';
  } else {
    /* 조사 진행: 제출해 두고 반영을 기다리는 것도 보이게 한다(반영 전에는 '확인'으로 안 세어져서 안 한 실처럼 보였다) */
    var sbd = subbedIds(), idle = [], waitN = 0;
    S.places.forEach(function (p) { var ds = roomDevs(p.n); if (!ds.length) return; var w = ds.filter(function (d) { return d.st === 'unk' && sbd[d.id]; }).length; waitN += w; if (!w && !ds.some(function (d) { return d.st !== 'unk'; })) idle.push(p.n); });
    var todo = S.admin ? roomsTodo('') : [];
    if (S.admin) h += '<div class="note">' + (waitN ? '📮 선생님 제출 <b>' + waitN + '대</b>가 반영을 기다려요(⚙️ 관리에서 반영). ' : '') + (idle.length ? '아직 손대지 않은 실 <b>' + idle.length + '곳</b>: ' + esc(idle.slice(0, 12).join(', ')) + (idle.length > 12 ? ' 외 ' + (idle.length - 12) + '곳' : '') : '모든 실이 조사를 시작했어요 👍') +
      (todo.length ? '<div class="row end"><button type="button" class="btn sm main" id="rsGo">🛠️ 남은 실 ' + todo.length + '곳 차례로 세팅하기</button></div>' : '') + '</div>';
    ['학급', '특별실', '일반실'].forEach(function (g) {
      var ps = S.places.filter(function (p) { return p.g === g; }); if (!ps.length) return;
      h += '<h2 class="h2 out">' + g + '</h2><div class="rooms">' + ps.map(function (p) {
        var ds = roomDevs(p.n), c = ds.filter(function (d) { return d.st !== 'unk'; }).length, o = ds.filter(function (d) { return lifeOf(d, S.life).s === 'over'; }).length;
        var w = ds.filter(function (d) { return d.st === 'unk' && sbd[d.id]; }).length;
        var pc = ds.length ? Math.round((c + w) / ds.length * 100) : 0;
        return '<button type="button" class="room" data-room="' + esc(p.n) + '"><b>' + esc(p.n) + '</b><span>' + ds.length + '대' + (o ? ' · <em>지남 ' + o + '</em>' : '') + '</span>' +
          '<div class="bar"><u style="width:' + pc + '%"></u></div><small>확인 ' + c + ' / ' + ds.length + (w ? ' · 제출 ' + w : '') + '</small></button>';
      }).join('') + '</div>';
    });
  }
  m.innerHTML = h;
  var inp = $('q'); inp.oninput = function () { S.q = inp.value; clearTimeout(inp._t); inp._t = setTimeout(function () { render(); var n = $('q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  if ($('rsGo')) $('rsGo').onclick = function () { S.room = roomsTodo('')[0] || ''; go(S.room ? 'shoot' : 'rooms'); };
  m.querySelectorAll('[data-room]').forEach(function (b) { b.onclick = function () { openRoom(b.dataset.room); }; });
  m.querySelectorAll('[data-type]').forEach(function (b) { b.onclick = function () { openType(b.dataset.type); }; });
  m.querySelectorAll('[data-view]').forEach(function (b) { b.onclick = function () { S.view = b.dataset.view; render(); }; });
}
function typeDevs(t) { return all().filter(function (d) { return alive(d) && d.t === t; }).sort(function (a, b) { return (a.no || 0) - (b.no || 0) || natCmp(a.loc || 'ㅎ', b.loc || 'ㅎ') || natCmp(a.seat || '', b.seat || ''); }); }
/** 한 종류의 기기를 교실 묶음으로 보여 준다. f: '' 전체 | over 내용연수 지남 | unk 미확인 */
function openType(t, f) {
  f = f || '';
  var allT = typeDevs(t), ds = allT.filter(function (d) { return f === 'over' ? lifeOf(d, S.life).s === 'over' : f === 'unk' ? d.st === 'unk' : true; });
  var cnt = { '': allT.length, over: allT.filter(function (d) { return lifeOf(d, S.life).s === 'over'; }).length, unk: allT.filter(function (d) { return d.st === 'unk'; }).length };
  var by = {}, order = []; ds.forEach(function (d) { var k = d.loc || '보관·대여'; if (!by[k]) { by[k] = []; order.push(k); } by[k].push(d); });
  var md = openModal('<h3>' + TYPES[t].i + ' ' + TYPES[t].l + ' <small class="muted">' + allT.length + '대</small></h3>' +
    '<div class="chips sm">' + [['', '전체'], ['over', '내용연수 지남'], ['unk', '미확인']].map(function (x) { return '<button type="button" class="chip' + (f === x[0] ? ' on' : '') + '" data-f="' + x[0] + '">' + x[1] + ' ' + cnt[x[0]] + '</button>'; }).join('') + '</div>' +
    (ds.length ? order.map(function (k) { return '<h4 class="h4">' + esc(k) + ' <small>' + by[k].length + '대</small></h4><div class="dvs">' + by[k].map(function (d) { return devRow(d); }).join('') + '</div>'; }).join('') : '<div class="empty"><b>👍</b>해당하는 기기가 없어요</div>'), { wide: true });
  md.el.querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { md.close(); openType(t, b.dataset.f); }; });
  md.el.querySelectorAll('[data-dev]').forEach(function (x) { x.onclick = function () { md.close(); S.back = function () { openType(t, f); }; openDev(x.dataset.dev); }; });
}
/** 기기 지우기 확인창. 빌려준 노트북·수리 중인 기기는 먼저 알려 준다. 지우면 after() 를 부른다 */
function askDelDev(id, after) {
  var d = S.devs[id]; if (!d) return;
  var lent = Object.keys(S.loans).some(function (k) { var l = S.loans[k]; return l.dev === id && !l.to; });
  if (lent) { toast('빌려준 노트북이에요. 먼저 반납 처리를 해 주세요', 3500); return; }
  var fixing = repOpenFor(id).length, sub = Object.keys(S.subs).filter(function (k) { return S.subs[k].dev === id; });
  ask('이 기기를 장부에서 지울까요?', '<b>' + esc(d.loc || '') + ' · ' + esc(devName(d)) + (d.seat ? ' (' + esc(d.seat) + ')' : '') + '</b><br>' + esc([d.mk, d.md, d.yr ? d.yr + '년' : ''].filter(Boolean).join(' ') || '정보 없음') +
    '<br><br>잘못 넣은 기기나 겹치는 기기를 없앨 때만 써요. 사진과 이력도 함께 지워지고 <b>되돌릴 수 없어요.</b> 버리는 기기는 지우지 말고 [상태 바꾸기]에서 불용으로 바꿔 주세요.' +
    (fixing ? '<br><br>⚠️ 진행 중인 수리 요청이 ' + fixing + '건 있어요. 요청은 수리 요청 화면에 그대로 남아요.' : '') + (sub.length ? '<br><br>⚠️ 선생님이 낸 확인 제출 ' + sub.length + '건도 함께 지워져요.' : ''), { ok: '지우기', danger: true }).then(function (v) {
    if (!v) return;
    sub.forEach(function (k) { DB.dropSub(k); });
    DB.delDev(id); toast('장부에서 지웠어요'); if (after) after(); render();
  });
}
function openRoom(n) {
  var p = S.places.filter(function (x) { return x.n === n; })[0] || {}, ds = roomDevs(n);
  var md = openModal('<h3>' + esc(n) + ' <small class="muted">' + ds.length + '대</small></h3>' +
    (S.admin && S.apv.ap[n] ? '<p class="hint">AP 번호 ' + esc(S.apv.ap[n]) + ' <span class="tag">관리자만 보임</span></p>' : '') +
    (ds.length ? '<div class="dvs">' + ds.map(function (d) { return S.admin ? '<div class="dv-del">' + devRow(d) + '<button type="button" class="btn sm ghost" data-del="' + d.id + '" aria-label="' + esc(devName(d)) + ' 지우기">🗑️</button></div>' : devRow(d); }).join('') + '</div>' : '<div class="empty"><b>📦</b>등록된 기기가 없어요</div>') +
    (S.admin ? '<p class="hint">🗑️ 는 잘못 넣은 기기·겹치는 기기를 장부에서 지워요.</p><div class="row end"><button type="button" class="btn main" id="rShoot">🛠️ 이 실 대신 세팅하기</button></div>' : '<p class="hint">기기를 누르면 대신 확인할 수 있어요.</p>'), { wide: true });
  /* 기기 카드를 열 땐 이 창을 닫고, 카드를 닫으면 교실 목록을 새로 그려 다시 연다(고친 내용이 바로 보이게) */
  md.el.querySelectorAll('[data-dev]').forEach(function (x) { x.onclick = function () { md.close(); S.back = function () { openRoom(n); }; openDev(x.dataset.dev); }; });
  md.el.querySelectorAll('[data-del]').forEach(function (x) { x.onclick = function () { askDelDev(x.dataset.del, function () { md.close(); openRoom(n); }); }; });
  var rs = md.el.querySelector('#rShoot'); if (rs) rs.onclick = function () { md.close(); S.room = n; go('shoot'); };
}

/* ────────────── 🛠️ 실 세팅(관리자) ────────────── */
/** 그 실에서 아직 아무도 확인하지 않은 기기(선생님이 낸 제출은 뺀다) */
function roomLeft(n) { var sb = subbedIds(); return roomDevs(n).filter(function (d) { return d.st === 'unk' && !sb[d.id]; }); }
/** 목록 화면과 같은 차례(학급 → 특별실 → 일반실)로, n 다음부터 한 바퀴 돌며 확인할 기기가 남은 실 */
function roomsTodo(n) {
  var L = []; LOC_GROUPS.forEach(function (g) { S.places.forEach(function (p) { if (p.g === g) L.push(p.n); }); });
  var i = L.indexOf(n) + 1;
  return L.slice(i).concat(L.slice(0, i)).filter(function (x) { return x !== n && roomLeft(x).length; });
}
/** 선생님 대신 정보담당이 한 실을 통째로 세팅한다: 줄마다 한 번 눌러 확인, 남은 것 모두 확인, 없는 기기 정리, 여러 대 한꺼번에 추가, 다음 실로.
    선생님 설정(이름·맡은 실)은 그 선생님 기기에만 있어서 여기서 건드리지 않는다 — 안 해도 장부는 채워진다 */
function drawRoomSet(m) {
  var n = S.room, ds = roomDevs(n), left = roomLeft(n), next = roomsTodo(n), nsub = Object.keys(S.subs).filter(function (k) { var s = S.subs[k]; return s.loc === n && !(s.dev && S.devs[s.dev]); }).length;
  var c = ds.length - ds.filter(function (d) { return d.st === 'unk'; }).length, pc = ds.length ? Math.round(c / ds.length * 100) : 0;
  m.innerHTML = '<section class="card rset"><div class="bar-row"><h2 class="h2">🛠️ ' + esc(n) + ' <small>' + ds.length + '대 · 확인 ' + c + '</small></h2><button type="button" class="btn sm ghost" id="chg">← 목록으로</button></div>' +
    '<div class="bar"><u style="width:' + pc + '%"></u></div>' +
    '<p class="hint">선생님 대신 여기서 바로 장부에 넣어요. 실제로 있는 기기는 <b>✅ 있어요</b>만 누르면 돼요. 모델·사진은 나중에 넣어도 돼요.</p>' +
    (nsub ? '<div class="note">📮 이 실에서 선생님이 새로 추가한 기기 ' + nsub + '건이 기다려요. ⚙️ 관리에서 반영하거나 합쳐 주세요.</div>' : '') +
    (left.length > 1 ? '<div class="row"><button type="button" class="btn main" id="rsAll">✅ 남은 ' + left.length + '대 모두 있어요</button></div>' : '') +
    (ds.length ? '<div class="dvs rs">' + ds.map(function (d) {
      var sb = subOf(d.id);
      return '<div class="dv shoot"><button type="button" class="dv-open" data-dev="' + d.id + '"><span class="dv-i" aria-hidden="true">' + TYPES[d.t].i + '</span><span class="dv-m"><b>' + esc(devName(d)) + '</b><small>' + esc([d.seat || '함께 쓰는 기기', d.yr ? d.yr + '년식' : '', d.mk || d.md ? '' : '모델 모름'].filter(Boolean).join(' · ')) + '</small></span></button>' +
        '<span class="dv-r">' + (sb ? '<button type="button" class="btn sm main" data-apply="' + sb.id + '">📮 선생님 제출 반영</button>' :
          d.st === 'unk' ? '<button type="button" class="btn sm main" data-here="' + d.id + '">✅ 있어요</button><button type="button" class="btn sm ghost" data-gone="' + d.id + '">없어요</button>' : pill(d)) +
          '<button type="button" class="btn sm ghost" data-shoot="' + d.id + '" aria-label="' + esc(devName(d)) + ' 사진·정보 넣기">📷 정보</button></span></div>';
    }).join('') + '</div>' : '<div class="empty"><b>📦</b>등록된 기기가 없어요.<br>아래에서 있는 기기를 더해 주세요.</div>') +
    '<div class="row end"><button type="button" class="btn ghost" id="rsPlace">🪑 실 이름·직책</button><button type="button" class="btn ghost" id="addNew">📷 한 대 추가</button><button type="button" class="btn" id="rsMany">➕ 여러 대 추가</button></div>' +
    (next.length ? '<button type="button" class="btn wide ' + (left.length ? 'ghost' : 'main') + '" id="rsNext">다음 실: ' + esc(next[0]) + ' → <small>남은 실 ' + next.length + '곳</small></button>' :
      '<p class="muted">' + (left.length ? '여기가 마지막 실이에요.' : '모든 실을 다 했어요 👍') + '</p>') + '</section>';
  $('chg').onclick = function () { S.room = ''; S.tab = 'rooms'; render(); window.scrollTo(0, 0); };
  $('addNew').onclick = function () { openShoot(null); };
  $('rsMany').onclick = function () { openAddMany(n); };
  $('rsPlace').onclick = function () { editPlace(n); };
  if ($('rsNext')) $('rsNext').onclick = function () { S.room = next[0]; render(); window.scrollTo(0, 0); };
  if ($('rsAll')) $('rsAll').onclick = function () {
    var ids = left.map(function (d) { return d.id; });
    ask(esc(n) + '의 남은 기기 ' + ids.length + '대가 모두 있나요?', '적혀 있는 정보는 그대로 두고 <b>확인됨</b>으로 바꿔요. 없는 기기가 있으면 먼저 [없어요]로 정리해 주세요.', { ok: '모두 있어요' }).then(function (v) {
      if (!v) return;
      ids.forEach(function (id) { if (S.devs[id] && S.devs[id].st === 'unk') DB.saveDev(id, { st: 'ok' }, 'ok', '정보담당이 대신 확인'); });
      toast(ids.length + '대를 확인했어요 ✅'); render();
    });
  };
  m.querySelectorAll('[data-here]').forEach(function (b) { b.onclick = function () { DB.saveDev(b.dataset.here, { st: 'ok' }, 'ok', '정보담당이 대신 확인'); render(); }; });
  m.querySelectorAll('[data-gone]').forEach(function (b) { b.onclick = function () { openNotHere(b.dataset.gone); }; });
  m.querySelectorAll('[data-shoot]').forEach(function (b) { b.onclick = function () { openShoot(b.dataset.shoot); }; });
  m.querySelectorAll('[data-apply]').forEach(function (b) { b.onclick = function () { b.disabled = true; applySub(S.subs[b.dataset.apply]).then(function () { toast('장부에 반영했어요 ✅'); render(); }, function (e) { b.disabled = false; toast('반영하지 못했어요. ' + errWhy(e), 4500); }); }; });
}
/** 장부에는 있는데 그 실에 없는 기기: 어디로 갔는지에 따라 정리한다 */
function openNotHere(id) {
  var d = S.devs[id];
  var md = openModal('<h3>이 기기가 없나요?</h3><p class="hint">' + esc(d.loc) + ' · ' + esc(devName(d)) + (d.seat ? ' · ' + esc(d.seat) : '') + '</p><div class="nh">' +
    '<button type="button" class="btn wide" data-n="move">🚚 다른 실에 있어요</button><button type="button" class="btn wide" data-n="st">📦 보관 중이거나 버릴 거예요</button><button type="button" class="btn wide ghost" data-n="del">🗑️ 잘못 적힌 기기예요 (지우기)</button></div>');
  md.el.querySelectorAll('[data-n]').forEach(function (b) { b.onclick = function () { md.close(); ({ move: function () { moveDev(id, true); }, st: function () { setStat(id, true); }, del: function () { askDelDev(id); } })[b.dataset.n](); }; });
}
/** 여러 대 한꺼번에 추가(관리자): 종류마다 몇 대인지만 세고, 학교에 이미 있는 모델이면 골라서 같이 넣는다 */
function openAddMany(n) {
  var cnt = {}, mod = {}, MAXN = 40, models = {};
  TYPE_ORDER.forEach(function (t) {
    var g = {}; typeDevs(t).forEach(function (d) { if (!d.mk && !d.md) return; var k = [d.mk || '', d.md || '', d.yr || ''].join('|'); (g[k] = g[k] || { mk: d.mk, md: d.md, yr: d.yr, n: 0 }).n++; });
    models[t] = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 30); cnt[t] = 0;
  });
  var md = openModal('<h3>➕ ' + esc(n) + '에 여러 대 추가</h3><p class="hint">장부 목록에 없는 기기만 세어 주세요. 바로 <b>확인됨</b>으로 들어가요.</p><div id="amB"></div>', { wide: true });
  function draw() {
    var sum = 0; TYPE_ORDER.forEach(function (t) { sum += cnt[t]; });
    var b = md.el.querySelector('#amB');
    b.innerHTML = '<div class="am">' + TYPE_ORDER.map(function (t) {
      var has = roomDevs(n).filter(function (d) { return d.t === t; }).length;
      return '<div class="am-r' + (cnt[t] ? ' on' : '') + '"><span class="am-l">' + TYPES[t].i + ' <b>' + TYPES[t].l + '</b>' + (has ? ' <small class="muted">지금 ' + has + '대</small>' : '') + '</span>' +
        '<span class="am-c"><button type="button" class="btn" data-d="-1" data-t="' + t + '" aria-label="' + TYPES[t].l + ' 한 대 빼기"' + (cnt[t] ? '' : ' disabled') + '>−</button><b aria-live="polite">' + cnt[t] + '</b><button type="button" class="btn" data-d="1" data-t="' + t + '" aria-label="' + TYPES[t].l + ' 한 대 더하기"' + (cnt[t] < MAXN ? '' : ' disabled') + '>＋</button></span>' +
        (cnt[t] && models[t].length ? '<select data-m="' + t + '" aria-label="' + TYPES[t].l + ' 모델"><option value="">모델은 나중에 (선택)</option>' + models[t].map(function (x, i) { return '<option value="' + i + '"' + (mod[t] === i ? ' selected' : '') + '>' + esc([x.mk, x.md].filter(Boolean).join(' ') + (x.yr ? ' · ' + x.yr + '년' : '')) + '</option>'; }).join('') + '</select>' : '') + '</div>';
    }).join('') + '</div><div class="row end"><button type="button" class="btn main big" id="amOk"' + (sum ? '' : ' disabled') + '>' + (sum ? sum + '대 ' : '') + '장부에 넣기</button></div>';
    b.querySelectorAll('[data-d]').forEach(function (x) { x.onclick = function () {
      var t = x.dataset.t, d = x.dataset.d; cnt[t] = Math.max(0, Math.min(MAXN, cnt[t] + Number(d))); draw();
      var f = md.el.querySelector('[data-t="' + t + '"][data-d="' + d + '"]'); if (f && !f.disabled) f.focus();
    }; });
    b.querySelectorAll('[data-m]').forEach(function (x) { x.onchange = function () { mod[x.dataset.m] = x.value === '' ? null : Number(x.value); }; });
    b.querySelector('#amOk').onclick = function () {
      this.disabled = true;
      TYPE_ORDER.forEach(function (t) {
        var x = mod[t] != null ? models[t][mod[t]] : null;
        for (var i = 0; i < cnt[t]; i++) { var d = { t: t, loc: n, st: 'ok' }; if (x) ['mk', 'md', 'yr'].forEach(function (k) { if (x[k]) d[k] = x[k]; }); DB.addDev(d); }
      });
      md.close(); toast(sum + '대를 넣었어요 ✅'); render();
    };
  }
  draw();
}

/* ────────────── 📷 촬영 ────────────── */
function drawShoot(m) {
  if (S.admin && S.room) return drawRoomSet(m);   // 관리자는 실 세팅 화면으로
  if (!S.room) {
    var h = '<section class="card"><h2 class="h2"><em class="stp">1</em> 어느 교실인가요?</h2>';
    ['학급', '특별실', '일반실'].forEach(function (g) {
      var ps = S.places.filter(function (p) { return p.g === g; }); if (!ps.length) return;
      h += '<h4 class="h4">' + g + '</h4><div class="chips">' + ps.map(function (p) { return '<button type="button" class="chip" data-pick="' + esc(p.n) + '">' + esc(p.n) + '</button>'; }).join('') + '</div>';
    });
    m.innerHTML = h + '</section>';
    m.querySelectorAll('[data-pick]').forEach(function (b) { b.onclick = function () { S.room = b.dataset.pick; render(); window.scrollTo(0, 0); }; });
    return;
  }
  var ds = roomDevs(S.room), left = ds.filter(function (d) { return d.st === 'unk' && !subOf(d.id); }).length;
  m.innerHTML = '<section class="card"><div class="bar-row"><h2 class="h2"><em class="stp">2</em> ' + esc(S.room) + ' 기기를 하나씩 찍어요</h2><button type="button" class="btn sm ghost" id="chg">' + (S.admin ? '← 목록으로' : '교실 바꾸기') + '</button></div>' +
    '<p class="hint">기기 뒷면·옆면의 <b>라벨(모델명·시리얼이 적힌 스티커)</b>이 잘 보이게 찍어 주세요.' + (S.admin ? '' : ' 제출하면 정보담당이 확인한 뒤 장부에 들어가요.') + '</p>' +
    (ds.length ? '<div class="dvs">' + ds.map(function (d) {
      var T = TYPES[d.t], sb = subOf(d.id);
      return '<div class="dv shoot"><span class="dv-i" aria-hidden="true">' + T.i + '</span><span class="dv-m"><b>' + esc(devName(d)) + '</b><small>' + esc([d.seat, d.yr ? d.yr + '년식' : ''].filter(Boolean).join(' · ')) + '</small></span>' +
        '<span class="dv-r">' + (sb ? '<span class="dp dp-sub">제출함 — 확인 대기</span>' : d.st === 'unk' ? '<button type="button" class="btn sm main" data-shoot="' + d.id + '">📷 찍기</button>' : pill(d) + '<button type="button" class="btn sm ghost" data-shoot="' + d.id + '">다시 찍기</button>') + '</span></div>';
    }).join('') + '</div>' : '<div class="empty"><b>📦</b>이 교실에 등록된 기기가 없어요</div>') +
    '<div class="row end"><span class="muted grow">' + (left ? '아직 ' + left + '대 남았어요' : ds.length ? '이 교실은 다 했어요 👍' : '') + '</span><button type="button" class="btn ghost" id="addNew">＋ 목록에 없는 기기</button></div></section>';
  $('chg').onclick = function () { S.room = ''; S.tab = 'rooms'; render(); };
  $('addNew').onclick = function () { openShoot(null); };
  m.querySelectorAll('[data-shoot]').forEach(function (b) { b.onclick = function () { openShoot(b.dataset.shoot); }; });
}
/* 종류별로 자주 보이는 제조사 — 목록에 없으면 '직접 적기' */
var MAKERS = {
  pc: ['삼성', 'LG', '주연테크', '대우루컴즈', '삼보', 'HP', '레노버'], nb: ['LG', '삼성', '레노버', 'HP', '애플'],
  monitor: ['삼성', 'LG', '주연테크', '대우루컴즈', '알파스캔'], tv: ['삼성', 'LG', '대우루컴즈'], board: ['현대아이티', '삼성', 'LG', '아하'],
  proj: ['엡손', '맥셀', '뷰소닉', '벤큐'], print: ['브라더', '삼성', '신도리코', '엡손', '캐논', 'HP'], copier: ['신도리코', '삼성', '쿄세라', '캐논', '후지'], etc: ['삼성', 'LG']
};
function makersOf(t) { return MAKERS[t] || MAKERS.etc; }
function subOf(devId) { var r = null; Object.keys(S.subs).forEach(function (k) { if (S.subs[k].dev === devId) r = S.subs[k]; }); return r; }
/** 기기 확인·정보 적기. 전부 선택 사항: 제조사 칩, 연식 고르기, 나머지는 접어 둠. 사진은 붙이기만 해도 된다 */
/** '○○와 같은 제품' 후보: 이 실에 있는 같은 종류 기기 가운데 제조사·모델을 아는 것(장부 값 + 아직 반영 안 된 제출).
    같은 값끼리는 하나로 묶어 [{mk, md, yr, name(어느 기기 값인지), n(같은 값인 대수)}] */
function sameCands(t, room, exceptId) {
  var map = {}, put = function (v, name) {
    if (!v || !(v.mk || v.md)) return;
    var k = [v.mk || '', v.md || '', v.yr || ''].join('|');
    if (map[k]) map[k].n++; else map[k] = { mk: v.mk || '', md: v.md || '', yr: v.yr || '', name: name, n: 1 };
  };
  var subBy = {}; Object.keys(S.subs).forEach(function (k) { var x = S.subs[k]; if (x.dev) subBy[x.dev] = x; });
  roomDevs(room).forEach(function (x) {
    if (x.t !== t || x.id === exceptId) return;
    var sv = subBy[x.id] && subBy[x.id].v;   // 방금 제출한 값이 있으면 그것이 더 새롭다
    put(sv && (sv.mk || sv.md) ? { mk: sv.mk || x.mk, md: sv.md || x.md, yr: sv.yr || x.yr } : x, devName(x) + (x.seat ? ' · ' + x.seat : ''));
  });
  Object.keys(S.subs).forEach(function (k) { var x = S.subs[k]; if (!x.dev && x.loc === room && x.t === t) put(x.v, TYPES[t].l + ' (새로 제출)'); });
  return Object.keys(map).map(function (k) { return map[k]; });
}
/** 내가 낸 제출 고치기(선생님): 종류·제조사·연식·모델·시리얼·메모를 고쳐 다시 내거나, 제출을 취소한다.
    사진은 그대로 둔다(바꾸려면 취소하고 다시 낸다). 정보담당이 반영하기 전까지만 된다 */
function openSubEdit(sid) {
  var s = S.subs[sid]; if (!s) { toast('이미 장부에 반영됐어요'); render(); return; }
  var d = s.dev ? S.devs[s.dev] : null, v = s.v || {}, cur = { t: s.t, mk: v.mk || '', md: v.md || '', sn: v.sn || '', yr: v.yr || '', memo: v.memo || '' };
  var md = openModal('<h3>✏️ 제출 고치기</h3><p class="hint">' + esc(s.loc) + ' · ' + esc(d ? devName(d) : (TYPES[s.t] || TYPES.etc).l + ' (새 기기)') + ' — 정보담당이 반영하기 전이라 고칠 수 있어요.' + (s.ph ? ' 붙인 사진 ' + (s.pn || 1) + '장은 그대로 있어요.' : '') + '</p><div id="seBody"></div>');
  function draw() {
    var Y = new Date().getFullYear(), years = '', mk = makersOf(cur.t); for (var y = Y; y >= 2008; y--) years += '<option value="' + y + '"' + (Number(cur.yr) === y ? ' selected' : '') + '>' + y + '년</option>';
    md.el.querySelector('#seBody').innerHTML =
      '<div class="fld"><label for="seT">종류</label><select id="seT">' + TYPE_ORDER.map(function (k) { return '<option value="' + k + '"' + (k === cur.t ? ' selected' : '') + '>' + TYPES[k].i + ' ' + TYPES[k].l + '</option>'; }).join('') + '</select></div>' +
      '<div class="fld"><label for="seMk">제조사</label><input id="seMk" maxlength="30" list="seMkL" value="' + esc(cur.mk) + '" autocomplete="off"><datalist id="seMkL">' + mk.map(function (m) { return '<option value="' + esc(m) + '">'; }).join('') + '</datalist></div>' +
      '<div class="fld"><label for="seYr">연식</label><select id="seYr"><option value="">모르겠어요</option>' + years + '</select></div>' +
      '<div class="f2"><div class="fld"><label for="seMd">모델명</label><input id="seMd" maxlength="40" value="' + esc(cur.md) + '"></div><div class="fld"><label for="seSn">시리얼(S/N)</label><input id="seSn" maxlength="40" autocapitalize="characters" value="' + esc(cur.sn) + '"></div></div>' +
      '<div class="fld"><label for="seMemo">메모</label><input id="seMemo" maxlength="100" value="' + esc(cur.memo) + '"></div>' +
      '<p class="hint">사진을 바꾸려면 [제출 취소]를 누른 뒤 다시 확인해 주세요.</p>' +
      '<div class="row end"><button type="button" class="btn ghost" id="seDel">제출 취소</button><button type="button" class="btn main big" id="seOk">고쳐서 다시 제출</button></div>';
    var g = function (i) { return md.el.querySelector('#' + i).value.trim(); };
    md.el.querySelector('#seT').onchange = function () { ['mk', 'md', 'sn', 'yr', 'memo'].forEach(function (k) { cur[k] = g('se' + k.charAt(0).toUpperCase() + k.slice(1)); }); cur.t = this.value; draw(); };
    md.el.querySelector('#seOk').onclick = function () {
      var val = {}, btn = this;
      if (g('seMk')) val.mk = g('seMk').slice(0, 30); if (g('seMd')) val.md = g('seMd').slice(0, 40); if (g('seSn')) val.sn = g('seSn').slice(0, 40);
      if (g('seYr')) val.yr = Number(g('seYr')); if (g('seMemo')) val.memo = g('seMemo').slice(0, 100);
      btn.disabled = true;
      DB.editSub(s, g('seT'), val).then(function () { md.close(); toast('고쳐서 다시 냈어요 ✅'); render(); }, function (e) { btn.disabled = false; toast('고치지 못했어요. ' + errWhy(e), 4500); });
    };
    md.el.querySelector('#seDel').onclick = function () {
      ask('제출을 취소할까요?', '낸 내용과 사진이 지워지고, 이 기기는 다시 “확인 전”으로 돌아가요.', { ok: '제출 취소', danger: true }).then(function (ok) {
        if (!ok) return;
        DB.cancelSub(sid).then(function () { md.close(); toast('제출을 취소했어요'); render(); }, function (e) { toast('취소하지 못했어요. ' + errWhy(e), 4500); });
      });
    };
  }
  draw();
}
/** 새 기기로 낸 제출을 있던 기기에 합치기(관리자): 있던 기기를 [기기 추가]로 낸 경우. 고른 기기에 값·사진을 넣고 확인됨으로 바꾼다 */
function openMerge(sid) {
  var s = S.subs[sid]; if (!s) return;
  var T = TYPES[s.t] || TYPES.etc, v = s.v || {}, ds = roomDevs(s.loc), same = ds.filter(function (d) { return d.t === s.t; }), rest = ds.filter(function (d) { return d.t !== s.t; });
  var row = function (d) { return '<button type="button" class="dv" data-mg="' + d.id + '"><span class="dv-i" aria-hidden="true">' + TYPES[d.t].i + '</span><span class="dv-m"><b>' + esc(devName(d)) + '</b><small>' + esc([d.seat, [d.mk, d.md].filter(Boolean).join(' '), d.yr ? d.yr + '년식' : ''].filter(Boolean).join(' · ') || '정보 없음') + '</small></span><span class="dv-r">' + pill(d) + '</span></button>'; };
  var md = openModal('<h3>🔗 있던 기기에 합치기</h3><p class="hint">' + esc(s.who) + ' 선생님이 <b>새 기기</b>로 낸 ' + esc(s.loc) + ' · ' + esc(T.l) + (v.mk || v.md ? ' (' + esc([v.mk, v.md].filter(Boolean).join(' ')) + ')' : '') + ' — 장부에 이미 있는 기기라면 그 기기를 골라 주세요. 낸 값과 사진이 그 기기에 들어가요.</p>' +
    (same.length ? '<h4 class="h4">같은 종류</h4><div class="dvs">' + same.map(row).join('') + '</div>' : '') +
    (rest.length ? '<details class="more"><summary>이 실의 다른 종류 ' + rest.length + '대 보기 <small class="muted">종류가 잘못 적힌 기기일 때</small></summary><div class="dvs">' + rest.map(row).join('') + '</div></details>' : '') +
    (ds.length ? '' : '<div class="empty"><b>📦</b>이 실에는 등록된 기기가 없어요. 새 기기로 반영해 주세요.</div>'), { wide: true });
  md.el.querySelectorAll('[data-mg]').forEach(function (b) {
    b.onclick = function () {
      var d = S.devs[b.dataset.mg];
      ask('이 기기에 합칠까요?', '<b>' + esc(devName(d)) + (d.seat ? ' (' + esc(d.seat) + ')' : '') + '</b>에 제출한 값과 사진을 넣고 “확인됨”으로 바꿔요.' + (d.t !== s.t ? '<br>종류도 ' + esc(TYPES[d.t].l) + ' → <b>' + esc(T.l) + '</b>로 바뀌어요.' : ''), { ok: '합치기' }).then(function (ok) {
        if (!ok) return;
        s.dev = d.id;   // 이제 '있던 기기 확인' 제출과 똑같이 반영된다
        applySub(s).then(function () { md.close(); toast('있던 기기에 합쳤어요 ✅'); render(); }, function (e) { delete s.dev; toast('합치지 못했어요. ' + errWhy(e), 4500); });
      });
    };
  });
}
/** 한 실에 같은 종류가 BULK_MIN 대 이상이면(컴퓨터실 학생용 컴퓨터 등) 한꺼번에 확인할 수 있게 한다.
    [{t, total, left:[아직 확인·제출 안 한 기기]}] */
/** 선생님이 제출해 두고 아직 장부에 반영 안 된 기기 id 모음 — 진행률에서 '한 것'으로 센다 */
function subbedIds() { var m = {}; Object.keys(S.subs).forEach(function (k) { if (S.subs[k].dev) m[S.subs[k].dev] = 1; }); return m; }
var BULK_MIN = 5;
function bulkGroups(room) {
  var subbed = {}, g = {}; Object.keys(S.subs).forEach(function (k) { if (S.subs[k].dev) subbed[S.subs[k].dev] = 1; });
  roomDevs(room).forEach(function (d) { var x = g[d.t] || (g[d.t] = { t: d.t, total: 0, left: [] }); x.total++; if (d.st === 'unk' && !subbed[d.id]) x.left.push(d); });
  return TYPE_ORDER.map(function (t) { return g[t]; }).filter(function (x) { return x && x.total >= BULK_MIN && x.left.length; });
}
/** 같은 모델 한꺼번에 확인: 기준 기기(같은 제품 후보)를 고르고, 남은 기기를 전체/골라서 체크해 한 번에 제출한다.
    시리얼은 기기마다 달라서 넣지 않는다. 관리자 화면에서는 제출이 아니라 바로 장부에 넣는다 */
function openBulk(room, t, pre) {
  var G = bulkGroups(room).filter(function (x) { return x.t === t; })[0]; if (!G) { toast('한꺼번에 확인할 기기가 없어요'); return; }
  var cands = sameCands(t, room, null), T = TYPES[t], pick = {}; G.left.forEach(function (d) { pick[d.id] = true; });
  var src = pre != null && cands[pre] ? pre : cands.length === 1 ? 0 : -1;   // -1 = 아직 안 고름, -2 = 정보 없이 '있어요'만
  var md = openModal('<h3>' + T.i + ' ' + esc(T.l) + ' 한꺼번에 확인</h3><p class="hint">' + esc(room) + ' · ' + esc(T.l) + ' ' + G.total + '대 가운데 아직 ' + G.left.length + '대가 남았어요. 같은 모델이면 한 번에 끝낼 수 있어요.</p><div id="bkBody"></div>', { wide: true });
  function draw() {
    var n = G.left.filter(function (d) { return pick[d.id]; }).length, b = md.el.querySelector('#bkBody');
    b.innerHTML = '<div class="fld"><span class="lbl"><em class="stp">1</em> 어떤 제품과 같은가요?</span><div class="bk-src" role="radiogroup" aria-label="기준 제품">' +
        cands.map(function (c, i) { return '<button type="button" class="chip' + (src === i ? ' on' : '') + '" role="radio" aria-checked="' + (src === i) + '" data-src="' + i + '"><b>' + esc([c.mk, c.md].filter(Boolean).join(' ') + (c.yr ? ' · ' + c.yr + '년' : '')) + '</b><small>' + esc(c.name) + (c.n > 1 ? ' 외 ' + (c.n - 1) + '대' : '') + '</small></button>'; }).join('') +
        '<button type="button" class="chip add' + (src === -2 ? ' on' : '') + '" role="radio" aria-checked="' + (src === -2) + '" data-src="-2"><b>모델은 모르겠어요</b><small>“여기 있어요” 확인만 해요</small></button></div>' +
        (cands.length ? '' : '<p class="hint">모델 정보를 넣으려면 먼저 <b>한 대만</b> ✅ 확인(라벨 사진)으로 제출해 주세요. 그러면 여기에 그 제품이 나와요.</p>') + '</div>' +
      '<div class="fld"><span class="lbl"><em class="stp">2</em> 같은 제품인 기기를 골라 주세요 <small class="muted">' + n + ' / ' + G.left.length + '대 고름</small></span>' +
        '<div class="row"><button type="button" class="btn sm" id="bkAll">전체 선택</button><button type="button" class="btn sm ghost" id="bkNone">전체 해제</button></div>' +
        '<div class="bk-list">' + G.left.map(function (d) { return '<label class="bk-it"><input type="checkbox" data-bk="' + d.id + '"' + (pick[d.id] ? ' checked' : '') + '><span>' + esc(devName(d)) + (d.seat ? ' <small class="muted">' + esc(d.seat) + '</small>' : '') + '</span></label>'; }).join('') + '</div>' +
        '<p class="hint">모델이 다른 기기는 체크를 빼고, 나중에 따로 ✅ 확인해 주세요.</p></div>' +
      '<div class="row end"><button type="button" class="btn main big" id="bkOk"' + (n && src !== -1 ? '' : ' disabled') + '>' + (n ? n + '대 ' : '') + (S.admin ? '장부에 넣기' : '한꺼번에 제출') + '</button></div>';
    b.querySelectorAll('[data-src]').forEach(function (x) { x.onclick = function () { src = Number(x.dataset.src); draw(); }; });
    b.querySelectorAll('[data-bk]').forEach(function (x) { x.onchange = function () { pick[x.dataset.bk] = x.checked; draw(); }; });
    b.querySelector('#bkAll').onclick = function () { G.left.forEach(function (d) { pick[d.id] = true; }); draw(); };
    b.querySelector('#bkNone').onclick = function () { G.left.forEach(function (d) { pick[d.id] = false; }); draw(); };
    b.querySelector('#bkOk').onclick = function () {
      var list = G.left.filter(function (d) { return pick[d.id]; }), c = src >= 0 ? cands[src] : null, btn = this, val = {};
      if (c) { if (c.mk) val.mk = c.mk; if (c.md) val.md = c.md; if (c.yr) val.yr = Number(c.yr); val.memo = ('「' + c.name + '」와 같은 제품').slice(0, 100); }
      btn.disabled = true; btn.textContent = '보내는 중…';
      var i = 0, bad = 0, who = S.admin ? '' : meLabel();
      (function next() {
        if (i >= list.length) { md.close(); toast((list.length - bad) + '대를 ' + (S.admin ? '장부에 넣었어요 ✅' : '제출했어요. 고맙습니다 🙏') + (bad ? '\n' + bad + '대는 보내지 못했어요. 다시 해 주세요' : ''), bad ? 5000 : 2600); render(); return; }
        var d = list[i++], p;
        if (S.admin) p = DB.saveDev(d.id, Object.assign({ st: 'ok' }, val), 'ok', c ? '같은 제품 값으로 확인(한꺼번에)' : '직접 보고 확인(한꺼번에)');
        else if (!c) p = DB.confirmDev(d.id, who);   // 모델을 모르면 '여기 있어요'만 → 바로 확인됨
        else { var sb = { loc: room, t: t, v: Object.assign({}, val), who: who, dev: d.id }; p = DB.addSub(sb, []); }
        p.then(next, function () { bad++; next(); });
      })();
    };
  }
  draw();
}
function openShoot(id) {
  var d = id ? S.devs[id] : { t: 'pc', loc: S.room }, isNew = !id, photos = [], busy = false;
  var md = openModal('<h3>' + (isNew ? '목록에 없는 기기' : esc(devName(d))) + '</h3><p class="hint">' + esc(S.room) + (d.seat ? ' · ' + esc(d.seat) : '') + ' — 아는 것만 골라 주세요. 몰라도 그대로 누르면 “여기 있어요” 확인이 돼요.</p>' +
    '<div class="shot" id="shotBox"></div>' +
    '<div id="shotForm"></div>');
  var cur = { t: d.t || 'pc', mk: d.mk || '', yr: d.yr || '', md: d.md || '', sn: d.sn || '' }, keepNow = function () {}, readOk = false, shotMsg = '';
  /** 사진 칸: 찍은 사진(✕ 로 빼기) + 더 찍기 단추. 4장까지 */
  function shots() {
    var box = md.el.querySelector('#shotBox'), n = photos.length;
    box.innerHTML = (n ? '<div class="shots edit">' + photos.map(function (p, i) { return '<div class="shot-t"><img src="' + p + '" alt="찍은 사진 ' + (i + 1) + '"><button type="button" class="shot-x" data-x="' + i + '" aria-label="사진 ' + (i + 1) + ' 빼기">✕</button></div>'; }).join('') + '</div>' : '') +
      (busy ? '<div class="shot-busy"><div class="spin" aria-hidden="true"></div>' + esc(busy) + '</div>' :
        n < MAX_SHOTS ? '<label class="shot-add' + (n ? ' sm' : '') + '"><input type="file" accept="image/*" capture="environment" id="shotF" hidden><b>📷</b>' + (n ? '사진 더 찍기 <small>' + n + ' / ' + MAX_SHOTS + '장 — 앞모습·뒷면·다른 스티커</small>' : '라벨 사진 찍기 <small>모델명·시리얼이 적힌 스티커 (선택, ' + MAX_SHOTS + '장까지)</small>') + '</label>' +
          '<label class="shot-alb"><input type="file" accept="image/*" multiple id="shotG" hidden>🖼️ 찍어 둔 사진 고르기</label>' :
        '<p class="hint">사진은 ' + MAX_SHOTS + '장까지 붙일 수 있어요.</p>') +
      (shotMsg ? '<p class="hint">' + esc(shotMsg) + '</p>' : '');
    box.querySelectorAll('[data-x]').forEach(function (b) { b.onclick = function () { photos.splice(Number(b.dataset.x), 1); shotMsg = ''; shots(); }; });
    var f = box.querySelector('#shotF'); if (f) f.onchange = function (e) { var x = e.target.files && e.target.files[0]; if (x) onShot(x); };
    /* 앨범에서 고르기: 미리 찍어 둔 사진을 한꺼번에(남은 장수만큼) 붙인다. 차례대로 줄여서 넣는다 */
    var g = box.querySelector('#shotG'); if (g) g.onchange = function (e) {
      var files = Array.prototype.slice.call(e.target.files || [], 0, MAX_SHOTS - photos.length), i = 0;
      (function next() { if (i < files.length) onShot(files[i++]).then(next, next); })();
    };
  }
  function onShot(file) {
    keepNow();   // 사진을 읽는 동안 다시 그리므로, 그 전에 고른 값을 챙겨 둔다
    var touched = { yr: String(cur.yr) !== String(d.yr || '') };
    /* 글자 읽기(Gemini)는 모델명이나 시리얼을 아직 모를 때만 부른다 — 둘 다 있으면 더 찍는 사진은 붙이기만(시간·사용량 아끼기) */
    var needRead = window.FB && window.FB.aiOn && !(String(cur.md).trim() && String(cur.sn).trim());
    busy = needRead ? '사진 속 글자를 읽는 중…' : '사진을 준비하는 중…'; shotMsg = ''; shots();
    return shrinkPhoto(file).then(function (data) {
      if (!data) { busy = false; shotMsg = '사진을 쓰지 못했어요. 아래에서 직접 골라 주세요.'; shots(); return; }
      photos.push(data);
      return (needRead ? DB.readLabel(data, isNew ? { t: cur.t || 'pc' } : Object.assign({}, d, { t: cur.t || d.t })).then(null, function () { return null; }) : Promise.resolve(null)).then(function (v) {
        busy = false;
        shotMsg = v ? '' : needRead ? '글자를 읽지 못했어요. 사진은 붙였으니 아는 것만 골라 주세요.' : photos.length > 1 ? '' : '사진을 붙였어요. 정보담당이 사진을 보고 채울 수 있어요.';
        shots(); keepNow();
        /* 방금 손으로 고른 값은 그대로 두고, 빈칸이거나 조사 때 값 그대로인 칸만 라벨 값으로 채운다 */
        if (v) { ['mk', 'md', 'sn', 'yr'].forEach(function (k) { if (v[k] && (!String(cur[k]).trim() || (k === 'yr' && !touched.yr))) cur[k] = v[k]; }); readOk = true; form(); }
      });
    }, function () { busy = false; shotMsg = '사진을 쓰지 못했어요.'; shots(); });
  }
  function form() {
    var f = md.el.querySelector('#shotForm'), t = cur.t || 'pc', makers = makersOf(t), custom = cur.mk && makers.indexOf(cur.mk) < 0;
    var Y = new Date().getFullYear(), years = ''; for (var y = Y; y >= 2008; y--) years += '<option value="' + y + '"' + (Number(cur.yr) === y ? ' selected' : '') + '>' + y + '년</option>';
    var cands = sameCands(t, S.room, id);
    /* 새 기기를 넣으려는데 목록에 아직 확인 안 한 같은 종류 기기가 있으면 먼저 알려 준다 — 있던 기기를 또 추가해 겹치는 일이 많았다(2026-12-30) */
    var subbed = {}; Object.keys(S.subs).forEach(function (k) { if (S.subs[k].dev) subbed[S.subs[k].dev] = 1; });
    var dup = isNew ? roomDevs(S.room).filter(function (x) { return x.t === t && x.st === 'unk' && !subbed[x.id]; }) : [];
    f.innerHTML = (dup.length ? '<div class="note warn" style="margin-bottom:10px"><b>⚠️ 목록에 아직 확인 안 한 ' + esc(TYPES[t].l) + ' ' + dup.length + '대가 있어요.</b><br>그 기기라면 새로 추가하지 말고 아래 단추로 확인해 주세요. 목록에 없는 기기일 때만 계속 적어 주세요.<div class="row" style="margin-top:8px">' +
        dup.slice(0, 4).map(function (x) { return '<button type="button" class="btn sm" data-usedev="' + x.id + '">✅ ' + esc(devName(x) + (x.seat ? ' · ' + x.seat : '')) + ' 확인하기</button>'; }).join('') + '</div></div>' : '') +
      (cur.same ? '<div class="note good">「' + esc(cur.same) + '」와 같은 값으로 채웠어요. 사진 없이 그대로 제출해도 돼요.</div>' : readOk ? '<div class="note good">사진에서 읽은 값이에요. 틀린 곳만 고쳐 주세요.</div>' : '') +
      /* 종류: 새 기기는 고르고, 있던 기기는 조사 때 잘못 적힌 경우에만 고친다(예: 모니터로 적힌 일체형 컴퓨터) */
      '<div class="fld"><label for="fT">종류' + (isNew ? '' : ' <small class="muted">다르게 적혀 있으면 고쳐 주세요</small>') + '</label><select id="fT">' + TYPE_ORDER.map(function (k) { return '<option value="' + k + '"' + (k === t ? ' selected' : '') + '>' + TYPES[k].i + ' ' + TYPES[k].l + (!isNew && k === d.t ? ' (지금)' : '') + '</option>'; }).join('') + '</select></div>' +
      (cands.length ? '<div class="fld same"><label for="fSame">📋 같은 제품이 이 실에 있으면 고르기 <small class="muted">사진을 안 찍어도 돼요</small></label><select id="fSame"><option value="">— 고르지 않음 —</option>' +
        cands.map(function (c, i) { return '<option value="' + i + '"' + (cur.sameI === i ? ' selected' : '') + '>' + esc([c.mk, c.md].filter(Boolean).join(' ') + (c.yr ? ' · ' + c.yr + '년' : '') + ' — ' + c.name + (c.n > 1 ? ' 외 ' + (c.n - 1) + '대' : '') + '와 동일') + '</option>'; }).join('') + '</select></div>' : '') +
      '<div class="fld"><span class="lbl">제조사 <small>(선택)</small></span><div class="chips sm" id="fMk" role="group" aria-label="제조사">' +
        makers.map(function (m) { return '<button type="button" class="chip' + (cur.mk === m ? ' on' : '') + '" data-mk="' + esc(m) + '" aria-pressed="' + (cur.mk === m) + '">' + esc(m) + '</button>'; }).join('') +
        '<button type="button" class="chip add' + (custom ? ' on' : '') + '" data-mk="*" aria-pressed="' + !!custom + '">직접 적기</button></div>' +
        '<input id="fMkX" maxlength="30" placeholder="제조사 이름" aria-label="제조사 직접 적기" class="' + (custom ? '' : 'hidden') + '" value="' + esc(custom ? cur.mk : '') + '"></div>' +
      '<div class="fld"><label for="fYr">연식 <small class="muted">(선택) 라벨의 제조연도</small></label><select id="fYr"><option value="">모르겠어요</option>' + years + '</select></div>' +
      '<details class="more"' + (readOk || cur.md || cur.sn ? ' open' : '') + '><summary>모델명·시리얼·메모도 적기 (선택)</summary>' +
        '<div class="f2"><div class="fld"><label for="fMd">모델명</label><input id="fMd" maxlength="40" value="' + esc(cur.md) + '"></div>' +
        '<div class="fld"><label for="fSn">시리얼(S/N)' + (cur.same ? ' <small class="muted">기기마다 달라요</small>' : '') + '</label><input id="fSn" maxlength="40" autocapitalize="characters" value="' + esc(cur.sn) + '"></div></div>' +
        '<div class="fld"><label for="fMemo">메모</label><input id="fMemo" maxlength="100" placeholder="예: 교탁 아래, 라벨이 지워짐" value="' + esc(cur.memo || '') + '"></div></details>' +
      '<div class="row end"><button type="button" class="btn main big" id="shotOk">' + (S.admin ? '장부에 넣기' : '제출하기') + '</button></div>';
    var g = function (i) { var e = md.el.querySelector('#' + i); return e ? e.value.trim() : ''; };
    var keep = keepNow = function () { cur.yr = g('fYr'); cur.md = g('fMd'); cur.sn = g('fSn'); cur.memo = g('fMemo'); if (!md.el.querySelector('#fMkX').classList.contains('hidden')) cur.mk = g('fMkX'); };
    f.querySelectorAll('[data-mk]').forEach(function (b) {
      b.onclick = function () {   // 다시 누르면 고른 것을 푼다(선택 사항이라)
        keep();
        if (b.dataset.mk === '*') { cur.mk = custom ? '' : ' '; } else cur.mk = cur.mk === b.dataset.mk ? '' : b.dataset.mk;
        form(); if (b.dataset.mk === '*' && cur.mk) md.el.querySelector('#fMkX').focus();
      };
    });
    f.querySelectorAll('[data-usedev]').forEach(function (b) { b.onclick = function () { md.close(); openShoot(b.dataset.usedev); }; });
    f.querySelector('#fT').onchange = function () { keep(); cur.t = this.value; if (makersOf(cur.t).indexOf(cur.mk) < 0) cur.mk = ''; cur.same = ''; cur.sameI = null; form(); };
    /* 같은 제품 고르기: 제조사·모델·연식만 따라 넣는다. 시리얼은 기기마다 다르므로 건드리지 않는다 */
    if (cands.length) f.querySelector('#fSame').onchange = function () {
      keep();
      var c = this.value === '' ? null : cands[Number(this.value)];
      if (c) { cur.mk = c.mk; cur.md = c.md; cur.yr = c.yr || cur.yr; cur.same = c.name; cur.sameI = Number(this.value); }
      else { cur.same = ''; cur.sameI = null; }
      form();
    };
    f.querySelector('#shotOk').onclick = function () {
      if (busy) { toast('사진을 줄이는 중이에요. 잠시만요'); return; }
      keep();
      var val = {}, tt = g('fT') || d.t, p, btn = this, n = photos.length;
      if (cur.mk.trim()) val.mk = cur.mk.trim().slice(0, 30); if (cur.md) val.md = cur.md.slice(0, 40); if (cur.sn) val.sn = cur.sn.slice(0, 40);
      if (cur.yr) val.yr = Number(cur.yr); if (cur.memo) val.memo = cur.memo.slice(0, 100);
      else if (cur.same) val.memo = ('「' + cur.same + '」와 같은 제품').slice(0, 100);   // 정보담당이 어떤 기기 값을 따랐는지 알 수 있게
      /* 전부 선택 사항: 아무것도 안 골라도 '이 자리에 있어요' 확인으로 받는다(재물조사에는 그것만으로도 쓸모가 있다) */
      btn.disabled = true;
      if (S.admin) {
        var patch = Object.assign({ st: 'ok' }, val); if (!isNew && tt !== d.t) patch.t = tt;
        if (n) { patch.ph = true; if (n > 1) patch.pn = n; else if (!isNew) patch.pn = ''; }   // 한 장으로 바꾸면 예전 장수는 지운다
        p = (isNew ? DB.addDev(Object.assign({ t: tt, loc: S.room, seat: '' }, patch)) : DB.saveDev(id, patch, 'ok', n ? '촬영으로 확인' : cur.same ? '같은 제품 값으로 확인' : '직접 보고 확인').then(function () { return id; }))
          .then(function (did) { return n ? DB.setPhoto('dev', did, photos) : null; });
      } else {
        var one = mySeats(S.room), seat = isNew && one.length === 1 && seatsOf(S.room).some(function (x) { return x.k === one[0] && x.n === 1; }) ? one[0] : '';
        var s = { loc: S.room, t: tt, v: val, who: meLabel() }; if (id) s.dev = id; if (seat) s.seat = seat;
        /* 사진도 없고 장부에 있던 값에서 달라진 것도 없으면 '여기 있어요' 확인뿐 → 정보담당이 볼 것이 없으니 바로 확인됨으로 */
        var same = id && !n && !val.memo && tt === d.t && d.st === 'unk' && ['mk', 'md', 'sn', 'yr'].every(function (k) { return String(val[k] || '') === String(d[k] || ''); });
        p = same ? DB.confirmDev(id, meLabel()) : DB.addSub(s, photos);
      }
      p.then(function () {
        md.close(); toast(S.admin ? '장부에 넣었어요 ✅' : '제출했어요. 고맙습니다 🙏'); render();
        /* 같은 종류가 많은 실이면: 방금 낸 값으로 나머지를 한꺼번에 확인할지 묻는다(모델 정보를 적었을 때만) */
        var room = S.room, g = (val.mk || val.md) ? bulkGroups(room).filter(function (x) { return x.t === tt; })[0] : null;
        if (g) ask(TYPES[tt].l + '가 ' + g.left.length + '대 더 있어요', '방금 낸 것과 <b>같은 모델</b>이면 한꺼번에 확인할 수 있어요. 다른 모델이 섞여 있으면 골라서 뺄 수 있어요.', { ok: '한꺼번에 확인', no: '나중에' }).then(function (v) {
          if (!v) return;
          var cs = sameCands(tt, room, null), k = [val.mk || '', val.md || '', val.yr || ''].join('|'), pre = -1;
          cs.forEach(function (c, i) { if ([c.mk, c.md, c.yr || ''].join('|') === k) pre = i; });
          openBulk(room, tt, pre >= 0 ? pre : null);
        });
      },
        function (e) { btn.disabled = false; toast('저장하지 못했어요. ' + errWhy(e), 4500); });
    };
  }
  shots(); form();
}

/* ────────────── 기기 카드 ────────────── */
function openDev(id) { DB.loadDev(id).then(function () { showDev(id); }, function () { showDev(id); }); }
function showDev(id) {
  var d = S.devs[id]; if (!d) { toast('이 기기는 장부에서 빠졌어요'); return; }
  var T = TYPES[d.t] || TYPES.etc, L = lifeOf(d, S.life), lim = repairLimit(d, S.life), LT = S.life[d.t] || {};
  var reps = repsOf(id), old = oldReps(d), pv = S.apv.pv[id];
  var loan = null; Object.keys(S.loans).forEach(function (k) { var l = S.loans[k]; if (l.dev === id && !l.to) loan = l; });
  function row(k, v) { return v ? '<div class="kv"><span>' + k + '</span><b>' + v + '</b></div>' : ''; }
  var canToner = d.t === 'print' || d.t === 'copier';
  var leaving = false;   // 고치기·옮기기로 잠깐 닫는 것인지(true), 사용자가 닫은 것인지
  var md = openModal('<h3><span aria-hidden="true">' + T.i + '</span> ' + esc(devName(d)) + '</h3><div class="row">' + pill(d) + lifeTag(d) + '</div>' +
    '<div class="d-grid"><div>' +
      '<h4>기본 정보</h4><div class="kvs">' + row('위치', esc(d.loc || (d.fix || '보관함')) + (d.seat ? ' · ' + esc(d.seat) : '')) + row('제조사', esc(d.mk)) + row('모델명', esc(d.md)) + row('시리얼', esc(d.sn)) +
        row('연식', d.yr ? d.yr + '년' : '') + row('제조연월', esc(d.mfg)) + row('취득일', esc(d.acq)) + row('취득가격', d.price ? Number(d.price).toLocaleString() + '원' : '') +
        row('쓰는 사람', loan ? esc(loan.who) + (loan.from ? ' (' + loan.from + '부터)' : '') : '') + row('배치', esc(d.fix)) +
        (S.admin ? row('프라이버시아이', esc(pv)) : '') + row('메모', esc(d.memo)) + '</div>' +
      '<h4>내용연수</h4><div class="life life-' + (L.s || 'na') + '"><b>' + esc(L.t) + '</b>' +
        (L.y ? '<small>내용연수 ' + L.y + '년' + (LT.ok ? '' : ' — 현행 고시 확인 전') + (L.k === 'exact' ? ' · 취득일 ' + esc(d.acq) + ' 기준' : '') + '</small>' : '') +
        (L.k === 'est' ? '<small>취득일을 넣으면 날짜까지 정확해져요.</small>' : '') +
        (lim != null ? '<small>지금 수리한계 금액 약 ' + lim.toLocaleString() + '원 — 수리비가 이보다 크면 불용 검토</small>' : '') + '</div>' +
      (d.ph ? '<h4>사진' + (d.pn > 1 ? ' ' + d.pn + '장' : '') + '</h4>' + (d.pn > 1 ? '<div class="shots" data-phs="dev:' + id + ':' + d.pn + '"><div class="spin" aria-hidden="true"></div></div>' : '<img class="shot-img" src="' + BLANK + '" data-ph="dev:' + id + '" alt="라벨 사진">') : '') +
    '</div><div>' +
      '<h4>수리 기록</h4>' +
      (reps.length ? '<ul class="tl">' + reps.map(function (r) { var st = REPST[r.st] || REPST['new']; return '<li class="a-' + (st[1] === 'ok' ? 'done' : 'prog') + '"><div class="tl-h"><b>#' + r.no + ' ' + st[0] + '</b><small>' + fmtFull(r.at) + (r.name ? ' · ' + esc(r.name) : '') + '</small></div><div class="tl-t">' + esc([r.sym, r.txt].filter(Boolean).join(' — ') + (r.res ? ' → ' + r.res : '')) + '</div></li>'; }).join('') + '</ul>' : '') +
      (old.length ? '<p class="hint">기기 번호가 없던 예전 요청(같은 실·같은 종류)</p><ul class="tl">' + old.slice(0, 5).map(function (r) { return '<li class="a-done"><div class="tl-h"><b>#' + r.no + '</b><small>' + fmtDate(r.at) + '</small></div><div class="tl-t">' + esc(r.txt || r.sym || '') + '</div></li>'; }).join('') + '</ul>' : '') +
      (!reps.length && !old.length ? '<p class="muted">수리 기록이 없어요</p>' : '') +
      '<h4>이력</h4>' + ((S.logs[id] || []).length ? '<ul class="tl">' + S.logs[id].slice().sort(function (a, b) { return b.at - a.at; }).map(function (g) { return '<li><div class="tl-h"><b>' + (LOG_ACT[g.a] || g.a) + '</b><small>' + fmtFull(g.at) + ' · ' + esc(g.who) + '</small></div>' + (g.t ? '<div class="tl-t">' + esc(g.t) + '</div>' : '') + '</li>'; }).join('') + '</ul>' : '<p class="muted">이력이 없어요</p>') +
    '</div></div>' +
    '<div class="d-act">' + (S.admin
      ? '<button type="button" class="btn main" data-a="edit">✏️ 고치기</button><button type="button" class="btn" data-a="move">🚚 위치 옮기기</button><button type="button" class="btn" data-a="seat">🪑 자리(직책) 바꾸기</button><button type="button" class="btn" data-a="st">상태 바꾸기</button><button type="button" class="btn ghost" data-a="del">🗑️ 지우기</button>'
      : (d.loc ? '<button type="button" class="btn main" data-a="shoot">✅ 확인·정보 적기</button><a class="btn" href="index.html?loc=' + encodeURIComponent(d.loc) + '&dev=' + (TYPES[d.t] || TYPES.etc).rep + '&did=' + encodeURIComponent(id) + '">🔧 이 기기 수리 요청</a>' : '<span class="muted">대여는 💼 노트북에서 신청해요</span>')) + '</div>',
    { wide: true, onClose: function () { if (!leaving && S.back) { var f = S.back; S.back = null; f(); } } });
  loadPhotos(md.el);
  var A = function (a, fn) { var b = md.el.querySelector('[data-a=' + a + ']'); if (b) b.onclick = function () { leaving = true; fn(); }; };
  A('shoot', function () { S.back = null; md.close(); S.room = d.loc; openShoot(id); });
  A('rep', function () { S.back = null; md.close(); openRepair(id); });
  A('toner', function () { S.back = null; md.close(); openToner(id); });
  A('edit', function () { md.close(); editDev(id); });
  A('move', function () { md.close(); moveDev(id); });
  A('seat', function () { md.close(); seatDev(id); });
  A('st', function () { md.close(); setStat(id); });
  A('del', function () { askDelDev(id, function () { var b = S.back; S.back = null; md.close(); if (b) b(); }); });
}
function editDev(id) {
  var d = S.devs[id];
  var F = [['mk', '제조사', 'text'], ['md', '모델명', 'text'], ['sn', '시리얼(S/N)', 'text'], ['yr', '연식(년)', 'number'], ['mfg', '제조연월', 'month'], ['acq', '취득일 — 내용연수 기준', 'date'], ['price', '취득가격(원)', 'number'], ['seat', '자리(직책)', 'text'], ['memo', '메모', 'text']];
  var md = openModal('<h3>✏️ ' + esc(devName(d)) + '</h3><div class="fld"><label for="e_t">종류</label><select id="e_t">' + TYPE_ORDER.map(function (k) { return '<option value="' + k + '"' + (k === d.t ? ' selected' : '') + '>' + TYPES[k].i + ' ' + TYPES[k].l + '</option>'; }).join('') + '</select></div><div class="f2">' + F.map(function (f) {
    return '<div class="fld"><label for="e_' + f[0] + '">' + f[1] + '</label><input id="e_' + f[0] + '" type="' + f[2] + '"' + (f[2] === 'number' ? ' inputmode="numeric"' : '') + ' value="' + esc(d[f[0]] == null ? '' : d[f[0]]) + '"></div>';
  }).join('') + '</div><label class="ck"><input type="checkbox" id="e_rent"' + (d.rent ? ' checked' : '') + '> 임대 물품이에요 (내용연수 계산에서 빼요)</label>' +
    '<div class="row end"><button type="button" class="btn main" id="eOk">저장</button></div>');
  md.el.querySelector('#eOk').onclick = function () {
    var p = {}, ch = [];
    F.forEach(function (f) { var v = md.el.querySelector('#e_' + f[0]).value.trim(); if (f[2] === 'number' && v) v = Number(v); if (String(d[f[0]] == null ? '' : d[f[0]]) !== String(v)) { p[f[0]] = v; ch.push(f[1].split(' — ')[0].split('(')[0]); } });
    var r = md.el.querySelector('#e_rent').checked; if (!!d.rent !== r) { p.rent = r || ''; ch.push('임대'); }
    var nt = md.el.querySelector('#e_t').value; if (TYPES[nt] && nt !== d.t) { ch.push('종류(' + TYPES[d.t].l + ' → ' + TYPES[nt].l + ')'); p.t = nt; }
    if (p.yr && (p.yr < 1990 || p.yr > new Date().getFullYear() + 1)) { toast('연식을 다시 확인해 주세요'); return; }
    if (p.acq && parseYmd(p.acq) > new Date()) { toast('취득일이 오늘보다 뒤예요'); return; }
    if (!ch.length) { md.close(); openDev(id); return; }
    DB.saveDev(id, p, 'edit', ch.join(', ')).then(function () { md.close(); toast('저장했어요'); render(); openDev(id); });
  };
}
/* quiet = 실 세팅 화면에서 부를 때: 끝나고 기기 카드를 열지 않는다 */
function moveDev(id, quiet) {
  var d = S.devs[id];
  var md = openModal('<h3>🚚 어디로 옮기나요?</h3><p class="hint">지금: ' + esc(d.loc || '보관함') + '</p>' + ['학급', '특별실', '일반실'].map(function (g) {
    return '<h4 class="h4">' + g + '</h4><div class="chips sm">' + S.places.filter(function (p) { return p.g === g; }).map(function (p) { return '<button type="button" class="chip' + (p.n === d.loc ? ' on' : '') + '" data-to="' + esc(p.n) + '">' + esc(p.n) + '</button>'; }).join('') + '</div>';
  }).join(''));
  md.el.querySelectorAll('[data-to]').forEach(function (b) {
    b.onclick = function () {
      var to = b.dataset.to; if (to === d.loc) { md.close(); return; }
      DB.saveDev(id, { loc: to, seat: '' }, 'move', (d.loc || '보관함') + ' → ' + to).then(function () { md.close(); toast(to + '(으)로 옮겼어요'); render(); if (!quiet) openDev(id); });
    };
  });
}
/** 자리(직책) 바꾸기(관리자): 그 실에 있는 자리를 눌러 고르거나 새로 적는다. 비우면 '함께 쓰는 기기'가 된다.
    선생님 화면은 자리로 내 기기를 가려 보여 주므로, 담당이 바뀌면 여기서 옮겨 준다 */
function seatDev(id) {
  var d = S.devs[id], room = d.loc || '', names = {}, list = [];
  var p = S.places.filter(function (x) { return x.n === room; })[0];
  ((p && p.seats) || []).forEach(function (k) { if (!names[k]) { names[k] = 1; list.push(k); } });
  roomDevs(room).forEach(function (x) { if (x.seat && !names[x.seat]) { names[x.seat] = 1; list.push(x.seat); } });
  list.sort(natCmp);
  var md = openModal('<h3>🪑 자리(직책) 바꾸기</h3><p class="hint">' + esc(room || '보관함') + ' · ' + esc(devName(d)) + ' — 지금: <b>' + esc(d.seat || '자리 없음(함께 쓰는 기기)') + '</b></p>' +
    (list.length ? '<div class="fld"><span class="lbl">이 실의 자리에서 고르기</span><div class="chips sm">' + list.map(function (k) { return '<button type="button" class="chip' + (k === d.seat ? ' on' : '') + '" data-seat-to="' + esc(k) + '">' + esc(k) + '</button>'; }).join('') + '</div></div>' : '') +
    '<div class="fld"><label for="sNew">새 자리 직접 적기</label><input id="sNew" maxlength="20" placeholder="예: 교무부장, 학생 12" autocomplete="off"></div>' +
    '<div class="row end"><button type="button" class="btn ghost" id="sNone">자리 없음 <small>(함께 쓰는 기기)</small></button><button type="button" class="btn main" id="sOk">적은 자리로 저장</button></div>');
  var save = function (to) {
    to = String(to || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    if (to === (d.seat || '')) { md.close(); openDev(id); return; }
    DB.saveDev(id, { seat: to }, 'edit', '자리: ' + (d.seat || '없음') + ' → ' + (to || '없음')).then(function () { md.close(); toast(to ? '자리를 “' + to + '”(으)로 바꿨어요' : '함께 쓰는 기기로 바꿨어요'); render(); openDev(id); });
  };
  md.el.querySelectorAll('[data-seat-to]').forEach(function (b) { b.onclick = function () { save(b.dataset.seatTo); }; });
  md.el.querySelector('#sNone').onclick = function () { save(''); };
  md.el.querySelector('#sOk').onclick = function () { var v = md.el.querySelector('#sNew').value.trim(); if (!v) { toast('자리 이름을 적어 주세요'); md.el.querySelector('#sNew').focus(); return; } save(v); };
}
function setStat(id, quiet) {
  var d = S.devs[id];
  var md = openModal('<h3>상태 바꾸기</h3><div class="chips">' + Object.keys(DSTAT).map(function (k) { return '<button type="button" class="chip' + (k === d.st ? ' on' : '') + '" data-st="' + k + '">' + DSTAT[k].l + '</button>'; }).join('') + '</div>' +
    '<p class="hint">불용 완료로 바꾸면 현황 숫자에서 빠지고, 기록은 남아요.</p>');
  md.el.querySelectorAll('[data-st]').forEach(function (b) {
    b.onclick = function () {
      var k = b.dataset.st; md.close(); if (k === d.st) return;
      var run = function () { DB.saveDev(id, { st: k }, 'st', DSTAT[d.st].l + ' → ' + DSTAT[k].l).then(function () { toast('바꿨어요'); render(); if (!quiet) openDev(id); }); };
      if (k === 'gone') ask('불용 완료로 바꿀까요?', esc(devName(d)) + ' — 현황에서 빠져요. 나중에 다시 되돌릴 수 있어요.', { ok: '불용 완료' }).then(function (v) { if (v) run(); }); else run();
    };
  });
}

/* ────────────── 💼 노트북 ────────────── */
/** 승인해서 한 사람 몫으로 맡아 둔 노트북(서명·건네주기 전) → {기기 id: 신청} */
function nbHeld() { var h = {}; reqList(function (r) { return r.k === 'loan' && (r.st === 'ok' || r.st === 'sg') && r.dev; }).forEach(function (r) { h[r.dev] = r; }); return h; }
function nbFree() {
  var used = {}, held = nbHeld(); Object.keys(S.loans).forEach(function (k) { var x = S.loans[k]; if (x.dev && !x.to) used[x.dev] = 1; });
  return all().filter(function (d) { return d.t === 'nb' && alive(d) && !used[d.id] && !held[d.id] && !d.fix && d.st !== 'cand'; }).sort(function (a, b) { return (a.no || 0) - (b.no || 0); });
}
function nbModel(d) { return [d.mk, d.md].filter(Boolean).join(' ') || '노트북'; }
function drawNb(m) { if (S.admin) drawNbAdmin(m); else drawNbMine(m); }
/** 선생님 💼 노트북: ① 서명할 것(승인된 신청) ② 내가 빌린 노트북(반납·계속 대여 신청) ③ 빌릴 수 있는 노트북(모델별) ④ 내 신청.
    순서는 신청 → 정보담당 승인 → 서명 → 기기 주고받기. 번호는 승인할 때 정보담당이 정해 준다 */
function drawNbMine(m) {
  var free = nbFree(), by = {}, order = [];
  free.forEach(function (d) { var k = nbModel(d); if (!by[k]) { by[k] = 0; order.push(k); } by[k]++; });
  var myReq = reqList(function (r) { return isMine(r) && (r.k === 'loan' || r.k === 'back' || r.k === 'keep'); });
  var todo = myReq.filter(function (r) { return r.st === 'ok'; });
  var myLoan = Object.keys(S.loans).map(function (k) { return S.loans[k]; }).filter(mineLoan), nOld = oldLoans().length;
  var waiting = {}; myReq.forEach(function (r) { if (reqOpen(r) && r.k === 'loan') waiting[r.nbm || ''] = 1; });
  var WAIT = { back: { 'new': '반납 승인 대기', sg: '서명 완료 · 돌려주세요' }, keep: { 'new': '계속 대여 승인 대기', sg: '계속 대여 서명 완료' } };
  m.innerHTML = (todo.length ? '<section class="card sg-todo"><h2 class="h2">✍️ 서명해 주세요 <small>' + todo.length + '건</small></h2><p class="hint">정보담당이 승인했어요. 서명하면 다음 순서로 넘어가요.</p><div class="dvs">' + todo.map(function (r) { return reqRow(r, false); }).join('') + '</div></section>' : '') +
    (myLoan.length ? '<section class="card"><h2 class="h2">내가 빌린 노트북</h2><div class="dvs">' + myLoan.map(function (l) {
      var d = S.devs[l.dev], x = loanDays(l), p = loanReqOpen(l);
      return '<div class="dv shoot nb-my"><span class="dv-i" aria-hidden="true">💼</span><span class="dv-m"><b>' + esc(nbName(d)) + '</b><small>' + esc([l.from ? l.from + '부터' : '', x.late > 0 ? '반납일이 지났어요' : x.due ? x.due.slice(5).replace('-', '/') + '까지' : ''].filter(Boolean).join(' · ')) + '</small></span><span class="dv-r">' +
        (p ? (p.st === 'ok' ? '<button type="button" class="btn sm main" data-rsign="' + p.id + '">✍️ 서명하기</button>' : '<span class="dp dp-sub">' + WAIT[p.k][p.st] + '</span>')
          : '<button type="button" class="btn sm main" data-bk="' + l.id + '">반납 신청</button><button type="button" class="btn sm" data-kp="' + l.id + '">계속 대여</button>') + '</span></div>';
    }).join('') + '</div><p class="hint">반납은 [반납 신청] → 정보담당 승인 → 서명 → 노트북 돌려주기 순서예요. 돌려주기 전에 <b>개인 파일을 지우고 윈도우 비밀번호를 없애 주세요.</b> 더 쓰려면 [계속 대여]예요.</p></section>' : '') +
    (nOld ? '<section class="card"><h2 class="h2">' + (myLoan.length ? '빌린 노트북이 더 있나요?' : '이미 빌려 쓰는 노트북이 있나요?') + '</h2><p class="hint">예전에 빌려 간 노트북은 여기서 찾아 반납이나 계속 대여를 신청해요.</p><div class="row end"><button type="button" class="btn' + (myLoan.length ? '' : ' main') + '" id="findLoan">🔎 내 대여 찾기</button></div></section>' : '') +
    '<section class="card"><h2 class="h2">빌릴 수 있는 노트북 <small>' + free.length + '대</small></h2><p class="hint">신청 → 정보담당 승인 → 서명 → 노트북 받기 순서예요. 받는 곳·반납하는 곳은 5학년 1반 캐비넷이에요.</p>' +
    (order.length ? '<div class="dvs">' + order.map(function (k) {
      return '<div class="dv shoot"><span class="dv-i" aria-hidden="true">💼</span><span class="dv-m"><b>' + esc(k) + '</b><small>' + by[k] + '대 남음</small></span><span class="dv-r">' +
        (waiting[k] ? '<span class="dp dp-sub">신청함</span>' : '<button type="button" class="btn sm main" data-loan="' + esc(k) + '">신청</button>') + '</span></div>';
    }).join('') + '</div>' : '<div class="empty"><b>📭</b>지금은 남은 노트북이 없어요.<br>반납되면 여기에 보여요</div>') + '</section>' +
    (myReq.length ? '<section class="card"><h2 class="h2">내 노트북 신청</h2><div class="dvs">' + myReq.map(function (r) { return reqRow(r, false); }).join('') + '</div></section>' : '');
  m.querySelectorAll('[data-loan]').forEach(function (b) { b.onclick = function () { openLoanReq(b.dataset.loan); }; });
  m.querySelectorAll('[data-bk]').forEach(function (b) { b.onclick = function () { openBackReq(S.loans[b.dataset.bk]); }; });
  m.querySelectorAll('[data-kp]').forEach(function (b) { b.onclick = function () { openKeepReq(S.loans[b.dataset.kp]); }; });
  if ($('findLoan')) $('findLoan').onclick = openFindLoan;
  bindCancel(m);
}
/** 대여 한 건의 날짜 계산: 며칠째인지, 반납 예정일(메모의 '반납 예정 YYYY-MM-DD')이 지났는지 */
function loanDays(l) {
  var t0 = l.from ? parseYmd(l.from) : null, today = parseYmd(ymd(new Date())), m = /반납 예정 (\d{4}-\d{2}-\d{2})/.exec(l.memo || ''), due = m ? parseYmd(m[1]) : null;
  return { n: t0 ? Math.max(1, Math.round((today - t0) / 864e5) + 1) : 0, due: m ? m[1] : '', late: due ? Math.round((today - due) / 864e5) : 0 };
}
/** 관리자 💼 노트북: 할 일 순서대로 — ① 들어온 신청 ② 연결 안 된 대여 ③ 빌려줄 수 있는 것(모델별, 번호를 눌러 바로 대여) ④ 대여 중(늦은 것 먼저 — 길어서 아래에) ⑤ 전체 목록(접어 둠) */
function drawNbAdmin(m) {
  var nbs = all().filter(function (d) { return d.t === 'nb' && alive(d); }).sort(function (a, b) { return (a.no || 0) - (b.no || 0); });
  var open = Object.keys(S.loans).map(function (k) { return S.loans[k]; }).filter(function (l) { return !l.to; });
  var byDev = {}; open.forEach(function (l) { if (l.dev) byDev[l.dev] = l; });
  var loose = open.filter(function (l) { return !l.dev; }), free = nbFree();
  var outs = open.filter(function (l) { return l.dev && S.devs[l.dev]; }).map(function (l) { return { l: l, d: S.devs[l.dev], x: loanDays(l) }; })
    .sort(function (a, b) { return (b.x.late - a.x.late) || ((a.d.no || 999) - (b.d.no || 999)) || (b.x.n - a.x.n); });   // 늦은 것 먼저, 그다음 번호순(라벨 번호로 찾기 쉽게)
  var fix = nbs.filter(function (d) { return d.fix && !byDev[d.id]; }).length, late = outs.filter(function (o) { return o.x.late > 0; }).length;
  var rq = reqList(function (r) { return r.k !== 'toner' && reqOpen(r); });
  var by = {}, order = []; free.forEach(function (d) { var k = nbModel(d); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(d); });
  var name = function (d) { return (d.no ? d.no + '번 · ' : '') + nbModel(d); };
  m.innerHTML = '<div class="sum four"><div class="sum-b"><span>보유</span><b>' + nbs.length + '</b></div><div class="sum-b' + (late ? ' warn' : '') + '"><span>대여 중' + (late ? ' · 늦음 ' + late : '') + '</span><b>' + (outs.length + loose.length) + '</b></div><div class="sum-b"><span>빌려줄 수 있음</span><b>' + free.length + '</b></div><div class="sum-b"><span>고정 배치</span><b>' + fix + '</b></div></div>' +
    '<div class="row end nb-tools"><button type="button" class="btn" id="nbLabel">🏷️ 번호 붙이기·라벨</button><button type="button" class="btn" id="nbBook">🖨️ 서명 장부 인쇄</button></div>' +
    (rq.length ? '<section class="card nb-todo"><h2 class="h2">📮 들어온 신청 <small>' + rq.length + '건</small></h2><div class="dvs">' + rq.map(function (r) { return reqRow(r, true); }).join('') + '</div></section>' : '') +
    (loose.length ? '<section class="card"><h2 class="h2">어느 노트북인지 연결이 필요한 대여 <small>' + loose.length + '건</small></h2><div class="dvs">' +
      loose.map(function (l) { return '<div class="dv shoot"><span class="dv-i" aria-hidden="true">🙋</span><span class="dv-m"><b>' + esc(l.who) + '</b><small>' + esc([l.mk, l.from ? l.from + ' 대여' : '', l.memo].filter(Boolean).join(' · ')) + '</small></span><span class="dv-r"><button type="button" class="btn sm main" data-link="' + l.id + '">노트북 고르기</button></span></div>'; }).join('') + '</div></section>' : '') +
    '<section class="card"><h2 class="h2">🟢 빌려줄 수 있음 <small>' + free.length + '대</small></h2>' + (order.length ? '<p class="hint">번호를 누르면 바로 대여로 적어요.</p>' + order.map(function (k) {
      return '<div class="nbg"><h3>' + esc(k) + ' <small class="muted">' + by[k].length + '대</small></h3><div class="chips">' + by[k].map(function (d, i) { return '<button type="button" class="chip" data-lend="' + d.id + '" aria-label="' + esc(name(d)) + ' 대여">' + (d.no ? d.no + '번' : (i + 1) + '번째') + '</button>'; }).join('') + '</div></div>';
    }).join('') : '<div class="empty"><b>📭</b>남은 노트북이 없어요</div>') + '</section>' +
    '<section class="card"><h2 class="h2">🙋 대여 중 <small>' + outs.length + '대</small></h2>' + (outs.length ? '<div class="dvs">' + outs.map(function (o) {
      var l = o.l, d = o.d, x = o.x;
      return '<div class="dv shoot nb-out' + (x.late > 0 ? ' late' : '') + '"><button type="button" class="dv-open" data-dev="' + d.id + '"><span class="dv-i" aria-hidden="true">💼</span><span class="dv-m"><b>' + esc(l.who) + '</b><small>' + esc(name(d)) + '</small><small>' + esc([l.from ? l.from.slice(2).replace(/-0?/g, '.') + '부터' : '', x.n ? x.n + '일째' : '', (l.memo || '').replace(/반납 예정 \d{4}-\d{2}-\d{2}( · )?/, '')].filter(Boolean).join(' · ')) + '</small></span></button>' +
        '<span class="dv-r">' + (x.late > 0 ? '<span class="dp dp-late">⚠️ 반납 ' + x.late + '일 지남</span>' : x.due ? '<span class="dp dp-sub">' + esc(x.due.slice(5).replace('-', '/')) + ' 반납 예정</span>' : '') + (l.rq ? '' : '<span class="dp dp-unk">대여 서명 없음</span>') + '<button type="button" class="btn sm main" data-back="' + l.id + '">반납 받기</button><button type="button" class="btn sm" data-lcard="' + l.id + '" aria-label="' + esc(l.who) + ' 대여 더 보기">⋯</button></span></div>';
    }).join('') + '</div>' : '<div class="empty"><b>👍</b>빌려준 노트북이 없어요</div>') + '</section>' +
    '<details class="more nb-all"><summary>전체 노트북 ' + nbs.length + '대 보기 (고정 배치·불용 검토 포함)</summary><div class="dvs">' + nbs.map(function (d) {
      var l = byDev[d.id], st = l ? '<span class="dp dp-sub">대여 중 · ' + esc(l.who) + '</span>' : d.fix ? '<span class="dp dp-keep">' + esc(d.fix) + '</span>' : d.st === 'cand' ? '' : '<span class="dp dp-ok">보관 중</span>';
      return '<div class="dv shoot"><button type="button" class="dv-open" data-dev="' + d.id + '"><span class="dv-i" aria-hidden="true">💼</span><span class="dv-m"><b>' + esc(name(d)) + '</b><small>' + esc([d.loc, d.yr ? d.yr + '년식' : ''].filter(Boolean).join(' · ')) + '</small></span></button>' +
        '<span class="dv-r">' + lifeTag(d) + (d.st === 'cand' ? pill(d) : '') + st + '</span></div>';
    }).join('') + '</div></details>';
  m.querySelectorAll('[data-link]').forEach(function (b) { b.onclick = function () { pickNb(b.dataset.link); }; });
  m.querySelectorAll('[data-back]').forEach(function (b) {
    b.onclick = function () { var l = S.loans[b.dataset.back]; openBack(l, loanReqOpen(l, 'back')); };
  });
  m.querySelectorAll('[data-lcard]').forEach(function (b) { b.onclick = function () { openLoanCard(S.loans[b.dataset.lcard]); }; });
  $('nbLabel').onclick = openLabel; $('nbBook').onclick = printBook;
  m.querySelectorAll('[data-lend]').forEach(function (b) {
    b.onclick = function () { var d = S.devs[b.dataset.lend]; ask(name(d) + ' 대여', '누구에게 빌려주나요? (학급이나 직위로 적어요)', { input: '예: 4학년 1반', need: true, max: 20, ok: '대여' }).then(function (v) { if (!v) return; DB.saveLoan(DB.newId('loan'), { who: v, mk: d.mk, from: ymd(new Date()), dev: d.id }); DB.log(d.id, 'loan', v); toast('대여로 적었어요'); render(); }); };
  });
  bindReqAdmin(m);
}
function pickNb(loanId) {
  var l = S.loans[loanId], free = nbFree(), same = free.filter(function (d) { return !l.mk || d.mk === l.mk; }); if (same.length) free = same;
  var md = openModal('<h3>' + esc(l.who) + ' — 어느 노트북인가요?</h3>' + (free.length ? '<div class="chips">' + free.map(function (d) { return '<button type="button" class="chip" data-nb="' + d.id + '">' + (d.no ? d.no + '번 ' : '') + esc(nbModel(d)) + '</button>'; }).join('') + '</div>' : '<div class="empty">남은 노트북이 없어요</div>'));
  md.el.querySelectorAll('[data-nb]').forEach(function (b) { b.onclick = function () { DB.saveLoan(loanId, { dev: b.dataset.nb }); DB.log(b.dataset.nb, 'loan', l.who + (l.from ? ' (' + l.from + '부터)' : '')); md.close(); toast('이었어요'); render(); }; });
}
/** 💼 노트북 대여 신청 — 모델을 골라 신청하면 관리자가 승인하면서 한 대를 정해 준다. 서명은 승인 뒤에 한다 */
function openLoanReq(model) {
  var md = openModal('<h3>💼 ' + esc(model) + ' 대여 신청</h3><p class="hint">' + esc(meLabel()) + '</p>' +
    '<div class="f2"><div class="fld"><label for="lFrom">언제부터</label><input id="lFrom" type="date" value="' + ymd(new Date()) + '"></div>' +
    '<div class="fld"><label for="lTo">반납 예정 <small class="muted">(선택)</small></label><input id="lTo" type="date"></div></div>' +
    '<div class="fld"><label for="lTxt">어디에 쓰나요? <small class="muted">(선택)</small></label><input id="lTxt" maxlength="100" placeholder="예: 수업 준비, 출장, 재택 연수"></div>' +
    '<p class="hint">정보담당이 승인하면 이 화면에 ✍️ 서명 알림이 떠요. 서명한 뒤 노트북을 받아요.</p>' +
    '<div class="row end"><button type="button" class="btn main big" id="lOk">신청 보내기</button></div>');
  md.el.querySelector('#lOk').onclick = function () {
    var f = md.el.querySelector('#lFrom').value, t = md.el.querySelector('#lTo').value, txt = md.el.querySelector('#lTxt').value.trim(), btn = this;
    if (!f) { toast('언제부터 쓸지 골라 주세요'); return; }
    if (t && t < f) { toast('반납 예정일이 시작일보다 빨라요'); return; }
    var r = { k: 'loan', nbm: model, t: model + ' · ' + f + '부터' + (t ? ' ~ ' + t : ''), from: f }; if (t) r.to = t; if (txt) r.txt = txt;
    btn.disabled = true;
    DB.addReq(r).then(function () { md.close(); toast('대여 신청을 보냈어요'); render(); }, function (e) { delete S.reqs[r.id]; btn.disabled = false; toast('보내지 못했어요. ' + errWhy(e), 4500); });
  };
}

/* ════════════ ✍️ 서명 · 반납 · 계속 대여 · 번호 라벨 (2026-12-31) ════════════ */
/**
 * 손가락·펜 서명 칸. box 안에 그리고 {empty(), data(), clear()} 를 돌려준다.
 * 저장은 480×160 흰 바탕 PNG(몇 KB) — 사진처럼 크지 않게. 어두운 화면에서도 종이처럼 흰 바탕에 검은 글씨.
 */
function signPad(box) {
  box.innerHTML = '<div class="sg"><canvas class="sg-c" role="img" aria-label="서명 칸. 손가락이나 펜으로 서명해 주세요"></canvas><span class="sg-ph">여기에 서명해 주세요</span><button type="button" class="btn sm ghost sg-x">지우기</button></div>';
  var c = box.querySelector('canvas'), ph = box.querySelector('.sg-ph'), ctx = c.getContext('2d'), len = 0, last = null, on = false, k = 1;
  function fit() {
    var r = c.getBoundingClientRect(); k = window.devicePixelRatio || 1;
    c.width = Math.max(1, Math.round(r.width * k)); c.height = Math.max(1, Math.round(r.height * k));
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.lineWidth = 2.6; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = '#111';
    len = 0; ph.hidden = false;
  }
  /* 화면을 돌리거나 창 크기가 바뀌어도 손끝과 선이 어긋나지 않게: 그릴 때마다 지금 보이는 크기로 맞춘다 */
  function pt(e) { var r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * (c.width / k / (r.width || 1)), y: (e.clientY - r.top) * (c.height / k / (r.height || 1)) }; }
  c.addEventListener('pointerdown', function (e) {
    e.preventDefault(); on = true; last = pt(e); try { c.setPointerCapture(e.pointerId); } catch (x) {}
    ctx.beginPath(); ctx.arc(last.x, last.y, 1.3, 0, 6.3); ctx.fill(); len += 1; ph.hidden = true;
  });
  c.addEventListener('pointermove', function (e) {
    if (!on) return; e.preventDefault(); var p = pt(e);
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    len += Math.abs(p.x - last.x) + Math.abs(p.y - last.y); last = p;
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { c.addEventListener(n, function () { on = false; }); });
  box.querySelector('.sg-x').onclick = fit;
  fit();
  return {
    empty: function () { return len < 40; },   // 점 하나·짧은 줄은 서명으로 치지 않는다
    clear: fit,
    data: function () {
      var o = document.createElement('canvas'); o.width = 480; o.height = 160;
      var g = o.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 480, 160); g.drawImage(c, 0, 0, 480, 160);
      var u = o.toDataURL('image/png'); return u.length > 58000 ? o.toDataURL('image/jpeg', 0.6) : u;   // 규칙의 길이 한도(6만 자) 안으로
    }
  };
}
/** <img data-sig="서명 id"> 에 서명을 받아 넣는다 */
function loadSigs(root) {
  root.querySelectorAll('img[data-sig]').forEach(function (im) {
    DB.sig(im.dataset.sig).then(function (d) { if (d) im.src = d; else { im.alt = '서명을 불러오지 못했어요'; im.classList.add('none'); } });
  });
}
function sigImg(id) { return '<img class="sg-img" src="' + BLANK + '" data-sig="' + esc(id) + '" alt="서명">'; }
/** 서명 보기 창. list = [[설명, 서명 id], …] */
function sigView(title, list) {
  var md = openModal('<h3>' + esc(title) + '</h3>' + list.map(function (x) { return '<div class="fld sg-v"><span class="lbl">' + esc(x[0]) + '</span>' + sigImg(x[1]) + '</div>'; }).join('') +
    '<p class="hint">서명은 본인과 관리자만 볼 수 있어요.</p>');
  loadSigs(md.el);
}

/** 이름으로 내 대여 찾기: 조사 자료에서 옮긴 대여에는 기기 번호(by)가 없어서, 빌린 사람 칸에 내 성함이 들어 있으면 내 것으로 본다 */
function sameName(a, b) {
  var n = function (x) { return String(x || '').replace(/\s+/g, '').toLowerCase(); };
  a = n(a); b = n(b); return b.length >= 2 && a.indexOf(b) >= 0;
}
function mineLoan(l) {
  return !!l && !l.to && (l.by === DB.uid || (!!S.me && sameName(l.who, S.me.name)) ||
    reqList(function (r) { return isMine(r) && r.ln === l.id && r.st !== 'cancel' && r.st !== 'no'; }).length > 0);
}
/** 예전 대여(앱을 쓰기 전에 빌려 가서 누구 기기인지 번호가 없는 것) 가운데 아직 내 것으로 잡히지 않은 것.
    처음에는 장부의 '빌린 사람'이 성함과 다르게 적혀 있을 수 있어서, 선생님이 직접 골라 반납·계속 대여를 신청할 수 있게 한다.
    앱으로 빌린 대여에는 by 가 있으므로 시간이 지나면 이 목록은 저절로 비어 간다 */
function oldLoans() {
  return Object.keys(S.loans).map(function (k) { return S.loans[k]; }).filter(function (l) { return !l.to && !l.by && !mineLoan(l) && !loanReqOpen(l); })
    .sort(function (a, b) { return nameCmp(a.who, b.who); });
}
function openFindLoan() {
  var ls = oldLoans();
  var md = openModal('<h3>🔎 내 대여 찾기</h3><p class="hint">예전에 빌려 간 노트북이에요. <b>내 것</b>을 누르면 반납이나 계속 대여를 신청할 수 있어요. 정보담당이 확인하고 승인해요.</p>' +
    (ls.length ? '<div class="dvs">' + ls.map(function (l) { var d = S.devs[l.dev]; return '<button type="button" class="dv" data-fl="' + l.id + '"><span class="dv-i" aria-hidden="true">💼</span><span class="dv-m"><b>' + esc(l.who) + '</b><small>' + esc([nbName(d), l.from ? l.from + '부터' : ''].filter(Boolean).join(' · ')) + '</small></span></button>'; }).join('') + '</div>'
      : '<div class="empty"><b>📭</b>남아 있는 예전 대여가 없어요</div>'));
  md.el.querySelectorAll('[data-fl]').forEach(function (b) {
    b.onclick = function () {
      var l = S.loans[b.dataset.fl]; md.close();
      var m2 = openModal('<h3>💼 ' + esc(l.who) + '</h3><p class="hint">' + esc(nbName(S.devs[l.dev])) + (l.from ? ' · ' + esc(l.from) + '부터' : '') + '<br>내가 빌린 노트북이 맞으면 골라 주세요.</p>' +
        '<div class="acts"><button type="button" class="btn main" data-a="back">↩️ 반납 신청</button><button type="button" class="btn" data-a="keep">🔁 계속 대여 신청</button></div>');
      m2.el.querySelector('[data-a=back]').onclick = function () { m2.close(); openBackReq(l); };
      m2.el.querySelector('[data-a=keep]').onclick = function () { m2.close(); openKeepReq(l); };
    };
  });
}
/** 이 대여에 걸려 있는 처리 전 반납·계속 대여 신청 */
function loanReqOpen(l, kind) { return reqList(function (r) { return r.ln === l.id && reqOpen(r) && (kind ? r.k === kind : (r.k === 'back' || r.k === 'keep')); })[0] || null; }
function nbName(d) { return d ? (d.no ? d.no + '번 · ' : '') + nbModel(d) : '노트북'; }

/** 선생님: 반납 신청 — 신청만 보낸다. 서명은 정보담당이 승인한 뒤(openSign) */
function openBackReq(l) {
  var d = S.devs[l.dev];
  ask('반납 신청할까요?', esc(nbName(d)) + '<br>정보담당이 승인하면 ✍️ 서명 알림이 떠요. 그동안 개인 파일을 지우고 윈도우 비밀번호를 없애 두세요.', { ok: '반납 신청' }).then(function (v) {
    if (!v) return;
    var r = { k: 'back', ln: l.id, t: nbName(d) + ' 반납' }; if (l.dev) r.dev = l.dev;
    DB.addReq(r).then(function () { toast('반납 신청을 보냈어요'); render(); }, function (e) { delete S.reqs[r.id]; toast('보내지 못했어요. ' + errWhy(e), 4500); render(); });
  });
}
/** 선생님: 계속 대여 신청 — 새 반납 예정일(선택). 서명은 승인 뒤 */
function openKeepReq(l) {
  var d = S.devs[l.dev];
  var md = openModal('<h3>🔁 노트북 계속 대여 신청</h3><p class="hint">' + esc(nbName(d)) + ' · ' + esc(meLabel()) + '</p>' +
    '<div class="fld"><label for="kTo">언제까지 쓸까요? <small class="muted">(선택)</small></label><input id="kTo" type="date" min="' + ymd(new Date()) + '"></div>' +
    '<div class="fld"><label for="kTxt">어디에 쓰나요? <small class="muted">(선택)</small></label><input id="kTxt" maxlength="100" placeholder="예: 내년에도 수업 준비에 사용"></div>' +
    '<p class="hint">정보담당이 승인하면 ✍️ 서명 알림이 떠요. 서명하면 계속 대여로 적혀요.</p>' +
    '<div class="row end"><button type="button" class="btn main big" id="kOk">계속 대여 신청</button></div>');
  md.el.querySelector('#kOk').onclick = function () {
    var to = md.el.querySelector('#kTo').value, txt = md.el.querySelector('#kTxt').value.trim(), btn = this;
    if (to && to < ymd(new Date())) { toast('지난 날짜예요'); return; }
    var r = { k: 'keep', ln: l.id, t: nbName(d) + ' 계속 대여' + (to ? ' ~ ' + to : '') }; if (l.dev) r.dev = l.dev; if (to) r.to = to; if (txt) r.txt = txt;
    btn.disabled = true;
    DB.addReq(r).then(function () { md.close(); toast('계속 대여 신청을 보냈어요'); render(); }, function (e) { delete S.reqs[r.id]; btn.disabled = false; toast('보내지 못했어요. ' + errWhy(e), 4500); });
  };
}
/** 선생님: 승인된 신청에 서명. 반납은 초기화 두 가지를 체크해야 서명할 수 있다 */
function openSign(r) {
  if (!r || r.st !== 'ok') { toast('지금은 서명할 수 없는 신청이에요'); return; }
  var l = r.ln ? S.loans[r.ln] : null, d = S.devs[r.dev] || (l ? S.devs[l.dev] : null), back = r.k === 'back';
  var md = openModal('<h3>' + (r.k === 'loan' ? '💼 대여 서명' : back ? '↩️ 반납 서명' : '🔁 계속 대여 서명') + '</h3>' +
    '<p class="hint"><b>' + esc(nbName(d)) + '</b> · ' + esc(r.who) + (r.k === 'keep' && r.to ? ' · ' + esc(r.to) + '까지' : '') + '</p>' +
    (back ? '<div class="fld"><span class="lbl">초기화 확인</span><div class="cks">' +
      '<label class="bk-it"><input type="checkbox" id="gI1">개인 파일을 모두 지웠어요</label>' +
      '<label class="bk-it"><input type="checkbox" id="gI2">윈도우 비밀번호를 없앴어요</label></div></div>' : '') +
    '<div class="fld"><span class="lbl">서명</span><div id="gSg"></div></div>' +
    '<p class="hint">' + (r.k === 'loan' ? '서명한 뒤 정보담당에게 노트북을 받아요. 반납할 때는 초기화(개인 파일 삭제, 윈도우 비밀번호 없음)해서 돌려주세요.'
      : back ? '서명한 뒤 노트북을 정보담당에게 돌려주세요. 정보담당이 확인하면 반납이 끝나요.' : '서명하면 계속 대여로 적혀요.') + ' 서명은 본인과 정보담당만 볼 수 있어요.</p>' +
    '<div class="row end"><button type="button" class="btn main big" id="gOk">서명하기</button></div>');
  var pad = signPad(md.el.querySelector('#gSg'));
  md.el.querySelector('#gOk').onclick = function () {
    var btn = this;
    if (back && !(md.el.querySelector('#gI1').checked && md.el.querySelector('#gI2').checked)) { toast('초기화 두 가지를 확인하고 체크해 주세요'); return; }
    if (pad.empty()) { toast('서명해 주세요'); return; }
    btn.disabled = true;
    DB.signReq(r.id, pad.data()).then(function () { md.close(); toast(r.k === 'loan' ? '서명했어요. 노트북을 받으러 오세요' : back ? '서명했어요. 노트북을 돌려주세요' : '서명했어요 ✅', 3500); render(); },
      function (e) { btn.disabled = false; toast('서명을 보내지 못했어요. ' + errWhy(e), 4500); });
  };
}

/** 관리자: 노트북 신청 처리 — 단계에 따라 승인(new) / 직접 서명받아 끝내기(ok) / 건네주기·반납 받기(sg) */
function reqAct(r) {
  if (r.k === 'loan') { if (r.st === 'new') pickNbForReq(r); else openGive(r); return; }
  var l = S.loans[r.ln];
  if (!l || l.to) { toast('이미 반납됐거나 없는 대여예요. 반려로 정리해 주세요', 3500); return; }
  if (r.st === 'new') { (r.k === 'back' ? approveBack : approveKeep)(l, r); return; }
  (r.k === 'back' ? openBack : openKeep)(l, r);
}
/** 관리자: 반납 신청 승인 → 선생님 화면에 서명 알림 */
function approveBack(l, r) {
  ask('반납 신청을 승인할까요?', '<b>' + esc(l.who) + '</b> · ' + esc(nbName(S.devs[l.dev])) + '<br>승인하면 선생님 화면에 ✍️ 서명 알림이 떠요. 서명이 들어오면 노트북을 받고 [반납 받기]를 눌러요.',
    { input: '전할 말 (선택)', max: 100, ok: '승인', chips: ['지금 가져오세요', '5학년 1반 캐비넷에 넣어 주세요'] }).then(function (v) {
    if (v == null) return;
    DB.saveReq(r.id, { st: 'ok', res: (v && v !== true ? String(v) : '승인').slice(0, 200) }); toast('승인했어요'); render();
  });
}
/** 관리자: 계속 대여 승인 — 반납 예정일을 정해 주고 서명을 기다린다. 서명이 들어오면 저절로 마무리된다(settleKeeps) */
function approveKeep(l, r) {
  var md = openModal('<h3>🔁 계속 대여 승인</h3><p class="hint"><b>' + esc(l.who) + '</b> · ' + esc(nbName(S.devs[l.dev])) + (l.from ? ' · ' + esc(l.from) + '부터' : '') + (r.txt ? '<br>' + esc(r.txt) : '') + '</p>' +
    '<div class="fld"><label for="pTo">새 반납 예정일 <small class="muted">(선택)</small></label><input id="pTo" type="date" value="' + esc(r.to || '') + '"></div>' +
    '<p class="hint">승인하면 선생님 화면에 ✍️ 서명 알림이 떠요. 서명하면 계속 대여로 저절로 적혀요.</p>' +
    '<div class="row end"><button type="button" class="btn main big" id="pOk">승인</button></div>');
  md.el.querySelector('#pOk').onclick = function () {
    var to = md.el.querySelector('#pTo').value;
    DB.saveReq(r.id, { st: 'ok', to: to, t: (nbName(S.devs[l.dev]) + ' 계속 대여' + (to ? ' ~ ' + to : '')).slice(0, 120), res: '승인' }); md.close(); toast('승인했어요'); render();
  };
}
/** 계속 대여를 대여 기록에 적기(관리자). sid = 서명 id(없으면 '') */
function keepApply(l, r, to, sid) {
  var rest = (l.memo || '').replace(/반납 예정 \d{4}-\d{2}-\d{2}( · )?/, '');
  var p = { kd: ymd(new Date()), memo: [to ? '반납 예정 ' + to : '', rest].filter(Boolean).join(' · ').slice(0, 100) }; if (sid) p.kq = sid;
  DB.saveLoan(l.id, p); if (l.dev && S.devs[l.dev]) DB.log(l.dev, 'keep', l.who + (to ? ' · ' + to + '까지' : ''));
  if (r) DB.saveReq(r.id, { st: 'done', sg: sid === r.id ? true : '', res: '계속 대여' + (to ? ' ~ ' + to : '') });
}
/** 서명이 끝난 계속 대여 신청은 주고받을 기기가 없으므로 관리자 화면이 열려 있을 때 저절로 마무리한다 */
function settleKeeps() {
  reqList(function (r) { return r.k === 'keep' && r.st === 'sg'; }).forEach(function (r) {
    var l = S.loans[r.ln]; if (!l || l.to) return;
    keepApply(l, r, r.to || '', r.id);
  });
}

/** 서명 칸 한 덩어리(관리자 창): 선생님이 한 서명이 있으면 보여 주고, 없으면 이 화면에 바로 받는다(선택) */
function sigBlock(r, id) {
  return reqSigned(r) ? '<div class="fld sg-v"><span class="lbl">선생님이 한 서명 <small>' + esc(r.who) + '</small></span>' + sigImg(r.id) + '</div>'
    : '<div class="fld"><span class="lbl">빌린 사람 서명 <small>(선택 — 지금 이 화면에 받아요)</small></span><div id="' + id + '"></div></div>';
}
/** 서명 정하기: 선생님 서명이 있으면 그 id, 화면에 받았으면 저장한 새 id, 없으면 '' */
function sigPick(r, pad) {
  if (reqSigned(r)) return Promise.resolve(r.id);
  if (pad && !pad.empty()) return DB.putSig(pad.data());
  return Promise.resolve('');
}
/** 관리자: 노트북 건네주기 — 승인 때 맡아 둔 노트북으로 대여 기록을 만든다. 서명이 아직이면 이 화면에 받을 수 있다 */
function openGive(r) {
  var d = S.devs[r.dev];
  if (!d) { toast('맡아 둔 노트북이 장부에 없어요. 반려한 뒤 다시 신청받아 주세요', 4000); return; }
  if (Object.keys(S.loans).some(function (k) { var x = S.loans[k]; return x.dev === d.id && !x.to; })) { toast('이 노트북은 이미 대여 중이에요. 반려한 뒤 다시 신청받아 주세요', 4000); return; }
  var md = openModal('<h3>💼 노트북 건네주기</h3><p class="hint"><b>' + esc(r.who) + '</b> · ' + esc(nbName(d)) + (r.to ? ' · 반납 예정 ' + esc(r.to) : '') + (r.txt ? '<br>' + esc(r.txt) : '') + '</p>' + sigBlock(r, 'aSg') +
    '<div class="row end"><button type="button" class="btn main big" id="aOk">건네줌 · 대여 시작</button></div>');
  var padBox = md.el.querySelector('#aSg'), pad = padBox ? signPad(padBox) : null; loadSigs(md.el);
  md.el.querySelector('#aOk').onclick = function () {
    var btn = this; btn.disabled = true;
    sigPick(r, pad).then(function (sid) {
      var L = { who: r.who, from: ymd(new Date()), dev: d.id, by: r.by }; if (d.mk) L.mk = d.mk; if (sid) L.rq = sid;
      var memo = [r.to ? '반납 예정 ' + r.to : '', r.txt || ''].filter(Boolean).join(' · ').slice(0, 100); if (memo) L.memo = memo;
      DB.saveLoan(DB.newId('loan'), L); DB.log(d.id, 'loan', r.who);
      DB.saveReq(r.id, { st: 'done', sg: sid === r.id ? true : '', res: nbName(d) }); md.close(); toast('빌려줬어요'); render();
    }, function (e) { btn.disabled = false; toast('서명을 저장하지 못했어요. ' + errWhy(e), 4500); });
  };
}
/** 관리자: 반납 받기 — 실물을 보고 초기화 두 가지를 체크한다(안 됐으면 빼고 받으면 '초기화 미확인'으로 남는다) */
function openBack(l, r) {
  var d = S.devs[l.dev];
  var md = openModal('<h3>↩️ 반납 받기</h3><p class="hint"><b>' + esc(l.who) + '</b> · ' + esc(nbName(d)) + (l.from ? ' · ' + esc(l.from) + '부터' : '') + '</p>' + sigBlock(r, 'aSg') +
    '<div class="fld"><span class="lbl">초기화 확인 <small>(노트북을 켜서 직접 확인)</small></span><div class="cks">' +
    '<label class="bk-it"><input type="checkbox" id="aI1">개인 파일이 지워져 있어요</label>' +
    '<label class="bk-it"><input type="checkbox" id="aI2">윈도우 비밀번호가 없어요</label></div></div>' +
    (reqSigned(r) ? '<p class="hint">선생님은 초기화했다고 체크하고 서명했어요. 실물을 보고 다시 확인해 주세요.</p>' : '') +
    '<p class="hint">초기화가 안 됐으면 체크를 빼고 받을 수 있어요. 그러면 ‘초기화 미확인’으로 남아요.</p>' +
    '<div class="row end"><button type="button" class="btn main big" id="aOk">반납 처리</button></div>');
  var padBox = md.el.querySelector('#aSg'), pad = padBox ? signPad(padBox) : null; loadSigs(md.el);
  md.el.querySelector('#aOk').onclick = function () {
    var ini = md.el.querySelector('#aI1').checked && md.el.querySelector('#aI2').checked, btn = this; btn.disabled = true;
    sigPick(r, pad).then(function (sid) {
      var p = { to: ymd(new Date()), ini: ini ? true : '' }; if (sid) p.bq = sid;
      DB.saveLoan(l.id, p); if (l.dev && S.devs[l.dev]) DB.log(l.dev, 'back', l.who + (ini ? ' · 초기화 확인' : ' · 초기화 미확인'));
      /* 이 대여에 걸려 있던 신청은 함께 닫는다(반납했는데 계속 대여 신청이 남지 않게) */
      reqList(function (x) { return x.ln === l.id && reqOpen(x); }).forEach(function (x) { DB.saveReq(x.id, { st: 'done', sg: x.st === 'sg' ? true : '', res: x.k === 'back' ? '반납 완료' + (ini ? '' : ' (초기화 미확인)') : '반납으로 끝남' }); });
      md.close(); toast('반납 처리했어요' + (ini ? '' : ' · 초기화 미확인'), 3000); render();
    }, function (e) { btn.disabled = false; toast('서명을 저장하지 못했어요. ' + errWhy(e), 4500); });
  };
}
/** 관리자: 계속 대여를 바로 적기 — 신청 없이(⋯ 더 보기) 또는 승인했는데 선생님이 서명을 안 하고 찾아왔을 때. 이 화면에 서명을 받을 수 있다 */
function openKeep(l, r) {
  var d = S.devs[l.dev], due = (r && r.to) || '';
  var md = openModal('<h3>🔁 계속 대여 확인</h3><p class="hint"><b>' + esc(l.who) + '</b> · ' + esc(nbName(d)) + (l.from ? ' · ' + esc(l.from) + '부터' : '') + (r && r.txt ? '<br>' + esc(r.txt) : '') + '</p>' + sigBlock(r, 'aSg') +
    '<div class="fld"><label for="aTo">새 반납 예정일 <small class="muted">(선택)</small></label><input id="aTo" type="date" value="' + esc(due) + '"></div>' +
    '<div class="row end"><button type="button" class="btn main big" id="aOk">계속 대여로 적기</button></div>');
  var padBox = md.el.querySelector('#aSg'), pad = padBox ? signPad(padBox) : null; loadSigs(md.el);
  md.el.querySelector('#aOk').onclick = function () {
    var to = md.el.querySelector('#aTo').value, btn = this; btn.disabled = true;
    sigPick(r, pad).then(function (sid) { keepApply(l, r, to, sid); md.close(); toast('계속 대여로 적었어요'); render(); },
      function (e) { btn.disabled = false; toast('서명을 저장하지 못했어요. ' + errWhy(e), 4500); });
  };
}
/** 관리자: 대여 한 건 더 보기 — 서명 현황, 대여 서명 받기, 계속 대여, 이름 고치기 */
function openLoanCard(l) {
  var d = S.devs[l.dev], x = loanDays(l), sigs = [];
  if (l.rq) sigs.push(['대여 서명', l.rq]); if (l.kq) sigs.push(['계속 대여 서명' + (l.kd ? ' (' + l.kd + ')' : ''), l.kq]);
  var md = openModal('<h3>🙋 ' + esc(l.who) + '</h3><p class="hint">' + esc(nbName(d)) + ' · ' + esc([l.from ? l.from + '부터' : '', x.n ? x.n + '일째' : '', x.due ? '반납 예정 ' + x.due : ''].filter(Boolean).join(' · ')) + '</p>' +
    '<p class="hint">대여 서명 ' + (l.rq ? '✅ 있음' : '없음') + ' · 계속 대여 서명 ' + (l.kq ? '✅ 있음' : '없음') + '</p>' +
    '<div class="acts">' + (sigs.length ? '<button type="button" class="btn" data-a="see">✍️ 서명 보기</button>' : '') +
    (l.rq ? '' : '<button type="button" class="btn" data-a="sign">✍️ 대여 서명 받기</button>') +
    '<button type="button" class="btn" data-a="keep">🔁 계속 대여</button><button type="button" class="btn" data-a="name">✏️ 빌린 사람 이름 고치기</button><button type="button" class="btn main" data-a="back">↩️ 반납 받기</button></div>');
  var act = { see: function () { sigView(l.who + ' 서명', sigs); },
    sign: function () {
      var m2 = openModal('<h3>✍️ 대여 서명 받기</h3><p class="hint"><b>' + esc(l.who) + '</b> · ' + esc(nbName(d)) + '<br>반납할 때는 초기화(개인 파일 삭제, 윈도우 비밀번호 없음)해서 돌려주세요.</p><div id="sSg"></div><div class="row end"><button type="button" class="btn main big" id="sOk">서명 저장</button></div>');
      var pad = signPad(m2.el.querySelector('#sSg'));
      m2.el.querySelector('#sOk').onclick = function () {
        var btn = this; if (pad.empty()) { toast('서명해 주세요'); return; } btn.disabled = true;
        DB.putSig(pad.data()).then(function (sid) { DB.saveLoan(l.id, { rq: sid }); m2.close(); toast('대여 서명을 받았어요'); render(); }, function (e) { btn.disabled = false; toast('저장하지 못했어요. ' + errWhy(e), 4500); });
      };
    },
    keep: function () { openKeep(l, loanReqOpen(l, 'keep')); },
    back: function () { openBack(l, loanReqOpen(l, 'back')); },
    name: function () { ask('빌린 사람 이름', '선생님이 자기 대여를 찾을 수 있게 <b>성함</b>이 들어가게 적어 주세요. 번호 붙이기도 이 이름 순서로 해요.', { input: '예: 김한려 (5학년 1반)', value: l.who, need: true, max: 40, ok: '고치기' }).then(function (v) { if (!v) return; DB.saveLoan(l.id, { who: String(v).replace(/\s+/g, ' ').slice(0, 40) }); render(); }); } };
  md.el.querySelectorAll('[data-a]').forEach(function (b) { b.onclick = function () { md.close(); act[b.dataset.a](); }; });
}

/* ────────────── 🏷️ 번호 붙이기(자동) · 라벨 · 서명 장부 인쇄 ────────────── */
/** 이름 순서: 한글 이름 가나다순 먼저, 그 밖(영문 등)은 뒤 */
function nameCmp(a, b) { var ka = /^[가-힣]/.test(a) ? 0 : 1, kb = /^[가-힣]/.test(b) ? 0 : 1; return (ka - kb) || String(a).localeCompare(String(b), 'ko'); }
/**
 * 번호 계획: 지금 빌려 간 사람 이름 순으로 1번부터, 남은 노트북이 그 뒤를 잇는다.
 * 어느 노트북인지 연결 안 된 대여는 남은 노트북(같은 제조사 먼저)에 임의로 잇는다 — 번호표를 지금 붙이는 것이라 실물은 그 사람이 들고 있는 것이 그 번호가 된다.
 * → {rows:[{no, d, l?, link?}], none:[연결할 노트북이 모자란 대여]}
 */
function labelPlan() {
  var nbs = all().filter(function (d) { return d.t === 'nb' && alive(d); });
  var open = Object.keys(S.loans).map(function (k) { return S.loans[k]; }).filter(function (l) { return !l.to; })
    .sort(function (a, b) { return nameCmp(a.who, b.who) || (a.at || 0) - (b.at || 0); });
  var pool = nbFree(), taken = {}, rows = [], none = [], n = 0;
  open.forEach(function (l) {
    var d = l.dev && S.devs[l.dev] && !taken[l.dev] ? S.devs[l.dev] : null, link = false;
    if (!d) {
      var i = -1; pool.some(function (x, j) { if (!l.mk || x.mk === l.mk) { i = j; return true; } return false; });
      if (i < 0 && pool.length) i = 0;
      if (i >= 0) { d = pool.splice(i, 1)[0]; link = true; }
    }
    if (!d) { none.push(l); return; }
    taken[d.id] = 1; rows.push({ no: ++n, d: d, l: l, link: link });
  });
  nbs.filter(function (d) { return !taken[d.id]; }).sort(function (a, b) { return ((a.no || 999) - (b.no || 999)) || natCmp(nbModel(a), nbModel(b)) || natCmp(a.id, b.id); })
    .forEach(function (d) { rows.push({ no: ++n, d: d }); });
  return { rows: rows, none: none };
}
function no2(n) { return (n < 10 ? '0' : '') + n; }
function openLabel() {
  var P = labelPlan(), chg = P.rows.filter(function (x) { return x.d.no !== x.no || x.link; }).length;
  var where = function (x) { return x.l ? x.l.who : x.d.fix ? x.d.fix : x.d.st === 'cand' ? '불용 검토' : '보관 중'; };
  var md = openModal('<h3>🏷️ 노트북 번호 붙이기</h3><p class="hint">지금 빌려 간 사람 이름 순(가나다, 영문 이름은 뒤)으로 1번부터 붙이고, 남은 노트북이 그 뒤를 이어요.</p>' +
    (P.rows.length ? '<div class="tb-wrap"><table class="tb lbl-tb"><thead><tr><th>번호</th><th>빌린 사람·위치</th><th>노트북</th><th>바뀌는 것</th></tr></thead><tbody>' + P.rows.map(function (x) {
      var c = []; if (x.d.no !== x.no) c.push(x.d.no ? x.d.no + '번 → ' + x.no + '번' : '번호 새로'); if (x.link) c.push('노트북 연결');
      return '<tr' + (x.l ? ' class="on"' : '') + '><td><b>' + no2(x.no) + '</b></td><td>' + esc(where(x)) + '</td><td>' + esc(nbModel(x.d)) + (x.d.sn ? ' <small class="muted">S/N ' + esc(x.d.sn) + '</small>' : '') + '</td><td>' + esc(c.join(' · ') || '그대로') + '</td></tr>';
    }).join('') + '</tbody></table></div>' : '<div class="empty"><b>📭</b>장부에 노트북이 없어요</div>') +
    (P.rows.some(function (x) { return x.link; }) ? '<p class="hint">‘노트북 연결’은 어느 노트북인지 적혀 있지 않던 대여를 남은 노트북에 임의로 잇는 거예요. 모델이 여러 가지면 실물을 보고 🙋 대여 중에서 고쳐 주세요.</p>' : '') +
    (P.none.length ? '<p class="hint">⚠️ 이을 노트북이 모자라 번호를 못 붙인 대여: ' + esc(P.none.map(function (l) { return l.who; }).join(', ')) + '</p>' : '') +
    '<div class="row end"><button type="button" class="btn" id="lbCopy">📋 목록 복사</button><button type="button" class="btn" id="lbPrint">🖨️ 라벨 인쇄</button>' +
    (chg ? '<button type="button" class="btn main" id="lbGo">이대로 번호 붙이기 (' + chg + '대)</button>' : '') + '</div>' +
    (chg ? '' : '<p class="hint">✅ 번호가 이미 이 순서대로 붙어 있어요.</p>'), { wide: true });
  var text = function () { return P.rows.map(function (x) { return no2(x.no) + '\t' + where(x) + '\t' + nbModel(x.d); }).join('\n'); };
  md.el.querySelector('#lbCopy').onclick = function () {
    var done = function () { toast('목록을 복사했어요'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text()).then(done, function () { toast('복사하지 못했어요'); }); else toast('이 브라우저에서는 복사할 수 없어요');
  };
  md.el.querySelector('#lbPrint').onclick = function () { md.close(); printLabels(P.rows); };
  var go = md.el.querySelector('#lbGo');
  if (go) go.onclick = function () {
    ask('번호를 붙일까요?', '노트북 ' + chg + '대의 번호가 바뀌어요. 예전 번호는 기기 이력에 남아요.', { ok: '번호 붙이기' }).then(function (v) {
      if (!v) return;
      P.rows.forEach(function (x) {
        if (x.d.no !== x.no) DB.saveDev(x.d.id, { no: x.no }, 'edit', '번호 ' + (x.d.no ? x.d.no + '번 → ' : '') + x.no + '번');
        if (x.link) { DB.saveLoan(x.l.id, { dev: x.d.id }); DB.log(x.d.id, 'loan', x.l.who + (x.l.from ? ' (' + x.l.from + '부터)' : '')); }
      });
      md.close(); toast('번호를 붙였어요 🏷️'); render(); openLabel();
    });
  };
}
/** 인쇄: 화면은 그대로 두고 #printArea 만 종이에 찍는다(ledger.css @media print) */
function printOut(html, page) {
  var p = $('printArea'); if (!p) { p = document.createElement('div'); p.id = 'printArea'; document.body.appendChild(p); }
  p.innerHTML = '<style>@page{size:' + page + ';margin:12mm}</style>' + html;
  setTimeout(function () { window.print(); }, 200);
}
function printLabels(rows) {
  var school = (S.cfg && S.cfg.school) || '';
  printOut('<div class="pl">' + rows.map(function (x) { return '<div class="pl-i"><b>노트북 ' + no2(x.no) + '</b><span>' + esc([school, nbModel(x.d)].filter(Boolean).join(' · ')) + '</span></div>'; }).join('') + '</div>', 'A4 portrait');
}
/** 서명 장부: 대여 중인 것 먼저(번호순), 반납된 것은 뒤(최근 반납 먼저). 서명이 없는 칸은 비워 둬서 종이에 받아도 된다 */
function printBook() {
  var ls = Object.keys(S.loans).map(function (k) { return S.loans[k]; });
  var noOf = function (l) { var d = S.devs[l.dev]; return d && d.no ? d.no : 999; };
  var open = ls.filter(function (l) { return !l.to; }).sort(function (a, b) { return (noOf(a) - noOf(b)) || nameCmp(a.who, b.who); });
  var done = ls.filter(function (l) { return l.to; }).sort(function (a, b) { return String(b.to).localeCompare(String(a.to)); });
  var rows = open.concat(done), ids = {};
  if (!rows.length) { toast('대여 기록이 없어요'); return; }
  rows.forEach(function (l) { ['rq', 'bq', 'kq'].forEach(function (k) { if (l[k]) ids[l[k]] = 1; }); });
  toast('서명을 불러오는 중…', 1500);
  Promise.all(Object.keys(ids).map(function (id) { return DB.sig(id); })).then(function () {
    var im = function (id) { return id && S.sigs[id] ? '<img src="' + S.sigs[id] + '" alt="서명">' : ''; };
    var school = (S.cfg && S.cfg.school) || '';
    printOut('<div class="pb"><h1>노트북 대여·반납 서명 장부</h1><p class="pb-h"><span>' + esc(school) + '</span><span>출력일 ' + ymd(new Date()) + ' · 대여 중 ' + open.length + '건 · 반납 ' + done.length + '건</span></p>' +
      '<table><thead><tr><th>번호</th><th>성명</th><th>노트북</th><th>대여일</th><th>대여 서명</th><th>계속대여 서명</th><th>반납일</th><th>반납 서명</th><th>초기화</th></tr></thead><tbody>' + rows.map(function (l) {
        var d = S.devs[l.dev];
        return '<tr><td>' + (d && d.no ? no2(d.no) : '') + '</td><td>' + esc(l.who) + '</td><td>' + esc(d ? nbModel(d) : (l.mk || '')) + '</td><td>' + esc(l.from || '') + '</td><td class="s">' + im(l.rq) + '</td><td class="s">' + im(l.kq) + (l.kd ? '<small>' + esc(l.kd) + '</small>' : '') + '</td><td>' + esc(l.to || '') + '</td><td class="s">' + im(l.bq) + '</td><td>' + (l.to ? (l.ini ? '확인' : '미확인') : '') + '</td></tr>';
      }).join('') + '</tbody></table><p class="pb-f">※ 초기화: 개인 파일 삭제, 윈도우 비밀번호 없음(해제) 상태를 말합니다. 화면에 서명한 것은 그림으로 들어가고, 빈칸은 종이에 직접 서명받을 수 있습니다.</p></div>', 'A4 landscape');
  });
}


/* ════════════ 선생님 화면: 처음 설정 → 🏠 내 교실 → 수리·토너·노트북 신청 ════════════ */
/* 자리(직책): 한 실에 여러 사람이 있을 때 기기의 seat 로 나눈다. '학생 01'~'학생 34'처럼 번호만 다른 자리는 한 묶음('학생')으로 본다 */
function seatKey(x) { return String(x || '').replace(/\s*\d+$/, ''); }
function seatsOf(room) {
  var m = {}, order = [], p = S.places.filter(function (x) { return x.n === room; })[0];
  ((p && p.seats) || []).forEach(function (k) { if (!m[k]) { m[k] = {}; order.push(k); } });
  all().forEach(function (d) { if (alive(d) && d.loc === room && d.seat) { var k = seatKey(d.seat); if (!m[k]) { m[k] = {}; order.push(k); } m[k][d.seat] = 1; } });
  return order.map(function (k) { return { k: k, n: Math.max(1, Object.keys(m[k]).length) }; });
}
function mySeats(room) { return ((S.me && S.me.seats) || {})[room] || []; }
function roomLabel(room) { var p = mySeats(room); return room + (p.length ? ' · ' + p.join(', ') : ''); }
/** 처음 한 번: 이름 · 내 학급(하나) · 담당 실(여러 개). 🏠 내 교실의 [바꾸기]로 다시 연다 */
function drawSetup(m) {
  /* 새 학년도: 작년 반을 미리 골라 두지 않는다 — 같은 이름의 반이 이제 다른 교실이라, 그대로 저장하면 남의 교실을 확인하게 된다 */
  var ny = !!(S.me && S.round && S.me.ry !== S.round.y);
  if (ny && !(S.draft && S.draft.ny === S.round.y)) S.draft = { ny: S.round.y, name: S.me.name, cls: null, rooms: (S.me.rooms || []).filter(function (r) { return r !== S.me.cls; }), seats: JSON.parse(JSON.stringify(S.me.seats || {})) };
  var D = S.draft || (S.draft = S.me ? { name: S.me.name, cls: S.me.cls || '', rooms: (S.me.rooms || []).filter(function (r) { return r !== S.me.cls; }), seats: JSON.parse(JSON.stringify(S.me.seats || {})) } : { name: store('rp_name') || '', cls: null, rooms: [], seats: {} });
  var cls = S.places.filter(function (p) { return p.g === '학급'; }), etc = S.places.filter(function (p) { return p.g !== '학급'; });
  m.innerHTML = '<section class="card setup"><h2 class="h2">' + (S.me && S.round && S.me.ry !== S.round.y ? '🗓️ ' + S.round.y + '학년도예요. 우리 반·맡은 실을 다시 확인해 주세요' : S.me ? '내 정보 바꾸기' : '처음 한 번만 알려 주세요') + '</h2>' +
    '<p class="hint"><a href="guide.html">📖 처음이세요? 그림으로 보는 사용법</a></p>' +
    '<div class="fld"><label for="meName"><em class="stp">1</em> 성함</label><input id="meName" maxlength="20" placeholder="예: 홍길동" autocomplete="name" value="' + esc(D.name) + '"></div>' +
    '<div class="fld"><span class="lbl"><em class="stp">2</em> 우리 반 <small>' + (ny ? '올해 맡은 반을 골라 주세요' : '하나만') + '</small></span><div class="chips" role="group" aria-label="우리 반">' +
      cls.map(function (p) { return '<button type="button" class="chip" data-cls="' + esc(p.n) + '" aria-pressed="' + (D.cls === p.n) + '">' + esc(p.n) + '</button>'; }).join('') +
      '<button type="button" class="chip add" data-cls="" aria-pressed="' + (D.cls === '') + '">담임이 아니에요</button></div></div>' +
    '<div class="fld"><span class="lbl"><em class="stp">3</em> 맡은 실 <small>' + (ny && D.rooms.length ? '작년에 고른 실이에요. 올해와 다르면 고쳐 주세요' : '여러 개 고를 수 있어요 · 없으면 건너뛰기') + '</small></span>' +
      ['특별실', '일반실'].map(function (g) { return '<h4 class="h4">' + g + '</h4><div class="chips sm" role="group" aria-label="' + g + '">' + etc.filter(function (p) { return p.g === g; }).map(function (p) { return '<button type="button" class="chip" data-rm="' + esc(p.n) + '" aria-pressed="' + (D.rooms.indexOf(p.n) >= 0) + '">' + esc(p.n) + '</button>'; }).join('') + '</div>'; }).join('') +
      D.rooms.slice().sort(natCmp).map(function (rm) {   // 사람이 여럿인 실은 내 자리(직책)도 고른다
        var ss = seatsOf(rm); if (ss.length < 2) return '';
        var pk = D.seats[rm] || [];
        return '<div class="seatbox"><span class="lbl">' + esc(rm) + ' <small>내 자리(직책) — 여러 개 가능</small></span><div class="chips sm" role="group" aria-label="' + esc(rm) + ' 자리">' +
          ss.map(function (x) { return '<button type="button" class="chip" data-seat="' + esc(x.k) + '" data-in="' + esc(rm) + '" aria-pressed="' + (pk.indexOf(x.k) >= 0) + '">' + esc(x.k) + (x.n > 1 ? ' ' + x.n + '자리' : '') + '</button>'; }).join('') +
          '<button type="button" class="chip add" data-seat="" data-in="' + esc(rm) + '" aria-pressed="' + (!pk.length) + '">실 전체</button></div></div>';
      }).join('') + '</div>' +
    '<div class="row end">' + (S.me && !(S.round && S.me.ry !== S.round.y) ? '<button type="button" class="btn ghost" id="meNo">취소</button>' : '') + '<button type="button" class="btn main big" id="meOk">' + (S.me ? '저장' : '시작하기') + '</button></div></section>';
  var nm = $('meName'); nm.oninput = function () { D.name = nm.value; };
  m.querySelectorAll('[data-cls]').forEach(function (b) { b.onclick = function () { D.cls = b.dataset.cls; render(); }; });
  m.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { var i = D.rooms.indexOf(b.dataset.rm); if (i >= 0) { D.rooms.splice(i, 1); delete D.seats[b.dataset.rm]; } else D.rooms.push(b.dataset.rm);
    var y = window.scrollY; render(); window.scrollTo(0, y);
    /* 방금 고른 실에 자리 고르기가 생겼으면 화면 안으로 데려온다(실 목록 아래에 생겨서 못 볼 수 있다) */
    var box = document.querySelector('.seatbox [data-in="' + b.dataset.rm.replace(/"/g, '') + '"]');
    if (i < 0 && box) box.parentNode.parentNode.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }; });
  m.querySelectorAll('[data-seat]').forEach(function (b) {
    b.onclick = function () {
      var rm = b.dataset.in, k = b.dataset.seat, pk = D.seats[rm] || (D.seats[rm] = []), i = pk.indexOf(k), y = window.scrollY;
      if (!k) D.seats[rm] = []; else if (i >= 0) pk.splice(i, 1); else pk.push(k);
      render(); window.scrollTo(0, y);
    };
  });
  if ($('meNo')) $('meNo').onclick = function () { S.draft = null; S.editMe = false; render(); };
  $('meOk').onclick = function () {
    var name = D.name.trim(), rooms = (D.cls ? [D.cls] : []).concat(D.rooms.slice().sort(natCmp));
    if (!name) { toast('성함을 적어 주세요'); nm.focus(); return; }
    if (ny && D.cls === null) { toast('올해 우리 반을 골라 주세요. 담임이 아니면 [담임이 아니에요]를 눌러 주세요', 4000); return; }
    if (!rooms.length) { toast('우리 반이나 맡은 실을 하나는 골라 주세요'); return; }
    var seats = {}; rooms.forEach(function (r) { if (D.seats[r] && D.seats[r].length) seats[r] = D.seats[r].slice(); });
    S.me = { name: name.slice(0, 20), cls: D.cls || '', rooms: rooms, seats: seats }; if (S.round) S.me.ry = S.round.y; store('lg_me', S.me); store('rp_name', S.me.name); S.draft = null; S.editMe = false; if (S.tab !== 'nb') S.tab = 'mine'; render(); window.scrollTo(0, 0);
  };
}

/** 🏠 내 교실: 맡은 실마다 기기 목록 — 확인(대장 작성) · 수리 신청 · 토너 신청 */
function mineRow(d) {
  var T = TYPES[d.t], sb = subOf(d.id), rep = repOpenFor(d.id).length;
  return '<div class="dv shoot"><button type="button" class="dv-open" data-dev="' + d.id + '"><span class="dv-i" aria-hidden="true">' + T.i + '</span><span class="dv-m"><b>' + esc(devName(d)) + '</b><small>' + esc([d.seat, d.yr ? d.yr + '년식' : ''].filter(Boolean).join(' · ') || '정보 없음') + '</small></span></button>' +
    '<span class="dv-r">' + (!sb && d.st === 'unk' && S.round ? '<span class="dp dp-unk">작년 정보</span>' : '') + (sb ? '<span class="dp dp-sub">확인 대기</span>' + (sb.by === DB.uid ? '<button type="button" class="btn sm" data-subedit="' + sb.id + '">✏️ 고치기</button>' : '') : d.st === 'unk' ? '<button type="button" class="btn sm main" data-shoot="' + d.id + '">' + (S.round ? '✅ 올해도 있어요' : '✅ 확인') + '</button>' : '<span class="dp dp-ok">확인됨</span>') +
    (rep ? '<span class="dp dp-rep">수리 중</span>' : '') +
    '</span></div>';   // 수리 신청 단추는 2026-12-30 뺌 — 수리는 수리 요청 화면에서만(두 군데라 헷갈려서)   // 토너 신청은 2026-12-29 뺌 — 수리 요청 화면(프린터·복사기 → 토너)과 겹쳐서
}
function drawMine(m) {
  var h = '<section class="card me"><div class="bar-row"><div><b>' + esc(S.me.name) + '</b> 선생님<div class="chips sm me-rooms">' + S.me.rooms.map(function (r) { return '<span class="tag">' + esc(roomLabel(r)) + '</span>'; }).join('') + '</div></div><button type="button" class="btn sm ghost" id="meEdit">바꾸기</button></div></section>';
  if (S.round) h += '<div class="note"><b>🗓️ ' + S.round.y + '학년도 기기 조사</b><br>작년 기기가 올해도 그 자리에 있으면 <b>✅ 올해도 있어요</b>, 새로 온 기기는 <b>➕ 기기 추가</b>로 사진을 찍어 넣어 주세요. 없어진 기기는 그대로 두면 정보담당이 확인해요.</div>';
  h += '<p class="hint guide-l"><a href="guide.html">📖 그림으로 보는 사용법</a></p>';
  var shown = {};
  S.me.rooms.forEach(function (rm) {
    /* 자리를 골랐으면: 내 자리 기기 + 자리 없이 함께 쓰는 기기(TV·공용 프린터)만. 다른 사람 자리는 접어 둔다 */
    var allD = roomDevs(rm), pk = mySeats(rm);
    var mine = pk.length ? allD.filter(function (d) { return d.seat && pk.indexOf(seatKey(d.seat)) >= 0; }) : allD;
    var shared = pk.length ? allD.filter(function (d) { return !d.seat; }) : [], ds = mine.concat(shared), other = allD.length - ds.length;
    ds.forEach(function (d) { shown[d.id] = 1; });
    /* 제출만 해도 '한 것'으로 센다 — 반영 전이라고 0 / 5 로 남으면 선생님은 안 된 줄 안다 */
    var sbd = subbedIds(), c = ds.filter(function (d) { return d.st !== 'unk' || sbd[d.id]; }).length, pc = ds.length ? Math.round(c / ds.length * 100) : 0;
    h += '<section class="card"><h2 class="h2">' + esc(roomLabel(rm)) + ' <small>' + ds.length + '대 · ' + (ds.length && c === ds.length ? '✅ 다 했어요' : '한 것 ' + c + ' / ' + ds.length) + '</small></h2><div class="bar"><u style="width:' + pc + '%"></u></div>' +
      bulkGroups(rm).map(function (g) { return '<div class="note bk-note"><b>' + TYPES[g.t].i + ' ' + esc(TYPES[g.t].l) + ' ' + g.total + '대</b> — 아직 ' + g.left.length + '대 남았어요. 같은 모델이면 한 번에 확인할 수 있어요.<div class="row end"><button type="button" class="btn sm main" data-bulk="' + esc(rm) + '" data-bt="' + g.t + '">한꺼번에 확인</button></div></div>'; }).join('') +
      (mine.length ? '<div class="dvs mine">' + mine.map(mineRow).join('') + '</div>' : pk.length ? '<p class="muted">이 자리로 등록된 기기가 없어요. 아래 ➕ 기기 추가로 넣어 주세요.</p>' : '<div class="empty"><b>📦</b>등록된 기기가 없어요. 아래 ➕ 기기 추가로 넣어 주세요.</div>') +
      (shared.length ? '<h4 class="h4">함께 쓰는 기기</h4><div class="dvs mine">' + shared.map(mineRow).join('') + '</div>' : '') +
      '<div class="row end"><a class="btn ghost sm" href="index.html?loc=' + encodeURIComponent(rm) + '">🔧 고장은 수리 요청에서</a>' + (other ? '<button type="button" class="btn ghost sm" data-other="' + esc(rm) + '">다른 자리 기기 ' + other + '대 보기</button>' : '') + '<button type="button" class="btn sm" data-new="' + esc(rm) + '">➕ 기기 추가 <small>(사진 찍어서)</small></button></div></section>';
  });
  m.innerHTML = h + mySubsCard(shown);
  $('meEdit').onclick = function () { S.editMe = true; S.draft = null; render(); };
  m.querySelectorAll('[data-shoot]').forEach(function (b) { b.onclick = function () { S.room = S.devs[b.dataset.shoot].loc; openShoot(b.dataset.shoot); }; });
  m.querySelectorAll('[data-new]').forEach(function (b) { b.onclick = function () { S.room = b.dataset.new; openShoot(null); }; });
  m.querySelectorAll('[data-other]').forEach(function (b) { b.onclick = function () { openRoom(b.dataset.other); }; });
  m.querySelectorAll('[data-subedit]').forEach(function (b) { b.onclick = function () { openSubEdit(b.dataset.subedit); }; });
  m.querySelectorAll('[data-bulk]').forEach(function (b) { b.onclick = function () { S.room = b.dataset.bulk; openBulk(b.dataset.bulk, b.dataset.bt); }; });
  m.querySelectorAll('[data-rep]').forEach(function (b) { b.onclick = function () { openRepair(b.dataset.rep); }; });
  m.querySelectorAll('[data-toner]').forEach(function (b) { b.onclick = function () { openToner(b.dataset.toner); }; });
}

/** 🔧 수리 신청 — 수리요청 앱(reqs)에 기기 번호를 달아 접수한다(담당자 텔레그램 알림 포함) */
function openRepair(id) {
  var d = S.devs[id], k = (TYPES[d.t] || TYPES.etc).rep, src = (S.cfg && S.cfg.devs) || null, syms = [], pick = [];
  if (src) src.forEach(function (x) { if (x.k === k) syms = x.s; });
  if (!syms.length) syms = String((DEF_DEVS[k] || DEF_DEVS.etc).s).split('|');
  var md = openModal('<h3>🔧 수리 신청</h3><p class="hint">' + esc(d.loc) + (d.seat ? ' · ' + esc(d.seat) : '') + ' · ' + esc(devName(d)) + '</p>' +
    (repOpenFor(id).length ? '<div class="note warn">이 기기에 이미 접수된 수리 신청이 있어요. 다른 문제라면 그대로 보내 주세요.</div>' : '') +
    '<div class="fld"><span class="lbl">어떤 문제인가요? <small>여러 개 고를 수 있어요</small></span><div class="chips sm" id="rSym">' + syms.map(function (s) { return '<button type="button" class="chip" data-s="' + esc(s) + '" aria-pressed="false">' + esc(s) + '</button>'; }).join('') + '</div></div>' +
    '<div class="fld"><label for="rTxt">자세히 <small class="muted">(선택)</small></label><textarea id="rTxt" rows="3" maxlength="500" placeholder="언제부터, 어떤 화면이 뜨는지 적어 주시면 빨리 고칠 수 있어요"></textarea></div>' +
    '<label class="ck"><input type="checkbox" id="rUrg"> 급해요 (수업을 못 하고 있어요)</label>' +
    '<div class="row end"><button type="button" class="btn acc big" id="rOk">신청 보내기</button></div>');
  md.el.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { var i = pick.indexOf(b.dataset.s); if (i >= 0) pick.splice(i, 1); else pick.push(b.dataset.s); b.setAttribute('aria-pressed', i < 0); }; });
  md.el.querySelector('#rOk').onclick = function () {
    var txt = md.el.querySelector('#rTxt').value.trim(), btn = this;
    if (!pick.length && !txt) { toast('문제를 하나 고르거나 적어 주세요'); return; }
    btn.disabled = true; btn.textContent = '보내는 중…';
    DB.addRep({ did: id, loc: d.loc, dev: k, locD: [d.seat, devName(d)].filter(Boolean).join(' · '), sym: pick.length ? pick.join(' · ') : '기타 (자세히 참고)', txt: txt, urg: md.el.querySelector('#rUrg').checked })
      .then(function (r) { md.close(); toast('수리 신청을 보냈어요 🔧' + (r && r.no ? '\n접수번호 #' + r.no : ''), 4000); render(); },
        function (e) { btn.disabled = false; btn.textContent = '신청 보내기'; toast('보내지 못했어요. ' + errWhy(e), 4500); });
  };
}
/** 🖨️ 토너 신청 — 모델명을 알아야 맞는 토너를 살 수 있어서, 모르면 같이 적게 한다 */
function openToner(id) {
  var d = S.devs[id], qty = 1, model = [d.mk, d.md].filter(Boolean).join(' ');
  var md = openModal('<h3>🖨️ 토너 신청</h3><p class="hint">' + esc(d.loc) + ' · ' + esc(devName(d)) + '</p>' +
    (d.md ? '' : '<div class="fld"><label for="tMd">프린터 모델명 <small class="muted">프린터 위·앞에 적혀 있어요</small></label><input id="tMd" maxlength="40" placeholder="예: HL-L2365DW"></div>') +
    '<div class="fld"><span class="lbl">몇 개 필요한가요?</span><div class="seg" id="tQty">' + [1, 2, 3].map(function (n) { return '<button type="button" data-q="' + n + '" class="' + (n === 1 ? 'on' : '') + '">' + n + '개</button>'; }).join('') + '</div></div>' +
    '<div class="fld"><label for="tTxt">색·메모 <small class="muted">(선택)</small></label><input id="tTxt" maxlength="100" placeholder="예: 검정 / 컬러 잉크 4색"></div>' +
    '<div class="row end"><button type="button" class="btn main big" id="tOk">신청 보내기</button></div>');
  md.el.querySelectorAll('[data-q]').forEach(function (b) { b.onclick = function () { qty = Number(b.dataset.q); md.el.querySelectorAll('[data-q]').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
  md.el.querySelector('#tOk').onclick = function () {
    var mi = md.el.querySelector('#tMd'), mdl = mi ? mi.value.trim() : '';
    if (mi && !mdl) { toast('모델명을 적어 주세요. 맞는 토너를 사려면 필요해요'); mi.focus(); return; }
    var r = { k: 'toner', dev: id, loc: d.loc, t: ((model || mdl) + ' 토너 ' + qty + '개').slice(0, 120), qty: qty }, memo = md.el.querySelector('#tTxt').value.trim(), btn = this;
    if (memo) r.txt = memo; if (mdl) r.md = mdl;
    btn.disabled = true;
    DB.addReq(r).then(function () { DB.log(id, 'toner', qty + '개 신청'); md.close(); toast('토너 신청을 보냈어요'); render(); },
      function (e) { delete S.reqs[r.id]; btn.disabled = false; toast('보내지 못했어요. ' + errWhy(e), 4500); });
  };
}
/* ────────────── 신청 목록(선생님·관리자 함께 씀) ────────────── */
/* 신청 단계: new 승인 대기 → ok 승인됨(선생님 서명 대기) → sg 서명 완료(기기 주고받기 대기) → done. 옆길: no 반려, cancel 취소 */
/* 신청 단계(RST)·열린 신청(RQ_OPEN)·신청 이름(RKIND)은 common.js 에 있다 — 수리 요청 화면의 📋 내 신청도 쓴다 */
function reqOpen(r) { return RQ_OPEN.indexOf(r.st) >= 0; }
/** 서명이 있는 신청인지: 서명 완료 단계이거나, 끝난 뒤 남겨 둔 표시(sg) */
function reqSigned(r) { return !!r && (r.st === 'sg' || !!r.sg); }
/** 관리자 단추 이름: 신청 종류 × 단계 */
function rokLabel(r) {
  if (r.k === 'toner') return '배부 완료';
  if (r.st === 'new') return r.k === 'loan' ? '승인 · 노트북 고르기' : '승인';
  if (r.st === 'ok') return '직접 서명받기';   // 선생님이 서명을 안 하고 찾아왔을 때: 관리자 화면에 바로 받고 끝낸다
  return r.k === 'loan' ? '건네주기' : r.k === 'back' ? '반납 받기' : '계속 대여 확정';
}
function reqList(f) { return Object.keys(S.reqs).map(function (k) { return S.reqs[k]; }).filter(f || function () { return true; }).sort(function (a, b) { return b.at - a.at; }); }
function reqRow(r, adminView) {
  var K = RKIND[r.k] || ['📄', '신청'], st = RST[r.st] || RST['new'], open = reqOpen(r);
  var lab = r.k === 'toner' && r.st === 'new' ? '접수' : (!adminView && r.st === 'ok') ? '서명해 주세요' : st[0];
  var next = adminView || r.k === 'toner' ? '' : r.st === 'new' ? '정보담당이 승인하면 서명 알림이 떠요' : r.st === 'sg' ? (r.k === 'loan' ? '정보담당에게 노트북을 받으세요' : r.k === 'back' ? '정보담당에게 노트북을 돌려주세요' : '') : '';
  return '<div class="dv shoot rq-' + r.st + '"><span class="dv-i" aria-hidden="true">' + K[0] + '</span><span class="dv-m multi"><b>' + K[1] + '</b>' +
    '<small>' + esc([r.loc, r.t].filter(Boolean).join(' · ')) + '</small>' + (r.txt ? '<small>' + esc(r.txt) + '</small>' : '') +
    '<small class="muted">' + (adminView ? esc(r.who) + ' · ' : '') + fmtFull(r.at) + (reqSigned(r) ? ' · ✍️ 서명함' : '') + (r.res ? ' · ' + esc(r.res) : '') + '</small>' + (next ? '<small class="rq-next">' + next + '</small>' : '') + '</span>' +
    '<span class="dv-r"><span class="dp dp-' + st[1] + '">' + lab + '</span>' + (adminView
      ? (reqSigned(r) ? '<button type="button" class="btn sm" data-rsig="' + r.id + '">✍️ 서명</button>' : '') + (open ? '<button type="button" class="btn sm' + (r.st === 'ok' ? '' : ' main') + '" data-rok="' + r.id + '">' + rokLabel(r) + '</button><button type="button" class="btn sm ghost" data-rno="' + r.id + '">반려</button>' : '')
      : (r.st === 'ok' ? '<button type="button" class="btn sm main" data-rsign="' + r.id + '">✍️ 서명하기</button>' : '') + (r.st === 'new' || r.st === 'ok' ? '<button type="button" class="btn sm ghost" data-rcancel="' + r.id + '">취소</button>' : '')) + '</span></div>';
}
function repRow(r, adminView) {
  var st = REPST[r.st] || REPST['new'], d = r.did ? S.devs[r.did] : null;
  return '<div class="dv shoot' + (REP_OPEN.indexOf(r.st) < 0 ? ' rq-done' : '') + '"><span class="dv-i" aria-hidden="true">🔧</span><span class="dv-m multi"><b>수리 신청 #' + r.no + (r.urg ? ' <span class="urg">급함</span>' : '') + '</b>' +
    '<small>' + esc([r.loc, d ? devName(d) : '', r.sym].filter(Boolean).join(' · ')) + '</small>' + (r.txt ? '<small>' + esc(r.txt) + '</small>' : '') +
    '<small class="muted">' + (adminView && r.name ? esc(r.name) + ' · ' : '') + fmtFull(r.at) + (r.res ? ' · ' + esc(r.res) : '') + '</small></span>' +
    '<span class="dv-r"><span class="dp dp-' + st[1] + '">' + st[0] + '</span>' + (adminView && REP_OPEN.indexOf(r.st) >= 0
      ? (DB.canFix ? '<button type="button" class="btn sm main" data-fix="' + r.id + '">처리 완료</button>' : '<a class="btn sm main" href="' + esc(pageURL('staff.html', { id: r.id })) + '">처리판에서 열기</a>') : '') + '</span></div>';
}
function bindCancel(m) {
  m.querySelectorAll('[data-rsign]').forEach(function (b) { b.onclick = function () { openSign(S.reqs[b.dataset.rsign]); }; });
  m.querySelectorAll('[data-rcancel]').forEach(function (b) {
    b.onclick = function () { ask('신청을 취소할까요?', '', { ok: '신청 취소', danger: true }).then(function (v) { if (!v) return; DB.saveReq(b.dataset.rcancel, { st: 'cancel' }).then(null, function (e) { toast('취소하지 못했어요. ' + errWhy(e)); }); render(); }); };
  });
}
/** 내가 낸 기기 정보 가운데 위 목록에 안 보이는 것(새로 추가한 기기·다른 자리·맡지 않은 실): 여기서 고치거나 취소한다 */
function mySubsCard(shown) {
  var subs = Object.keys(S.subs).map(function (k) { return S.subs[k]; }).filter(function (s) { return isMine(s) && !(s.dev && shown[s.dev]); });
  if (!subs.length) return '';
  return '<section class="card"><h2 class="h2">확인 대기 중인 기기 정보 <small>' + subs.length + '건</small></h2><p class="hint">정보담당이 확인하면 장부에 들어가요.</p><div class="dvs">' + subs.map(function (s) {
    var d = s.dev ? S.devs[s.dev] : null;
    return '<div class="dv shoot"><span class="dv-i" aria-hidden="true">' + (TYPES[s.t] || TYPES.etc).i + '</span><span class="dv-m"><b>' + esc(s.loc) + ' · ' + esc(d ? devName(d) : (TYPES[s.t] || TYPES.etc).l + ' (새 기기)') + '</b><small>' + fmtFull(s.at) + '</small></span><span class="dv-r"><span class="dp dp-sub">확인 대기</span><button type="button" class="btn sm" data-subedit="' + s.id + '">✏️ 고치기</button></span></div>';
  }).join('') + '</div></section>';
}

/* ────────────── 🗓️ 새 학년도: 준비(prep) → 조사 열기(round) ────────────── */
/** 서버의 ldg/round {y, at} 풀기. at > 0 = 조사를 연 시각, at ≤ 0 = 준비 중(-at = 지난 조사 학년도, 없으면 0).
    새 칸을 만들지 않은 것은 보안 규칙을 다시 게시하지 않으려고. 준비 중에는 round 가 지난 조사라서 선생님에게 반을 다시 묻지 않는다 */
function setRoundState(v) {
  var y = v && Number(v.y), at = v ? Number(v.at) || 0 : 0; S.prep = null; S.round = null;
  if (!y) return;
  if (at > 0) { S.round = { y: y, at: at }; return; }
  S.prep = { y: y }; if (at < 0) S.round = { y: -at, at: 1 };
}
/** 준비 중에 선생님이 보는 화면. 수리 요청과 (전에 설정한 선생님의) 노트북은 그대로 쓸 수 있다 */
function drawPrep(m) {
  m.innerHTML = '<section class="card prep"><div class="prep-i" aria-hidden="true">🛠️</div><h2 class="h2">정보담당이 작업 중이에요</h2>' +
    '<p><b>' + S.prep.y + '학년도</b> 교실과 학급을 새로 맞추고 있어요.<br>준비가 끝나면 이 화면이 저절로 열려요.</p>' +
    '<p class="muted">고장 난 기기가 있으면 수리 요청은 지금도 보내실 수 있어요.</p><a class="btn main big" href="' + esc(pageURL('index.html')) + '">🔧 수리 요청하기</a></section>';
}
/** ⚙️ 관리의 학년도 카드: 평소에는 [준비 시작], 준비 중에는 할 일 순서와 [조사 열기] */
function drawRoundCard() {
  var P = S.prep, R = S.round;
  if (P) return '<section class="card prep-a" id="roundCard"><h2 class="h2">🗓️ ' + P.y + '학년도 준비 중</h2><p class="hint">선생님 내 교실에는 지금 “정보담당이 작업 중이에요” 안내가 보여요. 차례대로 하고 마지막에 조사를 열어 주세요.</p>' +
    '<ol class="steps-ol"><li><b>학급 이름 바꾸기</b> — 교실마다 올해 쓰는 학급 이름으로<div class="row"><button type="button" class="btn main" id="clsMap">🏫 학급 이름 한꺼번에 바꾸기</button></div></li>' +
    '<li><b>바뀐 실 고치기</b> — 늘거나 없어진 실은 위의 실·직책 목록에서</li>' +
    '<li><b>조사 열기</b> — 선생님이 올해 반을 고르고 기기를 확인해요<div class="row"><button type="button" class="btn acc" id="prepOpen">' + P.y + '학년도 조사 열기</button><button type="button" class="btn ghost" id="prepNo">준비 그만두기</button></div></li></ol></section>';
  return '<section class="card" id="roundCard"><h2 class="h2">🗓️ 학년도 조사</h2><p class="hint">' + (R ? '지금은 <b>' + R.y + '학년도</b> 조사 중이에요' + (R.at > 1e12 ? ' (' + fmtFull(R.at) + ' 시작)' : '') + '. ' : '아직 학년도 조사를 시작한 적이 없어요(처음 조사 자료를 확인하는 중). ') +
    '새 학년도에는 <b>준비 시작 → 학급 이름 바꾸기 → 조사 열기</b> 순서로 해요. 준비하는 동안 선생님 내 교실에는 작업 중 안내가 보여요. 기기 정보(모델·사진·이력)는 그대로 이어지고, 조사를 열 때 확인됨만 미확인으로 돌아가요. 준비를 시작할 때 지금 장부를 CSV로 내려받아 둬요.</p>' +
    '<div class="row end"><button type="button" class="btn" id="clsMap">🏫 학급 이름 한꺼번에 바꾸기</button><button type="button" class="btn main" id="roundGo">새 학년도 준비 시작</button></div></section>';
}

/* ────────────── ⚙️ 관리 ────────────── */
function drawAdmin(m) {
  var subs = Object.keys(S.subs).map(function (k) { return S.subs[k]; }).sort(function (a, b) { return a.at - b.at; });
  var rq = reqList(reqOpen), rqDone = reqList(function (r) { return r.st === 'done' || r.st === 'no'; }).slice(0, 5);
  var fixes = S.reps.filter(function (r) { return REP_OPEN.indexOf(r.st) >= 0 && (r.did || DB.canFix) && r.id; }).sort(function (a, b) { return a.at - b.at; });
  var empty = !Object.keys(S.devs).length;
  m.innerHTML = (empty ? '<section class="card"><h2 class="h2">📦 처음 한 번: 조사 자료 넣기</h2><p class="hint">장부가 비어 있어요. 받은 <code>기기장부-가져오기.json</code> 파일을 고르면 실·기기·노트북 대여 기록이 한꺼번에 들어가요. 학교 자료라서 공개 저장소에는 두지 않고 이 파일로만 넣어요.</p><label class="btn main"><input type="file" id="seedF" accept=".json,application/json" hidden>파일 골라서 넣기</label></section>' : '') +
    '<section class="card"><h2 class="h2">📮 신청함 <small>' + rq.length + '건</small></h2>' + (rq.length ? '<div class="dvs">' + rq.map(function (r) { return reqRow(r, true); }).join('') + '</div>' : '<div class="empty"><b>📭</b>기다리는 토너·대여 신청이 없어요</div>') +
      (fixes.length ? '<h4 class="h4">열려 있는 수리 신청 ' + fixes.length + '건</h4><div class="dvs">' + fixes.map(function (r) { return repRow(r, true); }).join('') + '</div>' : '') +
      (rqDone.length ? '<h4 class="h4">최근 처리</h4><div class="dvs">' + rqDone.map(function (r) { return reqRow(r, true); }).join('') + '</div>' : '') + '</section>' +
    '<section class="card"><h2 class="h2">📥 선생님이 제출한 기기 정보 <small>' + subs.length + '건</small></h2>' + (subs.filter(function (x) { return x.dev && S.devs[x.dev]; }).length > 1 ? '<div class="row end" style="margin-bottom:10px"><button type="button" class="btn main" id="subAll">✅ 있던 기기 확인 ' + subs.filter(function (x) { return x.dev && S.devs[x.dev]; }).length + '건 모두 반영</button></div>' : '') + (subs.length ? '<div class="subs">' + subs.map(function (s) {
      var d = s.dev ? S.devs[s.dev] : null, v = s.v || {}, T = TYPES[s.t] || TYPES.etc;
      return '<div class="sub">' + (s.ph ? '<img src="' + BLANK + '" data-ph="sub:' + s.id + '" alt="제출한 라벨 사진">' : '<div class="sub-noph">사진 없음</div>') + '<div class="sub-m"><b>' + esc(s.loc) + ' · ' + esc(d ? devName(d) : T.l + ' (새 기기)') + '</b>' +
        (d && s.t !== d.t ? '<small><b>종류 바꿈: ' + esc(TYPES[d.t].l) + ' → ' + esc(T.l) + '</b></small>' : '') + '<small>' + esc([v.mk, v.md].filter(Boolean).join(' ') || '제조사·모델 안 적음') + (v.sn ? ' · S/N ' + esc(v.sn) : '') + (v.yr ? ' · ' + v.yr + '년식' : '') + '</small>' + (v.memo ? '<small>메모: ' + esc(v.memo) + '</small>' : '') +
        '<small class="muted">' + esc(s.who) + ' · ' + fmtFull(s.at) + '</small><div class="row">' + (s.pn > 1 ? '<button type="button" class="btn sm" data-shots="' + s.id + '">📷 사진 ' + s.pn + '장 보기</button>' : '') + (!s.dev ? '<button type="button" class="btn sm" data-merge="' + s.id + '">🔗 있던 기기에 합치기</button>' : '') + '<button type="button" class="btn sm main" data-ok="' + s.id + '">' + (s.dev ? '장부에 반영' : '새 기기로 반영') + '</button><button type="button" class="btn sm ghost" data-no="' + s.id + '">돌려보내기</button></div></div></div>';
    }).join('') + '</div>' : '<div class="empty"><b>📭</b>기다리는 제출이 없어요</div>') + '</section>' +
    drawPlacesCard() +
    drawRoundCard() +
    '<section class="card"><h2 class="h2">내용연수 표</h2><p class="hint">조달청 고시 「내용연수」 별표 1의 숫자예요. 고시가 바뀌면 여기만 고치면 돼요. <i class="tag">확인 전</i>은 품목 분류에 따라 달라질 수 있는 종류, 0은 아직 안 넣은 종류예요.</p><div class="lifes">' +
      TYPE_ORDER.map(function (t) { var L = S.life[t] || { y: 0 }; return '<label class="lf"><span>' + TYPES[t].i + ' ' + TYPES[t].l + (L.ok ? '' : ' <i class="tag">확인 전</i>') + '</span><input type="number" inputmode="numeric" min="0" max="30" data-life="' + t + '" value="' + (L.y || 0) + '" aria-label="' + TYPES[t].l + ' 내용연수"><em>년</em></label>'; }).join('') + '</div>' +
      '<details class="more"><summary>근거 보기</summary><ul class="life-src">' + TYPE_ORDER.filter(function (t) { return (S.life[t] || {}).src; }).map(function (t) { var L = S.life[t], n = (DEF_LIFE[t] || {}).note; return '<li><b>' + TYPES[t].l + '</b> ' + esc(L.src) + (n ? '<br><span class="muted">' + esc(n) + '</span>' : '') + '</li>'; }).join('') + '</ul><p class="hint">불용 결정 전에는 K-에듀파인 물품대장의 내용연수와 현행 조달청 고시를 꼭 다시 확인해 주세요. 지나도 쓸 수 있으면 계속 쓰는 것이 원칙이에요.</p></details>' +
      '<div class="row end"><button type="button" class="btn main" id="lifeOk">표 저장</button></div></section>' +
    '<section class="card"><h2 class="h2">내보내기</h2><div class="row"><button type="button" class="btn" id="csvAll">📄 기기 장부 전체 (엑셀용 CSV)</button><button type="button" class="btn" id="csvLife">📄 내용연수 지남·도래 목록</button></div>' +
      '<p class="hint">물품대장(취득일) 합치기는 K-에듀파인 엑셀 모양을 확인한 뒤 붙일 자리예요.</p></section>';
  bindReqAdmin(m); bindPlaces(m);
  if ($('seedF')) $('seedF').onchange = function (e) { var f = e.target.files && e.target.files[0]; if (f) f.text().then(importSeed, function () { toast('파일을 읽지 못했어요'); }); };
  m.querySelectorAll('[data-ok]').forEach(function (b) {
    b.onclick = function () {
      b.disabled = true;
      applySub(S.subs[b.dataset.ok]).then(function () { toast('장부에 반영했어요 ✅'); render(); }, function (e) { b.disabled = false; toast('반영하지 못했어요. ' + errWhy(e), 4500); });
    };
  });
  m.querySelectorAll('[data-merge]').forEach(function (b) { b.onclick = function () { openMerge(b.dataset.merge); }; });
  /* 모두 반영: 있던 기기를 확인한 제출만(새 기기 추가는 겹칠 수 있어서 하나씩 보고 반영한다) */
  if ($('subAll')) $('subAll').onclick = function () {
    var list = Object.keys(S.subs).map(function (k) { return S.subs[k]; }).filter(function (x) { return x.dev && S.devs[x.dev]; }), btn = this;
    ask('있던 기기 확인 ' + list.length + '건을 모두 반영할까요?', '선생님이 적은 값이 장부에 들어가고 “확인됨”으로 바뀌어요. 새로 추가한 기기 제출은 겹칠 수 있어서 남겨 둬요.', { ok: '모두 반영' }).then(function (v) {
      if (!v) return;
      btn.disabled = true;
      var i = 0, bad = 0;
      (function next() {   // 하나씩 차례로(사진을 옮기는 일이 겹치지 않게)
        if (i >= list.length) { toast((list.length - bad) + '건을 반영했어요 ✅' + (bad ? ' · ' + bad + '건은 실패' : '')); render(); return; }
        applySub(list[i++]).then(next, function () { bad++; next(); });
      })();
    });
  };
  m.querySelectorAll('[data-shots]').forEach(function (b) {
    b.onclick = function () { var s = S.subs[b.dataset.shots]; if (!s) return; var md = openModal('<h3>제출한 사진 ' + s.pn + '장</h3><div class="shots" data-phs="sub:' + s.id + ':' + s.pn + '"><div class="spin" aria-hidden="true"></div></div>'); loadShots(md.el); };
  });
  m.querySelectorAll('[data-no]').forEach(function (b) { b.onclick = function () { ask('돌려보낼까요?', '제출 내용을 지워요. 그 기기는 다시 확인할 수 있어요.', { ok: '돌려보내기', danger: true }).then(function (v) { if (v) DB.dropSub(b.dataset.no).then(render); }); }; });
  $('lifeOk').onclick = function () { m.querySelectorAll('[data-life]').forEach(function (i) { var y = Math.max(0, Math.min(30, Math.round(Number(i.value) || 0))), L = S.life[i.dataset.life] || (S.life[i.dataset.life] = { y: 0, ok: false }); if (L.y !== y) { L.y = y; L.ok = false; } }); document.activeElement.blur(); toast('표를 저장했어요. 현황에 바로 반영돼요'); render(); };
  function csv(rows, name) {
    var head = ['장소', '자리', '종류', '번호', '제조사', '모델명', '시리얼', '연식', '제조연월', '취득일', '내용연수(년)', '도래', '구분', '상태', '임대', '메모'];
    var txt = [head].concat(rows.map(function (d) { var L = lifeOf(d, S.life); return [d.loc || d.fix || '', d.seat, TYPES[d.t].l, d.no, d.mk, d.md, d.sn, d.yr, d.mfg, d.acq, L.y || '', L.due || (L.dueY ? L.dueY + '년(추정)' : ''), { over: '지남', soon: '1년 안', ok: '여유' }[L.s] || '', DSTAT[d.st].l, d.rent ? '임대' : '', d.memo]; }))
      .map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    if (window.LEDGER_NO_DL) {   // 미리보기 화면(파일 받기가 막힌 곳)에서는 내용만 보여 준다
      openModal('<h3>' + esc(name) + '</h3><p class="hint">이 미리보기 화면에서는 파일 받기가 막혀 있어서 내용만 보여 드려요. (' + rows.length + '줄)</p><textarea rows="14" readonly style="font-size:13px;white-space:pre">' + esc(txt) + '</textarea>', { wide: true });
      return;
    }
    downloadText(name, '\ufeff' + txt, 'text/csv;charset=utf-8'); toast(rows.length + '줄을 내려받았어요');
  }
  var sorted = all().sort(function (a, b) { return natCmp(a.loc || 'ㅎ', b.loc || 'ㅎ') || TYPE_ORDER.indexOf(a.t) - TYPE_ORDER.indexOf(b.t); });
  $('clsMap').onclick = openClassMap;
  if ($('roundGo')) $('roundGo').onclick = function () {
    var now = new Date(), def = S.round ? S.round.y + 1 : now.getFullYear() + (now.getMonth() >= 9 ? 1 : 0);
    ask('새 학년도 준비를 시작할까요?', '몇 학년도인지 숫자로 적어 주세요. 조사를 열 때까지 선생님 <b>내 교실</b>에는 “정보담당이 작업 중이에요” 안내만 보여요. 수리 요청은 평소처럼 돼요.', { input: '예: ' + def, value: String(def), need: true, max: 4, ok: '준비 시작' }).then(function (v) {
      if (!v) return;
      var y = Math.round(Number(String(v).trim()));
      if (!(y >= 2024 && y <= 2100)) { toast('학년도를 4자리 숫자로 적어 주세요'); return; }
      if (S.round && y <= S.round.y) { toast('지금(' + S.round.y + ')보다 뒤 학년도여야 해요'); return; }
      csv(sorted, '기기장부_' + (S.round ? S.round.y + '학년도_마감' : '조사전') + '_' + ymd(new Date()) + '.csv');   // 이름을 바꾸기 전 모습을 남긴다
      DB.startPrep(y).then(function () { toast(y + '학년도 준비를 시작했어요. 이제 학급 이름을 바꿔 주세요', 4000); render(); }, function (e) { toast('시작하지 못했어요. ' + errWhy(e), 4500); });
    });
  };
  if ($('prepNo')) $('prepNo').onclick = function () {
    ask('준비를 그만둘까요?', '선생님 내 교실이 다시 열려요. 이미 바꾼 학급 이름은 그대로 남아요.', { ok: '그만두기' }).then(function (v) { if (v) DB.stopPrep().then(function () { toast('준비를 그만뒀어요'); render(); }, function (e) { toast('바꾸지 못했어요. ' + errWhy(e), 4500); }); });
  };
  if ($('prepOpen')) $('prepOpen').onclick = function () {
    var y = S.prep.y, nOk = all().filter(function (d) { return d.st === 'ok'; }).length, cls = S.places.filter(function (p) { return p.g === '학급'; }).map(function (p) { return p.n; });
    ask(y + '학년도 조사를 열까요?', '<b>올해 학급 이름이 맞는지 마지막으로 봐 주세요.</b><br>' + esc(cls.join(' · ')) + '<br><br>열면 확인됨 ' + nOk + '대가 미확인으로 돌아가고, 선생님 내 교실이 열려요. 기기 정보는 지워지지 않지만 <b>되돌리는 단추는 없어요.</b>', { ok: '조사 열기', danger: true }).then(function (v) {
      if (v) DB.openRound(y).then(function (n) { toast(y + '학년도 조사를 열었어요. ' + n + '대를 다시 확인해요', 4000); render(); }, function (e) { toast('열지 못했어요. ' + errWhy(e), 4500); });
    });
  };
  $('csvAll').onclick = function () { csv(sorted, '기기장부_' + ymd(new Date()) + '.csv'); };
  $('csvLife').onclick = function () { csv(sorted.filter(function (d) { var s = lifeOf(d, S.life).s; return alive(d) && (s === 'over' || s === 'soon'); }), '내용연수_' + ymd(new Date()) + '.csv'); };
}
/** 선생님 제출 한 건을 장부에 반영한다(관리자). 적은 것만 반영하고 빈칸은 원래 값 그대로 */
function applySub(s) {
  var patch = Object.assign({ st: 'ok' }, s.v || {});
  if (s.dev && S.devs[s.dev] && TYPES[s.t] && s.t !== S.devs[s.dev].t) patch.t = s.t;   // 선생님이 종류를 고쳐 보냈으면 그것도
  return (s.ph ? DB.photosAll('sub', s.id, s.pn || 1) : Promise.resolve([])).then(function (ph) {
    ph = ph && ph.length ? ph : null;
    if (ph) { patch.ph = true; patch.pn = ph.length > 1 ? ph.length : ''; }   // 새 사진이 오면 예전 장수는 지운다
    var p = s.dev && S.devs[s.dev] ? DB.saveDev(s.dev, patch, 'ok', s.who + ' 선생님 제출을 반영').then(function () { return s.dev; }) : DB.addDev(Object.assign({ t: s.t, loc: s.loc, seat: s.seat || '' }, patch));
    return p.then(function (did) { return ph ? DB.setPhoto('dev', did, ph) : null; });
  }).then(function () { return DB.dropSub(s.id); });
}
/** 관리자: 토너·대여 신청 처리 */
function bindReqAdmin(m) {
  m.querySelectorAll('[data-rok]').forEach(function (b) {
    b.onclick = function () {
      var r = S.reqs[b.dataset.rok];
      if (r.k !== 'toner') { reqAct(r); return; }
      ask('토너를 나눠 줬나요?', esc(r.who) + ' · ' + esc(r.t), { input: '메모 (선택)', ok: '배부 완료' })
        .then(function (v) { if (v == null) return; var p = { st: 'done' }; if (v && v !== true) p.res = String(v).slice(0, 200); DB.saveReq(r.id, p); if (r.dev && S.devs[r.dev]) DB.log(r.dev, 'toner', '배부 완료' + (p.res ? ' — ' + p.res : '')); toast('처리했어요 ✅'); render(); });
    };
  });
  m.querySelectorAll('[data-rsig]').forEach(function (b) { b.onclick = function () { var r = S.reqs[b.dataset.rsig]; sigView((RKIND[r.k] || ['', '신청'])[1] + ' 서명', [[r.who + ' · ' + fmtFull(r.at), r.id]]); }; });
  m.querySelectorAll('[data-rno]').forEach(function (b) { b.onclick = function () { var r = S.reqs[b.dataset.rno]; ask('반려할까요?', esc(r.who) + ' · ' + esc(r.t), { input: '이유를 적어 주세요', need: true, ok: '반려', danger: true }).then(function (v) { if (!v) return; DB.saveReq(r.id, { st: 'no', res: String(v).slice(0, 200) }); render(); }); }; });
  m.querySelectorAll('[data-fix]').forEach(function (b) {   // 연습 화면에서만(실제 처리는 수리 처리판에서 한다)
    b.onclick = function () { var r = S.reps.filter(function (x) { return x.id === b.dataset.fix; })[0]; ask('어떻게 처리했나요?', esc(r.loc) + ' · ' + esc(r.sym), { input: '조치 내용', need: true, ok: '처리 완료', chips: ['케이블 다시 연결', '부품 교체', '업체 수리 의뢰'] }).then(function (v) { if (!v) return; r.st = 'done'; r.res = v; (S.logs[r.did] = S.logs[r.did] || []).push({ at: nowMs(), who: who(), a: 'fix', t: v }); toast('처리했어요 ✅'); render(); }); };
  });
}
function pickNbForReq(r) {
  var free = nbFree(), same = free.filter(function (d) { return !r.nbm || nbModel(d) === r.nbm; }), list = same.length ? same : free;
  var md = openModal('<h3>' + esc(r.who) + ' — 어느 노트북을 빌려주나요?</h3><p class="hint">' + esc(r.t) + (r.txt ? ' · ' + esc(r.txt) : '') + (r.nbm && !same.length && free.length ? '<br>신청한 모델은 남은 것이 없어서 다른 모델을 보여 드려요.' : '') + '</p>' + (list.length ? '<div class="chips">' + list.map(function (d) { return '<button type="button" class="chip" data-nb="' + d.id + '">' + (d.no ? d.no + '번 ' : '') + esc(nbModel(d)) + '</button>'; }).join('') + '</div>' : '<div class="empty">남은 노트북이 없어요</div>'));
  md.el.querySelectorAll('[data-nb]').forEach(function (b) {
    b.onclick = function () {
      /* 승인 = 노트북 한 대를 이 사람 몫으로 맡아 둔다(nbHeld). 대여 기록은 서명 뒤 건네줄 때 만든다(openGive) */
      var d = S.devs[b.dataset.nb];
      DB.saveReq(r.id, { st: 'ok', dev: d.id, res: nbName(d) }); md.close(); toast('승인했어요. 선생님이 서명하면 건네주세요', 3500); render();
    };
  });
}
/** 조사 자료 가져오기(장부가 비어 있을 때 한 번). 파일 글자는 자료일 뿐이고, 정해진 칸만 골라 담는다 */
function importSeed(text) {
  var j; try { j = JSON.parse(text); } catch (e) { toast('가져오기 파일이 아니에요'); return; }
  if (!j || !Array.isArray(j.devs) || !Array.isArray(j.places)) { toast('가져오기 파일이 아니에요'); return; }
  if (Object.keys(S.devs).length) { toast('장부에 이미 기기가 있어요. 비어 있을 때만 넣을 수 있어요'); return; }
  var t0 = new Date(2026, 2, 11).getTime(), F = ['t', 'loc', 'seat', 'no', 'mk', 'md', 'sn', 'yr', 'st', 'rent', 'fix', 'memo'], n = 0;
  j.devs.forEach(function (x) {
    if (!x || !/^[a-z0-9]{1,20}$/.test(String(x.id)) || !TYPES[x.t]) return;
    var d = { id: x.id, at: t0, up: t0 }; F.forEach(function (k) { if (x[k] !== undefined && x[k] !== '' && x[k] !== null) d[k] = x[k]; });
    if (!DSTAT[d.st]) d.st = 'unk';
    S.devs[d.id] = d; n++; if (x.pv) S.apv.pv[d.id] = String(x.pv).slice(0, 20);
  });
  S.places = j.places.filter(function (p) { return p && p.n && !/[.#$\[\]\/]/.test(p.n); }).map(function (p) { if (p.ap) S.apv.ap[p.n] = String(p.ap).slice(0, 20); return { n: String(p.n).slice(0, 30), g: ['학급', '특별실', '일반실'].indexOf(p.g) >= 0 ? p.g : '특별실' }; }).sort(function (a, b) { return natCmp(a.n, b.n); });
  (j.loans || []).forEach(function (l) { if (!l || !l.who) return; var id = DB.newId('loan'), L = { id: id, who: String(l.who).slice(0, 30), at: t0 }; ['mk', 'from', 'dev', 'memo'].forEach(function (k) { if (l[k]) L[k] = l[k]; }); S.loans[id] = L; });
  toast('기기 ' + n + '대, 실 ' + S.places.length + '곳을 넣었어요 ✅', 4500); render();
}

/* ════════════ 관리자: 실·직책 목록 고치기 (학년도가 바뀌면 여기서 손본다) ════════════ */
/** 수리 요청의 장소 목록(config.locs)이 장부 실 목록과 같은가 */
function locLinked() { return !!S.cfg && S.cfg.locsRaw === locsText(S.places); }
/** 장소 맞추기(처음 한 번): 수리 요청에만 있던 장소를 보여 주고, 장부에 더할 것을 고른 뒤 목록을 하나로 만든다 */
function openLocSync() {
  var base = function (l) { return locKey(String(l).replace(/\(.*$/, '')); }, only = [];
  S.cfg.locGroups.forEach(function (g) { g.items.forEach(function (l) {
    if (S.places.some(function (p) { return locKey(p.n) === locKey(l); })) return;
    only.push({ n: l, g: LOC_GROUPS.indexOf(g.g) >= 0 ? g.g : guessLocGroup(l), near: S.places.filter(function (p) { return base(p.n) === base(l); }).map(function (p) { return p.n; }) });
  }); });
  var md = openModal('<h3>📍 장소 맞추기</h3><p class="hint">수리 요청 화면의 장소 목록을 장부의 실 ' + S.places.length + '곳으로 바꿔요. 지난 수리 기록은 그대로예요.</p>' +
    (only.length ? '<p><b>수리 요청에만 있는 장소 ' + only.length + '곳</b><br><small class="muted">체크한 곳은 장부에도 실로 더해져요. 체크를 빼면 목록에서 사라지지만, 선생님이 직접 적어서 요청할 수는 있어요.</small></p>' +
      only.map(function (o, i) { return '<label class="ck"><input type="checkbox" data-i="' + i + '"' + (o.near.length ? '' : ' checked') + '> <span>' + esc(o.n) + (o.near.length ? ' <small class="muted">장부에 비슷한 실이 있어요: ' + esc(o.near.join(', ')) + '</small>' : '') + '</span></label>'; }).join('') : '<p>빠지는 장소는 없어요.</p>') +
    '<div class="row end"><button type="button" class="btn main big" id="lsOk">맞추기</button></div>');
  md.el.querySelector('#lsOk').onclick = function () {
    var add = [];
    md.el.querySelectorAll('[data-i]').forEach(function (c) { if (c.checked) { var o = only[Number(c.dataset.i)], n = o.n.replace(/\s*[.#$\[\]\/]\s*/g, '·').slice(0, 30).trim(); if (n && !placeOf(n)) add.push({ n: n, g: o.g, seats: [] }); } });
    add.forEach(function (p) { S.places.push(p); }); S.places.sort(function (a, b) { return natCmp(a.n, b.n); });
    this.disabled = true;
    var btn = this, t = locsText(S.places);
    DB.commit().then(function () { return DB.saveLocs(t); }).then(function () {
      if (S.cfg) S.cfg.locsRaw = t;
      md.close(); toast('장소 목록을 하나로 맞췄어요 ✅' + (add.length ? '\n장부에 ' + add.length + '곳을 더했어요' : ''), 4000); render();
    }, function (e) { btn.disabled = false; toast('맞추지 못했어요. ' + errWhy(e), 5000); });
  };
}
function placeOf(n) { return S.places.filter(function (p) { return p.n === n; })[0]; }
function drawPlacesCard() {
  return '<section class="card"><div class="bar-row"><h2 class="h2">🏫 실·직책 목록 <small>' + S.places.length + '곳</small></h2><button type="button" class="btn sm main" id="plAdd">＋ 실 추가</button></div>' +
    '<p class="hint">선생님이 처음 설정에서 고르는 목록이에요. 학급 수나 실 이름, 자리(직책)가 바뀌면 여기서 고쳐요.' + (locLinked() ? ' 수리 요청 화면의 장소 목록도 같이 바뀌어요.' : '') + '</p>' +
    (S.cfg && S.places.length && !locLinked() ? '<div class="note warn">수리 요청 화면의 장소 목록이 이 목록과 달라요. 한 번만 맞추면 그다음부터는 여기서 고치는 대로 같이 바뀌어요.<div class="row end"><button type="button" class="btn sm main" id="plSync">장소 맞추기</button></div></div>' : '') +
    ['학급', '특별실', '일반실'].map(function (g) {
      var ps = S.places.filter(function (p) { return p.g === g; }); if (!ps.length) return '';
      return '<h4 class="h4">' + g + '</h4><div class="dvs pls">' + ps.map(function (p) {
        var ss = seatsOf(p.n), n = roomDevs(p.n).length;
        return '<button type="button" class="dv" data-pl="' + esc(p.n) + '"><span class="dv-m multi"><b>' + esc(p.n) + '</b><small>' + (ss.length ? esc(ss.map(function (x) { return x.k + (x.n > 1 ? ' ' + x.n + '자리' : ''); }).join(' · ')) : '직책 없음') + '</small></span><span class="dv-r"><span class="tag">' + n + '대</span><span class="tag">고치기</span></span></button>';
      }).join('') + '</div>';
    }).join('') + '</section>';
}
function bindPlaces(m) {
  $('plAdd').onclick = function () { editPlace(null); };
  if ($('plSync')) $('plSync').onclick = openLocSync;
  m.querySelectorAll('[data-pl]').forEach(function (b) { b.onclick = function () { editPlace(b.dataset.pl); }; });
}
/** 실 하나 고치기(n 이 없으면 새로 만들기). 저장을 눌러야 한꺼번에 반영된다 */
function editPlace(n) {
  var p = n ? placeOf(n) : null, g = p ? p.g : '특별실', cnt = n ? roomDevs(n).length : 0;
  var rows = n ? seatsOf(n).map(function (x) { return { old: x.k, k: x.k, n: all().filter(function (d) { return alive(d) && d.loc === n && d.seat && seatKey(d.seat) === x.k; }).length, del: false }; }) : [];
  var md = openModal('<h3>' + (n ? '실 고치기' : '실 추가') + '</h3>' +
    '<div class="fld"><label for="pN">실 이름</label><input id="pN" maxlength="30" placeholder="예: 방과후1, 4학년 3반" value="' + esc(n || '') + '"></div>' +
    '<div class="fld"><span class="lbl">묶음</span><div class="seg" id="pG">' + ['학급', '특별실', '일반실'].map(function (x) { return '<button type="button" data-g="' + x + '" class="' + (x === g ? 'on' : '') + '">' + x + '</button>'; }).join('') + '</div></div>' +
    '<div class="fld"><span class="lbl">자리(직책) <small>한 실에 여러 사람이 있을 때만 적어요</small></span><div id="pS" class="seats"></div><button type="button" class="btn ghost sm" id="pSAdd">＋ 직책 추가</button></div>' +
    '<div class="d-act">' + (n ? '<button type="button" class="btn danger" id="pDel">실 지우기</button>' : '') + '<span class="grow"></span><button type="button" class="btn main big" id="pOk">저장</button></div>');
  var box = md.el.querySelector('#pS');
  function keep() { box.querySelectorAll('input').forEach(function (i) { rows[Number(i.dataset.i)].k = i.value; }); }
  function draw(focusLast) {
    box.innerHTML = rows.length ? rows.map(function (r, i) {
      return '<div class="seat-ed' + (r.del ? ' del' : '') + '"><input data-i="' + i + '" maxlength="20" placeholder="예: 교감, 과학전담" aria-label="직책 이름" value="' + esc(r.k) + '"' + (r.del ? ' disabled' : '') + '>' +
        '<span class="tag">' + (r.n ? '기기 ' + r.n + '대' : '기기 없음') + '</span><button type="button" class="btn sm ghost" data-rm="' + i + '">' + (r.del ? '되돌리기' : '빼기') + '</button></div>';
    }).join('') : '<p class="muted">직책이 없어요. 혼자 쓰는 실이면 비워 두세요.</p>';
    box.querySelectorAll('[data-rm]').forEach(function (b) {
      b.onclick = function () { keep(); var r = rows[Number(b.dataset.rm)]; if (!r.old && !r.del) rows.splice(Number(b.dataset.rm), 1); else r.del = !r.del; draw(); };
    });
    if (focusLast) { var ins = box.querySelectorAll('input'); if (ins.length) ins[ins.length - 1].focus(); }
  }
  draw();
  md.el.querySelector('#pSAdd').onclick = function () { keep(); rows.push({ old: '', k: '', n: 0, del: false }); draw(true); };
  md.el.querySelectorAll('[data-g]').forEach(function (b) { b.onclick = function () { g = b.dataset.g; md.el.querySelectorAll('[data-g]').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
  if (n) md.el.querySelector('#pDel').onclick = function () {
    if (cnt) { toast('이 실에 기기 ' + cnt + '대가 있어요.\n기기를 먼저 다른 실로 옮기거나 불용 처리해 주세요', 4500); return; }
    ask('“' + esc(n) + '”을(를) 목록에서 지울까요?', '선생님 처음 설정에서도 사라져요.', { ok: '지우기', danger: true }).then(function (v) {
      if (!v) return; S.places = S.places.filter(function (x) { return x.n !== n; }); renamePlaceRefs(n, null); md.close(); toast('지웠어요'); render();
    });
  };
  md.el.querySelector('#pOk').onclick = function () {
    keep();
    var name = md.el.querySelector('#pN').value.trim().replace(/\s+/g, ' '), live = rows.filter(function (r) { return !r.del; }), seen = {}, bad = '';
    if (!name) { toast('실 이름을 적어 주세요'); return; }
    if (name !== n && placeOf(name)) { toast('같은 이름의 실이 이미 있어요'); return; }
    if (/[.#$\[\]\/]/.test(name)) { toast('실 이름에는 . # $ [ ] / 를 쓸 수 없어요'); return; }
    live.forEach(function (r) { r.k = r.k.trim().replace(/\s+/g, ' '); if (!r.k) bad = '직책 이름이 빈 칸이 있어요'; else if (/\d$/.test(r.k)) bad = '직책 이름은 숫자로 끝나면 안 돼요 (번호는 자리 번호로 써요)'; else if (seen[r.k]) bad = '같은 직책이 두 번 있어요: ' + r.k; seen[r.k] = 1; });
    if (bad) { toast(bad, 4000); return; }
    var gone = rows.filter(function (r) { return r.del && r.n; });
    var go = function () {
      if (!p) { p = { n: name, g: g }; S.places.push(p); }
      /* 직책: 뺀 자리의 기기는 '함께 쓰는 기기'로, 이름을 바꾼 자리는 기기에도 반영(번호는 그대로) */
      rows.forEach(function (r) {
        if (!r.old) return;
        all().forEach(function (d) {
          if (d.loc !== n || !d.seat || seatKey(d.seat) !== r.old) return;
          if (r.del) { delete d.seat; DB.log(d.id, 'edit', '자리 “' + r.old + '” 없앰'); }
          else if (r.k !== r.old) { d.seat = r.k + d.seat.slice(r.old.length); DB.log(d.id, 'edit', '자리 ' + r.old + ' → ' + r.k); }
        });
        if (S.me && S.me.seats && S.me.seats[n]) S.me.seats[n] = S.me.seats[n].map(function (k) { return k === r.old ? (r.del ? null : r.k) : k; }).filter(Boolean);
      });
      p.seats = live.map(function (r) { return r.k; }); p.g = g;
      if (n && name !== n) { p.n = name; renamePlaceRefs(n, name); var mv = {}; mv[n] = name; moveOpenReqs(mv); }
      S.places.sort(function (a, b) { return natCmp(a.n, b.n); });
      if (S.me) store('lg_me', S.me);
      md.close(); toast('저장했어요'); render();
    };
    if (gone.length) ask('직책을 빼면', gone.map(function (r) { return esc(r.old) + ' 자리의 기기 ' + r.n + '대'; }).join(', ') + '가 “함께 쓰는 기기”로 바뀌어요. 기기는 지워지지 않아요.', { ok: '빼고 저장' }).then(function (v) { if (v) go(); }); else go();
  };
}
/** 실 이름이 바뀌거나(to) 없어지면(null) 그 이름을 쓰는 곳을 모두 고친다 */
/** 학급 이름 한꺼번에 바꾸기(새 학년도): 교실(방)과 그 안의 기기는 그대로이고, 들어오는 학급 이름만 바뀔 때.
    '5학년 1반 → 4학년 2반'이면서 '4학년 2반 → 6학년 1반'처럼 서로 맞바뀌는 경우가 있어서 하나씩 바꾸면 섞인다
    → 먼저 전부 임시 이름으로 옮긴 뒤 새 이름으로 옮긴다(한 번의 render = 한 번의 저장). */
function openClassMap() {
  var cls = S.places.filter(function (p) { return p.g === '학급'; });
  if (!cls.length) { toast('학급으로 묶인 실이 없어요'); return; }
  var md = openModal('<h3>🏫 학급 이름 한꺼번에 바꾸기</h3><p class="hint">교실과 그 안의 기기는 그대로 두고 <b>이름만</b> 바꿔요. 올해 그 교실을 쓰는 학급 이름으로 고쳐 주세요. 안 바뀌는 곳은 그대로 두면 돼요. 서로 맞바뀌어도 괜찮아요.</p>' +
    '<div class="cmap">' + cls.map(function (p, i) { return '<label class="cm"><span>' + esc(p.n) + ' <small class="muted">' + roomDevs(p.n).length + '대</small></span><b aria-hidden="true">→</b><input data-cm="' + i + '" maxlength="30" value="' + esc(p.n) + '" aria-label="' + esc(p.n) + ' 교실의 올해 이름" autocomplete="off"></label>'; }).join('') + '</div>' +
    '<div class="row end"><button type="button" class="btn main big" id="cmOk">이름 바꾸기</button></div>');
  var ins = md.el.querySelectorAll('[data-cm]');
  ins.forEach(function (i) { i.oninput = function () { i.classList.toggle('chg', i.value.trim() !== cls[Number(i.dataset.cm)].n); }; });
  md.el.querySelector('#cmOk').onclick = function () {
    var to = cls.map(function (p, i) { return ins[i].value.trim().replace(/\s+/g, ' '); }), chg = [];
    for (var i = 0; i < cls.length; i++) {
      if (!to[i]) { toast('이름이 빈 곳이 있어요'); ins[i].focus(); return; }
      if (/[.#$\[\]\/]/.test(to[i])) { toast('이름에 . # $ [ ] / 는 쓸 수 없어요'); ins[i].focus(); return; }
      if (to.indexOf(to[i]) !== i) { toast('"' + to[i] + '" 이름이 두 번 나와요'); ins[i].focus(); return; }
      if (S.places.some(function (p) { return p.g !== '학급' && p.n === to[i]; })) { toast('"' + to[i] + '"은(는) 이미 있는 실 이름이에요'); ins[i].focus(); return; }
      if (to[i] !== cls[i].n) chg.push(i);
    }
    if (!chg.length) { md.close(); toast('바뀐 이름이 없어요'); return; }
    ask('학급 이름 ' + chg.length + '곳을 바꿀까요?', chg.slice(0, 8).map(function (i) { return esc(cls[i].n) + ' → <b>' + esc(to[i]) + '</b>'; }).join('<br>') + (chg.length > 8 ? '<br>… 외 ' + (chg.length - 8) + '곳' : ''), { ok: '바꾸기' }).then(function (v) {
      if (!v) return;
      var from = chg.map(function (i) { return cls[i].n; }), mv = {}; chg.forEach(function (i, k) { mv[from[k]] = to[i]; }); moveOpenReqs(mv);
      chg.forEach(function (i, k) { renamePlaceRefs(from[k], '\u0001' + k); });           // ① 임시 이름으로
      chg.forEach(function (i, k) { cls[i].n = to[i]; renamePlaceRefs('\u0001' + k, to[i]); });   // ② 새 이름으로
      S.places.sort(function (x, y) { return natCmp(x.n, y.n); });
      if (S.me) store('lg_me', S.me);
      md.close(); toast('학급 이름 ' + chg.length + '곳을 바꿨어요\n교실 문에 붙인 수리 QR도 새로 인쇄해 주세요', 6000); render();
    });
  };
}
/** 실 이름이 바뀌면 아직 안 끝난 수리 요청의 장소도 새 이름으로(기사님이 옛 이름을 보고 다른 교실로 가지 않게). 끝난 기록은 그때 이름 그대로 둔다 */
function moveOpenReqs(map) {
  if (!DB.R) return;
  var up = {}, n = 0; S.reps.forEach(function (r) { var to = map[r.loc]; if (to && REP_OPEN.indexOf(r.st) >= 0) { up[r.id + '/loc'] = to; n++; } });
  if (n) window.FB.update('reqs', up).then(null, function (e) { console.warn('[수리 요청 장소]', e); toast('진행 중인 수리 요청 ' + n + '건의 장소는 못 바꿨어요. 처리판에서 고쳐 주세요', 5000); });
}
function renamePlaceRefs(from, to) {
  if (to) {
    all().forEach(function (d) { if (d.loc === from) d.loc = to; });
    Object.keys(S.reqs).forEach(function (k) { if (S.reqs[k].loc === from) S.reqs[k].loc = to; });
    Object.keys(S.subs).forEach(function (k) { if (S.subs[k].loc === from) S.subs[k].loc = to; });
    if (S.apv.ap[from]) { S.apv.ap[to] = S.apv.ap[from]; delete S.apv.ap[from]; }
  }
  if (!to) delete S.apv.ap[from];
  if (S.room === from) S.room = to || '';
  if (!S.me) return;
  if (S.me.cls === from) S.me.cls = to || '';
  S.me.rooms = S.me.rooms.map(function (r) { return r === from ? to : r; }).filter(Boolean);
  if (S.me.seats[from]) { if (to) S.me.seats[to] = S.me.seats[from]; delete S.me.seats[from]; }
  if (!S.me.rooms.length) S.me = null;
  store('lg_me', S.me);
}

/* ────────────── 시작 ────────────── */
function meLabel() { return S.me.name + ' (' + (S.me.cls || roomLabel(S.me.rooms[0])) + ')'; }
function loadMe() {
  var me = store('lg_me'); S.me = me && me.name && me.rooms && me.rooms.length ? me : null;
  if (S.me) S.me.seats = S.me.seats || {};
}
/** 내 설정에 있는 실이 목록에서 없어졌으면 뺀다(관리자가 실 이름을 바꾸거나 지운 경우) */
function fixMe() {
  if (!S.me || !S.places.length) return;
  var ok = function (r) { return S.places.some(function (p) { return p.n === r; }); }, before = S.me.rooms.length;
  S.me.rooms = S.me.rooms.filter(ok); if (S.me.cls && !ok(S.me.cls)) S.me.cls = '';
  if (!S.me.rooms.length) { S.me = null; store('lg_me', null); } else if (S.me.rooms.length !== before) store('lg_me', S.me);
}
function ledgerStart() {
  loadMe();
  /* 탭 링크로 들어옴(?tab=mine|nb): 선생님 화면의 그 탭으로. 주소에서는 지워서 새로 고침해도 관리자 화면이 유지되게 한다 */
  var q = new URLSearchParams(location.search), tb = q.get('tab');
  if (tb) { S.admin = false; store('lg_view', 't'); S.tab = tb === 'nb' ? 'nb' : 'mine'; q.delete('tab'); var qs = q.toString(); history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '')); }
  $('btnRole').onclick = function () {
    var to = function (adm) { S.admin = adm; S.editMe = false; S.back = null; S.room = ''; S.tab = adm ? 'home' : 'mine'; store('lg_view', adm ? 'a' : 't'); render(); window.scrollTo(0, 0); };
    /* 나가면 잠근다: 고친 것은 render() 때마다 이미 저장됐다. 다시 들어올 때는 PIN 을 또 묻는다 */
    if (S.admin) { S.isAdmin = false; if (DB.R && DB.R.lock) DB.R.lock(); to(false); toast('관리자 화면을 잠갔어요 🔒'); return; }
    DB.login().then(function (ok) { if (ok) { S.isAdmin = true; toast('관리자 화면이에요 👑'); to(true); } });
  };
  render();
}
