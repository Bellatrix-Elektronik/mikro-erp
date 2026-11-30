-- ============================================================================
-- MIKRO-ERP POSTGRESQL & SUPABASE PRODUCTION ŞEMASI
-- Sürüm: 3.5.0 (Sipariş etkinlik geçmişi ve yorumlar, Siparişin katalog parçasına bağlanması ve parça fiyat geçmişi, Sipariş gerekçesi/ihtiyaç tarihi/öncelik, Kilitli bütçe tavanı, Kaptan kendi siparişini onaylayabilir, requested_role/requested_team, Supabase-güvenli auth shim)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 0. LOCAL POSTGRESQL / DOCKER UYUMLULUK KATMANI (SUPABASE SHIM)
-- Supabase bulut ortamında bu roller ve 'auth' şeması zaten mevcuttur.
-- Düz PostgreSQL (Docker) ortamında çalışırken hata almamak için güvenli şekilde oluşturulur.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
  END IF;
END
$$;

-- 'auth' şeması YALNIZCA mevcut değilse (düz PostgreSQL / Docker) oluşturulur.
-- Supabase'de auth şeması Supabase Auth'a aittir; auth.uid() ve auth.users burada ASLA yeniden tanımlanmaz
-- (aksi halde barındırılan Supabase'de "must be owner of function uid" hatasıyla betik yarıda kalır).
DO $shim$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
    CREATE SCHEMA auth;

    CREATE TABLE auth.users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email TEXT UNIQUE,
        raw_user_meta_data JSONB DEFAULT '{}'::jsonb,
        raw_app_meta_data JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT now()
    );

    CREATE FUNCTION auth.uid()
    RETURNS UUID
    LANGUAGE sql
    STABLE
    AS $body$
      SELECT COALESCE(
        nullif(current_setting('request.jwt.claim.sub', true), ''),
        (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
      )::uuid;
    $body$;

    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  END IF;
END
$shim$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 1. ENUM TİPLERİ
DO $$ BEGIN CREATE TYPE public.user_role AS ENUM ('engineer', 'finance', 'executive'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'executive';
DO $$ BEGIN CREATE TYPE public.team_type AS ENUM ('electronics', 'mechanics'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE public.order_status AS ENUM ('pending', 'approved', 'ordered', 'delivered', 'rejected'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE public.order_priority AS ENUM ('normal', 'high', 'urgent'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. 'users' TABLOSU
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL DEFAULT '',
    role public.user_role NOT NULL DEFAULT 'engineer'::public.user_role,
    team public.team_type DEFAULT NULL,
    -- Başvuru tercihi (İş Kuralı 7): yalnızca bilgi amaçlıdır, yetki VERMEZ. Yetki approve_user ile atanan role/team'dedir.
    requested_role public.user_role NOT NULL DEFAULT 'engineer'::public.user_role,
    requested_team public.team_type DEFAULT NULL,
    application_note TEXT NOT NULL DEFAULT '',
    is_approved BOOLEAN NOT NULL DEFAULT false,
    approved_by UUID REFERENCES public.users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL,

    -- Onaylanmış mühendislerin departmanı (team) zorunludur; onaylanmış finans ve Kaptan/Koordinatörün team sütunu NULL olmalıdır.
    -- Onay bekleyen adayların tercihi team'de değil requested_team / requested_role sütunlarında tutulur.
    CONSTRAINT chk_engineer_team CHECK (
        is_approved = false OR
        (role = 'engineer' AND team IS NOT NULL) OR
        (role IN ('finance', 'executive') AND team IS NULL)
    )
);

-- 3. 'orders' TABLOSU
-- İŞ MANTIĞI DÜZELTMESİ: Siparişin ait olduğu departman (team) doğrudan sipariş satırında tutulur.
-- Böylece Kaptan/Koordinatör sipariş açtığında sipariş sahipsiz kalmaz ve bir mühendis gelecekte birim değiştirse bile geçmiş bütçe bozulmaz.
CREATE TABLE IF NOT EXISTS public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requested_by UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    team public.team_type NOT NULL,
    item_name VARCHAR(255) NOT NULL,
    item_url TEXT,
    quantity INTEGER NOT NULL,
    total_price_cents BIGINT NOT NULL,
    status public.order_status NOT NULL DEFAULT 'pending',
    
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    finance_approved_at TIMESTAMPTZ,
    ordered_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ,
    
    approved_by UUID REFERENCES public.users(id),
    reject_reason TEXT,

    -- Onaycının karar vermesi için talep bağlamı: neden gerekli, ne zamana lazım, ne kadar acil.
    justification TEXT CHECK (justification IS NULL OR char_length(justification) <= 1000),
    needed_by DATE,
    priority public.order_priority NOT NULL DEFAULT 'normal',

    CONSTRAINT chk_item_name_length CHECK (char_length(trim(item_name)) >= 2 AND char_length(item_name) <= 255),
    CONSTRAINT chk_item_url_format CHECK (item_url IS NULL OR item_url ~* '^https?://[^\s/$.?#].[^\s]*$'),
    CONSTRAINT chk_quantity_range CHECK (quantity > 0 AND quantity <= 100000),
    CONSTRAINT chk_total_price_positive CHECK (total_price_cents >= 0)
);

-- Mevcut veritabanlarında orders.team ve users.application_note sütunları yoksa güvenli ekleme:
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS application_note TEXT NOT NULL DEFAULT '';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS requested_role public.user_role NOT NULL DEFAULT 'engineer'::public.user_role;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS requested_team public.team_type;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS team public.team_type;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS justification TEXT CHECK (justification IS NULL OR char_length(justification) <= 1000);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS needed_by DATE;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS priority public.order_priority NOT NULL DEFAULT 'normal';

-- Eski sürümlerde onay bekleyen adayın tercihi 'team' sütununda tutuluyordu; requested_team'e taşınır.
UPDATE public.users
SET requested_team = team, team = NULL
WHERE is_approved = false AND team IS NOT NULL AND requested_team IS NULL;

-- 4. İNDEKSLER
CREATE INDEX IF NOT EXISTS idx_orders_created_at_desc ON public.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created_at ON public.orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_requested_by ON public.orders (requested_by);
CREATE INDEX IF NOT EXISTS idx_orders_team ON public.orders (team);
CREATE INDEX IF NOT EXISTS idx_users_role_team ON public.users (role, team);
CREATE INDEX IF NOT EXISTS idx_users_team_partial ON public.users (team) WHERE team IS NOT NULL;

-- ============================================================================
-- 5. RLS YARDIMCI FONKSİYONLARI (SECURITY DEFINER & STABLE)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_finance()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = (SELECT auth.uid())
      AND is_approved = true
      AND role IN ('finance'::public.user_role, 'executive'::public.user_role)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_executive()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = (SELECT auth.uid())
      AND is_approved = true
      AND role = 'executive'::public.user_role
  );
$$;

CREATE OR REPLACE FUNCTION public.my_team()
RETURNS public.team_type
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT team FROM public.users
  WHERE id = (SELECT auth.uid())
    AND is_approved = true
    AND role = 'engineer'::public.user_role;
$$;

CREATE OR REPLACE FUNCTION public.can_create_order()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = (SELECT auth.uid())
      AND is_approved = true
      AND role IN ('engineer'::public.user_role, 'executive'::public.user_role)
  );
$$;

-- Fonksiyon çalıştırma yetkilerini sadece authenticated ve service_role ile sınırla
REVOKE ALL ON FUNCTION public.is_finance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_finance() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_executive() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_executive() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.my_team() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_team() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_create_order() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_create_order() TO authenticated, service_role;

-- ============================================================================
-- 6. DONANIM PARÇA KÜTÜPHANESİ (parts) VE SEZONLUK BÜTÇE (budget_settings)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.parts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(64) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    department public.team_type NOT NULL,
    category VARCHAR(100) NOT NULL,
    unit_price_cents BIGINT NOT NULL CHECK (unit_price_cents > 0),
    supplier VARCHAR(150),
    item_url TEXT CHECK (item_url IS NULL OR item_url ~* '^https?://[^\s/$.?#].[^\s]*$'),
    stock_status VARCHAR(50) NOT NULL DEFAULT 'Onaylı Standart',
    description TEXT,
    created_by UUID REFERENCES public.users(id),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.budget_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    season_name VARCHAR(100) NOT NULL DEFAULT '2026-2027 Sezonu',
    total_limit_cents BIGINT NOT NULL DEFAULT 100000000 CHECK (total_limit_cents > 0),
    updated_by UUID REFERENCES public.users(id),
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

INSERT INTO public.budget_settings (id, season_name, total_limit_cents)
VALUES (1, '2026-2027 Sezonu', 100000000)
ON CONFLICT (id) DO NOTHING;

-- 6.1. Siparişin katalog parçasına bağlantısı (katalogdan açılan siparişlerde dolu).
-- Gerçekleşen alım fiyatları bu bağlantıyla parça bazında izlenir. Parça silinirse sipariş kalır, bağlantı boşalır.
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS part_id UUID REFERENCES public.parts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_orders_part_id ON public.orders (part_id) WHERE part_id IS NOT NULL;

-- 6.2. Parça referans fiyat geçmişi: her ekleme ve fiyat/tedarikçi değişikliği trigger ile kaydedilir (salt okunur).
CREATE TABLE IF NOT EXISTS public.part_price_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    part_id UUID NOT NULL REFERENCES public.parts(id) ON DELETE CASCADE,
    unit_price_cents BIGINT NOT NULL CHECK (unit_price_cents > 0),
    supplier VARCHAR(150),
    changed_by UUID REFERENCES public.users(id),
    changed_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_part_price_history_part ON public.part_price_history (part_id, changed_at DESC);

-- Geçmişi olmayan mevcut parçalar için başlangıç kaydı (bir kez çalışır, tekrar çalıştırmada eklemez).
INSERT INTO public.part_price_history (part_id, unit_price_cents, supplier, changed_by, changed_at)
SELECT p.id, p.unit_price_cents, p.supplier, p.created_by, p.created_at
FROM public.parts p
WHERE NOT EXISTS (SELECT 1 FROM public.part_price_history h WHERE h.part_id = p.id);

-- 6.3. Sipariş etkinlik geçmişi ve yorumlar: durum değişiklikleri trigger ile, yorumlar kullanıcı tarafından eklenir.
-- Kayıtlar değiştirilemez ve silinemez; sipariş silinirse (yalnızca pending iptali) geçmişi de silinir.
CREATE TABLE IF NOT EXISTS public.order_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES public.users(id) DEFAULT auth.uid(),
    kind TEXT NOT NULL DEFAULT 'comment',
    body TEXT,
    -- Tutar değiştiyse eski ve yeni tutar (kuruş)
    from_cents BIGINT,
    to_cents BIGINT,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,

    CONSTRAINT chk_order_event_kind CHECK (
      kind IN ('created', 'updated', 'approved', 'ordered', 'delivered', 'rejected', 'price_changed', 'comment')
    ),
    CONSTRAINT chk_order_event_comment CHECK (
      kind <> 'comment' OR (body IS NOT NULL AND char_length(trim(body)) BETWEEN 1 AND 1000)
    )
);
CREATE INDEX IF NOT EXISTS idx_order_events_order ON public.order_events (order_id, created_at);
CREATE INDEX IF NOT EXISTS idx_order_events_actor ON public.order_events (actor_id);

