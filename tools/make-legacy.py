# -*- coding: utf-8 -*-
"""
구글설문 결과시트(내려받은 글) → data/legacy.json

처리자 화면 ⚙️ 설정 → [기존 구글설문 데이터 가져오기]가 이 파일을 읽어 Firebase에 한 번 넣는다.
실행: python3 tools/make-legacy.py tools/legacy-source.txt data/legacy.json

- 상태: 조치완료·해상도 해결·정상작동 → 종결 / 조치중·월요일 예정 → 처리중 /
        그 밖의 글(신도리코 문의 등) → 보류(원래 글을 사유로) / 빈칸 → 접수(아직 처리 안 됨)
- 기기: 증상 글의 낱말로 짐작한다(프린터 → 인터넷 → TV → 모니터 → 전화 → 프로그램 → 컴퓨터 순서)
- 장소 바로잡기: 글에 '위치 강당'이라고 쓴 건은 장소를 강당으로(FIX_LOC)
- 원래 상태 글은 old 에 그대로 남긴다
"""
import csv, io, json, re, sys
from datetime import datetime, timezone, timedelta

KST = timezone(timedelta(hours=9))

def parse_ts(s):
    # '2026. 2. 25 오전 11:37:35'
    m = re.match(r'(\d{4})\.\s*(\d+)\.\s*(\d+)\s*(오전|오후)\s*(\d+):(\d+):(\d+)', s.strip())
    if not m:
        raise ValueError('시각 모양이 낯섦: ' + s)
    y, mo, d, ap, h, mi, se = m.groups()
    h = int(h) % 12 + (12 if ap == '오후' else 0)
    return int(datetime(int(y), int(mo), int(d), h, int(mi), int(se), tzinfo=KST).timestamp() * 1000)

DEV_RULES = [
    ('print', ['프린터', '복사기', '스캔']),
    ('net', ['와이파이', '인터넷']),
    ('tv', ['TV', '티비', '텔레비전']),
    ('monitor', ['모니터', '해상도', '듀얼']),
    ('phone', ['내선', '전화']),
    ('sw', ['엑셀', '앱', '메신저', '업무포털', '코덱', '웨일', '지킴이', '바이러스', '윈도우', '오디오', '소리']),
    ('pc', ['컴퓨터', 'PC', '본체', '부팅', '절전']),
]

def guess_dev(text):
    for key, words in DEV_RULES:
        if any(w in text for w in words):
            return key
    return 'etc'

DONE = {'조치완료', '해상도 해결', '정상작동'}
PROG = {'조치중', '월요일 예정'}
FIX_LOC = [('위치 강당', '강당')]
HAND = {'정보담당': '정보담당', '기사님': '기사님'}

def main(src, dst):
    lines = open(src, encoding='utf-8').read().splitlines()
    body = [l for l in lines if l and not l.startswith('## ')]
    rows = list(csv.reader(io.StringIO('\n'.join(body))))
    rows = [r for r in rows[1:] if r and r[0].strip()]   # 머리줄·안내줄(빈 시각) 빼기
    out = []
    for i, r in enumerate(rows, 1):
        r = (r + [''] * 5)[:5]
        ts, loc, txt, st0, hand = [c.strip() for c in r]
        at = parse_ts(ts)
        who = HAND.get(hand, hand or '')
        for word, real in FIX_LOC:
            if txt.startswith(word):
                loc = real
        q = {
            'no': i, 'loc': loc[:40], 'dev': guess_dev(txt), 'sym': '구글설문 이관',
            'txt': txt[:1000], 'urg': False, 'name': '(구글설문)', 'by': 'legacy',
            'at': at, 'up': at, 'mig': True, 'ph': 0, 'fph': 0,
        }
        log = [{'at': at, 'who': '(구글설문)', 'a': 'new'}]
        if st0:
            q['old'] = st0[:100]
        if st0 in DONE:
            q['st'] = 'closed'
            q['res'] = '조치완료 (구글설문 기록)' if st0 == '조치완료' else st0
            if who: q['resBy'] = who
            q['resAt'] = at; q['cAt'] = at
            q['seen'] = at; q['seenBy'] = who or '이관'
            log.append({'at': at, 'who': who or '이관', 'a': 'done', 't': q['res']})
        elif st0 in PROG:
            q['st'] = 'prog'
            q['seen'] = at; q['seenBy'] = who or '이관'
            log.append({'at': at, 'who': who or '이관', 'a': 'prog', 't': '구글설문 표기: ' + st0})
        elif st0:
            q['st'] = 'hold'; q['why'] = st0[:200]
            q['seen'] = at; q['seenBy'] = who or '이관'
            log.append({'at': at, 'who': who or '이관', 'a': 'hold', 't': st0})
        else:
            q['st'] = 'new'
        log.append({'at': at + 1, 'who': '이관', 'a': 'mig', 't': '구글설문 결과시트에서 옮김'})
        out.append({'req': q, 'log': log})
    json.dump({'from': '한려초 2026학년도 기기수리 요청서(응답)', 'count': len(out), 'items': out},
              open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    from collections import Counter
    print(len(out), '건', Counter(x['req']['st'] for x in out), Counter(x['req']['dev'] for x in out))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
