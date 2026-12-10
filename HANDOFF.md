# 하이브리드 체력 프로그램 — 프로젝트 인수인계 문서

다른 AI 코딩 도구/세션이 처음부터 맥락을 파악할 수 있도록 쓴 문서입니다.

## 1. 프로젝트 개요

- **무엇**: 중1 2학기 '하이브리드 체력 프로그램 설계 및 수행' 단원(5~6차시)용 웹앱. 학생이 일상 자가진단 + 간이측정으로 자기 체력을 진단하고, 학교 평균 대비 위치를 보며 약점 부위를 고른 뒤, 동작 5칸(칸마다 부위 선택)으로 된 설계도를 작성·제출한다.
- **평가 연계**: 설계 14점은 이 앱의 설계도로 채점(5항목 × 2점 = 10점 → 환산), 수행 6점은 교사 관찰(2회).
- **PRD 개정 (2026-11-10)**: 처음 PRD는 '약점 동작 3 + 그 외 2' 고정 칸 + 6항목 채점(②만 4점)이었는데, 개정판에서 ① 동작 5칸마다 부위(상체 밀기/상체 당기기/코어/하체 지구력/하체 순발력)를 고르고 약점 부위와 같은 동작은 색칠해 비중을 보여 주며 ② 자세와 안전을 칸 분리 ③ 채점 5항목 각 2점 + 새 환산표로 바뀌었다. 지금 코드는 개정판 기준. 진단 기록(자가진단·측정·평균 대비 위치)은 **점수에 넣지 않는다.**
- **누구를 위해**: 비개발자 교사가 실제 학급(태블릿, 체육관·교실)에서 운영.
- **원본 기획서**: 교사가 준 PRD(구글 앱스크립트 + 구글 시트 기준). 처음엔 PRD대로 앱스크립트로 만들었다가, 교사 요청으로 **기존 앱들(새싹책방·양궁·캐치볼)과 같은 React + Vite + Supabase + GitHub Pages 구조**로 다시 만들었다. 인증·RPC·오프라인 큐·PWA 설정은 `level-up-archery` 저장소 패턴을 그대로 따랐다.

## 2. 기술 스택

```
React 19 + Vite 8, 단일 페이지 앱 (라우터 없음, state로 화면 전환)
Supabase (Postgres + Anonymous Auth) — 이 앱 전용 프로젝트
vite-plugin-pwa (양궁 앱과 같은 NetworkFirst 전략)
xlsx — 명렬표 파일 읽기, 일람표 내보내기 (교사 화면에서만 동적 import)
```

**인증**: 학생·교사 모두 내부적으로 Supabase **익명 세션**. 로그인 화면에 들어올 때 `ensureFreshAnonSession()`(signOut → signInAnonymously)으로 새 세션을 받고, 신원 확인은 SECURITY DEFINER RPC 안에서 한다.
- 학생: `student_login(학번, 이름)` — PRD대로 PIN 없음. 명렬표와 공백 무시하고 정확히 일치해야 함. 성공하면 `roster.auth_user_id = auth.uid()`. **한 학생 = 한 세션**이라 다른 기기에서 로그인하면 이전 기기 저장은 "로그인 정보를 찾을 수 없어요"로 막히고, 화면에 다시 로그인 안내가 뜬다(미전송 입력은 그 기기 큐에 남음).
- 교사: 아이디+비밀번호(bcrypt). `teacher_sessions` 테이블이라 여러 기기 동시 로그인 가능. 첫 계정은 가입 코드 없이, 이후는 `app_settings.signup_code` 필요.

**환경변수**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (`.env.example`). 배포 시에는 `.github/workflows/deploy.yml`에 직접 적는다(publishable key는 공개용).

## 3. 화면 구조

```
App.jsx  RoleGate(학생/선생님) → StudentLoginGate → StudentApp   /  AdminTab
StudentApp   상단 단계 버튼 5개 (앞 단계 완료 시 열림)
  1 자가진단      DiagStep      6부위 × 5문항(30문항), 쉽다/가끔 힘듦/자주 힘듦
  2 측정 기록     MeasureStep   읽기 전용. 교사가 불러온 팝스 기록(셔틀런·푸시업·당기기·악력·플랭크·멀리뛰기·유연성) + 1km. 빈 값은 '기록 없음'
  3 진단 결과     ResultStep    부위별 [자가진단 막대 | 측정 기록의 같은 성별 1학년 평균 대비 위치] + 약점 1~2개·이유(10자 이상)
  4 동작 라이브러리 LibraryStep  3D 움직임 교과서(squat-coach 저장소 textbook/) 새 창 링크만. 열면 '봤음' 기록 → 설계도 열림
  5 설계도        DesignStep    상단 고정 약점·이유·약점 동작 비중(n/5칸), 비중 막대, 동작 5칸(동작명·부위·근육·자세·안전·일상 활용·순서·횟수/시간,
                                약점 부위 동작은 주황색), 구성, 진행 순서·예상 시간 미리보기, 임시저장/최종 제출
AdminTab  교사 로그인/가입 → 반 선택 + 탭 7개
  진행 현황 / 이탈·의심 입력 / 학생 상세·채점(AdminGrade) / 수행 기록 / 학교 평균 / 명렬표·설정·일람표
```

## 4. 파일 지도

```
src/
  App.jsx                  역할·세션 셸
  index.css                디자인 토큰 + 유틸 클래스 (양궁 앱과 같은 클래스 이름: card, field, btn btn-primary, msg msg-error …)
  lib/
    content.js             ★ 문항·측정 항목·설계 동작 부위(MOVE_AREAS)·채점 항목(SCORE_ITEMS) 정의 — 내용 바꿀 때 여기만
    roster.js              명렬표·팝스 시트 붙여넣기 해석 (머리글로 열 찾기, 학번 생성, 최고 기록·빈 값 처리, 1km '350'=3:50)
    design.js              설계도 빈칸 검사·약점 동작 비중(weakShare)·예상 시간·환산표·완료 판정·1km 파싱 (순수 함수, schema.sql 과 같은 규칙)
    api.js                 모든 Supabase RPC 래퍼. 네트워크 오류는 err.network=true
    offlineQueue.js        학생 저장 큐 (양궁 앱 방식 + 학번별 분리)
    session.js / supabaseClient.js / useOnlineStatus.js
  components/
    StudentApp.jsx         상태 로드·오프라인 병합·단계 잠금·저장 상태 표시·설정 폴링(20초)
    StudentSteps.jsx       Diag/Measure/Result/Library 단계
    DesignStep.jsx         설계도 + 화면 보안(useGuard)
    AdminTab.jsx           교사 로그인·셸
    AdminTables.jsx        진행 현황·이탈 기록·수행 기록 표
    AdminGrade.jsx         학생 상세 + 설계 채점 패널(충족/부분/미흡 클릭 즉시 저장)
    AdminSetup.jsx         학교 평균·열기/닫기·명렬표 등록·일람표
    ui.jsx                 Modal, useToast, useHeaderHeight
supabase/schema.sql        전체 스키마 + RPC (다시 실행해도 안전)
```

