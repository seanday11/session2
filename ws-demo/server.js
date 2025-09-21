import { WebSocketServer, WebSocket } from 'ws';

const PORT = 8080;
const wss = new WebSocketServer({ port: PORT });

wss.on('connection', (ws) => {
    console.log('새 클라이언트 연결됨');

    ws.on('message', (data) => {
        console.log('메시지 받음:', data.toString());

        // 받은 메시지를 모든 클라이언트에게 브로드캐스트
        for (const client of wss.clients) {
            if (client.readyState === WebSocket.OPEN) {
                client.send(data);
            }
        }
    });

    ws.on('close', () => {
        console.log('클라이언트 연결 종료됨');
    });
});

console.log(`✅ ws 서버: ws://0.0.0.0:${PORT}`);
