-- ============================================================================
-- MIKRO-ERP POSTGRESQL & SUPABASE PRODUCTION ŞEMASI
-- Sürüm: 4.2.0 (Ekip kaptanı ve finans kaptanı rolleri, çok kalemli sipariş, düzeltmeye geri gönderme, iş atama,
--   fatura/dekont süreci, belgeler, yalnızca finans kaptanına açık bütçe modülü)
-- Dosya tekrar çalıştırılabilir; mevcut veritabanını yerinde yükseltir. Tek transaction içinde çalışması desteklenir:
-- bu yüzden sonradan eklenen enum değerleri SQL fonksiyonu/politika/CHECK içinde yalnızca ::text ile karşılaştırılır.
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
ALTER TYPE public.team_type ADD VALUE IF NOT EXISTS 'rocket'; -- ekran adları: electronics = RC, mechanics = Human Powered, rocket = Roket
DO $$ BEGIN CREATE TYPE public.order_status AS ENUM ('pending', 'approved', 'ordered', 'delivered', 'rejected'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'finance_captain';
ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'revision';
ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'cancelled';
DO $$ BEGIN CREATE TYPE public.doc_stage AS ENUM ('none', 'invoice_received', 'invoice_uploaded', 'receipt_uploaded'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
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
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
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
    total_price_cents BIGINT, -- NULL: henüz hiçbir kalemin fiyatı bilinmiyor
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
    CONSTRAINT chk_quantity_range CHECK (quantity > 0),
    CONSTRAINT chk_total_price_positive CHECK (total_price_cents >= 0)
);

-- Mevcut veritabanlarında orders.team ve users.application_note sütunları yoksa güvenli ekleme:
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ; -- dolu: üyeliği kapatılmış (is_approved = false)
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false; -- panel yöneticisi: set_my_role kullanabilir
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

-- 3.1. Sürüm 4 yükseltmesi
-- Üye (engineer) ekipsiz olamaz; finans rollerinin ekibi yoktur. Kaptanın ekibi, eski kayıtlarda NULL olabilir:
-- ekibi atanana kadar hiçbir siparişi görmez, kendi ekibini approve_user ile bir kez seçebilir.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS chk_engineer_team;
ALTER TABLE public.users ADD CONSTRAINT chk_engineer_team CHECK (
  is_approved = false
  OR (role::text = 'engineer' AND team IS NOT NULL)
  OR role::text = 'executive'
  OR (role::text IN ('finance', 'finance_captain') AND team IS NULL)
);

ALTER TABLE public.orders ALTER COLUMN total_price_cents DROP NOT NULL;
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS chk_quantity_range;
ALTER TABLE public.orders ADD CONSTRAINT chk_quantity_range CHECK (quantity > 0);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS item_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS unpriced_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS revision_note TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES public.users(id);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS assigned_by UUID REFERENCES public.users(id);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS doc_stage public.doc_stage NOT NULL DEFAULT 'none';

-- 4. İNDEKSLER
CREATE INDEX IF NOT EXISTS idx_orders_team_status ON public.orders (team, status);
CREATE INDEX IF NOT EXISTS idx_orders_assigned_to ON public.orders (assigned_to) WHERE assigned_to IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_created_at_desc ON public.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created_at ON public.orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_requested_by ON public.orders (requested_by);
CREATE INDEX IF NOT EXISTS idx_orders_team ON public.orders (team);
CREATE INDEX IF NOT EXISTS idx_users_role_team ON public.users (role, team);
CREATE INDEX IF NOT EXISTS idx_users_team_partial ON public.users (team) WHERE team IS NOT NULL;

-- ============================================================================
-- 5. RLS YARDIMCI FONKSİYONLARI (SECURITY DEFINER & STABLE)
-- ============================================================================

-- İkinci adım (MFA): doğrulanmış telefonu olan kullanıcı, kodu girmeden (aal2) hiçbir yetki alamaz.
-- auth.mfa_factors ve auth.jwt() Supabase'de hazırdır; yalnızca düz PostgreSQL'de oluşturulur.
DO $shim$
BEGIN
  IF to_regclass('auth.mfa_factors') IS NULL THEN
    CREATE TABLE auth.mfa_factors (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL, status TEXT NOT NULL);
  END IF;
  IF to_regprocedure('auth.jwt()') IS NULL THEN
    CREATE FUNCTION auth.jwt() RETURNS JSONB LANGUAGE sql STABLE
    AS $body$ SELECT nullif(current_setting('request.jwt.claims', true), '')::jsonb $body$;
  END IF;
END
$shim$;
CREATE OR REPLACE FUNCTION public.mfa_ok()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE((SELECT auth.jwt()) ->> 'aal', '') = 'aal2'
    OR NOT EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = (SELECT auth.uid()) AND status::text = 'verified');
$$;
REVOKE ALL ON FUNCTION public.mfa_ok() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mfa_ok() TO authenticated, service_role;

-- Onaylı herhangi bir üye
CREATE OR REPLACE FUNCTION public.is_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = (SELECT auth.uid()) AND is_approved = true AND public.mfa_ok()
  );
$$;
REVOKE ALL ON FUNCTION public.is_member() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_member() TO authenticated, service_role;

-- Ekip kaptanı
CREATE OR REPLACE FUNCTION public.is_executive()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = (SELECT auth.uid()) AND is_approved = true AND public.mfa_ok() AND role::text = 'executive'
  );
$$;
REVOKE ALL ON FUNCTION public.is_executive() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_executive() TO authenticated, service_role;

-- Finans üyesi veya finans kaptanı (DİKKAT: 4.0 öncesinde kaptanı da kapsıyordu, artık kapsamaz)
CREATE OR REPLACE FUNCTION public.is_finance()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = (SELECT auth.uid()) AND is_approved = true AND public.mfa_ok() AND role::text IN ('finance', 'finance_captain')
  );
$$;
REVOKE ALL ON FUNCTION public.is_finance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_finance() TO authenticated, service_role;

-- Finans kaptanı (Dilara)
CREATE OR REPLACE FUNCTION public.is_finance_captain()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = (SELECT auth.uid()) AND is_approved = true AND public.mfa_ok() AND role::text = 'finance_captain'
  );
$$;
REVOKE ALL ON FUNCTION public.is_finance_captain() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_finance_captain() TO authenticated, service_role;

-- Katalog yönetimi
CREATE OR REPLACE FUNCTION public.can_manage_catalog()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = (SELECT auth.uid()) AND is_approved = true AND public.mfa_ok() AND role::text IN ('executive', 'finance', 'finance_captain')
  );
$$;
REVOKE ALL ON FUNCTION public.can_manage_catalog() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_catalog() TO authenticated, service_role;

-- Üyenin veya kaptanın ekibi
CREATE OR REPLACE FUNCTION public.my_team()
RETURNS public.team_type
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT team FROM public.users
  WHERE id = (SELECT auth.uid()) AND is_approved = true AND public.mfa_ok() AND role::text IN ('engineer', 'executive');
$$;
REVOKE ALL ON FUNCTION public.my_team() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_team() TO authenticated, service_role;

-- Ekibi olan üye ve kaptan
CREATE OR REPLACE FUNCTION public.can_create_order()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = (SELECT auth.uid()) AND is_approved = true AND public.mfa_ok() AND role::text IN ('engineer', 'executive') AND team IS NOT NULL
  );
$$;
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
      kind IN ('created', 'updated', 'revision_requested', 'resubmitted', 'approved', 'assigned', 'ordered', 'delivered', 'rejected',
               'cancelled', 'price_changed', 'invoice_received', 'invoice_uploaded', 'receipt_uploaded', 'comment')
    ),
    CONSTRAINT chk_order_event_comment CHECK (
      kind <> 'comment' OR (body IS NOT NULL AND char_length(trim(body)) BETWEEN 1 AND 1000)
    )
);
CREATE INDEX IF NOT EXISTS idx_order_events_order ON public.order_events (order_id, created_at);
CREATE INDEX IF NOT EXISTS idx_order_events_actor ON public.order_events (actor_id);

