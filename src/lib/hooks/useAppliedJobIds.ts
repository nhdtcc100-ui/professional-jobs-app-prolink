import { useState, useEffect } from 'react';
import { supabase } from '../supabase';

const CACHE_KEY = (userId: string) => `prolink_applied_jobs_${userId}`;

/**
 * Tracks the set of job IDs the current user has already applied to.
 * Hydrates from localStorage immediately, refreshes from Supabase `job_applications`,
 * and stays synchronized in real time via `prolink_application_sent` events.
 */
export function useAppliedJobIds(userId?: string | null): Set<string> {
  const [appliedIds, setAppliedIds] = useState<Set<string>>(() => {
    if (!userId || typeof window === 'undefined') return new Set();
    try {
      const raw = localStorage.getItem(CACHE_KEY(userId));
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    if (!userId) {
      setAppliedIds(new Set());
      return;
    }
    let active = true;

    const persist = (ids: Set<string>) => {
      try {
        localStorage.setItem(CACHE_KEY(userId), JSON.stringify(Array.from(ids)));
      } catch {}
    };

    const load = async () => {
      try {
        const { data } = await (supabase as any)
          .from('job_applications')
          .select('job_id')
          .eq('applicant_id', userId);
        if (!active || !Array.isArray(data)) return;
        const next = new Set<string>(data.map((r: any) => String(r.job_id)).filter(Boolean));
        setAppliedIds(next);
        persist(next);
      } catch {}
    };
    load();

    const onSent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const jobId = detail?.job_id || detail?.jobId;
      if (!jobId) return;
      setAppliedIds(prev => {
        if (prev.has(jobId)) return prev;
        const next = new Set(prev);
        next.add(jobId);
        persist(next);
        return next;
      });
    };

    window.addEventListener('prolink_application_sent', onSent);
    return () => {
      active = false;
      window.removeEventListener('prolink_application_sent', onSent);
    };
  }, [userId]);

  return appliedIds;
}