-- ============================================================================
-- 7. TRIGGERLAR: GÜVENLİK, SENKRONİZASYON VE DURUM MAKİNESİ
-- ============================================================================

-- 7.1. auth.users -> public.users senkronizasyon trigger'ı
-- ROL SAHTECİLİĞİ ÖNLENDİ: Yetki veren rol ASLA kullanıcının değiştirebildiği raw_user_meta_data'dan doğrudan onaylı olarak okunmaz.
-- Adayın başvurduğu departman (team) ve başvuru notu (application_note) Kaptan/Koordinatör ekranında görülebilmesi için kaydedilir,
-- ancak is_approved = false olduğu için onaylanana kadar hiçbir RLS politikasını geçemez.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role public.user_role := 'engineer'::public.user_role;
  v_team public.team_type := NULL;
  v_requested_role public.user_role := 'engineer'::public.user_role;
  v_requested_team public.team_type := NULL;
  v_full_name text := left(coalesce(NEW.raw_user_meta_data->>'full_name', ''), 120);
  v_app_note text := left(coalesce(NEW.raw_user_meta_data->>'application_note', ''), 1000);
  v_admin_role text := NEW.raw_app_meta_data->>'role';       -- yalnızca service_role / yönetici atayabilir
  v_admin_team text := NEW.raw_app_meta_data->>'team';
  v_wish_role text := NEW.raw_user_meta_data->>'requested_role'; -- kullanıcı tarafından yazılabilir, yetki VERMEZ
  v_wish_team text := NEW.raw_user_meta_data->>'team';
  v_is_approved boolean := false;
