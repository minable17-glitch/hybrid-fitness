// 훈련 방식(형식)별 프로그램 규칙 — 움직임 교과서 '하이브리드 훈련장'(train.html)의 구성 방식을 학교 수업용으로 줄인 것.
// 진행표(timeline)는 미리 보기·예상 시간·'바로 해 보기' 타이머가 같이 쓴다.
// 빈칸 검사(programErrors)는 supabase/schema.sql 의 design_errors 와 같은 규칙이어야 한다.
import { MOVE_COUNT, MOVE_AREAS, REP_SEC, DEFAULT_RUN_PACE } from './content';

// 러닝 위치 — 라운드가 있는 방식(서킷·포타임)은 사양대로 라운드 시작/끝/동작 사이, 나머지는 프로그램 시작 전/마지막
const ROUND_RUN = ['라운드 시작', '라운드 끝', '동작 사이'];
// 예전 값 → 새 값 (저장된 설계도 호환)
export const RUN_WHERE_ALIAS = { 라운드마다: '라운드 끝' };

export const FORMATS = {
  circuit: {
    good: '여러 부위를 쉬지 않고 이어서 해요. 근지구력과 심폐지구력을 같이 키워요.',
    steps: ['동작 5개의 자리(스테이션)를 차례로 돌아요.', '한 자리에서 정한 횟수·시간만큼 하고, 동작 사이 휴식 동안 다음 자리로 걸어가요.', '5개를 다 돌면 1라운드예요. 라운드 사이 휴식 뒤 다시 1번 자리부터 시작해요.'],
    start: '처음이면 2~3라운드, 동작 사이 휴식 15~20초가 알맞아요.',
    round: '서킷은 몇 라운드 돌지 내가 정해요. 3라운드면 동작 5개 묶음을 3번 해요.',
    name: '서킷', ko: '동작을 차례로 돌기', from: 'F45식 스테이션',
    rule: '동작을 정한 횟수·시간만큼 하고 다음 동작으로 넘어가요. 다섯 동작을 다 하면 한 바퀴예요.',
    tip: '동작 사이 휴식으로 자세를 다시 잡을 시간을 주세요.',
    fields: ['rounds', 'restMove', 'restRound'], amounts: true, runWhere: ROUND_RUN,
  },
  fortime: {
    together: true,
    good: '같은 프로그램을 다음 시간에 또 해서, 걸린 시간이 줄었는지 비교하기 좋아요.',
    game: '결승선까지 달리는 달리기 시합', ask: '다 끝내는 데 얼마나 걸렸나?',
    steps: ['할 일(동작과 횟수, 몇 라운드)을 먼저 정해요. 보통 2~4라운드예요.', '시작하면 시간을 재요. 정해진 휴식 없이 최대한 빨리 해요. 힘들면 스스로 잠깐 쉬어도 돼요.', '다 끝낸 순간의 시간이 내 기록이에요. 시간 제한이 되면 다 못 했어도 멈춰요.'],
    record: { what: '다 끝내는 데 걸린 시간', better: '숫자가 작을수록(빠를수록) 좋은 기록', how: '예: 4분 20초' },
    example: { title: '3라운드 포타임', items: ['스쿼트 10개', '푸시업 5개 (무릎 대고 해도 돼요)', '제자리 점핑잭 20개'], lines: ['이 세 동작이 1라운드예요. 3라운드를 다 끝내는 시간을 재요.', '민수는 4분 20초, 지연이는 5분 10초 → 더 빨리 끝낸 민수가 더 좋은 기록이에요.'] },
    caution: '빨리 하려고 동작을 대충 하면 안 돼요. 스쿼트를 반만 앉으면 1개로 쳐 주지 않고 다시 해야 해요.',
    start: '처음이면 2라운드, 시간 제한 10~12분으로 시작해 보세요.',
    round: '포타임은 몇 라운드 할지 먼저 정하고, 그 라운드를 다 끝내는 시간을 재요.',
    name: '포타임', ko: '정해진 양을 빨리', from: '크로스핏 와드 (For Time)',
    rule: '할 일은 정해져 있고, 시간을 재요. 빨리 끝낼수록 좋은 기록이에요.',
    tip: '너무 길어지지 않게 시간 제한을 둬요. 지난 기록보다 빨라졌는지 비교하면 점진성의 원리를 확인할 수 있어요.',
    fields: ['rounds', 'cap'], amounts: true, runWhere: ROUND_RUN,
  },
  amrap: {
    together: true,
    good: '시간이 정해져 있어 수업 시간에 맞추기 쉽고, 내 속도로 할 수 있어요.',
    game: '제한시간 안에 점수 많이 내기', ask: '정해진 시간 동안 얼마나 많이 했나?',
    steps: ['제한 시간을 정해요. 예를 들어 10분.', '1번 동작부터 5번까지 하면 1라운드예요. 끝나면 쉬지 않고 바로 다음 라운드를 시작해요.', '종이 울리면 멈춰요. 그때까지 "몇 라운드 + 몇 개" 했는지가 내 기록이에요.'],
    record: { what: '끝낸 라운드 수 + 남은 개수', better: '숫자가 클수록(많이 할수록) 좋은 기록', how: '예: 5라운드 + 7개' },
    example: { title: '5분 AMRAP', items: ['스쿼트 5개', '윗몸일으키기 5개', '점핑잭 10개'], lines: ['이 3가지를 하면 1라운드예요. 5분 종이 울릴 때까지 계속 반복해요.', '민수는 6라운드 완료 → 기록 "6라운드".', '지연이는 5라운드를 하고 스쿼트 5개와 윗몸일으키기 2개까지 → 기록 "5라운드 + 7개". 민수가 더 좋은 기록이에요.'] },
    caution: '포타임과 반대로 생각하면 쉬워요. 포타임은 할 일이 정해지고 시간이 변하고, AMRAP은 시간이 정해지고 한 양이 변해요.',
    start: '처음이면 8~10분, 동작마다 횟수는 조금 적게 정해 보세요.',
    round: 'AMRAP은 라운드 수를 미리 정하지 않아요. 제한 시간 동안 몇 라운드를 했는지가 기록이에요.',
    name: 'AMRAP', read: '에이엠랩', ko: '시간 안에 최대한 많이', from: '크로스핏 와드 (As Many Rounds As Possible)',
    rule: '시간이 정해져 있고, 그 안에 최대한 많이 해요. "가능한 한 많이"라는 뜻이에요.',
    tip: '처음에 힘을 다 쓰면 뒤에서 멈춰요. 끝까지 같은 속도를 지키는 게 요령이에요.',
    fields: ['min'], amounts: true, runWhere: ['시작 전', '마지막'],
  },
  emom: {
    together: true,
    good: '쉬는 시간이 저절로 생겨서 자세를 끝까지 지키기 좋아요.',
    game: '1분마다 종이 울리는 수업', ask: '매분 정해진 동작을 해냈나?',
    steps: ['1분이 시작되면 그 차례의 동작을 정한 횟수만큼 해요.', '일찍 끝내면 남은 시간은 쉬어요. 못 끝냈으면 쉬는 시간 없이 다음 동작이 바로 시작돼요.', '다음 1분이 시작되면 다음 동작을 해요. 5번 동작까지 하면 다시 1번부터 돌아가요. (같은 동작을 2~4번 연달아 하고 넘어가게 정할 수도 있어요.)'],
    record: { what: '매분 정한 횟수를 다 해낸 횟수', better: '모든 분을 다 해내면 성공', how: '예: 10분 중 10번 성공' },
    example: { title: '6분 EMOM, 매분 버피 5개', items: ['0:00 버피 5개 → 25초 걸림, 35초 쉼', '1:00 버피 5개 → 28초 걸림, 32초 쉼', '2:00 버피 5개 → 33초 걸림, 27초 쉼', '… 5:00 버피 5개 → 45초 걸림, 15초 쉼'], lines: ['뒤로 갈수록 힘들어서 동작이 느려지고 쉬는 시간이 줄어드는 게 포인트예요.', '6분 동안 매분 5개를 다 했다면 성공이에요. (총 30개)', '응용: 홀수 분에는 스쿼트 10개, 짝수 분에는 윗몸일으키기 8개처럼 번갈아 해요. 우리 프로그램은 동작 5개가 1분씩 차례로 돌아가요.'] },
    caution: '1분 안에 못 끝낼 만큼 횟수를 많이 잡으면 쉬는 시간이 없어져요.',
    start: '처음이면 10분, 1분 간격, 30~40초 안에 끝낼 수 있는 횟수로 정해요.',
    round: 'EMOM은 라운드 대신 "몇 분 동안"으로 정해요. 동작 5개가 한 번씩 돌아가면(5분) 1라운드를 한 셈이에요.',
    name: 'EMOM', read: '이몸', ko: '매분 정각마다 시작', from: '크로스핏 와드 (Every Minute On the Minute)',
    rule: '"매분 정각마다 시작"이라는 뜻이에요. 1분이 시작되면 정해진 동작을 하고, 일찍 끝내면 남은 시간은 쉬어요.',
    tip: '간격의 2/3 안에 끝낼 수 있는 횟수로 정해야 쉬는 시간이 생겨요.',
    fields: ['min', 'every'], amounts: true, runWhere: ['시작 전', '마지막'],
  },
  tabata: {
    together: true,
    good: '짧은 시간에 심장을 빨리 뛰게 해요. 순발력과 심폐지구력에 좋아요.',
    steps: ['운동 시간·휴식 시간·몇 번 할지 정해요. 기본은 20초 운동, 10초 휴식, 10번이에요.', '운동 시간에는 최대한 많이, 휴식 시간에는 완전히 쉬어요.', '동작은 1번 → 5번 차례로 돌아가요. 횟수는 따로 안 정해요.'],
    start: '처음이면 운동 20초·휴식 10~20초, 8~10번이 알맞아요.',
    round: '타바타는 라운드 대신 "운동+휴식 한 쌍을 몇 번"으로 세요. 동작 5개가 한 번씩 돌아가면 1라운드를 한 셈이에요.',
    name: '타바타', ko: '20초 운동·10초 휴식', from: '인터벌 훈련',
    rule: '짧게 최대 강도로 운동하고 쉬기를 반복해요. 동작은 차례로 돌아가요.',
    tip: '짧지만 아주 힘들어요. 준비 운동을 충분히 한 뒤에 하세요.',
    fields: ['work', 'rest', 'rounds'], amounts: false, runWhere: ['시작 전', '마지막'],
  },
  race: {
    good: '달리기와 근력 운동을 번갈아 해서 하이브리드 체력을 가장 직접 키워요.',
    game: '스테이지 5개짜리 레이스 (실제 대회는 8개)', ask: '전부 끝내는 데 얼마나 걸렸나?',
    steps: ['한 번 달릴 거리를 정해요. 예를 들어 200m.', '달리기 → 동작 1 → 달리기 → 동작 2 … 이렇게 5번 반복해요. 달리기 구간 뒤에 미션 하나를 깨고 다음 구간으로 넘어가요.', '마지막 동작까지 끝낸 순간의 시간이 내 기록이에요. 중간에 쉬면 그만큼 시간이 늘어나요.'],
    record: { what: '전부 끝내는 데 걸린 시간 (포타임 방식)', better: '숫자가 작을수록(빠를수록) 좋은 기록', how: '예: 9분 30초' },
    example: { title: '실제 하이록스 대회',
      items: ['1km 달리기 → 스키에르그 1,000m (서서 양팔로 줄을 당기는 기계)', '1km 달리기 → 슬레드 푸시 50m (무거운 썰매 밀기)', '1km 달리기 → 슬레드 풀 50m (썰매를 줄로 끌어당기기)', '1km 달리기 → 버피 브로드 점프 80m (버피 하고 앞으로 멀리뛰기)', '1km 달리기 → 로잉 1,000m (노 젓는 기계)', '1km 달리기 → 파머스 캐리 200m (양손에 무거운 물건 들고 걷기)', '1km 달리기 → 샌드백 런지 100m (모래주머니 메고 런지)', '1km 달리기 → 월볼 100개 (공 들고 스쿼트하며 높이 던지기)'],
      lines: ['"달리기 + 운동 동작"을 번갈아 8번 하는 실내 체력 대회예요. 독일에서 시작했고 전 세계에서 같은 규칙으로 열려서 "일반인을 위한 피트니스 달리기 대회"라고 불려요.', '달리기는 모두 8km, 운동은 8종류예요. 마지막 월볼까지 끝내고 결승선을 통과하면 끝이에요.', '민수는 1시간 25분, 지연이는 1시간 40분 → 시간이 짧은 민수가 더 좋은 기록이에요.', '우리 수업에서는 달리는 거리를 줄이고, 내가 고른 동작 5개로 해요.'] },
    start: '처음이면 한 번에 100~200m로 시작해 보세요.',
    round: '하이록스식은 달리기와 동작 5개를 한 번만 해요. 1라운드짜리 레이스예요.',
    name: '하이록스식', ko: '달리기 + 스테이션', from: '하이록스 방식',
    rule: '달리기와 동작(스테이션)을 번갈아 해요. 포타임처럼 전부 끝내는 데 걸린 시간이 기록이에요.',
    tip: '달리기에서 힘을 아껴야 스테이션에서 자세가 무너지지 않아요.',
    fields: ['runM'], amounts: true, runWhere: [],
  },
};
export const FORMAT_KEYS = Object.keys(FORMATS);
/** 횟수로만 정하는 방식 (2026-12-03): 포타임·AMRAP·EMOM·하이록스식은 '몇 개'가 기준이라 시간(초) 선택이 없음. 서킷만 횟수/시간 선택 */
export const REPS_ONLY = ['fortime', 'amrap', 'emom', 'race'];
export const repsOnly = (f) => REPS_ONLY.includes(f);
/** EMOM: 같은 동작을 몇 번 연달아 할지 (1 = 매번 다음 동작으로). 선택 칸이라 서버 검사는 없음 */
export const EMOM_REP = { label: '같은 동작을 연달아', unit: '번', min: 1, max: 4, def: 1, presets: [1, 2, 3, 4],
  help: '1번이면 종이 울릴 때마다 다음 동작으로 바뀌어요. 3번이면 스쿼트 3번 → 푸시업 3번처럼 한 동작을 연달아 해요.' };
