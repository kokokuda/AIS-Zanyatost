// Личный кабинет работодателя.
const express = require('express');
const employers = require('../repositories/employerRepository');
const interviews = require('../repositories/interviewRepository');
const { requireRole, wrap } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('Работодатель'));

function parseVacancyForm(body) {
  const position = String(body.position || '').trim();
  const requirements = String(body.requirements || '').trim();
  const conditions = String(body.conditions || '').trim();
  const region = String(body.region || '').trim();
  const salaryText = String(body.salary || '').trim();
  const salary = salaryText === '' ? null : Number(salaryText);

  let error = null;
  if (!position || position.length > 150) {
    error = 'Укажите должность длиной не более 150 символов.';
  } else if (requirements.length > 2000 || conditions.length > 2000) {
    error = 'Требования и условия должны содержать не более 2000 символов каждое.';
  } else if (region.length > 100) {
    error = 'Регион должен содержать не более 100 символов.';
  } else if (salary !== null && (!Number.isFinite(salary) || salary < 0 || salary > 9999999999999999)) {
    error = 'Укажите корректную неотрицательную зарплату.';
  }

  return {
    data: { position, requirements, conditions, region, salary },
    error,
  };
}

async function renderVacancyForm(req, res, options = {}) {
  const profile = await employers.getProfile(req.session.user.id);
  res.status(options.status || 200).render('employer/vacancy-form', {
    title: options.title || 'Разместить вакансию',
    current: '/employer/vacancies/new',
    profile,
    vacancy: options.vacancy || null,
    error: options.error || null,
    isEdit: options.isEdit !== undefined ? options.isEdit : Boolean(options.vacancy),
  });
}

// Главная страница работодателя — список его вакансий.
router.get('/', (req, res) => res.redirect('/employer/vacancies'));

router.get('/vacancies', wrap(async (req, res) => {
  const [profile, vacancies] = await Promise.all([
    employers.getProfile(req.session.user.id),
    employers.listVacancies(req.session.user.id),
  ]);
  const stats = {
    open: vacancies.filter(v => String(v.Статус).toLowerCase() === 'открыта').length,
    closed: vacancies.filter(v => String(v.Статус).toLowerCase() === 'закрыта').length,
    responses: vacancies.reduce((sum, v) => sum + Number(v.Количество_откликов || 0), 0),
  };
  const messages = {
    created: 'Вакансия успешно размещена.',
    updated: 'Изменения вакансии сохранены.',
    closed: 'Вакансия закрыта.',
    reopened: 'Вакансия снова открыта.',
  };
  let notice = messages[String(req.query.success || '')] || null;
  let errorNotice = req.query.error === 'closed'
    ? 'Закрытую вакансию нельзя редактировать. Сначала откройте её снова.'
    : null;
  res.render('employer/vacancies', {
    title: 'Мои вакансии',
    current: '/employer/vacancies',
    profile, vacancies, stats,
    success: notice,
    error: errorNotice,
  });
}));

router.get('/vacancies/new', wrap(async (req, res) => {
  await renderVacancyForm(req, res);
}));

router.post('/vacancies', wrap(async (req, res) => {
  const { data, error } = parseVacancyForm(req.body);
  if (error) return renderVacancyForm(req, res, { status: 400, error, vacancy: data, isEdit: false });
  await employers.createVacancy(req.session.user.id, data);
  res.redirect('/employer/vacancies?success=created');
}));

router.get('/vacancies/:id/edit', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).render('error', {
    title: 'Вакансия не найдена', message: 'Проверьте ссылку и попробуйте ещё раз.',
  });
  const vacancy = await employers.getVacancy(id, req.session.user.id);
  if (!vacancy) return res.status(404).render('error', {
    title: 'Вакансия не найдена', message: 'Вакансия не найдена или не принадлежит вашей организации.',
  });
  if (String(vacancy.Статус).toLowerCase() !== 'открыта') {
    return res.redirect('/employer/vacancies?error=closed');
  }
  await renderVacancyForm(req, res, { title: 'Редактирование вакансии', vacancy });
}));

router.post('/vacancies/:id/edit', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).send('Некорректный идентификатор вакансии.');
  const vacancy = await employers.getVacancy(id, req.session.user.id);
  if (!vacancy) return res.status(404).render('error', {
    title: 'Вакансия не найдена', message: 'Вакансия не найдена или не принадлежит вашей организации.',
  });
  if (String(vacancy.Статус).toLowerCase() !== 'открыта') {
    return res.redirect('/employer/vacancies?error=closed');
  }
  const { data, error } = parseVacancyForm(req.body);
  if (error) return renderVacancyForm(req, res, {
    status: 400,
    title: 'Редактирование вакансии',
    vacancy: { ...vacancy, ...data },
    error,
    isEdit: true,
  });
  await employers.updateVacancy(id, req.session.user.id, data);
  res.redirect('/employer/vacancies?success=updated');
}));

router.post('/vacancies/:id/close', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).send('Некорректный идентификатор вакансии.');
  await employers.setVacancyStatus(id, req.session.user.id, 'закрыта');
  res.redirect('/employer/vacancies?success=closed');
}));

