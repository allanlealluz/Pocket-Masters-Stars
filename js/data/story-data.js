// js/story-data.js — mundos, arcos, chefes e a montagem das 20 fases de cada mundo.
// Os ids "npc_..." estão em json/npcs.json; ids "char_..." são do catálogo (personagens.json).

import { TRUE_FORMS } from './story-bosses.js';

export const STAGES_PER_WORLD = 20;

// true = o mundo seguinte só abre depois de vencer a fase 20 do anterior
export const UNLOCK_WORLDS_IN_ORDER = true;
export const WORLD_CHAR_CHANCE = { normal: 0.5, boss: 0.3 };   // fase comum / escolta de chefe
export const WORLD_CHAR_MIN_STAGE = 2;
// Auxiliares que o jogador já tem ao começar o Modo História. Os outros vêm dos "drops" dos chefes.
// (PvP e Contra a IA continuam com todos os auxiliares liberados.)
export const STARTER_AUX = ["reator_turbo", "escudo_reserva", "dancarino_pedras", "pulso_sombrio"];

// Cada mundo tem 4 ARCOS de 5 fases. As fases 1-4 do arco são combates comuns; a 5ª é o chefe.
//   arcs    : nome do arco + os 3 inimigos comuns dele (do mais fraco ao mais forte)
//             bg (opcional) = fundo da arena daquele arco (id de js/arena-bg.js; ver "area-...")
//   bosses  : o chefe de cada arco (fases 5, 10, 15, 20): id, nome e auxiliar que ELE usa.
//             "drops" = auxiliares que o JOGADOR ganha ao vencer esse chefe (a 1ª vez que passa da fase).
//   auxPool : auxiliares que os inimigos comuns usam a partir da fase 11
//   bg      : fundo da arena do mundo (opcional; o padrão é o id "world-<id>" em js/arena-bg.js)
export const WORLDS = [
    {
        id: "azaroth", name: "Azaroth", icon: "🏰", color: "#e67e22",
        tagline: "RPG medieval de fantasia",
        desc: "Um reino medieval infestado de orks, goblins e dos Cavaleiros de Valmont. Por trás deles, criaturas sombrias servem ao Rei Demônio.",
        auxPool: ["calcinha_ork", "foice_orc", "espada_renegado"],
        arcs: [
            { name: "Estradas de Azaroth", mobs: ["npc_az_goblin_batedor", "npc_az_goblin_arqueiro", "npc_az_bandido"] },
            { name: "Acampamentos Orks", mobs: ["npc_az_ork_guerreiro", "npc_az_ork_xama", "npc_az_ork_berserker"] },
            { name: "Fortaleza de Valmont", mobs: ["npc_az_valmont_soldado", "npc_az_valmont_arqueiro", "npc_az_valmont_clerigo"] },
            { name: "Trono do Rei Demônio", mobs: ["npc_az_sombra_rastejante", "npc_az_cultista_trevas", "npc_az_besta_sombria"] }
        ],
        bosses: [
            { id: "npc_az_zarg", name: "Zarg, Rei Goblin", aux: "escudo_reserva" },
            { id: "char_08", name: "Gladus, General Ork", aux: "calcinha_ork", drops: ["calcinha_ork", "espada_renegado"] },
            { id: "npc_az_cavaleiro_valmont", name: "Cavaleiro de Valmont", aux: "espada_renegado", drops: ["foice_orc"] },
            { id: "npc_az_rei_demonio", name: "Rei Demônio", aux: "chifre_demonio", drops: ["chifre_demonio"] }
        ]
    },
    {
        id: "silversword", name: "Silversword", icon: "🗡️", color: "#b2bec3",
        tagline: "RPG medieval de intriga",
        desc: "Uma oligarquia maligna controla tudo: a lei, o comércio e as espadas. Os rebeldes lutam contra guardas, mercenários e caçadores a soldo.",
        auxPool: ["vestes_de_gal", "espada_renegado", "escudo_reserva"],
        arcs: [
            { name: "Vilas Oprimidas", mobs: ["npc_sv_cobrador", "npc_sv_capanga", "npc_sv_delator"] },
            { name: "Guardas da Oligarquia", mobs: ["npc_sv_guarda", "npc_sv_besteiro", "npc_sv_sargento"] },
            { name: "Distrito dos Nobres", mobs: ["npc_sv_nobre_duelista", "npc_sv_mago_corte", "npc_sv_guarda_costas"] },
            { name: "Salão dos Oligarcas", mobs: ["npc_sv_oligarca_arcano", "npc_sv_elite_coroa", "npc_sv_carrasco"] }
        ],
        bosses: [
            { id: "npc_sv_cacador_rebeldes", name: "Caçador de Rebeldes", aux: "sniper_de_hans", drops: ["sniper_de_hans"] },
            { id: "npc_sv_capitao_guarda", name: "Capitão da Guarda", aux: "escudo_reserva", drops: ["excalibur"] },
            { id: "npc_sv_executor_coroa", name: "Executor da Coroa", aux: "espada_renegado", drops: ["coracao_leviata"] },
            { id: "npc_sv_conselho", name: "Conselho Oligarca", aux: "vestes_de_gal", drops: ["vestes_de_gal", "alaude_eric_german"] }
        ]
    },
    {
        id: "midgard", name: "Midgard", icon: "⚡", color: "#74b9ff",
        tagline: "RPG nórdico",
        desc: "Um mundo nórdico dividido em vários grupos, como a Nivargar. Vikings e samurais disputam o território enquanto seres corrompidos pela energia sombria avançam.",
        auxPool: ["golem_gelo", "dancarino_pedras", "pulso_sombrio"],
        arcs: [
            { name: "Fiordes Gelados", mobs: ["npc_mg_pescador", "npc_mg_arqueiro_fiorde", "npc_mg_lobo_branco"] },
            { name: "Clãs Vikings", mobs: ["npc_mg_viking_berserker", "npc_mg_escudeiro", "npc_mg_skald"] },
            { name: "Templo dos Samurais", mobs: ["npc_mg_ronin", "npc_mg_yumi", "npc_mg_monge_guerreiro"] },
            { name: "Coração Corrompido", mobs: ["npc_mg_corrompido", "npc_mg_sacerdote_sombrio", "npc_mg_draugr"] }
        ],
        bosses: [
            { id: "npc_mg_batedor_nivargar", name: "Batedor da Nivargar", aux: "dancarino_pedras" },
            { id: "npc_mg_jarl", name: "Jarl dos Clãs do Norte", aux: "golem_gelo", drops: ["golem_gelo"] },
            { id: "npc_mg_samurai_corrompido", name: "Samurai Corrompido", aux: "espada_renegado" },
            { id: "npc_mg_senhor_sombra", name: "Senhor da Energia Sombria", aux: "pulso_sombrio" }
        ]
    },
    {
        id: "sabath", name: "Tales of Sabath", icon: "📖", color: "#a29bfe",
        tagline: "RPG medieval sombrio",
        desc: "Um demônio ancestral quase consumiu o mundo nas trevas. Sabath criou redomas e salvou metade da população. Agora três grupos brigam: a Inquisição quer recriar Sabath, a Oposição quer manter o equilíbrio e Umbra quer controlar as trevas para salvar.",
        auxPool: ["diario_de_deus", "pulso_sombrio", "escudo_reserva"],
        arcs: [
            { name: "Redomas de Sabath", mobs: ["npc_sb_sentinela", "npc_sb_aldeao_possuido", "npc_sb_sombra_errante"] },
            { name: "A Inquisição", mobs: ["npc_sb_soldado_inq", "npc_sb_inquisidor_flamejante", "npc_sb_cacador_hereges"] },
            { name: "A Oposição", mobs: ["npc_sb_guerrilheiro", "npc_sb_sabio_equilibrio", "npc_sb_guardiao_equilibrio"] },
            { name: "Umbra", mobs: ["npc_sb_discipulo_umbra", "npc_sb_besta_domada", "npc_sb_sombra_servil"] }
        ],
        bosses: [
            { id: "npc_sb_guardiao_redoma", name: "Guardião da Redoma", aux: "escudo_reserva" },
            { id: "npc_sb_grande_inquisidor", name: "Grande Inquisidor", aux: "diario_de_deus", drops: ["diario_de_deus"] },
            { id: "npc_sb_lider_oposicao", name: "Líder da Oposição", aux: "dancarino_pedras", drops: ["lanca_dragao"] },
            { id: "npc_sb_mestre_umbra", name: "Mestre de Umbra", aux: "pulso_sombrio" }
        ]
    },
    {
        id: "tellus", name: "Tellus", icon: "🌍", color: "#2ecc71",
        tagline: "RPG de magia (estilo Black Clover)",
        desc: "Um mundo atrasado, sem tecnologia, onde a magia é a base de tudo. No Capítulo 1, a jornada cruza Vila-velha, o deserto, os saques perto de ClawMoutch e a cerimônia dos grimórios.",
        auxPool: ["fruto_arvore_poder", "reator_turbo", "diario_de_deus"],
        arcs: [
            { name: "Vila-velha", mobs: ["npc_tl_vv_velho", "npc_tl_vv_crianca", "npc_tl_vv_mulher"] },
            { name: "O deserto", mobs: ["npc_tl_des_tigre", "npc_tl_des_cervo", "npc_tl_des_urso"] },
            { name: "Saqueadores", mobs: ["npc_tl_saq_batedor", "npc_tl_saq_emboscador", "npc_tl_saq_mistico"] },
            { name: "ClawMoutch - Cerimônia", mobs: ["npc_tl_claw_jovem", "npc_tl_claw_cavaleiro", "npc_tl_claw_arcanista"] }
        ],
        bosses: [
            { id: "koudra_van_time", name: "Koudra Van Time", aux: "reator_turbo" },
            { id: "npc_tl_urso_rei", name: "Urso Rei do Deserto", aux: "fruto_arvore_poder", drops: ["fruto_arvore_poder"] },
            { id: "npc_tl_mestre_saqueador", name: "Mestre dos Saqueadores", aux: "pulso_sombrio", drops: ["pulso_sombrio"] },
            { id: "latina_dustford", name: "Lalatina Dustford", aux: "diario_de_deus", drops: ["diario_de_deus"] }
        ]
    },
    {
        id: "condor", name: "Sombra do Condor", icon: "🦅", color: "#e74c3c",
        tagline: "RPG policial contemporâneo (Brasil)",
        desc: "Brasil atual. Uma investigação policial desce das ruas até o topo de um esquema, e a sombra do Condor aparece em cada pista.",
        auxPool: ["sniper_de_hans", "espingarda_maximus", "escudo_reserva"],
        arcs: [
            { name: "Ruas da Cidade", mobs: ["npc_cd_ladrao", "npc_cd_olheiro", "npc_cd_capanga_esquina"] },
            { name: "Facção do Tráfico", mobs: ["npc_cd_soldado_faccao", "npc_cd_atirador_faccao", "npc_cd_seguranca"] },
            { name: "Esquema na Polícia", mobs: ["npc_cd_policial_corrupto", "npc_cd_investigador_vendido", "npc_cd_atirador_tropa"] },
            { name: "Sombra do Condor", mobs: ["npc_cd_capanga_condor", "npc_cd_assassino_condor", "npc_cd_hacker"] }
        ],
        bosses: [
            { id: "npc_cd_lider_quadrilha", name: "Líder da Quadrilha", aux: "escudo_reserva" },
            { id: "npc_cd_matador_aluguel", name: "Matador de Aluguel", aux: "sniper_de_hans" },
            { id: "npc_cd_delegado", name: "Delegado Corrupto", aux: "espingarda_maximus", drops: ["espingarda_maximus"] },
            { id: "npc_cd_condor", name: "O Condor", aux: "espingarda_maximus", drops: ["gerador_emp"] }
        ]
    }
];

