'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TaskForm, TaskList, type TaskItem, type TaskLink } from './tasks'

export function RecordTasksBox({
  items,
  today,
  link,
  members,
  meId,
  canAdd,
}: {
  items: TaskItem[]
  today: string
  link: TaskLink
  members: { userId: string; email: string }[]
  meId: string
  canAdd: boolean
}) {
  const [adding, setAdding] = useState(false)
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">Attività</h2>
        {canAdd && !adding && (
          <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Aggiungi un’attività
          </Button>
        )}
      </div>
      {adding && <TaskForm link={link} members={members} meId={meId} today={today} onDone={() => setAdding(false)} />}
      <TaskList items={items} today={today} members={members} meId={meId} showAbout={false} empty="Nessuna attività aperta." />
    </section>
  )
}
