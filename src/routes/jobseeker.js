
// Раздел соискателя.
const express = require('express');
const applications = require('../repositories/applicationRepository');
const benefits = require('../repositories/benefitRepository');
const offers = require('../repositories/jobOfferRepository');
const trainings = require('../repositories/trainingRepository');
const { requireRole, wrap } = require('../middleware/auth');
const { ACTIVE_STATUSES } = require('../helpers');
const resumes = require('../repositories/resumeRepository');
const vacancies = require('../repositories/vacancyRepository');
const responses = require('../repositories/responseRepository');
const interviews = require('../repositories/interviewRepository');
const specialistStatuses = require('../repositories/specialistRepository');
const path = require('path');
const { multipartUpload } = require('../multipart');

const router = express.Router();

// Загрузка файла резюме.
const resumeUploadMiddleware = multipartUpload({
  fieldName: 'resumeFile',
  destination: path.join(__dirname, '../../public/uploads/resumes'),
  maxBytes: 5 * 1024 * 1024,
  allowedExtensions: ['.pdf', '.doc', '.docx'],
});

// Обработка ошибок загрузки резюме.
const resumeUpload = (req, res, next) => {
  resumeUploadMiddleware(req, res, async (err) => {
    if (!err) return next();

    try {
      const items = await resumes.listByJobseeker(req.session.user.id);

      return res.status(err.status || 400).render('jobseeker/resumes', {
        title: 'Мои резюме',
        nav: 'jobseeker',
        current: '/jobseeker/resumes',
        user: req.session.user,
        resumes: items,
        error: err.message,
      });
    } catch (renderError) {
      next(renderError);
    }
  });
};

// Загрузка файла справки.
const certificateUpload = multipartUpload({
  fieldName: 'certificateFile',
  destination: path.join(__dirname, '../../public/uploads/certificates'),
  maxBytes: 5 * 1024 * 1024,
  allowedExtensions: ['.pdf', '.doc', '.docx'],
});

// Проверка роли пользователя.
router.use(requireRole('Соискатель'));

// =====================================================
// ЛИЧНЫЙ КАБИНЕТ
// =====================================================

router.get('/', wrap(async (req, res) => {
  const application = await applications.findLatestByJobseeker(req.session.user.id);
  const employmentStatus = await specialistStatuses.getJobseekerStatus(req.session.user.id);

  let benefit = null;
  let certificate = null;
  let jobOffers = [];
  let referrals = [];

  if (application) {
    const id = application.Код_заявления;

    [benefit, certificate, jobOffers, referrals] = await Promise.all([
      benefits.findByApplication(id),
      benefits.findCertificateByApplication(id),
      offers.listByApplication(id),
      trainings.listByApplication(id),
    ]);
  }

  const flash = req.session.flash || null;
  delete req.session.flash;

  res.render('jobseeker/cabinet', {
    title: 'Личный кабинет',
    nav: 'jobseeker',
    current: '/jobseeker',
    user: req.session.user,
    application,
    employmentStatus,
    benefit,
    certificate,
    jobOffers,
    referrals,
    hasActive: !!application && ACTIVE_STATUSES.includes(application.Статус),
    flash,
  });
}));

// =====================================================
// ЗАЯВЛЕНИЕ НА ПОСТАНОВКУ НА УЧЁТ
// =====================================================

router.get('/application', wrap(async (req, res) => {
  const application = await applications.findLatestByJobseeker(req.session.user.id);
  const hasActive = !!application && ACTIVE_STATUSES.includes(application.Статус);

  const flash = req.session.flash || null;
  delete req.session.flash;

  res.render('jobseeker/application', {
    title: 'Заявление на постановку на учёт',
    nav: 'jobseeker',
    current: '/jobseeker/application',
    user: req.session.user,
    application,
    hasActive,
    flash,
  });
}));

router.post('/application', certificateUpload, wrap(async (req, res) => {
  const data = {
    education: (req.body.education || '').trim(),
    lastJob: (req.body.lastJob || '').trim(),
    lastPosition: (req.body.lastPosition || '').trim(),
    reason: (req.body.reason || '').trim(),
    passportSeries: String(req.body.passportSeries || '').trim(),
    passportNumber: String(req.body.passportNumber || '').trim(),
    passportIssuedBy: String(req.body.passportIssuedBy || '').trim(),
    passportIssueDate: String(req.body.passportIssueDate || '').trim(),
    passportDivisionCode: String(req.body.passportDivisionCode || '').trim(),
    certificatePath: req.file
      ? `/uploads/certificates/${req.file.filename}`
      : null,
  };

  const issueDate = new Date(`${data.passportIssueDate}T00:00:00`);

  if (
    !req.body.confirm ||
    !data.education ||
    data.education.length > 200 ||
    data.lastJob.length > 200 ||
    data.lastPosition.length > 150 ||
    data.reason.length > 300 ||
    !/^\d{4}$/.test(data.passportSeries) ||
    !/^\d{6}$/.test(data.passportNumber) ||
    !data.passportIssuedBy ||
    data.passportIssuedBy.length > 500 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data.passportIssueDate) ||
    Number.isNaN(issueDate.getTime()) ||
    issueDate > new Date() ||
    !/^\d{3}-\d{3}$/.test(data.passportDivisionCode)
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Проверьте обязательные поля и подтвердите достоверность сведений.',
    };

    return res.redirect('/jobseeker/application');
  }

  const result = await applications.create(req.session.user.id, data);

  req.session.flash = result.created
    ? {
        type: 'success',
        message: 'Заявление успешно подано и сохранено.',
      }
    : {
        type: 'error',
        message: 'У вас уже есть действующее заявление. Новое заявление подать нельзя.',
      };

  res.redirect('/jobseeker/application');
}));

