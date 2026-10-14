// supabase/functions/delete-account/index.ts
// Secure, idempotent, 4-step account deletion workflow using trusted service-role operations.
// Follows Deno standard runtime for Supabase Edge Functions.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseServiceRoleKey || !supabaseAnonKey) {
      console.error('[delete-account] Missing required environment variables');
      return new Response(
        JSON.stringify({ error: 'SERVER_CONFIGURATION_ERROR' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 1. Authenticate caller using their JWT from Authorization header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'UNAUTHORIZED_MISSING_TOKEN' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const token = authHeader.replace('Bearer ', '').trim();
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    });

    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'UNAUTHORIZED_INVALID_TOKEN', details: authError?.message }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const userId = user.id;

    // 2. Initialize trusted administrative client (service_role)
    const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Step 1: Idempotency check - verify whether Auth identity already exists
    const { data: existingUser, error: getUserError } = await adminClient.auth.admin.getUserById(userId);
    if (getUserError || !existingUser?.user) {
      // Auth identity already deleted in prior run (or lost success response)
      console.log(`[delete-account] User ${userId} auth identity already deleted. Returning idempotent success.`);
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Account already deleted',
          userId,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Step 2: Relational database cleanup via privileged RPC delete_user_data
    console.log(`[delete-account] Cleaning up relational data for user ${userId}...`);
    const { error: rpcError } = await adminClient.rpc('delete_user_data', {
      p_user_id: userId,
    });

    if (rpcError) {
      console.error(`[delete-account] Error executing delete_user_data RPC:`, rpcError);
      return new Response(
        JSON.stringify({
          error: 'RELATIONAL_CLEANUP_FAILED',
          message: 'Failed to clean up user data. Auth identity preserved for retry.',
          details: rpcError.message,
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Step 3: Delete Supabase Auth user identity
    console.log(`[delete-account] Deleting Auth identity for user ${userId}...`);
    const { error: deleteUserError } = await adminClient.auth.admin.deleteUser(userId);

    if (deleteUserError) {
      console.error(`[delete-account] Failed to delete Auth user ${userId}:`, deleteUserError);
      return new Response(
        JSON.stringify({
          error: 'AUTH_DELETION_FAILED',
          message: 'Relational data removed, but Auth deletion encountered an error. Safe to retry.',
          details: deleteUserError.message,
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Step 4: Final success response
    console.log(`[delete-account] Account ${userId} completely and successfully deleted.`);
    return new Response(
      JSON.stringify({
        success: true,
        message: 'Account and associated data successfully deleted',
        userId,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown server error';
    console.error('[delete-account] Unhandled exception:', err);
    return new Response(
      JSON.stringify({ error: 'INTERNAL_SERVER_ERROR', message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
