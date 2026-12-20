export interface CropGeometryParams {
    imageWidth: number;
    imageHeight: number;
    viewportSize: number;
    zoom: number;
    offsetX: number;
    offsetY: number;
    rotationDeg?: number;
}

export interface CropDrawResult {
    effectiveWidth: number;
    effectiveHeight: number;
    baseScale: number;
    drawScale: number;
    clampedOffsetX: number;
    clampedOffsetY: number;
    maxOffsetX: number;
    maxOffsetY: number;
}

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'bmp', 'gif']);
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MAX_DOCUMENT_IMAGE_DIMENSION = 1800;

export function normalizeRotationDeg(deg: number): number {
    const mod = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
    return mod;
}

/**
 * Computes exact draw dimensions and safe offset bounds so the cropped square
 * always stays 100% covered by the image with zero empty borders.
 */
export function computeSquareCropGeometry(params: CropGeometryParams): CropDrawResult {
    const imgW = Math.max(1, params.imageWidth);
    const imgH = Math.max(1, params.imageHeight);
    const viewport = Math.max(1, params.viewportSize);
    const zoom = Math.min(4, Math.max(1, Number.isFinite(params.zoom) ? params.zoom : 1));
    const rot = normalizeRotationDeg(params.rotationDeg ?? 0);
    const swapped = rot === 90 || rot === 270;

    const effectiveWidth = swapped ? imgH : imgW;
    const effectiveHeight = swapped ? imgW : imgH;

    const baseScale = Math.max(viewport / effectiveWidth, viewport / effectiveHeight);
    const drawScale = baseScale * zoom;

    const scaledWidth = effectiveWidth * drawScale;
    const scaledHeight = effectiveHeight * drawScale;
    const maxOffsetX = Math.max(0, (scaledWidth - viewport) / 2);
    const maxOffsetY = Math.max(0, (scaledHeight - viewport) / 2);

    const clampedOffsetX = Math.min(maxOffsetX, Math.max(-maxOffsetX, params.offsetX || 0));
    const clampedOffsetY = Math.min(maxOffsetY, Math.max(-maxOffsetY, params.offsetY || 0));

    return {
        effectiveWidth,
        effectiveHeight,
        baseScale,
        drawScale,
        clampedOffsetX,
        clampedOffsetY,
        maxOffsetX,
        maxOffsetY,
    };
}

export function detectFileExtension(fileName: string, mimeType?: string): string {
    const lowerMime = (mimeType || '').toLowerCase();
    if (lowerMime === 'application/pdf') return 'pdf';
    if (lowerMime === 'image/webp') return 'webp';
    if (lowerMime === 'image/png') return 'png';
    if (lowerMime === 'image/jpeg' || lowerMime === 'image/jpg') return 'jpg';

    const dotIdx = fileName.lastIndexOf('.');
    if (dotIdx !== -1 && dotIdx < fileName.length - 1) {
        return fileName.slice(dotIdx + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
    }
    return '';
}

export function isSupportedDocumentFile(file: { name: string; type?: string }): 'pdf' | 'image' | null {
    const mime = (file.type || '').toLowerCase();
    const ext = detectFileExtension(file.name, mime);
    if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
    if (mime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext)) return 'image';
    return null;
}

interface DecodedImageSource {
    source: CanvasImageSource;
    width: number;
    height: number;
    cleanup: () => void;
}

async function decodeImageSource(file: File): Promise<DecodedImageSource> {
    if (typeof createImageBitmap === 'function') {
        try {
            const bitmap = await createImageBitmap(file);
            return {
                source: bitmap,
                width: bitmap.width,
                height: bitmap.height,
                cleanup: () => bitmap.close(),
            };
        } catch {
            // Fall through to HTMLImageElement decoder (some mobile webviews fail bitmap on edge cases)
        }
    }

    const objectUrl = URL.createObjectURL(file);
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('DECODE_FAILED'));
            el.src = objectUrl;
        });
        return {
            source: img,
            width: img.naturalWidth || img.width,
            height: img.naturalHeight || img.height,
            cleanup: () => URL.revokeObjectURL(objectUrl),
        };
    } catch (err) {
        URL.revokeObjectURL(objectUrl);
        throw err;
    }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), type, quality);
    });
}

