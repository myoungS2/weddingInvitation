/**
 * 모바일 청첩장 — 하객 사진 업로드 수신 서버 (Google Apps Script)
 *
 * 하객이 청첩장에서 올린 사진을 내 구글 드라이브 폴더에 저장합니다.
 * 설정 방법은 프로젝트의 README.md를 참고하세요.
 */

// ✏️ 1) 사진을 저장할 구글 드라이브 폴더 ID
//    드라이브에서 폴더를 열었을 때 주소창의
//    https://drive.google.com/drive/folders/【이 부분】 을 복사해 넣으세요.
const FOLDER_ID = '여기에_폴더_ID를_넣으세요';

// ✏️ 2) 예식 시작 시각 (index.html의 CONFIG.ceremony와 동일하게)
const CEREMONY_TIME = '2026-10-24T13:00:00+09:00';

// ✏️ 3) 예식 시작 후 몇 분 뒤부터 업로드를 허용할지 (0이면 예식이 시작되자마자)
const UNLOCK_AFTER_MINUTES = 0;

// 파일 1장당 최대 크기 (MB)
const MAX_FILE_MB = 20;

function doPost(e) {
  try {
    // 시간 잠금: 예식이 시작되기 전에는 서버에서도 거절
    // (브라우저 시계는 조작할 수 있으므로 서버에서 한 번 더 확인)
    const unlockAt = new Date(new Date(CEREMONY_TIME).getTime() + UNLOCK_AFTER_MINUTES * 60 * 1000);
    if (new Date() < unlockAt) {
      return json_({ ok: false, error: 'not_open_yet', message: '아직 업로드 시간이 아닙니다.' });
    }

    const body = JSON.parse(e.postData.contents);
    if (!body.data || !body.mimeType || !String(body.mimeType).startsWith('image/')) {
      return json_({ ok: false, error: 'invalid_file', message: '이미지 파일만 업로드할 수 있습니다.' });
    }

    const bytes = Utilities.base64Decode(body.data);
    if (bytes.length > MAX_FILE_MB * 1024 * 1024) {
      return json_({ ok: false, error: 'too_large', message: '파일이 너무 큽니다.' });
    }

    // 파일명: 업로드시각_원본이름 (겹침 방지)
    const stamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd_HHmmss');
    const safeName = String(body.filename || 'photo.jpg').replace(/[\\/:*?"<>|]/g, '_');
    const blob = Utilities.newBlob(bytes, body.mimeType, stamp + '_' + safeName);

    DriveApp.getFolderById(FOLDER_ID).createFile(blob);

    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: 'server_error', message: String(err) });
  }
}

// 브라우저에서 URL을 직접 열었을 때 동작 확인용
function doGet() {
  return json_({ ok: true, message: '청첩장 사진 업로드 서버가 켜져 있어요 🍃' });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
