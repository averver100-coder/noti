export type NoticeType = '긴급공지' | '분실물' | '대여·반납' | '일반안내' | '단기알림';

export type UserRole = 'SUPER' | 'ADMIN' | 'TEACHER';

export interface AuthUser {
  userId: string;
  name: string;
  department: string;
  role: UserRole;
  target?: string;
  assignedRooms: string[];
  assignedRoomsRaw?: string;
  active: boolean;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
  portalMode?: 'school' | 'system';
  expiresAt?: number;
  persist?: boolean;
}

export type BuiltInExpirationPreset =
  | '30m'
  | '1h'
  | '2h'
  | 'today1630'
  | 'today17'
  | 'tomorrow17'
  | 'manual'
  | 'custom_datetime';

export interface CustomExpirationPreset {
  id: string;
  label: string;
  mode: 'relative' | 'timeOfDay';
  relativeAmount?: number;
  relativeUnit?: 'minutes' | 'hours';
  timeHHmm?: string; // 예: '15:20'
}

export type ExpirationPreset = BuiltInExpirationPreset | string;

export interface NoticeTemplate {
  id: string;
  label: string;
  icon?: string;
  type: NoticeType;
  title: string;
  content: string;
  expiration: ExpirationPreset;
  isCustom?: boolean;
}

export interface Notice {
  id: string;
  type: NoticeType;
  target: string; // 'ALL' 또는 '3-1,3-2'
  title: string;
  content: string;
  createdAt: string;
  expiresAt: string;
  active: boolean;
  updatedAt: string;
  authorId?: string;
  authorName?: string;
  scheduledAt?: string;
}

export interface BoardDevice {
  roomCode: string;
  roomName: string;
  ip: string;
  lastSeen: string;
  status: '온라인' | '오프라인';
  screenState?: 'visible' | 'hidden' | '';
  isLocked?: boolean;
  failCount?: number;
  lockRemainingSec?: number;
}

export interface RegisteredDevice {
  deviceId: string;
  roomId: string;
  deviceName: string;
  lastSeen: string;
  status: '온라인' | '오프라인';
  screenState?: 'visible' | 'hidden' | '';
  isLocked?: boolean;
  failCount?: number;
  lockRemainingSec?: number;
}

export interface AckLog {
  ackedAt: string;
  roomCode: string;
  noticeId: string;
  status: string;
}

export type AuditActionType =
  | '공지발송'
  | '예약등록'
  | '즉시발송전환'
  | '예약취소'
  | '공지재발송'
  | '조기종료'
  | '공지재활성화'
  | '공지수정'
  | '공지삭제'
  | '칠판동기화'
  | '단말기삭제'
  | '교직원등록'
  | '교직원수정'
  | '교직원삭제'
  | '원격새로고침'
  | '일괄조기종료'
  | '자동일괄회수'
  | '무음설정변경'
  | '자동회수설정변경'
  | '위젯설정변경'
  | 'PIN변경'
  | 'PIN등록'
  | 'PIN초기화요청'
  | 'PIN초기화승인'
  | 'PIN초기화반려'
  | 'PIN잠금해제'
  | 'PIN전체잠금해제'
  | 'PIN잠금'
  | '기기등록'
  | '원격학급변경'
  | '기기삭제'
  | string;

export interface ClassPeriod {
  label: string;
  start: string; // 'HH:MM'
  end: string; // 'HH:MM'
}

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri';

export type AutoExpireSchedule = Record<WeekdayKey, string>; // 'HH:MM'

export interface SchoolLogoSlideItem {
  id: string;
  imageUrl: string;
  title: string;
  subtitle?: string;
}

export interface WeatherWidgetConfig {
  enabled: boolean;
  locationName: string;
  latitude: number;
  longitude: number;
}

export interface MealWidgetConfig {
  enabled: boolean;
  schoolName: string;
  officeCode: string;
  schoolCode: string;
  neisApiKey?: string;
  customLunchMenu?: string;
  customDinnerMenu?: string;
}

export interface LogoSliderWidgetConfig {
  enabled: boolean;
  schoolName: string;
  schoolMotto: string;
  intervalSeconds: number;
  slides: SchoolLogoSlideItem[];
}

export type StandbyWidgetKey = 'weather' | 'meal' | 'timetable';

export type StandbyThemeId = 'navy' | 'emerald' | 'black' | 'indigo' | 'charcoal';

export type StandbyThemeMode = 'manual' | 'auto';

export interface TimetableWidgetConfig {
  enabled: boolean;
  apiUrl: string;
}

export interface StandbyWidgetSettings {
  enabled: boolean;
  order?: StandbyWidgetKey[];
  theme?: StandbyThemeId;
  selectedTheme?: StandbyThemeId;
  autoThemeEnabled?: boolean;
  weather: WeatherWidgetConfig;
  meal: MealWidgetConfig;
  timetable: TimetableWidgetConfig;
  logoSlider: LogoSliderWidgetConfig;
}

