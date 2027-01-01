/**
 * 처리자 화면 (staff.html) — 업무담당·업체 기사가 함께 쓴다
 *
 * 로그인: PIN + 처리자 이름(기록에 남길 이름). PIN 은 두 가지 — 아무도 못 읽음
 *        secret/pin  = 처리자 PIN(기사님): 처리 대기·전체 기록만
 *        secret/apin = 관리자 PIN(업무담당): + ⚙️ 설정·삭제·구글설문 가져오기·PIN 바꾸기
 *        hosts/{내 uid} 에 넣은 값이 둘 중 무엇과 같은지로 규칙이 인정한다. 화면은 aadm 읽기로 관리자인지 안다.
 *        PIN 을 바꾸면 다른 기기의 hosts 값이 달라져 저절로 로그아웃된다.
 *        처음(init 없음)이면 'PIN 정하기' 화면 → 기본 장소·기기·증상 채우기 → 기존 구글설문 가져오기 권유.
 *
 * 📥 처리 대기: 열린 건(접수·처리중·보류) + 완료(선생님 확인 대기). 급함 → 오래된 순.
 *    카드: 경과일 배지(3일↑ 노랑, 7일↑ 빨강), 처음 보는 건 빨간 점(열면 '처리자 확인' 기록 + 선생님 화면에 👀)
 * 자세히: (접수 건은 열면 저절로 처리중) · 방문 예정일 · 보류(사유) · ✅ 완료(조치결과 필수, 사진 선택) · 반려(사유) · 메모 · 종결 · 다시 열기 · 고치기 · 삭제
 * 🗂️ 전체 기록: 찾기·상태·기간 → CSV(엑셀) 받기
 * ⚙️ 설정: 장소·기기·증상·처리자 이름·자동 종결·텔레그램(GAS 주소)·PIN·교실 QR·기존 데이터 가져오기·규칙 확인
 *
 * 자동 종결: 처리판을 열 때, 완료 뒤 config.auto 일이 지나도 선생님이 확인하지 않은 건을 종결로 바꾼다(한 번).
 */
'use strict';

var RULES_VER = 'r20261231b';     // database.rules.json 맨 끝 _rv 와 같은 글자 (규칙을 바꾸면 둘 다 올린다)
var S = {
  cfg: cfgOf(null), cfgRaw: null, reqs: {}, loaded: false,
  admin: false,        // 관리자 PIN 으로 들어왔나(⚙️ 설정·삭제·가져오기). 규칙도 같은 기준으로 막는다
  ainit: true,         // 관리자 PIN 이 정해져 있나(예전 '공용 PIN 하나' 시절에서 넘어올 때 false)
  me: store('rp_me') || '', tab: 'board', filter: 'open',
  find: '', fst: 'all', fper: 'all', autoDone: false, offs: [],
  goId: new URLSearchParams(location.search).get('id') || ''    // 텔레그램 링크(?id=)로 들어오면 그 요청을 바로 연다
};

fbReady.then(start, fbFail);

function start() {
  FB.get('init').then(function (init) {
    if (!init) return firstSetup();
    return FB.get('adm').then(function () { return whoAmI().then(enter); }, function () { loginScreen(); });
  }).catch(function (e) { fbFail(e); });
}
/** 관리자 PIN 으로 들어왔는지(aadm 이 읽히면 관리자) + 관리자 PIN 이 정해졌는지 */
function whoAmI() {
  return Promise.all([
    FB.get('aadm').then(function () { return true; }, function () { return false; }),
    FB.get('ainit').then(function (v) { return !!v; }, function () { return true; })
  ]).then(function (r) { S.admin = r[0]; S.ainit = r[1]; });
}

/* ────────────────────────────── 로그인 ────────────────────────────── */
function loginScreen(msg) {
  $('tabs').classList.add('hidden'); $('btnOut').classList.add('hidden'); $('who').textContent = '처리자 로그인';
  FB.get('config').then(function (c) { S.cfg = cfgOf(c); draw(); }, draw);
  function draw() {
    var names = S.cfg.names;
    $('main').innerHTML =
      '<section class="card login fadein">' +
        '<div class="login-ico">🧰</div><h2>수리 처리판</h2>' +
        '<p class="muted">업무담당·업체 기사님용이에요. 받은 PIN을 넣어 주세요.</p>' +
        (msg ? '<div class="note warn">' + esc(msg) + '</div>' : '') +
        '<div class="fld"><div class="lbl">누구세요?</div><div class="chips" id="lgNames">' +
          names.map(function (n) { return '<button type="button" class="chip' + (n === S.me ? ' on' : '') + '" data-n="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') +
        '</div></div>' +
        '<div class="fld"><div class="lbl">PIN</div><input id="lgPin" type="password" inputmode="text" autocomplete="current-password" maxlength="30" placeholder="PIN"></div>' +
        '<button type="button" class="btn main big wide" id="lgGo">들어가기</button>' +
      '</section>';
    var who = names.indexOf(S.me) >= 0 ? S.me : '';
    $('lgNames').querySelectorAll('[data-n]').forEach(function (b) {
      b.onclick = function () { who = b.dataset.n; $('lgNames').querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === b); }); };
    });
    $('lgPin').onkeydown = function (e) { if (e.key === 'Enter') $('lgGo').click(); };
    $('lgGo').onclick = function () {
      var pin = $('lgPin').value.trim();
      if (!who) return toast('이름을 먼저 골라 주세요.');
      if (!pin) return toast('PIN을 넣어 주세요.');
      var b = this; b.disabled = true;
      FB.set('hosts/' + FB.uid, pin).then(function () { return FB.get('adm'); }).then(whoAmI).then(function () {
        S.me = who; store('rp_me', who); enter();
      }).catch(function () {
        b.disabled = false; $('lgPin').value = ''; $('lgPin').classList.add('shake');
        setTimeout(function () { $('lgPin').classList.remove('shake'); }, 500);
        toast('PIN이 맞지 않아요.');
      });
    };
  }
}

function firstSetup() {
  $('main').innerHTML =
    '<section class="card login fadein">' +
      '<div class="login-ico">🔑</div><h2>처음 설정</h2>' +
      '<p class="muted">PIN을 두 개 정해요. 6자 이상, 숫자와 글자를 섞으면 더 안전해요. 두 PIN은 서로 달라야 해요.</p>' +
      '<div class="fld"><div class="lbl">학교 이름 <small>선택</small></div><input id="fsSchool" maxlength="40" placeholder="예: 한려초"></div>' +
      '<div class="fld"><div class="lbl">👑 관리자 PIN <small>업무담당만 · 설정·삭제 가능</small></div><input id="fsApin" type="password" maxlength="30" autocomplete="new-password" placeholder="6자 이상"></div>' +
      '<div class="fld"><div class="lbl">🧰 처리자 PIN <small>기사님께 알려 줄 PIN · 처리만 가능</small></div><input id="fsPin" type="password" maxlength="30" autocomplete="new-password" placeholder="6자 이상"></div>' +
      '<div class="fld"><div class="lbl">처리자 이름 <small>쉼표로 나눠요</small></div><input id="fsNames" maxlength="200" value="' + esc(DEF_NAMES) + '"></div>' +
      '<button type="button" class="btn main big wide" id="fsGo">시작하기</button>' +
      '<p class="hint">관리자 PIN을 잊으면 Firebase 콘솔 → Realtime Database → 데이터에서 <code>secret</code>, <code>init</code>, <code>ainit</code>을 지우고 다시 정하면 돼요. 요청 기록은 그대로예요.</p>' +
    '</section>';
  $('fsGo').onclick = function () {
    var apin = $('fsApin').value.trim(), pin = $('fsPin').value.trim();
    var names = $('fsNames').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (apin.length < 6 || pin.length < 6) return toast('PIN은 둘 다 6자 이상이에요.');
    if (apin === pin) return toast('관리자 PIN과 처리자 PIN은 달라야 해요.');
    if (!names.length) return toast('처리자 이름을 하나 이상 적어 주세요.');
    var b = this; b.disabled = true;
    var up = {}; up['secret/pin'] = pin; up['secret/apin'] = apin; up['hosts/' + FB.uid] = apin;
    FB.update('', up).then(function () {
      var cfg = { locs: DEF_LOCS, devs: DEF_DEVS, names: names.join(','), auto: DEF_AUTO, gas: '', school: $('fsSchool').value.trim().slice(0, 40), at: FB.now() };
      return FB.update('', { init: true, ainit: true, config: cfg });
    }).then(function () {
      S.me = names[0]; store('rp_me', S.me); S.admin = true; S.ainit = true;
      toast('준비됐어요! ⚙️ 설정에서 기존 구글설문 데이터를 가져올 수 있어요.', 5000);
      enter(); S.tab = 'set'; render();
    }).catch(function (e) {
      console.error(e); b.disabled = false;
      toast(/permission/i.test(String(e.code || e.message)) ? '이미 PIN이 정해져 있어요. 새로고침해서 로그인해 주세요.' : '저장하지 못했어요: ' + errWhy(e), 5000);
    });
  };
}

/** 예전(공용 PIN 하나) → 관리자 PIN 따로 정하기. 처리자로 들어온 사람만 처음 한 번 정할 수 있다(규칙) */
function setAdminPin() {
  var md = openModal('<h3>👑 관리자 PIN 정하기</h3>' +
    '<p class="muted">지금 쓰는 PIN은 <b>처리자 PIN</b>(기사님용)으로 남아요. 관리자 PIN으로 들어온 기기만 ⚙️ 설정·삭제를 할 수 있어요. 지금 PIN과 달라야 해요.</p>' +
    '<input id="apA" type="password" maxlength="30" autocomplete="new-password" placeholder="관리자 PIN (6자 이상)"><div style="height:8px"></div>' +
    '<input id="apB" type="password" maxlength="30" autocomplete="new-password" placeholder="한 번 더">' +
    '<div class="row end"><button type="button" class="btn ghost" id="apNo">나중에</button><button type="button" class="btn main" id="apOk">정하기</button></div>');
  md.el.querySelector('#apNo').onclick = md.close;
  md.el.querySelector('#apOk').onclick = function () {
    var a = md.el.querySelector('#apA').value.trim(), b2 = md.el.querySelector('#apB').value.trim();
    if (a.length < 6) return toast('6자 이상이에요.');
    if (a !== b2) return toast('두 PIN이 달라요.');
    FB.set('secret/apin', a).then(function () { return FB.set('hosts/' + FB.uid, a); })
      .then(function () { return FB.set('ainit', true); })
      .then(whoAmI).then(function () { md.close(); toast('관리자 PIN을 정했어요. 이 기기는 관리자예요 👑', 5000); enter(); })
      .catch(function (e) {
        console.error(e);
        toast(/permission/i.test(String(e.code || e.message)) ? '정할 수 없어요. 지금 처리자 PIN과 같거나, 이미 관리자 PIN이 있어요.' : '저장하지 못했어요: ' + errWhy(e), 5000);
      });
  };
}

