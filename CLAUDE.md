# CLAUDE.md — 기기 수리 요청 (Firebase + GitHub Pages, 저장소 schoolrepair)

한려초 정보화기기 고장 접수·처리 웹앱. 예전엔 구글 설문 → 결과시트를 정보담당과 업체 기사가 보고 처리했는데,
요청이 **택배 배송조회처럼 상태를 갖고 움직이게** 바꿔서 빠지는 요청이 없게 하는 것이 목표.
만능 투표(adsvote)와 같은 구조·규칙(익명 로그인 + `secret/pin` + `hosts/{uid}` 관리자 인정, `?v=` 캐시 꼬리표, setup.html 연결 안내).

## 1. 한눈에 보기

| 파일 | 하는 일 |
|---|---|
| `index.html` + `js/teacher.js` + `css/teacher.css` | **선생님**. ✍️ 요청하기(장소(학급·특별실·일반실 묶음, `cfg.locGroups`) → 기기 → 증상 여러 개(고르면 💡 먼저 해 볼 것 — common.js `TIPS`·`tipsFor`, 보낸 뒤 화면에도) → 자세히 → 사진 3장 → 급함 → 이름 → 확인창 → 보내기) · 📋 내 요청(uid 로 찾음 + 같은 이름으로 다른 기기에서 낸 것은 보기 전용, 🚚 진행 중 / 🗂️ 지난 기록(종결·반려·취소)으로 나눔, 진행 단계 표시, 완료면 [👍 해결됐어요]/[🔁 아직 안 돼요], 접수면 [요청 취소]). 🏫 전체 현황 탭은 2026-12-29 뺌(선생님은 자기 요청만, 전체는 처리판에서 — `renderAll`·`drawAll` 은 남겨 두었지만 부르는 곳 없음). `?loc=장소` 면 장소를 미리 고름(교실 QR). 같은 장소·기기에 열린 요청이 있으면 ⚠️ 안내(보내기는 막지 않음). 이름은 `rp_name` 에 기억 |
| `staff.html` + `js/staff.js` + `css/staff.css` | **처리자(업무담당·기사님)**. PIN + 이름 고르기 로그인 — 👑 관리자 PIN(설정·삭제·가져오기·PIN 바꾸기) / 🧰 처리자 PIN(기사님, 처리 대기·전체 기록만, ⚙️ 탭 숨김). 관리자 PIN 이 없던 예전 데이터면 대기판에 '관리자 PIN 정하기' 안내(`setAdminPin`). 📥 처리 대기(요약 5칸, 필터, 급함 → 오래된 순, 경과일 배지, 미확인 빨간 점) · 🗂️ 전체 기록(🔎 찾기·상태·기간, CSV 받기) · 이관 전이면 대기판·전체 기록에 📦 가져오기 안내 · ⚙️ 설정(주소·교실 QR 인쇄·텔레그램 GAS 주소·장소·기기/증상·처리자 이름·자동 종결 일수·학교 이름·PIN 바꾸기·📦 구글설문 가져오기·🛡️ 규칙 확인). `?id=` 면 그 요청을 바로 엶(텔레그램 링크) |
| `setup.html` + `js/setup.js` + `css/setup.css` | 다른 학교 공유용: `#guide` 소개 / `#connect` Firebase 연결 → 처리판 주소 |
| `ledger.html` + `js/ledger.js` + `js/ledger-db.js` + `css/ledger.css` | **📒 기기 장부**(2026-12-29). 정보화기기를 한 대씩 관리(위치·연식·내용연수·이력). 선생님: 처음 한 번 성함·우리 반·맡은 실(직책) → 🏠 내 교실(✅ 확인 = 대장 작성, 🔧 수리 신청) · 📋 내 신청 · 💼 노트북(빌릴 수 있는 것만 보고 신청). 관리자(👑 관리자 PIN, 처리판과 같은 `hosts` 방식): 📊 현황(종류별) · 🗂️ 목록(실별·종류별) · 📷 촬영 · 💼 노트북 대여·반납 · ⚙️ 관리(신청함·제출 반영·실/직책 목록·내용연수 표·CSV·처음 한 번 조사 자료 가져오기). 자세한 규칙은 아래 **6. 기기 장부** |
| `guide.html` + `guide/*.jpg` | **선생님용 조사 안내**(2026-12-30). 휴대폰 기준으로 처음 설정 → 확인(사진) → 같은 제품 → 기기 추가·종류 고치기 → 끝 확인을 그림과 함께. 그림 속 이름·기기는 지어낸 보기 자료(실제 조사 자료를 찍지 않는다). 장부 화면 문구·흐름을 바꾸면 이 안내도 함께 고친다 |
| `js/common.js` | 공통(일반 스크립트): fbReady·toast·store·esc·openModal·**ask**(확인창, 글 칸·빠른 칩), **STATUS·ACT**, 기본 장소·기기·증상(`DEF_LOCS`, `DEF_DEVS`), `cfgOf`, `devOf`, 날짜(`fmtDT`, `daysSince`, `ago`, `ageBadge`), `viewSt`, `reqLine`, **`TIPS`·`tipsFor`**(기기 → 증상 → 먼저 해 볼 것, 없으면 다른 기기의 같은 증상 → 기기 기본 `_`), **`shrinkPhoto`**(긴 변 1280 JPEG, 69만 자 넘으면 더 줄임), **`notify`**(GAS 로 id 만 보냄), CSV 도구 |
| `js/fb.js` | Firebase 연결(모듈, SDK 12.19.0 — 버전을 바꿀 땐 fb.js 5곳·setup.js 3곳을 함께). 다른 파일은 `window.FB` 만 쓴다. `FB.ai(parts)` = Gemini(App Check 키가 있을 때만, `FB.aiOn`). App Check 는 시작할 때가 아니라 **처음 Gemini 를 부를 때** 켠다(로그인이 reCAPTCHA 를 기다리다 수리 요청까지 멈추지 않게). 저장 키 `rp_fb`. `FB.onLast(p, n, cb)` = at 순 최근 n개, `FB.key(p)` = push 키만 |
| `js/config.js` | `DEFAULT_FB` 연결 코드 (비밀 아님) |
| `database.rules.json` | 보안 규칙. **바꾸면 콘솔에 다시 게시** + 맨 끝 `_rv/{버전}` 과 staff.js `RULES_VER` 을 함께 올린다(예전 버전 키는 지우지 않는다 — 캐시된 화면이 경고를 띄우지 않게). 규칙 정규식에 한글을 쓰지 않는다 |
| `.github/workflows/rules.yml` + `tools/deploy-rules.mjs` | **규칙 저절로 게시**(2026-12-29). `database.rules.json` 을 main 에 올리면 GitHub Actions 가 Firebase 에 게시하고 `_rv/{버전}` 으로 확인한다. 저장소 Secret `FIREBASE_SERVICE_ACCOUNT`(서비스 계정 json)가 있어야 움직이고, 없으면 아무것도 안 하고 끝난다 → 그때는 예전처럼 콘솔에 붙여 넣는다. 열쇠는 저장소에 절대 넣지 않는다 |
| `gas/notify.gs` | 텔레그램 중계기(구글 앱스 스크립트). 맨 위에 설치 순서. 토큰은 스크립트 속성에만 |
| `data/legacy.json` | 2026 구글설문 44건 이관 자료 ← `python3 tools/make-legacy.py tools/legacy-source.txt data/legacy.json` |