export const emomRepOf = (g) => { const v = Math.round(Number(g?.emomRep)); return v >= EMOM_REP.min && v <= EMOM_REP.max ? v : 1; };

// 칸 이름·단위·범위·기본값
export const FIELDS = {
  rounds: { label: '라운드(바퀴)', unit: '번', min: 1, max: 20, def: 3, help: '동작 5개를 다 하면 1라운드예요.', presets: [2, 3, 4, 5] },
  restMove: { label: '동작 사이 휴식', unit: '초', min: 0, max: 180, def: 15, help: '한 동작을 끝내고 다음 자리로 가면서 숨 고르는 시간', presets: [0, 10, 15, 20, 30] },
  restRound: { label: '라운드 사이 휴식', unit: '초', min: 0, max: 300, def: 60, help: '5개를 다 돌고 쉬는 시간', presets: [30, 60, 90, 120] },
  cap: { label: '시간 제한', unit: '분', min: 3, max: 30, def: 15, help: '이 시간이 되면 다 못 했어도 멈춰요', presets: [8, 10, 12, 15, 20] },
  min: { label: '전체 시간', unit: '분', min: 3, max: 20, def: 10, help: '프로그램 전체를 하는 시간', presets: [6, 8, 10, 12, 15] },
  every: { label: '간격', unit: '분', min: 1, max: 3, def: 1, help: '몇 분마다 새 동작을 시작할지', presets: [1, 2, 3] },
  work: { label: '운동', unit: '초', min: 10, max: 60, def: 20, help: '한 번 운동하는 시간', presets: [20, 30, 40, 45] },
  rest: { label: '휴식', unit: '초', min: 5, max: 60, def: 10, help: '한 번 쉬는 시간', presets: [10, 15, 20, 30] },
  runMin: { label: '러닝 시간', unit: '분', min: 1, max: 30, def: 3, help: '정한 시간 동안 내 속도로 달려요', presets: [2, 3, 5, 10] },
  runM: { label: '한 번 달리기', unit: 'm', min: 50, max: 400, def: 200, help: '동작 앞마다 달리는 거리', presets: [100, 200, 300, 400] },
};
// 타바타는 '몇 번'(운동+휴식 한 쌍)이라 설명·추천값이 다름
const FIELD_BY_FORMAT = {
  'tabata.rounds': { label: '몇 번', help: '운동+휴식 한 쌍을 몇 번 할지. 동작은 차례로 돌아가요.', presets: [8, 10, 15, 20] },
  'fortime.rounds': { help: '동작 5개를 다 하면 1라운드예요. 정한 라운드를 다 끝내는 시간을 재요.' },
  'fortime.cap': { help: '이 시간이 되면 다 못 했어도 멈춰요. 너무 길어지지 않게 하는 안전 장치예요.' },
  'amrap.min': { label: '제한 시간', help: '이 시간 동안 쉬지 않고 계속 반복해요. 종이 울리면 멈춰요.' },
  'emom.min': { help: '5의 배수(5·10·15분)로 하면 동작 5개를 똑같은 횟수로 해요.', presets: [5, 10, 15, 20] },
  'emom.every': { label: '종 울리는 간격', help: '보통 1분이에요. 이 간격마다 새 동작을 시작해요.' },
};
export const fieldInfo = (format, k) => ({ ...FIELDS[k], ...FIELD_BY_FORMAT[`${format}.${k}`] });
/** 설명 그림 (public/formats/*.webp). */
export const FORMAT_IMG = { circuit: 'circuit', fortime: 'fortime', amrap: 'amrap', emom: 'emom', tabata: 'tabata', race: 'race' };
export const formatImg = (name) => `${import.meta.env.BASE_URL}formats/${name}.webp`;
/** 라운드 개념 (모든 방식 설명에 공통으로 보여 줌) */
export const ROUND_NOTE = '정한 동작 5개를 1번부터 5번까지 한 번씩 다 하면 1라운드(한 바퀴)예요. 운동장 한 바퀴처럼, 같은 묶음을 다시 하면 2라운드예요.';
/** 크로스핏 3대 방식 한눈에 비교 */
export const CF3 = ['fortime', 'amrap', 'emom'];
export const CF3_NOTE = '세 가지는 모두 "시간을 어떻게 쓰느냐"가 다른 운동 방식이에요.';
/** 3단계 제목·동작별 횟수 안내 (방식마다 다름) */
export const STEP3 = {
  circuit: { title: '횟수·시간·라운드 정하기' },
  fortime: { title: '할 일 정하기 (횟수·라운드·시간 제한)', amt: '한 라운드에 동작마다 몇 개 할지 정해요. 이 5개를 다 하면 1라운드예요.' },
  amrap: { title: '한 라운드와 제한 시간 정하기', amt: '한 라운드에 동작마다 몇 개 할지 정해요. 제한 시간 동안 이 라운드를 계속 반복하니까 조금 적게 잡아요.' },
  emom: { title: '매분 할 일과 전체 시간 정하기', amt: '종이 울릴 때마다 할 횟수를 정해요. 30~40초 안에 끝낼 수 있어야 쉬는 시간이 생겨요.' },
  tabata: { title: '시간·횟수 정하기' },
  race: { title: '횟수와 달리기 거리 정하기', amt: '달린 뒤 스테이션마다 몇 개 할지 정해요.' },
};
// 칸에 아주 큰 수(예: 라운드 123456789)를 넣어도 화면이 멈추지 않게 반복 횟수 상한 (허용 범위 밖이면 칸이 빨갛게 표시됨)
const LOOP_MAX = 100;
/** EMOM 시간표 — 몇 분째에 어떤 동작, 예상 걸리는 시간·쉬는 시간 */
export function emomTable(g) {
  const ev = Math.max(1, num(g.every) || 1), total = num(g.min) || 0, n = Math.min(LOOP_MAX, Math.max(0, Math.floor(total / ev)));
  const ms = orderedMoves(g), rp = emomRepOf(g);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const m = ms[Math.floor(i / rp) % ms.length], est = moveSec(m);
    rows.push({ at: `${i * ev}:00`, name: m.name || `동작 ${m.i + 1}`, amt: amountTxt(m), est, rest: est > 0 ? ev * 60 - est : null, first: i % rp === 0 });
  }
  return { rows, even: n > 0 && n % (ms.length * rp) === 0, per: n / ms.length, n, ev, rep: rp };
}
export const RUN_PRESETS = [100, 200, 400, 800, 1000];
/** 러닝 위치 설명 */
export const RUN_WHERE_INFO = {
  '라운드 시작': '라운드마다 시작할 때 한 번',
  '라운드 끝': '라운드마다 끝날 때 한 번',
  '동작 사이': '동작과 동작 사이마다',
  '시작 전': '프로그램 시작 전에 한 번 (준비 운동처럼)',
  '마지막': '프로그램 맨 끝에 한 번 (마무리)',
};

