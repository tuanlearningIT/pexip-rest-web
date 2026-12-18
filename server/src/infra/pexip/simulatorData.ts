// Bộ sinh dữ liệu giả lập chuẩn xác cho cụm Pexip Infinity quy mô hàng trăm điểm cầu
// (258 thiết bị danh bạ, 195 điểm cầu đang kết nối, 24 điểm cầu ngắt kết nối chờ gọi lại,
//  3 điểm cầu giơ tay xin phát biểu, bố cục 1:7 mặc định cùng đầy đủ SVG bố cục).

import type { OpsParticipant, Protocol, Role } from '../../../../shared/cluster.ts';
import type {
  PexConferenceConfig,
  PexDevice,
  PexMediaStream,
  PexRegistration,
  PexWorker,
} from '../../domain/pexipMapping.ts';

export const SIMULATOR_NODE_IP = '10.250.0.10';
export const SIMULATOR_NODE_IP_SECONDARY = '10.250.0.11';
export const SIMULATOR_MGMT_HOST = '10.250.0.1';
export const SIMULATOR_PRIMARY_CONF_ID = 'sim-conf-1000';
export const SIMULATOR_PRIMARY_CONF_NAME = 'Giao ban Tổng công ty';
export const SIMULATOR_PRIMARY_CONF_ALIAS = '1000';
export const SIMULATOR_STANDBY_CONF_NAME = 'Phòng họp Dự phòng (Tạm)';
export const SIMULATOR_STANDBY_CONF_ALIAS = '1001';
export const SIMULATOR_HOST_PIN = '123456';

export interface SimParticipantRecord {
  uuid: string;
  conferenceId: string;
  conferenceName: string;
  displayName: string;
  alias: string;
  protocol: 'sip' | 'h323' | 'webrtc' | 'api';
  role: Role;
  direction: 'in' | 'out';
  serviceType: 'conference' | 'waiting_room' | 'connecting';
  isMuted: boolean;
  isVideoMuted: boolean;
  isPresenting: boolean;
  isStreaming: boolean;
  connectTimeMs: number;
  startTimeSec: number;
  buzzTimeSec: number;
  spotlightOrder: number;
  vad: number;
  rxBitrateKbps: number;
  txBitrateKbps: number;
  packetLossPct: number;
  jitterMs: number;
  resolution: string;
  rxResolution: string;
  videoCodec: string;
  audioCodec: string;
  callQuality: '1_good' | '2_ok' | '3_bad' | '4_terrible';
  vendor: string;
  mediaNodeIp: string;
  remoteAddress: string;
  overlayText: string;
  callTag?: string;
}

export interface SimConferenceRecord {
  id: string;
  configId: number;
  name: string;
  alias: string;
  aliases: string[];
  description: string;
  serviceType: 'conference' | 'lecture';
  pin: string;
  guestPin: string;
  hostView: string;
  layout: string;
  isActive: boolean;
  isLocked: boolean;
  guestsMuted: boolean;
  guestsCanPresent: boolean;
  startTimeMs: number;
  bannerText: string;
  pinnedSlots: Record<number, string>; // 0-based slot index -> participant uuid
  tag: string;
}

export interface SimSeedBundle {
  workers: PexWorker[];
  conferences: SimConferenceRecord[];
  participants: SimParticipantRecord[];
  keptParticipants: OpsParticipant[];
  devices: PexDevice[];
  registrations: PexRegistration[];
  licensePortTotal: number;
  licenseAudioTotal: number;
}

