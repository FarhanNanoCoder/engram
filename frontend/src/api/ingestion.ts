import type { JobOut } from '../types/api';
import { postJson, request } from './client';

export const listJobs = () => request<JobOut[]>('/ingestion');

export const retryJob = (jobId: string) => postJson<JobOut>(`/ingestion/${jobId}/retry`);
