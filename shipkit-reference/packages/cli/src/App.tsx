import React, { useState } from 'react';
import { Box, Text } from 'ink';
import { ModeSelector } from './components/ModeSelector.js';
import { SetupMode } from './modes/SetupMode.js';
import type { Mode } from './types.js';

type AppState = 'menu' | 'running' | 'completed' | 'error';

export const App: React.FC = () => {
  const [state, setState] = useState<AppState>('menu');
  const [selectedMode, setSelectedMode] = useState<Mode | null>(null);
  const [message, setMessage] = useState<string>('');

  const handleModeSelect = (mode: Mode) => {
    if (mode === 'exit') {
      process.exit(0);
    }

    setSelectedMode(mode);
    setState('running');
  };

  const handleComplete = (success: boolean, msg: string) => {
    setMessage(msg);
    setState(success ? 'completed' : 'error');

    // Exit after showing message
    setTimeout(() => {
      process.exit(success ? 0 : 1);
    }, 2000);
  };

  return (
    <Box flexDirection="column">
      {state === 'menu' && <ModeSelector onSelect={handleModeSelect} />}

      {state === 'running' && selectedMode === 'setup' && (
        <SetupMode onComplete={handleComplete} />
      )}

      {state === 'completed' && (
        <Box flexDirection="column" padding={1}>
          <Text color="green">✓ {message}</Text>
        </Box>
      )}

      {state === 'error' && (
        <Box flexDirection="column" padding={1}>
          <Text color="red">✗ {message}</Text>
        </Box>
      )}
    </Box>
  );
};
