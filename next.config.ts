import { withWorkflow } from 'workflow/next';
export default withWorkflow({
  async rewrites() {
    return { beforeFiles: [{ source: '/api/judge/cc1496b7-03ff-49c3-b512-a6b1d60e7b15/:action', destination: '/api/fixture-worker/cc1496b7-03ff-49c3-b512-a6b1d60e7b15/:action' }], afterFiles: [], fallback: [] };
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
