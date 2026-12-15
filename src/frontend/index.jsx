import React, { useEffect, useState, useCallback } from 'react';
import ForgeReconciler, { Text, Strong, Box, Badge, SectionMessage, Stack, Button } from '@forge/react';
import { invoke, events } from '@forge/bridge';

const App = () => {
  const [report, setReport] = useState(null);
  const [scanning, setScanning] = useState(false);

  const runScan = useCallback(async () => {
    setScanning(true);
    const res = await invoke('analyzeTicket');
    setReport(res);
    setScanning(false);
  }, []);

  useEffect(() => {
    runScan();
    // Jira ticket mein comment ya edit hote hi bina refresh kiye auto re-scan!
    const sub = events.on('JIRA_ISSUE_CHANGED', () => {
      runScan();
    });
    return () => {
      sub.then((unsubscribe) => unsubscribe());
    };
  }, [runScan]);

  if (!report) {
    return <Text>Scanning Jira & Confluence context...</Text>;
  }

  const isBlocked = report.status.startsWith('BLOCKED');
  const isWarning = report.status === 'NEEDS REVIEW';
  const badgeAppearance = isBlocked ? 'removed' : isWarning ? 'moved' : 'added';
  const messageAppearance = isBlocked ? 'error' : isWarning ? 'warning' : 'success';

  return (
    <Stack space="space.150">
      <Box>
        <Text>
          <Strong>ShipGate Status: </Strong>
          <Badge appearance={badgeAppearance}>{report.status}</Badge>
        </Text>
        <Text>
          <Strong>Ship Confidence Score: </Strong>{report.score}%
        </Text>
      </Box>

      <SectionMessage appearance={messageAppearance} title={`Pre-Ship Audit for ${report.issueKey}`}>
        {report.secretsFound.length > 0 ? (
          <Stack space="space.075">
            <Text><Strong>Leaked Credentials Detected:</Strong></Text>
            {report.secretsFound.map((item, idx) => (
              <Text key={idx}>
                • {item.type}: {item.maskedValue} ({item.confidence})
              </Text>
            ))}
          </Stack>
        ) : (
          <Text>No API keys, passwords, or secret tokens found.</Text>
        )}

        {report.confluenceDoc ? (
          <Stack space="space.050">
            <Text><Strong>Linked Confluence Doc:</Strong> {report.confluenceDoc.title}</Text>
            <Text>Checklist Context: {report.confluenceDoc.content}</Text>
          </Stack>
        ) : null}

        {report.warnings.length > 0 && (
          <Stack space="space.050">
            {report.warnings.map((w, idx) => (
              <Text key={idx}>• {w}</Text>
            ))}
          </Stack>
        )}
      </SectionMessage>

      <Button appearance="subtle" onClick={runScan} isDisabled={scanning}>
        {scanning ? 'Re-scanning...' : 'Re-scan Ticket & Confluence'}
      </Button>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
