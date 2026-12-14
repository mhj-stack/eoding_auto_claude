# 어딩 ERP 홈페이지 셋팅: 화면·요청 정리

2026-12-14 데모 계정(Theme38, DIY형)에서 실제로 저장하고 홈페이지 반영까지 확인한 내용이다. ERP가 바뀌면 달라질 수 있으니, 응답 코드가 아래와 다르면 멈추고 화면에서 한 건을 직접 해 본 뒤 다시 맞춘다.

표의 "확인"은 다음 뜻이다.

- 저장 확인: 저장하고 ERP 재조회와 홈페이지에서 결과를 봤다.
- 구조만 확인: 폼·화면을 읽기만 했다. 저장은 해 보지 않았다.

## 번호 세 가지를 섞지 않는다

| 이름 | 예 | 어디서 읽나 | 어디에 쓰나 |
|---|---|---|---|
| itemId (컴포넌트 종류) | 65, 1001, 12 | `listLayout().available`, `listComponents()` | `saveLayout`의 `create_list[].item_id` |
| 배치 id | 45066 | `listLayout().placed[].id` | `saveLayout`의 `update_list`, `delete_list` |
| typeId (컴포넌트 번호) | 59811 | `listComponents()[].typeId` | `addBanner`, `setDisplay`, `setSectionTitle` |

배치를 저장하면 새 컴포넌트에 typeId가 새로 붙는다. 배치 id와 typeId는 서로 다른 번호라서, 저장 후 `listComponents()`를 다시 읽어 순서와 itemId로 짝을 맞춘다.

## 화면 주소

| 화면 | 주소 | 메뉴 경로 |
|---|---|---|
| 기본 설정 | `/management/account/detail/` | 설정 → 기본 설정 |
| 테마 목록 | `/management/layout/settings/` | 설정 → 테마 설정 |
| 웹사이트 설정 | `/management/layout/settings/detail/{themeId}/` | 사용중 테마 → 웹사이트 설정 |
| 디자인 편집 | `/management/diy_banner/manage/` | 사용중 테마 → 디자인 편집 |
| 메인화면관리 | `/display/banner/` | 공통 → 전시 → 메인화면관리 |
| 메뉴관리 | `/display/menu/` | 공통 → 전시 → 메뉴관리 |
| 메뉴상세(소메뉴) | `/display/menu/{대메뉴id}/change/` | 메뉴관리 → 설정 |
| 랜딩페이지관리(html) | `/display/staticpage/` | 공통 → 전시 |
| 공지사항 | `/display/notice/`, 추가 `/display/notice/add/` | 공통 → 전시 |
| 이미지관리 | `/contents/image/` | 공통 → 컨텐츠 |

`themeId`는 테마 목록에서 사용중 카드의 `data-theme-id`다(`listThemes()`의 `themeId`). 계정마다 다르다.

홈페이지 쪽 주소: 랜딩페이지 `/static-page/{id}`, 공지 `/support/notice`, 공지 상세 `/support/notice/{id}`, 자주묻는질문 `/support/faq`, 문의하기 `/support/qna`, 카테고리 메뉴 `/category/{대메뉴 영문명}/{중메뉴 영문명}?product_type=package`.

## 직접 보내는 저장 요청 (저장 확인)

모두 로그인된 basecamp.team 탭 안에서 보낸다. 헤더에 `X-CSRFToken`(화면의 `input[name=csrfmiddlewaretoken]` 값)과 `X-Requested-With: XMLHttpRequest`를 넣는다.