ALTER TABLE public.order_events ADD COLUMN IF NOT EXISTS target_id UUID REFERENCES public.users(id); -- 'assigned' olayında atanan kişi
ALTER TABLE public.order_events DROP CONSTRAINT IF EXISTS chk_order_event_kind;
ALTER TABLE public.order_events ADD CONSTRAINT chk_order_event_kind CHECK (
  kind IN ('created', 'updated', 'revision_requested', 'resubmitted', 'approved', 'assigned', 'ordered', 'delivered', 'rejected',
           'cancelled', 'price_changed', 'invoice_received', 'invoice_uploaded', 'receipt_uploaded', 'comment')
);

-- 6.4. Sipariş kalemleri. Yazma yalnızca public.save_order ile (ad ve adet zorunlu, ürün kodu ve bağlantı isteğe bağlı; denetim orada).
-- orders.item_name sipariş başlığıdır; quantity / total_price_cents / item_count / unpriced_count kalemlerden hesaplanır.
CREATE TABLE IF NOT EXISTS public.order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    heading VARCHAR(100),                       -- "Motor sürücü", "Bağlantı elemanı" gibi başlık; kalemler buna göre gruplanır
    product_code VARCHAR(64),                   -- isteğe bağlı; eski (4.0 öncesi) kayıtlarda '-' olabilir
    name VARCHAR(255) NOT NULL,
    item_url TEXT,                              -- isteğe bağlı
    quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 100000),
    unit_price_cents BIGINT CHECK (unit_price_cents IS NULL OR unit_price_cents > 0), -- isteğe bağlı
    part_id UUID REFERENCES public.parts(id) ON DELETE SET NULL,
    UNIQUE (order_id, position)
);
ALTER TABLE public.order_items ALTER COLUMN product_code DROP NOT NULL; -- 4.0'da zorunluydu
CREATE INDEX IF NOT EXISTS idx_order_items_part ON public.order_items (part_id) WHERE part_id IS NOT NULL;

-- 6.5. Fatura ve dekont belgeleri. Dosyanın kendisi özel 'order-documents' Storage alanında, <order_id>/<dosya> yolundadır.
-- drive_file_id: Google Drive kopyası için ayrılmıştır (Drive bağlantısı kurulduğunda doldurulur).
CREATE TABLE IF NOT EXISTS public.order_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
    kind TEXT NOT NULL CHECK (kind IN ('invoice', 'receipt')),
    storage_path TEXT NOT NULL UNIQUE,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
    uploaded_by UUID NOT NULL REFERENCES public.users(id),
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    drive_file_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_order_documents_order ON public.order_documents (order_id, uploaded_at);

-- 6.6. Bütçe modülü tabloları (yalnızca finans kaptanı). Sipariş harcamaları orders'tan okunur, buraya kopyalanmaz.
CREATE TABLE IF NOT EXISTS public.cash_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
    amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
    occurred_on DATE NOT NULL DEFAULT CURRENT_DATE,
    source TEXT NOT NULL CHECK (source IN ('sponsor', 'university', 'foundation', 'member', 'other')),
    party VARCHAR(150) NOT NULL CHECK (char_length(trim(party)) >= 2), -- gelen: parayı getiren, giden: harcayan
    description VARCHAR(500) NOT NULL DEFAULT '',
    created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cash_entries_date ON public.cash_entries (occurred_on DESC);

CREATE TABLE IF NOT EXISTS public.finance_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind TEXT NOT NULL CHECK (kind IN ('support', 'foundation', 'general')), -- ani destek, vakıf, genel
    title VARCHAR(150) NOT NULL CHECK (char_length(trim(title)) >= 2),
    body VARCHAR(4000) NOT NULL DEFAULT '',
    amount_cents BIGINT CHECK (amount_cents IS NULL OR amount_cents > 0),
    noted_on DATE NOT NULL DEFAULT CURRENT_DATE,
    created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.debts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    direction TEXT NOT NULL CHECK (direction IN ('payable', 'receivable')), -- takımın borcu / takımın alacağı
    party VARCHAR(150) NOT NULL CHECK (char_length(trim(party)) >= 2),
    amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
    paid_cents BIGINT NOT NULL DEFAULT 0,
    due_on DATE,
    description VARCHAR(500) NOT NULL DEFAULT '',
    created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_debt_paid CHECK (paid_cents >= 0 AND paid_cents <= amount_cents)
);

-- Vakıf tablosu: vakfa gönderilen ödeme talepleri şablonu.
CREATE TABLE IF NOT EXISTS public.foundation_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
    document_no VARCHAR(64) NOT NULL DEFAULT '',
    supplier VARCHAR(150) NOT NULL CHECK (char_length(trim(supplier)) >= 2),
    description VARCHAR(500) NOT NULL DEFAULT '',
    amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
    payment_method TEXT NOT NULL DEFAULT 'transfer' CHECK (payment_method IN ('transfer', 'card', 'cash')),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'paid')),
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
    created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 7. TRIGGERLAR VE İŞLEM FONKSİYONLARI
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
    IF v_wish_team IN ('electronics', 'mechanics', 'rocket') THEN
      v_requested_team := v_wish_team::public.team_type;
    END IF;
  END IF;

  -- Yönetici tarafından app_meta_data ile önceden yetkilendirilmiş hesaplar (ör. ilk Kaptan) doğrudan onaylı açılır.
  IF v_admin_role IN ('executive', 'finance', 'finance_captain') THEN
    v_role := v_admin_role::public.user_role;
    IF v_admin_role = 'executive' AND v_admin_team IN ('electronics', 'mechanics', 'rocket') THEN
      v_team := v_admin_team::public.team_type;
    END IF;
    v_requested_role := v_role;
    v_requested_team := NULL;
    v_is_approved := true;
  ELSIF v_admin_role = 'engineer' AND v_admin_team IN ('electronics', 'mechanics', 'rocket') THEN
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

-- 7.2. Üye onaylama ve rol/ekip değiştirme (yalnızca kaptan). Onaylı üyede de aynı fonksiyon kullanılır.
-- Takımda tek finans kaptanı olur: yenisi atanınca önceki finans üyesine döner.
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
  v_me UUID := (SELECT auth.uid());
  v_user public.users%ROWTYPE;
  v_role public.user_role;
  v_team public.team_type;
BEGIN
  IF NOT public.is_executive() THEN
    RAISE EXCEPTION 'Üye onayı ve rol değişikliği yalnızca Kaptan tarafından yapılabilir.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('approve_user'));
  SELECT * INTO v_user FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kullanıcı bulunamadı.' USING ERRCODE = 'no_data_found';
  END IF;

  v_role := COALESCE(p_role, v_user.requested_role);
  v_team := CASE WHEN v_role IN ('engineer', 'executive') THEN COALESCE(p_team, v_user.team, v_user.requested_team) END;

  -- Kaptan kendi rolünü değiştiremez; yalnızca ekibi hiç atanmamışsa bir kez seçebilir.
  IF p_user_id = v_me AND NOT (v_user.team IS NULL AND v_role = 'executive') THEN
    RAISE EXCEPTION 'Kendi rolünüzü veya ekibinizi değiştiremezsiniz.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_role IN ('engineer', 'executive') AND v_team IS NULL THEN
    RAISE EXCEPTION 'Üye ve kaptan için ekip seçilmelidir.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_role = 'finance_captain' THEN
    UPDATE public.users SET role = 'finance', updated_at = now() WHERE role = 'finance_captain' AND id <> p_user_id;
  END IF;

  UPDATE public.users
  SET is_approved = true,
      deactivated_at = NULL,
      role = v_role,
      team = v_team,
      approved_by = CASE WHEN v_user.is_approved THEN approved_by ELSE v_me END,
      approved_at = CASE WHEN v_user.is_approved THEN approved_at ELSE now() END,
      updated_at = now()
  WHERE id = p_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_user(UUID, public.user_role, public.team_type) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_user(UUID, public.user_role, public.team_type) TO authenticated, service_role;

