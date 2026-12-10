-- 하이브리드 체력 프로그램 데이터베이스 스키마
-- Supabase SQL Editor에 통째로 붙여 넣고 Run 하면 됩니다. (다시 실행해도 안전: 데이터는 지우지 않음)
--
-- 사전 준비: Supabase 대시보드 → Authentication → Sign In / Providers 에서
-- "Anonymous Sign-Ins"를 켜주세요. 학생은 학번+이름, 교사는 아이디+비밀번호로
-- 로그인하며, 둘 다 내부적으로 익명 인증 세션을 쓴다 (양궁 앱과 같은 방식).
--
-- 설계: 모든 테이블에 RLS를 켜고 직접 접근은 막는다. 읽기/쓰기는 전부
-- SECURITY DEFINER RPC 함수로만 하고, 함수 안에서 auth.uid()로 신원을 확인한다.
-- 동작 라이브러리는 3D 움직임 교과서 링크(src/lib/content.js TEXTBOOK_URL)라 DB에 없다.
--
-- 학생 신원: roster.auth_user_id = 지금 익명 세션. 로그인할 때마다 덮어쓰므로
-- 다른 기기에서 로그인하면 이전 기기는 저장이 막히고 "다시 로그인" 안내가 뜬다.

create extension if not exists pgcrypto;

-- ── 테이블 ───────────────────────────────────────────────

