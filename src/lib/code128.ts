/**
 * Pure TypeScript ISO/IEC 15417 Code-128B barcode encoder.
 * Produces real, scannable vector SVG bars with proper quiet zones
 * and modulo-103 checksum (zero external dependencies).
 */

// Standard Code-128 bar/space module widths (indices 0..106)
// Each entry encodes 3 bars and 3 spaces (total 11 modules; stop pattern 106 has 13 modules).
const CODE128_PATTERNS: readonly string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412",
  "211214", "211232", "2331112",
];

const START_CODE_B = 104;
const STOP_CODE = 106;

export interface Code128Bar {
  x: number;
  width: number;
}

export interface EncodedCode128 {
  bars: Code128Bar[];
  totalWidth: number;
  quietZone: number;
  sanitizedValue: string;
}

/**
 * Sanitizes any product SKU/code into printable ASCII (32..126) valid for Code-128B.
 */
export function sanitizeCode128B(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim();
  return cleaned || "PRAYOG";
}

/**
 * Encodes a string using Code-128B into vector bar rectangles.
 */
export function encodeCode128B(rawValue: string, quietZone = 10): EncodedCode128 {
  const sanitizedValue = sanitizeCode128B(rawValue);
  const codes: number[] = [START_CODE_B];
  let checksum = START_CODE_B;

  for (let i = 0; i < sanitizedValue.length; i++) {
    const code = sanitizedValue.charCodeAt(i) - 32;
    codes.push(code);
    checksum += code * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const bars: Code128Bar[] = [];
  let cursor = quietZone;

  for (const symbol of codes) {
    const pattern = CODE128_PATTERNS[symbol];
    if (!pattern) continue;
    for (let j = 0; j < pattern.length; j++) {
      const width = Number(pattern[j]);
      if (j % 2 === 0) {
        bars.push({ x: cursor, width });
      }
      cursor += width;
    }
  }

  return {
    bars,
    totalWidth: cursor + quietZone,
    quietZone,
    sanitizedValue,
  };
}

/**
 * Returns standalone SVG markup for printing or file download.
 */
export function buildCode128SvgString(
  rawValue: string,
  options?: { height?: number; showText?: boolean; fontSize?: number },
): string {
  const height = options?.height ?? 54;
  const showText = options?.showText ?? true;
  const fontSize = options?.fontSize ?? 11;
  const encoded = encodeCode128B(rawValue);
  const totalHeight = showText ? height + fontSize + 5 : height;

  const rects = encoded.bars
    .map(
      (bar) =>
        `<rect x="${bar.x}" y="0" width="${bar.width}" height="${height}" fill="#000"/>`,
    )
    .join("");

  const safeText = encoded.sanitizedValue
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const textEl = showText
    ? `<text x="${encoded.totalWidth / 2}" y="${
        height + fontSize + 1
      }" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="${fontSize}" font-weight="700" fill="#000" letter-spacing="1">${safeText}</text>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${encoded.totalWidth} ${totalHeight}" width="100%" height="${totalHeight}" shape-rendering="crispEdges"><rect width="${encoded.totalWidth}" height="${totalHeight}" fill="#fff"/>${rects}${textEl}</svg>`;
}
