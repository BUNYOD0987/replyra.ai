import React, { useState } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import type { Mode, ModeOption } from '../types.js';

interface ModeSelectorProps {
  onSelect: (mode: Mode) => void;
}

const modes = [
  {
    label: '🚀 Initial Setup (DB + Admin User)',
    value: 'setup' as Mode,
  },
  {
    label: '🚪 Exit',
    value: 'exit' as Mode,
  }
];

export const ModeSelector: React.FC<ModeSelectorProps> = ({ onSelect }) => {
  const handleSelect = (item: { label: string; value: Mode }) => {
    onSelect(item.value);
  };

  return (
    <Box flexDirection="column" padding={1}>
      <Box marginBottom={1}>
        <Text bold color="cyan">
          ╔══════════════════════════════════════════╗
        </Text>
      </Box>
      <Box marginBottom={1}>
        <Text bold color="cyan">
          ║      Project Management CLI Tool        ║
        </Text>
      </Box>
      <Box marginBottom={1}>
        <Text bold color="cyan">
          ╚══════════════════════════════════════════╝
        </Text>
      </Box>

      <Box marginTop={1} marginBottom={1}>
        <Text dimColor>Select a mode to continue:</Text>
      </Box>

      <SelectInput items={modes} onSelect={handleSelect} />
    </Box>
  );
};
