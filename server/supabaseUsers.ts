import {
  recordLocalUserMutation,
  upsertUserRecordsIntoSqlite,
  type VaultUserRecord,
} from './accountVault.ts';
import { getSupabaseServerClient, isSupabaseConfigured } from './supabaseClient.ts';

interface SupabaseMetadataAccount {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: 'admin' | 'user';
  affiliation: string;
  department: string;
  member_number: string;
  status: 'active' | 'suspended';
  created_at: string;
  ts: number;
}

let lastSupabaseHydrationAt = 0;
const SUPABASE_HYDRATION_TTL_MS = 10_000;

function extractVaultRecordFromSupabaseUser(sbUser: {
  id: string;
  email?: string;
  created_at?: string;
  user_metadata?: Record<string, unknown>;
}): VaultUserRecord | null {
  const meta = sbUser.user_metadata?.fiklib_account as Partial<SupabaseMetadataAccount> | undefined;
  const email = (meta?.email || sbUser.email || '').trim().toLowerCase();
  if (!email || !meta?.password_hash || !meta?.id) return null;

  return {
    id: String(meta.id),
    name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : email.split('@')[0],
    email,
    password_hash: String(meta.password_hash),
    role: meta.role === 'admin' ? 'admin' : 'user',
    affiliation: typeof meta.affiliation === 'string' ? meta.affiliation : 'Universitas FikLib',
    department: typeof meta.department === 'string' ? meta.department : '',
    member_number: typeof meta.member_number === 'string' ? meta.member_number : '',
    status: meta.status === 'suspended' ? 'suspended' : 'active',
    created_at:
      typeof meta.created_at === 'string'
        ? meta.created_at
        : sbUser.created_at || new Date().toISOString(),
    ts: typeof meta.ts === 'number' ? meta.ts : Date.now(),
  };
}

export async function hydrateUsersFromSupabase(force = false): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const now = Date.now();
  if (!force && now - lastSupabaseHydrationAt < SUPABASE_HYDRATION_TTL_MS) {
    return;
  }

  const client = getSupabaseServerClient();
  if (!client) return;

  try {
    const records: VaultUserRecord[] = [];
    let page = 1;
    const perPage = 200;

    while (page <= 5) {
      const { data, error } = await client.auth.admin.listUsers({ page, perPage });
      if (error || !data?.users) break;
      for (const sbUser of data.users) {
        const extracted = extractVaultRecordFromSupabaseUser(sbUser);
        if (extracted) {
          records.push(extracted);
        }
      }
      if (data.users.length < perPage) break;
      page += 1;
    }

    if (records.length > 0) {
      upsertUserRecordsIntoSqlite(records);
    }
    lastSupabaseHydrationAt = Date.now();
  } catch (err) {
    console.error('Gagal menyinkronkan akun dari Supabase:', err);
  }
}

export async function syncUserToSupabase(
  user: Omit<VaultUserRecord, 'ts'>,
  rawPassword?: string
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const client = getSupabaseServerClient();
  if (!client) return;

  const cleanEmail = user.email.trim().toLowerCase();
  const ts = Date.now();
  recordLocalUserMutation(cleanEmail, ts);

  const payload: SupabaseMetadataAccount = {
    ...user,
    email: cleanEmail,
    ts,
  };

  try {
    let existingAuthId: string | null = null;
    let page = 1;
    while (page <= 5 && !existingAuthId) {
      const { data, error } = await client.auth.admin.listUsers({ page, perPage: 200 });
      if (error || !data?.users) break;
      const found = data.users.find((u) => (u.email || '').trim().toLowerCase() === cleanEmail);
      if (found) {
        existingAuthId = found.id;
        break;
      }
      if (data.users.length < 200) break;
      page += 1;
    }

    if (existingAuthId) {
      await client.auth.admin.updateUserById(existingAuthId, {
        ...(rawPassword ? { password: rawPassword } : {}),
        user_metadata: { fiklib_account: payload },
      });
    } else {
      await client.auth.admin.createUser({
        email: cleanEmail,
        password: rawPassword || `FikLib#${ts}#${user.id.slice(0, 8)}`,
        email_confirm: true,
        user_metadata: { fiklib_account: payload },
      });
    }
    lastSupabaseHydrationAt = Date.now();
  } catch (err) {
    console.error('Gagal menyimpan akun ke Supabase:', err);
  }
}