**화면 배치**: 1024px 이상은 `.shell` 그리드(왼쪽 사이드바 탭 + 넓은 본문), 선생님 요청서는 2단(`.w-grid` 왼쪽 1~3 / 오른쪽 요약 `drawSum`·4~6·보내기, 따라 내려옴). 그보다 좁으면 위 알약 탭 + 한 줄.

빌드 도구 없음. 고치고 푸시하면 GitHub Pages 에 그대로 올라간다.
**Pages 는 최대 10분 캐시** → js/css 를 고치면 html 세 개의 `?v=날짜+글자`를 함께 올린다 (예 `20261216a` → `20261216b`).

## 2. 상태 흐름

```
선생님 보내기 → [new 접수]
   [new] → [prog 처리중]  ← 처리자가 자세히를 열면 저절로(seen 도 함께, 기록 '처리자 확인 → 처리중'). 선생님 취소는 그 전까지만
   [new|prog|hold] → [done 완료]  ← 조치결과 필수, 사진 선택(최대 3장, fph)
   [done] → [closed 종결]  ← 선생님 👍 / 처리자 🔒 / config.auto 일 지나 자동(처리판 열 때)
   [done] → [new] 재요청(re+1, seen 지움, 텔레그램 🔁)  ← 선생님 🔁 아직 안 돼요(사유 필수)
옆길: [hold 보류](사유) · [rej 반려](사유) · [cancel 취소](선생님, new 일 때만)
다시 열기(처리자): done·closed·rej·cancel → prog
'열린 건' = new·prog·hold → 처리 대기판에 계속 남는다
```

