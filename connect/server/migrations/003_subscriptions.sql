ALTER TABLE activation_codes ADD COLUMN label text CHECK (char_length(label) BETWEEN 1 AND 80);
ALTER TABLE activation_codes ADD COLUMN lifetime boolean NOT NULL DEFAULT false;
ALTER TABLE homes ADD COLUMN lifetime boolean NOT NULL DEFAULT false;
INSERT INTO server_settings(key,value) VALUES ('invitation_minutes','1440'),('default_term','custom');
