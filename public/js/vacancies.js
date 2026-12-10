(() => {
  const modal = document.getElementById('responseModal');
  if (!modal) return;

  const form = document.getElementById('responseForm');
  const title = document.getElementById('responseVacancyTitle');
  const closeButton = document.getElementById('closeResponseModal');
  const cancelButton = document.getElementById('cancelResponse');

  function closeModal() {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
  }

  function openModal(button) {
    const vacancyId = button.dataset.vacancyId;
    form.action = `/jobseeker/vacancies/${encodeURIComponent(vacancyId)}/respond`;
    title.textContent = button.dataset.vacancyTitle || 'Выберите резюме';
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
  }

  document.querySelectorAll('[data-vacancy-id]').forEach((button) => {
    button.addEventListener('click', () => openModal(button));
  });

  closeButton.addEventListener('click', closeModal);
  cancelButton.addEventListener('click', closeModal);

  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.classList.contains('active')) closeModal();
  });
})();
