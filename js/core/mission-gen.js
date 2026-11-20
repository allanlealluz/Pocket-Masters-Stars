// js/core/mission-gen.js — Gerador de 500+ missões diárias com variações.
//
// Cada missão é gerada a partir de templates com parâmetros variáveis (elemento, quantidade, recompensa).
// O pool resultante tem mais de 500 missões distintas, garantindo variedade diária.

const ELEMENTS = ['Fogo', 'Agua', 'Planta', 'Eletrico', 'Vento', 'Terra', 'Trevas', 'Luz', 'Neutro'];
const ELEMENT_NAMES = { Fogo: 'Fogo', Agua: 'Água', Planta: 'Planta', Eletrico: 'Elétrico', Vento: 'Vento', Terra: 'Terra', Trevas: 'Trevas', Luz: 'Luz', Neutro: 'Neutro' };
const ELEMENT_EMOJI = { Fogo: '🔥', Agua: '💧', Planta: '🌿', Eletrico: '⚡', Vento: '🌪️', Terra: '🪨', Trevas: '🌑', Luz: '✨', Neutro: '⚪' };

const TEMPLATES = [];

// Helper to add a batch of missions
function addBatch(type, items) {
    for (const item of items) TEMPLATES.push({ type, ...item });
}

// ---------- Vitórias genéricas ----------
addBatch('wins', [
    { id: 'win1', title: 'Primeira vitória', desc: 'Vença 1 batalha.', target: 1, reward: { coins: 35 } },
    { id: 'win2', title: 'Duas vitórias', desc: 'Vença 2 batalhas.', target: 2, reward: { coins: 55 } },
    { id: 'win3', title: 'Três vitórias', desc: 'Vença 3 batalhas.', target: 3, reward: { coins: 85 } },
    { id: 'win4', title: 'Quatro vitórias', desc: 'Vença 4 batalhas.', target: 4, reward: { coins: 110 } },
    { id: 'win5', title: 'Cinco vitórias', desc: 'Vença 5 batalhas.', target: 5, reward: { coins: 140 } },
    { id: 'win6', title: 'Seis vitórias', desc: 'Vença 6 batalhas.', target: 6, reward: { coins: 160 } },
    { id: 'win7', title: 'Sete vitórias', desc: 'Vença 7 batalhas.', target: 7, reward: { coins: 185 } },
    { id: 'win8', title: 'Oito vitórias', desc: 'Vença 8 batalhas.', target: 8, reward: { coins: 210 } },
    { id: 'win9', title: 'Nove vitórias', desc: 'Vença 9 batalhas.', target: 9, reward: { coins: 235 } },
    { id: 'win10', title: 'Dez vitórias', desc: 'Vença 10 batalhas.', target: 10, reward: { coins: 280, stardust: 1 } },
    { id: 'win12', title: 'Doze vitórias', desc: 'Vença 12 batalhas.', target: 12, reward: { coins: 340, stardust: 2 } },
    { id: 'win15', title: 'Quinze vitórias', desc: 'Vença 15 batalhas.', target: 15, reward: { coins: 420, stardust: 2 } },
    { id: 'win20', title: 'Vinte vitórias', desc: 'Vença 20 batalhas.', target: 20, reward: { coins: 600, stardust: 3 } },
    { id: 'win25', title: 'Vinte e cinco vitórias', desc: 'Vença 25 batalhas (difícil).', target: 25, reward: { coins: 800, stardust: 4 } },
    { id: 'win30', title: 'Trinta vitórias', desc: 'Vença 30 batalhas (muito difícil).', target: 30, reward: { coins: 1000, stardust: 5 } },
]);

// ---------- Chefes ----------
addBatch('boss', [
    { id: 'boss1', title: 'Derrotar um chefe', desc: 'Vença 1 batalha de chefe.', target: 1, reward: { coins: 120, stardust: 1 } },
    { id: 'boss2', title: 'Dois chefes', desc: 'Vença 2 batalhas de chefe.', target: 2, reward: { coins: 220, stardust: 2 } },
    { id: 'boss3', title: 'Três chefes', desc: 'Vença 3 batalhas de chefe.', target: 3, reward: { coins: 350, stardust: 2 } },
    { id: 'boss5', title: 'Cinco chefes', desc: 'Vença 5 batalhas de chefe.', target: 5, reward: { coins: 600, stardust: 4 } },
    { id: 'boss7', title: 'Sete chefes', desc: 'Vença 7 batalhas de chefe (difícil).', target: 7, reward: { coins: 850, stardust: 5 } },
    { id: 'boss10', title: 'Dez chefes', desc: 'Vença 10 batalhas de chefe (muito difícil).', target: 10, reward: { coins: 1200, stardust: 7 } },
]);

// ---------- Invasões ----------
addBatch('raid', [
    { id: 'raid1', title: 'Invasor', desc: 'Vença 1 invasão a outra Fortaleza.', target: 1, reward: { coins: 160, stardust: 1 } },
    { id: 'raid2', title: 'Invasor duplo', desc: 'Vença 2 invasões.', target: 2, reward: { coins: 280, stardust: 2 } },
    { id: 'raid3', title: 'Invasor triplo', desc: 'Vença 3 invasões.', target: 3, reward: { coins: 420, stardust: 2 } },
    { id: 'raid5', title: 'Invasor experiente', desc: 'Vença 5 invasões.', target: 5, reward: { coins: 700, stardust: 4 } },
    { id: 'raid7', title: 'Conquistador de fortalezas', desc: 'Vença 7 invasões (difícil).', target: 7, reward: { coins: 1000, stardust: 5 } },
    { id: 'raid10', title: 'Senhor das invasões', desc: 'Vença 10 invasões (muito difícil).', target: 10, reward: { coins: 1400, stardust: 7 } },
]);

// ---------- Coliseu ----------
addBatch('coliseu', [
    { id: 'col1', title: 'Gladiador', desc: 'Vença 1 luta no Coliseu.', target: 1, reward: { coins: 60 } },
    { id: 'col2', title: 'Gladiador duplo', desc: 'Vença 2 lutas no Coliseu.', target: 2, reward: { coins: 100 } },
    { id: 'col3', title: 'Gladiador triplo', desc: 'Vença 3 lutas no Coliseu.', target: 3, reward: { coins: 150 } },
    { id: 'col5', title: 'Campeão do Coliseu', desc: 'Vença 5 lutas no Coliseu.', target: 5, reward: { coins: 280, stardust: 1 } },
    { id: 'col10', title: 'Lenda do Coliseu', desc: 'Vença 10 lutas no Coliseu.', target: 10, reward: { coins: 550, stardust: 3 } },
    { id: 'col15', title: 'Mito do Coliseu', desc: 'Vença 15 lutas no Coliseu (difícil).', target: 15, reward: { coins: 850, stardust: 4 } },
    { id: 'col20', title: 'Deus do Coliseu', desc: 'Vença 20 lutas no Coliseu (muito difícil).', target: 20, reward: { coins: 1200, stardust: 6 } },
]);

// ---------- Poeira estelar ----------
addBatch('stardust', [
    { id: 'sd1', title: 'Poeira Estelar', desc: 'Ganhe 1 poeira estelar.', target: 1, reward: { coins: 80, stardust: 1 } },
    { id: 'sd2', title: 'Duas poeiras', desc: 'Ganhe 2 poeiras estelares.', target: 2, reward: { coins: 140, stardust: 2 } },
    { id: 'sd3', title: 'Três poeiras', desc: 'Ganhe 3 poeiras estelares.', target: 3, reward: { coins: 220, stardust: 2 } },
    { id: 'sd5', title: 'Colecionador de poeira', desc: 'Ganhe 5 poeiras estelares.', target: 5, reward: { coins: 400, stardust: 4 } },
    { id: 'sd7', title: 'Caçador estelar', desc: 'Ganhe 7 poeiras estelares (difícil).', target: 7, reward: { coins: 600, stardust: 5 } },
    { id: 'sd10', title: 'Constelação viva', desc: 'Ganhe 10 poeiras estelares (muito difícil).', target: 10, reward: { coins: 900, stardust: 7 } },
]);

// ---------- Elementos (variações por elemento e quantidade) ----------
const ELEMENT_TARGETS = [2, 3, 5, 7, 10, 15];
for (const el of ELEMENTS) {
    const name = ELEMENT_NAMES[el];
    const emoji = ELEMENT_EMOJI[el];
    for (const t of ELEMENT_TARGETS) {
        const reward = t <= 3 ? { coins: t * 30 }
            : t <= 5 ? { coins: t * 35, stardust: 1 }
            : t <= 7 ? { coins: t * 40, stardust: 1 }
            : t <= 10 ? { coins: t * 45, stardust: 2 }
            : { coins: t * 50, stardust: 3 };
        const hard = t >= 15 ? ' (difícil)' : '';
        TEMPLATES.push({
            id: `elem_${el.toLowerCase()}_${t}`,
            title: `${emoji} Poder de ${name}${t >= 15 ? ' Supremo' : ''}`,
            desc: `Vença ${t} luta(s) usando pelo menos 1 personagem de ${name}${hard}.`,
            type: 'element',
            element: el,
            target: t,
            reward
        });
    }
}

// ---------- Missões compostas (múltiplos requisitos) ----------
const COMPOSITE = [
    { id: 'comp_win3_boss1', title: 'Guerreiro e Chefe', desc: 'Vença 3 lutas e 1 batalha de chefe.', type: 'composite', targets: { wins: 3, boss: 1 }, target: 4, reward: { coins: 150, stardust: 1 } },
    { id: 'comp_win5_raid1', title: 'Conquistador', desc: 'Vença 5 lutas e 1 invasão.', type: 'composite', targets: { wins: 5, raid: 1 }, target: 6, reward: { coins: 200, stardust: 1 } },
    { id: 'comp_win3_col2', title: 'Gladiador de Fogo', desc: 'Vença 3 lutas e 2 no Coliseu.', type: 'composite', targets: { wins: 3, coliseu: 2 }, target: 5, reward: { coins: 180 } },
    { id: 'comp_boss2_raid1', title: 'Caçador de Chefes', desc: 'Vença 2 chefes e 1 invasão.', type: 'composite', targets: { boss: 2, raid: 1 }, target: 3, reward: { coins: 300, stardust: 2 } },
    { id: 'comp_win10_sd2', title: 'Veterano Estelar', desc: 'Vença 10 lutas e ganhe 2 poeiras.', type: 'composite', targets: { wins: 10, stardust: 2 }, target: 12, reward: { coins: 350, stardust: 2 } },
];

