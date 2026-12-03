export const IPC_CHANNELS = {
  execute: 'examforge:db:execute',
  select: 'examforge:db:select',
  transaction: 'examforge:db:transaction',
  export: 'examforge:db:export',
  info: 'examforge:db:info',
  saveBackup: 'examforge:db:save-backup',
  saveText: 'examforge:files:save-text',
} as const;
