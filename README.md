# Beauty Samurai (뷰티사무라이)

https://cbturbomax.github.io/Beauty-Samurai/

한국 화장품 HS3304 수출입, 지역 비중, 한국 상장법인 ODM 별도 손익, 글로벌 기업 컨콜의 한국 화장품 관련 언급과 원문 근거, 아마존 6개국 베스트셀러 순위를 제공한다.

## 자동 갱신

예약 작업 ‘화장품 트래커 자동 갱신’이 매일 한국시간 오전 8시 전후에 연결된 InvestingWiki/GitHub 서비스를 이용해 새 발표·정정 자료를 확인하고 검증 후 main과 docs에 반영한다. 사용자는 실행 위치에 관계없이 사이트 자동 갱신을 승인했다. 실행 지침은 maintenance/DAILY_UPDATE.md에 있다. 단순 알림이 아니라 실제 데이터 수정·빌드·배포를 수행하는 작업이다. 예약 작업과 연결 앱 권한이 유지되어야 실행된다.

사이트 맨 아래 상태 줄에서 각 영역의 마지막 조회 시각·최신 데이터 기간·확인 실패를 확인할 수 있다. 36시간 이상 확인이 없으면 지연 상태를 표시한다. 업데이트 빈도는 매일이며 원자료 발표와 동시에 즉시 갱신되는 실시간 서비스는 아니다. 수출입은 새 월별 자료, ODM은 별도 분기 보고서, 컨콜은 확보된 신규 전사본 및 공개 발췌를 반영한다. 자료 미발표와 수집 실패는 구분한다.

## 개발 및 배포

Node.js 22 이상. npm ci, python scripts/validate-update.py, npm run build. GitHub Pages는 main의 docs를 배포한다. 소스와 빌드 결과를 함께 커밋하고 배포 성공을 확인한다. 기본 스타일과 선택값은 STYLE.md에 있다.

## 빨리 열기 (2026-12-24)

- 첫 화면(국가별 수출)에 안 쓰는 화면과 자료는 본 파일에 넣지 않는다. 컨콜·의료관광은 `lazy` 로 떼어 첫 화면이 뜬 뒤 쉬는 틈에 미리 받는다(`app/page.tsx` 의 loadAhead). 새 화면도 이렇게 붙이고, 자료 JSON 은 그 화면 파일에서만 import 한다(`lib/beauty.ts` 에 넣으면 첫 화면이 그만큼 늦어진다).
- 국가별 수출은 처음 열 때만 맨 위 차트 한 쌍을 먼저 그리고 나머지를 바로 이어 그린다(`AfterFirst`).

움직임(차트가 나타나고 바뀔 때)은 쇼군 저장소의 `common/motion.js` 하나를 모든 사무라이가 같이 씁니다. 여기서는 `<head>`의 태그 한 줄뿐이니 고칠 때는 그 파일을 고칩니다.

## 데이터

- data/trade.json: 천 USD, 국가별 HS3304 수출입/기초 수출·전국 카테고리.
- data/financials.json: 억원, 한국 상장법인 OFS만. 연결 실적과 해외 자회사 제외.
- data/call-frequency.json: 확보 문서별 관련 표현의 실제 횟수. 자료 미확보와 언급 0회 구분.
- data/call-evidence.json: 모든 집계 횟수와 연결된 위치·출처·짧은 영어 발췌·한글 번역·맥락 요약.
- data/call-relevance-review.json: 구간별 화장품 관련성 검토 및 원문 해시.
- data/medical.json: 백만원, 한국관광데이터랩 의료관광 진료과목별 외국인 카드 결제액(2019.01~). scripts/update_medical.py 가 매일 07:30 KST daily-update 에서 새 달·정정치 확인.
- 매일 갱신(daily-update.yml)이 도는 때: 깃허브가 예약을 3~5시간 늦게 돌려서(2026-12-16~23 실측) 새벽 02:43 KST 로 하나 더 걸어 아침 6~8시쯤 돌게 했고, 07:30 예약은 낮에 한 번 더 확인한다. 관세청은 깃허브 컴퓨터에 따라 끝까지 답을 안 줄 때가 있어, 막히면 새 실행으로 두 번까지 다시 돈다(세 번 다 막혀야 실패 알림).
- data/imports.json: 유럽·미국이 화장품(HS 3304)을 어느 나라에서 수입하는지, 2017.01~(천 현지 통화 + 월평균 환율). scripts/update_imports.py 가 매일 07:30 KST daily-update 에서 새 자료가 나왔는지 보고, 나왔으면 전부 다시 받아 정정치까지 반영.
  - EU 27개국: 유로스타트 Comext DS-045409. 매달 중순(다다음 달 15일 전후, 한국 저녁)에 새 달. 회원국끼리 거래는 한 달 더 늦어, 덜 온 달은 전체·비중을 비운다.
  - 영국: HMRC uktradeinfo API. 매달 중순(다다음 달 11~15일).
  - 미국: Census 'Imports of Merchandise' 월별 ZIP(키 없음. Census API 는 2026년부터 키 필수라 안 씀). 다다음 달 초 무역 발표날. 받은 원자료는 data/imports-us-raw.json 에 쌓고 새 달이 나올 때 최근 12개월을 다시 받는다.
  - 하나라도 실패하거나 검사를 못 넘으면 기존 값을 그대로 두고 작업이 실패(빨간 X)로 끝나며 사이트 아래 상태 줄에도 '수집 오류'가 뜬다. 다음 날 저절로 다시 한다.