const FEATURED_STAGE_ENDPOINTS: ReadonlyArray<{
  name: string;
  alias: string;
  protocol: 'sip' | 'h323' | 'webrtc';
  role: Role;
  muted: boolean;
  buzzRank?: number;
  spotlight?: boolean;
  pinnedSlot?: number;
  bitrateTx: number;
  bitrateRx: number;
  durationSec: number;
}> = [
  {
    name: 'Phòng Ban Giám đốc',
    alias: '102',
    protocol: 'sip',
    role: 'chair',
    muted: false,
    spotlight: true,
    pinnedSlot: 0,
    bitrateTx: 1850,
    bitrateRx: 1520,
    durationSec: 3913,
  },
  {
    name: 'Phòng họp Tầng 12',
    alias: '101',
    protocol: 'h323',
    role: 'guest',
    muted: false,
    pinnedSlot: 1,
    bitrateTx: 1820,
    bitrateRx: 1500,
    durationSec: 3913,
  },
  {
    name: 'Hội trường A',
    alias: '103',
    protocol: 'h323',
    role: 'guest',
    muted: true,
    bitrateTx: 1800,
    bitrateRx: 1480,
    durationSec: 3913,
  },
  {
    name: 'CN Hải Phòng',
    alias: '201',
    protocol: 'h323',
    role: 'guest',
    muted: true,
    buzzRank: 1,
    bitrateTx: 1810,
    bitrateRx: 1490,
    durationSec: 3913,
  },
  {
    name: 'CN Quảng Ninh',
    alias: '2002',
    protocol: 'sip',
    role: 'guest',
    muted: true,
    bitrateTx: 1720,
    bitrateRx: 1510,
    durationSec: 9433,
  },
  {
    name: 'CN Bắc Ninh',
    alias: '2003',
    protocol: 'h323',
    role: 'guest',
    muted: true,
    bitrateTx: 1240,
    bitrateRx: 1020,
    durationSec: 11653,
  },
  {
    name: 'CN Thái Nguyên',
    alias: '2004',
    protocol: 'sip',
    role: 'guest',
    muted: true,
    bitrateTx: 1740,
    bitrateRx: 1500,
    durationSec: 13873,
  },
  {
    name: 'CN Hải Dương',
    alias: '2005',
    protocol: 'h323',
    role: 'guest',
    muted: true,
    buzzRank: 2,
    bitrateTx: 2100,
    bitrateRx: 1820,
    durationSec: 16093,
  },
];

const PROVINCE_BRANCHES: readonly string[] = [
  'CN Nam Định',
  'CN Ninh Bình',
  'CN Lào Cai',
  'CN Yên Bái',
  'CN Phú Thọ',
  'CN Vĩnh Phúc',
  'CN Hưng Yên',
  'CN Thái Bình',
  'CN Hà Nam',
  'CN Lạng Sơn',
  'CN Cao Bằng',
  'CN Tuyên Quang',
  'CN Điện Biên',
  'CN Hòa Bình',
  'CN Bắc Giang',
  'CN Bắc Kạn',
  'CN Hà Giang',
  'CN Sơn La',
  'CN Lai Châu',
  'CN Thanh Hóa',
  'CN Nghệ An',
  'CN Hà Tĩnh',
  'CN Quảng Bình',
  'CN Quảng Trị',
  'CN Thừa Thiên Huế',
  'CN Đà Nẵng',
  'CN Quảng Nam',
  'CN Quảng Ngãi',
  'CN Bình Định',
  'CN Phú Yên',
  'CN Khánh Hòa',
  'CN Ninh Thuận',
  'CN Bình Thuận',
  'CN Kon Tum',
  'CN Gia Lai',
  'CN Đắk Lắk',
  'CN Đắk Nông',
  'CN Lâm Đồng',
  'CN Bình Phước',
  'CN Tây Ninh',
  'CN Bình Dương',
  'CN Đồng Nai',
  'CN Bà Rịa - Vũng Tàu',
  'CN TP. Hồ Chí Minh',
  'CN Long An',
  'CN Tiền Giang',
  'CN Bến Tre',
  'CN Trà Vinh',
  'CN Vĩnh Long',
  'CN Đồng Tháp',
  'CN An Giang',
  'CN Kiên Giang',
  'CN Cần Thơ',
  'CN Hậu Giang',
  'CN Sóc Trăng',
  'CN Bạc Liêu',
  'CN Cà Mau',
  'CN Hà Nội',
];

