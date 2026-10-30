import { parseExtraHosts } from './allowlist';
import { handleRequest } from './handler';
import { D1FilterStore } from './store';

export interface Env {
  DB: D1Database;
  EXTRA_YOUTRACK_HOSTS?: string;
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, {
      store: new D1FilterStore(env.DB),
      fetch: (input, init) => fetch(input, init),
      extraHosts: parseExtraHosts(env.EXTRA_YOUTRACK_HOSTS),
    });
  },
} satisfies ExportedHandler<Env>;