// 장소에 자리 정하기(스테이션 배치)는 너무 복잡해서 뺐음 (2026-12-03). 저장된 place·spots 는 그대로 두고 쓰지 않음.
export const TOGETHER_NOTE = '모두 자기 자리에 필요한 도구를 두고, 같은 시계에 맞춰 같은 동작을 동시에 해요. 동작마다 자리를 옮기지 않아요.';
/** 러닝을 넣었는지 (선택 항목). 하이록스식은 방식 자체에 달리기가 있음 */
export const runIsOn = (g) => (typeof g.runOn === 'boolean' ? g.runOn : Number(g.runDist) > 0);

/** 장소 — 동작 자리(스테이션) 배치용. 배치는 선택 사항(제출 조건 아님) */
export const PLACES = {
  gym: { name: '체육관', desc: '농구 코트' },
  field: { name: '운동장', desc: '트랙이 있는 운동장' },
  hall: { name: '다목적실', desc: '매트를 까는 좁은 공간' },
};
export const PLACE_KEYS = Object.keys(PLACES);
/** 기본 자리 (오각형으로 한 바퀴) */
export const DEFAULT_SPOTS = [{ x: 22, y: 28 }, { x: 50, y: 18 }, { x: 78, y: 28 }, { x: 70, y: 76 }, { x: 30, y: 76 }];

