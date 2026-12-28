/**
 * 보안 규칙 게시 (GitHub Actions 에서 실행 — .github/workflows/rules.yml)
 *
 *  무엇을: database.rules.json 을 Firebase Realtime Database 에 그대로 올린다.
 *  왜: 규칙 파일을 고칠 때마다 콘솔에 붙여 넣는 일을 잊으면 새 기능(예: 기기 장부)이 '권한 없음'으로 막힌다.
 *
 *  순서: ① 규칙 파일이 올바른 JSON 이고 _rv 버전이 있는지 본다
 *        ② 서비스 계정 열쇠로 1시간짜리 출입증(access token)을 받는다 — 열쇠는 GitHub Secret 에만 있고 저장소에는 없다
 *        ③ PUT {DB}/.settings/rules.json  (규칙이 틀리면 Firebase 가 거절하고 예전 규칙이 그대로 남는다)
 *        ④ 로그인 없이 _rv/{버전} 을 읽어 정말 바뀌었는지 확인한다(운영실 상태판과 같은 방법)
 *
 *  열쇠(FIREBASE_SERVICE_ACCOUNT)가 없으면 아무것도 하지 않고 끝난다.
 *  의존 패키지 없음(Node 20 이상의 fetch·crypto 만 사용).
 */
import { readFileSync } from 'node:fs';
import { createSign } from 'node:crypto';

const DB = process.env.RULES_DB_URL || 'https://schoolrepair-1f7b4-default-rtdb.asia-southeast1.firebasedatabase.app';
const TOKEN_URL = process.env.RULES_TOKEN_URL || 'https://oauth2.googleapis.com/token';   // 바꾸는 것은 시험할 때만
const FILE = process.env.RULES_FILE || 'database.rules.json';

const note = m => console.log('::notice::' + m);
const fail = m => { console.log('::error::' + m); process.exit(1); };
const b64 = v => Buffer.from(v).toString('base64url');

/** 규칙 파일에서 버전 글자(r20261229a). 여러 개면 가장 뒤(최신)의 것 */
function verOf(txt) {
  const rv = (JSON.parse(txt).rules || {})._rv;
  if (!rv) return '';
  const keys = Object.keys(rv).map(k => (k === '$v' ? String(rv.$v['.read'] || '') : k).match(/r\d{8}[a-z]/)).filter(Boolean).map(m => m[0]);
  return keys.sort().pop() || '';
}

const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
if (!raw) { note('서비스 계정 열쇠(FIREBASE_SERVICE_ACCOUNT)가 없어서 규칙을 게시하지 않았어요. 콘솔에서 직접 게시하거나 열쇠를 넣어 주세요.'); process.exit(0); }

let sa;
try { sa = JSON.parse(raw); } catch (e) { fail('FIREBASE_SERVICE_ACCOUNT 가 json 이 아니에요. 받은 파일 내용을 처음부터 끝까지 그대로 붙여 넣어 주세요.'); }
if (!sa.client_email || !sa.private_key) fail('열쇠 파일에 client_email·private_key 가 없어요. 서비스 계정에서 새 비공개 키를 다시 받아 주세요.');
if (sa.project_id && !DB.includes('//' + sa.project_id + '-')) fail('이 열쇠는 다른 Firebase 프로젝트(' + sa.project_id + ') 것이에요.');

let rules, ver;
try { rules = readFileSync(FILE, 'utf8'); ver = verOf(rules); } catch (e) { fail(FILE + ' 를 읽지 못했어요: ' + e.message); }
if (!ver) fail('규칙 파일에 버전 표시(_rv)가 없어요.');

// ② 출입증 받기 (서명한 쪽지 JWT → access token)
const now = Math.floor(Date.now() / 1000);
const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
const body = b64(JSON.stringify({
  iss: sa.client_email, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600,
  scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email'
}));
const sig = createSign('RSA-SHA256').update(head + '.' + body).sign(sa.private_key).toString('base64url');
const tr = await fetch(TOKEN_URL, {
  method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + body + '.' + sig })
});
const tj = await tr.json().catch(() => ({}));
if (!tr.ok || !tj.access_token) fail('출입증을 받지 못했어요(' + tr.status + ' ' + (tj.error_description || tj.error || '') + '). 열쇠가 지워졌거나 꺼졌는지 확인해 주세요.');

// ③ 게시
const pr = await fetch(DB + '/.settings/rules.json', { method: 'PUT', headers: { authorization: 'Bearer ' + tj.access_token, 'content-type': 'application/json' }, body: rules });
if (!pr.ok) fail('Firebase 가 규칙을 받지 않았어요(' + pr.status + '): ' + (await pr.text()).slice(0, 600) + ' — 예전 규칙이 그대로 남아 있어요.');

// ④ 확인 — 새 규칙이면 _rv/{버전} 을 누구나 읽을 수 있다
let ok = false;
for (let i = 0; i < 5 && !ok; i++) {
  const r = await fetch(DB + '/_rv/' + ver + '.json', { cache: 'no-store' });
  ok = r.ok;
  if (!ok) await new Promise(res => setTimeout(res, 2000));
}
if (!ok) fail('게시는 됐다고 하는데 버전 ' + ver + ' 확인이 안 돼요. 운영실 규칙 상태판에서 다시 확인해 주세요.');
note('보안 규칙 ' + ver + ' 게시 완료');
