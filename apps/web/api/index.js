// The whole API as one Vercel function. `pnpm --filter @tonelab/api build:vercel` makes the bundle.
import server from '../.server/vercel.cjs';

export default server.default;
