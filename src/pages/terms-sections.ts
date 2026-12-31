export type LegalSectionId =
    | 'termos'
    | 'tipos'
    | 'comissoes'
    | 'motoristas'
    | 'passageiros'
    | 'frotas'
    | 'privacidade'
    | 'seguranca'
    | 'protecao';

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

const VALID_SECTION_IDS = new Set<LegalSectionId>([
    'termos',
    'tipos',
    'comissoes',
    'motoristas',
    'passageiros',
    'frotas',
    'privacidade',
    'seguranca',
    'protecao',
]);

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
        summary:
            'Regras oficiais de utilização da plataforma eLift para passageiros, motoristas e frotistas na República de Moçambique.',
        updatedAt: '31.12.2026',
        articles: [
            {
                heading: '1. Natureza Tecnológica do Serviço',
                paragraphs: [
                    'A eLift é uma plataforma tecnológica de intermediação digital que aproxima passageiros que pretendem deslocar-se ou transportar mercadorias a motoristas independentes e parceiros frotistas registados.',
                    'A eLift não é proprietária de frotas de transporte público nem empregadora directa dos motoristas independentes, os quais actuam por conta própria ou através de frotistas parceiros.',
                ],
                bullets: [
                    'Serviços oficiais: Lift Drive, Lift Txopela, Lift Bike e Lift Carga.',
                    'A plataforma utiliza o motor Lift Intelligence para cálculo prévio e transparente de tarifas, despacho por proximidade e segurança em viagem.',
                ],
            },
            {
                heading: '2. Elegibilidade, Registo e Veracidade',
                paragraphs: [
                    'Para utilizar a eLift é necessário ter idade legal mínima (18 anos ou emancipação legal), manter dados verdadeiros e zelar pela confidencialidade das credenciais de acesso.',
                ],
                bullets: [
                    'Passageiros respondem pelos pedidos efectuados através da sua conta, incluindo pedidos na modalidade "Outra Pessoa".',
                    'Motoristas e frotistas apenas operam na rede após validação documental (frente e verso ou PDF completo) e aprovação pela equipa de administração.',
                ],
            },
            {
                heading: '3. Preço Digital Transparente (Sem Negociação)',
                paragraphs: [
                    'A eLift substitui a negociação analógica boca-a-boca por tarifas calculadas digitalmente pelo Lift Intelligence antes da confirmação da viagem, equilibrando distância, tempo, categoria, horário e clima, sempre respeitando tarifas mínimas.',
                ],
                bullets: [
                    'É proibida a negociação paralela ou exigência de valores fora do cálculo apresentado na aplicação.',
                    'Actualmente os pagamentos decorrem em Dinheiro directamente ao motorista no final do percurso, salvo futuras opções digitais activadas na app.',
                    'Códigos promocionais estão sujeitos a validade temporal, orçamento disponível e limite por utilizador.',
                ],
            },
            {
                heading: '4. Passageiros, Paragens, Bagagem e Espera',
                bullets: [
                    'Não há cobrança adicional por pessoa: o passageiro pode viajar acompanhado respeitando a lotação legal do veículo.',
                    'Para recolher ou deixar outra pessoa noutro endereço, o passageiro deve utilizar "Adicionar Paragem" na app para recálculo automático da tarifa.',
                    'Compras normais (ex.: rancho de supermercado e malas que caibam na bagageira) não têm taxa extra; grandes volumes comerciais ou mudanças devem ser solicitados em Lift Carga.',
                    'Após a chegada do motorista ao ponto de recolha, os primeiros 2 minutos são gratuitos; após esse tempo aplica-se taxa de espera de 1 MT/min.',
                ],
            },
            {
                heading: '5. Cancelamentos, Avaliações e Comissões',
                paragraphs: [
                    'O passageiro pode cancelar uma viagem antes do início registando o motivo. Cancelamentos abusivos ou recusas reiteradas podem originar limitações temporárias.',
                    'A estrutura de comissões da plataforma (15% tarifa oficial, reduzida para 13% na fase piloto) encontra-se detalhada na secção "Comissões & Tarifas".',
                ],
                bullets: [
                    'A avaliação de 1 a 5 estrelas fica aberta durante 2 horas após a conclusão (com extensão até às 09:00 em corridas nocturnas entre as 22:00 e as 06:00).',
                    'Depois de submetida, a avaliação é definitiva para evitar retaliações.',
                ],
            },
            {
                heading: '6. Suspensão, Lei Aplicável e Contacto',
                paragraphs: [
                    'Estes Termos são regidos pelas leis da República de Moçambique. A eLift reserva-se o direito de suspender ou encerrar contas envolvidas em fraude, assédio, negociação ilícita ou incumprimento grave.',
                    'Suporte oficial dentro da app (Ajuda & Suporte) ou por e-mail: suporte@elift.co.mz.',
                ],
            },
        ],
    },
    {
        id: 'tipos',
        label: 'Tipos de Lift',
        title: 'Tipos de Lift & Guia Bagagem vs. Carga',
        summary:
            'Conheça cada categoria da eLift, a lotação permitida e a diferença exacta entre compras normais e Lift Carga.',
        updatedAt: '31.12.2026',
        articles: [
            {
                heading: '1. Lift Drive (Automóvel Ligeiro)',
                paragraphs: [
                    'Serviço de transporte urbano em automóvel ligeiro de passageiros, ideal para deslocações diárias, trabalho, família, aeroporto e compras normais.',
                ],
                bullets: [
                    'Lotação máxima: até 4 passageiros (conforme livrete da viatura).',
                    'Tarifa mínima de protecção: 120 MT (faixa 100–120 MT em distâncias curtas).',
                    'Inclui transporte gratuito de bagagem pessoal e compras normais de supermercado (rancho) que caibam na bagageira sem danificar nem sujar o carro.',
                ],
            },
            {
                heading: '2. Lift Txopela (Triciclo Urbano)',
                paragraphs: [
                    'Opção ágil e económica para percursos curtos e médios em bairros, mercados e zonas de acesso estreito.',
                ],
                bullets: [
                    'Lotação máxima: até 3 passageiros.',
                    'Tarifa mínima de protecção: 90 MT (faixa 80–110 MT).',
                    'Ideal para deslocações rápidas e compras leves do dia a dia.',
                ],
            },
            {
                heading: '3. Lift Bike (Motociclo)',
                paragraphs: [
                    'Mobilidade ultra-rápida para vencer congestionamentos ou realizar entregas leves e urgentes.',
                ],
                bullets: [
                    'Lotação máxima: 1 passageiro (uso de capacete obrigatório) ou pequenas encomendas/documentos.',
                    'Tarifa mínima de protecção: 80 MT (faixa 80–100 MT).',
                ],
            },
            {
                heading: '4. Lift Carga (Carrinha / Transporte de Mercadorias)',
                paragraphs: [
                    'Serviço dedicado a fretes, mudanças residenciais, mobiliário, electrodomésticos, stock comercial e materiais pesados.',
                ],
                bullets: [
                    'Tarifa mínima de protecção: 500 MT (faixa 500–700 MT).',
                    'Não se destina ao transporte de passageiros na carroçaria.',
                ],
            },
            {
                heading: '5. Fronteira Clara: Compras Normais vs. Lift Carga',
                bullets: [
                    'Viagem normal (SEM taxa extra no Lift Drive): rancho/compras de supermercado, sacolas, mochilas e 1–2 malas de viagem que cabem na bagageira fechada, sem risco de sujar ou danificar os bancos.',
                    'Exige Lift Carga (o motorista de carro ligeiro pode recusar): móveis, frigoríficos, fogões, cimento, tijolos, ferro, tintas abertas, grandes volumes comerciais ou qualquer carga que não caiba com segurança na bagageira.',
                ],
            },
        ],
    },
    {
        id: 'comissoes',
        label: 'Comissões & Tarifas',
        title: 'Política de Comissões & Lift Intelligence',
        summary:
            'Como funcionam as comissões da eLift (15% oficial · 13% na fase piloto), os descontos por produtividade e o cálculo inteligente de tarifas.',
        updatedAt: '31.12.2026',
        articles: [
            {
                heading: '1. Comissão da Plataforma (15% Oficial · 13% Fase Piloto · Escada -3%)',
                paragraphs: [
                    'A comissão oficial da eLift é de 15% por viagem concluída. Na fase piloto actual, a taxa base foi reduzida para 13%. O nosso lema para motoristas é: "Ganhas mais quanto mais trabalhas".',
                ],
                bullets: [
                    'Motorista independente: base de 13% na fase piloto (15% na tarifa oficial) durante a meta diária da categoria.',
                    'Escada progressiva -3% após bater a meta diária: Lift Drive (12 viagens), Lift Bike (14 viagens), Lift Txopela (10 viagens) e Lift Carga (10 fretes). A cada novo patamar (+4 viagens em Drive/Bike/Txopela ou +3 fretes em Carga), a comissão desce -3% (13% → 10% → 7% → 4% no piloto; 15% → 12% → 9% → 6% oficial).',
                    'Motoristas vinculados a frotas parceiras: taxa diferenciada de plataforma (12% na fase piloto / 14% na tarifa oficial) com a mesma escada progressiva -3%.',
                    'Protecção de qualidade: apenas contas com avaliação abaixo de 4.5 ou taxa de cancelamento superior a 10% sofrem acréscimo moderado (+2% por critério), respeitando sempre o tecto máximo (18% no piloto / 20% oficial).',
                ],
            },
            {
                heading: '2. Porque Existem Tarifas Mínimas',
                paragraphs: [
                    'Em trajectos muito curtos, o preço mínimo garante que o motorista cubra combustível, manutenção, tempo de recolha e custo de oportunidade. O aumento da distância não duplica automaticamente o mínimo — o valor evolui proporcionalmente pela distância e duração reais.',
                ],
            },
            {
                heading: '3. Parâmetros do Algoritmo Lift Intelligence',
                bullets: [
                    'Base + distância rodoviária real + tempo estimado da categoria.',
                    'Hora de ponta (07h–09h e 16h–18h): ajuste automático de +20%.',
                    'Período nocturno (23h–04h): ajuste automático de +30%.',
                    'Chuva / clima adverso: ajuste automático de +20%, com tecto máximo anti-abuso.',
                    'Paragem adicional: +10 MT de conveniência + acréscimo real de distância e tempo.',
                    'Tempo de espera no embarque: primeiros 2 minutos gratuitos, depois 1 MT/min.',
                ],
            },
        ],
    },
    {
        id: 'motoristas',
        label: 'Motoristas',
        title: 'Direitos e Deveres dos Motoristas Parceiros',
        summary:
            'Compromissos de transparência, respeito mútuo e padrão de qualidade para conduzir na eLift.',
        updatedAt: '31.12.2026',
        articles: [
            {
                heading: '1. Direitos do Motorista',
                bullets: [
                    'Receber tarifas justas com piso mínimo garantido e comissão transparente (13% no piloto / 15% oficial), com descontos reais por produtividade.',
                    'Trabalhar com liberdade de horários (respeitando o acordo interno se conduzir viatura de uma frota).',
                    'Recusar viagens que excedam a lotação legal do veículo ou que tentem transportar cargas pesadas/comerciais próprias de Lift Carga num carro ligeiro.',
                    'Recusar passageiros em comportamento violento, desrespeitoso ou que comprometa a segurança rodoviária.',
                    'Aceder a suporte dedicado dentro da app, PIN de segurança no embarque e Central SOS.',
                ],
            },
            {
                heading: '2. Deveres do Motorista',
                bullets: [
                    'Manter Carta de Condução, BI, dados e foto da viatura válidos, verdadeiros e actualizados (frente e verso ou PDF completo).',
                    'Cumprir o preço calculado pelo Lift Intelligence — sem negociação paralela, sem "entrevistas" abusivas e sem cobrar valores extra por número de passageiros ou compras normais.',
                    'Garantir viatura limpa, segura e em bom estado mecânico, com ar condicionado operacional sempre que disponível.',
                    'Confirmar a chegada apenas no local de recolha (≤ 60 m), respeitar os 2 minutos gratuitos de espera e conduzir de acordo com o Código de Estrada.',
                    'Devolver prontamente objectos esquecidos pelo passageiro com apoio da equipa de suporte eLift.',
                ],
            },
        ],
    },
    {
        id: 'passageiros',
        label: 'Passageiros',
        title: 'Direitos e Deveres dos Passageiros',
        summary:
            'Garantias de transparência, segurança e boa convivência em todas as viagens na eLift.',
        updatedAt: '31.12.2026',
        articles: [
            {
                heading: '1. Direitos do Passageiro',
                bullets: [
                    'Conhecer antecipadamente o valor transparente da viagem antes de confirmar — sem negociação boca-a-boca.',
                    'Viajar acompanhado até à lotação legal do veículo sem qualquer cobrança adicional por passageiro.',
                    'Transportar compras normais de supermercado (rancho) e bagagem pessoal compatível com a bagageira sem taxas escondidas.',
                    'Acompanhar a rota em tempo real, usar o PIN de embarque, partilhar a viagem e acionar a Central SOS sempre que necessário.',
                    'Avaliar o serviço e abrir tickets de suporte em caso de objectos perdidos ou incidentes.',
                ],
            },
            {
                heading: '2. Deveres do Passageiro',
                bullets: [
                    'Indicar correctamente o ponto de recolha e destino, utilizando "Adicionar Paragem" sempre que precisar de recolher ou deixar outra pessoa noutro endereço.',
                    'Estar pronto no local de recolha (após 2 minutos gratuitos aplica-se taxa de espera de 1 MT/min).',
                    'Respeitar rigorosamente a lotação máxima do veículo e solicitar Lift Carga para móveis, electrodomésticos ou grandes volumes.',
                    'Efectuar o pagamento exacto do valor apresentado na app no final da viagem e zelar pela limpeza e integridade da viatura.',
                    'Tratar o motorista com respeito e cordialidade.',
                ],
            },
        ],
    },
    {
        id: 'frotas',
        label: 'Frotas',
        title: 'Regras das Frotas Parceiras',
        summary:
            'Funcionamento dos modelos Individual e Corporativo, governação documental e transparência financeira para frotistas.',
        updatedAt: '31.12.2026',
        articles: [
            {
                heading: '1. Modelos de Gestão Suportados',
                bullets: [
                    'Frota Individual (Modelo Tripartido): a receita divide-se entre comissão da plataforma eLift (12% piloto / 14% oficial), percentagem configurada do frotista (0%–60%, padrão 10%) e ganho líquido do motorista.',
                    'Frota Corporativa (Modelo Bipartido): após a comissão da eLift, o remanescente apurado pertence integralmente à frota, que remunera o motorista por salário fixo externo.',
                ],
            },
            {
                heading: '2. Vinculação, Viaturas e Conformidade',
                bullets: [
                    'Motoristas entram na frota mediante código de convite único gerado pelo gestor; motoristas independentes não precisam de código de frota.',
                    'Cada viatura pode estar atribuída 1:1 a um motorista activo de cada vez, com registo de seguros, inspecções, manutenções e garagens.',
                    'A aprovação legal oficial na rede é exclusiva da administração eLift; o frotista pode inspeccionar anexos dos seus motoristas, registar notas internas e suspender ou reactivar o vínculo na sua frota.',
                ],
            },
            {
                heading: '3. Acertos Financeiros e Responsabilidades',
                paragraphs: [
                    'O painel do Frotista oferece relatórios reais em Meticais (MT), exportação CSV e registo auditável de acertos entre frota e motorista. A frota é responsável pela manutenção preventiva, documentação legal das viaturas e cumprimento dos acordos laborais ou comerciais com os seus condutores.',
                ],
            },
        ],
    },
    {
        id: 'privacidade',
        label: 'Privacidade',
        title: 'Política de Privacidade e Dados',
        summary:
            'Como recolhemos, protegemos e utilizamos os seus dados de conta, geolocalização, viagens e locais privados.',
        updatedAt: '31.12.2026',
        articles: [
            {
                heading: '1. Dados Recolhidos',
                bullets: [
                    'Dados de identificação e contacto: nome, endereço de e-mail, número de telemóvel e fotografia de perfil.',
                    'Geolocalização exacta: recolhida quando utiliza a pesquisa de endereços, solicita ou realiza uma viagem e enquanto o motorista se encontra em serviço activo.',
                    'Locais privados ("Meus Locais"): endereços guardados como Casa, Trabalho ou Favoritos permanecem estritamente privados na sua conta.',
                    'Documentação profissional (Motoristas/Frotistas): carta de condução (frente e verso), documento de identificação (frente e verso) e foto/dados da viatura.',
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
        summary:
            'Mecanismos activos para proteger passageiros e motoristas antes, durante e depois de cada percurso.',
        updatedAt: '31.12.2026',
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
                    'Caso se esqueça de algum pertence ou ocorra qualquer incidente após a viagem, utilize o histórico de viagens ("Relatar problema") ou a secção Ajuda & Suporte para abrir um registo directo com a equipa eLift.',
                ],
            },
        ],
    },
    {
        id: 'protecao',
        label: 'Protecção de Conta',
        title: 'Segurança da Conta e Pagamentos',
        summary:
            'Boas práticas técnicas que garantem sessões independentes por dispositivo e acesso seguro à sua informação.',
        updatedAt: '31.12.2026',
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
