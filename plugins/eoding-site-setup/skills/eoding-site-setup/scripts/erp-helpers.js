// 어딩 ERP(basecamp.team) 홈페이지 셋팅 헬퍼
//
// REPL에서 불러오기:
//   const code = await fs.readFile('<이 스킬 폴더>/scripts/erp-helpers.js', 'utf8');
//   const AF = Object.getPrototypeOf(async function () {}).constructor;
//   const erp = await new AF('fs', 'sleep', 'Buffer', code)(fs, sleep, Buffer);
//
// 모든 함수의 첫 인자 tab은 basecamp.team에 로그인된 탭(Playwright page)이다.
// [요청] 표시는 ERP 화면이 보내는 저장 요청을 같은 탭에서 그대로 보내는 함수,
// [화면] 표시는 실제 화면을 조작하는 함수, [읽기] 표시는 조회만 하는 함수다.
// 쓰기 함수는 { dryRun: true }를 주면 보낼 내용만 돌려주고 저장하지 않는다.

const ORIGIN = 'https://basecamp.team';

function assertErp(tab) {
  if (!tab || !String(tab.url()).startsWith(ORIGIN)) throw new Error('tab이 basecamp.team 화면이 아님: ' + (tab ? tab.url() : tab));
}
function winPath(p) {
  return /^[A-Za-z]:/.test(p) ? p.replace(/\//g, '\\') : p;
}
function mimeOf(name) {
  const ext = String(name).toLowerCase().split('.').pop();
  return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', svg: 'image/svg+xml' }[ext] || 'application/octet-stream';
}
function baseName(p) {
  return String(p).split(/[\\/]/).pop();
}
function ymd(d) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

// ---------- 공통 ----------

async function waitSel(tab, sel, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await tab.evaluate((s) => !!document.querySelector(s), sel)) return true;
    await sleep(300);
  }
  return false;
}