## 5. DB 요약 (`supabase/schema.sql`)

| 테이블 | 용도 |
|---|---|
| `teachers`, `teacher_sessions` | 교사 계정, 익명 세션 ↔ 교사 연결 |
| `app_settings` (1행) | 진단 열기/설계 열기, 의심 입력 기준(기본 20자), 평균 기준값 jsonb, 교사 가입 코드 |
| `roster` | 명렬표(학번 PK, 반, 번호, 이름, 성별, 1km 원문·초), `auth_user_id` |
| `diagnoses` | 30문항 응답 int[], done |
| `measures` | 팝스 기록 jsonb {shuttle, pushup, pull, grip, plank, jump, sitreach} — 교사 불러오기로만 채움 (학생 저장 RPC 없음) |
| `weaknesses` | 약점 부위 text[], 이유, done, library_viewed |
| `designs` | 설계도 jsonb `{moves:[{name, area, muscle, posture, safety, daily, order, mode, val}×5], restMove, restRound, rounds, runDist, runWhere}`, 예상 분, 상태, 제출 시각 |
| `activity_logs` | 이탈(나간·돌아온 시각, 머문 초) / 의심 입력(입력란, 늘어난 글자 수) |
| `scores` | 설계 5항목(각 0~2), 미참여·백지, 설계합계(0~10)·환산, 수행 1·2회, 수행 점수, 총점 |

- 모든 테이블 RLS on, 직접 접근 없음. 내부 도우미(`me_student`, `assert_teacher`, `compute_averages`, `recompute_score`)는 `revoke execute`로 RPC 호출을 막았다.
- 학생 저장 RPC는 `{ok, code?, settings}`를 돌려준다. `code`: `CLOSED`(교사가 닫음 → 큐에 남겨 두고 열리면 재전송), `LOCKED`(제출됨 → 서버본으로 교체), `INCOMPLETE`(제출 시 빈칸 목록).
- **rev**: 학생 기기에서 마지막으로 고친 시각(ms). upsert의 `where 기존.rev <= 새.rev`로, 늦게 도착한 옛 저장이 최신본을 덮지 못한다. 교사 잠금 해제는 rev를 지금으로 올려서 기기의 옛 사본을 무효화.
- 환산: `design_convert`(합계 9~10→14, 8→12, 7→10, 5~6→8, 3~4→6, 0~2(제출)→4, 백지→2), `perf_convert`(4→6, 3→5, 2→4, 1→3, 미참여→2). **참여했는데 2회 합계 0점은 PRD에 없어 2점으로 처리 — 교사 확인 필요.**
- 학교 평균: 학생에게는 `get_school_averages()`로 평균·표준편차만(인원·분포·다른 학생 값 없음). 위치 표시는 (내 기록-평균)/표준편차를 ±2로 자른 막대 + "평균보다 높음/비슷/낮음" 문구, 순위·점수 없음.

## 5-1. 측정 기록 불러오기 (2026-11-25 결정)

- 측정 기록은 학생이 입력하지 않는다. 교사가 학교 팝스 시트('낙원중 팝스 통합(1학년)'의 '전체(통합)' 탭)를 통째로 복사해 명렬표 칸에 붙여넣으면, 명렬표(반·번호·이름·성별) + 측정 기록이 한 번에 등록된다.
  - 학번 열이 없으면 `1 + 반 2자리 + 번호 2자리` (1-1반 1번 → 10101). 학생은 이 학번 + 이름으로 로그인.
  - 빈 칸·'-' 무시. '최고' 칸이 0인데 1·2차가 모두 비면 기록 없음. 악력은 오른손·왼손 최고 중 높은 값. 스쿼트·50m는 값이 없어 항목에서 뺐다. '당기기'는 kg(무게)로 봄 — 교사 확인 필요.
- 1km는 수업시트의 '1키로 수행평가 1-N' 탭 기록(예: 350 = 3분 50초). 학번·1km 두 열짜리 표를 같은 칸에 올리면 이미 있는 학생에게 덧붙는다(이름이 빈 줄 = 덧붙이기, 명렬표에 없는 학번은 건너뜀). 다른 표를 다시 불러와도 이미 넣은 1km는 지워지지 않는다.
- 학교 평균: 같은 성별 1학년 평균과 비교(그 성별 기록이 5명 미만이거나 교사 기준값이 있으면 1학년 전체/기준값). 교사 화면 '학교 평균' 탭에 남·여·전체가 나온다.
- **학생 실명 데이터는 저장소에 넣지 않는다** (공개 저장소). 불러오기는 교사 화면에서만.

## 5-2. 기록 분포·상위 % (2026-11-25 교사 요청, PRD의 '순위·점수 비공개'를 교사가 바꿈)

- 학생 '진단 결과'와 교사 '학생 상세'에 종목별 기록 분포 막대그래프 + 내 위치(주황) + 평균(점선) + **상위 n%**.
  - 비교 집단은 같은 성별 1학년, 5명 미만이면 1학년 전체 (`distributions_for` — 이름 없이 값만 보냄).
  - 상위 % = (나보다 좋은 기록 수 + 같은 기록 수의 절반) / 인원. 1km는 작을수록 좋음.
- 팝스 등급: `src/lib/paps.js` 의 `PAPS_GRADE_CUTS` (중1 남/여, 항목별 [1·2·3·4등급 하한]). 교사가 지정한 기준표 페이지(dikr.co.kr 'PAPS 팝스 기준표: 초,중,고등학교 학생 체력 평가 등급')의 중1 줄을 옮김: 셔틀런·앉아윗몸앞으로굽히기·악력·제자리멀리뛰기. **그 페이지에 중학교 팔굽혀펴기 기준이 없어 푸시업 등급은 비어 있음.** 플랭크·당기기·1km는 팝스 항목이 아니라 등급 없음. 악력은 좌우 중 높은 값으로 판정.
- 순위 표시는 `rankLabel`: 상위 50% 안쪽이면 '상위 n%', 그 밖이면 '하위 (101−n)%' (상위 70% → 하위 31%). 분포표·방사형 공통.
- 교사 '학생 상세' → **학생 화면 미리보기**(`StudentPreview.jsx`): 그 학생의 지금 기록으로 학생 화면 5단계를 그대로 보여 줌. 학생용 컴포넌트를 `preview` prop으로 재사용(닫힘 안내·저장·제출 버튼·안내 팝업·이탈 기록 끔), 진단 결과는 `preload`로 교사 함수에서 받은 평균·분포를 넘겨 학생 함수를 부르지 않음. 교사가 눌러 보고 입력·제출을 체험할 수 있지만 상태는 미리보기 안에만 있고 서버에는 아무것도 저장하지 않음(이탈·의심 입력 기록도 끔, 테스트로 확인). 닫으면 원래대로.
- 방사형 그래프(`Radar.jsx`): 학생 진단 결과·교사 학생 상세에 두 개 — 측정 기록(같은 성별 1학년 중 앞서는 비율 = 100 − 상위%, 바깥일수록 좋음, 점선 = 가운데 50)과 일상 자가진단(부위별 쉬운 정도, 합계 3 = 100, 9 = 0).