// ===== CAPÍTULO 2 =====
// Mesmos 6 mundos, outras 20 fases por mundo. Só abre quando os 6 mundos do Capítulo 1 estão 20/20.
// Arcos remixam mobs conhecidos com os NPCs novos de json/npcs.json; os chefes são escolhidos em tempo
// real entre os personagens cujo campo "world" é o mundo atual (o mesmo catálogo do banco). Cada chefe
// é só um molde: `pick` indica qual posição do pool dinâmico usar, `title` completa o nome e `stardust`
// é pago na 1ª vitória. Nada de id fixo de personagem aqui.
export const CHAPTER2 = {
    key: 'ch2',
    label: 'Capítulo 2',
    subtitle: 'Ecos da Guerra',
    bossHpMult: 2.6,       // multiplicador aplicado na vida do chefe depois do escalonamento normal
    enemyBonusPts: 6,      // pontos extras nos inimigos, além do globalStage (121..240)
    stardustPerBoss: 2,
    worlds: {
        azaroth: {
            name: 'Azaroth: Cinzas da Coroa',
            desc: 'A guerra acabou, mas o reino não sarou. Os mortos voltaram a marchar e os generais de antes agora comandam exércitos de cinza.',
            arcs: [
                { name: 'Cinzas de Azaroth', mobs: ['npc_az_goblin_batedor', 'npc_az_cavaleiro_cinzas', 'npc_az_bandido'] },
                { name: 'Peste nos Campos', mobs: ['npc_az_bruxa_peste', 'npc_az_ork_xama', 'npc_az_ork_berserker'] },
                { name: 'Valmont Renascido', mobs: ['npc_az_valmont_soldado', 'npc_az_cavaleiro_cinzas', 'npc_az_valmont_clerigo'] },
                { name: 'Coroa de Trevas', mobs: ['npc_az_sombra_rastejante', 'npc_az_bruxa_peste', 'npc_az_besta_sombria'] }
            ],
            bosses: [
                { pick: 0, title: 'General da Cinzas', aux: 'calcinha_ork', hpMult: 2.4, stardust: 2 },
                { pick: 1, title: 'Paladino da Ruína', aux: 'espada_renegado', hpMult: 2.6, stardust: 2 },
                { pick: 2, title: 'Última Linha', aux: 'escudo_reserva', hpMult: 2.8, stardust: 2 },
                { pick: 3, title: 'Rei da Guerra', aux: 'chifre_demonio', hpMult: 3.2, stardust: 3 }
            ]
        },
        silversword: {
            name: 'Silversword: A Nova Ordem',
            desc: 'A oligarquia caiu e outra ocupou o lugar. Contratos valem mais que espadas, e cada dívida não paga tem um cobrador.',
            arcs: [
                { name: 'Dívidas de Sangue', mobs: ['npc_sv_cobrador', 'npc_sv_advogado_sombra', 'npc_sv_capanga'] },
                { name: 'Milícia Privada', mobs: ['npc_sv_guarda', 'npc_sv_drone_oligarca', 'npc_sv_sargento'] },
                { name: 'Salão dos Fantasmas', mobs: ['npc_sv_nobre_duelista', 'npc_sv_advogado_sombra', 'npc_sv_guarda_costas'] },
                { name: 'Oligarquia Total', mobs: ['npc_sv_oligarca_arcano', 'npc_sv_drone_oligarca', 'npc_sv_elite_coroa'] }
            ],
            bosses: [
                { pick: 0, title: 'Mestre das Lâminas', aux: 'espada_renegado', hpMult: 2.4, stardust: 2 },
                { pick: 1, title: 'Cão da Oligarquia', aux: 'sniper_de_hans', hpMult: 2.6, stardust: 2 },
                { pick: 2, title: 'Voz de Silversword', aux: 'escudo_reserva', hpMult: 2.8, stardust: 2 },
                { pick: 3, title: 'Juiz Final', aux: 'vestes_de_gal', hpMult: 3.2, stardust: 3 }
            ]
        },
        midgard: {
            name: 'Midgard: O Inverno Longo',
            desc: 'O Senhor da Energia Sombria morreu, mas o gelo ficou. Clãs e samurais agora disputam o que sobrou de um mundo que não esquenta mais.',
            arcs: [
                { name: 'Fiordes Congelados', mobs: ['npc_mg_pescador', 'npc_mg_jotun_frost', 'npc_mg_arqueiro_fiorde'] },
                { name: 'Juramento Quebrado', mobs: ['npc_mg_viking_berserker', 'npc_mg_valkiria_corrompida', 'npc_mg_skald'] },
                { name: 'Templo Profanado', mobs: ['npc_mg_ronin', 'npc_mg_valkiria_corrompida', 'npc_mg_monge_guerreiro'] },
                { name: 'Inverno Sombrio', mobs: ['npc_mg_corrompido', 'npc_mg_jotun_frost', 'npc_mg_draugr'] }
            ],
            bosses: [
                { pick: 0, title: 'Senhor da Geada', aux: 'golem_gelo', hpMult: 2.4, stardust: 2 },
                { pick: 1, title: 'Lâmina do Norte', aux: 'espada_renegado', hpMult: 2.6, stardust: 2 },
                { pick: 2, title: 'Trovão dos Fiordes', aux: 'pulso_sombrio', hpMult: 2.8, stardust: 2 },
                { pick: 3, title: 'Eco do Tempo', aux: 'dancarino_pedras', hpMult: 3.2, stardust: 3 }
            ]
        },
        sabath: {
            name: 'Sabath: Trevas sem Fim',
            desc: 'As redomas racharam. Inquisição, Oposição e Umbra continuaram a briga, mas agora todos carregam um pouco das trevas que queriam controlar.',
            arcs: [
                { name: 'Redomas em Ruínas', mobs: ['npc_sb_sentinela', 'npc_sb_fantasma_redoma', 'npc_sb_aldeao_possuido'] },
                { name: 'Inquisição Cinzenta', mobs: ['npc_sb_inquisidor_cinzas', 'npc_sb_inquisidor_flamejante', 'npc_sb_cacador_hereges'] },
                { name: 'Oposição Caída', mobs: ['npc_sb_guerrilheiro', 'npc_sb_fantasma_redoma', 'npc_sb_guardiao_equilibrio'] },
                { name: 'Umbra Absoluta', mobs: ['npc_sb_discipulo_umbra', 'npc_sb_inquisidor_cinzas', 'npc_sb_sombra_servil'] }
            ],
            bosses: [
                { pick: 0, title: 'Emissário da Redoma', aux: 'diario_de_deus', hpMult: 2.4, stardust: 2 },
                { pick: 1, title: 'Mago das Profundezas', aux: 'pulso_sombrio', hpMult: 2.6, stardust: 2 },
                // Fase 15: o demônio em pessoa, não uma máscara escolhida do catálogo.
                { id: 'npc_sb_nidere', name: 'Nidere', charName: 'Nidere', title: 'O Demônio do Limbo', aux: 'reator_turbo', hpMult: 2.8, stardust: 2 },
                { pick: 3, title: 'Caçador de Umbra', aux: 'escudo_reserva', hpMult: 3.2, stardust: 3 }
            ]
        },
        tellus: {
            name: 'Tellus: Crônicas de Tellus',
            desc: 'Depois da cerimônia, o caminho segue com treino, feras mágicas, pactos sombrios e uma prisão injusta. Tellus mostra que até pessoas comuns podem ser perigosas.',
            arcs: [
                { name: 'Treinamento', mobs: ['npc_tl2_treinador_rude', 'npc_tl2_mercenario_vila', 'npc_tl2_lutador_mana'] },
                { name: 'A queda do mercúrio', mobs: ['npc_tl2_lobo_arcano', 'npc_tl2_corvo_feitico', 'npc_tl2_javali_runa'] },
                { name: 'Desespero', mobs: ['npc_tl2_demonio_sussurro', 'npc_tl2_demonio_garras', 'npc_tl2_demonio_sangue'] },
                { name: 'Prisão', mobs: ['npc_tl2_fiel_libertacao', 'satoru_myagi', 'elsa_letter_rin'] }
            ],
            bosses: [
                { id: 'npc_tl2_mulher_irritada', name: 'Mulher Irritada', charName: 'Mulher Irritada', title: 'Fúria Crítica', aux: 'reator_turbo', hpMult: 2.4, stardust: 2 },
                { id: 'cap', name: 'Cap, a capivara', charName: 'Cap', title: 'Fera do Mercúrio', aux: 'fruto_arvore_poder', hpMult: 2.6, stardust: 2 },
                { id: 'npc_tl2_pai_mae', name: 'Pai e Mãe', charName: 'Pai e Mãe', title: 'Pacto de Sangue', aux: 'chifre_demonio', hpMult: 2.8, stardust: 2 },
                { id: 'latina_dustford', name: 'Lalatina Dustford', charName: 'Lalatina Dustford', title: 'Cavaleira Mágica', aux: 'diario_de_deus', hpMult: 2.4, stardust: 3 }
            ]
        },
        condor: {
            name: 'Sombra do Condor: Protocolo Final',
            desc: 'O Condor não era uma pessoa: era um sistema. Com o delegado caído, a rede inteira passou a trabalhar em silêncio.',
            arcs: [
                { name: 'Cidade sob Suspensão', mobs: ['npc_cd_ladrao', 'npc_cd_agente_sombra', 'npc_cd_olheiro'] },
                { name: 'Facção Fantasma', mobs: ['npc_cd_soldado_faccao', 'npc_cd_drone_vigilancia', 'npc_cd_atirador_faccao'] },
                { name: 'Rede Corrompida', mobs: ['npc_cd_policial_corrupto', 'npc_cd_agente_sombra', 'npc_cd_investigador_vendido'] },
                { name: 'Sombra Total', mobs: ['npc_cd_capanga_condor', 'npc_cd_drone_vigilancia', 'npc_cd_hacker'] }
            ],
            bosses: [
                { pick: 0, title: 'Protocolo Condor', aux: 'gerador_emp', hpMult: 2.4, stardust: 2 },
                { pick: 1, title: 'Dono da Rua', aux: 'espingarda_maximus', hpMult: 2.6, stardust: 2 },
                { pick: 2, title: 'Modo Overdrive', aux: 'sniper_de_hans', hpMult: 3.8, stardust: 2 },
                { pick: 3, title: 'Dono do Esquema', aux: 'gerador_emp', hpMult: 4.4, stardust: 3 }
            ]
        }
    }
};

