/**
 * 기기 수리 요청 — Firebase 연결 (모듈)
 *
 * 하는 일
 *   1) 연결 정보(fb 코드)를 찾는다: 주소 ?fb= → 이 기기 저장값 → config.js 기본값
 *   2) 익명 로그인 → 기기마다 이름 없는 번호(uid)가 생긴다. 새로고침해도 같은 번호가 유지된다
 *      (선생님 '내 요청'은 이 번호로 찾는다. 사파리 기록 지우기 등으로 번호가 바뀌면 이름으로 찾는 길이 있다)
 *   3) 화면 코드가 쓰기 쉬운 얇은 도구(window.FB)를 만들고 fbReady를 푼다
 *
 * 다른 파일은 Firebase SDK를 직접 부르지 않고 window.FB만 쓴다. (만능 투표 adsvote 와 같은 방식)
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getDatabase, ref, onValue, get, set, update, remove, runTransaction, push, query, orderByChild, limitToLast
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

/** fb 코드(apiKey.projectId.region) → firebaseConfig */
export function configFromCode(code) {
  const p = String(code || '').trim().split('.');
  if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return null;
  const [apiKey, projectId, region] = p;
  const databaseURL = region === 'us-central1'
    ? 'https://' + projectId + '-default-rtdb.firebaseio.com'
    : 'https://' + projectId + '-default-rtdb.' + region + '.firebasedatabase.app';
  return { apiKey, authDomain: projectId + '.firebaseapp.com', projectId, databaseURL };
}

function pickCode() {
  const q = new URLSearchParams(location.search).get('fb');
  const def = window.DEFAULT_FB || '';
  let saved = '';
  try { saved = localStorage.getItem('rp_fb') || ''; } catch (e) {}
  if (q && configFromCode(q)) { try { localStorage.setItem('rp_fb', q); } catch (e) {} return q; }
  if (saved && configFromCode(saved)) return saved;
  if (def && configFromCode(def)) return def;
  return '';
}

async function boot() {
  const code = pickCode();
  if (!code) throw Object.assign(new Error('NO_CONFIG'), { code: 'NO_CONFIG' });
  const app = initializeApp(configFromCode(code));
  const auth = getAuth(app);
  const db = getDatabase(app);

  const user = await new Promise((res, rej) => {
    const off = onAuthStateChanged(auth, (u) => { if (u) { off(); res(u); } });
    signInAnonymously(auth).catch((e) => { off(); rej(e); });
  });

  /* 빈 경로('')는 SDK가 거부한다 → 최상위(root)로 바꿔 준다. 여러 경로를 한 번에 쓸 때 ''를 쓴다 */
  const R = (p) => (p ? ref(db, p) : ref(db));

  const FB = {
    uid: user.uid,
    code,
    projectId: configFromCode(code).projectId,
    fbParam: code === (window.DEFAULT_FB || '') ? '' : code,   // 기본값이면 주소에 안 붙인다
    offset: 0,
    connected: false,
    now: () => Date.now() + FB.offset,
    on: (p, cb, onErr) => onValue(R(p), (s) => cb(s.val()), (e) => { console.warn('[FB.on]', p, e); if (onErr) onErr(e); }),
    /** 최근 n개만(at 순서). 요청이 많아져도 휴대폰이 가볍게 */
    onLast: (p, n, cb, onErr) => onValue(query(R(p), orderByChild('at'), limitToLast(n)), (s) => cb(s.val()),
      (e) => { console.warn('[FB.onLast]', p, e); if (onErr) onErr(e); }),
    get: (p) => get(R(p)).then((s) => s.val()),
    set: (p, v) => set(R(p), v),
    update: (p, v) => update(R(p), v),
    remove: (p) => remove(R(p)),
    tx: (p, fn) => runTransaction(R(p), fn),
    key: (p) => push(R(p)).key       // 서버에 쓰지 않고 시간순 키만 만든다
  };

  onValue(ref(db, '.info/serverTimeOffset'), (s) => { FB.offset = Number(s.val()) || 0; });

  /* 연결 표시: 한 번이라도 연결된 뒤 1.5초 넘게 끊겨 있을 때만 빨간 띠를 띄운다 */
  let ever = false, badT = 0;
  const neverT = setTimeout(() => { if (!ever) window.setConn(false); }, 6000);
  onValue(ref(db, '.info/connected'), (s) => {
    FB.connected = !!s.val();
    clearTimeout(badT);
    if (FB.connected) { ever = true; clearTimeout(neverT); window.setConn(true); }
    else if (ever) badT = setTimeout(() => { if (!FB.connected) window.setConn(false); }, 1500);
  });

  window.FB = FB;
  return FB;
}

/* setup.html은 연결 시험을 직접 하므로 자동 부팅하지 않는다 */
if (!window.NO_FB_BOOT) {
  boot().then((FB) => window.__fbResolve(FB), (e) => { console.error(e); window.__fbReject(e); });
}
