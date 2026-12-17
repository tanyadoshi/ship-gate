import api, { route } from '@forge/api';
import { scanForSecrets } from './secretScanner';
import { extractAttachmentsText } from './attachmentReader';

function extractPlainText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.text) return node.text + ' ';
  if (node.attrs?.url) return node.attrs.url + ' ';
  if (Array.isArray(node.content)) {
    return node.content.map(extractPlainText).join(' ');
  }
  return '';
}

function stripHtml(html) {
  return (html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function rovoAudit(payload, context) {
  try {
    const rawKey = typeof payload === 'string'
      ? payload
      : (payload?.issueKey || payload?.parameters?.issueKey || context?.jira?.issueKey || 'MC-42');

    const issueKey = String(rawKey).trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]+-\d+$/.test(issueKey)) {
      return JSON.stringify({ status: 'ERROR', message: 'Invalid Jira issue key format (expected e.g. MC-42).' });
    }

    const response = await api.asApp().requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,description,comment,attachment`
    );

    const data = await response.json();

    const summary = data.fields?.summary || '';
    const descriptionText = extractPlainText(data.fields?.description).trim();
    const commentsList = data.fields?.comment?.comments || [];
    const userCommentsText = commentsList
      .map((c) => extractPlainText(c.body))
      .filter((txt) => !txt.includes('[ShipGate Security Alert]'))
      .join('\n');

    const attachmentsText = await extractAttachmentsText(data.fields?.attachment || []);
    const fullText = `${summary}\n${descriptionText}\n${userCommentsText}\n${attachmentsText}`;

    const secretsFound = scanForSecrets(fullText);

    let confluenceDoc = null;
    try {
      const listRes = await api.asApp().requestConfluence(
        route`/wiki/api/v2/pages?limit=50&sort=-created-date&body-format=storage`
      );
      if (listRes.ok) {
        const listData = await listRes.json();
        const pages = listData.results || [];
        const target = pages.find((p) => p.title?.toLowerCase().includes('checklist'));
        if (target) {
          confluenceDoc = {
            title: target.title,
            content: stripHtml(target.body?.storage?.value).slice(0, 250)
          };
        }
      }
    } catch (e) {
      console.log('Confluence skip:', e);
    }

    let score = 100;
    const warnings = [];
    if (secretsFound.length > 0) {
      score -= 60;
      warnings.push(`${secretsFound.length} potential secret/credential leak(s) detected!`);
    }
    if (descriptionText.length < 15) {
      score -= 20;
      warnings.push('Ticket description is missing or too short.');
    }
    if (!confluenceDoc) {
      score -= 15;
      warnings.push('No linked Confluence Review/Release Checklist found.');
    } else if (/\b(?:pending|todo|failed|not done|incomplete)\b/i.test(confluenceDoc.content)) {
      score -= 25;
      warnings.push('Confluence Review Checklist has pending/incomplete items!');
    }

    score = Math.max(0, score);
    const status = (secretsFound.length > 0 || score < 50)
      ? 'BLOCKED — HIGH RISK'
      : (score < 85 ? 'NEEDS REVIEW' : 'READY TO SHIP');

    return JSON.stringify({
      issueKey,
      summary,
      status,
      shipConfidenceScore: `${score}%`,
      leakedSecretsCount: secretsFound.length,
      leakedSecrets: secretsFound.map((s) => `${s.type}: ${s.maskedValue} (${s.confidence})`),
      confluenceChecklist: confluenceDoc ? confluenceDoc.title : 'None linked',
      warnings
    });
  } catch (err) {
    return JSON.stringify({ status: 'ERROR', message: err?.message || 'Audit failed' });
  }
}
