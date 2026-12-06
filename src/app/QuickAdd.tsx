import { useUI, type QuickAddKind } from '@/stores/ui';
import { Modal } from '@/design/ui';
import { CaptureForm, EventForm, GoalForm, HabitForm, QuickJournalForm, TaskForm, TimelineForm } from '@/modules/forms';

const TITLES: Record<QuickAddKind, string> = {
  task: 'New task',
  journal: 'Journal entry',
  event: 'New event',
  goal: 'New goal',
  timeline: 'Record a life event',
  capture: 'Quick capture',
  habit: 'New habit',
};

export function QuickAddHost() {
  const { quickAdd, closeQuickAdd } = useUI();
  const kind = quickAdd?.kind;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = (quickAdd?.defaults ?? {}) as any;
  return (
    <Modal open={!!quickAdd} onClose={closeQuickAdd} title={kind ? TITLES[kind] : ''} size={kind === 'task' || kind === 'goal' ? 'lg' : 'md'}>
      {kind === 'task' && <TaskForm defaults={d} onDone={closeQuickAdd} />}
      {kind === 'event' && <EventForm defaults={d} onDone={closeQuickAdd} />}
      {kind === 'goal' && <GoalForm defaults={d} onDone={closeQuickAdd} />}
      {kind === 'timeline' && <TimelineForm defaults={d} onDone={closeQuickAdd} />}
      {kind === 'habit' && <HabitForm onDone={closeQuickAdd} />}
      {kind === 'capture' && <CaptureForm onDone={closeQuickAdd} />}
      {kind === 'journal' && <QuickJournalForm onDone={closeQuickAdd} />}
    </Modal>
  );
}
