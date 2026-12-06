/** 논술형 평가 문제 본문 (학생 화면·선생님 화면 같이 씀). 글은 모두 서버에서 온다 */
export function QuestionBody({ q }) {
  return (
    <div className="essay-body">
      {(q.blocks || []).map((b, i) => {
        if (b.t === 'quote') return <div className="essay-quote" key={i}><b>{b.who}</b><span>{b.text}</span></div>;
        if (b.t === 'table') {
          return (
            <div className="essay-box" key={i}>
              {b.title && <div className="essay-box-title">{b.title}</div>}
              <div className="essay-table-wrap"><table className="essay-table">
                <thead><tr>{b.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>{b.rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
              </table></div>
              {b.note && <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>{b.note}</div>}
            </div>
          );
        }
        if (b.t === 'box' || b.t === 'cond') {
          return (
            <div className={`essay-box ${b.t}`} key={i}>
              {b.title && <div className="essay-box-title">{b.title}</div>}
              {b.plain ? b.lines.map((l, k) => <p className="essay-text" key={k}>{l}</p>)
                : b.numbered ? <ol>{b.lines.map((l, k) => <li key={k}>{l}</li>)}</ol>
                  : <ul>{b.lines.map((l, k) => <li key={k}>{l}</li>)}</ul>}
            </div>
          );
        }
        return <p className={`essay-text ${b.strong ? 'strong' : ''}`} key={i}>{b.text}</p>;
      })}
    </div>
  );
}
