// supabase/functions/send-group-push/index.ts
// Secure Challenge Group remote push notification dispatcher.
// Dispatches batched Expo push notifications for member_joined, group_started, and group_completed.
// Strictly validates caller JWT, active group membership, group status/role, and token format.
// Strictly ZERO emojis in titles, bodies, and code.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXPO_TOKEN_REGEX = /^Expo(?:nent)?PushToken\[[^\]]+\]$/;

interface PushRequestBody {
  event_type: 'member_joined' | 'group_started' | 'group_completed';
  group_id: string;
}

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
      console.error('[send-group-push] Missing required environment variables');
      return new Response(
        JSON.stringify({ error: 'SERVER_CONFIGURATION_ERROR' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 1. Authenticate caller using their JWT from Authorization header
    const authHeader = req.headers.get('Authorization');
    const bearerMatch = authHeader?.match(/^Bearer\s+(\S+)$/i);
    const token = bearerMatch?.[1]?.trim();

    if (!token) {
      return new Response(
        JSON.stringify({ error: 'UNAUTHORIZED_MISSING_TOKEN' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    });

    const { data: { user }, error: authError } = await userClient.auth.getUser(token);
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'UNAUTHORIZED_INVALID_TOKEN' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 2. Parse and validate request body
    const bodyText = await req.text();
    let body: PushRequestBody;
    try {
      const parsed = JSON.parse(bodyText);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Body must be a JSON object');
      }
      body = parsed as PushRequestBody;
    } catch {
      return new Response(
        JSON.stringify({ error: 'INVALID_JSON_BODY' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { event_type, group_id } = body;
    const validEvents = ['member_joined', 'group_started', 'group_completed'] as const;
    if (
      !event_type ||
      !(validEvents as readonly string[]).includes(event_type) ||
      typeof group_id !== 'string' ||
      !UUID_REGEX.test(group_id)
    ) {
      return new Response(
        JSON.stringify({ error: 'INVALID_PARAMETERS', details: 'Valid event_type and UUID group_id are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Initialize trusted administrative client (service_role)
    const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 4. Verify caller is an active member of group_id
    const { data: callerMembership, error: membershipError } = await adminClient
      .from('group_members')
      .select('id, user_id, role')
      .eq('group_id', group_id)
      .eq('user_id', user.id)
      .is('left_at', null)
      .maybeSingle();

    if (membershipError) {
      console.error('[send-group-push] Membership check failed:', membershipError);
      return new Response(
        JSON.stringify({ error: 'FAILED_TO_VERIFY_MEMBERSHIP' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!callerMembership) {
      return new Response(
        JSON.stringify({ error: 'FORBIDDEN_NOT_A_GROUP_MEMBER' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 5. Fetch group details (title, status, and owner) and enforce event authorization
    const { data: groupData, error: groupError } = await adminClient
      .from('challenge_groups')
      .select('id, name, status, owner_id')
      .eq('id', group_id)
      .single();

    if (groupError || !groupData) {
      return new Response(
        JSON.stringify({ error: 'GROUP_NOT_FOUND' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (event_type === 'group_started') {
      const isOwner = groupData.owner_id === user.id || callerMembership.role === 'owner';
      if (!isOwner) {
        return new Response(
          JSON.stringify({ error: 'FORBIDDEN_OWNER_ONLY' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      if (groupData.status !== 'active') {
        return new Response(
          JSON.stringify({ error: 'INVALID_GROUP_STATE' }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    } else if (event_type === 'member_joined') {
      if (groupData.status !== 'waiting' && groupData.status !== 'upcoming') {
        return new Response(
          JSON.stringify({ error: 'INVALID_GROUP_STATE' }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    } else if (event_type === 'group_completed') {
      if (groupData.status !== 'completed') {
        return new Response(
          JSON.stringify({ error: 'INVALID_GROUP_STATE' }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    // 6. Fetch all active members in the group
    const { data: activeMembers, error: membersError } = await adminClient
      .from('group_members')
      .select('user_id')
      .eq('group_id', group_id)
      .is('left_at', null);

    if (membersError) {
      console.error('[send-group-push] Failed to fetch active members:', membersError);
      return new Response(
        JSON.stringify({ error: 'FAILED_TO_FETCH_MEMBERS' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const memberCount = activeMembers?.length || 0;
    const otherMemberIds = (activeMembers || [])
      .map((m: { user_id: string }) => m.user_id)
      .filter((uid: string) => uid !== user.id);

    if (otherMemberIds.length === 0) {
      return new Response(
        JSON.stringify({ sent: 0, reason: 'No other members in group' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 7. Check which other members have group_notifications_enabled = true
    const { data: eligibleProfiles, error: profilesError } = await adminClient
      .from('profiles')
      .select('id')
      .in('id', otherMemberIds)
      .eq('group_notifications_enabled', true);

    if (profilesError) {
      console.error('[send-group-push] Failed to fetch eligible profiles:', profilesError);
      return new Response(
        JSON.stringify({ error: 'FAILED_TO_FETCH_PROFILES' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const eligibleUserIds = (eligibleProfiles || []).map((p: { id: string }) => p.id);
    if (eligibleUserIds.length === 0) {
      return new Response(
        JSON.stringify({ sent: 0, reason: 'No members with notifications enabled' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 8. Lookup expo_push_tokens for eligible members
    const { data: tokensData, error: tokensError } = await adminClient
      .from('user_push_tokens')
      .select('expo_push_token')
      .in('user_id', eligibleUserIds);

    if (tokensError) {
      console.error('[send-group-push] Failed to fetch push tokens:', tokensError);
      return new Response(
        JSON.stringify({ error: 'FAILED_TO_FETCH_PUSH_TOKENS' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const rawTokens = (tokensData || []).map((t: { expo_push_token: string }) => t.expo_push_token);
    // Deduplicate and enforce Expo push token format
    const uniqueTokens = Array.from(
      new Set(rawTokens.filter((t): t is string => typeof t === 'string' && EXPO_TOKEN_REGEX.test(t)))
    );

    if (uniqueTokens.length === 0) {
      return new Response(
        JSON.stringify({ sent: 0, reason: 'No registered push tokens' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 9. Fetch caller identity for member_joined message
    let callerName = 'A new member';
    if (event_type === 'member_joined') {
      const { data: callerProfile } = await adminClient
        .from('profiles')
        .select('display_name, username')
        .eq('id', user.id)
        .maybeSingle();

      if (callerProfile?.username) {
        callerName = `@${callerProfile.username}`;
      } else if (callerProfile?.display_name) {
        callerName = callerProfile.display_name;
      }
    }

    // 10. Construct clean, emoji-free notification title and body
    let title = '';
    let pushBody = '';

    if (event_type === 'member_joined') {
      title = `New member in ${groupData.name}`;
      pushBody = `${callerName} joined - ${memberCount} members in lobby.`;
    } else if (event_type === 'group_started') {
      title = `${groupData.name} has started`;
      pushBody = `Day 1 is live. Log today's progress to get on the board.`;
    } else if (event_type === 'group_completed') {
      title = `${groupData.name} is complete`;
      pushBody = `Final leaderboard standings are locked in.`;
    }

    // 11. Build batch payloads for Expo push service
    const messages = uniqueTokens.map((to: string) => ({
      to,
      sound: 'default',
      title,
      body: pushBody,
      data: {
        groupId: group_id,
        eventType: event_type,
      },
      channelId: 'group-alerts',
    }));

    // Send in batches of 100
    let sentCount = 0;
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100);
      try {
        const expoRes = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'Accept-Encoding': 'gzip, deflate',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(batch),
        });

        if (expoRes.ok) {
          sentCount += batch.length;
        } else {
          const errText = await expoRes.text();
          console.error('[send-group-push] Expo push API error batch response:', errText);
        }
      } catch (postErr) {
        console.error('[send-group-push] Network error sending batch to Expo:', postErr);
      }
    }

    return new Response(
      JSON.stringify({ sent: sentCount }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (err: unknown) {
    console.error('[send-group-push] Unhandled exception:', err);
    return new Response(
      JSON.stringify({ error: 'INTERNAL_SERVER_ERROR' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
