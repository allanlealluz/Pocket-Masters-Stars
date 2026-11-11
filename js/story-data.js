// js/story-data.js — mundos, arcos, chefes e a montagem das 20 fases de cada mundo.
// Os ids "npc_..." estão em json/npcs.json; ids "char_..." são do catálogo (personagens.json).

export const STAGES_PER_WORLD = 20;

// true = o mundo seguinte só abre depois de vencer a fase 20 do anterior
export const UNLOCK_WORLDS_IN_ORDER = true;

// Auxiliares que o jogador já tem ao começar o Modo História. Os outros vêm dos "drops" dos chefes.
// (PvP e Contra a IA continuam com todos os auxiliares liberados.)
export const STARTER_AUX = ["reator_turbo", "escudo_reserva", "dancarino_pedras", "pulso_sombrio"];

// Cada mundo tem 4 ARCOS de 5 fases. As fases 1-4 do arco são combates comuns; a 5ª é o chefe.
//   arcs    : nome do arco + os 3 inimigos comuns dele (do mais fraco ao mais forte)
//   bosses  : o chefe de cada arco (fases 5, 10, 15, 20): id, nome e auxiliar que ELE usa.
//             "drops" = auxiliares que o JOGADOR ganha ao vencer esse chefe (a 1ª vez que passa da fase).
//   auxPool : auxiliares que os inimigos comuns usam a partir da fase 11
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
        id: "mitgard", name: "Mitgard", icon: "⚡", color: "#74b9ff",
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
        desc: "Um mundo atrasado, sem tecnologia, onde a magia é a base de tudo: quem tem mana manda, quem não tem corre atrás.",
        auxPool: ["fruto_arvore_poder", "reator_turbo", "diario_de_deus"],
        arcs: [
            { name: "Vilarejos de Tellus", mobs: ["npc_tl_bandido_sem_mana", "npc_tl_aprendiz_fugitivo", "npc_tl_lobo_mana"] },
            { name: "Academia de Magia", mobs: ["npc_tl_estudante_veterano", "npc_tl_familiar", "npc_tl_monitor"] },
            { name: "Cavaleiros Mágicos", mobs: ["npc_tl_cavaleiro_aprendiz", "npc_tl_arqueiro_magico", "npc_tl_curandeiro_real"] },
            { name: "Torre dos Grimórios", mobs: ["npc_tl_mago_elite", "npc_tl_grimorio_vivo", "npc_tl_golem_runico"] }
        ],
        bosses: [
            { id: "npc_tl_aprendiz_rebelde", name: "Aprendiz Rebelde", aux: "reator_turbo" },
            { id: "npc_tl_reitor", name: "Reitor da Academia", aux: "fruto_arvore_poder", drops: ["fruto_arvore_poder"] },
            { id: "npc_tl_capitao_cavaleiros", name: "Capitão dos Cavaleiros Mágicos", aux: "fruto_arvore_poder" },
            { id: "npc_tl_mago_supremo", name: "Mago Supremo", aux: "diario_de_deus" }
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
export const WORLD_CHARS = {
    azaroth:     ['char_03', 'char_08', 'char_22', 'char_13','astral','refel_pinheiro'],                      // Nikaido, Gladus, Ashura, Hera
    silversword: ['dante_gladus'],
    mitgard:     ['char_14', 'char_18'],                                            // Rubronir Tzar, Blade Wolf
    sabath:      ['char_15', 'char_16', 'char_12', "char_19",'gusttavo'],                                 // Billy Rhodes, Bleiker, Metal Bat
    tellus:      ['char_04', 'char_05', 'char_11', 'char_06', 'char_07', 'char_21'], // Allone, Cyko, Ikki, Jason, Koudra, Ast Matter
    condor:      ['char_17', 'char_20', 'char_10']                                  // Hanzo, Jack-x, Kuai Liang
};

// Mundo de um personagem. Aceita a ficha inteira ({ id, world }) ou só o id (aí só vale a lista reserva).
// 1º o campo "world" da ficha; se não tiver (ou for de um mundo que não existe), a lista WORLD_CHARS.
export function worldOfChar(c) {
    const ch = typeof c === 'string' ? { id: c } : (c || {});
    const byField = WORLDS.find(w => w.id === ch.world);
    if (byField) return byField;
    return WORLDS.find(w => (WORLD_CHARS[w.id] || []).includes(ch.id)) || null;
}

// ids dos personagens de um mundo: os do campo "world" no catálogo + os da lista reserva.
// Passe o catálogo (lista de fichas). NPCs são ignorados (eles são inimigos, não personagens do jogador).
export function worldCharIds(worldId, catalog = []) {
    const ids = new Set();
    catalog.forEach(c => { if (!c.npc && worldOfChar(c)?.id === worldId) ids.add(c.id); });
    // reserva: ids da lista antiga que ainda não aparecem no catálogo recebido (ex.: catálogo carregando)
    if (!catalog.length) (WORLD_CHARS[worldId] || []).forEach(id => ids.add(id));
    return [...ids];
}

// auxiliares exclusivos de um mundo = tudo que os chefes dele dão
export const worldAuxIds = (world) => [...new Set(world.bosses.flatMap(b => b.drops || []))];

// Sobrescreve qualquer campo de uma fase. A chave é "<mundo>-<número>".
// Campos: name, enemies (3 ids), aux (id de auxiliares.json ou null), level (1-4), boss (true/false)
// Exemplo:
//   'azaroth-3': { name: 'Emboscada Goblin', enemies: ['npc_az_goblin_batedor', 'npc_az_bandido', 'npc_az_goblin_arqueiro'], aux: null },
export const OVERRIDES = {};

// Dificuldade da IA por faixa de fase: 1-5 Fácil, 6-10 Normal, 11-15 Difícil, 16-20 Mestre
const levelFor = (n) => (n <= 5 ? 1 : n <= 10 ? 2 : n <= 15 ? 3 : 4);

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

export function buildStages(world) {
    return Array.from({ length: STAGES_PER_WORLD }, (_, i) => {
        const n = i + 1, a = Math.floor(i / 5), j = i % 5;
        const arc = world.arcs[a], boss = j === 4;
        const b = boss ? world.bosses[a] : null;
        const prev = a > 0 ? world.arcs[a - 1].mobs : null;
        const base = {
            n,
            id: `${world.id}-${n}`,
            arc: arc.name,
            name: boss ? b.name : `${arc.name} ${j + 1}`,
            boss,
            level: levelFor(n),
            // chefe na frente, escoltado pelas duas tropas mais fortes do arco
            enemies: boss ? [b.id, arc.mobs[1], arc.mobs[2]] : commonTeam(arc.mobs, prev, j),
            // chefe usa o auxiliar próprio; fases comuns só ganham auxiliar a partir da 11
            aux: boss ? b.aux : (n > 10 ? world.auxPool[n % world.auxPool.length] : null),
            drops: boss ? (b.drops || []) : []     // auxiliares que esta fase dá ao jogador
        };
        return { ...base, ...(OVERRIDES[base.id] || {}) };
    });
}
// De onde vem um auxiliar: { world, stage, boss } ou null (inicial ou sem fonte).
export function auxSource(auxId) {
    for (const w of WORLDS) {
        for (let a = 0; a < w.bosses.length; a++) {
            if ((w.bosses[a].drops || []).includes(auxId)) return { world: w, stage: (a + 1) * 5, boss: w.bosses[a].name };
        }
    }
    return null;
}