## 3. Firebase 데이터 구조

```
secret/pin           🧰 처리자 PIN (기사님, 아무도 못 읽음, 6~30자). 쓰기 = 관리자만(처음 제외)
secret/apin          👑 관리자 PIN (pin 과 달라야 함). 처음 한 번은 처리자도 정할 수 있음(예전 데이터 넘어오기용)
hosts/{uid}          이 기기가 넣은 PIN → pin 과 같으면 처리자(STAFF), apin 과 같으면 관리자(ADMIN, 처리자 권한 포함)
adm / aadm           데이터 없음. 처리자 / 관리자만 읽기 → 로그인·관리자 확인용(staff.js whoAmI)
init / ainit         true = 처음 설정 끝 / 관리자 PIN 정해짐 (누구나 읽기, 관리자만 쓰기)
규칙에서 관리자만: config 쓰기, init·ainit, PIN 바꾸기, reqs·logs·photos 지우기(삭제)
config               {tg?:'이름:번호,… 텔레그램 받는 사람', locs:'줄바꿈 목록 — # 학급 / # 특별실 / # 일반실 같은 #줄은 묶음 제목(없으면 guessLocGroup 으로 이름 보고 나눔)', devs:{키:{l,i,o,s:'증상|증상'}}, names:'정보담당,기사님', auto:3, gas:'GAS 웹앱 주소', school, migAt?, at}
seq                  마지막 접수번호. 선생님은 +1 만(트랜잭션), 처리자는 아무 값(이관 때 +N)
reqs/{id}            {no, loc, locD?, dev, sym('증상 · 증상'), txt?, urg, name, by(uid|'legacy'), at, up, st,
                      seen?, seenBy?, plan?('YYYY-MM-DD'), res?, resBy?, resAt?, why?, ph, fph?, re?, cAt?, old?(이관 원래 표기), mig?}
                     선생님(by=uid): 만들기(st=new) + up·st(done→closed|new, new→cancel)·re(+1)·cAt·seen/seenBy 지우기만
logs/{id}/{키}        {at, who, a(new|seen|prog|hold|done|closed|rej|cancel|reopen|memo|plan|mig|edit), t?}  주인은 새 줄만
photos/{id}/{키}      {k:'q'(요청)|'f'(조치), d:'data:image/jpeg;base64,…'(≤70만 자), at}  선생님은 자기 요청에 q 만, 새로만
_rv/{RULES_VER}      데이터 없음. 규칙 버전 확인용
```
- 사진은 목록(reqs)과 따로 둬서 **자세히 열 때만** 받는다(휴대폰 데이터·무료 한도 아끼기).
- 새 요청은 `update('', {reqs/id, logs/id/k, photos/id/k…})` 한 번에. 규칙의 photos·logs 주인 확인은 `newData.parent().parent().parent()` 로 같은 저장 안의 reqs 를 본다.
- 이관 키는 `mig001`… (다시 넣어도 겹치지 않게). 이관 전에 들어온 요청은 번호를 N 만큼 뒤로 민다.

