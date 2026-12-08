import { z } from 'zod';
import { FrequenciaSchema, TempoSchema } from './tempo';

// Conteúdo do POP (o documento está em docs/modelo-pop.md). Controle (código,
// identificação, versão, datas, histórico) vem do sistema; o resto a IA sugere
// e a pessoa revisa.
export const PassoSchema = z.object({
  // Identidade do passo, dada quando ele recebe o primeiro comentário (decisão 210): o comentário acompanha o passo
  // mesmo que ele mude de lugar. Não faz parte do documento nem da comparação com a versão publicada.
  id: z.string().max(40).optional(),
  texto: z.string(),
  // Tela marcada na gravação (opcional).
  imagem_caminho: z.string().optional(),
  imagem_largura: z.number().optional(),
  imagem_altura: z.number().optional(),
  marcacao_id: z.string().optional(),
});

export const ProcedimentoSchema = z.object({
  nome: z.string(),
  passos: z.array(PassoSchema),
  // Arquivos do POP ligados a esta etapa (ids de `pop_arquivos`, decisão 141). Um arquivo pode estar em várias etapas.
  arquivos: z.array(z.string().uuid()).max(50).optional(),
});

export const HistoricoSchema = z.object({ data: z.string(), elaborado_por: z.string(), revisao: z.string() });

// Onde a pessoa parou no editor: `chave` identifica o campo (ex.: "passo-1-2"), `rotulo` descreve
// para quem lê a lista ("Passo 3 do procedimento 2").
export const PosicaoSchema = z.object({ chave: z.string().max(60), rotulo: z.string().max(120) });

export const ConteudoPopSchema = z.object({
  area: z.string(),
  executor: z.string(),
  objetivo: z.string(),
  envolvidos: z.array(z.object({ area: z.string(), cargo: z.string() })),
  procedimentos: z.array(ProcedimentoSchema),
  // Tempo e frequência da atividade, na percepção de quem executa (decisão 212). Vão na versão publicada e no
  // rodapé do documento, e contam na comparação com a versão publicada quando informados (decisão 216).
  tempo: TempoSchema.optional(),
  frequencia: FrequenciaSchema.optional(),
});

export type Passo = z.infer<typeof PassoSchema>;
export type Procedimento = z.infer<typeof ProcedimentoSchema>;
export type Historico = z.infer<typeof HistoricoSchema>;
export type Posicao = z.infer<typeof PosicaoSchema>;
export type ConteudoPop = z.infer<typeof ConteudoPopSchema>;

export const conteudoVazio = (): ConteudoPop => ({
  area: '',
  executor: '',
  objetivo: '',
  envolvidos: [],
  procedimentos: [{ nome: '', passos: [{ texto: '' }] }],
});
