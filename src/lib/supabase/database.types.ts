// schema.sql (v4.0.0) ile elle eşlenmiş veritabanı tipleri.
// Şema değiştiğinde `npx supabase gen types typescript --project-id <id> > src/lib/supabase/database.types.ts`
// komutuyla yeniden üretilmesi önerilir.

export type UserRole = "engineer" | "finance" | "finance_captain" | "executive";
/** Veritabanı değerleri; ekranda her zaman lib/roles.ts TEAM_LABELS görünür. */
export type TeamType = "electronics" | "mechanics" | "rocket";
export type OrderStatus = "pending" | "revision" | "approved" | "ordered" | "delivered" | "rejected" | "cancelled";
export type DocStage = "none" | "invoice_received" | "invoice_uploaded" | "receipt_uploaded";
export type DocumentKind = "invoice" | "receipt";
export type OrderPriority = "normal" | "high" | "urgent";
export type OrderEventKind =
  | "created"
  | "updated"
  | "revision_requested"
  | "resubmitted"
  | "approved"
  | "assigned"
  | "ordered"
  | "delivered"
  | "rejected"
  | "cancelled"
  | "price_changed"
  | "invoice_received"
  | "invoice_uploaded"
  | "receipt_uploaded"
  | "comment";

export type CashSource = "sponsor" | "university" | "foundation" | "member" | "other";
export type FinanceNoteKind = "support" | "foundation" | "general";
export type PaymentMethod = "transfer" | "card" | "cash";
export type FoundationStatus = "draft" | "submitted" | "paid";

export type SponsorStatus = "idea" | "contacted" | "negotiating" | "confirmed" | "declined";

/** save_order RPC'sinin kalem girdisi */
export type SaveOrderItem = {
  product_code: string;
  name: string;
  item_url: string;
  quantity: number;
  unit_price_cents: number | null;
  heading: string | null;
  part_id: string | null;
};
export type SaveOrderHeader = {
  title: string | null;
  justification: string | null;
  /** YYYY-MM-DD */
  needed_by: string | null;
  priority: OrderPriority;
};

