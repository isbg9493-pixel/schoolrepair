/**
 * 선생님 화면 (index.html)
 *
 *  ✍️ 요청하기: 장소 → 기기 → 증상(여러 개, 고르면 💡 해 볼 것 표시) → 자세히·사진(선택) → 급함 → 이름 → 보내기
 *     - 같은 장소·같은 기기에 열린 요청이 있으면 '이미 접수된 건' 안내(그래도 보낼 수는 있음)
 *     - 주소 ?loc=5학년%201반 이면 장소를 미리 골라 둔다(교실 문에 붙이는 QR용). 장부에서 올 때는 &dev=pc&did=기기번호 도 붙는다
 *     - 장소와 기기를 고르면 장부(ldg/devs)에 있는 그 실의 기기를 보여 주고 고르게 한다(선택). 고르면 reqs.did 로 붙어 장부의 수리 기록에 쌓인다
 *  탭 줄은 common.js tabsHtml — 🏠 내 교실·💼 노트북은 ledger.html 로 넘어간다(선생님에게는 한 앱)
 *  📋 내 신청: 수리 요청 + 노트북 신청(ldg/ureqs) + 확인 대기 중인 기기 정보(ldg/subs)를 한곳에. 🚚 진행 중 + 🗂️ 지난 기록(종결·반려·취소, 10건씩 더 보기). 이 기기에서 낸 요청(uid). 완료된 건은 [해결됐어요] / [아직 안 돼요(재요청)], 접수 상태면 [취소]
 *     - 기기를 바꿨거나 기록이 지워져 uid 가 바뀌면 '같은 이름으로 낸 요청'을 보기 전용으로 보여 준다
 *  (🏫 전체 현황 탭은 2026-12-29 선생님 화면에서 뺐다. 같은 고장을 또 내지 않게 하는 일은 요청하기의 '이미 접수된 건' 안내가 맡는다.
 *   renderAll·drawAll 은 탭을 다시 살릴 때를 위해 남겨 두었고, 지금은 부르는 곳이 없다)
 *
 * 저장 순서(한 번의 update): reqs/{id} + logs/{id}/{키} + photos/{id}/{키}…  ← 규칙이 '새 요청 주인'을 newData 로 확인
 * 접수번호는 그 전에 seq 트랜잭션으로 받는다(실패하면 번호만 하나 건너뜀).
 */
'use strict';

var T = {
  cfg: cfgOf(null), cfgRaw: null,
  reqs: {},                 // id → 요청 (최근 300개)
  ureqs: {}, subs: {},      // 장부 쪽 내 신청(노트북·토너)과 내가 낸 기기 정보. 못 읽으면 빈 채로 둔다
  tab: new URLSearchParams(location.search).get('tab') === 'mine' ? 'mine' : 'write',
  name: store('rp_name') || (store('lg_me') || {}).name || '',
  F: null,                  // 요청 폼 상태
  devs: null,               // 장부 기기(ldg/devs) — 장소를 고르면 한 번만 받는다. null 아직, {} 없음·못 읽음
  sending: false
};

function newForm() {
  var u = new URLSearchParams(location.search), first = !T.used;
  /* dev·did 는 처음 한 번만 쓴다('하나 더 요청하기'에서 같은 기기가 또 골라져 있으면 헷갈린다) */
  return { loc: u.get('loc') || '', locFree: false, locD: '', dev: first && u.get('dev') || '', did: first && u.get('did') || '', dk: false, pickAll: false,
    syms: [], txt: '', urg: false, photos: [], busy: 0 };
}

/* ── 장부에서 기기 고르기(선택) ── */
function needDevs() {
  if (T.devs || T.devsWait) return;
  T.devsWait = true;
  FB.get('ldg/devs').then(function (v) { T.devs = v || {}; }, function (e) { console.warn('[장부]', e); T.devs = {}; })   // 못 읽으면 고르기 없이 예전처럼
    .then(function () { if (T.tab === 'write' && $('pickBox')) { drawPick(); dupCheck(); drawSum(); } });
}
/** 고른 장소·종류에 맞는 장부 기기 → [{id, a(굵은 글), b(작은 글)}]. 불용 완료는 뺀다 */
function pickList() {
  var F = T.F, k = locKey(F.loc); if (!T.devs || !k || !F.dev) return [];
  var seen = {}, out = Object.keys(T.devs).filter(function (id) {
    var d = T.devs[id]; return d && d.loc && d.st !== 'gone' && (TYPES[d.t] || TYPES.etc).rep === F.dev && locKey(d.loc) === k;
  }).map(function (id) {
    var d = T.devs[id], m = [d.mk, d.md].filter(Boolean).join(' '), t = (TYPES[d.t] || TYPES.etc).l;
    var a = d.seat || (d.no ? t + ' ' + d.no + '번' : '') || m || t, b = a === m ? '' : m;
    return { id: id, a: a, b: b, sn: d.sn ? String(d.sn).slice(-4) : '' };
  }).sort(function (x, y) { return natCmp(x.a, y.a) || natCmp(x.b, y.b) || natCmp(x.id, y.id); });
  var cnt = {}; out.forEach(function (o) { var w = o.a + '|' + o.b; cnt[w] = (cnt[w] || 0) + 1; });
  out.forEach(function (o) {   // 똑같아 보이는 기기는 시리얼 끝자리, 그것도 없으면 차례 번호로 가른다
    var w = o.a + '|' + o.b; if (cnt[w] < 2) return;
    seen[w] = (seen[w] || 0) + 1; o.b = [o.b, o.sn ? 'S/N …' + o.sn : '(' + seen[w] + ')'].filter(Boolean).join(' ');
  });
  return out;
}
function picked() { var F = T.F; return F.did ? pickList().filter(function (o) { return o.id === F.did; })[0] || null : null; }
function drawPick() {
  var box = $('pickBox'), F = T.F; if (!box) return;
  var L = pickList(), MAX = 12;
  if (T.devs && F.did && !picked()) F.did = '';              // 장소·종류가 바뀌었거나 장부에서 없어진 기기
  if (!L.length) { box.innerHTML = ''; return; }
  if (L.length === 1 && !F.did && !F.dk) F.did = L[0].id;    // 한 대뿐이면 미리 골라 둔다(아니면 바꿀 수 있다)
  var idx = L.map(function (o) { return o.id; }).indexOf(F.did), all = F.pickAll || L.length <= MAX + 2 || idx >= MAX;
  box.innerHTML = '<div class="pick"><div class="pick-h">이 중에 어떤 기기인가요? <small>선택 · 몰라도 괜찮아요</small></div><div class="chips">' +
    (all ? L : L.slice(0, MAX)).map(function (o) {
      var on = o.id === F.did;
      return '<button type="button" class="chip pk' + (on ? ' on' : '') + '" data-pk="' + esc(o.id) + '" aria-pressed="' + on + '">' + esc(o.a) + (o.b ? '<small>' + esc(o.b) + '</small>' : '') + '</button>';
    }).join('') +
    (all ? '' : '<button type="button" class="chip add" data-pkall>나머지 ' + (L.length - MAX) + '대 더 보기</button>') +
    '<button type="button" class="chip add' + (F.did ? '' : ' on') + '" data-pk="" aria-pressed="' + !F.did + '">🤷 잘 모르겠어요 · 여기 없어요</button></div></div>';
  box.querySelectorAll('[data-pk]').forEach(function (b) { b.onclick = function () { F.did = b.dataset.pk; F.dk = !F.did; drawPick(); dupCheck(); drawSum(); }; });
  var m = box.querySelector('[data-pkall]'); if (m) m.onclick = function () { F.pickAll = true; drawPick(); };
}
/** 요청에 남길 자세한 위치: 선생님이 적은 것 + 고른 기기. 기사님 화면·텔레그램에 그대로 나온다(60자) */
function locDOut() {
  var p = picked(), me = T.F.locD.trim(), dv = p ? [p.a, p.b].filter(Boolean).join(' · ') : '';
  if (!dv) return me.slice(0, 60);
  if (!me) return dv.slice(0, 60);
  return (me.slice(0, Math.max(20, 57 - dv.length)) + ' · ' + dv).slice(0, 60);
}