/* ────────────────────────────── 들어가기 ────────────────────────────── */
function whoLine() { return (S.admin ? '👑 ' : '') + S.me + (S.cfg.school ? ' · ' + S.cfg.school : ''); }
function enter() {
  if (!S.me) S.me = S.cfg.names[0] || '처리자';
  $('who').textContent = whoLine();
  $('tabs').classList.remove('hidden'); $('btnOut').classList.remove('hidden');
  /* ⚙️ 설정은 관리자만 (기사님 화면엔 탭 자체가 없음 — 규칙도 config 쓰기를 관리자만 허용) */
  var setTab = document.querySelector('#tabs [data-tab=set]'); if (setTab) setTab.classList.toggle('hidden', !S.admin);
  if (!S.admin && S.tab === 'set') S.tab = 'board';
  S.offs.forEach(function (f) { try { f(); } catch (e) {} }); S.offs = [];
  S.offs.push(FB.on('config', function (c) {
    S.cfgRaw = c || {}; S.cfg = cfgOf(c);
    $('who').textContent = whoLine();
    if (S.tab !== 'set') render();
  }));
  S.offs.push(FB.on('reqs', function (v) {
    S.reqs = v || {}; S.loaded = true;
    Object.keys(S.reqs).forEach(function (id) { S.reqs[id].id = id; });
    autoClose(); render(true);
    if (S.goId && S.reqs[S.goId]) { var g = S.goId; S.goId = ''; openDetail(g); }
  }, lost));
  render();
}
/** 읽기가 막히면(다른 기기에서 PIN을 바꿈) 로그인 화면으로 */
function lost() {
  S.offs.forEach(function (f) { try { f(); } catch (e) {} }); S.offs = [];
  loginScreen('PIN이 바뀌었거나 로그인이 풀렸어요. 다시 들어와 주세요.');
}
$('btnOut').onclick = function () {
  ask('나갈까요?', '이 기기에서 처리자 로그인을 풀어요.', { ok: '나가기' }).then(function (ok) {
    if (!ok) return;
    S.offs.forEach(function (f) { try { f(); } catch (e) {} }); S.offs = [];
    FB.remove('hosts/' + FB.uid).then(function () { loginScreen(); });
  });
};
document.querySelectorAll('#tabs [data-tab]').forEach(function (b) {
  b.onclick = function () { if (b.dataset.tab === 'set' && !S.admin) return; S.tab = b.dataset.tab; render(); window.scrollTo({ top: 0 }); };
});

function arr() { return Object.keys(S.reqs).map(function (id) { return S.reqs[id]; }); }

/** 완료 뒤 N일 지나도 확인이 없으면 종결 (처리판을 열 때 한 번) */
function autoClose() {
  if (S.autoDone || !S.loaded || !(S.cfg.auto > 0)) return;
  S.autoDone = true;
  var now = FB.now(), up = {}, n = 0;
  arr().forEach(function (q) {
    if (q.st === 'done' && q.resAt && daysSince(q.resAt, now) >= S.cfg.auto) {
      up['reqs/' + q.id + '/st'] = 'closed';
      up['reqs/' + q.id + '/cAt'] = now;
      up['reqs/' + q.id + '/up'] = now;
      up['logs/' + q.id + '/' + FB.key('logs/' + q.id)] = { at: now, who: '자동', a: 'closed', t: S.cfg.auto + '일 동안 확인이 없어 자동 종결' };
      n++;
    }
  });
  if (n) FB.update('', up).then(function () { toast('완료 뒤 ' + S.cfg.auto + '일 지난 ' + n + '건을 자동 종결했어요.'); }, function (e) { console.warn('[autoClose]', e); });
}

function render(soft) {
  document.querySelectorAll('#tabs [data-tab]').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === S.tab); });
  var open = arr().filter(function (q) { return isOpen(q.st); });
  var n = $('nOpen'); n.textContent = open.length; n.classList.toggle('hidden', !open.length);
  if (S.tab === 'board') renderBoard();
  else if (S.tab === 'all') { if (soft && $('hList')) drawHist(); else renderAll(); }
  else if (!soft) { if (S.admin) renderSet(); else { S.tab = 'board'; renderBoard(); } }
}

/* ────────────────────────────── 📥 처리 대기 ────────────────────────────── */
var FILTERS = [
  ['open', '열린 건 전체'], ['new', '📥 접수'], ['prog', '🔧 처리중'], ['hold', '⏸️ 보류'], ['done', '✅ 확인 대기']
];
function renderBoard() {
  if (!S.loaded) { $('main').innerHTML = '<div class="loading">불러오는 중…</div>'; return; }
  var now = FB.now(), all = arr();
  var c = { 'new': 0, prog: 0, hold: 0, done: 0, unseen: 0, old: 0, urg: 0 };
  all.forEach(function (q) {
    if (c[q.st] != null) c[q.st]++;
    if (isOpen(q.st)) {
      if (!q.seen) c.unseen++;
      if (daysSince(q.at, now) >= 7) c.old++;
      if (q.urg) c.urg++;
    }
  });
  var list = all.filter(function (q) { return S.filter === 'open' ? isOpen(q.st) : q.st === S.filter; })
    .sort(function (a, b) {
      if (S.filter === 'done') return b.resAt - a.resAt;
      if (!!b.urg !== !!a.urg) return b.urg ? 1 : -1;
      return a.at - b.at;
    });
  $('main').innerHTML =
    '<div class="sum">' +
      sumBox('📥', '접수', c['new'], c.unseen ? '미확인 ' + c.unseen : '', 'new') +
      sumBox('🔧', '처리중', c.prog, '', 'prog') +
      sumBox('⏸️', '보류', c.hold, '', 'hold') +
      sumBox('✅', '확인 대기', c.done, '', 'done') +
      sumBox('⏰', '7일 넘음', c.old, c.urg ? '급함 ' + c.urg : '', c.old ? 'warn' : '') +
    '</div>' +
    (!S.ainit ? '<div class="note warn">👑 관리자 PIN을 아직 안 정했어요. 지금 PIN은 기사님과 같이 쓰는 처리자 PIN이에요. <button type="button" class="btn sm acc" id="bApin">관리자 PIN 정하기</button></div>' : '') +
    (S.admin && !S.cfg.migAt ? '<div class="note warn">📦 예전 구글설문 기록(미처리 5건 포함)을 아직 가져오지 않았어요. <button type="button" class="btn sm acc" id="bMig">지금 가져오기</button></div>' : '') +
    '<div class="bar-row"><div class="chips sm">' + FILTERS.map(function (f) {
      return '<button type="button" class="chip' + (S.filter === f[0] ? ' on' : '') + '" data-f="' + f[0] + '">' + f[1] + '</button>';
    }).join('') + '</div>' +
    (S.admin && S.cfg.gas ? '<button type="button" class="btn sm" id="bResend">📨 다시 알림</button>' : '') + '</div>' +
    (list.length ? '<div class="grid">' + list.map(function (q) { return card(q, now); }).join('') + '</div>'
      : '<div class="empty"><b>🎉</b>' + (S.filter === 'open' ? '밀린 요청이 없어요!' : '이 상태의 요청이 없어요.') + '</div>');
  $('main').querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { S.filter = b.dataset.f; renderBoard(); }; });
  var bm = $('bMig'); if (bm) bm.onclick = migrate;
  var ba = $('bApin'); if (ba) ba.onclick = setAdminPin;
  var br = $('bResend'); if (br) br.onclick = function () { resendForm(); };
  $('main').querySelectorAll('[data-id]').forEach(function (b) { b.onclick = function () { openDetail(b.dataset.id); }; });
  $('main').querySelectorAll('[data-sum]').forEach(function (b) {
    b.onclick = function () { var k = b.dataset.sum; S.filter = (k === 'warn' || !k) ? 'open' : k; renderBoard(); };
  });
}
function sumBox(ico, l, n, sub, k) {
  return '<button type="button" class="sum-b' + (k === 'warn' ? ' warn' : '') + '" data-sum="' + k + '"><span>' + ico + ' ' + l + '</span><b>' + n + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</button>';
}
function card(q, now) {
  var st = q.st;
  return '<button type="button" class="rq s-' + st + '" data-id="' + esc(q.id) + '">' +
    '<div class="rq-h">' + (!q.seen && isOpen(st) ? '<span class="dot-new" title="아직 아무도 안 봤어요"></span>' : '') +
      '<span class="rq-no">#' + q.no + '</span>' + stPill(st) +
      (isOpen(st) ? ageBadge(q.at, now) : '') + (q.urg && isOpen(st) ? '<span class="urg">🚨 급함</span>' : '') +
      (q.re ? '<span class="tag">재요청 ' + q.re + '</span>' : '') + (q.mig ? '<span class="tag">이관</span>' : '') + '</div>' +
    '<div class="rq-loc">' + esc(q.loc) + (q.locD ? ' <small class="muted">' + esc(q.locD) + '</small>' : '') + '</div>' +
    '<div class="rq-sym">' + reqLine(q, S.cfg) + '</div>' +
    (q.txt && q.sym !== '구글설문 이관' ? '<div class="rq-txt">' + esc(q.txt.slice(0, 90)) + (q.txt.length > 90 ? '…' : '') + '</div>' : '') +
    ((st === 'hold' || st === 'rej') && q.why ? '<div class="rq-txt">💬 ' + esc(q.why) + '</div>' : '') +
    '<div class="rq-f"><span>🙋 <b>' + esc(q.name) + '</b></span><span>' + fmtDT(q.at) + '</span>' +
      (q.ph ? '<span>📷 ' + q.ph + '</span>' : '') +
      (q.plan && isOpen(st) ? '<span>📅 ' + esc(q.plan.slice(5).replace('-', '/')) + ' 예정</span>' : '') +
      (st === 'done' && q.resAt ? '<span>✅ ' + esc(q.resBy || '') + ' ' + fmtDate(q.resAt) + '</span>' : '') +
    '</div></button>';
}

