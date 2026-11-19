// js/pages/seletor/tabelas.js — modal com as tabelas de vantagem/desvantagem.

export function initTabelas() {
    const modal = document.getElementById('tabelas-modal');
    const button = document.getElementById('btn-tabelas');
    if (!modal || !button) return;

    const show = (name) => {
        modal.querySelectorAll('[data-tab]').forEach(tab => {
            const on = tab.dataset.tab === name;
            tab.classList.toggle('on', on);
            tab.setAttribute('aria-selected', String(on));
        });
        modal.querySelectorAll('[data-tab-img]').forEach(img => { img.hidden = img.dataset.tabImg !== name; });
    };

    const open = () => {
        modal.hidden = false;
        document.body.style.overflow = 'hidden';
        show('elementos');
        modal.querySelector('.tab-close')?.focus();
    };

    const close = () => {
        modal.hidden = true;
        document.body.style.overflow = '';
        button.focus();
    };

    button.addEventListener('click', open);
    modal.querySelector('#tabelas-close').addEventListener('click', close);
    modal.addEventListener('click', (event) => { if (event.target === modal) close(); });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !modal.hidden) close();
    });
    modal.querySelectorAll('[data-tab]').forEach(tab => tab.addEventListener('click', () => show(tab.dataset.tab)));
    modal.querySelectorAll('[data-tab-img]').forEach(img => img.addEventListener('click', () => window.open(img.src, '_blank', 'noopener')));
}
