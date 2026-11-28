# 마포 주차 비교

마포구 공영주차장 중 선택한 시간에 이용할 수 있는 후보를 찾고, 예상 시간제 요금과 운영시간을 나란히 보여주는 Next.js 앱입니다. [서비스](https://public-parking-compare.vercel.app/) · [구현 계획](plan.md)

## 로컬 실행

Node.js 22.17 이상인 22.x 버전에서 아래 명령을 실행합니다. Windows PowerShell에서는 `npm.cmd`를 사용해도 됩니다.

```powershell
npm ci
npm run dev
```

브라우저에서 `http://localhost:3000`을 엽니다. 요금 비교는 바로 사용할 수 있습니다. Gemini 요약을 켜려면 `.env.example`을 `.env.local`로 복사하고 Free Tier 프로젝트의 `GEMINI_API_KEY`를 입력합니다. 배포할 때는 개인·비상업용 Vercel Hobby 프로젝트의 서버 환경변수에도 같은 이름을 등록합니다. [Gemini 키](https://aistudio.google.com/apikey) · [Vercel Hobby](https://vercel.com/docs/plans/hobby)

## 데이터와 계산 범위

`data/mapo-parking.json`에는 두 공공 자료에서 이름·운영시간·5분당 요금을 대조한 마포구 공영주차장 19곳이 있습니다. 주소, 관리번호, 공시 주차면수, 데이터 기준일은 표준데이터에서 가져왔습니다. 공단에서 무료라고 명시하고 표준데이터에도 전일 운영 구간이 있는 공휴일은 0원으로 계산합니다. 평일 차량 제한과 할인·일일권은 현장 안내를 확인해 주세요. 시간제 요금이 확인된 5분 단위로만 비교합니다. [전국주차장정보표준데이터](https://www.data.go.kr/data/15012896/standard.do) · [마포구시설관리공단](https://www.mfmc.or.kr/view/park/menu1_2.php)

## 확인

```powershell
npm test
npm run typecheck
npm run build
```

화면에는 [Wanted Sans](https://github.com/wanteddev/wanted-sans)와 서울의 야간 주차 풍경을 바탕으로 생성한 배경 이미지를 사용합니다. 글꼴 라이선스는 [OFL 표기](app/fonts/OFL-WantedSans.txt)에서 확인할 수 있습니다. 기기에서 동작 줄이기를 켜면 스크롤과 전환 애니메이션이 줄어듭니다.
