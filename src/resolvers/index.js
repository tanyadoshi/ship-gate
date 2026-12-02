import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';

const resolver = new Resolver();

resolver.define('analyzeTicket', async (req) => {
  // 1. Jis ticket par user khada hai, uski key nikalo (jaise MC-42)
  const issueKey = req.context.extension.issue.key;

  // 2. Jira REST API se us ticket ka Title, Description aur Comments mangwao
  const response = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,comment`
  );
  const data = await response.json();

  const summary = data.fields?.summary || 'No title';
  // Poora ticket data ko plain text mein convert kar rahe hain scan karne ke liye
  const fullText = JSON.stringify({
    summary: data.fields?.summary,
    description: data.fields?.description,
    comments: data.fields?.comment?.comments || []
  });

  return {
    issueKey,
    summary,
    characterCount: fullText.length,
    rawText: fullText
  };
});

export const handler = resolver.getDefinitions();
