const MAX_CHUNK_LEN = 450; // MyMemory anonymous limit is ~500 chars/query
const MAX_TOTAL_LEN = 4000; // กันเอกสารยาวเกินไปจนใช้เวลานาน/ชนโควตารายวัน

function decodeEntities(str) {
  return str
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

// แบ่งข้อความเป็นย่อหน้า แล้วแบ่งย่อหน้าที่ยาวเกินเป็นประโยคๆ เพื่อไม่ให้เกินลิมิตของ API แปลภาษา
export function splitIntoChunks(text, maxLen = MAX_CHUNK_LEN) {
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return paragraphs.map((para) => {
    if (para.length <= maxLen) return [para];
    const sentences = para.match(/[^.!?]+[.!?]+(\s+|$)|[^.!?]+$/g) || [para];
    const chunks = [];
    let buf = '';
    for (const s of sentences) {
      if (buf && (buf + s).length > maxLen) {
        chunks.push(buf.trim());
        buf = '';
      }
      buf += s;
    }
    if (buf.trim()) chunks.push(buf.trim());
    return chunks;
  });
}

async function translateChunk(text, source, target, fetchImpl = fetch) {
  const url = new URL('https://api.mymemory.translated.net/get');
  url.searchParams.set('q', text);
  url.searchParams.set('langpair', `${source}|${target}`);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`translate api http ${res.status}`);
    const data = await res.json();
    const translated = data?.responseData?.translatedText;
    if (!translated) throw new Error('no translation returned');
    return decodeEntities(translated);
  } finally {
    clearTimeout(timeout);
  }
}

// แปลข้อความยาวๆ ทั้งก้อน คงย่อหน้าเดิมไว้ ให้อ่านง่าย
export async function translateDocument(text, source, target, fetchImpl = fetch) {
  const clipped = text.length > MAX_TOTAL_LEN;
  const input = clipped ? text.slice(0, MAX_TOTAL_LEN) : text;
  const paragraphChunks = splitIntoChunks(input);

  const translatedParagraphs = [];
  for (const chunks of paragraphChunks) {
    const translatedChunks = [];
    for (const chunk of chunks) {
      const t = await translateChunk(chunk, source, target, fetchImpl);
      translatedChunks.push(t);
      await new Promise((r) => setTimeout(r, 150));
    }
    translatedParagraphs.push(translatedChunks.join(' '));
  }
  return { translatedText: translatedParagraphs.join('\n\n'), clipped };
}
