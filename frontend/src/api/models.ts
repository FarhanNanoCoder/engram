import type { ModelsResponse } from '../types/api';
import { request } from './client';

export const listModels = () => request<ModelsResponse>('/models');
