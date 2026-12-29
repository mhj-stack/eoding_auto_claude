/** Pure checks that source photos and descriptions are not silently dropped. No browser or ERP access. */
import { referenceBlocks, withTrailingImages } from './reference-blocks.mjs';

const fail = message => { throw new Error(message); };
const OMITTABLE = /^(?:photos|gallery|detail|sections|point|layout|guide|photo:[a-z0-9-]{1,40})$/;
const UNRELATED = /후기|리뷰|추천\s*상품|함께\s*본|다른\s*고객|연관\s*상품/;
const squash = value => String(value ?? '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[^0-9A-Za-z가-힣]/g, '').toLowerCase();

export function validateOmissions(input) {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 60) fail('omissions는 60개 이하의 배열이어야 합니다.');
  const items = input.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).sort().join(',') !== 'item,reason') fail(`omissions[${index}]는 {item, reason}만 받습니다.`);
    if (typeof entry.item !== 'string' || !OMITTABLE.test(entry.item)) fail(`omissions[${index}].item은 photos/gallery/detail/sections/point/layout/guide/photo:<콘텐츠 key> 중 하나입니다.`);
    if (typeof entry.reason !== 'string' || entry.reason.trim().length < 5 || entry.reason.length > 300) fail(`omissions[${index}].reason에 원문에서 확인한 이유를 5~300자로 적으세요.`);
    return { item: entry.item, reason: entry.reason.trim() };
  });
  if (new Set(items.map(entry => entry.item)).size !== items.length) fail('omissions.item이 중복됩니다.');
  return items;
}

/** Photos that belong to the product page itself: not icons, reviews, or thumbnails linking to other pages. */
export function photoCandidates(source) {
  const all = [...(Array.isArray(source?.evidence?.images) ? source.evidence.images : []), ...(source?.supplements ?? []).flatMap(item => item.images ?? [])];
  const seen = new Set();
  return all.filter(image => {
    if (typeof image?.url !== 'string' || seen.has(image.url) || image.linked) return false;
    if (image.width && image.height && (image.width < 300 || image.height < 200)) return false;
    if (/\/(?:logos?|icons?)\//i.test(image.url) || UNRELATED.test(image.section ?? '')) return false;
    seen.add(image.url); return true;
  });
}

const label = image => (image.alt || image.section || image.url).slice(0, 60);
/** `requested` holds every photo address already tried, so duplicates and unreadable photos never block forever. */
function photoQuestion(source, images, omitted, requested) {
  const candidates = photoCandidates(source), needed = Math.min(candidates.length, 10);
  if (omitted.has('photos')) return [];
  if (source?.evidence?.status === 'unreadable' && !candidates.length && images.length < 3) return [{ field: 'images', message: '자동 수집이 안 된 페이지인데 원문 사진 목록이 없습니다. 브라우저로 연 상품 화면을 끝까지 내리고 사진 슬라이드를 넘겨(빈 data:image는 아직 안 뜬 사진) 실제 사진 주소를 product_import_source_supplement의 images에 넣으세요. 정말 사진이 없으면 omissions에 photos와 이유를 적으세요.' }];
  if (images.length >= needed) return [];
  const tried = new Set([...requested, ...images.map(image => image.sourceUrl)]), remaining = candidates.filter(image => !tried.has(image.url));
  if (images.length && !remaining.length) return [];
  const missing = [...new Set(remaining.map(label))].slice(0, 12);
  return [{ field: 'images', message: `원문에 사진이 ${candidates.length}장 있는데 ${images.length}장만 모았습니다. product_import_images로 ${needed}장 이상 모으세요(대표·호텔·관광지·선택관광을 고르게). 아직 모으지 않은 사진: ${missing.join(' / ')}` }];
}

export const SECTION_TARGETS = Object.freeze(['상세설명', '혜택', '관광/식사 콘텐츠', '포함/불포함', '참고사항', '가이드', '옵션', '제외']);
export function validateSourceSections(input) {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 60) fail('sourceSections는 60개 이하의 배열이어야 합니다.');
  return input.map((entry, index) => {
    const where = `sourceSections[${index}]`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).some(key => !['title', 'target', 'reason'].includes(key))) fail(`${where}는 {title, target, reason?}만 받습니다.`);
    if (typeof entry.title !== 'string' || !entry.title.trim() || entry.title.length > 200) fail(`${where}.title에 원문 섹션 제목을 1~200자로 적으세요.`);
    if (!SECTION_TARGETS.includes(entry.target)) fail(`${where}.target은 ${SECTION_TARGETS.join(', ')} 중 하나입니다.`);
    if (entry.reason !== undefined && typeof entry.reason !== 'string') fail(`${where}.reason은 문자열입니다.`);
    if (entry.target === '제외' && (entry.reason ?? '').trim().length < 5) fail(`${where}(${entry.title.trim()})을 제외하는 이유를 5자 이상 적으세요(예: 원문 회사 전용 쿠폰).`);
    return { title: entry.title.trim(), target: entry.target, ...(entry.reason?.trim() ? { reason: entry.reason.trim() } : {}) };
  });
}