-- Panel yöneticisi (geliştirme ve deneme için): kendi rolünü değiştirerek her sayfayı görebilir. Yalnızca SQL ile verilir:
--   UPDATE public.users SET is_admin = true WHERE email = '...';
CREATE OR REPLACE FUNCTION public.set_my_role(p_role public.user_role, p_team public.team_type DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_role::text IN ('engineer', 'executive') AND p_team IS NULL THEN
    RAISE EXCEPTION 'Üye ve kaptan için ekip seçilmelidir.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.users
  SET role = p_role, team = CASE WHEN p_role::text IN ('engineer', 'executive') THEN p_team END, updated_at = now()
  WHERE id = (SELECT auth.uid()) AND is_admin AND is_approved AND public.mfa_ok();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rol değiştirme yalnızca panel yöneticisine açıktır.' USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_my_role(public.user_role, public.team_type) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_role(public.user_role, public.team_type) TO authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 7.3. Yeni sipariş her zaman çağıranın adına, kendi ekibine ve 'pending' olarak açılır.
CREATE OR REPLACE FUNCTION public.trg_orders_sanitize_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_me UUID := (SELECT auth.uid());
BEGIN
  IF v_me IS NOT NULL THEN
    NEW.requested_by := v_me;
    NEW.team := public.my_team();
  END IF;
  IF NEW.team IS NULL THEN
    RAISE EXCEPTION 'Sipariş açmak için bir ekibe atanmış olmalısınız.' USING ERRCODE = 'check_violation';
  END IF;

  NEW.id := gen_random_uuid();
  NEW.status := 'pending';
  NEW.doc_stage := 'none';
  NEW.created_at := now();
  NEW.updated_at := now();
  NEW.finance_approved_at := NULL;
  NEW.ordered_at := NULL;
  NEW.delivered_at := NULL;
  NEW.rejected_at := NULL;
  NEW.cancelled_at := NULL;
  NEW.approved_by := NULL;
  NEW.reject_reason := NULL;
  NEW.revision_note := NULL;
  NEW.assigned_to := NULL;
  NEW.assigned_by := NULL;
  NEW.assigned_at := NULL;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_orders_sanitize_insert ON public.orders;
CREATE TRIGGER trg_orders_sanitize_insert
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_orders_sanitize_insert();

-- 7.3b. Sezonluk bütçe tavanı. budget_settings satırı kilitlendiği için eşzamanlı işlemler sıraya girer.
-- Bütçe rakamları yalnızca finans kaptanına açık olduğundan hata metni tutar içermez.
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
  SELECT total_limit_cents INTO v_limit FROM public.budget_settings WHERE id = 1 FOR UPDATE;
  IF v_limit IS NULL THEN
    RAISE EXCEPTION 'Sezonluk bütçe ayarı bulunamadı.' USING ERRCODE = 'no_data_found';
  END IF;

  SELECT COALESCE(SUM(total_price_cents), 0) INTO v_spent
  FROM public.orders
  WHERE status IN ('approved', 'ordered', 'delivered') AND id <> p_order_id;

  IF v_spent + COALESCE(p_amount_cents, 0) > v_limit THEN
    RAISE EXCEPTION 'Bu sipariş sezonluk bütçe tavanını aşıyor. Finans kaptanıyla görüşün.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.assert_budget_available(UUID, BIGINT) FROM PUBLIC, anon, authenticated;

-- 7.4. Durum makinesi. İstemci yalnızca GRANT edilen sütunları yazabilir (bölüm 8); içerik save_order, belge adımı belge
-- fonksiyonlarıyla değişir. Burada her geçişin yetkisi ve sırası denetlenir.
--   pending  -> approved   ekip kaptanı: asıl siparişi finansa iletir
--   pending  -> revision   ekip kaptanı: düzeltme için üyeye geri gönderir (revision_note, en az 5 karakter)
--   revision -> pending    talep sahibi: save_order ile yeniden gönderir
--   pending  -> rejected   ekip kaptanı; approved -> rejected ekip kaptanı veya finans kaptanı (reject_reason, en az 5 karakter)
--   pending | revision -> cancelled  talep sahibi
--   approved -> ordered    atanan finans üyesi veya finans kaptanı (tutar zorunlu)
--   ordered  -> delivered  talep sahibi, ekip kaptanı, atanan finans üyesi veya finans kaptanı
CREATE OR REPLACE FUNCTION public.trg_orders_state_machine()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_me UUID := (SELECT auth.uid());
  -- auth.uid() yoksa (SQL Editor, service_role) yönetici işlemi sayılır.
  v_admin BOOLEAN := v_me IS NULL;
  v_owner BOOLEAN := OLD.requested_by = v_me;
  v_captain BOOLEAN := public.is_executive() AND COALESCE(OLD.team = public.my_team(), false);
  v_fin_captain BOOLEAN := public.is_finance_captain();
  v_handler BOOLEAN := v_fin_captain OR (public.is_finance() AND COALESCE(OLD.assigned_to = v_me, false));
BEGIN
  NEW.id := OLD.id;
  NEW.team := OLD.team;
  NEW.requested_by := OLD.requested_by;
  NEW.created_at := OLD.created_at;
  NEW.finance_approved_at := OLD.finance_approved_at;
  NEW.approved_by := OLD.approved_by;
  NEW.ordered_at := OLD.ordered_at;
  NEW.delivered_at := OLD.delivered_at;
  NEW.rejected_at := OLD.rejected_at;
  NEW.cancelled_at := OLD.cancelled_at;
  NEW.assigned_by := OLD.assigned_by;
  NEW.assigned_at := OLD.assigned_at;
  NEW.updated_at := now();
  IF NEW.status IS DISTINCT FROM 'rejected' THEN NEW.reject_reason := NULL; END IF;
  IF NEW.status IS DISTINCT FROM 'revision' THEN NEW.revision_note := NULL; END IF;

  -- İş atama
  IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
    IF NOT (v_fin_captain OR v_admin) THEN
      RAISE EXCEPTION 'İş atamasını yalnızca finans kaptanı yapabilir.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF OLD.status NOT IN ('approved', 'ordered', 'delivered') THEN
      RAISE EXCEPTION 'Yalnızca kaptanın finansa ilettiği sipariş atanabilir.' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.assigned_to IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.users
      WHERE id = NEW.assigned_to AND is_approved AND role IN ('finance', 'finance_captain')
    ) THEN
      RAISE EXCEPTION 'İş yalnızca onaylı bir finans üyesine atanabilir.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.assigned_by := v_me;
    NEW.assigned_at := CASE WHEN NEW.assigned_to IS NULL THEN NULL ELSE now() END;
  END IF;

  -- Belge adımı: sıra sabittir, atlanamaz ve geri alınamaz.
  IF NEW.doc_stage IS DISTINCT FROM OLD.doc_stage THEN
    IF NOT (v_handler OR v_admin) THEN
      RAISE EXCEPTION 'Fatura ve dekont adımlarını yalnızca atanan finans üyesi veya finans kaptanı işler.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF OLD.status NOT IN ('ordered', 'delivered') THEN
      RAISE EXCEPTION 'Fatura süreci sipariş satın alındıktan sonra başlar.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT ((OLD.doc_stage, NEW.doc_stage) IN (
      ('none', 'invoice_received'), ('invoice_received', 'invoice_uploaded'), ('invoice_uploaded', 'receipt_uploaded')
    )) THEN
      RAISE EXCEPTION 'Sıra sabittir: fatura alındı, fatura yüklendi, dekont yüklendi.' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Tutar
  IF NEW.total_price_cents IS DISTINCT FROM OLD.total_price_cents THEN
    IF OLD.status IN ('pending', 'revision') THEN
      IF NOT (v_owner OR v_admin) THEN
        RAISE EXCEPTION 'Talebin içeriğini yalnızca sahibi düzenleyebilir.' USING ERRCODE = 'insufficient_privilege';
      END IF;
    ELSIF OLD.status = 'approved' AND NEW.status IN ('approved', 'ordered') AND (v_handler OR v_admin) THEN
      IF NEW.total_price_cents IS NULL OR NEW.total_price_cents <= 0 THEN
        RAISE EXCEPTION 'Tutar sıfırdan büyük olmalıdır.' USING ERRCODE = 'check_violation';
      END IF;
      PERFORM public.assert_budget_available(OLD.id, NEW.total_price_cents);
    ELSE
      RAISE EXCEPTION 'Tutar yalnızca satın alma aşamasında, siparişi yürüten finans tarafından değiştirilebilir.' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  IF NEW.status = OLD.status THEN
    -- Ret ve düzeltme notları sonradan değiştirilemez.
    NEW.reject_reason := OLD.reject_reason;
    NEW.revision_note := OLD.revision_note;
    RETURN NEW;
  END IF;

  -- Durum geçişleri
  IF OLD.status = 'pending' AND NEW.status = 'approved' THEN
    IF NOT (v_captain OR v_admin) THEN
      RAISE EXCEPTION 'Asıl siparişi finansa yalnızca ekibin kaptanı iletebilir.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    PERFORM public.assert_budget_available(OLD.id, NEW.total_price_cents);
    NEW.finance_approved_at := now();
    NEW.approved_by := v_me;

  ELSIF OLD.status = 'pending' AND NEW.status = 'revision' THEN
    IF NOT (v_captain OR v_admin) THEN
      RAISE EXCEPTION 'Talebi düzeltme için yalnızca ekibin kaptanı geri gönderebilir.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF char_length(trim(COALESCE(NEW.revision_note, ''))) < 5 THEN
      RAISE EXCEPTION 'Düzeltme notu en az 5 karakter olmalıdır.' USING ERRCODE = 'check_violation';
    END IF;

  ELSIF OLD.status = 'revision' AND NEW.status = 'pending' THEN
    IF NOT (v_owner OR v_admin) THEN
      RAISE EXCEPTION 'Talebi yalnızca sahibi yeniden gönderebilir.' USING ERRCODE = 'insufficient_privilege';
    END IF;

  ELSIF OLD.status IN ('pending', 'approved') AND NEW.status = 'rejected' THEN
    IF NOT (v_captain OR v_admin OR (v_fin_captain AND OLD.status = 'approved')) THEN
      RAISE EXCEPTION 'Bu siparişi reddetme yetkiniz yok.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF char_length(trim(COALESCE(NEW.reject_reason, ''))) < 5 THEN
      RAISE EXCEPTION 'Ret gerekçesi en az 5 karakter olmalıdır.' USING ERRCODE = 'check_violation';
    END IF;
    NEW.rejected_at := now();

  ELSIF OLD.status IN ('pending', 'revision') AND NEW.status = 'cancelled' THEN
    IF NOT (v_owner OR v_admin) THEN
      RAISE EXCEPTION 'Talebi yalnızca sahibi iptal edebilir.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.cancelled_at := now();

  ELSIF OLD.status = 'approved' AND NEW.status = 'ordered' THEN
    IF NOT (v_handler OR v_admin) THEN
      RAISE EXCEPTION 'Satın almayı yalnızca atanan finans üyesi veya finans kaptanı işaretleyebilir.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.total_price_cents IS NULL OR NEW.total_price_cents <= 0 THEN
      RAISE EXCEPTION 'Satın alma için gerçek tutar girilmelidir.' USING ERRCODE = 'check_violation';
    END IF;
    PERFORM public.assert_budget_available(OLD.id, NEW.total_price_cents);
    NEW.ordered_at := now();

  ELSIF OLD.status = 'ordered' AND NEW.status = 'delivered' THEN
    IF NOT (v_owner OR v_captain OR v_handler OR v_admin) THEN
      RAISE EXCEPTION 'Bu siparişi teslim alma yetkiniz yok.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.delivered_at := now();

  ELSE
    RAISE EXCEPTION 'Geçersiz durum geçişi: % -> %.', OLD.status, NEW.status USING ERRCODE = 'integrity_constraint_violation';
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
      RAISE EXCEPTION 'Bütçe limiti, onaylanmış ve satın alınmış harcamaların toplamının altına düşürülemez.'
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

