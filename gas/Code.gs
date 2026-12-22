/**
 * 알림On (noti.srider.kr) - Google Apps Script 백엔드 (Code.gs)
 *
 * Google Sheets 6개 시트(칠판목록, 공지목록, 확인로그, 감사로그, 사용자목록, 시스템설정)를 데이터베이스로 사용하여
 * 교실 전자칠판 실시간 공지 수신, RBAC 기반 교직원 인증, 감사로그, 원격 제어 및 무음 설정 기능을 제공합니다.
 */

const SHEET_BOARDS = '칠판목록';
const SHEET_NOTICES = '공지목록';
const SHEET_LOGS = '확인로그';
const SHEET_AUDIT = '감사로그';
const SHEET_USERS = '사용자목록';
const SHEET_SETTINGS = '시스템설정';
const SHEET_DEVICES = '기기목록';
const SHEET_PIN_RESETS = 'PIN초기화요청';
const PROP_VERSION = 'DATA_VERSION';
const SESSION_PREFIX = 'SES_';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7일
const SETUP_TOKEN_PREFIX = 'SETUP_';
const SETUP_TOKEN_TTL_MS = 10 * 60 * 1000; // 10분
const PIN_LOCK_PREFIX = 'PIN_LOCK_';
const PIN_MAX_FAILURES = 5;
const PIN_LOCKOUT_MS = 10 * 60 * 1000; // 10분 (600초)
const PIN_LOCKED_MESSAGE_ = 'PIN 입력 오류가 5회 누적되어 10분간 입력이 제한됩니다.';

// 로그인 전(세션 토큰 없이) 호출을 허용하는 공개 POST 액션 화이트리스트
const PUBLIC_POST_ACTIONS_ = {
  resolveUserEntry: true,
  registerTeacherPin: true,
  registerPin: true,
  setupPin: true,
  setInitialPin: true,
  verifyClassSetupPin: true,
  registerDevice: true,
  login: true,
  verifyPin: true,
  loginByPin: true,
  logout: true,
  requestPinReset: true,
  ackNotice: true,
  changePin: true
};

// 온라인 판정 기준 시간 (밀리초): 90초 이내 접속 시 온라인
const ONLINE_THRESHOLD_MS = 90 * 1000;

// 기본 고등학교 정규 수업 시정표 (1~7교시)
const DEFAULT_CLASS_PERIODS_ = [
  { label: '1교시', start: '08:50', end: '09:40' },
  { label: '2교시', start: '09:50', end: '10:40' },
  { label: '3교시', start: '10:50', end: '11:40' },
  { label: '4교시', start: '11:50', end: '12:40' },
  { label: '5교시', start: '13:40', end: '14:30' },
  { label: '6교시', start: '14:40', end: '15:30' },
  { label: '7교시', start: '15:40', end: '16:30' }
];

// 기본 요일별 하교 후 자동 공지 회수 시각 (주말 제외)
const DEFAULT_AUTO_EXPIRE_SCHEDULE_ = {
  mon: '16:30',
  tue: '16:30',
  wed: '15:30',
  thu: '15:30',
  fri: '15:30'
};

// 기본 쌤타임(ttime.srider.kr) 공개 시간표·교원 API 기본 URL
const DEFAULT_TTIME_API_URL_ = 'https://ttime.srider.kr/api/public/timetable';
const DEFAULT_TTIME_TEACHERS_API_URL_ = 'https://ttime.srider.kr/api/public/teachers';
const TTIME_TEACHERS_CACHE_KEY_ = 'TTIME_TEACHERS_V1';
const TTIME_TEACHERS_CACHE_SEC_ = 1800; // 30분 캐시

// 기본 대기 화면 위젯 카드 표시 순서 (좌 -> 중 -> 우)
const DEFAULT_WIDGET_ORDER_ = 'weather,meal,timetable';

// 기본 교실 대기 화면 배경 컬러 테마 (navy | emerald | black | indigo | charcoal)
const DEFAULT_STANDBY_THEME_ = 'navy';
const STANDBY_THEME_ORDER_ = ['navy', 'emerald', 'black', 'indigo', 'charcoal'];

// 기본 대기 화면 중앙 위젯 설정 (날씨 · 학교 급식 · 학급 시간표 · 학교 로고 슬라이더)
const DEFAULT_STANDBY_WIDGETS_ = {
  enabled: true,
  order: ['weather', 'meal', 'timetable'],
  theme: DEFAULT_STANDBY_THEME_,
  selectedTheme: DEFAULT_STANDBY_THEME_,
  autoThemeEnabled: false,
  weather: {
    enabled: true,
    locationName: '서울특별시',
    latitude: 37.5665,
    longitude: 126.978
  },
  meal: {
    enabled: true,
    schoolName: '',
    officeCode: '',
    schoolCode: '',
    neisApiKey: '',
    customLunchMenu: '',
    customDinnerMenu: ''
  },
  timetable: {
    enabled: true,
    apiUrl: DEFAULT_TTIME_API_URL_
  },
  logoSlider: {
    enabled: true,
    schoolName: '우리 학교 알림On',
    schoolMotto: '바른 인성과 창의성을 갖춘 행복한 배움터',
    intervalSeconds: 6,
    slides: [
      {
        id: 'slide_default_emblem',
        imageUrl: '/noti-logo.png',
        title: '우리 학교 교표 · 엠블럼',
        subtitle: '위젯 설정에서 학교 로고 이미지와 교훈 문구를 자유롭게 등록하세요'
      },
      {
        id: 'slide_default_values',
        imageUrl: '',
        title: '오늘도 서로 배려하며 즐거운 하루',
        subtitle: '수업 집중 · 안전 생활 · 친구 존중'
      }
    ]
  }
};

/**
 * 초기 시트 생성 및 서식 초기화
 * Apps Script 에디터에서 최초 1회 직접 실행하거나, 자동 호출됩니다.
 */
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const configs = [
    {
      name: SHEET_BOARDS,
      headers: ['호실코드', '교실명', '고정IP', '마지막접속', '상태', '화면상태'],
      textColumns: [1, 2, 3, 4, 5, 6],
      widths: [110, 180, 150, 210, 100, 110]
    },
    {
      name: SHEET_NOTICES,
      headers: ['공지ID', '유형', '대상', '제목', '내용', '등록일시', '만료일시', '활성여부', '최종수정일시', '작성자ID', '작성자', '예약발송일시'],
      textColumns: [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12],
      widths: [190, 110, 160, 240, 360, 200, 200, 90, 200, 130, 180, 200]
    },
    {
      name: SHEET_LOGS,
      headers: ['일시', '호실코드', '공지ID', '확인여부'],
      textColumns: [1, 2, 3, 4],
      widths: [210, 110, 190, 110]
    },
    {
      name: SHEET_AUDIT,
      headers: ['로그일시', '작업자', '액션유형', '대상공지ID', '공지제목', '대상호실', '상세내용'],
      textColumns: [1, 2, 3, 4, 5, 6, 7],
      widths: [200, 160, 120, 190, 240, 160, 340]
    },
    {
      name: SHEET_USERS,
      headers: ['사용자ID', '이름', '소속/직책', 'PIN번호', '권한등급', '담당호실', '활성여부', 'PIN해시'],
      textColumns: [1, 2, 3, 4, 5, 6, 8],
      widths: [130, 130, 170, 100, 110, 220, 90, 260]
    }
  ];

  configs.forEach(function (cfg) {
    let sheet = ss.getSheetByName(cfg.name);
    if (!sheet) {
      sheet = ss.insertSheet(cfg.name);
    }

    // 1행 헤더가 비어있거나 누락된 열이 있는 경우 채워넣기
    const firstRow = sheet.getRange(1, 1, 1, cfg.headers.length).getValues()[0];
    const hasAnyHeader = firstRow.some(function (cell) { return String(cell).trim() !== ''; });
    if (!hasAnyHeader) {
      sheet.getRange(1, 1, 1, cfg.headers.length).setValues([cfg.headers]);
    } else {
      for (let h = 0; h < cfg.headers.length; h++) {
        if (String(firstRow[h] || '').trim() === '') {
          sheet.getRange(1, h + 1).setValue(cfg.headers[h]);
        }
      }
    }

    // 헤더 스타일 적용
    const headerRange = sheet.getRange(1, 1, 1, cfg.headers.length);
    headerRange
      .setBackground('#0F172A')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sheet.setRowHeight(1, 34);
    sheet.setFrozenRows(1);

    // '3-1' 같은 호실코드나 '0123' 같은 PIN이 날짜/숫자로 변환되지 않도록 텍스트 서식('@') 고정
    const maxRows = Math.max(sheet.getMaxRows(), 500);
    cfg.textColumns.forEach(function (colIdx) {
      sheet.getRange(1, colIdx, maxRows, 1).setNumberFormat('@');
    });

    cfg.widths.forEach(function (w, idx) {
      sheet.setColumnWidth(idx + 1, w);
    });
  });

  // 사용자목록 시트가 비어있으면 샘플 최고관리자 계정 1개 자동 생성
  const userSheet = ss.getSheetByName(SHEET_USERS);
  if (userSheet && userSheet.getLastRow() < 2) {
    userSheet.getRange(2, 1, 1, 6).setNumberFormat('@');
    userSheet.getRange(2, 1, 1, 7).setValues([[
      'admin',
      '최고관리자',
      '정보부',
      '2026',
      'SUPER',
      'ALL',
      true
    ]]);
  }

  // 시스템설정, 기기목록, PIN초기화요청 시트 초기화
  ensureSystemSettingsSheet_(ss);
  ensureDevicesSheet_(ss);
  ensurePinResetsSheet_(ss);

  // 기본 시트(Sheet1 등)가 비어있고 위 7개 시트가 존재하면 정리
  const defaultSheet = ss.getSheetByName('시트1') || ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 7 && defaultSheet.getLastRow() === 0) {
    ss.deleteSheet(defaultSheet);
  }

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty(PROP_VERSION)) {
    props.setProperty(PROP_VERSION, String(Date.now()));
  }

  return { ok: true, message: '시트 초기화가 완료되었습니다.' };
}

/**
 * 시스템설정 시트 자동 초기화 (없으면 생성 후 기본 4개 설정 행 추가)
 */
function ensureSystemSettingsSheet_(ss) {
  let sheet = ss.getSheetByName(SHEET_SETTINGS);
  const headers = ['설정키', '설정값', '설명'];
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_SETTINGS);
    sheet.getRange(1, 1, 1, 3).setValues([headers]);
    sheet.getRange(1, 1, 1, 3)
      .setBackground('#0F172A')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sheet.setRowHeight(1, 34);
    sheet.setFrozenRows(1);
    const maxRows = Math.max(sheet.getMaxRows(), 200);
    sheet.getRange(1, 1, maxRows, 3).setNumberFormat('@');
    sheet.setColumnWidth(1, 180);
    sheet.setColumnWidth(2, 460);
    sheet.setColumnWidth(3, 280);
  } else {
    const firstRow = sheet.getRange(1, 1, 1, 3).getValues()[0];
    const hasAnyHeader = firstRow.some(function (cell) { return String(cell).trim() !== ''; });
    if (!hasAnyHeader) {
      sheet.getRange(1, 1, 1, 3).setValues([headers]);
      sheet.getRange(1, 1, 1, 3)
        .setBackground('#0F172A')
        .setFontColor('#FFFFFF')
        .setFontWeight('bold')
        .setHorizontalAlignment('center')
        .setVerticalAlignment('middle');
      sheet.setRowHeight(1, 34);
      sheet.setFrozenRows(1);
    }
  }

  const existingKeys = {};
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const keyValues = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < keyValues.length; i++) {
      const k = normalizeText_(keyValues[i][0]);
      if (k) existingKeys[k] = i + 2;
    }
  }

  const defaults = [
    ['clientReloadToken', String(Date.now()), '전 교실 전자칠판 원격 새로고침 토큰'],
    ['examSilentMode', 'FALSE', '시험 기간 전체 무음 모드 (긴급공지 포함 모든 차임벨 음소거)'],
    ['scheduleAutoSilent', 'TRUE', '정규 수업 시간 일반 공지 자동 무음 모드'],
    ['keepScreenAwake', 'TRUE', '전 교실 전자칠판 화면 꺼짐 방지(Wake Lock) 일괄 제어'],
    ['classPeriods', JSON.stringify(DEFAULT_CLASS_PERIODS_), '교시별 정규 수업 시정표 JSON'],
    ['autoExpireEnabled', 'TRUE', '하교 후 요일별 자동 공지 회수 활성화 여부'],
    ['autoExpireSchedule', JSON.stringify(DEFAULT_AUTO_EXPIRE_SCHEDULE_), '요일별 자동 공지 회수 시각 JSON (mon~fri)'],
    ['lastAutoExpireDate', '', '마지막 자동 공지 회수 실행 일자 (KST yyyy-MM-dd)'],
    ['standbyWidgets', JSON.stringify(DEFAULT_STANDBY_WIDGETS_), '전자칠판 대기 화면 위젯 설정 JSON (날씨 · 급식 · 로고 슬라이더)'],
    ['neisEnabled', 'TRUE', '나이스(NEIS) 급식 자동 연동 활성화 여부'],
    ['neisOfficeCode', '', '나이스(NEIS) 시도교육청 코드 (예: B10 서울특별시교육청)'],
    ['neisSchoolCode', '', '나이스(NEIS) 표준학교코드 7자리'],
    ['neisSchoolName', '', '나이스(NEIS) 연동 학교명'],
    ['neisApiKey', '', '나이스(NEIS) Open API 인증키 (선택)'],
    ['widgetWeatherEnabled', 'TRUE', '대기 화면 날씨 위젯 표시 여부'],
    ['widgetMealEnabled', 'TRUE', '대기 화면 급식 위젯 표시 여부'],
    ['timetableEnabled', 'TRUE', '대기 화면 학급 시간표 위젯 표시 여부'],
    ['ttimeApiUrl', DEFAULT_TTIME_API_URL_, '쌤타임(ttime.srider.kr) 공개 시간표 API 기본 URL'],
    ['widgetOrder', DEFAULT_WIDGET_ORDER_, '대기 화면 위젯 카드 표시 순서 (weather,meal,timetable)'],
    ['standbyTheme', DEFAULT_STANDBY_THEME_, '교실 대기 화면 배경 컬러 테마 (하위 호환 키)'],
    ['selectedTheme', DEFAULT_STANDBY_THEME_, '교실 대기 화면 수동 지정 배경 컬러 테마 (navy, emerald, black, indigo, charcoal)'],
    ['autoThemeEnabled', 'FALSE', '일일 테마 자동 변경 활성화 여부 (KST 자정 기준 5종 순환)'],
    ['CLASS_MASTER_PIN', '2026', '교실 단말기(/class) 초기 세팅 전용 마스터키 (4~6자리 숫자)']
  ];

  const rowsToAppend = [];
  defaults.forEach(function (item) {
    if (!existingKeys[item[0]]) {
      rowsToAppend.push(item);
    }
  });

  if (rowsToAppend.length > 0) {
    const startRow = Math.max(sheet.getLastRow() + 1, 2);
    sheet.getRange(startRow, 1, rowsToAppend.length, 3)
      .setNumberFormat('@')
      .setValues(rowsToAppend);
  }

  return sheet;
}

function sanitizeClassPeriods_(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return DEFAULT_CLASS_PERIODS_.slice();
    try {
      list = JSON.parse(trimmed);
    } catch (err) {
      return DEFAULT_CLASS_PERIODS_.slice();
    }
  }
  if (!Array.isArray(list)) return DEFAULT_CLASS_PERIODS_.slice();

  const cleaned = [];
  const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
  for (let i = 0; i < list.length && cleaned.length < 15; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const label = normalizeText_(item.label) || ((cleaned.length + 1) + '교시');
    const start = normalizeText_(item.start);
    const end = normalizeText_(item.end);
    if (!timeRegex.test(start) || !timeRegex.test(end)) continue;
    if (start >= end) continue;
    cleaned.push({ label: label, start: start, end: end });
  }
  return cleaned.length > 0 ? cleaned : DEFAULT_CLASS_PERIODS_.slice();
}

function sanitizeAutoExpireSchedule_(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return Object.assign({}, DEFAULT_AUTO_EXPIRE_SCHEDULE_);
    }
    try {
      obj = JSON.parse(trimmed);
    } catch (err) {
      return Object.assign({}, DEFAULT_AUTO_EXPIRE_SCHEDULE_);
    }
  }
  if (!obj || typeof obj !== 'object') {
    return Object.assign({}, DEFAULT_AUTO_EXPIRE_SCHEDULE_);
  }

  const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const keys = ['mon', 'tue', 'wed', 'thu', 'fri'];
  const result = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const val = normalizeText_(obj[k]);
    result[k] = timeRegex.test(val) ? val : DEFAULT_AUTO_EXPIRE_SCHEDULE_[k];
  }
  return result;
}

function sanitizeWidgetOrder_(raw) {
  const defaults = ['weather', 'meal', 'timetable'];
  let tokens = [];
  if (Array.isArray(raw)) {
    tokens = raw;
  } else if (typeof raw === 'string') {
    tokens = raw.split(',');
  }
  const result = [];
  for (let i = 0; i < tokens.length; i++) {
    const clean = normalizeText_(tokens[i]).toLowerCase();
    if (
      (clean === 'weather' || clean === 'meal' || clean === 'timetable') &&
      result.indexOf(clean) === -1
    ) {
      result.push(clean);
    }
  }
  for (let j = 0; j < defaults.length; j++) {
    if (result.indexOf(defaults[j]) === -1) {
      result.push(defaults[j]);
    }
  }
  return result.join(',');
}

function sanitizeStandbyTheme_(raw) {
  const clean = normalizeText_(raw).toLowerCase();
  if (STANDBY_THEME_ORDER_.indexOf(clean) !== -1) {
    return clean;
  }
  return DEFAULT_STANDBY_THEME_;
}

function getDailyAutoStandbyTheme_(dateObj) {
  const targetDate = dateObj instanceof Date ? dateObj : new Date();
  const ymd = Utilities.formatDate(targetDate, 'Asia/Seoul', 'yyyy-MM-dd');
  const parts = ymd.split('-');
  if (parts.length !== 3) {
    return DEFAULT_STANDBY_THEME_;
  }
  const dayNumber = Math.floor(
    Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) / 86400000
  );
  const len = STANDBY_THEME_ORDER_.length;
  const idx = ((dayNumber % len) + len) % len;
  return STANDBY_THEME_ORDER_[idx];
}

function sanitizeStandbyWidgets_(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return JSON.parse(JSON.stringify(DEFAULT_STANDBY_WIDGETS_));
    }
    try {
      obj = JSON.parse(trimmed);
    } catch (err) {
      return JSON.parse(JSON.stringify(DEFAULT_STANDBY_WIDGETS_));
    }
  }
  if (!obj || typeof obj !== 'object') {
    return JSON.parse(JSON.stringify(DEFAULT_STANDBY_WIDGETS_));
  }

  const base = DEFAULT_STANDBY_WIDGETS_;
  const w = obj.weather && typeof obj.weather === 'object' ? obj.weather : {};
  const m = obj.meal && typeof obj.meal === 'object' ? obj.meal : {};
  const t = obj.timetable && typeof obj.timetable === 'object' ? obj.timetable : {};
  const l = obj.logoSlider && typeof obj.logoSlider === 'object' ? obj.logoSlider : {};

  const lat = Number(w.latitude);
  const lon = Number(w.longitude);
  const intervalSec = Number(l.intervalSeconds);

  const slides = [];
  if (Array.isArray(l.slides)) {
    for (let i = 0; i < l.slides.length && slides.length < 10; i++) {
      const s = l.slides[i];
      if (!s || typeof s !== 'object') continue;
      const imageUrl = normalizeText_(s.imageUrl);
      const title = normalizeText_(s.title);
      const subtitle = normalizeText_(s.subtitle);
      if (!imageUrl && !title && !subtitle) continue;
      slides.push({
        id: normalizeText_(s.id) || ('slide_' + (slides.length + 1)),
        imageUrl: imageUrl,
        title: title,
        subtitle: subtitle
      });
    }
  }

  const cleanedSelectedTheme = sanitizeStandbyTheme_(
    obj.selectedTheme !== undefined ? obj.selectedTheme : obj.theme
  );
  const cleanedAutoTheme = obj.autoThemeEnabled !== undefined ? toBool_(obj.autoThemeEnabled) : false;

  return {
    enabled: obj.enabled !== undefined ? Boolean(obj.enabled) : base.enabled,
    order: sanitizeWidgetOrder_(obj.order).split(','),
    theme: cleanedSelectedTheme,
    selectedTheme: cleanedSelectedTheme,
    autoThemeEnabled: cleanedAutoTheme,
    weather: {
      enabled: w.enabled !== undefined ? Boolean(w.enabled) : base.weather.enabled,
      locationName: normalizeText_(w.locationName) || base.weather.locationName,
      latitude: isFinite(lat) && lat >= -90 && lat <= 90 ? lat : base.weather.latitude,
      longitude: isFinite(lon) && lon >= -180 && lon <= 180 ? lon : base.weather.longitude
    },
    meal: {
      enabled: m.enabled !== undefined ? Boolean(m.enabled) : base.meal.enabled,
      schoolName: normalizeText_(m.schoolName),
      officeCode: normalizeText_(m.officeCode).toUpperCase(),
      schoolCode: normalizeText_(m.schoolCode),
      neisApiKey: normalizeText_(m.neisApiKey),
      customLunchMenu: m.customLunchMenu !== undefined && m.customLunchMenu !== null ? String(m.customLunchMenu) : '',
      customDinnerMenu: m.customDinnerMenu !== undefined && m.customDinnerMenu !== null ? String(m.customDinnerMenu) : ''
    },
    timetable: {
      enabled: t.enabled !== undefined ? Boolean(t.enabled) : base.timetable.enabled,
      apiUrl: normalizeText_(t.apiUrl) || base.timetable.apiUrl
    },
    logoSlider: {
      enabled: l.enabled !== undefined ? Boolean(l.enabled) : base.logoSlider.enabled,
      schoolName: normalizeText_(l.schoolName) || base.logoSlider.schoolName,
      schoolMotto: l.schoolMotto !== undefined && l.schoolMotto !== null ? normalizeText_(l.schoolMotto) : base.logoSlider.schoolMotto,
      intervalSeconds: isFinite(intervalSec) && intervalSec >= 3 && intervalSec <= 30 ? Math.round(intervalSec) : base.logoSlider.intervalSeconds,
      slides: slides.length > 0 ? slides : base.logoSlider.slides.slice()
    }
  };
}

