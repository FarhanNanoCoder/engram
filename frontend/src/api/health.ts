import type { Health } from '../types/api';
import { request } from './client';

export const getHealth = () => request<Health>('/health');