/* ────────────────────────────── 자세히 + 처리 ────────────────────────────── */
var QUICK_RES = ['케이블 다시 연결', '재부팅으로 해결', '드라이버·프로그램 설치', '설정 변경', '부품 교체', '본체 수거 후 수리', '새 기기로 교체', '사용법 안내'];

function openDetail(id) {
  var q = S.reqs[id]; if (!q) return;
  var now = FB.now(), off = null, offL = null, lastLg = null, ph = { key: '', html: '' };
  var md = openModal('<div id="dBody"></div>', { wide: true, onClose: function () { if (off) off(); if (offL) offL(); } });
  draw();
  /* 접수 상태인 요청을 처리자가 열면 바로 '처리중'으로 (선생님 화면에도 처리중으로 보임).
     보류 등 다른 열린 건은 처음 열 때 '처리자 확인'만 남긴다 */
  if (q.st === 'new') {
    var up = {}; up['reqs/' + id + '/st'] = 'prog'; up['reqs/' + id + '/up'] = now;
    if (!q.seen) { up['reqs/' + id + '/seen'] = now; up['reqs/' + id + '/seenBy'] = S.me; }
    up['logs/' + id + '/' + FB.key('logs/' + id)] = { at: now, who: S.me, a: 'prog', t: q.re ? '재요청 확인 → 처리중' : '처리자 확인 → 처리중' };
    FB.update('', up).catch(function (e) { console.warn('[prog]', e); });
  } else if (!q.seen && isOpen(q.st)) {
    var up2 = {}; up2['reqs/' + id + '/seen'] = now; up2['reqs/' + id + '/seenBy'] = S.me;
    up2['logs/' + id + '/' + FB.key('logs/' + id)] = { at: now, who: S.me, a: 'seen' };
    FB.update('', up2).catch(function (e) { console.warn('[seen]', e); });
  }
  /* 다른 처리자가 바꾸면 창 안도 따라 바뀌게 */
  off = FB.on('reqs/' + id, function (v) { if (!v) { md.close(); return; } v.id = id; q = v; S.reqs[id] = v; draw(); });
  offL = FB.on('logs/' + id, function (lg) { lastLg = lg || {}; var el = md.el.querySelector('#dLog'); if (el) el.innerHTML = logHtml(lastLg); });

  /* 장부 기기를 골라 낸 요청: 모델·연식·시리얼과 지난 수리를 보여 준다(기사님이 부품을 미리 챙길 수 있게) */
  var dvId = '', dv = null;
  function devBox() {
    var el = md.el.querySelector('#dDev'); if (!el) return;
    if (!q.did) { el.innerHTML = ''; return; }
    if (dvId !== q.did) {
      dvId = q.did; dv = null;
      FB.get('ldg/devs/' + q.did).then(function (v) { dv = v; devBox(); }, function (e) { console.warn('[장부]', e); });
    }
    if (!dv) { el.innerHTML = ''; return; }
    var old = Object.keys(S.reqs).map(function (k) { return S.reqs[k]; }).filter(function (r) { return r.did === q.did && r.no !== q.no && r.st !== 'cancel' && r.st !== 'rej'; }).sort(function (a, b) { return b.at - a.at; });
    el.innerHTML = '<div class="note"><b>📒 ' + esc(devName(dv)) + '</b><br><small>' + esc([dv.loc, dv.seat, dv.yr ? dv.yr + '년식' : '', dv.sn ? 'S/N ' + dv.sn : ''].filter(Boolean).join(' · ')) + '</small>' +
      (old.length ? '<br>지난 수리 ' + old.length + '건' + old.slice(0, 3).map(function (r) { return '<br><small>' + fmtDate(r.at) + ' #' + r.no + ' ' + esc(r.sym) + (r.res ? ' → ' + esc(r.res.slice(0, 60)) : '') + '</small>'; }).join('') : '') + '</div>';
  }

  function draw() {
    var st = q.st, b = md.el.querySelector('#dBody');
    b.innerHTML =
      '<h3>#' + q.no + ' ' + esc(q.loc) + (q.locD ? ' <small class="muted">' + esc(q.locD) + '</small>' : '') + '</h3>' +
      '<div class="row">' + stPill(st) + (isOpen(st) ? ageBadge(q.at, FB.now()) : '') + (q.urg ? '<span class="urg">🚨 수업에 지장</span>' : '') +
        (q.re ? '<span class="tag">재요청 ' + q.re + '번</span>' : '') + (q.mig ? '<span class="tag">구글설문 이관' + (q.old ? ' · 원래 표기 "' + esc(q.old) + '"' : '') + '</span>' : '') + '</div>' +
      '<div class="d-grid"><div class="info">' +
        '<p class="d-sym">' + reqLine(q, S.cfg) + '</p>' +
        (q.txt ? '<p class="pre">📝 ' + esc(q.txt) + '</p>' : '') +
        '<p class="muted">🙋 ' + esc(q.name) + ' · ' + fmtDT(q.at) + (q.seen ? ' · 👀 ' + esc(q.seenBy || '') + ' 확인' : '') + '</p>' +
        (q.plan ? '<p>📅 방문 예정 <b>' + esc(q.plan) + '</b></p>' : '') +
        ((st === 'hold' || st === 'rej') && q.why ? '<div class="note warn">' + (st === 'hold' ? '⏸️ 보류 사유: ' : '↩️ 반려 사유: ') + esc(q.why) + '</div>' : '') +
        (q.res ? '<div class="note good"><b>🔧 조치 결과</b> <small>(' + esc(q.resBy || '') + (q.resAt ? ', ' + fmtDT(q.resAt) : '') + ')</small><br>' + esc(q.res).replace(/\n/g, '<br>') + '</div>' : '') +
        '<div id="dDev"></div><div id="dPh"></div>' +
      '</div><div><h4>진행 기록</h4><ul class="tl" id="dLog"><li class="muted">불러오는 중…</li></ul></div></div>' +
      '<div class="d-act" id="dAct"></div>';
    if (lastLg) md.el.querySelector('#dLog').innerHTML = logHtml(lastLg);
    loadPhotos(id, q, md.el.querySelector('#dPh'), ph);
    devBox();
    var A = [];
    if (isOpen(st)) {
      if (st !== 'prog') A.push(['prog', '▶ 처리 시작', 'main']);
      A.push(['done', '✅ 완료 처리', 'ok']);
      A.push(['plan', '📅 방문 예정일', '']);
      if (st !== 'hold') A.push(['hold', '⏸️ 보류', '']);
      A.push(['rej', '↩️ 반려', 'danger']);
    } else if (st === 'done') {
      A.push(['close', '🔒 종결', 'navy']);
      A.push(['reopen', '↩ 다시 열기', '']);
    } else {
      A.push(['reopen', '↩ 다시 열기', '']);
    }
    A.push(['memo', '📝 메모', 'ghost']);
    A.push(['edit', '✏️ 고치기', 'ghost']);
    if (S.admin && S.cfg.gas && isOpen(st)) A.push(['resend', '📨 다시 알림', 'ghost']);
    if (S.admin) A.push(['del', '🗑 삭제', 'ghost']);
    var act = md.el.querySelector('#dAct');
    act.innerHTML = A.map(function (a) { return '<button type="button" class="btn ' + a[2] + '" data-a="' + a[0] + '">' + a[1] + '</button>'; }).join('');
    act.querySelectorAll('[data-a]').forEach(function (bt) { bt.onclick = function () { doAct(bt.dataset.a, q, md); }; });
  }
}

function logHtml(lg) {
  var a = Object.keys(lg || {}).map(function (k) { return lg[k]; }).sort(function (x, y) { return x.at - y.at; });
  if (!a.length) return '<li class="muted">기록이 없어요.</li>';
  return a.map(function (l) {
    return '<li class="a-' + esc(l.a) + '"><div class="tl-h"><b>' + esc(ACT[l.a] || l.a) + '</b><span>' + esc(l.who) + '</span><small>' + fmtDT(l.at) + '</small></div>' +
      (l.t ? '<div class="tl-t">' + esc(l.t) + '</div>' : '') + '</li>';
  }).join('');
}
/** 사진은 요청 목록과 따로(photos/{id}) 있어서 열 때만 받는다. cache: 창이 다시 그려져도 같은 사진이면 다시 안 받음 */
function loadPhotos(id, q, box, cache) {
  if (!box) return;
  if (!(q.ph || q.fph)) { box.innerHTML = ''; return; }
  var key = id + ':' + (q.ph || 0) + ':' + (q.fph || 0);
  var bind = function () { box.querySelectorAll('img').forEach(function (im) { im.onclick = function () { zoom(im.src); }; }); };
  if (cache.key === key && cache.html) { box.innerHTML = cache.html; bind(); return; }
  box.innerHTML = '<p class="muted">사진 불러오는 중…</p>';
  FB.get('photos/' + id).then(function (v) {
    var all = Object.keys(v || {}).map(function (k) { return v[k]; }).sort(function (a, b) { return a.at - b.at; });
    var qs = all.filter(function (p) { return p.k === 'q'; }), fs = all.filter(function (p) { return p.k === 'f'; });
    cache.key = key;
    cache.html = (qs.length ? '<h4>📷 요청 사진</h4><div class="ph-row">' + qs.map(phImg).join('') + '</div>' : '') +
      (fs.length ? '<h4>🔧 조치 사진</h4><div class="ph-row">' + fs.map(phImg).join('') + '</div>' : '');
    if (box.isConnected) { box.innerHTML = cache.html; bind(); }
    else { var nb = document.getElementById('dPh'); if (nb) { nb.innerHTML = cache.html; box = nb; bind(); } }
  }).catch(function () { box.innerHTML = '<p class="muted">사진을 읽지 못했어요.</p>'; });
}
function phImg(p) { return '<div class="ph"><img alt="사진" src="' + p.d + '"></div>'; }
function zoom(src) {
  var z = document.createElement('div'); z.className = 'zoom';
  z.innerHTML = '<img alt="크게 보기" src="' + src + '">';
  z.onclick = function () { z.remove(); };
  document.body.appendChild(z);
}