function readSystemSettings_(ss) {
  const sheet = ensureSystemSettingsSheet_(ss);
  const lastRow = sheet.getLastRow();
  const map = {};
  if (lastRow >= 2) {
    const values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < values.length; i++) {
      const k = normalizeText_(values[i][0]);
      if (k) {
        map[k] = values[i][1];
      }
    }
  }

  const reloadToken = normalizeText_(map.clientReloadToken) || String(Date.now());
  const examSilentMode = map.examSilentMode !== undefined ? toBool_(map.examSilentMode) : false;
  const scheduleAutoSilent = map.scheduleAutoSilent !== undefined ? toBool_(map.scheduleAutoSilent) : true;
  const keepScreenAwake = map.keepScreenAwake !== undefined ? toBool_(map.keepScreenAwake) : true;
  const classPeriods = sanitizeClassPeriods_(map.classPeriods);
  const autoExpireEnabled = map.autoExpireEnabled !== undefined ? toBool_(map.autoExpireEnabled) : true;
  const autoExpireSchedule = sanitizeAutoExpireSchedule_(map.autoExpireSchedule);
  const lastAutoExpireDate = normalizeText_(map.lastAutoExpireDate);
  const standbyWidgets = sanitizeStandbyWidgets_(map.standbyWidgets);

  const neisOfficeCode = normalizeText_(map.neisOfficeCode).toUpperCase() || standbyWidgets.meal.officeCode || '';
  const neisSchoolCode = normalizeText_(map.neisSchoolCode) || standbyWidgets.meal.schoolCode || '';
  const neisSchoolName = normalizeText_(map.neisSchoolName) || standbyWidgets.meal.schoolName || '';
  const neisApiKey = normalizeText_(map.neisApiKey) || standbyWidgets.meal.neisApiKey || '';
  const widgetWeatherEnabled = map.widgetWeatherEnabled !== undefined
    ? toBool_(map.widgetWeatherEnabled)
    : standbyWidgets.weather.enabled;
  const widgetMealEnabled = map.widgetMealEnabled !== undefined
    ? toBool_(map.widgetMealEnabled)
    : standbyWidgets.meal.enabled;
  const neisEnabled = map.neisEnabled !== undefined
    ? toBool_(map.neisEnabled)
    : widgetMealEnabled;
  const timetableEnabled = map.timetableEnabled !== undefined
    ? toBool_(map.timetableEnabled)
    : standbyWidgets.timetable.enabled;
  const ttimeApiUrl = normalizeText_(map.ttimeApiUrl) || standbyWidgets.timetable.apiUrl || DEFAULT_TTIME_API_URL_;
  const rawWidgetOrder = normalizeText_(map.widgetOrder);
  const widgetOrder = sanitizeWidgetOrder_(rawWidgetOrder || standbyWidgets.order);
  const rawSelectedTheme = normalizeText_(map.selectedTheme) || normalizeText_(map.standbyTheme);
  const selectedTheme = sanitizeStandbyTheme_(
    rawSelectedTheme || standbyWidgets.selectedTheme || standbyWidgets.theme
  );
  const autoThemeEnabled = map.autoThemeEnabled !== undefined
    ? toBool_(map.autoThemeEnabled)
    : Boolean(standbyWidgets.autoThemeEnabled);
  const themeMode = autoThemeEnabled ? 'auto' : 'manual';
  const effectiveTheme = autoThemeEnabled ? getDailyAutoStandbyTheme_(new Date()) : selectedTheme;

  standbyWidgets.weather.enabled = widgetWeatherEnabled;
  standbyWidgets.meal.enabled = widgetMealEnabled;
  standbyWidgets.meal.officeCode = neisOfficeCode;
  standbyWidgets.meal.schoolCode = neisSchoolCode;
  standbyWidgets.meal.schoolName = neisSchoolName;
  standbyWidgets.meal.neisApiKey = neisApiKey;
  standbyWidgets.timetable.enabled = timetableEnabled;
  standbyWidgets.timetable.apiUrl = ttimeApiUrl;
  standbyWidgets.order = widgetOrder.split(',');
  standbyWidgets.theme = selectedTheme;
  standbyWidgets.selectedTheme = selectedTheme;
  standbyWidgets.autoThemeEnabled = autoThemeEnabled;

  const result = {};
  Object.keys(map).forEach(function (k) {
    // 보안: 교실 세팅 마스터키는 서버 내부 검증 전용이므로 공개/클라이언트 설정 응답에서 제외
    if (k === 'CLASS_MASTER_PIN') return;
    result[k] = map[k];
  });

  result.clientReloadToken = reloadToken;
  result.examSilentMode = examSilentMode;
  result.scheduleAutoSilent = scheduleAutoSilent;
  result.keepScreenAwake = keepScreenAwake;
  result.classPeriods = classPeriods;
  result.autoExpireEnabled = autoExpireEnabled;
  result.autoExpireSchedule = autoExpireSchedule;
  result.lastAutoExpireDate = lastAutoExpireDate;
  result.standbyWidgets = standbyWidgets;
  result.neisEnabled = neisEnabled;
  result.neisOfficeCode = neisOfficeCode;
  result.neisSchoolCode = neisSchoolCode;
  result.neisSchoolName = neisSchoolName;
  result.neisApiKey = neisApiKey;
  result.widgetWeatherEnabled = widgetWeatherEnabled;
  result.widgetMealEnabled = widgetMealEnabled;
  result.timetableEnabled = timetableEnabled;
  result.ttimeApiUrl = ttimeApiUrl;
  result.widgetOrder = widgetOrder;
  result.selectedTheme = selectedTheme;
  result.autoThemeEnabled = autoThemeEnabled;
  result.themeMode = themeMode;
  result.effectiveTheme = effectiveTheme;
  result.standbyTheme = effectiveTheme;

  return result;
}

function upsertSystemSettings_(ss, patch) {
  const sheet = ensureSystemSettingsSheet_(ss);
  const lastRow = sheet.getLastRow();
  const keyToRow = {};
  if (lastRow >= 2) {
    const keyVals = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < keyVals.length; i++) {
      const k = normalizeText_(keyVals[i][0]);
      if (k) keyToRow[k] = i + 2;
    }
  }

  const descriptions = {
    clientReloadToken: '전 교실 전자칠판 원격 새로고침 토큰',
    examSilentMode: '시험 기간 전체 무음 모드 (긴급공지 포함 모든 차임벨 음소거)',
    scheduleAutoSilent: '정규 수업 시간 일반 공지 자동 무음 모드',
    keepScreenAwake: '전 교실 전자칠판 화면 꺼짐 방지(Wake Lock) 일괄 제어',
    classPeriods: '교시별 정규 수업 시정표 JSON',
    autoExpireEnabled: '하교 후 요일별 자동 공지 회수 활성화 여부',
    autoExpireSchedule: '요일별 자동 공지 회수 시각 JSON (mon~fri)',
    lastAutoExpireDate: '마지막 자동 공지 회수 실행 일자 (KST yyyy-MM-dd)',
    standbyWidgets: '전자칠판 대기 화면 위젯 설정 JSON (날씨 · 급식 · 로고 슬라이더)',
    neisEnabled: '나이스(NEIS) 급식 자동 연동 활성화 여부',
    neisOfficeCode: '나이스(NEIS) 시도교육청 코드 (예: B10 서울특별시교육청)',
    neisSchoolCode: '나이스(NEIS) 표준학교코드 7자리',
    neisSchoolName: '나이스(NEIS) 연동 학교명',
    neisApiKey: '나이스(NEIS) Open API 인증키 (선택)',
    widgetWeatherEnabled: '대기 화면 날씨 위젯 표시 여부',
    widgetMealEnabled: '대기 화면 급식 위젯 표시 여부',
    timetableEnabled: '대기 화면 학급 시간표 위젯 표시 여부',
    ttimeApiUrl: '쌤타임(ttime.srider.kr) 공개 시간표 API 기본 URL',
    widgetOrder: '대기 화면 위젯 카드 표시 순서 (weather,meal,timetable)',
    standbyTheme: '교실 대기 화면 배경 컬러 테마 (하위 호환 키)',
    selectedTheme: '교실 대기 화면 수동 지정 배경 컬러 테마 (navy, emerald, black, indigo, charcoal)',
    autoThemeEnabled: '일일 테마 자동 변경 활성화 여부 (KST 자정 기준 5종 순환)',
    CLASS_MASTER_PIN: '교실 단말기(/class) 초기 세팅 전용 마스터키 (4~6자리 숫자)'
  };

  Object.keys(patch).forEach(function (key) {
    if (patch[key] === undefined) return;
    let formattedVal;
    if (typeof patch[key] === 'boolean') {
      formattedVal = patch[key] ? 'TRUE' : 'FALSE';
    } else if (typeof patch[key] === 'object') {
      formattedVal = JSON.stringify(patch[key]);
    } else {
      formattedVal = String(patch[key]);
    }

    if (keyToRow[key]) {
      sheet.getRange(keyToRow[key], 2).setNumberFormat('@').setValue(formattedVal);
    } else {
      const nextRow = Math.max(sheet.getLastRow() + 1, 2);
      sheet.getRange(nextRow, 1, 1, 3)
        .setNumberFormat('@')
        .setValues([[key, formattedVal, descriptions[key] || '']]);
      keyToRow[key] = nextRow;
    }
  });
}

/**
 * 버전 타임스탬프 갱신
 */
function bumpVersion_() {
  const version = String(Date.now());
  PropertiesService.getScriptProperties().setProperty(PROP_VERSION, version);
  return version;
}

function getVersion_() {
  const props = PropertiesService.getScriptProperties();
  let version = props.getProperty(PROP_VERSION);
  if (!version) {
    version = String(Date.now());
    props.setProperty(PROP_VERSION, version);
  }
  return version;
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureSheetsReady_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (
    !ss.getSheetByName(SHEET_BOARDS) ||
    !ss.getSheetByName(SHEET_NOTICES) ||
    !ss.getSheetByName(SHEET_LOGS) ||
    !ss.getSheetByName(SHEET_AUDIT) ||
    !ss.getSheetByName(SHEET_USERS)
  ) {
    setupSheets();
  } else {
    // 기존 칠판목록 시트에 누락된 6열(화면상태) 헤더 보완
    const boardsSheet = ss.getSheetByName(SHEET_BOARDS);
    if (boardsSheet) {
      const col6 = String(boardsSheet.getRange(1, 6).getValue() || '').trim();
      if (!col6) {
        boardsSheet.getRange(1, 6)
          .setValue('화면상태')
          .setBackground('#0F172A')
          .setFontColor('#FFFFFF')
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle');
        boardsSheet.getRange(1, 6, Math.max(boardsSheet.getMaxRows(), 500), 1).setNumberFormat('@');
        boardsSheet.setColumnWidth(6, 110);
      }
    }
    // 기존 공지목록 시트에 누락된 열(10~12열: 작성자ID, 작성자, 예약발송일시) 헤더 보완
    const noticesSheet = ss.getSheetByName(SHEET_NOTICES);
    if (noticesSheet) {
      const col10 = String(noticesSheet.getRange(1, 10).getValue() || '').trim();
      const col11 = String(noticesSheet.getRange(1, 11).getValue() || '').trim();
      const col12 = String(noticesSheet.getRange(1, 12).getValue() || '').trim();
      if (!col10 || !col11 || !col12) {
        noticesSheet.getRange(1, 10, 1, 3)
          .setValues([['작성자ID', '작성자', '예약발송일시']])
          .setBackground('#0F172A')
          .setFontColor('#FFFFFF')
          .setFontWeight('bold')
          .setHorizontalAlignment('center')
          .setVerticalAlignment('middle');
        noticesSheet.getRange(1, 10, Math.max(noticesSheet.getMaxRows(), 500), 3).setNumberFormat('@');
        noticesSheet.setColumnWidth(12, 200);
      }
    }
    // 기존 시스템설정 및 기기목록 시트 누락 시 자동 생성 및 기본값 보완
    ensureSystemSettingsSheet_(ss);
    ensureDevicesSheet_(ss);
  }
  return ss;
}

function toBool_(val) {
  if (typeof val === 'boolean') return val;
  const s = String(val).trim().toUpperCase();
  return s === 'TRUE' || s === '1' || s === 'Y' || s === '활성';
}

function normalizeText_(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val.toISOString();
  return String(val).trim();
}

function normalizeRole_(val) {
  const r = normalizeText_(val).toUpperCase();
  if (r === 'SUPER' || r === 'ADMIN' || r === 'TEACHER') return r;
  return 'TEACHER';
}

function parseRoomList_(val) {
  const raw = normalizeText_(val);
  if (!raw || raw.toUpperCase() === 'ALL') return [];
  return raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}

function formatActorLabel_(user) {
  if (!user) return '관리자';
  return user.department ? (user.name + ' (' + user.department + ')') : user.name;
}

/**
 * 공지 작성자가 요청 사용자 본인인지 검증
 * - authorId가 기록된 행은 authorId 일치 여부만 엄격 비교
 * - authorId가 비어 있는 과거 행에 한해 authorName("성함 (부서)" 또는 성함 포함) 하위 호환 매칭
 */
function isNoticeOwnedByUser_(user, notice) {
  if (!user || !notice) return false;

  const noticeAuthorId = normalizeText_(notice.authorId);
  const currentUserId = normalizeText_(user.userId);
  if (noticeAuthorId) {
    return Boolean(currentUserId) && noticeAuthorId === currentUserId;
  }

  const noticeAuthorName = normalizeText_(notice.authorName);
  if (!noticeAuthorName) return false;

  const expectedActorLabel = normalizeText_(formatActorLabel_(user));
  if (expectedActorLabel && noticeAuthorName === expectedActorLabel) {
    return true;
  }

  const userName = normalizeText_(user.name);
  if (userName.length >= 2 && noticeAuthorName.indexOf(userName) !== -1) {
    return true;
  }

  return false;
}

/**
 * 공지 조회 및 제어 권한(조회 / 삭제 / 조기 종료 / 다시 활성화 / 재발송 / 예약 취소 / 즉시 발송) 검증
 * - 최고관리자(SUPER): 모든 공지 조회·제어 가능
 * - 그 외 모든 사용자(부장교사 ADMIN · 담임교사 TEACHER 등): 본인 작성 공지만 조회·제어 가능
 */
function canUserManageNotice_(user, notice) {
  if (!user || !notice) return false;
  if (normalizeRole_(user.role) === 'SUPER') return true;
  return isNoticeOwnedByUser_(user, notice);
}

function serializeNoticeForClient_(n) {
  return {
    id: n.id,
    type: n.type,
    target: n.target,
    title: n.title,
    content: n.content,
    createdAt: n.createdAt,
    expiresAt: n.expiresAt,
    active: n.active,
    updatedAt: n.updatedAt,
    authorId: n.authorId,
    authorName: n.authorName,
    scheduledAt: n.scheduledAt || ''
  };
}

/**
 * 요청자 권한에 따라 조회 가능한 공지 목록만 필터링하여 반환
 * - SUPER: 전체 공지
 * - 비-SUPER(부장교사/담임교사/일반교직원): 본인 작성 공지만 반환
 */
function filterNoticesForUser_(user, allNotices) {
  if (!user || !Array.isArray(allNotices)) return [];
  const isSuper = normalizeRole_(user.role) === 'SUPER';
  return allNotices
    .filter(function (n) {
      return isSuper || isNoticeOwnedByUser_(user, n);
    })
    .map(serializeNoticeForClient_);
}

function ensureUsersPinHashColumn_(ss) {
  const sheet = ss.getSheetByName(SHEET_USERS);
  if (!sheet) return null;
  const headerCell = sheet.getRange(1, 8);
  if (String(headerCell.getValue() || '').trim() === '') {
    headerCell.setValue('PIN해시')
      .setBackground('#0F172A')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sheet.setColumnWidth(8, 260);
    const maxRows = Math.max(sheet.getMaxRows(), 500);
    sheet.getRange(1, 8, maxRows, 1).setNumberFormat('@');
  }
  return sheet;
}

function bytesToHex_(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const v = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += ('0' + v.toString(16)).slice(-2);
  }
  return out;
}

function hashPinValue_(pin) {
  const cleanPin = normalizeText_(pin);
  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ':' + cleanPin,
    Utilities.Charset.UTF_8
  );
  return 'sha256$' + salt + '$' + bytesToHex_(digest);
}

function timingSafeEqual_(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function verifyPinHash_(pin, storedHash) {
  const raw = normalizeText_(storedHash);
  if (!raw || raw.indexOf('sha256$') !== 0) return false;
  const parts = raw.split('$');
  if (parts.length !== 3) return false;
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) return false;
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ':' + normalizeText_(pin),
    Utilities.Charset.UTF_8
  );
  return timingSafeEqual_(bytesToHex_(digest), expectedHex);
}

function userHasRegisteredCredential_(u) {
  if (!u) return false;
  if (u.role === 'SUPER') {
    return Boolean((u.pinHash && u.pinHash.length > 0) || (u.pin && u.pin.length > 0));
  }
  // 교감·부장·담임·일반 교과 선생님 전원은 pinHash 컬럼만 인증 기준으로 사용 (구 임시 비밀번호 무시)
  return Boolean(u.pinHash && u.pinHash.length > 0);
}

function verifyUserPinCredential_(u, inputPin) {
  const cleanInput = String(inputPin === null || inputPin === undefined ? '' : inputPin).trim();
  if (!u || !cleanInput) return false;
  if (u.role === 'SUPER') {
    if (u.pinHash) return verifyPinHash_(cleanInput, u.pinHash);
    const storedSuperPin = String(u.pin === null || u.pin === undefined ? '' : u.pin).trim();
    return Boolean(storedSuperPin && timingSafeEqual_(storedSuperPin, cleanInput));
  }
  if (!u.pinHash) return false;
  return verifyPinHash_(cleanInput, u.pinHash);
}

/**
 * 교실 초기 세팅(/class) 전용 PIN 검증
 * - H열(PIN해시)이 있으면 해시로만 검증
 * - H열(PIN해시)이 비어 있으면 D열(PIN번호) 평문을 String().trim()으로 안전 비교 허용
 * - 활성(G열 TRUE) 상태의 SUPER / ADMIN / TEACHER 모두 통과
 */
function verifyClassSetupPinCredential_(u, inputPin) {
  const cleanInput = String(inputPin === null || inputPin === undefined ? '' : inputPin).trim();
  if (!u || !u.active || !cleanInput) return false;
  if (u.role !== 'SUPER' && u.role !== 'ADMIN' && u.role !== 'TEACHER') return false;
  const storedHash = String(u.pinHash === null || u.pinHash === undefined ? '' : u.pinHash).trim();
  if (storedHash) {
    return verifyPinHash_(cleanInput, storedHash);
  }
  const storedPin = String(u.pin === null || u.pin === undefined ? '' : u.pin).trim();
  return Boolean(storedPin && timingSafeEqual_(storedPin, cleanInput));
}

/**
 * 교실 초기 세팅(/class) 전용 마스터키 조회 (캐시 우회, 최신 시트 값 직접 조회)
 * - '설정' 또는 '환경설정' 탭에 CLASS_MASTER_PIN 행이 있으면 우선 조회하고,
 *   없으면 기본 시스템설정(SHEET_SETTINGS) 시트의 CLASS_MASTER_PIN 값을 조회합니다.
 */
function readClassMasterPin_(ss) {
  ensureSystemSettingsSheet_(ss);
  SpreadsheetApp.flush();

  const candidateSheetNames = ['설정', '환경설정', SHEET_SETTINGS];
  for (let s = 0; s < candidateSheetNames.length; s++) {
    const sheet = ss.getSheetByName(candidateSheetNames[s]);
    if (!sheet) continue;
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) continue;
    const range = sheet.getRange(2, 1, lastRow - 1, 2);
    const rawValues = range.getValues();
    const displayValues = range.getDisplayValues();
    for (let i = 0; i < rawValues.length; i++) {
      const key = String(rawValues[i][0] === null || rawValues[i][0] === undefined ? '' : rawValues[i][0]).trim();
      if (key === 'CLASS_MASTER_PIN') {
        const displayVal = displayValues[i][1] !== undefined && displayValues[i][1] !== ''
          ? String(displayValues[i][1]).trim()
          : String(rawValues[i][1] === null || rawValues[i][1] === undefined ? '' : rawValues[i][1]).trim();
        return displayVal;
      }
    }
  }
  return '';
}

/**
 * 교실 초기 세팅(/class) 전용 마스터키 저장/업데이트 (앞자리 0 보존을 위해 텍스트 서식 '@' 적용)
 * - 기존에 '설정' / '환경설정' / '시스템설정' 중 CLASS_MASTER_PIN 행이 있는 시트를 모두 동기화 업데이트하고,
 *   어느 시트에도 없으면 기본 설정 시트(SHEET_SETTINGS)에 새 행을 추가합니다.
 */
function writeClassMasterPin_(ss, newPin) {
  const cleanPin = String(newPin === null || newPin === undefined ? '' : newPin).trim();
  const defaultSheet = ensureSystemSettingsSheet_(ss);
  const desc = '교실 단말기(/class) 초기 세팅 전용 마스터키 (4~6자리 숫자)';
  const candidateSheetNames = ['설정', '환경설정', SHEET_SETTINGS];
  let updatedCount = 0;

  for (let s = 0; s < candidateSheetNames.length; s++) {
    const sheet = ss.getSheetByName(candidateSheetNames[s]);
    if (!sheet) continue;
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) continue;
    const keyVals = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < keyVals.length; i++) {
      const key = String(keyVals[i][0] === null || keyVals[i][0] === undefined ? '' : keyVals[i][0]).trim();
      if (key === 'CLASS_MASTER_PIN') {
        sheet.getRange(i + 2, 2).setNumberFormat('@').setValue(cleanPin);
        updatedCount += 1;
      }
    }
  }

  if (updatedCount === 0) {
    const targetSheet = ss.getSheetByName('설정') || defaultSheet;
    const nextRow = Math.max(targetSheet.getLastRow() + 1, 2);
    targetSheet.getRange(nextRow, 1, 1, 3)
      .setNumberFormat('@')
      .setValues([['CLASS_MASTER_PIN', cleanPin, desc]]);
  }

  SpreadsheetApp.flush();
  return cleanPin;
}

/**
 * 선택 실행 유틸: 사용자목록 시트의 비-SUPER 계정에 남아 있는 구 임시 비밀번호(D열)를 일괄 비웁니다.
 * (실행하지 않아도 비-SUPER 계정은 PIN해시(H열)만으로 인증됩니다.)
 */
function clearLegacyStaffPins() {
  const ss = ensureSheetsReady_();
  const sheet = ensureUsersPinHashColumn_(ss);
  if (!sheet) return { ok: false, error: '사용자목록 시트를 찾을 수 없습니다.' };
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { ok: true, cleared: 0 };
  const values = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
  let cleared = 0;
  for (let i = 0; i < values.length; i++) {
    const role = normalizeRole_(values[i][4]);
    if (role !== 'SUPER' && String(values[i][3] || '').trim() !== '') {
      sheet.getRange(i + 2, 4).setNumberFormat('@').setValue('');
      cleared += 1;
    }
  }
  bumpVersion_();
  return { ok: true, cleared: cleared };
}

function readUsers_(ss) {
  const sheet = ensureUsersPinHashColumn_(ss);
  if (!sheet) return [];
  SpreadsheetApp.flush();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const range = sheet.getRange(2, 1, lastRow - 1, 8);
  const values = range.getValues();
  const displayValues = range.getDisplayValues();
  const users = [];
  for (let i = 0; i < values.length; i++) {
    const userId = String(values[i][0] === null || values[i][0] === undefined ? '' : values[i][0]).trim();
    const name = String(values[i][1] === null || values[i][1] === undefined ? '' : values[i][1]).trim();
    if (!userId && !name) continue;
    const rawAssigned = String(displayValues[i][5] || values[i][5] || '').trim();
    // 숫자/문자열 서식 혼합 및 앞자리 0 유지를 위해 표시 문자열을 우선 사용하고 trim 처리
    const rawPin = displayValues[i][3] !== undefined && displayValues[i][3] !== ''
      ? String(displayValues[i][3]).trim()
      : String(values[i][3] === null || values[i][3] === undefined ? '' : values[i][3]).trim();
    const rawPinHash = String(values[i][7] === null || values[i][7] === undefined ? '' : values[i][7]).trim();
    const rawActive = values[i][6];
    const isActive =
      rawActive === '' || rawActive === null || rawActive === undefined
        ? true
        : toBool_(rawActive);
    users.push({
      rowIndex: i + 2,
      userId: userId || name,
      name: name || userId,
      department: normalizeText_(values[i][2]),
      pin: rawPin,
      role: normalizeRole_(values[i][4]),
      assignedRoomsRaw: rawAssigned,
      assignedRooms: parseRoomList_(rawAssigned),
      active: isActive,
      pinHash: rawPinHash
    });
  }
  return users;
}

