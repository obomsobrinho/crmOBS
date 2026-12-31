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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      admin_acoes: {
        Row: {
          acao: string
          alvo: string | null
          antes: Json | null
          depois: Json | null
          em: string
          id: number
          quem: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          alvo?: string | null
          antes?: Json | null
          depois?: Json | null
          em?: string
          id?: never
          quem: string
        }
        Update: {
          acao?: string
          alvo?: string | null
          antes?: Json | null
          depois?: Json | null
          em?: string
          id?: never
          quem?: string
        }
        Relationships: []
      }
      agenda_bloqueios: {
        Row: {
          client_id: string
          created_at: string
          criado_por: string | null
          fim: string
          id: number
          inicio: string
          motivo: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          criado_por?: string | null
          fim: string
          id?: never
          inicio: string
          motivo?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          criado_por?: string | null
          fim?: string
          id?: never
          inicio?: string
          motivo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agenda_bloqueios_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      agenda_servicos: {
        Row: {
          ativo: boolean
          client_id: string
          combinar_antes: string | null
          created_at: string
          descricao: string | null
          duracao_min: number | null
          id: number
          inclui: string | null
          na_agenda: boolean
          nome: string
          ordem: number
          preco: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          client_id: string
          combinar_antes?: string | null
          created_at?: string
          descricao?: string | null
          duracao_min?: number | null
          id?: never
          inclui?: string | null
          na_agenda?: boolean
          nome: string
          ordem?: number
          preco?: number | null
        }
        Update: {
          ativo?: boolean
          client_id?: string
          combinar_antes?: string | null
          created_at?: string
          descricao?: string | null
          duracao_min?: number | null
          id?: never
          inclui?: string | null
          na_agenda?: boolean
          nome?: string
          ordem?: number
          preco?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "agenda_servicos_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      agendamentos: {
        Row: {
          cancelado_em: string | null
          cancelado_por: string | null
          client_id: string
          confirmado_em: string | null
          created_at: string
          criado_por: string | null
          fim: string
          id: number
          inicio: string
          lembrete_enviado_em: string | null
          lembrete_falhou_em: string | null
          nome: string | null
          origem: string
          phone: string
          remarcado_de: number | null
          resumo: string | null
          segurado_ate: string | null
          servico_id: number | null
          servico_nome: string
          status: string
        }
        ComputedFields: never
        Insert: {
          cancelado_em?: string | null
          cancelado_por?: string | null
          client_id: string
          confirmado_em?: string | null
          created_at?: string
          criado_por?: string | null
          fim: string
          id?: never
          inicio: string
          lembrete_enviado_em?: string | null
          lembrete_falhou_em?: string | null
          nome?: string | null
          origem: string
          phone: string
          remarcado_de?: number | null
          resumo?: string | null
          segurado_ate?: string | null
          servico_id?: number | null
          servico_nome: string
          status?: string
        }
        Update: {
          cancelado_em?: string | null
          cancelado_por?: string | null
          client_id?: string
          confirmado_em?: string | null
          created_at?: string
          criado_por?: string | null
          fim?: string
          id?: never
          inicio?: string
          lembrete_enviado_em?: string | null
          lembrete_falhou_em?: string | null
          nome?: string | null
          origem?: string
          phone?: string
          remarcado_de?: number | null
          resumo?: string | null
          segurado_ate?: string | null
          servico_id?: number | null
          servico_nome?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "agendamentos_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_remarcado_de_fkey"
            columns: ["remarcado_de"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "agenda_servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_midia_agentes: {
        Row: {
          agente_id: string
          client_id: string
          midia_id: number
        }
        ComputedFields: never
        Insert: {
          agente_id: string
          client_id: string
          midia_id: number
        }
        Update: {
          agente_id?: string
          client_id?: string
          midia_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "agent_midia_agentes_client_id_agente_id_fkey"
            columns: ["client_id", "agente_id"]
            isOneToOne: false
            referencedRelation: "agentes"
            referencedColumns: ["client_id", "id"]
          },
          {
            foreignKeyName: "agent_midia_agentes_client_id_midia_id_fkey"
            columns: ["client_id", "midia_id"]
            isOneToOne: false
            referencedRelation: "agent_midias"
            referencedColumns: ["client_id", "id"]
          },
        ]
      }
      agent_midias: {
        Row: {
          ativo: boolean
          chave: string
          client_id: string
          created_at: string
          descricao: string
          id: number
          legenda: string
          mime: string
          nome_arquivo: string
          path: string
          quando_enviar: string
          tipo: string
          todos_os_agentes: boolean
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          chave: string
          client_id: string
          created_at?: string
          descricao: string
          id?: never
          legenda?: string
          mime: string
          nome_arquivo?: string
          path: string
          quando_enviar: string
          tipo: string
          todos_os_agentes?: boolean
        }
        Update: {
          ativo?: boolean
          chave?: string
          client_id?: string
          created_at?: string
          descricao?: string
          id?: never
          legenda?: string
          mime?: string
          nome_arquivo?: string
          path?: string
          quando_enviar?: string
          tipo?: string
          todos_os_agentes?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "agent_midias_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_publications: {
        Row: {
          agente_id: string | null
          client_id: string
          config: Json | null
          id: number
          persona: string
          prompt_mode: string
          published_at: string
          published_by: string | null
        }
        ComputedFields: never
        Insert: {
          agente_id?: string | null
          client_id: string
          config?: Json | null
          id?: number
          persona: string
          prompt_mode: string
          published_at?: string
          published_by?: string | null
        }
        Update: {
          agente_id?: string | null
          client_id?: string
          config?: Json | null
          id?: number
          persona?: string
          prompt_mode?: string
          published_at?: string
          published_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_publications_agente_id_fkey"
            columns: ["agente_id"]
            isOneToOne: false
            referencedRelation: "agentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_publications_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_turns: {
        Row: {
          action: string
          agente_id: string | null
          agente_motivo: string | null
          cached_input_tokens: number | null
          client_id: string
          created_at: string
          dry_run: boolean
          falhas: Json | null
          guardrail_blocked: boolean
          guardrail_reason: string | null
          id: number
          input_tokens: number | null
          latency_ms: number
          messages_sent: number
          model: string | null
          origem_erro: string | null
          output_tokens: number | null
          phone: string
          rag_matches: number
          rag_searched: boolean
          rag_top_similarity: number | null
          robo: string | null
          silenced: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          agente_id?: string | null
          agente_motivo?: string | null
          cached_input_tokens?: number | null
          client_id: string
          created_at?: string
          dry_run?: boolean
          falhas?: Json | null
          guardrail_blocked?: boolean
          guardrail_reason?: string | null
          id?: never
          input_tokens?: number | null
          latency_ms: number
          messages_sent?: number
          model?: string | null
          origem_erro?: string | null
          output_tokens?: number | null
          phone: string
          rag_matches?: number
          rag_searched?: boolean
          rag_top_similarity?: number | null
          robo?: string | null
          silenced?: string | null
        }
        Update: {
          action?: string
          agente_id?: string | null
          agente_motivo?: string | null
          cached_input_tokens?: number | null
          client_id?: string
          created_at?: string
          dry_run?: boolean
          falhas?: Json | null
          guardrail_blocked?: boolean
          guardrail_reason?: string | null
          id?: never
          input_tokens?: number | null
          latency_ms?: number
          messages_sent?: number
          model?: string | null
          origem_erro?: string | null
          output_tokens?: number | null
          phone?: string
          rag_matches?: number
          rag_searched?: boolean
          rag_top_similarity?: number | null
          robo?: string | null
          silenced?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_turns_agente_id_fkey"
            columns: ["agente_id"]
            isOneToOne: false
            referencedRelation: "agentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_turns_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      agentes: {
        Row: {
          agent_config: Json | null
          arquivado_em: string | null
          ativo: boolean
          atualizado_em: string
          client_id: string
          criado_em: string
          id: string
          nome: string
          padrao: boolean
          persona: string | null
          pode_agendar: boolean
          prompt_mode: string | null
          publicado_em: string | null
          regras_salvas: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          agent_config?: Json | null
          arquivado_em?: string | null
          ativo?: boolean
          atualizado_em?: string
          client_id: string
          criado_em?: string
          id?: string
          nome: string
          padrao?: boolean
          persona?: string | null
          pode_agendar?: boolean
          prompt_mode?: string | null
          publicado_em?: string | null
          regras_salvas?: NonNullable<Json>
        }
        Update: {
          agent_config?: Json | null
          arquivado_em?: string | null
          ativo?: boolean
          atualizado_em?: string
          client_id?: string
          criado_em?: string
          id?: string
          nome?: string
          padrao?: boolean
          persona?: string | null
          pode_agendar?: boolean
          prompt_mode?: string | null
          publicado_em?: string | null
          regras_salvas?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "agentes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_events: {
        Row: {
          asaas_event_id: string
          client_id: string | null
          created_at: string
          deleted_client_id: string | null
          deleted_client_name: string | null
          error: string | null
          event: string
          id: number
          payload: NonNullable<Json>
          processed_at: string | null
        }
        ComputedFields: never
        Insert: {
          asaas_event_id: string
          client_id?: string | null
          created_at?: string
          deleted_client_id?: string | null
          deleted_client_name?: string | null
          error?: string | null
          event: string
          id?: never
          payload: NonNullable<Json>
          processed_at?: string | null
        }
        Update: {
          asaas_event_id?: string
          client_id?: string | null
          created_at?: string
          deleted_client_id?: string | null
          deleted_client_name?: string | null
          error?: string | null
          event?: string
          id?: never
          payload?: NonNullable<Json>
          processed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_events_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          active: boolean | null
          bot_message: string | null
          client_id: string
          created_at: string | null
          id: number
          media_type: string | null
          media_url: string | null
          message_type: string | null
          nomewpp: string | null
          phone: string
          sender_user_id: string | null
          user_message: string | null
          whatsapp_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          bot_message?: string | null
          client_id: string
          created_at?: string | null
          id?: number
          media_type?: string | null
          media_url?: string | null
          message_type?: string | null
          nomewpp?: string | null
          phone: string
          sender_user_id?: string | null
          user_message?: string | null
          whatsapp_id?: string | null
        }
        Update: {
          active?: boolean | null
          bot_message?: string | null
          client_id?: string
          created_at?: string | null
          id?: number
          media_type?: string | null
          media_url?: string | null
          message_type?: string | null
          nomewpp?: string | null
          phone?: string
          sender_user_id?: string | null
          user_message?: string | null
          whatsapp_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          agenda_config: Json | null
          agent_config: Json | null
          agent_config_updated_at: string | null
          agent_enabled: boolean
          agent_published_at: string | null
          avisos_falhando_desde: string | null
          billing_customer_id: string | null
          billing_plan: string | null
          billing_provider: string | null
          billing_seats: number | null
          billing_subscription_id: string | null
          billing_updated_at: string | null
          bloqueado_em: string | null
          created_at: string
          desativada_em: string | null
          evolution_instance: string | null
          fbclid: string | null
          gclid: string | null
          grace_until: string | null
          guarda_dado_de_saude: boolean
          ia_limite_tokens: number | null
          id: string
          imported_at: string | null
          name: string
          notify_group_jid: string | null
          nucleo_conhecimento_novo: boolean
          nucleo_modo: string
          nucleo_real_desde: string | null
          onboarding_tested_at: string | null
          origem_em: string | null
          origem_referrer: string | null
          persona: string | null
          prompt_mode: string
          regras_salvas: NonNullable<Json>
          subscription_status: string
          trial_ends_at: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          vitalicio_desde: string | null
        }
        ComputedFields: never
        Insert: {
          agenda_config?: Json | null
          agent_config?: Json | null
          agent_config_updated_at?: string | null
          agent_enabled?: boolean
          agent_published_at?: string | null
          avisos_falhando_desde?: string | null
          billing_customer_id?: string | null
          billing_plan?: string | null
          billing_provider?: string | null
          billing_seats?: number | null
          billing_subscription_id?: string | null
          billing_updated_at?: string | null
          bloqueado_em?: string | null
          created_at?: string
          desativada_em?: string | null
          evolution_instance?: string | null
          fbclid?: string | null
          gclid?: string | null
          grace_until?: string | null
          guarda_dado_de_saude?: boolean
          ia_limite_tokens?: number | null
          id?: string
          imported_at?: string | null
          name: string
          notify_group_jid?: string | null
          nucleo_conhecimento_novo?: boolean
          nucleo_modo?: string
          nucleo_real_desde?: string | null
          onboarding_tested_at?: string | null
          origem_em?: string | null
          origem_referrer?: string | null
          persona?: string | null
          prompt_mode?: string
          regras_salvas?: NonNullable<Json>
          subscription_status?: string
          trial_ends_at?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          vitalicio_desde?: string | null
        }
        Update: {
          agenda_config?: Json | null
          agent_config?: Json | null
          agent_config_updated_at?: string | null
          agent_enabled?: boolean
          agent_published_at?: string | null
          avisos_falhando_desde?: string | null
          billing_customer_id?: string | null
          billing_plan?: string | null
          billing_provider?: string | null
          billing_seats?: number | null
          billing_subscription_id?: string | null
          billing_updated_at?: string | null
          bloqueado_em?: string | null
          created_at?: string
          desativada_em?: string | null
          evolution_instance?: string | null
          fbclid?: string | null
          gclid?: string | null
          grace_until?: string | null
          guarda_dado_de_saude?: boolean
          ia_limite_tokens?: number | null
          id?: string
          imported_at?: string | null
          name?: string
          notify_group_jid?: string | null
          nucleo_conhecimento_novo?: boolean
          nucleo_modo?: string
          nucleo_real_desde?: string | null
          onboarding_tested_at?: string | null
          origem_em?: string | null
          origem_referrer?: string | null
          persona?: string | null
          prompt_mode?: string
          regras_salvas?: NonNullable<Json>
          subscription_status?: string
          trial_ends_at?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          vitalicio_desde?: string | null
        }
        Relationships: []
      }
      consumo_ia_mensal: {
        Row: {
          atualizado_em: string
          aviso_100_em: string | null
          aviso_80_em: string | null
          client_id: string
          mes: string
          tokens_cache: number
          tokens_entrada: number
          tokens_saida: number
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          aviso_100_em?: string | null
          aviso_80_em?: string | null
          client_id: string
          mes: string
          tokens_cache?: number
          tokens_entrada?: number
          tokens_saida?: number
        }
        Update: {
          atualizado_em?: string
          aviso_100_em?: string | null
          aviso_80_em?: string | null
          client_id?: string
          mes?: string
          tokens_cache?: number
          tokens_entrada?: number
          tokens_saida?: number
        }
        Relationships: [
          {
            foreignKeyName: "consumo_ia_mensal_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_notes: {
        Row: {
          author_user_id: string | null
          body: string
          client_id: string
          conversation_id: number
          created_at: string
          id: number
        }
        ComputedFields: never
        Insert: {
          author_user_id?: string | null
          body: string
          client_id: string
          conversation_id: number
          created_at?: string
          id?: never
        }
        Update: {
          author_user_id?: string | null
          body?: string
          client_id?: string
          conversation_id?: number
          created_at?: string
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "conversation_notes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_notes_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_qualifications: {
        Row: {
          action: string
          client_id: string
          created_at: string
          id: number
          phone: string
          preferencia_horario: string | null
          summary: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string
          client_id: string
          created_at?: string
          id?: never
          phone: string
          preferencia_horario?: string | null
          summary?: string | null
        }
        Update: {
          action?: string
          client_id?: string
          created_at?: string
          id?: never
          phone?: string
          preferencia_horario?: string | null
          summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversation_qualifications_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_tags: {
        Row: {
          client_id: string
          conversation_id: number
          created_at: string
          tag_id: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          conversation_id: number
          created_at?: string
          tag_id: number
        }
        Update: {
          client_id?: string
          conversation_id?: number
          created_at?: string
          tag_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "conversation_tags_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_tags_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          assigned_user_id: string | null
          client_id: string
          created_at: string
          handoff_at: string | null
          id: number
          last_message_at: string | null
          last_message_from: string | null
          last_message_preview: string | null
          pending_instruction: string | null
          pending_instruction_at: string | null
          pending_instruction_by: string | null
          phone: string
          stage: string | null
          stage_changed_at: string | null
          stage_source: string | null
          status: string
          unread_count: number
        }
        ComputedFields: never
        Insert: {
          assigned_user_id?: string | null
          client_id: string
          created_at?: string
          handoff_at?: string | null
          id?: never
          last_message_at?: string | null
          last_message_from?: string | null
          last_message_preview?: string | null
          pending_instruction?: string | null
          pending_instruction_at?: string | null
          pending_instruction_by?: string | null
          phone: string
          stage?: string | null
          stage_changed_at?: string | null
          stage_source?: string | null
          status?: string
          unread_count?: number
        }
        Update: {
          assigned_user_id?: string | null
          client_id?: string
          created_at?: string
          handoff_at?: string | null
          id?: never
          last_message_at?: string | null
          last_message_from?: string | null
          last_message_preview?: string | null
          pending_instruction?: string | null
          pending_instruction_at?: string | null
          pending_instruction_by?: string | null
          phone?: string
          stage?: string | null
          stage_changed_at?: string | null
          stage_source?: string | null
          status?: string
          unread_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "conversations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_stage_fkey"
            columns: ["client_id", "stage"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["client_id", "key"]
          },
        ]
      }
      dados_cliente: {
        Row: {
          atendimento_ia: string | null
          birth_date: string | null
          client_id: string
          created_at: string | null
          custom_fields: NonNullable<Json>
          display_name: string | null
          email: string | null
          foto_em: string | null
          foto_origem: string | null
          foto_path: string | null
          ia_pausa_origem: string | null
          id: number
          nomewpp: string | null
          telefone: string
        }
        ComputedFields: never
        Insert: {
          atendimento_ia?: string | null
          birth_date?: string | null
          client_id: string
          created_at?: string | null
          custom_fields?: NonNullable<Json>
          display_name?: string | null
          email?: string | null
          foto_em?: string | null
          foto_origem?: string | null
          foto_path?: string | null
          ia_pausa_origem?: string | null
          id?: number
          nomewpp?: string | null
          telefone: string
        }
        Update: {
          atendimento_ia?: string | null
          birth_date?: string | null
          client_id?: string
          created_at?: string | null
          custom_fields?: NonNullable<Json>
          display_name?: string | null
          email?: string | null
          foto_em?: string | null
          foto_origem?: string | null
          foto_path?: string | null
          ia_pausa_origem?: string | null
          id?: number
          nomewpp?: string | null
          telefone?: string
        }
        Relationships: [
          {
            foreignKeyName: "dados_cliente_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          client_id: string
          created_at: string
          id: number
          message: string
          path: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: never
          message: string
          path?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: never
          message?: string
          path?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      financeiro_cobrancas: {
        Row: {
          agendamento_id: number | null
          anonimizada_em: string | null
          cancelada_em: string | null
          cancelada_por: string | null
          chave: string
          client_id: string
          contato_nome: string | null
          created_at: string
          criado_por: string | null
          desconto: number
          desconto_motivo: string | null
          descricao: string
          exito_base: number | null
          exito_percentual: number | null
          exito_situacao: string | null
          id: number
          motivo_cancelamento: string | null
          phone: string | null
          referencia: string | null
          substituida_por: number | null
          valor_bruto: number
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: number | null
          anonimizada_em?: string | null
          cancelada_em?: string | null
          cancelada_por?: string | null
          chave: string
          client_id: string
          contato_nome?: string | null
          created_at?: string
          criado_por?: string | null
          desconto?: number
          desconto_motivo?: string | null
          descricao: string
          exito_base?: number | null
          exito_percentual?: number | null
          exito_situacao?: string | null
          id?: never
          motivo_cancelamento?: string | null
          phone?: string | null
          referencia?: string | null
          substituida_por?: number | null
          valor_bruto?: number
        }
        Update: {
          agendamento_id?: number | null
          anonimizada_em?: string | null
          cancelada_em?: string | null
          cancelada_por?: string | null
          chave?: string
          client_id?: string
          contato_nome?: string | null
          created_at?: string
          criado_por?: string | null
          desconto?: number
          desconto_motivo?: string | null
          descricao?: string
          exito_base?: number | null
          exito_percentual?: number | null
          exito_situacao?: string | null
          id?: never
          motivo_cancelamento?: string | null
          phone?: string | null
          referencia?: string | null
          substituida_por?: number | null
          valor_bruto?: number
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_cobrancas_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_cobrancas_horario"
            columns: ["client_id", "agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["client_id", "id"]
          },
          {
            foreignKeyName: "financeiro_cobrancas_substituta"
            columns: ["client_id", "substituida_por"]
            isOneToOne: false
            referencedRelation: "financeiro_cobrancas"
            referencedColumns: ["client_id", "id"]
          },
        ]
      }
      financeiro_config: {
        Row: {
          client_id: string
          formas: string[]
          vezes_maximo: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          formas: string[]
          vezes_maximo: number
        }
        Update: {
          client_id?: string
          formas?: string[]
          vezes_maximo?: number
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_config_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      financeiro_despesas: {
        Row: {
          cancelada_em: string | null
          chave: string
          client_id: string
          created_at: string
          criado_por: string | null
          descricao: string
          id: number
          pago_em: string | null
          valor: number
          vencimento: string
        }
        ComputedFields: never
        Insert: {
          cancelada_em?: string | null
          chave: string
          client_id: string
          created_at?: string
          criado_por?: string | null
          descricao: string
          id?: never
          pago_em?: string | null
          valor: number
          vencimento: string
        }
        Update: {
          cancelada_em?: string | null
          chave?: string
          client_id?: string
          created_at?: string
          criado_por?: string | null
          descricao?: string
          id?: never
          pago_em?: string | null
          valor?: number
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_despesas_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      financeiro_eventos: {
        Row: {
          acao: string
          chave: string | null
          client_id: string
          created_at: string
          detalhe: NonNullable<Json>
          entidade: string
          entidade_id: number
          id: number
          por: string | null
          por_nome: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          chave?: string | null
          client_id: string
          created_at?: string
          detalhe?: NonNullable<Json>
          entidade: string
          entidade_id: number
          id?: never
          por?: string | null
          por_nome?: string | null
        }
        Update: {
          acao?: string
          chave?: string | null
          client_id?: string
          created_at?: string
          detalhe?: NonNullable<Json>
          entidade?: string
          entidade_id?: number
          id?: never
          por?: string | null
          por_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_eventos_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      financeiro_formas: {
        Row: {
          ativa: boolean
          client_id: string
          created_at: string
          id: number
          nome: string
        }
        ComputedFields: never
        Insert: {
          ativa?: boolean
          client_id: string
          created_at?: string
          id?: never
          nome: string
        }
        Update: {
          ativa?: boolean
          client_id?: string
          created_at?: string
          id?: never
          nome?: string
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_formas_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      financeiro_horarios: {
        Row: {
          agendamento_id: number
          client_id: string
          cobranca_id: number | null
          created_at: string
          id: number
          por: string | null
          situacao: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id: number
          client_id: string
          cobranca_id?: number | null
          created_at?: string
          id?: never
          por?: string | null
          situacao: string
        }
        Update: {
          agendamento_id?: number
          client_id?: string
          cobranca_id?: number | null
          created_at?: string
          id?: never
          por?: string | null
          situacao?: string
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_horarios_agendamento"
            columns: ["client_id", "agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["client_id", "id"]
          },
          {
            foreignKeyName: "financeiro_horarios_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_horarios_cobranca"
            columns: ["client_id", "cobranca_id"]
            isOneToOne: false
            referencedRelation: "financeiro_cobrancas"
            referencedColumns: ["client_id", "id"]
          },
        ]
      }
      financeiro_itens: {
        Row: {
          client_id: string
          cobranca_id: number
          created_at: string
          id: number
          nome: string
          ordem: number
          valor: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          cobranca_id: number
          created_at?: string
          id?: never
          nome: string
          ordem: number
          valor: number
        }
        Update: {
          client_id?: string
          cobranca_id?: number
          created_at?: string
          id?: never
          nome?: string
          ordem?: number
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_itens_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_itens_cobranca"
            columns: ["client_id", "cobranca_id"]
            isOneToOne: false
            referencedRelation: "financeiro_cobrancas"
            referencedColumns: ["client_id", "id"]
          },
        ]
      }
      financeiro_pagamentos: {
        Row: {
          client_id: string
          cobranca_id: number
          comprovante_path: string | null
          created_at: string
          estornado_em: string | null
          estornado_por: string | null
          forma: string
          forma_id: number | null
          forma_nome: string | null
          id: number
          motivo_estorno: string | null
          observacao: string | null
          pago_em: string
          parcela_id: number
          recebimento_id: string
          registrado_por: string | null
          valor: number
          vezes: number | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          cobranca_id: number
          comprovante_path?: string | null
          created_at?: string
          estornado_em?: string | null
          estornado_por?: string | null
          forma: string
          forma_id?: number | null
          forma_nome?: string | null
          id?: never
          motivo_estorno?: string | null
          observacao?: string | null
          pago_em: string
          parcela_id: number
          recebimento_id: string
          registrado_por?: string | null
          valor: number
          vezes?: number | null
        }
        Update: {
          client_id?: string
          cobranca_id?: number
          comprovante_path?: string | null
          created_at?: string
          estornado_em?: string | null
          estornado_por?: string | null
          forma?: string
          forma_id?: number | null
          forma_nome?: string | null
          id?: never
          motivo_estorno?: string | null
          observacao?: string | null
          pago_em?: string
          parcela_id?: number
          recebimento_id?: string
          registrado_por?: string | null
          valor?: number
          vezes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_pagamentos_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_pagamentos_forma"
            columns: ["client_id", "forma_id"]
            isOneToOne: false
            referencedRelation: "financeiro_formas"
            referencedColumns: ["client_id", "id"]
          },
          {
            foreignKeyName: "financeiro_pagamentos_parcela"
            columns: ["client_id", "cobranca_id", "parcela_id"]
            isOneToOne: false
            referencedRelation: "financeiro_parcelas"
            referencedColumns: ["client_id", "cobranca_id", "id"]
          },
        ]
      }
      financeiro_parcelas: {
        Row: {
          busca: string | null
          cancelada_em: string | null
          client_id: string
          cobranca_id: number
          created_at: string
          desconto: number
          id: number
          numero: number
          pago: number
          renegociado: number
          saldo: number
          tipo: string
          valor: number
          vencimento: string
        }
        ComputedFields: never
        Insert: {
          busca?: string | null
          cancelada_em?: string | null
          client_id: string
          cobranca_id: number
          created_at?: string
          desconto?: number
          id?: never
          numero: number
          pago?: number
          renegociado?: number
          saldo?: never
          tipo: string
          valor: number
          vencimento: string
        }
        Update: {
          busca?: string | null
          cancelada_em?: string | null
          client_id?: string
          cobranca_id?: number
          created_at?: string
          desconto?: number
          id?: never
          numero?: number
          pago?: number
          renegociado?: number
          saldo?: never
          tipo?: string
          valor?: number
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_parcelas_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_parcelas_cobranca"
            columns: ["client_id", "cobranca_id"]
            isOneToOne: false
            referencedRelation: "financeiro_cobrancas"
            referencedColumns: ["client_id", "id"]
          },
        ]
      }
      handoffs: {
        Row: {
          agente_id: string | null
          atualizado_em: string | null
          avisado_em: string | null
          client_id: string
          closed_at: string | null
          closed_by: string | null
          execucao_erro: string | null
          executando_em: string | null
          horario_segurado_id: number | null
          id: number
          instruction: string | null
          motivo: string | null
          opened_at: string
          origem: string | null
          phone: string
          regra_salva_em: string | null
          solucao: string | null
          summary: string | null
        }
        ComputedFields: never
        Insert: {
          agente_id?: string | null
          atualizado_em?: string | null
          avisado_em?: string | null
          client_id: string
          closed_at?: string | null
          closed_by?: string | null
          execucao_erro?: string | null
          executando_em?: string | null
          horario_segurado_id?: number | null
          id?: never
          instruction?: string | null
          motivo?: string | null
          opened_at?: string
          origem?: string | null
          phone: string
          regra_salva_em?: string | null
          solucao?: string | null
          summary?: string | null
        }
        Update: {
          agente_id?: string | null
          atualizado_em?: string | null
          avisado_em?: string | null
          client_id?: string
          closed_at?: string | null
          closed_by?: string | null
          execucao_erro?: string | null
          executando_em?: string | null
          horario_segurado_id?: number | null
          id?: never
          instruction?: string | null
          motivo?: string | null
          opened_at?: string
          origem?: string | null
          phone?: string
          regra_salva_em?: string | null
          solucao?: string | null
          summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "handoffs_agente_id_fkey"
            columns: ["agente_id"]
            isOneToOne: false
            referencedRelation: "agentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "handoffs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "handoffs_horario_segurado_id_fkey"
            columns: ["horario_segurado_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_chunks: {
        Row: {
          busca: unknown
          chunk_index: number
          client_id: string
          content: string
          created_at: string
          document_id: string
          embedding: string | null
          id: number
          token_count: number | null
        }
        ComputedFields: never
        Insert: {
          busca?: never
          chunk_index: number
          client_id: string
          content: string
          created_at?: string
          document_id: string
          embedding?: string | null
          id?: never
          token_count?: number | null
        }
        Update: {
          busca?: never
          chunk_index?: number
          client_id?: string
          content?: string
          created_at?: string
          document_id?: string
          embedding?: string | null
          id?: never
          token_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_chunks_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "knowledge_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_documento_agentes: {
        Row: {
          agente_id: string
          client_id: string
          documento_id: string
        }
        ComputedFields: never
        Insert: {
          agente_id: string
          client_id: string
          documento_id: string
        }
        Update: {
          agente_id?: string
          client_id?: string
          documento_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_documento_agentes_client_id_agente_id_fkey"
            columns: ["client_id", "agente_id"]
            isOneToOne: false
            referencedRelation: "agentes"
            referencedColumns: ["client_id", "id"]
          },
          {
            foreignKeyName: "knowledge_documento_agentes_client_id_documento_id_fkey"
            columns: ["client_id", "documento_id"]
            isOneToOne: false
            referencedRelation: "knowledge_documents"
            referencedColumns: ["client_id", "id"]
          },
        ]
      }
      knowledge_documents: {
        Row: {
          byte_size: number | null
          chunk_count: number
          client_id: string
          created_at: string
          embedding_model: string
          error: string | null
          id: string
          mime_type: string | null
          status: string
          storage_path: string
          title: string
          todos_os_agentes: boolean
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          byte_size?: number | null
          chunk_count?: number
          client_id: string
          created_at?: string
          embedding_model?: string
          error?: string | null
          id?: string
          mime_type?: string | null
          status?: string
          storage_path: string
          title: string
          todos_os_agentes?: boolean
          uploaded_by?: string | null
        }
        Update: {
          byte_size?: number | null
          chunk_count?: number
          client_id?: string
          created_at?: string
          embedding_model?: string
          error?: string | null
          id?: string
          mime_type?: string | null
          status?: string
          storage_path?: string
          title?: string
          todos_os_agentes?: boolean
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_documents_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_acoes: {
        Row: {
          alvo_id: string | null
          argumentos: NonNullable<Json>
          chave: string
          client_id: string
          criado_em: string
          estado: string
          id: number
          phone: string
          resultado: Json | null
          rodada_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          alvo_id?: string | null
          argumentos?: NonNullable<Json>
          chave: string
          client_id: string
          criado_em?: string
          estado: string
          id?: never
          phone: string
          resultado?: Json | null
          rodada_id: string
          tipo: string
        }
        Update: {
          alvo_id?: string | null
          argumentos?: NonNullable<Json>
          chave?: string
          client_id?: string
          criado_em?: string
          estado?: string
          id?: never
          phone?: string
          resultado?: Json | null
          rodada_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_acoes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_alertas: {
        Row: {
          enviado_em: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          enviado_em?: string
          tipo: string
        }
        Update: {
          enviado_em?: string
          tipo?: string
        }
        Relationships: []
      }
      nucleo_consolidacoes: {
        Row: {
          ate_mensagem_id: number | null
          client_id: string
          criado_em: string
          custo_usd: number | null
          de_mensagem_id: number
          erro: string | null
          estado: string
          id: number
          modo: string
          ms: number | null
          phone: string
          proxima_em: string | null
          tentativas: number
          tokens_cache: number | null
          tokens_entrada: number | null
          tokens_saida: number | null
        }
        ComputedFields: never
        Insert: {
          ate_mensagem_id?: number | null
          client_id: string
          criado_em?: string
          custo_usd?: number | null
          de_mensagem_id?: number
          erro?: string | null
          estado: string
          id?: never
          modo?: string
          ms?: number | null
          phone: string
          proxima_em?: string | null
          tentativas?: number
          tokens_cache?: number | null
          tokens_entrada?: number | null
          tokens_saida?: number | null
        }
        Update: {
          ate_mensagem_id?: number | null
          client_id?: string
          criado_em?: string
          custo_usd?: number | null
          de_mensagem_id?: number
          erro?: string | null
          estado?: string
          id?: never
          modo?: string
          ms?: number | null
          phone?: string
          proxima_em?: string | null
          tentativas?: number
          tokens_cache?: number | null
          tokens_entrada?: number | null
          tokens_saida?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_consolidacoes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_conversas: {
        Row: {
          client_id: string
          consolidada_ate: number
          parou_de_puxar_em: string | null
          phone: string
          primeira_em: string | null
          pronta_em: string | null
          puxada_em: string | null
          reinicios: number
          rodada_id: string | null
          trava_ate: string | null
          trava_token: string | null
          versao: number
          volta_da_ia_em: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          consolidada_ate?: number
          parou_de_puxar_em?: string | null
          phone: string
          primeira_em?: string | null
          pronta_em?: string | null
          puxada_em?: string | null
          reinicios?: number
          rodada_id?: string | null
          trava_ate?: string | null
          trava_token?: string | null
          versao?: number
          volta_da_ia_em?: string | null
        }
        Update: {
          client_id?: string
          consolidada_ate?: number
          parou_de_puxar_em?: string | null
          phone?: string
          primeira_em?: string | null
          pronta_em?: string | null
          puxada_em?: string | null
          reinicios?: number
          rodada_id?: string | null
          trava_ate?: string | null
          trava_token?: string | null
          versao?: number
          volta_da_ia_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_conversas_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_eventos: {
        Row: {
          chat_message_id: number | null
          chave: string
          client_id: string
          consumido_em: string | null
          criado_em: string
          dados: NonNullable<Json>
          desistiu_em: string | null
          disponivel_em: string
          erro: string | null
          id: number
          media_path: string | null
          modo: string
          phone: string
          primeira_falha_em: string | null
          rodada_id: string | null
          tentativas: number
          tipo: string
        }
        ComputedFields: never
        Insert: {
          chat_message_id?: number | null
          chave: string
          client_id: string
          consumido_em?: string | null
          criado_em?: string
          dados?: NonNullable<Json>
          desistiu_em?: string | null
          disponivel_em?: string
          erro?: string | null
          id?: never
          media_path?: string | null
          modo: string
          phone: string
          primeira_falha_em?: string | null
          rodada_id?: string | null
          tentativas?: number
          tipo: string
        }
        Update: {
          chat_message_id?: number | null
          chave?: string
          client_id?: string
          consumido_em?: string | null
          criado_em?: string
          dados?: NonNullable<Json>
          desistiu_em?: string | null
          disponivel_em?: string
          erro?: string | null
          id?: never
          media_path?: string | null
          modo?: string
          phone?: string
          primeira_falha_em?: string | null
          rodada_id?: string | null
          tentativas?: number
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_eventos_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_execucoes: {
        Row: {
          agente_id: string | null
          client_id: string
          copia_lida: Json | null
          custo_usd: number | null
          fim: string | null
          id: string
          inicio: string
          modo: string
          motivo: string | null
          motor_versao: string
          phone: string
          resultado: string | null
          rodada_id: string
          tokens_cache: number | null
          tokens_entrada: number | null
          tokens_saida: number | null
        }
        ComputedFields: never
        Insert: {
          agente_id?: string | null
          client_id: string
          copia_lida?: Json | null
          custo_usd?: number | null
          fim?: string | null
          id?: string
          inicio?: string
          modo: string
          motivo?: string | null
          motor_versao: string
          phone: string
          resultado?: string | null
          rodada_id: string
          tokens_cache?: number | null
          tokens_entrada?: number | null
          tokens_saida?: number | null
        }
        Update: {
          agente_id?: string | null
          client_id?: string
          copia_lida?: Json | null
          custo_usd?: number | null
          fim?: string | null
          id?: string
          inicio?: string
          modo?: string
          motivo?: string | null
          motor_versao?: string
          phone?: string
          resultado?: string | null
          rodada_id?: string
          tokens_cache?: number | null
          tokens_entrada?: number | null
          tokens_saida?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_execucoes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_lista_enviada: {
        Row: {
          client_id: string
          dia: string
          enviada_em: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          dia: string
          enviada_em?: string
        }
        Update: {
          client_id?: string
          dia?: string
          enviada_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_lista_enviada_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_memorias: {
        Row: {
          apagada_em: string | null
          categoria: string
          client_id: string
          criado_em: string
          dita_em: string | null
          embedding: string | null
          id: number
          mensagem_id: number | null
          modo: string
          phone: string
          quem_disse: string
          substituida_por: number | null
          texto: string
          vale_ate: string | null
        }
        ComputedFields: never
        Insert: {
          apagada_em?: string | null
          categoria: string
          client_id: string
          criado_em?: string
          dita_em?: string | null
          embedding?: string | null
          id?: never
          mensagem_id?: number | null
          modo?: string
          phone: string
          quem_disse: string
          substituida_por?: number | null
          texto: string
          vale_ate?: string | null
        }
        Update: {
          apagada_em?: string | null
          categoria?: string
          client_id?: string
          criado_em?: string
          dita_em?: string | null
          embedding?: string | null
          id?: never
          mensagem_id?: number | null
          modo?: string
          phone?: string
          quem_disse?: string
          substituida_por?: number | null
          texto?: string
          vale_ate?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_memorias_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nucleo_memorias_substituida_por_fkey"
            columns: ["substituida_por"]
            isOneToOne: false
            referencedRelation: "nucleo_memorias"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_passos: {
        Row: {
          client_id: string
          erro: string | null
          execucao_id: string
          id: number
          ms: number | null
          ordem: number
          resumo: NonNullable<Json>
          tipo: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          erro?: string | null
          execucao_id: string
          id?: never
          ms?: number | null
          ordem: number
          resumo?: NonNullable<Json>
          tipo: string
        }
        Update: {
          client_id?: string
          erro?: string | null
          execucao_id?: string
          id?: never
          ms?: number | null
          ordem?: number
          resumo?: NonNullable<Json>
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_passos_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nucleo_passos_execucao_id_fkey"
            columns: ["execucao_id"]
            isOneToOne: false
            referencedRelation: "nucleo_execucoes"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_pendencias: {
        Row: {
          client_id: string
          criado_em: string
          falta: string
          handoff_id: number | null
          id: number
          ja_fez: string
          modo: string
          phone: string
          quer: string
          resolvida_em: string | null
          vale_ate: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          criado_em?: string
          falta?: string
          handoff_id?: number | null
          id?: never
          ja_fez?: string
          modo?: string
          phone: string
          quer?: string
          resolvida_em?: string | null
          vale_ate?: string | null
        }
        Update: {
          client_id?: string
          criado_em?: string
          falta?: string
          handoff_id?: number | null
          id?: never
          ja_fez?: string
          modo?: string
          phone?: string
          quer?: string
          resolvida_em?: string | null
          vale_ate?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_pendencias_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nucleo_pendencias_handoff_id_fkey"
            columns: ["handoff_id"]
            isOneToOne: false
            referencedRelation: "handoffs"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_propostas: {
        Row: {
          client_id: string
          criado_em: string
          estado: string
          expira_em: string
          id: number
          opcoes: NonNullable<Json>
          phone: string
          versao_da_conversa: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          criado_em?: string
          estado?: string
          expira_em: string
          id?: never
          opcoes?: NonNullable<Json>
          phone: string
          versao_da_conversa: number
        }
        Update: {
          client_id?: string
          criado_em?: string
          estado?: string
          expira_em?: string
          id?: never
          opcoes?: NonNullable<Json>
          phone?: string
          versao_da_conversa?: number
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_propostas_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_resumos: {
        Row: {
          ate_mensagem_id: number
          client_id: string
          criado_em: string
          id: number
          modo: string
          phone: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          ate_mensagem_id: number
          client_id: string
          criado_em?: string
          id?: never
          modo?: string
          phone: string
          texto: string
        }
        Update: {
          ate_mensagem_id?: number
          client_id?: string
          criado_em?: string
          id?: never
          modo?: string
          phone?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_resumos_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      nucleo_saida: {
        Row: {
          agente_extra: boolean
          chat_message_id: number | null
          client_id: string
          conferida_em: string | null
          conteudo: string
          criado_em: string
          destino: string
          entregue_em: string | null
          enviando_em: string | null
          erro: string | null
          estado: string
          execucao_id: string
          falhou_em: string | null
          handoff_id: number | null
          id: number
          midia: Json | null
          parte: number
          phone: string
          proxima_em: string
          reinicios: number
          rodada_id: string
          sem_digitar: boolean
          tentativas: number
          tipo: string
          valores: Json | null
          versao_lida: number
          whatsapp_id: string | null
        }
        ComputedFields: never
        Insert: {
          agente_extra?: boolean
          chat_message_id?: number | null
          client_id: string
          conferida_em?: string | null
          conteudo?: string
          criado_em?: string
          destino?: string
          entregue_em?: string | null
          enviando_em?: string | null
          erro?: string | null
          estado?: string
          execucao_id: string
          falhou_em?: string | null
          handoff_id?: number | null
          id?: never
          midia?: Json | null
          parte: number
          phone: string
          proxima_em?: string
          reinicios?: number
          rodada_id: string
          sem_digitar?: boolean
          tentativas?: number
          tipo: string
          valores?: Json | null
          versao_lida?: number
          whatsapp_id?: string | null
        }
        Update: {
          agente_extra?: boolean
          chat_message_id?: number | null
          client_id?: string
          conferida_em?: string | null
          conteudo?: string
          criado_em?: string
          destino?: string
          entregue_em?: string | null
          enviando_em?: string | null
          erro?: string | null
          estado?: string
          execucao_id?: string
          falhou_em?: string | null
          handoff_id?: number | null
          id?: never
          midia?: Json | null
          parte?: number
          phone?: string
          proxima_em?: string
          reinicios?: number
          rodada_id?: string
          sem_digitar?: boolean
          tentativas?: number
          tipo?: string
          valores?: Json | null
          versao_lida?: number
          whatsapp_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nucleo_saida_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nucleo_saida_execucao_id_fkey"
            columns: ["execucao_id"]
            isOneToOne: false
            referencedRelation: "nucleo_execucoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nucleo_saida_handoff_id_fkey"
            columns: ["handoff_id"]
            isOneToOne: false
            referencedRelation: "handoffs"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_stages: {
        Row: {
          archived: boolean
          client_id: string
          color: string
          created_at: string
          id: number
          is_canonical: boolean
          is_default: boolean
          key: string
          name: string
          position: number
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          client_id: string
          color?: string
          created_at?: string
          id?: never
          is_canonical?: boolean
          is_default?: boolean
          key: string
          name: string
          position?: number
        }
        Update: {
          archived?: boolean
          client_id?: string
          color?: string
          created_at?: string
          id?: never
          is_canonical?: boolean
          is_default?: boolean
          key?: string
          name?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_stages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      prospeccao_busca_leads: {
        Row: {
          busca_id: string
          campos: NonNullable<Json>
          lead_id: string
        }
        ComputedFields: never
        Insert: {
          busca_id: string
          campos?: NonNullable<Json>
          lead_id: string
        }
        Update: {
          busca_id?: string
          campos?: NonNullable<Json>
          lead_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prospeccao_busca_leads_busca_id_fkey"
            columns: ["busca_id"]
            isOneToOne: false
            referencedRelation: "prospeccao_buscas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospeccao_busca_leads_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "prospeccao_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      prospeccao_buscas: {
        Row: {
          apagada_em: string | null
          cidade: string
          concluida_em: string | null
          criada_em: string
          criada_por: string | null
          erro: string | null
          fonte: string
          fonte_execucao_id: string | null
          id: string
          opcoes: NonNullable<Json>
          status: string
          termo: string
          total: number
          uf: string | null
        }
        ComputedFields: never
        Insert: {
          apagada_em?: string | null
          cidade: string
          concluida_em?: string | null
          criada_em?: string
          criada_por?: string | null
          erro?: string | null
          fonte: string
          fonte_execucao_id?: string | null
          id: string
          opcoes?: NonNullable<Json>
          status?: string
          termo: string
          total?: number
          uf?: string | null
        }
        Update: {
          apagada_em?: string | null
          cidade?: string
          concluida_em?: string | null
          criada_em?: string
          criada_por?: string | null
          erro?: string | null
          fonte?: string
          fonte_execucao_id?: string | null
          id?: string
          opcoes?: NonNullable<Json>
          status?: string
          termo?: string
          total?: number
          uf?: string | null
        }
        Relationships: []
      }
      prospeccao_campanha_leads: {
        Row: {
          campanha_id: string
          enviado_em: string | null
          erro: string | null
          lead_id: string
          ordem: number
          respondeu_em: string | null
          status: string
          tentado_em: string | null
          texto: string | null
          variante: number | null
        }
        ComputedFields: never
        Insert: {
          campanha_id: string
          enviado_em?: string | null
          erro?: string | null
          lead_id: string
          ordem: number
          respondeu_em?: string | null
          status?: string
          tentado_em?: string | null
          texto?: string | null
          variante?: number | null
        }
        Update: {
          campanha_id?: string
          enviado_em?: string | null
          erro?: string | null
          lead_id?: string
          ordem?: number
          respondeu_em?: string | null
          status?: string
          tentado_em?: string | null
          texto?: string | null
          variante?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "prospeccao_campanha_leads_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "prospeccao_campanhas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospeccao_campanha_leads_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "prospeccao_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      prospeccao_campanhas: {
        Row: {
          agendada_para: string | null
          agente_id: string | null
          apagada_em: string | null
          client_id: string | null
          concluida_em: string | null
          criada_em: string
          criada_por: string | null
          filtro: NonNullable<Json>
          id: string
          iniciada_em: string | null
          nome: string
          passo: number
          pausada_motivo: string | null
          proximo_envio_em: string | null
          salva_em: string
          status: string
          teto_diario: number
        }
        ComputedFields: never
        Insert: {
          agendada_para?: string | null
          agente_id?: string | null
          apagada_em?: string | null
          client_id?: string | null
          concluida_em?: string | null
          criada_em?: string
          criada_por?: string | null
          filtro?: NonNullable<Json>
          id: string
          iniciada_em?: string | null
          nome?: string
          passo?: number
          pausada_motivo?: string | null
          proximo_envio_em?: string | null
          salva_em?: string
          status?: string
          teto_diario?: number
        }
        Update: {
          agendada_para?: string | null
          agente_id?: string | null
          apagada_em?: string | null
          client_id?: string | null
          concluida_em?: string | null
          criada_em?: string
          criada_por?: string | null
          filtro?: NonNullable<Json>
          id?: string
          iniciada_em?: string | null
          nome?: string
          passo?: number
          pausada_motivo?: string | null
          proximo_envio_em?: string | null
          salva_em?: string
          status?: string
          teto_diario?: number
        }
        Relationships: [
          {
            foreignKeyName: "prospeccao_campanhas_agente_fkey"
            columns: ["client_id", "agente_id"]
            isOneToOne: false
            referencedRelation: "agentes"
            referencedColumns: ["client_id", "id"]
          },
          {
            foreignKeyName: "prospeccao_campanhas_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      prospeccao_leads: {
        Row: {
          avaliacoes: number | null
          bairro: string | null
          busca_id: string
          categorias: string[] | null
          cidade: string | null
          criado_em: string
          distribuicao_notas: Json | null
          endereco: string | null
          fonte_id: string | null
          fotos: number | null
          horarios: Json | null
          id: string
          instagram: string | null
          lat: number | null
          lng: number | null
          marcacao: string | null
          nome: string
          nota: number | null
          parou_em: string | null
          pontuacao: number
          reivindicado: boolean | null
          segmento: string | null
          site: string | null
          site_classe: string
          telefone: string | null
          telefone_original: string | null
          tipo_telefone: string | null
        }
        ComputedFields: never
        Insert: {
          avaliacoes?: number | null
          bairro?: string | null
          busca_id: string
          categorias?: string[] | null
          cidade?: string | null
          criado_em?: string
          distribuicao_notas?: Json | null
          endereco?: string | null
          fonte_id?: string | null
          fotos?: number | null
          horarios?: Json | null
          id?: string
          instagram?: string | null
          lat?: number | null
          lng?: number | null
          marcacao?: string | null
          nome: string
          nota?: number | null
          parou_em?: string | null
          pontuacao?: number
          reivindicado?: boolean | null
          segmento?: string | null
          site?: string | null
          site_classe?: string
          telefone?: string | null
          telefone_original?: string | null
          tipo_telefone?: string | null
        }
        Update: {
          avaliacoes?: number | null
          bairro?: string | null
          busca_id?: string
          categorias?: string[] | null
          cidade?: string | null
          criado_em?: string
          distribuicao_notas?: Json | null
          endereco?: string | null
          fonte_id?: string | null
          fotos?: number | null
          horarios?: Json | null
          id?: string
          instagram?: string | null
          lat?: number | null
          lng?: number | null
          marcacao?: string | null
          nome?: string
          nota?: number | null
          parou_em?: string | null
          pontuacao?: number
          reivindicado?: boolean | null
          segmento?: string | null
          site?: string | null
          site_classe?: string
          telefone?: string | null
          telefone_original?: string | null
          tipo_telefone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prospeccao_leads_busca_id_fkey"
            columns: ["busca_id"]
            isOneToOne: false
            referencedRelation: "prospeccao_buscas"
            referencedColumns: ["id"]
          },
        ]
      }
      prospeccao_partes: {
        Row: {
          arquivo_path: string | null
          campanha_id: string
          link: string | null
          mime: string | null
          nome_arquivo: string | null
          ordem: number
          origem: string | null
          texto: string | null
          tipo: string
          variante: number
        }
        ComputedFields: never
        Insert: {
          arquivo_path?: string | null
          campanha_id: string
          link?: string | null
          mime?: string | null
          nome_arquivo?: string | null
          ordem: number
          origem?: string | null
          texto?: string | null
          tipo: string
          variante: number
        }
        Update: {
          arquivo_path?: string | null
          campanha_id?: string
          link?: string | null
          mime?: string | null
          nome_arquivo?: string | null
          ordem?: number
          origem?: string | null
          texto?: string | null
          tipo?: string
          variante?: number
        }
        Relationships: [
          {
            foreignKeyName: "prospeccao_partes_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "prospeccao_campanhas"
            referencedColumns: ["id"]
          },
        ]
      }
      prospeccao_variantes: {
        Row: {
          campanha_id: string
          ordem: number
          texto: string
        }
        ComputedFields: never
        Insert: {
          campanha_id: string
          ordem: number
          texto: string
        }
        Update: {
          campanha_id?: string
          ordem?: number
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "prospeccao_variantes_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "prospeccao_campanhas"
            referencedColumns: ["id"]
          },
        ]
      }
      quick_replies: {
        Row: {
          body: string
          client_id: string
          created_at: string
          id: number
          title: string
        }
        ComputedFields: never
        Insert: {
          body: string
          client_id: string
          created_at?: string
          id?: never
          title: string
        }
        Update: {
          body?: string
          client_id?: string
          created_at?: string
          id?: never
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "quick_replies_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      signup_attempts: {
        Row: {
          created_at: string
          email: string | null
          id: number
          ip: string
          ok: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: never
          ip: string
          ok?: boolean
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: never
          ip?: string
          ok?: boolean
        }
        Relationships: []
      }
      tags: {
        Row: {
          client_id: string
          color: string
          created_at: string
          id: number
          name: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          color?: string
          created_at?: string
          id?: never
          name: string
        }
        Update: {
          client_id?: string
          color?: string
          created_at?: string
          id?: never
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "tags_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      user_clients: {
        Row: {
          client_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          role?: string
          user_id: string
        }
        Update: {
          client_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_clients_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_apagar_cliente: {
        Args: {
          p_client: string
          p_mantidas?: string[]
          p_nome: string
          p_quem: string
          p_tabelas: string[]
          p_usuarios?: number
        }
        Returns: string
      }
      admin_arquivos_do_cliente: {
        Args: { p_client: string; p_limite?: number }
        Returns: {
          bucket: string
          nome: string
        }[]
      }
      admin_cliente_contatos: {
        Args: { p_client: string; p_desde?: string; p_fora?: string[] }
        Returns: {
          ativos: number
          total: number
        }[]
      }
      admin_cliente_picos: {
        Args: { p_ate: string[]; p_client: string; p_de: string[] }
        Returns: Json
      }
      admin_cliente_solucoes: {
        Args: {
          p_ate?: string[]
          p_client: string
          p_de?: string[]
          p_fora?: string[]
        }
        Returns: {
          aberto: boolean
          janela: number
          n: number
          solucao: string
        }[]
      }
      admin_cliente_uso: {
        Args: {
          p_ate: string
          p_client: string
          p_cubo_de: string
          p_de: string
        }
        Returns: Json
      }
      admin_cliente_uso_horas: {
        Args: { p_ate: string; p_client: string; p_de: string }
        Returns: Json
      }
      admin_cliente_uso_meses: {
        Args: { p_ate: string; p_client: string; p_de: string }
        Returns: Json
      }
      admin_empresas_pagina: {
        Args: {
          p_busca?: string
          p_cursor_id?: string
          p_cursor_nome?: string
          p_id?: string
          p_limite?: number
          p_mes: string
          p_pular?: number
          p_situacao?: string
        }
        Returns: {
          agent_enabled: boolean
          agent_published_at: string
          avisos_falhando_desde: string
          billing_plan: string
          bloqueado_em: string
          created_at: string
          desativada_em: string
          grace_until: string
          ia_limite_tokens: number
          id: string
          name: string
          subscription_status: string
          tem_instancia: boolean
          tokens_cache: number
          tokens_entrada: number
          tokens_saida: number
          trial_ends_at: string
          ultima_atividade: string
          vitalicio_desde: string
        }[]
      }
      admin_empresas_total: {
        Args: { p_busca?: string; p_situacao?: string }
        Returns: number
      }
      admin_exportar_lote: {
        Args: {
          p_client: string
          p_depois?: Json
          p_limite?: number
          p_nulos?: boolean
          p_ordem?: string[]
          p_tabela: string
        }
        Returns: {
          chave: Json
          linha: Json
        }[]
      }
      admin_lembretes_com_falha: {
        Args: { p_clients: string[] }
        Returns: {
          client_id: string
          falhas: number
          mais_antiga: string
        }[]
      }
      admin_mudar_conta: {
        Args: {
          p_acao: string
          p_client: string
          p_dias?: number
          p_plano?: string
          p_quem: string
        }
        Returns: string
      }
      admin_mudar_limite_ia: {
        Args: {
          p_client: string
          p_limiar_aviso: number
          p_limiar_parado: number
          p_limite: number
          p_mes: string
          p_quem: string
        }
        Returns: {
          antes: number
          depois: number
        }[]
      }
      admin_pedidos_abertos: {
        Args: { p_clients: string[] }
        Returns: {
          abertos: number
          client_id: string
          mais_antigo: string
        }[]
      }
      admin_pedidos_do_cliente: {
        Args: {
          p_client: string
          p_cursor_em?: string
          p_cursor_id?: number
          p_fora?: string[]
          p_limite?: number
        }
        Returns: {
          display_name: string
          id: number
          motivo: string
          nomewpp: string
          opened_at: string
          phone: string
          summary: string
        }[]
      }
      admin_pedidos_por_motivo: {
        Args: { p_client: string; p_fora?: string[] }
        Returns: {
          abertos: number
          mais_antigo: string
          motivo: string
        }[]
      }
      admin_registrar_exportacao: {
        Args: { p_client: string; p_quem: string }
        Returns: boolean
      }
      admin_tabelas_fora_da_purga: {
        Args: { p_tabelas: string[] }
        Returns: string[]
      }
      admin_usuarios_so_do_cliente: {
        Args: { p_client: string }
        Returns: {
          user_id: string
        }[]
      }
      agenda_etapa_do_funil: {
        Args: { p_ativa: boolean; p_client: string }
        Returns: undefined
      }
      apagar_contato: {
        Args: {
          p_client_id: string
          p_lista: string[]
          p_mantidas?: string[]
          p_phone: string
        }
        Returns: Json
      }
      apagar_contato_e_financeiro: {
        Args: {
          p_client_id: string
          p_lista: string[]
          p_mantidas?: string[]
          p_phone: string
        }
        Returns: Json
      }
      campanhas_da_conversa: {
        Args: { p_fones: string[] }
        Returns: {
          campanha_id: string
          enviado_em: string
          texto: string
        }[]
      }
      chat_resumo_conversa: {
        Args: { p_phone: string }
        Returns: {
          primeira: string
          total: number
        }[]
      }
      clientes_contagens: {
        Args: {
          p_client: string
          p_fora?: string[]
          p_frio_antes?: string
          p_hoje?: string
        }
        Returns: {
          aberto: number
          atrasado: number
          conversa: number
          frio: number
          incompleto: number
          nunca: number
          todos: number
        }[]
      }
      clientes_pagina: {
        Args: {
          p_busca?: string
          p_client: string
          p_cursor_em?: string
          p_cursor_id?: number
          p_filtro?: string
          p_fora?: string[]
          p_frio_antes?: string
          p_hoje?: string
          p_limite?: number
          p_pular?: number
        }
        Returns: {
          assigned_user_id: string
          atendimento_ia: string
          birth_date: string
          conversa_id: number
          created_at: string
          custom_fields: Json
          display_name: string
          email: string
          foto_path: string
          id: number
          k: string
          last_message_at: string
          nomewpp: string
          tags: Json
          telefone: string
        }[]
      }
      clientes_total: {
        Args: {
          p_busca?: string
          p_client: string
          p_filtro?: string
          p_fora?: string[]
          p_frio_antes?: string
          p_hoje?: string
        }
        Returns: number
      }
      definir_acesso_por_agente: {
        Args: {
          p_agentes: string[]
          p_client: string
          p_item: string
          p_tipo: string
          p_todos: boolean
        }
        Returns: string
      }
      falhas_do_dia: {
        Args: { p_desde: string }
        Returns: {
          empresa: string
          etapa: string
          n: number
        }[]
      }
      financeiro_abertos: {
        Args: { p_client_id: string; p_phones: string[] }
        Returns: {
          atrasado: number
          pago: number
          phone: string
          saldo: number
        }[]
      }
      financeiro_anexar_comprovante: {
        Args: {
          p_chave: string
          p_client_id: string
          p_pagamento_id: number
          p_path: string
          p_pode_trocar?: boolean
          p_por: string
          p_por_nome: string
        }
        Returns: Json
      }
      financeiro_busca: {
        Args: { p_nome: string; p_referencia: string }
        Returns: string
      }
      financeiro_cancelar_cobranca: {
        Args: {
          p_chave: string
          p_client_id: string
          p_cobranca_id: number
          p_motivo: string
          p_por: string
          p_por_nome: string
        }
        Returns: Json
      }
      financeiro_cancelar_despesa: {
        Args: {
          p_chave: string
          p_client_id: string
          p_id: number
          p_por: string
          p_por_nome: string
        }
        Returns: Json
      }
      financeiro_cobranca_para_escrita: {
        Args: { p_client_id: string; p_cobranca_id: number }
        Returns: {
          agendamento_id: number | null
          anonimizada_em: string | null
          cancelada_em: string | null
          cancelada_por: string | null
          chave: string
          client_id: string
          contato_nome: string | null
          created_at: string
          criado_por: string | null
          desconto: number
          desconto_motivo: string | null
          descricao: string
          exito_base: number | null
          exito_percentual: number | null
          exito_situacao: string | null
          id: number
          motivo_cancelamento: string | null
          phone: string | null
          referencia: string | null
          substituida_por: number | null
          valor_bruto: number
        }
        SetofOptions: {
          from: "*"
          to: "financeiro_cobrancas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      financeiro_cobrancas_do_contato: {
        Args: {
          p_client_id: string
          p_cursor_id?: number
          p_id?: number
          p_limite?: number
          p_phone?: string
        }
        Returns: {
          anonimizada_em: string
          atendimentos: Json
          atrasado: number
          cancelada_em: string
          contato_nome: string
          created_at: string
          desconto: number
          desconto_motivo: string
          descricao: string
          exito_percentual: number
          exito_situacao: string
          id: number
          itens: Json
          motivo_cancelamento: string
          pago: number
          parcelas: Json
          phone: string
          referencia: string
          saldo: number
          substituida_por: number
          total: number
          valor_bruto: number
        }[]
      }
      financeiro_contato_aberto: {
        Args: { p_client_id: string; p_phone: string }
        Returns: Json
      }
      financeiro_contato_resumo: {
        Args: { p_client_id: string; p_phone: string }
        Returns: {
          atrasado: number
          pago: number
          saldo: number
          total: number
        }[]
      }
      financeiro_corrigir_cobranca: {
        Args: {
          p_chave: string
          p_client_id: string
          p_cobranca_id: number
          p_desconto?: number
          p_desconto_motivo?: string
          p_exito_percentual?: number
          p_itens: Json
          p_parcelas?: Json
          p_por: string
          p_por_nome: string
          p_referencia?: string
        }
        Returns: Json
      }
      financeiro_criar_cobranca: {
        Args: {
          p_agendamento_id?: number
          p_chave: string
          p_client_id: string
          p_contato_nome: string
          p_desconto?: number
          p_desconto_motivo?: string
          p_exito_percentual?: number
          p_itens: Json
          p_pagamento?: Json
          p_parcelas?: Json
          p_phone: string
          p_por: string
          p_por_nome: string
          p_referencia?: string
        }
        Returns: Json
      }
      financeiro_definir_exito: {
        Args: {
          p_base?: number
          p_chave: string
          p_client_id: string
          p_cobranca_id: number
          p_por: string
          p_por_nome: string
          p_vencimento?: string
        }
        Returns: Json
      }
      financeiro_descontar: {
        Args: {
          p_chave: string
          p_client_id: string
          p_cobranca_id: number
          p_motivo: string
          p_por: string
          p_por_nome: string
          p_valor: number
        }
        Returns: Json
      }
      financeiro_despesas_pagina: {
        Args: {
          p_ate?: string
          p_client_id: string
          p_de?: string
          p_limite?: number
          p_pular?: number
          p_situacao?: string
        }
        Returns: {
          descricao: string
          id: number
          pago_em: string
          valor: number
          vencimento: string
        }[]
      }
      financeiro_devedores: {
        Args: { p_atrasados: boolean; p_client_id: string }
        Returns: string[]
      }
      financeiro_dia_sp: { Args: { p_instante: string }; Returns: string }
      financeiro_estornar: {
        Args: {
          p_chave: string
          p_client_id: string
          p_cobranca_id: number
          p_motivo: string
          p_por: string
          p_por_nome: string
          p_recebimento_id: string
        }
        Returns: Json
      }
      financeiro_evento: {
        Args: {
          p_acao: string
          p_chave: string
          p_client_id: string
          p_detalhe: Json
          p_entidade: string
          p_entidade_id: number
          p_por: string
          p_por_nome: string
        }
        Returns: undefined
      }
      financeiro_exigir_outro_servico: {
        Args: { p_agenda_config: Json; p_client_id: string; p_id: number }
        Returns: undefined
      }
      financeiro_exigir_viva: {
        Args: { p_anonimizada: string; p_cancelada: string }
        Returns: undefined
      }
      financeiro_falta_lancar: {
        Args: {
          p_busca?: string
          p_client_id: string
          p_fora?: string[]
          p_limite?: number
          p_pular?: number
        }
        Returns: {
          display_name: string
          fim: string
          id: number
          inicio: string
          nome: string
          nomewpp: string
          phone: string
          preco: number
          servico_id: number
          servico_nome: string
        }[]
      }
      financeiro_falta_lancar_total: {
        Args: {
          p_busca?: string
          p_client_id: string
          p_fora?: string[]
          p_limite?: number
        }
        Returns: number
      }
      financeiro_fones_do_contato: {
        Args: { p_client_id: string; p_phone: string }
        Returns: string[]
      }
      financeiro_formas_da_empresa: {
        Args: { p_client_id: string }
        Returns: Json
      }
      financeiro_grafias: { Args: { p_phone: string }; Returns: string[] }
      financeiro_hoje: { Args: Record<PropertyKey, never>; Returns: string }
      financeiro_inserir_parcela: {
        Args: {
          p_busca: string
          p_client_id: string
          p_cobranca_id: number
          p_numero: number
          p_tipo: string
          p_valor: number
          p_vencimento: string
        }
        Returns: number
      }
      financeiro_linha_do_tempo: {
        Args: {
          p_client_id: string
          p_cursor_em?: string
          p_cursor_id?: number
          p_cursor_tipo?: string
          p_limite?: number
          p_phone: string
        }
        Returns: {
          agendamento_id: number
          atrasado: number
          cancelada_em: string
          cobranca_id: number
          confirmado_em: string
          desconto: number
          em: string
          exito_percentual: number
          exito_situacao: string
          fim: string
          id: number
          incluso_cobranca_id: number
          incluso_descricao: string
          origem: string
          pago: number
          preco: number
          resposta: string
          saldo: number
          servico: string
          status: string
          tipo: string
          total: number
          ultimo_pagamento: string
          valor_bruto: number
        }[]
      }
      financeiro_nome_do_contato: {
        Args: { p_display_name: string; p_nomewpp: string }
        Returns: string
      }
      financeiro_pagamentos_do_contato: {
        Args: {
          p_client_id: string
          p_cobranca_id?: number
          p_cursor_data?: string
          p_cursor_id?: number
          p_limite?: number
          p_phone?: string
        }
        Returns: {
          cobranca_id: number
          com_exito: boolean
          comprovante_pagamento_id: number
          descricao: string
          estornado_em: string
          forma: string
          forma_id: number
          forma_nome: string
          id: number
          motivo_estorno: string
          observacao: string
          ordem_total: number
          ordens: number[]
          pago_em: string
          recebimento_id: string
          tem_comprovante: boolean
          valor: number
          vezes: number
        }[]
      }
      financeiro_pagar_despesa: {
        Args: {
          p_chave: string
          p_client_id: string
          p_desfazer?: boolean
          p_id: number
          p_pago_em?: string
          p_por: string
          p_por_nome: string
        }
        Returns: Json
      }
      financeiro_parcelas_pagina: {
        Args: {
          p_ate?: string
          p_busca?: string
          p_client_id: string
          p_de?: string
          p_filtro?: string
          p_fora?: string[]
          p_limite?: number
          p_pular?: number
        }
        Returns: {
          cobranca_id: number
          contato_nome: string
          descricao: string
          id: number
          numero: number
          ordem: number
          ordem_total: number
          pago: number
          phone: string
          referencia: string
          saldo: number
          tipo: string
          total: number
          valor: number
          vencimento: string
        }[]
      }
      financeiro_partes_do_recebimento: {
        Args: {
          p_client_id: string
          p_cobranca_id: number
          p_recebimento_id: string
        }
        Returns: {
          com_exito: boolean
          ordem_total: number
          ordens: number[]
        }[]
      }
      financeiro_preco_do_horario: {
        Args: {
          p_client_id: string
          p_servico_id: number
          p_servico_nome: string
        }
        Returns: number
      }
      financeiro_previstos: {
        Args: {
          p_busca?: string
          p_client_id: string
          p_fora?: string[]
          p_limite?: number
          p_pular?: number
        }
        Returns: {
          display_name: string
          fim: string
          id: number
          inicio: string
          nome: string
          nomewpp: string
          phone: string
          preco: number
          servico_id: number
          servico_nome: string
        }[]
      }
      financeiro_previstos_total: {
        Args: { p_busca?: string; p_client_id: string; p_fora?: string[] }
        Returns: {
          quantidade: number
          sem_valor: number
          soma: number
        }[]
      }
      financeiro_receber: {
        Args: {
          p_chave: string
          p_client_id: string
          p_cobranca_id: number
          p_forma?: string
          p_forma_id?: number
          p_observacao?: string
          p_pago_em?: string
          p_parcela_id?: number
          p_por: string
          p_por_nome: string
          p_valor: number
          p_vezes?: number
        }
        Returns: Json
      }
      financeiro_recebidos_pagina: {
        Args: {
          p_ate: string
          p_busca?: string
          p_client_id: string
          p_de: string
          p_fora?: string[]
          p_limite?: number
          p_pular?: number
        }
        Returns: {
          cobranca_id: number
          com_exito: boolean
          comprovante_pagamento_id: number
          contato_nome: string
          descricao: string
          forma: string
          forma_id: number
          forma_nome: string
          id: number
          observacao: string
          ordem_total: number
          ordens: number[]
          pago_em: string
          phone: string
          recebimento_id: string
          referencia: string
          tem_comprovante: boolean
          valor: number
          vezes: number
        }[]
      }
      financeiro_remover_servico: {
        Args: {
          p_chave: string
          p_client_id: string
          p_id: number
          p_por: string
          p_por_nome: string
        }
        Returns: Json
      }
      financeiro_renegociar: {
        Args: {
          p_chave: string
          p_client_id: string
          p_cobranca_id: number
          p_parcelas: Json
          p_por: string
          p_por_nome: string
        }
        Returns: Json
      }
      financeiro_repetido: {
        Args: {
          p_acao: string
          p_chave: string
          p_client_id: string
          p_entidade_id: number
          p_pedido: Json
        }
        Returns: Json
      }
      financeiro_resolver_horario: {
        Args: {
          p_agendamento_id: number
          p_chave: string
          p_client_id: string
          p_cobranca_id?: number
          p_por: string
          p_por_nome: string
          p_situacao?: string
        }
        Returns: Json
      }
      financeiro_resumo: {
        Args: {
          p_antes_ate: string
          p_antes_de: string
          p_ate: string
          p_client_id: string
          p_de: string
          p_grafico_ate: string
          p_grafico_de: string
        }
        Returns: {
          a_receber: number
          atrasado: number
          contas_a_pagar: number
          contas_atrasadas: number
          contas_pagas: number
          entrou: number
          entrou_antes: number
          formas: Json
          grafico: Json
        }[]
      }
      financeiro_salvar_despesa: {
        Args: {
          p_chave: string
          p_client_id: string
          p_descricao: string
          p_id?: number
          p_por: string
          p_por_nome: string
          p_valor: number
          p_vencimento: string
        }
        Returns: Json
      }
      financeiro_salvar_forma: {
        Args: {
          p_ativa?: boolean
          p_chave: string
          p_client_id: string
          p_id: number
          p_nome: string
          p_por: string
          p_por_nome: string
        }
        Returns: Json
      }
      financeiro_salvar_formas: {
        Args: {
          p_chave: string
          p_client_id: string
          p_formas: string[]
          p_por: string
          p_por_nome: string
          p_vezes_maximo: number
        }
        Returns: Json
      }
      financeiro_salvar_servico: {
        Args: {
          p_chave: string
          p_client_id: string
          p_combinar_antes?: string
          p_descricao?: string
          p_duracao_min?: number
          p_id: number
          p_inclui?: string
          p_na_agenda?: boolean
          p_nome: string
          p_por: string
          p_por_nome: string
          p_preco?: number
        }
        Returns: Json
      }
      financeiro_servicos_busca: {
        Args: { p_busca?: string; p_client_id: string; p_limite?: number }
        Returns: {
          nome: string
          preco: number
        }[]
      }
      financeiro_servicos_pagina: {
        Args: {
          p_busca?: string
          p_client_id: string
          p_limite?: number
          p_pular?: number
        }
        Returns: {
          combinar_antes: string
          descricao: string
          duracao_min: number
          id: number
          inclui: string
          na_agenda: boolean
          nome: string
          preco: number
        }[]
      }
      financeiro_total: {
        Args: {
          p_ate?: string
          p_busca?: string
          p_client_id: string
          p_de?: string
          p_fora?: string[]
          p_lista: string
        }
        Returns: number
      }
      financeiro_travar_contato: {
        Args: { p_client_id: string; p_phone: string }
        Returns: undefined
      }
      financeiro_travar_empresa: {
        Args: { p_client_id: string }
        Returns: Json
      }
      inbox_contagens: {
        Args: {
          p_client: string
          p_eu?: string
          p_fora?: string[]
          p_inicio?: string
        }
        Returns: {
          esperando: number
          existe_alguma: boolean
          grupo_ia: number
          grupo_time: number
          sem_resposta: number
          suas: number
          todas: number
        }[]
      }
      inbox_pagina: {
        Args: {
          p_busca?: string
          p_client: string
          p_cursor_em?: string
          p_cursor_grupo?: number
          p_cursor_id?: number
          p_eu?: string
          p_filtro?: string
          p_fora?: string[]
          p_inicio?: string
          p_limite?: number
          p_telefone?: string
        }
        Returns: {
          assigned_user_id: string
          atendimento_ia: string
          display_name: string
          foto_path: string
          grupo: number
          handoff_at: string
          id: number
          last_message_at: string
          last_message_from: string
          last_message_preview: string
          nomewpp: string
          phone: string
          resumo: string
          stage: string
          trecho: string
          unread_count: number
        }[]
      }
      liberar_aviso_consumo: {
        Args: { p_client: string; p_mes: string; p_nivel: string }
        Returns: undefined
      }
      limpar_marcas_consumo_ia: {
        Args: {
          p_client: string
          p_limiar_aviso: number
          p_limiar_parado: number
          p_mes: string
        }
        Returns: number
      }
      match_knowledge_chunks: {
        Args: {
          p_client_id: string
          p_match_count?: number
          p_query_embedding: string
        }
        Returns: {
          content: string
          document_id: string
          id: number
          similarity: number
        }[]
      }
      match_knowledge_chunks_do_agente: {
        Args: {
          p_agente_id?: string
          p_client_id: string
          p_match_count?: number
          p_query_embedding: string
        }
        Returns: {
          content: string
          document_id: string
          id: number
          similarity: number
        }[]
      }
      nucleo_abrir_pedido_de_falha: {
        Args: { p_client_id: string; p_phone: string; p_resumo: string }
        Returns: number
      }
      nucleo_acao_feita: {
        Args: { p_chave: string; p_client_id: string }
        Returns: Json
      }
      nucleo_adiar: {
        Args: {
          p_ate: string
          p_client_id: string
          p_eventos: number[]
          p_phone: string
          p_token: string
        }
        Returns: undefined
      }
      nucleo_admin_consolidacoes: {
        Args: {
          p_antes_em?: string
          p_antes_id?: number
          p_client_id: string
          p_phone: string
        }
        Returns: {
          criado_em: string
          custo_usd: number
          erro: string
          estado: string
          id: number
          modo: string
          ms: number
          phone: string
          tentativas: number
          tokens_cache: number
          tokens_entrada: number
          tokens_saida: number
        }[]
      }
      nucleo_admin_execucoes: {
        Args: {
          p_antes_id?: string
          p_antes_inicio?: string
          p_client_id: string
          p_conversa_de?: string
        }
        Returns: {
          atual: Json
          copia_lida: Json
          custo_usd: number
          envios: Json
          fim: string
          id: string
          inicio: string
          modo: string
          motivo: string
          motor_versao: string
          passos: Json
          phone: string
          resultado: string
          tokens_cache: number
          tokens_entrada: number
          tokens_saida: number
        }[]
      }
      nucleo_anotar_acao: {
        Args: {
          p_alvo: string
          p_chave: string
          p_client_id: string
          p_estado: string
          p_phone: string
          p_resultado: Json
          p_rodada_id: string
          p_tipo: string
        }
        Returns: Json
      }
      nucleo_apagar_memoria: {
        Args: { p_client_id: string; p_id: number; p_phone: string }
        Returns: Json
      }
      nucleo_apagar_memorias: {
        Args: { p_client_id: string; p_phone: string }
        Returns: number
      }
      nucleo_apagar_memorias_de_saude: {
        Args: { p_client_id: string }
        Returns: number
      }
      nucleo_buscar_conversa_antiga: {
        Args: {
          p_antes_de: number
          p_client_id: string
          p_limite?: number
          p_phone: string
          p_texto: string
        }
        Returns: {
          bot_message: string
          created_at: string
          id: number
          message_type: string
          phone: string
          user_message: string
        }[]
      }
      nucleo_cancelar: {
        Args: {
          p_agendamento_id: number
          p_chave: string
          p_client_id: string
          p_phone: string
          p_rodada_id: string
        }
        Returns: Json
      }
      nucleo_chamar_pessoa: {
        Args: {
          p_agente_id?: string
          p_atualizar_id?: number
          p_aviso?: string
          p_chave: string
          p_client_id: string
          p_inicio?: string
          p_motivo?: string
          p_origem: string
          p_phone: string
          p_resumo: string
          p_rodada_id: string
          p_servico_id?: number
        }
        Returns: Json
      }
      nucleo_conferir_parte: { Args: { p_parte_id: number }; Returns: string }
      nucleo_confirmar_presenca: {
        Args: {
          p_agendamento_id: number
          p_chave: string
          p_client_id: string
          p_phone: string
          p_rodada_id: string
        }
        Returns: Json
      }
      nucleo_confirmar_segurado: {
        Args: {
          p_chave: string
          p_client_id: string
          p_handoff_id: number
          p_rodada_id: string
        }
        Returns: Json
      }
      nucleo_conhecimento_buscar: {
        Args: {
          p_agente_id?: string
          p_client_id: string
          p_embedding?: string
          p_pergunta: string
          p_quantos?: number
        }
        Returns: {
          documento_id: string
          pos_palavra: number
          pos_sentido: number
          similaridade: number
          titulo: string
          trecho: string
        }[]
      }
      nucleo_conhecimento_inteiro: {
        Args: { p_agente_id: string; p_client_id: string; p_limite: number }
        Returns: Json
      }
      nucleo_consolidacoes_devidas: {
        Args: { p_limite?: number }
        Returns: {
          client_id: string
          consolidada_ate: number
          novas: number
          phone: string
        }[]
      }
      nucleo_consolidar_falhou: {
        Args: {
          p_ate?: number
          p_client_id: string
          p_custo_usd?: number
          p_de?: number
          p_erro?: string
          p_modo: string
          p_ms?: number
          p_phone: string
          p_tentativas?: number
          p_tokens_cache?: number
          p_tokens_entrada?: number
          p_tokens_saida?: number
        }
        Returns: Json
      }
      nucleo_consolidar_gravar: {
        Args: {
          p_ate: number
          p_client_id: string
          p_custo_usd?: number
          p_de: number
          p_memorias?: Json
          p_modo: string
          p_ms?: number
          p_pendencias?: Json
          p_phone: string
          p_resolver?: number[]
          p_resumo_ate?: number
          p_resumo_texto?: string
          p_teto?: boolean
          p_tokens_cache?: number
          p_tokens_entrada?: number
          p_tokens_saida?: number
        }
        Returns: Json
      }
      nucleo_consolidar_ler: {
        Args: { p_client_id: string; p_phone: string }
        Returns: Json
      }
      nucleo_consolidar_pulou: {
        Args: {
          p_ate: number
          p_client_id: string
          p_de: number
          p_modo: string
          p_phone: string
        }
        Returns: Json
      }
      nucleo_contexto_da_memoria: {
        Args: { p_client_id: string; p_embedding?: string; p_phone: string }
        Returns: Json
      }
      nucleo_documentos_do_agente: {
        Args: { p_agente_id: string; p_client_id: string }
        Returns: string[]
      }
      nucleo_empresa: {
        Args: { p_client_id?: string; p_instancia?: string }
        Returns: Json
      }
      nucleo_empresas_reais: {
        Args: Record<PropertyKey, never>
        Returns: {
          avisos: string
          id: string
          instancia: string
          real_desde: string
        }[]
      }
      nucleo_empurrar: {
        Args: { p_client_id: string; p_na_hora: boolean; p_phone: string }
        Returns: string
      }
      nucleo_encerrar_execucao: {
        Args: {
          p_agente_id?: string
          p_copia?: Json
          p_custo_usd?: number
          p_execucao_id: string
          p_motivo?: string
          p_resultado: string
          p_tokens_cache?: number
          p_tokens_entrada?: number
          p_tokens_saida?: number
        }
        Returns: undefined
      }
      nucleo_falhas_de_midia: {
        Args: { p_client_id: string; p_phone: string; p_rodada_id: string }
        Returns: number
      }
      nucleo_fechar_rodada: {
        Args: {
          p_agente_extra?: boolean
          p_client_id: string
          p_eventos: number[]
          p_execucao_id: string
          p_partes?: Json
          p_phone: string
          p_token: string
          p_versao_lida: number
        }
        Returns: string
      }
      nucleo_gravar_leitura: {
        Args: {
          p_client_id: string
          p_evento_id: number
          p_sem_midia: boolean
          p_texto: string
        }
        Returns: undefined
      }
      nucleo_horario_segurado: {
        Args: { p_client_id: string; p_handoff_id: number }
        Returns: string
      }
      nucleo_iniciar_execucao: {
        Args: {
          p_client_id: string
          p_modo: string
          p_motor: string
          p_phone: string
          p_rodada_id: string
        }
        Returns: string
      }
      nucleo_inserir_horario: {
        Args: {
          p_client_id: string
          p_inicio: string
          p_phone: string
          p_remarcado_de: number
          p_resumo: string
          p_servico_id: number
          p_status: string
        }
        Returns: Json
      }
      nucleo_ler_rodada: {
        Args: { p_client_id: string; p_phone: string; p_rodada_id: string }
        Returns: Json
      }
      nucleo_liberar_alerta: { Args: { p_tipo: string }; Returns: undefined }
      nucleo_liberar_segurado: {
        Args: { p_client_id: string; p_handoff_id: number }
        Returns: Json
      }
      nucleo_limpar_avisos_falhando: {
        Args: { p_client_id: string }
        Returns: undefined
      }
      nucleo_lista_devida: { Args: { p_client_id: string }; Returns: boolean }
      nucleo_lista_do_dia: { Args: { p_client_id: string }; Returns: Json }
      nucleo_lista_registrar: {
        Args: {
          p_client_id: string
          p_dia: string
          p_motor: string
          p_texto: string
        }
        Returns: boolean
      }
      nucleo_listas_devidas: {
        Args: Record<PropertyKey, never>
        Returns: {
          client_id: string
        }[]
      }
      nucleo_marcar: {
        Args: {
          p_chave: string
          p_client_id: string
          p_inicio: string
          p_phone: string
          p_proposta_id?: number
          p_resumo?: string
          p_rodada_id: string
          p_servico_id: number
        }
        Returns: Json
      }
      nucleo_marcar_avisos_falhando: {
        Args: { p_client_id: string }
        Returns: undefined
      }
      nucleo_marcar_parte: {
        Args: {
          p_erro?: string
          p_parte_id: number
          p_resultado: string
          p_whatsapp_id?: string
        }
        Returns: {
          desistiu: boolean
          estado: string
        }[]
      }
      nucleo_medir_alertas: { Args: Record<PropertyKey, never>; Returns: Json }
      nucleo_memorias_contar: {
        Args: { p_client_id: string; p_phone: string }
        Returns: number
      }
      nucleo_mensagem_do_time: {
        Args: {
          p_chave: string
          p_client_id: string
          p_media_path?: string
          p_phone: string
          p_texto: string
          p_tipo_da_mensagem: string
          p_whatsapp_id?: string
        }
        Returns: string
      }
      nucleo_observado: {
        Args: { p_chave: string; p_client_id: string; p_phone: string }
        Returns: undefined
      }
      nucleo_orientacao: {
        Args: {
          p_client_id: string
          p_handoff_id: number
          p_instrucao: string
          p_user_id: string
        }
        Returns: string
      }
      nucleo_orientacao_fim: {
        Args: { p_client_id: string; p_erro?: string; p_handoff_id: number }
        Returns: undefined
      }
      nucleo_parou_de_puxar: {
        Args: { p_client_id: string; p_phone: string }
        Returns: undefined
      }
      nucleo_passo: {
        Args: {
          p_erro?: string
          p_execucao_id: string
          p_ms?: number
          p_resumo: Json
          p_tipo: string
        }
        Returns: undefined
      }
      nucleo_pedido_avisado: {
        Args: { p_client_id: string; p_handoff_id: number }
        Returns: undefined
      }
      nucleo_pegar_conversa: {
        Args: { p_max_por_empresa?: number; p_trava_segundos?: number }
        Returns: {
          client_id: string
          phone: string
          reinicios: number
          rodada_id: string
          trava_token: string
          versao: number
        }[]
      }
      nucleo_pegar_desconhecida: {
        Args: Record<PropertyKey, never>
        Returns: {
          agente_extra: boolean
          chat_message_id: number | null
          client_id: string
          conferida_em: string | null
          conteudo: string
          criado_em: string
          destino: string
          entregue_em: string | null
          enviando_em: string | null
          erro: string | null
          estado: string
          execucao_id: string
          falhou_em: string | null
          handoff_id: number | null
          id: number
          midia: Json | null
          parte: number
          phone: string
          proxima_em: string
          reinicios: number
          rodada_id: string
          sem_digitar: boolean
          tentativas: number
          tipo: string
          valores: Json | null
          versao_lida: number
          whatsapp_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "nucleo_saida"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      nucleo_pegar_parte: {
        Args: { p_abandono_segundos?: number }
        Returns: {
          agente_extra: boolean
          chat_message_id: number | null
          client_id: string
          conferida_em: string | null
          conteudo: string
          criado_em: string
          destino: string
          entregue_em: string | null
          enviando_em: string | null
          erro: string | null
          estado: string
          execucao_id: string
          falhou_em: string | null
          handoff_id: number | null
          id: number
          midia: Json | null
          parte: number
          phone: string
          proxima_em: string
          reinicios: number
          rodada_id: string
          sem_digitar: boolean
          tentativas: number
          tipo: string
          valores: Json | null
          versao_lida: number
          whatsapp_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "nucleo_saida"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      nucleo_proposta_abrir: {
        Args: {
          p_client_id: string
          p_opcoes: Json
          p_phone: string
          p_versao: number
        }
        Returns: Json
      }
      nucleo_proposta_acrescentar: {
        Args: {
          p_client_id: string
          p_opcoes: Json
          p_phone: string
          p_versao: number
        }
        Returns: Json
      }
      nucleo_proposta_consumir: {
        Args: { p_client_id: string; p_proposta_id: number }
        Returns: boolean
      }
      nucleo_proposta_ler: {
        Args: { p_client_id: string; p_phone: string }
        Returns: Json
      }
      nucleo_proposta_vencer: { Args: { p_client_id: string }; Returns: number }
      nucleo_proxima_em: {
        Args: { p_client_id: string; p_phone: string }
        Returns: string
      }
      nucleo_receber: {
        Args: {
          p_abre_turno: boolean
          p_chat_message_id?: number
          p_chave: string
          p_client_id: string
          p_dados: Json
          p_media_path?: string
          p_modo: string
          p_nome?: string
          p_phone: string
          p_texto?: string
          p_tipo_da_mensagem?: string
          p_whatsapp_id?: string
        }
        Returns: {
          chat_message_id: number
          evento_id: number
          novo: boolean
          pronta_em: string
        }[]
      }
      nucleo_registrar_acao: {
        Args: {
          p_chave: string
          p_client_id: string
          p_phone: string
          p_resultado: Json
          p_rodada_id: string
          p_tipo: string
        }
        Returns: boolean
      }
      nucleo_registrar_falha: {
        Args: {
          p_client_id: string
          p_desistir: boolean
          p_erro: string
          p_espera_ms: number
          p_eventos: number[]
          p_phone: string
          p_token: string
        }
        Returns: boolean
      }
      nucleo_reivindicar_alerta: { Args: { p_tipo: string }; Returns: boolean }
      nucleo_relogio: { Args: Record<PropertyKey, never>; Returns: number }
      nucleo_remarcar: {
        Args: {
          p_agendamento_id: number
          p_chave: string
          p_client_id: string
          p_inicio: string
          p_phone: string
          p_proposta_id?: number
          p_rodada_id: string
        }
        Returns: Json
      }
      nucleo_renovar_trava: {
        Args: {
          p_client_id: string
          p_phone: string
          p_token: string
          p_trava_segundos?: number
        }
        Returns: boolean
      }
      nucleo_respostas_na_hora: {
        Args: { p_client_id: string; p_phone: string }
        Returns: number
      }
      nucleo_soltar: {
        Args: {
          p_client_id: string
          p_em_ms?: number
          p_phone: string
          p_token: string
        }
        Returns: boolean
      }
      nucleo_tem_trabalho: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      nucleo_valores_aceitos: {
        Args: { p_client_id: string; p_phone: string }
        Returns: Json
      }
      painel_janelas: {
        Args: {
          p_agora: string
          p_ate: string[]
          p_client: string
          p_de: string[]
          p_fora: string[]
          p_rapida_ms?: number
        }
        Returns: {
          agendar: number
          conversas: number
          dif_hi: number
          dif_lo: number
          dif_n: number
          dif_rapidas: number
          dif_soma: number
          janela: number
          leads: number
          pausar: number
          pessoas_novas: number
          primeira_em: number
          recebidas: number
          respostas_ia: number
          sem_humano: number
        }[]
      }
      painel_linhas: {
        Args: { p_client: string; p_limite?: number }
        Returns: {
          created_at: string
          message_type: string
          phone: string
          tem_bot: boolean
          tem_user: boolean
        }[]
      }
      painel_motivos: {
        Args: {
          p_ate?: string[]
          p_client: string
          p_de?: string[]
          p_fora?: string[]
        }
        Returns: {
          janela: number
          motivo: string
          n: number
        }[]
      }
      painel_series: {
        Args: {
          p_ate: string
          p_client: string
          p_fora: string[]
          p_horas_de: string
          p_mes_ate?: string
          p_mes_de?: string
        }
        Returns: Json
      }
      painel_verbatim: {
        Args: { p_client: string; p_fora?: string[]; p_min?: number }
        Returns: {
          bot_message: string
          conversa_com_humano: boolean
          created_at: string
          message_type: string
          nomewpp: string
          phone: string
          user_message: string
        }[]
      }
      pedidos_contagens: {
        Args: {
          p_client: string
          p_desde?: string
          p_fora?: string[]
          p_motivo?: string
        }
        Returns: {
          abertos: number
          resolvidos: number
        }[]
      }
      pedidos_pagina: {
        Args: {
          p_aba?: string
          p_busca?: string
          p_client: string
          p_cursor_em?: string
          p_cursor_id?: number
          p_desde?: string
          p_fora?: string[]
          p_id?: number
          p_limite?: number
          p_motivo?: string
          p_telefone?: string
        }
        Returns: {
          atualizado_em: string
          closed_at: string
          closed_by: string
          display_name: string
          foto_path: string
          id: number
          instruction: string
          motivo: string
          nomewpp: string
          opened_at: string
          phone: string
          posicao: number
          solucao: string
          summary: string
          total: number
        }[]
      }
      pipeline_coluna: {
        Args: {
          p_atendente?: string
          p_ativos: string[]
          p_busca?: string
          p_client: string
          p_coluna: string
          p_cursor_em?: string
          p_cursor_id?: number
          p_fora?: string[]
          p_limite?: number
          p_padrao: string
          p_so_esperando?: boolean
          p_telefone?: string
        }
        Returns: {
          assigned_user_id: string
          atendimento_ia: string
          coluna: string
          display_name: string
          foto_path: string
          handoff_at: string
          id: number
          last_message_at: string
          last_message_from: string
          last_message_preview: string
          nomewpp: string
          phone: string
          resumo: string
          stage_source: string
          unread_count: number
        }[]
      }
      pipeline_contagens: {
        Args: {
          p_atendente?: string
          p_ativos: string[]
          p_busca?: string
          p_client: string
          p_fora?: string[]
          p_padrao: string
          p_so_esperando?: boolean
        }
        Returns: {
          coluna: string
          esperando: number
          mais_antigo: string
          total: number
        }[]
      }
      prospeccao_apagar_antigos: { Args: { p_antes: string }; Returns: number }
      prospeccao_apagar_busca: {
        Args: { p_id: string; p_quem: string }
        Returns: string
      }
      prospeccao_apagar_campanha: {
        Args: { p_id: string; p_quem: string }
        Returns: string
      }
      prospeccao_ativar_agendadas: {
        Args: { p_agora: string }
        Returns: number
      }
      prospeccao_buscas_contagens: {
        Args: Record<PropertyKey, never>
        Returns: {
          n: number
          status: string
        }[]
      }
      prospeccao_buscas_pagina: {
        Args: {
          p_limite?: number
          p_offset?: number
          p_status?: string
          p_texto?: string
        }
        Returns: {
          achadas: number
          bons: number
          cidade: string
          com_celular: number
          contatados: number
          criada_em: string
          erro: string
          id: string
          opcoes: Json
          responderam: number
          status: string
          termo: string
          total_geral: number
          uf: string
        }[]
      }
      prospeccao_campanhas_contagens: {
        Args: Record<PropertyKey, never>
        Returns: {
          n: number
          status: string
        }[]
      }
      prospeccao_campanhas_pagina: {
        Args: {
          p_dias?: number
          p_hoje?: string
          p_limite?: number
          p_offset?: number
          p_status?: string
          p_texto?: string
        }
        Returns: {
          agendada_para: string
          client_id: string
          criada_em: string
          enviados: number
          falharam: number
          id: string
          nome: string
          passo: number
          responderam: number
          salva_em: string
          serie: number[]
          status: string
          total: number
          total_geral: number
        }[]
      }
      prospeccao_categorias_do_recorte: {
        Args: { p_busca?: string }
        Returns: {
          categoria: string
          n: number
        }[]
      }
      prospeccao_cidades: {
        Args: { p_busca?: string }
        Returns: {
          cidade: string
        }[]
      }
      prospeccao_concluir_busca: {
        Args: { p_busca: string; p_erro: string; p_itens: Json }
        Returns: {
          status: string
          total: number
        }[]
      }
      prospeccao_contagens_da_campanha: {
        Args: { p_campanha: string }
        Returns: {
          n: number
          status: string
        }[]
      }
      prospeccao_criar_busca: {
        Args: {
          p_cidade: string
          p_execucao: string
          p_fonte: string
          p_id: string
          p_opcoes: Json
          p_quem: string
          p_termo: string
          p_uf: string
        }
        Returns: undefined
      }
      prospeccao_editar_telefone: {
        Args: { p_lead: string; p_quem: string; p_telefone: string }
        Returns: string
      }
      prospeccao_em_observacao: {
        Args: { p_desde: string }
        Returns: {
          campanha_id: string
          client_id: string
          enviado_em: string
          lead_id: string
          respondeu_em: string
          status: string
          telefone: string
        }[]
      }
      prospeccao_gravar_campos: {
        Args: { p_busca: string; p_itens: Json }
        Returns: number
      }
      prospeccao_iniciar_campanha: {
        Args: {
          p_agora: string
          p_id: string
          p_proximo: string
          p_quem: string
        }
        Returns: string
      }
      prospeccao_leads_da_campanha: {
        Args: {
          p_campanha: string
          p_limite?: number
          p_offset?: number
          p_status?: string
          p_texto?: string
        }
        Returns: {
          bairro: string
          cidade: string
          enviado_em: string
          lead_id: string
          nome: string
          ordem: number
          posicao_na_fila: number
          respondeu_em: string
          status: string
          total_geral: number
          variante: number
        }[]
      }
      prospeccao_leads_do_filtro: {
        Args: {
          p_busca?: string
          p_incluir_contatados?: boolean
          p_limite?: number
          p_origem?: string
          p_so_bons?: boolean
          p_so_sem_site?: boolean
        }
        Returns: {
          id: string
          nome: string
          pontuacao: number
          total: number
        }[]
      }
      prospeccao_leads_pagina: {
        Args: {
          p_busca?: string
          p_categorias?: string[]
          p_cidade?: string
          p_digitos?: string
          p_limite?: number
          p_min_avaliacoes?: number
          p_nao_contatados?: boolean
          p_nao_reivindicado?: boolean
          p_nota_minima?: number
          p_offset?: number
          p_so_bons?: boolean
          p_so_com_site?: boolean
          p_so_sem_site?: boolean
          p_telefone?: string
          p_texto?: string
        }
        Returns: {
          avaliacoes: number
          bairro: string
          busca_id: string
          campanha_ids: string[]
          campanha_nomes: string[]
          categorias: string[]
          cidade: string
          distribuicao_notas: Json
          endereco: string
          fotos: number
          horarios: Json
          id: string
          instagram: string
          lat: number
          lng: number
          marcacao: string
          nome: string
          nota: number
          parou_em: string
          pontuacao: number
          reivindicado: boolean
          respondeu: boolean
          segmento: string
          site: string
          telefone: string
          tipo_telefone: string
          total_geral: number
        }[]
      }
      prospeccao_marcar_lead: {
        Args: { p_lead: string; p_marcacao: string; p_quem: string }
        Returns: {
          marcacao: string
        }[]
      }
      prospeccao_pagina_do_lead: {
        Args: {
          p_busca?: string
          p_categorias?: string[]
          p_cidade?: string
          p_digitos?: string
          p_lead: string
          p_min_avaliacoes?: number
          p_nao_contatados?: boolean
          p_nao_reivindicado?: boolean
          p_nota_minima?: number
          p_por_pagina?: number
          p_so_bons?: boolean
          p_so_com_site?: boolean
          p_so_sem_site?: boolean
          p_telefone?: string
          p_texto?: string
        }
        Returns: number
      }
      prospeccao_pausar_campanha: {
        Args: { p_id: string; p_motivo: string; p_quem: string }
        Returns: string
      }
      prospeccao_pontos_da_busca: {
        Args: { p_busca: string }
        Returns: {
          campanhas: number
          id: string
          lat: number
          lng: number
          marcacao: string
          nome: string
          respondeu: boolean
        }[]
      }
      prospeccao_registrar_envio: {
        Args: {
          p_campanha: string
          p_erro: string
          p_lead: string
          p_proximo: string
          p_resultado: string
          p_texto?: string
          p_variante: number
        }
        Returns: undefined
      }
      prospeccao_registrar_respostas: {
        Args: {
          p_inicio_do_dia: string
          p_itens: Json
          p_motivo: string
          p_paradas: number
        }
        Returns: number
      }
      prospeccao_reivindicar_envio: {
        Args: {
          p_agora: string
          p_campanha: string
          p_inicio_do_dia: string
          p_reserva_ate: string
        }
        Returns: {
          avisos: string
          client_id: string
          enviados_hoje: number
          instancia: string
          lead_id: string
          nome: string
          ordem: number
          situacao: string
          telefone: string
          variantes: string[]
        }[]
      }
      prospeccao_remover_lead: {
        Args: { p_busca?: string; p_lead: string; p_quem: string }
        Returns: string
      }
      prospeccao_resultados: {
        Args: {
          p_ate?: string
          p_campanha?: string
          p_de?: string
          p_serie_ate?: string
          p_serie_de?: string
        }
        Returns: {
          chave: number
          dimensao: string
          enviados: number
          n: number
          responderam: number
        }[]
      }
      prospeccao_resumo_da_base: {
        Args: {
          p_busca?: string
          p_dias?: number
          p_hoje?: string
          p_semanas?: number
        }
        Returns: {
          a_contatar: number
          chave: string
          contatados: number
          dimensao: string
          n: number
          responderam: number
          soma: number
        }[]
      }
      prospeccao_retomar_campanha: {
        Args: {
          p_agora: string
          p_id: string
          p_proximo: string
          p_quem: string
        }
        Returns: string
      }
      prospeccao_salvar_campanha: {
        Args: {
          p_agendada_para: string
          p_agente: string
          p_client: string
          p_filtro: Json
          p_id: string
          p_nome: string
          p_partes: Json
          p_passo: number
          p_quem: string
        }
        Returns: {
          salva_em: string
        }[]
      }
      prospeccao_texto_antigo: {
        Args: { p_campanha: string; p_lead: string; p_variante: number }
        Returns: string
      }
      provision_tenant: {
        Args: {
          p_company_name: string
          p_trial_ends_at: string
          p_user_id: string
        }
        Returns: string
      }
      reivindicar_aviso_consumo: {
        Args: { p_client: string; p_mes: string; p_nivel: string }
        Returns: boolean
      }
      sem_acento: { Args: { t: string }; Returns: string }
      somar_consumo_ia: {
        Args: {
          p_cache: number
          p_client: string
          p_entrada: number
          p_mes: string
          p_saida: number
        }
        Returns: {
          aviso_100_em: string
          aviso_80_em: string
          tokens_cache: number
          tokens_entrada: number
          tokens_saida: number
        }[]
      }
      tenant_members: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          role: string
          user_id: string
        }[]
      }
      tenant_members_do_cliente: {
        Args: { p_client: string }
        Returns: {
          email: string
          role: string
          user_id: string
        }[]
      }
      trocar_regras_salvas: {
        Args: {
          p_antes: Json
          p_client: string
          p_depois: Json
          p_persona: string
          p_persona_antes: string
        }
        Returns: boolean
      }
      trocar_trechos_do_documento: {
        Args: { p_client_id: string; p_documento_id: string; p_trechos: Json }
        Returns: number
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
