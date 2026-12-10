import { supabase } from './supabaseClient';

// 익명 로그인은 Supabase 가 '같은 인터넷(IP)에서 1시간에 몇 번'으로 제한한다 (기본 30번).
// 한 반이 같은 와이파이로 들어오면 금방 넘으므로 (2026-12-03 수업 중 "Request rate limit reached"),
// 기기에 세션이 있으면 새로 받지 않고 그대로 쓴다. 앞사람과의 연결만 서버에서 끊는다.
async function newAnonSession() {
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) {
    if (/rate limit/i.test(error.message || '') || error.status === 429) {
      throw new Error('지금 같은 와이파이에서 접속이 몰려 잠시 막혔어요. 선생님께 알리고, 조금 뒤에 다시 눌러 주세요.');
    }
    throw error;
  }
  return data.session;
}
// 로그인 화면에 들어올 때 한 번: 앞사람(학생·교사) 연결을 끊는다 (공용 태블릿에서 섞이지 않게).
let freshing = null;   // 진행 중인 정리 — 로그인 제출은 이게 끝난 뒤에 (정리가 로그인보다 늦게 도착하면 방금 한 로그인이 풀림)
export function ensureFreshAnonSession() {
  freshing = (async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return newAnonSession();
    await Promise.allSettled([supabase.rpc('student_logout'), supabase.rpc('teacher_logout')]);
    return data.session;
  })();
  return freshing;
}

// 로그인 제출 때는 세션이 있으면 그대로 쓴다 — 여러 번 틀려도 익명 로그인
// 횟수 제한에 걸리지 않게 (양궁 앱에서 겪은 문제).
async function ensureAnonSession() {
  if (freshing) { try { await freshing; } catch { /* 아래에서 다시 시도 */ } }
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;
  return newAnonSession();
}

async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const e = new Error(error.message || '서버 오류');
    // 네트워크 끊김과 서버가 거절한 경우를 구분 (오프라인 큐에서 사용)
    e.network = !error.code && /fetch|network|Failed|Load failed/i.test(error.message || '');
    throw e;
  }
  return data;
}

/* ── 학생 ── */
// 돌려주는 값: {status:'ok', studentNo…} | {status:'setPin'} | {status:'pin'} | {status:'error', step, message}
export async function studentLogin(studentNo, name, pin = null, newPin = false) {
  await ensureAnonSession();
  return rpc('student_login', { p_student_no: studentNo, p_name: name, p_pin: pin, p_new_pin: newPin });
}
export async function studentLogout() {
  // 익명 세션은 지우지 않는다 (다음 로그인 때 새로 받으면 횟수 제한에 걸림). 서버에서 연결만 끊음
  try { await rpc('student_logout'); } catch { /* 오프라인이어도 로그아웃은 진행 */ }
}
export const getMyState = () => rpc('get_my_state');
export const getSettingsPublic = () => rpc('get_settings_public');
export const getSchoolAverages = () => rpc('get_school_averages');
export const getMyDistributions = () => rpc('get_my_distributions');
export const saveDiag = (answers, rev) => rpc('save_diag', { p_answers: answers, p_rev: rev });
export const adminSaveMarks = (studentNo, marks) => rpc('admin_save_marks', { p_student_no: studentNo, p_marks: marks });
export const saveWeak = (areas, reason, rev) => rpc('save_weak', { p_areas: areas, p_reason: reason, p_rev: rev });
export const markLibraryViewed = () => rpc('mark_library_viewed');
export const saveDesign = (data, estMin, rev) => rpc('save_design', { p_data: data, p_est: estMin, p_rev: rev });
export const submitDesign = (data, estMin, rev) => rpc('submit_design', { p_data: data, p_est: estMin, p_rev: rev });
export const reopenDesign = () => rpc('reopen_design');
export const logActivity = (entries) => rpc('log_activity', { p_entries: entries });


/* ── 교사 ── */
export async function teacherLogin(username, password) {
  await ensureAnonSession();
  return rpc('teacher_login', { p_username: username, p_password: password });
}
export async function teacherSignup(username, password, signupCode) {
  await ensureAnonSession();
  return rpc('teacher_signup', { p_username: username, p_password: password, p_signup_code: signupCode });
}
export async function teacherLogout() {
  try { await rpc('teacher_logout'); } catch { /* 무시 */ }
}
export const adminOverview = () => rpc('admin_overview');
export const adminStudentDetail = (studentNo) => rpc('admin_student_detail', { p_student_no: studentNo });
export const adminSaveScore = (studentNo, items, isBlank) => rpc('admin_save_score', { p_student_no: studentNo, p_items: items, p_blank: isBlank });
export const adminSavePerf = (studentNo, p1, p2) => rpc('admin_save_perf', { p_student_no: studentNo, p_p1: p1, p_p2: p2 });
export const adminResetPin = (studentNo) => rpc('admin_reset_pin', { p_student_no: studentNo });
export const adminUnlockDesign = (studentNo) => rpc('admin_unlock_design', { p_student_no: studentNo });
export const adminSaveSettings = (patch) => rpc('admin_save_settings', { p_patch: patch });
export const adminImportRoster = (rows) => rpc('admin_import_roster', { p_rows: rows });
export const adminExportDesigns = () => rpc('admin_export_designs');
export const adminDeleteStudent = (studentNo) => rpc('admin_delete_student', { p_student_no: studentNo });