create table if not exists teachers (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- 교사는 여러 기기(노트북·태블릿)에서 동시에 로그인할 수 있게 세션을 따로 둔다
create table if not exists teacher_sessions (
  auth_user_id uuid primary key,
  teacher_id uuid not null references teachers(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists app_settings (
  id int primary key default 1 check (id = 1),
  diag_open boolean not null default false,      -- 자가진단·측정·약점 선택 입력 가능
  design_open boolean not null default false,    -- 설계도 작성·제출 가능
  suspicious_chars int not null default 20,      -- 한 번에 이만큼 늘면 '의심 입력'
  avg_overrides jsonb not null default '{}',     -- 학교 평균 기준값 {pushup: 20, run1km: 300(초) ...}
  signup_code text not null default 'hybrid-2026', -- 두 번째 교사부터 계정 만들 때 필요
  updated_at timestamptz not null default now()
);
insert into app_settings (id) values (1) on conflict do nothing;

-- 명렬표: 로그인 검증 기준
create table if not exists roster (
  student_no text primary key,          -- 학번
  class_name text not null,             -- 반 (예: '1', '2')
  number int,                           -- 번호
  name text not null,
  run_text text,                        -- 1km 기록 원문 (예: '4:35')
  run_sec int,                          -- 1km 기록 (초)
  sex text,                             -- '남' | '여' (학교 평균을 같은 성별끼리 비교)
  auth_user_id uuid,
  created_at timestamptz not null default now()
);
alter table roster add column if not exists sex text;
-- 학생 비밀번호 (처음 로그인할 때 학생이 만든다. bcrypt 해시만 저장. 틀려도 잠그지 않음 — 교사 결정 2026-11-26)
-- pin_fails·pin_locked_until 은 예전 잠금 기능의 흔적 (지금은 쓰지 않음)
alter table roster add column if not exists pin_hash text;
alter table roster add column if not exists pin_fails int not null default 0;
alter table roster add column if not exists pin_locked_until timestamptz;
create index if not exists idx_roster_auth on roster(auth_user_id);

-- rev: 학생 기기에서 마지막으로 고친 시각(ms). 늦게 도착한 옛 저장이 최신본을 덮지 못하게 비교한다.
create table if not exists diagnoses (
  student_no text primary key references roster(student_no) on delete cascade on update cascade,
  answers int[] not null default '{}',  -- 30문항(처음 18 + 2026-12-03 추가 12), 1=쉽다 2=가끔 힘듦 3=자주 힘듦, 0=미응답
  done boolean not null default false,
  rev bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists measures (
  student_no text primary key references roster(student_no) on delete cascade on update cascade,
  vals jsonb not null default '{}',     -- 팝스 기록, 교사가 명렬표와 함께 불러옴 {shuttle, sitreach, grip, jump, pushup, plank, pull}
  done boolean not null default false,
  rev bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists weaknesses (
  student_no text primary key references roster(student_no) on delete cascade on update cascade,
  areas text[] not null default '{}',   -- 1~2개 부위 key
  reason text not null default '',
  done boolean not null default false,
  library_viewed boolean not null default false,
  rev bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists designs (
  student_no text primary key references roster(student_no) on delete cascade on update cascade,
  data jsonb not null default '{}',     -- {format, moves:[5개 {name, area, muscle, posture, safety, daily, order, mode, val}], 방식별 칸(rounds, restMove, restRound, cap, min, every, work, rest, runM), runDist, runWhere}
  est_min numeric,
  status text not null default '작성 중' check (status in ('작성 중', '제출')),
  submitted_at timestamptz,
  rev bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists activity_logs (
  id bigserial primary key,
  student_no text not null references roster(student_no) on delete cascade on update cascade,
  kind text not null check (kind in ('이탈', '의심 입력')),
  started_at timestamptz,               -- 이탈: 나간 시각 / 의심 입력: 그 시각
  ended_at timestamptz,                 -- 이탈: 돌아온 시각
  seconds int,                          -- 이탈: 머문 시간
  field text,                           -- 의심 입력: 입력란
  delta int,                            -- 의심 입력: 한 번에 늘어난 글자 수
  note text,
  created_at timestamptz not null default now()
);
create index if not exists idx_logs_student on activity_logs(student_no, started_at);
-- 의심 입력: 그때 넣으려던 글 (2026-12-07)
alter table activity_logs add column if not exists content text;

-- 예전 버전의 동작 라이브러리 표(이제 안 씀)
drop table if exists moves cascade;
drop function if exists admin_upsert_move(uuid, text, text, text, text, text, text, text, text, int);
drop function if exists admin_delete_move(uuid);

create table if not exists scores (
  student_no text primary key references roster(student_no) on delete cascade on update cascade,
  items int[] not null default array[null, null, null, null, null]::int[],  -- 설계 ①~⑤ (각 0~2)
  blank boolean not null default false,  -- 미참여·백지
  design_sum int, design_score int,
  perf1 text not null default '', perf2 text not null default '',  -- '2','1','0','미참여',''
  perf_score int, total int,
  marks jsonb not null default '{}',     -- ②③ 동작별 표시 {muscle:['ok'|'vague'|'empty'], form:['ok'|'tri'|'x']}
  updated_at timestamptz not null default now()
);

-- 채점 ②③ 동작별 표시 (2026-12-03) — 예전 스키마로 만든 DB도 맞춤
alter table scores add column if not exists marks jsonb not null default '{}';   -- {muscle:[5], form:[5]} 교사의 동작별 표시

-- 설계 채점이 6항목 → 5항목(각 2점)으로 바뀜 (예전 스키마로 만든 DB도 맞춤)
alter table scores alter column items set default array[null, null, null, null, null]::int[];

alter table teachers enable row level security;
alter table teacher_sessions enable row level security;
alter table app_settings enable row level security;
alter table roster enable row level security;
alter table diagnoses enable row level security;
alter table measures enable row level security;
alter table weaknesses enable row level security;
alter table designs enable row level security;
alter table activity_logs enable row level security;
alter table scores enable row level security;


-- ── 내부 도우미 (RPC로 부를 수 없게 막음) ─────────────────────

create or replace function try_num(t text) returns numeric
language sql immutable as $$
  select case when t ~ '^\s*-?\d+(\.\d+)?\s*$' then trim(t)::numeric end
$$;

create or replace function me_student() returns roster
language plpgsql security definer set search_path = public, extensions as $$
declare
  r roster%rowtype;
begin
  select * into r from roster where auth_user_id = auth.uid() and auth.uid() is not null;
  if not found then
    raise exception '로그인 정보를 찾을 수 없어요. 다시 로그인해주세요';
  end if;
  return r;
end;
$$;

create or replace function assert_teacher() returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v uuid;
begin
  select teacher_id into v from teacher_sessions where auth_user_id = auth.uid() and auth.uid() is not null;
  if v is null then
    raise exception '선생님 로그인이 필요해요. 다시 로그인해주세요';
  end if;
  return v;
end;
$$;

create or replace function settings_public() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('diagOpen', diag_open, 'designOpen', design_open, 'suspiciousChars', suspicious_chars)
  from app_settings where id = 1
$$;

-- 설계도 빈칸 검사 (src/lib/program.js 의 programErrors 와 같은 규칙)
-- 훈련 방식(format): circuit 서킷 | fortime 포타임 | amrap AMRAP | emom EMOM | tabata 타바타 | race 하이록스식 (없으면 circuit)
create or replace function design_errors(d jsonb) returns text[]
language plpgsql immutable as $$
declare
  e text[] := '{}';
  m jsonb;
  lb text;
  i int;
  o numeric;
  orders numeric[] := '{}';
  f text := coalesce(nullif(d ->> 'format', ''), 'circuit');
  needs_amount boolean;
  fld record;
  v numeric;
  nm int;
  run_on boolean;
begin
  if f not in ('circuit', 'fortime', 'amrap', 'emom', 'tabata', 'race') then
    e := e || '훈련 방식'::text;
    f := 'circuit';
  end if;
  needs_amount := f <> 'tabata';
  for i in 0..4 loop
    m := coalesce(d -> 'moves' -> i, '{}'::jsonb);
    lb := '동작 ' || (i + 1);
    if coalesce(trim(m ->> 'name'), '') = '' then e := e || (lb || ' 동작명'); end if;
    -- 2026-12-03: 목표 부위·종류(보완/향상)·근거 3칸을 동작마다 적음 (맨 위 목표 부위 카드는 없앰)
    if coalesce(m ->> 'area', '') not in ('push', 'pull', 'core', 'legEnd', 'legPow', 'cardio', 'flex') then e := e || (lb || ' 목표 부위'); end if;
    if coalesce(m ->> 'kind', '') not in ('보완', '향상') then e := e || (lb || ' 보완/향상'); end if;
    if coalesce(trim(m ->> 'situation'), '') = '' then e := e || (lb || ' 근거 ① 상황'); end if;
    if coalesce(trim(m ->> 'evidence'), '') = '' then e := e || (lb || ' 근거 ② 증거'); end if;
    if coalesce(trim(m ->> 'link'), '') = '' then e := e || (lb || ' 근거 ③ 연결'); end if;
    -- 사용 근육 2개 이상 (칸 여러 개 muscles, 예전 설계도는 muscle 한 칸을 쉼표·가운뎃점으로 나눠 셈)
    if jsonb_typeof(m -> 'muscles') = 'array' then
      select count(*) into nm from jsonb_array_elements_text(m -> 'muscles') x where trim(x) <> '';
    else
      select count(*) into nm from regexp_split_to_table(coalesce(m ->> 'muscle', ''), '[,，、·/]') x where trim(x) <> '';
    end if;
    if nm < 2 then e := e || (lb || ' 사용 근육 (2개 이상)'); end if;
    if coalesce(trim(m ->> 'posture'), '') = '' then e := e || (lb || ' 정확한 자세'); end if;
    -- 안전 유의사항은 비어도 제출됨 (채점에서 그 동작은 △)
    if coalesce(trim(m ->> 'daily'), '') = '' then e := e || (lb || ' 일상 활용'); end if;
    if needs_amount and coalesce(try_num(m ->> 'val'), 0) <= 0 then e := e || (lb || ' 횟수/시간'); end if;
    o := try_num(m ->> 'order');
    if o is null or o < 1 then e := e || (lb || ' 순서'); else orders := orders || o; end if;
  end loop;
  if cardinality(orders) = 5 and (select count(distinct x) from unnest(orders) x) <> 5 then
    e := e || '동작 순서가 겹침'::text;
  end if;
  -- 방식별 칸과 범위 (program.js FIELDS)
  for fld in
    select * from (values
      ('circuit', 'rounds', '라운드(바퀴)', '번', 1, 20), ('circuit', 'restMove', '동작 사이 휴식', '초', 0, 180), ('circuit', 'restRound', '라운드 사이 휴식', '초', 0, 300),
      ('fortime', 'rounds', '라운드(바퀴)', '번', 1, 20), ('fortime', 'cap', '시간 제한', '분', 3, 30),
      ('amrap', 'min', '전체 시간', '분', 3, 20),
      ('emom', 'min', '전체 시간', '분', 3, 20), ('emom', 'every', '간격', '분', 1, 3),
      ('tabata', 'work', '운동', '초', 10, 60), ('tabata', 'rest', '휴식', '초', 5, 60), ('tabata', 'rounds', '라운드(바퀴)', '번', 1, 20),
      ('race', 'runM', '한 번 달리기', 'm', 50, 400)
    ) as t(fmt, k, label, unit, lo, hi) where fmt = f
  loop
    v := try_num(d ->> fld.k);
    if v is null or v < fld.lo or v > fld.hi then
      e := e || (fld.label || ' (' || fld.lo || '~' || fld.hi || fld.unit || ')');
    end if;
  end loop;
  -- 러닝은 선택 (2026-12-03): runOn 이 없던 예전 설계도는 거리가 있으면 켠 것으로 봄
  run_on := case when d ? 'runOn' then (d ->> 'runOn') = 'true' else coalesce(try_num(d ->> 'runDist'), 0) > 0 end;
  if f <> 'race' and run_on then
    if coalesce(d ->> 'runMode', 'm') = '분' then
      if coalesce(try_num(d ->> 'runMin'), 0) < 1 or try_num(d ->> 'runMin') > 30 then e := e || '러닝 시간 (1~30분)'::text; end if;
    elsif coalesce(try_num(d ->> 'runDist'), 0) <= 0 then e := e || '러닝 거리'::text; end if;
    -- 러닝 위치: 서킷·포타임은 라운드 시작 / 라운드 끝 / 동작 사이 (예전 '라운드마다' = 라운드 끝), 나머지는 시작 전 / 마지막
    if not ((f in ('circuit', 'fortime') and coalesce(d ->> 'runWhere', '') in ('라운드 시작', '라운드 끝', '동작 사이', '라운드마다'))
         or (f in ('amrap', 'emom', 'tabata') and coalesce(d ->> 'runWhere', '') in ('시작 전', '마지막'))) then
      e := e || '러닝 위치'::text;
    end if;
  end if;
  return e;
end;
$$;

-- 설계 환산 (5항목 합계 0~10): 9~10→14, 8→12, 7→10, 5~6→8, 3~4→6, 0~2(제출)→4, 미참여·백지→2
create or replace function design_convert(p_sum int, p_blank boolean) returns int
language sql immutable as $$
  select case
    when p_blank then 2
    when p_sum is null then null
    when p_sum >= 9 then 14 when p_sum >= 8 then 12 when p_sum >= 7 then 10
    when p_sum >= 5 then 8 when p_sum >= 3 then 6 else 4 end
$$;

-- 수행 환산: 2회 합계 4→6, 3→5, 2→4, 1→3, 미참여(또는 0)→2, 둘 다 빈칸→null
create or replace function perf_convert(p1 text, p2 text) returns int
language plpgsql immutable as $$
declare
  nums int[] := '{}';
  s int;
begin
  if coalesce(p1, '') = '' and coalesce(p2, '') = '' then return null; end if;
  if p1 in ('0', '1', '2') then nums := nums || p1::int; end if;
  if p2 in ('0', '1', '2') then nums := nums || p2::int; end if;
  if cardinality(nums) = 0 then return 2; end if;
  select sum(x) into s from unnest(nums) x;
  return case s when 4 then 6 when 3 then 5 when 2 then 4 when 1 then 3 else 2 end;
end;
$$;

-- 측정 항목별 평균. p_sex 가 있으면 그 성별만 (null 이면 1학년 전체)
drop function if exists compute_averages();
create or replace function compute_averages(p_sex text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := '{}';
  ov jsonb;
  k text;
  a numeric; sd numeric; n int;
  o numeric;
begin
  select avg_overrides into ov from app_settings where id = 1;
  foreach k in array array['shuttle', 'sitreach', 'grip', 'jump', 'pushup', 'plank', 'pull', 'run1km'] loop
    if k = 'run1km' then
      select avg(run_sec), stddev_samp(run_sec), count(run_sec) into a, sd, n
      from roster where run_sec is not null and (p_sex is null or sex = p_sex);
    else
      select avg((m.vals ->> k)::numeric), stddev_samp((m.vals ->> k)::numeric), count(*) into a, sd, n
      from measures m join roster r on r.student_no = m.student_no
      where jsonb_typeof(m.vals -> k) = 'number' and (p_sex is null or r.sex = p_sex);
    end if;
    o := try_num(ov ->> k);
    out := out || jsonb_build_object(k, jsonb_build_object(
      'auto', round(a, 2), 'sd', round(sd, 2), 'n', n,
      'avg', round(coalesce(o, a), 2), 'source', case when o is not null then '기준값' else '자동' end));
  end loop;
  return out;
end;
$$;

-- 한 학생이 비교할 평균: 같은 성별 기록이 5명 이상이면 그 성별 평균, 아니면 1학년 전체 평균
create or replace function averages_for(p_sex text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  a_all jsonb := compute_averages(null);
  a_sex jsonb := case when p_sex in ('남', '여') then compute_averages(p_sex) end;
  out jsonb := '{}';
  k text;
begin
  for k in select jsonb_object_keys(a_all) loop
    if a_sex is not null and coalesce((a_sex -> k ->> 'n')::int, 0) >= 5 and a_sex -> k ->> 'source' = '자동' then
      out := out || jsonb_build_object(k, (a_sex -> k) || jsonb_build_object('scope', p_sex || '학생 평균'));
    else
      out := out || jsonb_build_object(k, (a_all -> k) || jsonb_build_object('scope', case when a_all -> k ->> 'source' = '기준값' then '기준값' else '1학년 평균' end));
    end if;
  end loop;
  return out;
end;
$$;

-- 종목별 기록 분포 (이름 없이 값만, 오름차순). 같은 성별이 5명 이상이면 같은 성별, 아니면 1학년 전체
create or replace function distributions_for(p_sex text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := '{}';
  k text;
  v_vals jsonb;
  n int;
  scope text;
begin
  foreach k in array array['shuttle', 'sitreach', 'grip', 'jump', 'pushup', 'plank', 'pull', 'run1km'] loop
    if k = 'run1km' then
      select coalesce(jsonb_agg(run_sec order by run_sec), '[]'), count(*) into v_vals, n
      from roster where run_sec is not null and sex = p_sex;
    else
      select coalesce(jsonb_agg((m.vals ->> k)::numeric order by (m.vals ->> k)::numeric), '[]'), count(*) into v_vals, n
      from measures m join roster r on r.student_no = m.student_no
      where jsonb_typeof(m.vals -> k) = 'number' and r.sex = p_sex;
    end if;
    scope := p_sex || '학생';
    if coalesce(n, 0) < 5 then
      if k = 'run1km' then
        select coalesce(jsonb_agg(run_sec order by run_sec), '[]') into v_vals from roster where run_sec is not null;
      else
        select coalesce(jsonb_agg((ms.vals ->> k)::numeric order by (ms.vals ->> k)::numeric), '[]') into v_vals
        from measures ms where jsonb_typeof(ms.vals -> k) = 'number';
      end if;
      scope := '1학년 전체';
    end if;
    out := out || jsonb_build_object(k, jsonb_build_object('values', v_vals, 'scope', scope));
  end loop;
  return out;
end;
$$;

create or replace function recompute_score(p_student_no text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update scores set
    design_sum = case when array_position(items, null) is null and cardinality(items) = 5
                      then (select sum(x) from unnest(items) x) end,
    updated_at = now()
  where student_no = p_student_no;
  update scores set
    design_score = design_convert(design_sum, blank),
    perf_score = perf_convert(perf1, perf2)
  where student_no = p_student_no;
  update scores set total = case when design_score is not null and perf_score is not null then design_score + perf_score end
  where student_no = p_student_no;
end;
$$;

revoke execute on function me_student() from public, anon, authenticated;
revoke execute on function assert_teacher() from public, anon, authenticated;
revoke execute on function compute_averages(text) from public, anon, authenticated;
revoke execute on function averages_for(text) from public, anon, authenticated;
revoke execute on function distributions_for(text) from public, anon, authenticated;
revoke execute on function recompute_score(text) from public, anon, authenticated;

-- ── 교사 계정 ────────────────────────────────────────────

create or replace function teacher_signup(p_username text, p_password text, p_signup_code text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception '로그인 세션이 없어요. 새로고침 후 다시 시도해주세요'; end if;
  if coalesce(trim(p_username), '') = '' then raise exception '아이디를 입력해주세요'; end if;
  if length(coalesce(p_password, '')) < 4 then raise exception '비밀번호는 4자 이상으로 입력해주세요'; end if;
  -- 첫 계정은 가입 코드 없이, 두 번째부터는 설정의 가입 코드가 필요
  if exists (select 1 from teachers) and coalesce(trim(p_signup_code), '') <> (select signup_code from app_settings where id = 1) then
    raise exception '가입 코드가 올바르지 않아요';
  end if;
  if exists (select 1 from teachers where username = trim(p_username)) then raise exception '이미 사용 중인 아이디예요'; end if;
  insert into teachers (username, password_hash) values (trim(p_username), crypt(p_password, gen_salt('bf'))) returning id into v_id;
  insert into teacher_sessions (auth_user_id, teacher_id) values (auth.uid(), v_id)
  on conflict (auth_user_id) do update set teacher_id = excluded.teacher_id, created_at = now();
  return jsonb_build_object('id', v_id, 'username', trim(p_username));
end;
$$;
grant execute on function teacher_signup(text, text, text) to anon, authenticated;

create or replace function teacher_login(p_username text, p_password text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  t teachers%rowtype;
begin
  if auth.uid() is null then raise exception '로그인 세션이 없어요. 새로고침 후 다시 시도해주세요'; end if;
  select * into t from teachers where username = trim(p_username);
  if not found or t.password_hash <> crypt(coalesce(p_password, ''), t.password_hash) then
    raise exception '아이디 또는 비밀번호가 올바르지 않아요';
  end if;
  insert into teacher_sessions (auth_user_id, teacher_id) values (auth.uid(), t.id)
  on conflict (auth_user_id) do update set teacher_id = excluded.teacher_id, created_at = now();
  return jsonb_build_object('id', t.id, 'username', t.username);
end;
$$;
grant execute on function teacher_login(text, text) to anon, authenticated;

create or replace function teacher_logout() returns void
language sql security definer set search_path = public as $$
  delete from teacher_sessions where auth_user_id = auth.uid()
$$;
grant execute on function teacher_logout() to anon, authenticated;

-- ── 학생 로그인·상태 ─────────────────────────────────────

-- 처음 로그인: 학번·이름 → {status:'setPin'} → 비밀번호를 만들어 다시 부름(p_new_pin = true)
-- 다음부터: 학번·이름 → {status:'pin'} → 비밀번호와 함께 다시 부름
-- 비밀번호 오류는 raise 대신 {status:'error', step, message} 로 돌려준다
drop function if exists student_login(text, text);
create or replace function student_login(p_student_no text, p_name text, p_pin text default null, p_new_pin boolean default false)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  r roster%rowtype;
  v_pin text := coalesce(p_pin, '');
begin
  if auth.uid() is null then raise exception '로그인 세션이 없어요. 새로고침 후 다시 시도해주세요'; end if;
  select * into r from roster where student_no = regexp_replace(coalesce(p_student_no, ''), '\s', '', 'g') for update;
  if not found or regexp_replace(r.name, '\s', '', 'g') <> regexp_replace(coalesce(p_name, ''), '\s', '', 'g') then
    raise exception '명렬표에 없는 학생입니다';
  end if;
  if r.pin_hash is null then
    if v_pin = '' or not p_new_pin then return jsonb_build_object('status', 'setPin'); end if;
    if v_pin !~ '^[0-9]{6}$' then
      return jsonb_build_object('status', 'error', 'step', 'setPin', 'message', '비밀번호는 숫자 6자리로 만들어주세요');
    end if;
    update roster set pin_hash = crypt(v_pin, gen_salt('bf')), pin_fails = 0, pin_locked_until = null, auth_user_id = auth.uid()
    where student_no = r.student_no;
  else
    if v_pin = '' or p_new_pin then return jsonb_build_object('status', 'pin'); end if;
    if r.pin_hash <> crypt(v_pin, r.pin_hash) then
      return jsonb_build_object('status', 'error', 'step', 'pin', 'message', '비밀번호가 맞지 않아요. 잊었으면 선생님께 초기화를 부탁하세요');
    end if;
    update roster set pin_fails = 0, pin_locked_until = null, auth_user_id = auth.uid() where student_no = r.student_no;
  end if;
  return jsonb_build_object('status', 'ok', 'studentNo', r.student_no, 'name', r.name, 'className', r.class_name, 'number', r.number);
end;
$$;
grant execute on function student_login(text, text, text, boolean) to anon, authenticated;

-- 선생님: 학생 비밀번호 초기화 (다음 로그인 때 새로 만듦, 지금 로그인된 기기는 로그아웃)
create or replace function admin_reset_pin(p_student_no text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  update roster set pin_hash = null, pin_fails = 0, pin_locked_until = null, auth_user_id = null where student_no = p_student_no;
  if not found then raise exception '명렬표에 없는 학번이에요'; end if;
end;
$$;
grant execute on function admin_reset_pin(text) to anon, authenticated;

create or replace function student_logout() returns void
language sql security definer set search_path = public as $$
  update roster set auth_user_id = null where auth_user_id = auth.uid() and auth.uid() is not null
$$;
grant execute on function student_logout() to anon, authenticated;

create or replace function get_settings_public() returns jsonb
language sql stable security definer set search_path = public as $$
  select settings_public()
$$;
grant execute on function get_settings_public() to anon, authenticated;

create or replace function get_my_state() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
begin
  return jsonb_build_object(
    'me', jsonb_build_object('studentNo', me.student_no, 'name', me.name, 'className', me.class_name, 'number', me.number, 'sex', me.sex),
    'run', jsonb_build_object('text', me.run_text, 'sec', me.run_sec),
    'diag', (select jsonb_build_object('answers', answers, 'rev', rev) from diagnoses where student_no = me.student_no),
    'measure', (select jsonb_build_object('vals', vals, 'rev', rev) from measures where student_no = me.student_no),
    'weak', (select jsonb_build_object('areas', areas, 'reason', reason, 'rev', rev, 'libraryViewed', library_viewed) from weaknesses where student_no = me.student_no),
    'design', (select jsonb_build_object('data', data, 'status', status, 'submittedAt', submitted_at, 'rev', rev) from designs where student_no = me.student_no),
    'settings', settings_public());
end;
$$;
grant execute on function get_my_state() to anon, authenticated;

-- 학교 평균: 학생에게는 평균·표준편차만 (인원·분포·다른 학생 기록은 보내지 않음)
create or replace function get_school_averages() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  a jsonb := averages_for(me.sex);
  out jsonb := '{}';
  k text;
begin
  for k in select jsonb_object_keys(a) loop
    out := out || jsonb_build_object(k, jsonb_build_object('avg', a -> k -> 'avg', 'sd', a -> k -> 'sd', 'scope', a -> k -> 'scope'));
  end loop;
  return out;
end;
$$;
grant execute on function get_school_averages() to anon, authenticated;

-- 내 성별(또는 1학년 전체)의 종목별 기록 분포 — 이름 없이 값만 (상위 몇 %인지 계산·분포표용)
create or replace function get_my_distributions() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
begin
  return distributions_for(me.sex);
end;
$$;
grant execute on function get_my_distributions() to anon, authenticated;

-- ── 학생 저장 (응답: {ok, code?, settings}) ────────────────

create or replace function save_diag(p_answers int[], p_rev bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  v int[];
begin
  if not (select diag_open from app_settings where id = 1) then
    return jsonb_build_object('ok', false, 'code', 'CLOSED', 'settings', settings_public());
  end if;
  if coalesce(cardinality(p_answers), 0) <> 30 then raise exception '자가진단 응답 개수가 맞지 않아요'; end if;
  select array_agg(case when x between 1 and 3 then x else 0 end order by i) into v
  from unnest(p_answers) with ordinality as t(x, i);
  insert into diagnoses (student_no, answers, done, rev, updated_at)
  values (me.student_no, v, not (0 = any (v)), p_rev, now())
  on conflict (student_no) do update set answers = excluded.answers, done = excluded.done, rev = excluded.rev, updated_at = now()
  where diagnoses.rev <= excluded.rev;
  return jsonb_build_object('ok', true, 'settings', settings_public());
end;
$$;
grant execute on function save_diag(int[], bigint) to anon, authenticated;

-- 측정 기록은 학생이 입력하지 않고 교사가 명렬표와 함께 불러온다 (admin_import_roster)
drop function if exists save_measure(jsonb, bigint);

create or replace function save_weak(p_areas text[], p_reason text, p_rev bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  v_areas text[];
  v_reason text := left(coalesce(p_reason, ''), 1000);
begin
  -- 목표 부위는 진단 결과 단계와 설계도 화면 두 곳에서 고칠 수 있음 (2026-12-03): 자가진단 또는 설계도가 열려 있으면 저장
  if not (select diag_open or design_open from app_settings where id = 1) then
    return jsonb_build_object('ok', false, 'code', 'CLOSED', 'settings', settings_public());
  end if;
  if exists (select 1 from designs where student_no = me.student_no and status = '제출') then
    return jsonb_build_object('ok', false, 'code', 'LOCKED', 'settings', settings_public());
  end if;
  -- 목표 부위: 설계도 동작 부위 5개 중 하나 (2026-11-25 사양: '약점' 1~2개 → '목표 부위' 1개)
  select coalesce(array_agg(a), '{}') into v_areas from (
    select distinct a from unnest(coalesce(p_areas, '{}')) a
    where a in ('push', 'pull', 'core', 'legEnd', 'legPow') limit 1) t;
  insert into weaknesses (student_no, areas, reason, done, rev, updated_at)
  values (me.student_no, v_areas, v_reason, cardinality(v_areas) = 1 and length(trim(v_reason)) >= 10, p_rev, now())
  on conflict (student_no) do update set areas = excluded.areas, reason = excluded.reason, done = excluded.done,
    rev = excluded.rev, updated_at = now()
  where weaknesses.rev <= excluded.rev;
  return jsonb_build_object('ok', true, 'settings', settings_public());
end;
$$;
grant execute on function save_weak(text[], text, bigint) to anon, authenticated;

create or replace function mark_library_viewed() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
begin
  insert into weaknesses (student_no, library_viewed) values (me.student_no, true)
  on conflict (student_no) do update set library_viewed = true;
  return jsonb_build_object('ok', true, 'settings', settings_public());
end;
$$;
grant execute on function mark_library_viewed() to anon, authenticated;

create or replace function save_design(p_data jsonb, p_est numeric, p_rev bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  cur designs%rowtype;
begin
  if not (select design_open from app_settings where id = 1) then
    return jsonb_build_object('ok', false, 'code', 'CLOSED', 'settings', settings_public());
  end if;
  if length(p_data::text) > 30000 then raise exception '설계도 내용이 너무 길어요'; end if;
  select * into cur from designs where student_no = me.student_no;
  if found and cur.status = '제출' then
    return jsonb_build_object('ok', false, 'code', 'LOCKED', 'settings', settings_public(),
      'design', jsonb_build_object('data', cur.data, 'status', cur.status, 'submittedAt', cur.submitted_at, 'rev', cur.rev));
  end if;
  insert into designs (student_no, data, est_min, status, rev, updated_at)
  values (me.student_no, p_data, p_est, '작성 중', p_rev, now())
  on conflict (student_no) do update set data = excluded.data, est_min = excluded.est_min, rev = excluded.rev, updated_at = now()
  where designs.rev <= excluded.rev and designs.status = '작성 중';
  return jsonb_build_object('ok', true, 'settings', settings_public());
end;
$$;
grant execute on function save_design(jsonb, numeric, bigint) to anon, authenticated;

create or replace function submit_design(p_data jsonb, p_est numeric, p_rev bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  cur designs%rowtype;
begin
  if not (select design_open from app_settings where id = 1) then
    return jsonb_build_object('ok', false, 'code', 'CLOSED', 'settings', settings_public());
  end if;
  if length(p_data::text) > 30000 then raise exception '설계도 내용이 너무 길어요'; end if;
  -- 2026-12-03: 빈칸이 있어도 제출할 수 있음 (빈칸은 채점에서 반영). design_errors 는 화면 안내용으로만 남김
  insert into designs (student_no) values (me.student_no) on conflict do nothing;
  select * into cur from designs where student_no = me.student_no for update;
  if cur.status <> '제출' then
    update designs set data = p_data, est_min = p_est, status = '제출', submitted_at = now(),
      rev = greatest(p_rev, (extract(epoch from now()) * 1000)::bigint), updated_at = now()
    where student_no = me.student_no
    returning * into cur;
  end if;
  return jsonb_build_object('ok', true, 'settings', settings_public(),
    'design', jsonb_build_object('data', cur.data, 'status', cur.status, 'submittedAt', cur.submitted_at, 'rev', cur.rev));
end;
$$;
grant execute on function submit_design(jsonb, numeric, bigint) to anon, authenticated;

-- 2026-12-03: 학생이 제출한 뒤에도 스스로 다시 고칠 수 있음 (설계도 작성이 열려 있는 동안). 고친 뒤 다시 제출해야 '제출'이 됨
create or replace function reopen_design() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  cur designs%rowtype;
begin
  if not (select design_open from app_settings where id = 1) then
    return jsonb_build_object('ok', false, 'code', 'CLOSED', 'settings', settings_public());
  end if;
  -- rev를 지금으로 올려서 기기에 남은 옛 사본이 덮어쓰지 못하게 함
  update designs set status = '작성 중', rev = (extract(epoch from now()) * 1000)::bigint, updated_at = now()
  where student_no = me.student_no and status = '제출';
  select * into cur from designs where student_no = me.student_no;
  if not found then raise exception '설계도가 없어요'; end if;
  return jsonb_build_object('ok', true, 'settings', settings_public(),
    'design', jsonb_build_object('data', cur.data, 'status', cur.status, 'submittedAt', cur.submitted_at, 'rev', cur.rev));
end;
$$;
grant execute on function reopen_design() to anon, authenticated;

-- entries: [{type:'leave', start, end, note?} | {type:'paste', field, at, delta, text?}]  (시각은 ms, text = 넣으려던 글)
create or replace function log_activity(p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  e jsonb;
  n int := 0;
begin
  for e in select value from jsonb_array_elements(coalesce(p_entries, '[]')) limit 200 loop
    if e ->> 'type' = 'leave' and try_num(e ->> 'start') is not null and try_num(e ->> 'end') is not null then
      insert into activity_logs (student_no, kind, started_at, ended_at, seconds, note)
      values (me.student_no, '이탈', to_timestamp(try_num(e ->> 'start') / 1000), to_timestamp(try_num(e ->> 'end') / 1000),
        greatest(0, round((try_num(e ->> 'end') - try_num(e ->> 'start')) / 1000))::int, left(e ->> 'note', 100));
      n := n + 1;
    elsif e ->> 'type' = 'paste' and try_num(e ->> 'at') is not null then
      insert into activity_logs (student_no, kind, started_at, field, delta, content)
      values (me.student_no, '의심 입력', to_timestamp(try_num(e ->> 'at') / 1000), left(e ->> 'field', 60), try_num(e ->> 'delta')::int, left(e ->> 'text', 500));
      n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'count', n);
end;
$$;
grant execute on function log_activity(jsonb) to anon, authenticated;

-- ── 교사 화면 ────────────────────────────────────────────

create or replace function admin_overview() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  return jsonb_build_object(
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'studentNo', r.student_no, 'className', r.class_name, 'number', r.number, 'name', r.name,
        'runText', r.run_text, 'runSec', r.run_sec, 'sex', r.sex, 'hasPin', r.pin_hash is not null,
        'diag', coalesce(d.done, false), 'measure', coalesce(m.done, false), 'weak', coalesce((select count(*) = 5 from jsonb_array_elements(case when jsonb_typeof(g.data -> 'moves') = 'array' then g.data -> 'moves' else '[]'::jsonb end) mv
                          where mv ->> 'area' in ('push', 'pull', 'core', 'legEnd', 'legPow', 'cardio', 'flex') and mv ->> 'kind' in ('보완', '향상')), false),
        'designStatus', g.status, 'submittedAt', g.submitted_at, 'estMin', g.est_min,
        'leaves', coalesce(l.leaves, 0), 'leaveSec', coalesce(l.leave_sec, 0), 'sus', coalesce(l.sus, 0), 'maxDelta', coalesce(l.max_delta, 0),
        'score', case when sc.student_no is null then null else to_jsonb(sc) - 'student_no' end
      ) order by r.class_name, r.number)
      from roster r
      left join diagnoses d on d.student_no = r.student_no
      left join measures m on m.student_no = r.student_no
      left join weaknesses w on w.student_no = r.student_no
      left join designs g on g.student_no = r.student_no
      left join scores sc on sc.student_no = r.student_no
      left join (
        select student_no,
          count(*) filter (where kind = '이탈') as leaves,
          coalesce(sum(seconds) filter (where kind = '이탈'), 0) as leave_sec,
          count(*) filter (where kind = '의심 입력') as sus,
          coalesce(max(delta), 0) as max_delta
        from activity_logs
        where coalesce(note, '') not like '논술%' and coalesce(field, '') not like '논술%'   -- 논술평가 중 기록은 논술평가 탭에서 따로 셈
        group by student_no
      ) l on l.student_no = r.student_no
    ), '[]'::jsonb),
    'settings', (select jsonb_build_object('diagOpen', diag_open, 'designOpen', design_open, 'suspiciousChars', suspicious_chars,
                   'avgOverrides', avg_overrides, 'signupCode', signup_code) from app_settings where id = 1),
    'averages', compute_averages(null),
    'averagesBySex', jsonb_build_object('남', compute_averages('남'), '여', compute_averages('여')));
end;
$$;
grant execute on function admin_overview() to anon, authenticated;

create or replace function admin_student_detail(p_student_no text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r roster%rowtype;
begin
  perform assert_teacher();
  select * into r from roster where student_no = p_student_no;
  if not found then raise exception '명렬표에 없는 학번이에요'; end if;
  return jsonb_build_object(
    'student', jsonb_build_object('studentNo', r.student_no, 'name', r.name, 'className', r.class_name, 'number', r.number,
                 'runText', r.run_text, 'runSec', r.run_sec, 'sex', r.sex, 'hasPin', r.pin_hash is not null),
    'diag', (select jsonb_build_object('answers', answers, 'done', done, 'updatedAt', updated_at) from diagnoses where student_no = r.student_no),
    'measure', (select jsonb_build_object('vals', vals, 'done', done) from measures where student_no = r.student_no),
    'weak', (select jsonb_build_object('areas', areas, 'reason', reason, 'done', done, 'updatedAt', updated_at) from weaknesses where student_no = r.student_no),
    'design', (select jsonb_build_object('data', data, 'status', status, 'submittedAt', submitted_at, 'estMin', est_min, 'updatedAt', updated_at)
               from designs where student_no = r.student_no),
    'score', (select to_jsonb(s) - 'student_no' from scores s where student_no = r.student_no),
    'logs', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'startedAt', started_at, 'endedAt', ended_at, 'seconds', seconds,
               'field', field, 'delta', delta, 'note', note, 'text', content) order by started_at, id) from activity_logs where student_no = r.student_no), '[]'::jsonb),
    'averages', averages_for(r.sex),
    'distributions', distributions_for(r.sex));
end;
$$;
grant execute on function admin_student_detail(text) to anon, authenticated;

create or replace function admin_save_score(p_student_no text, p_items int[], p_blank boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  maxes int[] := array[2, 2, 2, 2, 2];
  v int[] := '{}';
  i int;
  x int;
begin
  perform assert_teacher();
  if not exists (select 1 from roster where student_no = p_student_no) then raise exception '명렬표에 없는 학번이에요'; end if;
  for i in 1..5 loop
    x := p_items[i];
    v := v || case when x is null then null else greatest(0, least(maxes[i], x)) end;
  end loop;
  insert into scores (student_no, items, blank) values (p_student_no, v, coalesce(p_blank, false))
  on conflict (student_no) do update set items = excluded.items, blank = excluded.blank;
  perform recompute_score(p_student_no);
  return (select to_jsonb(s) - 'student_no' from scores s where student_no = p_student_no);
end;
$$;
grant execute on function admin_save_score(text, int[], boolean) to anon, authenticated;

-- 채점 ②③ 동작별 표시 저장 (2026-12-03). 점수(items)는 admin_save_score 로 따로 저장
create or replace function admin_save_marks(p_student_no text, p_marks jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v jsonb;
begin
  perform assert_teacher();
  if not exists (select 1 from roster where student_no = p_student_no) then raise exception '명렬표에 없는 학번이에요'; end if;
  v := jsonb_build_object(
    'muscle', (select jsonb_agg(case when x in ('ok', 'vague', 'empty') then to_jsonb(x) else 'null'::jsonb end order by i)
               from generate_series(0, 4) i, lateral (select p_marks -> 'muscle' ->> i as x) t),
    'form', (select jsonb_agg(case when x in ('ok', 'tri', 'x') then to_jsonb(x) else 'null'::jsonb end order by i)
             from generate_series(0, 4) i, lateral (select p_marks -> 'form' ->> i as x) t));
  insert into scores (student_no, marks) values (p_student_no, v)
  on conflict (student_no) do update set marks = excluded.marks, updated_at = now();
  return (select to_jsonb(s) - 'student_no' from scores s where student_no = p_student_no);
end;
$$;
grant execute on function admin_save_marks(text, jsonb) to anon, authenticated;

create or replace function admin_save_perf(p_student_no text, p_p1 text, p_p2 text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  if not exists (select 1 from roster where student_no = p_student_no) then raise exception '명렬표에 없는 학번이에요'; end if;
  if coalesce(p_p1, '') not in ('', '0', '1', '2', '미참여') or coalesce(p_p2, '') not in ('', '0', '1', '2', '미참여') then
    raise exception '수행 기록은 2·1·0·미참여 중에서 골라주세요';
  end if;
  insert into scores (student_no, perf1, perf2) values (p_student_no, coalesce(p_p1, ''), coalesce(p_p2, ''))
  on conflict (student_no) do update set perf1 = excluded.perf1, perf2 = excluded.perf2;
  perform recompute_score(p_student_no);
  return (select to_jsonb(s) - 'student_no' from scores s where student_no = p_student_no);
end;
$$;
grant execute on function admin_save_perf(text, text, text) to anon, authenticated;

create or replace function admin_unlock_design(p_student_no text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  -- rev를 지금으로 올려서 학생 기기에 남은 옛 사본이 덮어쓰지 못하게 함
  update designs set status = '작성 중', rev = (extract(epoch from now()) * 1000)::bigint, updated_at = now()
  where student_no = p_student_no;
  if not found then raise exception '설계도가 없어요'; end if;
end;
$$;
grant execute on function admin_unlock_design(text) to anon, authenticated;

-- p_patch: {diagOpen?, designOpen?, suspiciousChars?, avgOverrides?, signupCode?}
create or replace function admin_save_settings(p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  update app_settings set
    diag_open = coalesce((p_patch ->> 'diagOpen')::boolean, diag_open),
    design_open = coalesce((p_patch ->> 'designOpen')::boolean, design_open),
    suspicious_chars = coalesce(greatest(5, try_num(p_patch ->> 'suspiciousChars')::int), suspicious_chars),
    avg_overrides = coalesce(p_patch -> 'avgOverrides', avg_overrides),
    signup_code = coalesce(nullif(trim(p_patch ->> 'signupCode'), ''), signup_code),
    updated_at = now()
  where id = 1;
  return admin_overview();
end;
$$;
grant execute on function admin_save_settings(jsonb) to anon, authenticated;

-- p_rows: [{studentNo, className, number, name, sex?, runText, runSec, vals?}]  — 학번 기준으로 추가/수정
-- vals(팝스 측정 기록)가 있으면 그 학생의 측정 기록을 그 값으로 바꾼다. 자가진단·설계도 등 다른 기록은 그대로.
-- 이름이 빈 줄은 '덧붙이기': 이미 있는 학번에 1km·측정 기록만 더한다 (예: 1km 기록 파일).
create or replace function admin_import_roster(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e jsonb;
  v_no text;
  ins int := 0;
  upd int := 0;
  skipped text[] := '{}';
begin
  perform assert_teacher();
  for e in select value from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    v_no := regexp_replace(coalesce(e ->> 'studentNo', ''), '\s', '', 'g');
    -- 이름 없이 학번 + 기록만 있는 줄: 이미 있는 학생의 1km·측정 기록만 덧붙임
    if v_no <> '' and coalesce(trim(e ->> 'name'), '') = '' and exists (select 1 from roster where student_no = v_no) then
      if try_num(e ->> 'runSec') is not null then
        update roster set run_text = nullif(trim(e ->> 'runText'), ''), run_sec = try_num(e ->> 'runSec')::int where student_no = v_no;
      end if;
      if jsonb_typeof(e -> 'vals') = 'object' then
        insert into measures (student_no, vals, done, rev, updated_at)
        values (v_no, (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(e -> 'vals')
                       where key in ('shuttle', 'sitreach', 'grip', 'jump', 'pushup', 'plank', 'pull') and jsonb_typeof(value) = 'number'),
                true, (extract(epoch from now()) * 1000)::bigint, now())
        on conflict (student_no) do update set vals = measures.vals || excluded.vals, done = true, rev = excluded.rev, updated_at = now();
      end if;
      upd := upd + 1;
      continue;
    end if;
    if v_no <> '' and coalesce(trim(e ->> 'name'), '') = '' then
      skipped := skipped || v_no;   -- 명렬표에 없는 학번의 덧붙이기 줄은 건너뜀
      continue;
    end if;
    if v_no = '' or coalesce(trim(e ->> 'name'), '') = '' or coalesce(trim(e ->> 'className'), '') = '' then
      raise exception '학번·이름·반이 비어 있는 줄이 있어요: %', e::text;
    end if;
    if exists (select 1 from roster where student_no = v_no) then upd := upd + 1; else ins := ins + 1; end if;
    insert into roster (student_no, class_name, number, name, sex, run_text, run_sec)
    values (v_no, trim(e ->> 'className'), try_num(e ->> 'number')::int, trim(e ->> 'name'),
            case when trim(e ->> 'sex') in ('남', '여') then trim(e ->> 'sex') end,
            nullif(trim(e ->> 'runText'), ''), try_num(e ->> 'runSec')::int)
    on conflict (student_no) do update set class_name = excluded.class_name, number = excluded.number,
      name = excluded.name, sex = coalesce(excluded.sex, roster.sex),
      -- 1km 칸이 없는 표(예: 팝스 시트)를 다시 불러와도 이미 등록한 1km 기록은 지우지 않음
      run_text = coalesce(excluded.run_text, roster.run_text), run_sec = coalesce(excluded.run_sec, roster.run_sec);
    if jsonb_typeof(e -> 'vals') = 'object' then
      insert into measures (student_no, vals, done, rev, updated_at)
      values (v_no, (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(e -> 'vals')
                     where key in ('shuttle', 'sitreach', 'grip', 'jump', 'pushup', 'plank', 'pull') and jsonb_typeof(value) = 'number'),
              true, (extract(epoch from now()) * 1000)::bigint, now())
      on conflict (student_no) do update set vals = excluded.vals, done = true, rev = excluded.rev, updated_at = now();
    end if;
  end loop;
  return jsonb_build_object('inserted', ins, 'updated', upd, 'skipped', to_jsonb(skipped));
end;
$$;
grant execute on function admin_import_roster(jsonb) to anon, authenticated;

-- 설계도 전체 내려받기 (사양의 '설계도 탭' 열) — 명렬표 순서, 설계도·목표 부위가 없는 학생도 포함
create or replace function admin_export_designs() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'studentNo', r.student_no, 'className', r.class_name, 'number', r.number, 'name', r.name, 'runSec', r.run_sec,
      'target', w.areas, 'reason', w.reason,
      'data', g.data, 'estMin', g.est_min, 'status', g.status, 'submittedAt', g.submitted_at
    ) order by r.class_name, r.number)
    from roster r
    left join weaknesses w on w.student_no = r.student_no
    left join designs g on g.student_no = r.student_no
  ), '[]'::jsonb);
end;
$$;
grant execute on function admin_export_designs() to anon, authenticated;

create or replace function admin_delete_student(p_student_no text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  delete from roster where student_no = p_student_no;   -- 그 학생의 모든 기록도 함께 지워짐
end;
$$;
grant execute on function admin_delete_student(text) to anon, authenticated;



-- ══ 실시간 현황판 · 학생 화면 실시간 보기 · 집중 모드 (2026-12-02, 파라런 글쓰기 지킴이에서 옮김) ══

-- 지금 상태: 학생마다 한 줄 (설계도 화면에 들어온 시각, 마지막 소식, 지금 나가 있으면 나간 시각)
create table if not exists live_status (
  student_no text primary key references roster(student_no) on delete cascade on update cascade,
  entered_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  away_since timestamptz
);
-- 2026-12-03: 실시간 현황판을 앱 전체로 넓힘 → 지금 보고 있는 단계 (diag | measure | result | library | design)
alter table live_status add column if not exists step text;
-- 설계도 화면에 들어온 기록 (오늘 시각표용)
create table if not exists live_enters (
  id bigserial primary key,
  student_no text not null references roster(student_no) on delete cascade on update cascade,
  at timestamptz not null default now()
);
create index if not exists idx_live_enters on live_enters(student_no, at);
-- 학생 화면 거울: 학생마다 한 줄을 덮어씀. watched_until = 선생님이 보고 있는 동안만 미래 시각
create table if not exists design_mirror (
  student_no text primary key references roster(student_no) on delete cascade on update cascade,
  data jsonb,
  view jsonb,
  updated_at timestamptz,
  watched_until timestamptz
);
-- 집중 모드: {반: 끝나는 시각} — 끄는 걸 잊어도 60분 뒤 저절로 꺼짐
alter table app_settings add column if not exists focus jsonb not null default '{}';

alter table live_status enable row level security;
alter table live_enters enable row level security;
alter table design_mirror enable row level security;

create or replace function focus_for(p_class text) returns timestamptz
language sql stable security definer set search_path = public as $$
  select case when (focus ->> p_class)::timestamptz > now() then (focus ->> p_class)::timestamptz end
  from app_settings where id = 1
$$;
revoke execute on function focus_for(text) from public, anon, authenticated;

create or replace function seoul_today() returns timestamptz
language sql stable as $$
  select (date_trunc('day', now() at time zone 'Asia/Seoul')) at time zone 'Asia/Seoul'
$$;

-- 학생: 설계도 화면에서 15초마다 / 나갈 때 / 돌아올 때. 답에 집중 모드 끝 시각을 같이 준다
-- 2026-12-03: p_step 추가 (예전 2칸짜리 함수는 지움 — 이름이 같으면 호출이 헷갈림)
drop function if exists live_ping(text, bigint);
create or replace function live_ping(p_state text, p_at bigint default null, p_step text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  v_locked boolean;
  v_at timestamptz := now();
  v_step text := case when p_step in ('diag', 'measure', 'result', 'library', 'design') then p_step end;
begin
  v_locked := exists (select 1 from designs where student_no = me.student_no and status = '제출');
  if p_at is not null then
    v_at := to_timestamp(p_at / 1000.0);
    if v_at > now() + interval '1 minute' or v_at < now() - interval '1 day' then v_at := now(); end if;
  end if;
  -- 제출해서 잠긴 뒤에는 상태를 받지 않는다 (제출하고 나가는 건 이탈이 아님)
  if not v_locked and p_state in ('enter', 'here', 'away', 'back') then
    insert into live_status (student_no, entered_at, last_seen_at, away_since, step)
    values (me.student_no, now(), now(), case when p_state = 'away' then v_at end, v_step)
    on conflict (student_no) do update set
      last_seen_at = now(),
      step = coalesce(v_step, live_status.step),
      entered_at = case when p_state = 'enter' then now() else live_status.entered_at end,
      away_since = case when p_state = 'away' then coalesce(live_status.away_since, v_at) else null end;
    if p_state = 'enter' then insert into live_enters (student_no) values (me.student_no); end if;
  end if;
  return jsonb_build_object('focusUntil', focus_for(me.class_name), 'locked', v_locked);
end;
$$;
grant execute on function live_ping(text, bigint, text) to anon, authenticated;

-- 학생: 지금 화면(아직 저장 안 된 설계도 포함) + 보고 있는 위치. 답의 watched = 선생님이 지금 보고 있는지
create or replace function mirror_push(p_data jsonb, p_view jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  v jsonb := coalesce(p_view, '{}');
  w timestamptz;
begin
  if exists (select 1 from designs where student_no = me.student_no and status = '제출') then
    return jsonb_build_object('ok', false, 'locked', true);
  end if;
  if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text) > 200000 then
    return jsonb_build_object('ok', false);
  end if;
  insert into design_mirror (student_no, data, view, updated_at)
  values (me.student_no, p_data, jsonb_build_object(
      'w', try_num(v ->> 'w'), 'h', try_num(v ->> 'h'), 'hh', try_num(v ->> 'hh'), 'anchor', try_num(v ->> 'anchor'), 'dy', try_num(v ->> 'dy'),
      'focus', try_num(v ->> 'focus'), 'tb', coalesce((v ->> 'tb')::boolean, false), 'timer', coalesce((v ->> 'timer')::boolean, false),
      'away', coalesce((v ->> 'away')::boolean, false)), now())
  on conflict (student_no) do update set data = excluded.data, view = excluded.view, updated_at = now()
  returning watched_until into w;
  return jsonb_build_object('ok', true, 'watched', coalesce(w > now(), false));
end;
$$;
grant execute on function mirror_push(jsonb, jsonb) to anon, authenticated;

-- 선생님: 한 반의 지금 상태 + 오늘 들어옴·이탈 시각표
create or replace function admin_live(p_class text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t0 timestamptz := seoul_today();
begin
  perform assert_teacher();
  return jsonb_build_object(
    'now', now(),
    'focusUntil', focus_for(p_class),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'studentNo', r.student_no, 'number', r.number, 'name', r.name,
        'designStatus', g.status, 'submittedAt', g.submitted_at,
        'enteredAt', ls.entered_at, 'lastSeenAt', ls.last_seen_at, 'awaySince', ls.away_since, 'step', ls.step,
        'events', coalesce((
          select jsonb_agg(x order by x ->> 'at') from (
            select jsonb_build_object('kind', 'enter', 'at', e.at) x from live_enters e where e.student_no = r.student_no and e.at >= t0
            union all
            select jsonb_build_object('kind', 'leave', 'at', l.started_at, 'seconds', l.seconds) from activity_logs l
            where l.student_no = r.student_no and l.kind = '이탈' and l.started_at >= t0
          ) ev), '[]'::jsonb)
      ) order by r.number, r.student_no)
      from roster r
      left join designs g on g.student_no = r.student_no
      left join live_status ls on ls.student_no = r.student_no and ls.last_seen_at >= t0
      where r.class_name = p_class
    ), '[]'::jsonb));
end;
$$;
grant execute on function admin_live(text) to anon, authenticated;

-- 선생님: 학생 한 명의 거울. 읽을 때마다 watched_until 을 15초 늘려 학생 기기가 1.5초 간격으로 보내게 함
create or replace function admin_mirror(p_student_no text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r roster%rowtype;
  m design_mirror%rowtype;
begin
  perform assert_teacher();
  select * into r from roster where student_no = p_student_no;
  if not found then raise exception '명렬표에 없는 학번이에요'; end if;
  insert into design_mirror (student_no, watched_until) values (r.student_no, now() + interval '15 seconds')
  on conflict (student_no) do update set watched_until = now() + interval '15 seconds'
  returning * into m;
  return jsonb_build_object(
    'now', now(),
    'student', jsonb_build_object('studentNo', r.student_no, 'name', r.name, 'className', r.class_name, 'number', r.number, 'runSec', r.run_sec),
    'mirror', case when m.data is null then null else jsonb_build_object('data', m.data, 'view', m.view, 'updatedAt', m.updated_at) end,
    'design', (select jsonb_build_object('data', data, 'status', status, 'submittedAt', submitted_at, 'updatedAt', updated_at) from designs where student_no = r.student_no),
    'weak', (select jsonb_build_object('areas', areas, 'reason', reason) from weaknesses where student_no = r.student_no),
    'live', (select jsonb_build_object('lastSeenAt', last_seen_at, 'awaySince', away_since, 'step', step) from live_status where student_no = r.student_no and last_seen_at >= seoul_today()));
end;
$$;
grant execute on function admin_mirror(text) to anon, authenticated;

-- 선생님: 집중 모드 켜기(60분) / 끄기
create or replace function admin_set_focus(p_class text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  update app_settings set
    focus = case when p_on then focus || jsonb_build_object(p_class, now() + interval '60 minutes') else focus - p_class end,
    updated_at = now()
  where id = 1;
  return jsonb_build_object('focusUntil', focus_for(p_class));
end;
$$;
grant execute on function admin_set_focus(text, boolean) to anon, authenticated;


-- ══ 논술형 평가 (2026-12-06) ══
-- 로그인 뒤 '체력 프로그램 구성 / 논술형 평가' 중 고름. 학생이 '응시 준비'를 누르면 선생님 화면에 준비됨으로 뜨고,
-- 선생님이 반별로 '시작'을 눌러야 시험지가 보인다. 붙여넣기 차단·이탈 기록·집중 모드·실시간 보기는 설계도와 같은 방식.

-- 시험지 (하나): questions = [{q: 문제, max: 글자 수 제한(0=없음)}], minutes = 제한 시간(0=없음)
create table if not exists essay_exam (
  id int primary key default 1 check (id = 1),
  title text not null default '논술형 평가',
  intro text not null default '',
  questions jsonb not null default '[]',
  minutes int not null default 0,
  updated_at timestamptz not null default now()
);
insert into essay_exam (id) values (1) on conflict do nothing;
-- 반별 진행: 시작 시각 / 제한 시간이 있으면 끝날 시각 / 선생님이 끝낸 시각
create table if not exists essay_class (
  class_name text primary key,
  started_at timestamptz,
  ends_at timestamptz,
  ended_at timestamptz
);
-- 학생 답안: answers = ["1번 답", "2번 답", …]. '응시 준비'를 누를 때 줄이 생김
create table if not exists essays (
  student_no text primary key references roster(student_no) on delete cascade on update cascade,
  answers jsonb not null default '[]',
  cur int,                              -- 지금 쓰고 있는 문제 번호 (0부터)
  ready_at timestamptz,
  status text not null default '준비' check (status in ('준비', '작성 중', '제출')),
  submitted_at timestamptz,
  rev bigint not null default 0,
  last_seen_at timestamptz,
  away_since timestamptz,
  updated_at timestamptz not null default now()
);
-- 2026-12-06 (2): 문항을 여러 칸으로 (questions[i] = {title, points, blocks:[…], parts:[{key, label, type: short|text|pick, …}]}),
-- 답안도 문항마다 {칸: 글 | [고른 번호…]}. 예전 모양({q, max} / 글 하나)도 그대로 받음.
-- rubric = 정답·예시 답안·채점 기준 (선생님 화면에만 내려 줌. 학생용 함수는 이 칸을 읽지 않는다)
alter table essay_exam add column if not exists rubric jsonb not null default '[]';
-- 채점: marks {문항번호: {확인칸: 값}}, manual {문항번호: 직접 고른 점수}, scores [문항별 점수], base = 미응시·백지(기본점수)
create table if not exists essay_scores (
  student_no text primary key references roster(student_no) on delete cascade on update cascade,
  marks jsonb not null default '{}',
  manual jsonb not null default '{}',
  scores jsonb not null default '[]',
  total numeric,
  base boolean,
  base_score numeric,
  updated_at timestamptz not null default now()
);
alter table essay_scores enable row level security;
-- 결석·종이 응시 표시 (선생님이 명단에서 고름, 2026-12-08). 없으면 = 앱으로 응시
create table if not exists essay_attend (
  student_no text primary key references roster(student_no) on delete cascade on update cascade,
  kind text not null check (kind in ('결석', '종이')),
  updated_at timestamptz not null default now()
);
alter table essay_attend enable row level security;
alter table essay_exam enable row level security;
alter table essay_class enable row level security;
alter table essays enable row level security;

-- 문항별 글자 수 [n, n, …] (고르기 칸은 세지 않음)
create or replace function essay_chars(a jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_agg(
    case jsonb_typeof(q)
      when 'string' then length(q #>> '{}')
      when 'object' then (select coalesce(sum(length(v.value #>> '{}')), 0) from jsonb_each(q) v where jsonb_typeof(v.value) = 'string')
      else 0 end order by ord), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) with ordinality as t(q, ord)
$$;

-- 반의 지금 단계: wait(시작 전) | run(진행 중) | end(끝남)
create or replace function essay_phase(p_class text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when c.started_at is null then 'wait'
                when c.ended_at is not null or (c.ends_at is not null and now() > c.ends_at) then 'end'
                else 'run' end
    from essay_class c where c.class_name = p_class), 'wait')
$$;
-- 끝난(끝날) 시각
create or replace function essay_end_at(p_class text) returns timestamptz
language sql stable security definer set search_path = public as $$
  select case when ended_at is not null and ends_at is not null then least(ended_at, ends_at) else coalesce(ended_at, ends_at) end
  from essay_class where class_name = p_class
$$;
revoke execute on function essay_phase(text) from public, anon, authenticated;
revoke execute on function essay_end_at(text) from public, anon, authenticated;

-- 학생: 지금 상태 (3~5초마다 물어봄 + 나갈 때 'away'). 시험지는 선생님이 시작한 뒤에만 준다
create or replace function essay_state(p_state text default 'here', p_at bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  e essays%rowtype;
  c essay_class%rowtype;
  v_phase text := essay_phase(me.class_name);
  v_at timestamptz := now();
  v_has boolean;
begin
  if p_at is not null then
    v_at := to_timestamp(p_at / 1000.0);
    if v_at > now() + interval '1 minute' or v_at < now() - interval '1 day' then v_at := now(); end if;
  end if;
  update essays set last_seen_at = now(),
    away_since = case when p_state = 'away' then coalesce(away_since, v_at) else null end,
    status = case when status = '준비' and v_phase = 'run' then '작성 중' else status end
  where student_no = me.student_no returning * into e;
  v_has := found;
  select * into c from essay_class where class_name = me.class_name;
  return jsonb_build_object(
    'now', now(), 'phase', v_phase, 'ready', v_has,
    'status', e.status, 'submittedAt', e.submitted_at, 'rev', coalesce(e.rev, 0),
    'startedAt', c.started_at, 'endsAt', essay_end_at(me.class_name),
    'answers', case when v_has and v_phase <> 'wait' then e.answers end,
    'exam', case when v_has and v_phase <> 'wait' then
      (select jsonb_build_object('title', title, 'intro', intro, 'questions', questions, 'minutes', minutes) from essay_exam where id = 1) end,
    'title', (select title from essay_exam where id = 1));
end;
$$;
grant execute on function essay_state(text, bigint) to anon, authenticated;

-- 학생: 응시 준비
create or replace function essay_ready() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
begin
  insert into essays (student_no, ready_at, last_seen_at) values (me.student_no, now(), now())
  on conflict (student_no) do update set ready_at = coalesce(essays.ready_at, now()), last_seen_at = now(), away_since = null;
  return essay_state('here', null);
end;
$$;
grant execute on function essay_ready() to anon, authenticated;

-- 학생: 자동 저장 (끝난 뒤 20초까지는 마지막 저장을 받아 줌)
create or replace function essay_save(p_answers jsonb, p_rev bigint, p_cur int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  e essays%rowtype;
  v_phase text := essay_phase(me.class_name);
begin
  if jsonb_typeof(p_answers) is distinct from 'array' or length(p_answers::text) > 80000 then raise exception '답안이 너무 길어요'; end if;
  select * into e from essays where student_no = me.student_no;
  if not found or v_phase = 'wait' then return jsonb_build_object('ok', false, 'code', 'WAIT'); end if;
  if e.status = '제출' then return jsonb_build_object('ok', false, 'code', 'LOCKED'); end if;
  if v_phase = 'end' and now() > essay_end_at(me.class_name) + interval '20 seconds' then
    return jsonb_build_object('ok', false, 'code', 'END');
  end if;
  update essays set answers = p_answers, rev = p_rev, cur = p_cur, status = '작성 중', last_seen_at = now(), updated_at = now()
  where student_no = me.student_no and rev <= p_rev and status <> '제출';
  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function essay_save(jsonb, bigint, int) to anon, authenticated;

-- 학생: 제출 (몇 글자를 썼든 제출할 수 있음. 제출하면 잠김)
create or replace function essay_submit(p_answers jsonb, p_rev bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  e essays%rowtype;
  v_phase text := essay_phase(me.class_name);
  v_late boolean;
begin
  if jsonb_typeof(p_answers) is distinct from 'array' or length(p_answers::text) > 80000 then raise exception '답안이 너무 길어요'; end if;
  select * into e from essays where student_no = me.student_no for update;
  if not found or v_phase = 'wait' then return jsonb_build_object('ok', false, 'code', 'WAIT'); end if;
  v_late := v_phase = 'end' and now() > essay_end_at(me.class_name) + interval '20 seconds';
  if e.status <> '제출' then
    -- 끝난 지 오래면 답은 바꾸지 않고(마지막 저장본 그대로) 제출 표시만
    update essays set answers = case when v_late or rev > p_rev then answers else p_answers end,
      rev = greatest(rev, p_rev), status = '제출', submitted_at = now(), away_since = null, updated_at = now()
    where student_no = me.student_no returning * into e;
  end if;
  return jsonb_build_object('ok', true, 'status', e.status, 'submittedAt', e.submitted_at, 'answers', e.answers, 'rev', e.rev);
end;
$$;
grant execute on function essay_submit(jsonb, bigint) to anon, authenticated;

-- 선생님: 시험지 + 반별 진행 상태
create or replace function admin_essay_get() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  return jsonb_build_object(
    'now', now(),
    'exam', (select jsonb_build_object('title', title, 'intro', intro, 'questions', questions, 'minutes', minutes, 'updatedAt', updated_at) from essay_exam where id = 1),
    'classes', coalesce((select jsonb_agg(jsonb_build_object('className', class_name, 'phase', essay_phase(class_name),
        'startedAt', started_at, 'endsAt', essay_end_at(class_name))) from essay_class), '[]'::jsonb));
end;
$$;
grant execute on function admin_essay_get() to anon, authenticated;

-- 선생님: 시험지 저장. p_exam = {title, intro, minutes, questions:[{q, max}]}
create or replace function admin_essay_set(p_exam jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_q jsonb;
begin
  perform assert_teacher();
  select coalesce(jsonb_agg(jsonb_build_object('q', left(x ->> 'q', 4000), 'max', greatest(0, least(20000, coalesce(try_num(x ->> 'max'), 0)))::int) order by ord), '[]'::jsonb)
  into v_q
  from jsonb_array_elements(case when jsonb_typeof(p_exam -> 'questions') = 'array' then p_exam -> 'questions' else '[]'::jsonb end) with ordinality as t(x, ord)
  where ord <= 20 and btrim(coalesce(x ->> 'q', '')) <> '';
  update essay_exam set
    title = coalesce(nullif(btrim(left(p_exam ->> 'title', 100)), ''), '논술형 평가'),
    intro = coalesce(left(p_exam ->> 'intro', 4000), ''),
    minutes = greatest(0, least(600, coalesce(try_num(p_exam ->> 'minutes'), 0)))::int,
    questions = case when p_exam ? 'questions' then v_q else questions end, updated_at = now()
  where id = 1;
  return admin_essay_get();
end;
$$;
grant execute on function admin_essay_set(jsonb) to anon, authenticated;

-- 선생님: 반별 진행. start 시작 | end 끝내기 | reopen 다시 열기(시간 제한 없이) | extend p_min분 더 | reset 이 반 답안·진행 모두 지우기
create or replace function admin_essay_control(p_class text, p_action text, p_min int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_min int;
  v_end timestamptz;
begin
  perform assert_teacher();
  if not exists (select 1 from roster where class_name = p_class) then raise exception '없는 반이에요'; end if;
  -- 끝난 뒤 다시 열거나 시간을 늘리면: 끝날 때 자동으로 제출된 답안은 다시 쓸 수 있게 풀어 줌 (그 전에 스스로 제출한 학생은 그대로)
  if p_action in ('reopen', 'extend') and essay_phase(p_class) = 'end' then
    v_end := essay_end_at(p_class);
    update essays set status = '작성 중', submitted_at = null
    where status = '제출' and submitted_at >= v_end and student_no in (select student_no from roster where class_name = p_class);
  end if;
  if p_action = 'start' then
    if (select jsonb_array_length(questions) from essay_exam where id = 1) = 0 then raise exception '문제를 먼저 저장해 주세요'; end if;
    select minutes into v_min from essay_exam where id = 1;
    insert into essay_class (class_name, started_at, ends_at, ended_at)
    values (p_class, now(), case when v_min > 0 then now() + make_interval(mins => v_min) end, null)
    on conflict (class_name) do update set started_at = excluded.started_at, ends_at = excluded.ends_at, ended_at = null;
    update essays set status = '작성 중' where status = '준비' and student_no in (select student_no from roster where class_name = p_class);
  elsif p_action = 'end' then
    update essay_class set ended_at = now() where class_name = p_class and started_at is not null and ended_at is null;
  elsif p_action = 'reopen' then
    update essay_class set ended_at = null, ends_at = null where class_name = p_class and started_at is not null;
  elsif p_action = 'extend' then
    update essay_class set ended_at = null, ends_at = greatest(coalesce(ends_at, now()), now()) + make_interval(mins => greatest(1, least(120, coalesce(p_min, 5))))
    where class_name = p_class and started_at is not null;
  elsif p_action = 'reset' then
    delete from essays where student_no in (select student_no from roster where class_name = p_class);
    delete from essay_scores where student_no in (select student_no from roster where class_name = p_class);
    delete from essay_attend where student_no in (select student_no from roster where class_name = p_class);
    delete from essay_class where class_name = p_class;
  else
    raise exception '알 수 없는 동작이에요';
  end if;
  return admin_essay_live(p_class);
end;
$$;
grant execute on function admin_essay_control(text, text, int) to anon, authenticated;

-- 선생님: 한 반의 논술평가 실시간 현황 (준비·작성·제출, 글자 수, 나가 있음, 이탈·의심 입력 횟수)
create or replace function admin_essay_live(p_class text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c essay_class%rowtype;
  t0 timestamptz;
begin
  perform assert_teacher();
  select * into c from essay_class where class_name = p_class;
  t0 := coalesce(c.started_at, now());
  return jsonb_build_object(
    'now', now(), 'phase', essay_phase(p_class), 'startedAt', c.started_at, 'endsAt', essay_end_at(p_class),
    'questions', (select jsonb_array_length(questions) from essay_exam where id = 1),
    'title', (select title from essay_exam where id = 1),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'studentNo', r.student_no, 'number', r.number, 'name', r.name,
        'ready', e.student_no is not null, 'readyAt', e.ready_at, 'status', e.status, 'submittedAt', e.submitted_at,
        'cur', e.cur, 'updatedAt', e.updated_at, 'lastSeenAt', e.last_seen_at, 'awaySince', e.away_since,
        'chars', essay_chars(e.answers),
        'score', case when sc.student_no is null then null else jsonb_build_object('total', sc.total, 'base', sc.base, 'baseScore', sc.base_score, 'scores', sc.scores) end,
        'leaves', coalesce(l.leaves, 0), 'leaveSec', coalesce(l.leave_sec, 0), 'sus', coalesce(l.sus, 0),
        'attend', at.kind
      ) order by r.number, r.student_no)
      from roster r
      left join essays e on e.student_no = r.student_no
      left join essay_scores sc on sc.student_no = r.student_no
      left join essay_attend at on at.student_no = r.student_no
      left join (
        select student_no,
          count(*) filter (where kind = '이탈') as leaves,
          coalesce(sum(seconds) filter (where kind = '이탈'), 0) as leave_sec,
          count(*) filter (where kind = '의심 입력') as sus
        from activity_logs
        where started_at >= t0 - interval '5 seconds' and (note like '논술%' or field like '논술%')
        group by student_no
      ) l on l.student_no = r.student_no
      where r.class_name = p_class
    ), '[]'::jsonb));
end;
$$;
grant execute on function admin_essay_live(text) to anon, authenticated;

-- 선생님: 학생 한 명의 답안 (실시간 보기 — 1.5초마다 읽음) + 논술평가 중 이탈·의심 입력 기록
create or replace function admin_essay_detail(p_student_no text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r roster%rowtype;
  e essays%rowtype;
begin
  perform assert_teacher();
  select * into r from roster where student_no = p_student_no;
  if not found then raise exception '명렬표에 없는 학번이에요'; end if;
  select * into e from essays where student_no = r.student_no;
  return jsonb_build_object(
    'now', now(), 'phase', essay_phase(r.class_name),
    'student', jsonb_build_object('studentNo', r.student_no, 'name', r.name, 'className', r.class_name, 'number', r.number),
    'attend', (select kind from essay_attend where student_no = r.student_no),
    'exam', (select jsonb_build_object('title', title, 'intro', intro, 'questions', questions, 'minutes', minutes) from essay_exam where id = 1),
    'rubric', (select rubric from essay_exam where id = 1),
    'score', (select jsonb_build_object('marks', marks, 'manual', manual, 'scores', scores, 'total', total, 'base', base, 'baseScore', base_score)
              from essay_scores where student_no = r.student_no),
    'essay', case when e.student_no is null then null else jsonb_build_object('answers', e.answers, 'cur', e.cur, 'status', e.status,
      'readyAt', e.ready_at, 'submittedAt', e.submitted_at, 'updatedAt', e.updated_at, 'lastSeenAt', e.last_seen_at, 'awaySince', e.away_since) end,
    'logs', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'at', started_at, 'seconds', seconds, 'field', field, 'delta', delta, 'text', content) order by started_at)
      from activity_logs where student_no = r.student_no and (note like '논술%' or field like '논술%')), '[]'::jsonb));
end;
$$;
grant execute on function admin_essay_detail(text) to anon, authenticated;

-- 선생님: 결석·종이 응시 표시 (p_kind = '결석' | '종이' | null=앱으로 응시)
create or replace function admin_essay_attend(p_student_no text, p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  if not exists (select 1 from roster where student_no = p_student_no) then raise exception '명렬표에 없는 학번이에요'; end if;
  if coalesce(p_kind, '') = '' then
    delete from essay_attend where student_no = p_student_no;
  elsif p_kind in ('결석', '종이') then
    insert into essay_attend (student_no, kind) values (p_student_no, p_kind)
    on conflict (student_no) do update set kind = excluded.kind, updated_at = now();
  else
    raise exception '결석·종이만 고를 수 있어요';
  end if;
  return jsonb_build_object('ok', true, 'attend', nullif(p_kind, ''));
end;
$$;
grant execute on function admin_essay_attend(text, text) to anon, authenticated;

-- 선생님: 학생 한 명의 제출을 풀어 다시 쓰게 함
create or replace function admin_essay_unsubmit(p_student_no text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  update essays set status = '작성 중', submitted_at = null, rev = (extract(epoch from now()) * 1000)::bigint, updated_at = now()
  where student_no = p_student_no and status = '제출';
end;
$$;
grant execute on function admin_essay_unsubmit(text) to anon, authenticated;

-- 선생님: 채점 저장. p_grade = {marks, manual, scores, total, base, baseScore} (환산은 화면에서 — src/lib/essay.js)
create or replace function admin_essay_grade(p_student_no text, p_grade jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  if not exists (select 1 from roster where student_no = p_student_no) then raise exception '명렬표에 없는 학번이에요'; end if;
  if length(p_grade::text) > 20000 then raise exception '채점 내용이 너무 길어요'; end if;
  insert into essay_scores (student_no, marks, manual, scores, total, base, base_score, updated_at)
  values (p_student_no, coalesce(p_grade -> 'marks', '{}'), coalesce(p_grade -> 'manual', '{}'), coalesce(p_grade -> 'scores', '[]'),
    try_num(p_grade ->> 'total'), (p_grade ->> 'base')::boolean, try_num(p_grade ->> 'baseScore'), now())
  on conflict (student_no) do update set marks = excluded.marks, manual = excluded.manual, scores = excluded.scores,
    total = excluded.total, base = excluded.base, base_score = excluded.base_score, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function admin_essay_grade(text, jsonb) to anon, authenticated;

-- 선생님: 답안 내려받기 (p_class 가 없으면 전체)
create or replace function admin_essay_export(p_class text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  return jsonb_build_object(
    'exam', (select jsonb_build_object('title', title, 'questions', questions) from essay_exam where id = 1),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('studentNo', r.student_no, 'className', r.class_name, 'number', r.number, 'name', r.name,
        'status', e.status, 'submittedAt', e.submitted_at, 'answers', e.answers, 'attend', at.kind,
        'score', case when sc.student_no is null then null else jsonb_build_object('total', sc.total, 'base', sc.base, 'baseScore', sc.base_score, 'scores', sc.scores) end
      ) order by r.class_name, r.number, r.student_no)
      from roster r left join essays e on e.student_no = r.student_no left join essay_scores sc on sc.student_no = r.student_no
        left join essay_attend at on at.student_no = r.student_no
      where p_class is null or r.class_name = p_class), '[]'::jsonb));
end;
$$;
grant execute on function admin_essay_export(text) to anon, authenticated;

-- 선생님: 한 반 학생 전부의 답안을 한 번에 (전체 화면 보기 — 3초마다 읽음)
create or replace function admin_essay_wall(p_class text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c essay_class%rowtype;
  t0 timestamptz;
begin
  perform assert_teacher();
  select * into c from essay_class where class_name = p_class;
  t0 := coalesce(c.started_at, now());
  return jsonb_build_object(
    'now', now(), 'phase', essay_phase(p_class), 'endsAt', essay_end_at(p_class),
    'questions', (select questions from essay_exam where id = 1),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'studentNo', r.student_no, 'number', r.number, 'name', r.name,
        'ready', e.student_no is not null, 'status', e.status, 'submittedAt', e.submitted_at,
        'cur', e.cur, 'updatedAt', e.updated_at, 'lastSeenAt', e.last_seen_at, 'awaySince', e.away_since,
        'answers', e.answers,
        'leaves', coalesce(l.leaves, 0), 'leaveSec', coalesce(l.leave_sec, 0), 'sus', coalesce(l.sus, 0),
        'attend', at.kind
      ) order by r.number, r.student_no)
      from roster r
      left join essays e on e.student_no = r.student_no
      left join essay_attend at on at.student_no = r.student_no
      left join (
        select student_no,
          count(*) filter (where kind = '이탈') as leaves,
          coalesce(sum(seconds) filter (where kind = '이탈'), 0) as leave_sec,
          count(*) filter (where kind = '의심 입력') as sus
        from activity_logs
        where started_at >= t0 - interval '5 seconds' and (note like '논술%' or field like '논술%')
        group by student_no
      ) l on l.student_no = r.student_no
      where r.class_name = p_class
    ), '[]'::jsonb));
end;
$$;
grant execute on function admin_essay_wall(text) to anon, authenticated;

-- ══════════════════════════════════════════════════════════════════════
-- 프로그램 수행 (2026-12-09)
-- 선생님이 반별로 프로그램·짝(팀)을 정하고 '시작'을 누르면, 짝이 기기 한 대로 한 칸씩 체크한다.
-- 선생님 화면에는 팀별 진행·시간이 실시간으로, 학생 화면에는 순위권과 내 앞뒤 팀이 보인다.
-- (다시 실행해도 안전)
-- ══════════════════════════════════════════════════════════════════════

-- 반별 수행: program = 설계도와 같은 모양(format·moves·rounds…), steps = 체크할 칸 수(0 = 끝이 없음, AMRAP),
-- limit_sec = 시간 제한(없으면 null). started_at 은 '시작'을 누른 시각 + 출발 대기(10초)
create table if not exists wod_class (
  class_name text primary key,
  title text not null default '',
  program jsonb not null default '{}',
  steps int not null default 0,
  limit_sec int,
  started_at timestamptz,
  ended_at timestamptz,
  updated_at timestamptz not null default now()
);
-- 팀(짝): members = 학번들, done = 체크한 칸 수, marks = 칸마다 체크한 때(출발 뒤 밀리초)
create table if not exists wod_teams (
  id bigint generated always as identity primary key,
  class_name text not null,
  members text[] not null,
  done int not null default 0,
  marks int[] not null default '{}',
  finished_ms int,
  seen_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists wod_teams_class on wod_teams (class_name);
alter table wod_class enable row level security;
alter table wod_teams enable row level security;

-- 반의 지금 단계: wait(시작 전) | run(진행 중, 출발 대기 포함) | end(끝남)
create or replace function wod_phase(p_class text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when c.started_at is null then 'wait'
                when c.ended_at is not null or (c.limit_sec is not null and now() > c.started_at + make_interval(secs => c.limit_sec)) then 'end'
                else 'run' end
    from wod_class c where c.class_name = p_class), 'wait')
$$;
revoke execute on function wod_phase(text) from public, anon, authenticated;

-- 한 반의 팀 목록 (학생·선생님 화면 공용 모양)
create or replace function wod_team_list(p_class text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'members', to_jsonb(t.members),
    'names', (select coalesce(jsonb_agg(r.name order by r.number), '[]'::jsonb) from roster r where r.student_no = any(t.members)),
    'done', t.done, 'lastMs', case when t.done > 0 then t.marks[array_length(t.marks, 1)] end,
    'finMs', t.finished_ms, 'seenAt', t.seen_at) order by t.id), '[]'::jsonb)
  from wod_teams t where t.class_name = p_class
$$;
revoke execute on function wod_team_list(text) from public, anon, authenticated;

-- 학생: 지금 상태 (3초마다). 프로그램·우리 팀·반 전체 팀 진행
create or replace function wod_state() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  c wod_class%rowtype;
  v_team bigint;
begin
  select * into c from wod_class where class_name = me.class_name;
  update wod_teams set seen_at = now() where class_name = me.class_name and me.student_no = any(members) returning id into v_team;
  return jsonb_build_object(
    'now', now(), 'phase', wod_phase(me.class_name),
    'title', coalesce(c.title, ''), 'program', case when c.steps is not null and c.program <> '{}'::jsonb then c.program end,
    'steps', coalesce(c.steps, 0), 'limitSec', c.limit_sec,
    'startedAt', c.started_at, 'endedAt', c.ended_at,
    'teamId', v_team, 'teams', wod_team_list(me.class_name));
end;
$$;
grant execute on function wod_state() to anon, authenticated;

-- 학생: 체크 / 체크 취소. p_from = 기기가 알고 있던 칸 수 (다르면 아무것도 안 바꾸고 지금 상태만 돌려줌)
create or replace function wod_check(p_from int, p_to int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me roster%rowtype := me_student();
  c wod_class%rowtype;
  t wod_teams%rowtype;
  v_ms int;
  v_to int := p_to;
begin
  select * into c from wod_class where class_name = me.class_name;
  select * into t from wod_teams where class_name = me.class_name and me.student_no = any(members) for update;
  if not found then raise exception '아직 짝이 정해지지 않았어요'; end if;
  if wod_phase(me.class_name) <> 'run' or now() < c.started_at then return wod_state(); end if;
  if t.done <> p_from or v_to is null or v_to < 0 or abs(v_to - t.done) > 50 then return wod_state(); end if;
  if c.steps > 0 then v_to := least(v_to, c.steps); end if;
  v_ms := greatest(0, round(extract(epoch from now() - c.started_at) * 1000))::int;
  update wod_teams set
    done = v_to,
    marks = case when v_to > done then marks || array_fill(v_ms, array[v_to - done]) else coalesce(marks[1:v_to], '{}') end,
    finished_ms = case when c.steps > 0 and v_to >= c.steps then coalesce(finished_ms, v_ms) end,
    updated_at = now()
  where id = t.id;
  return wod_state();
end;
$$;
grant execute on function wod_check(int, int) to anon, authenticated;

-- 선생님: 한 반의 수행 준비 자료 (프로그램·팀·학생별 성별과 측정 기록 — 짝 짓기에 씀)
create or replace function admin_wod_get(p_class text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c wod_class%rowtype;
begin
  perform assert_teacher();
  select * into c from wod_class where class_name = p_class;
  return jsonb_build_object(
    'now', now(), 'phase', wod_phase(p_class), 'title', coalesce(c.title, ''), 'program', coalesce(c.program, '{}'::jsonb),
    'steps', coalesce(c.steps, 0), 'limitSec', c.limit_sec, 'startedAt', c.started_at, 'endedAt', c.ended_at,
    'teams', wod_team_list(p_class),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object('studentNo', r.student_no, 'number', r.number, 'name', r.name, 'sex', r.sex,
        'runSec', r.run_sec, 'vals', coalesce(m.vals, '{}'::jsonb), 'hasDesign', g.student_no is not null) order by r.number, r.student_no)
      from roster r left join measures m on m.student_no = r.student_no left join designs g on g.student_no = r.student_no
      where r.class_name = p_class), '[]'::jsonb));
end;
$$;
grant execute on function admin_wod_get(text) to anon, authenticated;

-- 선생님: 실시간 현황 (3초마다)
create or replace function admin_wod_live(p_class text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c wod_class%rowtype;
begin
  perform assert_teacher();
  select * into c from wod_class where class_name = p_class;
  return jsonb_build_object(
    'now', now(), 'phase', wod_phase(p_class), 'steps', coalesce(c.steps, 0), 'limitSec', c.limit_sec,
    'startedAt', c.started_at, 'endedAt', c.ended_at, 'teams', wod_team_list(p_class));
end;
$$;
grant execute on function admin_wod_live(text) to anon, authenticated;

-- 선생님: 프로그램 저장 (진행 중에는 못 바꿈)
create or replace function admin_wod_set(p_class text, p_title text, p_program jsonb, p_steps int, p_limit int) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  if not exists (select 1 from roster where class_name = p_class) then raise exception '없는 반이에요'; end if;
  if wod_phase(p_class) = 'run' then raise exception '진행 중에는 프로그램을 바꿀 수 없어요. 먼저 끝내 주세요'; end if;
  if jsonb_typeof(p_program) <> 'object' or pg_column_size(p_program) > 20000 then raise exception '프로그램 내용이 올바르지 않아요'; end if;
  if p_steps is null or p_steps < 0 or p_steps > 2000 then raise exception '체크할 칸 수가 올바르지 않아요'; end if;
  insert into wod_class (class_name, title, program, steps, limit_sec, updated_at)
  values (p_class, left(coalesce(p_title, ''), 60), p_program, p_steps, case when p_limit > 0 then p_limit end, now())
  on conflict (class_name) do update set title = excluded.title, program = excluded.program, steps = excluded.steps,
    limit_sec = excluded.limit_sec, updated_at = now();
  return admin_wod_get(p_class);
end;
$$;
grant execute on function admin_wod_set(text, text, jsonb, int, int) to anon, authenticated;

-- 선생님: 짝(팀) 저장. p_teams = [["10101","10102"], …] (진행 중에는 못 바꿈, 저장하면 진행 기록은 지워짐)
create or replace function admin_wod_teams(p_class text, p_teams jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  tm jsonb;
  v_m text[];
  v_all text[] := '{}';
begin
  perform assert_teacher();
  if wod_phase(p_class) = 'run' then raise exception '진행 중에는 짝을 바꿀 수 없어요. 먼저 끝내 주세요'; end if;
  if jsonb_typeof(p_teams) <> 'array' then raise exception '짝 목록이 올바르지 않아요'; end if;
  for tm in select * from jsonb_array_elements(p_teams) loop
    select coalesce(array_agg(x), '{}') into v_m from jsonb_array_elements_text(tm) x;
    if array_length(v_m, 1) is null then continue; end if;
    if array_length(v_m, 1) > 6 then raise exception '한 팀은 6명까지예요'; end if;
    if exists (select 1 from unnest(v_m) x where x = any(v_all)) then raise exception '한 학생이 두 팀에 들어 있어요'; end if;
    if exists (select 1 from unnest(v_m) x where not exists (select 1 from roster r where r.student_no = x and r.class_name = p_class)) then
      raise exception '이 반 명렬표에 없는 학번이 있어요';
    end if;
    v_all := v_all || v_m;
  end loop;
  delete from wod_teams where class_name = p_class;
  insert into wod_teams (class_name, members)
  select p_class, (select array_agg(x) from jsonb_array_elements_text(e.value) x)
  from jsonb_array_elements(p_teams) with ordinality e where jsonb_array_length(e.value) > 0 order by e.ordinality;
  return admin_wod_get(p_class);
end;
$$;
grant execute on function admin_wod_teams(text, jsonb) to anon, authenticated;

-- 선생님: 시작 / 끝내기 / 기록 지우기(프로그램·짝은 그대로)
create or replace function admin_wod_control(p_class text, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  if p_action = 'start' then
    if not exists (select 1 from wod_class where class_name = p_class and program <> '{}'::jsonb) then raise exception '프로그램을 먼저 저장해 주세요'; end if;
    if not exists (select 1 from wod_teams where class_name = p_class) then raise exception '짝을 먼저 정해 주세요'; end if;
    update wod_teams set done = 0, marks = '{}', finished_ms = null, updated_at = now() where class_name = p_class;
    update wod_class set started_at = now() + interval '10 seconds', ended_at = null where class_name = p_class;
  elsif p_action = 'end' then
    update wod_class set ended_at = now() where class_name = p_class and started_at is not null and ended_at is null;
  elsif p_action = 'reset' then
    update wod_teams set done = 0, marks = '{}', finished_ms = null, updated_at = now() where class_name = p_class;
    update wod_class set started_at = null, ended_at = null where class_name = p_class;
  else
    raise exception '알 수 없는 동작이에요';
  end if;
  return admin_wod_live(p_class);
end;
$$;
grant execute on function admin_wod_control(text, text) to anon, authenticated;


-- ══════════════════════════════════════════════════════════════════════
-- 프로그램 수행 2차 (2026-12-09): 지난 기록 저장 · 선생님 체크 칸(학생마다 10칸)
-- 「프로그램_수행」 SQL 을 먼저 실행한 뒤에 실행해요. (다시 실행해도 안전)
-- ══════════════════════════════════════════════════════════════════════

-- 선생님 체크: flags = {학번: 체크한 칸 수(0~10)}
alter table wod_teams add column if not exists flags jsonb not null default '{}';

-- 지난 기록: 한 번 수행할 때마다 한 줄 (반 + 출발 시각). teams = 그때 팀별 결과
create table if not exists wod_results (
  id bigint generated always as identity primary key,
  class_name text not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  title text not null default '',
  program jsonb not null default '{}',
  steps int not null default 0,
  limit_sec int,
  teams jsonb not null default '[]',
  saved_at timestamptz not null default now(),
  unique (class_name, started_at)
);
alter table wod_results enable row level security;

-- 선생님용 팀 목록: 팀원(번호 순)·체크한 때·선생님 체크까지
create or replace function wod_team_full(p_class text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'members', to_jsonb(t.members),
    'names', (select coalesce(jsonb_agg(r.name order by r.number), '[]'::jsonb) from roster r where r.student_no = any(t.members)),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('no', r.student_no, 'number', r.number, 'name', r.name) order by r.number), '[]'::jsonb)
               from roster r where r.student_no = any(t.members)),
    'done', t.done, 'lastMs', case when t.done > 0 then t.marks[array_length(t.marks, 1)] end,
    'finMs', t.finished_ms, 'seenAt', t.seen_at, 'marks', to_jsonb(t.marks), 'flags', t.flags) order by t.id), '[]'::jsonb)
  from wod_teams t where t.class_name = p_class
$$;
revoke execute on function wod_team_full(text) from public, anon, authenticated;

-- 지금 수행을 지난 기록에 남김 (출발한 적이 있을 때만. 같은 수행은 덮어씀)
create or replace function wod_archive(p_class text) returns void
language plpgsql security definer set search_path = public as $$
declare
  c wod_class%rowtype;
begin
  select * into c from wod_class where class_name = p_class;
  if not found or c.started_at is null or c.started_at > now() then return; end if;
  if not exists (select 1 from wod_teams where class_name = p_class) then return; end if;
  insert into wod_results (class_name, started_at, ended_at, title, program, steps, limit_sec, teams, saved_at)
  values (p_class, c.started_at,
    coalesce(c.ended_at, case when c.limit_sec is not null then least(now(), c.started_at + make_interval(secs => c.limit_sec)) else now() end),
    c.title, c.program, c.steps, c.limit_sec, wod_team_full(p_class), now())
  on conflict (class_name, started_at) do update set ended_at = excluded.ended_at, title = excluded.title, program = excluded.program,
    steps = excluded.steps, limit_sec = excluded.limit_sec, teams = excluded.teams, saved_at = now();
end;
$$;
revoke execute on function wod_archive(text) from public, anon, authenticated;

create or replace function admin_wod_get(p_class text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c wod_class%rowtype;
begin
  perform assert_teacher();
  select * into c from wod_class where class_name = p_class;
  return jsonb_build_object(
    'now', now(), 'phase', wod_phase(p_class), 'title', coalesce(c.title, ''), 'program', coalesce(c.program, '{}'::jsonb),
    'steps', coalesce(c.steps, 0), 'limitSec', c.limit_sec, 'startedAt', c.started_at, 'endedAt', c.ended_at,
    'teams', wod_team_full(p_class),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object('studentNo', r.student_no, 'number', r.number, 'name', r.name, 'sex', r.sex,
        'runSec', r.run_sec, 'vals', coalesce(m.vals, '{}'::jsonb), 'hasDesign', g.student_no is not null) order by r.number, r.student_no)
      from roster r left join measures m on m.student_no = r.student_no left join designs g on g.student_no = r.student_no
      where r.class_name = p_class), '[]'::jsonb));
end;
$$;
grant execute on function admin_wod_get(text) to anon, authenticated;

-- 선생님: 실시간 현황. 시간 제한으로 저절로 끝난 수행은 여기서 지난 기록에 남김
create or replace function admin_wod_live(p_class text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c wod_class%rowtype;
  v_phase text := wod_phase(p_class);
begin
  perform assert_teacher();
  select * into c from wod_class where class_name = p_class;
  if v_phase = 'end' and not exists (select 1 from wod_results where class_name = p_class and started_at = c.started_at) then
    perform wod_archive(p_class);
  end if;
  return jsonb_build_object(
    'now', now(), 'phase', v_phase, 'steps', coalesce(c.steps, 0), 'limitSec', c.limit_sec,
    'startedAt', c.started_at, 'endedAt', c.ended_at, 'teams', wod_team_full(p_class),
    'results', (select count(*) from wod_results where class_name = p_class));
end;
$$;
grant execute on function admin_wod_live(text) to anon, authenticated;

create or replace function admin_wod_teams(p_class text, p_teams jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  tm jsonb;
  v_m text[];
  v_all text[] := '{}';
begin
  perform assert_teacher();
  if wod_phase(p_class) = 'run' then raise exception '진행 중에는 짝을 바꿀 수 없어요. 먼저 끝내 주세요'; end if;
  if jsonb_typeof(p_teams) <> 'array' then raise exception '짝 목록이 올바르지 않아요'; end if;
  for tm in select * from jsonb_array_elements(p_teams) loop
    select coalesce(array_agg(x), '{}') into v_m from jsonb_array_elements_text(tm) x;
    if array_length(v_m, 1) is null then continue; end if;
    if array_length(v_m, 1) > 6 then raise exception '한 팀은 6명까지예요'; end if;
    if exists (select 1 from unnest(v_m) x where x = any(v_all)) then raise exception '한 학생이 두 팀에 들어 있어요'; end if;
    if exists (select 1 from unnest(v_m) x where not exists (select 1 from roster r where r.student_no = x and r.class_name = p_class)) then
      raise exception '이 반 명렬표에 없는 학번이 있어요';
    end if;
    v_all := v_all || v_m;
  end loop;
  perform wod_archive(p_class);   -- 지난 수행은 기록에 남기고
  update wod_class set started_at = null, ended_at = null where class_name = p_class;
  delete from wod_teams where class_name = p_class;
  insert into wod_teams (class_name, members)
  select p_class, (select array_agg(x) from jsonb_array_elements_text(e.value) x)
  from jsonb_array_elements(p_teams) with ordinality e where jsonb_array_length(e.value) > 0 order by e.ordinality;
  return admin_wod_get(p_class);
end;
$$;
grant execute on function admin_wod_teams(text, jsonb) to anon, authenticated;

-- 선생님: 시작 / 끝내기 / 처음으로(지난 기록은 남음)
create or replace function admin_wod_control(p_class text, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  if p_action = 'start' then
    if not exists (select 1 from wod_class where class_name = p_class and program <> '{}'::jsonb) then raise exception '프로그램을 먼저 저장해 주세요'; end if;
    if not exists (select 1 from wod_teams where class_name = p_class) then raise exception '짝을 먼저 정해 주세요'; end if;
    perform wod_archive(p_class);
    update wod_teams set done = 0, marks = '{}', finished_ms = null, flags = '{}', updated_at = now() where class_name = p_class;
    update wod_class set started_at = now() + interval '10 seconds', ended_at = null where class_name = p_class;
  elsif p_action = 'end' then
    update wod_class set ended_at = now() where class_name = p_class and started_at is not null and ended_at is null;
    perform wod_archive(p_class);
  elsif p_action = 'reset' then
    perform wod_archive(p_class);
    update wod_teams set done = 0, marks = '{}', finished_ms = null, flags = '{}', updated_at = now() where class_name = p_class;
    update wod_class set started_at = null, ended_at = null where class_name = p_class;
  else
    raise exception '알 수 없는 동작이에요';
  end if;
  return admin_wod_live(p_class);
end;
$$;
grant execute on function admin_wod_control(text, text) to anon, authenticated;

-- 선생님: 학생 체크 칸 (0~10)
create or replace function admin_wod_flag(p_team bigint, p_student_no text, p_n int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_class text;
begin
  perform assert_teacher();
  update wod_teams set flags = case when coalesce(p_n, 0) <= 0 then flags - p_student_no
                                    else jsonb_set(flags, array[p_student_no], to_jsonb(least(10, p_n))) end
  where id = p_team and p_student_no = any(members) returning class_name into v_class;
  if v_class is null then raise exception '팀을 찾을 수 없어요. 새로고침해 주세요'; end if;
  if wod_phase(v_class) = 'end' then perform wod_archive(v_class); end if;
  return admin_wod_live(v_class);
end;
$$;
grant execute on function admin_wod_flag(bigint, text, int) to anon, authenticated;

-- 선생님: 지난 기록 (최근 40번)
create or replace function admin_wod_history(p_class text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x."startedAt" desc) from (
      select id, started_at as "startedAt", ended_at as "endedAt", title, program, steps, limit_sec as "limitSec", teams
      from wod_results where class_name = p_class order by started_at desc limit 40) x), '[]'::jsonb);
end;
$$;
grant execute on function admin_wod_history(text) to anon, authenticated;

create or replace function admin_wod_history_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  delete from wod_results where id = p_id;
end;
$$;
grant execute on function admin_wod_history_delete(bigint) to anon, authenticated;


-- ══════════════════════════════════════════════════════════════════════
-- 프로그램 수행 3차 (2026-12-09): 팀 자리 배치 (왼쪽 문 · 오른쪽 단상)
-- 「프로그램_수행」 → 「수행_기록저장」 SQL 다음에 실행해요. (다시 실행해도 안전)
-- ══════════════════════════════════════════════════════════════════════

-- 자리: pos = {x, y} (네모 안 위치 %, x 0 = 문 쪽 · 100 = 단상 쪽)
alter table wod_teams add column if not exists pos jsonb;

create or replace function wod_team_list(p_class text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'members', to_jsonb(t.members),
    'names', (select coalesce(jsonb_agg(r.name order by r.number), '[]'::jsonb) from roster r where r.student_no = any(t.members)),
    'done', t.done, 'lastMs', case when t.done > 0 then t.marks[array_length(t.marks, 1)] end,
    'finMs', t.finished_ms, 'seenAt', t.seen_at, 'pos', t.pos) order by t.id), '[]'::jsonb)
  from wod_teams t where t.class_name = p_class
$$;
revoke execute on function wod_team_list(text) from public, anon, authenticated;

create or replace function wod_team_full(p_class text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'members', to_jsonb(t.members),
    'names', (select coalesce(jsonb_agg(r.name order by r.number), '[]'::jsonb) from roster r where r.student_no = any(t.members)),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('no', r.student_no, 'number', r.number, 'name', r.name) order by r.number), '[]'::jsonb)
               from roster r where r.student_no = any(t.members)),
    'done', t.done, 'lastMs', case when t.done > 0 then t.marks[array_length(t.marks, 1)] end,
    'finMs', t.finished_ms, 'seenAt', t.seen_at, 'marks', to_jsonb(t.marks), 'flags', t.flags, 'pos', t.pos) order by t.id), '[]'::jsonb)
  from wod_teams t where t.class_name = p_class
$$;
revoke execute on function wod_team_full(text) from public, anon, authenticated;

-- 선생님: 자리 저장. p_spots = {"팀 id": {"x": 80, "y": 20}, …} (적힌 팀만 바꿈)
create or replace function admin_wod_spots(p_class text, p_spots jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  if jsonb_typeof(p_spots) <> 'object' then raise exception '자리 내용이 올바르지 않아요'; end if;
  update wod_teams t set pos = jsonb_build_object(
      'x', least(100, greatest(0, (s.value ->> 'x')::numeric)), 'y', least(100, greatest(0, (s.value ->> 'y')::numeric)))
  from jsonb_each(p_spots) s
  where t.class_name = p_class and t.id::text = s.key and jsonb_typeof(s.value) = 'object'
    and (s.value ->> 'x') ~ '^-?[0-9.]+$' and (s.value ->> 'y') ~ '^-?[0-9.]+$';
  return admin_wod_live(p_class);
end;
$$;
grant execute on function admin_wod_spots(text, jsonb) to anon, authenticated;


-- ══════════════════════════════════════════════════════════════════════
-- 프로그램 수행 4차 (2026-12-10): 프로그램 보관함 (여러 개 저장해 두고 다시 불러오기)
-- 앞의 수행 SQL 들 다음에 실행해요. (다시 실행해도 안전)
-- ══════════════════════════════════════════════════════════════════════

-- 보관함: 이름이 같으면 덮어씀. 모든 반에서 같이 씀
create table if not exists wod_presets (
  id bigint generated always as identity primary key,
  title text not null unique,
  program jsonb not null,
  updated_at timestamptz not null default now()
);
alter table wod_presets enable row level security;

create or replace function admin_wod_presets() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'program', program, 'updatedAt', updated_at) order by updated_at desc) from wod_presets), '[]'::jsonb);
end;
$$;
grant execute on function admin_wod_presets() to anon, authenticated;