const DEPARTMENT_UNITS: readonly string[] = [
  'Ban An toàn Thông tin',
  'Ban Chuyển đổi số',
  'Ban Kiểm soát Nội bộ',
  'Ban Kế hoạch Tổng hợp',
  'Ban Tài chính Kế toán',
  'Ban Tổ chức Nhân sự',
  'Ban Pháp chế',
  'Ban Đầu tư Xây dựng',
  'Ban Kỹ thuật Công nghệ',
  'Ban Kinh doanh Tiếp thị',
  'Ban Chăm sóc Khách hàng',
  'Ban Hành chính Quản trị',
  'Ban Quản lý Rủi ro',
  'Ban Hợp tác Quốc tế',
  'Ban Truyền thông Thương hiệu',
  'Ban Mua sắm Đấu thầu',
  'Trung tâm Điều hành Mạng',
  'Trung tâm Dữ liệu Miền Bắc',
  'Trung tâm Dữ liệu Miền Nam',
  'Trung tâm Dữ liệu Miền Trung',
  'Trung tâm Hạ tầng Viễn thông',
  'Trung tâm Phần mềm Doanh nghiệp',
  'Trung tâm An ninh Mạng',
  'Trung tâm Điện toán Đám mây',
  'Trung tâm Giải pháp IoT',
  'Trung tâm Thanh toán Số',
  'Trung tâm Hỗ trợ Kỹ thuật 24/7',
  'Trung tâm Đào tạo Nghiệp vụ',
  'Trung tâm Nghiên cứu Phát triển',
  'Trung tâm Chuyển mạch Quốc gia',
  'Khối Khách hàng Doanh nghiệp',
  'Khối Khách hàng Chính phủ',
  'Khối Khách hàng Cá nhân',
  'Khối Vận hành Khai thác',
  'Khối Kinh doanh Vùng 1',
  'Khối Kinh doanh Vùng 2',
  'Khối Kinh doanh Vùng 3',
  'Văn phòng Hội đồng Thành viên',
  'Văn phòng Tổng Giám đốc',
  'Văn phòng Đại diện Miền Trung',
  'Văn phòng Đại diện Miền Nam',
  'Phòng R&D Thiết bị',
  'Phòng Quản lý Chất lượng',
];

const IDLE_DIRECTORY_EXTRAS: ReadonlyArray<{
  name: string;
  alias: string;
  protocol: 'sip' | 'h323' | 'webrtc';
  registered: boolean;
}> = [
  { name: 'Đỗ Ngọc Anh', alias: '301', protocol: 'sip', registered: true },
  { name: 'Bùi Thanh Tâm', alias: '302', protocol: 'sip', registered: true },
  { name: 'Phòng họp Kỹ thuật', alias: '303', protocol: 'h323', registered: true },
  { name: 'Nguyễn Minh Quân', alias: '304', protocol: 'webrtc', registered: true },
  { name: 'Trần Thu Hà', alias: '305', protocol: 'sip', registered: true },
  { name: 'Lê Hoàng Nam', alias: '306', protocol: 'sip', registered: true },
  { name: 'Phạm Quốc Bảo', alias: '307', protocol: 'h323', registered: true },
  { name: 'Vũ Thị Mai Lan', alias: '308', protocol: 'webrtc', registered: true },
  { name: 'Hoàng Đức Anh', alias: '309', protocol: 'sip', registered: true },
  { name: 'Đặng Phương Thảo', alias: '310', protocol: 'sip', registered: false },
  { name: 'Phòng họp Tầng 5', alias: '311', protocol: 'h323', registered: true },
  { name: 'Phòng họp Tầng 8', alias: '312', protocol: 'h323', registered: true },
  { name: 'Phòng họp Tầng 10', alias: '313', protocol: 'sip', registered: true },
  { name: 'Phòng họp Tầng 15', alias: '314', protocol: 'sip', registered: true },
  { name: 'Hội trường B', alias: '315', protocol: 'h323', registered: true },
  { name: 'Hội trường C', alias: '316', protocol: 'h323', registered: false },
  { name: 'Phòng Họp Trực Tuyến 01', alias: '317', protocol: 'sip', registered: true },
  { name: 'Phòng Họp Trực Tuyến 02', alias: '318', protocol: 'sip', registered: true },
  { name: 'Phòng Họp Trực Tuyến 03', alias: '319', protocol: 'h323', registered: true },
  { name: 'Phòng Họp Trực Tuyến 04', alias: '320', protocol: 'sip', registered: false },
  { name: 'Phòng Điều hành NOC-01', alias: '321', protocol: 'sip', registered: true },
  { name: 'Phòng Điều hành NOC-02', alias: '322', protocol: 'sip', registered: true },
  { name: 'Phòng An ninh SOC-01', alias: '323', protocol: 'sip', registered: true },
  { name: 'Phòng Đào tạo 01', alias: '324', protocol: 'h323', registered: true },
  { name: 'Phòng Đào tạo 02', alias: '325', protocol: 'h323', registered: false },
  { name: 'Cầu truyền hình Dự phòng 01', alias: '326', protocol: 'sip', registered: true },
  { name: 'Cầu truyền hình Dự phòng 02', alias: '327', protocol: 'h323', registered: true },
  { name: 'Cầu truyền hình Di động 01', alias: '328', protocol: 'webrtc', registered: true },
  { name: 'Cầu truyền hình Di động 02', alias: '329', protocol: 'webrtc', registered: false },
  { name: 'Văn phòng Khu vực Tây Nguyên', alias: '330', protocol: 'sip', registered: true },
  { name: 'Văn phòng Khu vực ĐBSCL', alias: '331', protocol: 'sip', registered: true },
  { name: 'Văn phòng Khu vực Đông Nam Bộ', alias: '332', protocol: 'h323', registered: true },
  { name: 'Văn phòng Khu vực Duyên Hải', alias: '333', protocol: 'sip', registered: false },
  { name: 'Trạm Vệ tinh Mặt đất 01', alias: '334', protocol: 'sip', registered: true },
  { name: 'Trạm Vệ tinh Mặt đất 02', alias: '335', protocol: 'sip', registered: true },
  { name: 'Phòng Tiếp khách Quốc tế', alias: '336', protocol: 'h323', registered: true },
  { name: 'Phòng Giao ban Chuyên môn', alias: '337', protocol: 'sip', registered: true },
  { name: 'Phòng Báo chí Truyền thông', alias: '338', protocol: 'webrtc', registered: false },
  { name: 'Cổng Kết nối Đối tác', alias: '339', protocol: 'sip', registered: true },
];

