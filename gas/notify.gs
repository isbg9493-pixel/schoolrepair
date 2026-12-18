/**
 * 기기 수리 요청 — 텔레그램 알림 중계기 (구글 앱스 스크립트)
 *
 * 왜 GAS 를 거치나요?
 *   봇 토큰을 GitHub Pages 코드에 넣으면 누구나 볼 수 있어요. 토큰은 여기 '스크립트 속성'에만 두고,
 *   앱은 "몇 번 요청이 들어왔어요(id)"만 알려 줘요. 이 스크립트가 Firebase 에서 그 요청을 직접 읽어
 *   진짜로 방금 들어온 요청인지 확인한 뒤 텔레그램으로 보내요. (장난 호출은 여기서 걸러짐)
 *
 * ───────────── 처음 한 번 설정 (약 10분) ─────────────
 * 1) 텔레그램에서 @BotFather → /newbot → 봇 이름·아이디 정하기 → 받은 토큰(123456:ABC...)을 복사
 * 2) 받을 곳 정하기 — 둘 중 하나
 *    가) 1:1: 텔레그램에서 봇을 찾아 [시작](/start) → 아무 말이나 보내기 (받는 사람마다)
 *    나) 단톡방: 단톡방에 봇을 초대 → 방에 아무 글이나 하나 쓰기
 *    ※ 나중에 기사님을 넣을 땐 기사님도 1:1 로 /start 하고 TG_CHAT 에 번호를 쉼표로 덧붙이면 돼요.
 * 3) script.google.com → 새 프로젝트 → 이 파일 내용을 통째로 붙여 넣기 → 저장
 * 4) 왼쪽 ⚙️ 프로젝트 설정 → 맨 아래 '스크립트 속성' → 속성 추가:
 *      TG_TOKEN = 1)의 봇 토큰
 *      FB_CODE  = 처리판 ⚙️ 설정 주소의 ?fb= 뒤 글자, 또는 setup 연결 코드 (apiKey.projectId.region)
 *      APP_URL  = GitHub Pages 주소 (예: https://isbg9493-pixel.github.io/schoolrepair/)  ← 끝에 / 까지
 * 5) 위 함수 고르는 칸에서 findChatId 실행 → 권한 허용 → 실행 로그에 나온 번호를
 *      TG_CHAT = 그 번호   로 스크립트 속성에 추가 (1:1 은 양수, 단톡방은 -100… / 여러 곳이면 쉼표로)
 *      이름을 붙이면 처리판 '📨 다시 알림'에서 받을 사람을 고를 수 있어요 → TG_CHAT = 정보담당:12345678,기사님:87654321
 *      (이름은 처리판 ⚙️ 설정의 처리자 이름과 똑같이)
 *      ✅ 완료·🔒 종결 알림은 관리자 이름(기본 '정보담당')에게만 가요. 이름이 다르면 ADMIN_NAME = 그 이름 을 속성에 추가
 *    ★ 2026-12-18부터: 받는 사람은 처리판 ⚙️ 설정 → '📨 알림 받는 사람'에서 고쳐요(Firebase config/tg).
 *      거기가 비어 있으면 이 TG_CHAT 속성을 써요 → TG_CHAT 은 예비용으로 그대로 두세요.
 * 6) checkAll 실행 → 텔레그램에 '연결 확인' 메시지가 오면 성공
 * 7) setupMorning 실행 → 평일 아침 8시 요약 알림 예약
 * 8) 오른쪽 위 배포 → 새 배포 → 유형 '웹 앱' → 실행: 나 / 액세스: 모든 사용자 → 배포
 *      → 나온 웹 앱 주소(…/exec)를 처리판 ⚙️ 설정 → 📨 텔레그램 알림 칸에 저장 → [시험 알림 보내기]
 *    ※ 이 파일을 고친 뒤에는 배포 → 배포 관리 → ✏️ → 버전 '새 버전' → 배포 (주소는 그대로)
 */

var PROPS = PropertiesService.getScriptProperties();
var TZ = 'Asia/Seoul';
var ST = { 'new': '📥 접수', prog: '🔧 처리중', hold: '⏸️ 보류', done: '✅ 완료', closed: '🔒 종결', rej: '↩️ 반려', cancel: '🚫 취소' };
var DEV = { pc: '💻 컴퓨터', monitor: '🖥️ 모니터', tv: '📺 TV', board: '🧑‍🏫 전자칠판', tab: '📱 노트북·태블릿', print: '🖨️ 프린터·복사기', net: '🌐 인터넷·와이파이', phone: '☎️ 내선전화', sw: '⚙️ 프로그램·설정', etc: '🧰 기타' };

