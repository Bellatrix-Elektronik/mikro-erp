// schema.sql (v3.1.0) ile elle eşlenmiş veritabanı tipleri.
// Şema değiştiğinde `npx supabase gen types typescript --project-id <id> > src/lib/supabase/database.types.ts`
// komutuyla yeniden üretilmesi önerilir.

export type UserRole = "engineer" | "finance" | "executive";
export type TeamType = "electronics" | "mechanics";
export type OrderStatus = "pending" | "approved" | "ordered" | "delivered" | "rejected";
export type OrderPriority = "normal" | "high" | "urgent";
export type OrderEventKind =
  | "created"
  | "updated"
  | "approved"
  | "ordered"
  | "delivered"
  | "rejected"
  | "price_changed"
  | "comment";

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
          item_name: string;
          item_url: string | null;
          quantity: number;
          total_price_cents: number;
          status: OrderStatus;
          created_at: string;
          updated_at: string;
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
        // requested_by, id, status ve zaman damgaları trg_orders_sanitize_insert tarafından atanır.
        // team: mühendis için trigger atar; Kaptan / Koordinatör için zorunludur.
        Insert: {
          item_name: string;
          item_url?: string | null;
          quantity: number;
          total_price_cents: number;
          team?: TeamType;
          requested_by?: string;
          justification?: string | null;
          needed_by?: string | null;
          priority?: OrderPriority;
          part_id?: string | null;
        };
        Update: {
          item_name?: string;
          item_url?: string | null;
          quantity?: number;
          total_price_cents?: number;
          status?: OrderStatus;
          reject_reason?: string | null;
          justification?: string | null;
          needed_by?: string | null;
          priority?: OrderPriority;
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
    };
    Views: { [_ in never]: never };
    Functions: {
      is_finance: { Args: Record<string, never>; Returns: boolean };
      is_executive: { Args: Record<string, never>; Returns: boolean };
      my_team: { Args: Record<string, never>; Returns: TeamType | null };
      can_create_order: { Args: Record<string, never>; Returns: boolean };
      approve_user: {
        // p_role / p_team verilmezse adayın requested_role / requested_team tercihi kullanılır.
        Args: { p_user_id: string; p_role?: UserRole | null; p_team?: TeamType | null };
        Returns: undefined;
      };
      // Çağıranın görebildiği siparişlerin talep edenlerinin yalnızca ad soyadı.
      order_requester_names: { Args: Record<string, never>; Returns: { id: string; full_name: string }[] };
    };
    Enums: {
      user_role: UserRole;
      team_type: TeamType;
      order_status: OrderStatus;
      order_priority: OrderPriority;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type UserProfile = Database["public"]["Tables"]["users"]["Row"];
export type Order = Database["public"]["Tables"]["orders"]["Row"];
export type Part = Database["public"]["Tables"]["parts"]["Row"];
export type PartPriceHistory = Database["public"]["Tables"]["part_price_history"]["Row"];
export type BudgetSettings = Database["public"]["Tables"]["budget_settings"]["Row"];