## 5-3. 훈련 방식·타이머·앱 안 교과서 (2026-11-25 교사 요청)

- 움직임 교과서 '하이브리드 훈련장'(squat-coach 저장소 `textbook/train.html`)의 구성 방식을 들여옴. 설계도에서 **훈련 방식**을 먼저 고른다: 서킷 · 포타임 · AMRAP · EMOM · 타바타 · 하이록스식 (교사가 '핵심 6가지' 선택).
  - 규칙은 `src/lib/program.js` 한 곳: `FORMATS`(설명·칸), `FIELDS`(범위·기본값), `timeline()`(진행표 = 미리 보기·예상 시간·타이머 공용), `programErrors()`(빈칸 검사). 서버 `design_errors`가 같은 규칙 — 무작위 설계도 400개로 JS·SQL 결과가 모두 같은 것 확인.
  - 설계도 data 에 `format`과 방식별 칸(rounds, restMove, restRound, cap, min, every, work, rest, runM)이 평평하게 들어감. `format`이 없던 예전 설계도는 서킷으로 읽힘.
  - 타바타는 동작별 횟수 없음(시간 따름). 하이록스식은 러닝이 동작 앞마다 들어가 따로 러닝 칸 없음. 나머지는 러닝 거리·위치(라운드마다는 서킷·포타임만).
- **바로 해 보기 ▶** (`ProgramTimer.jsx`): 진행표를 타이머로 실행. 시간 칸(초 동작·휴식·EMOM·타바타)은 자동, 횟수 동작·달리기는 '다 했어요'. AMRAP은 전체 시간 안에서 동작을 돌며 라운드+동작 기록. 포타임·하이록스식은 시간 제한에서 멈춤. 신호음(WebAudio), 화면 꺼짐 방지(Wake Lock). 저장은 안 함.
- **앱 안 교과서**: 동작 라이브러리 단계에 교과서를 iframe으로 띄움(교과서는 원래 사이트에서 로드 → 앱 무게 그대로). 부위별 장면 바로가기(`TEXTBOOK_SCENES`, `hybrid.html#s-동작-장면`)와 '훈련 방식 배우기'(`train.html#learn`). 설계도 화면에도 '📖 교과서 보기' 창 — 앱 안이라 **이탈로 기록하지 않음**(iframe으로 포커스가 가는 blur는 무시). 교사 결정: 설계 중 교과서 열람 허용.

## 5-4. 설계도 화면 사양 반영 (2026-11-25, 교사 사양서)
- 용어 '약점' → **'목표 부위'** (화면 문구 전체). DB 테이블·컬럼 이름(weaknesses, areas)은 그대로.
- 목표 부위는 **드롭다운 하나**(`#wtarget`): 상체 밀기/상체 당기기/코어/하체 지구력/하체 순발력. 이유 10자 이상. SQL `save_weak` 도 이 5개 중 1개만 받는다(심폐 선택 없음).
- 동작 칸 입력 순서: 부위 → 동작명 → 근육 → 자세 → 안전 → 일상 활용(예시 placeholder). 목표 부위 동작 칸 배경 색 + "목표 부위 동작 n개 / 5개".
- 러닝 위치: 서킷·포타임은 라운드 시작/라운드 끝/동작 사이, AMRAP·EMOM·타바타는 시작 전/마지막. 예전 값 '라운드마다'는 '라운드 끝'으로 읽음(JS alias, SQL 은 둘 다 허용). 15분 넘으면 경고만(제출 막지 않음).
- 훈련 방식 6가지(서킷/포타임/AMRAP/EMOM/타바타/하이록스식)는 교사 선택으로 그대로 둠.
- 채점 보조(`src/lib/grading.js`): 항목마다 2점/1점/0점 버튼 옆에 기준·자동 집계(구체적 칸 수 = 10자 이상)·**추천** 점수. 추천은 참고일 뿐 점수는 교사가 직접 누름. 상세의 빈칸은 회색, 10자 미만은 노란색.
- 내보내기: 설정 탭 `설계도 전체 내려받기 (.xlsx)` → RPC `admin_export_designs()` — 반별 시트, 열: 반·번호·학번·이름·목표부위·선택이유·동작1~5(부위/동작명/근육/자세/안전/일상활용)·순서·횟수시간1~5·훈련방식·휴식·라운드·방식별 설정·러닝거리·러닝위치·예상시간·상태·제출시각.
- 배포된 DB 에 적용할 SQL: 이 변경분은 `save_weak`, `design_errors`, `admin_export_designs` 세 함수(schema.sql 전체 재실행해도 안전).

## 5-5. 학생 비밀번호 (2026-11-25 교사 요청)
- 학번·이름만으로는 친구 계정에 들어갈 수 있어서, **첫 로그인 때 학생이 비밀번호(숫자 6자리)를 만든다.** 다음부터는 학번·이름 → 비밀번호.
- `roster.pin_hash` (pgcrypto bcrypt). `student_login` 은 `{status:'ok'|'setPin'|'pin'|'error', message}` 를 돌려준다.
- **틀려도 잠그지 않는다** (교사 결정 2026-11-26: 수업 중 잠김으로 학생이 막히는 것을 피함). `pin_fails`·`pin_locked_until` 컬럼은 남아 있지만 쓰지 않음. 대신 숫자 6자리라도 여러 번 시도하면 맞힐 수 있으니 학생에게 짧은 비밀번호를 피하도록 안내.
- 이미 비밀번호가 있는 학생에게 `p_new_pin = true` 로 덮어쓰기 불가(그냥 'pin' 단계로 돌려보냄).
- 교사: 학생 상세 → **비밀번호 초기화** (`admin_reset_pin`) — 비밀번호 지우고 그 학생 기기 로그아웃, 기록은 그대로. 진행 현황 표에 '비밀번호' 열(✓ = 만듦).
- 한계: 첫 로그인 전에 다른 사람이 먼저 비밀번호를 만들어 버리면 막을 수 없다 → 진짜 학생이 "비밀번호가 맞지 않아요"를 보면 교사가 초기화.

## 5-6. PWA 설치 (2026-12-02)
- vite-plugin-pwa (NetworkFirst, 자동 업데이트) + manifest: lang ko, id `/hybrid-fitness/`, 아이콘 192/512 + maskable 512, `apple-touch-icon.png`(180, 꽉 찬 배경), iOS 메타 태그.
- 시작 화면 `InstallButton` (`src/lib/install.js`): `beforeinstallprompt` 를 main.jsx 에서 먼저 붙잡아 두고 크롬·엣지·삼성 인터넷은 바로 설치 창, 아이폰·아이패드는 사파리 공유 → 홈 화면에 추가 안내, 카카오톡 등 인앱 브라우저는 다른 브라우저로 열기 안내. 이미 설치된 앱으로 열면 숨김.
- 확인: 크롬 설치 가능 오류 0, 서비스 워커 scope `/hybrid-fitness/`, 오프라인에서 시작 화면 열림.

