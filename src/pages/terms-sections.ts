export type LegalSectionId = 'termos' | 'privacidade' | 'seguranca' | 'protecao';

export interface LegalArticle {
    heading: string;
    paragraphs?: string[];
    bullets?: string[];
}

export interface LegalDocumentSection {
    id: LegalSectionId;
    label: string;
    title: string;
    summary: string;
    updatedAt: string;
    articles: LegalArticle[];
}

const VALID_SECTION_IDS = new Set<LegalSectionId>(['termos', 'privacidade', 'seguranca', 'protecao']);

export function resolveLegalSection(raw?: string | null): LegalSectionId {
    const normalized = raw?.trim().toLowerCase() as LegalSectionId | undefined;
    if (normalized && VALID_SECTION_IDS.has(normalized)) {
        return normalized;
    }
    return 'termos';
}

export const ELIFT_LEGAL_SECTIONS: LegalDocumentSection[] = [
    {
        id: 'termos',
        label: 'Termos e Condições',
        title: 'Termos e Condições de Uso',
        summary: 'Regras de utilização da plataforma eLift para passageiros, motoristas e frotistas na República de Moçambique.',
        updatedAt: '20.12.2026',
        articles: [
            {
                heading: '1. Natureza Tecnológica do Serviço',
                paragraphs: [
                    'A eLift é uma plataforma tecnológica de intermediação digital que aproxima passageiros que pretendem deslocar-se ou enviar mercadorias a motoristas independentes e parceiros frotistas registados.',
                    'A eLift não é proprietária de frotas de transporte público nem empregadora directa dos motoristas independentes, os quais actuam por conta própria ou através de frotistas parceiros.',
                ],
                bullets: [
                    'Serviços disponíveis: Lift Drive, Lift Txopela, Lift Bike e Lift Carga.',
                    'A plataforma gere o cálculo prévio de tarifa, atribuição de pedidos e comunicação entre as partes.',
                ],
            },
            {
                heading: '2. Elegibilidade, Registo e Veracidade',
                paragraphs: [
                    'Para utilizar a eLift é necessário ter idade legal mínima (18 anos ou emancipação legal), manter dados verdadeiros e zelar pela confidencialidade das credenciais de acesso.',
                ],
                bullets: [
                    'Passageiros respondem pelos pedidos efectuados através da sua conta, incluindo pedidos na modalidade "Outra Pessoa".',
                    'Motoristas e frotistas apenas ficam activos após validação documental e aprovação pela equipa de administração.',
                ],
            },
            {
                heading: '3. Tarifas, Pagamentos e Códigos Promocionais',
                paragraphs: [
                    'O preço estimado é apresentado antes da confirmação da viagem com base na distância rodoviária estimada, duração prevista e categoria seleccionada.',
                ],
                bullets: [
                    'Actualmente os pagamentos de viagens decorrem em Dinheiro directamente ao motorista no final do percurso, salvo futuras opções digitais expressamente activadas na app.',
                    'Códigos promocionais estão sujeitos a validade temporal, orçamento disponível, limite por utilizador e podem ser invalidados em caso de duplicação abusiva de contas.',
                ],
            },
            {
                heading: '4. Cancelamentos e Uso Justo',
                paragraphs: [
                    'O passageiro pode cancelar uma viagem antes do início registando o motivo para controlo de qualidade. Cancelamentos abusivos ou recusas reiteradas sem justificação podem originar limitações temporárias.',
                ],
            },
            {
                heading: '5. Avaliações e Feedback',
                paragraphs: [
                    'Após a conclusão da viagem, passageiro e motorista podem atribuir uma classificação de 1 a 5 estrelas.',
                ],
                bullets: [
                    'O prazo padrão para avaliar através do histórico é de 2 horas após a conclusão.',
                    'Em viagens concluídas de madrugada (entre as 00:00 e as 06:00), a janela permanece aberta até às 09:00 da manhã.',
                    'Depois de submetida, a avaliação é definitiva para evitar retaliações posteriores.',
                ],
            },
            {
                heading: '6. Suspensão, Lei Aplicável e Contacto',
                paragraphs: [
                    'Estes Termos são regidos pelas leis da República de Moçambique. A eLift reserva-se o direito de suspender ou encerrar contas envolvidas em fraude, assédio ou incumprimento grave.',
                    'Contacto oficial de suporte: suporte@elift.co.mz.',
                ],
            },
        ],
    },
    {
        id: 'privacidade',
        label: 'Privacidade',
        title: 'Política de Privacidade e Dados',
        summary: 'Como recolhemos, protegemos e utilizamos os seus dados de conta, geolocalização, viagens e locais privados.',
        updatedAt: '20.12.2026',
        articles: [
            {
                heading: '1. Dados Recolhidos',
                bullets: [
                    'Dados de identificação e contacto: nome, endereço de e-mail, número de telemóvel e fotografia de perfil.',
                    'Geolocalização exacta: recolhida quando utiliza a pesquisa de endereços, solicita ou realiza uma viagem e enquanto o motorista se encontra em serviço activo.',
                    'Locais privados ("Meus Locais"): endereços guardados como Casa, Trabalho ou Favoritos permanecem estritamente privados na sua conta.',
                    'Documentação profissional (Motoristas/Frotistas): carta de condução, documento de identificação, livrete e seguro da viatura.',
                ],
            },
            {
                heading: '2. Finalidade do Tratamento',
                bullets: [
                    'Executar pedidos de viagem, calcular trajectos reais, localizar motoristas próximos e permitir acompanhamento em tempo real.',
                    'Reforçar a segurança através do PIN de embarque, Central SOS e atendimento de incidentes.',
                    'Contribuições voluntárias em "Melhorar o Mapa" são revistas por administradores antes de integrarem o catálogo comunitário, sem nunca expor os seus locais privados.',
                ],
            },
            {
                heading: '3. Partilha Mínima Necessária',
                paragraphs: [
                    'Durante uma viagem activa, são partilhados apenas os dados indispensáveis entre passageiro e motorista (primeiro nome, classificação média, ponto de recolha/destino e matrícula da viatura). Não vendemos nem cedemos dados pessoais a terceiros para fins comerciais.',
                ],
            },
            {
                heading: '4. Os Seus Direitos e Eliminação',
                paragraphs: [
                    'Pode actualizar o perfil, revogar permissões do dispositivo, remover locais privados a qualquer momento ou solicitar o encerramento e eliminação da sua conta nas Definições da app ou através de suporte@elift.co.mz.',
                ],
            },
        ],
    },
    {
        id: 'seguranca',
        label: 'Segurança',
        title: 'Política de Segurança nas Viagens',
        summary: 'Mecanismos activos para proteger passageiros e motoristas antes, durante e depois de cada percurso.',
        updatedAt: '20.12.2026',
        articles: [
            {
                heading: '1. Verificação Prévia de Motoristas e Viaturas',
                paragraphs: [
                    'Nenhum motorista ou viatura recebe pedidos na rede eLift sem aprovação administrativa dos documentos obrigatórios de identificação, condução e circulação.',
                ],
            },
            {
                heading: '2. Confirmação com PIN de Embarque',
                paragraphs: [
                    'Quando o motorista chega ao ponto de recolha, a aplicação apresenta um código PIN de 4 dígitos. Confirme presencialmente que o código, a matrícula e o condutor correspondem aos dados no seu ecrã antes de iniciar a viagem.',
                ],
            },
            {
                heading: '3. Central SOS e Contactos de Emergência',
                bullets: [
                    'Durante toda a viagem activa dispõe do botão SOS/Segurança no topo do mapa.',
                    'Pode configurar até 3 contactos de confiança para alertar rapidamente ou contactar as linhas de emergência locais em caso de perigo.',
                ],
            },
            {
                heading: '4. Relato de Incidentes e Objectos Perdidos',
                paragraphs: [
                    'Caso se esqueça de algum pertence ou ocorra qualquer incidente após a viagem, utilize o histórico de viagens ("Relatar problema") para abrir um registo directo com a equipa de suporte eLift.',
                ],
            },
        ],
    },
    {
        id: 'protecao',
        label: 'Protecção de Conta',
        title: 'Segurança da Conta e Pagamentos',
        summary: 'Boas práticas técnicas que garantem sessões independentes por dispositivo e acesso seguro à sua informação.',
        updatedAt: '20.12.2026',
        articles: [
            {
                heading: '1. Sessões Independentes por Dispositivo',
                paragraphs: [
                    'Ao iniciar ou terminar sessão num telemóvel ou navegador, a sua sessão em outros dispositivos permanece isolada para evitar desconexões inesperadas em viagem.',
                    'Se suspeitar de acesso indevido num aparelho antigo ou partilhado, utilize a opção "Encerrar outras sessões" em Definições.',
                ],
            },
            {
                heading: '2. Armazenamento Privado e Controlo de Acesso',
                bullets: [
                    'Documentos sensíveis de motoristas e frotistas são armazenados em compartimentos privados sem acesso público directo.',
                    'Todas as operações entre passageiro, motorista, frotista e administração validam permissões individuais no servidor.',
                ],
            },
            {
                heading: '3. Transparência Financeira e Antifraude',
                paragraphs: [
                    'Os descontos promocionais e cálculos tarifários seguem regras verificadas no servidor. Caso detecte alguma cobrança indevida ou tentativa de fraude, contacte de imediato suporte@elift.co.mz.',
                ],
            },
        ],
    },
];