const POINT_TITLE = /^(?:(?:상품|여행) ?(?:핵심 ?)?|핵심 ?)(?:point|포인트)s?$|^(?:상품 ?)?특장점$/i;
const POINT_IN_DETAIL = /(?:상품|여행|핵심)\s*(?:핵심\s*)?(?:point|포인트)|특장점/i;
const KNOWN_TITLES = [POINT_TITLE, /^.{1,20} ?(?:혜택|이벤트|프로모션)$/, /^(?:불?포함) ?(?:사항|내역)$/, /^(?:예약 ?시 ?)?(?:유의|참고|주의) ?사항$/, /^예약 ?방법$/, /^선택 ?관광$/];
const cleanTitle = value => value.replace(/[^0-9A-Za-z가-힣\s]/g, ' ').replace(/\s+/g, ' ').trim();
const key = value => cleanTitle(value).replaceAll(' ', '').toLowerCase();
const sourceTexts = source => [source?.evidence?.text, ...(source?.supplements ?? []).flatMap(item => [item.text, ...(item.sections ?? [])])].filter(value => typeof value === 'string');
/** Only short lines that are nothing but a known section title count; prose mentioning the words does not. */
function sectionTitles(source) {
  const titles = sourceTexts(source).flatMap(text => text.split(/\r?\n/)).filter(value => value.length <= 60).map(cleanTitle).filter(value => value.length <= 30 && KNOWN_TITLES.some(pattern => pattern.test(value)));
  return [...new Map(titles.map(title => [key(title), title])).values()];
}

function sectionQuestions(source, sourceSections, blocks, omitted) {
  const titles = sectionTitles(source), questions = [];
  const missing = titles.filter(title => !sourceSections.some(entry => key(entry.title).includes(key(title)) || (key(entry.title).length >= 3 && key(title).includes(key(entry.title)))));
  if (!omitted.has('sections') && missing.length && (sourceSections.length || titles.length >= 2)) questions.push({ field: 'sourceSections', message: `원문 섹션을 먼저 분류하세요. sourceSections:[{title,target,reason?}]에 빠진 섹션: ${missing.slice(0, 12).join(' / ')}. target은 ${SECTION_TARGETS.join(', ')} 중 하나이고, 제외는 이유가 필요합니다.` });
  if (omitted.has('point')) return questions;
  const points = sourceSections.filter(entry => POINT_TITLE.test(cleanTitle(entry.title))), misplaced = points.find(entry => entry.target !== '상세설명');
  if (misplaced) questions.push({ field: 'sourceSections', message: `"${misplaced.title}"의 target은 상세설명이어야 합니다. 상품 포인트는 상세설명에 넣습니다.` });
  const title = titles.find(value => POINT_TITLE.test(value)) ?? points[0]?.title;
  const written = blocks.some((block, index) => (block.heading !== undefined ? [block.heading] : (block.text ?? []).map(row => row.text)).some(value => value.length <= 60 && POINT_IN_DETAIL.test(value)) && blocks[index + 1] && blocks[index + 1].heading === undefined);
  if (title && !written) questions.push({ field: 'registration.content.elements', message: `원문에 "${title}" 섹션이 있는데 상세설명에 없습니다. {heading:'상품 POINT'} 아래에 파란 굵은 소제목({text:[{text,bold:true,color:'blue'}]})과 목록({list:[...]})으로 원문 사실만 정리하세요.` });
  return questions;
}

function layoutQuestions(source, images, parsed) {
  const { blocks, placed } = parsed, field = 'registration.content.elements';
  if (!placed.size) {
    const headings = blocks.filter(block => block.heading !== undefined).length;
    return images.length >= 2 && headings >= 2 && photoCandidates(source).length >= 2 ? [{ field, message: `사진 ${images.length}장이 상세설명 맨 아래에 한꺼번에 붙습니다. 대표 사진은 맨 위, 나머지는 관련 소제목 바로 아래에 {images:[이미지 ID]}로 1~3장씩 배치하세요.` }] : [];
  }
  const ids = images.map(image => image.id), all = withTrailingImages(parsed, ids);
  let run = 0, longest = 0;
  for (const block of all) { run = block.images ? run + block.images.length : 0; longest = Math.max(longest, run); }
  if (longest <= 3) return [];
  const rest = ids.filter(id => !placed.has(id));
  return [{ field, message: `사진이 ${longest}장 연달아 나옵니다. 한 곳에는 3장까지만 두고 관련 소제목 아래로 나누세요.${rest.length ? ` 배치하지 않은 사진은 맨 아래에 붙습니다: ${rest.join(', ')}` : ''}` }];
}