// =====================================================
// РЕЗЮМЕ
// =====================================================

// Список резюме текущего соискателя.
router.get('/resumes', wrap(async (req, res) => {
  const items = await resumes.listByJobseeker(req.session.user.id);

  const flash = req.session.flash || null;
  delete req.session.flash;

  res.render('jobseeker/resumes', {
    title: 'Мои резюме',
    nav: 'jobseeker',
    current: '/jobseeker/resumes',
    user: req.session.user,
    resumes: items,
    flash,
  });
}));

// Создание нового резюме.
router.post('/resumes', resumeUpload, wrap(async (req, res) => {
  const position = (req.body.position || '').trim();
  const experience = Number(req.body.experience);

  const education = (req.body.education || '').trim() || null;
  const skills = (req.body.skills || '').trim() || null;
  const region = (req.body.region || '').trim() || null;

  const salaryValue = req.body.salary;
  const salary = salaryValue === '' || salaryValue === undefined
    ? null
    : Number(salaryValue);

  // Проверка обязательных полей.
  if (
    !position ||
    position.length > 150 ||
    !Number.isInteger(experience) ||
    experience < 0 ||
    experience > 255
  ) {
    const items = await resumes.listByJobseeker(req.session.user.id);

    return res.status(400).render('jobseeker/resumes', {
      title: 'Мои резюме',
      nav: 'jobseeker',
      current: '/jobseeker/resumes',
      user: req.session.user,
      resumes: items,
      error: 'Проверьте должность и опыт работы. Все обязательные поля должны быть заполнены корректно.',
    });
  }

  // Проверка необязательных полей.
  if (
    (education && education.length > 200) ||
    (skills && skills.length > 1000) ||
    (region && region.length > 100) ||
    (salary !== null && (!Number.isFinite(salary) || salary < 0))
  ) {
    const items = await resumes.listByJobseeker(req.session.user.id);

    return res.status(400).render('jobseeker/resumes', {
      title: 'Мои резюме',
      nav: 'jobseeker',
      current: '/jobseeker/resumes',
      user: req.session.user,
      resumes: items,
      error: 'Проверьте корректность дополнительных полей.',
    });
  }

  await resumes.create(req.session.user.id, {
    position,
    experience,
    education,
    skills,
    salary,
    region,
    filePath: req.file ? `/uploads/resumes/${req.file.filename}` : null,
  });

  res.redirect('/jobseeker/resumes');
}));

// Удаление резюме.
router.post('/resumes/:id/delete', wrap(async (req, res) => {
  const resumeId = Number(req.params.id);

  if (!Number.isInteger(resumeId) || resumeId <= 0) {
    return res.status(400).send('Некорректный идентификатор резюме');
  }

  await resumes.remove(resumeId, req.session.user.id);

  res.redirect('/jobseeker/resumes');
}));

// =====================================================
// ПОИСК ВАКАНСИЙ
// =====================================================

router.get('/vacancies', wrap(async (req, res) => {
  const filters = {
    position: (req.query.position || '').trim(),
    region: (req.query.region || '').trim(),
    salary: req.query.salary || null,
  };

  const salaryRaw = String(req.query.salary || '').trim();
  const salaryNumber = salaryRaw === '' ? null : Number(salaryRaw);

  if (salaryNumber !== null && (!Number.isFinite(salaryNumber) || salaryNumber < 0)) {
    filters.salary = null;
  } else {
    filters.salary = salaryNumber;
  }

  const [items, userResumes] = await Promise.all([
    vacancies.search(filters, req.session.user.id),
    resumes.listByJobseeker(req.session.user.id),
  ]);

  const flash = req.session.flash || null;
  delete req.session.flash;

  res.render('jobseeker/vacancies', {
    title: 'Поиск вакансий',
    nav: 'jobseeker',
    current: '/jobseeker/vacancies',
    user: req.session.user,
    vacancies: items,
    filters,
    resumes: userResumes,
    flash,
  });
}));