/* ── 적던 요청 지키기: 다른 탭(내 교실·노트북)은 다른 파일이라 넘어가면 적던 글이 사라진다 → 이 창에만 잠깐 담아 둔다(30분) ── */
function dirty() { var F = T.F; return F && !T.sending && (F.dev || F.syms.length || F.txt.trim() || F.locD.trim() || F.photos.length); }
window.addEventListener('pagehide', function () {
  try {
    if (T.tab === 'write' && $('fTxt')) keepTyping();
    if (!dirty()) { sessionStorage.removeItem('rp_draft'); return; }
    var F = Object.assign({}, T.F, { busy: 0, t: Date.now() });
    try { sessionStorage.setItem('rp_draft', JSON.stringify(F)); } catch (e) { F.photos = []; sessionStorage.setItem('rp_draft', JSON.stringify(F)); }   // 사진이 커서 안 들어가면 글만
  } catch (e) {}
});
function draftForm() {
  try {
    var s = sessionStorage.getItem('rp_draft'); sessionStorage.removeItem('rp_draft');
    if (!s || new URLSearchParams(location.search).get('did')) return null;
    var F = JSON.parse(s), q = new URLSearchParams(location.search).get('loc'); if (Date.now() - F.t > 1800000 || (q && q !== F.loc)) return null;   // 다른 교실 QR 로 들어왔으면 새로 적는다
    return Object.assign(newForm(), F);
  } catch (e) { return null; }
}

fbReady.then(function (FB) {
  T.F = draftForm() || newForm();
  FB.on('config', function (c) {
    T.cfgRaw = c; T.cfg = cfgOf(c);
    if (T.tab === 'write' && !T.sending) renderWrite(); else render();
  });
  FB.onLast('reqs', 300, function (v) { T.reqs = v || {}; render(true); }, function () {
    $('main').innerHTML = '<div class="empty"><b>🔒</b>요청 목록을 읽을 수 없어요. 담당 선생님께 보안 규칙 게시를 부탁해 주세요.</div>';
  });
  /* 장부 쪽 신청은 없어도 수리 요청은 돌아가야 한다 → 오류는 조용히 넘긴다 */
  [['ureqs', 'ldg/ureqs'], ['subs', 'ldg/subs']].forEach(function (x) { FB.on(x[1], function (v) { T[x[0]] = v || {}; render(true); }, function (e) { console.warn('[장부]', e); }); });
  showName();
  render();
}, fbFail);

/* ── 이름 ── */
function showName() { $('who').textContent = T.name ? T.name + ' 선생님' : '선생님 이름을 알려 주세요'; }
$('btnName').onclick = function () {
  ask('이름 바꾸기', '요청에 적힐 이름이에요. 이 기기에 기억해 둘게요.', { input: '예: 홍길동', value: T.name, need: true, max: 20, ok: '저장' }).then(function (v) {
    if (!v) return;
    T.name = v.slice(0, 20); saveName(T.name); showName();
    var n = $('fName'); if (n) n.value = T.name;
    render(true);
  });
};

/* ── 탭 ── */
function drawTabs(nDone) {
  var nSign = myUreqs().filter(function (r) { return r.st === 'ok'; }).length, h = tabsHtml('index.html', T.tab === 'mine' ? 'reqs' : 'write', { reqs: nDone, nb: nSign }), box = $('tabsIn');
  if (box._h === h) return; box._h = h; box.innerHTML = h;
  box.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { if (T.tab === 'write' && $('fTxt')) keepTyping(); T.tab = b.dataset.tab; render(); window.scrollTo({ top: 0 }); }; });
}
function mineOf(o) { var u = window.FB ? FB.uid : ''; return Object.keys(o).map(function (k) { var r = o[k] || {}; r.id = k; return r; }).filter(function (r) { return r.by === u; }).sort(function (a, b) { return b.at - a.at; }); }
function myUreqs() { return mineOf(T.ureqs); }

function myList() {
  var uid = window.FB ? FB.uid : '';
  return Object.keys(T.reqs).map(function (id) { var q = T.reqs[id]; q.id = id; return q; })
    .filter(function (q) { return q.by === uid; })
    .sort(function (a, b) { return b.at - a.at; });
}
function openList() {
  return Object.keys(T.reqs).map(function (id) { var q = T.reqs[id]; q.id = id; return q; })
    .filter(function (q) { return isOpen(q.st); });
}

/** soft=true: 목록 갱신 때. 요청하기 화면은 다시 그리지 않고 중복 안내만 고친다(적던 글이 지워지지 않게) */
function render(soft) {
  var mine = myList(), waiting = mine.filter(function (q) { return viewSt(q, T.cfg) === 'done'; }).length;
  drawTabs(waiting);
  if (!window.FB) return;
  if (T.tab === 'write') { if (soft && $('fLoc')) { dupCheck(); return; } if (!T.sending) renderWrite(); }
  else if (T.tab === 'mine') renderMine(mine);
  else { T.tab = 'write'; render(); }   // 전체 현황 탭은 뺐다 → 모르는 탭이면 요청하기로
}

