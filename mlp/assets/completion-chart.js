'use strict';

function parseIsoDay(iso) {
  return new Date(iso + 'T12:00:00');
}

function formatIsoDay(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addIsoDays(iso, delta) {
  const date = parseIsoDay(iso);
  date.setDate(date.getDate() + delta);
  return formatIsoDay(date);
}

function buildDayMap(stats) {
  const map = new Map();
  for (const entry of stats.history || []) {
    map.set(entry.day, (map.get(entry.day) || 0) + entry.completed);
  }
  for (const entry of stats.days || []) {
    map.set(entry.day, entry.completed);
  }
  return map;
}

function buildWindowDays(dayMap, endIso, count) {
  const result = [];
  for (let i = count - 1; i >= 0; i--) {
    const day = addIsoDays(endIso, -i);
    result.push({day, completed: dayMap.get(day) || 0});
  }
  return result;
}

function buildYearWeeks(dayMap, endIso, yearOffset = 0) {
  const weeksCount = 52;
  const anchorEnd = addIsoDays(endIso, -yearOffset * weeksCount * 7);
  const weeks = [];
  for (let i = weeksCount - 1; i >= 0; i--) {
    const weekEnd = addIsoDays(anchorEnd, -i * 7);
    const weekStart = addIsoDays(weekEnd, -6);
    let completed = 0;
    for (let d = 0; d < 7; d++) {
      completed += dayMap.get(addIsoDays(weekStart, d)) || 0;
    }
    weeks.push({day: weekStart, endDay: weekEnd, completed});
  }
  return weeks;
}

function completionChart(days, isMonth) {
  const chart = el('ol', undefined, isMonth ? 'completion-chart completion-chart--month' : 'completion-chart');
  chart.setAttribute('aria-label', 'Completions by day');
  const highest = Math.max(1, ...days.map(day => day.completed));
  const dateFormat = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric'});
  const monthTickIndices = new Set([0, 6, 12, 18, 24, days.length - 1]);
  const mobileTickIndices = new Set([0, Math.floor((days.length - 1) / 2), days.length - 1]);

  let hoverReadout = null;
  if (isMonth) {
    const wrap = el('div', undefined, 'chart-month-wrap');
    hoverReadout = el('div', undefined, 'chart-hover-readout');
    hoverReadout.setAttribute('aria-live', 'polite');
    const peak = days.reduce((best, d) => (d.completed > best.completed ? d : best), days[0]);
    const defaultText = peak && peak.completed > 0
      ? `Peak: ${dateFormat.format(parseIsoDay(peak.day))} · ${peak.completed.toLocaleString()} completed`
      : 'Hover or focus a day to inspect';
    hoverReadout.textContent = defaultText;
    wrap.dataset.defaultReadout = defaultText;

    days.forEach(({day, completed: count}, index) => {
      const label = dateFormat.format(parseIsoDay(day));
      const point = el('li');
      point.tabIndex = 0;
      const column = el('span', undefined, 'completion-column');
      const bar = el('span', undefined, 'completion-bar');
      const caption = el('span', label, 'completion-date');
      const summary = `${label} · ${count.toLocaleString()} completed`;
      point.title = summary;
      point.setAttribute('aria-label', summary);
      bar.style.setProperty('--value', (count / highest) * 100 + '%');
      bar.toggleAttribute('data-empty', !count);
      if (count) bar.append(el('span', count.toLocaleString(), 'completion-value'));
      column.append(bar);
      if (!monthTickIndices.has(index)) caption.classList.add('sr-only');
      else if (!mobileTickIndices.has(index)) caption.classList.add('hide-narrow');
      const show = () => { hoverReadout.textContent = summary; };
      const reset = () => { hoverReadout.textContent = wrap.dataset.defaultReadout; };
      point.addEventListener('mouseenter', show);
      point.addEventListener('focus', show);
      point.addEventListener('mouseleave', reset);
      point.addEventListener('blur', reset);
      point.append(column, caption);
      chart.append(point);
    });
    wrap.append(hoverReadout, chart);
    return wrap;
  }

  days.forEach(({day, completed: count}) => {
    const label = dateFormat.format(parseIsoDay(day));
    const point = el('li');
    const column = el('span', undefined, 'completion-column');
    const bar = el('span', undefined, 'completion-bar');
    const caption = el('span', label, 'completion-date');
    point.title = `${label} · ${count.toLocaleString()} completed`;
    point.setAttribute('aria-label', point.title);
    bar.style.setProperty('--value', (count / highest) * 100 + '%');
    bar.toggleAttribute('data-empty', !count);
    if (count) bar.append(el('span', count.toLocaleString(), 'completion-value'));
    column.append(bar);
    point.append(column, caption);
    chart.append(point);
  });
  return chart;
}

function monotonePath(points) {
  if (!points.length) return '';
  if (points.length === 1) return `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`;
  const n = points.length;
  const dx = [];
  const dy = [];
  const slopes = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1].x - points[i].x);
    dy.push(points[i + 1].y - points[i].y);
    slopes.push(dy[i] / (dx[i] || 1));
  }
  const tangents = [slopes[0]];
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents.push(0);
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents.push((w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]));
    }
  }
  tangents.push(slopes[n - 2]);

  let d = `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const step = dx[i] / 3;
    const cp1x = points[i].x + step;
    const cp1y = points[i].y + tangents[i] * step;
    const cp2x = points[i + 1].x - step;
    const cp2y = points[i + 1].y - tangents[i + 1] * step;
    d += ` C${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${points[i + 1].x.toFixed(2)},${points[i + 1].y.toFixed(2)}`;
  }
  return d;
}

function niceMax(rawMax) {
  if (rawMax <= 4) return 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  let step;
  if (normalized <= 1.5) step = 1.5;
  else if (normalized <= 2) step = 2;
  else if (normalized <= 3) step = 3;
  else if (normalized <= 5) step = 5;
  else if (normalized <= 8) step = 8;
  else step = 10;
  return Math.ceil(step * magnitude);
}

function completionLineChart(weeks) {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs = {}) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };

  const container = el('div', undefined, 'line-chart-wrap');
  const tooltip = el('div', undefined, 'line-chart-tooltip');
  tooltip.hidden = true;

  const width = 640;
  const height = 210;
  const pad = {top: 18, right: 18, bottom: 30, left: 36};
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const rawMax = Math.max(0, ...weeks.map(w => w.completed));
  const yMax = niceMax(rawMax);
  const yTicks = [0, Math.round(yMax / 2), yMax];

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'completion-line-svg',
    role: 'img',
    'aria-label': 'Items learned per week over the year',
  });

  const gradId = 'line-area-grad-' + Math.random().toString(36).slice(2, 8);
  const defs = svgEl('defs');
  const grad = svgEl('linearGradient', {id: gradId, x1: '0', y1: '0', x2: '0', y2: '1'});
  grad.append(
    svgEl('stop', {offset: '0%', 'stop-color': 'var(--accent)', 'stop-opacity': '0.38'}),
    svgEl('stop', {offset: '75%', 'stop-color': 'var(--primary)', 'stop-opacity': '0.09'}),
    svgEl('stop', {offset: '100%', 'stop-color': 'var(--primary)', 'stop-opacity': '0'})
  );
  defs.append(grad);
  svg.append(defs);

  for (const tick of yTicks) {
    const y = pad.top + plotH - (tick / yMax) * plotH;
    svg.append(svgEl('line', {
      x1: pad.left, y1: y, x2: width - pad.right, y2: y,
      class: tick === 0 ? 'line-axis-base' : 'line-grid',
    }));
    const label = svgEl('text', {
      x: pad.left - 8, y: y + 3.5,
      'text-anchor': 'end',
      class: 'line-axis-label',
    });
    label.textContent = tick.toLocaleString();
    svg.append(label);
  }

  const points = weeks.map((w, i) => {
    const x = pad.left + (weeks.length === 1 ? plotW / 2 : (i / (weeks.length - 1)) * plotW);
    const y = pad.top + plotH - (w.completed / yMax) * plotH;
    return {...w, x, y, index: i};
  });

  const lineD = monotonePath(points);
  const first = points[0];
  const last = points[points.length - 1];
  const baseY = pad.top + plotH;
  const areaD = `${lineD} L${last.x.toFixed(2)},${baseY.toFixed(2)} L${first.x.toFixed(2)},${baseY.toFixed(2)} Z`;

  const crosshair = svgEl('line', {
    x1: 0, y1: pad.top, x2: 0, y2: baseY,
    class: 'line-crosshair',
  });
  crosshair.style.opacity = '0';

  const areaPath = svgEl('path', {d: areaD, fill: `url(#${gradId})`, class: 'line-area-path'});
  const strokePath = svgEl('path', {d: lineD, fill: 'none', class: 'line-stroke-path'});
  svg.append(areaPath, crosshair, strokePath);

  const monthFmt = new Intl.DateTimeFormat(undefined, {month: 'short'});
  const weekRangeFmt = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric'});

  const dotsGroup = svgEl('g');
  const labelsGroup = svgEl('g');

  const activate = (pt, dot) => {
    crosshair.setAttribute('x1', pt.x);
    crosshair.setAttribute('x2', pt.x);
    crosshair.style.opacity = '1';
    for (const node of dotsGroup.querySelectorAll('.line-dot')) node.classList.remove('is-active');
    dot.classList.add('is-active');
    const rangeLabel = weekRangeFmt.formatRange(parseIsoDay(pt.day), parseIsoDay(pt.endDay));
    tooltip.replaceChildren(
      el('strong', pt.completed.toLocaleString()),
      el('span', ` completed · ${rangeLabel}`)
    );
    tooltip.hidden = false;
    const pctX = (pt.x / width) * 100;
    const pctY = (pt.y / height) * 100;
    tooltip.style.left = `${Math.min(82, Math.max(18, pctX))}%`;
    tooltip.style.top = `${Math.max(10, pctY - 12)}%`;
  };

  const deactivate = () => {
    crosshair.style.opacity = '0';
    for (const node of dotsGroup.querySelectorAll('.line-dot')) node.classList.remove('is-active');
    tooltip.hidden = true;
  };

  let lastLabeledMonth = '';
  let lastLabelX = -999;
  points.forEach((pt, idx) => {
    const d = parseIsoDay(pt.endDay);
    const monthKey = `${d.getFullYear()}-${d.getMonth()}`;
    if (monthKey !== lastLabeledMonth && pt.x - lastLabelX >= 36) {
      lastLabeledMonth = monthKey;
      lastLabelX = pt.x;
      const xLabel = svgEl('text', {
        x: pt.x, y: height - 8,
        'text-anchor': 'middle',
        class: idx % 2 === 1 ? 'line-axis-label hide-narrow' : 'line-axis-label',
      });
      xLabel.textContent = monthFmt.format(d);
      labelsGroup.append(xLabel);
    }

    const dot = svgEl('circle', {
      cx: pt.x, cy: pt.y, r: pt.completed > 0 ? 2.6 : 1.5,
      class: pt.completed > 0 ? 'line-dot' : 'line-dot is-zero',
    });
    const hit = svgEl('circle', {
      cx: pt.x, cy: pt.y, r: 9,
      class: 'line-hit',
      tabindex: '0',
      role: 'button',
      'aria-label': `${weekRangeFmt.formatRange(parseIsoDay(pt.day), d)}: ${pt.completed.toLocaleString()} completed`,
    });
    hit.addEventListener('mouseenter', () => activate(pt, dot));
    hit.addEventListener('focus', () => activate(pt, dot));
    hit.addEventListener('mouseleave', deactivate);
    hit.addEventListener('blur', deactivate);
    dotsGroup.append(dot, hit);
  });

  svg.append(labelsGroup, dotsGroup);
  container.append(svg, tooltip);
  return container;
}

function createStreakHistory() {
  const panel = el('details', undefined, 'streak-overview');
  const summary = el('summary');
  const length = el('strong');
  summary.append(el('span', 'Current streak'), length);
  const current = el('div', undefined, 'streak-detail');
  const past = el('details', undefined, 'past-streaks');
  const pastLabel = el('summary');
  const list = el('div', undefined, 'streak-list');
  past.append(pastLabel, list);
  panel.append(summary, current, past);

  const dateFormat = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
  const dateAtNoon = day => parseIsoDay(day);
  const days = count => count.toLocaleString() + (count === 1 ? ' day' : ' days');
  let previous;

  function details(streak) {
    const range = dateFormat.formatRange(dateAtNoon(streak.start), dateAtNoon(streak.end));
    const count = streak.completed.toLocaleString() + (streak.completed === 1 ? ' item completed' : ' items completed');
    return [el('p', range), el('p', count)];
  }

  function update(stats) {
    const active = stats.currentStreakDetails;
    const history = stats.pastStreaks;
    const signature = JSON.stringify([active, history]);
    if (signature === previous) return;
    previous = signature;
    length.textContent = days(stats.currentStreak);
    current.replaceChildren(...(active ? details(active) : [el('p', 'No active streak.')]));
    pastLabel.textContent = 'Past streaks (' + history.length.toLocaleString() + ')';
    const expanded = new Set([...list.querySelectorAll('details[open]')].map(row => row.dataset.start));
    list.replaceChildren(...history.map(streak => {
      const row = el('details');
      row.dataset.start = streak.start;
      row.open = expanded.has(streak.start);
      const label = el('summary', days(streak.days) + ' · Ended ' + dateFormat.format(dateAtNoon(streak.end)));
      const body = el('div', undefined, 'streak-detail');
      body.append(...details(streak));
      row.append(label, body);
      return row;
    }));
    if (!history.length) list.append(el('p', 'No past streaks yet.', 'streak-detail'));
  }

  return {panel, update};
}

function createRangeDropdown(options, initialValue, onChange) {
  const wrap = el('div', undefined, 'chart-dropdown');
  const trigger = el('button', undefined, 'chart-dropdown-trigger');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-label', 'Completion history date range');

  const triggerLabel = el('span');
  const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  chevron.setAttribute('viewBox', '0 0 24 24');
  chevron.setAttribute('class', 'icon chart-dropdown-chevron');
  chevron.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'm6 9 6 6 6-6');
  chevron.append(path);
  trigger.append(triggerLabel, chevron);

  const menu = el('ul', undefined, 'chart-dropdown-menu');
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;

  let currentValue = initialValue;

  const syncSelection = () => {
    const activeOpt = options.find(o => o.value === currentValue) || options[0];
    currentValue = activeOpt.value;
    triggerLabel.textContent = activeOpt.label;
    for (const item of menu.children) {
      const selected = item.dataset.value === currentValue;
      item.setAttribute('aria-selected', String(selected));
      item.classList.toggle('is-selected', selected);
    }
  };

  const setOpen = open => {
    menu.hidden = !open;
    wrap.classList.toggle('is-open', open);
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      const selectedItem = menu.querySelector('[aria-selected="true"]') || menu.firstElementChild;
      selectedItem?.focus();
    }
  };

  options.forEach(opt => {
    const item = el('li', undefined, 'chart-dropdown-option');
    item.setAttribute('role', 'option');
    item.dataset.value = opt.value;
    item.tabIndex = -1;
    const text = el('span', opt.label);
    const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    check.setAttribute('viewBox', '0 0 24 24');
    check.setAttribute('class', 'icon chart-dropdown-check');
    check.setAttribute('aria-hidden', 'true');
    const cPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    cPath.setAttribute('d', 'm5 12 4.5 4.5L19 7');
    check.append(cPath);
    item.append(text, check);

    const choose = () => {
      if (currentValue !== opt.value) {
        currentValue = opt.value;
        syncSelection();
        onChange(currentValue);
      }
      setOpen(false);
      trigger.focus();
    };
    item.addEventListener('click', choose);
    item.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        choose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        (item.nextElementSibling || menu.firstElementChild)?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        (item.previousElementSibling || menu.lastElementChild)?.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        trigger.focus();
      }
    });
    menu.append(item);
  });

  trigger.addEventListener('click', () => setOpen(menu.hidden));
  trigger.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
    }
  });

  const onDocClick = e => {
    if (!wrap.isConnected) {
      document.removeEventListener('pointerdown', onDocClick);
      return;
    }
    if (!wrap.contains(e.target)) setOpen(false);
  };
  document.addEventListener('pointerdown', onDocClick);

  syncSelection();
  wrap.append(trigger, menu);
  return {
    element: wrap,
    get value() { return currentValue; },
  };
}

