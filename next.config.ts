import { withWorkflow } from 'workflow/next';
export default withWorkflow({
  async rewrites() {
    return { beforeFiles: [{ source: '/api/judge/1c7db54d-51fb-47de-ad39-23e5be079a50/:action', destination: '/api/fixture-worker/1c7db54d-51fb-47de-ad39-23e5be079a50/:action' }], afterFiles: [], fallback: [] };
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