/* ────────────────────────────── ✍️ 요청하기 ────────────────────────────── */
function renderWrite() {
  var F = T.F, cfg = T.cfg;
  if (F.loc && !F.locFree && cfg.locs.indexOf(F.loc) < 0) {   // 예전에 인쇄한 QR: 띄어쓰기·괄호만 다르면 지금 이름으로
    var near = cfg.locs.filter(function (l) { return locKey(l) === locKey(F.loc); }); if (near.length === 1) F.loc = near[0];
  }
  if (F.dev && !cfg.devs.some(function (d) { return d.k === F.dev; })) F.dev = '';
  if (F.loc) needDevs();
  var inList = cfg.locs.indexOf(F.loc) >= 0;
  if (F.loc && !inList) F.locFree = true;
  var dev = F.dev ? devOf(cfg, F.dev) : null;
  var syms = dev && dev.s ? dev.s : [];
  $('main').innerHTML =
    '<div class="w-grid"><div class="w-main">' +
    '<section class="card fld" id="fLoc">' +
      '<div class="lbl"><em>1</em> 어디에서 고장 났나요?</div>' +
      cfg.locGroups.map(function (g) {
        var ico = g.g === '학급' ? '🏫' : g.g === '특별실' ? '🔬' : g.g === '일반실' ? '🏢' : '📍';
        return '<div class="loc-g"><div class="loc-h">' + ico + ' ' + esc(g.g) + '</div><div class="chips">' + g.items.map(function (l) {
          return '<button type="button" class="chip' + (F.loc === l && !F.locFree ? ' on' : '') + '" data-loc="' + esc(l) + '">' + esc(l) + '</button>';
        }).join('') + '</div></div>';
      }).join('') +
      '<div class="chips"><button type="button" class="chip add' + (F.locFree ? ' on' : '') + '" data-loc="__free">✏️ 목록에 없어요 · 직접 적기</button></div>' +
      (F.locFree ? '<input id="fLocFree" maxlength="40" placeholder="장소 이름 (예: 2층 복도, 운동장 방송함)" value="' + esc(F.loc) + '">' : '') +
      '<input id="fLocD" maxlength="60" placeholder="자세한 위치 (선택) — 예: 교사용 책상 왼쪽 모니터" value="' + esc(F.locD) + '">' +
    '</section>' +
    '<section class="card fld">' +
      '<div class="lbl"><em>2</em> 어떤 기기인가요?</div>' +
      '<div class="dev-grid">' + cfg.devs.map(function (d) {
        return '<button type="button" class="dev' + (F.dev === d.k ? ' on' : '') + '" data-dev="' + esc(d.k) + '"><span>' + esc(d.i) + '</span>' + esc(d.l) + '</button>';
      }).join('') + '</div>' +
      '<div id="pickBox"></div>' +
      '<div id="dupBox"></div>' +
    '</section>' +
    '<section class="card fld' + (dev ? '' : ' dim') + '">' +
      '<div class="lbl"><em>3</em> 어떤 증상인가요? <small>여러 개 골라도 돼요</small></div>' +
      (dev ? '<div class="chips">' + syms.map(function (s) {
        return '<button type="button" class="chip' + (F.syms.indexOf(s) >= 0 ? ' on' : '') + '" data-sym="' + esc(s) + '">' + esc(s) + '</button>';
      }).join('') + '</div><div id="tipBox"></div>' : '<p class="hint">먼저 기기를 골라 주세요.</p>') +
      '<textarea id="fTxt" rows="3" maxlength="1000" placeholder="더 자세히 (선택) — 언제부터, 어떻게 하면 그런지, 화면에 뜬 글 등">' + esc(F.txt) + '</textarea>' +
    '</section>' +
    '</div><aside class="w-side">' +
    '<section class="card w-sum" id="wSum"></section>' +
    '<section class="card fld">' +
      '<div class="lbl"><em>4</em> 사진 <small>선택 · 최대 3장 · 화면에 뜬 오류도 좋아요</small></div>' +
      '<div class="ph-row" id="phRow"></div>' +
      '<input type="file" id="fFile" accept="image/*" multiple hidden>' +
    '</section>' +
    '<section class="card fld">' +
      '<div class="lbl"><em>5</em> 얼마나 급한가요?</div>' +
      '<div class="seg"><button type="button" data-urg="0" class="' + (F.urg ? '' : 'on') + '">🙂 보통</button>' +
      '<button type="button" data-urg="1" class="' + (F.urg ? 'on hot' : '') + '">🚨 수업에 지장 있어요</button></div>' +
    '</section>' +
    '<section class="card fld">' +
      '<div class="lbl"><em>6</em> 요청하는 분</div>' +
      '<input id="fName" maxlength="20" placeholder="이름 (예: 홍길동)" value="' + esc(T.name) + '">' +
      '<p class="hint">이 기기에 기억해 두고, 진행 상황은 <b>📋 내 신청</b>에서 볼 수 있어요.</p>' +
    '</section>' +
    '<button type="button" class="btn acc big wide" id="fSend">🔧 수리 요청 보내기</button>' +
    '</aside></div>';
  bindWrite();
  drawPick();
  drawPhotos();
  dupCheck();
  drawTips();
  drawSum();
}

/** 오른쪽(PC)·위(휴대폰은 숨김) 요청 요약 — 고를 때마다 바뀐다 */
function drawSum() {
  var box = $('wSum'), F = T.F; if (!box) return;
  var d = F.dev ? devOf(T.cfg, F.dev) : null, p = picked();
  var row = function (k, v, ok) { return '<div class="sum-r' + (ok ? ' ok' : '') + '"><span>' + k + '</span><b>' + v + '</b></div>'; };
  box.innerHTML = '<div class="lbl">📋 요청 내용</div>' +
    row('장소', F.loc ? esc(F.loc) + (F.locD ? ' <small>' + esc(F.locD) + '</small>' : '') : '<i>골라 주세요</i>', !!F.loc) +
    row('기기', d ? esc(d.i + ' ' + d.l) + (p ? ' <small>' + esc([p.a, p.b].filter(Boolean).join(' · ')) + '</small>' : '') : '<i>골라 주세요</i>', !!d) +
    row('증상', F.syms.length ? esc(F.syms.join(' · ')) : (F.txt.trim() ? '자세히 참고' : '<i>골라 주세요</i>'), !!(F.syms.length || F.txt.trim())) +
    row('사진', F.photos.length ? F.photos.length + '장' : '없음', true) +
    row('급함', F.urg ? '🚨 수업에 지장' : '보통', true);
}

/** 💡 증상에 맞는 '먼저 해 볼 것' — 증상을 고를 때마다 바뀐다 */
function drawTips() {
  var box = $('tipBox'), F = T.F; if (!box) return;
  if (!F.dev) { box.innerHTML = ''; return; }
  box.innerHTML = tipHtml(tipsFor(F.dev, F.syms), '💡 보내기 전에 해 볼 수 있어요', '해 봐서 해결되면 안 보내셔도 돼요.');
}
function tipHtml(list, title, foot) {
  return '<div class="tips"><b>' + title + '</b><ol>' + list.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol>' +
    (foot ? '<small>' + foot + '</small>' : '') + '</div>';
}

