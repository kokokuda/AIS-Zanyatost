
const express = require('express');
const { requireRole, wrap } = require('../middleware/auth');
const specialists = require('../repositories/specialistRepository');
const benefits = require('../repositories/benefitRepository');
const training = require('../repositories/trainingRepository');

const router = express.Router();

router.use(requireRole('Специалист службы занятости'));

// Главная страница специалиста.
router.get('/', wrap(async (req, res) => {
  const search = String(req.query.search || '').trim().slice(0, 200);

  const [jobseekers, vacancies] = await Promise.all([
    specialists.listJobseekers(search, req.session.user.id),
    specialists.listOpenVacancies()
  ]);

  const flash = req.session.flash || null;
  delete req.session.flash;

  res.render('specialist/dashboard', {
    title: 'Соискатели и статусы',
    jobseekers,
    vacancies,
    search,
    flash
  });
}));

// Карточка заявления соискателя.
router.get('/applications/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(404).render('error', {
      title: 'Заявление не найдено',
      message: 'Проверьте номер заявления.'
    });
  }

  const application = await specialists.getApplicationDetails(id);

  if (!application) {
    return res.status(404).render('error', {
      title: 'Заявление не найдено',
      message: 'Заявление не найдено или недоступно.'
    });
  }

  const [vacancies, benefit, organizations, trainings] = await Promise.all([
    specialists.listOpenVacancies(),
    benefits.findByApplication(id),
    training.listOrganizations(),
    training.listByApplication(id)
  ]);

  const flash = req.session.flash || null;
  delete req.session.flash;

  res.render('specialist/application', {
    title: 'Заявление соискателя',
    application,
    vacancies,
    benefit,
    organizations: organizations || [],
    trainings: trainings || [],
    user: req.session.user,
    flash
  });
}));

// Создание направления на обучение.
router.post('/applications/:id/training', wrap(async (req, res) => {
  const applicationId = Number(req.params.id);
  const organizationId = Number(req.body.organizationId);
  const program = String(req.body.program || '').trim();

  if (
    !Number.isInteger(applicationId) ||
    applicationId <= 0 ||
    !Number.isInteger(organizationId) ||
    organizationId <= 0 ||
    !program ||
    program.length > 200
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Выберите образовательную организацию и укажите программу обучения (до 200 символов).'
    };

    return res.redirect(`/specialist/applications/${req.params.id}`);
  }

  const created = await training.create(
    applicationId,
    req.session.user.id,
    organizationId,
    program
  );

  req.session.flash = created
    ? {
        type: 'success',
        message: 'Направление на обучение успешно создано.'
      }
    : {
        type: 'error',
        message: 'Не удалось создать направление. Проверьте, закреплено ли заявление за вами и существует ли выбранная организация.'
      };

  res.redirect(`/specialist/applications/${applicationId}`);
}));


// Фиксация результата обучения специалистом.
router.post('/training/:id/result', wrap(async (req, res) => {
  const trainingId = Number(req.params.id);
  const result = String(req.body.result || '');

  const allowedResults = [
    'обучение пройдено',
    'обучение прервано'
  ];

  if (
    !Number.isInteger(trainingId) ||
    trainingId <= 0 ||
    !allowedResults.includes(result)
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Выберите корректный результат обучения.'
    };

    return res.redirect('/specialist');
  }

  const saved = await training.completeTraining(
    trainingId,
    req.session.user.id,
    result
  );

  req.session.flash = saved
    ? {
        type: 'success',
        message: 'Результат обучения успешно сохранён.'
      }
    : {
        type: 'error',
        message: 'Не удалось сохранить результат. Проверьте статус направления или его назначение.'
      };

  const applicationId = Number(req.body.applicationId);

  res.redirect(
    Number.isInteger(applicationId) && applicationId > 0
      ? `/specialist/applications/${applicationId}`
      : '/specialist'
  );
}));


// Изменение статуса соискателя.
router.post('/jobseekers/:id/status', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.status || '');
  const reason = String(req.body.reason || '').trim();

  const allowed = [
    'В поиске работы',
    'Зарегистрирован для поиска подходящей работы',
    'Признан безработным',
    'Трудоустроен',
    'Снят с учёта',
    'Отказано в признании безработным'
  ];

  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    !allowed.includes(status) ||
    reason.length > 500 ||
    (status === 'Отказано в признании безработным' && !reason)
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Проверьте выбранный статус и укажите причину отказа, если отказываете в признании безработным.'
    };

    return res.redirect('/specialist');
  }

  const updated = await specialists.updateJobseekerStatus(
    id,
    status,
    req.session.user.id,
    reason
  );

  req.session.flash = updated
    ? {
        type: 'success',
        message: 'Статус соискателя обновлён.'
      }
    : {
        type: 'error',
        message: 'Соискатель не найден.'
      };

  const applicationId = Number(req.body.applicationId);

  res.redirect(
    req.body.returnTo === 'detail' &&
    Number.isInteger(applicationId) &&
    applicationId > 0
      ? `/specialist/applications/${applicationId}`
      : '/specialist'
  );
}));