// Generate composite missions for each element
for (const el of ELEMENTS) {
    const name = ELEMENT_NAMES[el];
    const emoji = ELEMENT_EMOJI[el];
    COMPOSITE.push({
        id: `comp_elem_${el.toLowerCase()}_win3`,
        title: `${emoji} Mestre de ${name}`,
        desc: `Vença 3 lutas com ${name} e 1 batalha de chefe.`,
        type: 'composite',
        targets: { element: 3, boss: 1 },
        element: el,
        target: 4,
        reward: { coins: 200, stardust: 1 }
    });
}
addBatch('composite', COMPOSITE);

// ---------- Missões de treino ----------
addBatch('training', [
    { id: 'train1', title: 'Treinador', desc: 'Treine 1 personagem.', target: 1, reward: { coins: 30 } },
    { id: 'train2', title: 'Treinador duplo', desc: 'Treine 2 personagens.', target: 2, reward: { coins: 50 } },
    { id: 'train3', title: 'Treinador triplo', desc: 'Treine 3 personagens.', target: 3, reward: { coins: 80 } },
    { id: 'train5', title: 'Mestre treinador', desc: 'Treine 5 personagens.', target: 5, reward: { coins: 150, stardust: 1 } },
]);

// ---------- Missões de cofre ----------
addBatch('vault', [
    { id: 'vault10', title: 'Cofre cheio', desc: 'Deposite 10 moedas no cofre.', target: 10, reward: { coins: 15 } },
    { id: 'vault50', title: 'Cofre robusto', desc: 'Deposite 50 moedas no cofre.', target: 50, reward: { coins: 30 } },
    { id: 'vault100', title: 'Cofre cheio', desc: 'Deposite 100 moedas no cofre.', target: 100, reward: { coins: 60 } },
    { id: 'vault500', title: 'Cofre lendário', desc: 'Deposite 500 moedas no cofre.', target: 500, reward: { coins: 200, stardust: 1 } },
]);

// ---------- Missões de guardiões ----------
addBatch('guards', [
    { id: 'guard1', title: 'Primeiro guardião', desc: 'Defina 1 guardião na Fortaleza.', target: 1, reward: { coins: 20 } },
    { id: 'guard2', title: 'Dois guardiões', desc: 'Defina 2 guardiões na Fortaleza.', target: 2, reward: { coins: 35 } },
    { id: 'guard3', title: 'Fortaleza defendida', desc: 'Defina 3 guardiões na Fortaleza.', target: 3, reward: { coins: 60 } },
]);

// ---------- Missões de skins ----------
addBatch('skins', [
    { id: 'skin1', title: 'Estiloso', desc: 'Compre 1 skin.', target: 1, reward: { coins: 50 } },
    { id: 'skin2', title: 'Colecionador de skins', desc: 'Compre 2 skins.', target: 2, reward: { coins: 100, stardust: 1 } },
    { id: 'skin3', title: 'Guarda-roupa cheio', desc: 'Compre 3 skins.', target: 3, reward: { coins: 200, stardust: 2 } },
]);

// ---------- Missões de auxiliares ----------
addBatch('aux', [
    { id: 'aux1', title: 'Artefato equipado', desc: 'Equipe 1 artefato.', target: 1, reward: { coins: 25 } },
    { id: 'aux2', title: 'Dois artefatos', desc: 'Equipe 2 artefatos.', target: 2, reward: { coins: 40 } },
    { id: 'aux3', title: 'Três artefatos', desc: 'Equipe 3 artefatos.', target: 3, reward: { coins: 60 } },
    { id: 'aux4', title: 'Quatro artefatos', desc: 'Equipe 4 artefatos.', target: 4, reward: { coins: 100 } },
]);

// ---------- Missões de nível ----------
const LEVEL_TARGETS = [5, 10, 15, 20, 30, 50];
for (const lv of LEVEL_TARGETS) {
    TEMPLATES.push({
        id: `level_${lv}`,
        title: `Nível ${lv}`,
        desc: `Alcance nível ${lv} com um personagem.`,
        type: 'level',
        target: lv,
        reward: lv <= 10 ? { coins: 50 } : lv <= 20 ? { coins: 100, stardust: 1 } : { coins: 200, stardust: 2 }
    });
}

// ---------- Missões de switch (troca de personagem) ----------
addBatch('switch', [
    { id: 'sw5', title: 'Troca rápida', desc: 'Troque de personagem 5 vezes em batalha.', target: 5, reward: { coins: 30 } },
    { id: 'sw10', title: 'Troca experiente', desc: 'Troque de personagem 10 vezes em batalha.', target: 10, reward: { coins: 60 } },
    { id: 'sw20', title: 'Mestre das trocas', desc: 'Troque de personagem 20 vezes em batalha.', target: 20, reward: { coins: 120 } },
]);

// ---------- Missões de skills usadas ----------
addBatch('skilluse', [
    { id: 'sk10', title: 'Habilidoso', desc: 'Use 10 habilidades em batalha.', target: 10, reward: { coins: 30 } },
    { id: 'sk25', title: 'Habilidoso experiente', desc: 'Use 25 habilidades em batalha.', target: 25, reward: { coins: 60 } },
    { id: 'sk50', title: 'Mestre das habilidades', desc: 'Use 50 habilidades em batalha.', target: 50, reward: { coins: 120, stardust: 1 } },
    { id: 'sk100', title: 'Lenda das habilidades', desc: 'Use 100 habilidades em batalha.', target: 100, reward: { coins: 250, stardust: 2 } },
]);

// ---------- Missões de vitória sem trocar ----------
addBatch('notroca', [
    { id: 'nt3', title: 'Sem trocar', desc: 'Vença 3 batalhas sem trocar de personagem.', target: 3, reward: { coins: 60 } },
    { id: 'nt5', title: 'Fiel ao primeiro', desc: 'Vença 5 batalhas sem trocar de personagem.', target: 5, reward: { coins: 100, stardust: 1 } },
]);

// ---------- Missões de vitória por elemento combinado ----------
const COMBO_ELEMENTS = [
    ['Fogo', 'Agua'], ['Fogo', 'Planta'], ['Agua', 'Planta'], ['Eletrico', 'Vento'],
    ['Terra', 'Trevas'], ['Luz', 'Neutro'], ['Fogo', 'Terra'], ['Agua', 'Vento'],
];
for (const [e1, e2] of COMBO_ELEMENTS) {
    TEMPLATES.push({
        id: `combo_${e1.toLowerCase()}_${e2.toLowerCase()}`,
        title: `${ELEMENT_EMOJI[e1]}${ELEMENT_EMOJI[e2]} Dupla Elemental`,
        desc: `Vença 3 lutas com personagens de ${ELEMENT_NAMES[e1]} e ${ELEMENT_NAMES[e2]}.`,
        type: 'combo',
        elements: [e1, e2],
        target: 3,
        reward: { coins: 80, stardust: 1 }
    });
}

// ---------- Missões de IA ----------
addBatch('ai', [
    { id: 'ai3', title: 'Contra a IA', desc: 'Vença 3 lutas contra a IA.', target: 3, reward: { coins: 70 } },
    { id: 'ai5', title: 'Domínio da IA', desc: 'Vença 5 lutas contra a IA.', target: 5, reward: { coins: 120, stardust: 1 } },
    { id: 'ai10', title: 'Mestre da IA', desc: 'Vença 10 lutas contra a IA.', target: 10, reward: { coins: 240, stardust: 2 } },
    { id: 'ai15', title: 'Pesadelo da IA', desc: 'Vença 15 lutas contra a IA (difícil).', target: 15, reward: { coins: 380, stardust: 3 } },
    { id: 'ai20', title: 'Exterminador da IA', desc: 'Vença 20 lutas contra a IA (muito difícil).', target: 20, reward: { coins: 550, stardust: 4 } },
]);

// ---------- Missões de PvP ----------
addBatch('pvp', [
    { id: 'pvp1', title: 'Duelista', desc: 'Vença 1 luta PvP.', target: 1, reward: { coins: 60 } },
    { id: 'pvp3', title: 'Duelista experiente', desc: 'Vença 3 lutas PvP.', target: 3, reward: { coins: 120, stardust: 1 } },
    { id: 'pvp5', title: 'Mestre PvP', desc: 'Vença 5 lutas PvP.', target: 5, reward: { coins: 250, stardust: 2 } },
]);

// ---------- Missões de boss hunt ----------
addBatch('bosshunt', [
    { id: 'bh1', title: 'Caçador de chefes', desc: 'Complete 1 Boss Hunt.', target: 1, reward: { coins: 150, stardust: 1 } },
    { id: 'bh2', title: 'Caçador experiente', desc: 'Complete 2 Boss Hunts.', target: 2, reward: { coins: 280, stardust: 2 } },
    { id: 'bh3', title: 'Caçador lendário', desc: 'Complete 3 Boss Hunts.', target: 3, reward: { coins: 450, stardust: 3 } },
    { id: 'bh5', title: 'Aniquilador de chefes', desc: 'Complete 5 Boss Hunts (difícil).', target: 5, reward: { coins: 750, stardust: 4 } },
    { id: 'bh7', title: 'Pesadelo dos chefes', desc: 'Complete 7 Boss Hunts (muito difícil).', target: 7, reward: { coins: 1100, stardust: 6 } },
]);

// ---------- Missões de historia ----------
addBatch('historia', [
    { id: 'hist1', title: 'Aventureiro', desc: 'Complete 1 fase do Modo História.', target: 1, reward: { coins: 50 } },
    { id: 'hist3', title: 'Explorador', desc: 'Complete 3 fases do Modo História.', target: 3, reward: { coins: 120 } },
    { id: 'hist5', title: 'Herói da história', desc: 'Complete 5 fases do Modo História.', target: 5, reward: { coins: 200, stardust: 1 } },
]);

// ---------- Missões de loja ----------
addBatch('shop', [
    { id: 'shop1', title: 'Comprador', desc: 'Compre 1 baú na loja.', target: 1, reward: { coins: 20 } },
    { id: 'shop3', title: 'Comprador frequente', desc: 'Compre 3 baús na loja.', target: 3, reward: { coins: 50 } },
    { id: 'shop5', title: 'Comprador VIP', desc: 'Compre 5 baús na loja.', target: 5, reward: { coins: 100, stardust: 1 } },
]);

// ---------- Missões de fortaleza ----------
addBatch('fortress', [
    { id: 'fort1', title: 'Defensor', desc: 'Defenda sua Fortaleza de 1 invasão.', target: 1, reward: { coins: 40 } },
    { id: 'fort3', title: 'Fortaleza inexpugnável', desc: 'Defenda sua Fortaleza de 3 invasões.', target: 3, reward: { coins: 120, stardust: 1 } },
    { id: 'fort_vault', title: 'Cofre cheio', desc: 'Tenha 500 moedas no cofre.', target: 500, reward: { coins: 100 } },
]);