function bindWrite() {
  var F = T.F, M = $('main');
  M.querySelectorAll('[data-loc]').forEach(function (b) {
    b.onclick = function () {
      keepTyping();
      if (b.dataset.loc === '__free') { F.locFree = true; F.loc = ''; renderWrite(); var i = $('fLocFree'); if (i) i.focus(); return; }
      if (F.loc !== b.dataset.loc) { F.did = ''; F.dk = F.pickAll = false; }
      F.locFree = false; F.loc = b.dataset.loc; renderWrite();
    };
  });
  M.querySelectorAll('[data-dev]').forEach(function (b) {
    b.onclick = function () { keepTyping(); if (F.dev !== b.dataset.dev) { F.syms = []; F.did = ''; F.dk = F.pickAll = false; } F.dev = b.dataset.dev; renderWrite(); };
  });
  M.querySelectorAll('[data-sym]').forEach(function (b) {
    b.onclick = function () {
      var s = b.dataset.sym, i = F.syms.indexOf(s);
      if (i >= 0) F.syms.splice(i, 1); else F.syms.push(s);
      b.classList.toggle('on', i < 0);
      drawTips(); drawSum();
    };
  });
  M.querySelectorAll('[data-urg]').forEach(function (b) {
    b.onclick = function () {
      F.urg = b.dataset.urg === '1';
      M.querySelectorAll('[data-urg]').forEach(function (x) { var on = (x.dataset.urg === '1') === F.urg; x.classList.toggle('on', on); x.classList.toggle('hot', on && F.urg); });
      drawSum();
    };
  });
  var lf = $('fLocFree'); if (lf) lf.oninput = function () { F.loc = lf.value.trim(); if (F.loc) needDevs(); drawPick(); dupCheck(); drawSum(); };
  $('fLocD').oninput = function () { F.locD = this.value; drawSum(); };
  $('fTxt').oninput = function () { F.txt = this.value; drawSum(); };
  $('fName').oninput = function () { T.name = this.value.trim().slice(0, 20); store('rp_name', T.name); showName(); };
  $('fFile').onchange = function () { addFiles(this.files); this.value = ''; };
  $('fSend').onclick = send;
}
/** 다시 그리기 전에 글 칸 값을 붙잡아 둔다 */
function keepTyping() {
  var F = T.F;
  if ($('fLocD')) F.locD = $('fLocD').value;
  if ($('fTxt')) F.txt = $('fTxt').value;
  if ($('fLocFree')) F.loc = $('fLocFree').value.trim();
}

/* ── 사진 ── */
function drawPhotos() {
  var F = T.F, row = $('phRow'); if (!row) return;
  row.innerHTML = F.photos.map(function (d, i) {
    return '<div class="ph"><img src="' + d + '" alt="첨부 사진 ' + (i + 1) + '"><button type="button" class="del" data-del="' + i + '" aria-label="사진 빼기">✕</button></div>';
  }).join('') +
  (F.busy ? '<div class="ph ph-busy">줄이는 중…</div>' : '') +
  (F.photos.length + F.busy < 3 ? '<label class="ph-add" for="fFile"><b>📷</b>사진 넣기</label>' : '');
  row.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { F.photos.splice(+b.dataset.del, 1); drawPhotos(); }; });
  drawSum();
  row.querySelectorAll('img').forEach(function (im) { im.onclick = function () { zoom(im.src); }; });
}
function addFiles(files) {
  var F = T.F, list = Array.prototype.slice.call(files || []).filter(function (f) { return /^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name); });
  var room = 3 - F.photos.length - F.busy;
  if (list.length > room) toast('사진은 3장까지예요. 앞의 ' + Math.max(room, 0) + '장만 넣을게요.');
  list.slice(0, Math.max(room, 0)).forEach(function (f) {
    F.busy++; drawPhotos();
    shrinkPhoto(f).then(function (d) {
      F.busy--;
      if (d) F.photos.push(d); else toast('사진 한 장을 열지 못했어요. 다른 사진으로 해 주세요.');
      drawPhotos();
    });
  });
}
function zoom(src) {
  var z = document.createElement('div'); z.className = 'zoom';
  z.innerHTML = '<img alt="크게 보기" src="' + src + '">';
  z.onclick = function () { z.remove(); };
  document.body.appendChild(z);
}

/* ── 같은 고장 안내 ── */
function dupCheck() {
  var box = $('dupBox'), F = T.F; if (!box) return;
  if (!F.loc || !F.dev) { box.innerHTML = ''; return; }
  var same = openList().filter(function (q) { return locKey(q.loc) === locKey(F.loc) && q.dev === F.dev && !(F.did && q.did && q.did !== F.did); })   // 서로 다른 기기로 고른 요청은 같은 고장이 아니다
    .sort(function (a, b) { return a.at - b.at; });
  box.innerHTML = same.length
    ? '<div class="note warn">⚠️ <b>' + esc(F.loc) + '</b>의 이 기기는 이미 접수된 요청이 있어요. 같은 고장이면 따로 안 내셔도 돼요.' +
      '<div class="list dup-list">' + same.map(function (q) {
        return '<div class="dup">' + stPill(q.st) + ' <b>#' + q.no + '</b> ' + reqLine(q, T.cfg) + ' <small>(' + esc(q.name) + ', ' + ago(q.at, FB.now()) + ')</small></div>';
      }).join('') + '</div></div>'
    : '';
}

/* ── 보내기 ── */
function send() {
  keepTyping();
  var F = T.F, cfg = T.cfg;
  var name = ($('fName').value || '').trim().slice(0, 20);
  var miss = !F.loc ? '장소를 골라 주세요.' : !F.dev ? '기기를 골라 주세요.' : (!F.syms.length && !F.txt.trim()) ? '증상을 고르거나 자세히 적어 주세요.' : !name ? '요청하는 분 이름을 적어 주세요.' : F.busy ? '사진을 줄이는 중이에요. 잠시만요.' : '';
  if (miss) { toast(miss); var b = $('fSend'); b.classList.add('shake'); setTimeout(function () { b.classList.remove('shake'); }, 500); return; }
  T.name = name; saveName(name); showName();
  var dev = devOf(cfg, F.dev);
  var sym = F.syms.length ? F.syms.join(' · ') : '기타 (자세히 참고)';
  ask('이렇게 보낼까요?',
    '📍 <b>' + esc(F.loc) + '</b>' + (locDOut() ? ' (' + esc(locDOut()) + ')' : '') + '<br>' +
    esc(dev.i) + ' ' + esc(dev.l) + ' · ' + esc(sym) + '<br>' +
    (F.txt.trim() ? '📝 ' + esc(F.txt.trim()).slice(0, 200) + '<br>' : '') +
    (F.photos.length ? '📷 사진 ' + F.photos.length + '장<br>' : '') +
    (F.urg ? '🚨 <b>수업에 지장 있음</b><br>' : '') + '🙋 ' + esc(name) + ' 선생님',
    { ok: '보내기' }).then(function (ok) { if (ok) doSend(name, sym); });
}

