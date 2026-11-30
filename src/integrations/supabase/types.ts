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
      achados_auditoria: {
        Row: {
          chave: string
          conta_id: string
          created_at: string
          detalhe: string
          etapa: string
          execucao_id: string
          gravidade: string
          id: string
          modelo: string | null
          proveniencia: Json
          regra: string
          titulo: string
          user_id: string
          valor: number | null
          versao_prompt: string | null
          versao_regras: string | null
        }
        Insert: {
          chave: string
          conta_id: string
          created_at?: string
          detalhe?: string
          etapa: string
          execucao_id: string
          gravidade: string
          id?: string
          modelo?: string | null
          proveniencia?: Json
          regra?: string
          titulo: string
          user_id: string
          valor?: number | null
          versao_prompt?: string | null
          versao_regras?: string | null
        }
        Update: {
          chave?: string
          conta_id?: string
          created_at?: string
          detalhe?: string
          etapa?: string
          execucao_id?: string
          gravidade?: string
          id?: string
          modelo?: string | null
          proveniencia?: Json
          regra?: string
          titulo?: string
          user_id?: string
          valor?: number | null
          versao_prompt?: string | null
          versao_regras?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "achados_auditoria_conta_id_user_id_fkey"
            columns: ["conta_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contas_enviadas"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "achados_auditoria_execucao_id_user_id_fkey"
            columns: ["execucao_id", "user_id"]
            isOneToOne: false
            referencedRelation: "pipeline_execucoes"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      arquivos_conta: {
        Row: {
          caminho_arquivo: string
          conta_id: string
          created_at: string
          id: string
          nome_arquivo: string
          ordem: number
          sha256: string | null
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
          sha256?: string | null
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
          sha256?: string | null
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
      decisoes_achados: {
        Row: {
          achado_id: string
          created_at: string
          decisao: string
          execucao_id: string
          id: string
          justificativa: string
          revisor: string
          substitui_id: string | null
          user_id: string
          valor_final: number | null
        }
        Insert: {
          achado_id: string
          created_at?: string
          decisao: string
          execucao_id: string
          id?: string
          justificativa: string
          revisor: string
          substitui_id?: string | null
          user_id: string
          valor_final?: number | null
        }
        Update: {
          achado_id?: string
          created_at?: string
          decisao?: string
          execucao_id?: string
          id?: string
          justificativa?: string
          revisor?: string
          substitui_id?: string | null
          user_id?: string
          valor_final?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "decisoes_achados_achado_id_fkey"
            columns: ["achado_id"]
            isOneToOne: false
            referencedRelation: "achados_auditoria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisoes_achados_substitui_id_fkey"
            columns: ["substitui_id"]
            isOneToOne: false
            referencedRelation: "decisoes_achados"
            referencedColumns: ["id"]
          },
        ]
      }
      eventos_seguranca: {
        Row: {
          ator: string | null
          created_at: string
          detalhe: Json
          evento: string
          id: number
          recurso: string
          recurso_id: string | null
          user_id: string
        }
        Insert: {
          ator?: string | null
          created_at?: string
          detalhe?: Json
          evento: string
          id?: never
          recurso: string
          recurso_id?: string | null
          user_id: string
        }
        Update: {
          ator?: string | null
          created_at?: string
          detalhe?: Json
          evento?: string
          id?: never
          recurso?: string
          recurso_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ia_chamadas: {
        Row: {
          arquivos: number
          bytes_entrada: number
          conta_id: string | null
          created_at: string
          custo_estimado_creditos: number | null
          erro_codigo: string | null
          etapa: string | null
          execucao_id: string | null
          gateway_request_id: string | null
          id: string
          latencia_ms: number
          modelo: string
          operacao: string
          parte: number | null
          provedor: string
          status: string
          tokens_entrada: number | null
          tokens_raciocinio: number | null
          tokens_saida: number | null
          user_id: string
          versao_prompt: string
        }
        Insert: {
          arquivos?: number
          bytes_entrada?: number
          conta_id?: string | null
          created_at?: string
          custo_estimado_creditos?: number | null
          erro_codigo?: string | null
          etapa?: string | null
          execucao_id?: string | null
          gateway_request_id?: string | null
          id?: string
          latencia_ms: number
          modelo: string
          operacao: string
          parte?: number | null
          provedor: string
          status: string
          tokens_entrada?: number | null
          tokens_raciocinio?: number | null
          tokens_saida?: number | null
          user_id: string
          versao_prompt: string
        }
        Update: {
          arquivos?: number
          bytes_entrada?: number
          conta_id?: string | null
          created_at?: string
          custo_estimado_creditos?: number | null
          erro_codigo?: string | null
          etapa?: string | null
          execucao_id?: string | null
          gateway_request_id?: string | null
          id?: string
          latencia_ms?: number
          modelo?: string
          operacao?: string
          parte?: number | null
          provedor?: string
          status?: string
          tokens_entrada?: number | null
          tokens_raciocinio?: number | null
          tokens_saida?: number | null
          user_id?: string
          versao_prompt?: string
        }
        Relationships: []
      }
      livro_auditoria: {
        Row: {
          ator: string | null
          carga: Json
          conta_id: string | null
          created_at: string
          entidade_id: string | null
          execucao_id: string | null
          hash: string
          hash_anterior: string | null
          id: number
          seq: number
          tipo: string
          user_id: string
        }
        Insert: {
          ator?: string | null
          carga?: Json
          conta_id?: string | null
          created_at?: string
          entidade_id?: string | null
          execucao_id?: string | null
          hash: string
          hash_anterior?: string | null
          id?: never
          seq: number
          tipo: string
          user_id: string
        }
        Update: {
          ator?: string | null
          carga?: Json
          conta_id?: string | null
          created_at?: string
          entidade_id?: string | null
          execucao_id?: string | null
          hash?: string
          hash_anterior?: string | null
          id?: never
          seq?: number
          tipo?: string
          user_id?: string
        }
        Relationships: []
      }
      pipeline_eventos: {
        Row: {
          created_at: string
          detalhe: Json
          evento: string
          execucao_id: string
          id: number
          tarefa_id: string | null
          trace_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          detalhe?: Json
          evento: string
          execucao_id: string
          id?: never
          tarefa_id?: string | null
          trace_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          detalhe?: Json
          evento?: string
          execucao_id?: string
          id?: never
          tarefa_id?: string | null
          trace_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_eventos_execucao_id_user_id_fkey"
            columns: ["execucao_id", "user_id"]
            isOneToOne: false
            referencedRelation: "pipeline_execucoes"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      pipeline_execucoes: {
        Row: {
          cancelamento_solicitado: boolean
          chave_idempotencia: string
          concluida_em: string | null
          conta_id: string
          created_at: string
          erro: string | null
          id: string
          modelo: string
          reprocessa_execucao_id: string | null
          revisado_em: string | null
          status: string
          trace_id: string
          updated_at: string
          user_id: string
          versao_prompt: string
          versao_regras: string
        }
        Insert: {
          cancelamento_solicitado?: boolean
          chave_idempotencia: string
          concluida_em?: string | null
          conta_id: string
          created_at?: string
          erro?: string | null
          id?: string
          modelo: string
          reprocessa_execucao_id?: string | null
          revisado_em?: string | null
          status?: string
          trace_id?: string
          updated_at?: string
          user_id: string
          versao_prompt: string
          versao_regras: string
        }
        Update: {
          cancelamento_solicitado?: boolean
          chave_idempotencia?: string
          concluida_em?: string | null
          conta_id?: string
          created_at?: string
          erro?: string | null
          id?: string
          modelo?: string
          reprocessa_execucao_id?: string | null
          revisado_em?: string | null
          status?: string
          trace_id?: string
          updated_at?: string
          user_id?: string
          versao_prompt?: string
          versao_regras?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_execucoes_conta_id_user_id_fkey"
            columns: ["conta_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contas_enviadas"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "pipeline_execucoes_reprocessa_execucao_id_fkey"
            columns: ["reprocessa_execucao_id"]
            isOneToOne: false
            referencedRelation: "pipeline_execucoes"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_tarefas: {
        Row: {
          concluida_em: string | null
          created_at: string
          disponivel_em: string
          entrada: Json
          erro: string | null
          erro_tipo: string | null
          etapa: string
          execucao_id: string
          id: string
          lease_ate: string | null
          lease_token: string | null
          max_tentativas: number
          ordem: number
          parte: number
          resultado: Json | null
          status: string
          tentativas: number
          timeout_segundos: number
          updated_at: string
          user_id: string
        }
        Insert: {
          concluida_em?: string | null
          created_at?: string
          disponivel_em?: string
          entrada?: Json
          erro?: string | null
          erro_tipo?: string | null
          etapa: string
          execucao_id: string
          id?: string
          lease_ate?: string | null
          lease_token?: string | null
          max_tentativas?: number
          ordem: number
          parte?: number
          resultado?: Json | null
          status?: string
          tentativas?: number
          timeout_segundos?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          concluida_em?: string | null
          created_at?: string
          disponivel_em?: string
          entrada?: Json
          erro?: string | null
          erro_tipo?: string | null
          etapa?: string
          execucao_id?: string
          id?: string
          lease_ate?: string | null
          lease_token?: string | null
          max_tentativas?: number
          ordem?: number
          parte?: number
          resultado?: Json | null
          status?: string
          tentativas?: number
          timeout_segundos?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_tarefas_execucao_id_user_id_fkey"
            columns: ["execucao_id", "user_id"]
            isOneToOne: false
            referencedRelation: "pipeline_execucoes"
            referencedColumns: ["id", "user_id"]
          },
        ]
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
      ia_monitoramento_diario: {
        Row: {
          chamadas: number | null
          contas: number | null
          custo_creditos: number | null
          custo_por_conta: number | null
          custo_por_documento: number | null
          dia: string | null
          documentos: number | null
          latencia_media_ms: number | null
          latencia_p95_ms: number | null
          modelo: string | null
          ok: number | null
          operacao: string | null
          taxa_falha: number | null
          user_id: string | null
          versao_prompt: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      decidir_achado: {
        Args: {
          p_achado: string
          p_decisao: string
          p_justificativa: string
          p_user: string
          p_valor: number
        }
        Returns: string
      }
      definir_quantidade_registro: {
        Args: { p_documento: string; p_registro_id: string; p_valor: number }
        Returns: Json
      }
      livro_registrar: {
        Args: {
          p_ator: string
          p_carga: Json
          p_conta: string
          p_entidade: string
          p_exec: string
          p_tipo: string
          p_user: string
        }
        Returns: string
      }
      livro_texto_canonico: {
        Args: {
          p_anterior: string
          p_carga: Json
          p_em: string
          p_entidade: string
          p_seq: number
          p_tipo: string
          p_user: string
        }
        Returns: string
      }
      livro_verificar: { Args: { p_user: string }; Returns: Json }
      pipeline_cancelar: {
        Args: { p_exec: string; p_user: string }
        Returns: boolean
      }
      pipeline_concluir: {
        Args: {
          p_achados: Json
          p_efeito_conta: Json
          p_proximas: Json
          p_resultado: Json
          p_tarefa: string
          p_token: string
          p_user: string
        }
        Returns: string
      }
      pipeline_evento: {
        Args: {
          p_detalhe: Json
          p_evento: string
          p_exec: string
          p_tarefa: string
        }
        Returns: undefined
      }
      pipeline_falhar: {
        Args: {
          p_atraso_ms: number
          p_erro: string
          p_tarefa: string
          p_tipo: string
          p_token: string
          p_user: string
        }
        Returns: string
      }
      pipeline_iniciar: {
        Args: {
          p_chave: string
          p_conta: string
          p_modelo: string
          p_tarefas: Json
          p_user: string
          p_versao_prompt: string
          p_versao_regras: string
        }
        Returns: Json
      }
      pipeline_reivindicar: {
        Args: { p_exec: string; p_user: string }
        Returns: {
          concluida_em: string | null
          created_at: string
          disponivel_em: string
          entrada: Json
          erro: string | null
          erro_tipo: string | null
          etapa: string
          execucao_id: string
          id: string
          lease_ate: string | null
          lease_token: string | null
          max_tentativas: number
          ordem: number
          parte: number
          resultado: Json | null
          status: string
          tentativas: number
          timeout_segundos: number
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "pipeline_tarefas"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      pipeline_reprocessar: {
        Args: {
          p_exec: string
          p_ordem: number
          p_somente_falhas: boolean
          p_user: string
        }
        Returns: string
      }
      pipeline_revisar: {
        Args: { p_exec: string; p_user: string }
        Returns: boolean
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
