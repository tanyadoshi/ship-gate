import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Text, Strong, Box } from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [ticketInfo, setTicketInfo] = useState(null);

  useEffect(() => {
    invoke('analyzeTicket').then(setTicketInfo);
  }, []);

  if (!ticketInfo) {
    return <Text>Scanning ticket context...</Text>;
  }

  return (
    <Box>
      <Text><Strong>Ticket Detected:</Strong> {ticketInfo.issueKey}</Text>
      <Text><Strong>Title:</Strong> {ticketInfo.summary}</Text>
      <Text><Strong>Scanned Characters:</Strong> {ticketInfo.characterCount} chars</Text>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