function doSend(name, sym) {
  var F = T.F, btn = $('fSend');
  T.sending = true; btn.disabled = true; btn.textContent = '보내는 중…';
  var now = FB.now();
  FB.tx('seq', function (n) { return (n || 0) + 1; }).then(function (r) {
    if (!r.committed) throw new Error('접수번호를 받지 못했어요');
    var no = r.snapshot.val(), id = FB.key('reqs'), up = {};
    var q = { no: no, loc: F.loc.slice(0, 40), dev: F.dev, sym: sym.slice(0, 300), urg: !!F.urg, name: name, by: FB.uid, at: now, up: now, st: 'new', ph: F.photos.length };
    var ld = locDOut(), p = picked(); if (ld) q.locD = ld;
    if (p) q.did = p.id;
    if (F.txt.trim()) q.txt = F.txt.trim().slice(0, 1000);
    up['reqs/' + id] = q;
    up['logs/' + id + '/' + FB.key('logs/' + id)] = { at: now, who: name, a: 'new' };
    F.photos.forEach(function (d) { up['photos/' + id + '/' + FB.key('photos/' + id)] = { k: 'q', d: d, at: now }; });
    /* 고른 기기의 장부 이력에도 한 줄(장부 화면의 수리 기록은 did 로 찾는다) */
    if (p) up['ldg/dlogs/' + p.id + '/' + FB.key('ldg/dlogs/' + p.id)] = { at: now, who: name, a: 'rep', t: sym.slice(0, 300) };
    return FB.update('', up).then(null, function (e) {
      if (!p) throw e;
      /* 장부 쪽 때문에 거절됐다면(예전 규칙 등) 기기 번호만 빼고 다시 — 수리 요청 자체는 꼭 들어가야 한다 */
      console.warn('[기기 번호 빼고 다시]', e); delete q.did;
      Object.keys(up).forEach(function (k) { if (k.indexOf('ldg/') === 0) delete up[k]; });
      return FB.update('', up);
    }).then(function () { return { id: id, no: no }; });
  }).then(function (res) {
    notify(T.cfg.gas, res.id, 'new');
    var tips = tipsFor(F.dev, F.syms);
    T.used = true; T.F = newForm(); T.sending = false;
    $('main').innerHTML =
      '<section class="card done-card pop">' +
        '<div class="done-ico">✅</div>' +
        '<h2>요청을 보냈어요!</h2>' +
        '<p class="done-no">접수번호 <b>#' + res.no + '</b></p>' +
        '<p class="muted">담당자에게 바로 알림이 가요. 처리되면 <b>📋 내 신청</b>에 결과가 올라와요.<br>결과를 보고 <b>해결됐어요</b>를 눌러 주시면 마무리돼요.</p>' +
        tipHtml(tips, '💡 기사님 오시기 전에 해 볼 수 있어요', '이걸로 해결되면 <b>📋 내 신청</b>에서 [요청 취소]를 눌러 주세요. (담당자가 확인하기 전까지 취소할 수 있어요)') +
        '<div class="row" style="justify-content:center"><button type="button" class="btn main" id="goMine">📋 내 신청 보기</button>' +
        '<button type="button" class="btn ghost" id="goMore">✍️ 하나 더 요청하기</button></div>' +
      '</section>';
    $('goMine').onclick = function () { T.tab = 'mine'; render(); };
    $('goMore').onclick = function () { renderWrite(); window.scrollTo({ top: 0 }); };
  }).catch(function (e) {
    console.error(e);
    T.sending = false; btn.disabled = false; btn.textContent = '🔧 수리 요청 보내기';
    var c = String(e && (e.code || e.message) || e);
    toast(/permission/i.test(c) ? '저장이 거절됐어요. 담당 선생님께 알려 주세요(보안 규칙).' : '보내지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.', 5000);
  });
}