## 5-7. 실시간 현황판 · 학생 화면 실시간 보기 · 집중 모드 (2026-12-02, 파라런 '글쓰기 지킴이' 인수인계서 B·C·D 를 옮김)
- 원본은 Next.js 서버 주소였지만 이 앱은 Supabase RPC 로 바꿔 심음. 숫자는 `src/lib/mirror.js` 한곳에.
- **B 현황판** (교사 '실시간' 탭, `AdminLive.jsx`): `admin_live(반)` 을 3초마다. 상태 = 제출함 / 나가 있음 N초째(`live_status.away_since`) / 소식 없음(45초) / 보는 중 / 아직 안 들어옴(오늘 소식 없음). 서버 `now` 기준으로 초를 셈. 오늘 시각표 = `live_enters` + `activity_logs` 의 이탈.
- 학생 쪽 (`DesignStep.jsx` `useLive`): 설계도 화면에 들어오면 enter, 15초마다 here, 숨겨지거나 닫히거나 다른 단계로 가면 away(keepalive fetch), 돌아오면 back → `live_ping`. 제출해서 잠기면 서버가 안 받음.
- **C 거울** (`MirrorView`): 영상이 아니라 학생 기기가 설계도 JSON + 보는 위치(`readView`: 기준 요소 번호·윗변 위치·헤더 높이·커서 칸 번호·교과서/타이머 열림)를 `mirror_push`. 선생님이 `admin_mirror` 로 읽을 때마다 `watched_until` 15초 → 학생 기기가 1.5초 간격으로(아니면 8초, 같은 내용은 30초 동안 생략). 선생님 화면은 같은 `DesignStep`(preview + mirror)을 학생 화면 폭으로 다시 그림, 축소는 transform scale. 커서 칸 주황 테두리, 바뀐 칸 1.2초 노랑, '따라가기'.
  - 기준 요소 목록 `.card, textarea, input, select` — 학생·선생님 DOM 순서가 같아야 함. 고정(sticky) 목표 부위 줄(.pin)과 열기/닫기 안내(.msg)는 양쪽이 달라서 뺐음. 설계도 화면에 칸을 추가할 땐 양쪽이 똑같이 그려지는지 확인.
  - 제출했거나 저장된 설계도가 거울보다 새것이면 저장된 것을 보여 줌.
- **D 집중 모드**: `app_settings.focus` = {반: 끝나는 시각}, 켜면 60분 뒤 저절로 꺼짐. 학생 기기는 `live_ping` 답으로 받음(15초). 덫: history 두 칸 쌓기 + popstate 로 다시 채움, 화면 안 a[href] 클릭(capture), beforeunload. 풀리면 쌓은 칸만큼 history.go(-n). 집중 모드 중에는 새 버전 자동 새로고침을 미룸(`window.__hfFocus`, main.jsx). 홈 버튼·앱 전환은 못 막음.
- 표: `live_status`, `live_enters`, `design_mirror` (RLS 켬, 정책 없음). 학생 화면 내용이 교사에게 실시간으로 보일 수 있다는 안내는 설계도 첫 안내 창에 아직 없음 — 필요하면 추가.

## 5-8. 교과서 위에 고정 · 프로그램 구성 단계화 (2026-12-03 교사 요청)
- **교과서 위에 고정** (`Textbook.jsx` TextbookPanel): 📖 교과서 보기 / 동작 칸마다 '📖 교과서 보며 쓰기'(그 동작 부위의 첫 장면으로 열림)를 누르면 교과서가 머리글 바로 아래에 sticky 로 붙고, 아래에서 설계도를 스크롤하며 쓴다. 크기 작게/보통/크게(30/42/58vh, localStorage `hybrid_tb_dock`), ⛶ 전체 화면(예전 방식), ✕ 닫기. 머리글 높이는 직접 재서 붙임. 열 때 누른 칸이 화면에서 같은 자리에 있게 스크롤을 맞춤. 고정 중에는 `.pin`(목표 부위)이 sticky 를 멈춤.
  - 교과서 창 안에는 input·select 를 두지 않는다(거울 칸 순서). 거울 `readView` 의 hh 는 교과서 창 아래쪽까지로 잡음.