function createCompletionHistory(stats, totalItems, selected = '7', initialOffset = 0) {
  const timeline = topic('Completion history');
  const normalizedSelected = selected === 'all' ? 'year' : (selected || '7');
  let currentRange = ['7', '30', 'year'].includes(normalizedSelected) ? normalizedSelected : '7';
  let offset = Math.max(0, initialOffset);

  timeline.dataset.range = currentRange;
  timeline.dataset.offset = String(offset);

  const chartBody = el('div', undefined, 'chart-body');
  const controls = el('div', undefined, 'chart-controls');
  const totalWrap = el('div', undefined, 'chart-summary-meta');
  const total = el('p', undefined, 'completion-total');
  const value = el('strong');
  total.setAttribute('role', 'status');
  total.append(value, ' completed');
  const periodLabel = el('span', undefined, 'chart-period-label');
  totalWrap.append(total, periodLabel);

  const actions = el('div', undefined, 'chart-actions');
  const navGroup = el('div', undefined, 'chart-nav');

  const makeNavBtn = (dir, label) => {
    const btn = el('button', undefined, 'chart-nav-btn');
    btn.type = 'button';
    btn.setAttribute('aria-label', label);
    btn.title = label;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', dir === 'prev' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6');
    svg.append(p);
    btn.append(svg);
    return btn;
  };

  const prevBtn = makeNavBtn('prev', 'Previous period');
  const nextBtn = makeNavBtn('next', 'Next period');
  navGroup.append(prevBtn, nextBtn);

  const dayMap = buildDayMap(stats);
  const allDaysSorted = [...dayMap.keys()].sort();
  const latestIso = (stats.days && stats.days.length) ? stats.days[stats.days.length - 1].day : formatIsoDay(new Date());
  const earliestIso = allDaysSorted[0] || latestIso;

  const plot = el('div');
  const undated = el('p', undefined, 'file-source');
  const rangeFmt = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric'});
  const monthRangeFmt = new Intl.DateTimeFormat(undefined, {month: 'short', year: 'numeric'});

  const draw = () => {
    timeline.dataset.range = currentRange;
    timeline.dataset.offset = String(offset);

    if (currentRange === 'year') {
      const weeks = buildYearWeeks(dayMap, latestIso, offset);
      const datedSum = weeks.reduce((sum, w) => sum + w.completed, 0);
      value.textContent = (offset === 0 ? Math.max(datedSum, totalItems) : datedSum).toLocaleString();
      const firstDay = parseIsoDay(weeks[0].day);
      const lastDay = parseIsoDay(weeks[weeks.length - 1].endDay);
      periodLabel.textContent = monthRangeFmt.formatRange(firstDay, lastDay);
      prevBtn.setAttribute('aria-label', 'Previous year');
      nextBtn.setAttribute('aria-label', 'Next year');
      prevBtn.title = 'Previous year';
      nextBtn.title = 'Next year';
      prevBtn.disabled = weeks[0].day <= earliestIso;
      nextBtn.disabled = offset === 0;

      plot.replaceChildren(completionLineChart(weeks));
      const allDatedSum = [...dayMap.values()].reduce((s, c) => s + c, 0);
      const older = totalItems - allDatedSum;
      undated.hidden = offset !== 0 || older <= 0;
      undated.textContent = older === 1 ? '1 completion has no date.' : older.toLocaleString() + ' completions have no date.';
      return;
    }

    const span = Number(currentRange);
    const endIso = addIsoDays(latestIso, -offset * span);
    const days = buildWindowDays(dayMap, endIso, span);
    const dated = days.reduce((sum, day) => sum + day.completed, 0);
    value.textContent = dated.toLocaleString();
    periodLabel.textContent = rangeFmt.formatRange(parseIsoDay(days[0].day), parseIsoDay(days[days.length - 1].day));

    const noun = span === 7 ? 'week' : '30 days';
    prevBtn.setAttribute('aria-label', `Previous ${noun}`);
    nextBtn.setAttribute('aria-label', `Next ${noun}`);
    prevBtn.title = `Previous ${noun}`;
    nextBtn.title = `Next ${noun}`;
    prevBtn.disabled = days[0].day <= earliestIso;
    nextBtn.disabled = offset === 0;

    plot.replaceChildren(completionChart(days, span === 30));
    undated.hidden = true;
  };

  prevBtn.addEventListener('click', () => {
    offset += 1;
    draw();
  });
  nextBtn.addEventListener('click', () => {
    if (offset > 0) {
      offset -= 1;
      draw();
    }
  });

  const dropdown = createRangeDropdown(
    [
      {value: '7', label: 'Last 7 days'},
      {value: '30', label: 'Last 30 days'},
      {value: 'year', label: 'Past year'},
    ],
    currentRange,
    newRange => {
      currentRange = newRange;
      offset = 0;
      draw();
    }
  );

  draw();
  actions.append(navGroup, dropdown.element);
  controls.append(totalWrap, actions);
  chartBody.append(controls, plot, undated);
  timeline.append(chartBody);
  return timeline;
}