BEGIN
  -- Başvuru tercihi (bilgi amaçlı). 'executive' başvuru seçeneği değildir.
  IF v_wish_role = 'finance' THEN
    v_requested_role := 'finance'::public.user_role;
  ELSE
    v_requested_role := 'engineer'::public.user_role;
    IF v_wish_team IN ('electronics', 'mechanics') THEN
      v_requested_team := v_wish_team::public.team_type;
    END IF;
  END IF;

  -- Yönetici tarafından app_meta_data ile önceden yetkilendirilmiş hesaplar (ör. ilk Kaptan) doğrudan onaylı açılır.
  IF v_admin_role IN ('executive', 'finance') THEN
    v_role := v_admin_role::public.user_role;
    v_requested_role := v_role;
    v_requested_team := NULL;
    v_is_approved := true;
  ELSIF v_admin_role = 'engineer' AND v_admin_team IN ('electronics', 'mechanics') THEN
    v_role := 'engineer'::public.user_role;
    v_team := v_admin_team::public.team_type;
    v_requested_team := v_team;
    v_is_approved := true;
  END IF;

  INSERT INTO public.users (id, email, full_name, role, team, requested_role, requested_team, application_note, is_approved)
  VALUES (NEW.id, NEW.email, v_full_name, v_role, v_team, v_requested_role, v_requested_team, v_app_note, v_is_approved)
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      full_name = EXCLUDED.full_name,
      updated_at = now();
  RETURN NEW;
END;
$$;

