import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { scanForSecrets } from './secretScanner';
import { extractAttachmentsText } from './attachmentReader';

const resolver = new Resolver();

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

// Core Shared Audit Engine (Used by UI Panel, Background Trigger, and Rovo AI Agent)
async function performAudit(issueKey) {
    const response = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,comment,attachment`
  );

  const data = await response.json();

  const summary = data.fields?.summary || '';
  const descriptionText = extractPlainText(data.fields?.description).trim();
  const commentsList = data.fields?.comment?.comments || [];

  // Ignore ShipGate's own automated alert comments while scanning
  const userCommentsText = commentsList
    .map((c) => extractPlainText(c.body))
    .filter((txt) => !txt.includes('[ShipGate Security Alert]'))
    .join('\n');

  const attachmentsText = await extractAttachmentsText(data.fields?.attachment || []);
  const fullText = `${summary}\n${descriptionText}\n${userCommentsText}\n${attachmentsText}`;

  const secretsFound = scanForSecrets(fullText);

  // Fetch Confluence Checklist
  let confluenceDoc = null;
  const rawFieldsString = JSON.stringify(data.fields || {});
  const pageMatch = rawFieldsString.match(/\/pages\/(\d+)/);

  try {
    const listRes = await api.asApp().requestConfluence(
      route`/wiki/api/v2/pages?limit=50&sort=-created-date&body-format=storage`
    );
    if (listRes.ok) {
      const listData = await listRes.json();
      const pages = listData.results || [];
      const target = (pageMatch && pages.find((p) => p.id === pageMatch[1]))
        || pages.find((p) => p.title?.toLowerCase().includes('checklist'));

      if (target) {
        const rawHtml = target.body?.storage?.value || '';
        confluenceDoc = {
          title: target.title,
          content: stripHtml(rawHtml).slice(0, 250)
        };
      }
    }
  } catch (err) {
    console.log('Confluence fetch error:', err);
  }

  // Calculate Ship Confidence Score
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
  } else {
    const hasIncompleteTask = /\b(?:pending|todo|failed|not done|incomplete)\b/i.test(confluenceDoc.content);
    if (hasIncompleteTask) {
      score -= 25;
      warnings.push('Confluence Review Checklist has pending/incomplete items!');
    }
  }

  score = Math.max(0, score);

  let status = 'READY TO SHIP';
  if (secretsFound.length > 0 || score < 50) {
    status = 'BLOCKED — HIGH RISK';
  } else if (score < 85) {
    status = 'NEEDS REVIEW';
  }

  return {
    issueKey,
    summary,
    score,
    status,
    secretsFound,
    confluenceDoc,
    warnings,
    existingComments: commentsList.map((c) => extractPlainText(c.body))
  };
}

// 1. UI Panel Resolver
resolver.define('analyzeTicket', async (req) => {
  const issueKey = req.context.extension.issue.key;
  return await performAudit(issueKey);
});

// 2. Background Trigger: Runs automatically whenever a Jira issue is updated
export async function onIssueUpdated(event) {
  const issueKey = event.issue?.key;
  if (!issueKey) return;

  const audit = await performAudit(issueKey);

  // Post automatic warning comment only if secrets are leaked and alert isn't already posted
  const alreadyAlerted = audit.existingComments.some((c) => c.includes('[ShipGate Security Alert]'));
  if (audit.secretsFound.length > 0 && !alreadyAlerted) {
    const secretSummary = audit.secretsFound
      .map((s) => `${s.type} (${s.maskedValue})`)
      .join(', ');

    const commentBody = {
      body: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: `[ShipGate Security Alert] Release BLOCKED (Confidence Score: ${audit.score}%). Potential credential leak detected: ${secretSummary}. Please rotate and remove sensitive values immediately.`
              }
            ]
          }
        ]
      }
    };

    await api.asApp().requestJira(
      route`/rest/api/3/issue/${issueKey}/comment`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(commentBody)
      }
    );
  }
}

// 3. Rovo AI Agent Action Handler
// 3. Rovo AI Agent Action Handler (Bulletproof with try-catch & clean summary)
// 3. Rovo AI Agent Action Handler (Zero-Crash Safe Wrapper)
export async function rovoAudit(payload, context) {
  try {
    console.log('Rovo payload:', JSON.stringify(payload));
    const rawKey = typeof payload === 'string'
      ? payload
      : (payload?.issueKey || payload?.parameters?.issueKey || context?.jira?.issueKey || 'MC-42');

    const issueKey = String(rawKey).trim().toUpperCase();
    const audit = await performAudit(issueKey);

    return JSON.stringify({
      issueKey: audit.issueKey,
      summary: audit.summary,
      status: audit.status,
      shipConfidenceScore: `${audit.score}%`,
      leakedSecretsCount: audit.secretsFound.length,
      leakedSecrets: audit.secretsFound.map((s) => `${s.type}: ${s.maskedValue} (${s.confidence})`),
      confluenceChecklist: audit.confluenceDoc ? audit.confluenceDoc.title : 'None linked',
      warnings: audit.warnings
    });
  } catch (err) {
    console.error('Rovo Audit Error:', err);
    return JSON.stringify({
      status: 'ERROR',
      message: err?.message || 'Unknown error during audit'
    });
  }
}



export const handler = resolver.getDefinitions();
