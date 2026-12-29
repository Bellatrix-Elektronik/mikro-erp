-- YALNIZCA YEREL GELİŞTİRME. Yayındaki veritabanında çalıştırmayın: herkesin bildiği parolayla hesap açar.
-- Tüm deneme hesaplarının parolası: bellatrix1
DO $$
DECLARE
  r RECORD;
  v_id UUID;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('kaptan@bellatrix.test',        'Elif Kaptan',     'executive',       'electronics', NULL),
    ('mekanik.kaptan@bellatrix.test','Mert Kaptan',     'executive',       'mechanics',   NULL),
    ('uye@bellatrix.test',           'Umut Üye',        'engineer',        'electronics', NULL),
    ('mekanik.uye@bellatrix.test',   'Melis Üye',       'engineer',        'mechanics',   NULL),
    ('finans.kaptan@bellatrix.test', 'Derya Kaptan',    'finance_captain', NULL,          NULL),
    ('finans@bellatrix.test',        'Fırat Finans',    'finance',         NULL,          NULL),
    ('aday@bellatrix.test',          'Ada Aday',        NULL,              'mechanics',   'Kaynak ve montaj deneyimim var.')
  ) AS t(email, name, role, team, note)
  LOOP
    v_id := gen_random_uuid();
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
                            raw_app_meta_data, raw_user_meta_data,
                            confirmation_token, recovery_token, email_change, email_change_token_new)
    VALUES ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', r.email,
            extensions.crypt('bellatrix1', extensions.gen_salt('bf')), now(), now(), now(),
            jsonb_strip_nulls(jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'role', r.role,
                                                 'team', CASE WHEN r.role IS NOT NULL THEN r.team END)),
            jsonb_strip_nulls(jsonb_build_object('full_name', r.name, 'team', r.team, 'application_note', r.note)),
            '', '', '', '');
    INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    VALUES (gen_random_uuid(), v_id, v_id::text, 'email', jsonb_build_object('sub', v_id::text, 'email', r.email, 'email_verified', true), now(), now(), now());
  END LOOP;
END $$;

INSERT INTO public.parts (code, name, department, category, unit_price_cents, supplier, item_url) VALUES
  ('BTS7960',   'BTS7960 43A motor sürücü',        'electronics', 'Motor sürücü',     38500,  'Örnek Elektronik', 'https://example.com/bts7960'),
  ('STM32F407', 'STM32F407VGT6 geliştirme kartı',  'electronics', 'Mikrodenetleyici', 145000, 'Örnek Elektronik', 'https://example.com/stm32f407'),
  ('AL6061-20', '6061 alüminyum profil 20x20, 1 m','mechanics',   'Profil',           22000,  'Örnek Metal',      'https://example.com/al6061');