- data/exports-official.json: 우리 수출(관세청, HS 3304·HS6, 천 달러, FOB)을 미국·영국·EU 27개국별로 2017.01~. '유럽·미국 수입' 칸 맨 아래에서 그 나라 수입과 견주는 데만 쓴다. scripts/update_exports.py 가 매일 07:30 KST daily-update 에서 새 달이 나왔는지 보고, 나온 날만 전부 다시 받는다(정정치 포함). trade.json 의 나라별 수출은 2024.10~2026.10 이 증권사 잠정치라 여기 쓰지 않는다. 화면은 components/mirror-view.tsx.
- data/imports-origin.json: 프랑스·스페인 세관이 스스로 낸 HS 3304 수입(천 유로, 원산지 기준, 2017.01~). 유로스타트는 회원국을 거쳐 온 물건을 보낸 회원국 것으로 세고, 두 나라 세관은 거쳐 와도 만든 나라로 센다. scripts/update_imports_origin.py 가 매일 07:30 KST daily-update 에서 새 달이 나왔는지 보고(프랑스 매달 7~9일, 스페인 17~22일), 나온 날 프랑스는 전부, 스페인은 올해·지난해를 다시 받는다. 화면은 components/origin-view.tsx.
  - 프랑스: douane.gouv.fr 공개자료 '국가 통계' ZIP(etalab-2.0). 스페인: agenciatributaria.gob.es '월별 요약' ZIP(출처 표기). 둘 다 키·가입 없음.
  - 유로스타트 전체와 25% 넘게 어긋난 달은 비운다(meta.blank). 스페인 2025-10 은 첫 발표 파일의 전체가 1.7배로 잘못돼 있다.
- data/trends.json: '업계 트렌드' 칸의 구글 검색량(주간, 전세계·미국). scripts/update_trends.py 가 매일 07:30 KST daily-update 에서 트렌드사무라이 서버에 저장된 값을 읽는다(구글에 직접 묻지 않음). 브랜드·성분은 모두 한 기준(메디큐브·K뷰티·글로벌 브랜드 12개 중 가장 높았던 주 = 100)이고 kbeauty 만 자기 최고 = 100. 화면은 components/trends-view.tsx.
  - 레딧은 다시 배포하면 안 되는 자료라, 아마존 검색량은 다시 실어도 되는지 확인하지 못해 뺐다.
  - 콜라겐은 먹는 콜라겐까지 섞여 열 배 넘게 커서 따로 묻고(BIG) 100 을 넘는 값 그대로 둔다. 새 성분은 크기를 어림(rough)으로만 잰 동안 안 넣고, 트렌드사무라이가 다시 재면 저절로 나타난다.
- data/silicon2.json: 우리나라에서 폴란드로 나간 기초(3304991000)·색조(3304992000) 수출(천 달러)과 원/달러 월평균, 2023.01~. 실리콘투 유럽 물량을 어림하는 자료. scripts/update_silicon2.py 가 매일 07:30 KST daily-update 에서 새 달이 나왔는지 보고, 나온 날만 전부 다시 받는다. 화면은 components/silicon2-view.tsx.
- data/silicon2-sales.json: 실리콘투가 공시한 연결 유럽연합 매출과 본사→폴란드 법인 매출(백만 원), 1Q24~. scripts/update_silicon2_sales.py 가 매일 daily-update 에서 OpenDART 보고서 목록을 보고, 새 분기 보고서나 정정이 나온 날만 원문을 다시 읽어 전부 다시 계산한다(저장소 Secrets `DART_KEY`). 표를 못 찾거나 저장값과 5% 넘게 다르면 아무것도 안 바꾸고 실패로 남긴다.
  - 실리콘투 미국행 해상 화물은 숫자를 저장소·배포 파일에 두지 않는다. 맨 아래 작은 글씨 '실리콘투 미국행 해상 화물 보기'를 한 번 누른 브라우저에서만(누르면 그 글씨는 사라진다) 트렌드사무라이 /api/other/ship_silicon2 를 바로 읽어 그린다(그 서버가 이 사이트 주소에만 읽기를 열어 둠).
- data/update-status.json: 실제 수집 확인 상태. 실패시 기존 검증값을 유지.

신규 원문은 저장소 밖에 두고 scripts/count-call-mentions.py와 build-call-evidence.py의 --incremental 옵션으로 기존 문서를 보존하며 병합한다. 검토되지 않은 새 구간은 집계를 중단한다. 전문·비밀키는 커밋하지 않는다.

아마존 탭은 이 사이트가 직접 그린다(components/amazon-tracker.tsx). 자료는 Amazon-Tracker 저장소가 매일 수집해 https://cbturbomax.github.io/Amazon-Tracker/data/beauty.json 으로 내보낸 것을 탭을 열 때 읽는다. 옛 아마존 트래커 주소는 이 탭으로 넘어온다.
