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
  public: {
    Tables: {
      arquivos_conta: {
        Row: {
          caminho_arquivo: string
          conta_id: string
          created_at: string
          id: string
          nome_arquivo: string
          ordem: number
          tamanho_bytes: number
          tipo_mime: string
          user_id: string
        }
        Insert: {
          caminho_arquivo: string
          conta_id: string
          created_at?: string
          id?: string
          nome_arquivo: string
          ordem: number
          tamanho_bytes: number
          tipo_mime: string
          user_id?: string
        }
        Update: {
          caminho_arquivo?: string
          conta_id?: string
          created_at?: string
          id?: string
          nome_arquivo?: string
          ordem?: number
          tamanho_bytes?: number
          tipo_mime?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "arquivos_conta_dono_fkey"
            columns: ["conta_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contas_enviadas"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      cirurgias: {
        Row: {
          anestesista: string
          cirurgiao: string
          codigo: string
          convenio: string
          created_at: string
          data: string
          id: string
          paciente: string
          procedimento: string
          user_id: string
        }
        Insert: {
          anestesista?: string
          cirurgiao?: string
          codigo: string
          convenio?: string
          created_at?: string
          data?: string
          id?: string
          paciente: string
          procedimento: string
          user_id?: string
        }
        Update: {
          anestesista?: string
          cirurgiao?: string
          codigo?: string
          convenio?: string
          created_at?: string
          data?: string
          id?: string
          paciente?: string
          procedimento?: string
          user_id?: string
        }
        Relationships: []
      }
      conferencias_etiqueta: {
        Row: {
          confere: boolean
          created_at: string
          id: string
          lote: string
          registro_anvisa: string
          registro_id: string
          serie: string
          user_id: string
        }
        Insert: {
          confere: boolean
          created_at?: string
          id?: string
          lote?: string
          registro_anvisa?: string
          registro_id: string
          serie?: string
          user_id?: string
        }
        Update: {
          confere?: boolean
          created_at?: string
          id?: string
          lote?: string
          registro_anvisa?: string
          registro_id?: string
          serie?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conferencias_registro_dono_fkey"
            columns: ["registro_id", "user_id"]
            isOneToOne: false
            referencedRelation: "registros"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      contas_enviadas: {
        Row: {
          analise: Json | null
          auditoria_documental: Json | null
          caminho_arquivo: string
          convenio: string | null
          created_at: string
          erro: string | null
          id: string
          moeda: string
          nome_arquivo: string
          numero_conta: string | null
          paciente: string | null
          procedimento: string | null
          reserva_leitura: string | null
          status: string
          tamanho_bytes: number
          tipo_mime: string
          total_cobrado: number | null
          updated_at: string
          user_id: string
        }
        Insert: {
          analise?: Json | null
          auditoria_documental?: Json | null
          caminho_arquivo: string
          convenio?: string | null
          created_at?: string
          erro?: string | null
          id?: string
          moeda?: string
          nome_arquivo: string
          numero_conta?: string | null
          paciente?: string | null
          procedimento?: string | null
          reserva_leitura?: string | null
          status?: string
          tamanho_bytes: number
          tipo_mime: string
          total_cobrado?: number | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          analise?: Json | null
          auditoria_documental?: Json | null
          caminho_arquivo?: string
          convenio?: string | null
          created_at?: string
          erro?: string | null
          id?: string
          moeda?: string
          nome_arquivo?: string
          numero_conta?: string | null
          paciente?: string | null
          procedimento?: string | null
          reserva_leitura?: string | null
          status?: string
          tamanho_bytes?: number
          tipo_mime?: string
          total_cobrado?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      registros: {
        Row: {
          categoria: string
          cirurgia_id: string
          created_at: string
          descricao: string
          esperado: string[]
          etiqueta_lote: string | null
          etiqueta_registro: string | null
          etiqueta_serie: string | null
          id: string
          preco_unit: number
          qtd: Json
          user_id: string
        }
        Insert: {
          categoria: string
          cirurgia_id: string
          created_at?: string
          descricao: string
          esperado?: string[]
          etiqueta_lote?: string | null
          etiqueta_registro?: string | null
          etiqueta_serie?: string | null
          id?: string
          preco_unit?: number
          qtd?: Json
          user_id?: string
        }
        Update: {
          categoria?: string
          cirurgia_id?: string
          created_at?: string
          descricao?: string
          esperado?: string[]
          etiqueta_lote?: string | null
          etiqueta_registro?: string | null
          etiqueta_serie?: string | null
          id?: string
          preco_unit?: number
          qtd?: Json
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "registros_cirurgia_dono_fkey"
            columns: ["cirurgia_id", "user_id"]
            isOneToOne: false
            referencedRelation: "cirurgias"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      definir_quantidade_registro: {
        Args: { p_documento: string; p_registro_id: string; p_valor: number }
        Returns: Json
      }
      registrar_envio_conta: {
        Args: { p_arquivos: Json; p_conta_id: string }
        Returns: undefined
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
  public: {
    Enums: {},
  },
} as const