/** 순서대로 늘어놓은 동작 번호 목록으로 order 를 1~5 로 다시 매김 */
export function applyOrder(g, idxList) {
  const next = structuredClone(g);
  idxList.forEach((i, pos) => { next.moves[i].order = pos + 1; });
  return next;
}

// 타바타는 라운드 기본값이 다름 (다섯 동작을 두 바퀴)
export const fieldDefault = (format, k) => (format === 'tabata' && k === 'rounds' ? 10 : FIELDS[k].def);

const num = (v) => (v === '' || v == null ? NaN : Number(v));
export const formatOf = (g) => (FORMATS[g?.format] ? g.format : 'circuit');

/** 순서대로 정렬한 동작 (순서를 안 정한 동작은 뒤에) */
export function orderedMoves(g) {
  const ro = repsOnly(formatOf(g));
  return g.moves.map((m, i) => ({ ...m, i, ...(ro ? { mode: '회' } : {}) }))
    .sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99) || a.i - b.i);
}
const moveSec = (m) => (num(m.val) > 0 ? (m.mode === '초' ? num(m.val) : num(m.val) * REP_SEC) : 0);
const amountTxt = (m) => (num(m.val) > 0 ? `${m.val}${m.mode}` : '');
const paceOf = (runSec) => (runSec ? (runSec * 1.15) / 1000 : DEFAULT_RUN_PACE);

