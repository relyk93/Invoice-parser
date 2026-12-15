import { createClientComponentClient } from "@supabase/auth-helpers-nextjs";

// Browser client — syncs session via cookies (works with middleware refresh)
export const supabase = createClientComponentClient();
