import React, { useState, useEffect } from 'react';
import { Box, Text } from 'ink';
import Spinner from 'ink-spinner';
import TextInput from 'ink-text-input';
import type { SetupData, DatabaseConfig, AdminUserData } from '../types.js';

type SetupStep =
  | 'db_host'
  | 'db_port'
  | 'db_user'
  | 'db_password'
  | 'db_name'
  | 'admin_name'
  | 'admin_email'
  | 'admin_password'
  | 'admin_confirm'
  | 'processing'
  | 'done';

interface SetupModeProps {
  onComplete: (success: boolean, message: string) => void;
}

export const SetupMode: React.FC<SetupModeProps> = ({ onComplete }) => {
  const [step, setStep] = useState<SetupStep>('db_host');
  const [dbConfig, setDbConfig] = useState<DatabaseConfig>({
    host: 'localhost',
    port: '5432',
    user: 'postgres',
    password: '',
    database: 'fullstack_mono'
  });
  const [adminData, setAdminData] = useState<AdminUserData>({
    name: '',
    email: '',
    password: ''
  });
  const [currentInput, setCurrentInput] = useState('');
  const [statusMessages, setStatusMessages] = useState<string[]>([]);

  // Set default values for inputs
  useEffect(() => {
    if (step === 'db_host') setCurrentInput(dbConfig.host);
    else if (step === 'db_port') setCurrentInput(dbConfig.port);
    else if (step === 'db_user') setCurrentInput(dbConfig.user);
    else if (step === 'db_name') setCurrentInput(dbConfig.database);
    else setCurrentInput('');
  }, [step]);

  const handleSubmit = async () => {
    switch (step) {
      case 'db_host':
        setDbConfig({ ...dbConfig, host: currentInput || 'localhost' });
        setStep('db_port');
        break;
      case 'db_port':
        setDbConfig({ ...dbConfig, port: currentInput || '5432' });
        setStep('db_user');
        break;
      case 'db_user':
        setDbConfig({ ...dbConfig, user: currentInput || 'postgres' });
        setStep('db_password');
        break;
      case 'db_password':
        setDbConfig({ ...dbConfig, password: currentInput });
        setStep('db_name');
        break;
      case 'db_name':
        setDbConfig({ ...dbConfig, database: currentInput || 'fullstack_mono' });
        setStep('admin_name');
        break;
      case 'admin_name':
        if (!currentInput.trim()) return;
        setAdminData({ ...adminData, name: currentInput });
        setStep('admin_email');
        break;
      case 'admin_email':
        if (!currentInput.includes('@')) return;
        setAdminData({ ...adminData, email: currentInput });
        setStep('admin_password');
        break;
      case 'admin_password':
        if (currentInput.length < 8) return;
        setAdminData({ ...adminData, password: currentInput });
        setStep('admin_confirm');
        break;
      case 'admin_confirm':
        if (currentInput !== adminData.password) {
          setCurrentInput('');
          return;
        }
        setStep('processing');
        break;
    }
    if (step !== 'admin_confirm') {
      setCurrentInput('');
    }
  };

  useEffect(() => {
    if (step === 'processing') {
      performSetup();
    }
  }, [step]);

  const performSetup = async () => {
    try {
      const { runSetup } = await import('../utils/setup.js');

      const setupData: SetupData = {
        db: dbConfig,
        admin: adminData
      };

      await runSetup(setupData, (message: string) => {
        setStatusMessages(prev => [...prev, message]);
      });

      setStep('done');
      setTimeout(() => {
        onComplete(true, 'Setup completed successfully!');
      }, 2000);
    } catch (error) {
      onComplete(false, `Setup failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const renderDbSummary = () => (
    <Box flexDirection="column" marginBottom={1}>
      {dbConfig.host && step !== 'db_host' && (
        <Text dimColor>Host: {dbConfig.host}</Text>
      )}
      {dbConfig.port && step !== 'db_port' && step !== 'db_host' && (
        <Text dimColor>Port: {dbConfig.port}</Text>
      )}
      {dbConfig.user && !['db_host', 'db_port', 'db_user'].includes(step) && (
        <Text dimColor>User: {dbConfig.user}</Text>
      )}
      {dbConfig.password && !['db_host', 'db_port', 'db_user', 'db_password'].includes(step) && (
        <Text dimColor>Password: {'•'.repeat(dbConfig.password.length)}</Text>
      )}
      {dbConfig.database && !['db_host', 'db_port', 'db_user', 'db_password', 'db_name'].includes(step) && (
        <Text dimColor>Database: {dbConfig.database}</Text>
      )}
    </Box>
  );

  const renderAdminSummary = () => (
    <Box flexDirection="column" marginBottom={1}>
      {adminData.name && !['admin_name'].includes(step) && (
        <Text dimColor>Name: {adminData.name}</Text>
      )}
      {adminData.email && !['admin_name', 'admin_email'].includes(step) && (
        <Text dimColor>Email: {adminData.email}</Text>
      )}
    </Box>
  );

  return (
    <Box flexDirection="column" padding={1}>
      <Box marginBottom={1}>
        <Text bold color="green">🚀 Initial Setup</Text>
      </Box>

      <Box marginBottom={1}>
        <Text dimColor>━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━</Text>
      </Box>

      {/* Database Configuration Steps */}
      {['db_host', 'db_port', 'db_user', 'db_password', 'db_name'].includes(step) && (
        <Box flexDirection="column">
          <Box marginBottom={1}>
            <Text bold color="cyan">📦 Database Configuration</Text>
          </Box>
          {renderDbSummary()}
        </Box>
      )}

      {step === 'db_host' && (
        <Box>
          <Text color="cyan">Host: </Text>
          <TextInput
            value={currentInput}
            onChange={setCurrentInput}
            onSubmit={handleSubmit}
            placeholder="localhost"
          />
        </Box>
      )}

      {step === 'db_port' && (
        <Box>
          <Text color="cyan">Port: </Text>
          <TextInput
            value={currentInput}
            onChange={setCurrentInput}
            onSubmit={handleSubmit}
            placeholder="5432"
          />
        </Box>
      )}

      {step === 'db_user' && (
        <Box>
          <Text color="cyan">User: </Text>
          <TextInput
            value={currentInput}
            onChange={setCurrentInput}
            onSubmit={handleSubmit}
            placeholder="postgres"
          />
        </Box>
      )}

      {step === 'db_password' && (
        <Box>
          <Text color="cyan">Password: </Text>
          <TextInput
            value={currentInput}
            onChange={setCurrentInput}
            onSubmit={handleSubmit}
            placeholder="Enter password"
            mask="•"
          />
        </Box>
      )}

      {step === 'db_name' && (
        <Box>
          <Text color="cyan">Database: </Text>
          <TextInput
            value={currentInput}
            onChange={setCurrentInput}
            onSubmit={handleSubmit}
            placeholder="fullstack_mono"
          />
        </Box>
      )}

      {/* Admin User Steps */}
      {['admin_name', 'admin_email', 'admin_password', 'admin_confirm'].includes(step) && (
        <Box flexDirection="column">
          <Box marginBottom={1}>
            <Text bold color="cyan">👤 Admin User Configuration</Text>
          </Box>
          {renderAdminSummary()}
        </Box>
      )}

      {step === 'admin_name' && (
        <Box>
          <Text color="cyan">Name: </Text>
          <TextInput
            value={currentInput}
            onChange={setCurrentInput}
            onSubmit={handleSubmit}
            placeholder="Admin name"
          />
        </Box>
      )}

      {step === 'admin_email' && (
        <Box>
          <Text color="cyan">Email: </Text>
          <TextInput
            value={currentInput}
            onChange={setCurrentInput}
            onSubmit={handleSubmit}
            placeholder="admin@example.com"
          />
        </Box>
      )}

      {step === 'admin_password' && (
        <Box flexDirection="column">
          <Box marginBottom={1}>
            <Text dimColor>Minimum 8 characters</Text>
          </Box>
          <Box>
            <Text color="cyan">Password: </Text>
            <TextInput
              value={currentInput}
              onChange={setCurrentInput}
              onSubmit={handleSubmit}
              placeholder="••••••••"
              mask="•"
            />
          </Box>
        </Box>
      )}

      {step === 'admin_confirm' && (
        <Box>
          <Text color="cyan">Confirm password: </Text>
          <TextInput
            value={currentInput}
            onChange={setCurrentInput}
            onSubmit={handleSubmit}
            placeholder="••••••••"
            mask="•"
          />
        </Box>
      )}

      {step === 'processing' && (
        <Box flexDirection="column">
          {statusMessages.map((msg, i) => (
            <Box key={i} marginBottom={1}>
              <Text color="green">✓ {msg}</Text>
            </Box>
          ))}
          <Box>
            <Text color="yellow">
              <Spinner type="dots" />
              {' '}Processing...
            </Text>
          </Box>
        </Box>
      )}

      {step === 'done' && (
        <Box flexDirection="column">
          {statusMessages.map((msg, i) => (
            <Box key={i} marginBottom={1}>
              <Text color="green">✓ {msg}</Text>
            </Box>
          ))}
          <Box marginTop={1}>
            <Text bold color="green">🎉 Setup complete!</Text>
          </Box>
        </Box>
      )}
    </Box>
  );
};