/**
 * 진행표. seg = { kind: 'work'|'rest'|'run'|'amrap', label, sub, dur(초, 정해진 시간이면), est(예상 초) }
 * dur 가 없으면 '다 했으면 누르기'로 넘어감 (횟수 동작·달리기)
 */
export function timeline(g, runSec) {
  const f = formatOf(g), P = (k) => (num(g[k]) >= 0 ? num(g[k]) : fieldDefault(f, k));
  const ms = orderedMoves(g).filter((m) => String(m.name || '').trim() || num(m.val) > 0);
  const pace = paceOf(runSec);
  const segs = [];
  const work = (m, extra = {}) => ({ kind: 'work', label: m.name || `동작 ${m.i + 1}`, sub: amountTxt(m), dur: m.mode === '초' && num(m.val) > 0 ? num(m.val) : null, est: moveSec(m), area: m.area, reps: m.mode === '회' && num(m.val) > 0 ? num(m.val) : null, ...extra });
  const rest = (s, label = '휴식') => (s > 0 ? { kind: 'rest', label, sub: `${s}초`, dur: s, est: s } : null);
  const run = (d) => (d > 0 ? { kind: 'run', label: '러닝', sub: `${d}m`, dur: null, est: Math.round(d * pace) } : null);
  const runT = (mn) => (mn > 0 ? { kind: 'run', label: '러닝', sub: `${mn}분`, dur: mn * 60, est: mn * 60 } : null);
  const push = (s) => { if (s) segs.push(s); };
  const on = f !== 'race' && runIsOn(g);
  const byTime = g.runMode === '분';
  const runAmt = on ? (byTime ? (num(g.runMin) > 0 ? num(g.runMin) : 0) : (num(g.runDist) > 0 ? num(g.runDist) : 0)) : 0;
  const runSeg = () => (byTime ? runT(runAmt) : run(runAmt));
  const where = on ? RUN_WHERE_ALIAS[g.runWhere] || g.runWhere : '';
  if (f !== 'race' && where === '시작 전') push(runSeg());
  if (f === 'circuit' || f === 'fortime') {
    const R = Math.min(LOOP_MAX, Math.max(1, P('rounds')));
    for (let r = 0; r < R; r++) {
      if (where === '라운드 시작') push(runSeg());
      ms.forEach((m, k) => {
        push(work(m, { round: r + 1 }));
        if (k < ms.length - 1) {
          if (where === '동작 사이') push(runSeg());
          if (f === 'circuit') push(rest(P('restMove')));
        }
      });
      if (where === '라운드 끝') push(runSeg());
      if (f === 'circuit' && r < R - 1) push(rest(P('restRound'), '라운드 휴식'));
    }
  } else if (f === 'amrap') {
    if (ms.length) segs.push({ kind: 'amrap', label: `AMRAP ${P('min')}분`, sub: ms.map((m) => `${m.name} ${amountTxt(m)}`).join(' → '), dur: P('min') * 60, est: P('min') * 60, items: ms.map((m) => work(m)) });
  } else if (f === 'emom') {
    const ev = Math.max(1, P('every')), n = Math.min(LOOP_MAX, Math.max(1, Math.floor(P('min') / ev)));
    if (ms.length) for (let i = 0; i < n; i++) { const m = ms[Math.floor(i / emomRepOf(g)) % ms.length]; push(work(m, { dur: ev * 60, est: ev * 60, sub: `${amountTxt(m)} 하고 남은 시간 쉬기`, tag: `${i * ev + 1}분째` })); }
  } else if (f === 'tabata') {
    const W = P('work'), Rr = P('rest'), n = Math.min(LOOP_MAX, Math.max(1, P('rounds')));
    if (ms.length) for (let i = 0; i < n; i++) { push(work(ms[i % ms.length], { dur: W, est: W, sub: `${W}초 최대한`, tag: `${i + 1}/${n}` })); if (i < n - 1) push(rest(Rr)); }
  } else if (f === 'race') {
    ms.forEach((m) => { push(run(P('runM'))); push(work(m)); });
  }
  if (f !== 'race' && where === '마지막') push(runSeg());
  const sum = segs.reduce((t, s) => t + (s.est || 0), 0);
  const cap = f === 'fortime' ? P('cap') * 60 : null;
  return { format: f, segs, total: Math.round(cap ? Math.min(sum, cap) : sum), raw: Math.round(sum), cap };
}