-- 7.5c. Etkinlik geçmişi: her adım kişi ve tam zaman damgasıyla yazılır; kayıtlar değiştirilemez ve silinemez.
-- 'updated' olayını save_order yazar.
CREATE OR REPLACE FUNCTION public.trg_orders_log_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_me UUID := (SELECT auth.uid());
  v_price BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.order_events (order_id, actor_id, kind, to_cents)
    VALUES (NEW.id, COALESCE(v_me, NEW.requested_by), 'created', NEW.total_price_cents);
    RETURN NULL;
  END IF;

  v_price := OLD.total_price_cents IS DISTINCT FROM NEW.total_price_cents;

  IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
    INSERT INTO public.order_events (order_id, actor_id, kind, target_id) VALUES (NEW.id, v_me, 'assigned', NEW.assigned_to);
  END IF;

  IF NEW.doc_stage IS DISTINCT FROM OLD.doc_stage THEN
    INSERT INTO public.order_events (order_id, actor_id, kind) VALUES (NEW.id, v_me, NEW.doc_stage::text);
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.order_events (order_id, actor_id, kind, body, from_cents, to_cents)
    VALUES (
      NEW.id, v_me,
      CASE NEW.status::text WHEN 'revision' THEN 'revision_requested' WHEN 'pending' THEN 'resubmitted' ELSE NEW.status::text END,
      COALESCE(NEW.reject_reason, NEW.revision_note),
      CASE WHEN v_price THEN OLD.total_price_cents END,
      CASE WHEN v_price THEN NEW.total_price_cents END
    );
  ELSIF v_price AND NEW.status = 'approved' THEN
    INSERT INTO public.order_events (order_id, actor_id, kind, from_cents, to_cents)
    VALUES (NEW.id, v_me, 'price_changed', OLD.total_price_cents, NEW.total_price_cents);
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_orders_log_event ON public.orders;
CREATE TRIGGER trg_orders_log_event
  AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_orders_log_event();

-- 7.6. Talep oluşturma ve düzenleme (kalemlerle birlikte tek işlemde).
-- p_order_id NULL: yeni talep. Dolu: sahibinin 'pending' veya 'revision' talebi; 'revision' ise yeniden kaptana gönderilir.
-- p_order: { title?, justification?, needed_by?, priority? }
-- p_items: [{ name, quantity, product_code?, item_url?, unit_price_cents?, heading?, part_id? }] (1-200 kalem)
CREATE OR REPLACE FUNCTION public.save_order(p_order_id UUID, p_order JSONB, p_items JSONB)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_me UUID := (SELECT auth.uid());
  v_id UUID;
  v_status TEXT;
  v_team public.team_type := public.my_team();
  v_n INTEGER;
  v_title TEXT;
  v_total BIGINT;
  v_old_total BIGINT;
  v_unpriced INTEGER;
  v_qty INTEGER;
  v_url TEXT;
  r RECORD;