/* ───────── 앱에서 부르는 곳 ───────── */
function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out('bad json'); }
  var ev = String(body.ev || 'new'), id = String(body.id || '');
  var cache = CacheService.getScriptCache();
  try {
    if (ev === 'test') {
      /* to = 받는 사람 이름(빈칸이면 모두). 사람마다 1분에 한 번만 */
      var tto = String(body.to || '').trim();
      if (tto && !chatList().some(function (c) { return c.name === tto; })) return out('no such name');
      if (cache.get('test_' + tto)) return out('too often');
      cache.put('test_' + tto, '1', 60);
      send('🔔 <b>시험 알림</b>' + (tto ? ' → ' + h(tto) : ' → 모두') + '\n수리 요청 앱과 텔레그램이 잘 연결됐어요.', tto);
      return out('ok');
    }
    if (ev === 'resend') return out(resend(body, cache));
    if (!/^[A-Za-z0-9_-]{4,40}$/.test(id)) return out('bad id');
    var q = fbGet('reqs/' + id);
    if (!q) return out('no req');
    if (ev === 'done' || ev === 'closed') return out(finish(q, id, ev, cache));
    var now = Date.now(), key = 'n_' + id + '_' + ev + '_' + (q.re || 0);
    if (cache.get(key)) return out('dup');
    if (ev === 'new' && !(q.st === 'new' && now - q.at < 15 * 60000)) return out('old');
    if (ev === 're' && !(q.st === 'new' && q.re > 0 && now - (q.up || 0) < 15 * 60000)) return out('old');
    if (ev !== 'new' && ev !== 're') return out('bad ev');
    cache.put(key, '1', 21600);
    var logs = ev === 're' ? fbGet('logs/' + id) : null;
    send(reqMsg(q, id, ev, logs));
    return out('ok');
  } catch (err) {
    console.error(err);
    return out('error');
  }
}
/**
 * 📨 다시 알림 (처리판 → 관리자만 단추가 보임)
 * body: {ev:'resend', ids:[요청 id…], to:'기사님'|'정보담당'|'' (빈칸 = 모두)}
 * - 열린 요청(접수·처리중·보류)만, 한 번에 20건까지, 30초에 한 번
 * - to 는 TG_CHAT 의 '이름:번호' 이름과 맞춰 찾는다 (예: TG_CHAT = 정보담당:123,기사님:456)
 */
function resend(body, cache) {
  if (cache.get('resend')) return 'too often';
  var ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter(function (x) { return /^[A-Za-z0-9_-]{4,40}$/.test(x); }).slice(0, 20);
  if (!ids.length) return 'no ids';
  var to = String(body.to || '').trim();
  if (to && !chatList().some(function (c) { return c.name === to; })) return 'no such name';
  cache.put('resend', '1', 30);
  var n = 0;
  ids.forEach(function (id) {
    var q = fbGet('reqs/' + id);
    if (!q || !(q.st === 'new' || q.st === 'prog' || q.st === 'hold')) return;
    send(reqMsg(q, id, 'resend', null), to);
    n++;
    Utilities.sleep(300);                                       // 텔레그램 보내기 간격
  });
  return 'ok ' + n;
}

/**
 * ✅ 완료 · 🔒 종결 알림 → 관리자(ADMIN_NAME, 기본 '정보담당')에게만
 * - 완료: 처리자(resBy)가 관리자 본인이면 안 보냄 → 기사님이 완료하면 옴
 * - 종결: 마지막 종결 기록을 남긴 사람이 관리자 본인·'자동'이면 안 보냄 → 선생님 확인·기사님 종결이면 옴
 * - 15분 안에 바뀐 것만, 같은 건은 한 번만
 */
