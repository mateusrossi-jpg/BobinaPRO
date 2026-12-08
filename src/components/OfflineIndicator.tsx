import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../lib/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-20 md:bottom-6 left-4 z-40 flex items-center gap-2 rounded-lg bg-zinc-900 dark:bg-zinc-800 border border-amber-600/50 px-3.5 py-2 text-xs font-semibold text-amber-300 shadow-lg"
    >
      <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
      <span>Modo Offline — Banco local e calculadoras ativos</span>
    </div>
  );
};
