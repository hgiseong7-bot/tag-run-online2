TAG RUN 온라인 술래잡기 v2

포함 기능
- 서로 다른 기기에서 인터넷으로 2인 실시간 플레이
- 방 만들기와 초대 링크 복사
- 3분 제한시간
- 원형 가상 아날로그 조이스틱
- 술래 공격 버튼
- 도망자 방어 버튼(짧은 보호 시간, 재사용 대기시간)
- 넓은 맵과 여러 숨는 장소
- 카메라가 내 캐릭터를 따라 이동

Render 배포
1. ZIP을 기기에서 압축 해제합니다.
2. GitHub 저장소의 기존 파일을 교체하고 다음 파일을 저장소 최상위(root)에 올립니다.
   package.json, server.js, index.html, style.css, client.js
3. Render에서 새 Web Service를 만들거나 기존 Node Web Service를 사용합니다.
4. Runtime/Language: Node
5. Root Directory: 비워 둡니다(파일들이 저장소 최상위에 있을 때).
6. Build Command: npm install
7. Start Command: npm start
8. Deploy합니다.

중요
- Docker가 아니라 Node Web Service로 배포해야 합니다.
- package.json은 저장소 최상위에 있어야 합니다.
- ZIP 파일 자체를 GitHub에 올리지 말고, 압축을 푼 파일 5개를 올립니다.
- 현재 버전은 간단한 게임 프로토타입입니다. 숨는 장소는 초록색 구역이며, 다른 구역에 있는 동안 술래의 공격을 피할 수 있습니다.