/** AMRAP 기록 글: "5라운드 + 7개" (남은 동작이 모두 횟수면 개수로, 아니면 동작 수로) */
export function amrapResult(items, done) {
  const r = Math.floor(done / items.length), part = items.slice(0, done % items.length);
  if (!part.length) return `${r}라운드`;
  return part.every((x) => x.reps) ? `${r}라운드 + ${part.reduce((t, x) => t + x.reps, 0)}개` : `${r}라운드 + ${part.length}동작`;
}

/** 예상 소요시간 (초) — 예전 estimate() 와 같은 모양으로도 돌려줌 */
export function programEstimate(g, runSec) {
  const t = timeline(g, runSec);
  return { total: t.total, raw: t.raw, cap: t.cap, segs: t.segs.length, format: t.format };
}

/** 빈칸·형식 검사 (schema.sql design_errors 와 같은 규칙) */
export function programErrors(g) {
  const f = formatOf(g), F = FORMATS[f], e = [];
  if (g.format && !FORMATS[g.format]) e.push('훈련 방식');
  g.moves.forEach((m, i) => {
    const lb = `동작 ${i + 1}`;
    const blank = (v) => String(v ?? '').trim() === '';
    if (blank(m.name)) e.push(`${lb} 동작명`);
    if (!MOVE_AREAS.some((a) => a.key === m.area)) e.push(`${lb} 목표 부위`);
    if (m.kind !== '보완' && m.kind !== '향상') e.push(`${lb} 보완/향상`);
    if (blank(m.situation)) e.push(`${lb} 근거 ① 상황`);
    if (blank(m.evidence)) e.push(`${lb} 근거 ② 증거`);
    if (blank(m.link)) e.push(`${lb} 근거 ③ 연결`);
    if (muscleN(m) < 2) e.push(`${lb} 사용 근육 (2개 이상)`);
    if (blank(m.posture)) e.push(`${lb} 정확한 자세`);
    if (blank(m.daily)) e.push(`${lb} 일상·스포츠 활용`);
    if (F.amounts && !(num(m.val) > 0)) e.push(`${lb} 횟수/시간`);
    if (!(num(m.order) >= 1)) e.push(`${lb} 순서`);
  });
  const orders = g.moves.map((m) => num(m.order)).filter((n) => n >= 1);
  if (orders.length === MOVE_COUNT && new Set(orders).size !== MOVE_COUNT) e.push('동작 순서가 겹침');
  for (const k of F.fields) {
    const v = num(g[k]), d = FIELDS[k];
    if (!(v >= d.min && v <= d.max)) e.push(`${d.label} (${d.min}~${d.max}${d.unit})`);
  }
  if (f !== 'race' && runIsOn(g)) {
    if (g.runMode === '분') { if (!(num(g.runMin) >= FIELDS.runMin.min && num(g.runMin) <= FIELDS.runMin.max)) e.push('러닝 시간 (1~30분)'); }
    else if (!(num(g.runDist) > 0)) e.push('러닝 거리');
    if (!F.runWhere.includes(RUN_WHERE_ALIAS[g.runWhere] || g.runWhere)) e.push('러닝 위치');
  }
  return e;
}

