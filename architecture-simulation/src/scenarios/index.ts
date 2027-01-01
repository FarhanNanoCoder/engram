import type { Scenario } from '../engine/types.ts';
import { artifacts } from './artifacts.ts';
import { edgeCases } from './edgeCases.ts';
import { ingestGithub } from './ingestGithub.ts';
import { ingestFailure, ingestUpload } from './ingestUpload.ts';
import { mcp } from './mcp.ts';
import { memoryUpdate } from './memoryUpdate.ts';
import { newChat } from './newChat.ts';
import { resume } from './resume.ts';
import { retry } from './retry.ts';
import { thinkingOff, thinkingOn } from './thinking.ts';

export const scenarios: Scenario[] = [newChat, resume, memoryUpdate, thinkingOn, thinkingOff, edgeCases, retry, ingestUpload, ingestFailure, ingestGithub, mcp, artifacts];