/** 상태 바꾸기 + 기록 한 줄을 한 번에 */
function save(q, fields, log, okMsg) {
  var now = FB.now(), up = {};
  Object.keys(fields).forEach(function (k) { up['reqs/' + q.id + '/' + k] = fields[k]; });
  up['reqs/' + q.id + '/up'] = now;
  if (log) { log.at = now; log.who = S.me; up['logs/' + q.id + '/' + FB.key('logs/' + q.id)] = log; }
  return FB.update('', up).then(function () { if (okMsg) toast(okMsg); }, function (e) {
    console.error(e);
    toast(/permission/i.test(String(e.code || e.message)) ? '저장이 거절됐어요. 다시 로그인해 주세요.' : '저장하지 못했어요: ' + errWhy(e), 5000);
    throw e;
  });
}

function doAct(a, q, md) {
  var now = FB.now();
  if (a === 'prog') return save(q, { st: 'prog', why: null }, { a: 'prog' }, '처리 시작!');
  if (a === 'hold') {
    return ask('보류할까요?', '선생님 화면에도 사유가 보여요.', { input: '보류 사유 (예: 부품 주문, 업체 문의 중)', need: true, max: 300, chips: ['부품 주문 중', '외부 업체(제조사) 문의 중', '구입 후 설치 예정', '방학 중 처리 예정'], ok: '보류' })
      .then(function (why) { if (why) save(q, { st: 'hold', why: why }, { a: 'hold', t: why }, '보류로 바꿨어요.'); });
  }
  if (a === 'rej') {
    return ask('반려할까요?', '수리 대상이 아니거나 같은 요청이 이미 있을 때 써요. 선생님 화면에 사유가 보여요.', { input: '반려 사유', need: true, max: 300, chips: ['같은 요청이 이미 있어요', '수리 대상이 아니에요', '행정실 물품 요청으로 해 주세요'], ok: '반려', danger: true })
      .then(function (why) { if (why) save(q, { st: 'rej', why: why }, { a: 'rej', t: why }, '반려했어요.'); });
  }
  if (a === 'plan') {
    var md2 = openModal('<h3>📅 방문 예정일</h3><p class="muted">선생님 화면에 "○/○ 방문 예정"으로 보여요.</p>' +
      '<input type="date" id="plD" value="' + esc(q.plan || '') + '">' +
      '<div class="row end">' + (q.plan ? '<button type="button" class="btn ghost" id="plX">예정일 지우기</button>' : '') + '<button type="button" class="btn main" id="plOk">저장</button></div>');
    md2.el.querySelector('#plOk').onclick = function () {
      var d = md2.el.querySelector('#plD').value;
      if (!/^20\d\d-\d\d-\d\d$/.test(d)) return toast('날짜를 골라 주세요.');
      var f = { plan: d }; if (q.st === 'new') f.st = 'prog';
      save(q, f, { a: 'plan', t: d + ' 방문 예정' }, '예정일을 저장했어요.').then(md2.close);
    };
    var x = md2.el.querySelector('#plX');
    if (x) x.onclick = function () { save(q, { plan: null }, { a: 'plan', t: '예정일 지움' }).then(md2.close); };
    return;
  }
  if (a === 'done') return completeForm(q);
  if (a === 'close') return save(q, { st: 'closed', cAt: now }, { a: 'closed', t: '처리자가 종결' }, '종결했어요.').then(function () { notify(S.cfg.gas, q.id, 'closed'); });
  if (a === 'reopen') {
    return ask('다시 열까요?', '처리중으로 돌아가요.', { input: '까닭 (선택)', max: 300, ok: '다시 열기' }).then(function (why) {
      if (why === null) return;
      var log = { a: 'reopen' }; if (typeof why === 'string' && why) log.t = why;
      save(q, { st: 'prog', cAt: null }, log, '다시 열었어요.');
    });
  }
  if (a === 'memo') {
    return ask('📝 메모 남기기', '진행 기록에 남고 선생님도 볼 수 있어요.', { input: '예: 내일 오전 방문, 랜선 1m 필요', need: true, max: 500, ok: '남기기' })
      .then(function (t) { if (t) save(q, {}, { a: 'memo', t: t }, '메모를 남겼어요.'); });
  }
  if (a === 'edit') return editForm(q);
  if (a === 'resend') return resendForm([q.id]);
  if (a === 'del') {
    return ask('정말 지울까요?', '#' + q.no + ' 요청과 사진·기록이 <b>모두 지워지고 되돌릴 수 없어요</b>. 장난·시험 요청일 때만 지워 주세요.', { ok: '삭제', danger: true }).then(function (ok) {
      if (!ok) return;
      var up = {}; up['reqs/' + q.id] = null; up['logs/' + q.id] = null; up['photos/' + q.id] = null;
      FB.update('', up).then(function () { md.close(); toast('지웠어요.'); }, function (e) { toast('지우지 못했어요: ' + errWhy(e)); });
    });
  }
}

/* ── ✅ 완료 처리: 조치결과(필수) + 사진(선택) ── */
function completeForm(q) {
  var room = Math.max(0, 3 - (q.fph || 0)), photos = [], busy = 0;
  var md = openModal(
    '<h3>✅ 완료 처리 · #' + q.no + ' ' + esc(q.loc) + '</h3>' +
    '<div class="fld"><div class="lbl">조치 결과 <small>필수 · 선생님 화면에 보여요</small></div>' +
      '<textarea id="cRes" rows="4" maxlength="1000" placeholder="무엇을 어떻게 했는지 (예: HDMI 케이블 교체, 해상도 1920×1080으로 맞춤)">' + esc(q.res || '') + '</textarea>' +
      '<div class="chips sm" id="cQuick">' + QUICK_RES.map(function (c) { return '<button type="button" class="chip">' + esc(c) + '</button>'; }).join('') + '</div></div>' +
    '<div class="fld"><div class="lbl">조치 사진 <small>선택 · ' + (room ? room + '장까지' : '이미 3장이 있어요') + '</small></div><div class="ph-row" id="cPh"></div>' +
      '<input type="file" id="cFile" accept="image/*" multiple hidden></div>' +
    '<div class="row end"><button type="button" class="btn ghost" id="cNo">취소</button><button type="button" class="btn ok" id="cOk">✅ 완료로 저장</button></div>');
  var E = function (s) { return md.el.querySelector(s); };
  E('#cQuick').querySelectorAll('.chip').forEach(function (b) {
    b.onclick = function () { var t = E('#cRes'); t.value = (t.value.trim() ? t.value.replace(/\s+$/, '') + ', ' : '') + b.textContent; t.focus(); };
  });
  function drawPh() {
    var row = E('#cPh');
    row.innerHTML = photos.map(function (d, i) { return '<div class="ph"><img alt="" src="' + d + '"><button type="button" class="del" data-del="' + i + '">✕</button></div>'; }).join('') +
      (busy ? '<div class="ph ph-busy">줄이는 중…</div>' : '') +
      (photos.length + busy < room ? '<label class="ph-add" for="cFile"><b>📷</b>사진 넣기</label>' : '');
    row.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { photos.splice(+b.dataset.del, 1); drawPh(); }; });
  }
  drawPh();
  E('#cFile').onchange = function () {
    var fs = Array.prototype.slice.call(this.files || []).slice(0, Math.max(0, room - photos.length - busy)); this.value = '';
    fs.forEach(function (f) {
      busy++; drawPh();
      shrinkPhoto(f).then(function (d) { busy--; if (d) photos.push(d); else toast('사진 한 장을 열지 못했어요.'); drawPh(); });
    });
  };
  E('#cNo').onclick = md.close;
  E('#cOk').onclick = function () {
    var res = E('#cRes').value.trim();
    if (!res) { E('#cRes').classList.add('shake'); setTimeout(function () { E('#cRes').classList.remove('shake'); }, 500); return toast('조치 결과를 적어 주세요.'); }
    if (busy) return toast('사진을 줄이는 중이에요.');
    var b = this; b.disabled = true;
    var now = FB.now(), up = {};
    up['reqs/' + q.id + '/st'] = 'done';
    up['reqs/' + q.id + '/res'] = res;
    up['reqs/' + q.id + '/resBy'] = S.me;
    up['reqs/' + q.id + '/resAt'] = now;
    up['reqs/' + q.id + '/up'] = now;
    up['reqs/' + q.id + '/why'] = null;
    up['reqs/' + q.id + '/fph'] = (q.fph || 0) + photos.length;
    if (!q.seen) { up['reqs/' + q.id + '/seen'] = now; up['reqs/' + q.id + '/seenBy'] = S.me; }
    photos.forEach(function (d) { up['photos/' + q.id + '/' + FB.key('photos/' + q.id)] = { k: 'f', d: d, at: now }; });
    up['logs/' + q.id + '/' + FB.key('logs/' + q.id)] = { at: now, who: S.me, a: 'done', t: res };
    FB.update('', up).then(function () {
      notify(S.cfg.gas, q.id, 'done');
      md.close(); toast('완료! 선생님이 확인하면 종결돼요' + (S.cfg.auto ? ' (' + S.cfg.auto + '일 뒤 자동 종결)' : '') + '.');
    }, function (e) { b.disabled = false; toast('저장하지 못했어요: ' + errWhy(e), 5000); });
  };
}

/* ── 📨 다시 알림: 늦게 텔레그램에 들어온 사람에게 밀린 요청을 다시 보낸다 (관리자만)
   받을 사람 이름은 GAS 스크립트 속성 TG_CHAT 의 '이름:번호' 와 같아야 한다. '모두'는 TG_CHAT 전체 */
