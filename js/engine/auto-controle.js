// js/engine/auto-controle.js — piloto automático para o lutador do JOGADOR sob Controle Mental.
//
// O charme foi feito para virar a ofensiva do alvo contra a própria equipe. A IA inimiga já
// joga sozinha e obedece ao teto de energia; o lado do jogador, não. Sem isto, o jogador
// charmeado só se machucava se apertasse uma habilidade — podia simplesmente esperar o
// controle passar, e o custo pago pelo controlador (sem habilidades, regen pela metade)
// virava prejuízo puro.
//
// Enquanto o controle estiver ATIVO (depois da janela de 2s), o personagem escolhe e usa
// habilidades sozinho, com as mesmas regras da IA (teto de custo, recarga, energia, roubo).
// Fora do controle o piloto fica inerte: não joga pelo jogador.
import { AI } from './ai.js';
import { AI_LEVELS } from '../core/ai-levels.js';

export class AutoControle {
    constructor(battle, side, { seed = 1, level = AI_LEVELS[4], startDelay = 500 } = {}) {
        this.b = battle;
        this.side = side;
        this.ai = new AI(battle, side, {
            seed: seed + (side === 'b' ? 131 : 0),
            level, startDelay, skillsOnly: true
        });
    }

    get active() {
        return !!this.b.player(this.side)?.activeControle();
    }

    // Retorna true quando o piloto agiu neste passo (estava sob controle ativo).
    update(dt) {
        if (this.b.winner || !this.active) return false;
        this.ai.update(dt);
        return true;
    }
}
