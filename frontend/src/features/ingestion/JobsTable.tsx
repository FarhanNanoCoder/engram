import { RotateCcw } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { MotionRow } from '@/components/MotionRow';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatDate } from '@/lib/format';
import type { JobOut } from '@/types/api';

interface Props {
  jobs: JobOut[];
  documentNames: Map<string, string>;
  retrying: boolean;
  onRetry: (jobId: string) => void;
}

export function JobsTable({ jobs, documentNames, retrying, onRetry }: Props) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {['Document', 'Status', 'Stage', 'Retries', 'Created', 'Error', 'Actions'].map((heading) => (
            <TableHead key={heading} scope="col">
              {heading}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        <AnimatePresence initial={false}>
          {jobs.map((job) => (
            <MotionRow key={job.id}>
              <TableCell className="max-w-64 truncate font-medium">
                {documentNames.get(job.document_id) ?? job.document_id.slice(0, 8)}
              </TableCell>
              <TableCell>
                <StatusBadge status={job.status} />
              </TableCell>
              <TableCell className="text-muted-foreground">{job.stage ?? '-'}</TableCell>
              <TableCell className="tabular-nums">
                {job.retry_count}/{job.max_retries}
              </TableCell>
              <TableCell className="text-muted-foreground">{formatDate(job.created_at)}</TableCell>
              <TableCell className="text-destructive max-w-72 text-xs whitespace-normal">{job.error_message}</TableCell>
              <TableCell>
                {job.status === 'FAILED' &&
                  (job.retry_count < job.max_retries ? (
                    <Button variant="outline" size="sm" disabled={retrying} onClick={() => onRetry(job.id)}>
                      <RotateCcw />
                      Retry
                    </Button>
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span tabIndex={0} className="inline-block">
                          <Button variant="outline" size="sm" disabled>
                            <RotateCcw />
                            Retry
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>Retry limit reached — use Reindex</TooltipContent>
                    </Tooltip>
                  ))}
              </TableCell>
            </MotionRow>
          ))}
        </AnimatePresence>
      </TableBody>
    </Table>
  );
}