const DISCONNECT_REASONS = [
  'Mất kết nối mạng',
  'Không trả lời',
  'Hết thời gian chờ SIP',
  'Rời cuộc họp',
] as const;

const VENDORS: Record<'sip' | 'h323' | 'webrtc', readonly string[]> = {
  sip: ['Cisco Room Kit Pro', 'Poly Studio X70', 'Yealink MeetingEye 800', 'Pexip Infinity SIP'],
  h323: ['Cisco TelePresence SX80', 'Polycom Group 700', 'Huawei IdeaHub Pro', 'Aver EVC950'],
  webrtc: ['Chrome WebRTC 132', 'Pexip Web App v36', 'Edge WebRTC 132'],
};

function makeSimUuid(index: number): string {
  const hex = index.toString(16).padStart(12, '0');
  return `51a00000-0000-4000-8000-${hex}`;
}

function makeRemoteIp(index: number): string {
  const octet3 = 20 + Math.floor(index / 200);
  const octet4 = 10 + (index % 200);
  return `10.120.${octet3}.${octet4}`;
}

function makeProtocolByIndex(index: number): 'sip' | 'h323' | 'webrtc' {
  const m = index % 7;
  if (m === 0 || m === 2 || m === 5) return 'sip';
  if (m === 1 || m === 3 || m === 6) return 'h323';
  return 'webrtc';
}

