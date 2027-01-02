/* 청첩장 편집기
   블록을 세로로 쌓고, 블록 안에서 사진·스티커·문구·기능 요소를 자유롭게 배치합니다.
   결과는 design.json으로 저장되고 하객용 페이지(index.html)가 그대로 읽어 그립니다. */
(function () {
  'use strict';

  const { FONTS, STICKERS, WIDGETS, PATTERNS, TEXTURES, EDGES, TOKENS, DRAFT_KEY, BASE_W } = INV;
  const $ = (s, r) => (r || document).querySelector(s);
  const uid = () => Math.random().toString(36).slice(2, 9);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // 작은 DOM 헬퍼: h('div', {class:'x', onclick:fn}, 자식…)
  function h(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => c != null && n.append(c));
    return n;
  }

  const phone = $('#phone'), stage = $('#stage'), panel = $('#panel'), pop = $('#pop'), wizard = $('#wizard'), fileInput = $('#file');

  /* ---------- 상태 ---------- */
  let D = null;                     // 디자인 전체 (design.json 내용)
  let sel = { b: null, e: null };   // 선택한 블록 / 요소 id
  let tab = 'edit';
  let hist = [], hi = -1;           // 실행취소 기록
  let dirty = false;
  let clip = null;                  // 복사한 요소

  const blockOf = (id) => D.blocks.find((b) => b.id === id);
  const curEl = () => { const b = blockOf(sel.b); return b && b.els.find((e) => e.id === sel.e); };

  function saveDraft() {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ design: D, dirty })); } catch (e) { /* 용량 초과 등은 무시 */ }
  }
  function status() {
    const s = $('#status');
    s.textContent = dirty ? '저장 안 된 변경 있음' : '저장됨';
    s.className = dirty ? 'dirty' : '';
    $('#undo').disabled = hi <= 0;
    $('#redo').disabled = hi >= hist.length - 1;
  }
  // 변경 확정: 실행취소 기록에 남기고 다시 그립니다
  function commit(withPanel) {
    hist = hist.slice(0, hi + 1);
    hist.push(JSON.stringify(D));
    if (hist.length > 100) hist.shift();
    hi = hist.length - 1;
    dirty = true;
    saveDraft();
    renderCanvas();
    if (withPanel !== false) renderPanel();
    status();
  }
  const live = () => renderCanvas(); // 입력 중 미리 반영 (기록은 입력이 끝날 때)
  function travel(step) {
    if (hi + step < 0 || hi + step >= hist.length) return;
    hi += step;
    D = JSON.parse(hist[hi]);
    if (!blockOf(sel.b)) sel = { b: D.blocks[0] && D.blocks[0].id, e: null };
    else if (!curEl()) sel.e = null;
    dirty = true;
    saveDraft();
    renderAll();
  }
  function renderAll() { renderCanvas(); renderPanel(); status(); }

  /* ---------- 처음 만들 때 쓰는 디자인 · 블록 틀 ---------- */
  // hidden: 고르는 창에서 뺀 예전 디자인. 이 디자인으로 만든 청첩장이 그대로 열리도록 틀은 남겨 둡니다.
  const PRESETS = {
    // 흑백 사진에 포인트 색 하나, 인쇄물 같은 질감(돋을새김·망점·글자 그림·자수)을 쓴 디자인
    ace: { name: '하트 에이스', theme: '#b01f2e', bg: '#f1ecdd', ink: '#3a2a26', font: 'Gowun Batang', texture: 'paper' },
    poster: { name: '레드 포스터', theme: '#a8261a', bg: '#f3ead9', ink: '#2a1a16', font: 'Noto Serif KR', texture: 'paper' },
    emboss: { name: '엠보싱 프레임', theme: '#8f8676', bg: '#ebe6da', ink: '#5b564c', font: 'Nanum Myeongjo', texture: 'paper' },
    silver: { name: '하트 로켓', theme: '#b3201f', bg: '#fbfbfa', ink: '#33363b', font: 'Nanum Myeongjo', texture: 'none' },
    gold: { name: '골드 로켓', hidden: true, theme: '#7a1f24', bg: '#fbf9f4', ink: '#3c352b', font: 'Nanum Myeongjo', texture: 'none' },
    stitch: { name: '스티치 하트', theme: '#c3161c', bg: '#f1efea', ink: '#222222', font: 'Noto Serif KR', texture: 'none' },
    dots: { name: '도트 레터', theme: '#d24a35', bg: '#f5f3ee', ink: '#1c1c1c', font: 'Noto Sans KR', texture: 'paper' },
    ascii: { name: '아스키 릴리', theme: '#f0645c', bg: '#f6eee9', ink: '#3a1014', font: 'Noto Sans KR', texture: 'none' },
    halftone: { name: '하프톤 블룸', theme: '#151515', bg: '#f2f0ea', ink: '#151515', font: 'Noto Serif KR', texture: 'none' },
    cherry: { name: '체리 리본', hidden: true, theme: '#b3262e', bg: '#fffaf7', ink: '#40302e', font: 'Gowun Batang', texture: 'paper' },
    garden: { name: '세이지 가든', hidden: true, theme: '#6f8f72', bg: '#fbfaf4', ink: '#39413a', font: 'Gowun Dodum', texture: 'paper' },
    modern: { name: '모던 아이보리', hidden: true, theme: '#8a6f4d', bg: '#f7f3ec', ink: '#2e2a26', font: 'Noto Serif KR', texture: 'linen' },
    lace: { name: '버건디 레이스', hidden: true, theme: '#7b1522', bg: '#f3eadc', ink: '#3a2320', font: 'Gowun Batang', texture: 'paper' },
    locket: { name: '블루 로켓', hidden: true, theme: '#b3202c', bg: '#f4f1ea', ink: '#22324a', font: 'Nanum Myeongjo', texture: 'paper' },
    doodle: { name: '두들 파티', hidden: true, theme: '#e8509c', bg: '#fbf8ee', ink: '#1c1c1c', font: 'Gaegu', texture: 'paper' },
    rose: { name: '로즈 포토', hidden: true, theme: '#d9537c', bg: '#fff5f6', ink: '#4a2a33', font: 'Gowun Dodum', texture: 'none' },
    studio: { name: '모노 스튜디오', theme: '#2b2b2b', bg: '#f3f2ee', ink: '#2b2b2b', font: 'Noto Serif KR', texture: 'paper' },
    cobalt: { name: '코발트 포토', theme: '#2747c9', bg: '#f6f4ee', ink: '#1d2440', font: 'Noto Sans KR', texture: 'none' },
    editorial: { name: '에디토리얼', theme: '#d3202a', bg: '#f1eee8', ink: '#151515', font: 'Noto Sans KR', texture: 'none' },
    fullbleed: { name: '풀 포토', theme: '#4a423a', bg: '#f5f2ec', ink: '#2d2a27', font: 'Noto Serif KR', texture: 'none' },
    magazine: { name: '매거진 커버', theme: '#1f1f1f', bg: '#f4f1ea', ink: '#1f1f1f', font: 'Noto Sans KR', texture: 'none' },
    polaroid: { name: '폴라로이드', hidden: true, theme: '#c4533a', bg: '#f6f0e4', ink: '#3a322c', font: 'Gaegu', texture: 'paper' },
    film: { name: '필름 스트립', hidden: true, theme: '#a4552f', bg: '#efe9dd', ink: '#2a2622', font: 'Noto Serif KR', texture: 'paper' },
    twocut: { name: '투 컷', hidden: true, theme: '#5b6b4e', bg: '#f4f1e8', ink: '#33362e', font: 'Gowun Batang', texture: 'paper' },
    circle: { name: '선셋 서클', hidden: true, theme: '#c96f4a', bg: '#f8eee2', ink: '#4a3328', font: 'Gowun Dodum', texture: 'paper' },
    ticket: { name: '웨딩 티켓', hidden: true, theme: '#d1402f', bg: '#f2ede3', ink: '#1e1e1e', font: 'Noto Sans KR', texture: 'none' },
    times: { name: '웨딩 타임즈', theme: '#1a1a1a', bg: '#f1ece0', ink: '#1a1a1a', font: 'Noto Serif KR', texture: 'paper' },
    minimal: { name: '화이트 미니멀', theme: '#8a8a8a', bg: '#ffffff', ink: '#222222', font: 'Noto Sans KR', texture: 'none' },
    midnight: { name: '미드나잇', hidden: true, theme: '#1b2440', bg: '#f5f1e6', ink: '#1b2440', font: 'Nanum Myeongjo', texture: 'paper' },
    // 소재(리본·진주·레이스·꽃)를 하나만 골라 넓은 여백 위에 올린 디자인
    bluebow: { name: '블루 보우', hidden: true, theme: '#7493b8', bg: '#fbfaf6', ink: '#3b4656', font: 'Gowun Batang', texture: 'paper' },
    redbow: { name: '레드 리본', hidden: true, theme: '#a61e2a', bg: '#fbf7f2', ink: '#3d2b2a', font: 'Gowun Batang', texture: 'paper' },
    pearl: { name: '펄 하트', hidden: true, theme: '#9a8a76', bg: '#f8f5ef', ink: '#4a433c', font: 'Nanum Myeongjo', texture: 'paper' },
    letter: { name: '러브 레터', theme: '#7b1e2b', bg: '#f6efe6', ink: '#3d2a28', font: 'Gowun Batang', texture: 'paper' },
    waxseal: { name: '왁스 씰', hidden: true, theme: '#8c1c2a', bg: '#f6f1e7', ink: '#3a2a26', font: 'Nanum Myeongjo', texture: 'paper' },
    lily: { name: '화이트 릴리', hidden: true, theme: '#6e7f5f', bg: '#f7f6f0', ink: '#3a4034', font: 'Gowun Batang', texture: 'paper' },
    rosylace: { name: '로지 레이스', hidden: true, theme: '#b5838d', bg: '#faf3f0', ink: '#5a4146', font: 'Gowun Batang', texture: 'paper' },
    swans: { name: '스완 드로잉', hidden: true, theme: '#2f3b35', bg: '#f4f0e6', ink: '#2f3b35', font: 'Noto Serif KR', texture: 'paper' },
  };
  const T = (text, y, o) => Object.assign({ id: uid(), type: 'text', text, x: 30, y, w: 330, size: 15, align: 'center' }, o);
  const ttl = (text, y) => T(text, y, { size: 20 });
  const S = (kind, x, y, w, hh, o) => Object.assign({ id: uid(), type: 'sticker', kind, x, y, w, h: hh, color: 'theme' }, o);
  const IMG = (x, y, w, hh, o) => Object.assign({ id: uid(), type: 'image', src: '', x, y, w, h: hh }, o);
  const W = (kind, x, y, w, hh, o) => Object.assign({ id: uid(), type: 'widget', kind, x, y, w, h: hh }, o);
  const polaroid = { border: 8, borderColor: '#ffffff', shadow: true };

  const SH = (kind, x, y, w, hh, o) => Object.assign({ id: uid(), type: 'shape', kind, x, y, w, h: hh, fill: 'theme' }, o);
  // 시작 디자인마다 인트로 말고도 몇몇 블록의 바탕을 달리해, 스크롤할 때 밝은 면과 짙은 면이 번갈아 나오게 합니다
  const LACE_BG = { tone: 'dark', pattern: 'lace', patternColor: 'paper', patternOpacity: '0.2' };
  const TWEAKS = {
    lace: { calendar: Object.assign({ edge: 'scallop' }, LACE_BG), closing: LACE_BG },
    locket: { calendar: { bg: '#a8c4dc', pattern: 'pinstripe', patternColor: '#ffffff', edge: 'wave' }, closing: { bg: '#a8c4dc', pattern: 'pinstripe', patternColor: '#ffffff' } },
    editorial: { calendar: { tone: 'dark', edge: 'zigzag' }, closing: { bg: '#151515', tone: 'dark' } },
    rose: { calendar: { tone: 'dark' }, closing: { tone: 'dark' } },
    cobalt: { calendar: { tone: 'dark' }, closing: { tone: 'dark' } },
    fullbleed: { calendar: { tone: 'dark' }, closing: { tone: 'dark' } },
    magazine: { calendar: { bg: '#1f1f1f', tone: 'dark' }, closing: { bg: '#1f1f1f', tone: 'dark' } },
    polaroid: { greeting: { pattern: 'grid', patternOpacity: '0.5' }, closing: { pattern: 'grid', patternOpacity: '0.5' } },
    film: { calendar: { bg: '#1b1a18', tone: 'dark' }, closing: { bg: '#1b1a18', tone: 'dark' } },
    twocut: { calendar: { tone: 'dark', edge: 'scallop' }, closing: { tone: 'dark' } },
    circle: { calendar: { pattern: 'wash' }, closing: { tone: 'dark' } },
    ticket: { calendar: { tone: 'dark', edge: 'zigzag' }, closing: { bg: '#1e1e1e', tone: 'dark' } },
    midnight: { calendar: { tone: 'dark' }, closing: { tone: 'dark' } },
    letter: { closing: { tone: 'dark' } },
    ace: { closing: { tone: 'dark' } },
    poster: { calendar: { tone: 'dark' }, closing: { tone: 'dark' } },
    stitch: { closing: { tone: 'dark' } },
    dots: { calendar: { bg: '#a9c4e6' }, closing: { bg: '#a9c4e6' } },
    ascii: { calendar: { bg: '#2a0508', tone: 'dark' }, closing: { bg: '#2a0508', tone: 'dark' } },
    halftone: { calendar: { bg: '#0b0b0b', tone: 'dark' }, closing: { bg: '#0b0b0b', tone: 'dark' } },
    rosylace: { calendar: { tone: 'dark', edge: 'scallop' }, closing: { tone: 'dark' } },
    swans: { closing: { tone: 'dark' } },
  };
  const PHOTO_ORDER = ['intro', 'greeting', 'photobook', 'calendar', 'location', 'accounts', 'upload', 'closing'];
  const BLOCK_ORDER = { lace: ['intro', 'greeting', 'heartgallery', 'calendar', 'location', 'accounts', 'upload', 'closing'], rose: PHOTO_ORDER, studio: PHOTO_ORDER, cobalt: PHOTO_ORDER };
  ['ace', 'poster', 'emboss', 'stitch', 'dots', 'ascii', 'halftone', 'pearl', 'gold', 'silver', 'waxseal', 'lily', 'rosylace', 'swans', 'fullbleed', 'magazine', 'film', 'twocut', 'circle', 'ticket', 'times', 'minimal', 'midnight'].forEach((k) => { BLOCK_ORDER[k] = PHOTO_ORDER; });
  const GOLD = '#d9b66f', L = { align: 'left' };

  const BLOCKS = {
    blank: { name: '빈 블록', desc: '아무것도 없는 곳에 처음부터 꾸밉니다', make: () => ({ h: 400, els: [] }) },
    intro: { name: '인트로', desc: '청첩장을 열면 처음 보이는 화면', make: (p) => {
      if (p === 'garden') return { h: 740, pattern: 'wash', els: [
        S('wreath', 85, 70, 220, 220),
        T('{신랑}\n{신부}', 138, { x: 125, w: 140, size: 22, lh: 1.9 }),
        T('{날짜} {요일} {시간}', 318, { size: 15 }),
        T('{예식장} {홀}', 346, { size: 14 }),
        IMG(75, 400, 240, 290, { mask: 'arch' }),
        S('arch', 55, 378, 280, 336),
      ] };
      if (p === 'modern') return { h: 740, els: [
        IMG(55, 64, 280, 390, { mask: 'arch' }),
        S('arch', 33, 40, 324, 440),
        T('{신랑영문} & {신부영문}', 500, { font: 'Playfair Display', size: 27 }),
        S('flourish', 120, 554, 150, 25),
        T('{날짜숫자}   {영문시간}', 596, { font: 'Cormorant Garamond', size: 18, ls: 3 }),
        T('{예식장} {홀}', 634, { size: 13 }),
      ] };
      if (p === 'lace') return Object.assign({ h: 760, edge: 'scallop', els: [
        SH('scallop', 40, 72, 310, 566),
        IMG(118, 128, 154, 142, { mask: 'heart', fx: 'duo' }),
        T('{신랑영문} & {신부영문}', 290, { font: 'Pinyon Script', size: 38, color: 'main', lh: 1.3, x: 56, w: 278 }),
        T('저희 두 사람의 결혼식에 초대합니다', 358, { size: 13, color: 'main', ls: 1 }),
        S('flourish', 120, 396, 150, 25, { color: 'main' }),
        T('{날짜} {요일}\n{시간}', 440, { size: 15, color: '#3a2320', lh: 1.8 }),
        T('{예식장} {홀}', 508, { size: 13, color: '#3a2320' }),
        S('waxheart', 143, 560, 104, 106, { shadow: true }),
      ] }, LACE_BG);
      if (p === 'locket') return { h: 740, bg: '#a8c4dc', pattern: 'pinstripe', patternColor: '#ffffff', edge: 'wave', els: [
        IMG(106, 152, 178, 166, { mask: 'heart' }),
        S('goldlocket', 93, 112, 204, 208, { shadow: true }),
        T('{신랑영문} & {신부영문}', 396, { font: 'Bodoni Moda', size: 29, color: 'theme', lh: 1.3 }),
        T('{날짜숫자}', 462, { font: 'Cormorant Garamond', size: 19, color: '#22324a', ls: 4 }),
        T('{예식장} {홀}', 500, { size: 13, color: '#22324a', ls: 1 }),
        S('linebow', 130, 556, 130, 104),
      ] };
      if (p === 'doodle') return { h: 770, els: [
        S('dbow', 122, 26, 146, 158),
        T('{신랑영문} & {신부영문}', 190, { font: 'Caveat', size: 46, color: '#1c1c1c', lh: 1.2, x: 20, w: 350 }),
        T('are getting married', 250, { font: 'Caveat', size: 27, color: '#1c1c1c' }),
        S('dbanner', 60, 300, 270, 66),
        T('SAVE THE DATE', 318, { font: 'Gochi Hand', size: 20, color: '#1c1c1c', ls: 2, x: 95, w: 200 }),
        T('{영문날짜}', 386, { font: 'Caveat', size: 27, color: '#1c1c1c', x: 30, w: 330 }),
        S('dmartini', 8, 440, 78, 133, { rot: -10 }),
        S('dglass', 306, 444, 76, 126, { rot: 9 }),
        IMG(118, 474, 154, 142, { mask: 'heart', fx: 'mono' }),
        S('dheartframe', 93, 448, 204, 196),
        T('{예식장} {홀}', 690, { size: 18, color: '#1c1c1c' }),
        S('dhearts', 300, 640, 70, 70, { rot: 8 }),
      ] };
      // 사진이 주인공인 디자인: 사진을 넣어야 완성됩니다
      if (p === 'rose') return { h: 780, tone: 'dark', els: [
        IMG(0, 0, 390, 540, { fade: 'bottom', posY: 30 }),
        T('We are getting married', 396, { font: 'Cormorant Garamond', size: 17, color: '#fff3d6', ls: 3 }),
        T('{신랑영문} & {신부영문}', 424, { font: 'Pinyon Script', size: 50, color: '#fff3d6', lh: 1.25, x: 16, w: 358, tshadow: 'soft', tshadowColor: '#9c2f55' }),
        T('{날짜숫자}  {영문시간}', 566, { font: 'Cormorant Garamond', size: 20, ls: 2 }),
        T('{예식장} {홀}', 602, { size: 14, ls: 1 }),
        SH('rect', 194, 668, 1, 18, { fill: 'theme', opacity: 0.7 }),
        T('신랑 {신랑}', 664, { size: 15, x: 40, w: 140, align: 'right' }),
        T('신부 {신부}', 664, { size: 15, x: 210, w: 140, align: 'left' }),
      ] };
      if (p === 'studio') return { h: 760, els: [
        T('THE WEDDING OF', 56, { font: 'Cormorant Garamond', size: 13, ls: 5 }),
        T('{신랑영문}\n&\n{신부영문}', 86, { font: 'Bodoni Moda', size: 30, lh: 1.25, ls: 2 }),
        IMG(60, 236, 270, 340, { fx: 'mono', border: 1, borderColor: '#2b2b2b' }),
        SH('rect', 175, 606, 40, 1, { fill: 'theme' }),
        T('{날짜숫자}  {영문시간}', 628, { font: 'Cormorant Garamond', size: 18, ls: 3 }),
        T('{예식장} {홀}', 666, { size: 13, ls: 1 }),
      ] };
      if (p === 'cobalt') return { h: 780, els: [
        IMG(0, 0, 390, 470, { fx: 'film' }),
        SH('rect', 0, 470, 390, 310, { fill: 'theme' }),
        T('{신랑영문}\n& {신부영문}', 500, { font: 'Yeseva One', size: 44, color: 'paper', lh: 1.1, align: 'left', x: 26, w: 340 }),
        SH('rect', 28, 628, 334, 1, { fill: 'paper', opacity: 0.5 }),
        T('{영문날짜}', 648, { font: 'Cormorant Garamond', size: 19, color: 'paper', align: 'left', x: 28, w: 334, ls: 1 }),
        T('{시간}  ·  {예식장} {홀}', 686, { size: 13, color: 'paper', align: 'left', x: 28, w: 334 }),
      ] };
      if (p === 'editorial') return { h: 760, bg: '#151515', tone: 'dark', els: [
        IMG(0, 150, 390, 500, { fx: 'mono' }),
        T('THE\nWEDDING', 34, { font: 'Anton', size: 96, color: 'main', lh: 0.98, align: 'left', x: 22, w: 360 }),
        T('{신랑영문} & {신부영문}', 520, { font: 'Pinyon Script', size: 46, color: '#ffffff', rot: -7, lh: 1.2, x: 20, w: 350 }),
        T('{영문날짜}  ·  {영문시간}', 676, { font: 'Bodoni Moda', size: 14, ls: 3 }),
        T('{예식장} {홀}', 708, { size: 12, ls: 1 }),
      ] };
      if (p === 'bluebow') return { h: 760, els: [
        IMG(95, 150, 200, 262, { mask: 'oval' }),
        S('bluebow', 147, 88, 96, 113, { shadow: true }),
        T('{신랑영문} & {신부영문}', 446, { font: 'Pinyon Script', size: 42, color: 'theme', lh: 1.25, x: 10, w: 370 }),
        T('{날짜숫자}', 522, { font: 'Cormorant Garamond', size: 19, ls: 5 }),
        T('{요일} {시간}  ·  {예식장} {홀}', 558, { size: 13, ls: 1 }),
        SH('rect', 175, 612, 40, 1),
        T('신랑 {신랑}  ·  신부 {신부}', 636, { size: 15 }),
      ] };
      if (p === 'redbow') return { h: 770, els: [
        T('SAVE THE DATE', 50, { font: 'Cormorant Garamond', size: 13, ls: 6, color: 'theme' }),
        IMG(85, 156, 220, 280, { border: 8, borderColor: '#ffffff', shadow: true }),
        S('satinbow', 143, 86, 104, 124, { shadow: true }),
        T('{신랑영문} & {신부영문}', 470, { font: 'Great Vibes', size: 42, color: 'theme', lh: 1.25, x: 10, w: 370 }),
        T('{날짜숫자}  ·  {영문시간}', 546, { font: 'Cormorant Garamond', size: 18, ls: 3 }),
        T('{예식장} {홀}', 582, { size: 13, ls: 1 }),
        T('신랑 {신랑}  ·  신부 {신부}', 660, { size: 15 }),
      ] };
      if (p === 'pearl') return { h: 760, els: [
        T('WE ARE GETTING MARRIED', 64, { font: 'Cormorant Garamond', size: 13, ls: 5, color: 'theme' }),
        IMG(97, 140, 196, 184, { mask: 'heart' }),
        S('pearlheart', 69, 116, 252, 243, { shadow: true }),
        T('{신랑영문}  &  {신부영문}', 408, { font: 'Bodoni Moda', size: 25, ls: 3, x: 10, w: 370 }),
        SH('rect', 175, 466, 40, 1),
        T('{날짜숫자}', 490, { font: 'Cormorant Garamond', size: 20, ls: 5 }),
        T('{요일} {시간}', 528, { size: 13, ls: 1 }),
        T('{예식장} {홀}', 554, { size: 13, ls: 1 }),
        T('신랑 {신랑}  ·  신부 {신부}', 650, { size: 15 }),
      ] };
      if (p === 'ace') return { h: 780, bg: '#dedad1', els: [
        SH('rect', 18, 18, 354, 744, { fill: 'paper', radius: 22, border: 1, borderColor: '#cfc8b8' }),
        T('A', 40, { font: 'DM Serif Display', size: 54, color: 'theme', lh: 1, x: 34, w: 56 }),
        SH('heart', 45, 102, 34, 31),
        T('A', 686, { font: 'DM Serif Display', size: 54, color: 'theme', lh: 1, x: 300, w: 56, rot: 180 }),
        SH('heart', 311, 648, 34, 31, { rot: 180 }),
        IMG(82, 250, 226, 204, { mask: 'heart' }),
        S('laceheart', 30, 176, 330, 330),
        T('{신랑영문}\n& {신부영문}', 512, { font: 'DM Serif Display', italic: true, size: 34, color: 'theme', lh: 1.15, rot: -5, x: 40, w: 310 }),
        T('{날짜숫자}  ·  {예식장} {홀}', 622, { size: 12, ls: 2, x: 50, w: 250 }),
      ] };
      if (p === 'poster') return { h: 780, tone: 'dark', els: [
        SH('heart', 24, 50, 342, 322, { fill: '#6f150e' }),
        IMG(40, 64, 310, 292, { mask: 'heart', fx: 'mono' }),
        T('Save the Date!', 392, { font: 'DM Serif Display', italic: true, size: 60, lh: 1, rot: -6, tshadow: 'offset', tshadowColor: '#5e120c', x: 0, w: 390 }),
        T('{신랑영문} & {신부영문}', 508, { font: 'Instrument Serif', italic: true, size: 30, x: 10, w: 370 }),
        T('{신랑} · {신부}  결혼합니다', 560, { size: 13, ls: 3 }),
        SH('rect', 24, 696, 342, 1, { fill: 'paper', opacity: 0.5 }),
        T('{영문날짜}', 712, Object.assign({ font: 'Instrument Serif', size: 17, x: 24, w: 200 }, L)),
        T('{예식장} {홀}', 714, { size: 13, align: 'right', x: 190, w: 176 }),
      ] };
      if (p === 'emboss') return { h: 780, els: [
        IMG(115, 154, 161, 208, { mask: 'oval', fx: 'film' }),
        S('laceoval', 45, 70, 300, 375, { color: 'paper', emboss: true }),
        T('{신랑영문} & {신부영문}', 486, { font: 'Instrument Serif', size: 31, ls: 1, x: 10, w: 370 }),
        T('{날짜숫자}', 544, { font: 'Cormorant Garamond', size: 17, ls: 6 }),
        T('{요일} {시간}  ·  {예식장} {홀}', 578, { size: 13, ls: 1 }),
        S('flourish', 135, 640, 120, 20, { color: 'paper', emboss: true }),
        T('신랑 {신랑}  ·  신부 {신부}', 690, { size: 14, ls: 1 }),
      ] };
      if (p === 'stitch') return { h: 780, bg: '#1d1d1d', els: [
        IMG(0, 0, 390, 780, { fx: 'mono' }),
        SH('rect', 0, 0, 390, 780, { fill: '#000000', opacity: 0.16 }),
        T('{신랑영문} & {신부영문}', 44, { font: 'Mrs Saint Delafield', size: 62, color: 'theme', lh: 1.05, rot: -4, x: 0, w: 390, tshadow: 'soft', tshadowColor: 'rgba(0,0,0,.35)' }),
        S('stitchheart', 226, 150, 136, 124, { rot: 9 }),
        S('stitchheart', 26, 560, 78, 71, { rot: -10 }),
        T('{날짜숫자}  ·  {영문시간}', 676, { font: 'Cormorant Garamond', size: 18, ls: 3, color: '#ffffff' }),
        T('{예식장} {홀}', 712, { size: 13, ls: 1, color: '#ffffff' }),
      ] };
      if (p === 'dots') { const dot = (x, y, ch) => [SH('ellipse', x, y, 38, 38), T(ch, y + 5, { font: 'Anton', size: 20, lh: 1.4, color: '#1c1c1c', x, w: 38 })]; return { h: 730, els: [
        T('WEDDING INVITATION', 40, { font: 'Anton', size: 17, ls: 2 }),
        SH('rect', 36, 92, 318, 450, { fill: '#a9c4e6' }),
        IMG(60, 156, 270, 306, { mask: 'heart', fx: 'mono' }),
        SH('ellipse', 18, 74, 36, 36), SH('ellipse', 92, 112, 36, 36), SH('ellipse', 300, 70, 36, 36), SH('ellipse', 338, 124, 36, 36),
        SH('ellipse', 338, 290, 36, 36), SH('ellipse', 16, 380, 36, 36), SH('ellipse', 70, 490, 36, 36), SH('ellipse', 280, 522, 36, 36), SH('ellipse', 334, 452, 36, 36),
        ...dot(58, 250, 'W'), ...dot(92, 268, 'E'),
        ...dot(250, 356, 'D'), ...dot(286, 372, 'O'),
        T('{신랑영문} & {신부영문}', 590, { font: 'Anton', size: 27, ls: 1, x: 10, w: 370 }),
        T('{날짜숫자}  ·  {영문시간}  ·  {예식장} {홀}', 650, { size: 12, ls: 1 }),
      ] }; }
      if (p === 'ascii') { const c = { font: 'DM Mono', color: 'theme', align: 'left', x: 34, w: 330 }; return { h: 800, bg: '#2a0508', els: [
        S('asciilily', 118, -46, 300, 396, { rot: 14 }),
        S('asciilily', 226, 500, 270, 356, { rot: -158 }),
        IMG(34, 300, 176, 226, { fx: 'duo' }),
        T('{신랑영문}\n+ {신부영문}', 552, Object.assign({ size: 24, lh: 1.25 }, c)),
        T('> {날짜숫자}  {영문시간}', 636, Object.assign({ size: 13, ls: 1 }, c)),
        T('> {예식장} {홀}', 660, { color: 'theme', size: 13, align: 'left', x: 34, w: 330 }),
        T('> 신랑 {신랑}  신부 {신부}', 684, { color: 'theme', size: 13, align: 'left', x: 34, w: 330 }),
      ] }; }
      if (p === 'halftone') return { h: 800, bg: '#0b0b0b', els: [
        S('dotlily', 24, 18, 250, 330, { rot: -12 }),
        S('dotlily', 196, 500, 220, 290, { rot: 164 }),
        T('{신랑영문}\n{신부영문}', 356, { font: 'Instrument Serif', italic: true, size: 50, lh: 1.05, color: '#ffffff', x: 10, w: 370 }),
        IMG(34, 520, 150, 196, { fx: 'mono' }),
        T('{날짜숫자}  /  {영문시간}', 476, { font: 'DM Mono', size: 12, ls: 2, color: '#ffffff' }),
        T('{예식장} {홀}', 736, Object.assign({ size: 12, ls: 1, color: '#ffffff', x: 34, w: 300 }, L)),
      ] };
      // 펼친 로켓 목걸이: 경첩으로 이어진 두 하트에 신랑·신부 흑백 사진을 하나씩, 그 위에 붓글씨
      if (p === 'gold' || p === 'silver') { return { h: 720, els: [
        T('{신랑영문} and {신부영문}', 56, { font: 'Mrs Saint Delafield', size: 40, color: '#8d8d8d', lh: 1.1, x: 10, w: 370 }),
        IMG(32, 226, 158, 147, { mask: 'heart', fx: 'mono' }),
        IMG(200, 226, 158, 147, { mask: 'heart', fx: 'mono' }),
        S(p === 'gold' ? 'goldopen' : 'silveropen', 20, 190, 350, 185, { shadow: true }),
        T('Our', 158, { font: 'Kaushan Script', size: 58, color: 'theme', lh: 1, rot: -14, x: 6, w: 150 }),
        T('Wedding', 346, { font: 'Kaushan Script', size: 52, color: 'theme', lh: 1, rot: -14, x: 150, w: 240 }),
        T('{날짜숫자}', 486, { font: 'Cormorant Garamond', size: 22, ls: 6 }),
        T('{요일} {시간}  ·  {예식장} {홀}', 528, { size: 13, ls: 1 }),
        T('신랑 {신랑}  ·  신부 {신부}', 620, { size: 14, ls: 1 }),
      ] }; }
      if (p === 'letter') return { h: 780, els: [
        T('You are invited', 40, { font: 'Pinyon Script', size: 42, color: 'theme', lh: 1.25 }),
        T('{신랑} · {신부}  결혼합니다', 106, { size: 14, ls: 3 }),
        S('envback', 45, 186, 300, 400, { shadow: true }),
        IMG(110, 176, 170, 320, { border: 7, borderColor: '#ffffff', shadow: true, rot: -3 }),
        S('envfront', 45, 386, 300, 200),
        S('waxheart', 171, 466, 48, 49, { shadow: true }),
        T('{날짜숫자}  ·  {영문시간}', 624, { font: 'Cormorant Garamond', size: 19, ls: 3 }),
        T('{예식장} {홀}', 660, { size: 13, ls: 1 }),
        T('{신랑영문} & {신부영문}', 710, { font: 'Cormorant Garamond', size: 15, ls: 4, color: 'theme' }),
      ] };
      if (p === 'waxseal') return { h: 780, els: [
        S('frame', 22, 22, 346, 700),
        IMG(135, 66, 120, 156, { mask: 'oval' }),
        T('TOGETHER WITH THEIR FAMILIES', 252, { font: 'Cormorant Garamond', size: 11, ls: 4 }),
        T('{신랑영문}\n&\n{신부영문}', 284, { font: 'Bodoni Moda', size: 29, lh: 1.2, ls: 2, x: 40, w: 310 }),
        T('두 사람의 결혼식에 초대합니다', 416, { size: 13, ls: 2 }),
        SH('rect', 175, 456, 40, 1),
        T('{날짜} {요일}\n{시간}', 476, { size: 15, lh: 1.8 }),
        T('{예식장} {홀}', 546, { size: 13, ls: 1 }),
        S('waxheart', 145, 664, 100, 102, { shadow: true }),
      ] };
      if (p === 'lily') return { h: 770, els: [
        T('WEDDING DAY', 52, { font: 'Cormorant Garamond', size: 13, ls: 6, color: 'theme' }),
        IMG(82, 96, 226, 310, { mask: 'arch' }),
        S('lily', 22, 262, 124, 164, { shadow: true, rot: -10 }),
        T('{신랑영문} & {신부영문}', 448, { font: 'Cormorant Garamond', size: 31, ls: 1, color: 'theme', x: 10, w: 370 }),
        S('flourish', 120, 508, 150, 25),
        T('{날짜} {요일} {시간}', 554, { size: 15 }),
        T('{예식장} {홀}', 584, { size: 14 }),
        T('신랑 {신랑}  ·  신부 {신부}', 666, { size: 15 }),
      ] };
      if (p === 'rosylace') return { h: 770, tone: 'dark', edge: 'scallop', els: [
        T('OUR WEDDING', 46, { font: 'Cormorant Garamond', size: 13, ls: 6 }),
        IMG(120, 158, 150, 194, { mask: 'oval' }),
        S('laceoval', 55, 80, 280, 350, { color: 'paper' }),
        T('{신랑영문} & {신부영문}', 456, { font: 'Pinyon Script', size: 42, lh: 1.25, x: 10, w: 370 }),
        T('{날짜숫자}  ·  {영문시간}', 534, { font: 'Cormorant Garamond', size: 18, ls: 3 }),
        T('{예식장} {홀}', 570, { size: 13, ls: 1 }),
        T('신랑 {신랑}  ·  신부 {신부}', 650, { size: 15 }),
      ] };
      if (p === 'swans') return { h: 780, els: [
        S('inkswans', 110, 40, 170, 136),
        T('{신랑영문} & {신부영문}', 186, { font: 'Cormorant Garamond', size: 30, ls: 2, x: 10, w: 370 }),
        T('두 사람이 하나의 길을 걷습니다', 236, { size: 13, ls: 2 }),
        IMG(75, 290, 240, 300, { fx: 'mono', border: 1, borderColor: '#2f3b35' }),
        T('{날짜숫자}  ·  {영문시간}', 624, { font: 'Cormorant Garamond', size: 18, ls: 3 }),
        T('{예식장} {홀}', 660, { size: 13, ls: 1 }),
        T('신랑 {신랑}  ·  신부 {신부}', 716, { size: 15 }),
      ] };
      if (p === 'fullbleed') return { h: 780, bg: '#1c1a18', els: [
        IMG(0, 0, 390, 780),
        SH('rect', 0, 0, 390, 780, { fill: '#000000', opacity: 0.24 }),
        T('WEDDING INVITATION', 56, { font: 'Cormorant Garamond', size: 13, ls: 6, color: '#ffffff' }),
        T('{신랑영문}\n{신부영문}', 548, { font: 'Bodoni Moda', size: 42, lh: 1.14, color: '#ffffff', tshadow: 'soft', x: 10, w: 370 }),
        SH('rect', 175, 664, 40, 1, { fill: '#ffffff' }),
        T('{날짜숫자}  ·  {영문시간}', 682, { font: 'Cormorant Garamond', size: 18, ls: 3, color: '#ffffff' }),
        T('{예식장} {홀}', 718, { size: 13, ls: 1, color: '#ffffff' }),
      ] };
      if (p === 'magazine') return { h: 780, bg: '#2a2725', els: [
        IMG(0, 0, 390, 780),
        SH('rect', 0, 0, 390, 780, { fill: '#000000', opacity: 0.18 }),
        T('WEDDING', 30, { font: 'Rozha One', size: 70, color: '#ffffff', lh: 1, ls: 2, x: 0, w: 390 }),
        T('ISSUE No.1  ·  {영문날짜}', 112, { font: 'Cormorant Garamond', size: 13, ls: 3, color: '#ffffff' }),
        T('{신랑영문}\n& {신부영문}', 540, Object.assign({ font: 'Bodoni Moda', size: 36, color: '#ffffff', lh: 1.12, x: 24, w: 342, tshadow: 'soft' }, L)),
        SH('rect', 26, 640, 338, 1, { fill: '#ffffff', opacity: 0.7 }),
        T('두 사람이 부부가 되는 날,\n그 첫 장면에 초대합니다', 656, Object.assign({ size: 13, color: '#ffffff', lh: 1.75, x: 26, w: 200 }, L)),
        T('{날짜숫자}\n{영문시간}', 656, { font: 'Cormorant Garamond', size: 16, color: '#ffffff', lh: 1.5, ls: 1, align: 'right', x: 234, w: 130 }),
        T('{예식장} {홀}', 726, Object.assign({ size: 12, color: '#ffffff', ls: 1, x: 26, w: 338 }, L)),
      ] };
      if (p === 'polaroid') return { h: 780, pattern: 'grid', patternOpacity: '0.5', els: [
        T("We're getting married!", 44, { font: 'Caveat', size: 34, color: 'theme' }),
        IMG(36, 118, 212, 252, { rot: -5, border: 10, borderColor: '#ffffff', shadow: true }),
        IMG(150, 322, 204, 244, { rot: 4, border: 10, borderColor: '#ffffff', shadow: true }),
        S('tape', 100, 104, 84, 27, { rot: -9, opacity: 0.8 }),
        S('tape', 214, 308, 84, 27, { rot: 7, opacity: 0.8 }),
        S('heart', 298, 150, 42, 38, { rot: 14 }),
        S('sparkle', 56, 470, 32, 32),
        T('{신랑} ♥ {신부}', 606, { size: 28, weight: 700 }),
        T('{날짜} {요일} {시간}', 660, { size: 19 }),
        T('{예식장} {홀}', 694, { size: 18 }),
      ] };
      if (p === 'film') return { h: 780, els: [
        SH('rect', 34, 40, 150, 618, { fill: '#1b1a18' }),
        IMG(46, 58, 126, 176, { fx: 'film' }),
        T('▸ 01', 237, Object.assign({ font: 'Noto Sans KR', size: 9, ls: 2, color: '#e0a94a', x: 46, w: 126 }, L)),
        IMG(46, 258, 126, 176, { fx: 'film' }),
        T('▸ 02', 437, Object.assign({ font: 'Noto Sans KR', size: 9, ls: 2, color: '#e0a94a', x: 46, w: 126 }, L)),
        IMG(46, 458, 126, 176, { fx: 'film' }),
        T('▸ 03', 637, Object.assign({ font: 'Noto Sans KR', size: 9, ls: 2, color: '#e0a94a', x: 46, w: 126 }, L)),
        T('OUR\nWEDDING\nDAY', 52, Object.assign({ font: 'Anton', size: 44, lh: 1.08, color: 'theme', x: 208, w: 176 }, L)),
        T('{신랑영문}\n& {신부영문}', 226, Object.assign({ font: 'Caveat', size: 32, lh: 1.1, x: 208, w: 176 }, L)),
        SH('rect', 210, 320, 40, 2),
        T('{날짜숫자}\n{요일}\n{영문시간}', 340, Object.assign({ font: 'Cormorant Garamond', size: 19, lh: 1.5, ls: 1, x: 208, w: 176 }, L)),
        T('{예식장}\n{홀}', 452, Object.assign({ size: 14, lh: 1.7, x: 208, w: 176 }, L)),
        T('신랑 {신랑}  ·  신부 {신부}', 688, { size: 16 }),
        T('두 사람의 첫 장면에 초대합니다', 722, { size: 13, ls: 1 }),
      ] };
      if (p === 'twocut') return { h: 760, els: [
        T('우리 결혼합니다', 58, { size: 14, ls: 6 }),
        T('{신랑영문} & {신부영문}', 88, { font: 'Cormorant Garamond', size: 30, ls: 1, color: 'theme', x: 10, w: 370 }),
        IMG(24, 160, 166, 330, { mask: 'arch' }),
        IMG(200, 160, 166, 330, { mask: 'arch' }),
        T('신랑\n{신랑}', 512, { x: 24, w: 166, size: 17, lh: 1.6 }),
        T('신부\n{신부}', 512, { x: 200, w: 166, size: 17, lh: 1.6 }),
        S('heart', 184, 536, 22, 20),
        S('flourish', 120, 600, 150, 25),
        T('{날짜} {요일} {시간}', 646, { size: 15 }),
        T('{예식장} {홀}', 676, { size: 14 }),
      ] };
      if (p === 'circle') return { h: 760, pattern: 'wash', els: [
        T('SAVE THE DATE', 62, { font: 'Cormorant Garamond', size: 14, ls: 6, color: 'theme' }),
        SH('ellipse', 35, 108, 320, 320, { fill: 'paper', border: 1, borderColor: 'theme' }),
        IMG(49, 122, 292, 292, { mask: 'oval' }),
        S('sparkle', 318, 112, 32, 32),
        S('sparkle', 36, 392, 22, 22),
        T('{신랑영문} & {신부영문}', 456, { font: 'Yeseva One', size: 29, color: 'theme', lh: 1.25, x: 10, w: 370 }),
        T('{영문날짜}', 522, { font: 'Cormorant Garamond', size: 19, ls: 2 }),
        T('{요일} {시간}', 554, { size: 14 }),
        SH('rect', 175, 598, 40, 1),
        T('{예식장} {홀}', 618, { size: 14 }),
        T('신랑 {신랑}  ·  신부 {신부}', 668, { size: 15 }),
      ] };
      if (p === 'ticket') return { h: 780, bg: '#1e1e1e', els: [
        SH('rect', 24, 34, 342, 712, { fill: 'paper', radius: 14 }),
        IMG(40, 50, 310, 330, { radius: 6 }),
        T('ADMIT TWO', 392, { font: 'Anton', size: 56, color: 'theme', ls: 2, lh: 1.1, x: 40, w: 310 }),
        T('· · · · · · · · · · · · · · · · · · · · · · · · · · · ·', 472, { font: 'Noto Sans KR', size: 12, x: 40, w: 310, color: '#8a8378' }),
        SH('ellipse', 12, 469, 24, 24, { fill: '#1e1e1e' }),
        SH('ellipse', 354, 469, 24, 24, { fill: '#1e1e1e' }),
        T('DATE', 506, Object.assign({ size: 10, ls: 3, color: '#8a8378', x: 46, w: 140 }, L)),
        T('{날짜숫자}', 522, Object.assign({ font: 'Bodoni Moda', size: 21, x: 46, w: 160 }, L)),
        T('TIME', 506, Object.assign({ size: 10, ls: 3, color: '#8a8378', x: 216, w: 130 }, L)),
        T('{영문시간}', 522, Object.assign({ font: 'Bodoni Moda', size: 21, x: 216, w: 130 }, L)),
        T('VENUE', 572, Object.assign({ size: 10, ls: 3, color: '#8a8378', x: 46, w: 140 }, L)),
        T('{예식장} {홀}', 589, Object.assign({ size: 15, weight: 700, x: 46, w: 300 }, L)),
        T('STARRING', 632, Object.assign({ size: 10, ls: 3, color: '#8a8378', x: 46, w: 140 }, L)),
        T('{신랑영문} & {신부영문}', 648, Object.assign({ font: 'Bodoni Moda', size: 22, x: 46, w: 300 }, L)),
        T('NO. {날짜숫자}  ·  {신랑} ♥ {신부}', 708, { size: 10, ls: 3, color: '#8a8378', x: 40, w: 310 }),
      ] };
      if (p === 'times') return { h: 790, els: [
        SH('rect', 24, 38, 342, 2),
        T('The Wedding Times', 46, { font: 'Gloock', size: 35, lh: 1.3, x: 6, w: 378 }),
        SH('rect', 24, 100, 342, 1),
        T('VOL. 1  ·  {영문날짜}  ·  SPECIAL EDITION', 107, { font: 'Cormorant Garamond', size: 11, ls: 2, x: 10, w: 370 }),
        SH('rect', 24, 131, 342, 2),
        T('{신랑영문} & {신부영문}\nARE GETTING MARRIED', 148, { font: 'Abril Fatface', size: 23, lh: 1.3, x: 10, w: 370 }),
        IMG(24, 226, 342, 300, { fx: 'halftone' }),
        T('“서로의 가장 좋은 소식이 되기로 했습니다”', 544, { size: 15, weight: 700 }),
        SH('rect', 24, 584, 342, 1),
        T('WHEN', 600, Object.assign({ font: 'Cormorant Garamond', size: 12, ls: 4, x: 24, w: 160 }, L)),
        T('{날짜} {요일}\n{시간}', 620, Object.assign({ size: 14, lh: 1.7, x: 24, w: 160 }, L)),
        SH('rect', 194, 600, 1, 76),
        T('WHERE', 600, Object.assign({ font: 'Cormorant Garamond', size: 12, ls: 4, x: 208, w: 158 }, L)),
        T('{예식장}\n{홀}', 620, Object.assign({ size: 14, lh: 1.7, x: 208, w: 158 }, L)),
        SH('rect', 24, 694, 342, 2),
        T('신랑 {신랑}  ·  신부 {신부}', 712, { size: 15 }),
      ] };
      if (p === 'minimal') return { h: 760, els: [
        T('{신랑영문}', 72, Object.assign({ font: 'Cormorant Garamond', size: 15, ls: 6, x: 34, w: 160 }, L)),
        T('{신부영문}', 72, { font: 'Cormorant Garamond', size: 15, ls: 6, align: 'right', x: 196, w: 160 }),
        IMG(75, 146, 240, 320),
        T('{날짜숫자}', 496, { font: 'Cormorant Garamond', size: 30, ls: 4 }),
        T('{요일} {시간}', 546, { size: 13, ls: 2 }),
        T('{예식장} {홀}', 572, { size: 13, ls: 1 }),
        SH('rect', 194, 620, 1, 46, { fill: '#222222' }),
        T('{신랑}  그리고  {신부}', 690, { size: 15, ls: 2 }),
      ] };
      if (p === 'midnight') return { h: 780, tone: 'dark', els: [
        S('sparkle', 44, 150, 22, 22, { color: GOLD }),
        S('sparkle', 322, 176, 30, 30, { color: GOLD }),
        S('sparkle', 338, 560, 18, 18, { color: GOLD }),
        T('TOGETHER WITH THEIR FAMILIES', 58, { font: 'Cormorant Garamond', size: 12, ls: 4, color: GOLD }),
        T('{신랑영문} & {신부영문}', 86, { font: 'Pinyon Script', size: 44, color: GOLD, lh: 1.25, x: 10, w: 370 }),
        IMG(72, 196, 246, 336, { mask: 'arch' }),
        S('arch', 54, 176, 282, 374, { color: GOLD }),
        T('{날짜숫자}  ·  {영문시간}', 584, { font: 'Cormorant Garamond', size: 19, ls: 3 }),
        T('{예식장} {홀}', 622, { size: 13, ls: 1 }),
        SH('rect', 175, 668, 40, 1, { fill: GOLD }),
        T('{신랑}  ·  {신부}', 690, { size: 16, ls: 1 }),
      ] };
      return { h: 720, pattern: 'stripe', texture: 'velvet', els: [
        IMG(95, 170, 200, 262, { mask: 'oval', border: 6, borderColor: '#ffffff', shadow: true }),
        S('satinbow', 128, 78, 134, 160, { shadow: true }),
        T('{신랑영문} & {신부영문}', 468, { font: 'Great Vibes', size: 40, color: '#ffffff', lh: 1.3 }),
        T('{날짜숫자}', 536, { font: 'Cormorant Garamond', size: 19, color: '#ffffff', ls: 4 }),
        T('{예식장} {홀}', 574, { size: 13, color: '#ffffff', ls: 1 }),
      ] };
    } },
    greeting: { name: '인사말', desc: '초대 문구와 두 사람 이름', make: () => ({ h: 580, els: [
      S('flourish', 120, 56, 150, 25), ttl('소중한 분들을 초대합니다', 96),
      S('sprig', 182, 152, 26, 52),
      T('서로 다른 길을 걸어온 두 사람이\n이제 같은 길을 함께 걸으려 합니다.\n\n귀한 걸음 하시어\n저희의 시작을 축복해 주시면\n더없는 기쁨으로 간직하겠습니다.', 226, { lh: 2 }),
      T('○○○ · ○○○의 아들  {신랑}\n○○○ · ○○○의 딸  {신부}', 464, { size: 16, lh: 2 }),
    ] }) },
    gallery: { name: '갤러리', desc: '사진을 콜라주처럼 붙여 꾸밉니다', make: () => ({ h: 620, els: [
      ttl('우리의 순간들', 92),
      IMG(34, 162, 172, 204, Object.assign({ rot: -4 }, polaroid)),
      IMG(188, 196, 166, 190, Object.assign({ rot: 5 }, polaroid)),
      IMG(52, 374, 164, 192, Object.assign({ rot: 3 }, polaroid)),
      IMG(200, 400, 152, 172, Object.assign({ rot: -5 }, polaroid)),
      S('tape', 84, 150, 72, 24, { rot: -8, opacity: 0.75 }),
      S('tape', 236, 186, 72, 24, { rot: 9, opacity: 0.75 }),
      S('heart', 316, 150, 34, 31, { rot: 14 }),
      S('sparkle', 28, 548, 28, 28),
    ] }) },
    photobook: { name: '포토북', desc: '사진 여러 장을 넘겨 보는 사진첩 (장수 제한 없음)', make: () => ({ h: 640, els: [
      ttl('우리의 순간들', 76),
      W('photobook', 30, 140, 330, 450, { photos: [] }),
    ] }) },
    heartgallery: { name: '하트 갤러리', desc: '사진 열한 장을 하트 모양으로 모읍니다', make: () => ({ h: 500, els: [
      ttl('우리의 순간들', 76),
      IMG(102, 150, 62, 62),
      IMG(226, 150, 62, 62),
      IMG(40, 212, 62, 62),
      IMG(102, 212, 62, 62),
      IMG(164, 212, 62, 62),
      IMG(226, 212, 62, 62),
      IMG(288, 212, 62, 62),
      IMG(102, 274, 62, 62),
      IMG(164, 274, 62, 62),
      IMG(226, 274, 62, 62),
      IMG(164, 336, 62, 62),
      S('linebow', 160, 408, 70, 56),
    ] }) },
    calendar: { name: '캘린더', desc: '예식일 달력과 카운트다운', make: () => ({ h: 600, els: [
      T('{날짜} {요일} {시간}', 94, { size: 17 }),
      W('calendar', 50, 150, 290, 260),
      W('countdown', 55, 440, 280, 72),
      T('{신랑} ♥ {신부}의 결혼식  {디데이}', 530, { size: 14 }),
    ] }) },
    dday: { name: '디데이', desc: '예식까지 남은 시간', make: () => ({ h: 260, els: [
      T('{디데이}', 84, { size: 26, color: 'theme', weight: 700 }),
      W('countdown', 55, 150, 280, 72),
    ] }) },
    location: { name: '오시는 길', desc: '예식장 · 주소 · 지도 앱 버튼', make: () => ({ h: 400, els: [
      ttl('오시는 길', 92),
      T('{예식장} {홀}', 156, { size: 17, weight: 700 }),
      T('{주소}', 190, { size: 14 }),
      W('map', 30, 250, 330, 48),
      W('addrcopy', 120, 314, 150, 40, { variant: 'outline' }),
    ] }) },
    accounts: { name: '마음 전하실 곳', desc: '계좌 안내 (누르면 계좌가 열립니다)', make: () => ({ h: 350, els: [
      ttl('마음 전하실 곳', 92),
      T('참석이 어려우신 분들을 위해\n계좌번호를 기재하였습니다.\n너그러운 마음으로 양해 부탁드립니다.', 148, { size: 14, lh: 1.9 }),
      W('accounts', 40, 254, 310, 52),
    ] }) },
    upload: { name: '하객 사진 올리기', desc: '예식이 시작되면 하객이 사진을 보냅니다', make: () => ({ h: 360, els: [
      ttl('오늘의 사진을 나눠주세요', 92),
      T('예식이 시작되면 하객분들이 찍은 사진을\n신랑·신부에게 보내실 수 있어요.', 150, { size: 14, lh: 1.9 }),
      W('upload', 70, 244, 250, 56),
      S('sparkle', 322, 228, 24, 24),
    ] }) },
    notice: { name: '안내 문구', desc: '자유롭게 쓰는 안내', make: () => ({ h: 240, els: [
      T('안내하실 내용을 적어 주세요.\n식사, 주차, 화환 안내 등을 넣을 수 있어요.', 100, { lh: 1.9 }),
    ] }) },
    closing: { name: '맺음말', desc: '감사 인사와 공유 버튼', make: () => ({ h: 330, els: [
      S('flourish', 120, 60, 150, 25),
      T('축하해 주셔서 감사합니다.\n서로 아끼고 존중하며 예쁘게 살겠습니다.', 106, { lh: 1.9 }),
      T('{신랑} · {신부} 드림', 196, { size: 16 }),
      W('share', 110, 252, 170, 40, { variant: 'outline' }),
    ] }) },
  };
  function makeBlock(kind, preset) {
    const b = BLOCKS[kind].make(preset || (D && D.preset) || 'cherry');
    b.id = uid();
    b.kind = kind; // 디자인을 바꿀 때 어느 블록인지 알아보는 데 씁니다
    b.name = BLOCKS[kind].name;
    if (preset && TWEAKS[preset]) Object.assign(b, TWEAKS[preset][kind]);
    return b;
  }
  function makeDesign(info, key) {
    const p = PRESETS[key];
    return {
      version: 1, preset: key, info,
      style: { theme: p.theme, bg: p.bg, ink: p.ink, font: p.font, size: 15, texture: p.texture },
      blocks: (BLOCK_ORDER[key] || ['intro', 'greeting', 'gallery', 'calendar', 'location', 'accounts', 'upload', 'closing']).map((k) => makeBlock(k, key)),
    };
  }

  /* ---------- 캔버스 ---------- */
  function renderCanvas() {
    const y = stage.scrollTop;
    phone.innerHTML = '';
    INV.applyStyle(phone, D);
    if (!D.blocks.length) phone.append(h('button', { class: 'addblk', text: '＋ 블록 추가', onclick: (ev) => blockMenu(ev.currentTarget, -1) }));
    D.blocks.forEach((b, i) => {
      const wrap = h('div', { class: 'blkwrap', 'data-id': b.id });
      const act = (a, label, title) => h('button', { 'data-a': a, text: label, title });
      wrap.append(
        h('div', { class: 'blkbar' },
          h('span', { class: 'nm', text: b.name || '블록' }),
          h('span', {}, act('up', '↑', '위로'), act('down', '↓', '아래로'), act('dup', '복제'), act('del', '삭제'))),
      );
      const node = INV.blockNode(b, D, { editor: true });
      b.els.forEach((e) => { if (e.lock) { const n = $(`.el[data-id="${e.id}"]`, node); if (n) n.classList.add('locked'); } });
      wrap.append(node,
        h('div', { class: 'blkresize', title: '끌어서 블록 높이 조절' }),
        h('button', { class: 'addblk', text: '＋ 블록 추가', onclick: (ev) => blockMenu(ev.currentTarget, i) }));
      phone.append(wrap);
    });
    drawSel();
    stage.scrollTop = y;
  }
  const wrapOf = (id) => $(`.blkwrap[data-id="${id}"]`, phone);
  const nodeOf = () => { const w = wrapOf(sel.b); return w && $(`.el[data-id="${sel.e}"]`, w); };

  function drawSel(guide) {
    phone.querySelectorAll('.selbox,.guide').forEach((n) => n.remove());
    phone.querySelectorAll('.blkwrap').forEach((w) => w.classList.toggle('sel', w.dataset.id === sel.b));
    const e = curEl(), node = nodeOf();
    if (!e || !node) return;
    const wrap = wrapOf(sel.b), blk = $('.blk', wrap);
    const box = h('div', { class: 'selbox' + (e.lock ? ' locked' : '') });
    Object.assign(box.style, {
      left: e.x + 'px', top: blk.offsetTop + e.y + 'px', width: e.w + 'px', height: node.offsetHeight + 'px',
      transform: e.rot ? `rotate(${e.rot}deg)` : '',
    });
    if (!e.lock) box.append(h('i', { class: 'hd se', 'data-h': 'se', title: '크기' }), h('i', { class: 'hd rot', 'data-h': 'rot', title: '회전' }));
    wrap.append(box);
    if (guide) wrap.append(h('div', { class: 'guide', style: `top:${blk.offsetTop}px;height:${blk.offsetHeight}px` }));
  }
  function select(b, e, keepTab) {
    if (sel.b === b && sel.e === e) return;
    sel = { b, e: e || null };
    if (!keepTab && tab !== 'layers') tab = 'edit';
    drawSel();
    renderPanel();
  }
  // 드래그 중에는 선택한 요소 하나만 다시 그립니다
  function refreshNode() {
    const old = nodeOf(), e = curEl();
    if (!old || !e) return;
    old.replaceWith(INV.elNode(e, D, { editor: true }));
  }
  function drag(onMove, onEnd) {
    const mv = (m) => { m.preventDefault(); onMove(m); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); onEnd(); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function startMove(ev) {
    const e = curEl();
    if (!e || e.lock) return;
    const sx = ev.clientX, sy = ev.clientY, ox = e.x, oy = e.y;
    let moved = false;
    drag((m) => {
      const dx = m.clientX - sx, dy = m.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      let x = Math.round(ox + dx), g = false;
      if (!m.altKey && Math.abs(x + e.w / 2 - BASE_W / 2) < 5) { x = Math.round((BASE_W - e.w) / 2); g = true; } // 가로 가운데에 달라붙기
      e.x = x; e.y = Math.round(oy + dy);
      const n = nodeOf();
      n.style.left = e.x + 'px'; n.style.top = e.y + 'px';
      drawSel(g);
    }, () => { if (moved) commit(); });
  }
  function startHandle(ev, kind) {
    const e = curEl(), node = nodeOf();
    if (!e || !node) return;
    ev.preventDefault();
    const r = node.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const sx = ev.clientX, sy = ev.clientY;
    const w0 = e.w, h0 = node.offsetHeight, x0 = e.x, y0 = e.y;
    const a = ((e.rot || 0) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    let moved = false;
    drag((m) => {
      moved = true;
      if (kind === 'rot') {
        let ang = (Math.atan2(m.clientY - cy, m.clientX - cx) * 180) / Math.PI + 90;
        if (ang > 180) ang -= 360;
        if (m.shiftKey) ang = Math.round(ang / 15) * 15;
        else for (const s of [-180, -90, 0, 90, 180]) if (Math.abs(ang - s) < 4) ang = s;
        e.rot = Math.round(ang) === -180 ? 180 : Math.round(ang);
      } else {
        const dx = m.clientX - sx, dy = m.clientY - sy;
        let w = Math.max(16, w0 + dx * cos + dy * sin), hh = Math.max(8, h0 - dx * sin + dy * cos);
        if (e.type === 'text') hh = h0;
        else {
          const keep = e.type === 'sticker' || e.type === 'emoji' ? !m.shiftKey : m.shiftKey; // 스티커는 비율 유지(Shift로 해제)
          if (keep) { const s = Math.max(w / w0, hh / h0); w = w0 * s; hh = h0 * s; }
        }
        // 회전한 상태에서도 왼쪽 위 모서리가 제자리에 있도록 중심을 옮깁니다
        const dw = w - w0, dh = hh - h0;
        const ncx = x0 + w0 / 2 + (dw / 2) * cos - (dh / 2) * sin, ncy = y0 + h0 / 2 + (dw / 2) * sin + (dh / 2) * cos;
        e.w = Math.round(w);
        if (e.type !== 'text') e.h = Math.round(hh);
        e.x = Math.round(ncx - w / 2); e.y = Math.round(ncy - hh / 2);
      }
      refreshNode();
      drawSel();
    }, () => { if (moved) commit(); });
  }
  function startBlockResize(ev, id) {
    const b = blockOf(id), sy = ev.clientY, h0 = b.h, blk = $('.blk', wrapOf(id));
    let moved = false;
    drag((m) => { moved = true; b.h = Math.max(80, Math.round(h0 + m.clientY - sy)); blk.style.height = b.h + 'px'; drawSel(); },
      () => { if (moved) commit(); });
  }

  phone.addEventListener('pointerdown', (ev) => {
    if (ev.button) return;
    const hd = ev.target.closest('.hd');
    if (hd) return startHandle(ev, hd.dataset.h);
    const wrap = ev.target.closest('.blkwrap');
    if (!wrap || ev.target.closest('.addblk')) return;
    const id = wrap.dataset.id;
    if (ev.target.closest('.blkresize')) { select(id, null); return startBlockResize(ev, id); }
    if (ev.target.closest('.blkbar')) { if (!ev.target.closest('button')) select(id, null); return; }
    const el = ev.target.closest('.el');
    if (el) { select(id, el.dataset.id); startMove(ev); } else if (ev.target.closest('.blk')) select(id, null);
  });
  phone.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.blkbar button');
    if (!btn) return;
    const id = btn.closest('.blkwrap').dataset.id, i = D.blocks.findIndex((b) => b.id === id), a = btn.dataset.a;
    if (a === 'up' && i > 0) D.blocks.splice(i - 1, 0, D.blocks.splice(i, 1)[0]);
    else if (a === 'down' && i < D.blocks.length - 1) D.blocks.splice(i + 1, 0, D.blocks.splice(i, 1)[0]);
    else if (a === 'dup') {
      const c = JSON.parse(JSON.stringify(D.blocks[i]));
      c.id = uid(); c.els.forEach((e) => { e.id = uid(); });
      D.blocks.splice(i + 1, 0, c);
      sel = { b: c.id, e: null };
    } else if (a === 'del') {
      if (!confirm(`"${D.blocks[i].name || '블록'}" 블록을 삭제할까요?`)) return;
      D.blocks.splice(i, 1);
      sel = { b: (D.blocks[i] || D.blocks[i - 1] || {}).id || null, e: null };
    } else return;
    commit();
  });
  phone.addEventListener('dblclick', (ev) => {
    const e = curEl();
    if (!e || !ev.target.closest('.el')) return;
    if (e.type === 'text') { tab = 'edit'; renderPanel(); const ta = $('textarea', panel); if (ta) { ta.focus(); ta.select(); } }
    else if (e.type === 'image') replaceImage(e);
  });

  /* ---------- 팝오버 ---------- */
  function openPop(anchor, build) {
    pop.innerHTML = '';
    pop.classList.remove('wide');
    build(pop);
    pop.hidden = false;
    const r = anchor.getBoundingClientRect();
    pop.style.left = clamp(r.left, 8, window.innerWidth - pop.offsetWidth - 8) + 'px';
    const below = r.bottom + 6;
    pop.style.top = (below + pop.offsetHeight > window.innerHeight - 8 ? Math.max(8, r.top - pop.offsetHeight - 6) : below) + 'px';
  }
  const closePop = () => { pop.hidden = true; };
  document.addEventListener('pointerdown', (ev) => {
    if (!pop.hidden && !ev.target.closest('#pop') && !ev.target.closest('[data-add]') && !ev.target.closest('.addblk')) closePop();
  }, true);

  function blockMenu(anchor, after) {
    openPop(anchor, (p) => {
      const m = h('div', { class: 'menu' });
      Object.keys(BLOCKS).forEach((k) => m.append(h('button', { onclick: () => {
        const b = makeBlock(k);
        D.blocks.splice(after + 1, 0, b);
        sel = { b: b.id, e: null };
        closePop(); commit();
        const w = wrapOf(b.id); if (w) w.scrollIntoView({ block: 'center', behavior: 'smooth' });
      } }, BLOCKS[k].name, h('small', { text: BLOCKS[k].desc }))));
      p.append(m);
    });
  }

  /* ---------- 추천 문구 ---------- */
  // {신랑} 같은 자리는 예식 정보로 바뀝니다. 고른 뒤 자유롭게 고쳐 쓰면 됩니다.
  const PHRASES = {
    intro: ['인트로', [
      '{신랑} 그리고 {신부}\n결혼합니다',
      '저희 두 사람의 결혼식에 초대합니다',
      '우리, 결혼합니다',
      '{날짜} {요일}\n두 사람이 하나가 됩니다',
      '오래 기다려 온 날에\n소중한 분들을 모십니다',
      '사랑으로 가득 채운 날,\n함께해 주세요',
      'We are getting married',
      'Save the date\n{날짜숫자}',
      'The wedding of\n{신랑영문} & {신부영문}',
      'Together with their families\n{신랑영문} and {신부영문}\ninvite you to celebrate their wedding',
    ]],
    greeting: ['인사말', [
      '서로 다른 길을 걸어온 두 사람이\n이제 같은 길을 함께 걸으려 합니다.\n\n귀한 걸음 하시어\n저희의 시작을 축복해 주시면\n더없는 기쁨으로 간직하겠습니다.',
      '봄처럼 다가온 사람과\n평생을 약속하려 합니다.\n\n저희 두 사람이 사랑의 이름으로\n지켜 나갈 수 있도록\n앞날을 축복해 주시면 감사하겠습니다.',
      '함께 있을 때 가장 나다운 사람,\n그런 사람을 만나 결혼합니다.\n\n바쁘시더라도 오셔서\n따뜻한 마음으로 지켜봐 주세요.',
      '오랜 시간 곁을 지켜 준 서로에게\n이제 평생의 약속을 하려 합니다.\n\n저희의 첫걸음에 함께해 주시면\n큰 힘이 되겠습니다.',
      '두 사람이 만나 사랑을 하고,\n그 사랑으로 한 가정을 이루려 합니다.\n\n부디 오셔서 자리를 빛내 주시고\n기쁨을 함께 나누어 주세요.',
    ]],
    closing: ['맺음말', [
      '축하해 주셔서 감사합니다.\n서로 아끼고 존중하며 예쁘게 살겠습니다.',
      '보내 주신 마음 오래 간직하며\n행복하게 잘 살겠습니다.',
      '귀한 걸음 해 주셔서 감사합니다.\n받은 사랑, 살면서 갚아 나가겠습니다.',
      '함께해 주신 모든 분께\n진심으로 감사드립니다.',
      '오늘의 마음 잊지 않고\n늘 처음처럼 사랑하겠습니다.',
      '멀리서 마음으로 축하해 주시는 분들께도\n깊이 감사드립니다.',
      'Thank you for being part of our day',
      'With love,\n{신랑영문} & {신부영문}',
    ]],
  };
  function phraseMenu(anchor, start, onPick) {
    openPop(anchor, (p) => {
      p.classList.add('wide');
      const tabs = h('div', { class: 'row' }), list = h('div', { class: 'menu phr' });
      const show = (key) => {
        tabs.innerHTML = ''; list.innerHTML = '';
        Object.keys(PHRASES).forEach((k) => tabs.append(chip(PHRASES[k][0], () => show(k), k === key ? 'on' : '')));
        PHRASES[key][1].forEach((t) => list.append(h('button', { type: 'button', text: INV.fillText(t, D.info), onclick: () => { closePop(); onPick(t); } })));
      };
      show(start);
      p.append(h('div', { class: 'ttl', text: '추천 문구 · 고르면 지금 문구가 바뀝니다' }), tabs, list);
    });
  }

  /* ---------- 요소 추가 ---------- */
  // 요소를 넣을 블록: 선택한 블록, 없으면 화면 가운데에 보이는 블록
  function targetBlock() {
    if (blockOf(sel.b)) return blockOf(sel.b);
    const s = stage.getBoundingClientRect(), mid = (s.top + s.bottom) / 2;
    for (const w of phone.querySelectorAll('.blkwrap')) { const r = w.getBoundingClientRect(); if (r.top <= mid && r.bottom >= mid) return blockOf(w.dataset.id); }
    return D.blocks[0];
  }
  function addEl(e) {
    const b = targetBlock();
    if (!b) { INV.toast('먼저 블록을 추가해 주세요'); return; }
    const hh = e.h || 40;
    const blk = $('.blk', wrapOf(b.id)), r = blk.getBoundingClientRect(), s = stage.getBoundingClientRect();
    const top = Math.max(r.top, s.top), bot = Math.min(r.bottom, s.bottom);
    const mid = bot > top ? (top + bot) / 2 - r.top : b.h / 2; // 지금 화면에 보이는 부분의 가운데
    e.id = uid();
    e.x = Math.round((BASE_W - e.w) / 2);
    e.y = Math.round(clamp(mid - hh / 2, 0, Math.max(0, b.h - hh)));
    b.els.push(e);
    sel = { b: b.id, e: e.id };
    tab = 'edit';
    commit();
  }
  function stickerSize(kind) {
    const v = STICKERS[kind].vb.split(' ').map(Number);
    return { w: 100, h: Math.round((100 * v[3]) / v[2]) };
  }
  const EMOJI = ['💐', '🌸', '🌷', '🕊️', '💍', '🥂', '✨', '🎀', '💌', '🤍', '❤️', '🌿', '🍰', '📷', '🎉'];
  const SHAPES = [['rect', '사각형', '카드나 바탕으로'], ['ellipse', '원', '동그란 바탕으로'], ['line', '선', '구분선으로'], ['heart', '하트', '사진 뒤 바탕이나 포인트로'], ['arch', '아치', '문 모양 바탕으로'], ['scallop', '가리비 카드', '레이스 종이 같은 글 바탕으로']];

  $('#addbar').addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-add]');
    if (!btn) return;
    const kind = btn.dataset.add;
    if (kind === 'text') { closePop(); addEl({ type: 'text', text: '문구를 입력하세요', w: 260, size: 16, align: 'center' }); }
    else if (kind === 'image') { closePop(); pickImage((im) => addEl(Object.assign({ type: 'image', src: im.src }, fitSize(im, 220, 300)))); }
    else if (kind === 'sticker') openPop(btn, (p) => {
      [['art', '질감 그림 (글자 그림 · 망점 · 십자수)'], ['real', '실물 소재 (원래 색 그대로)'], ['doodle', '두들 (원래 색 그대로)'], ['lace', '레이스 (색 변경 가능)'], ['ink', '손그림 (색 변경 가능)'], [undefined, '기본 (색 변경 가능)']].forEach(([grp, title]) => {
        const g = h('div', { class: 'stk' });
        Object.keys(STICKERS).filter((k) => STICKERS[k].g === grp).forEach((k) => {
          const b = h('button', { title: STICKERS[k].name, onclick: () => { closePop(); addEl(Object.assign({ type: 'sticker', kind: k, color: 'theme' }, stickerSize(k))); } });
          b.style.color = D.style.theme;
          b.innerHTML = INV.stickerSvg(k).replace('preserveAspectRatio="none"', '');
          g.append(b);
        });
        p.append(h('div', { class: 'ttl', text: title }), g);
      });
      p.append(h('div', { class: 'ttl', text: '이모지' }));
      const g2 = h('div', { class: 'stk' });
      EMOJI.forEach((c) => g2.append(h('button', { text: c, onclick: () => { closePop(); addEl({ type: 'emoji', char: c, w: 60, h: 60 }); } })));
      p.append(g2, h('p', { class: 'hint', style: 'margin:8px 2px 0', text: '갖고 있는 PNG 스티커는 "＋ 사진"으로 넣을 수 있습니다. 투명 배경이 그대로 유지됩니다.' }));
    });
    else if (kind === 'shape') openPop(btn, (p) => {
      p.append(h('div', { class: 'ttl', text: '도형' }));
      const g = h('div', { class: 'stk shp' });
      SHAPES.forEach(([k, name, desc]) => {
        // 실제로 그려지는 모양을 작게 보여 줍니다
        const pv = k === 'line' ? { kind: 'rect', w: 40, h: 2, y: 19 } : { kind: k, w: k === 'arch' ? 30 : 40, h: k === 'heart' ? 37 : 40, x: k === 'arch' ? 5 : 0, radius: k === 'rect' ? 6 : 0 };
        const node = INV.elNode(Object.assign({ id: 'pv', type: 'shape', x: 0, y: 0, fill: D.style.theme }, pv), D, { editor: true });
        g.append(h('button', { title: name + ' · ' + desc, onclick: () => { closePop(); addEl(k === 'line' ? { type: 'shape', kind: 'rect', w: 200, h: 2, fill: 'theme' } : k === 'scallop' ? { type: 'shape', kind: k, w: 290, h: 360, fill: '#ffffff' } : { type: 'shape', kind: k, w: 140, h: k === 'heart' ? 129 : k === 'arch' ? 190 : 140, fill: 'theme', radius: k === 'rect' ? 14 : 0, opacity: k === 'heart' ? 1 : 0.25 }); } },
          h('span', { class: 'pvbox' }, node), h('small', { text: name })));
      });
      p.append(g);
    });
    else if (kind === 'widget') openPop(btn, (p) => {
      const m = h('div', { class: 'menu' });
      Object.keys(WIDGETS).forEach((k) => m.append(h('button', { text: WIDGETS[k].name, onclick: () => { closePop(); addEl({ type: 'widget', kind: k, w: WIDGETS[k].w, h: WIDGETS[k].h }); } })));
      p.append(m);
    });
  });

  /* ---------- 사진 ---------- */
  function fitSize(im, maxW, maxH) {
    const s = Math.min(maxW / im.w, maxH / im.h, 1);
    return { w: Math.max(24, Math.round(im.w * s)), h: Math.max(24, Math.round(im.h * s)) };
  }
  // 큰 사진은 줄여서 올립니다. PNG는 투명 배경을 살리려고 PNG로 유지합니다.
  function shrink(file) {
    return new Promise((res, rej) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const s = Math.min(1, 1600 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        c.toBlob((blob) => (blob ? res({ blob, w: c.width, h: c.height }) : rej(new Error('변환 실패'))), type, 0.86);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('이미지를 읽지 못했습니다')); };
      img.src = url;
    });
  }
  async function uploadImage(file) {
    const { blob, w, h: hh } = await shrink(file);
    try {
      return { src: await INV.backend.uploadImage(blob, file.name), w, h: hh };
    } catch (err) {
      if (INV.backend.hosted) throw err;
      // 로컬 서버 없이 열었을 때: 사진을 design.json 안에 직접 담습니다
      const src = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
      INV.toast('로컬 서버가 없어 사진을 파일로 저장하지 못했습니다');
      return { src, w, h: hh };
    }
  }
  let onPick = null;
  function pickImage(cb) { onPick = cb; fileInput.value = ''; fileInput.click(); }
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files[0], cb = onPick;
    onPick = null;
    if (!f || !cb) return;
    try { INV.toast('사진을 넣는 중…'); cb(await uploadImage(f)); } catch (err) { INV.toast(err.message || '사진을 넣지 못했습니다'); }
  });
  function replaceImage(e) { pickImage((im) => { e.src = im.src; ['posX', 'posY', 'zoom', 'turn', 'flip'].forEach((k) => delete e[k]); commit(); }); }
  // 여러 장을 한꺼번에 골라 차례로 올립니다
  function pickImages(cb) {
    const input = h('input', { type: 'file', accept: 'image/*', multiple: true });
    input.addEventListener('change', async () => {
      const files = [...input.files], out = [];
      for (let i = 0; i < files.length; i++) {
        INV.toast(`사진을 넣는 중… (${i + 1}/${files.length})`);
        try { out.push(await uploadImage(files[i])); } catch (err) { INV.toast(err.message || '넣지 못한 사진이 있습니다'); }
      }
      if (out.length) cb(out);
    });
    input.click();
  }

  /* ---------- 사진 자르기 · 회전 ---------- */
  // o: 사진 정보({ src, posX, posY, zoom, turn, flip }), aw×ah: 지금 사진이 들어 있는 틀의 크기.
  // 휴대폰 갤러리의 자르기처럼 사진 전체 위에서 틀의 변과 모서리를 끌어 자릅니다.
  // lock이면 틀의 비율을 바꿀 수 없습니다(포토북처럼 칸 모양이 정해진 곳). done(비율)로 자른 모양의 가로÷세로를 알려 줍니다.
  function openCrop(o, aw, ah, done, lock) {
    const frameR = aw / ah;
    let R = lock ? frameR : null; // 고정 비율. null이면 자유
    let turn = +o.turn || 0, flip = !!o.flip, nat = null, nw = 0, nh = 0, s = 1;
    let r = null; // 자를 영역 { x, y, w, h } — 돌리고 뒤집은 사진 기준 픽셀
    const img = h('img', { src: o.src, alt: '', draggable: 'false' });
    const rect = h('div', { class: 'croprect' }, ['nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e'].map((c) => h('i', { class: 'ch ' + c, 'data-c': c })));
    const view = h('div', { class: 'cropview' }, img, rect);
    const ratios = h('div', { class: 'row' });
    const dims = () => {
      nw = turn % 180 ? nat.h : nat.w; nh = turn % 180 ? nat.w : nat.h;
      s = Math.min(Math.min(440, window.innerWidth - 84) / nw, Math.max(180, Math.min(460, window.innerHeight - 330)) / nh);
    };
    const minSide = () => Math.min(nw, nh) * 0.12;
    // 비율 q로 가운데(cx, cy) 둘레에 잡을 수 있는 가장 큰 틀. 지금 틀보다 커지지 않게 limW를 줄 수 있습니다
    const fit = (q, cx, cy, limW) => {
      let w = Math.min(nw, nh * q, limW || Infinity), hh = w / q;
      return { w, h: hh, x: clamp(cx - w / 2, 0, nw - w), y: clamp(cy - hh / 2, 0, nh - hh) };
    };
    const draw = () => {
      const dw = nw * s, dh = nh * s, iw = turn % 180 ? dh : dw, ih = turn % 180 ? dw : dh;
      view.style.width = dw + 'px'; view.style.height = dh + 'px';
      Object.assign(img.style, { width: iw + 'px', height: ih + 'px', left: (dw - iw) / 2 + 'px', top: (dh - ih) / 2 + 'px', transform: `${flip ? 'scaleX(-1) ' : ''}rotate(${turn}deg)` });
      Object.assign(rect.style, { left: r.x * s + 'px', top: r.y * s + 'px', width: r.w * s + 'px', height: r.h * s + 'px' });
      rect.classList.toggle('fixed', R != null);
    };
    const drawRatios = () => {
      ratios.innerHTML = '';
      if (lock) return;
      [['자유', null], ['처음 모양', frameR], ['1:1', 1], ['3:4', 3 / 4], ['4:3', 4 / 3], ['9:16', 9 / 16]].forEach(([label, q]) => {
        ratios.append(chip(label, () => {
          R = q;
          if (q != null && nat) r = fit(q, r.x + r.w / 2, r.y + r.h / 2, Math.max(r.w, r.h * q));
          drawRatios(); draw();
        }, (q == null ? R == null : R != null && Math.abs(R - q) < 0.001) ? 'on' : ''));
      });
    };
    view.addEventListener('pointerdown', (ev) => {
      if (!nat || !ev.target.closest('.croprect')) return;
      ev.preventDefault();
      const c = ev.target.dataset.c, st = Object.assign({}, r), sx = ev.clientX, sy = ev.clientY, mn = minSide();
      const move = (m) => {
        const dx = (m.clientX - sx) / s, dy = (m.clientY - sy) / s;
        if (!c) { r.x = clamp(st.x + dx, 0, nw - r.w); r.y = clamp(st.y + dy, 0, nh - r.h); } else if (R == null) {
          // 자유: 끄는 변만 움직입니다
          let x0 = st.x, y0 = st.y, x1 = st.x + st.w, y1 = st.y + st.h;
          if (c.includes('w')) x0 = clamp(st.x + dx, 0, x1 - mn);
          if (c.includes('e')) x1 = clamp(x1 + dx, x0 + mn, nw);
          if (c.includes('n')) y0 = clamp(st.y + dy, 0, y1 - mn);
          if (c.includes('s')) y1 = clamp(y1 + dy, y0 + mn, nh);
          r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        } else if (c.length === 2) {
          // 고정 비율: 맞은편 모서리를 잡아 두고 비율대로 크기를 바꿉니다
          const gx = c.includes('w') ? -1 : 1, gy = c.includes('n') ? -1 : 1;
          const ax = gx > 0 ? st.x : st.x + st.w, ay = gy > 0 ? st.y : st.y + st.h;
          const lim = Math.min(gx > 0 ? nw - ax : ax, (gy > 0 ? nh - ay : ay) * R);
          const w = clamp(Math.max(st.w + gx * dx, (st.h + gy * dy) * R), Math.min(mn, lim), lim);
          r.w = w; r.h = w / R; r.x = gx > 0 ? ax : ax - w; r.y = gy > 0 ? ay : ay - r.h;
        }
        draw();
      };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });
    const whole = () => { r = R == null ? { x: 0, y: 0, w: nw, h: nh } : fit(R, nw / 2, nh / 2); };
    const wrap = h('div', { class: 'cropwrap' });
    const close = () => wrap.remove();
    const tool = (icon, label, fn) => h('button', { type: 'button', class: 'ctool', title: label, onclick: () => { if (nat) fn(); } }, h('b', { text: icon }), h('span', { text: label }));
    wrap.append(h('div', { class: 'cropbox' },
      h('div', { class: 'crophead' },
        h('h3', { text: '사진 편집' }),
        h('button', { class: 'ctext', text: '원본 복원', onclick: () => { if (!nat) return; turn = 0; flip = false; dims(); whole(); draw(); } }),
        h('button', { class: 'ctext', text: '취소', onclick: close }),
        h('button', { class: 'ctext go', text: '적용', onclick: () => {
          if (!nat) return close();
          const q = r.w / r.h, z = Math.min(nw, nh * q) / r.w, pos = (v, room) => (room > 0.5 ? Math.round((v / room) * 1000) / 10 : 50);
          o.posX = pos(r.x, nw - r.w); o.posY = pos(r.y, nh - r.h);
          if (z > 1.005) o.zoom = Math.round(z * 1000) / 1000; else delete o.zoom;
          if (turn) o.turn = turn; else delete o.turn;
          if (flip) o.flip = true; else delete o.flip;
          close(); done(q);
        } })),
      h('div', { class: 'cropstage' }, view),
      h('div', { class: 'croptools' },
        tool('⇋', '좌우 뒤집기', () => { flip = !flip; r.x = nw - r.x - r.w; draw(); }),
        tool('↺', '왼쪽으로 돌리기', () => { turn = (turn + 270) % 360; dims(); whole(); draw(); }),
        tool('↻', '오른쪽으로 돌리기', () => { turn = (turn + 90) % 360; dims(); whole(); draw(); })),
      ratios,
      h('p', { class: 'hint', text: lock ? '틀을 끌어 옮기고 모서리를 끌어 크기를 바꿉니다. 이 칸은 모양이 정해져 있어 비율은 바뀌지 않습니다.' : '틀의 변이나 모서리를 끌어 자를 부분을 정합니다. 자른 모양대로 청첩장의 사진 모양도 바뀝니다.' })));
    wrap.addEventListener('pointerdown', (ev) => { if (ev.target === wrap) close(); });
    document.body.append(wrap);
    drawRatios();
    img.onload = () => {
      nat = { w: img.naturalWidth, h: img.naturalHeight };
      dims();
      const w = Math.min(nw, nh * frameR) / Math.max(1, +o.zoom || 1), hh = w / frameR; // 지금 잘려 있는 영역에서 시작
      r = { w, h: hh, x: ((o.posX == null ? 50 : +o.posX) / 100) * (nw - w), y: ((o.posY == null ? 50 : +o.posY) / 100) * (nh - hh) };
      draw();
    };
  }
  // 자른 모양에 맞춰 사진 요소의 크기를 바꿉니다: 넓이와 가운데 위치는 그대로 두고 가로세로 비율만 바뀝니다
  function reshapeImage(e, q) {
    const bw = 2 * (e.border || 0), iw = e.w - bw, ih = e.h - bw;
    if (Math.abs(iw / ih - q) < 0.01) return;
    const area = iw * ih, cx = e.x + e.w / 2, cy = e.y + e.h / 2;
    let w = Math.min(BASE_W - bw, Math.sqrt(area * q)), hh = w / q;
    e.w = Math.round(w + bw); e.h = Math.round(hh + bw);
    e.x = Math.round(cx - e.w / 2); e.y = Math.round(cy - e.h / 2);
  }

  /* ---------- 속성 패널: 입력 부품 ---------- */
  const put = (...nodes) => panel.append(...nodes.filter((n) => n != null)); // 조건부로 빠진 칸(null)은 건너뜁니다
  const F = (label, node) => h('label', { class: 'f' }, h('span', { text: label }), node);
  const sec = (text, extra) => h('div', { class: 'sec' }, h('span', { text }), extra);
  function inp(obj, key, o) {
    o = o || {};
    const numeric = o.type === 'number' || o.type === 'range';
    const i = h(o.area ? 'textarea' : 'input', { type: o.area ? null : o.type || 'text', min: o.min, max: o.max, step: o.step, placeholder: o.ph });
    i.value = obj[key] == null ? (o.def == null ? '' : o.def) : obj[key];
    i.addEventListener('input', () => {
      if (numeric) { if (i.value === '' || isNaN(+i.value)) return; obj[key] = +i.value; }
      else if (i.value === '' && o.del) delete obj[key];
      else obj[key] = i.value;
      live();
    });
    i.addEventListener('change', () => commit(false));
    return i;
  }
  function pick(obj, key, options, o) {
    o = o || {};
    const s = h('select', {}, options.map(([v, label]) => h('option', { value: v, text: label })));
    s.value = obj[key] == null ? (o.def == null ? '' : o.def) : obj[key];
    s.addEventListener('change', () => {
      const v = o.num ? +s.value : s.value;
      if (v === '' && !o.keepEmpty) delete obj[key]; else obj[key] = v;
      commit(o.rerender === true);
    });
    return s;
  }
  function colr(obj, key, o) {
    o = o || {};
    const v = obj[key];
    const ci = h('input', { type: 'color' });
    ci.value = /^#[0-9a-f]{6}$/i.test(v || '') ? v : v === 'theme' || v === 'main' ? D.style.theme : v === 'paper' ? D.style.bg : o.def || '#3b3331';
    ci.addEventListener('input', () => { obj[key] = ci.value; live(); });
    ci.addEventListener('change', () => commit(true));
    const wrap = h('div', { class: 'colr' }, ci);
    if (o.theme !== false) wrap.append(h('button', { type: 'button', class: 'chip' + (v === 'theme' ? ' on' : ''), text: '테마색', onclick: () => { obj[key] = 'theme'; commit(true); } }));
    if (o.none) wrap.append(h('button', { type: 'button', class: 'chip' + (!v ? ' on' : ''), text: o.none, onclick: () => { delete obj[key]; commit(true); } }));
    return wrap;
  }
  function chk(obj, key, label) {
    const c = h('input', { type: 'checkbox' });
    c.checked = !!obj[key];
    c.addEventListener('change', () => { if (c.checked) obj[key] = true; else delete obj[key]; commit(false); });
    return h('label', { class: 'chk' }, c, label);
  }
  const chip = (text, fn, cls) => h('button', { type: 'button', class: 'chip ' + (cls || ''), text, onclick: fn });

  function elName(e) {
    if (e.type === 'text') return INV.fillText(e.text, D.info).replace(/\s+/g, ' ').trim().slice(0, 18) || '빈 문구';
    if (e.type === 'image') return e.src ? '사진' : '사진 (비어 있음)';
    if (e.type === 'sticker') return (STICKERS[e.kind] || {}).name || '스티커';
    if (e.type === 'emoji') return e.char;
    if (e.type === 'shape') return { ellipse: '원', heart: '하트', arch: '아치', scallop: '가리비 카드' }[e.kind] || (e.h <= 4 ? '선' : '사각형');
    return (WIDGETS[e.kind] || {}).name || '기능';
  }
  const KIND = { text: '문구', image: '사진', sticker: '스티커', emoji: '이모지', shape: '도형', widget: '기능' };

  function reorder(to) {
    const b = blockOf(sel.b), i = b.els.findIndex((e) => e.id === sel.e);
    const j = to === 'front' ? b.els.length - 1 : to === 'back' ? 0 : clamp(i + to, 0, b.els.length - 1);
    if (i === j) return;
    b.els.splice(j, 0, b.els.splice(i, 1)[0]);
    commit();
  }
  function removeEl() {
    const b = blockOf(sel.b);
    if (!b || !sel.e) return;
    b.els = b.els.filter((e) => e.id !== sel.e);
    sel.e = null;
    commit();
  }
  function duplicateEl(src) {
    const b = blockOf(sel.b), e = src || curEl();
    if (!b || !e) return;
    const c = JSON.parse(JSON.stringify(e));
    c.id = uid(); c.x += 14; c.y += 14; delete c.lock;
    b.els.push(c);
    sel.e = c.id;
    commit();
  }

  /* ---------- 속성 패널: 탭별 내용 ---------- */
  function renderPanel() {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    panel.innerHTML = '';
    ({ edit: panelEdit, layers: panelLayers, style: panelStyle, info: panelInfo })[tab]();
  }
  $('#tabs').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) { tab = b.dataset.tab; renderPanel(); } });

  function panelEdit() {
    const e = curEl(), b = blockOf(sel.b);
    if (!b) { put(h('p', { class: 'hint', text: '블록이나 요소를 눌러 선택해 주세요.' })); return; }
    if (!e) return panelBlock(b);

    put(sec(`${KIND[e.type]} · ${elName(e)}`));
    if (e.type === 'text') {
      const ta = inp(e, 'text', { area: true });
      const tok = h('select', {}, h('option', { value: '', text: '예식 정보 넣기…' }), TOKENS.map((t) => h('option', { value: t, text: `{${t}}  →  ${INV.fillText('{' + t + '}', D.info) || '(비어 있음)'}` })));
      tok.addEventListener('change', () => {
        if (!tok.value) return;
        const ins = '{' + tok.value + '}', s = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
        ta.value = ta.value.slice(0, s) + ins + ta.value.slice(ta.selectionEnd == null ? s : ta.selectionEnd);
        e.text = ta.value; tok.value = '';
        commit(false);
        ta.focus();
      });
      const here = /맺음|감사/.test(b.name || '') ? 'closing' : /인사|초대/.test(b.name || '') ? 'greeting' : 'intro';
      const rec = chip('추천 문구 고르기', (ev) => phraseMenu(ev.currentTarget, here, (text) => { e.text = text; commit(); }));
      put(F('문구', ta), h('div', { class: 'row' }, rec), F('', tok),
        h('p', { class: 'hint', text: '{신랑}, {날짜}처럼 중괄호로 쓴 곳은 "예식 정보" 탭의 내용으로 자동으로 바뀝니다.' }),
        h('div', { class: 'g2' }, F('글꼴', pick(e, 'font', FONTS)), F('크기', inp(e, 'size', { type: 'number', min: 8, max: 120, def: 15 }))),
        F('글자색', colr(e, 'color', { none: '기본색' })),
        h('div', { class: 'g2' },
          F('정렬', pick(e, 'align', [['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']], { def: 'center' })),
          F('굵기', pick(e, 'weight', [['', '보통'], ['700', '굵게']]))),
        h('div', { class: 'g2' },
          F('자간', inp(e, 'ls', { type: 'number', min: -5, max: 30, step: 0.5, def: 0 })),
          F('행간', inp(e, 'lh', { type: 'number', min: 0.8, max: 4, step: 0.05, def: 1.7 }))),
        F('글자 바탕색', colr(e, 'bg', { none: '없음', def: '#ffffff' })),
        F('글자 그림자', pick(e, 'tshadow', [['', '없음'], ['offset', '겹 그림자 (복고풍 인쇄 느낌)'], ['soft', '부드러운 그림자']])),
        chk(e, 'italic', '기울임 (영문 세리프 글꼴에 어울립니다)'),
        F('그림자 색', colr(e, 'tshadowColor', { none: '기본 (검정)', def: '#1a1a1a' })));
    } else if (e.type === 'image') {
      put(h('div', { class: 'row' }, chip(e.src ? '사진 바꾸기' : '사진 넣기', () => replaceImage(e), 'on'),
          e.src ? chip('편집', () => openCrop(e, e.w - 2 * (e.border || 0), e.h - 2 * (e.border || 0), (q) => { reshapeImage(e, q); commit(); })) : null),
        F('사진 모양', pick(e, 'mask', [['', '사각형'], ['arch', '아치'], ['oval', '타원'], ['heart', '하트']])),
        F('사진 효과', pick(e, 'fx', [['', '없음'], ['mono', '흑백'], ['film', '바랜 필름'], ['duo', '2도 인쇄 (테마색)'], ['halftone', '망점 인쇄 (테마색)']])),
        h('div', { class: 'g2' },
          F('모서리 둥글기', inp(e, 'radius', { type: 'number', min: 0, max: 400, def: 0 })),
          F('테두리 두께', inp(e, 'border', { type: 'number', min: 0, max: 40, def: 0 }))),
        F('테두리 색', colr(e, 'borderColor', { def: '#ffffff' })),
        chk(e, 'shadow', '그림자'),
        F('가장자리 흐리게', pick(e, 'fade', [['', '없음'], ['bottom', '아래로 스며들기'], ['top', '위로 스며들기'], ['both', '위아래 모두']])));
    } else if (e.type === 'sticker') {
      const metal = [['silveropen', 'goldopen'], ['silverlocket', 'goldlocket']].find((m) => m.includes(e.kind));
      if (metal) put(F('로켓 틀', h('div', { class: 'row' }, metal.map((k, i) => chip(i ? '금색' : '은색', () => { e.kind = k; commit(); }, e.kind === k ? 'on' : '')))));
      put(F('모양', pick(e, 'kind', Object.keys(STICKERS).map((k) => [k, STICKERS[k].name]), { rerender: true })), F('색', colr(e, 'color', { def: '#b3262e' })), chk(e, 'shadow', '그림자'), chk(e, 'emboss', '돋을새김 (종이를 눌러 찍은 느낌, 색을 배경색과 같게)'));
    } else if (e.type === 'emoji') {
      put(F('이모지', inp(e, 'char', { ph: '💐' })));
    } else if (e.type === 'shape') {
      put(F('모양', pick(e, 'kind', [['rect', '사각형'], ['ellipse', '원'], ['heart', '하트'], ['arch', '아치'], ['scallop', '가리비 카드']], { def: 'rect' })), F('색', colr(e, 'fill', { def: '#b3262e' })),
        h('div', { class: 'g2' },
          F('모서리 둥글기', inp(e, 'radius', { type: 'number', min: 0, max: 400, def: 0 })),
          F('테두리 두께', inp(e, 'border', { type: 'number', min: 0, max: 40, def: 0 }))),
        F('테두리 색', colr(e, 'borderColor', { def: '#3b3331' })));
    } else if (e.type === 'widget') {
      if (e.kind === 'photobook') {
        e.photos = e.photos || [];
        const many = e.photos.length > 1;
        // 자르기 틀의 비율: 큰 사진형은 위쪽 큰 칸, 격자형은 한 칸
        const frame = () => (e.mode === 'grid'
          ? [(e.w - 8) / 2, (e.h - (e.photos.length > 6 ? 36 : 0) - 16) / 3]
          : [e.w, e.h - (many ? 62 : 0)]);
        put(F('보여 주는 방식', pick(e, 'mode', [['', '큰 사진 + 아래 작은 사진 줄'], ['grid', '격자 (6장씩 넘겨 보기)']], { rerender: true })),
          F('사진 효과', pick(e, 'fx', [['', '없음'], ['mono', '흑백'], ['film', '바랜 필름']])),
          h('div', { class: 'row' }, chip('＋ 사진 추가 (여러 장 선택)', () => pickImages((list) => { e.photos.push(...list.map((im) => ({ src: im.src }))); commit(); }), 'on')));
        const box = h('div', { class: 'pbl' });
        e.photos.forEach((ph, i) => {
          const move = (d) => () => { const j = i + d; if (j < 0 || j >= e.photos.length) return; e.photos.splice(j, 0, e.photos.splice(i, 1)[0]); commit(); };
          const th = h('div', { class: 'pbt' }); th.append(INV.photoNode(ph.src, ph, 56, 56));
          box.append(h('div', { class: 'pbi' }, th, h('span', { class: 'n', text: `${i + 1}` }),
            h('button', { text: '↑', title: '앞으로', onclick: move(-1) }), h('button', { text: '↓', title: '뒤로', onclick: move(1) }),
            h('button', { text: '편집', onclick: () => { const [fw, fh] = frame(); openCrop(ph, fw, fh, () => commit(), true); } }),
            h('button', { text: '✕', title: '빼기', onclick: () => { e.photos.splice(i, 1); commit(); } })));
        });
        put(box, h('p', { class: 'hint', text: e.photos.length ? `사진 ${e.photos.length}장. 장수 제한은 없습니다. 하객 화면에서는 사진을 누르면 크게 볼 수 있습니다.` : '사진을 추가하면 여기에 차례로 나타납니다.' }));
      }
      if (['upload', 'addrcopy', 'share'].includes(e.kind)) put(F('버튼 문구', inp(e, 'label', { del: true, ph: '비우면 기본 문구' })));
      if (!['countdown', 'calendar', 'photobook'].includes(e.kind)) put(F('버튼 모양', pick(e, 'variant', [['', '채움'], ['outline', '테두리']])));
      put(F('색', colr(e, 'color', { none: '테마색', theme: false, def: D.style.theme })));
      if (e.kind === 'accounts') put(h('p', { class: 'hint', text: '계좌는 "예식 정보" 탭에서 입력합니다. 버튼을 누르면 계좌 목록이 열립니다.' }));
      if (e.kind === 'upload') put(
        F('예식이 시작되면', pick(e, 'lift', [['', '이 블록을 위로 올리기 (첫 블록 바로 아래)'], ['off', '원래 자리에 두기']])),
        h('p', { class: 'hint', text: '사진 올리기는 예식이 시작되어야 열립니다. 그때부터 하객 화면에서는 이 블록이 위쪽에 보입니다. 주소 뒤에 ?test=1을 붙이면 미리 볼 수 있습니다.' }));
    }

    put(sec('배치'),
      h('div', { class: 'g4' },
        F('X', inp(e, 'x', { type: 'number' })), F('Y', inp(e, 'y', { type: 'number' })),
        F('너비', inp(e, 'w', { type: 'number', min: 8 })),
        e.type === 'text' ? null : F('높이', inp(e, 'h', { type: 'number', min: 2 }))),
      h('div', { class: 'g2' },
        F('회전 (°)', inp(e, 'rot', { type: 'number', min: -180, max: 180, def: 0 })),
        F('불투명도', inp(e, 'opacity', { type: 'range', min: 0.05, max: 1, step: 0.05, def: 1 }))),
      h('div', { class: 'row' },
        chip('가로 가운데', () => { e.x = Math.round((BASE_W - e.w) / 2); commit(); }),
        chip('가로 가득', () => { e.x = 0; e.w = BASE_W; commit(); })),
      h('div', { class: 'row' }, chip('맨 앞으로', () => reorder('front')), chip('앞으로', () => reorder(1)), chip('뒤로', () => reorder(-1)), chip('맨 뒤로', () => reorder('back'))),
      chk(e, 'anim', '등장 효과 (화면에 들어올 때 서서히 나타남)'),
      chk(e, 'lock', '잠그기 (캔버스에서 선택되지 않음)'),
      h('div', { class: 'row' }, chip('복제', () => duplicateEl()), chip('삭제', removeEl, 'danger')));
  }

  function panelBlock(b) {
    put(sec('블록 · ' + (b.name || '')),
      h('p', { class: 'hint', text: '요소를 누르면 요소 속성이, 빈 곳을 누르면 블록 속성이 보입니다.' }),
      h('div', { class: 'g2' }, F('이름', inp(b, 'name')), F('높이', inp(b, 'h', { type: 'number', min: 80, max: 3000 }))),
      F('바탕 톤', pick(b, 'tone', [['', '밝게 (기본 배경)'], ['dark', '짙게 (테마색 바탕, 글자는 밝게)']])),
      F('배경색', colr(b, 'bg', { none: '기본 배경', def: D.style.bg })),
      F('무늬', pick(b, 'pattern', PATTERNS)),
      F('무늬 진하기', pick(b, 'patternOpacity', [['', '진하게'], ['0.5', '중간'], ['0.2', '연하게']])),
      F('아래 가장자리', pick(b, 'edge', EDGES)),
      F('무늬 색', colr(b, 'patternColor', { none: '테마색', theme: false, def: D.style.theme })),
      F('질감', pick(b, 'texture', [['', '전체 설정을 따름'], ['none', '없음']].concat(TEXTURES.slice(1)))),
      sec('배경 사진'),
      h('div', { class: 'row' },
        chip(b.image ? '사진 바꾸기' : '사진 넣기', () => pickImage((im) => { b.image = im.src; commit(); })),
        b.image ? chip('지우기', () => { delete b.image; delete b.dim; commit(); }, 'danger') : null),
      b.image ? F('어둡게 (글자가 잘 보이도록)', inp(b, 'dim', { type: 'range', min: 0, max: 0.8, step: 0.05, def: 0 })) : null);
  }

  function panelLayers() {
    const b = blockOf(sel.b);
    if (!b) { put(h('p', { class: 'hint', text: '블록을 선택해 주세요.' })); return; }
    put(sec('레이어 · ' + (b.name || '')), h('p', { class: 'hint', text: '위에 있을수록 앞에 보입니다.' }));
    if (!b.els.length) put(h('p', { class: 'hint', text: '아직 요소가 없습니다. 위쪽 "＋" 버튼으로 추가해 보세요.' }));
    b.els.slice().reverse().forEach((e) => {
      const go = (fn) => (ev) => { ev.stopPropagation(); sel.e = e.id; fn(); };
      put(h('div', { class: 'layer' + (e.id === sel.e ? ' on' : ''), onclick: () => { sel.e = e.id; drawSel(); renderPanel(); const n = nodeOf(); if (n) n.scrollIntoView({ block: 'nearest' }); } },
        h('span', { class: 'k', text: KIND[e.type] }), h('span', { class: 't', text: elName(e) }),
        h('button', { text: '↑', title: '앞으로', onclick: go(() => reorder(1)) }),
        h('button', { text: '↓', title: '뒤로', onclick: go(() => reorder(-1)) }),
        h('button', { text: e.lock ? '🔒' : '🔓', title: '잠금', onclick: go(() => { if (e.lock) delete e.lock; else e.lock = true; commit(); }) }),
        h('button', { text: '✕', title: '삭제', onclick: go(removeEl) })));
    });
  }

  function panelStyle() {
    const st = D.style;
    const sw = h('div', { class: 'swatches' });
    ['#b3262e', '#c2567a', '#d98a4e', '#8a6f4d', '#6f8f72', '#3f7f86', '#4a6fa5', '#6b5ca5', '#3b3331'].forEach((c) => {
      const b = h('button', { title: c, class: st.theme === c ? 'on' : '', onclick: () => { st.theme = c; commit(); } });
      b.style.background = c;
      sw.append(b);
    });
    put(sec('디자인'),
      h('p', { class: 'hint', text: `지금 디자인: ${(PRESETS[D.preset] || {}).name || '직접 꾸밈'}. 쓴 글과 사진은 그대로 두고 다른 디자인으로 바꿀 수 있습니다.` }),
      h('div', { class: 'row' }, chip('디자인 바꾸기', openThemes)),
      sec('테마 색'), sw, F('직접 고르기', colr(st, 'theme', { theme: false, def: '#b3262e' })),
      h('p', { class: 'hint', text: '"테마색"으로 지정한 글자·스티커·버튼·무늬가 한꺼번에 바뀝니다.' }),
      sec('바탕'), F('배경색', colr(st, 'bg', { theme: false, def: '#fffaf7' })), F('질감 (종이·천의 결)', pick(st, 'texture', TEXTURES)), F('기본 글자색', colr(st, 'ink', { theme: false, def: '#3b3331' })),
      sec('글자'), F('기본 글꼴', pick(st, 'font', FONTS.slice(1), { def: 'Gowun Batang', keepEmpty: true })),
      F('기본 글자 크기', pick(st, 'size', [12, 13, 14, 15, 16, 18, 20].map((n) => [n, n + 'px']), { def: 15, num: true })),
      h('p', { class: 'hint', text: '글꼴·크기를 따로 지정하지 않은 문구에 적용됩니다.' }));
  }

  // 예식장 이름 칸에 검색을 붙입니다: 치는 대로 찾고, 고르면 onPick(장소)을 부릅니다. 칸 아래에 둘 [목록, 안내]를 돌려줍니다.
  // 응답 모양은 weddingManagement의 /api/venues와 같아서({ items, kakao }) 나중에 그 API로 바꿔 끼울 수 있습니다.
  function venueSearch(input, onPick) {
    const list = h('div', { class: 'vlist', hidden: true });
    const off = h('p', { class: 'hint', hidden: true, text: '카카오 REST API 키를 넣으면 이름으로 검색할 수 있습니다. 지금은 직접 적어 주세요. (README 참고)' });
    let timer, seq = 0;
    input.setAttribute('autocomplete', 'off');
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (!q) { list.hidden = true; return; }
      timer = setTimeout(async () => {
        const my = ++seq;
        let r;
        try { r = await INV.backend.venues(q); } catch (e) { return; }
        if (my !== seq || input.value.trim() !== q) return; // 그 사이 더 쳤다
        off.hidden = r.enabled !== false;
        if (r.enabled === false) { list.hidden = true; return; }
        const rows = (r.items || []).concat(r.kakao || []);
        list.innerHTML = '';
        rows.forEach((v) => list.append(h('button', { type: 'button', onclick: () => { list.hidden = true; onPick(v); } },
          h('b', { text: v.name }), h('small', { text: v.address || [v.region, v.hall].filter(Boolean).join(' ') }))));
        if (!rows.length) list.append(h('p', { text: r.error || '검색 결과가 없습니다. 적은 이름 그대로 써도 됩니다.' }));
        list.hidden = false;
      }, 250);
    });
    return [list, off];
  }

  // 청첩장 주소로 가는 QR 코드: 종이 청첩장이나 식권, 안내물에 넣을 수 있게 그림으로 내려받습니다
  let qrShape = 'square';
  function qrBox(i) {
    const url = (i.siteUrl || '').trim();
    if (!/^https?:\/\/\S+$/.test(url)) return h('p', { class: 'hint', text: '청첩장을 올린 주소를 적으면 QR 코드가 만들어집니다. 주소가 바뀌면 QR 코드도 다시 받아야 합니다.' });
    let svg;
    try { svg = QR.svg(url, { shape: qrShape }); } catch (err) { return h('p', { class: 'hint', text: err.message }); }
    const pv = h('div', { class: 'qrpv' }); pv.innerHTML = svg;
    const save = (blob, ext) => { const a = h('a', { href: URL.createObjectURL(blob), download: `청첩장-QR-${qrShape === 'heart' ? '하트' : '사각형'}.${ext}` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
    const png = () => {
      const img = new Image(), src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      img.onload = () => {
        const c = h('canvas', { width: 1200, height: 1200 }), cx = c.getContext('2d');
        cx.imageSmoothingEnabled = false; cx.drawImage(img, 0, 0, 1200, 1200);
        URL.revokeObjectURL(src);
        c.toBlob((b) => save(b, 'png'), 'image/png');
      };
      img.src = src;
    };
    const mode = (k, label) => chip(label, () => { qrShape = k; renderPanel(); }, qrShape === k ? 'on' : '');
    return h('div', {},
      h('div', { class: 'row' }, mode('square', '사각형'), mode('heart', '하트')), pv,
      h('div', { class: 'row' }, chip('PNG로 받기', png), chip('SVG로 받기', () => save(new Blob([svg], { type: 'image/svg+xml' }), 'svg'))),
      h('p', { class: 'hint', text: '인쇄하기 전에 휴대폰 카메라로 한 번 찍어 주소가 맞게 열리는지 확인해 주세요.' }));
  }

  function panelInfo() {
    const i = D.info, venueInput = inp(i, 'venueName');
    put(sec('신랑 · 신부'),
      h('div', { class: 'g2' }, F('신랑 이름', inp(i, 'groomKo')), F('신랑 영문', inp(i, 'groomEn'))),
      h('div', { class: 'g2' }, F('신부 이름', inp(i, 'brideKo')), F('신부 영문', inp(i, 'brideEn'))),
      sec('예식'), F('예식 일시', inp(i, 'date', { type: 'datetime-local' })),
      F('예식장 (이름으로 검색)', venueInput), ...venueSearch(venueInput, (v) => {
        i.venueName = v.name; i.mapQuery = v.name;
        if (v.address) i.address = v.address;
        if (v.hall) i.venueHall = v.hall;
        commit();
      }),
      F('층 · 홀', inp(i, 'venueHall')),
      F('주소', inp(i, 'address')),
      F('지도 앱 검색어', inp(i, 'mapQuery', { ph: '비우면 예식장 이름으로 검색' })),
      sec('마음 전하실 곳'));
    (i.accounts = i.accounts || []).forEach((g, gi) => {
      const box = h('div', { class: 'acct-g' }, F('구분', inp(g, 'side', { ph: '신랑 측' })));
      (g.list = g.list || []).forEach((a, ai) => {
        box.append(h('div', { class: 'acct-r' },
          inp(a, 'who', { ph: '관계' }), inp(a, 'name', { ph: '예금주' }), inp(a, 'bank', { ph: '은행' }), inp(a, 'number', { ph: '계좌번호' }),
          h('button', { class: 'del', text: '이 계좌 삭제', onclick: () => { g.list.splice(ai, 1); commit(); } })));
      });
      box.append(h('div', { class: 'row', style: 'margin:0' },
        chip('＋ 계좌 추가', () => { g.list.push({ who: '', name: '', bank: '', number: '' }); commit(); }),
        chip('구분 삭제', () => { i.accounts.splice(gi, 1); commit(); }, 'danger')));
      put(box);
    });
    put(h('div', { class: 'row' }, chip('＋ 구분 추가', () => { i.accounts.push({ side: '', list: [{ who: '', name: '', bank: '', number: '' }] }); commit(); })),
      h('p', { class: 'hint', text: '계좌번호가 비어 있는 항목은 하객 화면에 보이지 않습니다.' }),
      sec('하객 사진 올리기'),
      INV.backend.hosted ? null : F('업로드 서버 주소 (Apps Script)', inp(i, 'uploadUrl', { type: 'url', ph: 'https://script.google.com/macros/s/…/exec' })),
      INV.backend.hosted ? null : F('예식 시작 후 몇 분 뒤에 열까요 (0이면 시작하자마자)', inp(i, 'unlockAfterMinutes', { type: 'number', min: 0, max: 600, def: 0 })),
      h('p', { class: 'hint', text: INV.backend.hosted ? '예식이 시작되면 열리고, 30일 동안 받습니다. 받은 사진은 두 분만 볼 수 있습니다.' : 'apps-script/Code.gs의 예식 시각도 같은 값으로 맞춰야 합니다. 연결 방법은 README에 있습니다.' }),
      sec('QR 코드'),
      F('청첩장 주소', inp(i, 'siteUrl', { type: 'url', ph: 'https://…' })),
      qrBox(i),
      sec('처음부터'),
      h('div', { class: 'row' }, chip('시작 단계 다시 하기', () => openWizard(D.info), 'danger')));
  }

  /* ---------- 한글 이름 → 영문 표기 ---------- */
  // 성을 뺀 이름을 로마자로 옮깁니다. 국어의 로마자 표기법을 바탕으로 하되,
  // 이름에 흔히 쓰는 표기(영→Young, 현→Hyun 등)를 먼저 적용합니다. 정답이 하나가 아니라서 초안으로만 씁니다.
  const ROM_CHO = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
  const ROM_JUNG = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
  const ROM_JONG = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
  const ROM_COMMON = { '영': 'young', '현': 'hyun', '우': 'woo', '수': 'soo', '희': 'hee', '훈': 'hoon', '순': 'soon', '정': 'jung', '경': 'kyung', '성': 'sung', '선': 'sun', '혁': 'hyuk', '범': 'bum', '규': 'kyu', '건': 'gun' };
  const SURNAMES2 = ['남궁', '황보', '제갈', '선우', '독고', '사공', '서문', '동방'];
  function romanizeName(ko) {
    let name = (ko || '').replace(/\s+/g, '');
    if (name.length >= 3 && SURNAMES2.includes(name.slice(0, 2))) name = name.slice(2);
    else if (name.length >= 2) name = name.slice(1);
    let out = '';
    for (const ch of name) {
      const c = ch.charCodeAt(0) - 0xac00;
      if (c < 0 || c > 11171) continue; // 완성된 한글 글자만
      out += ROM_COMMON[ch] || ROM_CHO[Math.floor(c / 588)] + ROM_JUNG[Math.floor((c % 588) / 28)] + ROM_JONG[c % 28];
    }
    return out ? out[0].toUpperCase() + out.slice(1) : '';
  }

  /* ---------- 디자인 고르기 · 바꾸기 ---------- */
  // 고르는 창에서 빈 사진 자리를 채워 보여 주는 예시 사진 (청첩장에는 들어가지 않습니다). 출처는 README에 적어 두었습니다.
  const SAMPLE_PHOTOS = [1, 2].map((n) => `images/stickers/samples/sample-${n}.jpg`);

  // 사진이 들어갈 자리: 블록 순서대로, 한 블록 안에서는 큰 자리부터
  function photoSlots(d) {
    const out = [];
    d.blocks.forEach((b, bi) => (b.els || []).forEach((e) => { if (e.type === 'image') out.push({ e, bi }); }));
    return out.sort((a, b) => a.bi - b.bi || b.e.w * b.e.h - a.e.w * a.e.h).map((o) => o.e);
  }
  const books = (d) => d.blocks.flatMap((b) => (b.els || []).filter((e) => e.type === 'widget' && e.kind === 'photobook'));
  const keepPhoto = (o) => { const q = { src: o.src }; if (o.turn) q.turn = o.turn; if (o.flip) q.flip = o.flip; return q; };
  // 지금 청첩장에 넣어 둔 사진들
  function usedPhotos(d) {
    if (!d) return [];
    const out = photoSlots(d).filter((e) => e.src).map(keepPhoto);
    books(d).forEach((w) => (w.photos || []).forEach((q) => q.src && out.push(keepPhoto(q))));
    return out;
  }
  // 빈 사진 자리를 photos로 채웁니다. cycle이면 모자랄 때 처음부터 다시 돌려 씁니다(미리 보기용).
  function fillPhotos(d, photos, cycle) {
    if (!photos.length) return d;
    let i = 0;
    photoSlots(d).forEach((e) => { if (!e.src && (cycle || i < photos.length)) Object.assign(e, photos[i++ % photos.length]); });
    const rest = cycle ? photos : photos.slice(i);
    books(d).forEach((w) => { if (!(w.photos || []).length && rest.length) w.photos = rest.map((q) => Object.assign({}, q)); });
    return d;
  }
  function kindsOf(d) {
    const ks = d.blocks.map((b) => b.kind || Object.keys(BLOCKS).find((k) => k !== 'blank' && BLOCKS[k].name === b.name) || '');
    if (!ks.includes('intro') && ks.length && !ks[0]) ks[0] = 'intro'; // 이름을 바꾼 첫 블록은 인트로로 봅니다
    return ks;
  }
  // 글과 블록 구성은 그대로 두고 디자인만 바꿉니다: 색·글꼴·질감, 인트로, 블록 바탕
  function restyle(old, key) {
    const d = JSON.parse(JSON.stringify(old)), p = PRESETS[key];
    const was = TWEAKS[old.preset] || {}, now = TWEAKS[key] || {}, ks = kindsOf(d);
    d.preset = key;
    d.style = Object.assign(d.style || {}, { theme: p.theme, bg: p.bg, ink: p.ink, font: p.font, texture: p.texture });
    const intro = makeBlock('intro', key), ii = ks.indexOf('intro');
    d.blocks.forEach((b, i) => {
      if (i === ii || !ks[i]) return;
      const o = was[ks[i]] || {};
      for (const q in o) if (String(b[q]) === String(o[q])) delete b[q]; // 이전 디자인이 깔아 둔 바탕만 걷어냅니다
      Object.assign(b, now[ks[i]]);
      b.kind = ks[i];
    });
    if (ii < 0) d.blocks.unshift(intro);
    else {
      fillPhotos({ blocks: [intro] }, usedPhotos({ blocks: [d.blocks[ii]] }), false);
      intro.id = d.blocks[ii].id;
      d.blocks[ii] = intro;
    }
    return d;
  }
  // 블록 구성까지 새 디자인대로 다시 만듭니다. 넣어 둔 사진은 새 자리에 옮겨 줍니다.
  const rebuild = (info, key, photos) => fillPhotos(makeDesign(info, key), photos, false);

  // 디자인 목록 + 고른 디자인의 전체 미리 보기. o: { info, photos(), key, build(key) }
  function designPicker(o) {
    let key = o.key;
    const grid = h('div', { class: 'presets' }), big = h('div', { class: 'pvbig' }), name = h('b');
    const sample = () => Object.assign({}, o.info, { groomEn: o.info.groomEn || o.info.groomKo, brideEn: o.info.brideEn || o.info.brideKo });
    const pool = () => { const u = o.photos(); return u.length ? u : SAMPLE_PHOTOS.map((src) => ({ src })); };
    const page = (d, blocks) => {
      const n = h('div', { class: 'inv-page' });
      INV.applyStyle(n, d);
      blocks.forEach((b) => n.append(INV.blockNode(b, d, { editor: true })));
      return n;
    };
    function drawBig() {
      const d = fillPhotos(JSON.parse(JSON.stringify(o.build(key, sample()))), pool(), true);
      big.innerHTML = '';
      big.append(page(d, d.blocks));
      big.scrollTop = 0;
      name.textContent = PRESETS[key].name;
    }
    function drawGrid() {
      grid.innerHTML = '';
      Object.keys(PRESETS).filter((k) => !PRESETS[k].hidden).forEach((k) => {
        const d = fillPhotos(makeDesign(sample(), k), pool(), true);
        grid.append(h('button', { type: 'button', 'data-k': k, class: 'preset' + (k === key ? ' on' : ''), onclick: () => {
          key = k;
          grid.querySelectorAll('.preset').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
          drawBig();
        } }, h('div', { class: 'pv' }, page(d, [d.blocks[0]])), h('span', { text: PRESETS[k].name })));
      });
    }
    drawGrid(); drawBig();
    return {
      node: h('div', { class: 'dp' }, h('div', { class: 'dpl' }, grid), h('div', { class: 'dpr' }, big, h('div', { class: 'dpn' }, name, h('small', { text: '전체 미리 보기 · 스크롤해 보세요' })))),
      key: () => key,
      refresh: () => { drawGrid(); drawBig(); },
    };
  }

  function openThemes() {
    if (!D) return;
    closePop();
    let keep = true;
    const photos = usedPhotos(D);
    const pk = designPicker({ info: D.info, photos: () => photos, key: PRESETS[D.preset] ? D.preset : 'emboss',
      build: (k) => (keep ? restyle(D, k) : rebuild(D.info, k, photos)) });
    const mode = (v, title, desc) => {
      const r = h('input', { type: 'radio', name: 'dpmode', checked: v === keep });
      r.addEventListener('change', () => { keep = v; pk.refresh(); });
      return h('label', { class: 'dpm' }, r, h('span', {}, h('b', { text: title }), h('small', { text: desc })));
    };
    const close = () => { wizard.hidden = true; };
    const box = h('div', { class: 'wz wide' },
      h('h2', { text: '디자인 바꾸기' }),
      h('p', { class: 'd', text: photos.length ? '넣어 둔 사진으로 미리 보여 드립니다. 마음에 드는 디자인을 골라 보세요.' : '예시 사진으로 미리 보여 드립니다. 바꾼 뒤 사진 자리를 눌러 내 사진을 넣으면 됩니다.' }),
      pk.node,
      h('div', { class: 'dpmodes' },
        mode(true, '내 글과 블록은 그대로', '색·글꼴·첫 화면·블록 바탕만 바뀝니다. 첫 화면의 사진은 새 자리로 옮겨집니다.'),
        mode(false, '전부 새 디자인대로', '블록 구성까지 새로 만듭니다. 직접 쓴 글과 배치는 지워지고 사진만 옮겨집니다.')),
      h('div', { class: 'nav' },
        h('button', { class: 'tb', text: '취소', onclick: close }),
        h('button', { class: 'tb primary', text: '이 디자인으로 바꾸기', onclick: () => {
          const k = pk.key();
          D = keep ? restyle(D, k) : rebuild(D.info, k, photos);
          close();
          sel = { b: D.blocks[0].id, e: null };
          tab = 'edit';
          commit();
          stage.scrollTop = 0;
          INV.toast(`"${PRESETS[k].name}" 디자인으로 바꿨습니다. 실행취소(⌘Z)로 되돌릴 수 있습니다`);
        } })));
    wizard.onkeydown = (ev) => { if (ev.key === 'Escape') close(); };
    wizard.innerHTML = '';
    wizard.append(box);
    wizard.hidden = false;
  }
  $('#themes').addEventListener('click', openThemes);

  /* ---------- 시작 단계 (이름 → 예식 → 디자인) ---------- */
  function openWizard(prev) {
    const info = Object.assign({ groomKo: '', groomEn: '', brideKo: '', brideEn: '', date: '', venueName: '', venueHall: '', address: '' }, prev || {});
    let step = 1, picker = null;
    let photos = usedPhotos(D); // 다시 할 때는 넣어 둔 사진을 새 디자인으로 옮깁니다
    // 영문 이름은 직접 고치기 전까지 한글 이름을 따라 자동으로 채웁니다
    const autoEn = { groomEn: !info.groomEn, brideEn: !info.brideEn };
    if (info.groomKo && autoEn.groomEn) info.groomEn = romanizeName(info.groomKo);
    if (info.brideKo && autoEn.brideEn) info.brideEn = romanizeName(info.brideKo);
    // 예식 일시는 날짜와 시간을 따로 받습니다 (연동 서비스가 날짜만 알고 있으면 시간은 비워 둡니다)
    const when = { day: String(info.date || '').slice(0, 10), time: String(info.date || '').slice(11, 16) };
    if (!when.time) info.date = '';
    const fromPlan = !!prev && !D; // 아직 만든 것이 없는데 채워진 값이 있으면 연동 서비스에서 온 것
    function whenField() {
      const mk = (type, key) => {
        const i = h('input', { type });
        i.value = when[key];
        i.addEventListener('input', () => { when[key] = i.value; info.date = when.day && when.time ? when.day + 'T' + when.time : ''; });
        return i;
      };
      return h('div', { class: 'g2' }, F('예식 날짜', mk('date', 'day')), F('예식 시간', mk('time', 'time')));
    }
    const fields = {};
    const wf = (label, key, o) => {
      o = o || {};
      const i = h('input', { type: o.type || 'text', autofocus: o.autofocus });
      i.value = info[key] || '';
      fields[key] = i;
      i.addEventListener('input', () => {
        info[key] = i.value.trim();
        if (key in autoEn) autoEn[key] = !info[key];
        if (o.en && autoEn[o.en]) { info[o.en] = romanizeName(info[key]); fields[o.en].value = info[o.en]; }
      });
      return F(label, i);
    };
    function venueField() {
      const lab = wf('예식장 이름', 'venueName');
      const extra = venueSearch(fields.venueName, (v) => {
        info.venueName = fields.venueName.value = v.name;
        info.mapQuery = v.name;
        if (v.address) info.address = fields.address.value = v.address;
        if (v.hall) info.venueHall = fields.venueHall.value = v.hall;
        fields.venueHall.focus();
      });
      return [lab].concat(extra);
    }
    function draw(err) {
      const box = h('div', { class: 'wz' + (step === 3 ? ' wide' : '') }, h('div', { class: 'step', text: `${step} / 3` }));
      if (step === 1) box.append(
        h('h2', { text: '두 분의 이름을 알려 주세요' }),
        h('p', { class: 'd', text: (fromPlan && info.groomKo ? '결혼 준비 장부에 적어 둔 이름을 채워 두었습니다. ' : '') + '한글 이름을 쓰면 영문 이름이 자동으로 채워집니다. 원하는 표기로 고쳐도 됩니다.' }),
        h('div', { class: 'g2' }, wf('신랑 이름 (한글)', 'groomKo', { en: 'groomEn', autofocus: true }), wf('신랑 이름 (영문)', 'groomEn')),
        h('div', { class: 'g2' }, wf('신부 이름 (한글)', 'brideKo', { en: 'brideEn' }), wf('신부 이름 (영문)', 'brideEn')));
      else if (step === 2) box.append(
        h('h2', { text: '예식은 언제, 어디서 하나요' }),
        h('p', { class: 'd', text: (fromPlan && when.day ? '결혼 준비 장부에 적어 둔 내용을 채워 두었습니다. ' + (when.time ? '주소를' : '시간과 주소를') + ' 더해 주세요. ' : '') + '예식장 이름으로 검색해 고르면 주소가 함께 채워집니다. 층·홀은 직접 적어 주세요.' }),
        whenField(),
        ...venueField(),
        wf('층 · 홀', 'venueHall'),
        wf('주소', 'address'));
      else {
        picker = designPicker({ info, photos: () => photos, key: picker ? picker.key() : (D && PRESETS[D.preset] && !PRESETS[D.preset].hidden ? D.preset : 'emboss'), build: (k, inf) => makeDesign(inf, k) });
        box.append(h('h2', { text: '시작할 디자인을 골라 주세요' }),
          h('p', { class: 'd', text: D ? '시작하면 지금 꾸민 내용이 새 디자인으로 바뀝니다(사진은 옮겨집니다). 실행취소(⌘Z)로 되돌릴 수 있습니다.' : '사진만 넣으면 완성되도록 만들어 둔 디자인입니다. 고른 뒤에도 색·글꼴·배치를 모두 바꿀 수 있습니다.' }),
          h('div', { class: 'row' },
            chip(photos.length ? '다른 사진으로 미리 보기' : '내 사진으로 미리 보기', () => pickImages((ims) => { photos = ims.map((im) => ({ src: im.src })); draw(); })),
            photos.length ? h('span', { class: 'hint', text: `사진 ${photos.length}장을 넣어 보여 드립니다. 시작하면 그대로 들어갑니다.` }) : null),
          picker.node);
      }
      box.append(h('div', { class: 'err', text: err || '' }),
        h('div', { class: 'nav' },
          step > 1 ? h('button', { class: 'tb', text: '이전', onclick: () => { step--; draw(); } })
            : D ? h('button', { class: 'tb', text: '취소', onclick: () => { wizard.hidden = true; } }) : h('span'),
          h('button', { class: 'tb primary', text: step < 3 ? '다음' : '이 디자인으로 시작', onclick: next })));
      wizard.innerHTML = '';
      wizard.append(box);
      wizard.hidden = false;
      const first = $('input', box);
      if (first && step < 3) first.focus();
    }
    function next() {
      if (step === 1 && !(info.groomKo && info.brideKo)) return draw('두 분의 한글 이름을 입력해 주세요.');
      if (step === 2 && !info.date) return draw('예식 날짜와 시간을 입력해 주세요.');
      if (step < 3) { step++; return draw(); }
      info.mapQuery = info.mapQuery || '';
      info.accounts = info.accounts || [
        { side: '신랑 측', list: [{ who: '신랑', name: info.groomKo, bank: '', number: '' }] },
        { side: '신부 측', list: [{ who: '신부', name: info.brideKo, bank: '', number: '' }] },
      ];
      info.uploadUrl = info.uploadUrl || '';
      if (info.unlockAfterMinutes == null) info.unlockAfterMinutes = 0;
      const had = !!D; // 꾸미던 것이 있으면 기록을 남겨 실행취소로 되돌릴 수 있게 합니다
      D = rebuild(info, picker.key(), photos);
      wizard.hidden = true;
      sel = { b: D.blocks[0].id, e: null };
      tab = 'edit';
      if (!had) { hist = []; hi = -1; }
      commit();
      stage.scrollTop = 0;
      INV.toast('청첩장 틀을 만들었습니다');
    }
    wizard.onkeydown = (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') next(); };
    draw();
  }

  /* ---------- 저장 · 미리보기 ---------- */
  async function save() {
    if (!D) return;
    D.savedAt = new Date().toISOString();
    const body = JSON.stringify(D);
    try {
      await INV.backend.saveDesign(body);
      dirty = false;
      saveDraft(); status();
      INV.toast('저장했습니다');
    } catch (err) {
      if (INV.backend.hosted) { INV.toast((err && err.message) || '저장하지 못했습니다'); return; }
      // 로컬 서버가 없으면 파일로 내려받아 직접 넣을 수 있게 합니다
      const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(D, null, 1)], { type: 'application/json' })), download: 'design.json' });
      a.click();
      INV.toast('로컬 서버가 없어 design.json 파일로 내려받았습니다');
    }
  }
  $('#save').addEventListener('click', save);
  $('#preview').addEventListener('click', () => { saveDraft(); window.open(INV.backend.previewUrl, '_blank'); });
  $('#undo').addEventListener('click', () => travel(-1));
  $('#redo').addEventListener('click', () => travel(1));

  /* ---------- 키보드 ---------- */
  document.addEventListener('keydown', (ev) => {
    if (!D || !wizard.hidden) return;
    const mod = ev.metaKey || ev.ctrlKey, k = ev.key.toLowerCase();
    if (mod && k === 's') { ev.preventDefault(); return save(); }
    if (/^(input|textarea|select)$/i.test(ev.target.tagName)) return; // 입력 중에는 단축키를 쓰지 않습니다
    if (mod && k === 'z') { ev.preventDefault(); return travel(ev.shiftKey ? 1 : -1); }
    if (ev.key === 'Escape') { closePop(); if (sel.e) select(sel.b, null); return; }
    const e = curEl();
    if (mod && k === 'v' && clip) { ev.preventDefault(); if (!blockOf(sel.b)) sel.b = (targetBlock() || {}).id; return duplicateEl(clip); }
    if (!e) return;
    if (mod && k === 'c') { clip = JSON.parse(JSON.stringify(e)); INV.toast('복사했습니다'); return; }
    if (mod && k === 'd') { ev.preventDefault(); return duplicateEl(); }
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); return removeEl(); }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (d && !e.lock) { ev.preventDefault(); const n = ev.shiftKey ? 10 : 1; e.x += d[0] * n; e.y += d[1] * n; commit(); }
  });

  /* ---------- 시작 ---------- */
  async function init() {
    let saved = null, draft = null;
    try { saved = await INV.backend.loadDesign(); } catch (e) { /* 아직 없음 */ }
    try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch (e) { /* 없음 */ }
    if (draft && draft.dirty && draft.design && Array.isArray(draft.design.blocks)) {
      D = draft.design; dirty = true;
      INV.toast('저장하지 않은 편집 내용을 이어서 불러왔습니다');
    } else if (saved && Array.isArray(saved.blocks)) D = saved;
    if (!D) {
      // 다른 서비스에 얹혀 있으면 거기 적어 둔 이름·예식일·예식장을 미리 채웁니다
      let known = null;
      try { known = INV.backend.defaults ? await INV.backend.defaults() : null; } catch (e) { /* 없으면 빈 칸으로 */ }
      return openWizard(known && Object.keys(known).length ? known : undefined);
    }
    D.info = D.info || {}; D.style = D.style || {};
    hist = [JSON.stringify(D)]; hi = 0;
    sel = { b: D.blocks[0] && D.blocks[0].id, e: null };
    renderAll();
  }
  init();
})();