/**
 * Renders the user's panned, zoomed, and rotated avatar into a compact square (default 512x512).
 */
export async function renderCroppedAvatarBlob(
    file: File,
    options: {
        zoom: number;
        offsetX: number;
        offsetY: number;
        rotationDeg: number;
        viewportSize: number;
        outputSize?: number;
    }
): Promise<{ blob: Blob; mimeType: string; ext: 'webp' | 'jpg' }> {
    const outputSize = options.outputSize ?? 512;
    const decoded = await decodeImageSource(file);

    try {
        const geom = computeSquareCropGeometry({
            imageWidth: decoded.width,
            imageHeight: decoded.height,
            viewportSize: options.viewportSize,
            zoom: options.zoom,
            offsetX: options.offsetX,
            offsetY: options.offsetY,
            rotationDeg: options.rotationDeg,
        });

        const canvas = document.createElement('canvas');
        canvas.width = outputSize;
        canvas.height = outputSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            throw new Error('Não foi possível inicializar o editor de imagem.');
        }

        const ratio = outputSize / Math.max(1, options.viewportSize);
        const totalScale = geom.drawScale * ratio;
        const rad = (normalizeRotationDeg(options.rotationDeg) * Math.PI) / 180;

        ctx.fillStyle = '#101b0d';
        ctx.fillRect(0, 0, outputSize, outputSize);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        ctx.save();
        ctx.translate(
            outputSize / 2 + geom.clampedOffsetX * ratio,
            outputSize / 2 + geom.clampedOffsetY * ratio
        );
        ctx.rotate(rad);
        ctx.scale(totalScale, totalScale);
        ctx.drawImage(decoded.source, -decoded.width / 2, -decoded.height / 2);
        ctx.restore();

        const webpBlob = await canvasToBlob(canvas, 'image/webp', 0.86);
        if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
            return { blob: webpBlob, mimeType: 'image/webp', ext: 'webp' };
        }

        const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.88);
        if (jpegBlob && jpegBlob.size > 0) {
            return { blob: jpegBlob, mimeType: 'image/jpeg', ext: 'jpg' };
        }

        throw new Error('Não foi possível gerar a imagem recortada.');
    } finally {
        decoded.cleanup();
    }
}

/**
 * Normalizes and compresses driver KYC document images before Supabase Storage upload,
 * preventing 413 Payload Too Large and 415 MIME errors from high-MP mobile cameras.
 */
export async function prepareDocumentUploadFile(file: File): Promise<{
    blob: Blob | File;
    contentType: string;
    extension: string;
    wasCompressed: boolean;
}> {
    const kind = isSupportedDocumentFile(file);
    if (!kind) {
        throw new Error('Formato não suportado. Envie uma fotografia (JPG/PNG/WebP) ou PDF.');
    }

    if (kind === 'pdf') {
        if (file.size > MAX_PDF_BYTES) {
            throw new Error('O ficheiro PDF excede o limite de 10 MB. Reduza o tamanho e tente novamente.');
        }
        return {
            blob: file,
            contentType: 'application/pdf',
            extension: 'pdf',
            wasCompressed: false,
        };
    }

    let decoded: DecodedImageSource;
    try {
        decoded = await decodeImageSource(file);
    } catch {
        throw new Error('Não foi possível ler esta imagem no dispositivo. Tente tirar foto novamente ou use JPG/PNG/PDF.');
    }

    try {
        const longestSide = Math.max(decoded.width, decoded.height);
        const scale = longestSide > MAX_DOCUMENT_IMAGE_DIMENSION
            ? MAX_DOCUMENT_IMAGE_DIMENSION / longestSide
            : 1;
        const targetWidth = Math.max(1, Math.round(decoded.width * scale));
        const targetHeight = Math.max(1, Math.round(decoded.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            throw new Error('Não foi possível preparar a fotografia do documento.');
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(decoded.source, 0, 0, targetWidth, targetHeight);

        const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
        if (!jpegBlob || jpegBlob.size === 0) {
            throw new Error('Falha ao comprimir fotografia do documento.');
        }

        return {
            blob: jpegBlob,
            contentType: 'image/jpeg',
            extension: 'jpg',
            wasCompressed: scale < 1 || file.size > jpegBlob.size,
        };
    } finally {
        decoded.cleanup();
    }
}
