import React, { useState, useEffect } from 'react';
import { apiClient } from '@/api/api-client.ts';

interface RecoveryCandidate {
  project_id: number;
  project_name: string;
  backup_path: string;
  backup_time: string;
}

interface RecoveryPromptProps {
  onRecover: (projectId: number) => void;
  onDismiss: () => void;
}

export const RecoveryPrompt: React.FC<RecoveryPromptProps> = ({ onRecover, onDismiss }) => {
  const [candidates, setCandidates] = useState<RecoveryCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recovering, setRecovering] = useState<number | null>(null);

  useEffect(() => {
    checkRecovery();
  }, []);

  const checkRecovery = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.getRecoveryCandidates();
      const candidates: RecoveryCandidate[] = result.candidates?.map((c: any) => ({
        ...c,
        project_id: Number(c.project_id),
        backup_time: c.backup_time || '',
      })) || [];
      setCandidates(candidates);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to check recovery');
    } finally {
      setLoading(false);
    }
  };

  const handleRecover = async (projectId: number) => {
    setRecovering(projectId);
    setError(null);
    try {
      onRecover(projectId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recovery failed');
      setRecovering(null);
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleString();
    } catch {
      return dateStr;
    }
  };

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
        <div className="bg-[#1a1d23] border border-white/10 rounded-lg p-6 max-w-md w-full mx-4">
          <div className="flex items-center gap-3">
            <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
            <span className="text-sm text-white/80">Checking for recoverable projects...</span>
          </div>
        </div>
      </div>
    );
  }

  if (candidates.length === 0) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-[#1a1d23] border border-white/10 rounded-lg p-6 max-w-lg w-full mx-4">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-8 h-8 rounded-full bg-amber-500/20 flex items-center justify-center">
            <span className="text-amber-400 text-lg">⚠</span>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white/90">Unsaved Changes Detected</h3>
            <p className="text-xs text-white/50 mt-0.5">
              {candidates.length} project(s) have unsaved changes from a previous session
            </p>
          </div>
        </div>

        <div className="space-y-2 max-h-60 overflow-y-auto mb-4">
          {candidates.map((candidate) => (
            <div
              key={candidate.project_id}
              className="p-3 rounded bg-white/[0.03] border border-white/5"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium text-white/80">
                    {candidate.project_name}
                  </div>
                  <div className="text-[10px] text-white/40 mt-0.5">
                    Last backup: {formatDate(candidate.backup_time)}
                  </div>
                </div>
                <button
                  onClick={() => handleRecover(candidate.project_id)}
                  disabled={recovering === candidate.project_id}
                  className="px-3 py-1.5 text-[10px] rounded bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  {recovering === candidate.project_id ? 'Recovering...' : 'Recover'}
                </button>
              </div>
            </div>
          ))}
        </div>

        {error && (
          <div className="mb-3 p-2 rounded bg-red-500/10 border border-red-500/20 text-red-400 text-[10px]">
            {error}
          </div>
        )}

        <div className="flex gap-2">
          <button
            onClick={onDismiss}
            className="flex-1 px-3 py-2 text-xs rounded bg-white/5 hover:bg-white/10 text-white/60 transition-colors"
          >
            Dismiss
          </button>
          <button
            onClick={checkRecovery}
            className="px-3 py-2 text-xs rounded bg-white/5 hover:bg-white/10 text-white/60 transition-colors"
          >
            Refresh
          </button>
        </div>
      </div>
    </div>
  );
};
