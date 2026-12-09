// Descrições melhoradas dos artefatos (aplicadas na carga, sem gravar no DB).
// Só sobrescreve quando o texto é claramente vago/ruim ou quando a mecânica confere.
// Não força números em itens com mecânica divergente entre JSON/DB.
export const AUX_DESC = {
  // JSON/local (sem conflito conhecido com DB)
  pulso_sombrio: "Ativo por 20s: a cada 5s dispara um pulso no inimigo que causa dano (25% do ATK) e aplica Maldição por 4s. Carga: 60s.",
  escudo_reserva: "Uso instantâneo (sem duração): cura 10 HP imediatamente e concede um Escudo por 6s, que bloqueia o próximo golpe recebido. Carga: 45s.",
  espada_renegado: "Ativo por 20s: reduz o dano recebido em 35% e contra-ataca devolvendo 60% do dano sofrido ao inimigo. Carga: 70s.",
  diario_de_deus: "Ativo por 25s: aumenta em 30% o dano causado. A cada 3s, cura 4 HP e remove efeitos negativos (Maldição, Atordoamento, Vulnerável, Fraqueza e Veneno). Carga: 90s.",
  sniper_de_hans: "Ativo por 14s: seus ataques não erram (acerto garantido), sua chance de crítico fica 50% maior e quem te atacar recebe 4 de dano de retorno. Carga: 60s.",
  foice_orc: "Ativo por 15s: cura sua equipe em 20% do dano que ela causar (roubo de vida). A cada 3s drena o inimigo (25% do ATK); a cada 3º pulso, também causa dano em área (15% do ATK) a toda a equipe inimiga. Carga: 70s.",
  excalibur: "Ativo por 9s: a cada 3s (3 golpes no total) causa dano em área a toda a equipe inimiga (30% do ATK) e remove os buffs do oponente. Carga: 75s.",

  // Só DB / descrições vagas no DB
  amuleto_do_tita: "Ativo: por um breve momento concede uma fração do poder do Titã, fortalecendo seu lutador para virar a luta. Artefato temático do Titã.",
  bh_aleph: "Ativo por 16s: acelera a recarga da sua barra de energia e aplica refração (efeito especial de combate). Carga: 90s. Exclusivo de Núcleo de Aleph — Boss Hunt.",
  bh_ganesha: "Ativo por 16s: aumenta sua resistência (reduz dano recebido) e faz você contra-atacar quando é atingido. Carga: 60s. Exclusivo de Marfim Sagrado — Boss Hunt.",
  bh_rei_demonio: "Ativo por 15s: abre a guarda do inimigo (deixa-o mais vulnerável) e fortalece o golpe final. Carga: 65s. Exclusivo de Coroa Infernal — Boss Hunt.",
  blaster_metal_hans: "Ativo por 10s: dispara um tiro que causa dano igual a 70% do ATK do usuário +2 de dano extra e reduz o ATK do oponente por 5s. Carga: 30s.",
  capacete_do_imparavel: "Ativo por 15s: reduz o dano recebido em 30% e aumenta o dano causado em 20%.",
  coliseu_c1: "Ativo por 12s: acelera o ritmo da arena, aumentando a recarga da sua energia. Carga: 50s. Exclusivo do 1º ciclo do Coliseu.",
  coracao_da_natureza: "Ativo por 15s: a cada 3s drena toda a equipe inimiga (25% do ATK em cada alvo) e cura o lutador da frente com metade do dano total causado. Carga: 70s.",
  cristal_fantasma: "Ativo por 20s: torna a equipe intangível (mitiga/evita dano recebido) e, quando atacada, gera um fantasma que revida contra o inimigo.",
  dom_midgard_castle: "Ativo por 16s: runas de proteção e força do Coração Corrompido, fortalecendo defesa e ataque. Carga: 90s. Exclusivo de Coração Corrompido — Dominação.",
  elmo_gladiador: "Ativo por 30s: enfurece o usuário. A cada 10s entra por 5s em postura de contra-ataque (devolve dano ao ser atingido). Carga: 65s.",
  grimorio_de_allone: "Ativo: aumenta a chance de crítico do time; quando qualquer aliado causa acerto crítico, aplica Veneno no alvo.",
  grimorio_de_cyko: "Ativo por 10s: aumenta em 25% o dano causado, mas também aumenta em 25% o dano recebido (alto risco e alta recompensa).",
  grimorio_maat: "Ativo por 25s: grimório de luz e trevas que concede purificação (remove efeitos negativos) e Escudo. Carga: 70s.",
  m10: "Ativo por 15s: a cada 2s dispara em área causando dano baseado em 20% do ATK. Além disso, ao ser atacado, causa dano de retorno no inimigo.",
  mini_hans: "Ativo por 20s: causa dano no próprio usuário (custo), mas em troca regenera energia e aumenta o ATK durante o efeito. Carga: 70s.",
  // Divergem entre JSON/DB: texto baseado na descri??o do DB (fonte online)
  alaude_eric_german: "Uso instant?neo: d? Pressa ? sua equipe por 15s e remove os buffs do inimigo. Ao ativar, voc? tamb?m ganha 2 de ATK. Carga: 60s.",
  calcinha_ork: "Ativo por 25s: a equipe recebe 30% menos dano. A cada 6s, gera uma Caixa Surpresa para ajudar na luta. Carga: 80s.",
  chifre_demonio: "Ativo por 20s: aumenta seu ATK em 30% e drena 20% do dano causado como vida, mas tamb?m sofre dano peri?dico a cada 4s. Carga: 60s.",
  coracao_leviata: "Ativo por 18s: sempre que o inimigo te atacar, ele recebe dano e voc? drena a vida dele. Nos primeiros 10s, voc? tamb?m recebe 40% menos dano. Carga: 70s.",
  dancarino_pedras: "Ativo por 20s: ganha 10 de energia sempre que for atacado, recebe 20% menos dano e devolve 30% do dano sofrido ao atacante. Carga: 60s.",
  espingarda_maximus: "Ativo por 16s: sua equipe causa +25% de dano. A cada 4s, dispara um tiro no inimigo causando dano. Carga: 50s.",
  fruto_arvore_poder: "Ativo por 15s: aumenta o ATK em 50% e concede +15 de cr?tico. Ao ativar, tamb?m ganha um Escudo por 5s. Carga: 55s.",
  gerador_emp: "Ativo por 20s: a cada 4s aplica um choque no inimigo que trava a barra de energia e interrompe a skill roxa dele. Carga: 70s.",
  golem_gelo: "Ativo por 20s: a cada 5s congela 10 de energia do inimigo e interrompe a skill roxa dele. Enquanto ativo, voc? recebe 10% menos dano. Carga: 60s.",
  lanca_dragao: "Ativo por 15s: concede +5 de ATK e faz seus ataques ignorarem a esquiva do inimigo. Carga: 50s.",
  reator_turbo: "Ativo por 10s: dobra a velocidade de recarga da sua barra de energia, permitindo usar habilidades com muito mais frequ?ncia. Carga: 60s.",
  vestes_de_gal: "Ativo por 30s: impede o inimigo de receber buffs e torna voc? imune a debuffs enquanto durar. Carga: 50s."
};

export function applyAuxDesc(aux) {
  if (!aux || !aux.id) return aux;
  const desc = AUX_DESC[aux.id];
  return desc ? { ...aux, desc } : aux;
}