create or replace function admin_wod_preset_save(p_title text, p_program jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_title text := left(btrim(coalesce(p_title, '')), 60);
begin
  perform assert_teacher();
  if v_title = '' then raise exception '보관할 이름을 적어 주세요'; end if;
  if jsonb_typeof(p_program) <> 'object' or pg_column_size(p_program) > 20000 then raise exception '프로그램 내용이 올바르지 않아요'; end if;
  if (select count(*) from wod_presets) >= 100 and not exists (select 1 from wod_presets where title = v_title) then
    raise exception '보관함이 가득 찼어요 (100개). 안 쓰는 것을 지워 주세요';
  end if;
  insert into wod_presets (title, program) values (v_title, p_program)
  on conflict (title) do update set program = excluded.program, updated_at = now();
  return admin_wod_presets();
end;
$$;
grant execute on function admin_wod_preset_save(text, jsonb) to anon, authenticated;

create or replace function admin_wod_preset_delete(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  delete from wod_presets where id = p_id;
  return admin_wod_presets();
end;
$$;
grant execute on function admin_wod_preset_delete(bigint) to anon, authenticated;


-- ══════════════════════════════════════════════════════════════════════
-- 프로그램 수행 5차 (2026-12-10): 프로그램 보관함을 반별로
-- 「수행_프로그램보관함」을 안 돌렸어도 이것만 실행하면 돼요. (다시 실행해도 안전)
-- ══════════════════════════════════════════════════════════════════════

create table if not exists wod_presets (
  id bigint generated always as identity primary key,
  title text not null,
  program jsonb not null,
  updated_at timestamptz not null default now()
);
alter table wod_presets enable row level security;
-- 반별: class_name ('' = 예전에 반 구분 없이 넣은 것 → 「다른 반」 목록에 '공용'으로 보임)
alter table wod_presets add column if not exists class_name text not null default '';
alter table wod_presets drop constraint if exists wod_presets_title_key;
create unique index if not exists wod_presets_class_title on wod_presets (class_name, title);

drop function if exists admin_wod_presets();
drop function if exists admin_wod_preset_save(text, jsonb);
drop function if exists admin_wod_preset_delete(bigint);

-- 이 반 보관함(mine) + 다른 반 것(others, 가져오기용)
create or replace function admin_wod_presets(p_class text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  return jsonb_build_object(
    'mine', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'program', program, 'updatedAt', updated_at) order by updated_at desc)
                      from wod_presets where class_name = p_class), '[]'::jsonb),
    'others', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'program', program, 'className', class_name) order by class_name, updated_at desc)
                        from wod_presets where class_name <> p_class), '[]'::jsonb));