function finish(q, id, ev, cache) {
  var admin = PROPS.getProperty('ADMIN_NAME') || '정보담당';
  if (!chatList().some(function (c) { return c.name === admin; })) return 'no admin chat';
  var now = Date.now(), at = ev === 'done' ? q.resAt : q.cAt;
  if (q.st !== ev || !at || now - at > 15 * 60000) return 'old';
  var key = 'f_' + id + '_' + ev + '_' + at;
  if (cache.get(key)) return 'dup';
  var who = '', note = '';
  if (ev === 'done') { who = q.resBy || ''; note = q.res || ''; }
  else {
    var lg = fbGet('logs/' + id) || {};
    var last = Object.keys(lg).map(function (k) { return lg[k]; }).filter(function (l) { return l.a === 'closed'; })
      .sort(function (a, b) { return b.at - a.at; })[0] || {};
    who = last.who || ''; note = last.t || '';
  }
  if (who === admin || who === '자동') return 'self';
  cache.put(key, '1', 21600);
  var devs = devLabels();
  var teacherOk = ev === 'closed' && who === q.name;
  var head = ev === 'done' ? '✅ <b>완료 처리</b> · ' + h(who) : (teacherOk ? '🔒 <b>종결</b> · ' + h(who) + ' 선생님이 해결 확인' : '🔒 <b>종결</b> · ' + h(who));
  send(head + '  #' + q.no + '\n' +
    '📍 ' + h(q.loc) + (q.locD ? ' (' + h(q.locD) + ')' : '') + '\n' +
    (devs[q.dev] || DEV[q.dev] || h(q.dev)) + ' · ' + h(q.sym === '구글설문 이관' ? String(q.txt || '').slice(0, 60) : q.sym) + '\n' +
    (ev === 'done' && note ? '🔧 ' + h(String(note).slice(0, 300)) + '\n' : '') +
    (ev === 'done' && q.fph ? '📷 조치 사진 ' + q.fph + '장\n' : '') +
    '\n👉 <a href="' + staffUrl(id) + '">처리판에서 열기</a>', admin);
  return 'ok';
}

/**
 * GET 주소?ev=chats&cb=함수이름 → 최근 24시간 안에 봇과 대화한 방 목록(JSONP)
 * 처리판 ⚙️ 설정의 [📡 번호 찾기]가 부른다. 이름·번호만 돌려주고, 10초에 한 번만
 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.ev === 'chats' && /^[A-Za-z_$][\w$]{0,40}$/.test(p.cb || '')) {
    var data = { ok: false, chats: [] }, cache = CacheService.getScriptCache();
    try {
      if (cache.get('chats')) data.err = 'too often';
      else {
        cache.put('chats', '1', 10);
        data.chats = recentChats(); data.ok = true;
      }
    } catch (err) { data.err = String(err && err.message || err).slice(0, 200); }
    return ContentService.createTextOutput(p.cb + '(' + JSON.stringify(data) + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return out('기기 수리 요청 알림 중계기가 동작 중이에요.');
}
function recentChats() {
  var tok = PROPS.getProperty('TG_TOKEN');
  if (!tok) throw new Error('TG_TOKEN 없음');
  var r = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + tok + '/getUpdates', { muteHttpExceptions: true }).getContentText());
  var seen = {}, list = [];
  (r.result || []).forEach(function (u) {
    var m = u.message || u.my_chat_member || u.channel_post || {}, c = m.chat;
    if (!c || seen[c.id]) return;
    seen[c.id] = 1;
    list.push({ id: String(c.id), name: String(c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || '').slice(0, 30), type: c.type });
  });
  return list;
}
function out(s) { return ContentService.createTextOutput(s); }

function reqMsg(q, id, ev, logs) {
  var devs = devLabels();
  var head = ev === 're' ? '🔁 <b>재요청</b> (' + q.re + '번째)'
    : ev === 'resend' ? '📨 <b>다시 알림</b> · ' + (ST[q.st] || q.st) + ' · ' + days(q.at, Date.now()) + '일째'
    : (q.urg ? '🚨 <b>급한 수리 요청</b>' : '🔧 <b>새 수리 요청</b>');
  var s = head + '  #' + q.no + '\n' +
    '📍 ' + h(q.loc) + (q.locD ? ' (' + h(q.locD) + ')' : '') + '\n' +
    (devs[q.dev] || DEV[q.dev] || h(q.dev)) + ' · ' + h(q.sym) + '\n' +
    (q.txt ? '📝 ' + h(String(q.txt).slice(0, 300)) + '\n' : '') +
    (q.ph ? '📷 사진 ' + q.ph + '장\n' : '') +
    '🙋 ' + h(q.name) + ' 선생님';
  if (ev === 're' && logs) {
    var last = Object.keys(logs).map(function (k) { return logs[k]; }).filter(function (l) { return l.a === 'reopen'; })
      .sort(function (a, b) { return b.at - a.at; })[0];
    if (last && last.t) s += '\n💬 "' + h(String(last.t).slice(0, 300)) + '"';
  }
  return s + '\n\n👉 <a href="' + staffUrl(id) + '">처리판에서 열기</a>';
}

/* ───────── 평일 아침 요약 ───────── */
function morning() {
  var dow = Number(Utilities.formatDate(new Date(), TZ, 'u'));   // 1=월 … 7=일
  if (dow >= 6) return;
  var all = fbGet('reqs') || {}, devs = devLabels(), now = Date.now();
  var list = Object.keys(all).map(function (k) { var q = all[k]; q.id = k; return q; });
  var open = list.filter(function (q) { return q.st === 'new' || q.st === 'prog' || q.st === 'hold'; }).sort(function (a, b) { return a.at - b.at; });
  var wait = list.filter(function (q) { return q.st === 'done'; }).length;
  if (!open.length) return;                                      // 밀린 게 없으면 조용히
  var c = { 'new': 0, prog: 0, hold: 0 };
  open.forEach(function (q) { c[q.st]++; });
  var lines = open.slice(0, 15).map(function (q) {
    var d = days(q.at, now), mark = d >= 7 ? '🔴' : d >= 3 ? '🟡' : '⚪';
    return mark + ' #' + q.no + ' ' + h(q.loc) + ' · ' + (devs[q.dev] || DEV[q.dev] || h(q.dev)) + ' · ' + (d === 0 ? '오늘' : d + '일째') +
      ' [' + (ST[q.st] || q.st) + ']' + (q.urg ? ' 🚨' : '') + (q.seen ? '' : ' 👀안봄');
  });
  var msg = '🌅 <b>' + Utilities.formatDate(new Date(), TZ, 'M/d') + ' 수리 요청 아침 요약</b>\n' +
    '열린 요청 <b>' + open.length + '건</b> (접수 ' + c['new'] + ' · 처리중 ' + c.prog + ' · 보류 ' + c.hold + ')' +
    (wait ? ' / 선생님 확인 대기 ' + wait : '') + '\n\n' + lines.join('\n') +
    (open.length > 15 ? '\n… 외 ' + (open.length - 15) + '건' : '') +
    '\n\n👉 <a href="' + staffUrl('') + '">처리판 열기</a>';
  send(msg);
}
function setupMorning() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'morning') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('morning').timeBased().everyDays(1).atHour(8).inTimezone(TZ).create();
  console.log('평일 아침 8시(서울) 요약을 예약했어요. (토·일은 보내지 않아요)');
}

