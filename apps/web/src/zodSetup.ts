import { z } from 'zod';

// Zod speeds itself up with generated code, which the page's security policy refuses. This runs before any schema does.
z.config({ jitless: true });