export function buildSimulatorSeed(nowMs = Date.now()): SimSeedBundle {
  const nowSec = Math.floor(nowMs / 1000);
  const primaryStartMs = nowMs - 3913 * 1000;

  const workers: PexWorker[] = [
    {
      id: 1,
      name: 'Pexip MCU-01 (mô phỏng)',
      system_location: 'HA NOI',
      node_type: 'transcoding',
      maintenance_mode: false,
      media_load: 38,
      primary_ip: SIMULATOR_NODE_IP,
      address: SIMULATOR_NODE_IP,
    },
    {
      id: 2,
      name: 'Pexip MCU-02 (mô phỏng)',
      system_location: 'TP HCM',
      node_type: 'transcoding',
      maintenance_mode: false,
      media_load: 29,
      primary_ip: SIMULATOR_NODE_IP_SECONDARY,
      address: SIMULATOR_NODE_IP_SECONDARY,
    },
  ];

  const participants: SimParticipantRecord[] = [];
  const keptParticipants: OpsParticipant[] = [];
  const devices: PexDevice[] = [];
  const registrations: PexRegistration[] = [];

  let deviceIdCounter = 1;
  let uuidCounter = 1;

  const addDirectoryDevice = (
    name: string,
    alias: string,
    protocol: 'sip' | 'h323' | 'webrtc',
    registered: boolean,
    remoteAddress: string,
    nodeIp: string,
  ) => {
    devices.push({
      id: deviceIdCounter++,
      alias,
      description: name,
      username: alias,
      enable_sip: protocol === 'sip' || protocol === 'webrtc',
      enable_h323: protocol === 'h323',
      enable_infinity_connect_non_sso: protocol === 'webrtc',
      tag: 'sim',
    });
    if (registered) {
      registrations.push({
        alias,
        protocol,
        remote_address: remoteAddress,
        node: nodeIp,
        username: name,
      });
    }
  };

  // 1) 8 điểm cầu trên Sân khấu (Layout 1:7 -> #1..#8)
  for (let i = 0; i < FEATURED_STAGE_ENDPOINTS.length; i += 1) {
    const spec = FEATURED_STAGE_ENDPOINTS[i];
    const uuid = makeSimUuid(uuidCounter++);
    const nodeIp = i % 2 === 0 ? SIMULATOR_NODE_IP : SIMULATOR_NODE_IP_SECONDARY;
    const remoteAddress = makeRemoteIp(i + 1);
    const connectTimeMs = nowMs - spec.durationSec * 1000;
    const vendorList = VENDORS[spec.protocol];

    participants.push({
      uuid,
      conferenceId: SIMULATOR_PRIMARY_CONF_ID,
      conferenceName: SIMULATOR_PRIMARY_CONF_NAME,
      displayName: spec.name,
      alias: spec.alias,
      protocol: spec.protocol,
      role: spec.role,
      direction: 'in',
      serviceType: 'conference',
      isMuted: spec.muted,
      isVideoMuted: false,
      isPresenting: false,
      isStreaming: false,
      connectTimeMs,
      startTimeSec: Math.floor(connectTimeMs / 1000),
      buzzTimeSec: spec.buzzRank ? nowSec - (180 - spec.buzzRank * 35) : 0,
      spotlightOrder: spec.spotlight ? 1 : 0,
      vad: i === 0 ? 100 : 0,
      rxBitrateKbps: spec.bitrateRx,
      txBitrateKbps: spec.bitrateTx,
      packetLossPct: 0,
      jitterMs: 1 + (i % 3),
      resolution: spec.bitrateTx >= 1600 ? '1920x1080' : '1280x720',
      rxResolution: spec.bitrateRx >= 1400 ? '1280x720' : '960x540',
      videoCodec: 'H264High',
      audioCodec: 'Opus',
      callQuality: '1_good',
      vendor: vendorList[i % vendorList.length],
      mediaNodeIp: nodeIp,
      remoteAddress,
      overlayText: spec.name,
    });

    addDirectoryDevice(spec.name, spec.alias, spec.protocol, true, remoteAddress, nodeIp);
  }

  // 2) 187 điểm cầu đang kết nối ngoài sân khấu (tổng kết nối = 195)
  //    Gồm 58 chi nhánh tỉnh/thành + 129 đơn vị/phòng ban trực thuộc
  const offStageDescriptors: Array<{ name: string; alias: string; buzz?: boolean }> = [];
  let extNum = 2006;

  for (const branch of PROVINCE_BRANCHES) {
    offStageDescriptors.push({
      name: branch,
      alias: String(extNum++),
      buzz: branch === 'CN Điện Biên',
    });
  }

  const subRoomSuffixes = ['', ' · Hội trường chính', ' · Phòng họp A'] as const;
  outerDept: for (const dept of DEPARTMENT_UNITS) {
    for (const suffix of subRoomSuffixes) {
      if (offStageDescriptors.length >= 187) break outerDept;
      offStageDescriptors.push({
        name: `${dept}${suffix}`,
        alias: String(extNum++),
      });
    }
  }

  // Đảm bảo đúng tỷ lệ ~51 mở mic / ~144 tắt mic (2 điểm cầu featured đã mở mic -> cần thêm 49 mở mic trong 187 điểm cầu)
  for (let i = 0; i < offStageDescriptors.length; i += 1) {
    const desc = offStageDescriptors[i];
    const uuid = makeSimUuid(uuidCounter++);
    const protocol = makeProtocolByIndex(i + 8);
    const nodeIp = i % 2 === 0 ? SIMULATOR_NODE_IP : SIMULATOR_NODE_IP_SECONDARY;
    const remoteAddress = makeRemoteIp(i + 10);
    const isUnmuted = i < 49;
    const isDegradedBad = i >= 175 && i < 181; // 6 điểm cầu chất lượng kém để lọc "Kém"
    const isDegradedOk = i >= 169 && i < 175;  // 6 điểm cầu trung bình
    const isVideoMuted = i % 19 === 0;

    const packetLossPct = isDegradedBad
      ? Number((5.2 + (i % 6) * 1.1).toFixed(1))
      : isDegradedOk
        ? Number((1.6 + (i % 4) * 0.3).toFixed(1))
        : 0;
    const callQuality: SimParticipantRecord['callQuality'] = isDegradedBad
      ? packetLossPct >= 9 ? '4_terrible' : '3_bad'
      : isDegradedOk
        ? '2_ok'
        : '1_good';

    const txBitrateKbps = isDegradedBad
      ? 520 + (i % 4) * 90
      : protocol === 'webrtc'
        ? 1240 + (i % 3) * 160
        : 1680 + (i % 5) * 85;
    const rxBitrateKbps = Math.round(txBitrateKbps * 0.86);
    const durationSec = 1800 + ((i * 733) % 145000);
    const connectTimeMs = nowMs - durationSec * 1000;
    const vendorList = VENDORS[protocol];

    participants.push({
      uuid,
      conferenceId: SIMULATOR_PRIMARY_CONF_ID,
      conferenceName: SIMULATOR_PRIMARY_CONF_NAME,
      displayName: desc.name,
      alias: desc.alias,
      protocol,
      role: 'guest',
      direction: i % 4 === 0 ? 'out' : 'in',
      serviceType: 'conference',
      isMuted: !isUnmuted,
      isVideoMuted,
      isPresenting: false,
      isStreaming: false,
      connectTimeMs,
      startTimeSec: Math.floor(connectTimeMs / 1000),
      buzzTimeSec: desc.buzz ? nowSec - 65 : 0,
      spotlightOrder: 0,
      vad: 0,
      rxBitrateKbps,
      txBitrateKbps,
      packetLossPct,
      jitterMs: isDegradedBad ? 28 + (i % 15) : isDegradedOk ? 11 + (i % 6) : 1 + (i % 4),
      resolution: txBitrateKbps >= 1500 ? '1920x1080' : '1280x720',
      rxResolution: rxBitrateKbps >= 1300 ? '1280x720' : '960x540',
      videoCodec: 'H264High',
      audioCodec: 'Opus',
      callQuality,
      vendor: vendorList[i % vendorList.length],
      mediaNodeIp: nodeIp,
      remoteAddress,
      overlayText: desc.name,
    });

    addDirectoryDevice(desc.name, desc.alias, protocol, true, remoteAddress, nodeIp);
  }

  // 3) 24 điểm cầu đã ngắt kết nối (kept) để hiển thị "24 ngắt" và hỗ trợ Gọi lại (Reconnect)
  const offlineBranches = PROVINCE_BRANCHES.slice(0, 24);
  for (let i = 0; i < offlineBranches.length; i += 1) {
    const name = `${offlineBranches[i]} · Phòng họp B`;
    const alias = String(2401 + i);
    const protocol = makeProtocolByIndex(i + 2);
    const nodeIp = i % 2 === 0 ? SIMULATOR_NODE_IP : SIMULATOR_NODE_IP_SECONDARY;
    const nodeName = i % 2 === 0 ? workers[0].name : workers[1].name;
    const remoteAddress = makeRemoteIp(210 + i);
    const uuid = makeSimUuid(uuidCounter++);
    const endedAgoSec = 45 + i * 37;
    const failed = i % 3 === 0;

    keptParticipants.push({
      id: uuid,
      conferenceId: SIMULATOR_PRIMARY_CONF_ID,
      displayName: name,
      alias,
      protocol: protocol as Protocol,
      role: 'guest',
      state: failed ? 'failed' : 'disconnected',
      direction: 'out',
      audioMuted: true,
      videoMuted: false,
      presenting: false,
      isStreaming: false,
      connectTime: nowMs - (endedAgoSec + 1800) * 1000,
      endedAt: nowMs - endedAgoSec * 1000,
      failReason: DISCONNECT_REASONS[i % DISCONNECT_REASONS.length],
      rxBitrate: 0,
      txBitrate: 0,
      packetLoss: 0,
      vendor: VENDORS[protocol][0],
      node: nodeName,
      isControlSession: false,
    });

    // Vẫn có trong danh bạ (một số vẫn đăng ký SIP/H323 online để gọi lại thành công ngay)
    addDirectoryDevice(name, alias, protocol, i % 4 !== 0, remoteAddress, nodeIp);
  }

  // 4) 39 thiết bị danh bạ bổ sung đang chờ (tổng danh bạ = 8 + 187 + 24 + 39 = 258)
  for (let i = 0; i < IDLE_DIRECTORY_EXTRAS.length; i += 1) {
    const extra = IDLE_DIRECTORY_EXTRAS[i];
    const nodeIp = i % 2 === 0 ? SIMULATOR_NODE_IP : SIMULATOR_NODE_IP_SECONDARY;
    addDirectoryDevice(
      extra.name,
      extra.alias,
      extra.protocol,
      extra.registered,
      makeRemoteIp(240 + i),
      nodeIp,
    );
  }

  // Ghim sẵn ô #1 (Phòng Ban Giám đốc) và #2 (Phòng họp Tầng 12) giống ảnh mẫu
  const pinnedSlots: Record<number, string> = {
    0: participants[0].uuid,
    1: participants[1].uuid,
  };

  const conferences: SimConferenceRecord[] = [
    {
      id: SIMULATOR_PRIMARY_CONF_ID,
      configId: 100,
      name: SIMULATOR_PRIMARY_CONF_NAME,
      alias: SIMULATOR_PRIMARY_CONF_ALIAS,
      aliases: [SIMULATOR_PRIMARY_CONF_ALIAS, 'giaoban-tct'],
      description: 'Hội nghị giao ban trực tuyến toàn Tổng công ty (mô phỏng 195 điểm cầu)',
      serviceType: 'conference',
      pin: SIMULATOR_HOST_PIN,
      guestPin: '',
      hostView: 'one_main_seven_pips',
      layout: '1:7',
      isActive: true,
      isLocked: false,
      guestsMuted: false,
      guestsCanPresent: true,
      startTimeMs: primaryStartMs,
      bannerText: '',
      pinnedSlots,
      tag: 'sim-primary',
    },
    {
      id: 'sim-conf-1001',
      configId: 101,
      name: SIMULATOR_STANDBY_CONF_NAME,
      alias: SIMULATOR_STANDBY_CONF_ALIAS,
      aliases: [SIMULATOR_STANDBY_CONF_ALIAS, 'duphong-tam'],
      description: 'Phòng họp dự phòng sẵn sàng kích hoạt khi cần chuyển điểm cầu',
      serviceType: 'conference',
      pin: SIMULATOR_HOST_PIN,
      guestPin: '',
      hostView: 'one_main_seven_pips',
      layout: '1:7',
      isActive: false,
      isLocked: false,
      guestsMuted: false,
      guestsCanPresent: true,
      startTimeMs: nowMs,
      bannerText: '',
      pinnedSlots: {},
      tag: 'sim-standby',
    },
  ];

  return {
    workers,
    conferences,
    participants,
    keptParticipants,
    devices,
    registrations,
    licensePortTotal: 300,
    licenseAudioTotal: 100,
  };
}

