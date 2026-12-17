import zlib from 'zlib';
import api, { route } from '@forge/api';

function extractDocxText(buffer) {
  const chunks = [];
  let offset = 0;

  while (offset < buffer.length - 30) {
    if (buffer.readUInt32LE(offset) === 0x04034b50) {
      const compression = buffer.readUInt16LE(offset + 8);
      const compSize = buffer.readUInt32LE(offset + 18);
      const nameLen = buffer.readUInt16LE(offset + 26);
      const extraLen = buffer.readUInt16LE(offset + 28);
      const fileName = buffer.slice(offset + 30, offset + 30 + nameLen).toString('utf8');
      const dataStart = offset + 30 + nameLen + extraLen;

      if (fileName.endsWith('.xml') && compSize > 0 && dataStart + compSize <= buffer.length) {
        const rawData = buffer.slice(dataStart, dataStart + compSize);
        try {
          const xml = compression === 8 ? zlib.inflateRawSync(rawData).toString('utf8') : rawData.toString('utf8');
          const clean = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          if (clean) chunks.push(clean);
        } catch (_) {}
      }
      offset = dataStart + compSize;
    } else {
      offset += 1;
    }
  }
  return chunks.join('\n');
}

function extractPdfText(buffer) {
  const raw = buffer.toString('latin1');
  const texts = [];

  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRegex.exec(raw)) !== null) {
    const streamBuf = Buffer.from(match[1], 'latin1');
    let decoded = match[1];
    try {
      decoded = zlib.inflateSync(streamBuf).toString('latin1');
    } catch (_) {}

    const literalMatches = decoded.matchAll(/\(([^()\\]{2,})\)/g);
    for (const m of literalMatches) {
      texts.push(m[1]);
    }
  }

  if (texts.length === 0) {
    const asciiMatches = raw.match(/[A-Za-z0-9_@:/=+.-]{8,}/g) || [];
    texts.push(asciiMatches.join(' '));
  }

  return texts.join(' ');
}

export async function extractAttachmentsText(attachments = []) {
  let combined = '';

  for (const att of attachments) {
    if (!att.id || att.size > 1500000) continue;
    const name = (att.filename || '').toLowerCase();

    const isPlainText = /\.(env|txt|json|log|yml|yaml|js|ts|py|md|cfg|ini|csv|xml|html)$/i.test(name)
      || (att.mimeType || '').startsWith('text/');
    const isDocx = name.endsWith('.docx');
    const isPdf = name.endsWith('.pdf');

    if (!isPlainText && !isDocx && !isPdf) continue;

    try {
      const fileRes = await api.asApp().requestJira(
        route`/rest/api/3/attachment/content/${att.id}`
      );
      if (!fileRes.ok) continue;

      if (isPlainText) {
        const text = await fileRes.text();
        combined += `\n[Attachment: ${att.filename}]\n${text}`;
      } else {
        const arrayBuf = await fileRes.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        const extracted = isDocx ? extractDocxText(buf) : extractPdfText(buf);
        if (extracted) {
          combined += `\n[Attachment: ${att.filename}]\n${extracted}`;
        }
      }
    } catch (err) {
      console.log(`Attachment read error (${att.filename}):`, err.message);
    }
  }

  return combined;
}
