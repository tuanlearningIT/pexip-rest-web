import type { PexipMeetingEvent } from '@/types/pexipCalendar';
import { DEFAULT_CALENDAR_SETTINGS } from '@/services/pexipSchedulerApi';

export const HOLIDAY_CALENDAR_ID = 'cal-vn-holidays';
export const HOLIDAY_CALENDAR_COLOR = '#16a34a';

interface FixedHolidayDef {
    month: number; // 1-12
    day: number;
    title: string;
    description: string;
}

const FIXED_VN_HOLIDAYS: ReadonlyArray<FixedHolidayDef> = [
    { month: 1, day: 1, title: 'Tết Dương lịch', description: 'Nghỉ lễ Tết Dương lịch' },
    { month: 2, day: 3, title: 'Ngày Thành lập Đảng', description: 'Kỷ niệm Ngày Thành lập Đảng Cộng sản Việt Nam' },
    { month: 3, day: 8, title: 'Quốc tế Phụ nữ', description: 'Ngày Quốc tế Phụ nữ 8/3' },
    { month: 4, day: 30, title: 'Ngày Giải phóng miền Nam', description: 'Ngày Giải phóng miền Nam, thống nhất đất nước' },
    { month: 5, day: 1, title: 'Ngày Quốc tế Lao động', description: 'Ngày Quốc tế Lao động 1/5' },
    { month: 7, day: 27, title: 'Ngày Thương binh - Liệt sĩ', description: 'Kỷ niệm Ngày Thương binh - Liệt sĩ 27/7' },
    { month: 9, day: 2, title: 'Quốc khánh', description: 'Ngày Quốc khánh nước CHXHCN Việt Nam' },
    { month: 10, day: 20, title: 'Ngày Phụ nữ Việt Nam', description: 'Kỷ niệm Ngày Phụ nữ Việt Nam 20/10' },
    { month: 11, day: 20, title: 'Ngày Nhà giáo Việt Nam', description: 'Ngày Nhà giáo Việt Nam 20/11' },
    { month: 11, day: 24, title: 'Ngày Văn hóa Việt Nam', description: 'Ngày Văn hóa Việt Nam 24/11' },
    { month: 12, day: 24, title: 'Đêm Giáng sinh', description: 'Lễ Giáng sinh (Noel)' },
    { month: 12, day: 25, title: 'Giáng sinh / Noel', description: 'Lễ Giáng sinh' },
    { month: 12, day: 31, title: 'Đêm giao thừa', description: 'Ngày cuối năm Dương lịch' },
];

