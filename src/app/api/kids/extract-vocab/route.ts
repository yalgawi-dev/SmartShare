import { NextResponse } from 'next/server';
import { verifyAiRequest } from '@/lib/aiRouteGuard';

export const maxDuration = 30;

export interface ExtractedVocabPair {
  en: string;
  he: string;
}

/**
 * AI English Exam / Dictation Vocabulary Extractor (Gemini Vision — Native Binary FormData, Rule 21).
 * Accepts an uploaded photo (JPEG/PNG/WebP/HEIC) or PDF of a school English word list / dictation sheet,
 * extracts all unique English words + kid-friendly Hebrew translations, and deduplicates case-insensitively.
 */
export async function POST(request: Request) {
  try {
    const guard = await verifyAiRequest(request, { bucket: 'extract_vocab', maxPerHour: 30 });
    if (guard instanceof NextResponse) return guard;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'חסר מפתח GEMINI_API_KEY בשרת.' }, { status: 500 });
    }

    const contentType = request.headers.get('content-type') || '';
    let mimeType = 'image/jpeg';
    let inlineDataBase64 = '';
    let gradeLabel = 'כיתות ה׳–ו׳';

    if (contentType.includes('application/json')) {
      const body = await request.json();
      const fileUrl = String(body?.fileUrl || '').trim();
      gradeLabel = String(body?.gradeLabel || 'כיתות ה׳–ו׳').trim();
      if (!fileUrl || (!fileUrl.startsWith('https://') && !fileUrl.startsWith('http://'))) {
        return NextResponse.json({ error: 'כתובת קובץ לא תקינה.' }, { status: 400 });
      }
      const remoteRes = await fetch(fileUrl);
      if (!remoteRes.ok) {
        return NextResponse.json({ error: 'לא ניתן היה לטעון את הקובץ המצורף.' }, { status: 400 });
      }
      const remoteType = remoteRes.headers.get('content-type') || '';
      mimeType =
        remoteType.startsWith('image/') || remoteType.includes('application/pdf')
          ? remoteType.split(';')[0].trim()
          : fileUrl.toLowerCase().includes('.pdf')
            ? 'application/pdf'
            : 'image/jpeg';
      const bytes = await remoteRes.arrayBuffer();
      if (bytes.byteLength > 15 * 1024 * 1024) {
        return NextResponse.json({ error: 'הקובץ גדול מדי (מקסימום 15MB).' }, { status: 400 });
      }
      inlineDataBase64 = Buffer.from(bytes).toString('base64');
    } else {
      const formData = await request.formData();
      const file = formData.get('file');
      gradeLabel = String(formData.get('gradeLabel') || 'כיתות ה׳–ו׳').trim();

      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: 'לא נבחר קובץ תמונה או PDF.' }, { status: 400 });
      }
      if (file.size > 15 * 1024 * 1024) {
        return NextResponse.json({ error: 'הקובץ גדול מדי (מקסימום 15MB).' }, { status: 400 });
      }

      mimeType =
        file.type && (file.type.startsWith('image/') || file.type === 'application/pdf')
          ? file.type
          : file.name.toLowerCase().endsWith('.pdf')
            ? 'application/pdf'
            : 'image/jpeg';

      const bytes = await file.arrayBuffer();
      inlineDataBase64 = Buffer.from(bytes).toString('base64');
    }

    const prompt = `You are an expert Israeli elementary/middle-school English teacher helping a parent prepare their child (${gradeLabel}) for an English vocabulary dictation test.
Analyze the attached image or PDF of a vocabulary list, worksheet, computer screen photo, or notebook page (even if slightly tilted, photographed from a monitor, or low contrast).
Extract EVERY vocabulary word or short phrase (1 to 4 words max) intended for the English dictation test.
Rules:
1. Return STRICT JSON ONLY (no markdown fences, no commentary) in the exact format:
{"words":[{"en":"Word","he":"תרגום בעברית"}]}
2. Capitalize the first letter of each English word cleanly (e.g., "Environment", "Ice cream").
3. Handle all 3 common Israeli school sheet formats:
   - English + Hebrew pairs: keep both cleanly.
   - English words only: provide a clear, accurate, kid-friendly Hebrew translation (1-3 words).
   - Hebrew words only (dictation study list): provide the exact standard Israeli school English translation for each Hebrew word.
4. Ignore headers, teacher names, dates, page numbers, instructions, and full long sentences.
5. Never include duplicate English words (case-insensitive). Maximum 60 words.
6. If truly no study words exist in the image, return {"words":[]}.`;

    const modelCandidates = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest'];
    let payload: any = null;
    let lastStatus = 502;
    let lastErrDetail = '';

    for (const model of modelCandidates) {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: inlineDataBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.15,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (res.ok) {
        payload = await res.json();
        break;
      }

      lastStatus = res.status;
      lastErrDetail = (await res.text().catch(() => '')).slice(0, 240);
      console.warn(`[extract-vocab] Model ${model} failed (${res.status}):`, lastErrDetail);
    }

    if (!payload) {
      console.error('[extract-vocab] All Gemini models failed:', lastStatus, lastErrDetail);
      return NextResponse.json(
        { error: `שגיאה בפענוח הדף ב-AI (קוד ${lastStatus}). נסה שוב בעוד רגע.` },
        { status: 502 }
      );
    }
    const rawText: string =
      payload?.candidates?.[0]?.content?.parts
        ?.map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
        .join('\n') || '';

    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { words: [] };
    const rawWords = Array.isArray(parsed?.words) ? parsed.words : [];

    // Strict case-insensitive deduplication & sanitization
    const dedupMap = new Map<string, ExtractedVocabPair>();
    for (const item of rawWords) {
      const enRaw = String(item?.en || '').replace(/[^\w\s'-]/g, ' ').replace(/\s+/g, ' ').trim();
      const heRaw = String(item?.he || '').replace(/\s+/g, ' ').trim();
      if (!enRaw || !heRaw || !/[A-Za-z]{2,}/.test(enRaw)) continue;
      const key = enRaw.toLowerCase();
      if (dedupMap.has(key)) continue;
      const prettyEn = enRaw.charAt(0).toUpperCase() + enRaw.slice(1);
      dedupMap.set(key, { en: prettyEn, he: heRaw });
      if (dedupMap.size >= 60) break;
    }

    return NextResponse.json({
      words: Array.from(dedupMap.values()),
    });
  } catch (err) {
    console.error('[extract-vocab] fatal error:', err);
    return NextResponse.json({ error: 'שגיאה בעיבוד הקובץ. נסה שוב.' }, { status: 500 });
  }
}
