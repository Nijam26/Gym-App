// Zod 4 checks for eval support and can compile object validators with
// `new Function`. Strict CSP correctly blocks both, producing noisy
// securitypolicyviolation reports. Runtime validation gives the same results
// in Zod's interpreter, so disable only the eval-based JIT path.
import { z } from 'zod/v4';

z.config({ jitless: true });

export { z };
