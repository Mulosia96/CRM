import { ReminderList, type ReminderItem } from '@/components/sales/reminders'
import { TodoList, type TodoItem } from './todo-list'

/** "Da fare oggi": my reminders of today and the late ones first, then what the CRM noticed. */
export function TodayBlock({ reminders, today, todo }: { reminders: ReminderItem[]; today: string; todo: TodoItem[] }) {
  if (reminders.length === 0) return <TodoList items={todo} />
  return (
    <div className="space-y-1">
      <ReminderList items={reminders} today={today} />
      {todo.length > 0 && <TodoList items={todo} />}
    </div>
  )
}