BEGIN
  IF NOT public.can_create_order() THEN
    RAISE EXCEPTION 'Sipariş talebi oluşturma yetkiniz yok.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'Siparişe en az bir kalem ekleyin.' USING ERRCODE = 'check_violation';
  END IF;
  v_n := jsonb_array_length(p_items);
  IF v_n < 1 OR v_n > 200 THEN
    RAISE EXCEPTION 'Bir siparişte 1-200 kalem olabilir.' USING ERRCODE = 'check_violation';
  END IF;

  FOR r IN
    SELECT x.ord, trim(x.i->>'product_code') AS code, trim(x.i->>'name') AS name, NULLIF(trim(x.i->>'item_url'), '') AS url,
           (x.i->>'quantity')::integer AS qty, (x.i->>'unit_price_cents')::bigint AS price,
           NULLIF(x.i->>'part_id', '')::uuid AS part_id
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS x(i, ord)
  LOOP
    IF char_length(r.code) > 64 THEN
      RAISE EXCEPTION '%. kalem: ürün kodu en fazla 64 karakter olabilir.', r.ord USING ERRCODE = 'check_violation';
    ELSIF COALESCE(char_length(r.name), 0) NOT BETWEEN 2 AND 255 THEN
      RAISE EXCEPTION '%. kalem: ürün adı 2-255 karakter olmalıdır.', r.ord USING ERRCODE = 'check_violation';
    ELSIF r.url IS NOT NULL AND r.url !~* '^https?://[^\s/$.?#].[^\s]*$' THEN
      RAISE EXCEPTION '%. kalem: ürün bağlantısı http:// veya https:// ile başlamalıdır.', r.ord USING ERRCODE = 'check_violation';
    ELSIF r.qty IS NULL OR r.qty NOT BETWEEN 1 AND 100000 THEN
      RAISE EXCEPTION '%. kalem: adet 1-100.000 arasında olmalıdır.', r.ord USING ERRCODE = 'check_violation';
    ELSIF r.price IS NOT NULL AND r.price <= 0 THEN
      RAISE EXCEPTION '%. kalem: birim fiyat sıfırdan büyük olmalıdır.', r.ord USING ERRCODE = 'check_violation';
    ELSIF r.part_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.parts WHERE id = r.part_id AND department = v_team) THEN
      RAISE EXCEPTION '%. kalem: katalog parçası ekibinize ait değil.', r.ord USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;

  SELECT SUM((i->>'quantity')::integer * (i->>'unit_price_cents')::bigint),
         COUNT(*) FILTER (WHERE i->>'unit_price_cents' IS NULL),
         SUM((i->>'quantity')::integer)
  INTO v_total, v_unpriced, v_qty
  FROM jsonb_array_elements(p_items) AS i;

  v_title := left(COALESCE(
    NULLIF(trim(p_order->>'title'), ''),
    (p_items->0->>'name') || CASE WHEN v_n > 1 THEN ' ve ' || (v_n - 1) || ' kalem daha' ELSE '' END
  ), 255);
  v_url := CASE WHEN v_n = 1 THEN NULLIF(trim(p_items->0->>'item_url'), '') END;

  IF p_order_id IS NULL THEN
    INSERT INTO public.orders (requested_by, team, item_name, item_url, quantity, total_price_cents, item_count, unpriced_count,
                               justification, needed_by, priority)
    VALUES (v_me, v_team, v_title, v_url, v_qty, v_total, v_n, v_unpriced,
            NULLIF(trim(p_order->>'justification'), ''), NULLIF(p_order->>'needed_by', '')::date,
            COALESCE(NULLIF(p_order->>'priority', ''), 'normal')::public.order_priority)
    RETURNING id INTO v_id;
  ELSE
    SELECT id, status::text, total_price_cents INTO v_id, v_status, v_old_total
    FROM public.orders WHERE id = p_order_id AND requested_by = v_me FOR UPDATE;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Talep bulunamadı veya size ait değil.' USING ERRCODE = 'insufficient_privilege';
    ELSIF v_status NOT IN ('pending', 'revision') THEN
      RAISE EXCEPTION 'Finansa iletilmiş veya kapanmış talep düzenlenemez.' USING ERRCODE = 'check_violation';
    END IF;

    UPDATE public.orders
    SET item_name = v_title, item_url = v_url, quantity = v_qty, total_price_cents = v_total,
        item_count = v_n, unpriced_count = v_unpriced,
        justification = NULLIF(trim(p_order->>'justification'), ''),
        needed_by = NULLIF(p_order->>'needed_by', '')::date,
        priority = COALESCE(NULLIF(p_order->>'priority', ''), 'normal')::public.order_priority,
        status = 'pending'
    WHERE id = v_id;
    DELETE FROM public.order_items WHERE order_id = v_id;

    IF v_status = 'pending' THEN
      INSERT INTO public.order_events (order_id, actor_id, kind, from_cents, to_cents)
      VALUES (v_id, v_me, 'updated',
              CASE WHEN v_old_total IS DISTINCT FROM v_total THEN v_old_total END,
              CASE WHEN v_old_total IS DISTINCT FROM v_total THEN v_total END);
    END IF;
  END IF;

  INSERT INTO public.order_items (order_id, position, heading, product_code, name, item_url, quantity, unit_price_cents, part_id)
  SELECT v_id, x.ord, left(NULLIF(trim(x.i->>'heading'), ''), 100), NULLIF(trim(x.i->>'product_code'), ''), trim(x.i->>'name'), NULLIF(trim(x.i->>'item_url'), ''),
         (x.i->>'quantity')::integer, (x.i->>'unit_price_cents')::bigint, NULLIF(x.i->>'part_id', '')::uuid
  FROM jsonb_array_elements(p_items) WITH ORDINALITY AS x(i, ord);

  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_order(UUID, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_order(UUID, JSONB, JSONB) TO authenticated;

-- 7.7a. Sipariş görünürlüğü ve belge yetkisi. orders_select_policy ile aynı kural olmalıdır.
CREATE OR REPLACE FUNCTION public.can_view_order(p_order_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = p_order_id AND (
      (o.requested_by = (SELECT auth.uid()) AND (SELECT public.is_member()))
      OR ((SELECT public.is_executive()) AND o.team = (SELECT public.my_team()))
      OR ((SELECT public.is_finance_captain()) AND o.finance_approved_at IS NOT NULL)
      OR (o.assigned_to = (SELECT auth.uid()) AND (SELECT public.is_finance()))
    )
  );
$$;

-- Siparişi yürüten finans: atanan üye veya finans kaptanı
CREATE OR REPLACE FUNCTION public.can_handle_order(p_order_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = p_order_id AND o.finance_approved_at IS NOT NULL
      AND ((SELECT public.is_finance_captain()) OR (o.assigned_to = (SELECT auth.uid()) AND (SELECT public.is_finance())))
  );
$$;

-- Storage yolundaki ilk klasör (<order_id>/...) üzerinden yetki. p_write: yükleme; aksi halde dosyayı açma.
-- Dosyayı açabilenler: siparişi yürüten finans ve ekibin kaptanı.
CREATE OR REPLACE FUNCTION public.can_access_document_path(p_name TEXT, p_write BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_folder TEXT := split_part(p_name, '/', 1);
BEGIN
  IF v_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  RETURN public.can_handle_order(v_folder::uuid)
    OR (NOT p_write AND public.is_executive() AND public.can_view_order(v_folder::uuid));
END;
$$;

REVOKE ALL ON FUNCTION public.can_view_order(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_handle_order(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_access_document_path(TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_order(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_handle_order(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_access_document_path(TEXT, BOOLEAN) TO authenticated, service_role;

-- 7.7b. Belge süreci: 1) fatura alındı  2) fatura yüklendi  3) dekont yüklendi
CREATE OR REPLACE FUNCTION public.mark_invoice_received(p_order_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.can_handle_order(p_order_id) THEN
    RAISE EXCEPTION 'Bu siparişin belgelerini işleme yetkiniz yok.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.orders SET doc_stage = 'invoice_received' WHERE id = p_order_id;
END;
$$;

-- Yüklenen dosyayı kaydeder ve sıradaki adıma geçirir. Aynı türden ek belge de eklenebilir (adım değişmez).
CREATE OR REPLACE FUNCTION public.add_order_document(
  p_order_id UUID, p_kind TEXT, p_storage_path TEXT, p_file_name TEXT, p_mime_type TEXT, p_size_bytes BIGINT
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_stage TEXT;
  v_id UUID;
BEGIN
  IF NOT public.can_handle_order(p_order_id) THEN
    RAISE EXCEPTION 'Bu siparişin belgelerini işleme yetkiniz yok.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_storage_path NOT LIKE p_order_id::text || '/%' THEN
    RAISE EXCEPTION 'Geçersiz belge yolu.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT doc_stage::text INTO v_stage FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF p_kind = 'invoice' AND v_stage = 'none' THEN
    RAISE EXCEPTION 'Önce faturanın alındığını işaretleyin.' USING ERRCODE = 'check_violation';
  ELSIF p_kind = 'receipt' AND v_stage NOT IN ('invoice_uploaded', 'receipt_uploaded') THEN
    RAISE EXCEPTION 'Dekonttan önce fatura yüklenmelidir.' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.order_documents (order_id, kind, storage_path, file_name, mime_type, size_bytes, uploaded_by)
  VALUES (p_order_id, p_kind, p_storage_path, left(p_file_name, 255), p_mime_type, p_size_bytes, (SELECT auth.uid()))
  RETURNING id INTO v_id;

  IF p_kind = 'invoice' AND v_stage = 'invoice_received' THEN
    UPDATE public.orders SET doc_stage = 'invoice_uploaded' WHERE id = p_order_id;
  ELSIF p_kind = 'receipt' AND v_stage = 'invoice_uploaded' THEN
    UPDATE public.orders SET doc_stage = 'receipt_uploaded' WHERE id = p_order_id;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_invoice_received(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_order_document(UUID, TEXT, TEXT, TEXT, TEXT, BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_invoice_received(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_order_document(UUID, TEXT, TEXT, TEXT, TEXT, BIGINT) TO authenticated;

-- 7.7c. Görülebilen siparişlerde adı geçen herkesin yalnızca id ve ad soyadı (users RLS'i diğer bilgileri gizler).
CREATE OR REPLACE FUNCTION public.order_requester_names()
RETURNS TABLE (id UUID, full_name TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH visible AS (
    SELECT o.id, o.requested_by, o.approved_by, o.assigned_to
    FROM public.orders o
    WHERE (o.requested_by = (SELECT auth.uid()) AND (SELECT public.is_member()))
       OR ((SELECT public.is_executive()) AND o.team = (SELECT public.my_team()))
       OR ((SELECT public.is_finance_captain()) AND o.finance_approved_at IS NOT NULL)
       OR (o.assigned_to = (SELECT auth.uid()) AND (SELECT public.is_finance()))
  ),
  people AS (
    SELECT requested_by AS user_id FROM visible
    UNION SELECT approved_by FROM visible
    UNION SELECT assigned_to FROM visible
    UNION SELECT e.actor_id FROM public.order_events e JOIN visible v ON v.id = e.order_id
    UNION SELECT e.target_id FROM public.order_events e JOIN visible v ON v.id = e.order_id
  )
  SELECT u.id, COALESCE(NULLIF(u.full_name, ''), split_part(u.email, '@', 1)) FROM people p JOIN public.users u ON u.id = p.user_id;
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

-- 7.9. 4.0 öncesi tek ürünlü siparişler için kalem kaydı (bir kez).
INSERT INTO public.order_items (order_id, position, product_code, name, item_url, quantity, unit_price_cents, part_id)
SELECT o.id, 1, COALESCE(p.code, '-'), o.item_name, o.item_url, LEAST(o.quantity, 100000),
       NULLIF(round(o.total_price_cents::numeric / o.quantity), 0)::bigint, o.part_id
FROM public.orders o
LEFT JOIN public.parts p ON p.id = o.part_id
WHERE NOT EXISTS (SELECT 1 FROM public.order_items i WHERE i.order_id = o.id);

-- ============================================================================
-- 8. ROW LEVEL SECURITY, YETKİLER VE STORAGE
-- ============================================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','orders','order_items','order_documents','order_events','parts','part_price_history',
                           'budget_settings','cash_entries','finance_notes','debts','foundation_entries'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    -- Supabase yeni tablolara varsayılan olarak tüm yetkileri verir; önce sıfırlanır, sonra yalnızca gerekenler açılır.
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- 8.1. users: kendisi; kaptan herkesi, finans kaptanı iş atamak için finans üyelerini görür.
GRANT SELECT ON public.users TO authenticated;
DROP POLICY IF EXISTS "users_select_policy" ON public.users;
CREATE POLICY "users_select_policy" ON public.users FOR SELECT TO authenticated USING (
  id = (SELECT auth.uid())
  OR (SELECT public.is_executive())
  OR ((SELECT public.is_finance_captain()) AND is_approved AND role::text IN ('finance', 'finance_captain'))
);

-- 8.2. orders: herkes yalnızca kendi sorumluluğunu görür. INSERT/DELETE yok (save_order; iptal bir durumdur).
GRANT SELECT ON public.orders TO authenticated;
GRANT UPDATE (status, total_price_cents, reject_reason, revision_note, assigned_to) ON public.orders TO authenticated;
DROP POLICY IF EXISTS "orders_insert_policy" ON public.orders;
DROP POLICY IF EXISTS "orders_delete_policy" ON public.orders;
DROP POLICY IF EXISTS "orders_select_policy" ON public.orders;
CREATE POLICY "orders_select_policy" ON public.orders FOR SELECT TO authenticated USING (
  (requested_by = (SELECT auth.uid()) AND (SELECT public.is_member()))
  OR ((SELECT public.is_executive()) AND team = (SELECT public.my_team()))
  OR ((SELECT public.is_finance_captain()) AND finance_approved_at IS NOT NULL)
  OR (assigned_to = (SELECT auth.uid()) AND (SELECT public.is_finance()))
);
-- Görebilen güncellemeyi deneyebilir; hangi geçişi yapabileceğine trg_orders_state_machine karar verir.
DROP POLICY IF EXISTS "orders_update_policy" ON public.orders;
CREATE POLICY "orders_update_policy" ON public.orders FOR UPDATE TO authenticated USING (
  (requested_by = (SELECT auth.uid()) AND (SELECT public.is_member()))
  OR ((SELECT public.is_executive()) AND team = (SELECT public.my_team()))
  OR ((SELECT public.is_finance_captain()) AND finance_approved_at IS NOT NULL)
  OR (assigned_to = (SELECT auth.uid()) AND (SELECT public.is_finance()))
) WITH CHECK (true);

-- 8.3. Siparişe bağlı kayıtlar: siparişi gören bunları da görür (alt sorgu orders RLS'inden geçer).
GRANT SELECT ON public.order_items, public.order_documents, public.order_events TO authenticated;
GRANT INSERT (order_id, body) ON public.order_events TO authenticated;
DROP POLICY IF EXISTS "order_items_select_policy" ON public.order_items;
CREATE POLICY "order_items_select_policy" ON public.order_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id));
DROP POLICY IF EXISTS "order_documents_select_policy" ON public.order_documents;
CREATE POLICY "order_documents_select_policy" ON public.order_documents FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_documents.order_id));
DROP POLICY IF EXISTS "order_events_select_policy" ON public.order_events;
CREATE POLICY "order_events_select_policy" ON public.order_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_events.order_id));
DROP POLICY IF EXISTS "order_events_comment_policy" ON public.order_events;
CREATE POLICY "order_events_comment_policy" ON public.order_events FOR INSERT TO authenticated WITH CHECK (
  kind = 'comment' AND actor_id = (SELECT auth.uid()) AND from_cents IS NULL AND to_cents IS NULL AND target_id IS NULL
  AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_events.order_id)
);

-- 8.4. Katalog: üye kendi ekibinin parçalarını görür; kaptan ve finans hepsini görür ve yönetir.
GRANT SELECT, INSERT, UPDATE ON public.parts TO authenticated;
GRANT SELECT ON public.part_price_history TO authenticated;
DROP POLICY IF EXISTS "parts_select_policy" ON public.parts;
CREATE POLICY "parts_select_policy" ON public.parts FOR SELECT TO authenticated
  USING ((SELECT public.can_manage_catalog()) OR department = (SELECT public.my_team()));
DROP POLICY IF EXISTS "parts_insert_policy" ON public.parts;
CREATE POLICY "parts_insert_policy" ON public.parts FOR INSERT TO authenticated WITH CHECK ((SELECT public.can_manage_catalog()));
DROP POLICY IF EXISTS "parts_update_policy" ON public.parts;
CREATE POLICY "parts_update_policy" ON public.parts FOR UPDATE TO authenticated
  USING ((SELECT public.can_manage_catalog())) WITH CHECK ((SELECT public.can_manage_catalog()));
DROP POLICY IF EXISTS "part_price_history_select_policy" ON public.part_price_history;
CREATE POLICY "part_price_history_select_policy" ON public.part_price_history FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.parts p WHERE p.id = part_price_history.part_id));

-- 8.5. Bütçe modülünün tamamı yalnızca finans kaptanına açıktır.
GRANT SELECT ON public.budget_settings TO authenticated;
GRANT UPDATE (season_name, total_limit_cents) ON public.budget_settings TO authenticated;
DROP POLICY IF EXISTS "budget_select_policy" ON public.budget_settings;
CREATE POLICY "budget_select_policy" ON public.budget_settings FOR SELECT TO authenticated USING ((SELECT public.is_finance_captain()));
DROP POLICY IF EXISTS "budget_update_policy" ON public.budget_settings;
CREATE POLICY "budget_update_policy" ON public.budget_settings FOR UPDATE TO authenticated
  USING ((SELECT public.is_finance_captain())) WITH CHECK ((SELECT public.is_finance_captain()));
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['cash_entries','finance_notes','debts','foundation_entries'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "%s_finance_captain" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "%s_finance_captain" ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_finance_captain())) WITH CHECK ((SELECT public.is_finance_captain()) AND created_by IS NOT NULL)', t, t);
  END LOOP;
END $$;

-- 8.6. Belge deposu (Supabase Storage). Düz PostgreSQL'de storage şeması olmadığı için atlanır.
DO $do$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('order-documents', 'order-documents', false, 10485760, ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
    ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

    DROP POLICY IF EXISTS "order_documents_read" ON storage.objects;
    CREATE POLICY "order_documents_read" ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'order-documents' AND public.can_access_document_path(name, false));
    DROP POLICY IF EXISTS "order_documents_upload" ON storage.objects;
    CREATE POLICY "order_documents_upload" ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'order-documents' AND public.can_access_document_path(name, true));
    -- Yalnızca kaydı oluşmamış (yarım kalmış) yükleme temizlenebilir; kayıtlı belge silinemez.
    DROP POLICY IF EXISTS "order_documents_cleanup" ON storage.objects;
    CREATE POLICY "order_documents_cleanup" ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'order-documents' AND public.can_access_document_path(name, true)
             AND NOT EXISTS (SELECT 1 FROM public.order_documents d WHERE d.storage_path = objects.name));
  END IF;
