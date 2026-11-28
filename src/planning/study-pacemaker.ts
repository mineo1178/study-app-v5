import { boundProposals, displayItem, visibleTutorSteps } from './gantt-display';
import type { PlanningTask } from './model';
import type { LearningSchedule } from './schedule';
import { DEFAULT_CALENDAR, type EventCalendar } from './events';
import { tutorDeadlines } from './schedule-sync';
import { tutorWorkflow } from './tutor-workflow';

export function tutorAgenda(tasks: PlanningTask[], plan: LearningSchedule | null, today: string, calendar: EventCalendar = DEFAULT_CALENDAR) {
  const items = new Map(plan?.items.map(item => [item.taskId, item]));
  return tasks.flatMap(task => {
    const item = items.get(task.id);
    if (!item?.tutor || task.status === 'completed') return [];
    const state = tutorWorkflow(task);
    const steps = visibleTutorSteps(task, item).filter(step => step.day >= today);
    const deadline = tutorDeadlines(task, plan, item, calendar)[0];
    return [{ task, tutor: item.tutor, state, steps, deadline }];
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
    if (task.status === 'completed') return [];
    const item = displayItem(task, plan);
    const state = tutorWorkflow(task);
    if (item.tutor && !state.phases.length) return [];
    const future = visibleTutorSteps(task, item).filter(step => step.day >= today);
    const remaining = item.tutor?.remaining?.filter(step => state.phases.includes(step.phase)) ?? [];
    const hasDatedPlan = future.length || item.ranges.some(range => range.day && range.day >= today) ||
      item.stages?.some(step => step.day >= today) || (item.endDay && item.endDay >= today) ||
      (task.planning?.wbs?.endDay && task.planning.wbs.endDay >= today) ||
      (task.planning?.wbs?.startDay && task.planning.wbs.startDay >= today) ||
      boundProposals(task, plan).some(({ record }) => record.selected && record.adoptedDay && record.adoptedDay >= today);
    const phasesWithoutDates = item.tutor ? state.phases.filter(phase => !future.some(step => step.phase === phase)) : [];
    if (hasDatedPlan && !remaining.length && !phasesWithoutDates.length) return [];
    return [{ task, remaining, phasesWithoutDates, deadline: tutorDeadlines(task, plan, item, calendar)[0] }];
  }).sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.task.id.localeCompare(b.task.id));
}
