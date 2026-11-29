# 서울 공영주차 비교

목적지를 고르면 직선 2km 안에서 운영시간과 요금을 확인할 수 있는 공영주차장 가운데 가장 가까운 곳과 가장 저렴한 곳을 비교하는 Next.js 앱입니다. 두 기준을 같은 곳이 충족하면 다음으로 가까운 곳을 함께 표시합니다. [서비스](https://public-parking-compare.vercel.app/) · [구현 계획](plan.md)

## 로컬 실행

Node.js 22.17 이상인 22.x 버전에서 아래 명령을 실행합니다. Windows PowerShell에서는 `npm.cmd`를 사용해도 됩니다.

```powershell
npm ci
npm run dev
```

브라우저에서 `http://localhost:3000`을 엽니다. 장소명 검색과 요금 비교는 바로 사용할 수 있습니다. 자연어 주차 요청을 사용하려면 `.env.local`에 Free Tier 프로젝트의 `GEMINI_API_KEY`를 입력합니다. 배포 시에는 Vercel 서버 환경변수에도 같은 이름을 등록합니다. [Gemini 키](https://aistudio.google.com/apikey) · [Vercel Hobby](https://vercel.com/docs/plans/hobby)

검색창에 `토요일 오후 6시 애정마라샹궈에서 2시간, 6천 원 이내로 찾아줘`처럼 입력하면 Gemini가 장소명, 요일, 시작 시각, 이용 시간, 예산, 추천 순서를 추출합니다. 조건을 편집하고 검색 결과에서 장소를 고르면 공공데이터로 운영시간과 요금을 확인합니다. 이름이나 주소만 검색할 때는 Gemini 호출 없이 검색하고, 결과 화면에서 조건을 설정할 수 있습니다.

마포구·성북구·동대문구·종로구·중구의 상호와 지점명은 소상공인시장진흥공단 상가정보의 2026년 9월 스냅샷으로 조회합니다. 띄어쓰기나 기호가 달라도 같은 이름으로 찾으며, 같은 상호의 지점은 주소를 함께 보여줍니다. 서울의 명소와 도로명 주소는 Photon에서 조회합니다. 검색 버튼이나 Enter를 눌렀을 때 검색어를 보내며, 결과가 없으면 지도에서 직접 지정할 수 있습니다. [상가정보 원본](https://www.data.go.kr/data/15083033/fileData.do) · [Photon 공개 검색 API](https://github.com/komoot/photon#demo-server)

상가정보를 갱신할 때는 공공데이터포털에서 받은 ZIP으로 `python scripts/import-semas-destinations.py <원본 ZIP 경로>`를 실행합니다. 생성된 인덱스에는 지원 지역의 상호, 지점, 주소, 업종, 좌표를 담습니다.

## 데이터와 계산 범위

`data/`의 구별 JSON에는 관리기관 자료와 대조한 **64곳**이 있습니다. 마포구 19곳, 성북구 10곳, 동대문구 15곳, 종로구 3곳, 중구 17곳입니다. 각 기록에 공시 기준일과 관리기관 안내를 표시합니다. 일반 승용차 시간제 요금을 계산하며, 시설별로 확인된 최초 무료시간과 일일 상한을 반영합니다. 공시 요금 단위로 계산하기 어려운 이용 시간과 불확실한 운영 조건은 확인 필요로 표시합니다. [전국주차장정보표준데이터](https://www.data.go.kr/data/15012896/standard.do)

마포구 좌표는 공단 위치 안내의 대표 지점을 WGS84로 변환했고, 나머지 네 구는 표준데이터의 시설 좌표를 사용합니다. 목적지는 지도에서 지정하거나 공식 좌표를 확인한 대표 역을 선택할 수 있습니다. 추천은 다섯 자치구 자료 중 좌표가 있는 시설 60곳을 대상으로 합니다. 처음에는 서울 현재 요일과 시각으로 최대 1시간을 계산하며, 공휴일과 이용 시간은 결과에서 직접 바꿀 수 있습니다. [마포구시설관리공단 위치 안내](https://www.mfmc.or.kr/view/park/menu1.php) · [서울교통공사 역 좌표](https://www.data.go.kr/data/15099316/fileData.do)

지도는 사용자가 열 때 Leaflet과 OpenStreetMap 표준 타일을 사용합니다. 타일이 실패해도 후보 목록과 비교 수치를 사용할 수 있습니다. 공시 주차면수는 전체 구획 수입니다. 출발 전 차량 제한과 임시 휴무는 관리기관 안내에서 확인할 수 있습니다. [OSM 타일 이용 정책](https://operations.osmfoundation.org/policies/tiles/)

## 확인

```powershell
npm test
npm run typecheck
npm run build
```

화면에는 [Wanted Sans](https://github.com/wanteddev/wanted-sans)와 서울의 야간 주차 풍경을 바탕으로 생성한 배경 이미지를 사용합니다. 글꼴 라이선스는 [OFL 표기](app/fonts/OFL-WantedSans.txt)에서 확인할 수 있습니다. 기기에서 동작 줄이기를 켜면 스크롤과 전환 애니메이션이 줄어듭니다.