## 4. 텔레그램 알림 (gas/notify.gs)
- 앱 → `notify(config.gas, id, 'new'|'re'|'test')` (no-cors POST, 본문은 id·ev 뿐)
- GAS: 익명 로그인 토큰(50분 캐시)으로 `reqs/{id}` 를 읽어 **15분 안에 생긴/재요청된 건인지** 확인 → 6시간 중복 방지 → 보냄
- `morning` 트리거: 평일 8시(서울), 열린 건이 있을 때만 오래된 순 15줄 (🔴7일↑ 🟡3일↑, 👀안봄)
- **받는 사람**: Firebase `config/tg`('이름:번호,…', 처리판 ⚙️ 설정 '📨 알림 받는 사람'에서 관리자가 고침, `parseTg`) 가 먼저. 비었거나 읽기 실패면 스크립트 속성 TG_CHAT(예비용, 지우지 말 것). GAS 는 1분 캐시
- 스크립트 속성: TG_TOKEN, TG_CHAT(예비 받는 사람), FB_CODE, APP_URL, ADMIN_NAME(선택, 기본 정보담당)
- 🔔 시험 알림: 받는 사람 골라서(`notify(gas,'','test',to)`, GAS 는 사람마다 1분에 한 번)
- 📡 번호 찾기: 처리판 → GAS `doGet?ev=chats&cb=` (JSONP, getUpdates 최근 24시간, 10초에 한 번)
- ✅ 완료 · 🔒 종결 알림: 처리자 완료(`done`)·처리자 종결·선생님 👍(`closed`) 때 notify → GAS `finish` — 관리자 이름(ADMIN_NAME, 기본 정보담당)에게만, 관리자 본인·'자동'이 한 건 안 보냄, 15분 안·한 번만
- 📨 다시 알림(관리자): 처리 대기판 단추·자세히 창 → `notifyResend(gas, ids, to)` → GAS `resend` — 열린 건만, 20건, 30초에 한 번, to = TG_CHAT 이름(빈칸=모두). 처리자 이름(config.names)과 TG_CHAT 이름을 똑같이

## 5. 고칠 때 지킬 것
- 코드 응답은 **전체 파일**로. 주석은 한국어로 "무엇을, 왜". 화면 문구는 존댓말, 짧게.
- 새 필드를 만들면 `database.rules.json` 도 함께(`$other: false` 라 빠뜨리면 저장이 거절됨) → `_rv` 버전·`RULES_VER` 올리고 사용자에게 **규칙 다시 게시**를 알린다.
- 봇 토큰·PIN 을 저장소에 넣지 않는다(공개 저장소).
- 선생님 화면 ✍️ 요청하기는 목록이 바뀌어도 **통째로 다시 그리지 않는다**(적던 글이 지워짐) → `render(true)` 는 중복 안내(`dupCheck`)만 고친다.
- 처리자 설정 탭도 config 가 바뀔 때 다시 그리지 않는다(고치던 값 보호).
- Firebase SDK 가 거부하는 것: 한 update 안 겹치는 경로, `undefined`, 키의 `. # $ [ ] /`. 지우기는 `null`.
- 완료 처리 사진은 요청마다 합쳐서 3장(fph ≤ 3) — 재요청 뒤 다시 완료할 때 남은 장수만 받는다.

## 6. 기기 장부 (ledger.html)