- **프로그램 구성 5단계** (`DesignStep.jsx` #formatCard, 조각은 `ProgramParts.jsx`): ① 방식 고르기(어떻게 해요?·이럴 때 좋아요·처음이라면·내 동작으로 하면) ② 순서 정하기(☰ 끌기 + ↑↓, `applyOrder`가 order 1~5 다시 매김) ③ 횟수·시간·라운드(− + 버튼, 추천값, 도움말, '모든 동작을 한 번에') ④ 러닝(거리 추천값, 위치는 설명 붙은 버튼 `[data-runwhere]`) ⑤ 장소에 자리 정하기(선택: 체육관/운동장/다목적실 그림 위에 동그라미 끌기, 하는 순서 화살표).
  - 끌기는 포인터 이벤트(설계도 화면이 HTML drop 을 막기 때문). 손을 뗄 때 한 번만 저장.
  - 새 데이터: `design.data.place`('gym'|'field'|'hall'), `design.data.spots`[i] = {x,y}(0~100%). **선택 사항이라 서버 design_errors·SQL 변경 없음.** 채점 화면 ⑤에 '장소 배치 보기'.
  - 미리 보기에 시간 띠(운동·휴식·러닝 색 막대).

## 5-9. 목표 부위를 설계도 화면에서도 고치기 (2026-12-03 교사 요청)
- 설계도 화면 맨 위 '목표 부위' 카드(`#weakCard`, `#dwtarget`·`#dwreason`)에서 진단 결과 단계와 **같은 값**을 고친다 (`onWeakChange` → commit('weak')). 붙여넣기 막기·의심 입력 기록도 설계도 화면 규칙을 따름.
- 고칠 수 있는 때: 자가진단 **또는** 설계도가 열려 있고, 설계도 제출 전. 서버 `save_weak` 도 `diag_open or design_open` 로 바꿈 (SQL: 목표부위_설계도에서도_수정.sql).
- 최종 제출 전에 목표 부위·이유(10자 이상)가 비어 있으면 빈칸 목록에 같이 나옴 (화면 검사만, 서버 submit_design 은 그대로).

## 5-10. 설계도 사양 변경 (2026-12-03 교사 사양서) — 5-9 를 대체
- **목표·근거는 동작마다**: 맨 위 목표 부위 카드·고정 줄(.pin)·진단 결과 단계의 목표 부위 입력을 모두 없앰. 동작 카드 '1 목표와 근거'에 목표 부위(`area`)·종류(`kind` 보완/향상)·근거 3칸(`situation`·`evidence`·`link`)을 적는다 (`src/lib/weak.js`). weaknesses 표·save_weak 은 남아 있지만 새 앱은 쓰지 않음. 진단 결과 단계는 보기만(자가진단을 마치면 완료).
- 설계도 화면 '📊 내 진단 결과 보기'(`ResultSummary`, `<details class="dsum">` — .card·입력칸을 넣지 말 것: 거울 칸 순서).
- **사용 근육**: `muscles` 배열(2칸 필수 + 추가, 최대 4). `muscle`(합친 글)은 호환용으로 같이 저장. 2개 미만이면 제출 불가, 임시저장 때 경고.
- **안전**: 비어도 제출됨. 칸 아래·임시저장·제출 확인 창에 "안전 칸이 비어 있으면 이 동작은 △ 처리됩니다".
- **러닝은 선택**: `runOn`(없던 예전 설계도는 runDist>0 이면 켬), `runMode` 'm'|'분', `runDist`/`runMin`, `runWhere`. 하이록스식은 방식 자체에 달리기 포함.
- **장소에 자리 정하기는 서킷·하이록스식만** (`PLACE_FORMATS`). 포타임·AMRAP·EMOM·타바타는 "모두 자기 자리에서 같은 시계에 맞춰 동시에" 안내(`TOGETHER_NOTE`).
- **채점**: ②③ 은 동작마다 표시(`scores.marks` {muscle:[ok|vague|empty], form:[ok|tri|x]}, `admin_save_marks`). 표시 전에는 자동 판정(점선 테두리). 표시를 센 값이 추천 점수. ① 은 동작별 근거 3칸 기준, ⑤ 는 러닝을 뺀 4요소. 환산표는 그대로.
- 진행 현황의 '목표 부위' ✓ 는 설계도 5동작 모두 목표 부위·종류를 골랐는지(admin_overview). 설계도 내보내기 열이 동작별 목표부위·종류·근거 3칸으로 바뀜.
- SQL: 설계도사양_1203.sql (scores.marks, design_errors, admin_overview, admin_save_marks).

### 5-21. 논술형 평가 모드 (2026-12-06)
- 로그인 뒤 **고르는 화면**(`ModeGate.jsx`): 체력 프로그램 구성 / 논술형 평가. 고른 값은 `sessionStorage('hybrid_work')`. 두 화면 모두 머리글 '처음 화면'으로 돌아옴(시험 중에는 숨김).
- 학생(`EssayApp.jsx`): **응시 준비** → 대기(3초마다 `essay_state`) → 선생님이 그 반 **시작**을 누르면 시험지 표시 → 제출.
  - 시험 중 항상: 붙여넣기 차단(`useNoPaste` + beforeinput), 이탈 기록(`useGuard`, note '논술평가'), 집중 모드(`useFocusTrap` — guard.js 로 옮김), 한 번에 20자 이상 늘면 '의심 입력'(field '논술 N번').
  - 자동 저장 1초(최대 3초 간격) + 기기 보관(`hybrid_essay_학번`). 끝나면(선생님 끝내기·제한 시간) 쓰던 답 자동 제출(끝난 뒤 20초까지 서버가 받음).
- 교사('논술평가' 탭, `AdminEssay.jsx`): ① 시험지(제목·유의 사항·제한 시간·문제별 글자 수 제한, 전 반 공통) ② 반별 시작/끝내기/+5분/다시 열기/처음으로 되돌리기/답안 내려받기(xlsx) ③ 실시간 현황(준비됨·쓰는 중·나가 있음·제출, 글자 수, 이탈·의심 입력) ④ 학생을 누르면 답안 실시간 보기(1.5초) + 제출 풀기.
- DB: `essay_exam`(1줄) · `essay_class`(반별 started_at/ends_at/ended_at) · `essays`(학생 답안). RPC: `essay_state/ready/save/submit`, `admin_essay_get/set/control/live/detail/unsubmit/export`.
  시험지는 서버가 **시작 뒤에만** 내려 줌. '다시 열기'는 끝날 때 자동 제출된 답만 풀어 줌.
- `admin_overview` 의 이탈·의심 입력 집계에서 논술 기록(note/field 가 '논술'로 시작)은 뺌. 델타 SQL: 「논술평가.sql」.
- **여러 칸 문항 + 채점 (2026-12-06, 교사 전달사항 「운동, 나와 우리의 삶에 처방하기」 20점·45분)**
  - 문항 = `{title, points, blocks, parts}` (blocks: p/quote/table/box/cond, parts: short/text/pick). 답안 = 문항마다 `{칸: 글 | [고른 번호]}`. 예전 `{q,max}`·글 하나 모양도 `src/lib/essay.js` 가 받아 줌.
  - 문제·정답·예시 답안·채점 기준 글은 **저장소에 넣지 않음** → SQL(「논술평가_전체.sql」 끝부분 `update essay_exam …`)로 DB 에 넣음. `rubric` 열은 선생님 함수(`admin_essay_detail`)만 내려 줌.
  - 채점: 학생 답안 화면에서 확인 칸 버튼 → `autoScore`(count/sum/pair 환산표) → 문항 점수·합계. 1번 ② 처방 조합은 고른 값으로 자동 판정(눌러서 바꿀 수 있음). 환산표에 없는 조합은 '직접 고르기'.
  - 미응시·백지는 자동 환산 안 함 → "기본점수" 표시(점수 칸에 교사가 규정대로 넣으면 그 점수). 저장은 `essay_scores`, `admin_essay_grade`.
  - 여러 칸 시험지일 때 화면의 시험지 편집은 제목·시간·유의 사항만.
  - (같은 날 교사 요청) 조건별로 칸을 나누지 않고 **문항당 답안 칸 하나**(줄 쳐진 답안지 모양, part `lined: true`). 1번 처방 조합 자동 판정도 없앰(교사가 답안을 보고 누름). 기능은 여러 칸도 그대로 지원.
  - 미리보기(`EssayDemo.jsx`, 서버 호출 없음): 「🎬 학생 화면 미리보기」 = 학생들에게 띄워 설명하는 용도(로그인→비밀번호→평가 고르기→응시 준비→대기→시험→제출, 단계마다 설명 줄, 글자 크기 조절). 시험지는 **연습 예시 2문항**(실제 시험의 제목·안내·문제는 하나도 안 씀 — 12-08, 실제 문제 유출 방지). 「📄 시험지 미리보기」 = 선생님용, 실제 문제를 학생 화면 모양 그대로(정답·채점 기준 없음). 열기 전에 "실제 문제가 나와요 — TV 끄세요" 확인 창(`#essayPaperOk`).
  - 「🖥 반 전체 화면 보기」(`EssayWall`, RPC `admin_essay_wall`): 한 반 학생 답안을 타일로 한 화면에 모두 띄움(3초 갱신). 보기(지금 쓰는 문항/전체), 정렬(번호순/상태순), 한 줄 인원 2~8명(localStorage `hf_wall_cols`), 글자 크기. 새로 쓴 타일은 잠깐 노랗게, 타일 누르면 자세히 보기·채점(EssayWatch).

## 6. 설계도 화면 보안 (PRD)

`DesignStep.jsx`
- 붙여넣기 차단: `paste`/`drop`/`dragover`/`contextmenu` preventDefault + 네이티브 `beforeinput`의 `insertFromPaste|Drop|Yank` 차단 (React 합성 이벤트엔 inputType이 없어 직접 등록).
- **한 번에 통째로 들어온 글 막기 (2026-12-07)**: 태블릿·휴대폰 키보드의 클립보드, 음성 입력처럼 paste 이벤트 없이 들어오는 글은 `insertedChars(이전, 새 값)`(앞뒤 같은 부분을 뺀 새 글자 수)가 `BULK_CHARS`(3, 글자는 grapheme 단위) 이상이면 받지 않음 — 12-07 선생님 요청으로 8→3, 추천 단어도 막힘 → 칸은 이전 글 그대로, 안내 토스트, 활동 기록에 "의심 입력"(field 끝에 "(막음)"). 논술(EssayApp `change`)·설계도(DesignStep `set`/`setMuscle`) 글 칸 모두. 한글 조합(받침 넘어가기 "닭"→"달가" = 2)은 그대로 됨. 문서 전체 `useNoPaste`도 capture 단계 + beforeinput 으로 강화. `timeline`/`emomTable` 반복은 `LOOP_MAX`(100)로 상한(큰 수 입력 시 화면 멈춤 방지).
- **버전 표시·새 버전 알림 (2026-12-07)**: `vite.config.js`가 빌드 시각(한국 시간 "월-일 시:분")을 `__BUILD__`로 넣고 `version.json`을 만듦(서비스 워커 사전 캐시 안 함). `UpdateBanner.jsx`가 화면 왼쪽 아래에 "버전 …"을 작게 표시하고, 1분마다·화면 돌아올 때 version.json을 확인해 다르면 「지금 새로고침」 막대를 띄움(집중 모드 중에도). 태블릿에 예전 앱이 남아 고친 기능이 안 먹는 문제 대비.
- **의심 입력에 넣으려던 글 기록 (2026-12-07)**: `activity_logs.content`(새 칸), 앱이 `insertedText(이전, 새 값)`(최대 500자)를 `text`로 보내고 `log_activity`가 저장. 교사 화면: 이탈·의심 입력 표 「넣으려던 글」 칸, 논술 학생 답안 보기 기록 칩에 “글”(80자까지, 전체는 마우스 올리면). `admin_student_detail`·`admin_essay_detail` logs에 `text`.
- **결석·종이 응시 표시 (2026-12-08)**: 표 `essay_attend(student_no, kind 결석|종이)`, RPC `admin_essay_attend(학번, kind|null)`. 논술평가 학생 명단 줄 오른쪽 선택 칸(`[data-attend]`), 학생 답안 보기 위쪽에도. 응시 준비 안 한 학생은 상태가 absent/paper로 보이고 맨 아래로, 시작 확인 창의 "준비 안 한 학생"에서 빠짐. 종이 응시는 앱 답안이 비어도 기본점수로 자동 처리하지 않음(종이 답안 보고 확인 칸 채점). 반 전체 화면·내려받기(「응시」 열: 앱/결석/종이)에도 표시. 처음으로 되돌리기 하면 표시도 지움.
- **키보드 클립보드 막기 강화 (2026-12-08)**: `useNoPaste(active, onBulk)`가 문서 전체 `beforeinput`에서 `insertText`/`insertReplacementText`의 data가 3글자(grapheme) 이상이면 칸에 들어가기 전에 막고 기록(태블릿 키보드 클립보드 버튼은 paste가 아니라 insertText로 들어옴). DesignStep 자체 리스너(미리보기용)도 같은 규칙. 조합 중 글자(insertCompositionText)는 막을 수 없어 칸 onChange 되돌리기가 그대로 2차 방어.
- 의심 입력: 입력란 값이 한 번에 `suspiciousChars`(기본 20) 이상 늘면 기록. 태블릿 키보드 클립보드·음성 입력 대응. 음성으로 한 문장을 말해도 잡히는 건 의도된 동작(교사 확인용).
- 이탈: 안내 팝업 확인 후, `visibilitychange`/`blur`(select 목록 열림 제외)/`pagehide` → 돌아오면 1초 이상일 때 기록. 나간 채 창을 닫으면 `hybrid_away_<학번>`이 남아 다음 로그인 때 "화면을 닫은 뒤 다시 로그인"으로 기록.
- 확인 창은 전부 화면 안 모달(브라우저 alert/confirm은 blur를 일으켜 이탈로 잡힐 수 있음).

## 7. 오프라인·동시 접속

- 입력 즉시 `markPending` → 800ms 뒤 서버 전송, 8초마다·`online` 이벤트마다 재시도. 큐 키는 `학번:섹션`이고 **지금 로그인한 학생 것만 전송**(공용 태블릿에서 앞 학생 큐가 다음 학생 이름으로 저장되는 사고 방지).
- 와이파이가 끊긴 채 앱을 다시 열면 마지막으로 받은 상태(`hybrid_state_<학번>`) + 큐로 이어서 작성 가능.
- 동시 접속: 학생마다 자기 행만 upsert. 30명 × 2건 동시 저장 테스트에서 오류·섞임 없음.

## 8. 테스트 방법 (이 세션에서 한 것)

실제 Supabase 대신 로컬 Postgres 16에 `schema.sql`을 그대로 올리고, `auth.uid()`를 `request.jwt.claim.sub` 설정값으로 대신하는 스텁 + `anon` 역할로 RPC를 실행하는 작은 HTTP 브리지를 두고, Vite 별칭으로 `supabaseClient`만 가짜로 바꾼 빌드를 Playwright로 돌렸다. 확인한 것:
- 명렬표 붙여넣기(머리글 인식, 중복 학번 경고, "6:02:00" 시각 형식 → 6분 2초), 잘못된 이름 차단, 단계 잠금, 목표 부위 드롭다운(5개)
- 붙여넣기 차단(paste·beforeinput), 의심 입력(32자) 기록, 이탈 1회 기록, 예상 시간 계산(16분 52초 → 15분 초과 경고)
- 오프라인 중 저장 → 기기 큐 보관 → 복구 후 자동 전송, 제출 후 입력 잠김
- 설계도 부위 선택 → 약점 부위 동작 3/5칸 표시·주황 칸 3개
- 교사 채점 5항목(충족 4 + 부분 1 = 9/10) → 14점, 수행 2+1 → 5점, 총 19점, 환산표 0~10 전 구간 SQL 확인
- 예전 스키마(6항목) DB 위에 새 schema.sql 재실행 → 오류 없이 5항목으로 바뀜, 일람표 xlsx(반별 시트, 미제출 학생 설계 2점)
- 잠금 해제 → 학생 다시 수정 가능(오프라인 때 고친 내용 유지)
- 학생 세션으로 교사 함수 호출 거부, 세션 없이 호출 거부, 다른 기기 로그인 후 이전 기기 저장 거부
- 30명 동시 저장 오류 0건·섞임 없음, rev 보호(옛 저장이 최신본을 덮지 않음)
- 태블릿 세로(820)·가로(1180)·폰(390)에서 가로 스크롤 없음

**실제 Supabase 프로젝트에서는 아직 안 돌려 봤다.** 배포 후 학생 2~3명으로 한 번 확인할 것.

## 9. 결정 필요 항목 (PRD) — 지금 정해 둔 값

1. 교사 화면 범위: 채점·수행 기록까지 앱에 넣음.
   - 약점 부위에 '심폐'를 고르면 동작 부위에는 심폐가 없으므로, 설계도에 "러닝 구간으로 보완" 안내만 띄운다(비중 계산에는 안 들어감).
2. 명렬표 열: 반·번호·학번·이름·1km 기록. 반 수·인원 제한 없음.
3. 자가진단 문항: 부위별 5문항(처음 3 + more 2, 응답 자리 번호는 고정) → `src/lib/content.js`의 `AREAS`. **문항 수를 바꾸면** `schema.sql`의 `save_diag`(30 고정)도 함께 고칠 것.
4. 동작 라이브러리: 교사가 만든 3D 움직임 교과서(https://minable17-glitch.github.io/squat-coach/textbook/) 링크만 건다 (교사 결정, 2026-11-25). 주소는 `src/lib/content.js`의 `TEXTBOOK_URL`. 예전의 동작 카드·`moves` 표는 지웠고, schema.sql 재실행 시 `drop table if exists moves`로 정리된다.

### 5-11. 동작별 횟수·시간은 프로그램 구성 3단계에서 (2026-12-03)
- 동작 카드의 '횟수 또는 시간' 입력을 3단계 표(`#amtList`, 행 `data-amt`)로 옮김. `data-d=moves.i.mode / moves.i.val` 은 그대로.
- 행마다 횟수(회)/시간(초) 선택 + −/+ (회 1씩, 초 5씩). '모든 동작에 적용'은 표 아래에 유지. 데이터·SQL 변경 없음.

### 5-12. 포타임·AMRAP·EMOM 설명과 구성 화면 (2026-12-03)
- `FORMATS` 에 `game`(게임 비유)·`ask`(핵심 질문)·`record`(기록 읽는 법)·`example`·`caution` 추가. 방식 설명에 예시(`#fmtExample`)·세 방식 비교표(`#cf3`)는 `<details>` (입력 칸 없음 → 미러 앵커 그대로).
- 3단계 제목·안내는 `STEP3`, 칸 이름·도움말은 `fieldInfo` 가 방식별로 덮어씀 (AMRAP '제한 시간' 등). 검사 규칙·SQL 변경 없음.
- EMOM: `emomTable(g)` 로 분별 시간표(`#emomTable`, 예상 걸리는 시간·쉬는 시간), 종 횟수가 5의 배수가 아니면 안내.
- 타이머 AMRAP 기록은 `amrapResult` → "5라운드 + 7개".

### 5-13. 하이록스식 설명·시간 제한 삭제, 장소 배치 삭제 (2026-12-03)
- 하이록스식: `game/ask/record/example`(실제 대회 8스테이션) 추가. `fields` 에서 `cap` 제거 → 서버 `design_errors` 도 같이 변경 (SQL: 하이록스_시간제한_삭제).
- 장소에 자리 정하기(5단계)는 화면에서 뺌 (학생·채점 모두). `PlaceMap` 컴포넌트와 저장된 `place·spots` 는 남아 있지만 쓰지 않음.

### 5-14. 이탈 기록·붙여넣기 차단을 앱 전체로 (2026-12-03)
- `src/lib/guard.js`: `useGuard`(이탈 기록)·`useNoPaste`·`awayKey`. `StudentApp` 에서 로그인 뒤 모든 단계에 적용, 설계도 제출 전까지. 이탈 메모(note)에 '자가진단 화면'처럼 화면 이름이 남음.
- 헤더 아래 안내 한 줄(`#guardNote`). SQL 변경 없음 (`log_activity` 의 note 그대로 사용).
- 실시간 현황판·거울·집중 모드(`useLive`, `useMirrorPush`, `useFocusTrap`)는 그대로 설계도 화면에서만.

### 5-15. 실시간 현황판을 앱 전체로 (2026-12-03)
- `useLive(active, step)` 를 `lib/guard.js` 로 옮겨 `StudentApp` 에서 호출 (제출 전까지 모든 단계). 단계가 바뀌면 바로 `here` 소식.
- `live_status.step` 추가, `live_ping(p_state, p_at, p_step)` (예전 2칸 함수는 drop), `admin_live`·`admin_mirror` 가 step 을 돌려줌. SQL: 실시간_앱전체.
- SQL 전에는 `livePing` 이 p_step 없이 다시 보내서 예전처럼 동작 (단계 이름만 안 나옴).
- 거울(화면 그대로 보기)·집중 모드 덫은 그대로 설계도 화면만. 다른 단계에 있으면 거울 창 위에 '○○ 화면 보는 중'으로 표시.

### 5-16. 훈련 방식 설명 그림 (2026-12-03)
- `public/formats/{round,circuit,fortime,amrap,emom,tabata,race}.webp` (선생님이 GPT로 만든 그림). `FORMAT_IMG`·`formatImg` (program.js).

### 5-17. 횟수로만 정하는 방식·EMOM 연달아 하기 (2026-12-03)
- `REPS_ONLY`(포타임·AMRAP·EMOM·하이록스식)는 시간(초) 선택이 없음. `orderedMoves` 가 mode 를 회로 보고, 방식 전환·수정 때 저장값도 회로 맞춤. 서킷만 횟수/시간 선택.
- EMOM `emomRep`(1~4, 선택 칸 — 서버 검사 없음): 같은 동작을 몇 번 연달아 할지. 진행표·시간표·타이머에 반영. SQL 변경 없음.

### 5-18. 로그인 "Request rate limit reached" (2026-12-03 수업 중)
- 원인: 로그인 화면에 들어올 때마다 익명 로그인을 새로 받아서, 같은 와이파이(IP)에서 Supabase 익명 로그인 제한(기본 시간당 30번)을 넘김.
- 고침: 기기에 세션이 있으면 그대로 쓰고 `student_logout`·`teacher_logout` 으로 연결만 끊음. 로그아웃해도 익명 세션은 유지. → 기기마다 처음 한 번만 익명 로그인.
- 그래도 한 반이 처음 한꺼번에 들어오면 30번을 넘으므로 대시보드 Authentication → Rate Limits 에서 익명 로그인 한도를 올려 둘 것.

### 5-19. 빈칸이 있어도 제출 가능, 목표 부위에 심폐지구력 (2026-12-03)
- `submit_design` 이 `design_errors` 로 막지 않음. 화면은 제출 확인 창에 빈칸 개수·목록만 보여 줌(`#submitBlanks`).
- `MOVE_AREAS` 에 `cardio`(심폐지구력)·`flex`(유연성, SQL: 유연성_추가) 추가 → `design_errors`·`admin_overview` 의 부위 목록도 같이. SQL: 제출자유_심폐추가.

### 5-20. 제출 후 학생이 다시 고치기 (2026-12-03)
- `reopen_design()` RPC: 설계도 작성이 열려 있으면 본인 설계도를 작성 중으로 되돌림(rev 올림). 화면: 제출 완료 안내 옆 `#dreopen`. 고친 뒤 다시 제출해야 제출 상태가 됨. SQL: 제출후_다시고치기.

### 프로그램 수행 — 짝이 함께 체크 · 실시간 순위 (2026-12-09 교사 요청)
- 학생 고르는 화면(`ModeGate`)에 「🏃 프로그램 수행」(`WodApp.jsx`), 교사 탭 「프로그램 수행」(`AdminWod.jsx`). 규칙은 `src/lib/wod.js` 한 곳(순수 함수).
- **교사**: ① 프로그램 정하기(방식·동작 1~10개·라운드/시간·러닝, 「학생 설계도에서 가져오기」) → ② 짝 정하기(같은 성별끼리, 「수준 비슷하게」= 측정 기록 종합 `levelScores`: 같은 성별 안에서 항목별 앞서는 비율 평균 / 「무작위」, 홀수면 3명 팀, 학생 눌러 자리 바꾸기·빠짐 표시) → ③ 시작(10초 뒤 전 팀 시계 동시 출발)/끝내기/기록 지우기/결과 내려받기/크게 보기. 진행 중에는 ①② 잠김.
- **학생**: 짝이 기기 한 대(팀원 누구 계정이든 같은 팀 기록). 왼쪽 크게 시계 + 지금 할 칸 + 「완료 ✓」, 「방금 체크 취소」, 전체 칸 목록. 오른쪽 순위표 = 상위 3 + 내 바로 앞 1팀 + 나 + 바로 뒤 2팀(`boardFor`). 3초마다 `wod_state`.
- 체크 목록 = 설계도와 같은 `timeline()` 에서 휴식 칸을 뺀 것(`wodInfo`). AMRAP 은 끝없이 도는 `cycle`(steps = 0). 진행 글 `progressText`: "1라운드 완료 · 2라운드 스쿼트 완료".
- 순위(`rankTeams`): 완주(빠른 순) → 많이 한 팀 → 같은 칸이면 먼저 체크한 팀.
- DB: `wod_class`(반별 프로그램·steps·limit_sec·started_at/ended_at), `wod_teams`(members 학번[], done, marks = 칸마다 출발 뒤 밀리초, finished_ms, seen_at). RPC: `wod_state`, `wod_check(p_from, p_to)`(기기가 아는 칸 수와 다르면 안 바꿈 — 두 기기·오프라인 재전송 보호), `admin_wod_get/live/set/teams/control`. SQL: 프로그램_수행.
- 기록은 반마다 마지막 한 번만 남는다(다시 시작·짝 저장하면 지워짐). 채점과는 연결 안 됨.
- **2차 (같은 날)**: ① 지난 기록 — `wod_results`(반 + 출발 시각마다 한 줄, 팀 결과 jsonb). 끝내기·다시 시작·처음으로·짝 저장·시간 제한 종료 때 `wod_archive` 가 저절로 남김. 교사 탭 「④ 지난 기록」에서 보기·내려받기(팀 결과 + 학생별 시트)·지우기. ② 3명 팀은 횟수 동작마다 `program.trioPlus`(기본 10)개 더함 — `wodInfo(program, extra)`, 학생 화면에 더해진 횟수로 보임. ③ 선생님 체크 칸 — 학생마다 10칸(`wod_teams.flags` {학번: n}, `admin_wod_flag`), 학생에게는 안 감(`wod_team_list` 에 없음, 교사용은 `wod_team_full`). ④ 🎬 학생 화면 미리보기 — `makeDemoApi` 가짜 서버로 같은 `WodApp` 을 띄움(저장 안 함, 가짜 팀 5개가 저절로 나아감). SQL: 수행_기록저장.
- **3차 자리 배치**: `wod_teams.pos` {x, y}(%, 왼쪽 문 · 오른쪽 단상). 짝을 저장하면 `autoSpots`(남학생 팀이 단상 쪽 줄, 여학생 팀이 문 쪽 줄, 줄 안에서는 번호 순)로 저절로 배치·저장. 교사 「③ 자리 배치」에서 동그라미 끌어 옮기기(`WodMap.jsx`, 포인터 이벤트, 뗄 때 `admin_wod_spots`), 「번호 순 자동 배치」. 학생 화면 시작 전에 「우리 자리」(내 팀 주황). SQL: 수행_자리배치.
- **짝짓기 3번째 방식 「팀 점수 합 비슷하게」** (`makePairs` mode 'balance'): 같은 성별 안에서 수준 점수 순으로 세워 가장 높은 학생 + 가장 낮은 학생부터 짝. 홀수면 가운데 학생을 합이 가장 낮은 팀에. 기록 없는 학생은 50으로 봄. 팀마다 「합 N」, 아래에 2명 팀 합의 범위 표시. SQL 변경 없음.
- **4차 프로그램 보관함**: `wod_presets`(이름 unique, 전 반 공용). 「프로그램 저장」 때 같은 이름으로 저절로 들어가고(이름이 비면 '방식 M.D.'), 「📁 보관함에만 넣기」, 칩을 눌러 불러오기(불러온 뒤 저장해야 반에 적용), ✕ 지우기. RPC `admin_wod_presets/preset_save/preset_delete`. SQL: 수행_프로그램보관함.
- **5차 보관함 반별**: `wod_presets.class_name` + unique(class_name, title). RPC 가 모두 p_class 를 받음(`admin_wod_presets(p_class)` → {mine, others}). 다른 반 것은 「다른 반 것 가져오기…」 select 로 편집기에 불러온 뒤 저장하면 이 반 보관함에 들어감. 예전 공용 줄(class_name '')은 '공용'으로 보임. SQL: 수행_보관함_반별 (4차 SQL 없이 이것만 돌려도 됨).
- **러닝 직접 적기·하이록스식 순서** (교사 수행 편집기만, SQL 없음): `program.runText`(예: '강당 왕복 3번')가 있으면 러닝 칸의 양을 그 글로 표시(모든 방식). 하이록스식은 `program.raceRun` = before(러닝→동작, 기본) | after(동작→러닝) | none — `wodInfo` 가 race 목록을 직접 만듦. 학생 설계도 쪽 규칙(timeline)은 그대로.
- **하이록스식 라운드**: `program.raceRounds`(1~10, 기본 1). 2 이상이면 러닝+동작 묶음을 그만큼 반복하고 칸마다 round 를 붙여 진행 글이 'N라운드 완료'로 나옴. SQL 없음.
- **6차 결석 표시**: `wod_teams.absent` text[]. 진행판 학생 줄에 「결석」 토글(`admin_wod_absent`), 결석이면 감점 칸 잠김. 3명 팀에서 결석이 생겨 2명이 되면 +10개가 사라짐(`presentCount`). 학생용 팀 이름에서는 결석생 빠짐. '처음으로' 때 지워지고 시작 때는 유지. 엑셀 학생별 시트에 결석 열. SQL: 수행_결석체크.
- **3명 팀 보정 방식** (`program.trioMode`): rate = 횟수 1.5배(기본, 반올림 — 팀이 횟수를 나눠 채울 때 1인당 양이 같아짐) | plus = `trioPlus` 개 더하기 | none. `trioBoost`/`bumpVal`/`boostText`(wod.js). 예전에 저장한 프로그램(trioMode 없음)도 1.5배로 보임. SQL 없음.