// ===== CONTEÚDO DE CADA MUNDO =====
// Meta: cada mundo tem CHARS_PER_WORLD personagens e AUX_PER_WORLD auxiliares exclusivos.
// Os auxiliares do mundo são os "drops" dos chefes dele (lá em cima, em bosses), então 6 drops = 6 auxiliares.
// Para saber o que falta, rode:  node tools/checar-mundos.mjs
export const CHARS_PER_WORLD = 10;
export const AUX_PER_WORLD = 6;

// FILIAÇÃO DOS PERSONAGENS
// O campo "world" da ficha (escolhido no criador.html ou em filiacao.html) é quem manda.
// Esta lista é só a RESERVA para fichas antigas que ainda não têm "world".
// Depois de gravar a filiação de todo mundo (filiacao.html), você pode esvaziá-la.
// ids de json/personagens.json que pertencem a cada mundo.
// Filição vem do campo "world" da ficha (que no banco já está preenchido). Nada de mapa fixo aqui.
export function worldOfChar(c) {
    const field = (c && typeof c === 'object') ? c.world : null;
    return WORLDS.find(w => w.id === field) || null;
}

// Fichas (não-NPC) do catálogo que pertencem a um mundo. NPCs são inimigos, não personagens do jogador.
// `formOnly` também fica de fora: é destino de transformação, nunca inimigo sorteado nem chefe.
export function worldChars(worldId, catalog = []) {
    return catalog.filter(c => !c.npc && !c.formOnly && worldOfChar(c)?.id === worldId);
}