-- 7.2. Üye Onaylama Fonksiyonu (Yalnızca Kaptan / Koordinatör Çalıştırabilir)
-- p_role / p_team NULL bırakılırsa adayın başvuru tercihi (requested_role / requested_team) kullanılır.
DROP FUNCTION IF EXISTS public.approve_user(UUID, public.user_role, public.team_type);
CREATE FUNCTION public.approve_user(
  p_user_id UUID,
  p_role public.user_role DEFAULT NULL,
  p_team public.team_type DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_requested_role public.user_role;
  v_requested_team public.team_type;
  v_final_role public.user_role;
  v_final_team public.team_type;
BEGIN
  IF NOT public.is_executive() THEN
    RAISE EXCEPTION 'Yalnızca Kaptan / Koordinatör rolüne sahip yöneticiler yeni üye başvurularını onaylayabilir.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_user_id = (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Kendi hesabınızın rolünü veya onay durumunu değiştiremezsiniz.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT requested_role, requested_team INTO v_requested_role, v_requested_team
  FROM public.users
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Onaylanacak kullanıcı bulunamadı: %', p_user_id
      USING ERRCODE = 'no_data_found';
  END IF;

  v_final_role := COALESCE(p_role, v_requested_role);

  IF v_final_role = 'engineer'::public.user_role THEN
    v_final_team := COALESCE(p_team, v_requested_team);
    IF v_final_team IS NULL THEN
      RAISE EXCEPTION 'Mühendis onaylanırken departman (electronics veya mechanics) açıkça seçilmelidir.'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    v_final_team := NULL;
  END IF;

  UPDATE public.users
  SET is_approved = true,
      role = v_final_role,
      team = v_final_team,
      approved_by = (SELECT auth.uid()),
      approved_at = now(),
      updated_at = now()
  WHERE id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_user(UUID, public.user_role, public.team_type) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_user(UUID, public.user_role, public.team_type) TO authenticated, service_role;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 7.3. BEFORE INSERT Trigger: Data API Doğrudan Ekleme Koruması & Departman Zorunluluğu
CREATE OR REPLACE FUNCTION public.trg_orders_sanitize_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_current_user_id UUID;
  v_user_role public.user_role;
  v_user_team public.team_type;
BEGIN
  v_current_user_id := (SELECT auth.uid());

  IF v_current_user_id IS NOT NULL THEN
    NEW.requested_by := v_current_user_id;

    SELECT role, team INTO v_user_role, v_user_team
    FROM public.users
    WHERE id = v_current_user_id AND is_approved = true;

    IF v_user_role = 'engineer'::public.user_role THEN
      -- Mühendis yalnızca kendi departmanı adına sipariş açabilir
      NEW.team := v_user_team;
    ELSIF v_user_role = 'executive'::public.user_role THEN
      -- Kaptan / Koordinatör sipariş açarken hangi departman bütçesinden düşüleceğini (NEW.team) belirtmelidir
      IF NEW.team IS NULL THEN
        RAISE EXCEPTION 'Kaptan / Koordinatör sipariş oluştururken ilgili departmanı (electronics veya mechanics) seçmelidir.'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  IF NEW.team IS NULL THEN
    RAISE EXCEPTION 'Siparişin ait olduğu departman (team) boş bırakılamaz.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Katalog bağlantısı yalnızca siparişin departmanına ait bir parçaya kurulabilir.
  IF NEW.part_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.parts WHERE id = NEW.part_id AND department = NEW.team
  ) THEN
    RAISE EXCEPTION 'Bağlanan katalog parçası bulunamadı veya siparişin departmanına ait değil.'
      USING ERRCODE = 'check_violation';
  END IF;

  NEW.id := gen_random_uuid();
  NEW.status := 'pending'::public.order_status;
  NEW.created_at := now();
  NEW.updated_at := now();
  NEW.finance_approved_at := NULL;
  NEW.ordered_at := NULL;
  NEW.delivered_at := NULL;
  NEW.rejected_at := NULL;
  NEW.approved_by := NULL;
  NEW.reject_reason := NULL;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_sanitize_insert ON public.orders;
CREATE TRIGGER trg_orders_sanitize_insert
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_orders_sanitize_insert();

