import { withWorkflow } from 'workflow/next';
export default withWorkflow({
  async rewrites() {
    return { beforeFiles: [{ source: '/api/judge/7de0e007-eb85-4792-b822-82081b2e9dca/:action', destination: '/api/fixture-worker/7de0e007-eb85-4792-b822-82081b2e9dca/:action' }], afterFiles: [], fallback: [] };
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