function fetchTtimeTeachersServer_() {
  const cache = CacheService.getScriptCache();
  try {
    const cached = cache.get(TTIME_TEACHERS_CACHE_KEY_);
    if (cached) {
      const parsedCached = JSON.parse(cached);
      if (Array.isArray(parsedCached)) return parsedCached;
    }
  } catch (err) {
    // 캐시 조회 실패 시 직접 호출
  }

  try {
    const resp = UrlFetchApp.fetch(DEFAULT_TTIME_TEACHERS_API_URL_, {
      method: 'get',
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() < 200 || resp.getResponseCode() >= 300) {
      return [];
    }
    const json = JSON.parse(resp.getContentText());
    const rawList = json && Array.isArray(json.teachers) ? json.teachers : [];
    const cleaned = [];
    for (let i = 0; i < rawList.length; i++) {
      const t = rawList[i];
      if (!t || typeof t !== 'object') continue;
      const name = normalizeText_(t.name);
      if (!name) continue;
      cleaned.push({
        name: name,
        subject: normalizeText_(t.subject),
        homeroom: normalizeText_(t.homeroom)
      });
    }
    try {
      cache.put(TTIME_TEACHERS_CACHE_KEY_, JSON.stringify(cleaned), TTIME_TEACHERS_CACHE_SEC_);
    } catch (cacheErr) {
      // 캐시 저장 용량 초과 시 무시
    }
    return cleaned;
  } catch (err) {
    return [];
  }
}

function findTtimeTeacherByName_(nameOrId) {
  const raw = normalizeText_(nameOrId).replace(/^ttime:/, '');
  if (!raw) return null;
  const compact = raw.replace(/\s+/g, '');
  const list = fetchTtimeTeachersServer_();
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item.name === raw || item.name.replace(/\s+/g, '') === compact) {
      return item;
    }
  }
  return null;
}

function buildUniqueTeacherUserId_(existingUsers, teacherName) {
  const used = {};
  for (let i = 0; i < existingUsers.length; i++) {
    used[existingUsers[i].userId] = true;
  }
  const base = 'ttime_' + String(teacherName || '').replace(/\s+/g, '');
  if (!used[base]) return base;
  let seq = 2;
  while (used[base + '_' + seq]) {
    seq += 1;
  }
  return base + '_' + seq;
}

function sanitizeUser_(u) {
  const cleanRooms =
    u.assignedRoomsRaw && u.assignedRoomsRaw.toUpperCase() !== 'ALL'
      ? u.assignedRoomsRaw
      : '';
  const target =
    u.role === 'TEACHER'
      ? (cleanRooms || u.department || '')
      : (u.department || cleanRooms || '');
  return {
    userId: u.userId,
    name: u.name,
    department: u.department,
    role: u.role,
    target: target,
    assignedRooms: u.assignedRooms,
    assignedRoomsRaw: u.assignedRoomsRaw,
    active: u.active
  };
}

function createSessionInfo_(user) {
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const props = PropertiesService.getScriptProperties();
  const nowMs = Date.now();
  const expiresAt = nowMs + SESSION_TTL_MS;

  // 만료된 세션 정리 (최대 부담 방지를 위해 가볍게 순회)
  const allProps = props.getProperties();
  const toDelete = [];
  Object.keys(allProps).forEach(function (k) {
    if (k.indexOf(SESSION_PREFIX) === 0) {
      try {
        const parsed = JSON.parse(allProps[k]);
        if (!parsed || !parsed.expiresAt || parsed.expiresAt < nowMs) {
          toDelete.push(k);
        }
      } catch (err) {
        toDelete.push(k);
      }
    }
  });
  toDelete.forEach(function (k) {
    props.deleteProperty(k);
  });

  props.setProperty(SESSION_PREFIX + token, JSON.stringify({
    userId: user.userId,
    expiresAt: expiresAt
  }));
  return {
    token: token,
    expiresAt: expiresAt
  };
}

function createSession_(user) {
  return createSessionInfo_(user).token;
}

function revokeUserSessions_(userId) {
  const cleanUserId = normalizeText_(userId);
  if (!cleanUserId) return 0;
  const props = PropertiesService.getScriptProperties();
  const allProps = props.getProperties();
  let removed = 0;
  Object.keys(allProps).forEach(function (k) {
    if (k.indexOf(SESSION_PREFIX) !== 0) return;
    try {
      const parsed = JSON.parse(allProps[k]);
      if (parsed && parsed.userId === cleanUserId) {
        props.deleteProperty(k);
        removed += 1;
      }
    } catch (err) {
      // 파싱 불가 세션 무시
    }
  });
  return removed;
}

function verifySession_(ss, token, allowedRoles) {
  const cleanToken = normalizeText_(token);
  if (!cleanToken) {
    return { ok: false, error: '인증 세션이 만료되었거나 로그인이 필요합니다.' };
  }

  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty(SESSION_PREFIX + cleanToken);
  if (!raw) {
    return { ok: false, error: '유효하지 않거나 만료된 로그인 세션입니다. 다시 로그인해 주세요.' };
  }

  let sessionData;
  try {
    sessionData = JSON.parse(raw);
  } catch (err) {
    return { ok: false, error: '세션 정보를 확인할 수 없습니다. 다시 로그인해 주세요.' };
  }

  if (!sessionData || !sessionData.expiresAt || sessionData.expiresAt < Date.now()) {
    props.deleteProperty(SESSION_PREFIX + cleanToken);
    return { ok: false, error: '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.' };
  }

  const users = readUsers_(ss);
  let matchedUser = null;
  for (let i = 0; i < users.length; i++) {
    if (users[i].userId === sessionData.userId) {
      matchedUser = users[i];
      break;
    }
  }

  if (!matchedUser || !matchedUser.active) {
    return { ok: false, error: '계정이 비활성화되었거나 존재하지 않습니다.' };
  }

  if (Array.isArray(allowedRoles) && allowedRoles.indexOf(matchedUser.role) === -1) {
    return { ok: false, error: '현재 권한(' + matchedUser.role + ')으로는 이 작업을 수행할 수 없습니다.' };
  }

  return { ok: true, user: matchedUser };
}

function buildPinLockPropKey_(scopeKey) {
  const raw = String(scopeKey || 'default');
  if (raw.indexOf('device:') === 0) {
    const cleanDev = sanitizeDeviceId_(raw.slice(7));
    if (cleanDev) return PIN_LOCK_PREFIX + 'DEV_' + cleanDev;
  }
  if (raw.indexOf('room:') === 0) {
    const cleanRoom = raw.slice(5).trim();
    if (/^[A-Za-z0-9_-]{1,40}$/.test(cleanRoom)) {
      return PIN_LOCK_PREFIX + 'ROOM_' + cleanRoom;
    }
  }
  if (raw === 'class_setup') {
    return PIN_LOCK_PREFIX + 'class_setup';
  }
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, raw, Utilities.Charset.UTF_8);
  let hex = '';
  for (let i = 0; i < digest.length; i++) {
    const b = (digest[i] + 256) % 256;
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return PIN_LOCK_PREFIX + hex;
}

function resolveClassLockScope_(deviceId, roomId) {
  const cleanDeviceId = sanitizeDeviceId_(deviceId);
  if (cleanDeviceId) {
    return 'device:' + cleanDeviceId;
  }
  const cleanRoomId = normalizeText_(roomId);
  if (cleanRoomId) {
    return 'room:' + cleanRoomId;
  }
  return 'class_setup';
}

function isUserPinLockScope_(propKey, parsed) {
  if (parsed && typeof parsed.scopeKey === 'string') {
    return parsed.scopeKey.indexOf('user:') === 0 || parsed.scopeKey.indexOf('id:') === 0;
  }
  return false;
}

function resolvePinLockScope_(users, cleanUserId, identifier) {
  const targetId = normalizeText_(cleanUserId);
  const targetIdent = normalizeText_(identifier);
  const lowerTargetId = targetId.toLowerCase();
  const lowerTargetIdent = targetIdent.toLowerCase();

  if (Array.isArray(users)) {
    if (targetId) {
      for (let i = 0; i < users.length; i++) {
        if (users[i].active && users[i].userId === targetId) {
          return 'user:' + users[i].userId;
        }
      }
    }
    if (targetIdent) {
      for (let i = 0; i < users.length; i++) {
        const u = users[i];
        if (!u.active) continue;
        if (u.userId === targetIdent || u.userId.toLowerCase() === lowerTargetIdent || u.name === targetIdent) {
          return 'user:' + u.userId;
        }
      }
    }
  }

  return 'id:' + (lowerTargetId || lowerTargetIdent || 'unknown');
}

function getPinLockState_(scopeKey, nowMs) {
  const currentMs = typeof nowMs === 'number' ? nowMs : Date.now();
  const propKey = buildPinLockPropKey_(scopeKey);
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty(propKey);

  if (!raw) {
    return {
      locked: false,
      remainingSeconds: 0,
      failCount: 0,
      remainingAttempts: PIN_MAX_FAILURES,
      maxAttempts: PIN_MAX_FAILURES
    };
  }

  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    props.deleteProperty(propKey);
    return {
      locked: false,
      remainingSeconds: 0,
      failCount: 0,
      remainingAttempts: PIN_MAX_FAILURES,
      maxAttempts: PIN_MAX_FAILURES
    };
  }

  const lockedUntil = parsed && typeof parsed.lockUntil === 'number'
    ? parsed.lockUntil
    : (parsed && typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0);
  if (lockedUntil > 0) {
    if (currentMs >= lockedUntil) {
      props.deleteProperty(propKey);
      return {
        locked: false,
        remainingSeconds: 0,
        failCount: 0,
        remainingAttempts: PIN_MAX_FAILURES,
        maxAttempts: PIN_MAX_FAILURES
      };
    }
    const remainingSeconds = Math.max(1, Math.ceil((lockedUntil - currentMs) / 1000));
    return {
      locked: true,
      remainingSeconds: remainingSeconds,
      failCount: PIN_MAX_FAILURES,
      remainingAttempts: 0,
      maxAttempts: PIN_MAX_FAILURES
    };
  }

  const failCount = Math.max(
    0,
    Math.min(PIN_MAX_FAILURES - 1, parsed && typeof parsed.failCount === 'number' ? parsed.failCount : 0)
  );
  return {
    locked: false,
    remainingSeconds: 0,
    failCount: failCount,
    remainingAttempts: Math.max(1, PIN_MAX_FAILURES - failCount),
    maxAttempts: PIN_MAX_FAILURES
  };
}

function getCombinedLockSummary_(states) {
  let isLocked = false;
  let maxRemainingSec = 0;
  let maxFailCount = 0;
  for (let i = 0; i < states.length; i++) {
    const st = states[i];
    if (!st) continue;
    if (st.failCount > maxFailCount) maxFailCount = st.failCount;
    if (st.locked && st.remainingSeconds > 0) {
      isLocked = true;
      if (st.remainingSeconds > maxRemainingSec) {
        maxRemainingSec = st.remainingSeconds;
      }
    }
  }
  return {
    isLocked: isLocked,
    failCount: isLocked ? PIN_MAX_FAILURES : maxFailCount,
    lockRemainingSec: isLocked ? maxRemainingSec : 0
  };
}

function countActiveClassPinLocks_(nowMs) {
  const currentMs = typeof nowMs === 'number' ? nowMs : Date.now();
  const props = PropertiesService.getScriptProperties();
  const allProps = props.getProperties();
  let count = 0;
  Object.keys(allProps).forEach(function (k) {
    if (k.indexOf(PIN_LOCK_PREFIX) !== 0) return;
    try {
      const parsed = JSON.parse(allProps[k]);
      if (isUserPinLockScope_(k, parsed)) return;
      const lockUntil = parsed && typeof parsed.lockUntil === 'number'
        ? parsed.lockUntil
        : (parsed && typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0);
      if (lockUntil > currentMs) {
        count += 1;
      }
    } catch (err) {
      // ignore malformed
    }
  });
  return count;
}

function cleanupExpiredPinLocks_(nowMs) {
  const currentMs = typeof nowMs === 'number' ? nowMs : Date.now();
  const props = PropertiesService.getScriptProperties();
  const allProps = props.getProperties();
  Object.keys(allProps).forEach(function (k) {
    if (k.indexOf(PIN_LOCK_PREFIX) !== 0) return;
    try {
      const parsed = JSON.parse(allProps[k]);
      const lockedUntil = parsed && typeof parsed.lockUntil === 'number'
        ? parsed.lockUntil
        : (parsed && typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0);
      const updatedAt = parsed && typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
      if ((lockedUntil > 0 && currentMs >= lockedUntil) || (lockedUntil === 0 && updatedAt > 0 && currentMs - updatedAt > 24 * 60 * 60 * 1000)) {
        props.deleteProperty(k);
      }
    } catch (err) {
      props.deleteProperty(k);
    }
  });
}

function recordPinFailure_(ss, scopeKey, auditLabel, nowMs, meta) {
  const currentMs = typeof nowMs === 'number' ? nowMs : Date.now();
  const currentState = getPinLockState_(scopeKey, currentMs);
  if (currentState.locked) {
    return currentState;
  }

  const propKey = buildPinLockPropKey_(scopeKey);
  const props = PropertiesService.getScriptProperties();
  const nextFailCount = currentState.failCount + 1;
  const cleanMeta = meta && typeof meta === 'object' ? meta : {};
  const deviceId = sanitizeDeviceId_(cleanMeta.deviceId);
  const roomId = normalizeText_(cleanMeta.roomId);

  if (nextFailCount >= PIN_MAX_FAILURES) {
    const lockedUntil = currentMs + PIN_LOCKOUT_MS;
    props.setProperty(propKey, JSON.stringify({
      scopeKey: String(scopeKey || ''),
      deviceId: deviceId || undefined,
      roomId: roomId || undefined,
      failCount: PIN_MAX_FAILURES,
      lockedUntil: lockedUntil,
      lockUntil: lockedUntil,
      updatedAt: currentMs
    }));
    cleanupExpiredPinLocks_(currentMs);
    if (ss) {
      writeAuditLog_(
        ss,
        '보안시스템',
        'PIN잠금',
        String(scopeKey || ''),
        String(auditLabel || 'PIN 인증'),
        roomId || deviceId || '-',
        'PIN 입력 오류 5회 누적으로 10분간 인증 잠금 처리됨'
      );
    }
    return {
      locked: true,
      remainingSeconds: Math.ceil(PIN_LOCKOUT_MS / 1000),
      failCount: PIN_MAX_FAILURES,
      remainingAttempts: 0,
      maxAttempts: PIN_MAX_FAILURES
    };
  }

  props.setProperty(propKey, JSON.stringify({
    scopeKey: String(scopeKey || ''),
    deviceId: deviceId || undefined,
    roomId: roomId || undefined,
    failCount: nextFailCount,
    lockedUntil: 0,
    lockUntil: 0,
    updatedAt: currentMs
  }));

  return {
    locked: false,
    remainingSeconds: 0,
    failCount: nextFailCount,
    remainingAttempts: PIN_MAX_FAILURES - nextFailCount,
    maxAttempts: PIN_MAX_FAILURES
  };
}

function clearPinFailures_(scopeKey) {
  const propKey = buildPinLockPropKey_(scopeKey);
  const props = PropertiesService.getScriptProperties();
  const existed = Boolean(props.getProperty(propKey));
  props.deleteProperty(propKey);
  return existed;
}

function unlockRoomAndDeviceLocks_(ss, targetDeviceId, targetRoomId) {
  const cleanDeviceId = sanitizeDeviceId_(targetDeviceId);
  const cleanRoomId = normalizeText_(targetRoomId);
  const props = PropertiesService.getScriptProperties();
  let clearedCount = 0;

  if (cleanDeviceId) {
    if (clearPinFailures_('device:' + cleanDeviceId)) {
      clearedCount += 1;
    }
    // 같은 deviceId가 메타데이터에 기록된 키도 정리
    const allProps = props.getProperties();
    Object.keys(allProps).forEach(function (k) {
      if (k.indexOf(PIN_LOCK_PREFIX) !== 0) return;
      try {
        const parsed = JSON.parse(allProps[k]);
        if (parsed && !isUserPinLockScope_(k, parsed) && parsed.deviceId === cleanDeviceId) {
          props.deleteProperty(k);
          clearedCount += 1;
        }
      } catch (err) {
        // ignore
      }
    });
  } else if (cleanRoomId) {
    if (clearPinFailures_('room:' + cleanRoomId)) {
      clearedCount += 1;
    }
    // 해당 호실에 연결된 모든 기기의 잠금도 함께 해제
    const devices = readDevices_(ss, Date.now());
    const matchedDevIds = {};
    for (let i = 0; i < devices.length; i++) {
      if (devices[i].roomId === cleanRoomId) {
        matchedDevIds[devices[i].deviceId] = true;
        if (clearPinFailures_('device:' + devices[i].deviceId)) {
          clearedCount += 1;
        }
      }
    }
    const allProps = props.getProperties();
    Object.keys(allProps).forEach(function (k) {
      if (k.indexOf(PIN_LOCK_PREFIX) !== 0) return;
      try {
        const parsed = JSON.parse(allProps[k]);
        if (
          parsed &&
          !isUserPinLockScope_(k, parsed) &&
          (parsed.roomId === cleanRoomId || (parsed.deviceId && matchedDevIds[parsed.deviceId]))
        ) {
          props.deleteProperty(k);
          clearedCount += 1;
        }
      } catch (err) {
        // ignore
      }
    });
  }

  return clearedCount;
}

function unlockAllClassPinLocks_() {
  const props = PropertiesService.getScriptProperties();
  const allProps = props.getProperties();
  let clearedCount = 0;
  Object.keys(allProps).forEach(function (k) {
    if (k.indexOf(PIN_LOCK_PREFIX) !== 0) return;
    try {
      const parsed = JSON.parse(allProps[k]);
      if (isUserPinLockScope_(k, parsed)) return;
      props.deleteProperty(k);
      clearedCount += 1;
    } catch (err) {
      props.deleteProperty(k);
      clearedCount += 1;
    }
  });
  return clearedCount;
}