// 열려 있는 알림·모달의 글자. 저장 직후 결과 문구 확인용.
async function modalText(tab) {
  return await tab.evaluate(() => [...document.querySelectorAll('.modal.open')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join(' // '));
}

// 알림의 '확인' 누르기. 알림이 없으면 false.
async function confirmModal(tab, ms = 2500) {
  try {
    await tab.getByRole('link', { name: '확인' }).click({ timeout: ms });
    return true;
  } catch (e) {
    return false;
  }
}

// [읽기] 지금 로그인된 회사. 작업 전에 반드시 확인한다.
async function whoami(tab) {
  assertErp(tab);
  return await tab.evaluate(async () => {
    const r = await fetch('/management/account/detail/');
    const d = new DOMParser().parseFromString(await r.text(), 'text/html');
    const txt = (d.querySelector('.contents') || d.body).textContent.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
    const pick = (re) => ((txt.match(re) || [])[1] || '').trim() || null;
    const companyId = pick(/회사ID\s*(\d+)/);
    return {
      loggedIn: !!companyId,
      companyId,
      companyName: pick(/회사명\s*([^\n]+)/),
      site: pick(/웹사이트주소\s*([^\s]+)/),
      themeType: pick(/사용중인 테마\s*([^\n]+)/),
      siteTitle: pick(/타이틀\s*([^\n]+)/),
      siteName: pick(/사이트명\s*([^\n]+)/),
    };
  });
}

// [읽기] 주소의 폼 구조(칸 이름·종류·필수·현재값·선택지). 새 화면을 다루기 전에 먼저 읽는다.
async function dumpForm(tab, path) {
  assertErp(tab);
  return await tab.evaluate(async (path) => {
    const r = await fetch(path, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    const d = new DOMParser().parseFromString(await r.text(), 'text/html');
    const f = [...d.querySelectorAll('form')].sort((a, b) => b.elements.length - a.elements.length)[0];
    if (!f) return { status: r.status, form: null };
    return {
      status: r.status,
      id: f.id || null,
      action: f.getAttribute('action'),
      enctype: f.enctype,
      fields: [...f.elements]
        .filter((e) => e.name && e.name !== 'csrfmiddlewaretoken')
        .map((e) => ({
          name: e.name,
          type: e.type,
          required: !!e.required,
          value: e.type === 'password' ? '[hidden]' : e.type === 'checkbox' || e.type === 'radio' ? (e.checked ? 'ON:' : 'off:') + e.value : e.value,
          options: e.tagName === 'SELECT' ? [...e.options].map((o) => o.value + '=' + o.textContent.trim()) : undefined,
          label: (d.querySelector(`label[for="${e.id}"]`)?.textContent || '').trim().replace(/\s+/g, ' '),
        })),
    };
  }, path);
}

// ---------- 테마 ----------

// [읽기] 테마 목록과 사용중 테마. themeId는 웹사이트 설정 주소(/management/layout/settings/detail/{themeId}/)에 쓴다.
async function listThemes(tab) {
  assertErp(tab);
  return await tab.evaluate(async () => {
    const d = new DOMParser().parseFromString(await (await fetch('/management/layout/settings/')).text(), 'text/html');
    const items = [...d.querySelectorAll('.template-item')].map((t) => ({
      templateId: t.querySelector('[data-template-id]')?.dataset.templateId || null,
      title: (t.querySelector('.template-title')?.textContent || '').trim().replace(/\s+/g, ' '),
      selected: t.classList.contains('selected'),
      themeId: t.querySelector('[data-theme-id]')?.dataset.themeId || null,
      designPlus: !!t.querySelector('img[src*=designplus]'),
      sample: null,
    }));
    for (const it of items) if (it.templateId) it.sample = `https://sample${it.templateId}.basecamp.team`;
    return items;
  });
}

// ---------- 메인화면 구성(컴포넌트 배치) ----------

// [읽기] 디자인 편집기의 현재 배치(placed)와 추가할 수 있는 컴포넌트(available).
// placed[].id는 배치 id, itemId는 컴포넌트 종류 번호다.
async function listLayout(tab) {
  assertErp(tab);
  return await tab.evaluate(async () => {
    const d = new DOMParser().parseFromString(await (await fetch('/management/diy_banner/manage/')).text(), 'text/html');
    return {
      group: d.querySelector('#diy_group')?.value || '1',
      placed: [...d.querySelectorAll('.banner-management-wrapper .item[data-id]')].map((e, i) => ({ order: i + 1, id: e.dataset.id, itemId: e.dataset.itemId, label: (e.querySelector('.dm-item-label')?.textContent || '').trim() })),
      available: [...d.querySelectorAll('.diy-element_wrapper .item')].map((e) => ({ itemId: e.dataset.itemId, label: e.textContent.trim().replace(/\s+/g, ' ') })),
    };
  });
}

// [요청] 배치 저장. body = { delete_list: [배치id], create_list: [{ item_id, sort }], update_list: [{ id, sort }] }
// 맨 위 헤드(풀스크린) 배너는 목록에 넣지 않아도 첫 자리에 남는다. 저장 후 listLayout으로 다시 읽어 확인한다.
async function saveLayout(tab, body, opts = {}) {
  assertErp(tab);
  const clean = {
    delete_list: (body.delete_list || []).map(String),
    create_list: (body.create_list || []).map((x) => ({ item_id: String(x.item_id), sort: Number(x.sort) })),
    update_list: (body.update_list || []).map((x) => ({ id: String(x.id), sort: Number(x.sort) })),
  };
  const group = opts.group || 1;
  if (opts.dryRun) return { dryRun: true, url: `/management/diy_banner/manage/?group=${group}`, body: clean };
  return await tab.evaluate(
    async ({ clean, group }) => {
      const csrf = document.querySelector('input[name=csrfmiddlewaretoken]')?.value || (document.cookie.match(/csrftoken=([^;]+)/) || [])[1];
      const r = await fetch(`/management/diy_banner/manage/?group=${group}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf, 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify(clean) });
      return { status: r.status, ok: r.status === 200, body: (await r.text()).slice(0, 300) };
    },
    { clean, group },
  );
}

// ---------- 메인화면 배너 ----------

// [읽기] 메인화면관리의 컴포넌트 목록. typeId는 배너를 넣을 때 쓰는 번호(배치 id와 다르다).
// kind: 'banner'(이미지 배너) / 'title'(섹션 제목) / 'diy-banner'(상품 묶음), linkType: url·product·board
async function listComponents(tab) {
  assertErp(tab);
  return await tab.evaluate(async () => {
    const d = new DOMParser().parseFromString(await (await fetch('/display/banner/')).text(), 'text/html');
    return [...d.querySelectorAll('.banner_click')].map((e, i) => ({
      order: i + 1,
      typeId: e.dataset.id,
      kind: e.dataset.type || 'banner',
      itemId: e.getAttribute('banner_id') || e.getAttribute('banner-item-id') || null,
      linkType: e.dataset.linkType || null,
      label: (e.querySelector('.banner_description')?.textContent || e.textContent || '').trim().replace(/\s+/g, ' '),
    }));
  });
}

// [읽기] 컴포넌트의 배너 추가 폼: 권장 크기 문구와 입력 칸 이름.
async function bannerInfo(tab, typeId) {
  assertErp(tab);
  return await tab.evaluate(async (typeId) => {
    const r = await fetch(`/display/banner/add/${typeId}/`);
    const d = new DOMParser().parseFromString(await r.text(), 'text/html');
    const f = [...d.querySelectorAll('form')].sort((a, b) => b.elements.length - a.elements.length)[0];
    const size = (d.querySelector('.banner-recommended-size')?.textContent || '').trim().replace(/\s+/g, ' ');
    return {
      status: r.status,
      typeId: String(typeId),
      itemId: f?.querySelector('[name="type"]')?.value || null,
      size: size || null,
      fields: f ? [...f.elements].filter((e) => e.name && e.name !== 'csrfmiddlewaretoken').map((e) => ({ name: e.name, type: e.type, label: (d.querySelector(`label[for="${e.id}"]`)?.textContent || '').trim().replace(/\s+/g, ' ') })) : [],
    };
  }, typeId);
}

// [요청] 이미지 등록. PC 파일은 필수, 모바일 파일은 없으면 null. 돌려받은 id를 addBanner의 image_id로 쓴다.
// 서버가 파일명을 바꿀 수 있으니 주소는 돌려받은 src를 쓴다.
async function uploadImage(tab, pcPath, moPath, alt, opts = {}) {
  assertErp(tab);
  const pcName = baseName(pcPath);
  const moName = moPath ? baseName(moPath) : null;
  if (opts.dryRun) return { dryRun: true, url: '/contents/image/create_modal/?managed_flag=false', pcName, moName, alt };
  const pc = (await fs.readFile(pcPath)).toString('base64');
  const mo = moPath ? (await fs.readFile(moPath)).toString('base64') : null;
  return await tab.evaluate(
    async ({ pc, mo, pcName, moName, alt, pcMime, moMime }) => {
      const toFile = (b64, name, type) => {
        const bin = atob(b64);
        const u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        return new File([u], name, { type });
      };
      const fd = new FormData();
      fd.append('pc-image', toFile(pc, pcName, pcMime));
      if (mo) fd.append('mobile-image', toFile(mo, moName, moMime));
      else fd.append('mobile-image', 'null');
      fd.append('alt', alt || '');
      const csrf = document.querySelector('input[name=csrfmiddlewaretoken]')?.value || (document.cookie.match(/csrftoken=([^;]+)/) || [])[1];
      const r = await fetch('/contents/image/create_modal/?managed_flag=false', { method: 'POST', headers: { 'X-CSRFToken': csrf, 'X-Requested-With': 'XMLHttpRequest' }, body: fd });
      const t = await r.text();
      let j;
      try {
        j = JSON.parse(t);
      } catch (e) {
        j = { raw: t.slice(0, 300) };
      }
      return { status: r.status, ok: r.status === 201, ...j };
    },
    { pc, mo, pcName, moName, alt, pcMime: mimeOf(pcName), moMime: moName ? mimeOf(moName) : null },
  );
}

// [요청] 배너 등록. data 예: { image_id, banner_title(관리명칭, 필수), title, description, url, tab_title, new_window: true }
// 폼에 없는 칸 이름을 주면 저장하지 않고 오류를 낸다(tab_title은 풀스크린 배너에만 있다).
// 등록만으로는 홈페이지에 나오지 않는다. setDisplay로 전시 등록을 해야 한다.
async function addBanner(tab, typeId, data, opts = {}) {
  assertErp(tab);
  if (!data || !data.banner_title) throw new Error('banner_title(관리명칭)이 필요함');
  const today = new Date();
  const end = new Date(today.getFullYear() + 3, 11, 31);
  const defaults = { start_time: ymd(today), end_time: ymd(end) };
  return await tab.evaluate(
    async ({ typeId, data, defaults, dryRun }) => {
      const page = await (await fetch(`/display/banner/add/${typeId}/`)).text();
      const d = new DOMParser().parseFromString(page, 'text/html');
      const f = [...d.querySelectorAll('form')].sort((a, b) => b.elements.length - a.elements.length)[0];
      if (!f || !f.querySelector('[name="type_id"]')) return { ok: false, error: '배너 추가 폼을 찾지 못함', typeId };
      const names = [...f.elements].map((e) => e.name).filter((n) => n && n !== 'csrfmiddlewaretoken');
      const unknown = Object.keys(data).filter((k) => !names.includes(k));
      if (unknown.length) return { ok: false, error: '이 컴포넌트 폼에 없는 칸: ' + unknown.join(', '), allowed: names };
      const csrf = f.querySelector('input[name=csrfmiddlewaretoken]')?.value || document.querySelector('input[name=csrfmiddlewaretoken]')?.value;
      const fields = { csrfmiddlewaretoken: csrf, type: f.querySelector('[name="type"]').value, id: '', type_id: String(typeId), image_id: '', use_flag: '1', type_title: '', banner_title: '', title: '', description: '', url: '', created_user: '', ...defaults };
      for (const [k, v] of Object.entries(data)) {
        if (k === 'new_window') {
          if (v) fields.new_window = f.querySelector('[name="new_window"]')?.value || '1';
        } else fields[k] = String(v);
      }
      if (dryRun) {
        const show = { ...fields };
        delete show.csrfmiddlewaretoken;
        return { dryRun: true, url: `/display/banner/add/${typeId}/`, fields: show };
      }
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) fd.append(k, v);
      const r = await fetch(`/display/banner/add/${typeId}/`, { method: 'POST', headers: { 'X-CSRFToken': csrf, 'X-Requested-With': 'XMLHttpRequest' }, body: fd });
      const t = await r.text();
      const bannerId = (t.match(/\/change\/\d+\/(\d+)\//) || [])[1] || null;
      return { status: r.status, ok: r.status === 201 && !!bannerId, bannerId, body: t.length < 600 ? t : (new DOMParser().parseFromString(t, 'text/html').querySelector('.errorlist, .error, .invalid')?.textContent || '').trim() + ' (len ' + t.length + ')' };
    },
    { typeId, data, defaults, dryRun: !!opts.dryRun },
  );
}

// [읽기] 컴포넌트에 지금 전시 중인 배너(순서대로).
async function listDisplay(tab, typeId) {
  assertErp(tab);
  return await tab.evaluate(async (typeId) => {
    const r = await fetch(`/display/banner/diy/management/${typeId}/`, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    const d = new DOMParser().parseFromString(await r.text(), 'text/html');
    return [...d.querySelectorAll('#display_banner tbody tr')]
      .map((tr) => ({ id: tr.getAttribute('data-id') || tr.id || null, name: (tr.cells[0]?.textContent || '').trim(), use: (tr.cells[1]?.textContent || '').trim() }))
      .filter((x) => x.id);
  }, typeId);
}

// [요청] 전시 등록. ids는 화면에 나올 순서 그대로의 배너 id 전체 목록이다.
// 기존 전시분을 남기려면 listDisplay로 읽어서 함께 넣는다. 저장 후 listDisplay로 다시 확인한다.
async function setDisplay(tab, typeId, ids, opts = {}) {
  assertErp(tab);
  const body = ids.map((id, i) => ({ id: String(id), sort: String(i + 1) }));
  if (opts.dryRun) return { dryRun: true, url: `/display/banner/management/${typeId}/update/`, body };
  return await tab.evaluate(
    async ({ typeId, body }) => {
      const csrf = document.querySelector('input[name=csrfmiddlewaretoken]')?.value || (document.cookie.match(/csrftoken=([^;]+)/) || [])[1];
      const r = await fetch(`/display/banner/management/${typeId}/update/`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf, 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify(body) });
      return { status: r.status, ok: r.status === 201, body: (await r.text()).slice(0, 200) };
    },
    { typeId, body },
  );
}

// [화면] 섹션 제목 저장. typeId는 listComponents에서 kind가 'title'인 줄의 typeId.
async function setSectionTitle(tab, typeId, title) {
  assertErp(tab);
  await tab.goto(ORIGIN + '/display/banner/');
  await tab.locator(`.banner_title.banner_click[data-id="${typeId}"]`).click();
  if (!(await waitSel(tab, '#save_banner_title_form #id_temp_title', 6000))) return { ok: false, error: '제목 폼이 열리지 않음' };
  await tab.locator('#id_temp_title').fill(title);
  await tab.locator('#save_banner_title').click();
  await sleep(800);
  const alert = await modalText(tab);
  await confirmModal(tab, 1500);
  return { ok: true, alert };
}

// [화면] 메인화면 바로 갱신하기. 배너·배치를 바꾼 뒤 눌러야 홈페이지에 반영된다.
async function clearMainCache(tab) {
  assertErp(tab);
  await tab.goto(ORIGIN + '/display/banner/');
  await tab.locator('#clear-cache-button').click();
  await sleep(1200);
  return { ok: true };
}

// ---------- 랜딩페이지(html) ----------

// [읽기] 등록된 랜딩페이지. 홈페이지 주소는 /static-page/{id}.
async function listStaticPages(tab) {
  assertErp(tab);
  await tab.goto(ORIGIN + '/display/staticpage/');
  await waitSel(tab, '#list_table tbody tr[id]', 6000);
  return await tab.evaluate(() =>
    [...document.querySelectorAll('#list_table tbody tr')]
      .filter((tr) => tr.id)
      .map((tr) => ({ id: tr.id, title: (tr.cells[0]?.textContent || '').trim(), url: (tr.cells[1]?.textContent || '').trim(), updated: (tr.cells[2]?.textContent || '').trim() })),
  );
}

// [화면] 랜딩페이지 추가. 제목 40자, 설명 80자 이내. CSS 파일은 필수다.
// 저장 후 폼이 안 열렸다는 결과가 나오면 listStaticPages로 실제 등록 여부부터 확인하고, 없을 때만 다시 넣는다.
async function addStaticPage(tab, { title, description, html, cssPath }) {
  assertErp(tab);
  if (!title || title.length > 40) throw new Error('제목은 1~40자');
  if (description && description.length > 80) throw new Error('설명은 80자 이내');
  if (!cssPath) throw new Error('cssPath(CSS 파일)가 필요함');
  await tab.goto(ORIGIN + '/display/staticpage/');
  await tab.locator('#add').click();
  if (!(await waitSel(tab, '#id_title'))) return { ok: false, error: '추가 폼이 열리지 않음' };
  await tab.locator('#id_title').fill(title);
  await tab.locator('#id_description').fill(description || '');
  await tab.locator('#id_html_text').fill(html);
  await tab.locator('input[name="css_file"]').setInputFiles(winPath(cssPath));
  await tab.locator('#save').click();
  await sleep(1500);
  const alert = await modalText(tab);
  await confirmModal(tab);
  return { ok: true, alert };
}

// ---------- 메뉴 ----------

// [읽기] 대메뉴 목록.
async function listTopMenus(tab) {
  assertErp(tab);
  return await tab.evaluate(async () => {
    const d = new DOMParser().parseFromString(await (await fetch('/display/menu/')).text(), 'text/html');
    const t = d.querySelector('#level-one-menu-container table') || d.querySelectorAll('table')[0];
    return [...t.querySelectorAll('tbody tr')]
      .filter((tr) => tr.dataset.id)
      .map((tr) => ({ id: tr.dataset.id, order: (tr.cells[0]?.textContent || '').trim(), name: (tr.cells[1]?.textContent || '').trim(), use: (tr.cells[3]?.textContent || '').trim() }));
  });
}

// [화면] 대메뉴 추가. slug는 영문명(SEO), url을 주면 그 주소로 바로 이동하는 메뉴가 된다(예: '/static-page/123').
async function addTopMenu(tab, { name, slug, url }) {
  assertErp(tab);
  await tab.goto(ORIGIN + '/display/menu/');
  await tab.locator('#level1-menu-add').click();
  if (!(await waitSel(tab, '.modal.open #level-one-menu-form #id_name'))) return { ok: false, error: '대메뉴 폼이 열리지 않음' };
  const f = tab.locator('.modal.open #level-one-menu-form');
  await f.locator('#id_name').fill(name);
  await f.locator('#id_url').fill(slug);
  if (url) await f.locator('#id_external_url').fill(url);
  const sent = await tab.evaluate(() => [...document.querySelector('.modal.open #level-one-menu-form').elements].filter((e) => e.name && e.name !== 'csrfmiddlewaretoken').map((e) => e.name + '=' + e.value).join('&'));
  await tab.locator('.modal.open #create-level-one-menu').click();
  await sleep(1200);
  const alert = await modalText(tab);
  await confirmModal(tab, 2000);
  return { ok: true, sent, alert };
}

// [화면] 대메뉴 사용여부 바꾸기. 지우지 않고 숨길 때 use=false.
async function setTopMenuUse(tab, menuId, use) {
  assertErp(tab);
  await tab.goto(ORIGIN + '/display/menu/');
  await tab.locator(`tr[data-id="${menuId}"] button`).first().click();
  if (!(await waitSel(tab, '.modal.open #level-one-menu-form #id_use_flag'))) return { ok: false, error: '대메뉴 폼이 열리지 않음' };
  await tab.evaluate((v) => {
    const s = document.querySelector('.modal.open #id_use_flag');
    s.value = v;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  }, use ? 'True' : 'False');
  const sent = await tab.evaluate(() => [...document.querySelector('.modal.open #level-one-menu-form').elements].filter((e) => e.name && e.name !== 'csrfmiddlewaretoken').map((e) => e.name + '=' + e.value).join('&'));
  await tab.locator('.modal.open #create-level-one-menu').click();
  await confirmModal(tab, 1500);
  return { ok: true, sent };
}

// [읽기] 대메뉴 하나의 중메뉴 목록(화면에서 대메뉴를 눌러서 읽는다).
async function listSubMenus(tab, parentId) {
  assertErp(tab);
  await tab.goto(ORIGIN + '/display/menu/');
  await tab.locator(`tr[data-id="${parentId}"] td`).nth(1).click();
  await sleep(1200);
  return await tab.evaluate(() =>
    [...document.querySelectorAll('#level-two-menu-container table tbody tr')]
      .filter((tr) => tr.dataset.id)
      .map((tr) => ({ id: tr.dataset.id, cells: [...tr.cells].map((td) => td.textContent.trim()) })),
  );
}

// [화면] 중메뉴 추가. linkType: 0=카테고리, 1=URL, 2=상품리스트. URL이면 url을 준다.
async function addSubMenu(tab, parentId, { name, slug, linkType = 0, url }) {
  assertErp(tab);
  await tab.goto(ORIGIN + '/display/menu/');
  await tab.locator(`tr[data-id="${parentId}"] td`).nth(1).click();
  await sleep(700);
  await tab.getByRole('button', { name: '추가' }).nth(1).click();
  if (!(await waitSel(tab, '.modal.open #level-two-menu-form #id_name'))) return { ok: false, error: '중메뉴 폼이 열리지 않음' };
  await tab.locator('.modal.open #level-two-menu-form #id_name').fill(name);
  const setVal = async (sel, v) =>
    tab.evaluate(
      ({ sel, v }) => {
        const i = document.querySelector(sel);
        i.value = v;
        i.dispatchEvent(new Event('input', { bubbles: true }));
        i.dispatchEvent(new Event('change', { bubbles: true }));
      },
      { sel, v },
    );
  await setVal('.modal.open #id_link_type', String(linkType));
  await sleep(300);
  if (Number(linkType) === 1) await setVal('.modal.open #id_external_url', url || '');
  await setVal('.modal.open #level-two-menu-form #id_url', slug);
  const sent = await tab.evaluate(() => [...document.querySelector('.modal.open #level-two-menu-form').elements].filter((e) => e.name && e.name !== 'csrfmiddlewaretoken').map((e) => e.name + '=' + e.value).join('&'));
  await tab.locator('.modal.open #create-level-two-menu').click();
  await sleep(1000);
  const alert = await modalText(tab);
  await confirmModal(tab, 1500);
  return { ok: true, sent, alert };
}

// [화면] 메뉴 바로 갱신하기. 메뉴를 바꾼 뒤 눌러야 홈페이지에 반영된다.
async function refreshMenu(tab) {
  assertErp(tab);
  await tab.goto(ORIGIN + '/display/menu/');
  await tab.locator('#clear-cache-button').click();
  await sleep(1500);
  const alert = await modalText(tab);
  await confirmModal(tab, 1500);
  return { ok: true, alert };
}

// ---------- 공지사항 ----------

// [요청] 공지사항 등록. content는 본문 HTML. 홈페이지 주소는 /support/notice/{id}.
// opts: rank(0 낮음, 1 보통, 2 긴급), category(폼의 선택지 값), fixed(상단 고정), dryRun
async function addNotice(tab, { title, content }, opts = {}) {
  assertErp(tab);
  if (!title || !content) throw new Error('title과 content가 필요함');
  const fields = { rank: String(opts.rank ?? 1), category: String(opts.category ?? 1), fixed_flag: opts.fixed ? 'True' : 'False', is_display: 'True', use_flag: 'True', created_user: '', created_time: '', title, content };
  if (opts.dryRun) return { dryRun: true, url: '/display/notice/add/', fields };
  return await tab.evaluate(async (fields) => {
    const d = new DOMParser().parseFromString(await (await fetch('/display/notice/add/')).text(), 'text/html');
    const csrf = d.querySelector('#notice-form input[name=csrfmiddlewaretoken]')?.value;
    if (!csrf) return { ok: false, error: '공지 등록 폼을 찾지 못함' };
    const fd = new FormData();
    fd.append('csrfmiddlewaretoken', csrf);
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    const r = await fetch('/display/notice/add/', { method: 'POST', headers: { 'X-CSRFToken': csrf, 'X-Requested-With': 'XMLHttpRequest' }, body: fd });
    const t = await r.text();
    const noticeId = (r.url.match(/\/display\/notice\/(\d+)\/change\//) || [])[1] || null;
    return { status: r.status, ok: r.status === 200 && !!noticeId, noticeId, url: r.url, error: noticeId ? null : (new DOMParser().parseFromString(t, 'text/html').querySelector('.errorlist')?.textContent || '').trim() || null };
  }, fields);
}

// ---------- 기본 설정 ----------

// [화면] 홈페이지 필수정보. fields는 칸 이름 기준(title, site_name, description, kakao_url ...),
// files는 { favicon, logo, mobile_logo, seo_image } 중 바꿀 것만 파일 경로로 준다.
// autoLogo=true면 '풀배너 테마에서 로고 자동 최적화'를 켠다.
async function saveSiteInfo(tab, { fields = {}, files = {}, autoLogo } = {}) {
  assertErp(tab);
  await tab.goto(ORIGIN + '/management/account/detail/');
  await tab.locator('#update_homepage_required_info').click();
  if (!(await waitSel(tab, '#homepage-required-info-form #id_title'))) return { ok: false, error: '필수정보 폼이 열리지 않음' };
  const f = tab.locator('#homepage-required-info-form');
  for (const [k, v] of Object.entries(fields)) await f.locator(`[name="${k}"]`).fill(String(v));
  for (const [k, p] of Object.entries(files)) await f.locator(`input[name="${k}"]`).setInputFiles(winPath(p));
  if (autoLogo !== undefined) {
    await tab.evaluate((on) => {
      const c = document.querySelector('#homepage-required-info-form input[name=customer_logo_flag]');
      if (c.checked !== on) c.click();
    }, !!autoLogo);
  }
  const sent = await tab.evaluate(() => [...document.querySelectorAll('#homepage-required-info-form input')].filter((e) => e.name && e.type !== 'hidden').map((e) => e.name + '=' + (e.type === 'file' ? e.files[0]?.name || '' : e.type === 'checkbox' ? e.checked : e.value)).join(' | '));
  await tab.locator('.modal.open #save').click();
  await sleep(2000);
  const alert = await modalText(tab);
  await confirmModal(tab, 3000);
  return { ok: /정상적으로 처리/.test(alert), sent, alert: alert.slice(-80) };
}

// [화면] 고객센터 정보. fields 예: { customer_service_phone_number, customer_service_info_title1, customer_service_info_content1 ... }
async function saveCsInfo(tab, fields) {
  assertErp(tab);
  await tab.goto(ORIGIN + '/management/account/detail/');
  await tab.locator('#update_custom_info').click();
  if (!(await waitSel(tab, '#cscenter-info-form #id_customer_service_email'))) return { ok: false, error: '고객센터 폼이 열리지 않음' };
  const f = tab.locator('#cscenter-info-form');
  for (const [k, v] of Object.entries(fields)) await f.locator(`[name="${k}"]`).fill(String(v));
  await tab.locator('.modal.open #save').click();
  await sleep(1500);
  const alert = await modalText(tab);
  await confirmModal(tab, 3000);
  return { ok: /정상적으로 처리/.test(alert), alert: alert.slice(-80) };
}

// [화면] 웹사이트 설정: 상단 헤더 항목 켜고 끄기와 색상.
// toggles 예: { exhibition: false, event: false, search: false } (키: exhibition, event, notice, mypage, customerservice, kakao, search)
// color는 색상 선택지의 value. themeId는 listThemes에서 selected인 줄의 themeId.
async function setHeader(tab, themeId, { toggles = {}, color } = {}) {
  assertErp(tab);
  const url = `${ORIGIN}/management/layout/settings/detail/${themeId}/`;
  await tab.goto(url);
  const before = await tab.evaluate(
    ({ toggles, color }) => {
      for (const [k, on] of Object.entries(toggles)) {
        const c = document.querySelector(`input.header_menu_toggle[data-menu-key="${k}"]`);
        if (c && !c.disabled && c.checked !== on) c.click();
      }
      if (color !== undefined && color !== null) document.querySelector(`input[name="color"][value="${color}"]`)?.click();
      return { toggles: [...document.querySelectorAll('input.header_menu_toggle')].map((c) => c.dataset.menuKey + ':' + c.checked), color: document.querySelector('input[name=color]:checked')?.value };
    },
    { toggles, color },
  );
  await sleep(1000);
  await tab.getByRole('button', { name: '적용하기' }).click();
  const alert = await modalText(tab);
  await confirmModal(tab, 3000);
  await tab.goto(url);
  const after = await tab.evaluate(() => ({ toggles: [...document.querySelectorAll('input.header_menu_toggle')].map((c) => c.dataset.menuKey + ':' + c.checked), color: document.querySelector('input[name=color]:checked')?.value }));
  return { ok: JSON.stringify(before) === JSON.stringify(after), alert, after };
}

// ---------- 이미지 가공 ----------

// 이미지를 w×h로 꽉 채워 자른다(가운데 기준). canvasTab은 아무 탭이나 된다(about:blank 권장).
// opts: fx·fy(자를 중심 0~1), dim(전체 어둡게 0~1), topGrad(위쪽 그라데이션 0~1), png, q(JPEG 품질)
async function coverImage(canvasTab, srcPath, outPath, w, h, opts = {}) {
  const b64 = (await fs.readFile(srcPath)).toString('base64');
  const mime = mimeOf(srcPath);
  const d = await canvasTab.evaluate(
    async ({ b64, mime, w, h, opts }) => {
      const img = new Image();
      img.src = `data:${mime};base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      const s = Math.max(w / img.width, h / img.height);
      const dw = img.width * s;
      const dh = img.height * s;
      x.drawImage(img, (w - dw) * (opts.fx ?? 0.5), (h - dh) * (opts.fy ?? 0.5), dw, dh);
      if (opts.dim) {
        x.fillStyle = `rgba(0,0,0,${opts.dim})`;
        x.fillRect(0, 0, w, h);
      }
      if (opts.topGrad) {
        const g = x.createLinearGradient(0, 0, 0, h * 0.35);
        g.addColorStop(0, `rgba(0,0,0,${opts.topGrad})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, w, h * 0.35);
      }
      return c.toDataURL(opts.png ? 'image/png' : 'image/jpeg', opts.q ?? 0.9);
    },
    { b64, mime, w, h, opts },
  );
  const buf = Buffer.from(d.split(',')[1], 'base64');
  await fs.writeFile(outPath, buf);
  return { path: outPath, bytes: buf.length, width: w, height: h };
}

// ---------- 백업 ----------

// [읽기] 바꾸기 전 상태를 dir에 저장한다. 테마·메뉴·메인화면을 건드리기 전에 먼저 실행한다.
async function backup(tab, dir) {
  assertErp(tab);
  const who = await whoami(tab);
  const sep = dir.includes('\\') ? '\\' : '/';
  const base = dir.replace(/[\\/]+$/, '') + sep;
  await fs.mkdir(base, { recursive: true });
  const pages = await tab.evaluate(async () => {
    const out = {};
    for (const [name, u] of [['account_detail', '/management/account/detail/'], ['display_banner', '/display/banner/'], ['diy_manage', '/management/diy_banner/manage/'], ['menu', '/display/menu/'], ['theme_list', '/management/layout/settings/']]) {
      const r = await fetch(u);
      out[name] = { status: r.status, html: await r.text() };
    }
    return out;
  });
  const saved = [];
  for (const [name, v] of Object.entries(pages)) {
    await fs.writeFile(`${base}backup_${name}.html`, v.html, 'utf8');
    saved.push(`backup_${name}.html (${v.status}, ${v.html.length})`);
  }
  const comps = await listComponents(tab);
  const layout = await listLayout(tab);
  const themes = (await listThemes(tab)).filter((t) => t.selected);
  const topMenus = await listTopMenus(tab);
  const banners = [];
  for (const c of comps.filter((x) => x.kind === 'banner' && x.itemId)) {
    const shown = await listDisplay(tab, c.typeId);
    const detail = await tab.evaluate(
      async ({ typeId, ids }) => {
        const out = [];
        for (const id of ids) {
          const h = await (await fetch(`/display/banner/diy/change/${typeId}/${id}/`)).text();
          const d = new DOMParser().parseFromString(h, 'text/html');
          const f = [...d.querySelectorAll('form')].sort((a, b) => b.elements.length - a.elements.length)[0];
          const fields = {};
          if (f) [...f.elements].forEach((e) => { if (e.name && e.name !== 'csrfmiddlewaretoken') fields[e.name] = e.type === 'checkbox' ? e.checked : e.value; });
          out.push({ id, fields, imgs: f ? [...f.querySelectorAll('img')].map((i) => i.getAttribute('src')) : [] });
        }
        return out;
      },
      { typeId: c.typeId, ids: shown.map((s) => s.id) },
    );
    banners.push({ component: c, displayed: shown, detail });
  }
  await fs.writeFile(`${base}backup_state.json`, JSON.stringify({ takenAt: new Date().toISOString(), who, themes, layout: layout.placed, components: comps, topMenus, banners }, null, 1), 'utf8');
  saved.push('backup_state.json');
  if (who.site) {
    try {
      const r = await fetch('https://' + who.site + '/');
      const t = await r.text();
      await fs.writeFile(`${base}backup_front_home.html`, t, 'utf8');
      saved.push(`backup_front_home.html (${r.status}, ${t.length})`);
    } catch (e) {
      saved.push('backup_front_home.html 실패: ' + e.message);
    }
  }
  return { who, dir: base, saved, components: comps.length, displayedBanners: banners.reduce((n, b) => n + b.displayed.length, 0) };
}

return {
  waitSel, modalText, confirmModal, whoami, dumpForm,
  listThemes,
  listLayout, saveLayout,
  listComponents, bannerInfo, uploadImage, addBanner, listDisplay, setDisplay, setSectionTitle, clearMainCache,
  listStaticPages, addStaticPage, addNotice,
  listTopMenus, addTopMenu, setTopMenuUse, listSubMenus, addSubMenu, refreshMenu,
  saveSiteInfo, saveCsInfo, setHeader,
  coverImage, backup,
};
