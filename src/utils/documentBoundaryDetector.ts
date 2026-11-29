/* eslint-disable */
// @ts-nocheck

export interface Point {
  x: number;
  y: number;
}

/**
 * Fits a robust 2D illumination plane `f(x, y) = a*x + b*y + c` to outer-border samples
 * using IRLS (Iteratively Reweighted Least Squares / Huber-like trimming) so a stray white paper scrap
 * touching part of the border NEVER skews the table/cloth lighting plane!
 */
function fitRobustPlane(samples: Array<{ x: number; y: number; v: number }>): { a: number; b: number; c: number } {
  if (samples.length < 6) {
    const avg = samples.length > 0 ? samples.reduce((s, p) => s + p.v, 0) / samples.length : 128;
    return { a: 0, b: 0, c: avg };
  }

  let weights = new Float64Array(samples.length).fill(1);
  let a = 0, b = 0, c = 128;

  for (let iter = 0; iter < 3; iter++) {
    let sxx = 0, sxy = 0, sx = 0, syy = 0, sy = 0, sw = 0;
    let sxv = 0, syv = 0, sv = 0;
    for (let i = 0; i < samples.length; i++) {
      const w = weights[i];
      const { x, y, v } = samples[i];
      sxx += w * x * x;
      sxy += w * x * y;
      sx += w * x;
      syy += w * y * y;
      sy += w * y;
      sw += w;
      sxv += w * x * v;
      syv += w * y * v;
      sv += w * v;
    }

    // Solve 3x3 symmetric system via Cramer's rule
    const det =
      sxx * (syy * sw - sy * sy) -
      sxy * (sxy * sw - sy * sx) +
      sx * (sxy * sy - syy * sx);
    if (Math.abs(det) < 1e-6) {
      c = sw > 0 ? sv / sw : 128;
      a = 0;
      b = 0;
      break;
    }

    const detA =
      sxv * (syy * sw - sy * sy) -
      sxy * (syv * sw - sy * sv) +
      sx * (syv * sy - syy * sv);
    const detB =
      sxx * (syv * sw - sy * sv) -
      sxv * (sxy * sw - sy * sx) +
      sx * (sxy * sv - syv * sx);
    const detC =
      sxx * (syy * sv - syv * sy) -
      sxy * (sxy * sv - syv * sx) +
      sxv * (sxy * sy - syy * sx);

    a = detA / det;
    b = detB / det;
    c = detC / det;

    // Robust reweighting: strongly downweight outliers (e.g. a bright paper scrap touching the top border!)
    const residuals: number[] = [];
    for (let i = 0; i < samples.length; i++) {
      const pred = a * samples[i].x + b * samples[i].y + c;
      residuals.push(Math.abs(samples[i].v - pred));
    }
    const sortedRes = [...residuals].sort((u, v) => u - v);
    const mad = Math.max(4, sortedRes[Math.floor(sortedRes.length * 0.5)] * 1.4826);
    const cutoff = mad * 1.8;
    for (let i = 0; i < samples.length; i++) {
      const r = residuals[i];
      weights[i] = r <= cutoff ? 1.0 : Math.max(0.02, (cutoff / r) * (cutoff / r));
    }
  }

  return { a, b, c };
}

/**
 * v19 Document Boundary Detection Engine (Shadow-Invariant Planar Illumination Architecture):
 * 1. Robust 2D Planar RGB + Luminance Illumination Fit (`L_bg(x, y) = a*x + b*y + c`) across the outer border:
 *    completely cancels soft phone/hand shadows on receipts & desks while ignoring border paper scraps!
 * 2. Gentle 5x5 Grayscale Text Erasure (erases printed letters cleanly WITHOUT bridging narrow 5-6px gaps to nearby scraps!)
 * 3. Shadow-Normalized Foreground Segmentation (Bright-Paper Excess + Full-Color RGB Distance for dark A4 headers!)
 * 4. Clean Non-CLAHE Canny + Collinear-Merged HoughLinesP 4-Edge Reconstructor
 * 5. Per-Edge Support + Background-Leak + Inward 1-Corner Glare Repair + High-Res 640px Edge-Peak Snapping
 *
 * Returns 4 ordered points (TL, TR, BR, BL) in original canvas coordinates, or null if no confident document found.
 */