// ids dos personagens de um mundo
export function worldCharIds(worldId, catalog = []) {
    return worldChars(worldId, catalog).map(c => c.id);
}

// Capítulo 2: o chefe de cada arco sai do pool DINÂMICO de personagens daquele mundo (campo "world"
// do banco). A ordem é por raridade (comum → raro → épico → lendário) e, dentro dela, por id —
// determinístico para mapa, preview, seletor, luta e tela final mostrarem sempre o mesmo chefe.
// O último chefe do mundo fica com o lendário; se faltar épico/raro (ex.: Silversword), o degrau é
// preenchido pelo melhor disponível sem gastar o lendário antes da hora.
const RARITY_STEP = { normal: 0, comum: 0, rare: 1, raro: 1, epic: 2, epico: 2, legendary: 3, lendario: 3 };
const rarityStep = (c) => RARITY_STEP[String(c?.rarity || 'normal').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')] ?? 0;
const byId = (a, b) => String(a.id).localeCompare(String(b.id));

// Escolhe 4 chefes distintos, um por degrau de raridade quando o mundo tem esse degrau.
// Se faltar épico (ou raro), usa o melhor degrau abaixo dele; o lendário fica só no último chefe.
function chapter2BossLineup(worldId, catalog) {
    const pool = worldChars(worldId, catalog).slice().sort((a, b) => rarityStep(a) - rarityStep(b) || byId(a, b));
    if (!pool.length) return [];
    const groups = [[], [], [], []];
    pool.forEach(c => groups[rarityStep(c)].push(c));
    const legendary = groups[3].shift() || null;
    const used = new Set();
    const pickFrom = (steps) => {
        for (const s of steps) {
            const found = groups[s].find(c => !used.has(c.id));
            if (found) { used.add(found.id); return found; }
        }
        // Mundo com poucas fichas: repete um chefe comum/raro antes de encostar no lendário.
        const reused = pool.find(c => rarityStep(c) < 3);
        if (reused) used.add(reused.id);
        return reused || null;
    };
    return [
        pickFrom([0]),           // comum
        pickFrom([1, 0]),        // raro (ou comum se o mundo não tiver raros)
        pickFrom([2, 1, 0]),     // épico (ou o melhor degrau disponível abaixo de lendário)
        legendary || pickFrom([2, 1, 0, 3])
    ].filter(Boolean);
}

export function resolveChapter2Boss(world, stageOrN, catalog = []) {
    const c2 = CHAPTER2.worlds[world?.id];
    if (!c2) return null;
    const n = Number(typeof stageOrN === 'object' ? stageOrN?.n : stageOrN);
    const template = c2.bosses[Math.floor((n - 1) / 5)];
    if (!template) return null;
    if (template.id) {
        const c = (Array.isArray(catalog) ? catalog : []).find(x => x.id === template.id);
        const charName = c?.name || template.charName || template.name || template.id;
        return {
            id: template.id,
            name: template.title ? `${charName}, ${template.title}` : charName,
            charName,
            title: template.title || '',
            rarity: c?.rarity || template.rarity || 'normal'
        };
    }
    const lineup = chapter2BossLineup(world.id, catalog);
    if (!lineup.length) return null;
    const pick = Math.max(0, Math.min(lineup.length - 1, Number(template.pick) || 0));
    const c = lineup[pick];
    return { id: c.id, name: template.title ? `${c.name}, ${template.title}` : c.name,
             charName: c.name, title: template.title || '', rarity: c.rarity };
}
// auxiliares exclusivos de um mundo = tudo que os chefes dele dão
export function worldOfAux(a) {
    return WORLDS.find(w => w.id === a?.world) || null;
}
export const worldAuxes = (worldId, catalog = []) => catalog.filter(a => a.world === worldId);
export const worldAuxIds = (world) => [...new Set(world.bosses.flatMap(b => b.drops || []))];

// Sobrescreve qualquer campo de uma fase. A chave é "<mundo>-<número>".
// Campos: name, enemies (3 ids), aux (id de auxiliares.json ou null), level (1-4), boss (true/false), bg (id de fundo)
// Exemplo:
//   'azaroth-3': { name: 'Emboscada Goblin', enemies: ['npc_az_goblin_batedor', 'npc_az_bandido', 'npc_az_goblin_arqueiro'], aux: null },
export const OVERRIDES = {};

// Dificuldade da IA por faixa de fase: 1-5 Fácil, 6-10 Normal, 11-15 Difícil, 16-20 Mestre.
// No Capítulo 2 o piso sobe um nível (a fase 1 já é Normal) e o teto continua Mestre.
const levelFor = (n, chapter = 1) => {
    const base = n <= 5 ? 1 : n <= 10 ? 2 : n <= 15 ? 3 : 4;
    return chapter === 2 ? Math.min(4, base + 1) : base;
};

// Montagem dos combates comuns de um arco (m0 = mais fraco ... m2 = mais forte).
//   fase 1: m0 m1 m2        fase 2: m1 m0 m2        (só tropas do arco)
//   fase 3: m2 m0 + 1 tropa do arco anterior (a mais forte)
//   fase 4: m2 m1 + 1 tropa do arco anterior (a do meio)
// No 1º arco não há "arco anterior": entram m1 e m0 no lugar. Nunca há inimigo repetido no time.
function commonTeam(mobs, prev, j) {
    switch (j) {
        case 0: return [mobs[0], mobs[1], mobs[2]];
        case 1: return [mobs[1], mobs[0], mobs[2]];
        case 2: return [mobs[2], mobs[0], prev ? prev[2] : mobs[1]];
        default: return [mobs[2], mobs[1], prev ? prev[1] : mobs[0]];
    }
}

// Cristais elementais da História: SÓ no Capítulo 2. Cada mundo tem um leque e os
// chefes/minichefes se revezam nele para os 9 elementos aparecerem nos 6 mundos.
// O cristal é pago em toda vitória (refazer a fase também rende).
export const STORY_CRYSTAL_POOL = {
    azaroth: ['Fogo', 'Trevas'], silversword: ['Luz', 'Agua'], midgard: ['Terra', 'Vento'],
    sabath: ['Trevas', 'Neutro'], tellus: ['Planta', 'Agua'], condor: ['Eletrico', 'Fogo']
};
export const STORY_CRYSTAL_GAIN = { boss: 2, miniboss: 1 };
export function storyCrystalForStage(worldId, n) {
    const pool = STORY_CRYSTAL_POOL[worldId] || [];
    if (!pool.length) return null;
    const bossIndex = Math.min(3, Math.max(0, Math.floor((Number(n) - 1) / (STAGES_PER_WORLD / 4))));
    return pool[bossIndex % pool.length];
}

export function buildStages(world, chapter = 1, catalog = []) {
    const c2 = chapter === 2 ? (CHAPTER2.worlds[world.id] || null) : null;
    const arcs = c2?.arcs || world.arcs;
    const bosses = c2?.bosses || world.bosses;
    return Array.from({ length: STAGES_PER_WORLD }, (_, i) => {
        const n = i + 1, a = Math.floor(i / 5), j = i % 5;
        const arc = arcs[a], boss = j === 4;
        const b = boss ? bosses[a] : null;
        const resolved = boss && c2 ? resolveChapter2Boss(world, n, catalog) : null;
        // Capítulo 2, fase 20: a criatura verdadeira substitui o lendário sorteado do pool
        // (em Azaroth, Behemoth em vez de "Orfeu, Rei da Guerra"). Mapa, preview, seletor,
        // luta e tela final passam a usar o mesmo nome.
        const trueForm = chapter === 2 && n === STAGES_PER_WORLD ? TRUE_FORMS[world.id] : null;
        // sem catálogo, um mob do arco segura a vaga; a luta sempre resolve com o catálogo do banco
        const bossId = trueForm?.id || resolved?.id || (boss ? (b?.id || arc.mobs[0]) : null);
        const bossName = trueForm?.name || resolved?.name || (boss ? (b?.name || b?.title || arc.name) : null);
        const prev = a > 0 ? arcs[a - 1].mobs : null;
        const base = {
            n,
            chapter,
            id: chapter === 2 ? `${world.id}-c2-${n}` : `${world.id}-${n}`,
            arc: arc.name,
            name: boss ? bossName : `${arc.name} ${j + 1}`,
            boss,
            bossId,
            bossName,
            level: levelFor(n, chapter),
            // chefe na frente, escoltado pelas duas tropas mais fortes do arco
            enemies: boss ? [bossId, arc.mobs[1], arc.mobs[2]] : commonTeam(arc.mobs, prev, j),
            // chefe usa o auxiliar próprio; fases comuns só ganham auxiliar a partir da 11
            aux: boss ? b.aux : (n > 10 ? world.auxPool[n % world.auxPool.length] : null),
            drops: [],    // artefatos sorteados por filiação do mundo ao vencer (story.js)
            bg: arc.bg || null,     // fundo da área (js/arena-bg.js); null = cai no fundo do mundo
            // Capítulo 2: vida reforçada e poeira estelar na 1ª vitória do chefe
            hpMult: boss && c2 ? (b.hpMult ?? CHAPTER2.bossHpMult) : 1,
            bonusPts: c2 ? CHAPTER2.enemyBonusPts : 0,
            stardust: boss && c2 ? (b.stardust ?? CHAPTER2.stardustPerBoss) : 0
        };
        return { ...base, ...(OVERRIDES[base.id] || {}) };
    });
}
// De onde vem um auxiliar/artefato: { world, stage, boss, random }, { mode, ... } para
// artefatos exclusivos de outros modos, ou null (inicial/sem fonte).
// Com filiação (world) no artefato, ele pode ser sorteado nas fases de chefe do mundo correspondente.
export function auxSource(auxOrId, catalog = []) {
    const aux = typeof auxOrId === 'object' ? auxOrId : catalog.find(a => a.id === auxOrId);
    if (aux?.origin === 'domination') return { mode: 'domination', regionName: aux.dominationRegionName || aux.dominationRegion || 'uma região', worldId: aux.dominationWorld };
    if (aux?.origin === 'coliseu') return { mode: 'coliseu', cycle: aux.coliseuCycle || 1 };
    if (aux?.origin === 'bosshunt') return { mode: 'bosshunt', name: aux.name || 'um chefe' };
    const world = aux ? worldOfAux(aux) : null;
    if (world) return { world, stage: null, boss: null, random: true };
    const id = typeof auxOrId === 'object' ? auxOrId?.id : auxOrId;
    for (const w of WORLDS) {
        for (let a = 0; a < w.bosses.length; a++) {
            if ((w.bosses[a].drops || []).includes(id)) return { world: w, stage: (a + 1) * 5, boss: w.bosses[a].name, random: false };
        }
    }
    return null;
}
