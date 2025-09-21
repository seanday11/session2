import React, { useEffect, useRef, useState } from 'react';
import app from './firebaseConfig';
import { getFirestore, collection, addDoc, serverTimestamp } from 'firebase/firestore';

const db = getFirestore(app);
const col = collection(db, 'messages');

export default function App() {
    const [mode, setMode] = useState('SSE'); // 'SSE' | 'WS'
    const [nick, setNick] = useState('');
    const [text, setText] = useState('');
    const [items, setItems] = useState([]);
    const [events, setEvents] = useState(0);
    const [logs, setLogs] = useState([]);

    const esRef = useRef(null);
    const wsRef = useRef(null);

    function log(s) {
        // 로그는 오른쪽 로그 영역에만 표시
        setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${s}`].slice(-200));
    }

    // === 전송 (모드 분기) ===
    function sendMessage() {
        const who = (nick || '익명').trim();
        const body = (text || '').trim();
        if (!body) return;

        if (mode === 'SSE') {
            // Firestore에 쓰면, Functions(SSE)가 새 문서를 이벤트로 푸시
            addDoc(col, { nick: who, text: body, createdAt: serverTimestamp() }).then(function () {
                setText('');
                log(`➡(SSE) Firestore write: [${who}] ${body}`);
            });
        } else {
            // 같은 WebSocket 연결로 바로 전송 (Firestore 미사용)
            if (!wsRef.current || wsRef.current.readyState !== 1) {
                log('⚠ WS 연결이 없습니다. 먼저 WS 연결을 여세요.');
                return;
            }
            const msg = { nick: who, text: body, ts: Date.now() };
            wsRef.current.send(JSON.stringify(msg));
            setText('');
            log(`➡(WS) send: [${who}] ${body}`);
        }
    }

    // === SSE 연결 ===
    function sseStart() {
        sseStop();
        const url = import.meta.env.VITE_SSE_URL;
        if (!url) {
            alert('VITE_SSE_URL .env에 필요합니다.');
            return;
        }
        const es = new EventSource(url);
        esRef.current = es;

        es.onopen = function () {
            log('▶ SSE OPEN');
        };
        es.onerror = function () {
            log('⚠ SSE ERROR/RETRY');
        };
        es.onmessage = function (e) {
            try {
                const m = JSON.parse(e.data); // { id, nick, text, ts }
                setItems(function (prev) {
                    return [...prev, m].slice(-200);
                });
                setEvents(function (n) {
                    return n + 1;
                });
                log(`⚡ SSE recv: [${m.nick}] ${m.text}`);
            } catch (err) {
                log('SSE RAW: ' + e.data);
            }
        };
    }
    function sseStop() {
        if (esRef.current) {
            esRef.current.close();
            esRef.current = null;
            log('⏸ SSE CLOSE');
        }
    }

    // === WS 연결 ===
    function wsStart() {
        wsStop();
        const url = import.meta.env.VITE_WS_URL;
        if (!url) {
            alert('VITE_WS_URL .env에 필요합니다.');
            return;
        }
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = function () {
            log('▶ WS OPEN');
        };
        ws.onclose = function () {
            log('⏸ WS CLOSE');
        };
        ws.onerror = function () {
            log('⚠ WS ERROR');
        };
        ws.onmessage = function (e) {
            console.log('WebSocket 메시지 받음:', e.data); // 디버깅용

            // Blob 데이터를 텍스트로 변환
            if (e.data instanceof Blob) {
                e.data.text().then(function (text) {
                    try {
                        const m = JSON.parse(text);
                        console.log('파싱된 메시지:', m);

                        setItems(function (prev) {
                            return [...prev, m].slice(-200);
                        });
                        setEvents(function (n) {
                            return n + 1;
                        });
                        log(`⚡ WS recv: [${m.nick}] ${m.text}`);
                    } catch (parseError) {
                        console.error('JSON 파싱 에러:', parseError);
                        console.log('텍스트 데이터:', text);
                    }
                });
            } else {
                // 일반 텍스트 데이터인 경우
                try {
                    const m = JSON.parse(e.data);
                    console.log('파싱된 메시지:', m);

                    setItems(function (prev) {
                        return [...prev, m].slice(-200);
                    });
                    setEvents(function (n) {
                        return n + 1;
                    });
                    log(`⚡ WS recv: [${m.nick}] ${m.text}`);
                } catch (parseError) {
                    console.error('JSON 파싱 에러:', parseError);
                    console.log('원본 데이터:', e.data);
                }
            }
        };
    }
    function wsStop() {
        if (wsRef.current) {
            wsRef.current.close();
            wsRef.current = null;
        }
    }

    // 모드 전환 시 연결 스위치 + 화면/카운터 초기화
    useEffect(
        function () {
            setItems([]);
            setEvents(0);
            log('--- MODE: ' + mode + ' ---');
            if (mode === 'SSE') {
                wsStop();
                sseStart();
            } else {
                sseStop();
                wsStart();
            }
            return function () {
                /* unmount cleanup는 각 stop이 처리 */
            };
            // eslint-disable-next-line react-hooks/exhaustive-deps
        },
        [mode]
    );

    // 언마운트 시 정리
    useEffect(function () {
        return function () {
            sseStop();
            wsStop();
        };
    }, []);

    return (
        <div
            style={{
                fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, Arial',
                padding: 24,
                maxWidth: 900,
                margin: '0 auto',
            }}
        >
            <h2>실시간 비교 데모 — SSE vs WebSocket</h2>
            <p style={{ color: '#666' }}>
                <b>SSE</b>: 서버→클라 단방향(전송은 HTTP/Firestore) · <b>WS</b>: 클라↔서버 양방향(같은 연결로 송수신)
            </p>

            {/* 모드 토글 */}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
                <label>
                    Mode:&nbsp;
                    <select
                        value={mode}
                        onChange={function (e) {
                            setMode(e.target.value);
                        }}
                    >
                        <option value="SSE">SSE (Functions)</option>
                        <option value="WS">WebSocket (로컬 ws)</option>
                    </select>
                </label>
                <span style={{ marginLeft: 12, color: '#555' }}>
                    연결: {mode === 'SSE' ? (esRef.current ? 'SSE ON' : 'SSE OFF') : wsRef.current ? 'WS ON' : 'WS OFF'}
                    &nbsp;·&nbsp; 이벤트 수신: <b>{events}</b>
                </span>
            </div>

            {/* 입력/전송 */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <input
                    placeholder="닉네임"
                    value={nick}
                    onChange={function (e) {
                        setNick(e.target.value);
                    }}
                    style={{ padding: 10, border: '1px solid #ccc', borderRadius: 8 }}
                />
                <input
                    placeholder={mode === 'SSE' ? '메시지 (Firestore→SSE 푸시)' : '메시지 (WebSocket 송신)'}
                    value={text}
                    onChange={function (e) {
                        setText(e.target.value);
                    }}
                    onKeyDown={function (e) {
                        if (e.key === 'Enter') sendMessage();
                    }}
                    style={{ flex: 1, padding: 10, border: '1px solid #ccc', borderRadius: 8 }}
                />
                <button onClick={sendMessage} style={{ padding: '10px 14px', borderRadius: 8 }}>
                    전송
                </button>
            </div>

            {/* 리스트 & 로그 */}
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
                <div
                    style={{
                        border: '1px solid #ddd',
                        borderRadius: 10,
                        padding: 12,
                        height: '50vh',
                        overflow: 'auto',
                    }}
                >
                    {items.map(function (m, i) {
                        // 시스템 로그는 표시하지 않음
                        if (m.isSystemLog) return null;

                        return (
                            <p key={(m.id || m.ts || i) + '-' + (m.nick || 'anon')} style={{ margin: '6px 0' }}>
                                <b>[{m.nick || '익명'}]</b> {m.text}
                                {m.ts && (
                                    <span style={{ color: '#888', fontSize: 12, marginLeft: 6 }}>
                                        {new Date(m.ts).toLocaleTimeString()}
                                    </span>
                                )}
                            </p>
                        );
                    })}
                </div>
                <div
                    style={{
                        border: '1px solid #eee',
                        borderRadius: 10,
                        padding: 12,
                        height: '50vh',
                        overflow: 'auto',
                        whiteSpace: 'pre-wrap',
                        fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
                        color: '#444',
                    }}
                >
                    {logs.join('\n')}
                    <div style={{ marginTop: 8, color: '#777', fontSize: 13 }}>
                        <b>비교 팁</b>
                        <br />• SSE: Network에 <code>/sse</code> 요청 1개 Pending, 전송은 HTTP(Firestore).
                        <br />• WS : Network에 <code>WS</code> 업그레이드 1개 유지, 전송/수신 모두 이 연결에서 처리.
                    </div>
                </div>
            </div>
        </div>
    );
}
