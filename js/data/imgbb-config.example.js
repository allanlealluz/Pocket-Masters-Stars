// js/data/imgbb-config.example.js
//
// Modelo de configuração da chave do imgbb. O código procura a chave em:
//   1) window.POCKET_IMGBB_KEY = 'SUA_CHAVE'   (antes de carregar js/data/imgbb.js)
//   2) localStorage.setItem('pocketImgbKey', 'SUA_CHAVE')
//   3) js/data/imgbb-config.js        (deploy; gitignored)
//   4) js/data/imgbb-config.local.js  (local; gitignored)
//
// Para publicar sem secrets na hospedagem:
//   - se o deploy envia a pasta direto (ex.: upload/wrangler): copie este arquivo
//     para js/data/imgbb-config.js e preencha a chave; ele é enviado junto;
//   - se o deploy vem do GitHub: um arquivo gitignored NÃO chega lá. Nesse caso a
//     chave precisa estar num arquivo versionado (ela será pública no navegador de
//     qualquer forma) ou usar um proxy/Worker que guarde a chave no servidor.
//
// Lembre: chave no navegador é pública. Nunca use uma chave que dê acesso a algo
// sensível no imgbb (a conta) e revogue/rotacione se houver abuso.

export const IMGBB_KEY = '';