| 일 | 요청 | 본문 | 성공 응답 |
|---|---|---|---|
| 이미지 등록 | `POST /contents/image/create_modal/?managed_flag=false` | multipart: `pc-image`(파일), `mobile-image`(파일, 없으면 문자열 `null`), `alt` | 201, `{ id, src }` |
| 배너 등록 | `POST /display/banner/add/{typeId}/` | multipart: `type`(itemId), `id`(빈 값), `type_id`, `image_id`, `use_flag`=1, `type_title`, `banner_title`(필수), `title`, `description`, `url`, `created_user`, `start_time`, `end_time`, 풀스크린 배너만 `tab_title`, 새 창이면 `new_window` | 201, `{ link: "/display/banner/diy/change/{typeId}/{배너id}/" }` |
| 전시 등록 | `POST /display/banner/management/{typeId}/update/` | JSON 배열 `[{ "id": "배너id", "sort": "1" }, ...]` | 201 |
| 배치 저장 | `POST /management/diy_banner/manage/?group=1` | JSON `{ delete_list: ["배치id"], create_list: [{ item_id, sort }], update_list: [{ id, sort }] }` | 200, 본문 없음 |
| 공지 등록 | `POST /display/notice/add/` | multipart: `rank`, `category`, `fixed_flag`, `is_display`, `use_flag`, `created_user`, `created_time`, `title`, `content`(HTML) | 200, 최종 주소가 `/display/notice/{id}/change/` |

알아둘 것:

- 배너는 등록만으로 홈페이지에 나오지 않는다. 전시 등록까지 해야 나온다.
- 전시 등록은 목록 전체를 바꾼다. 기존에 3개가 전시 중이던 컴포넌트에 새 배너 2개만 보냈더니 2개만 남았다. 기존 것을 남기려면 `listDisplay()`로 읽어 함께 보낸다.
- 배치 저장에서 맨 위 헤드(풀스크린) 배너는 목록에 넣지 않아도 첫 자리에 남았다.
- 배너 목록(`/display/banner/diy/list/{typeId}/`)은 직접 불러오면 JSON이 아니라 HTML이 온다. 전시 중인 배너는 `/display/banner/diy/management/{typeId}/`의 `#display_banner` 표에서 읽는다(`listDisplay()`).
- 배너 하나의 현재 값은 `/display/banner/diy/change/{typeId}/{배너id}/` 폼에서 읽는다.
- 컴포넌트별 권장 이미지 크기는 배너 추가 화면의 `.banner-recommended-size` 문구에 나온다(`bannerInfo()`). 모바일은 표시 크기의 2배 이상이 권장이다.

## 화면에서 조작하는 일 (저장 확인)

| 일 | 위치 | 조작 |
|---|---|---|
| 홈페이지 필수정보 | 기본 설정 | `#update_homepage_required_info` → `#homepage-required-info-form` 입력 → `.modal.open #save` → 알림 "정상적으로 처리되었습니다" → 확인 |
| 고객센터 정보 | 기본 설정 | `#update_custom_info` → `#cscenter-info-form` → `.modal.open #save` |
| 테마 적용 | 테마 목록 | `.apply-template-id[data-template-id="N"]` (카드에 마우스를 올려야 보이는 `.hover-layer` 안에 있어, 페이지 안에서 `.hover-layer`를 보이게 한 뒤 `click()`) → 확인 알림의 '확인' |
| 헤더 항목·색상 | 웹사이트 설정 | `input.header_menu_toggle[data-menu-key]`, `input[name="color"][value]`를 페이지 안에서 `click()` → '적용하기' → 알림 확인 |
| 섹션 제목 | 메인화면관리 | `.banner_title.banner_click[data-id="{typeId}"]` → `#id_temp_title` → `#save_banner_title` |
| 메인화면 갱신 | 메인화면관리 | `#clear-cache-button` (메인화면 바로 갱신하기) |
| 랜딩페이지 추가 | 랜딩페이지관리 | `#add` → `#id_title`(40자), `#id_description`(80자), `#id_html_text`, `input[name="css_file"]`(필수) → `#save` |
| 대메뉴 추가·수정 | 메뉴관리 | `#level1-menu-add` 또는 행의 '설정' → `#level-one-menu-form`: `#id_name`, `#id_url`(영문명), `#id_external_url`(바로 갈 주소), `#id_use_flag` → `#create-level-one-menu` |
| 중메뉴 추가 | 메뉴관리 | 대메뉴 행 클릭 → 두 번째 '추가' → `#level-two-menu-form`: `name`, `link_type`(0 카테고리, 1 URL, 2 상품리스트), `type`(0 패키지, 1 자유여행, 99 전체), `external_url`, `url`(영문명) → `#create-level-two-menu` |
| 메뉴 갱신 | 메뉴관리 | `#clear-cache-button` (메뉴 바로 갱신하기) |

