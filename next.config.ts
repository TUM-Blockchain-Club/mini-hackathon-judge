import { withWorkflow } from 'workflow/next';
export default withWorkflow({
  async rewrites() {
    return { beforeFiles: [{ source: '/api/judge/d2f3cd84-a2b5-4058-8749-cba4256b2c57/:action', destination: '/api/fixture-worker/d2f3cd84-a2b5-4058-8749-cba4256b2c57/:action' }], afterFiles: [], fallback: [] };
  },
  async redirects() {
    return [
      { source: '/signup', destination: '/submit#signup', permanent: false },
      { source: '/login', destination: '/submit#login', permanent: false },
      ...['/', '/team', '/rules'].map((source) => ({
        source,
        destination: '/submit',
        permanent: true,
      })),
    ];
  },
  poweredByHeader: false,
  devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
});