function sanitizeNeisDishName_(rawItem) {
  return String(rawItem || '')
    .replace(/<[^>]+>/g, '')
    // 나이스 알레르기 번호 괄호 표기 제거 (예: (1.2.5.6.), (2)) — (콩나물), (대패) 등 식재료 괄호는 유지
    .replace(/\s*\(\s*\d+(?:\s*[.,]\s*\d+)*\.?\s*\)/g, '')
    // 괄호 없이 끝부분에 붙은 알레르기 번호 표기 제거 (예: "김치찌개 5.6.9.", "우유 2.")
    .replace(/\s+\d+(?:\.\d+)*\.\s*$/g, '')
    .replace(/\s+\d+(?:\.\d+)+\s*$/g, '')
    // 메뉴명 앞·중간에 붙는 불필요 특수문자($, @, *, #) 제거
    .replace(/^[\s$@*#]+/, '')
    .replace(/[$@*#]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function sanitizeNeisDishList_(rawDishHtml) {
  if (!rawDishHtml) return [];
  const parts = String(rawDishHtml).split(/<br\s*\/?>|\n/gi);
  const cleaned = [];
  for (let i = 0; i < parts.length; i++) {
    const item = sanitizeNeisDishName_(parts[i]);
    if (item) {
      cleaned.push(item);
    }
  }
  return cleaned;
}

function sanitizeNeisMealPayload_(neisJson) {
  if (!neisJson || typeof neisJson !== 'object' || !Array.isArray(neisJson.mealServiceDietInfo)) {
    return neisJson;
  }
  for (let i = 0; i < neisJson.mealServiceDietInfo.length; i++) {
    const block = neisJson.mealServiceDietInfo[i];
    if (!block || !Array.isArray(block.row)) continue;
    for (let j = 0; j < block.row.length; j++) {
      const row = block.row[j];
      if (!row || typeof row !== 'object') continue;
      if (row.DDISH_NM !== undefined && row.DDISH_NM !== null) {
        const cleanedDishes = sanitizeNeisDishList_(row.DDISH_NM);
        row.DDISH_NM = cleanedDishes.join('<br/>');
        row.CLEAN_DISHES = cleanedDishes;
      }
    }
  }
  return neisJson;
}

function buildPinLockedResponse_(lockState) {
  return jsonOutput_({
    ok: false,
    locked: true,
    authFailed: true,
    remainingSeconds: lockState.remainingSeconds,
    failCount: PIN_MAX_FAILURES,
    remainingAttempts: 0,
    maxAttempts: PIN_MAX_FAILURES,
    message: PIN_LOCKED_MESSAGE_,
    error: PIN_LOCKED_MESSAGE_
  });
}

function buildPinMismatchResponse_(failureState, prefixMessage) {
  if (failureState.locked) {
    return buildPinLockedResponse_(failureState);
  }
  const baseMsg = prefixMessage || 'PIN 번호가 올바르지 않습니다.';
  const msg = baseMsg + ' (남은 시도: ' + failureState.remainingAttempts + '/' + PIN_MAX_FAILURES + '회)';
  return jsonOutput_({
    ok: false,
    locked: false,
    authFailed: true,
    failCount: failureState.failCount,
    remainingAttempts: failureState.remainingAttempts,
    maxAttempts: PIN_MAX_FAILURES,
    message: msg,
    error: msg
  });
}

function readBoards_(ss, nowMs) {
  const sheet = ss.getSheetByName(SHEET_BOARDS);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const colCount = Math.max(sheet.getLastColumn(), 6);
  const values = sheet.getRange(2, 1, lastRow - 1, colCount).getValues();
  const boards = [];
  for (let i = 0; i < values.length; i++) {
    const roomCode = normalizeText_(values[i][0]);
    if (!roomCode) continue;
    const roomName = normalizeText_(values[i][1]) || roomCode;
    const ip = normalizeText_(values[i][2]);
    const lastSeen = normalizeText_(values[i][3]);
    const rawScreenState = normalizeText_(values[i][5]).toLowerCase();
    const screenState =
      rawScreenState === 'hidden'
        ? 'hidden'
        : rawScreenState === 'visible'
          ? 'visible'
          : (lastSeen ? 'visible' : '');
    let status = '오프라인';
    if (lastSeen) {
      const parsed = Date.parse(lastSeen);
      if (!isNaN(parsed) && (nowMs - parsed) <= ONLINE_THRESHOLD_MS) {
        status = '온라인';
      }
    }
    boards.push({
      rowIndex: i + 2,
      roomCode: roomCode,
      roomName: roomName,
      ip: ip,
      lastSeen: lastSeen,
      status: status,
      screenState: screenState
    });
  }
  return boards;
}

function sanitizeDeviceId_(raw) {
  const cleaned = normalizeText_(raw).replace(/[^A-Za-z0-9_-]/g, '');
  return cleaned.slice(0, 48);
}

function ensureDevicesSheet_(ss) {
  let sheet = ss.getSheetByName(SHEET_DEVICES);
  const headers = ['기기ID', '할당학급', '기기별칭', '최근접속', '상태', '화면상태'];
  const widths = [175, 120, 180, 210, 100, 110];

  if (!sheet) {
    sheet = ss.insertSheet(SHEET_DEVICES);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground('#0F172A')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sheet.setRowHeight(1, 34);
    sheet.setFrozenRows(1);
    const maxRows = Math.max(sheet.getMaxRows(), 500);
    sheet.getRange(1, 1, maxRows, headers.length).setNumberFormat('@');
    widths.forEach(function (w, idx) {
      sheet.setColumnWidth(idx + 1, w);
    });
    return sheet;
  }

  const firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  let updatedHeader = false;
  for (let h = 0; h < headers.length; h++) {
    if (String(firstRow[h] || '').trim() === '') {
      sheet.getRange(1, h + 1).setValue(headers[h]);
      updatedHeader = true;
    }
  }
  if (updatedHeader) {
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground('#0F172A')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sheet.getRange(1, 1, Math.max(sheet.getMaxRows(), 500), headers.length).setNumberFormat('@');
  }
  return sheet;
}

function ensurePinResetsSheet_(ss) {
  let sheet = ss.getSheetByName(SHEET_PIN_RESETS);
  const headers = ['요청ID', '사용자ID', '성함', '역할', '소속_담당반', '상태', '요청시각', '처리시각', '처리자'];
  const widths = [195, 130, 110, 90, 150, 95, 200, 200, 150];

  if (!sheet) {
    sheet = ss.insertSheet(SHEET_PIN_RESETS);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground('#0F172A')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sheet.setRowHeight(1, 34);
    sheet.setFrozenRows(1);
    const maxRows = Math.max(sheet.getMaxRows(), 500);
    sheet.getRange(1, 1, maxRows, headers.length).setNumberFormat('@');
    widths.forEach(function (w, idx) {
      sheet.setColumnWidth(idx + 1, w);
    });
    return sheet;
  }

  const firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  let updatedHeader = false;
  for (let h = 0; h < headers.length; h++) {
    if (String(firstRow[h] || '').trim() === '') {
      sheet.getRange(1, h + 1).setValue(headers[h]);
      updatedHeader = true;
    }
  }
  if (updatedHeader) {
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground('#0F172A')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sheet.getRange(1, 1, Math.max(sheet.getMaxRows(), 500), headers.length).setNumberFormat('@');
  }
  return sheet;
}

function normalizeIsoOrText_(val) {
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? '' : val.toISOString();
  }
  return normalizeText_(val);
}

function readPinResetRequests_(ss) {
  const sheet = ensurePinResetsSheet_(ss);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, 9).getValues();
  const list = [];
  for (let i = 0; i < values.length; i++) {
    const id = normalizeText_(values[i][0]);
    const userId = normalizeText_(values[i][1]);
    if (!id || !userId) continue;
    const rawStatus = normalizeText_(values[i][5]).toUpperCase();
    const status = (rawStatus === 'DONE' || rawStatus === 'REJECTED') ? rawStatus : 'PENDING';
    list.push({
      rowIndex: i + 2,
      id: id,
      userId: userId,
      name: normalizeText_(values[i][2]) || userId,
      role: normalizeRole_(values[i][3]),
      targetLabel: normalizeText_(values[i][4]),
      status: status,
      requestedAt: normalizeIsoOrText_(values[i][6]),
      resolvedAt: normalizeIsoOrText_(values[i][7]),
      resolvedBy: normalizeText_(values[i][8])
    });
  }
  return list;
}

function serializePinResetRequest_(r) {
  return {
    id: r.id,
    userId: r.userId,
    name: r.name,
    role: r.role,
    targetLabel: r.targetLabel,
    status: r.status,
    requestedAt: r.requestedAt,
    resolvedAt: r.resolvedAt || '',
    resolvedBy: r.resolvedBy || ''
  };
}

function formatUserResetTargetLabel_(u) {
  const roleLabel =
    u.role === 'SUPER' ? '최고관리자' : u.role === 'ADMIN' ? '교감/부장' : '교사';
  const cleanRooms =
    u.assignedRoomsRaw && u.assignedRoomsRaw.toUpperCase() !== 'ALL'
      ? u.assignedRoomsRaw
      : '';
  if (u.role === 'TEACHER') {
    if (cleanRooms) return '담임 (' + cleanRooms + ')';
    if (u.department) return u.department + ' 교과';
    return '일반 교과';
  }
  if (u.department) return roleLabel + ' · ' + u.department;
  return roleLabel;
}

function readDevices_(ss, nowMs) {
  const sheet = ensureDevicesSheet_(ss);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const colCount = Math.max(sheet.getLastColumn(), 6);
  const values = sheet.getRange(2, 1, lastRow - 1, colCount).getValues();
  const devices = [];
  for (let i = 0; i < values.length; i++) {
    const deviceId = sanitizeDeviceId_(values[i][0]);
    if (!deviceId) continue;
    const roomId = normalizeText_(values[i][1]);
    const deviceName = normalizeText_(values[i][2]);
    const lastSeen = normalizeText_(values[i][3]);
    const rawScreenState = normalizeText_(values[i][5]).toLowerCase();
    const screenState =
      rawScreenState === 'hidden'
        ? 'hidden'
        : rawScreenState === 'visible'
          ? 'visible'
          : (lastSeen ? 'visible' : '');
    let status = '오프라인';
    if (lastSeen) {
      const parsed = Date.parse(lastSeen);
      if (!isNaN(parsed) && (nowMs - parsed) <= ONLINE_THRESHOLD_MS) {
        status = '온라인';
      }
    }
    devices.push({
      rowIndex: i + 2,
      deviceId: deviceId,
      roomId: roomId,
      deviceName: deviceName,
      lastSeen: lastSeen,
      status: status,
      screenState: screenState
    });
  }
  return devices;
}

function sanitizeDeviceOutput_(d, nowMs) {
  const out = {
    deviceId: d.deviceId,
    roomId: d.roomId,
    deviceName: d.deviceName || '',
    lastSeen: d.lastSeen || '',
    status: d.status || '오프라인',
    screenState: d.screenState || ''
  };
  if (typeof nowMs === 'number') {
    const devLock = getPinLockState_('device:' + d.deviceId, nowMs);
    const roomLock = d.roomId ? getPinLockState_('room:' + d.roomId, nowMs) : null;
    const summary = getCombinedLockSummary_([devLock, roomLock]);
    out.isLocked = summary.isLocked;
    out.failCount = summary.failCount;
    out.lockRemainingSec = summary.lockRemainingSec;
  }
  return out;
}

function upsertDeviceRecord_(ss, deviceId, roomId, deviceName, nowIso, screenState, preserveNameIfEmpty) {
  const sheet = ensureDevicesSheet_(ss);
  const nowMs = Date.parse(nowIso) || Date.now();
  const devices = readDevices_(ss, nowMs);
  const cleanState = screenState === 'hidden' ? 'hidden' : 'visible';

  for (let i = 0; i < devices.length; i++) {
    if (devices[i].deviceId === deviceId) {
      const nextName =
        preserveNameIfEmpty && !deviceName
          ? devices[i].deviceName
          : deviceName;
      sheet.getRange(devices[i].rowIndex, 1, 1, 6)
        .setNumberFormat('@')
        .setValues([[deviceId, roomId, nextName, nowIso, '온라인', cleanState]]);
      return {
        deviceId: deviceId,
        roomId: roomId,
        deviceName: nextName,
        lastSeen: nowIso,
        status: '온라인',
        screenState: cleanState
      };
    }
  }

  const nextRow = sheet.getLastRow() + 1;
  sheet.getRange(nextRow, 1, 1, 6)
    .setNumberFormat('@')
    .setValues([[deviceId, roomId, deviceName || '', nowIso, '온라인', cleanState]]);
  return {
    deviceId: deviceId,
    roomId: roomId,
    deviceName: deviceName || '',
    lastSeen: nowIso,
    status: '온라인',
    screenState: cleanState
  };
}

function createSetupToken_(user) {
  const token = Utilities.getUuid().replace(/-/g, '') + String(Date.now()).slice(-4);
  const expiresAt = Date.now() + SETUP_TOKEN_TTL_MS;
  const props = PropertiesService.getScriptProperties();
  props.setProperty(
    SETUP_TOKEN_PREFIX + token,
    JSON.stringify({
      userId: user.userId,
      name: user.name,
      department: user.department || '',
      role: user.role,
      expiresAt: expiresAt
    })
  );
  return token;
}

function verifySetupToken_(token) {
  const clean = normalizeText_(token);
  if (!clean) {
    return { ok: false, error: '교실 기기 등록 인증 토큰이 필요합니다. PIN을 다시 입력해 주세요.' };
  }
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty(SETUP_TOKEN_PREFIX + clean);
  if (!raw) {
    return { ok: false, error: '교실 기기 등록 인증이 만료되었습니다. PIN을 다시 입력해 주세요.' };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.expiresAt || Date.now() > Number(parsed.expiresAt)) {
      props.deleteProperty(SETUP_TOKEN_PREFIX + clean);
      return { ok: false, error: '교실 기기 등록 인증이 만료되었습니다. PIN을 다시 입력해 주세요.' };
    }
    return { ok: true, user: parsed };
  } catch (err) {
    props.deleteProperty(SETUP_TOKEN_PREFIX + clean);
    return { ok: false, error: '교실 기기 등록 인증 정보가 올바르지 않습니다.' };
  }
}

function readNotices_(ss) {
  const sheet = ss.getSheetByName(SHEET_NOTICES);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const colCount = Math.max(sheet.getLastColumn(), 12);
  const values = sheet.getRange(2, 1, lastRow - 1, colCount).getValues();
  const notices = [];
  for (let i = 0; i < values.length; i++) {
    const id = normalizeText_(values[i][0]);
    if (!id) continue;
    notices.push({
      rowIndex: i + 2,
      id: id,
      type: normalizeText_(values[i][1]) || '일반안내',
      target: normalizeText_(values[i][2]) || 'ALL',
      title: normalizeText_(values[i][3]),
      content: String(values[i][4] === null || values[i][4] === undefined ? '' : values[i][4]),
      createdAt: normalizeText_(values[i][5]),
      expiresAt: normalizeText_(values[i][6]),
      active: toBool_(values[i][7]),
      updatedAt: normalizeText_(values[i][8]),
      authorId: normalizeText_(values[i][9]),
      authorName: normalizeText_(values[i][10]),
      scheduledAt: normalizeText_(values[i][11])
    });
  }
  // 최신 등록순 정렬
  notices.sort(function (a, b) {
    return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
  });
  return notices;
}

function formatKstDateTime_(isoOrDate) {
  if (!isoOrDate) return '';
  const d = (isoOrDate instanceof Date) ? isoOrDate : new Date(isoOrDate);
  if (isNaN(d.getTime())) return String(isoOrDate);
  return Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
}

function computeBoardSyncVersion_(baseVersion, activeNotices) {
  const signature = activeNotices.map(function (n) {
    return [n.id, n.updatedAt || '', n.scheduledAt || '', n.expiresAt || ''].join('|');
  }).join(';');
  const digestBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, signature, Utilities.Charset.UTF_8);
  let hex = '';
  for (let i = 0; i < digestBytes.length; i++) {
    const v = (digestBytes[i] < 0) ? digestBytes[i] + 256 : digestBytes[i];
    const h = v.toString(16);
    hex += (h.length === 1 ? '0' + h : h);
  }
  return baseVersion + '-' + hex.slice(0, 12);
}

function readLogs_(ss) {
  const sheet = ss.getSheetByName(SHEET_LOGS);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const values = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  const logs = [];
  for (let i = 0; i < values.length; i++) {
    const roomCode = normalizeText_(values[i][1]);
    const noticeId = normalizeText_(values[i][2]);
    if (!roomCode || !noticeId) continue;
    logs.push({
      ackedAt: normalizeText_(values[i][0]),
      roomCode: roomCode,
      noticeId: noticeId,
      status: normalizeText_(values[i][3]) || '확인완료'
    });
  }
  return logs;
}

/**
 * 관리자 활동 감사로그 기록 헬퍼
 */
function writeAuditLog_(ss, actor, actionType, noticeId, noticeTitle, targetRooms, details) {
  const sheet = ss.getSheetByName(SHEET_AUDIT);
  if (!sheet) return;
  const nextRow = sheet.getLastRow() + 1;
  const nowIso = new Date().toISOString();
  sheet.getRange(nextRow, 1, 1, 7)
    .setNumberFormat('@')
    .setValues([[
      nowIso,
      normalizeText_(actor) || '관리자',
      normalizeText_(actionType) || '기타',
      normalizeText_(noticeId) || '-',
      normalizeText_(noticeTitle) || '-',
      normalizeText_(targetRooms) || '-',
      String(details || '')
    ]]);
}

function readAuditLogs_(ss, limit) {
  const sheet = ss.getSheetByName(SHEET_AUDIT);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const values = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
  const auditLogs = [];
  for (let i = 0; i < values.length; i++) {
    const loggedAt = normalizeText_(values[i][0]);
    if (!loggedAt) continue;
    auditLogs.push({
      loggedAt: loggedAt,
      actor: normalizeText_(values[i][1]) || '관리자',
      actionType: normalizeText_(values[i][2]) || '기타',
      noticeId: normalizeText_(values[i][3]) || '-',
      noticeTitle: normalizeText_(values[i][4]) || '-',
      targetRooms: normalizeText_(values[i][5]) || '-',
      details: String(values[i][6] === null || values[i][6] === undefined ? '' : values[i][6])
    });
  }
  auditLogs.sort(function (a, b) {
    return (Date.parse(b.loggedAt) || 0) - (Date.parse(a.loggedAt) || 0);
  });
  const maxCount = limit || 100;
  return auditLogs.slice(0, maxCount);
}

function getKstWeekdayKey_(dateObj) {
  const isoDay = Utilities.formatDate(dateObj, 'Asia/Seoul', 'u');
  const map = {
    '1': 'mon',
    '2': 'tue',
    '3': 'wed',
    '4': 'thu',
    '5': 'fri'
  };
  return map[isoDay] || '';
}

function getKstWeekdayLabel_(dayKey) {
  const labels = {
    mon: '월요일',
    tue: '화요일',
    wed: '수요일',
    thu: '목요일',
    fri: '금요일'
  };
  return labels[dayKey] || dayKey;
}

/**
 * 요일별 자동 공지 회수 조건 충족 시 1일 1회 자동 실행 (doGet 폴링 및 시간 기반 트리거 공용)
 */