const GUIDE_YES = /(?<!오디오[ \t]*)가이드[ \t]*[:：]?\s*(?:있음|동행(?!\s*(?:하지|안|없|불|시|비)))/, GUIDE_NO = /(?<!오디오[ \t]*)가이드[ \t]*(?:동행[ \t]*)?[:：]?\s*(?:없음|미동행|동행\s*(?:하지|안)|불포함(?!\s*(?:사항|내역)))/;
const LEADER_YES = /인솔자[ \t]*[:：]?\s*(?:있음|동행(?!\s*(?:하지|안|없|불|시|비)))/;
function guideQuestions(source, localGuide) {
  const text = sourceTexts(source).join('\n'), yes = text.match(GUIDE_YES)?.[0], no = text.match(GUIDE_NO)?.[0];
  if (!yes && !no) return [];
  // Both statements (for example per option) are left to the author, but the field must be decided.
  if (localGuide !== undefined && ((yes && no) || localGuide === Boolean(yes))) return [];
  const quote = [yes, no].filter(Boolean).map(value => `"${value.replace(/\s+/g, ' ')}"`).join(', ');
  return [{ field: 'registration.content.detail.localGuide', message: `원문에 ${quote}이라고 적혀 있는데 현지가이드 값이 ${localGuide === undefined ? '비어 있습니다' : '다릅니다'}. localGuide를 원문대로 true(있음)/false(없음)로 넣으세요.` }];
}

/** Nonblocking facts the plugin cannot save itself. */
export function packageNotices({ source, registration }) {
  const leader = registration?.content?.detail?.tourLeader;
  return leader === true || (leader === undefined && LEADER_YES.test(sourceTexts(source).join('\n'))) ? ['인솔자 있음은 자동으로 저장하지 않습니다. 등록이 끝나면 ERP 상품의 상세정보 > 여행참조정보에서 인솔자를 직접 체크하도록 사용자에게 알리세요.'] : [];
}

export function packageCompleteness({ source, images = [], registration, omissions = [], requested = [], sourceSections = [] }) {
  const omitted = new Set(omissions.map(entry => entry.item)), questions = photoQuestion(source, images, omitted, requested);
  if (!registration?.display?.fields?.short_description?.trim?.()) questions.push({ field: 'registration.display.fields.short_description', message: '한줄설명(short_description)이 비어 있습니다. 원문의 핵심 특징을 한 문장으로 넣으세요.' });
  const gallery = Math.min(3, images.length, photoCandidates(source).length), shown = registration?.display?.images?.length ?? 0;
  if (!omitted.has('gallery') && shown < gallery) questions.push({ field: 'registration.display.images', message: `대표 이미지(썸네일·갤러리)가 ${shown}장입니다. 모은 사진 중 ${gallery}장 이상을 넣으세요.` });
  const sourceLength = [source?.evidence?.text, ...(source?.supplements ?? []).map(item => item.text)].reduce((sum, value) => sum + (typeof value === 'string' ? value.trim().length : 0), 0);
  const detailLength = (registration?.content?.elements ?? []).reduce((sum, element) => sum + [element?.heading, element?.text, element?.list].flat().reduce((length, item) => length + String(item?.text ?? item ?? '').trim().length, 0), 0);
  if (!omitted.has('detail') && sourceLength >= 2000 && detailLength < 500) questions.push({ field: 'registration.content.elements', message: `상세설명이 ${detailLength}자뿐입니다(원문 ${sourceLength}자). 상품 소개·호텔·관광지와 체험·이용 안내·유의사항을 원문대로 500자 이상 정리하세요. 없는 내용은 지어내지 않습니다.` });
  let parsed;
  // An invalid block is reported once, by the media preflight.
  try { parsed = referenceBlocks(registration?.content?.elements ?? [], new Set(images.map(image => image.id))); } catch { return questions; }
  questions.push(...sectionQuestions(source, sourceSections, parsed.blocks, omitted));
  if (!omitted.has('layout')) questions.push(...layoutQuestions(source, images, parsed));
  if (!omitted.has('guide')) questions.push(...guideQuestions(source, registration?.content?.detail?.localGuide));
  return questions;
}

/** New contents without photos although the source shows a photo carrying the same name. */
export function contentPhotoQuestions({ source, items, omissions = [] }) {
  const omitted = new Set(omissions.map(entry => entry.item));
  const named = photoCandidates(source).map(image => ({ image, names: [image.alt, image.section].map(squash).filter(name => name.length >= 3 && name.length <= 40) }));
  return items.filter(item => !item.images.length && !omitted.has('photo:' + item.key)).flatMap(item => {
    const name = squash(item.name);
    if (name.length < 3) return [];
    const urls = named.filter(entry => entry.names.some(other => other.includes(name) || name.includes(other))).map(entry => entry.image.url).slice(0, 5);
    return urls.length ? [{ field: `contents.${item.key}.images`, message: `"${item.name}" 사진이 원문에 있는데 비어 있습니다. product_import_images로 모아 images에 넣으세요: ${urls.join(' , ')}` }] : [];
  });
}

export function fitCompleteness({ source, images = [], places, omissions = [], requested = [] }) {
  return [...photoQuestion(source, images, new Set(omissions.map(entry => entry.item)), requested), ...contentPhotoQuestions({ source, items: places, omissions })];
}