function resendForm(pre) {
  var open = arr().filter(function (q) { return isOpen(q.st); }).sort(function (a, b) { return a.at - b.at; });
  if (!open.length) return toast('열린 요청이 없어요.');
  var pick = {}; (pre || open.filter(function (q) { return q.st !== 'hold'; }).map(function (q) { return q.id; })).forEach(function (id) { pick[id] = 1; });
  var to = S.cfg.names[1] || '';                                  // 보통 두 번째 이름이 기사님
  var md = openModal('<h3>📨 다시 알림</h3>' +
    '<p class="muted">고른 요청을 텔레그램으로 다시 보내요. 한 번에 20건까지예요.</p>' +
    '<div class="fld"><div class="lbl">받을 사람</div><div class="chips" id="rsTo">' +
      S.cfg.names.map(function (n) { return '<button type="button" class="chip" data-to="' + esc(n) + '">' + esc(n) + '만</button>'; }).join('') +
      '<button type="button" class="chip" data-to="">모두</button></div>' +
      '<p class="hint">이름으로 골라 보내려면 GAS 스크립트 속성을 <code>TG_CHAT = ' + esc(S.cfg.names.map(function (n, i) { return n + ':번호' + (i + 1); }).join(',')) + '</code> 처럼 적어 주세요.</p></div>' +
    '<div class="fld"><div class="lbl">보낼 요청 <small id="rsN"></small> <button type="button" class="btn sm ghost" id="rsAll">모두 고르기</button></div>' +
      '<div class="rs-list">' + open.map(function (q) {
        return '<label class="rs-it"><input type="checkbox" data-id="' + esc(q.id) + '"' + (pick[q.id] ? ' checked' : '') + '>' +
          '<span><b>#' + q.no + '</b> ' + stPill(q.st) + ' ' + esc(q.loc) + ' · ' + reqLine(q, S.cfg) + ' ' + ageBadge(q.at, FB.now()) + '</span></label>';
      }).join('') + '</div></div>' +
    '<div class="row end"><button type="button" class="btn ghost" id="rsNo">취소</button><button type="button" class="btn main" id="rsGo">📨 보내기</button></div>');
  var E = function (x) { return md.el.querySelector(x); };
  function drawTo() { md.el.querySelectorAll('[data-to]').forEach(function (b) { b.classList.toggle('on', b.dataset.to === to); }); }
  function cnt() { var n = md.el.querySelectorAll('.rs-it input:checked').length; E('#rsN').textContent = n + '건 고름' + (n > 20 ? ' (20건까지만 가요)' : ''); return n; }
  md.el.querySelectorAll('[data-to]').forEach(function (b) { b.onclick = function () { to = b.dataset.to; drawTo(); }; });
  md.el.querySelectorAll('.rs-it input').forEach(function (c) { c.onchange = cnt; });
  E('#rsAll').onclick = function () { var all = md.el.querySelectorAll('.rs-it input'), on = [].some.call(all, function (c) { return !c.checked; }); all.forEach(function (c) { c.checked = on; }); cnt(); };
  E('#rsNo').onclick = md.close;
  E('#rsGo').onclick = function () {
    var ids = [].map.call(md.el.querySelectorAll('.rs-it input:checked'), function (c) { return c.dataset.id; }).slice(0, 20);
    if (!ids.length) return toast('보낼 요청을 골라 주세요.');
    this.disabled = true;
    notifyResend(S.cfg.gas, ids, to).then(function () {
      md.close();
      toast((to ? to + '에게 ' : '모두에게 ') + ids.length + '건을 보냈어요. 안 오면 30초 뒤 다시 하거나 TG_CHAT 이름을 확인해 주세요.', 6000);
    });
  };
  drawTo(); cnt();
}

/* ── ✏️ 고치기: 장소·기기·급함 (잘못 고른 요청 바로잡기) ── */
function editForm(q) {
  var md = openModal('<h3>✏️ 요청 고치기 · #' + q.no + '</h3>' +
    '<div class="fld"><div class="lbl">장소</div><input id="eLoc" maxlength="40" list="eLocs" value="' + esc(q.loc) + '"><datalist id="eLocs">' + S.cfg.locs.map(function (l) { return '<option value="' + esc(l) + '">'; }).join('') + '</datalist></div>' +
    '<div class="fld"><div class="lbl">자세한 위치</div><input id="eLocD" maxlength="60" value="' + esc(q.locD || '') + '"></div>' +
    '<div class="fld"><div class="lbl">기기</div><select id="eDev">' + S.cfg.devs.map(function (d) { return '<option value="' + esc(d.k) + '"' + (d.k === q.dev ? ' selected' : '') + '>' + esc(d.i + ' ' + d.l) + '</option>'; }).join('') +
      (S.cfg.devs.some(function (d) { return d.k === q.dev; }) ? '' : '<option value="' + esc(q.dev) + '" selected>' + esc(devOf(S.cfg, q.dev).l) + '</option>') + '</select></div>' +
    '<label class="row"><input type="checkbox" id="eUrg" style="width:auto"' + (q.urg ? ' checked' : '') + '> 🚨 수업에 지장 있음(급함)</label>' +
    '<div class="row end"><button type="button" class="btn ghost" id="eNo">취소</button><button type="button" class="btn main" id="eOk">저장</button></div>');
  var E = function (s) { return md.el.querySelector(s); };
  E('#eNo').onclick = md.close;
  E('#eOk').onclick = function () {
    var loc = E('#eLoc').value.trim().slice(0, 40), locD = E('#eLocD').value.trim().slice(0, 60);
    if (!loc) return toast('장소를 적어 주세요.');
    var f = { loc: loc, locD: locD || null, dev: E('#eDev').value, urg: E('#eUrg').checked };
    if (q.did && (loc !== q.loc || f.dev !== q.dev)) f.did = null;   // 장소·종류가 바뀌면 골라 둔 장부 기기는 더 이상 맞지 않는다
    var ch = [];
    if (loc !== q.loc) ch.push('장소 ' + q.loc + ' → ' + loc);
    if (f.dev !== q.dev) ch.push('기기 ' + devOf(S.cfg, q.dev).l + ' → ' + devOf(S.cfg, f.dev).l);
    if (!!f.urg !== !!q.urg) ch.push(f.urg ? '급함으로' : '보통으로');
    if ((locD || '') !== (q.locD || '')) ch.push('자세한 위치 고침');
    if (!ch.length) return md.close();
    save(q, f, { a: 'edit', t: ch.join(', ') }, '고쳤어요.').then(md.close);
  };
}