-- 7.3b. Sezonluk Bütçe Tavanı Doğrulaması (eşzamanlılığa karşı kilitli)
-- Tek satırlık budget_settings kaydı FOR UPDATE ile kilitlenir; böylece aynı anda verilen iki onay
-- sıraya girer ve ikincisi, birincinin işlenmiş (commit) harcamasını görerek kontrol edilir.
CREATE OR REPLACE FUNCTION public.assert_budget_available(p_order_id UUID, p_amount_cents BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit BIGINT;
  v_spent BIGINT;
BEGIN
  SELECT total_limit_cents INTO v_limit
  FROM public.budget_settings
  WHERE id = 1
  FOR UPDATE;

  IF v_limit IS NULL THEN
    RAISE EXCEPTION 'Sezonluk bütçe ayarı (budget_settings id = 1) bulunamadı.'
      USING ERRCODE = 'no_data_found';
  END IF;

  SELECT COALESCE(SUM(total_price_cents), 0) INTO v_spent
  FROM public.orders
  WHERE status IN ('approved'::public.order_status, 'ordered'::public.order_status, 'delivered'::public.order_status)
    AND id <> p_order_id;

  IF v_spent + p_amount_cents > v_limit THEN
    RAISE EXCEPTION 'Sezonluk bütçe tavanı aşıldı: mevcut harcama + bu sipariş (% kr) toplam bütçe limitini (% kr) aşıyor.',
      (v_spent + p_amount_cents), v_limit
      USING ERRCODE = 'check_violation';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_budget_available(UUID, BIGINT) FROM PUBLIC, anon, authenticated;

-- 7.4. BEFORE UPDATE Trigger: Durum Makinesi, 1M TL Bütçe Tavanı ve Fatura Fiyat Esnekliği
CREATE OR REPLACE FUNCTION public.trg_orders_state_machine()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_finance BOOLEAN;
  v_current_user_id UUID;
  v_is_service_role BOOLEAN;
BEGIN
  v_current_user_id := (SELECT auth.uid());
  v_is_finance := public.is_finance();
  -- nullif: doğrudan psql oturumlarında ayar '' olabilir; ''::jsonb hata verirdi.
  v_is_service_role := COALESCE(
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role') = 'service_role',
    false
  );
  NEW.updated_at := now();

  -- İstemcinin doğrudan manipülasyonunu engellemek için id, departman, oluşturulma tarihi ve zaman damgalarını koru
  NEW.id := OLD.id;
  NEW.team := OLD.team;
  NEW.part_id := OLD.part_id;
  NEW.created_at := OLD.created_at;
  NEW.finance_approved_at := OLD.finance_approved_at;
  NEW.ordered_at := OLD.ordered_at;
  NEW.delivered_at := OLD.delivered_at;
  NEW.rejected_at := OLD.rejected_at;
  NEW.approved_by := OLD.approved_by;

  -- 1. DURUM DEĞİŞMİYORSA: Yalnızca sipariş içeriği düzenleniyor demektir
  IF OLD.status = NEW.status THEN
    -- Mühendis (veya siparişi açan kişi) yalnızca 'pending' durumundaki siparişini düzenleyebilir.
    -- Ayrıca Finans/Kaptan 'approved' durumundaki bir siparişin henüz satın alınmadan önce gerçek fatura/kargo tutarını güncelleyebilir.
    IF OLD.status = 'pending'::public.order_status THEN
      IF (OLD.requested_by IS DISTINCT FROM v_current_user_id) AND NOT v_is_service_role THEN
        RAISE EXCEPTION 'Yalnızca siparişin sahibi olan kullanıcı beklemedeki (pending) sipariş içeriğini düzenleyebilir.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
    ELSIF OLD.status = 'approved'::public.order_status AND (v_is_finance OR v_is_service_role) THEN
      -- Approved aşamasında yalnızca total_price_cents (gerçek fatura/kargo farkı) güncellenebilir
      IF (OLD.item_name != NEW.item_name) OR
         (OLD.item_url IS DISTINCT FROM NEW.item_url) OR
         (OLD.quantity != NEW.quantity) OR
         (OLD.justification IS DISTINCT FROM NEW.justification) OR
         (OLD.needed_by IS DISTINCT FROM NEW.needed_by) OR
         (OLD.priority IS DISTINCT FROM NEW.priority) THEN
        RAISE EXCEPTION 'Onaylanmış (approved) siparişte yalnızca nihai fatura tutarı (total_price_cents) revize edilebilir.'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;

      IF OLD.total_price_cents IS DISTINCT FROM NEW.total_price_cents THEN
        -- Onaylı sipariş harcamaya dahildir; artırılan tutar tavanı aşmamalıdır.
        PERFORM public.assert_budget_available(OLD.id, NEW.total_price_cents);
      END IF;
    ELSE
      RAISE EXCEPTION 'Bu durumdaki (%) siparişin içeriği düzenlenemez.', OLD.status
        USING ERRCODE = 'check_violation';
    END IF;

    NEW.requested_by := OLD.requested_by;
    NEW.reject_reason := OLD.reject_reason;
    RETURN NEW;
  END IF;

  -- 2. DURUM DEĞİŞİYORSA: Malzeme adı, link, adet, talep bağlamı (gerekçe/tarih/öncelik) ve talep eden kişi asla değiştirilemez.
  -- Ancak total_price_cents, Finans/Kaptan tarafından 'pending -> approved' veya 'approved -> ordered' geçişinde
  -- gerçek fatura/kargo/iskonto tutarını yansıtmak amacıyla güncellenebilir.
  IF (OLD.item_name != NEW.item_name) OR
     (OLD.item_url IS DISTINCT FROM NEW.item_url) OR
     (OLD.quantity != NEW.quantity) OR
     (OLD.justification IS DISTINCT FROM NEW.justification) OR
     (OLD.needed_by IS DISTINCT FROM NEW.needed_by) OR
     (OLD.priority IS DISTINCT FROM NEW.priority) OR
     (OLD.requested_by IS DISTINCT FROM NEW.requested_by) THEN
    RAISE EXCEPTION 'Durum güncellemesi yapılırken ürün adı, bağlantı, adet, gerekçe, ihtiyaç tarihi veya öncelik değiştirilemez.'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  IF (OLD.total_price_cents != NEW.total_price_cents) THEN
    IF NOT (
      (v_is_finance OR v_is_service_role) AND
      NEW.status IN ('approved'::public.order_status, 'ordered'::public.order_status)
    ) THEN
      RAISE EXCEPTION 'Sipariş tutarı (total_price_cents) yalnızca onay veya satın alma aşamasında Finans/Kaptan tarafından güncellenebilir; satın alındıktan sonra kilitlenir.'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  END IF;

  -- 3. GEÇERLİ DURUM GEÇİŞLERİ, 4-GÖZ İLKESİ VE BÜTÇE TAVANI KONTROLLERİ
  
  -- Geçiş: pending -> approved
  IF OLD.status = 'pending'::public.order_status AND NEW.status = 'approved'::public.order_status THEN
    IF NOT v_is_finance AND NOT v_is_service_role THEN
      RAISE EXCEPTION 'Sipariş onayı yalnızca Finans veya Kaptan / Koordinatör tarafından verilebilir.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Kaptan / Koordinatör kendi açtığı siparişi de onaylayabilir (4-Göz kuralı kaldırıldı).

    -- İŞ MANTIĞI KURALI (Sert Sezonluk Bütçe Tavanı, kilitli kontrol):
    PERFORM public.assert_budget_available(OLD.id, NEW.total_price_cents);

    NEW.finance_approved_at := now();
    NEW.approved_by := v_current_user_id;
    NEW.reject_reason := NULL;

  -- Geçiş: approved -> ordered
  ELSIF OLD.status = 'approved'::public.order_status AND NEW.status = 'ordered'::public.order_status THEN
    IF NOT v_is_finance AND NOT v_is_service_role THEN
      RAISE EXCEPTION 'Satın alma işlemi yalnızca Finans veya Kaptan / Koordinatör tarafından işaretlenebilir.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Satın alma aşamasında fatura tutarı revize edilmiş olabilir; bütçe tavanını kilitli olarak tekrar doğrula:
    PERFORM public.assert_budget_available(OLD.id, NEW.total_price_cents);

    NEW.ordered_at := now();
    NEW.reject_reason := NULL;

  -- Geçiş: ordered -> delivered
  ELSIF OLD.status = 'ordered'::public.order_status AND NEW.status = 'delivered'::public.order_status THEN
    IF NOT v_is_finance AND (OLD.requested_by IS DISTINCT FROM v_current_user_id) AND NOT v_is_service_role THEN
      RAISE EXCEPTION 'Teslimat doğrulaması yalnızca Finans, Kaptan / Koordinatör veya siparişi açan mühendis tarafından yapılabilir.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.delivered_at := now();
    NEW.reject_reason := NULL;

  -- Geçiş: pending/approved -> rejected
  ELSIF (OLD.status IN ('pending'::public.order_status, 'approved'::public.order_status)) AND NEW.status = 'rejected'::public.order_status THEN
    IF NOT v_is_finance AND NOT v_is_service_role THEN
      RAISE EXCEPTION 'Sipariş reddi yalnızca Finans veya Kaptan / Koordinatör tarafından yapılabilir.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.reject_reason IS NULL OR char_length(trim(NEW.reject_reason)) < 5 THEN
      RAISE EXCEPTION 'Sipariş reddedilirken en az 5 karakterlik geçerli bir ret gerekçesi (reject_reason) belirtilmelidir.'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.rejected_at := now();

  ELSE
    RAISE EXCEPTION 'Geçersiz durum geçişi: % durumundan % durumuna geçilemez.', OLD.status, NEW.status
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_state_machine_before_update ON public.orders;
CREATE TRIGGER trg_orders_state_machine_before_update
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_orders_state_machine();

-- 7.5. BEFORE UPDATE Trigger: Bütçe Limiti Denetim İzi ve Taahhüt Edilmiş Harcama Koruması
-- UPDATE satırı zaten kilitlediği için eşzamanlı onaylarla (assert_budget_available) sıralı çalışır.
CREATE OR REPLACE FUNCTION public.trg_budget_settings_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_committed BIGINT;
BEGIN
  NEW.id := OLD.id;
  NEW.updated_at := now();
  NEW.updated_by := (SELECT auth.uid());

  IF NEW.total_limit_cents < OLD.total_limit_cents THEN
    SELECT COALESCE(SUM(total_price_cents), 0) INTO v_committed
    FROM public.orders
    WHERE status IN ('approved'::public.order_status, 'ordered'::public.order_status, 'delivered'::public.order_status);

    IF NEW.total_limit_cents < v_committed THEN
      RAISE EXCEPTION 'Bütçe limiti (% kr), onaylanmış/satın alınmış harcamaların (% kr) altına düşürülemez.',
        NEW.total_limit_cents, v_committed
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_budget_settings_guard ON public.budget_settings;
CREATE TRIGGER trg_budget_settings_guard
  BEFORE UPDATE ON public.budget_settings
  FOR EACH ROW EXECUTE FUNCTION public.trg_budget_settings_guard();

-- 7.5b. AFTER INSERT/UPDATE Trigger: Parça Referans Fiyat Geçmişi
CREATE OR REPLACE FUNCTION public.trg_parts_price_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT'
     OR NEW.unit_price_cents IS DISTINCT FROM OLD.unit_price_cents
     OR NEW.supplier IS DISTINCT FROM OLD.supplier THEN
    INSERT INTO public.part_price_history (part_id, unit_price_cents, supplier, changed_by)
    VALUES (NEW.id, NEW.unit_price_cents, NEW.supplier, (SELECT auth.uid()));
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_parts_price_history ON public.parts;
CREATE TRIGGER trg_parts_price_history
  AFTER INSERT OR UPDATE OF unit_price_cents, supplier ON public.parts
  FOR EACH ROW EXECUTE FUNCTION public.trg_parts_price_history();

-- 7.5c. AFTER INSERT/UPDATE Trigger: Sipariş Etkinlik Geçmişi
-- Durum geçişleri, beklemedeki talebin düzenlenmesi ve fatura tutarı revizyonları kaydedilir.
-- actor_id: işlemi yapan oturum (SQL Editor'dan yapılan değişikliklerde NULL).
CREATE OR REPLACE FUNCTION public.trg_orders_log_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID := (SELECT auth.uid());
  v_price_changed BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.order_events (order_id, actor_id, kind, to_cents)
    VALUES (NEW.id, COALESCE(v_actor, NEW.requested_by), 'created', NEW.total_price_cents);
    RETURN NULL;
  END IF;

  v_price_changed := OLD.total_price_cents IS DISTINCT FROM NEW.total_price_cents;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.order_events (order_id, actor_id, kind, body, from_cents, to_cents)
    VALUES (
      NEW.id,
      v_actor,
      NEW.status::text,
      CASE WHEN NEW.status = 'rejected'::public.order_status THEN NEW.reject_reason END,
      CASE WHEN v_price_changed THEN OLD.total_price_cents END,
      CASE WHEN v_price_changed THEN NEW.total_price_cents END
    );
  ELSIF NEW.status = 'pending'::public.order_status AND (
    OLD.item_name IS DISTINCT FROM NEW.item_name OR
    OLD.item_url IS DISTINCT FROM NEW.item_url OR
    OLD.quantity IS DISTINCT FROM NEW.quantity OR
    OLD.justification IS DISTINCT FROM NEW.justification OR
    OLD.needed_by IS DISTINCT FROM NEW.needed_by OR
    OLD.priority IS DISTINCT FROM NEW.priority OR
    v_price_changed
  ) THEN
    INSERT INTO public.order_events (order_id, actor_id, kind, from_cents, to_cents)
    VALUES (
      NEW.id, v_actor, 'updated',
      CASE WHEN v_price_changed THEN OLD.total_price_cents END,
      CASE WHEN v_price_changed THEN NEW.total_price_cents END
    );
  ELSIF v_price_changed THEN
    INSERT INTO public.order_events (order_id, actor_id, kind, from_cents, to_cents)
    VALUES (NEW.id, v_actor, 'price_changed', OLD.total_price_cents, NEW.total_price_cents);
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_log_event ON public.orders;
CREATE TRIGGER trg_orders_log_event
  AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_orders_log_event();

-- 7.6. Sipariş Talep Edenlerinin, Onaylayanlarının ve Etkinlik Geçmişindeki Kişilerin Görünen Adları
-- Mühendis, kendi departmanı adına Kaptanın açtığı siparişi ve Finans/Kaptan onayını görür ama
-- users RLS'i gereği o kişilerin satırını okuyamaz. Bu fonksiyon yalnızca çağıranın
-- orders_select_policy ile zaten görebildiği siparişlerin talep edenlerinin (requested_by) ve
-- onaylayanlarının (approved_by) ad soyadını döndürür; e-posta, rol veya onay bilgisi sızdırmaz.
CREATE OR REPLACE FUNCTION public.order_requester_names()
RETURNS TABLE (id UUID, full_name TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH visible AS (
    SELECT o.id, o.requested_by, o.approved_by
    FROM public.orders o
    WHERE public.is_finance()
       OR (public.my_team() IS NOT NULL AND o.team = public.my_team())
  ),
  people AS (
    SELECT requested_by AS user_id FROM visible
    UNION SELECT approved_by FROM visible
    UNION SELECT e.actor_id FROM public.order_events e JOIN visible v ON v.id = e.order_id
  )
  SELECT u.id, u.full_name
  FROM people p
  JOIN public.users u ON u.id = p.user_id;
$$;

REVOKE ALL ON FUNCTION public.order_requester_names() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_requester_names() TO authenticated, service_role;

-- 7.7. Tek seferlik geriye dönük bağlama: katalogdan açılmış eski siparişler ("KOD — Ad" adlı) parçaya bağlanır.
-- part_id durum makinesinde kilitli olduğundan trigger yalnızca bu güncelleme süresince devre dışı bırakılır.
-- Tekrar çalıştırmada yalnızca part_id'si boş eşleşen satırlara dokunur.
ALTER TABLE public.orders DISABLE TRIGGER trg_orders_state_machine_before_update;
UPDATE public.orders o
SET part_id = p.id
FROM public.parts p
WHERE o.part_id IS NULL
  AND o.team = p.department
  AND o.item_name = left(p.code || ' — ' || p.name, 255);
ALTER TABLE public.orders ENABLE TRIGGER trg_orders_state_machine_before_update;

-- 7.8. Etkinlik geçmişi olmayan eski siparişler için zaman damgalarından geriye dönük kayıt (bir kez).
-- Satın alma/teslim/ret işlemini yapan kişi eski kayıtlarda tutulmadığından actor_id boş kalır.
INSERT INTO public.order_events (order_id, actor_id, kind, body, created_at)
SELECT o.id, x.actor_id, x.kind, x.body, x.at
FROM public.orders o
CROSS JOIN LATERAL (VALUES
  ('created', o.requested_by, NULL::text, o.created_at),
  ('approved', o.approved_by, NULL::text, o.finance_approved_at),
  ('ordered', NULL::uuid, NULL::text, o.ordered_at),
  ('delivered', NULL::uuid, NULL::text, o.delivered_at),
  ('rejected', NULL::uuid, o.reject_reason, o.rejected_at)
) AS x(kind, actor_id, body, at)
WHERE x.at IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.order_events e WHERE e.order_id = o.id);

-- ============================================================================
-- 8. ROW LEVEL SECURITY (RLS) POLİTİKALARI VE FORCE RLS
-- ============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.part_price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_events ENABLE ROW LEVEL SECURITY;

-- Tablo sahiplerinin dahi RLS'i istem dışı atlamaması için FORCE RLS
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.parts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.budget_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.part_price_history FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_events FORCE ROW LEVEL SECURITY;

-- 8.1. USERS POLİTİKASI
DROP POLICY IF EXISTS "users_select_policy" ON public.users;
CREATE POLICY "users_select_policy"
  ON public.users
  FOR SELECT
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR
    (SELECT public.is_finance())
    OR
    (is_approved = true AND role = 'engineer'::public.user_role AND team = (SELECT public.my_team()))
  );

-- 8.2. ORDERS POLİTİKALARI
-- İŞ MANTIĞI DÜZELTMESİ: Mühendisler kendi departmanlarının (orders.team = (SELECT public.my_team())) tüm siparişlerini
-- (Kaptan/Koordinatör tarafından o departman adına açılanlar dahil) doğrudan görebilir.
DROP POLICY IF EXISTS "orders_select_policy" ON public.orders;
CREATE POLICY "orders_select_policy"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_finance())
    OR
    (orders.team = (SELECT public.my_team()) AND (SELECT public.my_team()) IS NOT NULL)
  );