export function buildMediaStreamsForParticipant(p: SimParticipantRecord): PexMediaStream[] {
  return [
    {
      participant: p.uuid,
      stream_type: 'video',
      tx_bitrate: p.txBitrateKbps,
      rx_bitrate: p.rxBitrateKbps,
      tx_packet_loss: p.packetLossPct,
      rx_packet_loss: p.packetLossPct,
      tx_jitter: p.jitterMs,
      rx_jitter: p.jitterMs,
      tx_codec: p.videoCodec,
      rx_codec: p.videoCodec,
      tx_resolution: p.resolution,
      rx_resolution: p.rxResolution,
    },
    {
      participant: p.uuid,
      stream_type: 'audio',
      tx_bitrate: 64,
      rx_bitrate: 64,
      tx_packet_loss: Number((p.packetLossPct * 0.5).toFixed(1)),
      rx_packet_loss: Number((p.packetLossPct * 0.5).toFixed(1)),
      tx_jitter: Math.max(1, Math.round(p.jitterMs * 0.6)),
      rx_jitter: Math.max(1, Math.round(p.jitterMs * 0.6)),
      tx_codec: p.audioCodec,
      rx_codec: p.audioCodec,
    },
  ];
}

export function toPexConferenceConfig(c: SimConferenceRecord): PexConferenceConfig {
  return {
    id: c.configId,
    name: c.name,
    description: c.description,
    service_type: c.serviceType,
    pin: c.pin,
    guest_pin: c.guestPin,
    allow_guests: true,
    host_view: c.hostView,
    guest_view: c.hostView,
    enable_chat: 'default',
    max_callrate_in: 4096,
    max_callrate_out: 4096,
    ivr_theme: null,
    tag: c.tag,
    aliases: c.aliases.map((alias) => ({ alias })),
  };
}