/* ────────────────────────────── 🗂️ 전체 기록 ────────────────────────────── */
function renderAll() {
  $('main').innerHTML =
    '<section class="card filt">' +
      (S.admin && !S.cfg.migAt ? '<div class="note warn">📦 예전 구글설문 기록을 아직 가져오지 않았어요. <button type="button" class="btn sm acc" id="hMig">지금 가져오기</button></div>' : '') +
      '<div class="find-row"><input id="hFind" type="search" enterkeyhint="search" placeholder="장소, 증상, 이름, 조치 내용, 번호" value="' + esc(S.find) + '">' +
      '<button type="button" class="btn main" id="hGo">🔎 찾기</button></div>' +
      '<div class="row">' +
        '<select id="hSt"><option value="all">모든 상태</option>' + Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (S.fst === k ? ' selected' : '') + '>' + STATUS[k].ico + ' ' + STATUS[k].l + '</option>'; }).join('') + '</select>' +
        '<select id="hPer">' + [['all', '전체 기간'], ['m0', '이번 달'], ['m1', '지난달'], ['d30', '최근 30일'], ['y0', '올해']].map(function (p) { return '<option value="' + p[0] + '"' + (S.fper === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select>' +
        '<button type="button" class="btn main" id="hCsv">⬇ 엑셀(CSV) 받기</button>' +
      '</div>' +
      '<div class="hint" id="hStat"></div>' +
    '</section>' +
    '<div id="hList"></div>';
  $('hFind').oninput = function () { S.find = this.value; drawHist(); };
  $('hFind').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); this.blur(); } };
  $('hGo').onclick = function () { S.find = $('hFind').value; drawHist(); $('hFind').blur(); };
  var hm = $('hMig'); if (hm) hm.onclick = migrate;
  $('hSt').onchange = function () { S.fst = this.value; drawHist(); };
  $('hPer').onchange = function () { S.fper = this.value; drawHist(); };
  $('hCsv').onclick = csv;
  drawHist();
}
function histList() {
  var now = new Date(FB.now()), y = now.getFullYear(), m = now.getMonth();
  var from = 0, to = Infinity;
  if (S.fper === 'm0') from = new Date(y, m, 1).getTime();
  if (S.fper === 'm1') { from = new Date(y, m - 1, 1).getTime(); to = new Date(y, m, 1).getTime(); }
  if (S.fper === 'd30') from = now.getTime() - 30 * DAY;
  if (S.fper === 'y0') from = new Date(y, 0, 1).getTime();
  var w = S.find.trim().toLowerCase().replace(/^#/, '');
  return arr().filter(function (q) {
    if (q.at < from || q.at >= to) return false;
    if (S.fst !== 'all' && q.st !== S.fst) return false;
    if (!w) return true;
    var d = devOf(S.cfg, q.dev);
    return [q.no, q.loc, q.locD, d.l, q.sym, q.txt, q.name, q.res, q.resBy, q.why].join(' ').toLowerCase().indexOf(w) >= 0;
  }).sort(function (a, b) { return b.at - a.at; });
}
function drawHist() {
  var list = histList(), now = FB.now();
  var c = {}; list.forEach(function (q) { c[q.st] = (c[q.st] || 0) + 1; });
  $('hStat').innerHTML = '모두 <b>' + list.length + '건</b> · ' + Object.keys(STATUS).filter(function (k) { return c[k]; }).map(function (k) { return STATUS[k].l + ' ' + c[k]; }).join(' · ');
  $('hList').innerHTML = list.length ? '<div class="grid">' + list.map(function (q) { return card(q, now); }).join('') + '</div>' : '<div class="empty"><b>🔎</b>맞는 요청이 없어요.</div>';
  $('hList').querySelectorAll('[data-id]').forEach(function (b) { b.onclick = function () { openDetail(b.dataset.id); }; });
}
function csv() {
  var list = histList().slice().sort(function (a, b) { return a.no - b.no; });
  var head = ['접수번호', '접수일시', '장소', '자세한 위치', '기기', '증상', '자세히', '요청자', '급함', '상태', '처리자', '조치 결과', '조치일시', '보류·반려 사유', '재요청', '방문 예정일', '비고'];
  var rows = list.map(function (q) {
    return [q.no, fmtFull(q.at), q.loc, q.locD || '', devOf(S.cfg, q.dev).l, q.sym, q.txt || '', q.name, q.urg ? '급함' : '',
      (STATUS[q.st] || {}).l || q.st, q.resBy || '', q.res || '', q.resAt ? fmtFull(q.resAt) : '', q.why || '', q.re || '', q.plan || '', q.mig ? '구글설문 이관' + (q.old ? '(' + q.old + ')' : '') : ''];
  });
  var text = '﻿' + [head].concat(rows).map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  var d = new Date(FB.now());
  downloadText('수리요청_' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.csv', text, 'text/csv;charset=utf-8');
}

/* ────────────────────────────── ⚙️ 설정 ────────────────────────────── */
function renderSet() {
  var c = S.cfg, raw = S.cfgRaw || {};
  var devs = c.devs;
  var teacherURL = pageURL('index.html'), staffURL = pageURL('staff.html');
  $('main').innerHTML =
    '<section class="card set">' +
      '<h2>🔗 주소</h2>' +
      '<p><b>선생님용</b> (단체 메신저·학교 홈페이지·바탕화면 바로가기에)</p><div class="url" id="uT">' + esc(teacherURL) + '</div>' +
      '<div class="row"><button type="button" class="btn sm" data-copy="uT">주소 복사</button><a class="btn sm" href="' + esc(teacherURL) + '" target="_blank" rel="noopener">열어 보기 ↗</a>' +
        '<button type="button" class="btn sm acc" id="qrBtn">🖨️ 교실 문에 붙일 QR 인쇄</button></div>' +
      '<p><b>처리자용</b> (기사님께 PIN과 함께 따로 알려 주세요)</p><div class="url" id="uS">' + esc(staffURL) + '</div>' +
      '<div class="row"><button type="button" class="btn sm" data-copy="uS">주소 복사</button></div>' +
    '</section>' +

    '<section class="card set">' +
      '<h2>📨 텔레그램 알림</h2>' +
      '<p class="muted">새 요청·재요청이 오면 텔레그램 단톡방으로, 평일 아침엔 밀린 요청 요약이 가요. 저장소 <code>gas/notify.gs</code>를 구글 앱스 스크립트에 붙여 배포한 <b>웹 앱 주소</b>를 넣어 주세요.</p>' +
      '<input id="sGas" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(c.gas) + '">' +
      '<div class="row"><button type="button" class="btn main" id="sGasSave">저장</button><button type="button" class="btn" id="sGasTest">🔔 시험 알림 보내기</button></div>' +
      '<h3 class="set-h3">📨 알림 받는 사람</h3>' +
      '<p class="muted">한 줄에 한 명, <code>이름:번호</code>. 이름은 처리자 이름(' + esc(c.names.join(', ')) + ')과 똑같이 적어야 📨 다시 알림·완료 알림이 그 사람을 찾아요. ' +
        '<b>비워 두면</b> GAS 스크립트 속성 TG_CHAT을 그대로 써요.</p>' +
      (c.tg ? '' : '<div class="note warn">지금은 GAS 속성(TG_CHAT)으로 보내고 있어요. 같은 내용을 아래에 넣고 저장하면 앞으로는 여기서 고칠 수 있어요.</div>') +
      '<textarea id="sTg" rows="4" spellcheck="false" placeholder="정보담당:5847009088&#10;기사님:9007373838">' + esc(parseTg(c.tg).list.map(function (x) { return (x.name ? x.name + ':' : '') + x.id; }).join('\n')) + '</textarea>' +
      '<div id="sTgChk" class="hint"></div>' +
      '<div class="row"><button type="button" class="btn main" id="sTgSave">받는 사람 저장</button><button type="button" class="btn" id="sTgFind">📡 번호 찾기</button></div>' +
      '<div id="sTgFound"></div>' +
    '</section>' +

    '<section class="card set" id="sLocCard">' +
      '<h2>📍 장소 목록</h2><p class="muted">한 줄에 하나. <code># 학급</code>·<code># 특별실</code>·<code># 일반실</code>처럼 <b>#으로 시작하는 줄은 묶음 이름</b>이에요. 선생님 화면에 이 순서대로 나와요.</p>' +
      '<textarea id="sLocs" rows="14">' + esc(c.locGroups.map(function (g) { return '# ' + g.g + '\n' + g.items.join('\n'); }).join('\n')) + '</textarea>' +
      '<div class="row"><button type="button" class="btn main" id="sLocsSave">저장</button><button type="button" class="btn ghost" id="sLocsDef">기본값으로</button></div>' +
    '</section>' +

    '<section class="card set">' +
      '<h2>🧰 기기와 자주 나오는 증상</h2><p class="muted">증상은 쉼표로 나눠요. 순서는 ▲▼로 바꿔요. 지운 기기도 지난 요청에는 이름이 그대로 남아요.</p>' +
      '<div id="sDevs"></div>' +
      '<div class="row"><button type="button" class="btn ghost" id="sDevAdd">＋ 기기 추가</button><button type="button" class="btn main" id="sDevSave">저장</button><button type="button" class="btn ghost" id="sDevDef">기본값으로</button></div>' +
    '</section>' +

    '<section class="card set">' +
      '<h2>👷 처리자·마무리</h2>' +
      '<div class="fld"><div class="lbl">처리자 이름 <small>쉼표로 나눠요 · 로그인할 때 골라요</small></div><input id="sNames" maxlength="200" value="' + esc(c.names.join(',')) + '"></div>' +
      '<div class="fld"><div class="lbl">자동 종결 <small>완료 뒤 선생님이 확인하지 않으면 며칠 뒤 종결할까요? (0 = 안 함)</small></div><input id="sAuto" type="number" min="0" max="30" value="' + c.auto + '"></div>' +
      '<div class="fld"><div class="lbl">학교 이름</div><input id="sSchool" maxlength="40" value="' + esc(c.school) + '"></div>' +
      '<div class="row"><button type="button" class="btn main" id="sEtcSave">저장</button></div>' +
    '</section>' +

    '<section class="card set">' +
      '<h2>🔑 PIN 바꾸기</h2>' +
      '<p class="muted"><b>🧰 처리자 PIN</b>(기사님용) — 바꾸면 처리자 PIN으로 들어온 기기는 모두 로그아웃돼요. 새 PIN을 기사님께 알려 주세요.</p>' +
      '<div class="row"><input id="sPin" type="password" maxlength="30" autocomplete="new-password" placeholder="새 처리자 PIN (6자 이상)" style="flex:1;min-width:160px"><input id="sPin2" type="password" maxlength="30" autocomplete="new-password" placeholder="한 번 더" style="flex:1;min-width:160px"></div>' +
      '<div class="row"><button type="button" class="btn danger" id="sPinSave">처리자 PIN 바꾸기</button></div>' +
      '<p class="muted" style="margin-top:8px"><b>👑 관리자 PIN</b> — 설정·삭제를 할 수 있는 PIN이에요. 처리자 PIN과 달라야 해요.</p>' +
      '<div class="row"><input id="sApin" type="password" maxlength="30" autocomplete="new-password" placeholder="새 관리자 PIN (6자 이상)" style="flex:1;min-width:160px"><input id="sApin2" type="password" maxlength="30" autocomplete="new-password" placeholder="한 번 더" style="flex:1;min-width:160px"></div>' +
      '<div class="row"><button type="button" class="btn danger" id="sApinSave">관리자 PIN 바꾸기</button></div>' +
    '</section>' +

    '<section class="card set">' +
      '<h2>📦 기존 구글설문 데이터 가져오기</h2>' +
      (c.migAt ? '<div class="note good">✅ ' + fmtDT(c.migAt) + '에 가져왔어요. 아직 처리 안 된 건은 📥 처리 대기에 있어요.</div>'
        : '<p class="muted">2026학년도 기기수리 요청서(응답) 시트의 요청을 옮겨요. 조치완료는 <b>종결</b>, 조치중·월요일 예정은 <b>처리중</b>, 그 밖의 표기(신도리코 문의 등)는 <b>보류</b>, 빈칸은 <b>접수</b>로 들어가요. 원래 표기는 "이관" 꼬리표에 남아요.</p>' +
          '<button type="button" class="btn acc" id="sMig">📦 가져오기</button>') +
    '</section>' +

    '<section class="card set">' +
      '<h2>🛡️ 보안 규칙</h2><p id="sRv" class="muted">확인하는 중…</p>' +
      '<div class="row"><button type="button" class="btn sm" id="sRules">📋 규칙 복사</button>' +
        '<a class="btn sm" target="_blank" rel="noopener" href="https://console.firebase.google.com/project/' + esc(FB.projectId) + '/database/' + esc(FB.projectId) + '-default-rtdb/rules">Firebase 콘솔 규칙 탭 ↗</a></div>' +
    '</section>';

  /* 주소 복사 */
  $('main').querySelectorAll('[data-copy]').forEach(function (b) {
    b.onclick = function () { navigator.clipboard.writeText($(b.dataset.copy).textContent).then(function () { toast('복사했어요.'); }); };
  });
  $('qrBtn').onclick = printQR;

  /* 텔레그램 */
  $('sGasSave').onclick = function () {
    var v = $('sGas').value.trim();
    if (v && !/^https:\/\/script\.google\.com\/.+\/exec$/.test(v)) return toast('주소가 https://script.google.com/… /exec 모양이어야 해요.');
    FB.update('config', { gas: v, at: FB.now() }).then(function () { toast(v ? '저장했어요. 시험 알림을 보내 보세요.' : '알림을 껐어요.'); }, setErr);
  };
  /* 🔔 시험 알림: 받는 사람을 골라서 (저장된 받는 사람 목록의 이름 + 모두) */
  $('sGasTest').onclick = function () {
    var v = $('sGas').value.trim();
    if (!v) return toast('주소를 먼저 넣어 주세요.');
    var names = parseTg(c.tg).list.map(function (x) { return x.name; }).filter(Boolean);
    if (!names.length) names = c.names.slice();               // 아직 앱 목록이 없으면 처리자 이름(TG_CHAT 이름과 같아야 함)
    var md = openModal('<h3>🔔 시험 알림</h3><p class="muted">누구에게 보낼까요? 사람마다 1분에 한 번 보낼 수 있어요.</p>' +
      '<div class="chips">' + names.map(function (n) { return '<button type="button" class="chip" data-t="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') +
      '<button type="button" class="chip" data-t="">모두</button></div>');
    md.el.querySelectorAll('[data-t]').forEach(function (b) {
      b.onclick = function () {
        var to = b.dataset.t; md.close();
        notify(v, '', 'test', to).then(function () {
          toast((to || '모두') + '에게 보냈어요. 1~2초 뒤 텔레그램을 확인해 주세요. (받는 사람을 방금 바꿨다면 1분 뒤 반영돼요)', 6000);
        });
      };
    });
  };

  /* 📨 알림 받는 사람 — config/tg. 저장 전에 모양 검사, 처리자 이름과 안 맞으면 알려 줌 */
  function tgCheck() {
    var r = parseTg($('sTg').value), msg = [];
    if (r.bad.length) msg.push('<span class="err">⚠️ 모양이 틀린 줄: ' + esc(r.bad.join(' / ')) + ' (이름:숫자번호)</span>');
    var odd = r.list.filter(function (x) { return x.name && c.names.indexOf(x.name) < 0; }).map(function (x) { return x.name; });
    if (odd.length) msg.push('ℹ️ 처리자 이름에 없는 이름: ' + esc(odd.join(', ')) + ' — 이 사람은 "모두"로 보낼 때만 받아요.');
    if (r.list.length && c.names[0] && !r.list.some(function (x) { return x.name === c.names[0]; })) msg.push('ℹ️ "' + esc(c.names[0]) + '" 이름이 없으면 ✅ 완료·🔒 종결 알림이 아무에게도 안 가요.');
    if (!r.bad.length && r.list.length) msg.push('✅ ' + r.list.length + '명: ' + r.list.map(function (x) { return esc(x.name || '(이름 없음)'); }).join(', '));
    $('sTgChk').innerHTML = msg.join('<br>');
    return r;
  }
  $('sTg').oninput = tgCheck; tgCheck();
  $('sTgSave').onclick = function () {
    var r = tgCheck();
    if (r.bad.length) return toast('모양이 틀린 줄을 고쳐 주세요.');
    var v = r.list.map(function (x) { return (x.name ? x.name + ':' : '') + x.id; }).join(',');
    if (v.length > 600) return toast('너무 길어요.');
    var go = function () {
      FB.update('config', { tg: v, at: FB.now() }).then(function () {
        toast(v ? '저장했어요. 1분 뒤부터 이 목록으로 보내요. 🔔 시험 알림으로 확인해 보세요.' : '비웠어요. 다시 GAS 속성(TG_CHAT)으로 보내요.', 6000);
      }, function (e) { toast(/permission|validate/i.test(String(e.code || e.message)) ? '저장이 거절됐어요. 🛡️ 보안 규칙을 다시 게시해 주세요.' : '저장하지 못했어요: ' + errWhy(e), 6000); });
    };
    if (!v) ask('받는 사람을 비울까요?', '비우면 GAS 스크립트 속성 TG_CHAT으로 보내요.', { ok: '비우기' }).then(function (ok) { if (ok) go(); });
    else go();
  };
  /* 📡 번호 찾기: GAS 가 최근 24시간 안에 봇에 말 건 방을 알려 준다(JSONP) */
  $('sTgFind').onclick = function () {
    var gas = $('sGas').value.trim(), box = $('sTgFound');
    if (!gas) return toast('GAS 주소를 먼저 넣어 주세요.');
    box.innerHTML = '<p class="muted">찾는 중…</p>';
    var cb = 'tgcb' + Date.now(), s = document.createElement('script'), done = false;
    var fin = function () { try { delete window[cb]; } catch (e) { window[cb] = undefined; } if (s.parentNode) s.remove(); };
    window[cb] = function (d) {
      done = true; fin();
      if (!d || !d.ok) { box.innerHTML = '<p class="err">찾지 못했어요' + (d && d.err ? ' (' + esc(d.err) + ')' : '') + '. 10초 뒤 다시 눌러 주세요.</p>'; return; }
      if (!d.chats.length) { box.innerHTML = '<p class="muted">최근 24시간 안에 봇에게 말을 건 사람이 없어요. 봇에서 [시작] → 한마디 보낸 뒤 다시 눌러 주세요.</p>'; return; }
      var have = parseTg($('sTg').value).list.map(function (x) { return x.id; });
      box.innerHTML = '<div class="tg-found">' + d.chats.map(function (x) {
        var has = have.indexOf(x.id) >= 0;
        return '<div class="tg-row"><span><b>' + esc(x.name || '(이름 없음)') + '</b> <small class="muted">' + esc(x.id) + (x.type === 'private' ? '' : ' · 단톡방') + '</small></span>' +
          (has ? '<span class="tag">이미 있음</span>' : '<button type="button" class="btn sm" data-add="' + esc(x.id) + '">＋ 넣기</button>') + '</div>';
      }).join('') + '</div><p class="hint">넣은 뒤 이름을 처리자 이름(예: 기사님)으로 고치고 [받는 사람 저장]을 눌러 주세요.</p>';
      box.querySelectorAll('[data-add]').forEach(function (b) {
        b.onclick = function () {
          var t = $('sTg'); t.value = (t.value.trim() ? t.value.replace(/\s+$/, '') + '\n' : '') + '이름:' + b.dataset.add;
          tgCheck(); b.replaceWith(Object.assign(document.createElement('span'), { className: 'tag', textContent: '넣음' })); t.focus();
        };
      });
    };
    s.src = gas + (gas.indexOf('?') < 0 ? '?' : '&') + 'ev=chats&cb=' + cb;
    s.onerror = function () { if (!done) { fin(); box.innerHTML = '<p class="err">GAS에 닿지 않아요. 주소와 "새 버전" 배포를 확인해 주세요.</p>'; } };
    setTimeout(function () { if (!done) { fin(); box.innerHTML = '<p class="err">응답이 없어요. GAS를 새 코드로 "새 버전" 배포했는지 확인해 주세요.</p>'; } }, 15000);
    document.head.appendChild(s);
  };

  /* 장소: 장부에 실 목록이 있으면 그쪽이 원본이다 → 여기서는 보기만(두 곳에서 고치면 어긋난다) */
  FB.get('ldg/places').then(function (v) {
    var ps = v ? Object.keys(v).map(function (k) { return v[k]; }).filter(function (p) { return p && p.n; }) : [], c = $('sLocCard');
    if (!ps.length || !c) return;
    var same = locsText(ps) === S.cfg.locsRaw;
    c.innerHTML = '<h2>📍 장소 목록</h2>' + (same
      ? '<p class="muted">기기 장부의 <b>실·직책 목록</b>과 하나로 이어져 있어요. 장부에서 고치면 수리 요청 화면에도 바로 바뀌어요.</p>'
      : '<div class="note warn">기기 장부의 실 목록과 아직 달라요. 장부 → 👑 관리자 → ⚙️ 관리 → <b>실·직책 목록</b>에서 [장소 맞추기]를 한 번 눌러 주세요.</div>') +
      S.cfg.locGroups.map(function (g) { return '<p><b>' + esc(g.g) + '</b><br>' + esc(g.items.join(' · ')) + '</p>'; }).join('') +
      '<div class="row"><a class="btn main" href="' + esc(pageURL('ledger.html')) + '">📒 장부에서 고치기</a></div>';
  }, function (e) { console.warn('[장부]', e); });
  $('sLocsSave').onclick = function () {
    var v = $('sLocs').value.split('\n').map(function (s) { return s.trim().slice(0, 40); }).filter(Boolean);
    var seen = {}; v = v.filter(function (x) { if (x.charAt(0) !== '#' && seen[x]) return false; seen[x] = 1; return true; });
    var n = v.filter(function (x) { return x.charAt(0) !== '#'; }).length;
    if (!n) return toast('장소를 하나 이상 적어 주세요.');
    FB.update('config', { locs: v.join('\n'), at: FB.now() }).then(function () { toast('장소 ' + n + '곳을 저장했어요.'); }, setErr);
  };
  $('sLocsDef').onclick = function () { $('sLocs').value = DEF_LOCS; toast('기본값을 넣었어요. 저장을 눌러야 바뀌어요.'); };

  /* 기기 */
  var D = devs.map(function (d) { return { k: d.k, l: d.l, i: d.i, s: d.s.join(', ') }; });
  function drawDevs() {
    $('sDevs').innerHTML = D.map(function (d, i) {
      return '<div class="dev-ed" data-i="' + i + '">' +
        '<input class="de-i" maxlength="4" value="' + esc(d.i) + '" aria-label="아이콘">' +
        '<input class="de-l" maxlength="20" value="' + esc(d.l) + '" placeholder="기기 이름" aria-label="기기 이름">' +
        '<textarea class="de-s" rows="2" placeholder="증상, 증상, …" aria-label="증상">' + esc(d.s) + '</textarea>' +
        '<div class="de-b"><button type="button" class="btn sm" data-mv="-1" aria-label="위로">▲</button><button type="button" class="btn sm" data-mv="1" aria-label="아래로">▼</button><button type="button" class="btn sm danger" data-rm aria-label="지우기">✕</button></div>' +
      '</div>';
    }).join('');
    $('sDevs').querySelectorAll('.dev-ed').forEach(function (row) {
      var i = +row.dataset.i;
      row.querySelector('.de-i').oninput = function () { D[i].i = this.value; };
      row.querySelector('.de-l').oninput = function () { D[i].l = this.value; };
      row.querySelector('.de-s').oninput = function () { D[i].s = this.value; };
      row.querySelectorAll('[data-mv]').forEach(function (b) {
        b.onclick = function () { var j = i + (+b.dataset.mv); if (j < 0 || j >= D.length) return; var t = D[i]; D[i] = D[j]; D[j] = t; drawDevs(); };
      });
      row.querySelector('[data-rm]').onclick = function () { D.splice(i, 1); drawDevs(); };
    });
  }
  drawDevs();
  $('sDevAdd').onclick = function () { D.push({ k: 'd' + Date.now().toString(36), l: '', i: '🔧', s: '' }); drawDevs(); };
  $('sDevDef').onclick = function () {
    D = Object.keys(DEF_DEVS).map(function (k) { var d = DEF_DEVS[k]; return { k: k, l: d.l, i: d.i, s: d.s.split('|').join(', ') }; });
    drawDevs(); toast('기본값을 넣었어요. 저장을 눌러야 바뀌어요.');
  };
  $('sDevSave').onclick = function () {
    var out = {}, bad = '';
    D.forEach(function (d, i) {
      var l = String(d.l || '').trim().slice(0, 20);
      if (!l) { bad = (i + 1) + '번째 기기 이름이 비었어요.'; return; }
      var s = String(d.s || '').split(/[,\n|]/).map(function (x) { return x.trim().slice(0, 40); }).filter(Boolean).join('|').slice(0, 600);
      out[d.k] = { l: l, i: (String(d.i || '').trim() || '🔧').slice(0, 8), o: i + 1, s: s };
    });
    if (bad) return toast(bad);
    if (!Object.keys(out).length) return toast('기기를 하나 이상 남겨 주세요.');
    FB.set('config/devs', out).then(function () { FB.update('config', { at: FB.now() }); toast('기기 ' + Object.keys(out).length + '개를 저장했어요.'); }, setErr);
  };

  /* 그 밖 */
  $('sEtcSave').onclick = function () {
    var names = $('sNames').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var auto = Math.max(0, Math.min(30, parseInt($('sAuto').value, 10) || 0));
    if (!names.length) return toast('처리자 이름을 하나 이상 적어 주세요.');
    FB.update('config', { names: names.join(',').slice(0, 200), auto: auto, school: $('sSchool').value.trim().slice(0, 40), at: FB.now() })
      .then(function () { toast('저장했어요.'); if (names.indexOf(S.me) < 0) toast('지금 이름(' + S.me + ')이 목록에 없어요. 다음 로그인 때 다시 골라 주세요.', 5000); }, setErr);
  };

  /* PIN */
  $('sPinSave').onclick = function () {
    var p = $('sPin').value.trim(), p2 = $('sPin2').value.trim();
    if (p.length < 6) return toast('PIN은 6자 이상이에요.');
    if (p !== p2) return toast('두 PIN이 달라요.');
    ask('처리자 PIN을 바꿀까요?', '처리자 PIN으로 들어온 기기(기사님 휴대폰)는 로그아웃돼요. 관리자인 이 기기는 그대로예요.', { ok: '바꾸기', danger: true }).then(function (ok) {
      if (!ok) return;
      FB.set('secret/pin', p).then(function () { $('sPin').value = ''; $('sPin2').value = ''; toast('처리자 PIN을 바꿨어요. 기사님께 새 PIN을 알려 주세요.', 5000); },
        function (e) { toast(/permission/i.test(String(e.code || e.message)) ? '관리자 PIN과 같으면 안 돼요.' : '저장하지 못했어요: ' + errWhy(e), 5000); });
    });
  };
  $('sApinSave').onclick = function () {
    var p = $('sApin').value.trim(), p2 = $('sApin2').value.trim();
    if (p.length < 6) return toast('PIN은 6자 이상이에요.');
    if (p !== p2) return toast('두 PIN이 달라요.');
    ask('관리자 PIN을 바꿀까요?', '다른 관리자 기기는 로그아웃돼요. 이 기기는 새 PIN으로 그대로 있어요.', { ok: '바꾸기', danger: true }).then(function (ok) {
      if (!ok) return;
      var up = {}; up['secret/apin'] = p; up['hosts/' + FB.uid] = p;
      FB.update('', up).then(function () { $('sApin').value = ''; $('sApin2').value = ''; toast('관리자 PIN을 바꿨어요. 잊지 않게 적어 두세요.', 5000); },
        function (e) { toast(/permission/i.test(String(e.code || e.message)) ? '처리자 PIN과 같으면 안 돼요.' : '저장하지 못했어요: ' + errWhy(e), 5000); });
    });
  };

  /* 이관 */
  var mg = $('sMig'); if (mg) mg.onclick = migrate;

  /* 규칙 */
  FB.get('_rv/' + RULES_VER).then(function () { $('sRv').innerHTML = '✅ 최신 규칙이 게시돼 있어요 (' + RULES_VER + ').'; },
    function () { $('sRv').innerHTML = '⚠️ 게시된 규칙이 이 앱 버전(' + RULES_VER + ')과 달라요. [규칙 복사] → 콘솔 규칙 탭에 붙여 넣고 <b>게시</b>해 주세요.'; });
  $('sRules').onclick = function () {
    fetch('database.rules.json', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
      return navigator.clipboard.writeText(t);
    }).then(function () { toast('복사했어요. 콘솔 규칙 탭에 붙여 넣고 게시를 눌러 주세요.'); }, function () { toast('복사하지 못했어요. 저장소의 database.rules.json을 열어 복사해 주세요.'); });
  };
}
function setErr(e) { console.error(e); toast('저장하지 못했어요: ' + errWhy(e), 5000); }

/* ── 📦 기존 구글설문 가져오기 (한 번) ──
   data/legacy.json(tools/make-legacy.py 로 만든 것)의 번호 1~N 을 그대로 쓰고,
   그 전에 들어온 새 요청이 있으면 번호를 N 만큼 뒤로 민다(번호가 겹치지 않게). seq 도 N 만큼 올린다. */
function migrate() {
  if (S.cfg.migAt) return toast('이미 가져왔어요.');
  fetch('data/legacy.json', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('파일 없음'); return r.json(); }).then(function (data) {
    var items = data.items || [], N = items.length;
    var cnt = {}; items.forEach(function (x) { cnt[x.req.st] = (cnt[x.req.st] || 0) + 1; });
    var mine = arr().filter(function (q) { return !q.mig; });
    return ask('📦 ' + N + '건을 가져올까요?',
      esc(data.from || '') + '<br>종결 ' + (cnt.closed || 0) + ' · 처리중 ' + (cnt.prog || 0) + ' · 보류 ' + (cnt.hold || 0) + ' · <b>접수(미처리) ' + (cnt['new'] || 0) + '</b>' +
      (mine.length ? '<br><br>⚠️ 이미 들어온 새 요청 ' + mine.length + '건은 번호가 ' + N + '씩 뒤로 밀려요(#1 → #' + (1 + N) + ').' : ''),
      { ok: '가져오기' }).then(function (ok) {
        if (!ok) return;
        var up = {};
        items.forEach(function (x) {
          var id = 'mig' + ('00' + x.req.no).slice(-3);
          up['reqs/' + id] = x.req;
          x.log.forEach(function (l, i) { up['logs/' + id + '/l' + i] = l; });
        });
        mine.forEach(function (q) { up['reqs/' + q.id + '/no'] = q.no + N; });
        up['config/migAt'] = FB.now();
        return FB.update('', up).then(function () {
          return FB.tx('seq', function (n) { return (n || 0) + N; });
        }).then(function () { toast('가져왔어요! 미처리 ' + (cnt['new'] || 0) + '건이 📥 처리 대기에 있어요.', 5000); S.tab = 'board'; S.filter = 'open'; render(); });
      });
  }).catch(function (e) { console.error(e); toast('가져오지 못했어요: ' + errWhy(e), 5000); });
}

/* ── 🖨️ 교실 문에 붙일 QR (장소마다 ?loc= 주소) ── */
function printQR() {
  var go = function () {
    var cards = S.cfg.locs.map(function (l) {
      var url = pageURL('index.html', { loc: l });
      var qr = window.qrcode(0, 'M'); qr.addData(unescape(encodeURIComponent(url))); qr.make();
      return '<div class="qc"><div class="qc-t">🔧 고장 나면 찍어 주세요</div>' + qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) +
        '<div class="qc-l">' + esc(l) + '</div><div class="qc-s">기기 수리 요청' + (S.cfg.school ? ' · ' + esc(S.cfg.school) : '') + '</div></div>';
    }).join('');
    var w = window.open('', '_blank');
    if (!w) return toast('팝업이 막혔어요. 팝업을 허용해 주세요.');
    w.document.write('<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>교실 QR</title>' +
      '<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">' +
      '<style>body{font-family:Pretendard,sans-serif;margin:0;padding:10mm}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm}' +
      '.qc{border:2px dashed #9aa3b5;border-radius:12px;padding:5mm;text-align:center;break-inside:avoid}.qc svg{width:38mm;height:38mm}' +
      '.qc-t{font-weight:900;font-size:13pt;margin-bottom:2mm}.qc-l{font-weight:900;font-size:16pt;margin-top:2mm}.qc-s{font-size:9pt;color:#6b7385}' +
      '.bar{margin-bottom:6mm}@media print{.bar{display:none}}</style></head><body>' +
      '<div class="bar"><button onclick="print()" style="font-size:16px;padding:10px 18px">🖨️ 인쇄</button> 장소마다 QR이 달라요 — 찍으면 장소가 미리 골라져 있어요.</div>' +
      '<div class="g">' + cards + '</div></body></html>');
    w.document.close();
  };
  if (window.qrcode) return go();
  var s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';
  s.onload = go; s.onerror = function () { toast('QR 도구를 불러오지 못했어요. 인터넷을 확인해 주세요.'); };
  document.head.appendChild(s);
}