// Отправка отклика на вакансию.
router.post('/vacancies/:id/respond', wrap(async (req, res) => {
  const vacancyId = Number(req.params.id);
  const resumeId = Number(req.body.resumeId);

  if (
    !Number.isInteger(vacancyId) || vacancyId <= 0 ||
    !Number.isInteger(resumeId) || resumeId <= 0
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Не удалось отправить отклик: проверьте выбранную вакансию и резюме.',
    };

    return res.redirect('/jobseeker/vacancies');
  }

  const result = await responses.create(
    vacancyId,
    resumeId,
    req.session.user.id
  );

  const messages = {
    CREATED: {
      type: 'success',
      message: 'Отклик успешно отправлен работодателю.',
    },
    DUPLICATE: {
      type: 'error',
      message: 'Вы уже откликались на эту вакансию.',
    },
    RESUME_NOT_OWNED: {
      type: 'error',
      message: 'Выбранное резюме не принадлежит вашему аккаунту.',
    },
    VACANCY_NOT_OPEN: {
      type: 'error',
      message: 'Эта вакансия больше не доступна для отклика.',
    },
  };

  req.session.flash = messages[result.Result] || {
    type: 'error',
    message: 'Не удалось отправить отклик. Попробуйте ещё раз.',
  };

  res.redirect('/jobseeker/vacancies');
}));

// =====================================================
// ОТКЛИКИ
// =====================================================

router.get('/responses', wrap(async (req, res) => {
  const items = await responses.listByJobseeker(req.session.user.id);

  res.render('jobseeker/responses', {
    title: 'Мои отклики',
    nav: 'jobseeker',
    current: '/jobseeker/responses',
    user: req.session.user,
    responses: items,
  });
}));

// =====================================================
// СОБЕСЕДОВАНИЯ
// =====================================================

router.get('/interviews', wrap(async (req, res) => {
  const items = await interviews.listByJobseeker(req.session.user.id);

  const flash = req.session.flash || null;
  delete req.session.flash;

  res.render('jobseeker/interviews', {
    title: 'Мои собеседования',
    nav: 'jobseeker',
    current: '/jobseeker/interviews',
    user: req.session.user,
    items,
    flash,
  });
}));

router.post('/interviews/:id/respond', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const decision = String(req.body.decision || '');

  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    !['Принято', 'Отклонено'].includes(decision)
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Некорректный ответ на приглашение.',
    };

    return res.redirect('/jobseeker/interviews');
  }

  const updated = await interviews.respond(
    id,
    req.session.user.id,
    decision
  );

  req.session.flash = updated
    ? {
        type: 'success',
        message: decision === 'Принято'
          ? 'Вы приняли приглашение.'
          : 'Вы отклонили приглашение.',
      }
    : {
        type: 'error',
        message: 'Приглашение уже обработано или не относится к вашему аккаунту.',
      };

  res.redirect('/jobseeker/interviews');
}));

// =====================================================
// ПРЕДЛОЖЕНИЯ ОБ ОБУЧЕНИИ
// =====================================================

router.post('/training/:id/respond', wrap(async (req, res) => {
  const trainingId = Number(req.params.id);
  const decision = String(req.body.decision || '');

  if (
    !Number.isInteger(trainingId) ||
    trainingId <= 0 ||
    !['Принято', 'Отклонено'].includes(decision)
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Некорректный ответ на предложение обучения.',
    };

    return res.redirect('/jobseeker');
  }

  const updated = await trainings.respond(
    trainingId,
    req.session.user.id,
    decision
  );

  req.session.flash = updated
    ? {
        type: 'success',
        message: decision === 'Принято'
          ? 'Вы приняли предложение об обучении.'
          : 'Вы отклонили предложение об обучении.',
      }
    : {
        type: 'error',
        message: 'Предложение уже обработано или не относится к вашему аккаунту.',
      };

  res.redirect('/jobseeker');
}));

// =====================================================
// ВАРИАНТЫ РАБОТЫ
// =====================================================

router.get('/variants', wrap(async (req, res) => {
  const application = await applications.findLatestByJobseeker(req.session.user.id);

  const items = application
    ? await offers.listByApplication(application.Код_заявления)
    : [];

  const flash = req.session.flash || null;
  delete req.session.flash;

  res.render('jobseeker/variants', {
    title: 'Варианты работы',
    nav: 'jobseeker',
    current: '/jobseeker/variants',
    user: req.session.user,
    application,
    variants: items,
    flash,
  });
}));

// Сохранение результата переговоров по варианту работы.
router.post('/variants/:id/result', wrap(async (req, res) => {
  const variantId = Number(req.params.id);
  const outcome = (req.body.outcome || '').trim();
  const reason = (req.body.reason || '').trim();

  const allowed = [
    'приглашён на работу',
    'отказ работодателя',
    'отказ соискателя',
  ];

  if (
    !Number.isInteger(variantId) ||
    variantId <= 0 ||
    !allowed.includes(outcome) ||
    reason.length > 600 ||
    (
      (outcome === 'отказ соискателя' || outcome === 'отказ работодателя') &&
      !reason
    )
  ) {
    req.session.flash = {
      type: 'error',
      message: 'Выберите результат. Для отказа обязательно укажите причину.',
    };

    return res.redirect('/jobseeker/variants');
  }

  const updated = await offers.reportOutcome(
    req.session.user.id,
    variantId,
    outcome,
    reason
  );

  req.session.flash = updated
    ? {
        type: 'success',
        message: 'Результат переговоров сохранён.',
      }
    : {
        type: 'error',
        message: 'Не удалось сохранить результат: вариант уже обработан или не относится к вашему заявлению.',
      };

  res.redirect('/jobseeker/variants');
}));

module.exports = router;