function makeGridSvg(cols: number, rows: number): string {
  const w = 1600 / cols;
  const h = 900 / rows;
  const rects: string[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      rects.push(
        `<rect x="${(c * w).toFixed(2)}" y="${(r * h).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" />`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">${rects.join('')}</svg>`;
}

function makeMainPlusBottomPipsSvg(mains: number, bottomCols: number, bottomRows: number): string {
  const rects: string[] = [];
  const bottomH = bottomRows * (900 / (bottomRows + 3));
  const mainH = 900 - bottomH;
  const mainW = 1600 / mains;
  for (let m = 0; m < mains; m += 1) {
    rects.push(`<rect x="${(m * mainW).toFixed(2)}" y="0" width="${mainW.toFixed(2)}" height="${mainH.toFixed(2)}" />`);
  }
  const pipW = 1600 / bottomCols;
  const pipH = bottomH / bottomRows;
  for (let r = 0; r < bottomRows; r += 1) {
    for (let c = 0; c < bottomCols; c += 1) {
      rects.push(
        `<rect x="${(c * pipW).toFixed(2)}" y="${(mainH + r * pipH).toFixed(2)}" width="${pipW.toFixed(2)}" height="${pipH.toFixed(2)}" />`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">${rects.join('')}</svg>`;
}

function makeOneMainSevenLShapeSvg(): string {
  // Bố cục 1+7 dạng chữ L chuẩn Vinteo: #1 chính (1200x675) + #2..#5 hàng dưới + #6..#8 cột phải từ dưới lên
  const rects = [
    `<rect x="0" y="0" width="1200" height="675" />`,
    `<rect x="0" y="675" width="400" height="225" />`,
    `<rect x="400" y="675" width="400" height="225" />`,
    `<rect x="800" y="675" width="400" height="225" />`,
    `<rect x="1200" y="675" width="400" height="225" />`,
    `<rect x="1200" y="450" width="400" height="225" />`,
    `<rect x="1200" y="225" width="400" height="225" />`,
    `<rect x="1200" y="0" width="400" height="225" />`,
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">${rects.join('')}</svg>`;
}

function makeOneMainAroundSvg(cols: number, rows: number, mainCols: number, mainRows: number, mainColStart: number, mainRowStart: number): string {
  const cw = 1600 / cols;
  const ch = 900 / rows;
  const rects: string[] = [
    `<rect x="${(mainColStart * cw).toFixed(2)}" y="${(mainRowStart * ch).toFixed(2)}" width="${(mainCols * cw).toFixed(2)}" height="${(mainRows * ch).toFixed(2)}" />`,
  ];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const inMain =
        c >= mainColStart &&
        c < mainColStart + mainCols &&
        r >= mainRowStart &&
        r < mainRowStart + mainRows;
      if (!inMain) {
        rects.push(`<rect x="${(c * cw).toFixed(2)}" y="${(r * ch).toFixed(2)}" width="${cw.toFixed(2)}" height="${ch.toFixed(2)}" />`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">${rects.join('')}</svg>`;
}

export const SIMULATOR_AVAILABLE_LAYOUTS: readonly string[] = [
  '1:7',
  '1:0',
  '1:1',
  '2x2',
  '3x3',
  '4x4',
  '5x5',
  '1:21',
  '2:21',
  '1:33',
  'one_main_nine_around',
  'one_main_twelve_around',
  'two_mains_eight_around',
  'ac',
];

export const SIMULATOR_LAYOUT_SVGS: Record<string, string> = {
  '1:7': makeOneMainSevenLShapeSvg(),
  '1:0': makeGridSvg(1, 1),
  '1:1': makeGridSvg(2, 1),
  '2x2': makeGridSvg(2, 2),
  '3x3': makeGridSvg(3, 3),
  '4x4': makeGridSvg(4, 4),
  '5x5': makeGridSvg(5, 5),
  '1:21': makeMainPlusBottomPipsSvg(1, 7, 3),
  '2:21': makeMainPlusBottomPipsSvg(2, 7, 3),
  '1:33': makeOneMainAroundSvg(7, 6, 3, 3, 2, 0),
  one_main_nine_around: makeOneMainAroundSvg(5, 3, 3, 2, 1, 0),
  one_main_twelve_around: makeOneMainAroundSvg(4, 4, 2, 2, 1, 0),
  two_mains_eight_around: makeMainPlusBottomPipsSvg(2, 4, 2),
  ac: makeOneMainSevenLShapeSvg(),
};

export const LAYOUT_SLOT_CAPACITY: Record<string, number> = {
  '1:7': 8,
  '1:0': 1,
  '1:1': 2,
  '2x2': 4,
  '3x3': 9,
  '4x4': 16,
  '5x5': 25,
  '1:21': 22,
  '2:21': 23,
  '1:33': 34,
  one_main_nine_around: 10,
  one_main_twelve_around: 13,
  two_mains_eight_around: 10,
  ac: 8,
};
