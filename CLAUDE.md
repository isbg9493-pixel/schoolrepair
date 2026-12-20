# CLAUDE.md — 기기 수리 요청 (Firebase + GitHub Pages, 저장소 schoolrepair)

한려초 정보화기기 고장 접수·처리 웹앱. 예전엔 구글 설문 → 결과시트를 정보담당과 업체 기사가 보고 처리했는데,
요청이 **택배 배송조회처럼 상태를 갖고 움직이게** 바꿔서 빠지는 요청이 없게 하는 것이 목표.
만능 투표(adsvote)와 같은 구조·규칙(익명 로그인 + `secret/pin` + `hosts/{uid}` 관리자 인정, `?v=` 캐시 꼬리표, setup.html 연결 안내).

## 1. 한눈에 보기

| 파일 | 하는 일 |
|---|---|
| `index.html` + `js/teacher.js` + `css/teacher.css` | **선생님**. ✍️ 요청하기(장소(학급·특별실·일반실 묶음, `cfg.locGroups`) → 기기 → 증상 여러 개(고르면 💡 먼저 해 볼 것 — common.js `TIPS`·`tipsFor`, 보낸 뒤 화면에도) → 자세히 → 사진 3장 → 급함 → 이름 → 확인창 → 보내기) · 📋 내 요청(uid 로 찾음, 진행 단계 표시, 완료면 [👍 해결됐어요]/[🔁 아직 안 돼요], 접수면 [요청 취소]) · 🏫 전체 현황(열린 요청 + 🗂️ 지난 기록 찾기 — 🔎 단추·Enter, 많이 나온 장소 칩, 20개씩 더 보기). `?loc=장소` 면 장소를 미리 고름(교실 QR). 같은 장소·기기에 열린 요청이 있으면 ⚠️ 안내(보내기는 막지 않음). 이름은 `rp_name` 에 기억 |
| `staff.html` + `js/staff.js` + `css/staff.css` | **처리자(업무담당·기사님)**. PIN + 이름 고르기 로그인 — 👑 관리자 PIN(설정·삭제·가져오기·PIN 바꾸기) / 🧰 처리자 PIN(기사님, 처리 대기·전체 기록만, ⚙️ 탭 숨김). 관리자 PIN 이 없던 예전 데이터면 대기판에 '관리자 PIN 정하기' 안내(`setAdminPin`). 📥 처리 대기(요약 5칸, 필터, 급함 → 오래된 순, 경과일 배지, 미확인 빨간 점) · 🗂️ 전체 기록(🔎 찾기·상태·기간, CSV 받기) · 이관 전이면 대기판·전체 기록에 📦 가져오기 안내 · ⚙️ 설정(주소·교실 QR 인쇄·텔레그램 GAS 주소·장소·기기/증상·처리자 이름·자동 종결 일수·학교 이름·PIN 바꾸기·📦 구글설문 가져오기·🛡️ 규칙 확인). `?id=` 면 그 요청을 바로 엶(텔레그램 링크) |
| `setup.html` + `js/setup.js` + `css/setup.css` | 다른 학교 공유용: `#guide` 소개 / `#connect` Firebase 연결 → 처리판 주소 |
| `js/common.js` | 공통(일반 스크립트): fbReady·toast·store·esc·openModal·**ask**(확인창, 글 칸·빠른 칩), **STATUS·ACT**, 기본 장소·기기·증상(`DEF_LOCS`, `DEF_DEVS`), `cfgOf`, `devOf`, 날짜(`fmtDT`, `daysSince`, `ago`, `ageBadge`), `viewSt`, `reqLine`, **`TIPS`·`tipsFor`**(기기 → 증상 → 먼저 해 볼 것, 없으면 다른 기기의 같은 증상 → 기기 기본 `_`), **`shrinkPhoto`**(긴 변 1280 JPEG, 69만 자 넘으면 더 줄임), **`notify`**(GAS 로 id 만 보냄), CSV 도구 |
| `js/fb.js` | Firebase 연결(모듈). 다른 파일은 `window.FB` 만 쓴다. 저장 키 `rp_fb`. `FB.onLast(p, n, cb)` = at 순 최근 n개, `FB.key(p)` = push 키만 |
| `js/config.js` | `DEFAULT_FB` 연결 코드 (비밀 아님) |
| `database.rules.json` | 보안 규칙. **바꾸면 콘솔에 다시 게시** + 맨 끝 `_rv/{버전}` 과 staff.js `RULES_VER` 을 함께 올린다 |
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

## 디자인 기준 (2026-12-20 Apple 디자인 검토)
- 흰 글씨 버튼·배지는 배경 대비 4.5:1 이상. 밝은 초록·민트·주황·분홍 바탕에는 진한 글씨를 쓰거나 바탕을 어둡게 한다.
- 학생 화면에서 확대 막기(user-scalable=no, maximum-scale=1) 금지. 꼭 막아야 하면 이유를 이 파일에 적는다.
- 본문 글씨 16px 이상, 보조 글씨도 12px 이상(가능하면 13px).
- 교실 TV 화면 글씨는 clamp()로 화면 크기에 맞춰 키운다.