// Lunar & compensatory holidays mapped to solar dates for 2025-2028
const LUNAR_SOLAR_HOLIDAYS: ReadonlyArray<{ year: number; month: number; day: number; title: string; description: string }> = [
    // 2025
    { year: 2025, month: 1, day: 28, title: 'Tết Đêm giao thừa', description: '29 Tết Ất Tỵ' },
    { year: 2025, month: 1, day: 29, title: 'Tết Nguyên Đán', description: 'Mùng 1 Tết Ất Tỵ' },
    { year: 2025, month: 1, day: 30, title: 'Tết Nguyên Đán', description: 'Mùng 2 Tết Ất Tỵ' },
    { year: 2025, month: 1, day: 31, title: 'Tết Nguyên Đán', description: 'Mùng 3 Tết Ất Tỵ' },
    { year: 2025, month: 4, day: 7, title: 'Giỗ Tổ Hùng Vương', description: 'Mùng 10 tháng 3 Âm lịch' },
    // 2026
    { year: 2026, month: 2, day: 16, title: 'Tết Đêm giao thừa', description: '29 Tết Bính Ngọ' },
    { year: 2026, month: 2, day: 17, title: 'Tết Nguyên Đán', description: 'Mùng 1 Tết Bính Ngọ' },
    { year: 2026, month: 2, day: 18, title: 'Tết Nguyên Đán', description: 'Mùng 2 Tết Bính Ngọ' },
    { year: 2026, month: 2, day: 19, title: 'Tết Nguyên Đán', description: 'Mùng 3 Tết Bính Ngọ' },
    { year: 2026, month: 4, day: 26, title: 'Giỗ Tổ Hùng Vương', description: 'Mùng 10 tháng 3 Âm lịch' },
    // 2027
    { year: 2027, month: 2, day: 4, title: 'Tết', description: 'Nghỉ Tết Nguyên Đán Đinh Mùi' },
    { year: 2027, month: 2, day: 5, title: 'Tết Đêm giao thừa', description: '30 Tết Đinh Mùi' },
    { year: 2027, month: 2, day: 6, title: 'Tết Nguyên Đán', description: 'Mùng 1 Tết Đinh Mùi' },
    { year: 2027, month: 2, day: 7, title: 'Tết Nguyên Đán', description: 'Mùng 2 Tết Đinh Mùi' },
    { year: 2027, month: 2, day: 8, title: 'Tết Nguyên Đán', description: 'Mùng 3 Tết Đinh Mùi' },
    { year: 2027, month: 2, day: 9, title: 'Tết Nguyên Đán', description: 'Mùng 4 Tết Đinh Mùi' },
    { year: 2027, month: 2, day: 10, title: 'Tết Nguyên Đán', description: 'Mùng 5 Tết Đinh Mùi' },
    { year: 2027, month: 4, day: 16, title: 'Giỗ Tổ Hùng Vương', description: 'Mùng 10 tháng 3 Âm lịch' },
    { year: 2027, month: 5, day: 3, title: 'Ngày nghỉ Ngày Quốc tế Lao động', description: 'Nghỉ bù 1/5' },
    // 2028
    { year: 2028, month: 1, day: 3, title: 'Ngày nghỉ Tết Dương lịch', description: 'Nghỉ bù 1/1' },
    { year: 2028, month: 1, day: 25, title: 'Tết Đêm giao thừa', description: '30 Tết Mậu Thân' },
    { year: 2028, month: 1, day: 26, title: 'Tết Nguyên Đán', description: 'Mùng 1 Tết Mậu Thân' },
    { year: 2028, month: 1, day: 27, title: 'Tết Nguyên Đán', description: 'Mùng 2 Tết Mậu Thân' },
    { year: 2028, month: 1, day: 28, title: 'Tết Nguyên Đán', description: 'Mùng 3 Tết Mậu Thân' },
    { year: 2028, month: 1, day: 29, title: 'Tết Nguyên Đán', description: 'Mùng 4 Tết Mậu Thân' },
    { year: 2028, month: 1, day: 30, title: 'Tết Nguyên Đán', description: 'Mùng 5 Tết Mậu Thân' },
    { year: 2028, month: 4, day: 4, title: 'Giỗ Tổ Hùng Vương', description: 'Mùng 10 tháng 3 Âm lịch' },
    { year: 2028, month: 5, day: 1, title: 'Ngày nghỉ Ngày Giải phóng', description: 'Nghỉ bù 30/4' },
    { year: 2028, month: 5, day: 2, title: 'Ngày nghỉ Ngày Quốc tế Lao động', description: 'Nghỉ bù 1/5' },
];

export function isHolidayEvent(ev: Pick<PexipMeetingEvent, 'id' | 'vmrId'>): boolean {
    return ev.vmrId === HOLIDAY_CALENDAR_ID || ev.id.startsWith('holiday-');
}

export function buildVietnamHolidaysInRange(
    rangeStartMs: number,
    rangeEndMs: number
): PexipMeetingEvent[] {
    const startYear = new Date(rangeStartMs).getFullYear();
    const endYear = new Date(rangeEndMs).getFullYear();
    const results: PexipMeetingEvent[] = [];

    const pushHoliday = (year: number, month: number, day: number, title: string, description: string, suffix = '') => {
        const start = new Date(year, month - 1, day, 0, 0, 0, 0).getTime();
        const end = new Date(year, month - 1, day, 23, 59, 59, 999).getTime();
        if (end < rangeStartMs || start > rangeEndMs) return;

        results.push({
            id: `holiday-${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}${suffix}`,
            title,
            description,
            startAt: start,
            endAt: end,
            allDay: true,
            timezone: DEFAULT_CALENDAR_SETTINGS.timezone,
            vmrMode: 'static',
            vmrId: HOLIDAY_CALENDAR_ID,
            vmrAlias: 'holiday',
            vmrName: 'Ngày lễ ở Việt Nam',
            endpointIds: [],
            host: 'Lịch Quốc gia',
            participants: [],
            color: HOLIDAY_CALENDAR_COLOR,
            status: 'scheduled',
            liveParticipantCount: 0,
            lifecycle: {
                autoOpenBeforeMinutes: 0,
                autoCloseAfterMinutes: 0,
                keepOpenWhileActive: false,
                lobbyEnabled: false,
            },
            vmrConfig: {
                hostPin: '',
                guestPin: '',
                defaultLayout: '1:7',
                systemLocation: 'HA_NOI',
                maxBandwidthKbps: 2048,
                autoDialoutTargets: [],
            },
            recurrence: { frequency: 'none', interval: 1 },
        });
    };

    for (let y = startYear; y <= endYear; y += 1) {
        for (const h of FIXED_VN_HOLIDAYS) {
            pushHoliday(y, h.month, h.day, h.title, h.description);
        }
        for (const l of LUNAR_SOLAR_HOLIDAYS) {
            if (l.year === y) {
                pushHoliday(y, l.month, l.day, l.title, l.description, '-lunar');
            }
        }
    }

    return results;
}
