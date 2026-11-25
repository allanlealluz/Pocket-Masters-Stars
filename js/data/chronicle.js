// js/data/chronicle.js — a camada narrativa do Modo História.
//
// Cada mundo tem um FLUXO (a história que deveria acontecer). Algo corrói esse fluxo:
// os mesmos nomes voltam fora de ordem, o passado se repete antes de acontecer.
// Os chefes são os ARAUTOS (ou a própria boca) dessa distorção. Vencer um chefe não é
// só "passar de fase": é recolocar aquele pedaço da Crônica no lugar certo.
//
// Este arquivo é só dado + helpers. Não importa motor, não mexe em regra de batalha.
// Os ids em `bossIds` ligam o arauto ao chefe da História (npc_...) e ao do Boss Hunt (boss_...).

export const CHRONICLE = {
    premise: 'Cada mundo tem sua própria história, mas algo está interferindo nela e corrompendo tudo. Os arautos da distorção querem parar o fluxo — lutamos contra eles para que a Crônica continue andando.',

    worlds: {
        azaroth: {
            flux: 'A coroa passa de geração em geração; o reino se levanta depois de cada guerra.',
            distortion: 'O trono voltou antes do rei. Ecos de coroas antigas marcham junto com o exército atual, e os mortos ignoram a ordem dos anos.',
            heralds: [{
                name: 'Behemoth', icon: '🜏', title: 'O Que Não Escolhe Lado',
                domain: 'metade anjo, metade demônio — a mistura dos dois lados, uma força que desafia a lógica',
                face: 'Rei Demônio', bossIds: ['npc_az_rei_demonio', 'boss_rei_demonio'], stages: [20],
                line: 'Behemoth não quer o trono: quer que nenhuma coroa tenha começo nem fim.'
            }],
            // Capítulo 2, fase 20: o arauto sem máscara. A ficha jogável está em story-bosses.js.
            trueForm: {
                id: 'true_behemoth', name: 'Behemoth', title: 'A Contradição da Coroa',
                reveal: 'Cai a máscara do Rei Demônio: Behemoth é metade anjo, metade demônio — uma força que desafia a lógica da sucessão.'
            },
            restored: 'A coroa volta ao seu tempo. O rei que caiu fica caído, e o próximo herda só o reino — não os ecos.'
        },
        silversword: {
            flux: 'Oligarcas caem, outros ascendem; todos repitem a mesma luxúria com nomes trocados.',
            distortion: 'O rei voltou como monstro. Matou os sete maridos que a esposa teve depois da morte dele e espalha maldição, fraqueza e chamas. O Conselho recebeu o poder dele e virou escravo — agora replica o veneno.',
            heralds: [{
                name: 'Asmotheus', icon: '👑', title: 'O Rei Que Virou Monstro',
                domain: 'a luxúria que não aceita fim — maldição, fraqueza, chamas e um corpo que quase não é material',
                face: 'Conselho Oligarca', bossIds: ['npc_sv_conselho', 'boss_ganesha'], stages: [20],
                line: 'Asmodeus matou os sete maridos para que a esposa não tivesse outro.'
            }],
            trueForm: {
                id: 'true_asmotheus', name: 'Asmotheus', title: 'O Rei Sem Fim',
                reveal: 'O Conselho era só a máscara: o rei fez um pacto para amar a esposa por toda a eternidade, virou monstro e matou os sete maridos que vieram depois dele. Ele quase não tem corpo — fica intangível boa parte da luta, e só um Dispel arranca esse estado. Máquinas resistem à luxúria; Fofos não — eles lembram dela.'
            },
            restored: 'O pacto se desfaz. A esposa volta a ter voz e o Conselho perde o poder emprestado.'
        },
        midgard: {
            flux: 'Clãs e samurais disputam terra; todos acabam adorando a mesma fome.',
            distortion: 'O inverno não termina porque Mefyst devora a energia vital do planeta. Seus adoradores, o Senhor da Energia Sombria à frente, abrem rupturas por onde chegam personagens de outros mundos — todos corrompidos para Trevas.',
            heralds: [{
                name: 'Mefyst', icon: '🌀', title: 'A Fome Interdimensional',
                domain: 'a energia sombria que devora planetas; adoradores e rupturas que corrompem quem cruza',
                face: 'Senhor da Energia Sombria', bossIds: ['npc_mg_senhor_sombra', 'boss_mefyst'], stages: [20],
                line: 'Mefyst não veio conquistar o mundo: veio provar que ele cabe inteiro dentro da sua fome.'
            }],
            trueForm: {
                id: 'true_mefyst', name: 'Mefyst', title: 'A Fome dos Mundos',
                reveal: 'O Senhor da Energia Sombria era só o adorador que segurava a porta. Mefyst é um ser interdimensional que drena a energia vital de planetas inteiros, e abre rupturas que trazem heróis de outros mundos já corrompidos — com o tipo trocado por Trevas.'
            },
            restored: 'As rupturas se fecham. A energia do planeta volta a circular e a primavera encontra caminho.'
        },
        sabath: {
            flux: 'As redomas foram erguidas depois do demônio ancestral; Inquisição, Oposição e Umbra disputam o que fazer com as trevas.',
            distortion: 'As redomas racham para dentro e para fora. O tempo recua um segundo e o Limbo respira no intervalo — ninguém sabe mais se a batalha já aconteceu.',
            heralds: [
                {
                    name: 'Cthullu', icon: '⏳', title: 'O Devorador de Segundos',
                    domain: 'o tempo — cada segundo que você passa acordado já foi devorado por ele',
                    face: 'Mestre de Umbra', bossIds: ['boss_cthulhu', 'npc_sb_mestre_umbra'], stages: [20],
                    line: 'Cthullu dorme entre as dobras do tempo e acorda devendo-lhe todos os segundos.'
                },
                {
                    name: 'Nidere', icon: '🌑', title: 'O Demônio do Limbo',
                    domain: 'o entre-lugar — onde a redoma rachou, o Limbo respira',
                    face: 'Guardião da Redoma', bossIds: ['npc_sb_guardiao_redoma', 'npc_sb_nidere'], stages: [5],
                    line: 'Nidere não habita as trevas: habita a fresta entre elas e o mundo.'
                }
            ],
            trueForm: {
                id: 'true_cthullu', name: 'Cthullu', title: 'O Tempo Devorado',
                reveal: 'Nidere era só o hálito do Limbo na fresta da redoma. Por trás dele, Cthullu acorda devendo-lhe todos os segundos.'
            },
            restored: 'As redomas fecham na ordem certa. O tempo torna a andar para frente e o Limbo fica onde devia — entre.'
        },
        tellus: {
            flux: 'A magia atravessa Vila-velha, o deserto e a cerimônia dos grimórios; pessoas comuns tornam-se perigosas.',
            distortion: 'Nenhum arauto identificado em Tellus. Por enquanto o fluxo segue intacto — ao contrário dos outros cinco mundos.',
            heralds: [],
            restored: 'Tellus nunca saiu do seu lugar. Não há nada a realinhar por aqui.'
        },
        condor: {
            flux: 'Uma investigação avança das ruas até o topo do esquema: pista, delator, mandante.',
            distortion: 'O Condor aparece antes da pista que o denuncia. Cada relatório aponta para um crime que ainda não aconteceu.',
            heralds: [{
                name: 'Belzebu', icon: '🪶', title: 'O Senhor da Corrupção',
                domain: 'a corrupção que já sabe o desfecho e reescreve as pistas para chegar antes dele',
                face: 'O Condor', bossIds: ['npc_cd_condor', 'boss_aleph'], stages: [20],
                line: 'Belzebu não esconde o esquema: ele escreve o final antes do inquérito começar.'
            }],
            trueForm: {
                id: 'true_belzebu', name: 'Belzebu', title: 'O Final Já Escrito',
                reveal: 'O Condor era só o nome impresso no relatório. Belzebu corrompe a investigação para chegar ao desfecho antes do crime.'
            },
            restored: 'O inquérito torna a ter começo, meio e fim. O Condor é só o nome de quem já foi preso.'
        }
    }
};

export const chronicleOf = (worldId) => CHRONICLE.worlds[worldId] || null;
export const heraldsOf = (worldId) => chronicleOf(worldId)?.heralds || [];
export const heraldsAtStage = (worldId, n) => heraldsOf(worldId).filter(h => !h.stages || h.stages.includes(Number(n)));
export const heraldForBoss = (worldId, bossId) => heraldsOf(worldId).find(h => (h.bossIds || []).includes(bossId)) || null;
export const heraldNames = (heralds) => heralds.map(h => h.name).join(' + ');

// Forma verdadeira (Capítulo 2, fase 20). Tellus não tem: seu fluxo segue intacto.
export const trueFormOf = (worldId) => chronicleOf(worldId)?.trueForm || null;
export const worldsWithTrueForm = () => Object.entries(CHRONICLE.worlds)
    .filter(([, w]) => w.trueForm).map(([id]) => id);
