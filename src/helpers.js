// Вспомогательные функции для шаблонов (форматирование и цвета плашек).

const ACTIVE_STATUSES = [
  'зарегистрирован в целях поиска подходящей работы',
  'безработный',
];

// Даты из SQL Server приходят как «время по UTC», поэтому форматируем в UTC —
// так на экране останется то же значение, что записано в базе.
function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('ru-RU', {
    timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

function fmtMoney(n) {
  if (n === null || n === undefined) return '—';
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' }).format(n);
}

// «Петров Виктор Васильевич» -> «Петров В. В.»
function shortName(full) {
  if (!full) return '';
  const [last, ...rest] = full.trim().split(/\s+/);
  return [last, ...rest.map((p) => p[0].toUpperCase() + '.')].join(' ');
}

function capFirst(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

// Цвет плашки по статусу заявления
function applicationBadge(status) {
  switch (status) {
    case 'безработный': return 'badge-ok';
    case 'отказано в признании безработным': return 'badge-no';
    case 'трудоустроен':
    case 'снят с учёта': return 'badge-neutral';
    default: return 'badge-wait'; // зарегистрирован в целях поиска подходящей работы
  }
}

function benefitBadge(status) {
  switch (status) {
    case 'выплачивается': return 'badge-ok';
    case 'прекращено': return 'badge-no';
    default: return 'badge-wait'; // назначено, приостановлено
  }
}

function outcomeBadge(outcome) {
  if (!outcome) return 'badge-wait';
  return outcome === 'приглашён на работу' ? 'badge-ok' : 'badge-neutral';
}

function trainingBadge(result) {
  if (!result) return 'badge-wait';
  return result === 'обучение пройдено' ? 'badge-ok' : 'badge-no';
}

module.exports = {
  ACTIVE_STATUSES, fmtDate, fmtMoney, shortName, capFirst,
  applicationBadge, benefitBadge, outcomeBadge, trainingBadge,
};
