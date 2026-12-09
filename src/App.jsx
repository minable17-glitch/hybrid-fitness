import { useState } from 'react';
import RoleGate from './components/RoleGate';
import StudentLoginGate from './components/StudentLoginGate';
import StudentApp from './components/StudentApp';
import EssayApp from './components/EssayApp';
import WodApp from './components/WodApp';
import ModeGate from './components/ModeGate';
import AdminTab from './components/AdminTab';
import UpdateBanner from './components/UpdateBanner';
import { getSession, clearSession, getTeacherSession } from './lib/session';
import { studentLogout } from './lib/api';
import { startAutoFlush, flushAll, setQueueStudent } from './lib/offlineQueue';

// 오프라인 중에 쓴 내용을 인터넷이 연결되면 자동으로 다시 보냄
startAutoFlush();

const WORK_KEY = 'hybrid_work';

export default function App() {
  return <><Main /><UpdateBanner /></>;
}

function Main() {
  const [student, setStudent] = useState(() => getSession());
  // 'student' | 'admin' | null(=역할 선택). 주소에 ?teacher 를 붙이면 바로 교사 화면.
  const [mode, setMode] = useState(() => {
    if (new URLSearchParams(window.location.search).has('teacher')) return 'admin';
    if (getSession()) return 'student';
    if (getTeacherSession()) return 'admin';
    return null;
  });
  const [loginMsg, setLoginMsg] = useState('');
  // 로그인 뒤 고르는 화면: 'program'(체력 프로그램 구성) | 'essay'(논술형 평가) | null(아직 안 고름)
  const [work, setWorkState] = useState(() => { try { return sessionStorage.getItem(WORK_KEY); } catch { return null; } });
  const setWork = (w) => { setWorkState(w); try { if (w) sessionStorage.setItem(WORK_KEY, w); else sessionStorage.removeItem(WORK_KEY); } catch { /* 무시 */ } };

  async function handleLogout(msg) {
    await flushAll();
    await studentLogout();
    setQueueStudent(null);
    clearSession();
    setStudent(null);
    setWork(null);
    setLoginMsg(typeof msg === 'string' ? msg : '');
  }

  if (mode === null) return <RoleGate onPickStudent={() => setMode('student')} onPickAdmin={() => setMode('admin')} />;
  if (mode === 'admin') return <AdminTab onExit={() => setMode(null)} />;
  if (!student) {
    return <StudentLoginGate initialMessage={loginMsg} onLoggedIn={(s) => { setLoginMsg(''); setStudent(s); }} onBack={() => setMode(null)} />;
  }
  if (work === 'essay') return <EssayApp key={student.studentNo} student={student} onLogout={handleLogout} onHome={() => setWork(null)} />;
  if (work === 'wod') return <WodApp key={student.studentNo} student={student} onLogout={handleLogout} onHome={() => setWork(null)} />;
  if (work === 'program') return <StudentApp key={student.studentNo} student={student} onLogout={handleLogout} onHome={() => setWork(null)} />;
  return <ModeGate student={student} onPick={setWork} onLogout={handleLogout} />;
}