const muscleN = (m) => (Array.isArray(m.muscles) ? m.muscles : String(m.muscle ?? '').split(/[,，、·/]/)).filter((x) => String(x ?? '').trim()).length;

/** 제출은 되지만 알려 줄 것 — 안전 칸이 비면 그 동작은 채점에서 △ */
export function moveWarnings(g) {
  const w = [];
  g.moves.forEach((m, i) => { if (!String(m.safety ?? '').trim()) w.push(`동작 ${i + 1} 안전 유의사항이 비어 있어요 → 이 동작은 △ 처리돼요`); });
  return w;
}

/** 지금 형식에서 고칠 만한 점 (제출은 막지 않음) */
export function programHints(g, runSec) {
  const f = formatOf(g), h = [];
  if (f === 'emom') {
    const ev = (num(g.every) || 1) * 60;
    orderedMoves(g).forEach((m) => { const i = m.i; if (moveSec(m) > ev * 0.75) h.push(`동작 ${i + 1}은 ${Math.round(ev / 60)}분 간격 안에 끝내기 어려워요. 횟수를 줄여 보세요.`); });
    const n = Math.floor((num(g.min) || 0) / (ev / 60)), cyc = MOVE_COUNT * emomRepOf(g);
    if (n > 0 && n % cyc !== 0) {
      const want = Math.max(1, Math.round(n / cyc)) * cyc * (ev / 60);
      h.push(`종이 ${n}번 울려서 동작마다 하는 횟수가 달라요.${want <= FIELDS.min.max ? ` 전체 시간을 ${want}분으로 하면 똑같이 맞아요.` : ' 연달아 하는 횟수나 간격을 줄이면 맞출 수 있어요.'}`);
    }
  }
  const t = timeline(g, runSec);
  if (t.cap && t.raw > t.cap) h.push(`예상 시간이 시간 제한(${t.cap / 60}분)보다 길어요. 다 못 끝낼 수 있어요.`);
  return h;
}