END $do$;

-- Trigger fonksiyonları Data API üzerinden çağrılamaz.
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_orders_sanitize_insert() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_orders_state_machine() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_budget_settings_guard() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_parts_price_history() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_orders_log_event() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 9. ÜYELİK KAPATMA, STOK, ÖDÜNÇ EKİPMAN VE SPONSORLAR (4.2)
-- ============================================================================

-- 9.1. Takımdan ayrılan üyenin erişimini kapatır; siparişleri ve geçmişi kalır. approve_user ile yeniden açılabilir.
CREATE OR REPLACE FUNCTION public.deactivate_user(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role TEXT;
BEGIN
  IF NOT public.is_executive() THEN
    RAISE EXCEPTION 'Üyeliği yalnızca kaptan kapatabilir.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_user_id = (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Kendi üyeliğinizi kapatamazsınız.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT role::text INTO v_role FROM public.users WHERE id = p_user_id AND is_approved FOR UPDATE;
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Onaylı üye bulunamadı.' USING ERRCODE = 'no_data_found';
  ELSIF v_role = 'finance_captain' THEN
    RAISE EXCEPTION 'Önce başka bir finans kaptanı atayın.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.orders WHERE assigned_to = p_user_id AND status IN ('approved', 'ordered')) THEN
    RAISE EXCEPTION 'Bu üyeye atanmış açık siparişler var. Önce finans kaptanı bunları başkasına atamalı.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.equipment_loans WHERE borrower_id = p_user_id AND returned_at IS NULL) THEN
    RAISE EXCEPTION 'Bu üyede iade edilmemiş ekipman var.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.users SET is_approved = false, deactivated_at = now(), updated_at = now() WHERE id = p_user_id;
END;
$$;

-- 9.2. Onaylı üyeler takımdaki kişilerin yalnızca adını görür (stok hareketi ve ödünç listesi için).
CREATE OR REPLACE FUNCTION public.member_names()
RETURNS TABLE (id UUID, full_name TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT u.id, COALESCE(NULLIF(u.full_name, ''), split_part(u.email, '@', 1))
  FROM public.users u
  WHERE (SELECT public.is_member()) AND (u.is_approved OR u.deactivated_at IS NOT NULL);
$$;

-- 9.3. Stok. Herkes görür; yalnızca o ekibin üyesi ve kaptanı değiştirir. Miktar yalnızca hareketle değişir.
CREATE TABLE IF NOT EXISTS public.stock_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team public.team_type NOT NULL,
    name VARCHAR(255) NOT NULL CHECK (char_length(trim(name)) >= 2),
    code VARCHAR(64),
    part_id UUID REFERENCES public.parts(id) ON DELETE SET NULL,
    location VARCHAR(100) NOT NULL DEFAULT '',
    quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    min_quantity INTEGER CHECK (min_quantity IS NULL OR min_quantity > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stock_items_team ON public.stock_items (team, name);
CREATE INDEX IF NOT EXISTS idx_stock_items_part ON public.stock_items (part_id) WHERE part_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.stock_moves (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    item_id UUID NOT NULL REFERENCES public.stock_items(id) ON DELETE CASCADE,
    delta INTEGER NOT NULL CHECK (delta <> 0),
    order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL, -- teslim alınan siparişten geldiyse
    note VARCHAR(300) NOT NULL DEFAULT '',
    actor_id UUID REFERENCES public.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stock_moves_item ON public.stock_moves (item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_moves_order ON public.stock_moves (order_id) WHERE order_id IS NOT NULL;

-- p_id NULL: yeni kayıt (p_quantity başlangıç miktarı). Dolu: ad, kod, yer ve alt sınır güncellenir; miktar move_stock ile değişir.
CREATE OR REPLACE FUNCTION public.save_stock_item(
  p_id UUID, p_name TEXT, p_code TEXT, p_location TEXT, p_min_quantity INTEGER, p_quantity INTEGER DEFAULT 0
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_team public.team_type := public.my_team();
  v_id UUID;
BEGIN
  IF v_team IS NULL THEN
    RAISE EXCEPTION 'Stoğu yalnızca ekip üyeleri ve kaptanlar düzenleyebilir.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF COALESCE(char_length(trim(p_name)), 0) NOT BETWEEN 2 AND 255 THEN
    RAISE EXCEPTION 'Parça adı 2-255 karakter olmalıdır.' USING ERRCODE = 'check_violation';
  ELSIF char_length(trim(p_code)) > 64 OR char_length(trim(p_location)) > 100 THEN
    RAISE EXCEPTION 'Kod en fazla 64, yer en fazla 100 karakter olabilir.' USING ERRCODE = 'check_violation';
  ELSIF p_min_quantity NOT BETWEEN 1 AND 1000000 OR COALESCE(p_quantity, 0) NOT BETWEEN 0 AND 1000000 THEN
    RAISE EXCEPTION 'Miktar 0-1.000.000, alt sınır en az 1 olmalıdır.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.stock_items (team, name, code, location, min_quantity, quantity)
    VALUES (v_team, trim(p_name), NULLIF(trim(p_code), ''), COALESCE(trim(p_location), ''), p_min_quantity, COALESCE(p_quantity, 0))
    RETURNING id INTO v_id;
    IF COALESCE(p_quantity, 0) > 0 THEN
      INSERT INTO public.stock_moves (item_id, delta, note, actor_id) VALUES (v_id, p_quantity, 'İlk sayım', (SELECT auth.uid()));
    END IF;
  ELSE
    UPDATE public.stock_items
    SET name = trim(p_name), code = NULLIF(trim(p_code), ''), location = COALESCE(trim(p_location), ''),
        min_quantity = p_min_quantity, updated_at = now()
    WHERE id = p_id AND team = v_team RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Bu parça sizin ekibinizin stoğunda değil.' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.move_stock(p_item_id UUID, p_delta INTEGER, p_note TEXT DEFAULT '')
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_qty INTEGER;
BEGIN
  IF p_delta IS NULL OR p_delta = 0 OR abs(p_delta::bigint) > 1000000 THEN
    RAISE EXCEPTION 'Geçerli bir miktar girin.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT quantity INTO v_qty FROM public.stock_items WHERE id = p_item_id AND team = public.my_team() FOR UPDATE;
  IF v_qty IS NULL THEN
    RAISE EXCEPTION 'Bu parça sizin ekibinizin stoğunda değil.' USING ERRCODE = 'insufficient_privilege';
  ELSIF v_qty + p_delta < 0 THEN
    RAISE EXCEPTION 'Stokta yalnızca % adet var.', v_qty USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.stock_items SET quantity = quantity + p_delta, updated_at = now() WHERE id = p_item_id;
  INSERT INTO public.stock_moves (item_id, delta, note, actor_id)
  VALUES (p_item_id, p_delta, left(COALESCE(trim(p_note), ''), 300), (SELECT auth.uid()));
  RETURN v_qty + p_delta;
END;
$$;

-- Teslim alınan siparişin kalemleri ekibin stoğuna eklenir. Eşleşme: katalog parçası, sonra kod, sonra ad.
CREATE OR REPLACE FUNCTION public.trg_orders_to_stock()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  r RECORD;
  v_item UUID;
BEGIN
  FOR r IN SELECT * FROM public.order_items WHERE order_id = NEW.id ORDER BY position LOOP
    v_item := NULL;
    SELECT s.id INTO v_item FROM public.stock_items s
    WHERE s.team = NEW.team AND (
      (r.part_id IS NOT NULL AND s.part_id = r.part_id)
      OR (COALESCE(r.product_code, '-') <> '-' AND lower(s.code) = lower(r.product_code))
      OR (COALESCE(r.product_code, '-') = '-' AND lower(s.name) = lower(r.name))
    )
    ORDER BY (s.part_id IS NOT DISTINCT FROM r.part_id AND r.part_id IS NOT NULL) DESC, s.created_at
    LIMIT 1 FOR UPDATE;
    IF v_item IS NULL THEN
      INSERT INTO public.stock_items (team, name, code, part_id, quantity)
      VALUES (NEW.team, r.name, NULLIF(r.product_code, '-'), r.part_id, r.quantity) RETURNING id INTO v_item;
    ELSE
      UPDATE public.stock_items SET quantity = quantity + r.quantity, updated_at = now() WHERE id = v_item;
    END IF;
    INSERT INTO public.stock_moves (item_id, delta, order_id, note, actor_id)
    VALUES (v_item, r.quantity, NEW.id, 'Siparişten geldi', (SELECT auth.uid()));
  END LOOP;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_orders_to_stock ON public.orders;
CREATE TRIGGER trg_orders_to_stock
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.trg_orders_to_stock();

-- 9.4. Ödünç ekipman. Listeyi kaptanlar yönetir, her üye ödünç alabilir; bir ekipman aynı anda tek kişidedir.
CREATE TABLE IF NOT EXISTS public.equipment (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL CHECK (char_length(trim(name)) >= 2),
    location VARCHAR(100) NOT NULL DEFAULT '',
    note VARCHAR(500) NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT true, -- false: kullanımdan kalktı
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.equipment_loans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    equipment_id UUID NOT NULL REFERENCES public.equipment(id) ON DELETE RESTRICT,
    borrower_id UUID NOT NULL REFERENCES public.users(id),
    due_on DATE NOT NULL,
    note VARCHAR(300) NOT NULL DEFAULT '',
    taken_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    returned_at TIMESTAMPTZ,
    returned_by UUID REFERENCES public.users(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_equipment_loans_open ON public.equipment_loans (equipment_id) WHERE returned_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_equipment_loans_borrower ON public.equipment_loans (borrower_id) WHERE returned_at IS NULL;

CREATE OR REPLACE FUNCTION public.borrow_equipment(p_equipment_id UUID, p_due_on DATE, p_note TEXT DEFAULT '')
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id UUID;
  v_today DATE := (now() AT TIME ZONE 'Europe/Istanbul')::date;
BEGIN
  IF NOT public.is_member() THEN
    RAISE EXCEPTION 'Ödünç almak için onaylı üye olmalısınız.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_due_on IS NULL OR p_due_on < v_today OR p_due_on > v_today + 180 THEN
    RAISE EXCEPTION 'İade tarihi bugün ile 180 gün sonrası arasında olmalıdır.' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM 1 FROM public.equipment WHERE id = p_equipment_id AND is_active FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ekipman bulunamadı.' USING ERRCODE = 'no_data_found';
  END IF;
  IF EXISTS (SELECT 1 FROM public.equipment_loans WHERE equipment_id = p_equipment_id AND returned_at IS NULL) THEN
    RAISE EXCEPTION 'Bu ekipman şu anda başka birinde.' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO public.equipment_loans (equipment_id, borrower_id, due_on, note)
  VALUES (p_equipment_id, (SELECT auth.uid()), p_due_on, left(COALESCE(trim(p_note), ''), 300)) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Dışarıdaki ekipman kullanımdan kaldırılamaz (satır kilidi borrow_equipment ile sıraya girer).
CREATE OR REPLACE FUNCTION public.trg_equipment_guard()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.equipment_loans WHERE equipment_id = NEW.id AND returned_at IS NULL) THEN
    RAISE EXCEPTION 'Ekipman şu anda birinde. Önce iade alınmalı.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_equipment_guard ON public.equipment;
CREATE TRIGGER trg_equipment_guard
  BEFORE UPDATE OF is_active ON public.equipment
  FOR EACH ROW WHEN (OLD.is_active AND NOT NEW.is_active)
  EXECUTE FUNCTION public.trg_equipment_guard();

CREATE OR REPLACE FUNCTION public.return_equipment(p_loan_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.equipment_loans SET returned_at = now(), returned_by = (SELECT auth.uid())
  WHERE id = p_loan_id AND returned_at IS NULL
    AND ((borrower_id = (SELECT auth.uid()) AND public.is_member()) OR public.is_executive());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'İadeyi yalnızca ödünç alan kişi veya bir kaptan işaretleyebilir.' USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

-- 9.5. Sponsorlar. Kaptanlar ve finans kaptanı görür ve yönetir. Tutar burada tutulmaz: para bilgisi yalnızca bütçe modülündedir.
CREATE TABLE IF NOT EXISTS public.sponsors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL CHECK (char_length(trim(name)) >= 2),
    contact VARCHAR(300) NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'contacted', 'negotiating', 'confirmed', 'declined')),
    owner_id UUID REFERENCES public.users(id), -- görüşmeyi yürüten
    promise VARCHAR(1000) NOT NULL DEFAULT '', -- karşılıklı verilen sözler
    next_step VARCHAR(300) NOT NULL DEFAULT '',
    next_on DATE,
    thanked BOOLEAN NOT NULL DEFAULT false,
    logo_placed BOOLEAN NOT NULL DEFAULT false,
    note VARCHAR(4000) NOT NULL DEFAULT '',
    created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION public.can_manage_sponsors()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT public.is_executive() OR public.is_finance_captain(); $$;

-- 9.6. Yetkiler
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['stock_items','stock_moves','equipment','equipment_loans','sponsors'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "%s_select" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "%s_select" ON public.%I FOR SELECT TO authenticated USING ((SELECT public.%s()))', t, t,
                   CASE t WHEN 'sponsors' THEN 'can_manage_sponsors' ELSE 'is_member' END);
  END LOOP;
END $$;
GRANT INSERT (name, location, note), UPDATE (name, location, note, is_active) ON public.equipment TO authenticated;
DROP POLICY IF EXISTS "equipment_insert" ON public.equipment;
CREATE POLICY "equipment_insert" ON public.equipment FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_executive()));
DROP POLICY IF EXISTS "equipment_update" ON public.equipment;
CREATE POLICY "equipment_update" ON public.equipment FOR UPDATE TO authenticated
  USING ((SELECT public.is_executive())) WITH CHECK ((SELECT public.is_executive()));
GRANT INSERT (name, contact, status, owner_id, promise, next_step, next_on, thanked, logo_placed, note),
      UPDATE (name, contact, status, owner_id, promise, next_step, next_on, thanked, logo_placed, note, updated_at),
      DELETE ON public.sponsors TO authenticated;
DROP POLICY IF EXISTS "sponsors_insert" ON public.sponsors;
CREATE POLICY "sponsors_insert" ON public.sponsors FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_manage_sponsors()) AND created_by = (SELECT auth.uid()));
DROP POLICY IF EXISTS "sponsors_update" ON public.sponsors;
CREATE POLICY "sponsors_update" ON public.sponsors FOR UPDATE TO authenticated
  USING ((SELECT public.can_manage_sponsors())) WITH CHECK ((SELECT public.can_manage_sponsors()));
DROP POLICY IF EXISTS "sponsors_delete" ON public.sponsors;
CREATE POLICY "sponsors_delete" ON public.sponsors FOR DELETE TO authenticated USING ((SELECT public.can_manage_sponsors()));

DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['deactivate_user(uuid)', 'member_names()', 'save_stock_item(uuid,text,text,text,integer,integer)',
                           'move_stock(uuid,integer,text)', 'borrow_equipment(uuid,date,text)', 'return_equipment(uuid)', 'can_manage_sponsors()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.trg_orders_to_stock() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_equipment_guard() FROM PUBLIC, anon, authenticated;