/* ───────── 설정 도우미 ───────── */
function findChatId() {
  var tok = PROPS.getProperty('TG_TOKEN');
  if (!tok) throw new Error('스크립트 속성 TG_TOKEN 을 먼저 넣어 주세요.');
  var r = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + tok + '/getUpdates', { muteHttpExceptions: true }).getContentText());
  var seen = {};
  (r.result || []).forEach(function (u) {
    var m = u.message || u.my_chat_member || u.channel_post || {};
    var c = m.chat; if (c && !seen[c.id]) { seen[c.id] = 1; console.log('채팅방 번호: ' + c.id + '  (' + (c.title || c.username || c.first_name || '') + ', ' + c.type + ')'); }
  });
  if (!Object.keys(seen).length) console.log('찾은 방이 없어요. 봇을 단톡방에 초대한 뒤 방에 글을 하나 쓰고 다시 실행해 주세요.');
}
function checkAll() {
  ['TG_TOKEN', 'TG_CHAT', 'FB_CODE', 'APP_URL'].forEach(function (k) { if (!PROPS.getProperty(k)) throw new Error('스크립트 속성 ' + k + ' 이(가) 비었어요.'); });
  var cfg = fbGet('config') || {};
  var all = fbGet('reqs') || {};
  send('✅ <b>연결 확인</b>\nFirebase 읽기 성공 (요청 ' + Object.keys(all).length + '건' + (cfg.school ? ', ' + h(cfg.school) : '') + ')\n👉 <a href="' + staffUrl('') + '">처리판</a>');
  console.log('텔레그램을 확인해 주세요.');
}