export type Database = {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          role: UserRole;
          team: TeamType | null;
          requested_role: UserRole;
          requested_team: TeamType | null;
          application_note: string;
          is_approved: boolean;
          /** Panel yöneticisi: kendi rolünü değiştirebilir */
          is_admin: boolean;
          /** Dolu: üyeliği kapatılmış */
          deactivated_at: string | null;
          approved_by: string | null;
          approved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          requested_by: string;
          team: TeamType;
          /** Sipariş başlığı (kalemler order_items tablosundadır) */
          item_name: string;
          /** Yalnızca tek kalemli siparişte dolu */
          item_url: string | null;
          /** Tüm kalemlerin toplam adedi */
          quantity: number;
          /** Fiyatı bilinen kalemlerin toplamı; hiç fiyat yoksa null. Satın almada gerçek tutar yazılır. */
          total_price_cents: number | null;
          item_count: number;
          /** Fiyatı girilmemiş kalem sayısı; > 0 ise tutar eksiktir */
          unpriced_count: number;
          status: OrderStatus;
          doc_stage: DocStage;
          revision_note: string | null;
          assigned_to: string | null;
          assigned_by: string | null;
          assigned_at: string | null;
          cancelled_at: string | null;
          created_at: string;
          updated_at: string;
          /** Ekip kaptanının siparişi finansa ilettiği an */
          finance_approved_at: string | null;
          ordered_at: string | null;
          delivered_at: string | null;
          rejected_at: string | null;
          approved_by: string | null;
          reject_reason: string | null;
          justification: string | null;
          /** YYYY-MM-DD */
          needed_by: string | null;
          priority: OrderPriority;
          /** Katalogdan açılan siparişte bağlı standart parça */
          part_id: string | null;
        };
        // Oluşturma ve içerik düzenleme save_order RPC'si ile yapılır.
        Insert: never;
        Update: {
          status?: OrderStatus;
          total_price_cents?: number;
          reject_reason?: string;
          revision_note?: string;
          assigned_to?: string | null;
        };
        Relationships: [];
      };
      parts: {
        Row: {
          id: string;
          code: string;
          name: string;
          department: TeamType;
          category: string;
          unit_price_cents: number;
          supplier: string | null;
          item_url: string | null;
          stock_status: string;
          description: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          code: string;
          name: string;
          department: TeamType;
          category: string;
          unit_price_cents: number;
          supplier?: string | null;
          item_url?: string | null;
          stock_status?: string;
          description?: string | null;
          created_by?: string | null;
        };
        Update: {
          code?: string;
          name?: string;
          department?: TeamType;
          category?: string;
          unit_price_cents?: number;
          supplier?: string | null;
          item_url?: string | null;
          stock_status?: string;
          description?: string | null;
        };
        Relationships: [];
      };
      // Durum olayları trigger ile yazılır; istemci yalnızca yorum ekler (kind/actor_id varsayılandan gelir).
      order_events: {
        Row: {
          id: number;
          order_id: string;
          actor_id: string | null;
          /** 'assigned' olayında atanan kişi */
          target_id: string | null;
          kind: OrderEventKind;
          body: string | null;
          from_cents: number | null;
          to_cents: number | null;
          created_at: string;
        };
        Insert: { order_id: string; body: string };
        Update: never;
        Relationships: [];
      };
      // Trigger ile dolan, istemci için salt okunur referans fiyat geçmişi.
      part_price_history: {
        Row: {
          id: number;
          part_id: string;
          unit_price_cents: number;
          supplier: string | null;
          changed_by: string | null;
          changed_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      budget_settings: {
        Row: {
          id: number;
          season_name: string;
          total_limit_cents: number;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: never;
        Update: {
          season_name?: string;
          total_limit_cents?: number;
        };
        Relationships: [];
      };
      stock_items: {
        Row: {
          id: string;
          team: TeamType;
          name: string;
          code: string | null;
          part_id: string | null;
          location: string;
          quantity: number;
          min_quantity: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      stock_moves: {
        Row: {
          id: number;
          item_id: string;
          delta: number;
          order_id: string | null;
          note: string;
          actor_id: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      equipment: {
        Row: {
          id: string;
          name: string;
          location: string;
          note: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          name: string;
          location?: string;
          note?: string;
        };
        Update: {
          name?: string;
          location?: string;
          note?: string;
          is_active?: boolean;
        };
        Relationships: [];
      };
      equipment_loans: {
        Row: {
          id: string;
          equipment_id: string;
          borrower_id: string;
          due_on: string;
          note: string;
          taken_at: string;
          returned_at: string | null;
          returned_by: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sponsors: {
        Row: {
          id: string;
          name: string;
          contact: string;
          status: SponsorStatus;
          owner_id: string | null;
          promise: string;
          next_step: string;
          next_on: string | null;
          thanked: boolean;
          logo_placed: boolean;
          note: string;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          name: string;
          contact?: string;
          status?: SponsorStatus;
          owner_id?: string | null;
          promise?: string;
          next_step?: string;
          next_on?: string | null;
          thanked?: boolean;
          logo_placed?: boolean;
          note?: string;
        };
        Update: {
          name?: string;
          contact?: string;
          status?: SponsorStatus;
          owner_id?: string | null;
          promise?: string;
          next_step?: string;
          next_on?: string | null;
          thanked?: boolean;
          logo_placed?: boolean;
          note?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          position: number;
          heading: string | null;
          product_code: string | null;
          name: string;
          item_url: string | null;
          quantity: number;
          unit_price_cents: number | null;
          part_id: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      order_documents: {
        Row: {
          id: string;
          order_id: string;
          kind: DocumentKind;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          uploaded_by: string;
          uploaded_at: string;
          drive_file_id: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      cash_entries: {
        Row: {
          id: string;
          direction: "in" | "out";
          amount_cents: number;
          occurred_on: string;
          source: CashSource;
          party: string;
          description: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          direction: "in" | "out";
          amount_cents: number;
          occurred_on?: string;
          source: CashSource;
          party: string;
          description?: string;
        };
        Update: {
          direction?: "in" | "out";
          amount_cents?: number;
          occurred_on?: string;
          source?: CashSource;
          party?: string;
          description?: string;
        };
        Relationships: [];
      };
      finance_notes: {
        Row: {
          id: string;
          kind: FinanceNoteKind;
          title: string;
          body: string;
          amount_cents: number | null;
          noted_on: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          kind: FinanceNoteKind;
          title: string;
          body?: string;
          amount_cents?: number | null;
          noted_on?: string;
        };
        Update: {
          kind?: FinanceNoteKind;
          title?: string;
          body?: string;
          amount_cents?: number | null;
          noted_on?: string;
        };
        Relationships: [];
      };
      debts: {
        Row: {
          id: string;
          direction: "payable" | "receivable";
          party: string;
          amount_cents: number;
          paid_cents: number;
          due_on: string | null;
          description: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          direction: "payable" | "receivable";
          party: string;
          amount_cents: number;
          paid_cents?: number;
          due_on?: string | null;
          description?: string;
        };
        Update: {
          direction?: "payable" | "receivable";
          party?: string;
          amount_cents?: number;
          paid_cents?: number;
          due_on?: string | null;
          description?: string;
        };
        Relationships: [];
      };
      foundation_entries: {
        Row: {
          id: string;
          entry_date: string;
          document_no: string;
          supplier: string;
          description: string;
          amount_cents: number;
          payment_method: PaymentMethod;
          status: FoundationStatus;
          order_id: string | null;
          created_by: string;
          created_at: string;
        };
        Insert: {
          entry_date?: string;
          document_no?: string;
          supplier: string;
          description?: string;
          amount_cents: number;
          payment_method?: PaymentMethod;
          status?: FoundationStatus;
          order_id?: string | null;
        };
        Update: {
          entry_date?: string;
          document_no?: string;
          supplier?: string;
          description?: string;
          amount_cents?: number;
          payment_method?: PaymentMethod;
          status?: FoundationStatus;
          order_id?: string | null;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      is_finance: { Args: Record<string, never>; Returns: boolean };
      is_executive: { Args: Record<string, never>; Returns: boolean };
      my_team: { Args: Record<string, never>; Returns: TeamType | null };
      is_finance_captain: { Args: Record<string, never>; Returns: boolean };
      can_create_order: { Args: Record<string, never>; Returns: boolean };
      approve_user: {
        // p_role / p_team verilmezse adayın requested_role / requested_team tercihi kullanılır.
        Args: { p_user_id: string; p_role?: UserRole | null; p_team?: TeamType | null };
        Returns: undefined;
      };
      // Çağıranın görebildiği siparişlerin talep edenlerinin yalnızca ad soyadı.
      save_order: { Args: { p_order_id: string | null; p_order: SaveOrderHeader; p_items: SaveOrderItem[] }; Returns: string };
      mark_invoice_received: { Args: { p_order_id: string }; Returns: undefined };
      add_order_document: {
        Args: {
          p_order_id: string;
          p_kind: DocumentKind;
          p_storage_path: string;
          p_file_name: string;
          p_mime_type: string;
          p_size_bytes: number;
        };
        Returns: string;
      };
      deactivate_user: { Args: { p_user_id: string }; Returns: undefined };
      /** Onaylı üyelerin (ve ayrılanların) yalnızca adı */
      member_names: { Args: Record<string, never>; Returns: { id: string; full_name: string }[] };
      /** p_id null: yeni kayıt; doluysa p_quantity yok sayılır. */
      save_stock_item: {
        Args: { p_id: string | null; p_name: string; p_code: string | null; p_location: string; p_min_quantity: number | null; p_quantity?: number };
        Returns: string;
      };
      /** Yeni miktarı döndürür. */
      move_stock: { Args: { p_item_id: string; p_delta: number; p_note?: string }; Returns: number };
      borrow_equipment: { Args: { p_equipment_id: string; p_due_on: string; p_note?: string }; Returns: string };
      return_equipment: { Args: { p_loan_id: string }; Returns: undefined };
      set_my_role: { Args: { p_role: UserRole; p_team?: TeamType | null }; Returns: undefined };
      order_requester_names: { Args: Record<string, never>; Returns: { id: string; full_name: string }[] };
    };
    Enums: {
      user_role: UserRole;
      team_type: TeamType;
      order_status: OrderStatus;
      order_priority: OrderPriority;
      doc_stage: DocStage;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type UserProfile = Database["public"]["Tables"]["users"]["Row"];
export type Order = Database["public"]["Tables"]["orders"]["Row"];
export type Part = Database["public"]["Tables"]["parts"]["Row"];
export type PartPriceHistory = Database["public"]["Tables"]["part_price_history"]["Row"];
export type BudgetSettings = Database["public"]["Tables"]["budget_settings"]["Row"];
export type OrderItem = Database["public"]["Tables"]["order_items"]["Row"];
export type OrderDocument = Database["public"]["Tables"]["order_documents"]["Row"];
export type CashEntry = Database["public"]["Tables"]["cash_entries"]["Row"];
export type FinanceNote = Database["public"]["Tables"]["finance_notes"]["Row"];
export type Debt = Database["public"]["Tables"]["debts"]["Row"];
export type FoundationEntry = Database["public"]["Tables"]["foundation_entries"]["Row"];
export type StockItem = Database["public"]["Tables"]["stock_items"]["Row"];
export type StockMove = Database["public"]["Tables"]["stock_moves"]["Row"];
export type Equipment = Database["public"]["Tables"]["equipment"]["Row"];
export type EquipmentLoan = Database["public"]["Tables"]["equipment_loans"]["Row"];
export type Sponsor = Database["public"]["Tables"]["sponsors"]["Row"];
