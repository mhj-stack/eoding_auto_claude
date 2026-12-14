# 어딩 홈페이지 셋팅 (eoding-site-setup) 0.1.0

참고 사이트나 자료를 보고 어딩 ERP(basecamp.team) 홈페이지의 사이트 정보·테마·메인화면 배너·랜딩페이지·메뉴·공지사항을 셋팅하는 스킬입니다. 상품·행사 등록은 `eoding-product-register`를 씁니다.

## 구성

| 파일 | 내용 |
|---|---|
| `skills/eoding-site-setup/SKILL.md` | 시작 전 확인, 작업 순서, 확인 방법, 하지 않는 것 |
| `skills/eoding-site-setup/references/requests.md` | ERP 화면 주소, 저장 요청, 화면 조작, 번호(itemId·배치 id·typeId) 정리 |
| `skills/eoding-site-setup/scripts/erp-helpers.js` | basecamp.team 탭(Playwright page)에서 쓰는 헬퍼 함수 30개 |

## 주의

- 운영 계정은 `backup()` 후 작업하고, 테마 변경·전시 목록 교체·기존 배너/메뉴/공지 삭제 전에 담당자 확인을 받습니다.
- 비밀번호, 쿠키, CSRF 값은 출력하거나 기록하지 않습니다.
- 2026-12-14 데모 계정(Theme38, DIY형) 기준으로 확인한 내용입니다. ERP가 바뀌면 `references/requests.md`를 먼저 고칩니다.
