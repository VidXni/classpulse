export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      ai_logs: {
        Row: {
          channel: string
          created_at: string
          id: string
          language: string | null
          latency_ms: number | null
          outcome: string
          question: string
          tokens_in: number | null
          tokens_out: number | null
          tool_calls: NonNullable<Json>
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          id?: string
          language?: string | null
          latency_ms?: number | null
          outcome: string
          question: string
          tokens_in?: number | null
          tokens_out?: number | null
          tool_calls?: NonNullable<Json>
          user_id?: string | null
        }
        Update: {
          channel?: string
          created_at?: string
          id?: string
          language?: string | null
          latency_ms?: number | null
          outcome?: string
          question?: string
          tokens_in?: number | null
          tokens_out?: number | null
          tool_calls?: NonNullable<Json>
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      class_teachers: {
        Row: {
          class_id: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          teacher_id: string
        }
        Update: {
          class_id?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_teachers_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_teachers_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          created_at: string
          grade: number
          id: string
          name: string
          school_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          grade: number
          id?: string
          name: string
          school_id: string
        }
        Update: {
          created_at?: string
          grade?: number
          id?: string
          name?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "classes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      doc_chunks: {
        Row: {
          chunk_index: number
          content: string
          doc_id: string
          embedding: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          chunk_index: number
          content: string
          doc_id: string
          embedding?: string | null
          id?: string
        }
        Update: {
          chunk_index?: number
          content?: string
          doc_id?: string
          embedding?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "doc_chunks_doc_id_fkey"
            columns: ["doc_id"]
            isOneToOne: false
            referencedRelation: "strategy_docs"
            referencedColumns: ["id"]
          },
        ]
      }
      link_codes: {
        Row: {
          code: string
          expires_at: string
          phone_hash: string
        }
        ComputedFields: never
        Insert: {
          code: string
          expires_at: string
          phone_hash: string
        }
        Update: {
          code?: string
          expires_at?: string
          phone_hash?: string
        }
        Relationships: []
      }
      observations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          noted_on: string
          score: number
          skill: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          noted_on?: string
          score: number
          skill: string
          student_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          noted_on?: string
          score?: number
          skill?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "observations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          id: string
          preferred_language: string
          role: string | null
          school_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string | null
          id: string
          preferred_language?: string
          role?: string | null
          school_id?: string | null
        }
        Update: {
          created_at?: string
          full_name?: string | null
          id?: string
          preferred_language?: string
          role?: string | null
          school_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      schools: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      strategy_docs: {
        Row: {
          body: string
          created_at: string
          id: string
          language: string
          title: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          language?: string
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          language?: string
          title?: string
        }
        Relationships: []
      }
      students: {
        Row: {
          class_id: string
          created_at: string
          display_code: string
          id: string
        }
        ComputedFields: never
        Insert: {
          class_id: string
          created_at?: string
          display_code: string
          id?: string
        }
        Update: {
          class_id?: string
          created_at?: string
          display_code?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "students_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
        ]
      }
      wa_outbox: {
        Row: {
          body: string
          created_at: string
          id: string
          phone_hash: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          phone_hash: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          phone_hash?: string
        }
        Relationships: []
      }
      wa_processed: {
        Row: {
          message_id: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          message_id: string
          received_at?: string
        }
        Update: {
          message_id?: string
          received_at?: string
        }
        Relationships: []
      }
      whatsapp_links: {
        Row: {
          language: string
          linked_at: string
          phone_hash: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          language?: string
          linked_at?: string
          phone_hash: string
          profile_id: string
        }
        Update: {
          language?: string
          linked_at?: string
          phone_hash?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_links_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_see_class: { Args: { cid: string }; Returns: boolean }
      class_of_student: { Args: { sid: string }; Returns: string }
      class_summary: {
        Args: { p_class: string; p_weeks?: number }
        Returns: {
          avg_score: number
          class_name: string
          earlier_avg: number
          observations: number
          recent_avg: number
          skill: string
          students: number
          trend: number
        }[]
      }
      flag_students: {
        Args: {
          p_class: string
          p_recent_weeks?: number
          p_skill: string
          p_threshold?: number
        }
        Returns: {
          display_code: string
          observations: number
          recent_avg: number
        }[]
      }
      list_my_classes: {
        Args: Record<PropertyKey, never>
        Returns: {
          class_id: string
          class_name: string
          grade: number
          school_name: string
          students: number
        }[]
      }
      match_doc_chunks: {
        Args: { match_count?: number; query_embedding: string }
        Returns: {
          chunk_id: string
          content: string
          doc_id: string
          similarity: number
          title: string
        }[]
      }
      my_role: { Args: Record<PropertyKey, never>; Returns: string }
      my_school_id: { Args: Record<PropertyKey, never>; Returns: string }
      redeem_link_code: { Args: { p_code: string }; Returns: string }
      skill_list: { Args: Record<PropertyKey, never>; Returns: string[] }
      student_progress: {
        Args: { p_code: string; p_skill?: string; p_weeks?: number }
        Returns: {
          change: number
          display_code: string
          noted_on: string
          score: number
          skill: string
        }[]
      }
      teaches_class: { Args: { cid: string }; Returns: boolean }
      unlink_whatsapp: { Args: Record<PropertyKey, never>; Returns: undefined }
      whatsapp_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          language: string
          linked: boolean
          linked_at: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
