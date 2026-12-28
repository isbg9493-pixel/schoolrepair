/**
 * 기본 Firebase 연결 정보 (우리 학교용)
 *
 * setup.html 연결 시험이 끝나면 나오는 "연결 코드"(apiKey.projectId.region 모양)를 아래 따옴표 안에 붙여 넣으면,
 * 주소 뒤에 ?fb=... 를 붙이지 않아도 이 Firebase로 바로 연결된다.
 *
 * 비워 두면: 주소의 ?fb=... → 이 기기에 저장된 값 순서로 찾는다.
 * 이 값은 비밀이 아니다(브라우저에 어차피 보이는 값). 보안은 database.rules.json이 지킨다.
 */
window.DEFAULT_FB = 'AIzaSyB8suzDx9adcpuwZp4a3zjKIIFeS1mHOkk.schoolrepair-1f7b4.asia-southeast1';

/**
 * Gemini(Firebase AI Logic) — 기기 장부에서 라벨 사진의 글자를 읽을 때 쓴다.
 *
 * FB_APP_ID: Firebase 콘솔 > 프로젝트 설정(톱니) > 일반 > 내 앱(웹)의 appId ('1:숫자:web:글자' 모양).
 *   연결 코드(apiKey.projectId.region)에는 없는 값이라 따로 적는다. Gemini·App Check 는 이 값이 있어야 동작한다.
 * APP_CHECK_KEY: Google Cloud 콘솔 > 보안 > reCAPTCHA 에서 만든 웹 키 ID('6L'로 시작, 체크박스 문제는 끔).
 *   둘 중 하나라도 비워 두면 글자 읽기를 하지 않고 사진만 붙는다(나머지 기능은 그대로).
 *   두 값 모두 비밀이 아니다. 우리 페이지에서 온 요청인지 확인하는 표지일 뿐이고, Gemini API 키는 Firebase 안에만 있다.
 * GEMINI_MODELS: 앞에서부터 시도하고, 없어졌거나 한도를 넘으면 다음 모델로 넘어간다.
 */
window.FB_APP_ID = '1:88948208272:web:2284e2079f525b9cbbde15';
window.APP_CHECK_KEY = '6Ldro1EuAAAAAKb8qHp3yEzlFoKW_-Ti2Ztw7FoW';
window.GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