/* ────────────────────────────── 📋 내 신청 ────────────────────────────── */
function renderMine(mine) {
  // 다른 기기(휴대폰·교실 PC)에서 같은 이름으로 낸 요청도 함께 보여 준다(보기 전용). 이관분은 이름이 없어 사람을 가릴 수 없다
  var other = [];
  if (T.name) {
    other = Object.keys(T.reqs).map(function (id) { var q = T.reqs[id]; q.id = id; return q; })
      .filter(function (q) { return q.by !== FB.uid && q.name === T.name && !q.mig; });
  }
  var all = mine.concat(other).sort(function (a, b) { return b.at - a.at; });
  // 지난 기록 = 끝난 것(종결·반려·취소). 완료는 선생님 확인이 남아서 '진행 중'에 둔다
  var isPast = function (q) { var st = viewSt(q, T.cfg); return st === 'closed' || st === 'rej' || st === 'cancel'; };
  var now = all.filter(function (q) { return !isPast(q); }), past = all.filter(isPast);
  var wait = mine.filter(function (q) { return viewSt(q, T.cfg) === 'done'; });
  var n = T.pastN || 10, card = function (q) { return q.k ? cardUreq(q) : cardMine(q, q.by !== FB.uid); };
  /* 노트북 신청도 같은 줄에 시간순으로 섞는다. 확인 대기 중인 기기 정보는 고치는 곳(내 교실)으로 안내만 */
  var ur = myUreqs(), byAt = function (a, b) { return b.at - a.at; }, sign = ur.filter(function (r) { return r.st === 'ok'; }).length, nSub = mineOf(T.subs).length;
  now = now.concat(ur.filter(function (r) { return RQ_OPEN.indexOf(r.st) >= 0; })).sort(byAt); past = past.concat(ur.filter(function (r) { return RQ_OPEN.indexOf(r.st) < 0; })).sort(byAt);
  $('main').innerHTML =
    (sign ? '<a class="note good sg-go" href="' + esc(pageURL('ledger.html', { tab: 'nb' })) + '">✍️ 노트북 신청에 <b>서명할 것이 ' + sign + '건</b> 있어요. 눌러서 서명하기 →</a>' : '') +
    (wait.length ? '<div class="note good">✅ 처리가 끝난 요청이 <b>' + wait.length + '건</b> 있어요. 눌러서 결과를 보고 <b>해결됐어요</b>를 눌러 주세요.</div>' : '') +
    (!now.length && !past.length ? '<div class="empty"><b>📭</b>보낸 신청이 아직 없어요.</div>' :
      '<h3 class="sec-h">🚚 진행 중 ' + now.length + '건</h3>' +
      (now.length ? '<div class="list">' + now.map(card).join('') + '</div>' : '<div class="empty"><b>👍</b>진행 중인 신청이 없어요.</div>') +
      (past.length ? '<h3 class="sec-h">🗂️ 지난 기록 ' + past.length + '건 <small>최근 순</small></h3><div class="list">' + past.slice(0, n).map(card).join('') + '</div>' +
        (past.length > n ? '<button type="button" class="btn ghost wide" id="morePast">더 보기 (' + (past.length - n) + '건 남음)</button>' : '') : '')) +
    (nSub ? '<p class="note soft">🏠 내가 낸 기기 정보 <b>' + nSub + '건</b>은 정보담당 확인을 기다리고 있어요. 고치거나 취소하려면 <a href="' + esc(pageURL('ledger.html', { tab: 'mine' })) + '">내 교실</a>에서 해 주세요.</p>' : '') +
    (other.length ? '<p class="muted" style="margin:10px 2px 0;font-size:13px">📱 <b>다른 기기</b> 표시는 "' + esc(T.name) + '" 이름으로 다른 기기에서 낸 요청이에요. 보기만 돼요.</p>' : '');
  $('main').querySelectorAll('[data-id]').forEach(function (b) { b.onclick = function () { openDetail(b.dataset.id); }; });
  $('main').querySelectorAll('[data-ur]').forEach(function (b) { b.onclick = function () { openUreq(b.dataset.ur); }; });
  if ($('morePast')) $('morePast').onclick = function () { T.pastN = n + 20; render(); };
}
function cardMine(q, far) {
  var st = viewSt(q, T.cfg);
  return '<button type="button" class="rq s-' + st + '" data-id="' + esc(q.id) + '">' +
    '<div class="rq-h"><span class="rq-no">#' + q.no + '</span>' + stPill(st) + (q.urg ? '<span class="urg">🚨 급함</span>' : '') +
      (q.re ? '<span class="tag">재요청 ' + q.re + '</span>' : '') + (far ? '<span class="tag">📱 다른 기기</span>' : '') + '</div>' +
    '<div class="rq-loc">' + esc(q.loc) + (q.locD ? ' <small class="muted">' + esc(q.locD) + '</small>' : '') + '</div>' +
    '<div class="rq-sym">' + reqLine(q, T.cfg) + '</div>' +
    stepsHtml(q, st) +
    '<div class="rq-f"><span>' + fmtDT(q.at) + '</span>' +
      (q.seen && st === 'new' ? '<span>👀 담당자가 확인했어요</span>' : '') +
      (q.plan && isOpen(st) ? '<span>📅 ' + esc(q.plan.slice(5).replace('-', '/')) + ' 방문 예정</span>' : '') + '</div>' +
  '</button>';
}
/* ── 노트북·토너 신청(장부) 카드 ── */
var UR_COL = { 'new': 'new', ok: 'prog', sg: 'prog', done: 'closed', no: 'rej', cancel: 'cancel' };   // 단계 → 수리 카드와 같은 색 이름
function urPill(r) { return '<span class="st st-' + UR_COL[r.st] + '">' + (r.k === 'toner' && r.st === 'new' ? '접수' : r.st === 'ok' ? '서명해 주세요' : (RST[r.st] || RST['new'])[0]) + '</span>'; }
/** 신청 → 승인 → 서명 → 받기·돌려주기. 칸 이름은 '끝난 일'이라 지금 기다리는 칸 앞까지 켠다 */
function urSteps(r) {
  if (r.k === 'toner' || ['new', 'ok', 'sg', 'done'].indexOf(r.st) < 0) return '';
  var lab = ['신청', '승인', '서명', { loan: '받기', back: '돌려주기', keep: '완료' }[r.k] || '완료'], cur = ['new', 'ok', 'sg', 'done'].indexOf(r.st), h = '<div class="steps">';
  lab.forEach(function (l, i) { h += (i ? '<i class="' + (i <= cur ? 'on' : '') + '"></i>' : '') + '<span class="' + (i <= cur ? 'on' : '') + (i === cur ? ' cur' : '') + '"><em>' + (i <= cur ? '✓' : i + 1) + '</em>' + l + '</span>'; });
  return h + '</div>';
}
function urNext(r) {
  return r.k === 'toner' ? '' : r.st === 'new' ? '정보담당이 승인하면 여기서 서명해요.' : r.st === 'ok' ? '승인됐어요. 서명하면 다음으로 넘어가요.' :
    r.st === 'sg' ? ({ loan: '정보담당에게 노트북을 받으세요.', back: '정보담당에게 노트북을 돌려주세요.' }[r.k] || '') : '';
}
function cardUreq(r) {
  var K = RKIND[r.k] || ['📄', '신청'], nx = urNext(r);
  return '<button type="button" class="rq s-' + UR_COL[r.st] + '" data-ur="' + esc(r.id) + '"><div class="rq-h">' + urPill(r) + '</div>' +
    '<div class="rq-loc">' + K[0] + ' ' + esc(K[1]) + '</div>' + (r.t || r.loc ? '<div class="rq-sym">' + esc([r.loc, r.t].filter(Boolean).join(' · ')) + '</div>' : '') + urSteps(r) +
    (nx ? '<div class="rq-sym"><b>' + nx + '</b></div>' : '') + '<div class="rq-f"><span>' + fmtDT(r.at) + '</span>' + (r.res ? '<span>💬 ' + esc(r.res) + '</span>' : '') + '</div></button>';
}
function openUreq(id) {
  var r = T.ureqs[id]; if (!r) return;
  var K = RKIND[r.k] || ['📄', '신청'], nx = urNext(r), can = r.st === 'new' || r.st === 'ok';
  var md = openModal('<h3>' + K[0] + ' ' + esc(K[1]) + '</h3><div class="row">' + urPill(r) + '</div>' + urSteps(r) + '<div class="info">' +
    [[r.loc, r.t].filter(Boolean).join(' · '), r.txt, r.res ? '💬 ' + r.res : '', nx].filter(Boolean).map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '<p class="muted">' + fmtDT(r.at) + '</p></div>' +
    '<div class="row end">' + (can ? '<button type="button" class="btn danger" id="uCancel">신청 취소</button>' : '') +
    (r.k === 'toner' ? '' : '<a class="btn' + (r.st === 'ok' ? ' main' : '') + '" href="' + esc(pageURL('ledger.html', { tab: 'nb' })) + '">' + (r.st === 'ok' ? '✍️ 서명하러 가기' : '💼 노트북에서 보기') + '</a>') + '</div>');
  if (can) md.el.querySelector('#uCancel').onclick = function () {
    ask('신청을 취소할까요?', '', { ok: '신청 취소', danger: true }).then(function (v) {
      if (!v) return;
      FB.set('ldg/ureqs/' + id + '/st', 'cancel').then(function () { md.close(); toast('신청을 취소했어요.'); }, function (e) { toast('취소하지 못했어요. ' + errWhy(e), 4500); });
    });
  };
}
/** 택배 배송조회처럼: 접수 → 처리중 → 완료 → 종결 */
function stepsHtml(q, st) {
  if (st === 'rej' || st === 'cancel') return '';
  var order = ['new', 'prog', 'done', 'closed'], lab = ['접수', '처리중', '완료', '확인'];
  var cur = st === 'hold' ? 1 : order.indexOf(st);
  var h = '<div class="steps' + (st === 'hold' ? ' hold' : '') + '">';
  for (var i = 0; i < 4; i++) {
    if (i) h += '<i class="' + (i <= cur ? 'on' : '') + '"></i>';
    var l = (st === 'hold' && i === 1) ? '보류' : lab[i];
    h += '<span class="' + (i <= cur ? 'on' : '') + (i === cur ? ' cur' : '') + '"><em>' + (i < cur || st === 'closed' ? '✓' : i + 1) + '</em>' + l + '</span>';
  }
  return h + '</div>';
}