end;
$$;
grant execute on function admin_wod_presets(text) to anon, authenticated;

create or replace function admin_wod_preset_save(p_class text, p_title text, p_program jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_title text := left(btrim(coalesce(p_title, '')), 60);
begin
  perform assert_teacher();
  if not exists (select 1 from roster where class_name = p_class) then raise exception '없는 반이에요'; end if;
  if v_title = '' then raise exception '보관할 이름을 적어 주세요'; end if;
  if jsonb_typeof(p_program) <> 'object' or pg_column_size(p_program) > 20000 then raise exception '프로그램 내용이 올바르지 않아요'; end if;
  if (select count(*) from wod_presets where class_name = p_class) >= 60 and not exists (select 1 from wod_presets where class_name = p_class and title = v_title) then
    raise exception '이 반 보관함이 가득 찼어요 (60개). 안 쓰는 것을 지워 주세요';
  end if;
  insert into wod_presets (class_name, title, program) values (p_class, v_title, p_program)
  on conflict (class_name, title) do update set program = excluded.program, updated_at = now();
  return admin_wod_presets(p_class);
end;
$$;
grant execute on function admin_wod_preset_save(text, text, jsonb) to anon, authenticated;

create or replace function admin_wod_preset_delete(p_class text, p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  delete from wod_presets where id = p_id;
  return admin_wod_presets(p_class);
end;
$$;
grant execute on function admin_wod_preset_delete(text, bigint) to anon, authenticated;


-- ══════════════════════════════════════════════════════════════════════
-- 프로그램 수행 6차 (2026-12-10): 진행판에서 결석 표시
-- 앞의 수행 SQL(프로그램_수행 → 수행_기록저장 → 수행_자리배치) 다음에 실행해요. (다시 실행해도 안전)
-- ══════════════════════════════════════════════════════════════════════

-- 결석: absent = 그 팀에서 오늘 빠진 학번들
alter table wod_teams add column if not exists absent text[] not null default '{}';

create or replace function wod_team_list(p_class text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'members', to_jsonb(t.members),
    'names', (select coalesce(jsonb_agg(r.name order by r.number), '[]'::jsonb) from roster r where r.student_no = any(t.members) and r.student_no <> all(t.absent)),
    'done', t.done, 'lastMs', case when t.done > 0 then t.marks[array_length(t.marks, 1)] end,
    'finMs', t.finished_ms, 'seenAt', t.seen_at, 'pos', t.pos, 'absent', to_jsonb(t.absent)) order by t.id), '[]'::jsonb)
  from wod_teams t where t.class_name = p_class