DROP POLICY IF EXISTS "orders_insert_policy" ON public.orders;
CREATE POLICY "orders_insert_policy"
  ON public.orders
  FOR INSERT
  TO authenticated
  WITH CHECK (
    requested_by = (SELECT auth.uid())
    AND (SELECT public.can_create_order())
    AND (
      (SELECT public.is_executive())
      OR
      (orders.team = (SELECT public.my_team()) AND (SELECT public.my_team()) IS NOT NULL)
    )
    AND status = 'pending'::public.order_status
    AND finance_approved_at IS NULL
    AND ordered_at IS NULL
    AND delivered_at IS NULL
    AND rejected_at IS NULL
    AND approved_by IS NULL
  );

DROP POLICY IF EXISTS "orders_update_policy" ON public.orders;
CREATE POLICY "orders_update_policy"
  ON public.orders
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.is_finance())
    OR
    (requested_by = (SELECT auth.uid()) AND (SELECT public.can_create_order()) AND status IN ('pending'::public.order_status, 'ordered'::public.order_status))
  )
  WITH CHECK (
    (SELECT public.is_finance())
    OR
    (requested_by = (SELECT auth.uid()) AND (SELECT public.can_create_order()) AND status IN ('pending'::public.order_status, 'delivered'::public.order_status))
  );