```
ldg/devs/{id}        기기 한 대 {t(pc|nb|monitor|tv|board|proj|print|copier|etc), st(unk 미확인|ok 확인됨|keep 보관|cand 불용 검토|gone 불용 완료),
                     loc?, seat?(자리·직책), no?, mk?, md?, sn?, yr?, mfg?, acq?(취득일 = 내용연수 기준), price?, rent?, fix?, memo?, ph?, at, up}
ldg/dlogs/{id}/{키}   기기 이력 {at, who, a, t?}   선생님은 새 줄(sub·rep·toner)만
ldg/dph/{id}         라벨 사진 {d, at}            기기 카드를 열 때만 받는다
ldg/places           실 목록(배열) [{n, g(학급|특별실|일반실), seats?:[직책…]}]
ldg/life/{종류}       내용연수 표 {y, ok?, src?}    조달청 고시 「내용연수」 별표 1. 숫자를 코드에 못 박지 않는다
ldg/apv              관리자만 읽음 {ap:{실 이름:AP 번호}, pv:{기기 id:프라이버시아이}}
ldg/loans/{id}       노트북 대여 {who, mk?, from?, to?(반납일), dev?, memo?, by?, at}
ldg/subs/{id}        선생님 제출 {dev?, loc, t, seat?, v:{mk,md,sn,yr,memo}, ph?, who, by, at} → 관리자가 반영하면 지운다(+ ldg/sph/{id} 사진)
ldg/round            학년도 조사 {y, at}           관리자만 씀
ldg/ureqs/{id}       토너·대여 신청 {k(toner|loan), dev?, loc?, t, txt?, qty?, md?, from?, to?, nbm?, who, by, at, st(new|done|no|cancel), res?}
reqs/{id}.did        수리 신청은 따로 만들지 않고 **기존 수리요청(reqs)에 기기 번호(did)를 달아** 접수한다(seq·logs·텔레그램 그대로)
```
- **사진 여러 장**(2026-12-29): 기기 한 대에 4장까지(`MAX_SHOTS`). 첫 장은 예전 자리(`ldg/sph/{id}`·`ldg/dph/{id}`), 둘째 장부터 `ldg/sphx/{id}/p1~p3`·`ldg/dphx/{id}/p1~p3`, 장수는 `subs.pn`·`devs.pn`(2~4일 때만). 목록은 첫 장만 받고 전부는 `DB.photosAll`. 글자 읽기(Gemini)는 모델명·시리얼을 아직 모를 때만 부른다. 규칙 게시 전이면 `addSub` 이 첫 장만으로 다시 보낸다.
- **같은 제품 고르기**(`sameCands`): 같은 실·같은 종류 기기 가운데 제조사·모델을 아는 것(장부 값 + 아직 반영 안 된 제출)을 골라 제조사·모델·연식만 따라 넣는다. 시리얼은 안 따라간다. 메모가 비면 '「○○」와 같은 제품'을 적는다.
- **학년도 조사**(`ldg/round {y, at}`, 2026-12-29): ⚙️ 관리 → [새 학년도 조사 시작] = 지금 장부 CSV 를 내려받고 `ok → unk` 로만 돌린다(정보·사진·이력·보관·불용은 그대로). 선생님은 `lg_me.ry` 가 학년도와 다르면 우리 반·맡은 실을 한 번 다시 확인하고, 미확인 기기는 '작년 정보 / ✅ 올해도 있어요', 새 기기는 [➕ 기기 추가]. 되돌리는 단추는 없다.
- **학급 이름 한꺼번에 바꾸기**(`openClassMap`): 새 학년도에 교실·기기는 그대로이고 들어오는 학급만 바뀔 때. 학급 묶음 실의 새 이름을 한 화면에서 적는다. 맞바뀌는 이름이 섞이지 않게 임시 이름(`\u0001n`)을 거쳐 두 번에 옮기고 한 번에 저장한다. 수리 요청의 장소 목록(`config.locs`)·교실 QR 은 따로다.
- **종류 고치기**: 촬영 창에서 있던 기기도 종류를 고를 수 있다(선생님은 제출 `subs.t` 로, 관리자가 반영하면 `devs.t` 가 바뀜). 관리자 ✏️ 고치기 창에도 종류 칸.
- **찍어 둔 사진 고르기**: 촬영 창의 `#shotG`(capture 없음, 여러 장) — 카메라 단추(`#shotF`)와 따로.
- **토너 신청은 뺐다**(2026-12-29): 수리 요청 화면(프린터·복사기)과 겹쳐서 단추를 없앰. `openToner` 와 신청함의 토너 처리(`ureqs.k='toner'`)는 예전 신청을 위해 남겨 둠.
- **노트북(관리자)** `drawNbAdmin`: 들어온 대여 신청 → 연결 안 된 대여 → 빌려줄 수 있음(모델별 묶음, 번호 칩 = 바로 대여) → 대여 중(늦은 것 먼저, 며칠째·반납 예정) → 전체 목록(접힘). 반납 예정일은 신청을 받아 줄 때 대여 메모에 '반납 예정 YYYY-MM-DD'로 남기고 `loanDays` 가 읽는다. 선생님 노트북 탭은 빌려줄 수 있는 모델만 보인다.
- **기기 지우기**(관리자, 2026-12-30): 🗂️ 목록 → 실을 열면 줄마다 🗑️, 기기 카드에도 [🗑️ 지우기]. `askDelDev` 가 확인받고 `DB.delDev` → `commit` 이 `devs` 와 함께 `dph·dphx·dlogs` 도 지운다. 잘못 넣은·겹치는 기기용(버리는 기기는 상태를 불용으로). 빌려준 노트북은 반납 전에는 못 지운다. 수리 요청 기록(`reqs`)은 남는다.
- **기기 추가 때 겹침 안내**: [➕ 기기 추가] 창에서 고른 종류와 같은 미확인 기기가 그 실 목록에 있으면 노란 안내와 [✅ ○○ 확인하기] 단추를 보여 준다(막지는 않는다) — 있던 기기를 새로 추가해 겹치는 일이 많았다.
- **한꺼번에 확인**(`bulkGroups`·`openBulk`, 2026-12-30): 한 실에 같은 종류가 `BULK_MIN`(5)대 이상이고 미확인이 남아 있으면 🏠 내 교실에 [한꺼번에 확인] 띠. 기준 제품(`sameCands` 후보 또는 '모델은 모르겠어요') → 남은 기기 전체 선택·골라서 체크 → 한 번에 제출(기기마다 `addSub` 한 건씩, 시리얼은 안 넣음). 모델을 적어 한 대를 제출하면 나머지를 한꺼번에 할지 바로 묻는다. 관리자 화면에서는 바로 장부에 넣는다.
- **모두 반영**(`applySub`, ⚙️ 관리 `#subAll`): 있던 기기를 확인한 제출만 차례로 반영한다. 새 기기 추가 제출은 겹칠 수 있어 하나씩 본다.
- **관리자 들어가기**(2026-12-29): 👑 를 누르면 **항상 관리자 PIN** 을 묻는다. 수리 처리판에 로그인된 기기(`hosts` 에 관리자 PIN 이 이미 있음)라도 그냥 들여보내지 않는다. 통과 표시는 `sessionStorage` `lg_ok`(창을 닫으면 사라짐, 새로 고침은 유지), [선생님 화면]으로 나가면 지운다. PIN 을 넣기 전에는 `ldg/apv` 도 받지 않는다. 실제 쓰기 권한은 여전히 규칙(`hosts`)이 정한다 — 이것은 화면 잠금이다.
- **진행률**(2026-12-30 점검): 선생님 🏠 내 교실은 제출해 둔 것(`subbedIds`)도 '한 것'으로 센다(다 하면 '✅ 다 했어요'). 관리자 🗂️ 목록의 실 카드는 '확인 c / n · 제출 w', 맨 위에 반영 대기 대수와 아직 손대지 않은 실 이름을 보여 준다.
- **상태 흐름**: 조사 자료에서 옮긴 기기는 `unk` → 선생님 ✅ 확인(제출 `subs`) → 관리자 [장부에 반영] → `ok`. 관리자가 직접 확인하면 바로 `ok`. '수리 중'은 저장하지 않고 `reqs` 에 `did` 로 열린 건(new·prog·hold)이 있으면 화면에서 붙인다.
- **쓰는 방법 두 가지**(ledger-db.js): 선생님은 `addSub·addReq·cancelReq·addRep` 가 정해진 칸에 바로 쓴다. 관리자는 화면이 `S` 를 먼저 고치고 `render()` 때마다 `commit()` 이 서버에서 받은 모습(SNAP)과 **달라진 기록만** 한 번에 쓴다 → 관리자 기능을 더할 때는 `S` 만 고치고 `render()` 하면 저장된다. `commit` 은 그 칸을 한 번이라도 받은 뒤에만 쓴다(빈 값으로 덮어쓰기 방지).
- **내용연수 기본값**(`DEF_LIFE`, 2026-12-29): 조달청 고시 별표 1(2025.1.1. 시행, 제2024-30호)에서 옮김 — 데스크톱 5·노트북 6·모니터 5·TV 9·프로젝터 9·복사기 6, 전자칠판 8·프린터 6 은 '확인 전'(분류에 따라 7·5). 경남 도움자료에는 품목별 표가 없고 '조달청 고시 직접 확인'만 안내한다. `src` 는 80자까지 저장, `note` 는 코드에만.
- **내용연수**: 취득일(`acq`)이 있으면 날짜까지, 없으면 연식(`yr`)으로 계산하고 '추정'이라고 표시. 지나도 쓸 수 있으면 계속 쓰는 것이 원칙이라 '불용 검토 가능'으로만 보여 준다.
- **자리(직책) 바꾸기**(`seatDev`, 관리자, 2026-12-30): 기기 카드 [🪑 자리(직책) 바꾸기] — 그 실의 자리 칩을 누르거나 새로 적는다. 비우면 함께 쓰는 기기. ✏️ 고치기 창의 자리 칸으로도 된다.
- **자리(직책)**: 기기의 `seat` 과 `places[].seats` 를 합쳐 보여 준다. '학생 01'~'학생 34'처럼 끝 번호만 다른 자리는 한 묶음(`seatKey`). 직책 이름은 숫자로 끝나면 안 된다.
- **선생님 설정**(성함·우리 반·맡은 실·직책)은 그 기기의 `lg_me`(localStorage)에만 둔다. 서버에 사람 명단을 만들지 않는다.
- **조사 자료는 저장소에 올리지 않는다**(공개 저장소). ⚙️ 관리 → 처음 한 번 `기기장부-가져오기.json` 파일을 골라 넣는다(`importSeed`, 장부가 비어 있을 때만).
- **라벨 사진 글자 읽기**: `DB.R.readLabel` → `FB.ai`(fb.js, Firebase AI Logic·Gemini Developer API, 이수증 모음함과 같은 방식). `config.js` 의 `FB_APP_ID`(웹 앱 ID — 없으면 SDK 가 `no-app-id` 로 거절)와 `APP_CHECK_KEY`(reCAPTCHA Enterprise 키 ID)가 **둘 다** 있을 때만 켜지고, 비어 있으면 사진만 붙는다. 답은 제조사·모델·시리얼·연식 네 칸만 받아 길이·모양을 확인한 뒤 칸에 채우고, 손으로 먼저 고른 값은 덮어쓰지 않는다. 20초 넘으면 기다리지 않는다. 콘솔 준비 순서: reCAPTCHA 키(웹, 체크박스 끔, 도메인 `isbg9493-pixel.github.io`) → App Check 에 웹 앱 등록 → AI Logic 에서 Gemini Developer API 시작.
- **아직 연결 안 한 것**: 물품대장(취득일) 합치기, 수리 요청 화면(index.html)에서 기기 고르기, 토너·대여 신청 알림.
- 선생님 화면에는 전체 현황·목록 탭을 두지 않는다(자기 실과 신청만).

## 디자인 기준 (2026-12-20 Apple 디자인 검토)
- 손가락으로 누르는 기기(`@media (pointer:coarse)`)에서는 `.btn.sm`·머리말 버튼·탭·작은 칩도 높이 44px 이상(base.css 끝). 버튼·라벨 안 `small` 은 12.5px 아래로 내려가지 않는다. (2026-12-29 휴대폰 점검: 360·390px 에서 가로 넘침·확대되는 입력칸 없음)
- 흰 글씨 버튼·배지는 배경 대비 4.5:1 이상. 밝은 초록·민트·주황·분홍 바탕에는 진한 글씨를 쓰거나 바탕을 어둡게 한다.
- 학생 화면에서 확대 막기(user-scalable=no, maximum-scale=1) 금지. 꼭 막아야 하면 이유를 이 파일에 적는다.
- 본문 글씨 16px 이상, 보조 글씨도 12px 이상(가능하면 13px).
- 교실 TV 화면 글씨는 clamp()로 화면 크기에 맞춰 키운다.