function checkAutoExpireIfDue_(ss) {
  const now = new Date();
  const dayKey = getKstWeekdayKey_(now);
  if (!dayKey) {
    return { executed: false, reason: 'weekend' };
  }

  const todayKst = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd');
  const nowHHmm = Utilities.formatDate(now, 'Asia/Seoul', 'HH:mm');
  const preSettings = readSystemSettings_(ss);

  if (!preSettings.autoExpireEnabled) {
    return { executed: false, reason: 'disabled' };
  }
  if (preSettings.lastAutoExpireDate === todayKst) {
    return { executed: false, reason: 'already_ran' };
  }

  const preTargetHHmm = preSettings.autoExpireSchedule[dayKey];
  if (!preTargetHHmm || nowHHmm < preTargetHHmm) {
    return { executed: false, reason: 'not_due_yet' };
  }

  // 동시 다발 폴링 요청에서 중복 실행을 방지하기 위해 ScriptLock으로 재검증 후 1회만 실행
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4000)) {
    return { executed: false, reason: 'locked' };
  }

  try {
    const freshSettings = readSystemSettings_(ss);
    if (!freshSettings.autoExpireEnabled) {
      return { executed: false, reason: 'disabled' };
    }
    if (freshSettings.lastAutoExpireDate === todayKst) {
      return { executed: false, reason: 'already_ran' };
    }
    const targetHHmm = freshSettings.autoExpireSchedule[dayKey];
    if (!targetHHmm || nowHHmm < targetHHmm) {
      return { executed: false, reason: 'not_due_yet' };
    }

    const noticeSheet = ss.getSheetByName(SHEET_NOTICES);
    const allNotices = readNotices_(ss);
    const nowIso = now.toISOString();
    const nowMs = now.getTime();
    let expiredCount = 0;

    for (let i = 0; i < allNotices.length; i++) {
      const n = allNotices[i];
      if (!n.active) continue;
      if (n.type === '긴급공지') continue;
      if (n.scheduledAt) {
        const schedMs = Date.parse(n.scheduledAt);
        if (!isNaN(schedMs) && schedMs > nowMs) continue;
      }

      noticeSheet.getRange(n.rowIndex, 8).setValue(false);
      noticeSheet.getRange(n.rowIndex, 9).setNumberFormat('@').setValue(nowIso);
      expiredCount++;
    }

    upsertSystemSettings_(ss, { lastAutoExpireDate: todayKst });
    writeAuditLog_(
      ss,
      '시스템 스케줄러',
      '자동일괄회수',
      '-',
      '하교 후 자동 공지 회수 (' + getKstWeekdayLabel_(dayKey) + ' ' + targetHHmm + ')',
      'ALL',
      '활성 일반 공지 ' + expiredCount + '건 자동 비활성화 (긴급공지 제외)'
    );
    const version = bumpVersion_();

    return {
      executed: true,
      date: todayKst,
      dayKey: dayKey,
      targetTime: targetHHmm,
      count: expiredCount,
      version: version
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Apps Script 시간 기반 트리거 연결용 최상위 자동 공지 회수 함수
 */
function runScheduledAutoExpire() {
  const ss = ensureSheetsReady_();
  return checkAutoExpireIfDue_(ss);
}

function resolveHubSilentMode_(systemSettings, nowDate) {
  if (systemSettings && systemSettings.examSilentMode) {
    return 'EXAM';
  }
  if (systemSettings && systemSettings.scheduleAutoSilent) {
    const kstHHmm = Utilities.formatDate(nowDate, 'Asia/Seoul', 'HH:mm');
    const parts = kstHHmm.split(':');
    const currentMin = Number(parts[0]) * 60 + Number(parts[1]);
    const periods =
      Array.isArray(systemSettings.classPeriods) && systemSettings.classPeriods.length > 0
        ? systemSettings.classPeriods
        : DEFAULT_CLASS_PERIODS_;
    for (let i = 0; i < periods.length; i++) {
      const p = periods[i];
      if (!p || !p.start || !p.end) continue;
      const sParts = String(p.start).trim().split(':');
      const eParts = String(p.end).trim().split(':');
      if (sParts.length !== 2 || eParts.length !== 2) continue;
      const startMin = Number(sParts[0]) * 60 + Number(sParts[1]);
      const endMin = Number(eParts[0]) * 60 + Number(eParts[1]);
      if (isNaN(startMin) || isNaN(endMin) || startMin >= endMin) continue;
      if (currentMin >= startMin && currentMin < endMin) {
        return 'CLASS';
      }
    }
  }
  return 'NORMAL';
}

function buildHubSummary_(ss, now) {
  const nowMs = now.getTime();
  checkAutoExpireIfDue_(ss);

  const boards = readBoards_(ss, nowMs);
  const hubOnlineThresholdMs = 3 * 60 * 1000;
  let onlineBoards = 0;
  for (let i = 0; i < boards.length; i++) {
    const lastSeen = boards[i].lastSeen;
    if (!lastSeen) continue;
    const parsed = Date.parse(lastSeen);
    if (!isNaN(parsed) && (nowMs - parsed) <= hubOnlineThresholdMs) {
      onlineBoards++;
    }
  }

  const allNotices = readNotices_(ss);
  let activeNotices = 0;
  let urgentNotices = 0;
  for (let j = 0; j < allNotices.length; j++) {
    const n = allNotices[j];
    if (!n.active) continue;
    if (n.scheduledAt) {
      const schedMs = Date.parse(n.scheduledAt);
      if (!isNaN(schedMs) && nowMs < schedMs) continue;
    }
    if (n.expiresAt) {
      const expMs = Date.parse(n.expiresAt);
      if (!isNaN(expMs) && nowMs >= expMs) continue;
    }
    activeNotices++;
    if (n.type === '긴급공지') {
      urgentNotices++;
    }
  }

  const systemSettings = readSystemSettings_(ss);
  const silentMode = resolveHubSilentMode_(systemSettings, now);

  return {
    totalBoards: boards.length,
    onlineBoards: onlineBoards,
    activeNotices: activeNotices,
    urgentNotices: urgentNotices,
    silentMode: silentMode
  };
}

/**
 * GET 요청 처리:
 * - 파라미터 없음 또는 action=hubSummary: 통합관제센터 요약 정보 반환
 * - action=ping: 연동 테스트
 * - action=adminSync: 로그인된 관리자/교사 데이터 조회
 * - action=getAuditLogs: 감사로그 조회 (SUPER)
 * - action=getUsers: 교직원 목록 조회 (SUPER)
 * - room=3-1 (기본/action=boardSync): 전자칠판 하트비트 갱신 + 해당 교실 활성 공지 반환
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const action = normalizeText_(params.action);
    const room = normalizeText_(params.room || params.roomId);
    const authToken = normalizeText_(params.authToken);
    const now = new Date();
    const nowIso = now.toISOString();
    const nowMs = now.getTime();
    const ss = ensureSheetsReady_();

    if (action === 'hubSummary' || (!action && !room)) {
      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        version: getVersion_(),
        hubSummary: buildHubSummary_(ss, now)
      });
    }

    if (action === 'ping') {
      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        version: getVersion_(),
        sheetReady: true,
        spreadsheetName: ss.getName()
      });
    }

    if (action === 'publicRooms') {
      const rooms = readBoards_(ss, nowMs).map(function (b) {
        return {
          roomCode: b.roomCode,
          roomName: b.roomName
        };
      });
      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        version: getVersion_(),
        rooms: rooms
      });
    }

    if (action === 'publicStaffList') {
      const staffList = readUsers_(ss)
        .filter(function (u) {
          return u.active !== false && (u.role === 'TEACHER' || u.role === 'ADMIN');
        })
        .map(function (u) {
          const cleanRooms =
            u.assignedRoomsRaw && u.assignedRoomsRaw.toUpperCase() !== 'ALL'
              ? u.assignedRoomsRaw
              : '';
          const target =
            u.role === 'TEACHER'
              ? (cleanRooms || u.department || '')
              : (u.department || cleanRooms || '');
          return {
            userId: u.userId,
            name: u.name,
            role: u.role,
            target: target,
            department: u.department || '',
            hasPin: userHasRegisteredCredential_(u),
            source: 'sheet'
          };
        });

      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        version: getVersion_(),
        publicStaffList: staffList
      });
    }

    if (action === 'pinLockStatus') {
      const scopeParam = normalizeText_(params.scope);
      const deviceIdParam = sanitizeDeviceId_(params.deviceId);
      const roomIdParam = normalizeText_(params.roomId || params.roomCode);
      const userIdParam = normalizeText_(params.userId);
      const identifierParam = normalizeText_(params.identifier);

      let lockState = {
        locked: false,
        remainingSeconds: 0,
        failCount: 0,
        remainingAttempts: PIN_MAX_FAILURES,
        maxAttempts: PIN_MAX_FAILURES
      };

      if (deviceIdParam || roomIdParam) {
        const states = [];
        if (deviceIdParam) {
          states.push(getPinLockState_('device:' + deviceIdParam, nowMs));
        }
        if (roomIdParam) {
          states.push(getPinLockState_('room:' + roomIdParam, nowMs));
        }
        const summary = getCombinedLockSummary_(states);
        lockState = {
          locked: summary.isLocked,
          remainingSeconds: summary.lockRemainingSec,
          failCount: summary.failCount,
          remainingAttempts: summary.isLocked ? 0 : Math.max(1, PIN_MAX_FAILURES - summary.failCount),
          maxAttempts: PIN_MAX_FAILURES
        };
      } else if (scopeParam === 'class_setup') {
        lockState = getPinLockState_('class_setup', nowMs);
      } else if (userIdParam || identifierParam) {
        const users = readUsers_(ss);
        const scopeKey = resolvePinLockScope_(users, userIdParam, identifierParam);
        lockState = getPinLockState_(scopeKey, nowMs);
      }

      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        locked: lockState.locked,
        isLocked: lockState.locked,
        remainingSeconds: lockState.remainingSeconds,
        lockRemainingSec: lockState.remainingSeconds,
        failCount: lockState.failCount,
        remainingAttempts: lockState.remainingAttempts,
        maxAttempts: lockState.maxAttempts,
        message: lockState.locked ? PIN_LOCKED_MESSAGE_ : ''
      });
    }

    if (action === 'adminSync') {
      const auth = verifySession_(ss, authToken, ['SUPER', 'ADMIN', 'TEACHER']);
      if (!auth.ok) {
        return jsonOutput_({ ok: false, authRequired: true, error: auth.error });
      }
      const user = auth.user;

      // 하교 후 자동 회수 스케줄 시각 도래 시 공지 목록 조회 직전에 즉시 반영
      checkAutoExpireIfDue_(ss);

      const isSuper = user.role === 'SUPER';
      const rawDevices = isSuper ? readDevices_(ss, nowMs) : [];
      const devicesList = isSuper
        ? rawDevices.map(function (d) { return sanitizeDeviceOutput_(d, nowMs); })
        : [];
      const deviceLockStatesByRoom = {};
      if (isSuper) {
        for (let di = 0; di < devicesList.length; di++) {
          const dv = devicesList[di];
          if (!dv.roomId) continue;
          if (!deviceLockStatesByRoom[dv.roomId]) deviceLockStatesByRoom[dv.roomId] = [];
          deviceLockStatesByRoom[dv.roomId].push({
            locked: Boolean(dv.isLocked),
            remainingSeconds: dv.lockRemainingSec || 0,
            failCount: dv.failCount || 0
          });
        }
      }

      const boards = readBoards_(ss, nowMs).map(function (b) {
        const item = {
          roomCode: b.roomCode,
          roomName: b.roomName,
          ip: isSuper ? b.ip : '',
          lastSeen: b.lastSeen,
          status: b.status,
          screenState: b.screenState
        };
        if (isSuper) {
          const roomStates = [getPinLockState_('room:' + b.roomCode, nowMs)];
          const linkedStates = deviceLockStatesByRoom[b.roomCode] || [];
          for (let li = 0; li < linkedStates.length; li++) {
            roomStates.push(linkedStates[li]);
          }
          const summary = getCombinedLockSummary_(roomStates);
          item.isLocked = summary.isLocked;
          item.failCount = summary.failCount;
          item.lockRemainingSec = summary.lockRemainingSec;
        }
        return item;
      });

      const allNotices = readNotices_(ss);
      const filteredNotices = filterNoticesForUser_(user, allNotices);

      const allAckLogs = readLogs_(ss);
      let scopedAckLogs = allAckLogs;
      if (normalizeRole_(user.role) !== 'SUPER') {
        const visibleNoticeIdMap = {};
        for (let i = 0; i < filteredNotices.length; i++) {
          visibleNoticeIdMap[filteredNotices[i].id] = true;
        }
        scopedAckLogs = allAckLogs.filter(function (log) {
          return Boolean(visibleNoticeIdMap[log.noticeId]);
        });
      }

      const auditLogs = isSuper ? readAuditLogs_(ss, 100) : [];
      const usersList = isSuper ? readUsers_(ss).map(sanitizeUser_) : [];
      const lockedPinCount = isSuper ? countActiveClassPinLocks_(nowMs) : 0;
      const pinResetRequests = isSuper
        ? readPinResetRequests_(ss)
            .filter(function (r) { return r.status === 'PENDING'; })
            .sort(function (a, b) {
              return (Date.parse(b.requestedAt) || 0) - (Date.parse(a.requestedAt) || 0);
            })
            .map(serializePinResetRequest_)
        : [];
      const systemSettings = readSystemSettings_(ss);

      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        version: getVersion_(),
        currentUser: sanitizeUser_(user),
        boards: boards,
        devices: devicesList,
        lockedPinCount: lockedPinCount,
        notices: filteredNotices,
        ackLogs: scopedAckLogs,
        auditLogs: auditLogs,
        users: usersList,
        pinResetRequests: pinResetRequests,
        systemSettings: systemSettings
      });
    }

    if (action === 'getNotices' || action === 'listNotices') {
      const auth = verifySession_(ss, authToken, ['SUPER', 'ADMIN', 'TEACHER']);
      if (!auth.ok) {
        return jsonOutput_({ ok: false, authRequired: true, error: auth.error });
      }
      const user = auth.user;
      checkAutoExpireIfDue_(ss);
      const filteredNotices = filterNoticesForUser_(user, readNotices_(ss));
      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        version: getVersion_(),
        notices: filteredNotices
      });
    }

    if (action === 'getAuditLogs') {
      const auth = verifySession_(ss, authToken, ['SUPER']);
      if (!auth.ok) {
        return jsonOutput_({ ok: false, authRequired: true, error: auth.error });
      }
      const limit = Number(params.limit) || 100;
      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        version: getVersion_(),
        auditLogs: readAuditLogs_(ss, limit)
      });
    }

    if (action === 'getClassMasterPin') {
      const auth = verifySession_(ss, authToken, ['SUPER']);
      if (!auth.ok) {
        return jsonOutput_({ ok: false, authRequired: true, error: auth.error });
      }
      const masterPin = readClassMasterPin_(ss) || '2026';
      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        masterPin: masterPin,
        classMasterPin: masterPin,
        version: getVersion_()
      });
    }

    if (action === 'getUsers') {
      const auth = verifySession_(ss, authToken, ['SUPER']);
      if (!auth.ok) {
        return jsonOutput_({ ok: false, authRequired: true, error: auth.error });
      }
      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        version: getVersion_(),
        users: readUsers_(ss).map(sanitizeUser_)
      });
    }

    if (action === 'getDevices') {
      const auth = verifySession_(ss, authToken, ['SUPER']);
      if (!auth.ok) {
        return jsonOutput_({ ok: false, authRequired: true, error: auth.error });
      }
      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        version: getVersion_(),
        devices: readDevices_(ss, nowMs).map(function (d) { return sanitizeDeviceOutput_(d, nowMs); }),
        lockedPinCount: countActiveClassPinLocks_(nowMs)
      });
    }

    if (action === 'neisSchoolSearch') {
      const query = normalizeText_(params.query);
      const settings = readSystemSettings_(ss);
      const apiKey = normalizeText_(params.key) || settings.neisApiKey || '';
      if (!query) {
        return jsonOutput_({ ok: false, error: '검색할 학교명을 입력해 주세요.' });
      }
      let targetUrl = 'https://open.neis.go.kr/hub/schoolInfo?Type=json&pIndex=1&pSize=10&SCHUL_NM=' + encodeURIComponent(query);
      if (apiKey) {
        targetUrl += '&KEY=' + encodeURIComponent(apiKey);
      }
      const resp = UrlFetchApp.fetch(targetUrl, { muteHttpExceptions: true });
      const neisJson = JSON.parse(resp.getContentText() || '{}');
      return jsonOutput_({ ok: true, neisPayload: neisJson });
    }

    if (action === 'neisMealInfo') {
      const settings = readSystemSettings_(ss);
      const officeCode = normalizeText_(params.officeCode).toUpperCase() || settings.neisOfficeCode || '';
      const schoolCode = normalizeText_(params.schoolCode) || settings.neisSchoolCode || '';
      const ymd = normalizeText_(params.ymd) || Utilities.formatDate(now, 'Asia/Seoul', 'yyyyMMdd');
      const apiKey = normalizeText_(params.key) || settings.neisApiKey || '';
      if (!officeCode || !schoolCode || !ymd) {
        return jsonOutput_({ ok: false, error: '교육청 코드, 학교 코드, 날짜가 필요합니다.' });
      }
      let targetUrl = 'https://open.neis.go.kr/hub/mealServiceDietInfo?Type=json&pIndex=1&pSize=5' +
        '&ATPT_OFCDC_SC_CODE=' + encodeURIComponent(officeCode) +
        '&SD_SCHUL_CODE=' + encodeURIComponent(schoolCode) +
        '&MLSV_YMD=' + encodeURIComponent(ymd);
      if (apiKey) {
        targetUrl += '&KEY=' + encodeURIComponent(apiKey);
      }
      const resp = UrlFetchApp.fetch(targetUrl, { muteHttpExceptions: true });
      const neisJson = sanitizeNeisMealPayload_(JSON.parse(resp.getContentText() || '{}'));
      return jsonOutput_({ ok: true, neisPayload: neisJson });
    }

    // 전자칠판 모드 (room 파라미터 및 deviceId 기반 원격 학급 변경 동기화)
    const isClassroomPollAction =
      !action ||
      action === 'boardSync' ||
      action === 'getClassState' ||
      action === 'pollNotices';

    if (!isClassroomPollAction || !room) {
      return jsonOutput_({
        ok: false,
        error: 'room 또는 action 파라미터가 필요합니다.'
      });
    }

    // 0) 하교 후 자동 회수 스케줄 시각 도래 시 별도 트리거 없이도 폴링 요청으로 즉시 정리
    checkAutoExpireIfDue_(ss);

    // 1) 기기목록(deviceId) 매핑 조회·자동 등록 및 원격 학급 변경 감지 + 칠판목록 하트비트 갱신
    const rawStateParam = normalizeText_(params.state).toLowerCase();
    const incomingScreenState = rawStateParam === 'hidden' ? 'hidden' : 'visible';
    const incomingDeviceId = sanitizeDeviceId_(params.deviceId);

    let effectiveRoom = room;
    let roomChanged = false;
    let roomInfo = {
      roomCode: effectiveRoom,
      roomName: effectiveRoom,
      ip: '',
      registered: false
    };

    const lock = LockService.getScriptLock();
    const locked = lock.tryLock(4000);
    try {
      if (incomingDeviceId) {
        const devicesSheet = ensureDevicesSheet_(ss);
        const devices = readDevices_(ss, nowMs);
        let matchedDevice = null;
        for (let d = 0; d < devices.length; d++) {
          if (devices[d].deviceId === incomingDeviceId) {
            matchedDevice = devices[d];
            break;
          }
        }

        if (matchedDevice && matchedDevice.roomId) {
          if (matchedDevice.roomId !== room) {
            roomChanged = true;
            effectiveRoom = matchedDevice.roomId;
          } else {
            effectiveRoom = room;
          }
          devicesSheet.getRange(matchedDevice.rowIndex, 4, 1, 3)
            .setNumberFormat('@')
            .setValues([[nowIso, '온라인', incomingScreenState]]);
        } else {
          // 최초 통신 기기 자동 등록 (또는 할당학급이 비어 있는 기존 기기 보완)
          upsertDeviceRecord_(ss, incomingDeviceId, room, '', nowIso, incomingScreenState, true);
          effectiveRoom = room;
        }
      }

      roomInfo = {
        roomCode: effectiveRoom,
        roomName: effectiveRoom,
        ip: '',
        registered: false
      };

      const boardsSheet = ss.getSheetByName(SHEET_BOARDS);
      const boards = readBoards_(ss, nowMs);
      for (let i = 0; i < boards.length; i++) {
        if (boards[i].roomCode === effectiveRoom) {
          roomInfo = {
            roomCode: boards[i].roomCode,
            roomName: boards[i].roomName,
            ip: '',
            registered: true
          };
          boardsSheet.getRange(boards[i].rowIndex, 4, 1, 3)
            .setNumberFormat('@')
            .setValues([[nowIso, '온라인', incomingScreenState]]);
          break;
        }
      }
    } finally {
      if (locked) {
        lock.releaseLock();
      }
    }

    // 2) 활성, 예약발송 시각 도래, 미만료, 대상 일치 공지 필터링 (원격 변경 시 새 학급 기준 즉시 반환)
    const allNotices = readNotices_(ss);
    const activeNotices = allNotices.filter(function (n) {
      if (!n.active) return false;
      if (n.scheduledAt) {
        const schedMs = Date.parse(n.scheduledAt);
        if (!isNaN(schedMs) && nowMs < schedMs) return false;
      }
      if (n.expiresAt) {
        const expMs = Date.parse(n.expiresAt);
        if (!isNaN(expMs) && nowMs >= expMs) return false;
      }
      if (n.target === 'ALL') return true;
      const targets = n.target.split(',').map(function (t) { return t.trim(); });
      return targets.indexOf(effectiveRoom) !== -1;
    }).map(function (n) {
      return {
        id: n.id,
        type: n.type,
        target: n.target,
        title: n.title,
        content: n.content,
        createdAt: n.createdAt,
        expiresAt: n.expiresAt,
        active: n.active,
        updatedAt: n.updatedAt,
        authorId: n.authorId,
        authorName: n.authorName,
        scheduledAt: n.scheduledAt || ''
      };
    });

    // 3) 해당 교실의 기존 확인 완료 공지 ID 목록 조회
    const logs = readLogs_(ss);
    const ackedMap = {};
    for (let j = 0; j < logs.length; j++) {
      if (logs[j].roomCode === effectiveRoom && logs[j].status === '확인완료') {
        ackedMap[logs[j].noticeId] = true;
      }
    }

    // 4) 시스템 설정(원격 새로고침 토큰 · 무음 모드 · 시정표 · 위젯 · 급식 연동 전체) 조회
    const systemSettings = readSystemSettings_(ss);

    // 예약 공지 도래 및 만료 시에도 버전이 즉시 갱신되도록 유효 공지 목록 해시를 버전에 반영
    const effectiveVersion = computeBoardSyncVersion_(getVersion_(), activeNotices);

    return jsonOutput_({
      ok: true,
      serverTime: nowIso,
      version: effectiveVersion,
      deviceId: incomingDeviceId || undefined,
      roomChanged: roomChanged,
      assignedRoomId: effectiveRoom,
      assignedRoomName: roomInfo.roomName,
      roomInfo: roomInfo,
      notices: activeNotices,
      ackedNoticeIds: Object.keys(ackedMap),
      systemSettings: systemSettings
    });
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

/**
 * POST 요청 처리 (CORS 회피를 위해 text/plain;charset=utf-8 JSON 페이로드 파싱)
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOutput_({ ok: false, error: '요청 본문이 비어 있습니다.' });
    }

    const payload = JSON.parse(e.postData.contents);
    const action = normalizeText_(payload.action);
    const ss = ensureSheetsReady_();
    const now = new Date();
    const nowIso = now.toISOString();

    // 0-0) 교직원 성함/ID 단일 조회 및 자동 역할 진입 (동명이인 분기 + 관리자 PIN 확인)
    if (action === 'resolveUserEntry') {
      const cleanUserId = normalizeText_(payload.userId);
      const cleanQuery = normalizeText_(payload.query || payload.identifier || payload.name);

      if (!cleanUserId && !cleanQuery) {
        return jsonOutput_({ ok: false, error: '선생님 성함을 입력해 주세요.' });
      }

      const users = readUsers_(ss);
      const activeUsers = users.filter(function (u) {
        return Boolean(u.active);
      });

      let matches = [];
      if (cleanUserId) {
        matches = activeUsers.filter(function (u) {
          return u.userId === cleanUserId;
        });
      } else {
        const lowerQuery = cleanQuery.toLowerCase();
        matches = activeUsers.filter(function (u) {
          return u.name === cleanQuery || u.userId.toLowerCase() === lowerQuery;
        });
        if (matches.length === 0) {
          const compactQuery = cleanQuery.replace(/\s+/g, '');
          matches = activeUsers.filter(function (u) {
            return u.name.replace(/\s+/g, '') === compactQuery;
          });
        }
      }

      if (matches.length === 0) {
        const lookupName = normalizeText_(payload.teacherName) || cleanQuery || cleanUserId;
        const ttimeMatch = findTtimeTeacherByName_(lookupName);
        if (ttimeMatch) {
          const homeroomRaw = ttimeMatch.homeroom || '';
          const homeroomList = homeroomRaw ? parseRoomList_(homeroomRaw) : [];
          return jsonOutput_({
            ok: true,
            status: 'pin_setup_required',
            user: {
              userId: 'ttime:' + ttimeMatch.name,
              name: ttimeMatch.name,
              department: ttimeMatch.subject || '',
              role: 'TEACHER',
              target: homeroomRaw || ttimeMatch.subject || '',
              assignedRooms: homeroomList,
              assignedRoomsRaw: homeroomRaw,
              active: true,
              hasPin: false,
              subject: ttimeMatch.subject || '',
              homeroom: homeroomRaw,
              source: 'ttime'
            }
          });
        }
        return jsonOutput_({
          ok: true,
          status: 'not_found',
          message: '등록된 교직원 명단에서 찾을 수 없습니다. 교육정보부에 문의해 주세요.'
        });
      }

      if (matches.length > 1) {
        return jsonOutput_({
          ok: true,
          status: 'multiple',
          candidates: matches.map(function (u) {
            const safe = sanitizeUser_(u);
            safe.hasPin = userHasRegisteredCredential_(u);
            safe.source = 'sheet';
            return safe;
          })
        });
      }

      const target = matches[0];
      const safeUser = sanitizeUser_(target);
      const hasRegisteredPin = userHasRegisteredCredential_(target);
      safeUser.hasPin = hasRegisteredPin;
      safeUser.source = 'sheet';
      return jsonOutput_({
        ok: true,
        status: hasRegisteredPin ? 'pin_required' : 'pin_setup_required',
        user: safeUser
      });
    }

    // 0-0-0) 최초 방문 교직원 4자리 PIN 등록 및 즉시 7일 세션 발급 (로그인 전 공개 액션 — 세션 토큰 검증 예외)
    // - registerTeacherPin / registerPin / setupPin / setInitialPin 모두 지원
    // - 이미 PIN해시가 등록된 사용자의 중복 등록·덮어쓰기만 차단
    if (
      action === 'registerTeacherPin' ||
      action === 'registerPin' ||
      action === 'setupPin' ||
      action === 'setInitialPin'
    ) {
      const cleanUserId = normalizeText_(payload.userId);
      const cleanName = normalizeText_(payload.name || payload.teacherName || payload.identifier);
      const pin = normalizeText_(payload.pin);
      const hasPinConfirm = payload.pinConfirm !== undefined && payload.pinConfirm !== null && String(payload.pinConfirm) !== '';
      const pinConfirm = hasPinConfirm ? normalizeText_(payload.pinConfirm) : pin;

      if (!cleanUserId && !cleanName) {
        return jsonOutput_({ ok: false, error: 'PIN을 등록할 선생님 정보가 없습니다. 이름 검색부터 다시 진행해 주세요.' });
      }
      if (!/^\d{4}$/.test(pin)) {
        return jsonOutput_({ ok: false, error: 'PIN 번호는 숫자 4자리로 입력해 주세요.' });
      }
      if (pin !== pinConfirm) {
        return jsonOutput_({ ok: false, error: '입력한 PIN 번호 4자리가 서로 일치하지 않습니다.' });
      }

      const users = readUsers_(ss);
      const userSheet = ensureUsersPinHashColumn_(ss);
      if (!userSheet) {
        return jsonOutput_({ ok: false, error: '사용자목록 시트를 찾을 수 없습니다.' });
      }

      let existing = null;
      let inactiveMatch = null;
      if (cleanUserId && cleanUserId.indexOf('ttime:') !== 0) {
        for (let i = 0; i < users.length; i++) {
          if (users[i].userId === cleanUserId) {
            if (users[i].active) {
              existing = users[i];
            } else {
              inactiveMatch = users[i];
            }
            break;
          }
        }
      }
      if (!existing && !inactiveMatch && cleanName) {
        const compactName = cleanName.replace(/\s+/g, '');
        const byNameAll = users.filter(function (u) {
          return u.name.replace(/\s+/g, '') === compactName;
        });
        const byNameActive = byNameAll.filter(function (u) {
          return u.active;
        });
        if (byNameActive.length > 1) {
          return jsonOutput_({ ok: false, error: '동명이인이 등록되어 있습니다. 본인 계정을 다시 선택해 주세요.' });
        }
        if (byNameActive.length === 1) {
          existing = byNameActive[0];
        } else if (byNameAll.length > 0) {
          inactiveMatch = byNameAll[0];
        }
      }

      if (inactiveMatch && !existing) {
        return jsonOutput_({ ok: false, error: '비활성화된 계정입니다. 교육정보부에 문의해 주세요.' });
      }

      if (existing) {
        if (existing.role === 'SUPER') {
          return jsonOutput_({ ok: false, error: '최고관리자 계정은 하단 자물쇠 메뉴에서 로그인해 주세요.' });
        }
        if (userHasRegisteredCredential_(existing)) {
          return jsonOutput_({ ok: false, error: '이미 PIN이 등록된 계정입니다. 기존 PIN 번호로 로그인해 주세요.' });
        }
        const hashedPin = hashPinValue_(pin);
        userSheet.getRange(existing.rowIndex, 4).setNumberFormat('@').setValue('');
        userSheet.getRange(existing.rowIndex, 8).setNumberFormat('@').setValue(hashedPin);
        SpreadsheetApp.flush();
        existing.pin = '';
        existing.pinHash = hashedPin;
        clearPinFailures_(resolvePinLockScope_(users, existing.userId, existing.name));
        writeAuditLog_(
          ss,
          formatActorLabel_(existing),
          'PIN등록',
          existing.userId,
          existing.name + (existing.department ? ' (' + existing.department + ')' : ''),
          existing.assignedRoomsRaw || '-',
          '최초 로그인 화면에서 본인 4자리 PIN 번호 직접 등록 (해시 저장)'
        );
        bumpVersion_();
        const sessionExisting = createSessionInfo_(existing);
        return jsonOutput_({
          ok: true,
          token: sessionExisting.token,
          expiresAt: sessionExisting.expiresAt,
          user: sanitizeUser_(existing)
        });
      }

      // 신규 일반 교원: 반드시 쌤타임 공개 교원 API 명단으로 서버 검증 후 TEACHER 권한으로만 생성
      const ttimeMatch = findTtimeTeacherByName_(cleanName || cleanUserId);
      if (!ttimeMatch) {
        return jsonOutput_({ ok: false, error: '쌤타임 교원 명단에서 확인할 수 없는 사용자입니다. 교육정보부에 문의해 주세요.' });
      }

      const newUserId = buildUniqueTeacherUserId_(users, ttimeMatch.name);
      const dept = ttimeMatch.subject || '';
      const assignedRaw = ttimeMatch.homeroom || '';
      const newHashedPin = hashPinValue_(pin);
      const nextRow = userSheet.getLastRow() + 1;
      userSheet.getRange(nextRow, 1, 1, 6).setNumberFormat('@');
      userSheet.getRange(nextRow, 8).setNumberFormat('@');
      userSheet.getRange(nextRow, 1, 1, 8).setValues([[
        newUserId,
        ttimeMatch.name,
        dept,
        '',
        'TEACHER',
        assignedRaw,
        true,
        newHashedPin
      ]]);
      SpreadsheetApp.flush();

      const createdUser = {
        rowIndex: nextRow,
        userId: newUserId,
        name: ttimeMatch.name,
        department: dept,
        pin: '',
        pinHash: newHashedPin,
        role: 'TEACHER',
        assignedRoomsRaw: assignedRaw,
        assignedRooms: parseRoomList_(assignedRaw),
        active: true
      };

      writeAuditLog_(
        ss,
        formatActorLabel_(createdUser),
        'PIN등록',
        newUserId,
        createdUser.name + (dept ? ' (' + dept + ')' : ''),
        assignedRaw || '-',
        '쌤타임 교원 명단 연동 최초 가입 및 4자리 PIN 등록'
      );
      bumpVersion_();
      const sessionNew = createSessionInfo_(createdUser);
      return jsonOutput_({
        ok: true,
        token: sessionNew.token,
        expiresAt: sessionNew.expiresAt,
        user: sanitizeUser_(createdUser)
      });
    }

    // 0-0-1) /class 교실 전자칠판·교탁 PC 초기 세팅 시 PIN/마스터키(4~6자리) 검증 (반/기기별 독립 잠금)
    if (action === 'verifyClassSetupPin') {
      const pin = String(payload.pin === null || payload.pin === undefined ? '' : payload.pin).trim();
      const deviceId = sanitizeDeviceId_(payload.deviceId);
      const roomId = normalizeText_(payload.roomId || payload.roomCode);
      const nowMs = now.getTime();
      const scopeKey = resolveClassLockScope_(deviceId, roomId);

      const lockStatesToCheck = [getPinLockState_(scopeKey, nowMs)];
      if (deviceId && roomId) {
        lockStatesToCheck.push(getPinLockState_('room:' + roomId, nowMs));
      }
      const combinedLock = getCombinedLockSummary_(lockStatesToCheck);
      if (combinedLock.isLocked) {
        return buildPinLockedResponse_({
          locked: true,
          remainingSeconds: combinedLock.lockRemainingSec,
          failCount: PIN_MAX_FAILURES,
          remainingAttempts: 0,
          maxAttempts: PIN_MAX_FAILURES
        });
      }

      if (!/^\d{4,6}$/.test(pin)) {
        return jsonOutput_({
          ok: false,
          authFailed: true,
          error: '교직원 PIN 또는 마스터키 (4~6자리)를 입력해 주세요.'
        });
      }

      let matched = null;

      // 1순위: 설정 시트의 CLASS_MASTER_PIN 마스터키 우선 확인 (캐시 없이 최신 시트 값 조회)
      const masterPin = readClassMasterPin_(ss);
      if (masterPin && timingSafeEqual_(masterPin, pin)) {
        matched = {
          userId: 'CLASS_MASTER_PIN',
          name: '마스터키(최고관리자)',
          department: '',
          role: 'SUPER'
        };
      }

      // 2순위: 기존 교직원 PIN 확인 (사용자목록 시트 최신 값 조회, H열 해시 또는 H열 공란 시 D열 평문)
      if (!matched) {
        const users = readUsers_(ss);
        for (let i = 0; i < users.length; i++) {
          const u = users[i];
          if (!u.active) continue;
          if (u.role !== 'TEACHER' && u.role !== 'ADMIN' && u.role !== 'SUPER') continue;
          if (!verifyClassSetupPinCredential_(u, pin)) continue;
          matched = u;
          break;
        }
      }

      if (!matched) {
        const auditLabel = '교실 기기 등록(/class)' + (roomId ? ' · ' + roomId : (deviceId ? ' · ' + deviceId : ''));
        const nextFailure = recordPinFailure_(ss, scopeKey, auditLabel, nowMs, {
          deviceId: deviceId,
          roomId: roomId
        });
        return buildPinMismatchResponse_(nextFailure, 'PIN 번호가 올바르지 않습니다.');
      }

      clearPinFailures_(scopeKey);
      if (deviceId && roomId) {
        clearPinFailures_('room:' + roomId);
      }
      const setupToken = createSetupToken_(matched);
      return jsonOutput_({
        ok: true,
        setupToken: setupToken
      });
    }

    // 0-0-2) 교실 전자칠판 기기(deviceId) 초기 등록 또는 현장 PIN 재등록
    if (action === 'registerDevice') {
      const deviceId = sanitizeDeviceId_(payload.deviceId);
      const roomId = normalizeText_(payload.roomId || payload.roomCode);
      const deviceName = normalizeText_(payload.deviceName).slice(0, 60);

      if (!deviceId || deviceId.length < 4) {
        return jsonOutput_({ ok: false, error: '유효한 기기 ID(deviceId)가 필요합니다.' });
      }
      if (!roomId || roomId.length > 40) {
        return jsonOutput_({ ok: false, error: '할당할 학급(호실 코드)을 올바르게 선택해 주세요.' });
      }

      let registerActor = '교실 기기 설정';
      const setupAuth = verifySetupToken_(payload.setupToken);
      if (setupAuth.ok) {
        registerActor = setupAuth.user.name + (setupAuth.user.department ? ' (' + setupAuth.user.department + ')' : '');
      } else {
        const sessionAuth = verifySession_(ss, payload.authToken, ['SUPER', 'ADMIN', 'TEACHER']);
        if (!sessionAuth.ok) {
          return jsonOutput_({ ok: false, authRequired: true, error: setupAuth.error });
        }
        registerActor = formatActorLabel_(sessionAuth.user);
      }

      const savedDevice = upsertDeviceRecord_(ss, deviceId, roomId, deviceName, nowIso, 'visible', true);
      writeAuditLog_(
        ss,
        registerActor,
        '기기등록',
        deviceId,
        '교실 단말기 등록/학급 지정',
        roomId,
        '기기 ID ' + deviceId + ' -> ' + roomId + (savedDevice.deviceName ? ' (' + savedDevice.deviceName + ')' : '')
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        device: savedDevice,
        version: version
      });
    }

    // 0) 교직원 로그인 및 PIN 검증 (login / verifyPin / loginByPin)
    if (action === 'login' || action === 'verifyPin' || action === 'loginByPin') {
      const cleanUserId = normalizeText_(payload.userId);
      const identifier = normalizeText_(payload.identifier || payload.userId || payload.name);
      const pin = normalizeText_(payload.pin);
      const nowMs = now.getTime();

      if (!identifier || !pin) {
        return jsonOutput_({ ok: false, error: '이름(또는 ID)과 PIN 4자리를 모두 입력해 주세요.' });
      }

      const users = readUsers_(ss);
      const scopeKey = resolvePinLockScope_(users, cleanUserId, identifier);
      const currentLock = getPinLockState_(scopeKey, nowMs);
      if (currentLock.locked) {
        return buildPinLockedResponse_(currentLock);
      }

      let found = null;
      if (cleanUserId) {
        for (let i = 0; i < users.length; i++) {
          const u = users[i];
          if (!u.active) continue;
          if (u.userId === cleanUserId && verifyUserPinCredential_(u, pin)) {
            found = u;
            break;
          }
        }
      }
      if (!found) {
        for (let i = 0; i < users.length; i++) {
          const u = users[i];
          if (!u.active) continue;
          if ((u.userId === identifier || u.name === identifier) && verifyUserPinCredential_(u, pin)) {
            found = u;
            break;
          }
        }
      }

      if (!found) {
        const nextFailure = recordPinFailure_(ss, scopeKey, identifier, nowMs);
        return buildPinMismatchResponse_(nextFailure, 'PIN 번호가 올바르지 않습니다.');
      }

      clearPinFailures_(scopeKey);
      const sessionInfo = createSessionInfo_(found);
      return jsonOutput_({
        ok: true,
        token: sessionInfo.token,
        expiresAt: sessionInfo.expiresAt,
        user: sanitizeUser_(found)
      });
    }

    // 0-1) 로그아웃 (세션 폐기)
    if (action === 'logout') {
      const cleanToken = normalizeText_(payload.authToken);
      if (cleanToken) {
        PropertiesService.getScriptProperties().deleteProperty(SESSION_PREFIX + cleanToken);
      }
      return jsonOutput_({ ok: true });
    }

    // 0-1-1) PIN 번호 초기화 요청 접수 (공개 엔드포인트, 활성 교직원 명단 검증 + 중복 요청 차단)
    if (action === 'requestPinReset') {
      const cleanUserId = normalizeText_(payload.userId);
      const cleanName = normalizeText_(payload.name);

      if (!cleanUserId && !cleanName) {
        return jsonOutput_({ ok: false, error: '초기화할 선생님 정보가 없습니다.' });
      }

      const users = readUsers_(ss);
      let targetUser = null;
      if (cleanUserId) {
        for (let i = 0; i < users.length; i++) {
          if (users[i].active && users[i].userId === cleanUserId) {
            targetUser = users[i];
            break;
          }
        }
      }
      if (!targetUser && cleanName) {
        const compactName = cleanName.replace(/\s+/g, '');
        const matches = users.filter(function (u) {
          return u.active && u.name.replace(/\s+/g, '') === compactName;
        });
        if (matches.length === 1) {
          targetUser = matches[0];
        }
      }

      if (!targetUser) {
        return jsonOutput_({ ok: false, error: '등록된 교직원 명단에서 찾을 수 없습니다.' });
      }
      if (targetUser.role === 'SUPER') {
        return jsonOutput_({
          ok: false,
          error: '최고관리자 계정은 스프레드시트의 사용자목록에서 직접 관리해 주세요.'
        });
      }
      if (!userHasRegisteredCredential_(targetUser)) {
        return jsonOutput_({
          ok: false,
          noPin: true,
          message: '아직 등록된 PIN 번호가 없습니다. 이름 검색 후 최초 PIN 등록을 진행해 주세요.',
          error: '아직 등록된 PIN 번호가 없습니다. 이름 검색 후 최초 PIN 등록을 진행해 주세요.'
        });
      }

      const sheet = ensurePinResetsSheet_(ss);
      const existingRequests = readPinResetRequests_(ss);
      const alreadyPending = existingRequests.some(function (r) {
        return r.userId === targetUser.userId && r.status === 'PENDING';
      });
      if (alreadyPending) {
        return jsonOutput_({
          ok: false,
          alreadyPending: true,
          message: '이미 초기화 요청이 접수되어 승인 대기 중입니다.',
          error: '이미 초기화 요청이 접수되어 승인 대기 중입니다.'
        });
      }

      const reqId = 'PR-' + Utilities.formatDate(now, 'Asia/Seoul', 'yyyyMMdd-HHmmss') + '-' + Math.floor(100 + Math.random() * 900);
      const targetLabel = formatUserResetTargetLabel_(targetUser);
      const nextRow = sheet.getLastRow() + 1;
      sheet.getRange(nextRow, 1, 1, 9).setNumberFormat('@').setValues([[
        reqId,
        targetUser.userId,
        targetUser.name,
        targetUser.role,
        targetLabel,
        'PENDING',
        nowIso,
        '',
        ''
      ]]);

      writeAuditLog_(
        ss,
        formatActorLabel_(targetUser),
        'PIN초기화요청',
        reqId,
        targetUser.name + (targetUser.department ? ' (' + targetUser.department + ')' : ''),
        targetLabel,
        '로그인 화면에서 PIN 번호 초기화 승인 요청 접수'
      );
      bumpVersion_();

      return jsonOutput_({
        ok: true,
        requestId: reqId,
        status: 'PENDING',
        requestedAt: nowIso,
        message: 'PIN 번호 초기화 요청이 완료되었습니다. 초기화 승인이 완료되면 메신저로 초기화 완료 메시지를 보내드립니다.'
      });
    }

    // 0-2) 전자칠판 확인 완료 로그 기록 (교실 단말기용 공개 엔드포인트)
    if (action === 'ackNotice') {
      const roomCode = normalizeText_(payload.roomCode);
      const noticeId = normalizeText_(payload.noticeId);

      if (!roomCode || !noticeId) {
        return jsonOutput_({ ok: false, error: 'roomCode와 noticeId가 필요합니다.' });
      }

      const logSheet = ss.getSheetByName(SHEET_LOGS);
      const existingLogs = readLogs_(ss);
      const alreadyLogged = existingLogs.some(function (l) {
        return l.roomCode === roomCode && l.noticeId === noticeId && l.status === '확인완료';
      });

      if (!alreadyLogged) {
        const nextRow = logSheet.getLastRow() + 1;
        logSheet.getRange(nextRow, 1, 1, 4)
          .setNumberFormat('@')
          .setValues([[nowIso, roomCode, noticeId, '확인완료']]);
      }

      // 하트비트도 함께 최신화 (확인 버튼 클릭 시 화면은 켜짐 상태)
      const boardsSheet = ss.getSheetByName(SHEET_BOARDS);
      const boards = readBoards_(ss, now.getTime());
      for (let i = 0; i < boards.length; i++) {
        if (boards[i].roomCode === roomCode) {
          boardsSheet.getRange(boards[i].rowIndex, 4, 1, 3)
            .setNumberFormat('@')
            .setValues([[nowIso, '온라인', 'visible']]);
          break;
        }
      }

      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        roomCode: roomCode,
        noticeId: noticeId,
        ackedAt: nowIso,
        alreadyLogged: alreadyLogged,
        version: version
      });
    }

    // 0-3) 개인 PIN 변경 (4~6자리, 로그인 세션 또는 로그인 전 ID+현재PIN 본인 인증 모두 지원)
    if (action === 'changePin' || action === 'updateUserPin') {
      const cleanToken = normalizeText_(payload.authToken);
      const currentPin = String(payload.currentPin === null || payload.currentPin === undefined ? '' : payload.currentPin).trim();
      const newPin = String(payload.newPin === null || payload.newPin === undefined ? '' : payload.newPin).trim();
      const nowMs = now.getTime();

      if (!/^\d{4,6}$/.test(currentPin) || !/^\d{4,6}$/.test(newPin)) {
        return jsonOutput_({ ok: false, error: 'PIN 번호는 숫자 4~6자리로 입력해 주세요.' });
      }
      if (currentPin === newPin) {
        return jsonOutput_({ ok: false, error: '새 PIN 번호는 현재 PIN과 다른 4~6자리 숫자로 입력해 주세요.' });
      }

      let targetUser = null;
      let scopeKey = '';
      if (cleanToken) {
        const tokenAuth = verifySession_(ss, cleanToken, ['SUPER', 'ADMIN', 'TEACHER']);
        if (!tokenAuth.ok) {
          return jsonOutput_({ ok: false, authRequired: true, error: tokenAuth.error });
        }
        scopeKey = 'user:' + tokenAuth.user.userId;
        const currentLock = getPinLockState_(scopeKey, nowMs);
        if (currentLock.locked) {
          return buildPinLockedResponse_(currentLock);
        }
        if (!userHasRegisteredCredential_(tokenAuth.user)) {
          return jsonOutput_({ ok: false, error: '초기화된 계정입니다. 이름 검색 후 최초 PIN 등록을 진행해 주세요.' });
        }
        if (!verifyUserPinCredential_(tokenAuth.user, currentPin)) {
          const nextFailure = recordPinFailure_(ss, scopeKey, formatActorLabel_(tokenAuth.user) + ' (PIN 변경)', nowMs);
          return buildPinMismatchResponse_(nextFailure, '현재 PIN 번호가 일치하지 않습니다.');
        }
        clearPinFailures_(scopeKey);
        targetUser = tokenAuth.user;
      } else {
        const cleanUserId = normalizeText_(payload.userId);
        const identifier = normalizeText_(payload.identifier || payload.userId || payload.name);
        if (!identifier) {
          return jsonOutput_({ ok: false, error: '교직원 이름 또는 사용자 ID를 입력해 주세요.' });
        }
        const users = readUsers_(ss);
        scopeKey = resolvePinLockScope_(users, cleanUserId, identifier);
        const currentLock = getPinLockState_(scopeKey, nowMs);
        if (currentLock.locked) {
          return buildPinLockedResponse_(currentLock);
        }
        for (let i = 0; i < users.length; i++) {
          const u = users[i];
          if (!u.active) continue;
          if ((u.userId === identifier || u.name === identifier) && verifyUserPinCredential_(u, currentPin)) {
            targetUser = u;
            break;
          }
        }
        if (!targetUser) {
          const nextFailure = recordPinFailure_(ss, scopeKey, identifier + ' (PIN 변경)', nowMs);
          return buildPinMismatchResponse_(nextFailure, '현재 PIN 번호가 올바르지 않습니다.');
        }
        clearPinFailures_(scopeKey);
      }

      const userSheet = ensureUsersPinHashColumn_(ss);
      if (!userSheet) {
        return jsonOutput_({ ok: false, error: '사용자목록 시트를 찾을 수 없습니다.' });
      }

      const newPinHash = hashPinValue_(newPin);
      userSheet.getRange(targetUser.rowIndex, 4).setNumberFormat('@').setValue('');
      userSheet.getRange(targetUser.rowIndex, 8).setNumberFormat('@').setValue(newPinHash);
      SpreadsheetApp.flush();

      const targetActor = formatActorLabel_(targetUser);
      writeAuditLog_(
        ss,
        targetActor,
        'PIN변경',
        targetUser.userId,
        targetUser.name + (targetUser.department ? ' (' + targetUser.department + ')' : ''),
        targetUser.assignedRoomsRaw || '-',
        cleanToken
          ? '로그인 상태에서 본인 요청으로 개인 PIN 번호가 변경됨'
          : '로그인 전 화면에서 본인 확인 후 개인 PIN 번호가 변경됨'
      );

      const version = bumpVersion_();
      return jsonOutput_({ ok: true, version: version });
    }

    // 이하 모든 관리자/교사 작업은 세션 인증 필수 (PUBLIC_POST_ACTIONS_ 화이트리스트 외 모든 액션)
    if (!PUBLIC_POST_ACTIONS_[action]) {
      const auth = verifySession_(ss, payload.authToken, ['SUPER', 'ADMIN', 'TEACHER']);
      if (!auth.ok) {
        return jsonOutput_({ ok: false, authRequired: true, error: auth.error });
      }
      var currentUser = auth.user;
      var actor = formatActorLabel_(currentUser);
    } else {
      return jsonOutput_({ ok: false, error: '지원하지 않는 공개 action입니다: ' + action });
    }

    // 0-9) 최고관리자 전용: PIN 번호 초기화 요청 승인 / 반려
    if (action === 'approvePinReset' || action === 'rejectPinReset') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 PIN 초기화 요청을 처리할 수 있습니다.' });
      }
      const requestId = normalizeText_(payload.requestId);
      if (!requestId) {
        return jsonOutput_({ ok: false, error: '처리할 요청 ID가 없습니다.' });
      }

      const resetSheet = ensurePinResetsSheet_(ss);
      const requests = readPinResetRequests_(ss);
      let targetReq = null;
      for (let i = 0; i < requests.length; i++) {
        if (requests[i].id === requestId) {
          targetReq = requests[i];
          break;
        }
      }
      if (!targetReq) {
        return jsonOutput_({ ok: false, error: '해당 PIN 초기화 요청을 찾을 수 없습니다.' });
      }
      if (targetReq.status !== 'PENDING') {
        return jsonOutput_({ ok: false, error: '이미 처리된 요청입니다.' });
      }

      if (action === 'rejectPinReset') {
        resetSheet.getRange(targetReq.rowIndex, 6).setNumberFormat('@').setValue('REJECTED');
        resetSheet.getRange(targetReq.rowIndex, 8, 1, 2).setNumberFormat('@').setValues([[nowIso, actor]]);
        writeAuditLog_(
          ss,
          actor,
          'PIN초기화반려',
          requestId,
          targetReq.name,
          targetReq.targetLabel,
          '최고관리자가 PIN 번호 초기화 요청을 반려함'
        );
        const rejectVersion = bumpVersion_();
        return jsonOutput_({
          ok: true,
          requestId: requestId,
          status: 'REJECTED',
          version: rejectVersion
        });
      }

      // approvePinReset: 기존 PIN/비밀번호 비우기 + 잠금 해제 + 기존 세션 폐기 + 요청 DONE 처리
      const users = readUsers_(ss);
      const userSheet = ss.getSheetByName(SHEET_USERS);
      let targetUser = null;
      for (let uIdx = 0; uIdx < users.length; uIdx++) {
        if (users[uIdx].userId === targetReq.userId) {
          targetUser = users[uIdx];
          break;
        }
      }
      if (!targetUser) {
        return jsonOutput_({ ok: false, error: '사용자목록에서 해당 선생님을 찾을 수 없습니다.' });
      }
      if (targetUser.role === 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자 계정은 이 경로로 초기화할 수 없습니다.' });
      }

      userSheet.getRange(targetUser.rowIndex, 4).setNumberFormat('@').setValue('');
      userSheet.getRange(targetUser.rowIndex, 8).setNumberFormat('@').setValue('');
      clearPinFailures_(resolvePinLockScope_(users, targetUser.userId, targetUser.name));
      revokeUserSessions_(targetUser.userId);

      resetSheet.getRange(targetReq.rowIndex, 6).setNumberFormat('@').setValue('DONE');
      resetSheet.getRange(targetReq.rowIndex, 8, 1, 2).setNumberFormat('@').setValues([[nowIso, actor]]);

      writeAuditLog_(
        ss,
        actor,
        'PIN초기화승인',
        requestId,
        targetReq.name,
        targetReq.targetLabel,
        '기존 PIN/비밀번호 초기화 완료 (재접속 시 최초 PIN 등록 화면으로 연결)'
      );
      const approveVersion = bumpVersion_();
      return jsonOutput_({
        ok: true,
        requestId: requestId,
        userId: targetUser.userId,
        status: 'DONE',
        version: approveVersion
      });
    }

    // 1) 새 공지 등록 (즉시 발송 및 예약 발송 지원)
    if (action === 'createNotice') {
      const requestedType = normalizeText_(payload.type) || '일반안내';
      let type = requestedType;
      let target = normalizeText_(payload.target) || 'ALL';
      const title = normalizeText_(payload.title);
      const content = String(payload.content || '').trim();
      let expiresAt = normalizeText_(payload.expiresAt);
      const scheduledAtRaw = normalizeText_(payload.scheduledAt);

      if (!title || !content) {
        return jsonOutput_({ ok: false, error: '제목과 내용을 모두 입력해 주세요.' });
      }

      const kstTodayStr = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd');
      const kstEndOfDayMs = Date.parse(kstTodayStr + 'T23:59:59.999+09:00');
      const isSubjectTeacher = currentUser.role === 'TEACHER' && currentUser.assignedRooms.length === 0;

      let scheduledAt = '';
      if (scheduledAtRaw) {
        const schedMs = Date.parse(scheduledAtRaw);
        if (isNaN(schedMs)) {
          return jsonOutput_({ ok: false, error: '올바른 예약 발송 일시 형식이 아닙니다.' });
        }
        // 네트워크 지연을 고려하여 60초 이상 과거 시각만 차단
        if (schedMs < now.getTime() - 60 * 1000) {
          return jsonOutput_({ ok: false, error: '과거 시각으로는 예약 발송을 등록할 수 없습니다.' });
        }
        if (isSubjectTeacher && schedMs > kstEndOfDayMs) {
          return jsonOutput_({ ok: false, error: '일반 교과 선생님의 단기 알림은 오늘 하루 안에서만 등록할 수 있습니다.' });
        }
        scheduledAt = new Date(schedMs).toISOString();
        if (expiresAt) {
          const expMs = Date.parse(expiresAt);
          if (!isNaN(expMs) && expMs <= schedMs) {
            return jsonOutput_({ ok: false, error: '만료 시각은 예약 발송 시각 이후로 지정해 주세요.' });
          }
        }
      }

      // TEACHER 권한 제약 검사 (일반 교과 선생님 vs 담임 선생님)
      if (currentUser.role === 'TEACHER') {
        if (requestedType === '긴급공지') {
          return jsonOutput_({ ok: false, error: '담임/일반교사 권한으로는 긴급공지를 발송할 수 없습니다.' });
        }
        if (target.toUpperCase() === 'ALL') {
          return jsonOutput_({ ok: false, error: '담임/일반교사 권한으로는 전체 교실 일괄 발송이 불가합니다.' });
        }
        const targetRooms = parseRoomList_(target);
        if (isSubjectTeacher) {
          // 일반 교과 선생님: 1~2개 학급 한정, 단기알림 유형 강제, 당일 만료 강제
          if (targetRooms.length === 0) {
            return jsonOutput_({ ok: false, error: '알림을 보낼 학급을 1~2개 선택해 주세요.' });
          }
          if (targetRooms.length > 2) {
            return jsonOutput_({ ok: false, error: '일반 교과 선생님 권한으로는 한 번에 최대 2개 학급까지만 발송할 수 있습니다.' });
          }
          if (!expiresAt) {
            return jsonOutput_({ ok: false, error: '단기 알림은 만료 시각(이번 교시만 또는 오늘 하루만)을 지정해야 합니다.' });
          }
          const expMs = Date.parse(expiresAt);
          if (isNaN(expMs) || expMs <= now.getTime()) {
            return jsonOutput_({ ok: false, error: '올바른 만료 시각을 선택해 주세요.' });
          }
          if (expMs > kstEndOfDayMs) {
            return jsonOutput_({ ok: false, error: '일반 교과 선생님의 단기 알림은 오늘 하루(23:59) 이내로만 설정할 수 있습니다.' });
          }
          type = '단기알림';
          target = targetRooms.join(',');
          expiresAt = new Date(expMs).toISOString();
        } else {
          // 담임 선생님: 기존 담당호실 제약 그대로 유지
          if (targetRooms.length === 0) {
            return jsonOutput_({ ok: false, error: '지정된 담당호실이 없어 공지를 발송할 수 없습니다.' });
          }
          const unauthorizedRoom = targetRooms.some(function (roomCode) {
            return currentUser.assignedRooms.indexOf(roomCode) === -1;
          });
          if (unauthorizedRoom) {
            return jsonOutput_({
              ok: false,
              error: '담당호실(' + currentUser.assignedRooms.join(', ') + ')로만 공지를 발송할 수 있습니다.'
            });
          }
        }
      }

      const id = 'N-' + Utilities.formatDate(now, 'Asia/Seoul', 'yyyyMMdd-HHmmss') + '-' + Math.floor(100 + Math.random() * 900);
      const sheet = ss.getSheetByName(SHEET_NOTICES);
      const nextRow = sheet.getLastRow() + 1;

      sheet.getRange(nextRow, 1, 1, 7).setNumberFormat('@');
      sheet.getRange(nextRow, 9, 1, 4).setNumberFormat('@');
      sheet.getRange(nextRow, 1, 1, 12).setValues([[
        id, type, target, title, content, nowIso, expiresAt, true, nowIso, currentUser.userId, actor, scheduledAt
      ]]);

      const isScheduledNotice = Boolean(scheduledAt && Date.parse(scheduledAt) > now.getTime());
      const expDesc = expiresAt ? formatKstDateTime_(expiresAt) : '수동 종료 시까지';
      writeAuditLog_(
        ss,
        actor,
        isScheduledNotice ? '예약등록' : '공지발송',
        id,
        title,
        target,
        isScheduledNotice
          ? ('예약 발송 예정: ' + formatKstDateTime_(scheduledAt) + ' · 유형: ' + type + ' · 만료: ' + expDesc)
          : ('유형: ' + type + ' · 만료: ' + expDesc)
      );

      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        version: version,
        notice: {
          id: id,
          type: type,
          target: target,
          title: title,
          content: content,
          createdAt: nowIso,
          expiresAt: expiresAt,
          active: true,
          updatedAt: nowIso,
          authorId: currentUser.userId,
          authorName: actor,
          scheduledAt: scheduledAt
        }
      });
    }

    // 1-2) 본인 작성 공지 제자리 수정 (최고관리자는 전체 수정 가능, 비-SUPER는 본인 공지만)
    if (action === 'updateNotice') {
      const noticeId = normalizeText_(payload.noticeId);
      const title = normalizeText_(payload.title);
      const content = String(payload.content || '').trim();
      let target = normalizeText_(payload.target);
      let expiresAt = normalizeText_(payload.expiresAt);
      const requestedType = normalizeText_(payload.type);

      if (!noticeId) {
        return jsonOutput_({ ok: false, error: '수정할 공지 ID가 없습니다.' });
      }
      if (!title || !content) {
        return jsonOutput_({ ok: false, error: '제목과 내용을 모두 입력해 주세요.' });
      }

      const sheet = ss.getSheetByName(SHEET_NOTICES);
      const notices = readNotices_(ss);
      let targetNotice = null;
      for (let i = 0; i < notices.length; i++) {
        if (notices[i].id === noticeId) {
          targetNotice = notices[i];
          break;
        }
      }

      if (!targetNotice) {
        return jsonOutput_({ ok: false, error: '해당 공지ID를 찾을 수 없습니다: ' + noticeId });
      }

      if (!canUserManageNotice_(currentUser, targetNotice)) {
        return jsonOutput_({ ok: false, error: '본인이 작성한 공지사항만 수정할 수 있습니다.' });
      }

      let type = requestedType || targetNotice.type || '일반안내';
      if (!target) {
        target = targetNotice.target;
      }

      const kstTodayStr = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd');
      const kstEndOfDayMs = Date.parse(kstTodayStr + 'T23:59:59.999+09:00');
      const isSubjectTeacher = currentUser.role === 'TEACHER' && currentUser.assignedRooms.length === 0;

      if (currentUser.role === 'TEACHER') {
        if (type === '긴급공지') {
          return jsonOutput_({ ok: false, error: '담임/일반교사 권한으로는 긴급공지로 수정할 수 없습니다.' });
        }
        if (target.toUpperCase() === 'ALL') {
          return jsonOutput_({ ok: false, error: '담임/일반교사 권한으로는 전체 교실 공지로 수정할 수 없습니다.' });
        }
        const targetRooms = parseRoomList_(target);
        if (isSubjectTeacher) {
          if (targetRooms.length === 0) {
            return jsonOutput_({ ok: false, error: '알림을 보낼 학급을 1~2개 선택해 주세요.' });
          }
          if (targetRooms.length > 2) {
            return jsonOutput_({ ok: false, error: '일반 교과 선생님 권한으로는 한 번에 최대 2개 학급까지만 지정할 수 있습니다.' });
          }
          if (!expiresAt) {
            return jsonOutput_({ ok: false, error: '단기 알림은 만료 시각을 지정해야 합니다.' });
          }
          const expMs = Date.parse(expiresAt);
          if (isNaN(expMs) || expMs <= now.getTime()) {
            return jsonOutput_({ ok: false, error: '올바른 만료 시각을 선택해 주세요.' });
          }
          if (expMs > kstEndOfDayMs) {
            return jsonOutput_({ ok: false, error: '일반 교과 선생님의 단기 알림은 오늘 하루(23:59) 이내로만 설정할 수 있습니다.' });
          }
          type = '단기알림';
          target = targetRooms.join(',');
          expiresAt = new Date(expMs).toISOString();
        } else {
          if (targetRooms.length === 0) {
            return jsonOutput_({ ok: false, error: '지정된 담당호실이 없습니다.' });
          }
          const unauthorizedRoom = targetRooms.some(function (roomCode) {
            return currentUser.assignedRooms.indexOf(roomCode) === -1;
          });
          if (unauthorizedRoom) {
            return jsonOutput_({
              ok: false,
              error: '담당호실(' + currentUser.assignedRooms.join(', ') + ')로만 수정할 수 있습니다.'
            });
          }
        }
      }

      sheet.getRange(targetNotice.rowIndex, 2, 1, 4).setNumberFormat('@').setValues([[type, target, title, content]]);
      sheet.getRange(targetNotice.rowIndex, 7).setNumberFormat('@').setValue(expiresAt);
      sheet.getRange(targetNotice.rowIndex, 9).setNumberFormat('@').setValue(nowIso);

      writeAuditLog_(
        ss,
        actor,
        '공지수정',
        noticeId,
        title,
        target,
        '유형: ' + type + ' · 만료: ' + (expiresAt ? formatKstDateTime_(expiresAt) : '수동 종료 시까지')
      );

      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        version: version,
        notice: {
          id: noticeId,
          type: type,
          target: target,
          title: title,
          content: content,
          createdAt: targetNotice.createdAt,
          expiresAt: expiresAt,
          active: targetNotice.active,
          updatedAt: nowIso,
          authorId: targetNotice.authorId,
          authorName: targetNotice.authorName,
          scheduledAt: targetNotice.scheduledAt
        }
      });
    }

    // 2) 공지 상태 전환 / 조기 종료 / 재발송 / 삭제
    if (
      action === 'toggleNotice' ||
      action === 'updateNoticeStatus' ||
      action === 'resendNotice' ||
      action === 'deleteNotice'
    ) {
      const noticeId = normalizeText_(payload.noticeId);
      const mode =
        action === 'resendNotice'
          ? 'resend'
          : action === 'deleteNotice'
            ? 'delete'
            : (normalizeText_(payload.mode) || 'toggle');
      const sheet = ss.getSheetByName(SHEET_NOTICES);
      const notices = readNotices_(ss);

      let targetNotice = null;
      for (let i = 0; i < notices.length; i++) {
        if (notices[i].id === noticeId) {
          targetNotice = notices[i];
          break;
        }
      }

      if (!targetNotice) {
        return jsonOutput_({
          ok: false,
          message: '해당 공지ID를 찾을 수 없습니다: ' + noticeId,
          error: '해당 공지ID를 찾을 수 없습니다: ' + noticeId
        });
      }

      // 서버 측 권한 검증: 최고관리자(SUPER)는 모든 공지 제어 가능,
      // 일반 교직원(부장교사 ADMIN · 담임교사 TEACHER 포함 모든 비-SUPER 사용자)은 본인 작성 공지만 제어 가능
      if (!canUserManageNotice_(currentUser, targetNotice)) {
        return jsonOutput_({
          ok: false,
          message: '본인이 작성한 공지사항만 삭제하거나 종료할 수 있습니다.',
          error: '본인이 작성한 공지사항만 삭제하거나 종료할 수 있습니다.'
        });
      }

      if (mode === 'delete') {
        sheet.deleteRow(targetNotice.rowIndex);
        const logSheet = ss.getSheetByName(SHEET_LOGS);
        const logLastRow = logSheet.getLastRow();
        if (logLastRow >= 2) {
          const logVals = logSheet.getRange(2, 3, logLastRow - 1, 1).getValues();
          for (let r = logVals.length - 1; r >= 0; r--) {
            if (normalizeText_(logVals[r][0]) === noticeId) {
              logSheet.deleteRow(r + 2);
            }
          }
        }
        writeAuditLog_(
          ss,
          actor,
          '공지삭제',
          noticeId,
          targetNotice.title,
          targetNotice.target,
          '유형: ' + targetNotice.type + ' 공지 영구 삭제'
        );
        const version = bumpVersion_();
        return jsonOutput_({ ok: true, mode: 'delete', noticeId: noticeId, version: version });
      }

      if (mode === 'resend') {
        const isSubjectTeacher = currentUser.role === 'TEACHER' && currentUser.assignedRooms.length === 0;
        const kstTodayStr = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd');
        const kstEndOfDayMs = Date.parse(kstTodayStr + 'T23:59:59.999+09:00');
        if (currentUser.role === 'TEACHER') {
          if (targetNotice.type === '긴급공지' || targetNotice.target.toUpperCase() === 'ALL') {
            return jsonOutput_({ ok: false, error: '현재 권한으로 재발송할 수 없는 공지입니다.' });
          }
          const resendTargets = parseRoomList_(targetNotice.target);
          if (isSubjectTeacher) {
            if (resendTargets.length === 0 || resendTargets.length > 2) {
              return jsonOutput_({ ok: false, error: '일반 교과 선생님 권한으로는 1~2개 학급 단기 알림만 재발송할 수 있습니다.' });
            }
          } else if (resendTargets.some(function (rc) { return currentUser.assignedRooms.indexOf(rc) === -1; })) {
            return jsonOutput_({ ok: false, error: '담당호실 범위를 벗어난 공지는 재발송할 수 없습니다.' });
          }
        }

        const newId = 'N-' + Utilities.formatDate(now, 'Asia/Seoul', 'yyyyMMdd-HHmmss') + '-' + Math.floor(100 + Math.random() * 900);
        let newExpiresAt = targetNotice.expiresAt;
        if (isSubjectTeacher) {
          const expMs = newExpiresAt ? Date.parse(newExpiresAt) : NaN;
          if (isNaN(expMs) || expMs <= now.getTime() || expMs > kstEndOfDayMs) {
            newExpiresAt = new Date(kstEndOfDayMs).toISOString();
          }
        } else if (newExpiresAt) {
          const expMs = Date.parse(newExpiresAt);
          if (!isNaN(expMs) && expMs <= now.getTime()) {
            newExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
          }
        }
        sheet.getRange(targetNotice.rowIndex, 1).setNumberFormat('@').setValue(newId);
        sheet.getRange(targetNotice.rowIndex, 6, 1, 2).setNumberFormat('@').setValues([[nowIso, newExpiresAt]]);
        sheet.getRange(targetNotice.rowIndex, 8).setValue(true);
        sheet.getRange(targetNotice.rowIndex, 9).setNumberFormat('@').setValue(nowIso);
        sheet.getRange(targetNotice.rowIndex, 12).setNumberFormat('@').setValue('');

        writeAuditLog_(
          ss,
          actor,
          '공지재발송',
          newId,
          targetNotice.title,
          targetNotice.target,
          '기존 ID: ' + noticeId + ' → 재발송 ID: ' + newId
        );

        const version = bumpVersion_();
        return jsonOutput_({
          ok: true,
          mode: 'resend',
          oldNoticeId: noticeId,
          newNoticeId: newId,
          version: version
        });
      }

      if (mode === 'sendNow') {
        sheet.getRange(targetNotice.rowIndex, 8).setValue(true);
        sheet.getRange(targetNotice.rowIndex, 9).setNumberFormat('@').setValue(nowIso);
        sheet.getRange(targetNotice.rowIndex, 12).setNumberFormat('@').setValue(nowIso);

        writeAuditLog_(
          ss,
          actor,
          '즉시발송전환',
          noticeId,
          targetNotice.title,
          targetNotice.target,
          '예약 대기 공지를 즉시 발송으로 전환 (기존 예약: ' + (formatKstDateTime_(targetNotice.scheduledAt) || '-') + ')'
        );

        const version = bumpVersion_();
        return jsonOutput_({
          ok: true,
          mode: 'sendNow',
          noticeId: noticeId,
          scheduledAt: nowIso,
          version: version
        });
      }

      if (mode === 'cancelSchedule') {
        sheet.getRange(targetNotice.rowIndex, 8).setValue(false);
        sheet.getRange(targetNotice.rowIndex, 9).setNumberFormat('@').setValue(nowIso);

        writeAuditLog_(
          ss,
          actor,
          '예약취소',
          noticeId,
          targetNotice.title,
          targetNotice.target,
          '예약 발송 취소됨 (예정 시각: ' + (formatKstDateTime_(targetNotice.scheduledAt) || '-') + ')'
        );

        const version = bumpVersion_();
        return jsonOutput_({
          ok: true,
          mode: 'cancelSchedule',
          noticeId: noticeId,
          active: false,
          version: version
        });
      }

      const nextActive = payload.active !== undefined ? Boolean(payload.active) : !targetNotice.active;
      sheet.getRange(targetNotice.rowIndex, 8).setValue(nextActive);
      sheet.getRange(targetNotice.rowIndex, 9).setNumberFormat('@').setValue(nowIso);

      writeAuditLog_(
        ss,
        actor,
        nextActive ? '공지재활성화' : '조기종료',
        noticeId,
        targetNotice.title,
        targetNotice.target,
        nextActive ? '관리자에 의해 공지가 다시 활성화됨' : '관리자에 의해 공지 조기 종료(비활성화)됨'
      );

      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        mode: 'toggle',
        noticeId: noticeId,
        active: nextActive,
        version: version
      });
    }

    // 3) IPass 전자칠판 목록 일괄 동기화 (SUPER 전용)
    if (action === 'syncBoards') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 전자칠판 IP 및 단말기 목록을 동기화할 수 있습니다.' });
      }

      const incoming = Array.isArray(payload.boards) ? payload.boards : [];
      const replaceAll = Boolean(payload.replaceAll);

      if (incoming.length === 0) {
        return jsonOutput_({ ok: false, error: '동기화할 칠판 데이터가 없습니다.' });
      }

      const sheet = ss.getSheetByName(SHEET_BOARDS);
      const existing = readBoards_(ss, now.getTime());
      const existingMap = {};
      existing.forEach(function (b) {
        existingMap[b.roomCode] = b;
      });

      if (replaceAll) {
        const lastRow = sheet.getLastRow();
        if (lastRow >= 2) {
          sheet.deleteRows(2, lastRow - 1);
        }
        const rows = [];
        const seen = {};
        incoming.forEach(function (item) {
          const code = normalizeText_(item.roomCode);
          if (!code || seen[code]) return;
          seen[code] = true;
          const prev = existingMap[code];
          rows.push([
            code,
            normalizeText_(item.roomName) || code,
            normalizeText_(item.ip),
            prev ? prev.lastSeen : '',
            prev ? prev.status : '오프라인',
            prev ? prev.screenState : ''
          ]);
        });
        if (rows.length > 0) {
          sheet.getRange(2, 1, rows.length, 6).setNumberFormat('@').setValues(rows);
        }
        writeAuditLog_(
          ss,
          actor,
          '칠판동기화',
          '-',
          '전자칠판 목록 일괄 동기화',
          String(rows.length) + '개 교실',
          '전체 덮어쓰기 모드 (' + rows.length + '건 반영)'
        );
        const version = bumpVersion_();
        return jsonOutput_({ ok: true, count: rows.length, replaceAll: true, version: version });
      } else {
        let updatedCount = 0;
        const toAppend = [];
        incoming.forEach(function (item) {
          const code = normalizeText_(item.roomCode);
          if (!code) return;
          const name = normalizeText_(item.roomName) || code;
          const ip = normalizeText_(item.ip);
          const prev = existingMap[code];
          if (prev) {
            sheet.getRange(prev.rowIndex, 1, 1, 3)
              .setNumberFormat('@')
              .setValues([[code, name, ip]]);
            updatedCount++;
          } else {
            toAppend.push([code, name, ip, '', '오프라인', '']);
          }
        });
        if (toAppend.length > 0) {
          const startRow = sheet.getLastRow() + 1;
          sheet.getRange(startRow, 1, toAppend.length, 6).setNumberFormat('@').setValues(toAppend);
        }
        writeAuditLog_(
          ss,
          actor,
          '칠판동기화',
          '-',
          '전자칠판 목록 일괄 동기화',
          String(updatedCount + toAppend.length) + '개 교실',
          '병합 업데이트 모드 (수정 ' + updatedCount + '건, 신규 ' + toAppend.length + '건)'
        );
        const version = bumpVersion_();
        return jsonOutput_({
          ok: true,
          count: updatedCount + toAppend.length,
          updated: updatedCount,
          added: toAppend.length,
          version: version
        });
      }
    }

    // 4) 단말기 삭제 (SUPER 전용)
    if (action === 'deleteBoard') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 전자칠판 단말기를 삭제할 수 있습니다.' });
      }

      const roomCode = normalizeText_(payload.roomCode);
      const sheet = ss.getSheetByName(SHEET_BOARDS);
      const boards = readBoards_(ss, now.getTime());
      for (let i = 0; i < boards.length; i++) {
        if (boards[i].roomCode === roomCode) {
          sheet.deleteRow(boards[i].rowIndex);
          writeAuditLog_(
            ss,
            actor,
            '단말기삭제',
            '-',
            '전자칠판 단말기 삭제',
            roomCode,
            '호실코드 ' + roomCode + ' (' + boards[i].roomName + ') 삭제'
          );
          const version = bumpVersion_();
          return jsonOutput_({ ok: true, roomCode: roomCode, version: version });
        }
      }
      return jsonOutput_({ ok: false, error: '해당 호실을 찾을 수 없습니다.' });
    }

    // 4-1) 등록 기기(단말기) 할당 학급 원격 변경 (SUPER 전용)
    if (action === 'updateDeviceRoom') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 단말기 할당 학급을 원격으로 변경할 수 있습니다.' });
      }

      const deviceId = sanitizeDeviceId_(payload.deviceId);
      const nextRoomId = normalizeText_(payload.roomId || payload.roomCode);
      const hasDeviceName = payload.deviceName !== undefined;
      const nextDeviceName = hasDeviceName ? normalizeText_(payload.deviceName).slice(0, 60) : '';

      if (!deviceId) {
        return jsonOutput_({ ok: false, error: '변경할 기기 ID(deviceId)가 필요합니다.' });
      }
      if (!nextRoomId || nextRoomId.length > 40) {
        return jsonOutput_({ ok: false, error: '새로 할당할 학급(호실 코드)을 올바르게 선택해 주세요.' });
      }

      const devicesSheet = ensureDevicesSheet_(ss);
      const nowMs = now.getTime();
      const devices = readDevices_(ss, nowMs);
      let targetDevice = null;
      for (let i = 0; i < devices.length; i++) {
        if (devices[i].deviceId === deviceId) {
          targetDevice = devices[i];
          break;
        }
      }

      if (!targetDevice) {
        return jsonOutput_({ ok: false, error: '등록된 기기 목록에서 해당 단말기(' + deviceId + ')를 찾을 수 없습니다.' });
      }

      const resolvedName = hasDeviceName ? nextDeviceName : targetDevice.deviceName;
      devicesSheet.getRange(targetDevice.rowIndex, 2, 1, 2)
        .setNumberFormat('@')
        .setValues([[nextRoomId, resolvedName]]);

      const prevRoomId = targetDevice.roomId || '-';
      writeAuditLog_(
        ss,
        actor,
        '원격학급변경',
        deviceId,
        '단말기 원격 학급 변경',
        nextRoomId,
        '기기 ' + deviceId + (resolvedName ? ' (' + resolvedName + ')' : '') + ': ' + prevRoomId + ' → ' + nextRoomId
      );

      const version = bumpVersion_();
      const updatedDevices = readDevices_(ss, nowMs).map(sanitizeDeviceOutput_);
      let updatedDevice = null;
      for (let k = 0; k < updatedDevices.length; k++) {
        if (updatedDevices[k].deviceId === deviceId) {
          updatedDevice = updatedDevices[k];
          break;
        }
      }

      return jsonOutput_({
        ok: true,
        device: updatedDevice || {
          deviceId: deviceId,
          roomId: nextRoomId,
          deviceName: resolvedName,
          lastSeen: targetDevice.lastSeen,
          status: targetDevice.status,
          screenState: targetDevice.screenState
        },
        devices: updatedDevices,
        version: version
      });
    }

    // 4-2) 등록 기기(단말기) 삭제 (SUPER 전용)
    // 7-1-1) 최고관리자 전용: 개별 반/기기 PIN 잠금 즉시 해제 (unlockRoomPin)
    if (action === 'unlockRoomPin') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 PIN 잠금을 해제할 수 있습니다.' });
      }
      const targetDeviceId = sanitizeDeviceId_(payload.deviceId);
      const targetRoomId = normalizeText_(payload.roomId || payload.roomCode);
      if (!targetDeviceId && !targetRoomId) {
        return jsonOutput_({ ok: false, error: '잠금을 해제할 호실 코드(roomId) 또는 기기 ID(deviceId)가 필요합니다.' });
      }

      const clearedCount = unlockRoomAndDeviceLocks_(ss, targetDeviceId, targetRoomId);
      writeAuditLog_(
        ss,
        actor,
        'PIN잠금해제',
        targetDeviceId || targetRoomId,
        '교실 단말기 PIN 잠금 해제',
        targetRoomId || targetDeviceId,
        '초기화된 잠금 항목: ' + clearedCount + '건'
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        message: '잠금이 해제되었습니다.',
        clearedCount: clearedCount,
        version: version
      });
    }

    // 7-1-2) 최고관리자 전용: 모든 반/기기 PIN 잠금 일괄 해제 (unlockAllPins)
    if (action === 'unlockAllPins') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 전체 PIN 잠금을 해제할 수 있습니다.' });
      }

      const clearedCount = unlockAllClassPinLocks_();
      writeAuditLog_(
        ss,
        actor,
        'PIN전체잠금해제',
        'ALL',
        '전체 반/기기 PIN 잠금 일괄 해제',
        'ALL',
        '초기화된 잠금 항목: ' + clearedCount + '건'
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        message: '잠금이 해제되었습니다.',
        clearedCount: clearedCount,
        version: version
      });
    }

    // 7-1-3) 최고관리자 전용: 교실 초기 세팅(/class) 마스터키 조회 (getClassMasterPin)
    if (action === 'getClassMasterPin') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 교실 세팅 마스터키를 조회할 수 있습니다.' });
      }
      const masterPin = readClassMasterPin_(ss) || '2026';
      return jsonOutput_({
        ok: true,
        serverTime: nowIso,
        masterPin: masterPin,
        classMasterPin: masterPin,
        version: getVersion_()
      });
    }

    // 7-1-4) 최고관리자 전용: 교실 초기 세팅(/class) 마스터키 변경 (updateClassMasterPin)
    if (action === 'updateClassMasterPin') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 교실 세팅 마스터키를 변경할 수 있습니다.' });
      }
      const rawNewPin = payload.masterPin !== undefined
        ? payload.masterPin
        : (payload.newPin !== undefined ? payload.newPin : payload.pin);
      const cleanNewPin = String(rawNewPin === null || rawNewPin === undefined ? '' : rawNewPin).trim();
      if (!/^\d{4,6}$/.test(cleanNewPin)) {
        return jsonOutput_({
          ok: false,
          error: '교실 세팅 마스터키는 숫자 4~6자리로 입력해 주세요.'
        });
      }

      const savedPin = writeClassMasterPin_(ss, cleanNewPin);
      writeAuditLog_(
        ss,
        actor,
        '설정변경',
        'CLASS_MASTER_PIN',
        '교실 세팅 마스터키 변경',
        '/class',
        '최고관리자가 교실 단말기(/class) 초기 세팅 마스터키를 변경함 (보안상 변경 값은 기록하지 않음)'
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        masterPin: savedPin,
        classMasterPin: savedPin,
        message: '마스터키가 변경되었습니다. 다음 /class 인증부터 즉시 적용됩니다.',
        version: version
      });
    }

    if (action === 'deleteDevice') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 등록 기기를 삭제할 수 있습니다.' });
      }

      const deviceId = sanitizeDeviceId_(payload.deviceId);
      if (!deviceId) {
        return jsonOutput_({ ok: false, error: '삭제할 기기 ID가 필요합니다.' });
      }

      const devicesSheet = ensureDevicesSheet_(ss);
      const devices = readDevices_(ss, now.getTime());
      for (let i = 0; i < devices.length; i++) {
        if (devices[i].deviceId === deviceId) {
          devicesSheet.deleteRow(devices[i].rowIndex);
          writeAuditLog_(
            ss,
            actor,
            '기기삭제',
            deviceId,
            '등록 단말기 삭제',
            devices[i].roomId || '-',
            '기기 ID ' + deviceId + ' (할당학급: ' + (devices[i].roomId || '-') + ') 삭제'
          );
          const version = bumpVersion_();
          return jsonOutput_({ ok: true, deviceId: deviceId, version: version });
        }
      }
      return jsonOutput_({ ok: false, error: '해당 기기 ID를 찾을 수 없습니다.' });
    }

    // 5) 교직원 계정 생성/수정 (SUPER 전용)
    if (action === 'saveUser') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 교직원 계정을 관리할 수 있습니다.' });
      }

      const isEdit = Boolean(payload.isEdit);
      const userId = normalizeText_(payload.userId);
      const name = normalizeText_(payload.name);
      const department = normalizeText_(payload.department);
      const pin = normalizeText_(payload.pin);
      const role = normalizeRole_(payload.role);
      const assignedRooms = normalizeText_(payload.assignedRooms);
      const active = payload.active !== undefined ? Boolean(payload.active) : true;

      if (!userId || !name) {
        return jsonOutput_({ ok: false, error: '사용자ID와 이름을 모두 입력해 주세요.' });
      }
      if (pin && !/^\d{4,6}$/.test(pin)) {
        return jsonOutput_({
          ok: false,
          error: 'PIN 번호는 숫자 4~6자리로 입력해 주세요.'
        });
      }

      const sheet = ensureUsersPinHashColumn_(ss);
      const users = readUsers_(ss);
      let existing = null;
      for (let i = 0; i < users.length; i++) {
        if (users[i].userId === userId) {
          existing = users[i];
          break;
        }
      }

      if (isEdit) {
        if (!existing) {
          return jsonOutput_({ ok: false, error: '수정할 계정을 찾을 수 없습니다: ' + userId });
        }
        if (existing.userId === currentUser.userId && (!active || role !== 'SUPER')) {
          return jsonOutput_({ ok: false, error: '현재 로그인된 본인의 최고관리자 계정은 비활성화하거나 강등할 수 없습니다.' });
        }

        const nextPinHash = pin ? hashPinValue_(pin) : (existing.pinHash || '');
        const nextPinCell = pin ? '' : (role === 'SUPER' ? existing.pin : '');
        sheet.getRange(existing.rowIndex, 1, 1, 6).setNumberFormat('@');
        sheet.getRange(existing.rowIndex, 8).setNumberFormat('@');
        sheet.getRange(existing.rowIndex, 1, 1, 8).setValues([[
          userId,
          name,
          department,
          nextPinCell,
          role,
          assignedRooms,
          active,
          nextPinHash
        ]]);

        writeAuditLog_(
          ss,
          actor,
          '교직원수정',
          userId,
          name + (department ? ' (' + department + ')' : ''),
          assignedRooms || '-',
          '권한: ' + role + ' · 상태: ' + (active ? '활성' : '비활성') + (pin ? ' · PIN 변경됨' : '')
        );

        const version = bumpVersion_();
        return jsonOutput_({ ok: true, mode: 'update', version: version });
      } else {
        if (existing) {
          return jsonOutput_({ ok: false, error: '이미 존재하는 사용자ID입니다: ' + userId });
        }
        if (role === 'SUPER' && !pin) {
          return jsonOutput_({ ok: false, error: '최고관리자 계정 생성 시 PIN 번호가 필요합니다.' });
        }

        const initialPinHash = pin ? hashPinValue_(pin) : '';
        const nextRow = sheet.getLastRow() + 1;
        sheet.getRange(nextRow, 1, 1, 6).setNumberFormat('@');
        sheet.getRange(nextRow, 8).setNumberFormat('@');
        sheet.getRange(nextRow, 1, 1, 8).setValues([[
          userId,
          name,
          department,
          '',
          role,
          assignedRooms,
          active,
          initialPinHash
        ]]);

        writeAuditLog_(
          ss,
          actor,
          '교직원등록',
          userId,
          name + (department ? ' (' + department + ')' : ''),
          assignedRooms || '-',
          '신규 계정 생성 (권한: ' + role + (initialPinHash ? ' · PIN 지정됨' : ' · 최초 로그인 시 본인 등록') + ')'
        );

        const version = bumpVersion_();
        return jsonOutput_({ ok: true, mode: 'create', version: version });
      }
    }

    // 6) 교직원 계정 삭제 (SUPER 전용)
    if (action === 'deleteUser') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 교직원 계정을 삭제할 수 있습니다.' });
      }

      const targetUserId = normalizeText_(payload.userId);
      if (!targetUserId) {
        return jsonOutput_({ ok: false, error: '삭제할 사용자ID가 필요합니다.' });
      }
      if (targetUserId === currentUser.userId) {
        return jsonOutput_({ ok: false, error: '현재 로그인 중인 본인 계정은 삭제할 수 없습니다.' });
      }

      const sheet = ss.getSheetByName(SHEET_USERS);
      const users = readUsers_(ss);
      for (let i = 0; i < users.length; i++) {
        if (users[i].userId === targetUserId) {
          const target = users[i];
          sheet.deleteRow(target.rowIndex);
          writeAuditLog_(
            ss,
            actor,
            '교직원삭제',
            targetUserId,
            target.name + (target.department ? ' (' + target.department + ')' : ''),
            target.assignedRoomsRaw || '-',
            '권한 ' + target.role + ' 계정 삭제'
          );
          const version = bumpVersion_();
          return jsonOutput_({ ok: true, userId: targetUserId, version: version });
        }
      }
      return jsonOutput_({ ok: false, error: '해당 사용자를 찾을 수 없습니다.' });
    }

    // 7) 전 교실 전자칠판 원격 강제 새로고침 신호 발송 (SUPER · ADMIN 허용)
    if (action === 'triggerGlobalReload') {
      if (currentUser.role !== 'SUPER' && currentUser.role !== 'ADMIN') {
        return jsonOutput_({ ok: false, error: '교감/부장교사(ADMIN) 또는 최고관리자(SUPER)만 원격 새로고침을 실행할 수 있습니다.' });
      }

      const newToken = String(Date.now());
      upsertSystemSettings_(ss, { clientReloadToken: newToken });
      writeAuditLog_(
        ss,
        actor,
        '원격새로고침',
        '-',
        '전 교실 전자칠판 화면 새로고침',
        'ALL',
        '원격 새로고침 토큰 갱신 (' + newToken + ')'
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        clientReloadToken: newToken,
        systemSettings: readSystemSettings_(ss),
        version: version
      });
    }

    // 8) 방과 후 당일 활성 일반 공지 수동 일괄 회수 (긴급공지 제외, SUPER 전용)
    if (action === 'expireDayNotices') {
      if (currentUser.role !== 'SUPER') {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 활성 일반 공지 일괄 회수를 실행할 수 있습니다.' });
      }

      const noticeSheet = ss.getSheetByName(SHEET_NOTICES);
      const allNotices = readNotices_(ss);
      const todayKst = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd');
      let expiredCount = 0;

      for (let i = 0; i < allNotices.length; i++) {
        const n = allNotices[i];
        if (!n.active) continue;
        if (n.type === '긴급공지') continue;
        if (n.scheduledAt) {
          const schedMs = Date.parse(n.scheduledAt);
          if (!isNaN(schedMs) && schedMs > now.getTime()) continue;
        }

        const baseDateStr = n.scheduledAt || n.createdAt;
        let isToday = false;
        if (baseDateStr) {
          const parsedBase = new Date(baseDateStr);
          if (!isNaN(parsedBase.getTime())) {
            isToday = Utilities.formatDate(parsedBase, 'Asia/Seoul', 'yyyy-MM-dd') === todayKst;
          }
        }
        if (!isToday && n.createdAt) {
          const parsedCreated = new Date(n.createdAt);
          if (!isNaN(parsedCreated.getTime())) {
            isToday = Utilities.formatDate(parsedCreated, 'Asia/Seoul', 'yyyy-MM-dd') === todayKst;
          }
        }
        if (!isToday) continue;

        noticeSheet.getRange(n.rowIndex, 8).setValue(false);
        noticeSheet.getRange(n.rowIndex, 9).setNumberFormat('@').setValue(nowIso);
        expiredCount++;
      }

      writeAuditLog_(
        ss,
        actor,
        '일괄조기종료',
        '-',
        '활성 일반 공지 일괄 회수',
        'ALL',
        '당일 활성 일반 공지 ' + expiredCount + '건 일괄 비활성화 (긴급공지 제외)'
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        count: expiredCount,
        version: version
      });
    }

    // 9) 시험 기간 무음 · 수업 시간 자동 무음 · 시정표 설정 저장 (SUPER · ADMIN 허용)
    if (action === 'updateSilentSettings') {
      if (currentUser.role !== 'SUPER' && currentUser.role !== 'ADMIN') {
        return jsonOutput_({ ok: false, error: '교감/부장교사(ADMIN) 또는 최고관리자(SUPER)만 알림음·시정표 설정을 변경할 수 있습니다.' });
      }

      const patch = {};
      if (payload.examSilentMode !== undefined) {
        patch.examSilentMode = Boolean(payload.examSilentMode);
      }
      if (payload.scheduleAutoSilent !== undefined) {
        patch.scheduleAutoSilent = Boolean(payload.scheduleAutoSilent);
      }
      if (payload.keepScreenAwake !== undefined) {
        if (currentUser.role !== 'SUPER') {
          return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 전 교실 화면 꺼짐 방지 설정을 변경할 수 있습니다.' });
        }
        patch.keepScreenAwake = toBool_(payload.keepScreenAwake);
      }
      if (payload.classPeriods !== undefined) {
        if (!Array.isArray(payload.classPeriods) || payload.classPeriods.length === 0) {
          return jsonOutput_({ ok: false, error: '시정표는 최소 1개 이상의 교시가 필요합니다.' });
        }
        const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
        const validatedPeriods = [];
        for (let i = 0; i < payload.classPeriods.length && validatedPeriods.length < 15; i++) {
          const p = payload.classPeriods[i];
          const label = normalizeText_(p && p.label) || ((i + 1) + '교시');
          const start = normalizeText_(p && p.start);
          const end = normalizeText_(p && p.end);
          if (!timeRegex.test(start) || !timeRegex.test(end)) {
            return jsonOutput_({ ok: false, error: label + '의 시작/종료 시각을 HH:MM 형식으로 입력해 주세요.' });
          }
          if (start >= end) {
            return jsonOutput_({ ok: false, error: label + '의 종료 시각은 시작 시각보다 늦어야 합니다.' });
          }
          validatedPeriods.push({ label: label, start: start, end: end });
        }
        patch.classPeriods = validatedPeriods;
      }

      upsertSystemSettings_(ss, patch);
      const savedSettings = readSystemSettings_(ss);

      writeAuditLog_(
        ss,
        actor,
        '무음설정변경',
        '-',
        '원격 제어 · 알림음 및 시정표 설정 변경',
        'ALL',
        '시험무음: ' + (savedSettings.examSilentMode ? 'ON' : 'OFF') +
          ' · 수업중무음: ' + (savedSettings.scheduleAutoSilent ? 'ON' : 'OFF') +
          ' · 화면꺼짐방지: ' + (savedSettings.keepScreenAwake ? 'ON' : 'OFF') +
          ' · 교시수: ' + savedSettings.classPeriods.length + '개'
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        systemSettings: savedSettings,
        version: version
      });
    }

    // 10) 요일별 하교 후 자동 공지 회수 스케줄 저장 (SUPER 전용)
    if (action === 'updateAutoExpireSchedule') {
      const superAuth = verifySession_(ss, payload.authToken, ['SUPER']);
      if (!superAuth.ok) {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 자동 공지 회수 스케줄을 변경할 수 있습니다.' });
      }

      const enabled = payload.autoExpireEnabled !== undefined ? Boolean(payload.autoExpireEnabled) : true;
      const incomingSchedule = payload.autoExpireSchedule;
      if (!incomingSchedule || typeof incomingSchedule !== 'object') {
        return jsonOutput_({ ok: false, error: '요일별 자동 회수 스케줄 데이터가 올바르지 않습니다.' });
      }

      const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
      const dayKeys = ['mon', 'tue', 'wed', 'thu', 'fri'];
      const validatedSchedule = {};
      for (let i = 0; i < dayKeys.length; i++) {
        const k = dayKeys[i];
        const t = normalizeText_(incomingSchedule[k]);
        if (!timeRegex.test(t)) {
          return jsonOutput_({
            ok: false,
            error: getKstWeekdayLabel_(k) + ' 자동 회수 시각을 HH:MM 형식으로 입력해 주세요.'
          });
        }
        validatedSchedule[k] = t;
      }

      const patch = {
        autoExpireEnabled: enabled,
        autoExpireSchedule: validatedSchedule
      };

      // 오늘 요일의 회수 시각이 현재 KST 시각보다 뒤로 재설정되었다면 오늘 다시 실행될 수 있도록 이력 초기화
      const todayKey = getKstWeekdayKey_(now);
      const nowHHmm = Utilities.formatDate(now, 'Asia/Seoul', 'HH:mm');
      if (enabled && todayKey && validatedSchedule[todayKey] > nowHHmm) {
        patch.lastAutoExpireDate = '';
      }

      upsertSystemSettings_(ss, patch);
      const savedSettings = readSystemSettings_(ss);

      writeAuditLog_(
        ss,
        actor,
        '자동회수설정변경',
        '-',
        '요일별 자동 공지 회수 스케줄 변경',
        'ALL',
        '활성화: ' + (savedSettings.autoExpireEnabled ? 'ON' : 'OFF') +
          ' · 월:' + savedSettings.autoExpireSchedule.mon +
          ' 화:' + savedSettings.autoExpireSchedule.tue +
          ' 수:' + savedSettings.autoExpireSchedule.wed +
          ' 목:' + savedSettings.autoExpireSchedule.thu +
          ' 금:' + savedSettings.autoExpireSchedule.fri
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        systemSettings: savedSettings,
        version: version
      });
    }

    // 11) 전자칠판 대기 화면 위젯 및 NEIS 급식 설정 저장 (SUPER 전용)
    if (action === 'updateWidgetSettings') {
      const superAuth = verifySession_(ss, payload.authToken, ['SUPER']);
      if (!superAuth.ok) {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 대기 화면 위젯 및 급식 설정을 변경할 수 있습니다.' });
      }

      const currentSettings = readSystemSettings_(ss);
      const baseWidgets = payload.standbyWidgets && typeof payload.standbyWidgets === 'object'
        ? payload.standbyWidgets
        : currentSettings.standbyWidgets;
      const cleanedWidgets = sanitizeStandbyWidgets_(baseWidgets);

      const widgetWeatherEnabled = payload.widgetWeatherEnabled !== undefined
        ? toBool_(payload.widgetWeatherEnabled)
        : cleanedWidgets.weather.enabled;
      const widgetMealEnabled = payload.widgetMealEnabled !== undefined
        ? toBool_(payload.widgetMealEnabled)
        : cleanedWidgets.meal.enabled;
      const neisEnabled = payload.neisEnabled !== undefined
        ? toBool_(payload.neisEnabled)
        : widgetMealEnabled;

      const nextOfficeCode = payload.neisOfficeCode !== undefined
        ? normalizeText_(payload.neisOfficeCode).toUpperCase()
        : cleanedWidgets.meal.officeCode;
      const nextSchoolCode = payload.neisSchoolCode !== undefined
        ? normalizeText_(payload.neisSchoolCode)
        : cleanedWidgets.meal.schoolCode;
      const nextSchoolName = payload.neisSchoolName !== undefined
        ? normalizeText_(payload.neisSchoolName)
        : cleanedWidgets.meal.schoolName;
      const nextApiKey = payload.neisApiKey !== undefined
        ? normalizeText_(payload.neisApiKey)
        : cleanedWidgets.meal.neisApiKey;
      const timetableEnabled = payload.timetableEnabled !== undefined
        ? toBool_(payload.timetableEnabled)
        : cleanedWidgets.timetable.enabled;
      const nextTtimeApiUrl = payload.ttimeApiUrl !== undefined
        ? (normalizeText_(payload.ttimeApiUrl) || DEFAULT_TTIME_API_URL_)
        : (cleanedWidgets.timetable.apiUrl || DEFAULT_TTIME_API_URL_);
      const widgetOrder = sanitizeWidgetOrder_(
        payload.widgetOrder !== undefined ? payload.widgetOrder : cleanedWidgets.order
      );
      const selectedTheme = sanitizeStandbyTheme_(
        payload.selectedTheme !== undefined
          ? payload.selectedTheme
          : (payload.standbyTheme !== undefined
              ? payload.standbyTheme
              : (cleanedWidgets.selectedTheme || cleanedWidgets.theme))
      );
      const autoThemeEnabled = payload.autoThemeEnabled !== undefined
        ? toBool_(payload.autoThemeEnabled)
        : Boolean(cleanedWidgets.autoThemeEnabled);
      const effectiveTheme = autoThemeEnabled ? getDailyAutoStandbyTheme_(now) : selectedTheme;

      cleanedWidgets.weather.enabled = widgetWeatherEnabled;
      cleanedWidgets.meal.enabled = widgetMealEnabled;
      cleanedWidgets.meal.officeCode = nextOfficeCode;
      cleanedWidgets.meal.schoolCode = nextSchoolCode;
      cleanedWidgets.meal.schoolName = nextSchoolName;
      cleanedWidgets.meal.neisApiKey = nextApiKey;
      cleanedWidgets.timetable.enabled = timetableEnabled;
      cleanedWidgets.timetable.apiUrl = nextTtimeApiUrl;
      cleanedWidgets.order = widgetOrder.split(',');
      cleanedWidgets.theme = selectedTheme;
      cleanedWidgets.selectedTheme = selectedTheme;
      cleanedWidgets.autoThemeEnabled = autoThemeEnabled;

      if (JSON.stringify(cleanedWidgets).length > 48000) {
        return jsonOutput_({ ok: false, error: '위젯 설정 데이터가 Google 시트 저장 한도를 초과했습니다.' });
      }

      const patch = {
        standbyWidgets: cleanedWidgets,
        neisEnabled: neisEnabled,
        neisOfficeCode: nextOfficeCode,
        neisSchoolCode: nextSchoolCode,
        neisSchoolName: nextSchoolName,
        neisApiKey: nextApiKey,
        widgetWeatherEnabled: widgetWeatherEnabled,
        widgetMealEnabled: widgetMealEnabled,
        timetableEnabled: timetableEnabled,
        ttimeApiUrl: nextTtimeApiUrl,
        widgetOrder: widgetOrder,
        standbyTheme: selectedTheme,
        selectedTheme: selectedTheme,
        autoThemeEnabled: autoThemeEnabled
      };

      const extraKeys = Object.keys(payload);
      for (let i = 0; i < extraKeys.length; i++) {
        const k = extraKeys[i];
        if (
          k === 'action' ||
          k === 'authToken' ||
          k === 'standbyWidgets' ||
          patch[k] !== undefined
        ) {
          continue;
        }
        if (
          k.indexOf('neis') === 0 ||
          k.indexOf('widget') === 0 ||
          k.indexOf('timetable') === 0 ||
          k.indexOf('ttime') === 0 ||
          k.indexOf('standby') === 0 ||
          k === 'selectedTheme' ||
          k === 'autoThemeEnabled'
        ) {
          patch[k] = payload[k];
        }
      }

      upsertSystemSettings_(ss, patch);
      const savedSettings = readSystemSettings_(ss);

      writeAuditLog_(
        ss,
        actor,
        '위젯급식설정변경',
        '-',
        '대기 화면 위젯·급식·시간표·테마 설정 변경',
        'ALL',
        '전체표시: ' + (cleanedWidgets.enabled ? 'ON' : 'OFF') +
          ' · 테마: ' + (autoThemeEnabled ? ('자동순환(오늘:' + effectiveTheme + ')') : selectedTheme) +
          ' · 순서: ' + widgetOrder +
          ' · 날씨: ' + (widgetWeatherEnabled ? cleanedWidgets.weather.locationName : 'OFF') +
          ' · 급식: ' + (widgetMealEnabled ? (nextSchoolName || nextSchoolCode || '연동대기') : 'OFF') +
          ' · 시간표: ' + (timetableEnabled ? nextTtimeApiUrl : 'OFF') +
          ' · NEIS연동: ' + (neisEnabled ? 'ON' : 'OFF') +
          (nextOfficeCode && nextSchoolCode ? ' (' + nextOfficeCode + '/' + nextSchoolCode + ')' : '')
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        systemSettings: savedSettings,
        version: version
      });
    }

    // 12) NEIS 급식 연동 설정 단독 저장 (SUPER 전용)
    if (action === 'updateNeisSettings') {
      const superAuth = verifySession_(ss, payload.authToken, ['SUPER']);
      if (!superAuth.ok) {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 NEIS 급식 연동 설정을 변경할 수 있습니다.' });
      }

      const currentSettings = readSystemSettings_(ss);
      const nextWidgets = sanitizeStandbyWidgets_(currentSettings.standbyWidgets);
      const officeCode = normalizeText_(payload.neisOfficeCode).toUpperCase();
      const schoolCode = normalizeText_(payload.neisSchoolCode);
      const apiKey = payload.neisApiKey !== undefined ? normalizeText_(payload.neisApiKey) : currentSettings.neisApiKey;
      const schoolName = payload.neisSchoolName !== undefined
        ? normalizeText_(payload.neisSchoolName)
        : (payload.schoolName !== undefined ? normalizeText_(payload.schoolName) : nextWidgets.meal.schoolName);

      nextWidgets.meal.officeCode = officeCode;
      nextWidgets.meal.schoolCode = schoolCode;
      nextWidgets.meal.neisApiKey = apiKey;
      nextWidgets.meal.schoolName = schoolName;
      if (payload.mealEnabled !== undefined) {
        nextWidgets.meal.enabled = Boolean(payload.mealEnabled);
      } else if (officeCode && schoolCode) {
        nextWidgets.enabled = true;
        nextWidgets.meal.enabled = true;
      }
      const neisEnabled = payload.neisEnabled !== undefined ? toBool_(payload.neisEnabled) : nextWidgets.meal.enabled;

      upsertSystemSettings_(ss, {
        standbyWidgets: nextWidgets,
        neisEnabled: neisEnabled,
        neisOfficeCode: officeCode,
        neisSchoolCode: schoolCode,
        neisSchoolName: schoolName,
        neisApiKey: apiKey,
        widgetMealEnabled: nextWidgets.meal.enabled
      });
      const savedSettings = readSystemSettings_(ss);

      writeAuditLog_(
        ss,
        actor,
        '위젯급식설정변경',
        '-',
        'NEIS 급식 연동 설정 저장',
        'ALL',
        '학교: ' + (schoolName || '-') + ' (' + (officeCode || '-') + '/' + (schoolCode || '-') + ')'
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        systemSettings: savedSettings,
        version: version
      });
    }

    // 13) 전 교실 화면 꺼짐 방지(Wake Lock) 단독 저장 (SUPER 전용)
    if (action === 'updateWakeLockSettings') {
      const superAuth = verifySession_(ss, payload.authToken, ['SUPER']);
      if (!superAuth.ok) {
        return jsonOutput_({ ok: false, error: '최고관리자(SUPER)만 전 교실 화면 꺼짐 방지 설정을 변경할 수 있습니다.' });
      }
      const nextAwake = payload.keepScreenAwake !== undefined ? toBool_(payload.keepScreenAwake) : true;
      upsertSystemSettings_(ss, { keepScreenAwake: nextAwake });
      const savedSettings = readSystemSettings_(ss);
      writeAuditLog_(
        ss,
        actor,
        '무음설정변경',
        '-',
        '전 교실 화면 꺼짐 방지(Wake Lock) 설정 변경',
        'ALL',
        '화면꺼짐방지: ' + (savedSettings.keepScreenAwake ? 'ON' : 'OFF')
      );
      const version = bumpVersion_();
      return jsonOutput_({
        ok: true,
        systemSettings: savedSettings,
        version: version
      });
    }

    return jsonOutput_({ ok: false, error: '지원하지 않는 action입니다: ' + action });
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    lock.releaseLock();
  }
}