/** 형식을 바꿀 때 비어 있는 칸에 기본값 채우기 */
export function withFormatDefaults(g, format) {
  const next = { ...g, format };
  if (repsOnly(format)) next.moves = g.moves.map((m) => (m.mode === '회' ? m : { ...m, mode: '회' }));
  for (const k of FORMATS[format].fields) if (next[k] === '' || next[k] == null) next[k] = fieldDefault(format, k);
  if (RUN_WHERE_ALIAS[next.runWhere]) next.runWhere = RUN_WHERE_ALIAS[next.runWhere];
  if (format !== 'race' && !FORMATS[format].runWhere.includes(next.runWhere)) next.runWhere = '';
  return next;
}

/** 진행표를 한 줄씩 짧게 (미리 보기·교사 화면) */
export function timelineSummary(g) {
  const f = formatOf(g), F = FORMATS[f], P = (k) => (g[k] === '' || g[k] == null ? '?' : g[k]);
  const parts = {
    circuit: `${P('rounds')}바퀴 · 동작 사이 ${P('restMove')}초 · 라운드 사이 ${P('restRound')}초`,
    fortime: `${P('rounds')}라운드 · 제한 ${P('cap')}분`,
    amrap: `${P('min')}분 동안 반복`,
    emom: `${P('min')}분 · ${Number(P('every')) > 1 ? `${P('every')}분마다` : '매 분'} 한 동작${emomRepOf(g) > 1 ? ` · 같은 동작 ${emomRepOf(g)}번 연달아` : ''}`,
    tabata: `${P('work')}초 운동 / ${P('rest')}초 휴식 × ${P('rounds')}`,
    race: `${P('runM')}m 달리기 × ${MOVE_COUNT}`,
  };
  const amt = g.runMode === '분' ? (g.runMin ? `${g.runMin}분` : '') : (g.runDist ? `${g.runDist}m` : '');
  const run = f === 'race' ? '' : runIsOn(g) ? ` · 러닝 ${amt || '?'} (${g.runWhere || '위치 미정'})` : ' · 러닝 없음';
  return `${F.name} — ${parts[f]}${run}`;
}
