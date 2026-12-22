CREATE TABLE IF NOT EXISTS admin_users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_-]{3,32}$'),
    password_hash text NOT NULL,
    totp_secret text NOT NULL,
    disabled boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash bytea PRIMARY KEY,
    admin_id uuid NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    csrf_hash bytea NOT NULL,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry ON admin_sessions(expires_at);

CREATE TABLE IF NOT EXISTS homes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked')),
    plan text NOT NULL CHECK (plan IN ('trial', 'standard')),
    secret_hash bytea NOT NULL,
    reverse_port integer NOT NULL UNIQUE CHECK (reverse_port BETWEEN 10001 AND 65000),
    tunnel_node text NOT NULL,
    subscription_until timestamptz NOT NULL,
    config_version bigint NOT NULL DEFAULT 1,
    tunnel_online boolean NOT NULL DEFAULT false,
    tunnel_changed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_lease_at timestamptz,
    revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS homes_access ON homes(status, subscription_until) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS homes_node ON homes(tunnel_node, status);

CREATE TABLE IF NOT EXISTS tunnel_ports (
    port integer PRIMARY KEY CHECK (port BETWEEN 10001 AND 65000),
    home_id uuid UNIQUE REFERENCES homes(id) ON DELETE RESTRICT
);
INSERT INTO tunnel_ports(port)
SELECT generate_series(10001, 65000)
ON CONFLICT (port) DO NOTHING;

CREATE TABLE IF NOT EXISTS activation_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code_hash bytea NOT NULL UNIQUE,
    plan text NOT NULL CHECK (plan IN ('trial', 'standard')),
    duration_days integer NOT NULL CHECK (duration_days BETWEEN 1 AND 3660),
    expires_at timestamptz NOT NULL,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    used_at timestamptz,
    used_home uuid REFERENCES homes(id) ON DELETE RESTRICT,
    created_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activation_codes_expiry ON activation_codes(expires_at) WHERE used_at IS NULL;

CREATE TABLE IF NOT EXISTS server_settings (
    key text PRIMARY KEY,
    value text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO server_settings(key, value) VALUES
    ('default_plan', 'trial'),
    ('default_duration_days', '30')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS audit_log (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    admin_id uuid REFERENCES admin_users(id) ON DELETE SET NULL,
    home_id uuid REFERENCES homes(id) ON DELETE SET NULL,
    action text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_created ON audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_home ON audit_log(home_id, created_at DESC);