/* ── 자세히 보기 + 해결 확인·재요청·취소 ── */
function openDetail(id) {
  var q = T.reqs[id]; if (!q) return;
  q.id = id;
  var st = viewSt(q, T.cfg), mine = q.by === FB.uid;
  var md = openModal(
    '<h3>#' + q.no + ' ' + esc(q.loc) + '</h3>' +
    '<div class="row">' + stPill(st) + (q.urg ? '<span class="urg">🚨 급함</span>' : '') + '</div>' +
    stepsHtml(q, st) +
    '<div class="info">' +
      '<p>' + reqLine(q, T.cfg) + '</p>' +
      (q.locD ? '<p>📍 ' + esc(q.locD) + '</p>' : '') +
      (q.txt && q.sym !== '구글설문 이관' ? '<p class="pre">📝 ' + esc(q.txt) + '</p>' : '') +
      (q.sym === '구글설문 이관' ? '<p class="pre">📝 ' + esc(q.txt) + '</p>' : '') +
      '<p class="muted">🙋 ' + esc(q.name) + ' · ' + fmtDT(q.at) + '</p>' +
      (q.plan && isOpen(st) ? '<p>📅 방문 예정 ' + esc(q.plan) + '</p>' : '') +
      ((st === 'hold' || st === 'rej') && q.why ? '<div class="note warn">' + (st === 'hold' ? '⏸️ 보류 사유: ' : '↩️ 반려 사유: ') + esc(q.why) + '</div>' : '') +
      (q.res ? '<div class="note good"><b>🔧 조치 결과</b> <small>(' + esc(q.resBy || '') + (q.resAt ? ', ' + fmtDT(q.resAt) : '') + ')</small><br>' + esc(q.res).replace(/\n/g, '<br>') + '</div>' : '') +
    '</div>' +
    '<div id="dPh"></div>' +
    '<h4>진행 기록</h4><ul class="tl" id="dLog"><li class="muted">불러오는 중…</li></ul>' +
    '<div class="row end" id="dAct"></div>');
  loadPhotos(id, q, $('dPh'));
  FB.get('logs/' + id).then(function (lg) { $('dLog').innerHTML = logHtml(lg); }).catch(function () { $('dLog').innerHTML = '<li class="muted">기록을 읽지 못했어요.</li>'; });

  var act = md.el.querySelector('#dAct');
  if (!mine) { act.innerHTML = '<p class="hint">이 기기에서 낸 요청이 아니라 보기만 돼요. 같은 고장이 다시 생기면 새로 요청해 주세요.</p>'; return; }
  if (q.st === 'done') {
    act.innerHTML = '<button type="button" class="btn ghost" id="aRe">🔁 아직 안 돼요</button><button type="button" class="btn ok" id="aOk">👍 해결됐어요</button>';
    $('aOk').onclick = function () { teacherClose(q, md); };
    $('aRe').onclick = function () { teacherReopen(q, md); };
  } else if (q.st === 'new') {
    act.innerHTML = '<button type="button" class="btn danger" id="aCancel">요청 취소</button>';
    $('aCancel').onclick = function () { teacherCancel(q, md); };
  }
}
function loadPhotos(id, q, box) {
  if (!(q.ph || q.fph)) { box.innerHTML = ''; return; }
  box.innerHTML = '<h4>사진</h4><p class="muted">불러오는 중…</p>';
  FB.get('photos/' + id).then(function (v) {
    var all = Object.keys(v || {}).map(function (k) { return v[k]; }).sort(function (a, b) { return a.at - b.at; });
    var qs = all.filter(function (p) { return p.k === 'q'; }), fs = all.filter(function (p) { return p.k === 'f'; });
    box.innerHTML = (qs.length ? '<h4>📷 요청 사진</h4><div class="ph-row">' + qs.map(phImg).join('') + '</div>' : '') +
      (fs.length ? '<h4>🔧 조치 사진</h4><div class="ph-row">' + fs.map(phImg).join('') + '</div>' : '');
    box.querySelectorAll('img').forEach(function (im) { im.onclick = function () { zoom(im.src); }; });
  }).catch(function () { box.innerHTML = '<p class="muted">사진을 읽지 못했어요.</p>'; });
}
function phImg(p) { return '<div class="ph"><img alt="사진" src="' + p.d + '"></div>'; }
function logHtml(lg) {
  var arr = Object.keys(lg || {}).map(function (k) { return lg[k]; }).sort(function (a, b) { return a.at - b.at; });
  if (!arr.length) return '<li class="muted">기록이 없어요.</li>';
  return arr.map(function (l) {
    return '<li class="a-' + esc(l.a) + '"><div class="tl-h"><b>' + esc(ACT[l.a] || l.a) + '</b><span>' + esc(l.who) + '</span><small>' + fmtDT(l.at) + '</small></div>' +
      (l.t ? '<div class="tl-t">' + esc(l.t) + '</div>' : '') + '</li>';
  }).join('');
}

function teacherClose(q, md) {
  var now = FB.now(), up = {};
  up['reqs/' + q.id + '/st'] = 'closed';
  up['reqs/' + q.id + '/cAt'] = now;
  up['reqs/' + q.id + '/up'] = now;
  up['logs/' + q.id + '/' + FB.key('logs/' + q.id)] = { at: now, who: T.name || q.name, a: 'closed', t: '선생님이 해결을 확인했어요' };
  FB.update('', up).then(function () { notify(T.cfg.gas, q.id, 'closed'); md.close(); toast('고맙습니다! 마무리했어요 🙌'); }, failMsg);
}
function teacherReopen(q, md) {
  ask('아직 해결이 안 됐나요?', '어떤 점이 아직 안 되는지 적어 주시면 담당자에게 다시 알림이 가요.', { input: '예: 화면은 나오는데 소리가 아직 안 나요', need: true, max: 500, ok: '다시 요청하기' }).then(function (why) {
    if (!why) return;
    var now = FB.now(), up = {};
    up['reqs/' + q.id + '/st'] = 'new';
    up['reqs/' + q.id + '/re'] = (q.re || 0) + 1;
    up['reqs/' + q.id + '/up'] = now;
    up['reqs/' + q.id + '/seen'] = null;
    up['reqs/' + q.id + '/seenBy'] = null;
    up['logs/' + q.id + '/' + FB.key('logs/' + q.id)] = { at: now, who: T.name || q.name, a: 'reopen', t: why };
    FB.update('', up).then(function () { notify(T.cfg.gas, q.id, 're'); md.close(); toast('다시 요청했어요. 담당자에게 알림이 가요.'); }, failMsg);
  });
}
function teacherCancel(q, md) {
  ask('요청을 취소할까요?', '저절로 고쳐졌거나 잘못 보낸 요청이면 취소해 주세요.', { input: '취소 까닭 (선택)', max: 200, ok: '취소하기', danger: true }).then(function (why) {
    if (why === null) return;
    var now = FB.now(), up = {}, log = { at: now, who: T.name || q.name, a: 'cancel' };
    if (typeof why === 'string' && why) log.t = why;
    up['reqs/' + q.id + '/st'] = 'cancel';
    up['reqs/' + q.id + '/up'] = now;
    up['logs/' + q.id + '/' + FB.key('logs/' + q.id)] = log;
    FB.update('', up).then(function () { md.close(); toast('요청을 취소했어요.'); }, failMsg);
  });
}
function failMsg(e) {
  console.error(e);
  toast(/permission/i.test(String(e && (e.code || e.message))) ? '이미 상태가 바뀌었어요. 새로고침해 주세요.' : '저장하지 못했어요. 인터넷을 확인해 주세요.', 4500);
}