export interface SystemSettings {
  clientReloadToken: string;
  examSilentMode: boolean;
  scheduleAutoSilent: boolean;
  keepScreenAwake?: boolean;
  classPeriods: ClassPeriod[];
  autoExpireEnabled: boolean;
  autoExpireSchedule: AutoExpireSchedule;
  lastAutoExpireDate?: string;
  standbyWidgets?: StandbyWidgetSettings;
  neisEnabled?: boolean;
  neisOfficeCode?: string;
  neisSchoolCode?: string;
  neisSchoolName?: string;
  neisApiKey?: string;
  widgetWeatherEnabled?: boolean;
  widgetMealEnabled?: boolean;
  timetableEnabled?: boolean;
  ttimeApiUrl?: string;
  widgetOrder?: string;
  standbyTheme?: StandbyThemeId;
  selectedTheme?: StandbyThemeId;
  autoThemeEnabled?: boolean;
  themeMode?: StandbyThemeMode;
  effectiveTheme?: StandbyThemeId;
}

export interface AuditLog {
  loggedAt: string;
  actor: string;
  actionType: AuditActionType;
  noticeId: string;
  noticeTitle: string;
  targetRooms: string;
  details: string;
}

export interface RoomInfo {
  roomCode: string;
  roomName: string;
  ip: string;
  registered: boolean;
}

export interface PublicRoom {
  roomCode: string;
  roomName: string;
}

export interface PublicRoomsResponse {
  ok: boolean;
  serverTime?: string;
  version?: string;
  rooms?: PublicRoom[];
  error?: string;
}

export interface PingResponse {
  ok: boolean;
  serverTime?: string;
  version?: string;
  sheetReady?: boolean;
  spreadsheetName?: string;
  error?: string;
}

export interface LoginResponse {
  ok: boolean;
  token?: string;
  expiresAt?: number;
  user?: AuthUser;
  authFailed?: boolean;
  locked?: boolean;
  remainingSeconds?: number;
  failCount?: number;
  remainingAttempts?: number;
  maxAttempts?: number;
  message?: string;
  error?: string;
}

export interface PinLockStatusResponse {
  ok: boolean;
  serverTime?: string;
  locked: boolean;
  remainingSeconds: number;
  failCount: number;
  remainingAttempts: number;
  maxAttempts: number;
  message?: string;
  error?: string;
}

export interface UserEntryCandidate extends AuthUser {
  hasPin: boolean;
  subject?: string;
  homeroom?: string;
  source?: 'sheet' | 'ttime';
}

export interface ResolveUserEntryResponse {
  ok: boolean;
  status: 'authenticated' | 'pin_required' | 'pin_setup_required' | 'multiple' | 'not_found';
  token?: string;
  user?: AuthUser & {
    hasPin?: boolean;
    subject?: string;
    homeroom?: string;
    source?: 'sheet' | 'ttime';
  };
  candidates?: UserEntryCandidate[];
  message?: string;
  error?: string;
}

export interface TtimeTeacherEntry {
  name: string;
  subject: string;
  homeroom: string;
}

export interface PublicStaffEntry {
  userId: string;
  name: string;
  role: 'TEACHER' | 'ADMIN';
  target: string;
  department?: string;
  subject?: string;
  homeroom?: string;
  source?: 'sheet' | 'ttime';
  hasPin?: boolean;
}

export interface PublicStaffListResponse {
  ok: boolean;
  serverTime?: string;
  version?: string;
  publicStaffList?: PublicStaffEntry[];
  error?: string;
}

export interface BoardSyncResponse {
  ok: boolean;
  serverTime?: string;
  version?: string;
  deviceId?: string;
  roomChanged?: boolean;
  assignedRoomId?: string;
  assignedRoomName?: string;
  roomInfo?: RoomInfo;
  notices?: Notice[];
  ackedNoticeIds?: string[];
  systemSettings?: SystemSettings;
  error?: string;
}

export type PinResetStatus = 'PENDING' | 'DONE' | 'REJECTED';

export interface PinResetRequest {
  id: string;
  userId: string;
  name: string;
  role: UserRole;
  targetLabel: string;
  status: PinResetStatus;
  requestedAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface AdminSyncResponse {
  ok: boolean;
  authRequired?: boolean;
  serverTime?: string;
  version?: string;
  currentUser?: AuthUser;
  boards?: BoardDevice[];
  devices?: RegisteredDevice[];
  notices?: Notice[];
  ackLogs?: AckLog[];
  auditLogs?: AuditLog[];
  users?: AuthUser[];
  pinResetRequests?: PinResetRequest[];
  lockedPinCount?: number;
  systemSettings?: SystemSettings;
  error?: string;
}

export interface AuditLogsResponse {
  ok: boolean;
  authRequired?: boolean;
  serverTime?: string;
  version?: string;
  auditLogs?: AuditLog[];
  error?: string;
}

export interface UsersResponse {
  ok: boolean;
  authRequired?: boolean;
  serverTime?: string;
  version?: string;
  users?: AuthUser[];
  error?: string;
}

export interface ParsedBoardInput {
  roomCode: string;
  roomName: string;
  ip: string;
}

export interface PendingAckItem {
  roomCode: string;
  noticeId: string;
  queuedAt: string;
}
