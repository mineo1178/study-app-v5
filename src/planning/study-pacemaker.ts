import { boundProposals, displayItem, visibleTutorSteps } from './gantt-display';
import { assignmentsOn, rangeFinished } from './child-study';
import { addDays, validDay, type PlanningTask } from './model';
import type { LearningSchedule } from './schedule';
import type { TutorDateProjection } from './tutor-dates';
import type { TutorGantt } from './tutor-gantt';
import { isCalculationTask } from '../daily-calculation-view';
import { confirmedStudyTests, DEFAULT_CALENDAR, type EventCalendar } from './events';
import { cycleNotice, taskStudyCycle } from './study-cycle';
import type { ScheduleItem } from './schedule';
import { pendingRecoveryDeadline, tutorDeadlines } from './schedule-sync';
import { tutorMinutesOn, tutorWorkflow } from './tutor-workflow';

function cycleDays(task: PlanningTask, item: ScheduleItem | undefined, calendar: EventCalendar) {
  const membership = taskStudyCycle(task,item,calendar);
  return { membership, startDay: membership.cycle?.start??null, testDays: confirmedStudyTests(calendar).map(event => event.day) };
}
const isCycleDay = (day: string, cycle: ReturnType<typeof cycleDays>) =>
  (!cycle.startDay || day >= cycle.startDay) && !cycle.testDays.includes(day);

export function tutorAgenda(tasks: PlanningTask[], plan: LearningSchedule | null, today: string, calendar: EventCalendar = DEFAULT_CALENDAR) {
  return tasks.flatMap(task => {
    const item = displayItem(task, plan);
    if (!item.tutor || item.tutor.wbs?.calculation || task.status === 'completed') return [];
    const state = tutorWorkflow(task);
    const cycle = cycleDays(task, item, calendar);
    const steps = visibleTutorSteps(task, item).filter(step => isCycleDay(step.day, cycle));
    const deadline = tutorDeadlines(task, plan, item, calendar)[0];
    return [{ task, tutor: item.tutor, state, steps, deadline, ...cycle }];
  }).sort((a, b) =>
    Number(b.task.isRunning || (b.task.currentDuration ?? 0) > 0) - Number(a.task.isRunning || (a.task.currentDuration ?? 0) > 0) ||
    Number(!a.deadline) - Number(!b.deadline) ||
    Number(!!a.deadline && a.deadline < today) - Number(!!b.deadline && b.deadline < today) ||
    (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') ||
    Number(a.state.phases[0] === 'exercise') - Number(b.state.phases[0] === 'exercise') ||
    a.task.id.localeCompare(b.task.id));
}

export function laterStudyCandidates(tasks: PlanningTask[], plan: LearningSchedule | null, today: string, calendar: EventCalendar) {
  return tasks.flatMap(task => {
    if (task.status === 'completed' || isCalculationTask(task)) return [];
    const item = displayItem(task, plan);
    const state = tutorWorkflow(task);
    if (item.tutor?.wbs?.calculation || item.tutor && !state.phases.length) return [];
    const cycle = cycleDays(task, item, calendar);
    if (cycleNotice(cycle.membership)) return [];
    const future = visibleTutorSteps(task, item).filter(step => step.day >= today && isCycleDay(step.day, cycle));
    const remaining = item.tutor?.remaining?.filter(step => state.phases.includes(step.phase)) ?? [];
    const hasDatedPlan = future.length || item.ranges.some(range => range.day && range.day >= today) ||
      item.stages?.some(step => step.day >= today) || (item.endDay && item.endDay >= today) ||
      (task.planning?.wbs?.endDay && task.planning.wbs.endDay >= today) ||
      (task.planning?.wbs?.startDay && task.planning.wbs.startDay >= today) ||
      boundProposals(task, plan).some(({ record }) => record.selected && record.adoptedDay && record.adoptedDay >= today);
    const phasesWithoutDates = item.tutor ? state.phases.filter(phase => !future.some(step => step.phase === phase)) : [];
    if (hasDatedPlan && !remaining.length && !phasesWithoutDates.length) return [];
    return [{ task, state, tutor: item.tutor, remaining, phasesWithoutDates, deadline: tutorDeadlines(task, plan, item, calendar)[0], ...cycle }];
  }).sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.task.id.localeCompare(b.task.id));
}

