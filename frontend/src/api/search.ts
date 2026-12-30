import type { SearchRequest, SearchResponse } from '../types/api';
import { postJson } from './client';

export const search = (payload: SearchRequest) => postJson<SearchResponse>('/search', payload);