$$;
revoke execute on function wod_team_list(text) from public, anon, authenticated;

create or replace function wod_team_full(p_class text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'members', to_jsonb(t.members),
    'names', (select coalesce(jsonb_agg(r.name order by r.number), '[]'::jsonb) from roster r where r.student_no = any(t.members)),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('no', r.student_no, 'number', r.number, 'name', r.name) order by r.number), '[]'::jsonb)
               from roster r where r.student_no = any(t.members)),
    'done', t.done, 'lastMs', case when t.done > 0 then t.marks[array_length(t.marks, 1)] end,
    'finMs', t.finished_ms, 'seenAt', t.seen_at, 'marks', to_jsonb(t.marks), 'flags', t.flags, 'pos', t.pos, 'absent', to_jsonb(t.absent)) order by t.id), '[]'::jsonb)
  from wod_teams t where t.class_name = p_class
$$;
revoke execute on function wod_team_full(text) from public, anon, authenticated;

-- 선생님: 결석 표시 / 풀기 (진행 중에도 됨)
create or replace function admin_wod_absent(p_team bigint, p_student_no text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_class text;
begin
  perform assert_teacher();
  update wod_teams set absent = case when p_on then array_append(array_remove(absent, p_student_no), p_student_no) else array_remove(absent, p_student_no) end
  where id = p_team and p_student_no = any(members) returning class_name into v_class;
  if v_class is null then raise exception '팀을 찾을 수 없어요. 새로고침해 주세요'; end if;
  if wod_phase(v_class) = 'end' then perform wod_archive(v_class); end if;
  return admin_wod_live(v_class);
end;
$$;
grant execute on function admin_wod_absent(bigint, text, boolean) to anon, authenticated;

-- '처음으로' 를 누르면 결석 표시도 지움 (시작·다시 시작 때는 그대로 둠 — 시작 전에 미리 표시할 수 있게)
create or replace function admin_wod_control(p_class text, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher();
  if p_action = 'start' then
    if not exists (select 1 from wod_class where class_name = p_class and program <> '{}'::jsonb) then raise exception '프로그램을 먼저 저장해 주세요'; end if;
    if not exists (select 1 from wod_teams where class_name = p_class) then raise exception '짝을 먼저 정해 주세요'; end if;
    perform wod_archive(p_class);
    update wod_teams set done = 0, marks = '{}', finished_ms = null, flags = '{}', updated_at = now() where class_name = p_class;
    update wod_class set started_at = now() + interval '10 seconds', ended_at = null where class_name = p_class;
  elsif p_action = 'end' then
    update wod_class set ended_at = now() where class_name = p_class and started_at is not null and ended_at is null;
    perform wod_archive(p_class);
  elsif p_action = 'reset' then
    perform wod_archive(p_class);
    update wod_teams set done = 0, marks = '{}', finished_ms = null, flags = '{}', absent = '{}', updated_at = now() where class_name = p_class;
    update wod_class set started_at = null, ended_at = null where class_name = p_class;
  else
    raise exception '알 수 없는 동작이에요';
  end if;
  return admin_wod_live(p_class);
end;
$$;
grant execute on function admin_wod_control(text, text) to anon, authenticated;