-- İŞ MANTIĞI DÜZELTMESİ: Mühendis (veya siparişi açan kişi) henüz 'pending' aşamasındaki siparişini iptal edebilir / geri çekebilir.
DROP POLICY IF EXISTS "orders_delete_policy" ON public.orders;
CREATE POLICY "orders_delete_policy"
  ON public.orders
  FOR DELETE
  TO authenticated
  USING (
    requested_by = (SELECT auth.uid())
    AND (SELECT public.can_create_order())
    AND status = 'pending'::public.order_status
  );

-- 8.3. PARTS (STANDART DONANIM KÜTÜPHANESİ) POLİTİKALARI
-- Mühendisler kendi departmanlarının standart kataloğunu okuyabilir ve buradan sipariş oluşturabilir;
-- ancak "Onaylı Standart" parça ekleme/güncelleme yetkisi yalnızca Kaptan / Koordinatör ve Finans'a aittir.
DROP POLICY IF EXISTS "parts_select_policy" ON public.parts;
CREATE POLICY "parts_select_policy"
  ON public.parts
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_finance())
    OR
    (department = (SELECT public.my_team()) AND (SELECT public.my_team()) IS NOT NULL)
  );

DROP POLICY IF EXISTS "parts_insert_policy" ON public.parts;
CREATE POLICY "parts_insert_policy"
  ON public.parts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_finance())
  );

