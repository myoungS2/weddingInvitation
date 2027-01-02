/* 청첩장 공용 렌더러
   design.json(블록 → 요소)을 화면으로 그립니다.
   하객용 페이지(index.html)와 편집기(editor.html)가 같은 코드를 써서 결과가 똑같이 보입니다. */
(function () {
  'use strict';

  const BASE_W = 390; // 캔버스 기준 폭. 하객 화면에서는 이 폭을 폰 폭에 맞춰 통째로 확대·축소합니다.
  const DRAFT_KEY = (window.INV_BACKEND && window.INV_BACKEND.draftKey) || 'inv-draft'; // 저장 전 편집 내용을 브라우저에 임시로 두는 이름

  /* ---------- 서버와 주고받는 곳 ----------
     기본값은 이 폴더를 그대로 쓰는 방식입니다 (tools/serve.py + design.json + Apps Script).
     다른 서버에 얹을 때는 이 파일보다 먼저 window.INV_BACKEND 에 같은 이름의 함수를 정의해 두면 그쪽을 씁니다. */
  const blobToBase64 = (blob) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(new Error('사진을 읽지 못했습니다'));
    r.readAsDataURL(blob);
  });
  const backend = Object.assign({
    hosted: false,                    // true면 편집기가 로컬 전용 안내(파일로 내려받기, Apps Script 주소 칸)를 숨깁니다
    previewUrl: 'index.html?draft=1', // 편집기 "미리보기"가 여는 주소
    async loadDesign() {
      const r = await fetch('design.json?v=' + Date.now(), { cache: 'no-store' });
      return r.ok ? r.json() : null;
    },
    async saveDesign(body) {          // body: design을 JSON 문자열로 바꾼 것
      const r = await fetch('api/save', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Inv': '1' }, body });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
    },
    async uploadImage(blob, name) {   // 편집기에서 넣는 사진 → 저장된 주소
      const r = await fetch('api/upload?name=' + encodeURIComponent(name), { method: 'POST', headers: { 'X-Inv': '1', 'Content-Type': blob.type }, body: blob });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      return j.path;
    },
    async venues(q) { return (await fetch('api/venues?q=' + encodeURIComponent(q))).json(); },
    async guestUpload(blob, name, from, info) { // 하객이 보내는 사진 한 장
      if (!info.uploadUrl || !/^https:\/\//.test(info.uploadUrl)) throw new Error('아직 업로드 서버가 연결되지 않았어요');
      const filename = (from ? from.replace(/[\\/:*?"<>|]/g, '_') + '_' : '') + name;
      // Content-Type을 지정하지 않아 CORS 사전요청(preflight)을 피합니다
      const res = await fetch(info.uploadUrl, { method: 'POST', body: JSON.stringify({ filename, mimeType: blob.type, data: await blobToBase64(blob) }) });
      const out = await res.json();
      if (!out.ok) throw new Error(out.message || out.error || '전송에 실패했어요');
    },
  }, window.INV_BACKEND);

  const FONTS = [
    ['', '기본 글꼴'],
    ['Gowun Batang', '고운 바탕'],
    ['Gowun Dodum', '고운 돋움'],
    ['Noto Serif KR', '노토 세리프'],
    ['Noto Sans KR', '노토 산스'],
    ['Nanum Myeongjo', '나눔 명조'],
    ['Nanum Pen Script', '나눔 손글씨 펜'],
    ['Gaegu', '개구'],
    ['Jua', '주아'],
    ['Pinyon Script', 'Pinyon Script (영문 필기)'],
    ['Great Vibes', 'Great Vibes (영문 필기)'],
    ['Bodoni Moda', 'Bodoni (영문 제목)'],
    ['Anton', 'Anton (영문 굵은 제목)'],
    ['Caveat', 'Caveat (영문 손글씨)'],
    ['Gochi Hand', 'Gochi Hand (영문 펜글씨)'],
    ['Yeseva One', 'Yeseva One (영문 복고풍 제목)'],
    ['Gloock', 'Gloock (영문 복고풍 제목)'],
    ['Abril Fatface', 'Abril Fatface (영문 굵은 세리프)'],
    ['Rozha One', 'Rozha One (영문 굵은 세리프)'],
    ['DM Serif Display', 'DM Serif Display (영문 포스터 제목)'],
    ['Instrument Serif', 'Instrument Serif (영문 가는 세리프)'],
    ['Kaushan Script', 'Kaushan Script (영문 붓글씨)'],
    ['Mrs Saint Delafield', 'Mrs Saint Delafield (영문 서명체)'],
    ['DM Mono', 'DM Mono (영문 타자기)'],
    ['Cormorant Garamond', 'Cormorant (영문)'],
    ['Playfair Display', 'Playfair (영문)'],
  ];
  const fontCss = (f) => (f ? `'${f}',var(--base-font)` : '');
  const pad = (n) => String(n).padStart(2, '0');
  const COLOR_TOKENS = { theme: 'var(--theme)', main: 'var(--theme0)', paper: 'var(--bg0)' };
  const col = (c, fb) => (!c ? fb : COLOR_TOKENS[c] || c);

  /* ---------- 예식 정보 → 문구 ---------- */
  function dateParts(info) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec((info && info.date) || '');
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3], h = m[4] == null ? 12 : +m[4], mi = m[5] == null ? 0 : +m[5];
    return { y, mo, d, h, mi, wd: new Date(Date.UTC(y, mo - 1, d)).getUTCDay() };
  }
  // 예식 시각(한국 시간 기준)의 실제 시점
  function ceremonyDate(info) {
    const p = dateParts(info);
    return p ? new Date(`${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:00+09:00`) : null;
  }
  const TOKENS = ['신랑', '신부', '신랑영문', '신부영문', '날짜', '요일', '시간', '날짜숫자', '영문날짜', '영문시간', '예식장', '홀', '주소', '디데이'];
  function tokenValues(info) {
    info = info || {};
    const t = {
      '신랑': info.groomKo, '신부': info.brideKo,
      '신랑영문': info.groomEn || info.groomKo, '신부영문': info.brideEn || info.brideKo, // 영문을 비워 두면 한글 이름으로

      '예식장': info.venueName, '홀': info.venueHall, '주소': info.address,
    };
    const p = dateParts(info);
    if (p) {
      const WK = ['일', '월', '화', '수', '목', '금', '토'];
      const WE = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const ME = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      const h12 = p.h % 12 || 12;
      t['날짜'] = `${p.y}년 ${p.mo}월 ${p.d}일`;
      t['요일'] = WK[p.wd] + '요일';
      t['시간'] = `${p.h < 12 ? '오전' : '오후'} ${h12}시` + (p.mi ? ` ${p.mi}분` : '');
      t['날짜숫자'] = `${p.y}. ${pad(p.mo)}. ${pad(p.d)}`;
      t['영문날짜'] = `${WE[p.wd]}, ${ME[p.mo - 1]} ${p.d}, ${p.y}`;
      t['영문시간'] = `${h12}:${pad(p.mi)} ${p.h < 12 ? 'AM' : 'PM'}`;
      const now = new Date(Date.now() + 9 * 36e5); // 한국 날짜 기준
      const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      const n = Math.round((Date.UTC(p.y, p.mo - 1, p.d) - today) / 864e5);
      t['디데이'] = n > 0 ? `D-${n}` : n === 0 ? 'D-DAY' : `D+${-n}`;
    }
    return t;
  }
  // "{신랑} ♥ {신부}" 같은 문구의 {…}를 예식 정보로 바꿉니다
  function fillText(s, info) {
    const t = tokenValues(info);
    return String(s == null ? '' : s).replace(/\{([^{}]+)\}/g, (m, k) => (k in t ? t[k] || '' : m));
  }

  /* ---------- 스티커 (직접 그린 SVG, currentColor로 색을 바꿉니다) ---------- */
  const f1 = (n) => (Math.round(n * 10) / 10).toString();
  const circ = (x, y, r) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}"/>`;
  const times = (n, fn) => { let s = ''; for (let i = 0; i < n; i++) s += fn(i); return s; };
  // 위는 밝게, 아래는 어둡게 덧칠해 천·왁스 같은 입체감을 냅니다
  const sheen = (u) => `<linearGradient id="${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".36"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>`;
  const NS = 'vector-effect="non-scaling-stroke"'; // 크기를 바꿔도 선 굵기가 그대로

  const STICKER_DIR = 'images/stickers/';
  const photoSticker = (file, w, hh) => `<image href="${STICKER_DIR}${file}" width="${w}" height="${hh}" preserveAspectRatio="none"/>`;
  // 검은 바탕의 흰 레이스 그림을 밝기 마스크로 써서, 레이스 부분만 고른 색으로 칠합니다
  const laceMask = (u, file, x, y, w, hh, gain) => `<defs><filter id="${u}f" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="linear" slope="${gain || 1.2}" intercept="-.08"/><feFuncG type="linear" slope="${gain || 1.2}" intercept="-.08"/><feFuncB type="linear" slope="${gain || 1.2}" intercept="-.08"/></feComponentTransfer></filter>` +
    `<mask id="${u}" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${hh}" style="mask-type:luminance"><image href="${STICKER_DIR}${file}" x="${x}" y="${y}" width="${w}" height="${hh}" preserveAspectRatio="none" filter="url(#${u}f)"/></mask></defs>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="currentColor" mask="url(#${u})"/>`;
  // 그림의 밝은 부분만 글자 줄무늬로 채워, 옛 컴퓨터 화면의 글자 그림(ASCII)처럼 보이게 합니다
  const asciiArt = (u, file, w, hh) => `<defs><filter id="${u}f" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="3" intercept="-1.5"/><feFuncG type="linear" slope="3" intercept="-1.5"/><feFuncB type="linear" slope="3" intercept="-1.5"/></feComponentTransfer></filter>` +
    `<pattern id="${u}p" width="130" height="30" patternUnits="userSpaceOnUse"><g fill="currentColor" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="16" font-weight="700"><text x="0" y="12" textLength="130">=+#%==:+*##=-</text><text x="0" y="27" textLength="130">#==+:-=%%=+#*</text></g></pattern>` +
    `<mask id="${u}" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${hh}" style="mask-type:luminance"><image href="${STICKER_DIR}${file}" width="${w}" height="${hh}" preserveAspectRatio="none" filter="url(#${u}f)"/></mask></defs>` +
    `<rect width="${w}" height="${hh}" fill="url(#${u}p)" mask="url(#${u})"/>`;
  // 그림을 작은 점으로 쪼개 원래 색 그대로 찍은 망점 그림
  const dotArt = (u, file, w, hh) => `<defs><pattern id="${u}p" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="3.1" fill="#fff"/></pattern>` +
    `<filter id="${u}f" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="linear" slope="1.25"/><feFuncG type="linear" slope="1.25"/><feFuncB type="linear" slope="1.25"/></feComponentTransfer></filter>` +
    `<mask id="${u}" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${hh}"><rect width="${w}" height="${hh}" fill="url(#${u}p)"/></mask></defs>` +
    `<image href="${STICKER_DIR}${file}" width="${w}" height="${hh}" preserveAspectRatio="none" filter="url(#${u}f)" mask="url(#${u})"/>`;
  const STITCH_HEART = ['..XX...XX..', '.XXXX.XXXX.', 'XXXXXXXXXXX', 'XXXXXXXXXXX', 'XXXXXXXXXXX', '.XXXXXXXXX.', '..XXXXXXX..', '...XXXXX...', '....XXX....', '.....X.....'];
  const STICKERS = {
    // 사진 같은 소재 (images/stickers). 레이스는 흑백 그림을 마스크로 써서 색을 바꿀 수 있고, 나머지는 원래 색 그대로입니다.
    lacerect: { g: 'lace', name: '레이스 액자 (사각)', vb: '0 0 720 900', body: (u) => laceMask(u, 'lace-rect.jpg', 0, 0, 720, 900) },
    laceoval: { g: 'lace', name: '레이스 액자 (타원)', vb: '0 0 720 900', body: (u) => laceMask(u, 'lace-oval.jpg', 0, 0, 720, 900) },
    laceheart: { g: 'lace', name: '레이스 액자 (하트)', vb: '0 0 900 900', body: (u) => laceMask(u, 'lace-heart.jpg', 0, 0, 900, 900) },
    lacetrim: { g: 'lace', name: '레이스 띠', vb: '0 135 1400 205', body: (u) => laceMask(u, 'lace-trim.jpg', 0, 0, 1400, 467) },
    waxheart: { g: 'real', name: '하트 왁스 씰 (실물)', vb: '0 0 475 485', photo: true, body: () => photoSticker('wax-heart.png', 475, 485) },
    satinbow: { g: 'real', name: '새틴 리본 (실물)', vb: '0 0 474 565', photo: true, body: () => photoSticker('satin-bow.png', 474, 565) },
    bluebow: { g: 'real', name: '하늘색 새틴 리본', vb: '0 0 483 568', photo: true, body: () => photoSticker('blue-bow.png', 483, 568) },
    envelope: { g: 'real', name: '버건디 봉투', vb: '0 0 547 372', photo: true, body: () => photoSticker('envelope.png', 547, 372) },
    pearlheart: { g: 'real', name: '진주 하트', vb: '0 0 506 488', photo: true, body: () => photoSticker('pearl-heart.png', 506, 488) },
    rose: { g: 'real', name: '빨간 장미', vb: '0 0 382 572', photo: true, body: () => photoSticker('rose.png', 382, 572) },
    lily: { g: 'real', name: '흰 백합', vb: '0 0 444 586', photo: true, body: () => photoSticker('lily.png', 444, 586) },
    // 두들: 삐뚤빼뚤한 펜 선에 색을 칠한 손그림
    dbow: { g: 'doodle', name: '분홍 리본', vb: '0 0 427 461', photo: true, body: () => photoSticker('d-bow.png', 427, 461) },
    dbanner: { g: 'doodle', name: '분홍 띠 (글 바탕)', vb: '0 0 700 170', photo: true, body: () => photoSticker('d-banner.png', 700, 170) },
    dheartframe: { g: 'doodle', name: '하트 액자', vb: '0 0 464 446', photo: true, body: () => photoSticker('d-heartframe.png', 464, 446) },
    dframe: { g: 'doodle', name: '물결 액자', vb: '0 0 341 457', photo: true, body: () => photoSticker('d-frame.png', 341, 457) },
    dmartini: { g: 'doodle', name: '마티니', vb: '0 0 280 479', photo: true, body: () => photoSticker('d-martini.png', 280, 479) },
    dglass: { g: 'doodle', name: '분홍 칵테일', vb: '0 0 299 496', photo: true, body: () => photoSticker('d-glass.png', 299, 496) },
    dbells: { g: 'doodle', name: '종', vb: '0 0 408 338', photo: true, body: () => photoSticker('d-bells.png', 408, 338) },
    dcake: { g: 'doodle', name: '케이크 조각', vb: '0 0 404 393', photo: true, body: () => photoSticker('d-cake.png', 404, 393) },
    dflower: { g: 'doodle', name: '분홍 꽃', vb: '0 0 260 477', photo: true, body: () => photoSticker('d-flower.png', 260, 477) },
    dhearts: { g: 'doodle', name: '하트와 별', vb: '0 0 309 308', photo: true, body: () => photoSticker('d-hearts.png', 309, 308) },
    // 손그림: 검은 바탕의 흰 선 그림을 마스크로 써서 색을 바꿀 수 있습니다
    inkswans: { g: 'ink', name: '백조 한 쌍', vb: '0 0 800 640', body: (u) => laceMask(u, 'ink-swans.jpg', 0, 0, 800, 640, 2.4) },
    inkcake: { g: 'ink', name: '웨딩 케이크', vb: '0 0 640 800', body: (u) => laceMask(u, 'ink-cake.jpg', 0, 0, 640, 800, 2.4) },
    inktoast: { g: 'ink', name: '건배', vb: '0 0 800 800', body: (u) => laceMask(u, 'ink-toast.jpg', 0, 0, 800, 800, 2.4) },
    inkbouquet: { g: 'ink', name: '부케', vb: '0 0 640 800', body: (u) => laceMask(u, 'ink-bouquet.jpg', 0, 0, 640, 800, 2.4) },
    inkcupid: { g: 'ink', name: '큐피드', vb: '0 0 800 800', body: (u) => laceMask(u, 'ink-cupid.jpg', 0, 0, 800, 800, 2.4) },
    inkguests: { g: 'ink', name: '건배하는 하객들', vb: '0 60 1000 440', body: (u) => laceMask(u, 'ink-guests.jpg', 0, 0, 1000, 562, 1.8) },
    inktable: { g: 'ink', name: '테이블 세팅', vb: '0 0 800 640', body: (u) => laceMask(u, 'ink-table.jpg', 0, 0, 800, 640, 2.4) },
    goldlocket: { g: 'real', name: '금색 하트 로켓 (실물)', vb: '0 0 535 546', photo: true, body: () => photoSticker('gold-locket.png', 535, 546) },
    goldopen: { g: 'real', name: '열린 금색 로켓 (사진 두 장)', vb: '0 0 1032 546', photo: true, body: () => photoSticker('gold-locket-open.png', 1032, 546) },
    silveropen: { g: 'real', name: '열린 은색 로켓 (사진 두 장)', vb: '0 0 1032 546', photo: true, body: () => photoSticker('silver-locket-open.png', 1032, 546) },
    silverlocket: { g: 'real', name: '은색 하트 로켓 (실물)', vb: '0 0 535 546', photo: true, body: () => photoSticker('silver-locket.png', 535, 546) },
    bow: { name: '새틴 리본', vb: '0 0 160 124', body: (u) => {
      const loop = 'M79 56C60 22 24 10 11 28C0 44 8 70 30 75C50 78 68 68 79 60z';
      const tail = 'M70 60C60 80 50 98 42 118l15-9 11 12c3-20 8-40 14-58z';
      const half = (t) => `<g ${t}><path d="${tail}" fill="currentColor"/><path d="${tail}" fill="#000" fill-opacity=".2"/>` +
        `<path d="${loop}" fill="currentColor"/><path d="${loop}" fill="url(#${u})"/>` +
        '<path d="M79 57C60 47 36 45 17 53c13 11 40 14 62 6z" fill="#000" fill-opacity=".2"/>' +
        '<path d="M22 33c10-8 26-6 38 5" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="2.5" stroke-linecap="round"/></g>';
      return `<defs>${sheen(u)}</defs>${half('')}${half('transform="translate(160 0) scale(-1 1)"')}` +
        `<rect x="68" y="42" width="24" height="30" rx="10" fill="currentColor"/><rect x="68" y="42" width="24" height="30" rx="10" fill="url(#${u})"/>`;
    } },
    lace: { name: '레이스 액자', vb: '0 0 200 200', body: (u) => {
      const pts = []; for (let i = 0; i < 12; i++) pts.push(16 + (i * 168) / 11);
      const edge = (r) => pts.map((p) => circ(p, 10, r) + circ(p, 190, r)).join('') + pts.slice(1, -1).map((p) => circ(10, p, r) + circ(190, p, r)).join('');
      const dia = (x, y) => `<rect x="${x - 2.6}" y="${y - 2.6}" width="5.2" height="5.2" transform="rotate(45 ${x} ${y})"/>`;
      let holes = edge(2.6);
      for (let p = 30; p <= 170; p += 10) holes += dia(p, 29) + dia(p, 171) + (p > 30 && p < 170 ? dia(29, p) + dia(171, p) : '');
      for (let p = 42; p <= 158; p += 5.8) holes += circ(p, 41, 1.3) + circ(p, 159, 1.3) + circ(41, p, 1.3) + circ(159, p, 1.3);
      let inner = '';
      for (let p = 56; p <= 144; p += 8) inner += circ(p, 52, 4.4) + circ(p, 148, 4.4) + circ(52, p, 4.4) + circ(148, p, 4.4);
      return `<defs><mask id="${u}"><rect width="200" height="200" fill="#fff"/><g fill="#000">${holes}</g></mask></defs>` +
        `<g fill="currentColor" mask="url(#${u})">${edge(9)}<path fill-rule="evenodd" d="M10 10h180v180H10z M52 52v96h96V52z"/>${inner}</g>` +
        '<rect x="20.5" y="20.5" width="159" height="159" fill="none" stroke="#000" stroke-opacity=".1"/>' +
        '<rect x="35.5" y="35.5" width="129" height="129" fill="none" stroke="#000" stroke-opacity=".1"/>';
    } },
    stamp: { name: '우표 액자', vb: '0 0 200 240', body: (u) => {
      let holes = '';
      for (let x = 8; x <= 192; x += 13.2) holes += circ(x, 0, 4.6) + circ(x, 240, 4.6);
      for (let y = 8; y <= 232; y += 13.2) holes += circ(0, y, 4.6) + circ(200, y, 4.6);
      return `<defs><mask id="${u}"><rect width="200" height="240" fill="#fff"/><g fill="#000">${holes}</g></mask></defs>` +
        `<path mask="url(#${u})" fill="currentColor" fill-rule="evenodd" d="M0 0h200v240H0z M18 18v178h164V18z"/>` +
        '<rect x="14.5" y="14.5" width="171" height="185" fill="none" stroke="#000" stroke-opacity=".14"/>';
    } },
    frame: { name: '선 액자', vb: '0 0 200 260', body: () =>
      `<g fill="none" stroke="currentColor" ${NS}><path stroke-width="1.6" d="M24 8H176A16 16 0 0 0 192 24V236A16 16 0 0 0 176 252H24A16 16 0 0 0 8 236V24A16 16 0 0 0 24 8z" ${NS}/>` +
      `<rect x="17" y="17" width="166" height="226" stroke-width=".8" ${NS}/></g>` },
    arch: { name: '아치 선', vb: '0 0 200 280', body: () =>
      `<g fill="none" stroke="currentColor"><path stroke-width="1.6" d="M8 272V100A92 92 0 0 1 192 100V272z" ${NS}/>` +
      `<path stroke-width=".8" d="M17 263V100A83 83 0 0 1 183 100V263z" ${NS}/></g>` },
    wreath: { name: '월계수 리스', vb: '0 0 200 200', body: () => {
      let s = '';
      [1, -1].forEach((side) => {
        for (let i = 0; i < 13; i++) {
          const a = 172 - i * 12.4, t = (a * Math.PI) / 180;
          const x = 100 + side * 78 * Math.sin(t), y = 100 - 78 * Math.cos(t);
          const rot = side * (a - 90) + side * (i % 2 ? 34 : -30);
          s += `<path transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(rot)}) scale(${f1(1.12 - i * 0.035)})" opacity="${i % 2 ? 0.72 : 1}" d="M0 2C-7-6-7-20 0-29 7-20 7-6 0 2z"/>`;
        }
      });
      return `<path d="M111 177A78 78 0 0 0 129 28M89 177A78 78 0 0 1 71 28" fill="none" stroke="currentColor" stroke-width="1.4" ${NS}/><g fill="currentColor">${s}</g>`;
    } },
    sprig: { name: '유칼립투스', vb: '0 0 100 200', body: () => {
      let s = '';
      for (let i = 0; i < 7; i++) {
        const y = 168 - i * 23, x = 50 + Math.sin(i * 0.9) * 2.5, rx = 14 - i * 1.1, ry = 10.5 - i * 0.8;
        s += `<ellipse cx="${f1(x - rx * 0.9)}" cy="${y}" rx="${f1(rx)}" ry="${f1(ry)}" transform="rotate(-24 ${f1(x)} ${y})" opacity="${i % 2 ? 1 : 0.74}"/>` +
          `<ellipse cx="${f1(x + rx * 0.9)}" cy="${y - 9}" rx="${f1(rx)}" ry="${f1(ry)}" transform="rotate(24 ${f1(x)} ${y - 9})" opacity="${i % 2 ? 0.74 : 1}"/>`;
      }
      return `<path d="M50 197C46 140 55 80 50 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" ${NS}/><g fill="currentColor">${s}<ellipse cx="50" cy="10" rx="6" ry="8.5"/></g>`;
    } },
    flower: { name: '꽃', vb: '0 0 100 100', body: () =>
      '<g fill="currentColor" transform="translate(50 50)">' + times(6, (i) => `<path transform="rotate(${i * 60})" opacity="${i % 2 ? 0.78 : 1}" d="M0-4C-15-12-16-36 0-46 16-36 15-12 0-4z"/>`) + '</g>' +
      '<g stroke="#000" stroke-opacity=".12" stroke-width="1" transform="translate(50 50)">' + times(6, (i) => `<path transform="rotate(${i * 60})" d="M0-10V-34"/>`) + '</g>' +
      '<circle cx="50" cy="50" r="9" fill="#efc463"/><g fill="#b98a2e">' + times(7, (i) => circ(50 + 5 * Math.cos(i * 0.9), 50 + 5 * Math.sin(i * 0.9), 1.1)) + '</g>' },
    flourish: { name: '장식 선', vb: '0 0 240 40', body: () => {
      const half = (t) => `<g ${t}><path d="M106 20C86 20 80 6 64 6 52 6 46 16 54 22c6 4 14-2 8-7" ${NS}/><path d="M106 20C82 23 42 31 8 20" ${NS}/></g>`;
      return `<g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">${half('')}${half('transform="translate(240 0) scale(-1 1)"')}</g><path fill="currentColor" d="M120 11l6 9-6 9-6-9z"/>`;
    } },
    divider: { name: '하트 구분선', vb: '0 0 200 30', body: () =>
      `<path d="M4 15h76M120 15h76" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" ${NS}/>` +
      '<path fill="currentColor" d="M100 26C88 17 85 11 85 7a7.5 7.5 0 0 1 15-1 7.5 7.5 0 0 1 15 1c0 4-3 10-15 19z"/>' },
    seal: { name: '왁스 씰', vb: '0 0 200 200', body: (u) => {
      const blob = circ(100, 100, 72) + times(9, (i) => { const t = i * 0.7 + 0.3, r = 20 + ((i * 7) % 8); return circ(100 + 58 * Math.cos(t), 100 + 58 * Math.sin(t), r); });
      const heart = 'M100 128C76 109 70 97 70 88a15 15 0 0 1 30-3 15 15 0 0 1 30 3c0 9-6 21-30 40z';
      return `<defs><radialGradient id="${u}" gradientUnits="userSpaceOnUse" cx="70" cy="58" r="150"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></radialGradient><mask id="${u}m"><g fill="#fff">${blob}</g></mask></defs>` +
        `<g fill="currentColor">${blob}</g><rect width="200" height="200" fill="url(#${u})" mask="url(#${u}m)"/>` +
        '<circle cx="100" cy="101.5" r="52" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="2"/><circle cx="100" cy="100" r="52" fill="none" stroke="#000" stroke-opacity=".26" stroke-width="3"/>' +
        `<path d="${heart}" fill="#fff" fill-opacity=".25" transform="translate(0 1.6)"/><path d="${heart}" fill="#000" fill-opacity=".28"/>`;
    } },
    // 질감 그림: 글자 그림(색 변경 가능), 망점 그림(원래 색), 십자수
    asciilily: { g: 'art', name: '글자 그림 백합', vb: '0 0 444 586', body: (u) => asciiArt(u, 'lily.png', 444, 586) },
    asciirose: { g: 'art', name: '글자 그림 장미', vb: '0 0 382 572', body: (u) => asciiArt(u, 'rose.png', 382, 572) },
    dotlily: { g: 'art', name: '망점 백합', vb: '0 0 444 586', photo: true, body: (u) => dotArt(u, 'lily.png', 444, 586) },
    dotrose: { g: 'art', name: '망점 장미', vb: '0 0 382 572', photo: true, body: (u) => dotArt(u, 'rose.png', 382, 572) },
    stitchheart: { g: 'art', name: '십자수 하트', vb: '0 0 220 200', body: () => '<g fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round">' +
      STITCH_HEART.map((row, y) => [...row].map((c, x) => (c === 'X' ? `<path d="M${x * 20 + 4} ${y * 20 + 4}l12 12m0-12l-12 12"/>` : '')).join('')).join('') + '</g>' },
    // 열린 봉투: envback(봉투 안쪽과 젖힌 뚜껑) → 사진 → envfront(앞면 주머니) 순서로 겹치면 사진이 봉투에서 나오는 모습이 됩니다
    envback: { name: '열린 봉투 (뒤 · 뚜껑)', vb: '0 0 300 400', body: (u) =>
      `<defs><linearGradient id="${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity=".04"/></linearGradient></defs>` +
      '<path fill="currentColor" d="M0 200h300v200H0z"/><path fill="#000" fill-opacity=".34" d="M0 200h300v200H0z"/>' +
      `<path fill="currentColor" d="M0 201L138 8q12-12 24 0L300 201z"/><path fill="url(#${u})" d="M0 201L138 8q12-12 24 0L300 201z"/>` +
      '<path fill="none" stroke="#000" stroke-opacity=".16" stroke-width="1.2" d="M0 201L138 8q12-12 24 0L300 201"/>' },
    envfront: { name: '열린 봉투 (앞면)', vb: '0 0 300 200', body: (u) =>
      `<defs><linearGradient id="${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".1"/></linearGradient></defs>` +
      '<path fill="currentColor" d="M0 0L150 108 300 0V200H0z"/>' +
      '<path fill="#000" fill-opacity=".1" d="M0 0L150 108 0 200z"/><path fill="#fff" fill-opacity=".05" d="M300 0L150 108 300 200z"/>' +
      `<path fill="currentColor" d="M0 200L142 92q8-6 16 0L300 200z"/><path fill="url(#${u})" d="M0 200L142 92q8-6 16 0L300 200z"/>` +
      '<path fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1.2" stroke-linejoin="round" d="M0 200L142 92q8-6 16 0L300 200"/>' +
      '<path fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1" d="M1 1L150 108 299 1"/>' },
    tape: { name: '마스킹 테이프', vb: '0 0 160 44', body: (u) => {
      const d = 'M5 2l4 5-4 5 4 5-4 5 4 5-4 5 4 5-4 5h150l4-5-4-5 4-5-4-5 4-5-4-5 4-5-4-5z';
      return `<defs><pattern id="${u}" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><rect width="5" height="12" fill="#fff" fill-opacity=".3"/></pattern></defs>` +
        `<path d="${d}" fill="currentColor" fill-opacity=".82"/><path d="${d}" fill="url(#${u})"/>`;
    } },
    banner: { name: '배너 리본', vb: '0 0 200 60', body: (u) =>
      `<defs>${sheen(u)}</defs><g fill="currentColor"><path d="M2 16h36v36H2l12-18z"/><path d="M198 16h-36v36h36l-12-18z"/></g>` +
      '<g fill="#000" fill-opacity=".3"><path d="M2 16h36v36H2l12-18z"/><path d="M198 16h-36v36h36l-12-18z"/></g>' +
      `<rect x="24" y="6" width="152" height="38" fill="currentColor"/><rect x="24" y="6" width="152" height="38" fill="url(#${u})" opacity=".6"/>` },
    rings: { name: '반지', vb: '0 0 120 84', body: () =>
      '<g fill="none" stroke="currentColor" stroke-width="5"><circle cx="45" cy="50" r="28"/><circle cx="75" cy="50" r="28"/></g>' +
      '<g fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.4" stroke-linecap="round"><path d="M24 36a26 26 0 0 1 16-13"/><path d="M82 23a26 26 0 0 1 16 13"/></g>' +
      '<path fill="currentColor" d="M45 4l8 9-8 9-8-9z"/><path fill="#fff" fill-opacity=".4" d="M45 4l8 9h-16z"/>' },
    heartseal: { name: '하트 왁스 씰', vb: '0 0 200 190', body: (u) => {
      // 흐리게 만든 윤곽을 높이 지도로 삼아 빛을 비춰, 눌러 찍은 밀랍처럼 양각을 냅니다
      const emboss = (id, depth) => `<filter id="${id}" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">` +
        `<feGaussianBlur in="SourceAlpha" stdDeviation="${depth}" result="b"/>` +
        `<feDiffuseLighting in="b" surfaceScale="${depth * 2.2}" diffuseConstant="1.3" lighting-color="#fff" result="d"><feDistantLight azimuth="235" elevation="62"/></feDiffuseLighting>` +
        '<feComposite in="SourceGraphic" in2="d" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="lit"/>' +
        `<feSpecularLighting in="b" surfaceScale="${depth * 2.2}" specularConstant=".55" specularExponent="26" lighting-color="#fff" result="sp"><feDistantLight azimuth="235" elevation="52"/></feSpecularLighting>` +
        '<feComposite in="sp" in2="lit" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="sum"/><feComposite in="sum" in2="SourceAlpha" operator="in"/></filter>';
      const outer = 'M100 180C40 138 8 100 8 62A46 46 0 0 1 100 44A46 46 0 0 1 192 62C192 100 160 138 100 180z';
      const plate = 'M100 158C52 124 28 94 28 66A31 31 0 0 1 100 56A31 31 0 0 1 172 66C172 94 148 124 100 158z';
      const leaf = (x, y, r) => `<path transform="translate(${x} ${y}) rotate(${r})" d="M0 0C-6-6-6-16 0-23 6-16 6-6 0 0z"/>`;
      const sprig = '<path d="M100 138C98 112 102 90 100 66" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>' +
        leaf(100, 66, 0) + leaf(99, 84, -52) + leaf(101, 84, 52) + leaf(99, 102, -58) + leaf(101, 102, 58) + leaf(99, 120, -62) + leaf(101, 120, 62) +
        '<path d="M86 136c-10 2-16-6-10-12M114 136c10 2 16-6 10-12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>';
      return `<defs>${emboss(u + 'a', 4)}${emboss(u + 'b', 1.6)}</defs>` +
        `<path d="${outer}" fill="currentColor" filter="url(#${u}a)"/>` +
        `<path d="${plate}" fill="#000" fill-opacity=".1"/><path d="${plate}" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="2.5"/><path d="${plate}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1" transform="translate(1 1.5)"/>` +
        `<g fill="currentColor" filter="url(#${u}b)">${sprig}</g>`;
    } },
    locket: { name: '하트 로켓 액자', vb: '0 0 200 214', body: (u) => {
      const d = 'M100 206C38 162 6 122 6 82A48 48 0 0 1 100 62A48 48 0 0 1 194 82C194 122 162 162 100 206z M100 184C50 147 24 114 24 84A31 31 0 0 1 100 74A31 31 0 0 1 176 84C176 114 150 147 100 184z';
      return `<defs><linearGradient id="${u}" gradientUnits="userSpaceOnUse" x1="20" y1="30" x2="180" y2="200"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".3" stop-color="#fff" stop-opacity=".05"/><stop offset=".55" stop-color="#000" stop-opacity=".22"/><stop offset=".75" stop-color="#fff" stop-opacity=".4"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs>` +
        '<g fill="none" stroke="currentColor" stroke-width="5"><circle cx="100" cy="16" r="11"/></g><circle cx="100" cy="16" r="11" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.5"/>' +
        `<path d="M92 26h16v14H92z" fill="currentColor"/><path fill-rule="evenodd" d="${d}" fill="currentColor"/><path fill-rule="evenodd" d="${d}" fill="url(#${u})"/>` +
        '<path d="M100 195C44 154 15 118 15 83A39.5 39.5 0 0 1 100 68A39.5 39.5 0 0 1 185 83C185 118 156 154 100 195z" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="1"/>';
    } },
    linebow: { name: '선 리본', vb: '0 0 200 160', body: () => {
      const half = (t) => `<g ${t}><path d="M100 62C74 22 26 18 22 50 19 78 66 78 100 66" ${NS}/><path d="M96 60C76 44 50 40 34 50" ${NS}/>` +
        `<path d="M95 72C86 96 70 110 58 126 50 137 40 142 30 150" ${NS}/><path d="M98 74C94 96 84 108 80 124 78 134 72 142 66 152" ${NS}/></g>`;
      return `<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">${half('')}${half('transform="translate(200 0) scale(-1 1)"')}<ellipse cx="100" cy="66" rx="8" ry="10" ${NS}/></g>`;
    } },
    heart: { name: '하트', vb: '0 0 100 92', body: () =>
      '<path fill="currentColor" d="M50 90C12 60 2 40 2 26a24 24 0 0 1 48-4 24 24 0 0 1 48 4c0 14-10 34-48 64z"/>' +
      '<path d="M14 26a13 13 0 0 1 13-13" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"/>' },
    star: { name: '별', vb: '0 0 100 96', body: () =>
      '<path fill="currentColor" d="M50 2l14.7 30.6 33.3 4.4-24.4 23.2 6.2 33.3L50 77.4 20.2 93.5l6.2-33.3L2 37l33.3-4.4z"/>' },
    sparkle: { name: '반짝임', vb: '0 0 100 100', body: () =>
      '<path fill="currentColor" d="M50 0c4 34 16 46 50 50-34 4-46 16-50 50-4-34-16-46-50-50 34-4 46-16 50-50z"/>' },
  };
  let stickerSeq = 0;
  function stickerSvg(kind) {
    const s = STICKERS[kind] || STICKERS.heart;
    // 그라데이션·마스크 id가 스티커끼리 겹치지 않도록 하나씩 번호를 붙입니다
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${s.vb}" preserveAspectRatio="none">${s.body('inv-s' + ++stickerSeq)}</svg>`;
  }

  /* ---------- 배경 무늬 · 질감 ---------- */
  function patternCss(kind, c) {
    const mix = (p) => `color-mix(in srgb, ${c} ${p}%, transparent)`;
    const dk = `color-mix(in srgb, ${c} 80%, #000)`, lt = (p) => `color-mix(in srgb, ${c} ${p}%, #fff)`;
    switch (kind) {
      // 줄 가장자리를 살짝 어둡게 해서 도톰한 천처럼 보이게 합니다
      case 'stripe': return `repeating-linear-gradient(90deg, ${dk} 0, ${c} 3.5px, ${c} 16px, ${dk} 19.5px, ${lt(36)} 19.5px, ${lt(44)} 23px, ${lt(44)} 35.5px, ${lt(36)} 39px)`;
      case 'pinstripe': return `repeating-linear-gradient(90deg, ${mix(55)} 0 1.5px, transparent 1.5px 13px)`;
      case 'dot': return `radial-gradient(${mix(70)} 2.5px, transparent 3px) 0 0/22px 22px`;
      case 'check': return `linear-gradient(90deg, ${mix(28)} 50%, transparent 50%) 0 0/39px 39px, linear-gradient(${mix(28)} 50%, transparent 50%) 0 0/39px 39px`;
      case 'grid': return `linear-gradient(90deg, ${mix(22)} 1px, transparent 1px) 0 0/19.5px 19.5px, linear-gradient(${mix(22)} 1px, transparent 1px) 0 0/19.5px 19.5px`;
      case 'wash': return `radial-gradient(70% 34% at 12% 6%, ${mix(24)}, transparent 72%), radial-gradient(60% 30% at 96% 34%, ${mix(15)}, transparent 72%), radial-gradient(80% 36% at 40% 102%, ${mix(22)}, transparent 72%)`;
      default: return '';
    }
  }
  const PATTERNS = [['', '없음'], ['stripe', '굵은 줄무늬'], ['pinstripe', '가는 줄무늬'], ['dot', '물방울'], ['check', '체크'], ['grid', '모눈'], ['wash', '수채 물들임'], ['lace', '레이스']];

  // 종이·천의 결: 노이즈 필터로 그린 작은 타일을 배경 위에 곱해 얹습니다 (이미지 파일 없이 만들어 저작권 걱정이 없습니다)
  const grain = (id, freq, oct, rgb, gain, off) =>
    `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${oct}" seed="7" stitchTiles="stitch"/>` +
    `<feColorMatrix values="0 0 0 0 ${rgb[0]}  0 0 0 0 ${rgb[1]}  0 0 0 0 ${rgb[2]}  ${gain} 0 0 0 ${off}"/></filter><rect width="240" height="240" filter="url(#${id})"/>`;
  const tile = (inner) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240">${inner}</svg>`)}")`;
  const TEXTURE_CSS = {
    paper: tile(grain('a', '0.9', 3, [0.36, 0.3, 0.24], 0.5, -0.17)),
    linen: tile(grain('a', '0.015 0.9', 2, [0.32, 0.27, 0.21], 0.5, -0.19) + grain('b', '0.9 0.015', 2, [0.32, 0.27, 0.21], 0.5, -0.19)),
    velvet: tile(grain('a', '1.1 0.16', 2, [0.12, 0, 0], 0.55, -0.16)),
  };
  const svgTile = (w, hh, inner) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}">${inner}</svg>`)}")`;
  // 레이스: 그물망 위에 꽃과 덩굴. 색은 블록의 무늬 색을 그대로 쓰도록 마스크로 씁니다.
  const LACE_TILE = (() => {
    const petal = 'M0-5C-10-12-10-25 0-30 10-25 10-12 0-5z M0-11C-4.5-15-4.5-21 0-24 4.5-21 4.5-15 0-11z';
    const flower = (x, y, sc, r) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${sc})" fill-rule="evenodd">` + times(5, (i) => `<path transform="rotate(${i * 72})" d="${petal}"/>`) + '<circle r="4.2"/></g>';
    const leaf = (x, y, r) => `<path transform="translate(${x} ${y}) rotate(${r})" d="M0 0C-5-5-5-13 0-18 5-13 5-5 0 0z"/>`;
    return svgTile(160, 160,
      '<defs><pattern id="n" width="6.5" height="6.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0H6.5M0 0V6.5" stroke="#000" stroke-width=".8"/></pattern></defs>' +
      '<rect width="160" height="160" fill="url(#n)" opacity=".5"/>' +
      '<g fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round"><path d="M40 40C70 18 92 62 120 40S152 92 120 120"/><path d="M40 40C18 70 62 92 40 120S92 152 120 120"/>' +
      '<path d="M120 120C138 150 150 140 160 160M0 0C10 20 22 10 40 40M120 40C140 30 150 14 160 0M0 160C14 150 30 140 40 120"/>' +
      '<path d="M78 78c-10-2-14 8-6 12 6 2 10-6 4-8" stroke-width="1.8"/></g>' +
      flower(40, 40, 1, 0) + flower(120, 120, 1, 36) + flower(120, 40, 0.58, 18) + flower(40, 120, 0.58, 54) +
      leaf(70, 28, 70) + leaf(92, 52, 250) + leaf(28, 70, 200) + leaf(52, 92, 20) + leaf(138, 70, 130) + leaf(70, 138, 320) + leaf(146, 100, 300) + leaf(100, 146, 150));
  })();
  // 블록 아래 가장자리: 다음 블록과 만나는 선을 물결·가리비·톱니로
  const EDGE_TILE = {
    scallop: [26, 13, svgTile(26, 13, '<circle cx="13" cy="0" r="13"/>')],
    wave: [78, 12, svgTile(78, 12, '<path d="M0 0H78V6Q58.5 18 39 6T0 6z"/>')],
    zigzag: [26, 12, svgTile(26, 12, '<path d="M0 0H26L13 12z"/>')],
  };
  const EDGES = [['', '없음'], ['scallop', '가리비'], ['wave', '물결'], ['zigzag', '톱니']];
  // 크기에 맞춰 그리는 모양 (찌그러지지 않게 너비·높이로 직접 계산)
  function heartPath(w, hh) {
    const x = (v) => f1((v / 100) * w), y = (v) => f1((v / 92) * hh);
    return `M${x(50)} ${y(90)}C${x(12)} ${y(60)} ${x(2)} ${y(40)} ${x(2)} ${y(26)}C${x(2)} ${y(-6)} ${x(46)} ${y(-6)} ${x(50)} ${y(22)}C${x(54)} ${y(-6)} ${x(98)} ${y(-6)} ${x(98)} ${y(26)}C${x(98)} ${y(40)} ${x(88)} ${y(60)} ${x(50)} ${y(90)}z`;
  }
  function scallopCard(w, hh) {
    const r = 9, nx = Math.max(3, Math.round((w - 2 * r) / 19)), ny = Math.max(3, Math.round((hh - 2 * r) / 19));
    let c = '';
    for (let i = 0; i <= nx; i++) { const x = r + ((w - 2 * r) * i) / nx; c += circ(x, r, r) + circ(x, hh - r, r); }
    for (let i = 1; i < ny; i++) { const y = r + ((hh - 2 * r) * i) / ny; c += circ(r, y, r) + circ(w - r, y, r); }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${hh}" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible"><g fill="currentColor">${c}<rect x="${r}" y="${r}" width="${w - 2 * r}" height="${hh - 2 * r}"/></g>` +
      `<rect x="${r + 7}" y="${r + 7}" width="${Math.max(0, w - 2 * r - 14)}" height="${Math.max(0, hh - 2 * r - 14)}" fill="none" stroke="#000" stroke-opacity=".16" stroke-dasharray="1.5 3.5"/></svg>`;
  }
  const TEXTURES = [['', '없음'], ['paper', '종이'], ['linen', '리넨'], ['velvet', '벨벳 결']];

  /* ---------- 토스트 · 시트 ---------- */
  let toastTimer;
  function toast(msg) {
    let t = document.querySelector('.inv-toast');
    if (!t) { t = document.createElement('div'); t.className = 'inv-toast'; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }
  function openSheet(title, build) {
    const wrap = document.createElement('div');
    wrap.className = 'inv-sheet-wrap';
    const sheet = document.createElement('div');
    sheet.className = 'inv-sheet';
    const h = document.createElement('h3');
    h.textContent = title;
    const x = document.createElement('button');
    x.className = 'x'; x.textContent = '✕'; x.setAttribute('aria-label', '닫기');
    h.appendChild(x);
    sheet.appendChild(h);
    const close = () => wrap.remove();
    x.onclick = close;
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    build(sheet, close);
    wrap.appendChild(sheet);
    document.body.appendChild(wrap);
    // 시트 안 버튼 색이 테마색을 따라가도록
    const page = document.querySelector('.inv-page');
    if (page) wrap.style.setProperty('--theme', getComputedStyle(page).getPropertyValue('--theme'));
  }
  async function copyText(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg); }
    catch (e) { toast('복사하지 못했어요. 길게 눌러 복사해 주세요'); }
  }

  function openAccountSheet(group) {
    openSheet(group.side || '마음 전하실 곳', (sheet) => {
      const list = (group.list || []).filter((a) => a.number);
      if (!list.length) {
        const p = document.createElement('p'); p.className = 'inv-note'; p.textContent = '등록된 계좌가 없습니다.';
        sheet.appendChild(p); return;
      }
      list.forEach((a) => {
        const row = document.createElement('div'); row.className = 'inv-acct';
        const left = document.createElement('div');
        const who = document.createElement('small'); who.textContent = [a.who, a.name].filter(Boolean).join(' ');
        const num = document.createElement('div'); num.textContent = [a.bank, a.number].filter(Boolean).join(' ');
        left.append(who, num);
        const b = document.createElement('button'); b.className = 'inv-btn'; b.textContent = '복사';
        b.onclick = () => copyText([a.bank, a.number].filter(Boolean).join(' '), '계좌번호를 복사했어요');
        row.append(left, b);
        sheet.appendChild(row);
      });
    });
  }

  /* ---------- 하객 사진 업로드 ---------- */
  // 2MB가 넘는 사진은 긴 변 2048px JPEG로 줄여 보냅니다 (다시 그리면서 위치 정보 같은 부가 정보도 빠집니다)
  function shrinkForUpload(file) {
    if (file.size < 2 * 1024 * 1024 && /^image\/(jpeg|png|webp)$/.test(file.type)) return Promise.resolve(file);
    return new Promise((res) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const s = Math.min(1, 2048 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((blob) => res(blob || file), 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); res(file); };
      img.src = url;
    });
  }
  // 예식이 시작됐고 아직 사진을 받는 기간(30일)인지
  const UPLOAD_DAYS = 30;
  const testMode = () => new URLSearchParams(location.search).get('test') === '1'; // 주소 뒤 ?test=1 → 예식이 시작된 것처럼 보여 줍니다
  function uploadWindow(info) {
    const start = ceremonyDate(info || {});
    if (!start) return null;
    return { start, end: new Date(start.getTime() + UPLOAD_DAYS * 864e5) };
  }
  function openUploadSheet(d) {
    const info = d.info || {};
    const start = ceremonyDate(info);
    const after = +info.unlockAfterMinutes || 0; // 따로 정하지 않으면 예식이 시작되는 시각에 열립니다
    const unlock = start ? new Date(start.getTime() + after * 6e4) : null;
    const isOpen = () => testMode() || (unlock && new Date() >= unlock);

    openSheet('사진 보내기', (sheet) => {
      const body = document.createElement('div');
      sheet.appendChild(body);

      function renderLock() {
        if (!sheet.isConnected && body.dataset.started) return;
        body.dataset.started = '1';
        if (isOpen()) return renderOpen();
        const now = new Date();
        let msg = after ? `예식이 시작되고 ${after}분 뒤에<br>사진 업로드가 열려요!` : '예식이 시작되면<br>사진 업로드가 열려요!', cnt = '';
        if (start && now >= start) {
          const remain = Math.ceil((unlock - now) / 1000);
          msg = '조금만 기다려 주세요!<br>곧 업로드가 열립니다';
          cnt = `${Math.floor(remain / 60)}분 ${pad(remain % 60)}초 남았어요`;
        }
        body.innerHTML = `<div class="inv-lock"><span class="big">🔒</span>${msg}<div class="cnt">${cnt}</div></div>`;
        setTimeout(renderLock, 1000);
      }

      function renderOpen() {
        body.innerHTML =
          '<div class="inv-drop">여기를 눌러 사진을 골라주세요<br><small>(여러 장 선택 가능 · 한 번에 20장)</small></div>' +
          '<input type="file" accept="image/*" multiple hidden>' +
          '<div class="inv-prev"></div><div class="inv-prog" hidden><i></i></div>' +
          '<input class="inv-from" type="text" maxlength="20" placeholder="보내는 분 이름 (선택)">' +
          '<button class="inv-btn big" disabled>사진 보내기</button>' +
          '<p class="inv-note">올려주신 사진은 신랑·신부에게 소중히 전달됩니다.</p>';
        const drop = body.querySelector('.inv-drop'), input = body.querySelector('input[type=file]'), from = body.querySelector('.inv-from');
        const grid = body.querySelector('.inv-prev'), prog = body.querySelector('.inv-prog'), bar = prog.firstChild;
        const send = body.querySelector('.inv-btn.big');
        let files = [];

        function draw() {
          grid.innerHTML = '';
          files.forEach((it, i) => {
            const pv = document.createElement('div'); pv.className = 'pv';
            if (it.url) { const im = document.createElement('img'); im.src = it.url; pv.appendChild(im); }
            if (it.status === 'ready') {
              const rm = document.createElement('button'); rm.className = 'rm'; rm.textContent = '✕';
              rm.onclick = () => { files.splice(i, 1); draw(); };
              pv.appendChild(rm);
            } else {
              const st = document.createElement('span');
              st.className = 'st' + (it.status === 'error' ? ' err' : '');
              st.textContent = { done: '완료 ✓', uploading: '전송중…', error: '실패' }[it.status];
              pv.appendChild(st);
            }
            grid.appendChild(pv);
          });
          send.disabled = !files.some((it) => it.status === 'ready');
        }
        function add(list) {
          for (const f of list) {
            if (!f.type.startsWith('image/')) { toast('이미지 파일만 올릴 수 있어요'); continue; }
            if (f.size > 20 * 1024 * 1024) { toast('20MB가 넘는 사진은 제외했어요'); continue; }
            if (files.length >= 20) { toast('한 번에 20장까지 올릴 수 있어요'); break; }
            files.push({ file: f, url: URL.createObjectURL(f), status: 'ready' });
          }
          draw();
        }
        drop.onclick = () => input.click();
        input.onchange = () => { add(input.files); input.value = ''; };

        send.onclick = async () => {
          const targets = files.filter((it) => it.status === 'ready');
          if (!targets.length) return;
          prog.hidden = false;
          let done = 0, failed = 0, why = '';
          for (const it of targets) {
            it.status = 'uploading'; draw(); send.disabled = true;
            try {
              await backend.guestUpload(await shrinkForUpload(it.file), it.file.name, from.value.trim(), info);
              it.status = 'done'; done++;
            } catch (err) { console.error(err); it.status = 'error'; failed++; why = why || (err && err.message) || ''; }
            bar.style.width = Math.round(((done + failed) / targets.length) * 100) + '%';
          }
          if (failed) {
            toast(done ? `${done}장 성공, ${failed}장 실패했어요. 다시 시도해 주세요` : why || '보내지 못했어요. 다시 시도해 주세요');
            files.forEach((it) => { if (it.status === 'error') it.status = 'ready'; });
          } else toast(`사진 ${done}장을 보냈어요!`);
          draw();
          setTimeout(() => { prog.hidden = true; bar.style.width = '0'; }, 1500);
        };
      }
      renderLock();
    });
  }

  /* ---------- 사진 (자르기 · 회전 반영) ---------- */
  // o: { posX, posY, zoom, turn, fx } — 틀(w×hh)을 꽉 채우고, 보이는 위치·확대·90도 회전을 반영합니다
  function photoNode(src, o, w, hh) {
    o = o || {};
    const wrap = document.createElement('div'); wrap.className = 'crop';
    const img = document.createElement('img');
    img.src = src; img.alt = ''; img.loading = 'lazy'; img.draggable = false;
    const px = o.posX == null ? 50 : +o.posX, py = o.posY == null ? 50 : +o.posY;
    const t = ((+o.turn || 0) % 360 + 360) % 360, z = Math.max(1, +o.zoom || 1);
    const fx = o.flip ? 100 - px : px; // 좌우로 뒤집은 사진은 뒤집기 전 위치로 바꿔 계산합니다
    let ox = fx, oy = py; // 돌린 사진은 화면 기준 위치를 사진 기준으로 바꿔 줍니다
    if (t === 90) { ox = py; oy = 100 - fx; } else if (t === 180) { ox = 100 - fx; oy = 100 - py; } else if (t === 270) { ox = 100 - py; oy = fx; }
    img.style.objectPosition = `${ox}% ${oy}%`;
    if (t === 90 || t === 270) Object.assign(img.style, { position: 'absolute', width: hh + 'px', height: w + 'px', left: (w - hh) / 2 + 'px', top: (hh - w) / 2 + 'px' });
    if (t || o.flip) img.style.transform = `${o.flip ? 'scaleX(-1) ' : ''}rotate(${t}deg)`;
    if (z > 1) { wrap.style.transform = `scale(${z})`; wrap.style.transformOrigin = `${px}% ${py}%`; }
    if (o.fx === 'mono') img.style.filter = 'grayscale(1) contrast(1.08)';
    else if (o.fx === 'film') img.style.filter = 'sepia(.28) saturate(.82) contrast(.94) brightness(1.04)';
    else if (o.fx === 'duo' || o.fx === 'halftone') { // 어두운 곳은 테마색, 밝은 곳은 종이색으로 찍은 듯한 2도 인쇄
      wrap.style.background = 'var(--theme0)';
      img.style.filter = 'grayscale(1) contrast(1.15)';
      img.style.mixBlendMode = 'screen';
    }
    wrap.appendChild(img);
    return wrap;
  }
  // 사진을 누르면 화면 가득 크게 보여 줍니다 (하객 화면)
  function openViewer(photos, start) {
    let i = start;
    const wrap = document.createElement('div'); wrap.className = 'inv-viewer';
    const img = document.createElement('img'); img.alt = '';
    const cnt = document.createElement('span'); cnt.className = 'cnt';
    const mk = (cls, label, text, fn) => { const b = document.createElement('button'); b.className = cls; b.type = 'button'; b.setAttribute('aria-label', label); b.textContent = text; b.onclick = (ev) => { ev.stopPropagation(); fn(); }; return b; };
    const show = () => { img.src = photos[i].src; const t = +photos[i].turn || 0; img.style.transform = t || photos[i].flip ? `${photos[i].flip ? 'scaleX(-1) ' : ''}rotate(${t}deg)` : ''; img.style.maxWidth = t % 180 ? '100vh' : ''; img.style.maxHeight = t % 180 ? '100vw' : ''; cnt.textContent = `${i + 1} / ${photos.length}`; };
    const go = (d) => { i = (i + d + photos.length) % photos.length; show(); };
    const close = () => { wrap.remove(); document.removeEventListener('keydown', key); };
    const key = (ev) => { if (ev.key === 'Escape') close(); else if (ev.key === 'ArrowLeft') go(-1); else if (ev.key === 'ArrowRight') go(1); };
    wrap.append(img, cnt, mk('x', '닫기', '✕', close));
    if (photos.length > 1) wrap.append(mk('nv l', '이전 사진', '‹', () => go(-1)), mk('nv r', '다음 사진', '›', () => go(1)));
    let sx = null;
    wrap.addEventListener('touchstart', (ev) => { sx = ev.touches[0].clientX; }, { passive: true });
    wrap.addEventListener('touchend', (ev) => { if (sx == null) return; const dx = ev.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 40 && photos.length > 1) go(dx < 0 ? 1 : -1); });
    wrap.onclick = (ev) => { if (ev.target === wrap) close(); };
    document.addEventListener('keydown', key);
    show();
    document.body.appendChild(wrap);
  }

  /* ---------- 기능 요소 ---------- */
  const WIDGETS = {
    countdown: { name: '카운트다운', w: 280, h: 72 },
    calendar: { name: '달력', w: 290, h: 260 },
    map: { name: '지도 앱 버튼', w: 330, h: 48 },
    addrcopy: { name: '주소 복사 버튼', w: 150, h: 40 },
    accounts: { name: '계좌(마음 전하실 곳) 버튼', w: 310, h: 52 },
    upload: { name: '하객 사진 올리기 버튼', w: 250, h: 56 },
    share: { name: '공유 버튼', w: 170, h: 40 },
    photobook: { name: '포토북 (사진 여러 장)', w: 330, h: 470 },
  };
  function wbtn(label, e, tag) {
    const b = document.createElement(tag || 'button');
    b.className = 'wbtn' + (e.variant === 'outline' ? ' outline' : '');
    if (!tag) b.type = 'button';
    b.textContent = label;
    return b;
  }
  function renderWidget(n, e, d, opt) {
    const info = d.info || {};
    if (e.color) n.style.setProperty('--wc', col(e.color));
    if (e.kind === 'countdown') {
      const box = document.createElement('div'); box.className = 'w-count';
      const target = ceremonyDate(info);
      const tick = () => {
        const diff = target ? target - new Date() : NaN;
        if (!(diff > 0)) {
          box.innerHTML = `<div class="c done">${target ? '오늘, 결혼합니다' : '예식일을 입력해 주세요'}</div>`;
          return false;
        }
        const v = [['DAYS', Math.floor(diff / 864e5)], ['HOURS', Math.floor((diff % 864e5) / 36e5)], ['MIN', Math.floor((diff % 36e5) / 6e4)], ['SEC', Math.floor((diff % 6e4) / 1e3)]];
        box.innerHTML = v.map(([l, x]) => `<div class="c"><b>${pad(x)}</b><span>${l}</span></div>`).join('');
        return true;
      };
      if (tick() && !opt.editor) {
        const iv = setInterval(() => { if (!box.isConnected || !tick()) clearInterval(iv); }, 1000);
      }
      n.appendChild(box);
    } else if (e.kind === 'calendar') {
      const p = dateParts(info);
      const t = document.createElement('table'); t.className = 'w-cal';
      if (p) {
        const first = new Date(Date.UTC(p.y, p.mo - 1, 1)).getUTCDay();
        const last = new Date(Date.UTC(p.y, p.mo, 0)).getUTCDate();
        let h = '<tr>' + ['일', '월', '화', '수', '목', '금', '토'].map((w, i) => `<th class="${i ? '' : 'sun'}">${w}</th>`).join('') + '</tr><tr>';
        for (let i = 0; i < first; i++) h += '<td></td>';
        for (let day = 1; day <= last; day++) {
          const dow = (first + day - 1) % 7;
          if (dow === 0 && day !== 1) h += '</tr><tr>';
          h += `<td class="${dow ? '' : 'sun'}${day === p.d ? ' on' : ''}">${day === p.d ? '<i></i>' : ''}<span>${day}</span></td>`;
        }
        t.innerHTML = h + '</tr>';
      } else t.innerHTML = '<tr><td>예식일을 입력해 주세요</td></tr>';
      n.appendChild(t);
    } else if (e.kind === 'map') {
      const q = encodeURIComponent(info.mapQuery || info.venueName || info.address || '');
      const row = document.createElement('div'); row.className = 'wrow';
      [['네이버지도', `https://map.naver.com/p/search/${q}`], ['카카오맵', `https://map.kakao.com/?q=${q}`], ['티맵', `https://tmap.life/route/search?name=${q}`]]
        .forEach(([label, href]) => { const a = wbtn(label, e, 'a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; row.appendChild(a); });
      n.appendChild(row);
    } else if (e.kind === 'accounts') {
      const row = document.createElement('div'); row.className = 'wrow';
      const groups = (info.accounts || []).filter((g) => opt.editor || (g.list || []).some((a) => a.number));
      (groups.length ? groups : [{ side: '마음 전하실 곳', list: [] }]).forEach((g) => {
        const b = wbtn(g.side || '마음 전하실 곳', e); b.onclick = () => openAccountSheet(g); row.appendChild(b);
      });
      n.appendChild(row);
    } else if (e.kind === 'upload') {
      const b = wbtn(e.label || '📷 사진 올리기', e); b.onclick = () => openUploadSheet(d); n.appendChild(b);
    } else if (e.kind === 'addrcopy') {
      const b = wbtn(e.label || '주소 복사', e); b.onclick = () => copyText(info.address || '', '주소를 복사했어요'); n.appendChild(b);
    } else if (e.kind === 'share') {
      const b = wbtn(e.label || '청첩장 공유하기', e);
      b.onclick = () => {
        const url = location.href.split('?')[0];
        if (navigator.share) navigator.share({ title: document.title, url }).catch(() => {});
        else copyText(url, '청첩장 주소를 복사했어요');
      };
      n.appendChild(b);
    } else if (e.kind === 'photobook') {
      const photos = (e.photos || []).filter((p) => p && p.src);
      if (!photos.length) {
        if (opt.editor) n.innerHTML = '<div class="ph"><span style="font-size:20px">🖼</span>포토북 · 오른쪽에서 사진을 추가해 주세요</div>';
        else n.hidden = true;
        return;
      }
      const box = document.createElement('div'); box.className = 'w-book';
      const view = (i) => { if (!opt.editor) openViewer(photos, i); };
      const btn = (text, label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', label); b.onclick = fn; return b; };
      if (e.mode === 'grid') { // 격자: 6장씩 넘겨 봅니다
        const per = 6, pages = Math.ceil(photos.length / per), gap = 8, top = pages > 1 ? 36 : 0;
        const cw = (e.w - gap) / 2, ch = (e.h - top - gap * 2) / 3;
        let page = 0;
        const pager = document.createElement('div'); pager.className = 'pg';
        const grid = document.createElement('div'); grid.className = 'grid';
        const draw = () => {
          grid.innerHTML = '';
          photos.slice(page * per, page * per + per).forEach((p, i) => {
            const c = document.createElement('div'); c.className = 'cell';
            c.style.width = cw + 'px'; c.style.height = ch + 'px';
            c.appendChild(photoNode(p.src, Object.assign({ fx: e.fx }, p), cw, ch));
            c.onclick = () => view(page * per + i);
            grid.appendChild(c);
          });
          pager.innerHTML = '';
          if (pages > 1) {
            const lab = document.createElement('span'); lab.textContent = `${page + 1} / ${pages}`;
            pager.append(btn('‹', '이전 쪽', () => { page = (page - 1 + pages) % pages; draw(); }), lab, btn('›', '다음 쪽', () => { page = (page + 1) % pages; draw(); }));
          }
        };
        draw();
        if (pages > 1) box.appendChild(pager);
        box.appendChild(grid);
      } else { // 큰 사진 한 장 + 아래에 작은 사진 줄
        const th = photos.length > 1 ? 54 : 0, gap = th ? 8 : 0, mh = e.h - th - gap;
        let cur = 0;
        const main = document.createElement('div'); main.className = 'main'; main.style.height = mh + 'px';
        const strip = document.createElement('div'); strip.className = 'strip';
        const draw = () => {
          main.innerHTML = '';
          main.appendChild(photoNode(photos[cur].src, Object.assign({ fx: e.fx }, photos[cur]), e.w, mh));
          [...strip.children].forEach((c, i) => c.classList.toggle('on', i === cur));
        };
        photos.forEach((p, i) => {
          const c = document.createElement('button'); c.type = 'button'; c.className = 'th'; c.setAttribute('aria-label', `${i + 1}번째 사진`);
          c.appendChild(photoNode(p.src, Object.assign({ fx: e.fx }, p), th, th));
          c.onclick = () => { cur = i; draw(); c.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); };
          strip.appendChild(c);
        });
        main.onclick = () => view(cur);
        draw();
        box.appendChild(main);
        if (th) box.appendChild(strip);
      }
      n.appendChild(box);
    }
  }

  /* ---------- 요소 · 블록 ---------- */
  function elNode(e, d, opt) {
    opt = opt || {};
    const n = document.createElement('div');
    n.className = 'el el-' + e.type;
    n.dataset.id = e.id;
    const s = n.style;
    s.left = e.x + 'px'; s.top = e.y + 'px'; s.width = e.w + 'px';
    if (e.type !== 'text') s.height = e.h + 'px';
    if (e.rot) s.transform = `rotate(${e.rot}deg)`;
    if (e.opacity != null && e.opacity < 1) s.opacity = e.opacity;
    if (e.anim && !opt.editor) n.dataset.anim = '1';

    if (e.type === 'text') {
      if (e.font) s.fontFamily = fontCss(e.font);
      if (e.size) s.fontSize = e.size + 'px';
      if (e.color) s.color = col(e.color);
      if (e.align) s.textAlign = e.align;
      if (e.weight) s.fontWeight = e.weight;
      if (e.ls) s.letterSpacing = e.ls + 'px';
      if (e.lh) s.lineHeight = e.lh;
      if (e.italic) s.fontStyle = 'italic';
      if (e.bg) { s.background = col(e.bg); s.padding = '6px 12px'; s.borderRadius = '8px'; }
      if (e.tshadow === 'offset') { // 겹 그림자: 글자 뒤에 같은 글자를 어긋나게 겹쳐 인쇄물처럼 도톰하게
        const c = col(e.tshadowColor, '#1a1a1a'), n2 = Math.max(1, Math.round((e.size || 15) * 0.05));
        s.textShadow = Array.from({ length: n2 * 2 }, (_, i) => `${(i + 1) / 2}px ${(i + 1) / 2}px 0 ${c}`).join(',');
      } else if (e.tshadow === 'soft') s.textShadow = `0 ${Math.max(1, Math.round((e.size || 15) * 0.06))}px ${Math.max(3, Math.round((e.size || 15) * 0.22))}px ${col(e.tshadowColor, 'rgba(0,0,0,.45)')}`;
      n.textContent = fillText(e.text, d.info);
    } else if (e.type === 'image') {
      const r = (e.radius || 0) + 'px';
      if (e.mask === 'arch') s.borderRadius = `${e.w / 2}px ${e.w / 2}px ${r} ${r}`; // 위쪽이 둥근 아치
      else if (e.mask === 'oval') s.borderRadius = '50%';
      else if (e.mask === 'heart') s.clipPath = `path('${heartPath(e.w, e.h)}')`;
      else if (e.radius) s.borderRadius = r;
      if (e.border) s.border = `${e.border}px solid ${col(e.borderColor, '#fff')}`;
      if (e.shadow) s.boxShadow = '0 6px 18px rgba(0,0,0,.22)';
      if (e.fade) { // 가장자리가 바탕으로 스며들게
        const g = e.fade === 'top' ? 'linear-gradient(to top,#000 55%,transparent)' : e.fade === 'both' ? 'linear-gradient(transparent,#000 22%,#000 72%,transparent)' : 'linear-gradient(#000 52%,transparent)';
        s.webkitMaskImage = g; s.maskImage = g;
      }
      if (e.src) {
        const bw = 2 * (e.border || 0);
        n.appendChild(photoNode(e.src, e, e.w - bw, e.h - bw));
        if (e.fx === 'halftone') { const dots = document.createElement('div'); dots.className = 'fx-dots'; n.appendChild(dots); }
      } else if (opt.editor) {
        n.innerHTML = '<div class="ph"><span style="font-size:20px">🖼</span>사진 넣기</div>';
      } else n.hidden = true;
    } else if (e.type === 'sticker') {
      s.color = col(e.color, 'var(--theme)');
      if (e.emboss) s.filter = 'drop-shadow(-1px -1px .6px rgba(255,255,255,.95)) drop-shadow(1.2px 1.6px 1.2px rgba(0,0,0,.3))'; // 종이를 눌러 찍은 듯한 돋을새김
      else if (e.shadow) s.filter = 'drop-shadow(0 4px 5px rgba(0,0,0,.28))';
      n.innerHTML = stickerSvg(e.kind);
    } else if (e.type === 'emoji') {
      s.fontSize = Math.round(Math.min(e.w, e.h) * 0.82) + 'px';
      n.textContent = e.char || '💐';
    } else if (e.type === 'shape' && e.kind === 'scallop') {
      s.color = col(e.fill, 'var(--theme)');
      n.innerHTML = scallopCard(e.w, e.h);
    } else if (e.type === 'shape') {
      s.background = col(e.fill, 'var(--theme)');
      if (e.kind === 'heart') s.clipPath = `path('${heartPath(e.w, e.h)}')`;
      if (e.kind === 'arch') s.borderRadius = `${e.w / 2}px ${e.w / 2}px ${e.radius || 0}px ${e.radius || 0}px`;
      if (e.kind !== 'arch') s.borderRadius = e.kind === 'ellipse' ? '50%' : (e.radius || 0) + 'px';
      if (e.border) { s.borderWidth = e.border + 'px'; s.borderColor = col(e.borderColor, 'var(--ink)'); }
    } else if (e.type === 'widget') {
      renderWidget(n, e, d, opt);
    }
    return n;
  }

  function blockNode(b, d, opt) {
    const sec = document.createElement('section');
    sec.className = 'blk';
    sec.dataset.id = b.id;
    sec.style.height = b.h + 'px';
    if (b.tone === 'dark') sec.classList.add('dark'); // 테마색 바탕에 종이색 글자·버튼
    if (b.bg) sec.style.background = col(b.bg);
    const edge = EDGE_TILE[b.edge];
    if (edge) {
      const m = `linear-gradient(#000,#000) top/100% calc(100% - ${edge[1]}px) no-repeat, ${edge[2]} bottom left/${edge[0]}px ${edge[1]}px repeat-x`;
      sec.style.webkitMask = m; sec.style.mask = m;
      sec.dataset.edge = b.edge;
    }
    if (b.pattern) {
      const p = document.createElement('div'); p.className = 'blk-bg';
      const pc = col(b.patternColor, 'var(--theme)');
      if (b.pattern === 'lace') { p.style.background = pc; p.style.webkitMaskImage = p.style.maskImage = LACE_TILE; p.style.webkitMaskSize = p.style.maskSize = '160px 160px'; }
      else p.style.background = patternCss(b.pattern, pc);
      if (b.patternOpacity != null) p.style.opacity = b.patternOpacity;
      sec.appendChild(p);
    }
    if (b.image) {
      const im = document.createElement('div'); im.className = 'blk-bg';
      im.style.backgroundImage = `url("${String(b.image).replace(/"/g, '%22')}")`;
      sec.appendChild(im);
      if (b.dim) { const dm = document.createElement('div'); dm.className = 'blk-dim'; dm.style.opacity = b.dim; sec.appendChild(dm); }
    }
    // 질감: 블록에서 따로 고르지 않으면 전체 스타일의 질감을 따릅니다 ('none'은 이 블록만 끄기)
    const tex = b.texture ? b.texture : (d.style || {}).texture;
    if (tex && TEXTURE_CSS[tex]) {
      const t = document.createElement('div'); t.className = 'blk-tex';
      t.style.backgroundImage = TEXTURE_CSS[tex];
      sec.appendChild(t);
    }
    (b.els || []).forEach((e) => sec.appendChild(elNode(e, d, opt)));
    return sec;
  }

  function applyStyle(root, d) {
    const st = d.style || {};
    root.style.setProperty('--theme', st.theme || '#b3262e');
    root.style.setProperty('--theme0', st.theme || '#b3262e'); // 어두운 블록 안에서도 원래 테마색을 쓸 수 있게
    root.style.setProperty('--bg', st.bg || '#fffaf7');
    root.style.setProperty('--bg0', st.bg || '#fffaf7');
    root.style.setProperty('--ink', st.ink || '#3b3331');
    root.style.setProperty('--base-font', `'${st.font || 'Gowun Batang'}',serif`);
    root.style.setProperty('--base-size', (st.size || 15) + 'px');
  }
  function renderPage(root, d, opt) {
    root.innerHTML = '';
    applyStyle(root, d);
    (d.blocks || []).forEach((b) => root.appendChild(blockNode(b, d, opt)));
  }

  /* ---------- 하객용 페이지 시작 ---------- */
  async function loadDesign() {
    if (new URLSearchParams(location.search).get('draft') === '1') { // 편집기의 "미리보기"
      try { const dr = JSON.parse(localStorage.getItem(DRAFT_KEY)); if (dr && dr.design) return dr.design; } catch (e) { /* 저장본으로 */ }
    }
    try { return await backend.loadDesign(); } catch (e) { /* 아래에서 안내 */ }
    return null;
  }
  // 예식이 시작되면 "하객 사진 올리기"가 든 블록을 첫 블록 바로 아래로 올려 그립니다.
  // 저장된 순서는 바꾸지 않고 하객 화면에서 그릴 때만 적용합니다 (요소의 lift가 'off'면 그대로 둡니다).
  function liftUpload(d) {
    const blocks = d.blocks || [], win = uploadWindow(d.info), now = new Date();
    if (!testMode() && !(win && now >= win.start && now <= win.end)) return blocks;
    const at = blocks.findIndex((b) => (b.els || []).some((e) => e.type === 'widget' && e.kind === 'upload' && e.lift !== 'off'));
    if (at < 2) return blocks;
    const out = blocks.slice();
    out.splice(1, 0, out.splice(at, 1)[0]);
    return out;
  }
  async function mount(root) {
    const fit = () => { root.style.zoom = Math.min(window.innerWidth, 480) / BASE_W; };
    fit();
    window.addEventListener('resize', fit);
    const d = await loadDesign();
    if (!d || !(d.blocks || []).length) {
      root.innerHTML = '<div class="inv-empty">아직 청첩장이 만들어지지 않았어요.' + (backend.hosted ? '' : '<br>편집기(editor.html)에서 만들고 저장해 주세요.') + '</div>';
      return;
    }
    const io = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { threshold: 0.15 });
    const draw = () => {
      renderPage(root, Object.assign({}, d, { blocks: liftUpload(d) }), {});
      root.querySelectorAll('.blk').forEach((b) => io.observe(b));
    };
    draw();
    const i = d.info || {};
    if (i.groomKo && i.brideKo) document.title = `${i.groomKo} ♥ ${i.brideKo} 결혼합니다`;
    // 청첩장을 열어 둔 채 예식 시각이 되면 그때 사진 올리기 블록을 위로 올립니다
    const win = uploadWindow(i), wait = win ? win.start - new Date() : -1;
    if (wait > 0 && wait < 2e9) setTimeout(draw, wait + 500);
  }

  window.INV = {
    BASE_W, DRAFT_KEY, FONTS, STICKERS, WIDGETS, PATTERNS, TEXTURES, EDGES, TOKENS,
    fillText, dateParts, stickerSvg, photoNode, elNode, blockNode, applyStyle, renderPage, mount, toast, backend,
  };
})();