필수정보 폼의 칸 이름: `title`, `site_name`, `description`, `favicon`, `logo`, `mobile_logo`, `seo_image`(썸네일), `customer_logo_flag`(풀배너 테마에서 로고 자동 최적화), `header_banner_image`, `header_banner_url`, `kakao_url`, `band_url`, `blog_url`, `facebook_url`, `instagram_url`, `youtube_url`, `naverpost_url`, `tiktok_url`, `navercafe_url`.

헤더 항목 키: `exhibition`(기획전), `event`(이벤트), `notice`(공지사항), `mypage`(마이메뉴), `customerservice`(고객센터), `kakao`(카카오톡채널, 기본 설정에 채널 주소가 있어야 켤 수 있음), `search`(검색).

화면 조작에서 겪은 것:

- 숨겨진 체크박스·라디오는 locator 클릭이 실패했다. 페이지 안에서 `element.click()`으로 누른다.
- 모달이 늦게 뜬다. 입력 전에 폼 안의 칸이 생길 때까지 기다린다(`waitSel`).
- 랜딩페이지를 연달아 넣을 때 추가 폼이 안 열린 적이 있다. 목록으로 실제 등록 여부를 본 뒤 없는 것만 다시 넣는다.
- 랜딩페이지 CSS는 `media.eoding.com/media/travelagent/{회사ID}/staticpage/{파일명}`으로 올라가 페이지에 연결된다.
- 랜딩페이지 수정은 목록에서 제목을 눌러 열고, 내용이 큰 페이지는 입력란이 늦게 채워지니 값이 들어올 때까지 기다린 뒤 고친다.

## 테마를 바꾸면 생기는 일 (확인한 한 건)

DIY형 계정에서 Theme38을 적용했더니 맨 위 헤드 배너 컴포넌트가 새 종류(풀 스크린배너9)와 새 typeId로 바뀌었고, 원래 헤드 배너에 전시 중이던 배너 4개는 새 컴포넌트에 넘어오지 않았다. 아래쪽 컴포넌트와 그 배너는 그대로 남았다. 다른 테마 조합에서도 같은지는 확인하지 않았다.

테마 미리보기는 `https://sample{템플릿번호}.basecamp.team`에서 본다.

## 구조만 확인한 것 (저장은 해 보지 않음)

- 상품 묶음 컴포넌트(linkType이 product인 것)에 상품을 넣는 방법. 조회 주소 `/display/banner/diy/sort_product/{typeId}/`만 확인했다.
- 카테고리형 중메뉴에 상품을 연결하는 방법. 메뉴상세(`/display/menu/{대메뉴id}/change/`)에 '소메뉴 추가'와 '상품연동' 버튼이 있다. 상품이 없는 카테고리 메뉴는 홈페이지에서 "조회(등록)된 정보가 없습니다"로 나온다.
- 컴포넌트를 배치에서 지웠을 때 그 안의 배너가 어떻게 되는지.
- 배너·랜딩페이지·메뉴·공지의 삭제.
- 섹션 제목 저장 요청(`POST /display/banner/{typeId}/sub_title`). 화면 조작으로만 저장했다.
- 상품 등록. 상품관리(`/tour/master_product/`)의 '상품 생성'(`#master_create`)과 기본정보 폼(`#1_master_product_default_frm`) 구조만 읽었다.