/* ── 실시간 현황판 · 학생 화면 거울 · 집중 모드 ── */
let lastToken = null;
async function rememberToken() {
  try { const { data } = await supabase.auth.getSession(); lastToken = data.session?.access_token || null; } catch { /* 무시 */ }
}
// p_step(지금 보는 단계)은 2026-12-03 SQL을 돌린 뒤에만 서버가 받음 → 못 받으면 예전 방식으로 한 번 더
let stepOk = true;
export async function livePing(state, at = null, step = null) {
  void rememberToken();
  if (stepOk && step) {
    try { return await rpc('live_ping', { p_state: state, p_at: at, p_step: step }); }
    catch (e) { if (!/p_step|live_ping|schema cache|function/i.test(e.message || '')) throw e; stepOk = false; }
  }
  return rpc('live_ping', { p_state: state, p_at: at });
}
/** 화면을 떠나는 순간에도 가도록 keepalive 로 보냄 (탭이 닫혀도 전송) */
export function liveBeacon(state, at = Date.now()) {
  const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key || !lastToken) { livePing(state, at).catch(() => {}); return; }
  try {
    fetch(`${url}/rest/v1/rpc/live_ping`, {
      method: 'POST', keepalive: true,
      headers: { apikey: key, Authorization: `Bearer ${lastToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_state: state, p_at: at }),
    }).catch(() => {});
  } catch { /* 무시 */ }
}
export const mirrorPush = (data, view) => rpc('mirror_push', { p_data: data, p_view: view });
export const adminLive = (cls) => rpc('admin_live', { p_class: cls });
export const adminMirror = (studentNo) => rpc('admin_mirror', { p_student_no: studentNo });
export const adminSetFocus = (cls, on) => rpc('admin_set_focus', { p_class: cls, p_on: on });

/* ── 논술형 평가 (2026-12-06) ── */
export const essayState = (state = 'here', at = null) => { void rememberToken(); return rpc('essay_state', { p_state: state, p_at: at }); };
export const essayReady = () => rpc('essay_ready');
export const essaySave = (answers, rev, cur = null) => rpc('essay_save', { p_answers: answers, p_rev: rev, p_cur: cur });
export const essaySubmit = (answers, rev) => rpc('essay_submit', { p_answers: answers, p_rev: rev });
/** 화면을 떠나는 순간 '나감' 알림 (탭이 닫혀도 가도록 keepalive) */
export function essayBeacon(at = Date.now()) {
  const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key || !lastToken) { rpc('essay_state', { p_state: 'away', p_at: at }).catch(() => {}); return; }
  try {
    fetch(`${url}/rest/v1/rpc/essay_state`, {
      method: 'POST', keepalive: true,
      headers: { apikey: key, Authorization: `Bearer ${lastToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_state: 'away', p_at: at }),
    }).catch(() => {});
  } catch { /* 무시 */ }
}
export const adminEssayGet = () => rpc('admin_essay_get');
export const adminEssaySet = (exam) => rpc('admin_essay_set', { p_exam: exam });
export const adminEssayControl = (cls, action, min = null) => rpc('admin_essay_control', { p_class: cls, p_action: action, p_min: min });
export const adminEssayLive = (cls) => rpc('admin_essay_live', { p_class: cls });
export const adminEssayDetail = (studentNo) => rpc('admin_essay_detail', { p_student_no: studentNo });
export const adminEssayUnsubmit = (studentNo) => rpc('admin_essay_unsubmit', { p_student_no: studentNo });
export const adminEssayExport = (cls = null) => rpc('admin_essay_export', { p_class: cls });
export const adminEssayGrade = (studentNo, grade) => rpc('admin_essay_grade', { p_student_no: studentNo, p_grade: grade });
export const adminEssayWall = (cls) => rpc('admin_essay_wall', { p_class: cls });
export const adminEssayAttend = (studentNo, kind) => rpc('admin_essay_attend', { p_student_no: studentNo, p_kind: kind || null });

// ── 프로그램 수행 (짝이 함께 체크, 실시간 순위) ──
export const wodState = () => rpc('wod_state');
export const wodCheck = (from, to) => rpc('wod_check', { p_from: from, p_to: to });
export const adminWodGet = (cls) => rpc('admin_wod_get', { p_class: cls });
export const adminWodLive = (cls) => rpc('admin_wod_live', { p_class: cls });
export const adminWodSet = (cls, title, program, steps, limit) => rpc('admin_wod_set', { p_class: cls, p_title: title, p_program: program, p_steps: steps, p_limit: limit });
export const adminWodTeams = (cls, teams) => rpc('admin_wod_teams', { p_class: cls, p_teams: teams });
export const adminWodControl = (cls, action) => rpc('admin_wod_control', { p_class: cls, p_action: action });
export const adminWodFlag = (teamId, studentNo, n) => rpc('admin_wod_flag', { p_team: teamId, p_student_no: studentNo, p_n: n });
export const adminWodHistory = (cls) => rpc('admin_wod_history', { p_class: cls });
export const adminWodHistoryDelete = (id) => rpc('admin_wod_history_delete', { p_id: id });
export const adminWodSpots = (cls, spots) => rpc('admin_wod_spots', { p_class: cls, p_spots: spots });
export const adminWodPresets = (cls) => rpc('admin_wod_presets', { p_class: cls });
export const adminWodPresetSave = (cls, title, program) => rpc('admin_wod_preset_save', { p_class: cls, p_title: title, p_program: program });
export const adminWodPresetDelete = (cls, id) => rpc('admin_wod_preset_delete', { p_class: cls, p_id: id });
export const adminWodAbsent = (teamId, studentNo, on) => rpc('admin_wod_absent', { p_team: teamId, p_student_no: studentNo, p_on: on });
