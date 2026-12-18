// Dựng ảnh nền chuẩn Full HD 1920x1080 RGB JPEG cho gói Pexip IVR Theme (background.jpg),
// kết hợp Hình nền tùy chỉnh, Màu nhấn chủ đạo, Logo và Tên đơn vị ở góc an toàn (tránh vùng video trung tâm).
import { safeTrim } from '@/utils/formatters';

export interface PexipThemeCanvasInput {
    orgName: string;
    appName: string;
    subtitle?: string;
    accentColor: string;
    logoSrc?: string;
    backgroundSrc?: string;
}

const THEME_WIDTH = 1920;
const THEME_HEIGHT = 1080;

function loadImage(src: string): Promise<HTMLImageElement | null> {
    if (!src) return Promise.resolve(null);
    return new Promise((resolve) => {
        const img = new Image();
        if (!src.startsWith('data:')) {
            img.crossOrigin = 'anonymous';
        }
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
    });
}

function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
    const iw = img.naturalWidth || img.width || w;
    const ih = img.naturalHeight || img.height || h;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (w - dw) / 2;
    const dy = (h - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
}

export async function renderPexipThemeBackgroundJpeg(input: PexipThemeCanvasInput): Promise<string> {
    const canvas = document.createElement('canvas');
    canvas.width = THEME_WIDTH;
    canvas.height = THEME_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('Trình duyệt không hỗ trợ HTML5 Canvas 2D');
    }

    const accent = /^#[0-9a-fA-F]{6}$/.test(input.accentColor) ? input.accentColor : '#38BDF8';
    const [bgImg, logoImg] = await Promise.all([
        loadImage(input.backgroundSrc ?? ''),
        loadImage(input.logoSrc ?? ''),
    ]);

    // 1. Nền 1920x1080 (RGB không trong suốt)
    const baseGrad = ctx.createLinearGradient(0, 0, THEME_WIDTH, THEME_HEIGHT);
    baseGrad.addColorStop(0, '#070d19');
    baseGrad.addColorStop(0.55, '#0f172a');
    baseGrad.addColorStop(1, '#09101d');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, THEME_WIDTH, THEME_HEIGHT);

    if (bgImg) {
        drawCoverImage(ctx, bgImg, THEME_WIDTH, THEME_HEIGHT);
        ctx.fillStyle = 'rgba(6, 11, 22, 0.36)';
        ctx.fillRect(0, 0, THEME_WIDTH, THEME_HEIGHT);
    } else {
        const glow = ctx.createRadialGradient(260, 140, 40, 260, 140, 920);
        glow.addColorStop(0, `${accent}38`);
        glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, THEME_WIDTH, THEME_HEIGHT);
    }

    // 2. Viền màu thương hiệu phía trên cùng
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, THEME_WIDTH, 6);

    // 3. Khối nhận diện góc trên-trái (tránh vùng trộn ô video ở giữa màn hình của Pexip)
    const startX = 48;
    const startY = 38;
    let textX = startX;

    if (logoImg) {
        const boxSize = 58;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(startX, startY, boxSize, boxSize);
        ctx.strokeStyle = `${accent}88`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(startX, startY, boxSize, boxSize);

        const lw = logoImg.naturalWidth || logoImg.width || boxSize;
        const lh = logoImg.naturalHeight || logoImg.height || boxSize;
        const inner = boxSize - 12;
        const scale = Math.min(inner / lw, inner / lh);
        const dw = lw * scale;
        const dh = lh * scale;
        ctx.drawImage(
            logoImg,
            startX + (boxSize - dw) / 2,
            startY + (boxSize - dh) / 2,
            dw,
            dh
        );
        textX = startX + boxSize + 16;
    }

    const primaryTitle = safeTrim(input.orgName || input.appName || 'Hệ thống Hội nghị Truyền hình');
    const secondaryLine = safeTrim(input.orgName && input.appName ? input.appName : input.subtitle || '');

    ctx.textBaseline = 'top';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 24px "Segoe UI", Inter, Arial, sans-serif';
    ctx.fillText(primaryTitle.slice(0, 68), textX, startY + 5);

    if (secondaryLine) {
        ctx.fillStyle = accent;
        ctx.font = '600 16px "Segoe UI", Inter, Arial, sans-serif';
        ctx.fillText(secondaryLine.slice(0, 84), textX, startY + 35);
    }

    return canvas.toDataURL('image/jpeg', 0.9);
}
