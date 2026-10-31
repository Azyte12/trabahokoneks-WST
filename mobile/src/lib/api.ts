import { ApiClient } from './client';
import { serverOrigin } from './config';
import { sessionStorage } from './storage';

export const api = new ApiClient(serverOrigin, sessionStorage, fetch, __DEV__);