/* ───────── Firebase 읽기 (익명 로그인 토큰, 50분 보관) ───────── */
function fbCfg() {
  var p = String(PROPS.getProperty('FB_CODE') || '').trim().split('.');
  if (p.length !== 3) throw new Error('FB_CODE 모양이 apiKey.projectId.region 이 아니에요.');
  var url = p[2] === 'us-central1' ? 'https://' + p[1] + '-default-rtdb.firebaseio.com' : 'https://' + p[1] + '-default-rtdb.' + p[2] + '.firebasedatabase.app';
  return { key: p[0], url: url };
}
function fbToken() {
  var cache = CacheService.getScriptCache(), t = cache.get('fbtok');
  if (t) return t;
  var c = fbCfg();
  var r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + c.key, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ returnSecureToken: true }), muteHttpExceptions: true
  });
  var j = JSON.parse(r.getContentText());
  if (!j.idToken) throw new Error('Firebase 익명 로그인 실패: ' + r.getContentText());
  cache.put('fbtok', j.idToken, 3000);
  return j.idToken;
}
function fbGet(path) {
  var c = fbCfg();
  var r = UrlFetchApp.fetch(c.url + '/' + path + '.json?auth=' + fbToken(), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Firebase 읽기 실패(' + r.getResponseCode() + '): ' + r.getContentText());
  return JSON.parse(r.getContentText());
}
function devLabels() {
  var m = {};
  try { var d = fbGet('config/devs') || {}; Object.keys(d).forEach(function (k) { m[k] = (d[k].i || '') + ' ' + h(d[k].l || k); }); } catch (e) {}
  return m;
}

/* ───────── 텔레그램 보내기 ───────── */
/** TG_CHAT: 쉼표로 여러 곳. '이름:번호' 로 적으면 다시 알림 때 이름으로 골라 보낼 수 있다
 *  예) 정보담당:12345678,기사님:87654321   (이름 없이 번호만 써도 됨 — 그러면 '모두'로만 받음) */
/**
 * 받는 사람 목록 — 처리판 ⚙️ 설정에서 고치는 Firebase config/tg 가 먼저.
 * config/tg 가 비었거나 읽기에 실패하면 스크립트 속성 TG_CHAT 을 쓴다(예비용, 지우지 말 것).
 * Firebase 값은 1분 동안 기억해 둔다(알림마다 읽지 않게) → 앱에서 바꾸면 1분 안에 반영
 */
function chatList() {
  var cache = CacheService.getScriptCache(), raw = cache.get('tg');
  if (raw === null) {
    try { raw = String(fbGet('config/tg') || ''); cache.put('tg', raw || '§', 60); }
    catch (e) { console.warn('config/tg 읽기 실패 → TG_CHAT 사용: ' + e); raw = ''; }
  }
  if (raw === '§') raw = '';
  var src = raw.trim() ? raw : String(PROPS.getProperty('TG_CHAT') || '');
  return src.split(/[\n,]/).map(function (c) {
    c = c.trim(); if (!c) return null;
    var m = c.match(/^(.+?)\s*:\s*(-?\d+)$/);
    return m ? { name: m[1].trim(), id: m[2] } : { name: '', id: c };
  }).filter(Boolean);
}
/** to 가 있으면 그 이름에게만, 없으면 모두에게. 하나가 실패해도 나머지는 보낸다 */
function send(text, to) {
  var tok = PROPS.getProperty('TG_TOKEN'), chats = chatList();
  if (to) chats = chats.filter(function (c) { return c.name === to; });
  if (!tok || !chats.length) throw new Error('TG_TOKEN / TG_CHAT 스크립트 속성을 확인해 주세요' + (to ? ' (' + to + ' 이름이 없어요)' : '') + '.');
  var bad = [];
  chats.forEach(function (c) {
    var r = UrlFetchApp.fetch('https://api.telegram.org/bot' + tok + '/sendMessage', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({ chat_id: c.id, text: text, parse_mode: 'HTML', disable_web_page_preview: true })
    });
    if (r.getResponseCode() !== 200) bad.push((c.name || c.id) + ': ' + r.getContentText());
  });
  if (bad.length === chats.length) throw new Error('텔레그램 보내기 실패: ' + bad.join(' / '));
  if (bad.length) console.warn('일부 실패: ' + bad.join(' / '));
}
function staffUrl(id) {
  var base = String(PROPS.getProperty('APP_URL') || '').replace(/\/?$/, '/');
  var q = '?fb=' + encodeURIComponent(PROPS.getProperty('FB_CODE') || '') + (id ? '&id=' + encodeURIComponent(id) : '');
  return base + 'staff.html' + q;
}
function days(ms, now) {
  var a = Utilities.formatDate(new Date(ms), TZ, 'yyyy-MM-dd'), b = Utilities.formatDate(new Date(now), TZ, 'yyyy-MM-dd');
  return Math.round((new Date(b) - new Date(a)) / 86400000);
}
function h(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