// Закрепление заявления за специалистом.
router.post('/applications/:id/assign', wrap(async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    req.session.flash = {
      type: 'error',
      message: 'Некорректный номер заявления.'
    };

    return res.redirect('/specialist');
  }

  const updated = await specialists.assignApplication(
    id,
    req.session.user.id
  );

  req.session.flash = updated
    ? {
        type: 'success',
        message: 'Заявление закреплено за вами.'
      }
    : {
        type: 'error',
        message: 'Не удалось закрепить заявление: оно уже назначено другому специалисту или закрыто.'
      };

  res.redirect('/specialist');
}));

// Предложение вакансии соискателю.
router.post('/applications/:id/offers', wrap(async (req, res) => {
  const applicationId = Number(req.params.id);
  const vacancyId = Number(req.body.vacancyId);

  if (
    !Number.isInteger(applicationId) ||
    applicationId <= 0 ||
    !Number.isInteger(vacancyId) ||
    vacancyId <= 0
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Выберите заявление и вакансию.'
    };

    return res.redirect('/specialist');
  }

  const created = await specialists.createJobOffer(
    applicationId,
    vacancyId,
    req.session.user.id
  );

  req.session.flash = created
    ? {
        type: 'success',
        message: 'Вакансия предложена соискателю. Она появится в его личном кабинете.'
      }
    : {
        type: 'error',
        message: 'Не удалось предложить вакансию. Проверьте назначение заявления, статус вакансии и отсутствие дубликата.'
      };

  res.redirect(
    req.body.returnTo === 'detail'
      ? `/specialist/applications/${applicationId}`
      : '/specialist'
  );
}));

// Назначение и изменение пособия.
router.post('/applications/:id/benefit', wrap(async (req, res) => {
  const applicationId = Number(req.params.id);
  const amount = Number(req.body.amount);
  const startDate = String(req.body.startDate || '');
  const endDate = String(req.body.endDate || '');
  const status = String(req.body.status || '');

  const allowed = [
    'назначено',
    'приостановлено',
    'прекращено'
  ];

  if (
    !Number.isInteger(applicationId) ||
    applicationId <= 0 ||
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > 1000000 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
    endDate < startDate ||
    !allowed.includes(status)
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Проверьте сумму, даты и статус пособия.'
    };

    return res.redirect(`/specialist/applications/${req.params.id}`);
  }

  const application = await specialists.getApplicationDetails(applicationId);

  if (!application) {
    req.session.flash = {
      type: 'error',
      message: 'Заявление не найдено.'
    };

    return res.redirect('/specialist');
  }

  const saved = await specialists.saveBenefit(
    applicationId,
    amount,
    startDate,
    endDate,
    status,
    req.session.user.id
  );

  req.session.flash = saved
    ? {
        type: 'success',
        message: 'Данные о пособии сохранены.'
      }
    : {
        type: 'error',
        message: 'Пособие можно назначить только соискателю со статусом «Признан безработным». Сначала измените статус занятости.'
      };

  res.redirect(`/specialist/applications/${applicationId}`);
}));

// Изменение статуса предпенсионера.
router.post('/applications/:id/pre-retirement', wrap(async (req, res) => {
  const applicationId = Number(req.params.id);
  const isPreRetirement = String(req.body.preRetirement || '');

  if (
    !Number.isInteger(applicationId) ||
    applicationId <= 0 ||
    !['0', '1'].includes(isPreRetirement)
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Выберите корректный статус предпенсионера.'
    };

    return res.redirect('/specialist');
  }

  const application = await specialists.getApplicationDetails(applicationId);

  if (!application) {
    req.session.flash = {
      type: 'error',
      message: 'Заявление не найдено.'
    };

    return res.redirect('/specialist');
  }

  const updated = await specialists.updatePreRetirement(
    applicationId,
    Number(isPreRetirement)
  );

  req.session.flash = updated
    ? {
        type: 'success',
        message: 'Статус предпенсионера обновлён.'
      }
    : {
        type: 'error',
        message: 'Не удалось обновить статус предпенсионера.'
      };

  res.redirect(`/specialist/applications/${applicationId}`);
}));

module.exports = router;