type TutorState = ReturnType<typeof tutorWorkflow>;
const retryLater = (state: TutorState, today: string) =>
  state.phases[0] === 'review' && state.retryDay !== null && state.retryDay >= today;
const canRecommend = (state: TutorState, today: string) => state.deferredDay !== today && !retryLater(state, today);
const phasePriority = { correction: 0, grading: 1, review: 2, check: 3, exercise: 4 } as const;

export function todayTutorFocus(
  projection: TutorDateProjection,
  calendar: EventCalendar,
  today: string,
  occupied: ReadonlySet<string>,
  requiredCount: number,
  calculationMinutes: number,
  timeline?: TutorGantt['byTask'],
) {
  const scenario = projection.plus30;
  const day = scenario.byDate.get(today);
  const tests = confirmedStudyTests(calendar);
  if (!day || day.confirmed && day.saved === 0 || tests.some(event => event.day === today)) {
    return { required: [], optional: [] };
  }
  const nearTests = new Set(tests.filter(event => event.day > today && event.day <= addDays(today, 7)).flatMap(event => event.rounds));
  const base = projection.base.filter(step => step.day === today && !step.conditional);
  const candidates = [...scenario.byTask.values()].flatMap(row => {
    const { task } = row;
    if (occupied.has(task.id) || row.recovery) return [];
    const state = tutorWorkflow(task);
    const phase = state.phases[0];
    const part = row.parts[0];
    const todayStep = timeline?.get(task.id)?.steps.find(step =>
      step.day === today && step.phase === phase && !step.conditional && step.kind !== 'recovery');
    if (!part || part.phase !== phase || part.conditional || part.from > today || part.until < today ||
        !canRecommend(state, today) || timeline && !todayStep && !day.confirmed ||
        row.fixed.some(step => step.phase === phase && step.day >= today)) return [];
    return [{ task, phase, minutes: todayStep?.minutes ?? part.minutes, instruction: todayStep?.instruction ?? part.instruction,
      priority: row.priority, deadline: row.deadline, targetDay: row.targetDay, nearTest: nearTests.has(task.unit) }];
  }).sort((a, b) =>
    (a.priority ?? 'P3').localeCompare(b.priority ?? 'P3') ||
    Number(b.nearTest) - Number(a.nearTest) ||
    (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') ||
    phasePriority[a.phase] - phasePriority[b.phase] ||
    Number(b.task.status === 'in_progress') - Number(a.task.status === 'in_progress') ||
    (a.targetDay ?? '9999').localeCompare(b.targetDay ?? '9999') ||
    a.task.id.localeCompare(b.task.id));
  const required: typeof candidates = [], optional: (typeof candidates[number]&{needsTime:boolean})[] = [];
  let room = Math.max(0, (day.saved ?? 0) - day.booked - day.spent - calculationMinutes);
  for (const entry of candidates) {
    const baseMinutes = base.filter(step => step.taskId === entry.task.id && step.phase === entry.phase)
      .reduce((total, step) => total + step.minutes, 0);
    const minutes = baseMinutes || (day.confirmed ? entry.minutes : 0);
    const fits = minutes > 0 && minutes <= room;
    if (fits && entry.priority !== 'P3' && required.length + requiredCount < 4) {
      required.push({ ...entry, minutes });
      room -= minutes;
      continue;
    }
    const urgent = entry.priority === 'P1' || entry.priority === 'P2' || entry.phase !== 'exercise' ||
      entry.task.status === 'in_progress' && (entry.nearTest || !!entry.deadline && entry.deadline <= addDays(today, 3));
    if (optional.length < 2 && (fits || !day.confirmed && urgent)) {
      optional.push(fits ? { ...entry, minutes, needsTime:false } : {...entry,needsTime:true});
      if (fits) room -= minutes;
    }
  }
  return { required, optional };
}

export function todayStudyChoices(tasks: PlanningTask[], plan: LearningSchedule | null, today: string, timeline?: TutorGantt) {
  const calendar = plan?.calendar ?? DEFAULT_CALENDAR;
  const agenda = timeline ? [...timeline.agenda.values()] : tutorAgenda(tasks, plan, today, calendar);
  const entries = new Map(agenda.map(entry => [entry.task.id, entry]));
  const due = agenda.filter(({ state, steps, deadline, membership }) => membership.verified && canRecommend(state,today) && !pendingRecoveryDeadline(deadline,today) &&
    steps.some(step => step.day === today && step.phase === state.phases[0]));
  const assigned = new Set(due.map(entry => entry.task.id));
  const manual = assignmentsOn(tasks, plan, today).filter(({ task, completed }) =>
    !completed && !assigned.has(task.id) && entries.get(task.id)?.state.deferredDay !== today);
  for (const { task } of manual) assigned.add(task.id);

  const carryover = agenda.flatMap(entry => {
    if (assigned.has(entry.task.id) || cycleNotice(entry.membership) || !canRecommend(entry.state, today) || !isCycleDay(today, entry) || pendingRecoveryDeadline(entry.deadline, today)) return [];
    const phase = entry.state.phases[0];
    const missed = entry.steps.findLast(step => step.phase === phase && step.day < today);
    return missed ? [{ ...entry, missed }] : [];
  });
  for (const { task } of carryover) assigned.add(task.id);

  const candidates = due.length || manual.length ? [] : laterStudyCandidates(tasks, plan, today, calendar);
  const recommendations = candidates
    .filter(entry => {
      if (!entry.state.phases.length || assigned.has(entry.task.id) || !canRecommend(entry.state, today) || !isCycleDay(today, entry) || pendingRecoveryDeadline(entry.deadline, today)) return false;
      return !entries.get(entry.task.id)?.steps.some(step => step.phase === entry.state.phases[0] && step.day > today);
    })
    .sort((a, b) =>
      Number(b.task.isRunning || (b.task.currentDuration ?? 0) > 0) - Number(a.task.isRunning || (a.task.currentDuration ?? 0) > 0) ||
      (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') ||
      phasePriority[a.state.phases[0]] - phasePriority[b.state.phases[0]] ||
      Number(b.task.status === 'in_progress') - Number(a.task.status === 'in_progress') ||
      a.task.id.localeCompare(b.task.id))
    .slice(0, 3);

  const next = agenda.filter(entry=>entry.membership.verified).flatMap(entry => entry.steps.filter(step => step.day > today).map(step => ({
    task: entry.task, day: step.day, phase: step.phase, minutes: tutorMinutesOn(entry.steps, step.day, step.phase),
  }))).sort((a, b) => a.day.localeCompare(b.day))[0];
  // Saved understanding checks and postponements can be reported even when
  // the worksheet has no verified cycle or another task already has a booking.
  const feedback = tasks.flatMap(task => {
    if (task.status === 'completed' || isCalculationTask(task)) return [];
    const state = tutorWorkflow(task);
    if (!state.phases.length || !retryLater(state, today) && state.deferredDay !== today) return [];
    const deadline = tutorDeadlines(task, plan, displayItem(task, plan), calendar)[0];
    return pendingRecoveryDeadline(deadline, today) ? [] : [{ task, state }];
  });
  const reviewTomorrow = feedback.find(({ state }) => retryLater(state, today))?.task;
  const deferred = feedback.some(({ state }) => state.deferredDay === today);
  const recoveryWaiting = agenda.some(({state,deadline,membership})=>membership.verified&&state.phases.length&&pendingRecoveryDeadline(deadline,today)) ||
    candidates.some(({ deadline }) => pendingRecoveryDeadline(deadline, today));
  return { due, manual, carryover, recommendations, next, reviewTomorrow, deferred, recoveryWaiting };
}

export function nextSavedStudy(tasks: PlanningTask[], plan: LearningSchedule | null, today: string) {
  const previews = tasks.flatMap(task => {
    if (task.status === 'completed') return [];
    const item = displayItem(task, plan);
    const days = [
      ...item.ranges.filter(range => !rangeFinished(task, range)).map(range => range.day),
      ...item.stages?.map(step => step.day) ?? [],
      ...boundProposals(task, plan).filter(({ record }) => record.selected).map(({ record }) => record.adoptedDay),
      task.planning?.wbs?.startDay,
    ];
    const day = days.filter((day): day is string => !!day && day > today && validDay(day)).sort()[0];
    if (day) return [{ task, day, isEnd: false }];
    const end = item.endDay || task.planning?.wbs?.endDay;
    return end && end > today && validDay(end) ? [{ task, day: end, isEnd: true }] : [];
  });
  return previews.sort((a, b) => a.day.localeCompare(b.day))[0];
}
