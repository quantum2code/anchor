import { createClient } from "@supabase/supabase-js";
import { env } from "@anchor/env/web";

const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY;

export const supabase = createClient(supabaseUrl, supabaseKey);
export const storageBucket = env.VITE_SUPABASE_STORAGE_BUCKET;
