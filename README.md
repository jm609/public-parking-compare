# 서울 공영주차 비교

마포구·성북구·동대문구·종로구·중구의 공영주차장을 요금과 목적지까지의 직선거리로 비교하는 Next.js 앱입니다. [서비스](https://public-parking-compare.vercel.app/) · [구현 계획](plan.md)

## 로컬 실행

Node.js 22.17 이상인 22.x 버전에서 아래 명령을 실행합니다. Windows PowerShell에서는 `npm.cmd`를 사용해도 됩니다.

```powershell
npm ci
npm run dev
```

브라우저에서 `http://localhost:3000`을 엽니다. 요금 비교는 바로 사용할 수 있습니다. Gemini 요약을 켜려면 `.env.example`을 `.env.local`로 복사하고 Free Tier 프로젝트의 `GEMINI_API_KEY`를 입력합니다. 배포할 때는 개인·비상업용 Vercel Hobby 프로젝트의 서버 환경변수에도 같은 이름을 등록합니다. [Gemini 키](https://aistudio.google.com/apikey) · [Vercel Hobby](https://vercel.com/docs/plans/hobby)

## 데이터와 계산 범위

`data/`의 구별 JSON에는 관리기관 자료와 대조한 **64곳**이 있습니다. 마포구 19곳, 성북구 10곳, 동대문구 15곳, 종로구 3곳, 중구 17곳입니다. 각 기록에 공시 기준일과 관리기관 안내를 표시합니다. 일반 승용차 시간제 요금을 계산하며, 시설별로 확인된 최초 무료시간과 일일 상한을 반영합니다. 공시 요금 단위로 계산하기 어려운 이용 시간과 불확실한 운영 조건은 확인 필요로 표시합니다. [전국주차장정보표준데이터](https://www.data.go.kr/data/15012896/standard.do)

지도에는 위치를 확인한 60곳을 표시합니다. 마포구 좌표는 공단 위치 안내의 대표 지점을 WGS84로 변환했고, 나머지 네 구는 표준데이터의 시설 좌표를 사용합니다. 목적지는 지도에서 지정하거나 공식 좌표를 확인한 주요 역을 선택할 수 있습니다. 거리는 직선거리입니다. 좌표가 없는 시설은 요금순 목록에서 주소를 확인할 수 있습니다. [마포구시설관리공단 위치 안내](https://www.mfmc.or.kr/view/park/menu1.php) · [서울교통공사 역 좌표](https://www.data.go.kr/data/15099316/fileData.do)

지도는 사용자가 열 때 Leaflet과 OpenStreetMap 표준 타일을 사용합니다. 타일이 실패해도 후보 목록과 비교 수치를 사용할 수 있습니다. 공시 주차면수는 전체 구획 수입니다. 출발 전 차량 제한과 임시 휴무는 관리기관 안내에서 확인할 수 있습니다. [OSM 타일 이용 정책](https://operations.osmfoundation.org/policies/tiles/)

## 확인

```powershell
npm test
npm run typecheck
npm run build
```

화면에는 [Wanted Sans](https://github.com/wanteddev/wanted-sans)와 서울의 야간 주차 풍경을 바탕으로 생성한 배경 이미지를 사용합니다. 글꼴 라이선스는 [OFL 표기](app/fonts/OFL-WantedSans.txt)에서 확인할 수 있습니다. 기기에서 동작 줄이기를 켜면 스크롤과 전환 애니메이션이 줄어듭니다.