DROP POLICY IF EXISTS "parts_update_policy" ON public.parts;
CREATE POLICY "parts_update_policy"
  ON public.parts
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_finance()))
  WITH CHECK ((SELECT public.is_finance()));

-- 8.3b. PART_PRICE_HISTORY: parçayı görebilen geçmişini de görür; yazma yalnızca trigger üzerinden.
DROP POLICY IF EXISTS "part_price_history_select_policy" ON public.part_price_history;
CREATE POLICY "part_price_history_select_policy"
  ON public.part_price_history
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_finance())
    OR EXISTS (
      SELECT 1 FROM public.parts p
      WHERE p.id = part_price_history.part_id
        AND p.department = (SELECT public.my_team())
    )
  );

-- 8.3c. ORDER_EVENTS: siparişi görebilen (orders RLS) geçmişini görür ve yorum yazabilir.
-- Yorum dışındaki olaylar yalnızca trigger ile yazılır; kayıtlar güncellenemez ve silinemez.
DROP POLICY IF EXISTS "order_events_select_policy" ON public.order_events;
CREATE POLICY "order_events_select_policy"
  ON public.order_events
  FOR SELECT
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_events.order_id));

DROP POLICY IF EXISTS "order_events_comment_policy" ON public.order_events;
CREATE POLICY "order_events_comment_policy"
  ON public.order_events
  FOR INSERT
  TO authenticated
  WITH CHECK (
    kind = 'comment'
    AND actor_id = (SELECT auth.uid())
    AND from_cents IS NULL
    AND to_cents IS NULL
    AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_events.order_id)
  );

-- 8.4. BUDGET_SETTINGS POLİTİKALARI
DROP POLICY IF EXISTS "budget_select_policy" ON public.budget_settings;
CREATE POLICY "budget_select_policy"
  ON public.budget_settings
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_finance()) OR (SELECT public.my_team()) IS NOT NULL
  );

DROP POLICY IF EXISTS "budget_update_policy" ON public.budget_settings;
CREATE POLICY "budget_update_policy"
  ON public.budget_settings
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_finance()))
  WITH CHECK ((SELECT public.is_finance()));

-- users: istemci yalnızca okur (RLS ile süzülür); yazma işlemleri handle_new_user ve approve_user üzerinden yapılır.
GRANT SELECT ON public.users TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.parts TO authenticated, service_role;
GRANT SELECT ON public.part_price_history TO authenticated, service_role;
-- Yorum eklerken istemci yalnızca sipariş ve metni gönderebilir; kind/actor_id/created_at varsayılandan gelir.
GRANT SELECT ON public.order_events TO authenticated, service_role;
GRANT INSERT (order_id, body) ON public.order_events TO authenticated;
GRANT SELECT, UPDATE ON public.budget_settings TO authenticated, service_role;

-- Trigger fonksiyonları yalnızca trigger olarak çalışır; Data API üzerinden RPC olarak görünmemeleri için
-- doğrudan çağırma yetkisi kaldırılır (yetki trigger oluşturulurken denetlendiğinden trigger'lar etkilenmez).
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_orders_sanitize_insert() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_orders_state_machine() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_budget_settings_guard() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_parts_price_history() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_orders_log_event() FROM PUBLIC, anon, authenticated;