router.post('/vacancies/:id/reopen', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).send('Некорректный идентификатор вакансии.');
  await employers.setVacancyStatus(id, req.session.user.id, 'открыта');
  res.redirect('/employer/vacancies?success=reopened');
}));

router.get('/responses', wrap(async (req, res) => {
  const filters = {
    candidate: String(req.query.candidate || '').trim(),
    vacancyId: String(req.query.vacancyId || '').trim(),
  };
  const vacancyNumber = filters.vacancyId ? Number(filters.vacancyId) : null;
  filters.vacancyId = Number.isInteger(vacancyNumber) && vacancyNumber > 0 ? vacancyNumber : null;

  const [profile, vacancies, responses] = await Promise.all([
    employers.getProfile(req.session.user.id),
    employers.listVacancyOptions(req.session.user.id),
    employers.listResponses(req.session.user.id, filters),
  ]);
  res.render('employer/responses', {
    title: 'Отклики соискателей',
    current: '/employer/responses',
    profile, vacancies, responses,
    filters: { candidate: filters.candidate, vacancyId: filters.vacancyId ? String(filters.vacancyId) : '' },
  });
}));


// Форма приглашения на собеседование.
router.get('/responses/:id/interview', wrap(async (req, res) => {
  const responseId = Number(req.params.id);
  if (!Number.isInteger(responseId) || responseId <= 0) return res.status(404).render('error', { title: 'Отклик не найден', message: 'Некорректный номер отклика.' });
  const response = await interviews.getResponseForEmployer(responseId, req.session.user.id);
  if (!response) return res.status(404).render('error', { title: 'Отклик не найден', message: 'Отклик не найден или не относится к вашим вакансиям.' });
  res.render('employer/interview-form', { title: 'Приглашение на собеседование', response, error: null, values: {} });
}));

router.post('/responses/:id/interview', wrap(async (req, res) => {
  const responseId = Number(req.params.id);
  const response = await interviews.getResponseForEmployer(responseId, req.session.user.id);
  if (!Number.isInteger(responseId) || responseId <= 0 || !response) return res.status(404).render('error', { title: 'Отклик не найден', message: 'Отклик не найден или не относится к вашим вакансиям.' });
  const dateRaw = String(req.body.dateTime || '').trim();
  const dateTime = new Date(dateRaw);
  const format = String(req.body.format || '').trim();
  const place = String(req.body.place || '').trim();
  const link = String(req.body.link || '').trim();
  const message = String(req.body.message || '').trim();
  let error = null;
  if (!dateRaw || Number.isNaN(dateTime.getTime()) || dateTime <= new Date()) error = 'Укажите корректные дату и время в будущем.';
  else if (!['Онлайн', 'Очно'].includes(format)) error = 'Выберите формат собеседования.';
  else if (format === 'Очно' && !place) error = 'Для очного собеседования укажите адрес.';
  else if (format === 'Онлайн' && !link) error = 'Для онлайн-собеседования укажите ссылку.';
  else if (place.length > 300 || link.length > 500 || message.length > 1000) error = 'Проверьте длину места, ссылки и сообщения.';
  const values = { dateTime: dateRaw, format, place, link, message };
  if (error) return res.status(400).render('employer/interview-form', { title: 'Приглашение на собеседование', response, error, values });
  const result = await interviews.create(req.session.user.id, responseId, { dateTime, format, place, link, message });
  if (result.Result === 'ACTIVE_EXISTS') return res.status(409).render('employer/interview-form', { title: 'Приглашение на собеседование', response, error: 'По этому отклику уже есть активное приглашение.', values });
  if (result.Result !== 'CREATED') return res.status(404).render('error', { title: 'Отклик не найден', message: 'Не удалось создать приглашение.' });
  res.redirect('/employer/interviews?success=created');
}));

router.get('/interviews', wrap(async (req, res) => {
  const items = await interviews.listByEmployer(req.session.user.id);
  res.render('employer/interviews', { title: 'Собеседования', current: '/employer/interviews', items, success: String(req.query.success || '') });
}));

router.post('/interviews/:id/result', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const result = String(req.body.result || '').trim();
  const allowed = ['Успешно', 'Отказ работодателя', 'Отказ соискателя', 'Повторное собеседование'];
  if (!Number.isInteger(id) || id <= 0 || !allowed.includes(result)) return res.status(400).send('Некорректный результат собеседования.');
  const updated = await interviews.setResult(id, req.session.user.id, result);
  if (!updated) return res.status(409).send('Результат можно указать только для принятого приглашения, относящегося к вашей организации.');
  res.redirect('/employer/interviews?success=result');
}));

router.get('/responses/:id/resume', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).render('error', {
    title: 'Резюме не найдено', message: 'Проверьте ссылку и попробуйте ещё раз.',
  });
  const response = await employers.getResponse(id, req.session.user.id);
  if (!response) return res.status(404).render('error', {
    title: 'Резюме не найдено', message: 'Отклик не найден или не относится к вашим вакансиям.',
  });
  res.render('employer/resume', {
    title: 'Резюме соискателя',
    current: '/employer/responses',
    profile: await employers.getProfile(req.session.user.id),
    response,
  });
}));

module.exports = router;