/* ────────────────────────────── 🏫 전체 현황 + 🗂️ 지난 기록 ──────────────────────────────
   위: 지금 처리 중인 요청(같은 고장 또 내지 않게) / 아래: 지난 기록(구글설문 이관분 포함) 찾기
   목록이 바뀌면 render(true) → drawAll() 만 다시 그린다(찾기 칸에 치던 글자가 지워지지 않게) */
T.find = ''; T.pastN = 20;
function renderAll() {
  $('main').innerHTML =
    '<div id="aOpen"></div>' +
    '<section class="card fld" id="aPastBox">' +
      '<div class="lbl">🗂️ 지난 기록 찾기 <small>장소·기기·증상·이름·조치 내용·번호</small></div>' +
      '<div class="find-row"><input id="aFind" type="search" enterkeyhint="search" placeholder="예: 5학년 1반, 프린터, 듀얼모니터" value="' + esc(T.find) + '">' +
      '<button type="button" class="btn main" id="aGo">🔎 찾기</button></div>' +
      '<div class="chips sm" id="aQuick"></div>' +
    '</section>' +
    '<div id="aPast"></div>';
  var go = function () { T.find = $('aFind').value.trim(); T.pastN = 20; drawAll(); };
  $('aGo').onclick = go;
  $('aFind').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); this.blur(); } };
  $('aFind').oninput = function () { if (!this.value) go(); };      // 지우면 바로 전체로
  drawAll();
}
function allArr() { return Object.keys(T.reqs).map(function (id) { var q = T.reqs[id]; q.id = id; return q; }); }
function drawAll() {
  var now = FB.now(), all = allArr();
  var open = all.filter(function (q) { return isOpen(q.st); }).sort(function (a, b) { return a.at - b.at; });
  $('aOpen').innerHTML =
    '<div class="note soft">학교 전체에서 <b>처리 중인 요청 ' + open.length + '건</b>이에요. 같은 고장이면 따로 안 내셔도 돼요.</div>' +
    (open.length ? '<div class="list">' + open.map(function (q) { return miniCard(q, now, true); }).join('') + '</div>'
      : '<div class="empty"><b>🎉</b>지금 밀린 수리 요청이 없어요.</div>');

  /* 빠른 찾기: 이 기기 이름으로 낸 장소, 없으면 많이 나온 장소 */
  var cnt = {}; all.forEach(function (q) { cnt[q.loc] = (cnt[q.loc] || 0) + 1; });
  var tops = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 6);
  $('aQuick').innerHTML = tops.map(function (l) { return '<button type="button" class="chip' + (T.find === l ? ' on' : '') + '" data-q="' + esc(l) + '">' + esc(l) + ' ' + cnt[l] + '</button>'; }).join('');
  $('aQuick').querySelectorAll('[data-q]').forEach(function (b) {
    b.onclick = function () { var v = T.find === b.dataset.q ? '' : b.dataset.q; $('aFind').value = v; T.find = v; T.pastN = 20; drawAll(); };
  });

  var w = T.find.toLowerCase().replace(/^#/, '');
  var past = all.filter(function (q) {
    if (!w) return !isOpen(q.st);
    var d = devOf(T.cfg, q.dev);
    return [q.no, q.loc, q.locD, d.l, q.sym, q.txt, q.name, q.res, q.resBy, q.why].join(' ').toLowerCase().indexOf(w) >= 0;
  }).sort(function (a, b) { return b.at - a.at; });
  var shown = past.slice(0, T.pastN);
  $('aPast').innerHTML =
    '<h3 class="sec-h">' + (w ? '🔎 "' + esc(T.find) + '" 찾은 결과 ' + past.length + '건' : '🗂️ 지난 기록 ' + past.length + '건 <small>최근 순</small>') + '</h3>' +
    (shown.length ? '<div class="list">' + shown.map(function (q) { return miniCard(q, now, false); }).join('') + '</div>'
      : '<div class="empty"><b>🔎</b>' + (w ? '맞는 기록이 없어요.' : '아직 지난 기록이 없어요.') + '</div>') +
    (past.length > shown.length ? '<button type="button" class="btn ghost wide" id="aMore">더 보기 (' + (past.length - shown.length) + '건 남음)</button>' : '');
  var more = $('aMore'); if (more) more.onclick = function () { T.pastN += 30; drawAll(); };
  $('main').querySelectorAll('#aOpen [data-id], #aPast [data-id]').forEach(function (b) { b.onclick = function () { openDetail(b.dataset.id); }; });
}
function miniCard(q, now, openNow) {
  var st = viewSt(q, T.cfg);
  return '<button type="button" class="rq s-' + st + '" data-id="' + esc(q.id) + '">' +
    '<div class="rq-h"><span class="rq-no">#' + q.no + '</span>' + stPill(st) +
      (openNow ? ageBadge(q.at, now) : '<span class="muted">' + fmtDate(q.at) + (new Date(q.at).getFullYear() !== new Date(now).getFullYear() ? ' (' + new Date(q.at).getFullYear() + ')' : '') + '</span>') +
      (q.urg && isOpen(st) ? '<span class="urg">🚨 급함</span>' : '') + (q.mig ? '<span class="tag">구글설문</span>' : '') + '</div>' +
    '<div class="rq-loc">' + esc(q.loc) + '</div><div class="rq-sym">' + reqLine(q, T.cfg) + '</div>' +
    (q.res && !openNow ? '<div class="rq-f">🔧 ' + esc(q.res.slice(0, 60)) + (q.res.length > 60 ? '…' : '') + '</div>' : '') +
  '</button>';
}