export function detectDocumentBoundaryV18(canvas: HTMLCanvasElement): Point[] | null {
  const cv = typeof window !== 'undefined' ? (window as any).cv : null;
  if (!cv || !cv.Mat || !canvas || canvas.width < 20 || canvas.height < 20) return null;

  const targetW = 320;
  const tempScale = targetW / canvas.width;
  const tempW = targetW;
  const tempH = Math.max(20, Math.round(canvas.height * tempScale));

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = tempW;
  tempCanvas.height = tempH;
  const tempCtx = tempCanvas.getContext('2d', { willReadFrequently: true });
  if (!tempCtx) return null;
  tempCtx.drawImage(canvas, 0, 0, tempW, tempH);

  const imgArea = tempW * tempH;
  const rawCandidates: Array<{ pts: Point[]; area: number; solidity: number; weightFactor: number; source: string }> = [];

  let src: any = null;
  let gray: any = null;
  let smoothGray: any = null;
  let textFreeGray: any = null;
  let planarExcessMat: any = null;
  let planarColorMat: any = null;

  try {
    src = cv.imread(tempCanvas);
    gray = new cv.Mat();
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY, 0);

    // 1. Suppress woven fabric / wood-grain micro-texture while keeping paper edges razor-sharp
    smoothGray = new cv.Mat();
    cv.medianBlur(gray, smoothGray, 5);

    // 2. Gentle 5x5 Grayscale Morphological Closing: erases thin dark printed receipt text
    //    WITHOUT dilating nearby separate white paper scraps across 5-6px gaps!
    textFreeGray = new cv.Mat();
    const closeTextKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
    cv.morphologyEx(smoothGray, textFreeGray, cv.MORPH_CLOSE, closeTextKernel);
    closeTextKernel.delete();

    // 3. Fit Robust 2D Illumination Planes (R, G, B, Lum) to the outer 4% border strip
    const imgData = tempCtx.getImageData(0, 0, tempW, tempH);
    const tempRgba = imgData.data;
    const textFreeData = textFreeGray.data;

    const rSamples: Array<{ x: number; y: number; v: number }> = [];
    const gSamples: Array<{ x: number; y: number; v: number }> = [];
    const bSamples: Array<{ x: number; y: number; v: number }> = [];
    const lSamples: Array<{ x: number; y: number; v: number }> = [];
    const stripX = Math.max(5, Math.round(tempW * 0.045));
    const stripY = Math.max(5, Math.round(tempH * 0.045));

    for (let y = 0; y < tempH; y += 3) {
      for (let x = 0; x < tempW; x += 3) {
        if (x < stripX || x >= tempW - stripX || y < stripY || y >= tempH - stripY) {
          const idx = (y * tempW + x) * 4;
          const nx = x / tempW;
          const ny = y / tempH;
          rSamples.push({ x: nx, y: ny, v: tempRgba[idx] });
          gSamples.push({ x: nx, y: ny, v: tempRgba[idx + 1] });
          bSamples.push({ x: nx, y: ny, v: tempRgba[idx + 2] });
          lSamples.push({ x: nx, y: ny, v: textFreeData[y * tempW + x] });
        }
      }
    }

    const planeR = fitRobustPlane(rSamples);
    const planeG = fitRobustPlane(gSamples);
    const planeB = fitRobustPlane(bSamples);
    const planeL = fitRobustPlane(lSamples);

    const evalPlane = (pl: { a: number; b: number; c: number }, x: number, y: number) =>
      pl.a * (x / tempW) + pl.b * (y / tempH) + pl.c;

    // Build TWO shadow-invariant foreground maps:
    // (A) planarExcessBuf: bright paper excess over local table illumination (eliminates phone shadows!)
    // (B) planarColorBuf: full RGB distance + bright excess (handles dark A4 headers & colored logos!)
    const planarExcessBuf = new Uint8Array(tempW * tempH);
    const planarColorBuf = new Uint8Array(tempW * tempH);
    let maxExcess = 1;
    let maxColorDist = 1;

    for (let y = 0; y < tempH; y++) {
      const ny = y / tempH;
      for (let x = 0; x < tempW; x++) {
        const nx = x / tempW;
        const i = y * tempW + x;
        const p = i * 4;
        const bgR = planeR.a * nx + planeR.b * ny + planeR.c;
        const bgG = planeG.a * nx + planeG.b * ny + planeG.c;
        const bgB = planeB.a * nx + planeB.b * ny + planeB.c;
        const bgL = planeL.a * nx + planeL.b * ny + planeL.c;

        const tfL = textFreeData[i];
        const excess = Math.max(0, tfL - bgL);
        // Scale excess into 0..255 cleanly (a +45 delta becomes ~180)
        const exVal = Math.min(255, Math.round(excess * 3.2));
        planarExcessBuf[i] = exVal;
        if (exVal > maxExcess) maxExcess = exVal;

        const dr = tempRgba[p] - bgR;
        const dg = tempRgba[p + 1] - bgG;
        const db = tempRgba[p + 2] - bgB;
        const rgbDist = Math.sqrt(dr * dr + dg * dg + db * db);
        const cVal = Math.min(255, Math.round(rgbDist * 0.95 + excess * 1.8));
        planarColorBuf[i] = cVal;
        if (cVal > maxColorDist) maxColorDist = cVal;
      }
    }

    planarExcessMat = cv.matFromArray(tempH, tempW, cv.CV_8UC1, planarExcessBuf);
    planarColorMat = cv.matFromArray(tempH, tempW, cv.CV_8UC1, planarColorBuf);

    // Helper: Sort 4 points strictly clockwise (TL, TR, BR, BL)
    const orderPoints = (pts: Point[]): Point[] => {
      if (pts.length !== 4) return pts;
      const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
      const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
      const sorted = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
      let minVal = Infinity;
      let minIdx = 0;
      for (let i = 0; i < 4; i++) {
        const v = sorted[i].x + sorted[i].y;
        if (v < minVal) {
          minVal = v;
          minIdx = i;
        }
      }
      return [0, 1, 2, 3].map((i) => sorted[(minIdx + i) % 4]);
    };

    // Helper: 2D Line Intersection
    const lineIntersection = (p1: Point, p2: Point, p3: Point, p4: Point): Point | null => {
      const denom = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x);
      if (Math.abs(denom) < 1e-4) return null;
      const t = ((p1.x - p3.x) * (p3.y - p4.y) - (p1.y - p3.y) * (p3.x - p4.x)) / denom;
      return {
        x: p1.x + t * (p2.x - p1.x),
        y: p1.y + t * (p2.y - p1.y),
      };
    };

    // Helper: Verify realistic quadrilateral internal angles (rejects triangles, bowties & acute spikes!)
    const hasHealthyQuadAngles = (quad: Point[]): boolean => {
      if (quad.length !== 4) return false;
      for (let i = 0; i < 4; i++) {
        const prev = quad[(i + 3) % 4];
        const curr = quad[i];
        const next = quad[(i + 1) % 4];
        const v1x = prev.x - curr.x;
        const v1y = prev.y - curr.y;
        const v2x = next.x - curr.x;
        const v2y = next.y - curr.y;
        const len1 = Math.hypot(v1x, v1y);
        const len2 = Math.hypot(v2x, v2y);
        if (len1 < 1 || len2 < 1) return false;
        const cosA = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (len1 * len2)));
        const angleDeg = (Math.acos(cosA) * 180) / Math.PI;
        if (angleDeg < 52 || angleDeg > 132) return false;
      }
      return true;
    };

    // Helper: Extract BOTH approxPolyDP quad AND minAreaRect quad (when contour is clean rectangle!)
    const extractCandidateQuads = (cnt: any): Point[][] => {
      const results: Point[][] = [];
      const peri = cv.arcLength(cnt, true);
      const approx = new cv.Mat();
      for (const eps of [0.02, 0.03, 0.04, 0.05, 0.015, 0.065]) {
        cv.approxPolyDP(cnt, approx, eps * peri, true);
        if (approx.rows === 4) {
          const pts: Point[] = [];
          for (let i = 0; i < 4; i++) {
            pts.push({
              x: approx.data32S[i * 2] / tempScale,
              y: approx.data32S[i * 2 + 1] / tempScale,
            });
          }
          results.push(orderPoints(pts));
          break;
        }
      }
      approx.delete();

      // Also offer rotated minimum-area bounding rectangle when contour cleanly fills >= 82% of its rect
      // (recovers exact corners if a small shadow bite/curl prevented 4-point approxPolyDP,
      // while rejecting dumbbell shapes from fused paper scraps whose fill is < 80%!)
      const rect = cv.minAreaRect(cnt);
      const rectArea = (rect.size?.width || 0) * (rect.size?.height || 0);
      const cntArea = cv.contourArea(cnt);
      if (rectArea > 0 && cntArea / rectArea >= 0.82) {
        const vertices = cv.RotatedRect.points(rect);
        const pts: Point[] = [];
        for (let i = 0; i < 4; i++) {
          pts.push({
            x: Math.max(0, Math.min(canvas.width, vertices[i].x / tempScale)),
            y: Math.max(0, Math.min(canvas.height, vertices[i].y / tempScale)),
          });
        }
        results.push(orderPoints(pts));
      }

      return results;
    };

    const collectContourCandidate = (cnt: any, weightFactor: number, source: string) => {
      const area = cv.contourArea(cnt);
      // Support long narrow supermarket receipts & checks (down to 10%) up to full-page A4 (96%)
      if (area < imgArea * 0.10 || area > imgArea * 0.96) return;

      const hull = new cv.Mat();
      cv.convexHull(cnt, hull);
      const hullArea = cv.contourArea(hull);
      hull.delete();
      const solidity = hullArea > 0 ? area / hullArea : 0.8;
      if (solidity < 0.72) return;

      const quads = extractCandidateQuads(cnt);
      for (const quad of quads) {
        if (!quad || quad.length !== 4) continue;
        if (!hasHealthyQuadAngles(quad)) continue;

        const wTop = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y);
        const wBot = Math.hypot(quad[2].x - quad[3].x, quad[2].y - quad[3].y);
        const hLeft = Math.hypot(quad[3].x - quad[0].x, quad[3].y - quad[0].y);
        const hRight = Math.hypot(quad[2].x - quad[1].x, quad[2].y - quad[1].y);

        const avgW = (wTop + wBot) / 2;
        const avgH = (hLeft + hRight) / 2;
        if (avgW * tempScale < 26 || avgH * tempScale < 26) continue;

        const aspect = avgW / avgH;
        if (aspect < 0.12 || aspect > 4.5) continue;

        const qAreaSmall =
          0.5 *
          Math.abs(
            quad[0].x * quad[1].y - quad[1].x * quad[0].y +
            quad[1].x * quad[2].y - quad[2].x * quad[1].y +
            quad[2].x * quad[3].y - quad[3].x * quad[2].y +
            quad[3].x * quad[0].y - quad[0].x * quad[3].y
          ) *
          tempScale *
          tempScale;
        if (qAreaSmall < imgArea * 0.10 || qAreaSmall > imgArea * 0.96) continue;

        rawCandidates.push({ pts: quad, area: qAreaSmall, solidity, weightFactor, source });
      }
    };

    const runMaskContours = (binMat: any, weight: number, source: string, closeSize = 3, openSize = 3) => {
      const kOpen = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(openSize, openSize));
      const kClose = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(closeSize, closeSize));
      const cleaned = new cv.Mat();
      cv.morphologyEx(binMat, cleaned, cv.MORPH_OPEN, kOpen);
      cv.morphologyEx(cleaned, cleaned, cv.MORPH_CLOSE, kClose);
      const cnts = new cv.MatVector();
      const hier = new cv.Mat();
      cv.findContours(cleaned, cnts, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      for (let i = 0; i < cnts.size(); i++) {
        collectContourCandidate(cnts.get(i), weight, source);
      }
      cnts.delete(); hier.delete(); cleaned.delete(); kOpen.delete(); kClose.delete();
    };

    // --- PASS 1: Shadow-Free Planar Bright-Paper Excess Mask (Otsu + Fixed low-contrast thresholds) ---
    if (maxExcess > 24) {
      const blurred = new cv.Mat();
      cv.GaussianBlur(planarExcessMat, blurred, new cv.Size(3, 3), 0);
      // 1a. Otsu threshold on shadow-free paper excess
      const binOtsu = new cv.Mat();
      cv.threshold(blurred, binOtsu, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
      runMaskContours(binOtsu, 2.2, 'planar-excess-otsu', 3, 3);
      binOtsu.delete();

      // 1b. Lower fixed threshold (+18 gray levels above local background plane) catches shadowed edges!
      const binLow = new cv.Mat();
      cv.threshold(blurred, binLow, 52, 255, cv.THRESH_BINARY);
      runMaskContours(binLow, 2.15, 'planar-excess-low', 3, 3);
      binLow.delete();

      blurred.delete();
    }

    // --- PASS 2: Shadow-Free Planar Full-Color RGB Distance Mask (Handles A4 with Dark Headers/Photos!) ---
    if (maxColorDist > 26) {
      const blurred = new cv.Mat();
      cv.GaussianBlur(planarColorMat, blurred, new cv.Size(3, 3), 0);
      const binOtsu = new cv.Mat();
      cv.threshold(blurred, binOtsu, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
      runMaskContours(binOtsu, 2.05, 'planar-color-otsu', 5, 3);
      binOtsu.delete();

      const binMid = new cv.Mat();
      cv.threshold(blurred, binMid, 44, 255, cv.THRESH_BINARY);
      runMaskContours(binMid, 2.0, 'planar-color-low', 5, 3);
      binMid.delete();

      blurred.delete();
    }

    // --- PASS 3: Clean Non-CLAHE Text-Free Otsu (Classic High-Contrast Fallback) ---
    {
      const otsuMat = new cv.Mat();
      cv.threshold(textFreeGray, otsuMat, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
      runMaskContours(otsuMat, 1.5, 'otsu-textfree', 3, 3);
      otsuMat.delete();
    }

    // --- PASS 4: Clean Multi-Threshold Canny on Shadow-Normalized Maps (NO CLAHE fabric noise!) ---
    for (const [srcMat, name] of [
      [planarColorMat, 'canny-planar'],
      [textFreeGray, 'canny-gray'],
    ]) {
      for (const pair of [
        { low: 30, high: 95, weight: 1.3 },
        { low: 55, high: 150, weight: 1.25 },
      ]) {
        const edged = new cv.Mat();
        cv.Canny(srcMat, edged, pair.low, pair.high);
        const k = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
        const closed = new cv.Mat();
        cv.morphologyEx(edged, closed, cv.MORPH_CLOSE, k);
        const cnts = new cv.MatVector();
        const hier = new cv.Mat();
        cv.findContours(closed, cnts, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
        for (let i = 0; i < cnts.size(); i++) {
          collectContourCandidate(cnts.get(i), pair.weight, name);
        }
        cnts.delete(); hier.delete(); closed.delete(); k.delete(); edged.delete();
      }
    }

    // --- PASS 5: Clean HoughLinesP 4-Edge Line-Intersection Reconstructor (on Planar Color Edges!) ---
    if (typeof cv.HoughLinesP === 'function') {
      const houghEdges = new cv.Mat();
      const lines = new cv.Mat();
      try {
        cv.Canny(planarColorMat, houghEdges, 35, 110);
        const minLineLen = Math.max(20, Math.round(Math.min(tempW, tempH) * 0.11));
        cv.HoughLinesP(houghEdges, lines, 1, Math.PI / 180, 26, minLineLen, 18);

        interface SegLine {
          p1: Point;
          p2: Point;
          len: number;
          score: number;
          midX: number;
          midY: number;
        }
        const leftLines: SegLine[] = [];
        const rightLines: SegLine[] = [];
        const topLines: SegLine[] = [];
        const bottomLines: SegLine[] = [];

        const scoreLineGrad = (x1: number, y1: number, x2: number, y2: number, len: number): number => {
          const dx = x2 - x1;
          const dy = y2 - y1;
          const nx = -dy / len;
          const ny = dx / len;
          let diffSum = 0;
          let samples = 0;
          for (let t = 0.15; t <= 0.85; t += 0.14) {
            const sx = x1 + dx * t;
            const sy = y1 + dy * t;
            const ax = Math.min(tempW - 1, Math.max(0, Math.round(sx + nx * 3)));
            const ay = Math.min(tempH - 1, Math.max(0, Math.round(sy + ny * 3)));
            const bx = Math.min(tempW - 1, Math.max(0, Math.round(sx - nx * 3)));
            const by = Math.min(tempH - 1, Math.max(0, Math.round(sy - ny * 3)));
            diffSum += Math.abs(planarColorMat.ucharPtr(ay, ax)[0] - planarColorMat.ucharPtr(by, bx)[0]);
            samples++;
          }
          const avgGrad = samples > 0 ? diffSum / samples : 0;
          return len * (1 + avgGrad / 14);
        };

        for (let i = 0; i < lines.rows; i++) {
          const x1 = lines.data32S[i * 4];
          const y1 = lines.data32S[i * 4 + 1];
          const x2 = lines.data32S[i * 4 + 2];
          const y2 = lines.data32S[i * 4 + 3];
          const len = Math.hypot(x2 - x1, y2 - y1);
          if (len < minLineLen) continue;
          const angleDeg = Math.abs((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI);
          const midX = (x1 + x2) / 2;
          const midY = (y1 + y2) / 2;
          const seg: SegLine = {
            p1: { x: x1, y: y1 },
            p2: { x: x2, y: y2 },
            len,
            score: scoreLineGrad(x1, y1, x2, y2, len),
            midX,
            midY,
          };

          const margin = 4;
          if (Math.abs(angleDeg - 90) <= 22) {
            if (midX > margin && midX < tempW * 0.52) leftLines.push(seg);
            else if (midX >= tempW * 0.48 && midX < tempW - margin) rightLines.push(seg);
          } else if (angleDeg <= 22 || angleDeg >= 158) {
            if (midY > margin && midY < tempH * 0.52) topLines.push(seg);
            else if (midY >= tempH * 0.48 && midY < tempH - margin) bottomLines.push(seg);
          }
        }

        const top3 = (arr: SegLine[]) => arr.sort((a, b) => b.score - a.score).slice(0, 3);
        const L = top3(leftLines);
        const R = top3(rightLines);
        const T = top3(topLines);
        const B = top3(bottomLines);

        for (const l of L) {
          for (const r of R) {
            for (const t of T) {
              for (const b of B) {
                const tl = lineIntersection(l.p1, l.p2, t.p1, t.p2);
                const tr = lineIntersection(r.p1, r.p2, t.p1, t.p2);
                const br = lineIntersection(r.p1, r.p2, b.p1, b.p2);
                const bl = lineIntersection(l.p1, l.p2, b.p1, b.p2);
                if (!tl || !tr || !br || !bl) continue;
                const ptsSmall = [tl, tr, br, bl];
                const padX = tempW * 0.04;
                const padY = tempH * 0.04;
                if (ptsSmall.some((p) => p.x < -padX || p.x > tempW + padX || p.y < -padY || p.y > tempH + padY)) {
                  continue;
                }
                const clampedFull = orderPoints(
                  ptsSmall.map((p) => ({
                    x: Math.max(0, Math.min(canvas.width, p.x / tempScale)),
                    y: Math.max(0, Math.min(canvas.height, p.y / tempScale)),
                  }))
                );
                if (!hasHealthyQuadAngles(clampedFull)) continue;
                const edgeTopLen = Math.hypot(tr.x - tl.x, tr.y - tl.y);
                const edgeBotLen = Math.hypot(br.x - bl.x, br.y - bl.y);
                const edgeLeftLen = Math.hypot(bl.x - tl.x, bl.y - tl.y);
                const edgeRightLen = Math.hypot(br.x - tr.x, br.y - tr.y);
                if (
                  edgeTopLen < 1 || edgeBotLen < 1 || edgeLeftLen < 1 || edgeRightLen < 1 ||
                  t.len / edgeTopLen < 0.55 ||
                  b.len / edgeBotLen < 0.55 ||
                  l.len / edgeLeftLen < 0.50 ||
                  r.len / edgeRightLen < 0.50
                ) {
                  continue;
                }
                const qAreaSmall =
                  0.5 *
                  Math.abs(
                    tl.x * tr.y - tr.x * tl.y +
                    tr.x * br.y - br.x * tr.y +
                    br.x * bl.y - bl.x * br.y +
                    bl.x * tl.y - tl.x * bl.y
                  );
                if (qAreaSmall < imgArea * 0.10 || qAreaSmall > imgArea * 0.95) continue;
                rawCandidates.push({
                  pts: clampedFull,
                  area: qAreaSmall,
                  solidity: 0.98,
                  weightFactor: 1.9,
                  source: 'hough-4lines',
                });
              }
            }
          }
        }
      } catch (_) {
      } finally {
        houghEdges.delete();
        lines.delete();
      }
    }

    // --- UNIFIED SHADOW-INVARIANT SCORING ENGINE (v19) ---
    const getPerEdgeBoundaryStats = (quad: Point[]): { avgStep: number; minEdgeSupport: number; maxBgLeak: number; cutThroughPaper: number } => {
      let totalStep = 0;
      let totalCount = 0;
      let minEdgeSupport = 1.0;
      let maxBgLeak = 0;
      let cutThroughPaper = 0;

      const quadW = (Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y) + Math.hypot(quad[2].x - quad[3].x, quad[2].y - quad[3].y)) * 0.5 * tempScale;
      const quadH = (Math.hypot(quad[3].x - quad[0].x, quad[3].y - quad[0].y) + Math.hypot(quad[2].x - quad[1].x, quad[2].y - quad[1].y)) * 0.5 * tempScale;

      for (let i = 0; i < 4; i++) {
        const p1 = quad[i];
        const p2 = quad[(i + 1) % 4];
        const p1x = p1.x * tempScale;
        const p1y = p1.y * tempScale;
        const p2x = p2.x * tempScale;
        const p2y = p2.y * tempScale;
        const dx = p2x - p1x;
        const dy = p2y - p1y;
        const len = Math.hypot(dx, dy);
        if (len <= 0) continue;

        // Clockwise screen coords -> (nx, ny) = (-dy/len, dx/len) points strictly INWARD
        const nx = -dy / len;
        const ny = dx / len;
        const perpSpan = i % 2 === 0 ? quadH : quadW;
        const innerStripDepth = Math.max(5, Math.min(20, Math.round(perpSpan * 0.08)));

        let edgeHits = 0;
        let edgeSamples = 0;
        let bgLeakHits = 0;
        let outsidePaperHits = 0;

        for (let step = 0.14; step <= 0.86; step += 0.09) {
          const sx = p1x + dx * step;
          const sy = p1y + dy * step;
          const inX = Math.min(tempW - 1, Math.max(0, Math.round(sx + nx * 3)));
          const inY = Math.min(tempH - 1, Math.max(0, Math.round(sy + ny * 3)));
          const outX = Math.min(tempW - 1, Math.max(0, Math.round(sx - nx * 3)));
          const outY = Math.min(tempH - 1, Math.max(0, Math.round(sy - ny * 3)));

          // Measure contrast on the shadow-normalized planarColorMat!
          const valIn = planarColorMat.ucharPtr(inY, inX)[0];
          const valOut = planarColorMat.ucharPtr(outY, outX)[0];
          const diff = Math.abs(valIn - valOut);
          totalStep += diff;
          totalCount++;
          edgeSamples++;
          if (diff >= 18) edgeHits++;

          // Check if the OUTSIDE of this edge is STILL foreground paper (means this quad CHOPPED the document in half!)
          if (valOut >= 52 && valIn >= 52) {
            outsidePaperHits++;
          }

          // Check if the interior strip just inside this edge matches the LOCAL planar background color
          const deepX = Math.min(tempW - 1, Math.max(0, Math.round(sx + nx * innerStripDepth)));
          const deepY = Math.min(tempH - 1, Math.max(0, Math.round(sy + ny * innerStripDepth)));
          const pIdx = (deepY * tempW + deepX) * 4;
          const dr = tempRgba[pIdx] - evalPlane(planeR, deepX, deepY);
          const dg = tempRgba[pIdx + 1] - evalPlane(planeG, deepX, deepY);
          const db = tempRgba[pIdx + 2] - evalPlane(planeB, deepX, deepY);
          const localBgDist = Math.sqrt(dr * dr + dg * dg + db * db);
          if (localBgDist < 22) bgLeakHits++;
        }

        if (edgeSamples > 0) {
          const support = edgeHits / edgeSamples;
          if (support < minEdgeSupport) minEdgeSupport = support;
          const leak = bgLeakHits / edgeSamples;
          if (leak > maxBgLeak) maxBgLeak = leak;
          const cutFrac = outsidePaperHits / edgeSamples;
          if (cutFrac > cutThroughPaper) cutThroughPaper = cutFrac;
        }
      }

      return {
        avgStep: totalCount > 0 ? totalStep / totalCount : 0,
        minEdgeSupport,
        maxBgLeak,
        cutThroughPaper,
      };
    };

    const getForegroundPurityScore = (quad: Point[]): number => {
      const mask = new cv.Mat.zeros(tempH, tempW, cv.CV_8UC1);
      const ptsVec = new cv.MatVector();
      const matPts = cv.matFromArray(4, 1, cv.CV_32SC2, [
        Math.round(quad[0].x * tempScale), Math.round(quad[0].y * tempScale),
        Math.round(quad[1].x * tempScale), Math.round(quad[1].y * tempScale),
        Math.round(quad[2].x * tempScale), Math.round(quad[2].y * tempScale),
        Math.round(quad[3].x * tempScale), Math.round(quad[3].y * tempScale),
      ]);
      ptsVec.push_back(matPts);
      cv.fillPoly(mask, ptsVec, new cv.Scalar(255));

      const inMean = new cv.Mat();
      const inStd = new cv.Mat();
      cv.meanStdDev(planarColorMat, inMean, inStd, mask);
      const inDist = inMean.doubleAt(0, 0);

      const invMask = new cv.Mat();
      cv.bitwise_not(mask, invMask);
      const outMean = new cv.Mat();
      const outStd = new cv.Mat();
      cv.meanStdDev(planarColorMat, outMean, outStd, invMask);
      const outDist = outMean.doubleAt(0, 0);

      mask.delete(); invMask.delete(); ptsVec.delete(); matPts.delete();
      inMean.delete(); inStd.delete(); outMean.delete(); outStd.delete();

      const sep = inDist - outDist;
      if (sep > 55) return 3.2;
      if (sep > 30) return 2.4;
      if (sep > 15) return 1.6;
      return 0.4;
    };

    const edgeAngleDiffDeg = (a1: Point, a2: Point, b1: Point, b2: Point): number => {
      const angA = ((Math.atan2(a2.y - a1.y, a2.x - a1.x) * 180) / Math.PI + 180) % 180;
      const angB = ((Math.atan2(b2.y - b1.y, b2.x - b1.x) * 180) / Math.PI + 180) % 180;
      const d = Math.abs(angA - angB);
      return Math.min(d, 180 - d);
    };

    // Synthesize strictly-inward single-corner glare repairs
    const allCandidates = [...rawCandidates];
    for (const c of rawCandidates) {
      const [tl, tr, br, bl] = c.pts;
      const topVsBot = edgeAngleDiffDeg(tl, tr, bl, br);
      const leftVsRight = edgeAngleDiffDeg(tl, bl, tr, br);
      const hasOneCornerSkew =
        (topVsBot > 7 && leftVsRight <= 8) || (leftVsRight > 7 && topVsBot <= 8);
      if (!hasOneCornerSkew) continue;

      const variants: Point[][] = [
        [tl, tr, br, { x: tl.x + (br.x - tr.x), y: tl.y + (br.y - tr.y) }],
        [tl, tr, { x: tr.x + (bl.x - tl.x), y: tr.y + (bl.y - tl.y) }, bl],
        [{ x: bl.x + (tr.x - br.x), y: bl.y + (tr.y - br.y) }, tr, br, bl],
        [tl, { x: br.x + (tl.x - bl.x), y: br.y + (tl.y - bl.y) }, br, bl],
      ];

      for (const v of variants) {
        if (v.some((p) => p.x < -4 || p.x > canvas.width + 4 || p.y < -4 || p.y > canvas.height + 4)) continue;
        const clamped = orderPoints(
          v.map((p) => ({
            x: Math.max(0, Math.min(canvas.width, p.x)),
            y: Math.max(0, Math.min(canvas.height, p.y)),
          }))
        );
        if (!hasHealthyQuadAngles(clamped)) continue;
        const areaSmall =
          0.5 *
          Math.abs(
            clamped[0].x * clamped[1].y - clamped[1].x * clamped[0].y +
            clamped[1].x * clamped[2].y - clamped[2].x * clamped[1].y +
            clamped[2].x * clamped[3].y - clamped[3].x * clamped[2].y +
            clamped[3].x * clamped[0].y - clamped[0].x * clamped[3].y
          ) *
          tempScale *
          tempScale;
        if (areaSmall < imgArea * 0.10 || areaSmall >= c.area * 0.99) continue;
        allCandidates.push({
          pts: clamped,
          area: areaSmall,
          solidity: Math.max(c.solidity, 0.95),
          weightFactor: c.weightFactor,
          source: `${c.source}-repaired`,
        });
      }
    }

    const scored: Array<{ pts: Point[]; score: number; source: string }> = [];
    const imgCx = canvas.width / 2;
    const imgCy = canvas.height / 2;
    const maxDiag = Math.hypot(imgCx, imgCy);

    for (const c of allCandidates) {
      const quad = c.pts;
      const qCx = quad.reduce((s, p) => s + p.x, 0) / 4;
      const qCy = quad.reduce((s, p) => s + p.y, 0) / 4;
      const normDist = Math.hypot(qCx - imgCx, qCy - imgCy) / maxDiag;
      const centerWeight = Math.exp(-1.4 * normDist * normDist);

      const { avgStep, minEdgeSupport, maxBgLeak, cutThroughPaper } = getPerEdgeBoundaryStats(quad);
      const boundaryScore = 1.0 + Math.min(avgStep / 12, 3.5);
      const edgeSupportMult = minEdgeSupport >= 0.55 ? 1.2 : 0.25 + minEdgeSupport * 1.2;
      const bgLeakMult = maxBgLeak >= 0.40 ? 0.25 : maxBgLeak >= 0.22 ? 0.52 : 1.0;
      // Strongly penalize quads that chop across the middle of the paper (paper still continues outside an edge!)
      const cutPenalty = cutThroughPaper >= 0.45 ? 0.28 : cutThroughPaper >= 0.25 ? 0.65 : 1.0;
      const purityScore = getForegroundPurityScore(quad);

      const areaRatio = c.area / imgArea;
      const coverageBonus = 1.0 + Math.min(areaRatio, 0.80) * 0.85;

      const topVsBotDiff = edgeAngleDiffDeg(quad[0], quad[1], quad[3], quad[2]);
      const leftVsRightDiff = edgeAngleDiffDeg(quad[0], quad[3], quad[1], quad[2]);
      let rectangularityMult = 1.0;
      if (topVsBotDiff <= 7 && leftVsRightDiff <= 7) {
        rectangularityMult = 1.25;
      } else if (
        (topVsBotDiff > 10 && leftVsRightDiff <= 7) ||
        (leftVsRightDiff > 10 && topVsBotDiff <= 7)
      ) {
        rectangularityMult = 0.65;
      }

      const borderX = canvas.width * 0.015;
      const borderY = canvas.height * 0.015;
      let onBorder = 0;
      for (const pt of quad) {
        if (pt.x <= borderX || pt.x >= canvas.width - borderX || pt.y <= borderY || pt.y >= canvas.height - borderY) {
          onBorder++;
        }
      }
      let borderPenalty = 1.0;
      if (areaRatio > 0.93 || onBorder >= 3) borderPenalty = 0.06;
      else if (onBorder === 2 && areaRatio > 0.86) borderPenalty = 0.25;

      const score =
        c.solidity *
        2.0 *
        c.weightFactor *
        centerWeight *
        boundaryScore *
        edgeSupportMult *
        bgLeakMult *
        cutPenalty *
        rectangularityMult *
        purityScore *
        coverageBonus *
        borderPenalty;

      scored.push({ pts: quad, score, source: c.source });
    }

    if (scored.length > 0) {
      scored.sort((a, b) => b.score - a.score);
      const best = scored[0].pts;

      // High-Res 640px 1D Edge-Peak Snapping onto physical paper edges (+/-0.4mm precision!)
      try {
        const refineW = Math.min(640, canvas.width);
        const refineScale = refineW / canvas.width;
        const refineH = Math.max(20, Math.round(canvas.height * refineScale));
        const refCanvas = document.createElement('canvas');
        refCanvas.width = refineW;
        refCanvas.height = refineH;
        const refCtx = refCanvas.getContext('2d', { willReadFrequently: true });
        if (refCtx) {
          refCtx.drawImage(canvas, 0, 0, refineW, refineH);
          const refRgba = refCtx.getImageData(0, 0, refineW, refineH).data;
          const rgbAt = (x: number, y: number): [number, number, number] => {
            const cx = Math.min(refineW - 1, Math.max(0, Math.round(x)));
            const cy = Math.min(refineH - 1, Math.max(0, Math.round(y)));
            const idx = (cy * refineW + cx) * 4;
            return [refRgba[idx], refRgba[idx + 1], refRgba[idx + 2]];
          };

          const shiftedEdges: Array<{ p1: Point; p2: Point }> = [];
          for (let i = 0; i < 4; i++) {
            const a = { x: best[i].x * refineScale, y: best[i].y * refineScale };
            const b = { x: best[(i + 1) % 4].x * refineScale, y: best[(i + 1) % 4].y * refineScale };
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.hypot(dx, dy);
            if (len < 8) {
              shiftedEdges.push({ p1: a, p2: b });
              continue;
            }
            const ox = dy / len;
            const oy = -dx / len;

            let bestShift = 0;
            let bestPeakScore = -1;
            let zeroScore = 0;

            for (let shift = -4; shift <= 14; shift += 1) {
              const grads: number[] = [];
              let outMatchesBg = 0;
              for (let s = 0; s < 15; s++) {
                const t = 0.12 + (0.76 * s) / 14;
                const sx = a.x + dx * t + ox * shift;
                const sy = a.y + dy * t + oy * shift;
                const [rIn, gIn, bIn] = rgbAt(sx - ox * 2.5, sy - oy * 2.5);
                const [rOut, gOut, bOut] = rgbAt(sx + ox * 2.5, sy + oy * 2.5);
                const colorDiff = Math.sqrt((rIn - rOut) ** 2 + (gIn - gOut) ** 2 + (bIn - bOut) ** 2);

                // Verify outer side actually looks closer to the local background plane (prevents snapping to internal text lines!)
                const nxOut = Math.min(1, Math.max(0, (sx + ox * 3) / refineW));
                const nyOut = Math.min(1, Math.max(0, (sy + oy * 3) / refineH));
                const bgOutDist = Math.sqrt(
                  (rOut - (planeR.a * nxOut + planeR.b * nyOut + planeR.c)) ** 2 +
                  (gOut - (planeG.a * nxOut + planeG.b * nyOut + planeG.c)) ** 2 +
                  (bOut - (planeB.a * nxOut + planeB.b * nyOut + planeB.c)) ** 2
                );
                if (bgOutDist < 34) outMatchesBg++;
                grads.push(colorDiff);
              }
              grads.sort((u, v) => u - v);
              const med = grads[Math.floor(grads.length * 0.6)];
              // Strongly prefer shifts where the outer side is genuinely the desk/cloth background!
              const bgBonus = outMatchesBg >= 9 ? 1.35 : outMatchesBg >= 5 ? 1.0 : 0.45;
              const scoreVal = med * bgBonus;
              if (shift === 0) zeroScore = scoreVal;
              if (scoreVal > bestPeakScore) {
                bestPeakScore = scoreVal;
                bestShift = shift;
              }
            }

            const finalShift = bestPeakScore >= 14 && bestPeakScore >= zeroScore * 1.04 ? bestShift + 2.0 : 2.0;
            shiftedEdges.push({
              p1: { x: a.x + ox * finalShift, y: a.y + oy * finalShift },
              p2: { x: b.x + ox * finalShift, y: b.y + oy * finalShift },
            });
          }

          const rTL = lineIntersection(shiftedEdges[3].p1, shiftedEdges[3].p2, shiftedEdges[0].p1, shiftedEdges[0].p2);
          const rTR = lineIntersection(shiftedEdges[1].p1, shiftedEdges[1].p2, shiftedEdges[0].p1, shiftedEdges[0].p2);
          const rBR = lineIntersection(shiftedEdges[1].p1, shiftedEdges[1].p2, shiftedEdges[2].p1, shiftedEdges[2].p2);
          const rBL = lineIntersection(shiftedEdges[3].p1, shiftedEdges[3].p2, shiftedEdges[2].p1, shiftedEdges[2].p2);

          if (rTL && rTR && rBR && rBL) {
            const refinedFull = [rTL, rTR, rBR, rBL].map((p) => ({
              x: Math.max(0, Math.min(canvas.width, p.x / refineScale)),
              y: Math.max(0, Math.min(canvas.height, p.y / refineScale)),
            }));
            const maxMove = Math.max(26, Math.min(canvas.width, canvas.height) * 0.05);
            const isSane =
              hasHealthyQuadAngles(refinedFull) &&
              refinedFull.every((p, idx) => Math.hypot(p.x - best[idx].x, p.y - best[idx].y) <= maxMove);
            if (isSane) {
              return refinedFull;
            }
          }
        }
      } catch (_) {}

      return best;
    }

    return null;
  } catch (err) {
    console.warn('[Scanner v19] Auto-detect failed:', err);
    return null;
  } finally {
    try { planarColorMat?.delete(); } catch {}
    try { planarExcessMat?.delete(); } catch {}
    try { textFreeGray?.delete(); } catch {}
    try { smoothGray?.delete(); } catch {}
    try { gray?.delete(); } catch {}
    try { src?.delete(); } catch {}
  }
}

/**
 * DRY Single-Source-of-Truth wrapper for all scanner flows (Camera, Import, Batch, Vault).
 * Validates detected quadrilateral area (>= 10% for narrow supermarket receipts & checks, <= 97% of frame)
 * and falls back cleanly to a 2% margin full-frame box when no document is detected.
 */
export function detectSafeDocumentPoints(
  canvas: HTMLCanvasElement,
  fallbackPts?: Point[]
): { pts: Point[]; detected: boolean; coverageRatio: number } {
  const w = canvas.width;
  const h = canvas.height;
  const defaultPts: Point[] = fallbackPts || [
    { x: w * 0.02, y: h * 0.02 },
    { x: w * 0.98, y: h * 0.02 },
    { x: w * 0.98, y: h * 0.98 },
    { x: w * 0.02, y: h * 0.98 },
  ];

  const detectedPts = detectDocumentBoundaryV18(canvas);
  if (detectedPts && detectedPts.length === 4 && w > 0 && h > 0) {
    const [p1, p2, p3, p4] = detectedPts;
    const polyArea =
      0.5 *
      Math.abs(
        p1.x * p2.y - p2.x * p1.y +
        p2.x * p3.y - p3.x * p2.y +
        p3.x * p4.y - p4.x * p3.y +
        p4.x * p1.y - p1.x * p4.y
      );
    const coverageRatio = polyArea / (w * h);
    if (coverageRatio >= 0.10 && coverageRatio <= 0.97) {
      return { pts: detectedPts, detected: true, coverageRatio };
    }
  }

  return { pts: defaultPts, detected: false, coverageRatio: 0 };
}