// ---------- Missões de coleção ----------
addBatch('collection', [
    { id: 'colec10', title: 'Colecionador', desc: 'Tenha 10 personagens na coleção.', target: 10, reward: { coins: 50 } },
    { id: 'colec20', title: 'Colecionador experiente', desc: 'Tenha 20 personagens na coleção.', target: 20, reward: { coins: 100 } },
    { id: 'colec30', title: 'Colecionador mestre', desc: 'Tenha 30 personagens na coleção.', target: 30, reward: { coins: 200, stardust: 1 } },
    { id: 'colec50', title: 'Colecionador lendário', desc: 'Tenha 50 personagens na coleção.', target: 50, reward: { coins: 400, stardust: 2 } },
]);

// ---------- Missões de raridade ----------
const RARITY_NAMES = { normal: 'Comum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };
for (const r of ['normal', 'rare', 'epic', 'legendary']) {
    TEMPLATES.push({
        id: `rarity_${r}`,
        title: `${RARITY_NAMES[r]} colecionador`,
        desc: `Vença 3 lutas usando um personagem ${RARITY_NAMES[r]}.`,
        type: 'rarity',
        rarity: r,
        target: 3,
        reward: r === 'legendary' ? { coins: 150, stardust: 2 } : r === 'epic' ? { coins: 100, stardust: 1 } : { coins: 60 }
    });
}

// ---------- Missões de papel/role ----------
const ROLES = ['Fofo', 'Heroi', 'Magico', 'Selvagem', 'Lutador', 'Mecanico'];
const ROLE_NAMES = { Fofo: 'Fofo', Heroi: 'Herói', Magico: 'Mágico', Selvagem: 'Selvagem', Lutador: 'Lutador', Mecanico: 'Mecânico' };
for (const role of ROLES) {
    TEMPLATES.push({
        id: `role_${role.toLowerCase()}`,
        title: `${ROLE_NAMES[role]} em ação`,
        desc: `Vença 3 lutas usando um personagem ${ROLE_NAMES[role]}.`,
        type: 'role',
        role: role,
        target: 3,
        reward: { coins: 60 }
    });
}

// ---------- Missões de energia ----------
addBatch('energy', [
    { id: 'en50', title: 'Energia eficiente', desc: 'Vença 3 lutas sem ficar sem energia.', target: 3, reward: { coins: 50 } },
    { id: 'en100', title: 'Energia máxima', desc: 'Vença 5 lutas com energia acima de 50.', target: 5, reward: { coins: 80 } },
]);

// ---------- Missões de derrota (recuperação) ----------
addBatch('recovery', [
    { id: 'rec1', title: 'Virada', desc: 'Vença 1 luta depois de perder um personagem.', target: 1, reward: { coins: 40 } },
    { id: 'rec3', title: 'Virada tripla', desc: 'Vença 3 lutas depois de perder um personagem.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de dano ----------
addBatch('damage', [
    { id: 'dmg100', title: 'Golpe forte', desc: 'Cause 100 de dano em uma única luta.', target: 100, reward: { coins: 30 } },
    { id: 'dmg500', title: 'Destruidor', desc: 'Cause 500 de dano em uma única luta.', target: 500, reward: { coins: 80 } },
    { id: 'dmg1000', title: 'Aniquilador', desc: 'Cause 1000 de dano em uma única luta.', target: 1000, reward: { coins: 150, stardust: 1 } },
]);

// ---------- Missões de cura ----------
addBatch('heal', [
    { id: 'heal50', title: 'Curandeiro', desc: 'Cure 50 HP em uma única luta.', target: 50, reward: { coins: 30 } },
    { id: 'heal100', title: 'Curandeiro experiente', desc: 'Cure 100 HP em uma única luta.', target: 100, reward: { coins: 60 } },
    { id: 'heal200', title: 'Mestre curandeiro', desc: 'Cure 200 HP em uma única luta.', target: 200, reward: { coins: 120, stardust: 1 } },
]);

// ---------- Missões de escudo ----------
addBatch('shield', [
    { id: 'sh1', title: 'Escudo ativo', desc: 'Use escudo 3 vezes em batalha.', target: 3, reward: { coins: 30 } },
    { id: 'sh5', title: 'Mestre do escudo', desc: 'Use escudo 5 vezes em batalha.', target: 5, reward: { coins: 60 } },
]);

// ---------- Missões de contra-ataque ----------
addBatch('counter', [
    { id: 'ct1', title: 'Contra-ataque', desc: 'Use contra-ataque 3 vezes em batalha.', target: 3, reward: { coins: 30 } },
    { id: 'ct5', title: 'Mestre do contra-ataque', desc: 'Use contra-ataque 5 vezes em batalha.', target: 5, reward: { coins: 60 } },
]);

// ---------- Missões de esquiva ----------
addBatch('dodge', [
    { id: 'dg3', title: 'Esquivo', desc: 'Esquive 3 ataques em uma única luta.', target: 3, reward: { coins: 30 } },
    { id: 'dg5', title: 'Mestre da esquiva', desc: 'Esquive 5 ataques em uma única luta.', target: 5, reward: { coins: 60 } },
]);

// ---------- Missões de crítico ----------
addBatch('crit', [
    { id: 'cr3', title: 'Crítico', desc: 'Acerte 3 críticos em uma única luta.', target: 3, reward: { coins: 30 } },
    { id: 'cr5', title: 'Mestre do crítico', desc: 'Acerte 5 críticos em uma única luta.', target: 5, reward: { coins: 60 } },
]);

// ---------- Missões de veneno ----------
addBatch('toxic', [
    { id: 'tx3', title: 'Envenenador', desc: 'Aplique veneno 3 vezes em batalha.', target: 3, reward: { coins: 30 } },
    { id: 'tx5', title: 'Mestre do veneno', desc: 'Aplique veneno 5 vezes em batalha.', target: 5, reward: { coins: 60 } },
]);

// ---------- Missões de roubo ----------
addBatch('steal', [
    { id: 'st1', title: 'Ladrão', desc: 'Roube 1 habilidade em batalha.', target: 1, reward: { coins: 40 } },
    { id: 'st3', title: 'Ladrão experiente', desc: 'Roube 3 habilidades em batalha.', target: 3, reward: { coins: 80 } },
    { id: 'st5', title: 'Mestre do roubo', desc: 'Roube 5 habilidades em batalha.', target: 5, reward: { coins: 150, stardust: 1 } },
]);

// ---------- Missões de transformação ----------
addBatch('transform', [
    { id: 'tf1', title: 'Transformador', desc: 'Use transformação 1 vez em batalha.', target: 1, reward: { coins: 40 } },
    { id: 'tf3', title: 'Mestre da transformação', desc: 'Use transformação 3 vezes em batalha.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de invocação ----------
addBatch('summon', [
    { id: 'sm1', title: 'Invocador', desc: 'Invoque 1 boneco em batalha.', target: 1, reward: { coins: 30 } },
    { id: 'sm3', title: 'Mestre da invocação', desc: 'Invoque 3 bonecos em batalha.', target: 3, reward: { coins: 80 } },
]);

// ---------- Missões de reviver ----------
addBatch('revive', [
    { id: 'rv1', title: 'Ressurreição', desc: 'Reviva 1 personagem em batalha.', target: 1, reward: { coins: 50 } },
    { id: 'rv2', title: 'Mestre da ressurreição', desc: 'Reviva 2 personagens em batalha.', target: 2, reward: { coins: 100, stardust: 1 } },
]);

// ---------- Missões de chamas ----------
addBatch('flames', [
    { id: 'fl3', title: 'Piromaníaco', desc: 'Aplique chamas 3 vezes em batalha.', target: 3, reward: { coins: 40 } },
    { id: 'fl5', title: 'Mestre das chamas', desc: 'Aplique chamas 5 vezes em batalha.', target: 5, reward: { coins: 80 } },
]);

// ---------- Missões de controle mental ----------
addBatch('controle', [
    { id: 'cm1', title: 'Controlador', desc: 'Use controle mental 1 vez em batalha.', target: 1, reward: { coins: 50 } },
    { id: 'cm3', title: 'Mestre do controle', desc: 'Use controle mental 3 vezes em batalha.', target: 3, reward: { coins: 120, stardust: 1 } },
]);

// ---------- Missões de foco ----------
addBatch('focus', [
    { id: 'fc1', title: 'Focado', desc: 'Use foco 1 vez em batalha.', target: 1, reward: { coins: 40 } },
    { id: 'fc3', title: 'Mestre do foco', desc: 'Use foco 3 vezes em batalha.', target: 3, reward: { coins: 80 } },
]);

// ---------- Missões de eficiência ----------
addBatch('efficiency', [
    { id: 'ef1', title: 'Eficiente', desc: 'Use eficiência 1 vez em batalha.', target: 1, reward: { coins: 40 } },
    { id: 'ef3', title: 'Mestre da eficiência', desc: 'Use eficiência 3 vezes em batalha.', target: 3, reward: { coins: 80 } },
]);

// ---------- Missões de despertar ----------
addBatch('awaken', [
    { id: 'aw1', title: 'Despertar', desc: 'Use um despertar 1 vez em batalha.', target: 1, reward: { coins: 30 } },
    { id: 'aw5', title: 'Mestre do despertar', desc: 'Use despertares 5 vezes em batalha.', target: 5, reward: { coins: 80 } },
]);

// ---------- Missões de auxiliar ----------
addBatch('auxuse', [
    { id: 'auxu1', title: 'Artefato ativado', desc: 'Ative um artefato 1 vez em batalha.', target: 1, reward: { coins: 30 } },
    { id: 'auxu3', title: 'Mestre dos artefatos', desc: 'Ative artefatos 3 vezes em batalha.', target: 3, reward: { coins: 80 } },
]);

// ---------- Missões de drop ----------
addBatch('drop', [
    { id: 'drop1', title: 'Coletor', desc: 'Colete 1 drop em batalha.', target: 1, reward: { coins: 20 } },
    { id: 'drop3', title: 'Coletor experiente', desc: 'Colete 3 drops em batalha.', target: 3, reward: { coins: 50 } },
    { id: 'drop5', title: 'Mestre dos drops', desc: 'Colete 5 drops em batalha.', target: 5, reward: { coins: 80 } },
]);

// ---------- Missões de tempo ----------
addBatch('time', [
    { id: 't30', title: 'Rápido', desc: 'Vença uma batalha em menos de 30 segundos.', target: 1, reward: { coins: 40 } },
    { id: 't60', title: 'Veloz', desc: 'Vença uma batalha em menos de 60 segundos.', target: 1, reward: { coins: 30 } },
    { id: 't120', title: 'Paciente', desc: 'Vença uma batalha que dure mais de 2 minutos.', target: 1, reward: { coins: 50 } },
]);

// ---------- Missões de sobrevivência ----------
addBatch('survival', [
    { id: 'sv1', title: 'Sobrevivente', desc: 'Vença 1 luta com menos de 10% de vida.', target: 1, reward: { coins: 50 } },
    { id: 'sv3', title: 'Sobrevivente triplo', desc: 'Vença 3 lutas com menos de 10% de vida.', target: 3, reward: { coins: 120, stardust: 1 } },
]);

// ---------- Missões de invencibilidade ----------
addBatch('invincible', [
    { id: 'inv1', title: 'Invencível', desc: 'Vença 1 luta sem perder nenhum personagem.', target: 1, reward: { coins: 40 } },
    { id: 'inv3', title: 'Invencível triplo', desc: 'Vença 3 lutas sem perder nenhum personagem.', target: 3, reward: { coins: 100, stardust: 1 } },
]);

// ---------- Missões de combo de elementos ----------
const ELEMENT_COMBOS = [
    { elements: ['Fogo', 'Agua', 'Planta'], name: 'Trindade Elemental' },
    { elements: ['Eletrico', 'Vento', 'Terra'], name: 'Forças da Natureza' },
    { elements: ['Trevas', 'Luz', 'Neutro'], name: 'Balanço Cósmico' },
];
for (const combo of ELEMENT_COMBOS) {
    TEMPLATES.push({
        id: `combo3_${combo.elements.join('_').toLowerCase()}`,
        title: combo.name,
        desc: `Vença 3 lutas usando personagens de ${combo.elements.map(e => ELEMENT_NAMES[e]).join(', ')}.`,
        type: 'combo3',
        elements: combo.elements,
        target: 3,
        reward: { coins: 150, stardust: 2 }
    });
}

// ---------- Missões de vitória com equipe completa ----------
addBatch('fullteam', [
    { id: 'ft1', title: 'Equipe completa', desc: 'Vença 1 luta com 3 personagens.', target: 1, reward: { coins: 30 } },
    { id: 'ft3', title: 'Equipe completa triplo', desc: 'Vença 3 lutas com 3 personagens.', target: 3, reward: { coins: 80 } },
]);

// ---------- Missões de vitória com 1 personagem ----------
addBatch('solo', [
    { id: 'solo1', title: 'Solo', desc: 'Vença 1 luta usando apenas 1 personagem.', target: 1, reward: { coins: 50 } },
    { id: 'solo3', title: 'Solo triplo', desc: 'Vença 3 lutas usando apenas 1 personagem.', target: 3, reward: { coins: 120, stardust: 1 } },
]);

// ---------- Missões de vitória com 2 personagens ----------
addBatch('duo', [
    { id: 'duo1', title: 'Dupla', desc: 'Vença 1 luta usando 2 personagens.', target: 1, reward: { coins: 30 } },
    { id: 'duo3', title: 'Dupla triplo', desc: 'Vença 3 lutas usando 2 personagens.', target: 3, reward: { coins: 80 } },
]);

// ---------- Missões de moedas ganhas ----------
addBatch('coins', [
    { id: 'coin50', title: 'Rico', desc: 'Ganhe 50 moedas em uma única batalha.', target: 50, reward: { coins: 20 } },
    { id: 'coin100', title: 'Milionário', desc: 'Ganhe 100 moedas em uma única batalha.', target: 100, reward: { coins: 40 } },
    { id: 'coin200', title: 'Magnata', desc: 'Ganhe 200 moedas em uma única batalha.', target: 200, reward: { coins: 80, stardust: 1 } },
]);

// ---------- Missões de moedas gastas ----------
addBatch('spend', [
    { id: 'spend50', title: 'Gastador', desc: 'Gaste 50 moedas na loja.', target: 50, reward: { coins: 20 } },
    { id: 'spend100', title: 'Gastador experiente', desc: 'Gaste 100 moedas na loja.', target: 100, reward: { coins: 40 } },
    { id: 'spend200', title: 'Gastador mestre', desc: 'Gaste 200 moedas na loja.', target: 200, reward: { coins: 80 } },
]);

// ---------- Missões de depósito no cofre ----------
addBatch('deposit', [
    { id: 'dep10', title: 'Poupador', desc: 'Deposite 10 moedas no cofre.', target: 10, reward: { coins: 5 } },
    { id: 'dep50', title: 'Poupador experiente', desc: 'Deposite 50 moedas no cofre.', target: 50, reward: { coins: 20 } },
    { id: 'dep100', title: 'Poupador mestre', desc: 'Deposite 100 moedas no cofre.', target: 100, reward: { coins: 40 } },
    { id: 'dep500', title: 'Poupador lendário', desc: 'Deposite 500 moedas no cofre.', target: 500, reward: { coins: 150, stardust: 1 } },
]);

// ---------- Missões de saque do cofre ----------
addBatch('withdraw', [
    { id: 'wd10', title: 'Sacador', desc: 'Saque 10 moedas do cofre.', target: 10, reward: { coins: 5 } },
    { id: 'wd50', title: 'Sacador experiente', desc: 'Saque 50 moedas do cofre.', target: 50, reward: { coins: 20 } },
    { id: 'wd100', title: 'Sacador mestre', desc: 'Saque 100 moedas do cofre.', target: 100, reward: { coins: 40 } },
]);

// ---------- Missões de troca de skin ----------
addBatch('skinswap', [
    { id: 'ss1', title: 'Fashion', desc: 'Troque a skin de 1 personagem.', target: 1, reward: { coins: 20 } },
    { id: 'ss3', title: 'Fashionista', desc: 'Troque a skin de 3 personagens.', target: 3, reward: { coins: 50 } },
]);

// ---------- Missões de sincronização ----------
addBatch('sync', [
    { id: 'sync1', title: 'Sincronizado', desc: 'Sincronize seus dados 1 vez.', target: 1, reward: { coins: 20 } },
]);

// ---------- Missões de login ----------
addBatch('login', [
    { id: 'log1', title: 'Fiel', desc: 'Faça login 1 vez.', target: 1, reward: { coins: 10 } },
    { id: 'log3', title: 'Fiel triplo', desc: 'Faça login 3 dias seguidos.', target: 3, reward: { coins: 40 } },
    { id: 'log7', title: 'Fiel semanal', desc: 'Faça login 7 dias seguidos.', target: 7, reward: { coins: 100, stardust: 1 } },
]);

// ---------- Missões de batalha de chefe com elemento ----------
for (const el of ELEMENTS) {
    TEMPLATES.push({
        id: `boss_elem_${el.toLowerCase()}`,
        title: `${ELEMENT_EMOJI[el]} Chefe com ${ELEMENT_NAMES[el]}`,
        desc: `Vença 1 batalha de chefe usando um personagem de ${ELEMENT_NAMES[el]}.`,
        type: 'boss_element',
        element: el,
        target: 1,
        reward: { coins: 100, stardust: 1 }
    });
}

// ---------- Missões de dano por elemento ----------
for (const el of ELEMENTS) {
    TEMPLATES.push({
        id: `dmg_elem_${el.toLowerCase()}`,
        title: `${ELEMENT_EMOJI[el]} Dano de ${ELEMENT_NAMES[el]}`,
        desc: `Cause 300 de dano em uma luta usando um personagem de ${ELEMENT_NAMES[el]}.`,
        type: 'damage_element',
        element: el,
        target: 300,
        reward: { coins: 60 }
    });
}

// ---------- Missões de vitória com raridade ----------
for (const r of ['normal', 'rare', 'epic', 'legendary']) {
    const name = RARITY_NAMES[r];
    TEMPLATES.push({
        id: `win_rarity_${r}`,
        title: `Vitória ${name}`,
        desc: `Vença 5 lutas usando um personagem ${name}.`,
        type: 'win_rarity',
        rarity: r,
        target: 5,
        reward: r === 'legendary' ? { coins: 200, stardust: 2 } : r === 'epic' ? { coins: 150, stardust: 1 } : { coins: 80 }
    });
}

// ---------- Missões de vitória com papel ----------
for (const role of ROLES) {
    const name = ROLE_NAMES[role];
    TEMPLATES.push({
        id: `win_role_${role.toLowerCase()}`,
        title: `Vitória ${name}`,
        desc: `Vença 5 lutas usando um personagem ${name}.`,
        type: 'win_role',
        role: role,
        target: 5,
        reward: { coins: 80 }
    });
}

// ---------- Missões de vitória com 2 elementos ----------
const ELEMENT_PAIRS = [
    ['Fogo', 'Agua'], ['Planta', 'Terra'], ['Eletrico', 'Vento'], ['Trevas', 'Luz'],
    ['Fogo', 'Planta'], ['Agua', 'Terra'], ['Eletrico', 'Trevas'], ['Vento', 'Luz'],
];
for (const [e1, e2] of ELEMENT_PAIRS) {
    TEMPLATES.push({
        id: `win_pair_${e1.toLowerCase()}_${e2.toLowerCase()}`,
        title: `${ELEMENT_EMOJI[e1]}${ELEMENT_EMOJI[e2]} Dupla`,
        desc: `Vença 3 lutas com personagens de ${ELEMENT_NAMES[e1]} e ${ELEMENT_NAMES[e2]}.`,
        type: 'win_pair',
        elements: [e1, e2],
        target: 3,
        reward: { coins: 90, stardust: 1 }
    });
}

// ---------- Missões de vitória com 3 elementos ----------
const ELEMENT_TRIPLES = [
    ['Fogo', 'Agua', 'Planta'], ['Eletrico', 'Vento', 'Terra'], ['Trevas', 'Luz', 'Neutro'],
];
for (const [e1, e2, e3] of ELEMENT_TRIPLES) {
    TEMPLATES.push({
        id: `win_triple_${e1.toLowerCase()}_${e2.toLowerCase()}_${e3.toLowerCase()}`,
        title: `${ELEMENT_EMOJI[e1]}${ELEMENT_EMOJI[e2]}${ELEMENT_EMOJI[e3]} Trindade`,
        desc: `Vença 5 lutas com personagens de ${ELEMENT_NAMES[e1]}, ${ELEMENT_NAMES[e2]} e ${ELEMENT_NAMES[e3]}.`,
        type: 'win_triple',
        elements: [e1, e2, e3],
        target: 5,
        reward: { coins: 150, stardust: 2 }
    });
}

// ---------- Missões de vitória no modo história ----------
for (let i = 1; i <= 6; i++) {
    TEMPLATES.push({
        id: `hist_world_${i}`,
        title: `Mundo ${i}`,
        desc: `Vença 2 batalhas no mundo ${i} do Modo História.`,
        type: 'hist_world',
        world: i,
        target: 2,
        reward: { coins: 60 }
    });
}

// ---------- Missões de vitória com personagem específico (top 20) ----------
const TOP_CHARS = ['Billy', 'Valquiria', 'Cthulhu', 'Ganesha', 'Mefyst', 'Rei Demonio', 'Kratos', 'Athena', 'Zeus', 'Poseidon', 'Hades', 'Ares', 'Hermes', 'Artemis', 'Apollo', 'Demeter', 'Hestia', 'Hera', 'Persephone', 'Dionysus'];
for (const char of TOP_CHARS) {
    TEMPLATES.push({
        id: `char_${char.toLowerCase().replace(/\s/g, '_')}`,
        title: `Com ${char}`,
        desc: `Vença 3 lutas usando ${char}.`,
        type: 'char_specific',
        charName: char,
        target: 3,
        reward: { coins: 80, stardust: 1 }
    });
}

// ---------- Missões de vitória com menos de X HP ----------
addBatch('lowhp', [
    { id: 'lowhp10', title: 'Sobrevivente', desc: 'Vença 1 luta com menos de 10% de HP.', target: 1, reward: { coins: 50 } },
    { id: 'lowhp3', title: 'Sobrevivente triplo', desc: 'Vença 3 lutas com menos de 10% de HP.', target: 3, reward: { coins: 120, stardust: 1 } },
]);

// ---------- Missões de vitória com mais de X HP ----------
addBatch('highhp', [
    { id: 'highhp50', title: 'Intacto', desc: 'Vença 1 luta com mais de 50% de HP.', target: 1, reward: { coins: 30 } },
    { id: 'highhp3', title: 'Intacto triplo', desc: 'Vença 3 lutas com mais de 50% de HP.', target: 3, reward: { coins: 80 } },
]);

// ---------- Missões de vitória com dano crítico ----------
addBatch('critwin', [
    { id: 'critwin1', title: 'Crítico vencedor', desc: 'Vença 1 luta com um golpe crítico.', target: 1, reward: { coins: 40 } },
    { id: 'critwin3', title: 'Crítico vencedor triplo', desc: 'Vença 3 lutas com um golpe crítico.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com esquiva ----------
addBatch('dodgewin', [
    { id: 'dodgewin1', title: 'Esquivo vencedor', desc: 'Vença 1 luta esquivando de um ataque.', target: 1, reward: { coins: 40 } },
    { id: 'dodgewin3', title: 'Esquivo vencedor triplo', desc: 'Vença 3 lutas esquivando de um ataque.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com bloqueio ----------
addBatch('blockwin', [
    { id: 'blockwin1', title: 'Bloqueador vencedor', desc: 'Vença 1 luta bloqueando um ataque.', target: 1, reward: { coins: 40 } },
    { id: 'blockwin3', title: 'Bloqueador vencedor triplo', desc: 'Vença 3 lutas bloqueando um ataque.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com roubo ----------
addBatch('stealwin', [
    { id: 'stealwin1', title: 'Ladrão vencedor', desc: 'Vença 1 luta roubando uma habilidade.', target: 1, reward: { coins: 50 } },
    { id: 'stealwin3', title: 'Ladrão vencedor triplo', desc: 'Vença 3 lutas roubando uma habilidade.', target: 3, reward: { coins: 120, stardust: 1 } },
]);

// ---------- Missões de vitória com transformação ----------
addBatch('transformwin', [
    { id: 'transformwin1', title: 'Transformador vencedor', desc: 'Vença 1 luta usando transformação.', target: 1, reward: { coins: 50 } },
    { id: 'transformwin3', title: 'Transformador vencedor triplo', desc: 'Vença 3 lutas usando transformação.', target: 3, reward: { coins: 120, stardust: 1 } },
]);

// ---------- Missões de vitória com invocação ----------
addBatch('summonwin', [
    { id: 'summonwin1', title: 'Invocador vencedor', desc: 'Vença 1 luta invocando um boneco.', target: 1, reward: { coins: 40 } },
    { id: 'summonwin3', title: 'Invocador vencedor triplo', desc: 'Vença 3 lutas invocando um boneco.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com reviver ----------
addBatch('revivewin', [
    { id: 'revivewin1', title: 'Ressurreição vencedora', desc: 'Vença 1 luta revivendo um personagem.', target: 1, reward: { coins: 60 } },
    { id: 'revivewin3', title: 'Ressurreição vencedora triplo', desc: 'Vença 3 lutas revivendo um personagem.', target: 3, reward: { coins: 150, stardust: 1 } },
]);

// ---------- Missões de vitória com chamas ----------
addBatch('flameswin', [
    { id: 'flameswin1', title: 'Piromaníaco vencedor', desc: 'Vença 1 luta aplicando chamas.', target: 1, reward: { coins: 40 } },
    { id: 'flameswin3', title: 'Piromaníaco vencedor triplo', desc: 'Vença 3 lutas aplicando chamas.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com controle ----------
addBatch('controlewin', [
    { id: 'controlewin1', title: 'Controlador vencedor', desc: 'Vença 1 luta usando controle mental.', target: 1, reward: { coins: 50 } },
    { id: 'controlewin3', title: 'Controlador vencedor triplo', desc: 'Vença 3 lutas usando controle mental.', target: 3, reward: { coins: 120, stardust: 1 } },
]);

// ---------- Missões de vitória com foco ----------
addBatch('focuswin', [
    { id: 'focuswin1', title: 'Focado vencedor', desc: 'Vença 1 luta usando foco.', target: 1, reward: { coins: 40 } },
    { id: 'focuswin3', title: 'Focado vencedor triplo', desc: 'Vença 3 lutas usando foco.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com eficiência ----------
addBatch('efficiencywin', [
    { id: 'efficiencywin1', title: 'Eficiente vencedor', desc: 'Vença 1 luta usando eficiência.', target: 1, reward: { coins: 40 } },
    { id: 'efficiencywin3', title: 'Eficiente vencedor triplo', desc: 'Vença 3 lutas usando eficiência.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com auxiliar ----------
addBatch('auxwin', [
    { id: 'auxwin1', title: 'Artefato vencedor', desc: 'Vença 1 luta ativando um artefato.', target: 1, reward: { coins: 40 } },
    { id: 'auxwin3', title: 'Artefato vencedor triplo', desc: 'Vença 3 lutas ativando um artefato.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com drop ----------
addBatch('dropwin', [
    { id: 'dropwin1', title: 'Coletor vencedor', desc: 'Vença 1 luta coletando um drop.', target: 1, reward: { coins: 30 } },
    { id: 'dropwin3', title: 'Coletor vencedor triplo', desc: 'Vença 3 lutas coletando um drop.', target: 3, reward: { coins: 80 } },
]);

// ---------- Missões de vitória com buff ----------
addBatch('buffwin', [
    { id: 'buffwin1', title: 'Buffado vencedor', desc: 'Vença 1 luta usando um buff.', target: 1, reward: { coins: 30 } },
    { id: 'buffwin3', title: 'Buffado vencedor triplo', desc: 'Vença 3 lutas usando um buff.', target: 3, reward: { coins: 80 } },
]);

// ---------- Missões de vitória com debuff ----------
addBatch('debuffwin', [
    { id: 'debuffwin1', title: 'Debuffador vencedor', desc: 'Vença 1 luta aplicando um debuff.', target: 1, reward: { coins: 30 } },
    { id: 'debuffwin3', title: 'Debuffador vencedor triplo', desc: 'Vença 3 lutas aplicando um debuff.', target: 3, reward: { coins: 80 } },
]);

// ---------- Missões de vitória com cura ----------
addBatch('healwin', [
    { id: 'healwin1', title: 'Curandeiro vencedor', desc: 'Vença 1 luta curando um aliado.', target: 1, reward: { coins: 40 } },
    { id: 'healwin3', title: 'Curandeiro vencedor triplo', desc: 'Vença 3 lutas curando um aliado.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com escudo ----------
addBatch('shieldwin', [
    { id: 'shieldwin1', title: 'Escudado vencedor', desc: 'Vença 1 luta usando escudo.', target: 1, reward: { coins: 40 } },
    { id: 'shieldwin3', title: 'Escudado vencedor triplo', desc: 'Vença 3 lutas usando escudo.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com guard ----------
addBatch('guardwin', [
    { id: 'guardwin1', title: 'Guardado vencedor', desc: 'Vença 1 luta usando guard.', target: 1, reward: { coins: 40 } },
    { id: 'guardwin3', title: 'Guardado vencedor triplo', desc: 'Vença 3 lutas usando guard.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com intangível ----------
addBatch('intangiblewin', [
    { id: 'intangiblewin1', title: 'Intangível vencedor', desc: 'Vença 1 luta usando intangível.', target: 1, reward: { coins: 40 } },
    { id: 'intangiblewin3', title: 'Intangível vencedor triplo', desc: 'Vença 3 lutas usando intangível.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com protetor ----------
addBatch('protectorwin', [
    { id: 'protectorwin1', title: 'Protetor vencedor', desc: 'Vença 1 luta usando protetor.', target: 1, reward: { coins: 40 } },
    { id: 'protectorwin3', title: 'Protetor vencedor triplo', desc: 'Vença 3 lutas usando protetor.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com bulwark ----------
addBatch('bulwarkwin', [
    { id: 'bulwarkwin1', title: 'Muralha vencedora', desc: 'Vença 1 luta usando muralha.', target: 1, reward: { coins: 40 } },
    { id: 'bulwarkwin3', title: 'Muralha vencedora triplo', desc: 'Vença 3 lutas usando muralha.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com veneno ----------
addBatch('toxicwin', [
    { id: 'toxicwin1', title: 'Tóxico vencedor', desc: 'Vença 1 luta aplicando veneno.', target: 1, reward: { coins: 40 } },
    { id: 'toxicwin3', title: 'Tóxico vencedor triplo', desc: 'Vença 3 lutas aplicando veneno.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com flames ----------
addBatch('flameswin2', [
    { id: 'flameswin1b', title: 'Chamas vencedoras', desc: 'Vença 1 luta aplicando chamas.', target: 1, reward: { coins: 40 } },
    { id: 'flameswin3b', title: 'Chamas vencedoras triplo', desc: 'Vença 3 lutas aplicando chamas.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com stun ----------
addBatch('stunwin', [
    { id: 'stunwin1', title: 'Atordoado vencedor', desc: 'Vença 1 luta atordoando o inimigo.', target: 1, reward: { coins: 40 } },
    { id: 'stunwin3', title: 'Atordoado vencedor triplo', desc: 'Vença 3 lutas atordoando o inimigo.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com curse ----------
addBatch('cursewin', [
    { id: 'cursewin1', title: 'Amaldiçoador vencedor', desc: 'Vença 1 luta amaldiçoando o inimigo.', target: 1, reward: { coins: 40 } },
    { id: 'cursewin3', title: 'Amaldiçoador vencedor triplo', desc: 'Vença 3 lutas amaldiçoando o inimigo.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com vulnerable ----------
addBatch('vulnwin', [
    { id: 'vulnwin1', title: 'Vulnerável vencedor', desc: 'Vença 1 luta deixando o inimigo vulnerável.', target: 1, reward: { coins: 40 } },
    { id: 'vulnwin3', title: 'Vulnerável vencedor triplo', desc: 'Vença 3 lutas deixando o inimigo vulnerável.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com weak ----------
addBatch('weakwin', [
    { id: 'weakwin1', title: 'Fraqueza vencedora', desc: 'Vença 1 luta aplicando fraqueza.', target: 1, reward: { coins: 40 } },
    { id: 'weakwin3', title: 'Fraqueza vencedora triplo', desc: 'Vença 3 lutas aplicando fraqueza.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com nobuffs ----------
addBatch('nobuffswin', [
    { id: 'nobuffswin1', title: 'Anti-buff vencedor', desc: 'Vença 1 luta bloqueando buffs.', target: 1, reward: { coins: 40 } },
    { id: 'nobuffswin3', title: 'Anti-buff vencedor triplo', desc: 'Vença 3 lutas bloqueando buffs.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com noswitch ----------
addBatch('noswitchwin', [
    { id: 'noswitchwin1', title: 'Anti-troca vencedor', desc: 'Vença 1 luta bloqueando trocas.', target: 1, reward: { coins: 40 } },
    { id: 'noswitchwin3', title: 'Anti-troca vencedor triplo', desc: 'Vença 3 lutas bloqueando trocas.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com drain ----------
addBatch('drainwin', [
    { id: 'drainwin1', title: 'Dreno vencedor', desc: 'Vença 1 luta drenando vida.', target: 1, reward: { coins: 40 } },
    { id: 'drainwin3', title: 'Dreno vencedor triplo', desc: 'Vença 3 lutas drenando vida.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com lifesteal ----------
addBatch('lifestealwin', [
    { id: 'lifestealwin1', title: 'Roubo de vida vencedor', desc: 'Vença 1 luta roubando vida.', target: 1, reward: { coins: 40 } },
    { id: 'lifestealwin3', title: 'Roubo de vida vencedor triplo', desc: 'Vença 3 lutas roubando vida.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com dispel ----------
addBatch('dispelwin', [
    { id: 'dispelwin1', title: 'Dispelador vencedor', desc: 'Vença 1 luta dissipando buffs.', target: 1, reward: { coins: 40 } },
    { id: 'dispelwin3', title: 'Dispelador vencedor triplo', desc: 'Vença 3 lutas dissipando buffs.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com cleanse ----------
addBatch('cleansewin', [
    { id: 'cleansewin1', title: 'Purificador vencedor', desc: 'Vença 1 luta purificando debuffs.', target: 1, reward: { coins: 40 } },
    { id: 'cleansewin3', title: 'Purificador vencedor triplo', desc: 'Vença 3 lutas purificando debuffs.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com regen ----------
addBatch('regenwin', [
    { id: 'regenwin1', title: 'Regenerador vencedor', desc: 'Vença 1 luta regenerando HP.', target: 1, reward: { coins: 40 } },
    { id: 'regenwin3', title: 'Regenerador vencedor triplo', desc: 'Vença 3 lutas regenerando HP.', target: 3, reward: { coins: 100 } },
]);

// ---------- Missões de vitória com haste ----------
addBatch('hastewin', [
    { id: 'hastewin1', title: 'Apresado vencedor', desc: 'Vença 1 luta usando pressa.', target: 1, reward: { coins: 40 } },
    { id: 'hastewin3', title: 'Apresado vencedor triplo', desc: 'Vença 3 lutas usando pressa.', target: 3, reward: { coins: 100 } },
]);

// ---------- Geração de missões adicionais para atingir 500+ ----------
// Gera variações de missões existentes com diferentes quantidades e recompensas
const ADDITIONAL = [];

// Variações de vitórias com quantidades intermediárias e difíceis
for (let n = 21; n <= 40; n++) {
    if ([25, 30].includes(n)) continue; // já existem como missões principais
    const hard = n >= 30 ? ' (muito difícil)' : n >= 25 ? ' (difícil)' : '';
    ADDITIONAL.push({
        id: `win_var_${n}`,
        title: `Vencer ${n} lutas`,
        desc: `Vença ${n} batalhas quaisquer${hard}.`,
        type: 'wins',
        target: n,
        reward: { coins: Math.round(n * 28), stardust: n >= 35 ? 5 : n >= 30 ? 4 : n >= 25 ? 3 : 2 }
    });
}

// Variações de elementos com quantidades adicionais
for (const el of ELEMENTS) {
    for (let n = 1; n <= 20; n++) {
        if ([2, 3, 5, 7, 10, 15].includes(n)) continue; // já existem como missões principais
        const hard = n >= 15 ? ' (difícil)' : '';
        ADDITIONAL.push({
            id: `elem_var_${el.toLowerCase()}_${n}`,
            title: `${ELEMENT_EMOJI[el]} ${ELEMENT_NAMES[el]} ${n}`,
            desc: `Vença ${n} luta(s) usando pelo menos 1 personagem de ${ELEMENT_NAMES[el]}${hard}.`,
            type: 'element',
            element: el,
            target: n,
            reward: { coins: Math.round(n * 32), stardust: n >= 15 ? 3 : n >= 10 ? 2 : n >= 6 ? 1 : 0 }
        });
    }
}

// Variações de boss com quantidades adicionais
for (let n = 4; n <= 12; n++) {
    if ([1, 2, 3, 5, 7, 10].includes(n)) continue; // já existem como missões principais
    const hard = n >= 8 ? ' (difícil)' : '';
    ADDITIONAL.push({
        id: `boss_var_${n}`,
        title: `Derrotar ${n} chefes`,
        desc: `Vença ${n} batalhas de chefe${hard}.`,
        type: 'boss',
        target: n,
        reward: { coins: Math.round(n * 110), stardust: n >= 10 ? 6 : n >= 8 ? 5 : n >= 6 ? 4 : 3 }
    });
}

// Variações de raid com quantidades adicionais
for (let n = 4; n <= 12; n++) {
    if ([1, 2, 3, 5, 7, 10].includes(n)) continue; // já existem como missões principais
    const hard = n >= 8 ? ' (difícil)' : '';
    ADDITIONAL.push({
        id: `raid_var_${n}`,
        title: `Invasor ${n}`,
        desc: `Vença ${n} invasões${hard}.`,
        type: 'raid',
        target: n,
        reward: { coins: Math.round(n * 130), stardust: n >= 10 ? 6 : n >= 8 ? 5 : n >= 6 ? 4 : 3 }
    });
}

// Variações de coliseu com quantidades adicionais
for (let n = 4; n <= 25; n++) {
    if ([1, 2, 3, 5, 10, 15, 20].includes(n)) continue; // já existem como missões principais
    const hard = n >= 18 ? ' (muito difícil)' : n >= 12 ? ' (difícil)' : '';
    ADDITIONAL.push({
        id: `col_var_${n}`,
        title: `Gladiador ${n}`,
        desc: `Vença ${n} lutas no Coliseu${hard}.`,
        type: 'coliseu',
        target: n,
        reward: { coins: Math.round(n * 50), stardust: n >= 20 ? 5 : n >= 15 ? 4 : n >= 10 ? 2 : 1 }
    });
}

// Variações de stardust
for (let n = 4; n <= 12; n++) {
    if ([1, 2, 3, 5, 7, 10].includes(n)) continue; // já existem como missões principais
    const hard = n >= 8 ? ' (difícil)' : '';
    ADDITIONAL.push({
        id: `sd_var_${n}`,
        title: `${n} poeiras`,
        desc: `Ganhe ${n} poeiras estelares${hard}.`,
        type: 'stardust',
        target: n,
        reward: { coins: Math.round(n * 70), stardust: n >= 10 ? 6 : n >= 8 ? 5 : n >= 6 ? 4 : 3 }
    });
}

// Missões de vitória por mundo (mais variações)
for (let w = 1; w <= 6; w++) {
    for (let n = 1; n <= 5; n++) {
        if (n === 2) continue;
        ADDITIONAL.push({
            id: `hist_w${w}_v${n}`,
            title: `Mundo ${w} - ${n} vitórias`,
            desc: `Vença ${n} batalha(s) no mundo ${w} do Modo História.`,
            type: 'hist_world',
            world: w,
            target: n,
            reward: { coins: Math.round(n * 30 + w * 10) }
        });
    }
}

// Missões de personagem específico (mais personagens)
const MORE_CHARS = ['Lucifer', 'Anjo', 'Dragão', 'Fênix', 'Leviatã', 'Behemoth', 'Quimera', 'Hidra', 'Cerberus', 'Minotauro', 'Ciclope', 'Medusa', 'Pégaso', 'Grifo', 'Unicórnio', 'Kraken', 'Leviathan', 'Titan', 'Atlas', 'Prometheus', 'Epimetheus', 'Oceanus', 'Coeus', 'Crius', 'Hyperion', 'Iapetus', 'Mnemosyne', 'Phoebe', 'Rhea', 'Tethys', 'Theia', 'Themis'];
for (const char of MORE_CHARS) {
    for (const t of [1, 3, 5]) {
        ADDITIONAL.push({
            id: `char2_${char.toLowerCase().replace(/\s/g, '_')}_${t}`,
            title: `Com ${char} (${t})`,
            desc: `Vença ${t} luta(s) usando ${char}.`,
            type: 'char_specific',
            charName: char,
            target: t,
            reward: { coins: Math.round(t * 30), stardust: t >= 5 ? 1 : 0 }
        });
    }
}

// Missões de dano com variações
for (const dmg of [50, 150, 250, 350, 750, 1500, 2000]) {
    ADDITIONAL.push({
        id: `dmg_var_${dmg}`,
        title: `Dano ${dmg}`,
        desc: `Cause ${dmg} de dano em uma única luta.`,
        type: 'damage',
        target: dmg,
        reward: { coins: Math.round(dmg / 5), stardust: dmg >= 1000 ? 1 : 0 }
    });
}

// Missões de cura com variações
for (const heal of [25, 75, 150, 250, 300]) {
    ADDITIONAL.push({
        id: `heal_var_${heal}`,
        title: `Cura ${heal}`,
        desc: `Cure ${heal} HP em uma única luta.`,
        type: 'heal',
        target: heal,
        reward: { coins: Math.round(heal / 2) }
    });
}

// Missões de switch com variações
for (const n of [3, 7, 15, 25, 30, 50]) {
    ADDITIONAL.push({
        id: `sw_var_${n}`,
        title: `Troca ${n}`,
        desc: `Troque de personagem ${n} vezes em batalha.`,
        type: 'switch',
        target: n,
        reward: { coins: Math.round(n * 3) }
    });
}

// Missões de skill use com variações
for (const n of [5, 15, 30, 75, 150]) {
    ADDITIONAL.push({
        id: `sk_var_${n}`,
        title: `Habilidades ${n}`,
        desc: `Use ${n} habilidades em batalha.`,
        type: 'skilluse',
        target: n,
        reward: { coins: Math.round(n * 2), stardust: n >= 100 ? 1 : 0 }
    });
}

// Missões de drop com variações
for (const n of [2, 4, 7, 10]) {
    ADDITIONAL.push({
        id: `drop_var_${n}`,
        title: `Coletor ${n}`,
        desc: `Colete ${n} drops em batalha.`,
        type: 'drop',
        target: n,
        reward: { coins: Math.round(n * 15) }
    });
}

// Missões de tempo com variações
for (const t of [15, 45, 90, 150, 180]) {
    ADDITIONAL.push({
        id: `t_var_${t}`,
        title: `Tempo ${t}s`,
        desc: t < 60 ? `Vença uma batalha em menos de ${t} segundos.` : `Vença uma batalha que dure mais de ${Math.floor(t / 60)} minuto(s).`,
        type: 'time',
        target: t < 60 ? t : t,
        reward: { coins: 40 }
    });
}

// Missões de sobrevivência com variações
for (const n of [2, 5, 10]) {
    ADDITIONAL.push({
        id: `sv_var_${n}`,
        title: `Sobrevivente ${n}`,
        desc: `Vença ${n} luta(s) com menos de 10% de vida.`,
        type: 'survival',
        target: n,
        reward: { coins: Math.round(n * 40), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de invencibilidade com variações
for (const n of [2, 5, 10]) {
    ADDITIONAL.push({
        id: `inv_var_${n}`,
        title: `Invencível ${n}`,
        desc: `Vença ${n} luta(s) sem perder nenhum personagem.`,
        type: 'invincible',
        target: n,
        reward: { coins: Math.round(n * 35), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de combo com variações
for (let i = 0; i < ELEMENTS.length; i++) {
    for (let j = i + 1; j < ELEMENTS.length; j++) {
        for (let k = j + 1; k < ELEMENTS.length; k++) {
            const e1 = ELEMENTS[i], e2 = ELEMENTS[j], e3 = ELEMENTS[k];
            ADDITIONAL.push({
                id: `combo3_var_${e1}_${e2}_${e3}`,
                title: `${ELEMENT_EMOJI[e1]}${ELEMENT_EMOJI[e2]}${ELEMENT_EMOJI[e3]} Trindade`,
                desc: `Vença 3 lutas com personagens de ${ELEMENT_NAMES[e1]}, ${ELEMENT_NAMES[e2]} e ${ELEMENT_NAMES[e3]}.`,
                type: 'combo3',
                elements: [e1, e2, e3],
                target: 3,
                reward: { coins: 120, stardust: 1 }
            });
        }
    }
}

// Missões de PvP com variações
for (const n of [2, 4, 7, 10]) {
    ADDITIONAL.push({
        id: `pvp_var_${n}`,
        title: `PvP ${n}`,
        desc: `Vença ${n} luta(s) PvP.`,
        type: 'pvp',
        target: n,
        reward: { coins: Math.round(n * 50), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de boss hunt com variações
for (const n of [4, 6, 8, 10]) {
    if ([5, 7].includes(n)) continue; // já existem como missões principais
    const hard = n >= 8 ? ' (muito difícil)' : n >= 6 ? ' (difícil)' : '';
    ADDITIONAL.push({
        id: `bh_var_${n}`,
        title: `Caçador ${n}`,
        desc: `Complete ${n} Boss Hunts${hard}.`,
        type: 'bosshunt',
        target: n,
        reward: { coins: Math.round(n * 140), stardust: n >= 8 ? 6 : n >= 6 ? 4 : 3 }
    });
}

// Missões de loja com variações
for (const n of [2, 4, 7, 10]) {
    ADDITIONAL.push({
        id: `shop_var_${n}`,
        title: `Comprador ${n}`,
        desc: `Compre ${n} baú(s) na loja.`,
        type: 'shop',
        target: n,
        reward: { coins: Math.round(n * 15) }
    });
}

// Missões de fortaleza com variações
for (const n of [2, 5, 10]) {
    ADDITIONAL.push({
        id: `fort_var_${n}`,
        title: `Defensor ${n}`,
        desc: `Defenda sua Fortaleza de ${n} invasão(ões).`,
        type: 'fortress',
        target: n,
        reward: { coins: Math.round(n * 30), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de coleção com variações
for (const n of [5, 15, 25, 40, 60]) {
    ADDITIONAL.push({
        id: `colec_var_${n}`,
        title: `Colecionador ${n}`,
        desc: `Tenha ${n} personagens na coleção.`,
        type: 'collection',
        target: n,
        reward: { coins: Math.round(n * 8), stardust: Math.floor(n / 10) }
    });
}

// Missões de raridade com variações
for (const r of ['normal', 'rare', 'epic', 'legendary']) {
    for (const n of [1, 5, 10]) {
        const name = RARITY_NAMES[r];
        ADDITIONAL.push({
            id: `rarity_var_${r}_${n}`,
            title: `${name} ${n}`,
            desc: `Vença ${n} luta(s) usando um personagem ${name}.`,
            type: 'rarity',
            rarity: r,
            target: n,
            reward: { coins: Math.round(n * (r === 'legendary' ? 40 : r === 'epic' ? 25 : 15)), stardust: r === 'legendary' && n >= 5 ? 1 : 0 }
        });
    }
}

// Missões de papel com variações
for (const role of ROLES) {
    for (const n of [1, 5, 10]) {
        const name = ROLE_NAMES[role];
        ADDITIONAL.push({
            id: `role_var_${role.toLowerCase()}_${n}`,
            title: `${name} ${n}`,
            desc: `Vença ${n} luta(s) usando um personagem ${name}.`,
            type: 'role',
            role: role,
            target: n,
            reward: { coins: Math.round(n * 15) }
        });
    }
}

// Missões de energia com variações
for (const n of [1, 5, 10]) {
    ADDITIONAL.push({
        id: `en_var_${n}`,
        title: `Energia ${n}`,
        desc: `Vença ${n} luta(s) sem ficar sem energia.`,
        type: 'energy',
        target: n,
        reward: { coins: Math.round(n * 15) }
    });
}

// Missões de recuperação com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `rec_var_${n}`,
        title: `Virada ${n}`,
        desc: `Vença ${n} luta(s) depois de perder um personagem.`,
        type: 'recovery',
        target: n,
        reward: { coins: Math.round(n * 30) }
    });
}

// Missões de escudo com variações
for (const n of [1, 5, 10]) {
    ADDITIONAL.push({
        id: `sh_var_${n}`,
        title: `Escudo ${n}`,
        desc: `Use escudo ${n} vezes em batalha.`,
        type: 'shield',
        target: n,
        reward: { coins: Math.round(n * 10) }
    });
}

// Missões de contra-ataque com variações
for (const n of [1, 5, 10]) {
    ADDITIONAL.push({
        id: `ct_var_${n}`,
        title: `Contra-ataque ${n}`,
        desc: `Use contra-ataque ${n} vezes em batalha.`,
        type: 'counter',
        target: n,
        reward: { coins: Math.round(n * 10) }
    });
}

// Missões de esquiva com variações
for (const n of [1, 5, 10]) {
    ADDITIONAL.push({
        id: `dg_var_${n}`,
        title: `Esquiva ${n}`,
        desc: `Esquive ${n} ataques em uma única luta.`,
        type: 'dodge',
        target: n,
        reward: { coins: Math.round(n * 10) }
    });
}

// Missões de crítico com variações
for (const n of [1, 5, 10]) {
    ADDITIONAL.push({
        id: `cr_var_${n}`,
        title: `Crítico ${n}`,
        desc: `Acerte ${n} críticos em uma única luta.`,
        type: 'crit',
        target: n,
        reward: { coins: Math.round(n * 10) }
    });
}

// Missões de roubo com variações
for (const n of [2, 4, 7, 10]) {
    ADDITIONAL.push({
        id: `st_var_${n}`,
        title: `Ladrão ${n}`,
        desc: `Roube ${n} habilidades em batalha.`,
        type: 'steal',
        target: n,
        reward: { coins: Math.round(n * 15), stardust: n >= 7 ? 1 : 0 }
    });
}

// Missões de transformação com variações
for (const n of [2, 4, 7]) {
    ADDITIONAL.push({
        id: `tf_var_${n}`,
        title: `Transformação ${n}`,
        desc: `Use transformação ${n} vezes em batalha.`,
        type: 'transform',
        target: n,
        reward: { coins: Math.round(n * 20) }
    });
}

// Missões de invocação com variações
for (const n of [2, 4, 7]) {
    ADDITIONAL.push({
        id: `sm_var_${n}`,
        title: `Invocação ${n}`,
        desc: `Invoque ${n} bonecos em batalha.`,
        type: 'summon',
        target: n,
        reward: { coins: Math.round(n * 15) }
    });
}

// Missões de reviver com variações
for (const n of [3, 5]) {
    ADDITIONAL.push({
        id: `rv_var_${n}`,
        title: `Ressurreição ${n}`,
        desc: `Reviva ${n} personagens em batalha.`,
        type: 'revive',
        target: n,
        reward: { coins: Math.round(n * 25), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de chamas com variações
for (const n of [2, 4, 7, 10]) {
    ADDITIONAL.push({
        id: `fl_var_${n}`,
        title: `Chamas ${n}`,
        desc: `Aplique chamas ${n} vezes em batalha.`,
        type: 'flames',
        target: n,
        reward: { coins: Math.round(n * 12) }
    });
}

// Missões de controle com variações
for (const n of [2, 4, 7]) {
    ADDITIONAL.push({
        id: `cm_var_${n}`,
        title: `Controle ${n}`,
        desc: `Use controle mental ${n} vezes em batalha.`,
        type: 'controle',
        target: n,
        reward: { coins: Math.round(n * 20), stardust: n >= 4 ? 1 : 0 }
    });
}

// Missões de foco com variações
for (const n of [2, 4, 7]) {
    ADDITIONAL.push({
        id: `fc_var_${n}`,
        title: `Foco ${n}`,
        desc: `Use foco ${n} vezes em batalha.`,
        type: 'focus',
        target: n,
        reward: { coins: Math.round(n * 15) }
    });
}

// Missões de eficiência com variações
for (const n of [2, 4, 7]) {
    ADDITIONAL.push({
        id: `ef_var_${n}`,
        title: `Eficiência ${n}`,
        desc: `Use eficiência ${n} vezes em batalha.`,
        type: 'efficiency',
        target: n,
        reward: { coins: Math.round(n * 15) }
    });
}

// Missões de despertar com variações
for (const n of [2, 4, 7, 10]) {
    ADDITIONAL.push({
        id: `aw_var_${n}`,
        title: `Despertar ${n}`,
        desc: `Use um despertar ${n} vezes em batalha.`,
        type: 'awaken',
        target: n,
        reward: { coins: Math.round(n * 10) }
    });
}

// Missões de auxiliar com variações
for (const n of [2, 4, 7]) {
    ADDITIONAL.push({
        id: `auxu_var_${n}`,
        title: `Artefato ${n}`,
        desc: `Ative um artefato ${n} vezes em batalha.`,
        type: 'auxuse',
        target: n,
        reward: { coins: Math.round(n * 12) }
    });
}

// Missões de login com variações
for (const n of [2, 5, 14, 30]) {
    ADDITIONAL.push({
        id: `log_var_${n}`,
        title: `Login ${n}`,
        desc: `Faça login ${n} dias seguidos.`,
        type: 'login',
        target: n,
        reward: { coins: Math.round(n * 10), stardust: n >= 7 ? 1 : 0 }
    });
}

// Missões de aux com variações
for (const n of [5, 10]) {
    ADDITIONAL.push({
        id: `aux_var_${n}`,
        title: `Artefato ${n}`,
        desc: `Equipe ${n} artefatos.`,
        type: 'aux',
        target: n,
        reward: { coins: Math.round(n * 15) }
    });
}

// Missões de guardiões com variações
for (const n of [1, 2]) {
    if (n === 1) continue;
    ADDITIONAL.push({
        id: `guard_var_${n}`,
        title: `Guardiões ${n}`,
        desc: `Defina ${n} guardiões na Fortaleza.`,
        type: 'guards',
        target: n,
        reward: { coins: Math.round(n * 15) }
    });
}

// Missões de skins com variações
for (const n of [4, 5]) {
    ADDITIONAL.push({
        id: `skin_var_${n}`,
        title: `Skins ${n}`,
        desc: `Compre ${n} skins.`,
        type: 'skins',
        target: n,
        reward: { coins: Math.round(n * 40), stardust: Math.floor(n / 2) }
    });
}

// Missões de treino com variações
for (const n of [4, 7, 10]) {
    ADDITIONAL.push({
        id: `train_var_${n}`,
        title: `Treino ${n}`,
        desc: `Treine ${n} personagens.`,
        type: 'training',
        target: n,
        reward: { coins: Math.round(n * 20), stardust: Math.floor(n / 5) }
    });
}

// Missões de cofre com variações
for (const n of [25, 75, 250, 1000]) {
    ADDITIONAL.push({
        id: `vault_var_${n}`,
        title: `Cofre ${n}`,
        desc: `Deposite ${n} moedas no cofre.`,
        type: 'vault',
        target: n,
        reward: { coins: Math.round(n * 0.3) }
    });
}

// Missões de saque com variações
for (const n of [25, 75, 250]) {
    ADDITIONAL.push({
        id: `wd_var_${n}`,
        title: `Saque ${n}`,
        desc: `Saque ${n} moedas do cofre.`,
        type: 'withdraw',
        target: n,
        reward: { coins: Math.round(n * 0.2) }
    });
}

// Missões de depósito com variações
for (const n of [25, 75, 250, 1000]) {
    ADDITIONAL.push({
        id: `dep_var_${n}`,
        title: `Depósito ${n}`,
        desc: `Deposite ${n} moedas no cofre.`,
        type: 'deposit',
        target: n,
        reward: { coins: Math.round(n * 0.3) }
    });
}

// Missões de gasto com variações
for (const n of [25, 75, 150, 300]) {
    ADDITIONAL.push({
        id: `spend_var_${n}`,
        title: `Gasto ${n}`,
        desc: `Gaste ${n} moedas na loja.`,
        type: 'spend',
        target: n,
        reward: { coins: Math.round(n * 0.2) }
    });
}

// Missões de ganho de moedas com variações
for (const n of [25, 75, 150, 300]) {
    ADDITIONAL.push({
        id: `coin_var_${n}`,
        title: `Ganho ${n}`,
        desc: `Ganhe ${n} moedas em uma única batalha.`,
        type: 'coins',
        target: n,
        reward: { coins: Math.round(n * 0.3) }
    });
}

// Missões de sync com variações
for (const n of [2, 3, 5]) {
    ADDITIONAL.push({
        id: `sync_var_${n}`,
        title: `Sync ${n}`,
        desc: `Sincronize seus dados ${n} vezes.`,
        type: 'sync',
        target: n,
        reward: { coins: Math.round(n * 15) }
    });
}

// Missões de fullteam com variações
for (const n of [2, 5, 10]) {
    ADDITIONAL.push({
        id: `ft_var_${n}`,
        title: `Equipe completa ${n}`,
        desc: `Vença ${n} luta(s) com 3 personagens.`,
        type: 'fullteam',
        target: n,
        reward: { coins: Math.round(n * 25) }
    });
}

// Missões de solo com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `solo_var_${n}`,
        title: `Solo ${n}`,
        desc: `Vença ${n} luta(s) usando apenas 1 personagem.`,
        type: 'solo',
        target: n,
        reward: { coins: Math.round(n * 35), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de duo com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `duo_var_${n}`,
        title: `Dupla ${n}`,
        desc: `Vença ${n} luta(s) usando 2 personagens.`,
        type: 'duo',
        target: n,
        reward: { coins: Math.round(n * 25) }
    });
}

// Missões de baixo HP com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `lowhp_var_${n}`,
        title: `Sobrevivente ${n}`,
        desc: `Vença ${n} luta(s) com menos de 10% de HP.`,
        type: 'lowhp',
        target: n,
        reward: { coins: Math.round(n * 40), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de alto HP com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `highhp_var_${n}`,
        title: `Intacto ${n}`,
        desc: `Vença ${n} luta(s) com mais de 50% de HP.`,
        type: 'highhp',
        target: n,
        reward: { coins: Math.round(n * 25) }
    });
}

// Missões de crítico vencedor com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `critwin_var_${n}`,
        title: `Crítico vencedor ${n}`,
        desc: `Vença ${n} luta(s) com um golpe crítico.`,
        type: 'critwin',
        target: n,
        reward: { coins: Math.round(n * 30) }
    });
}

// Missões de esquiva vencedora com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `dodgewin_var_${n}`,
        title: `Esquivo vencedor ${n}`,
        desc: `Vença ${n} luta(s) esquivando de um ataque.`,
        type: 'dodgewin',
        target: n,
        reward: { coins: Math.round(n * 30) }
    });
}

// Missões de bloqueio vencedor com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `blockwin_var_${n}`,
        title: `Bloqueador vencedor ${n}`,
        desc: `Vença ${n} luta(s) bloqueando um ataque.`,
        type: 'blockwin',
        target: n,
        reward: { coins: Math.round(n * 30) }
    });
}

// Missões de roubo vencedor com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `stealwin_var_${n}`,
        title: `Ladrão vencedor ${n}`,
        desc: `Vença ${n} luta(s) roubando uma habilidade.`,
        type: 'stealwin',
        target: n,
        reward: { coins: Math.round(n * 35), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de transformação vencedora com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `transformwin_var_${n}`,
        title: `Transformador vencedor ${n}`,
        desc: `Vença ${n} luta(s) usando transformação.`,
        type: 'transformwin',
        target: n,
        reward: { coins: Math.round(n * 35), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de invocação vencedora com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `summonwin_var_${n}`,
        title: `Invocador vencedor ${n}`,
        desc: `Vença ${n} luta(s) invocando um boneco.`,
        type: 'summonwin',
        target: n,
        reward: { coins: Math.round(n * 30) }
    });
}

// Missões de reviver vencedor com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `revivewin_var_${n}`,
        title: `Ressurreição vencedora ${n}`,
        desc: `Vença ${n} luta(s) revivendo um personagem.`,
        type: 'revivewin',
        target: n,
        reward: { coins: Math.round(n * 40), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de chamas vencedor com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `flameswin_var_${n}`,
        title: `Chamas vencedoras ${n}`,
        desc: `Vença ${n} luta(s) aplicando chamas.`,
        type: 'flameswin',
        target: n,
        reward: { coins: Math.round(n * 30) }
    });
}

// Missões de controle vencedor com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `controlewin_var_${n}`,
        title: `Controlador vencedor ${n}`,
        desc: `Vença ${n} luta(s) usando controle mental.`,
        type: 'controlewin',
        target: n,
        reward: { coins: Math.round(n * 35), stardust: n >= 5 ? 1 : 0 }
    });
}

// Missões de foco vencedor com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `focuswin_var_${n}`,
        title: `Focado vencedor ${n}`,
        desc: `Vença ${n} luta(s) usando foco.`,
        type: 'focuswin',
        target: n,
        reward: { coins: Math.round(n * 30) }
    });
}

// Missões de eficiência vencedor com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `efficiencywin_var_${n}`,
        title: `Eficiente vencedor ${n}`,
        desc: `Vença ${n} luta(s) usando eficiência.`,
        type: 'efficiencywin',
        target: n,
        reward: { coins: Math.round(n * 30) }
    });
}

// Missões de auxiliar vencedor com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `auxwin_var_${n}`,
        title: `Artefato vencedor ${n}`,
        desc: `Vença ${n} luta(s) ativando um artefato.`,
        type: 'auxwin',
        target: n,
        reward: { coins: Math.round(n * 30) }
    });
}

// Missões de drop vencedor com variações
for (const n of [2, 5]) {
    ADDITIONAL.push({
        id: `dropwin_var_${n}`,
        title: `Coletor vencedor ${n}`,
        desc: `Vença ${n} luta(s) coletando um drop.`,
        type: 'dropwin',
        target: n,
        reward: { coins: Math.round(n * 25) }
    });
}

// Adiciona todas as missões adicionais ao pool
for (const m of ADDITIONAL) TEMPLATES.push(m);

// ---------- Export ----------
export const MISSION_POOL = TEMPLATES;

export function generateMissionPool() {
    return TEMPLATES;
}

export function getMissionCount() {
    return TEMPLATES.length;
}