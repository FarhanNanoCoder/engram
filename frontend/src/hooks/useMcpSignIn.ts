import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { startMcpOAuth } from '../api/mcp';
import type { McpServerOut } from '../types/api';
import { useInvalidateMcpServers } from './useInvalidateMcpServers';

const POLL_MS = 2000;
const GIVE_UP_MS = 5 * 60 * 1000;

/** Opens the authorization page in a new tab and polls until the backend has handled the callback. */
export function useMcpSignIn({ id, status, last_checked_at }: McpServerOut) {
  const invalidate = useInvalidateMcpServers();
  const [attempt, setAttempt] = useState<{ url: string; checkedAt: string | null }>();
  const start = useMutation({ mutationFn: startMcpOAuth });
  // the callback stamps last_checked_at whether it succeeds or not
  const waiting = !!attempt && status === 'needs_auth' && attempt.checkedAt === last_checked_at;

  useEffect(() => {
    if (!waiting) return;
    const poll = setInterval(invalidate, POLL_MS);
    const stop = setTimeout(() => setAttempt(undefined), GIVE_UP_MS);
    return () => {
      clearInterval(poll);
      clearTimeout(stop);
    };
    // invalidate is a new function on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);

  const connect = () => {
    // opened during the click so popup blockers allow it
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    setAttempt(undefined);
    start.mutate(id, {
      onSuccess: ({ authorization_url: url }) => {
        // the blank tab shares our origin, so never send it to a javascript: URL
        if (!/^https?:/i.test(url)) {
          tab?.close();
          toast.error('The server sent an invalid sign-in address.');
          return;
        }
        if (tab) tab.location.href = url;
        setAttempt({ url, checkedAt: last_checked_at });
      },
      onError: (error) => {
        tab?.close();
        toast.error(error.message);
        return invalidate();
      },
    });
  };

  return { connect, starting: start.isPending, url: waiting ? attempt.url : undefined };
}
